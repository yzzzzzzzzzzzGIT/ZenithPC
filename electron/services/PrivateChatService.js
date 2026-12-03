import fs from 'fs/promises'
import fsSync from 'fs'
import path from 'path'
import net from 'net'
import crypto from 'crypto'
import { EventEmitter } from 'events'
import { GamePaths } from './GamePaths.js'
import EasyTierService from './EasyTierService.js'

/**
 * 私人聊天服务（一对一）
 *
 * 网络模型：
 *  - EasyTier 负责打洞 / 组网，产生虚拟网段 10.144.0.0/24
 *  - 每条消息走虚拟 IP 上的 TCP（固定端口 47821），4 字节长度前缀 + JSON
 *  - 应用层 X25519 协商 + AES-256-GCM 加密（房间密钥参与 salt）
 *  - 本地历史 JSONL 逐行 AES-GCM 加密存储
 *
 * 离线消息采用「发送方队列」：连不上对方时消息进入 outbox.json，
 * 对方上线后按顺序补投，收到 ack 才出队。
 */

const CHAT_PORT = 47821
const PROTOCOL_VERSION = 1
const MAX_FILE_SIZE = 100 * 1024 * 1024
const CHUNK_SIZE = 64 * 1024
const OUTBOX_RETRY = 4000

export class PrivateChatService {
  /* ---------------- 基础状态 ---------------- */

  static _identity = null
  static _status = 'offline' // offline | joining | online | error
  static _room = ''
  static _secret = ''
  static _relay = ''
  static _hostname = ''
  static _virtualIp = ''
  static _error = ''

  static _server = null
  static _serverError = ''
  static _links = new Map() // nodeId -> { socket, outgoing, peer, key, buf, closed }
  static _peers = new Map() // nodeId -> { nodeId, name, pub, ipv4, online, lastSeen, latency }
  static _dialing = new Set()
  static _retryTimer = null
  static _discTimer = null
  static _ready = false

  static _outbox = [] // [{ peerId, msg }]
  static _threads = new Map() // peerId -> messages[]
  static _receiving = new Map() // msgId -> { chunks, meta }
  static _events = new EventEmitter()

  /* ---------------- 路径 ---------------- */

  static baseDir() {
    return path.join(GamePaths.LauncherRoot, 'data', 'chat')
  }
  static threadsDir() {
    return path.join(this.baseDir(), 'threads')
  }
  static inboxDir() {
    return path.join(this.baseDir(), 'inbox')
  }
  static identityPath() {
    return path.join(this.baseDir(), 'identity.json')
  }
  static outboxPath() {
    return path.join(this.baseDir(), 'outbox.json')
  }
  static peersPath() {
    return path.join(this.baseDir(), 'peers.json')
  }

  /* ---------------- 初始化 ---------------- */

  static async init() {
    if (this._ready) return
    await fs.mkdir(this.threadsDir(), { recursive: true })
    await fs.mkdir(this.inboxDir(), { recursive: true })
    this._identity = await this._loadIdentity()
    this._outbox = await this._readJson(this.outboxPath(), [])
    if (!Array.isArray(this._outbox)) this._outbox = []
    const peers = await this._readJson(this.peersPath(), [])
    if (Array.isArray(peers)) {
      for (const p of peers) {
        if (!p?.nodeId) continue
        this._peers.set(p.nodeId, {
          nodeId: p.nodeId,
          name: p.name || p.nodeId.slice(0, 6),
          pub: p.pub || '',
          ipv4: '',
          online: false,
          lastSeen: p.lastSeen || 0,
          latency: 0
        })
      }
    }
    this._ready = true
  }

  static async _loadIdentity() {
    const raw = await this._readJson(this.identityPath(), null)
    if (raw?.nodeId && raw?.privateKey && raw?.publicKey && raw?.storageKey) return raw
    const { publicKey, privateKey } = crypto.generateKeyPairSync('x25519')
    const nodeId = crypto.randomBytes(8).toString('hex')
    const id = {
      nodeId,
      name: `玩家${nodeId.slice(0, 4)}`,
      publicKey: publicKey.export({ format: 'der', type: 'spki' }).toString('base64'),
      privateKey: privateKey.export({ format: 'der', type: 'pkcs8' }).toString('base64'),
      storageKey: crypto.randomBytes(32).toString('base64'),
      createdAt: Date.now()
    }
    await fs.writeFile(this.identityPath(), JSON.stringify(id, null, 2), 'utf8')
    return id
  }

  static async _readJson(file, fallback) {
    try {
      return JSON.parse(await fs.readFile(file, 'utf8'))
    } catch {
      return fallback
    }
  }

  /* ---------------- 加解密 ---------------- */

  static _storageKey() {
    return Buffer.from(this._identity.storageKey, 'base64')
  }

  static _encrypt(key, obj) {
    const iv = crypto.randomBytes(12)
    const cipher = crypto.createCipheriv('aes-256-gcm', key, iv)
    const enc = Buffer.concat([cipher.update(JSON.stringify(obj), 'utf8'), cipher.final()])
    return {
      iv: iv.toString('base64'),
      tag: cipher.getAuthTag().toString('base64'),
      data: enc.toString('base64')
    }
  }

  static _decrypt(key, box) {
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(box.iv, 'base64'))
    decipher.setAuthTag(Buffer.from(box.tag, 'base64'))
    const dec = Buffer.concat([decipher.update(Buffer.from(box.data, 'base64')), decipher.final()])
    return JSON.parse(dec.toString('utf8'))
  }

  static _roomSalt() {
    return crypto.createHash('sha256').update(`${this._room}|${this._secret}`).digest()
  }

  static _sessionKey(peerPubB64) {
    const priv = crypto.createPrivateKey({
      key: Buffer.from(this._identity.privateKey, 'base64'),
      format: 'der',
      type: 'pkcs8'
    })
    const pub = crypto.createPublicKey({
      key: Buffer.from(peerPubB64, 'base64'),
      format: 'der',
      type: 'spki'
    })
    const shared = crypto.diffieHellman({ privateKey: priv, publicKey: pub })
    return Buffer.from(crypto.hkdfSync('sha256', shared, this._roomSalt(), 'zenithpc-chat-v1', 32))
  }

  static fingerprint(pubB64) {
    if (!pubB64) return ''
    const hex = crypto.createHash('sha256').update(Buffer.from(pubB64, 'base64')).digest('hex')
    return hex.slice(0, 16).toUpperCase().match(/.{4}/g).join('-')
  }

  /** 双方公钥排序后生成安全码（用于人工比对防中间人） */
  static safetyCode(peerPubB64) {
    if (!peerPubB64) return ''
    const mine = Buffer.from(this._identity.publicKey, 'base64')
    const theirs = Buffer.from(peerPubB64, 'base64')
    const [a, b] = Buffer.compare(mine, theirs) <= 0 ? [mine, theirs] : [theirs, mine]
    const hex = crypto.createHash('sha256').update(Buffer.concat([a, b])).digest('hex')
    return hex.slice(0, 16).toUpperCase().match(/.{4}/g).join('-')
  }

  /* ---------------- 事件 ---------------- */

  static onEvent(cb) {
    if (typeof cb === 'function') this._events.on('event', cb)
  }

  static offEvent(cb) {
    this._events.off('event', cb)
  }

  static _emit(type, payload = {}) {
    this._events.emit('event', { type, ts: Date.now(), ...payload })
  }

  static _broadcastState() {
    this._emit('state', this.getState())
  }

  /* ---------------- 状态 ---------------- */

  static getState() {
    const peers = []
    const known = new Set()
    const tier = EasyTierService.getStateSnapshot()
    for (const p of tier.peers) {
      if (!/^zpc/i.test(p.hostname || '')) continue
      const nodeId = p.hostname.slice(3)
      known.add(nodeId)
      const info = this._peers.get(nodeId)
      peers.push({
        nodeId,
        name: info?.name || `玩家${nodeId.slice(0, 4)}`,
        ipv4: p.ipv4,
        online: !!info?.online,
        latency: p.latency || info?.latency || 0,
        fingerprint: this.fingerprint(info?.pub || ''),
        safetyCode: this.safetyCode(info?.pub || '')
      })
    }
    for (const [nodeId, info] of this._peers) {
      if (known.has(nodeId) || nodeId === this._identity?.nodeId) continue
      peers.push({
        nodeId,
        name: info.name,
        ipv4: info.ipv4,
        online: !!info.online,
        latency: info.latency || 0,
        fingerprint: this.fingerprint(info.pub),
        safetyCode: this.safetyCode(info.pub)
      })
    }
    peers.sort((a, b) => Number(b.online) - Number(a.online) || a.name.localeCompare(b.name))
    return {
      status: this._status,
      room: this._room,
      virtualIp: tier.virtualIp || this._virtualIp,
      serverError: this._serverError,
      error: this._error,
      me: this._identity
        ? {
            nodeId: this._identity.nodeId,
            name: this._identity.name,
            fingerprint: this.fingerprint(this._identity.publicKey)
          }
        : null,
      peers,
      tier: {
        installed: tier.installed,
        status: tier.status,
        downloadProgress: tier.downloadProgress,
        downloadStage: tier.downloadStage,
        errorType: tier.errorType,
        errorMessage: tier.errorMessage
      }
    }
  }

  /* ---------------- 加入 / 离开房间 ---------------- */

  static async join({ room, secret, name, relay } = {}) {
    await this.init()
    const roomName = String(room || '').trim()
    const roomSecret = String(secret || '').trim()
    if (!roomName || !roomSecret) {
      return { success: false, message: '房间名和密码不能为空' }
    }
    if (this._status === 'online' && this._room === roomName) {
      return { success: true, already: true, state: this.getState() }
    }

    this._status = 'joining'
    this._error = ''
    this._room = roomName
    this._secret = roomSecret
    this._relay = String(relay || '').trim()
    const nickname = String(name || '').trim() || this._identity.name
    this._identity.name = nickname
    await fs.writeFile(this.identityPath(), JSON.stringify(this._identity, null, 2), 'utf8')
    this._hostname = `zpc${this._identity.nodeId}`
    EasyTierService.rememberSession(roomSecret, this._relay)
    this._broadcastState()

    const res = await EasyTierService.start({
      room: roomName,
      secret: roomSecret,
      hostname: this._hostname,
      relay: this._relay
    })
    if (!res.success) {
      this._status = 'error'
      this._error = res.message || '组网失败'
      this._broadcastState()
      return { success: false, message: this._error }
    }

    this._virtualIp = res.virtualIp || ''
    this._status = 'online'
    this._broadcastState()
    this._startServer()
    this._startLoops()
    return { success: true, state: this.getState() }
  }

  static async leave() {
    this._stopLoops()
    for (const [, link] of this._links) this._closeLink(link)
    this._links.clear()
    if (this._server) {
      try {
        this._server.close()
      } catch {
        /* 忽略 */
      }
      this._server = null
    }
    await EasyTierService.stop()
    this._status = 'offline'
    this._room = ''
    this._secret = ''
    this._virtualIp = ''
    this._error = ''
    this._serverError = ''
    for (const [, info] of this._peers) info.online = false
    this._broadcastState()
    return { success: true }
  }

  static shutdown() {
    this._stopLoops()
    for (const [, link] of this._links) this._closeLink(link)
    this._links.clear()
    if (this._server) {
      try {
        this._server.close()
      } catch {
        /* 忽略 */
      }
      this._server = null
    }
  }

  /* ---------------- TCP 服务端 ---------------- */

  static _startServer() {
    if (this._server) return
    this._serverError = ''
    const server = net.createServer((sock) => this._onSocket(sock, false))
    server.on('error', (err) => {
      this._serverError =
        err?.code === 'EADDRINUSE'
          ? `聊天端口 ${CHAT_PORT} 被占用，请关闭占用程序后重试`
          : `聊天服务启动失败：${err?.message || err}`
      this._emit('state', this.getState())
    })
    try {
      server.listen(CHAT_PORT, '0.0.0.0')
    } catch (err) {
      this._serverError = `聊天服务启动失败：${err?.message || err}`
    }
    this._server = server
  }

  static _onSocket(sock, outgoing) {
    const link = {
      socket: sock,
      outgoing,
      peer: null,
      key: null,
      buf: Buffer.alloc(0),
      closed: false,
      nodeId: '',
      timer: null
    }
    sock.setNoDelay(true)
    sock.on('data', (chunk) => this._onData(link, chunk))
    sock.on('error', () => this._closeLink(link))
    sock.on('close', () => this._closeLink(link))
    // 10 秒内未完成握手则断开
    link.timer = setTimeout(() => {
      if (!link.key) this._closeLink(link)
    }, 10000)
    this._sendRaw(link, {
      t: 'hi',
      v: PROTOCOL_VERSION,
      room: this._room,
      node: this._identity.nodeId,
      name: this._identity.name,
      pub: this._identity.publicKey
    })
  }

  static _closeLink(link) {
    if (!link || link.closed) return
    link.closed = true
    if (link.timer) clearTimeout(link.timer)
    try {
      link.socket.destroy()
    } catch {
      /* 忽略 */
    }
    if (link.nodeId && this._links.get(link.nodeId) === link) {
      this._links.delete(link.nodeId)
      const info = this._peers.get(link.nodeId)
      if (info) info.online = false
      this._savePeers()
      this._emit('peer', { peerId: link.nodeId, online: false })
      this._broadcastState()
    }
  }

  static _onData(link, chunk) {
    link.buf = Buffer.concat([link.buf, chunk])
    while (link.buf.length >= 4) {
      const len = link.buf.readUInt32BE(0)
      if (len <= 0 || len > 120 * 1024 * 1024) {
        this._closeLink(link)
        return
      }
      if (link.buf.length < 4 + len) return
      const payload = link.buf.subarray(4, 4 + len).toString('utf8')
      link.buf = link.buf.subarray(4 + len)
      let msg
      try {
        msg = JSON.parse(payload)
      } catch {
        continue
      }
      try {
        this._handleFrame(link, msg)
      } catch {
        /* 单条消息异常不影响连接 */
      }
    }
  }

  static _handleFrame(link, msg) {
    if (msg.t === 'hi') {
      this._onHello(link, msg)
      return
    }
    if (!link.key) return
    if (msg.t === 'enc') {
      let data
      try {
        data = this._decrypt(link.key, msg)
      } catch {
        return
      }
      this._onPayload(link, data)
    }
  }

  static _onHello(link, msg) {
    if (msg.v !== PROTOCOL_VERSION) return this._closeLink(link)
    if (msg.room !== this._room) return this._closeLink(link)
    if (!msg.node || msg.node === this._identity.nodeId) return this._closeLink(link)
    if (!msg.pub) return this._closeLink(link)

    const preferOutgoing = this._identity.nodeId < msg.node
    const existing = this._links.get(msg.node)
    if (existing && existing !== link) {
      const keepExisting = preferOutgoing ? existing.outgoing : !existing.outgoing
      if (keepExisting) {
        this._closeLink(link)
        return
      }
      this._closeLink(existing)
    }

    let key
    try {
      key = this._sessionKey(msg.pub)
    } catch {
      this._closeLink(link)
      return
    }

    link.key = key
    link.nodeId = msg.node
    link.peer = { nodeId: msg.node, name: String(msg.name || '').slice(0, 32) || `玩家${msg.node.slice(0, 4)}`, pub: msg.pub }
    if (link.timer) clearTimeout(link.timer)
    this._links.set(msg.node, link)

    const info = this._peers.get(msg.node) || { nodeId: msg.node, ipv4: '', latency: 0 }
    info.name = link.peer.name
    info.pub = msg.pub
    info.ipv4 = link.ip || String(link.socket.remoteAddress || '').replace(/^::ffff:/, '')
    info.online = true
    info.lastSeen = Date.now()
    this._peers.set(msg.node, info)
    this._savePeers()

    this._emit('peer', {
      peerId: msg.node,
      online: true,
      name: info.name,
      fingerprint: this.fingerprint(msg.pub),
      safetyCode: this.safetyCode(msg.pub)
    })
    this._broadcastState()
    this._flushOutbox(msg.node)
  }

  /* ---------------- 发送 ---------------- */

  static _sendRaw(link, obj) {
    if (!link || link.closed) return false
    try {
      const buf = Buffer.from(JSON.stringify(obj), 'utf8')
      const head = Buffer.alloc(4)
      head.writeUInt32BE(buf.length, 0)
      link.socket.write(Buffer.concat([head, buf]))
      return true
    } catch {
      return false
    }
  }

  static _sendEnc(peerId, payload) {
    const link = this._links.get(peerId)
    if (!link || !link.key) return false
    const box = this._encrypt(link.key, payload)
    return this._sendRaw(link, { t: 'enc', iv: box.iv, tag: box.tag, data: box.data })
  }

  static async sendText(peerId, text) {
    await this.init()
    const body = String(text || '').trim()
    if (!body || !peerId) return { success: false }
    const msg = {
      id: crypto.randomUUID(),
      peerId,
      dir: 'out',
      kind: 'text',
      text: body,
      ts: Date.now(),
      status: 'sending'
    }
    this._appendMessage(peerId, msg)
    this._emit('message', { peerId, message: msg })
    const ok = this._sendEnc(peerId, { k: 'txt', id: msg.id, text: body, ts: msg.ts })
    if (!ok) this._queueOffline(peerId, msg)
    return { success: true, message: msg }
  }

  static _queueOffline(peerId, msg) {
    msg.status = 'queued'
    this._outbox.push({ peerId, msg })
    this._saveOutbox()
    this._emit('message-update', { peerId, message: msg })
  }

  static async _flushOutbox(peerId) {
    const pending = this._outbox.filter((o) => o.peerId === peerId)
    for (const item of pending) {
      if (!this._links.has(peerId)) break
      const m = item.msg
      const ok = this._sendEnc(peerId, { k: 'txt', id: m.id, text: m.text, ts: m.ts })
      if (ok) {
        m.status = 'sending'
        this._emit('message-update', { peerId, message: m })
      }
      await new Promise((r) => setTimeout(r, 120))
    }
  }

  /** 发送文件 / 图片 / 录音（渲染层已把语音转成 base64） */
  static async sendFile(peerId, { filePath, dataBase64, name, mime, kind } = {}) {
    await this.init()
    if (!peerId) return { success: false, message: '未选择联系人' }
    let buffer
    let fileName = String(name || 'file')
    try {
      if (filePath) {
        const stat = await fs.stat(filePath)
        if (stat.size > MAX_FILE_SIZE) {
          return { success: false, message: '文件超过 100 MB，暂不支持' }
        }
        buffer = await fs.readFile(filePath)
        fileName = path.basename(filePath)
      } else if (dataBase64) {
        buffer = Buffer.from(String(dataBase64).replace(/^data:[^,]*,/, ''), 'base64')
        if (buffer.length > MAX_FILE_SIZE) {
          return { success: false, message: '文件超过 100 MB，暂不支持' }
        }
      } else {
        return { success: false, message: '没有可发送的内容' }
      }
    } catch (err) {
      return { success: false, message: `读取文件失败：${err?.message || err}` }
    }

    const link = this._links.get(peerId)
    if (!link) return { success: false, message: '对方当前不在线，文件已取消' }

    const sha256 = crypto.createHash('sha256').update(buffer).digest('hex')
    const id = crypto.randomUUID()
    const msg = {
      id,
      peerId,
      dir: 'out',
      kind: kind || 'file',
      name: fileName,
      size: buffer.length,
      mime: mime || 'application/octet-stream',
      sha256,
      ts: Date.now(),
      status: 'sending',
      progress: 0,
      localPath: filePath || ''
    }
    this._appendMessage(peerId, msg)
    this._emit('message', { peerId, message: msg })

    const total = Math.max(1, Math.ceil(buffer.length / CHUNK_SIZE))
    this._sendEnc(peerId, {
      k: 'file',
      id,
      name: fileName,
      size: buffer.length,
      sha256,
      mime: msg.mime,
      kind: msg.kind,
      ts: msg.ts
    })
    for (let i = 0; i < total; i++) {
      const slice = buffer.subarray(i * CHUNK_SIZE, (i + 1) * CHUNK_SIZE)
      const ok = this._sendEnc(peerId, { k: 'chunk', id, i, d: slice.toString('base64') })
      if (!ok) {
        msg.status = 'failed'
        this._emit('message-update', { peerId, message: msg })
        return { success: false, message: '发送中断' }
      }
      // 背压控制：发送缓冲过大时等待 drain，避免大文件撑爆内存
      const sock = link.socket
      if (sock.writableLength > 4 * 1024 * 1024) {
        await new Promise((resolve) => {
          const done = () => resolve()
          sock.once('drain', done)
          setTimeout(done, 800)
        })
      }
    }
    this._sendEnc(peerId, { k: 'file-end', id })
    msg.status = 'sent'
    msg.progress = 100
    this._emit('message-update', { peerId, message: msg })
    return { success: true, message: msg }
  }

  /** 用在线 TTS 合成一段语音并发送（文字转语音消息） */
  static async sendTts(peerId, { text, voice, spd, pitch } = {}) {
    await this.init()
    const body = String(text || '').trim()
    if (!body) return { success: false, message: '内容为空' }
    let dataUrl = ''
    try {
      const { default: EdgeTtsService } = await import('./EdgeTtsService.js')
      dataUrl = await EdgeTtsService.synthesize(body, { voice, spd, pitch })
    } catch {
      try {
        const { default: OnlineTtsService } = await import('./OnlineTtsService.js')
        dataUrl = await OnlineTtsService.synthesize(body, { spd })
      } catch {
        return { success: false, message: '语音合成失败，请检查网络' }
      }
    }
    return this.sendFile(peerId, {
      dataBase64: dataUrl,
      name: '语音消息.mp3',
      mime: 'audio/mpeg',
      kind: 'voice'
    })
  }

  /* ---------------- 接收 ---------------- */

  static _onPayload(link, data) {
    const peerId = link.nodeId
    const peerName = link.peer?.name || this._peers.get(peerId)?.name || peerId.slice(0, 6)
    switch (data.k) {
      case 'txt': {
        const msg = {
          id: data.id,
          peerId,
          dir: 'in',
          kind: 'text',
          text: String(data.text || ''),
          ts: Number(data.ts) || Date.now(),
          status: 'received'
        }
        this._appendMessage(peerId, msg)
        this._sendEnc(peerId, { k: 'ack', id: msg.id })
        this._emit('message', { peerId, message: msg, peerName })
        break
      }
      case 'typing':
        this._emit('typing', { peerId, on: !!data.on })
        break
      case 'read':
        for (const id of data.ids || []) {
          const m = this._findMessage(peerId, id)
          if (m && m.dir === 'out') {
            m.status = 'read'
            this._emit('message-update', { peerId, message: m })
          }
        }
        break
      case 'ack': {
        const index = this._outbox.findIndex((o) => o.peerId === peerId && o.msg.id === data.id)
        if (index >= 0) {
          this._outbox.splice(index, 1)
          this._saveOutbox()
        }
        const m = this._findMessage(peerId, data.id)
        if (m) {
          m.status = 'sent'
          this._emit('message-update', { peerId, message: m })
        }
        break
      }
      case 'file': {
        const msg = {
          id: data.id,
          peerId,
          dir: 'in',
          kind: data.kind || 'file',
          name: String(data.name || 'file').slice(0, 200),
          size: Number(data.size) || 0,
          mime: data.mime || 'application/octet-stream',
          sha256: data.sha256 || '',
          ts: Number(data.ts) || Date.now(),
          status: 'receiving',
          progress: 0
        }
        this._receiving.set(data.id, { chunks: [], meta: msg })
        this._appendMessage(peerId, msg)
        this._emit('message', { peerId, message: msg, peerName })
        break
      }
      case 'chunk': {
        const box = this._receiving.get(data.id)
        if (!box) break
        box.chunks[Number(data.i) || 0] = Buffer.from(data.d || '', 'base64')
        const got = box.chunks.reduce((n, b) => n + (b?.length || 0), 0)
        box.meta.progress = box.meta.size ? Math.min(99, Math.round((got / box.meta.size) * 100)) : 0
        this._emit('file-progress', {
          peerId,
          id: data.id,
          progress: box.meta.progress
        })
        break
      }
      case 'file-end': {
        this._finishReceive(peerId, data.id)
        break
      }
      default:
        break
    }
  }

  static async _finishReceive(peerId, id) {
    const box = this._receiving.get(id)
    if (!box) return
    this._receiving.delete(id)
    const msg = box.meta
    const buffer = Buffer.concat(box.chunks.filter(Boolean))
    const bad = msg.sha256 && crypto.createHash('sha256').update(buffer).digest('hex') !== msg.sha256
    if (bad) {
      msg.status = 'failed'
      msg.progress = 0
      this._emit('message-update', { peerId, message: msg })
      return
    }
    const safe = String(msg.name || 'file').replace(/[\\/:*?"<>|]/g, '_').slice(0, 120)
    const dir = path.join(this.inboxDir(), id)
    try {
      await fs.mkdir(dir, { recursive: true })
      const target = path.join(dir, safe)
      await fs.writeFile(target, buffer)
      msg.localPath = target
      msg.status = 'received'
      msg.progress = 100
    } catch (err) {
      msg.status = 'failed'
      this._error = `保存文件失败：${err?.message || err}`
    }
    this._emit('message-update', { peerId, message: msg })
    this._sendEnc(peerId, { k: 'ack', id })
  }

  static async saveFileTo(peerId, id, targetPath) {
    const msg = this._findMessage(peerId, id)
    if (!msg?.localPath) return { success: false, message: '文件不存在' }
    try {
      await fs.copyFile(msg.localPath, targetPath)
      return { success: true, path: targetPath }
    } catch (err) {
      return { success: false, message: String(err?.message || err) }
    }
  }

  /* ---------------- 历史记录 ---------------- */

  static _threadFile(peerId) {
    const safe = String(peerId).replace(/[^a-zA-Z0-9_-]/g, '')
    return path.join(this.threadsDir(), `${safe}.jsonl`)
  }

  static _ensureThread(peerId) {
    if (this._threads.has(peerId)) return this._threads.get(peerId)
    const list = []
    try {
      const text = fsSync.readFileSync(this._threadFile(peerId), 'utf8')
      for (const line of text.split('\n')) {
        if (!line.trim()) continue
        try {
          list.push(this._decrypt(this._storageKey(), JSON.parse(line)))
        } catch {
          /* 跳过损坏行 */
        }
      }
    } catch {
      /* 无历史 */
    }
    this._threads.set(peerId, list)
    return list
  }

  static async _loadThread(peerId) {
    return this._ensureThread(peerId)
  }

  static async history(peerId) {
    await this.init()
    return this._loadThread(peerId)
  }

  static _appendMessage(peerId, msg) {
    const list = this._ensureThread(peerId)
    const index = list.findIndex((m) => m.id === msg.id)
    if (index >= 0) list[index] = msg
    else list.push(msg)
    this._threads.set(peerId, list)
    const box = this._encrypt(this._storageKey(), msg)
    try {
      fsSync.appendFileSync(this._threadFile(peerId), JSON.stringify(box) + '\n')
    } catch {
      /* 忽略写盘失败 */
    }
  }

  static _findMessage(peerId, id) {
    const list = this._threads.get(peerId)
    return list ? list.find((m) => m.id === id) : null
  }

  static async markRead(peerId) {
    const list = await this._loadThread(peerId)
    const ids = []
    for (const m of list) {
      if (m.dir === 'in' && m.status !== 'read') {
        m.status = 'read'
        ids.push(m.id)
      }
    }
    if (ids.length) this._sendEnc(peerId, { k: 'read', ids })
    return { success: true }
  }

  static sendTyping(peerId, on) {
    this._sendEnc(peerId, { k: 'typing', on: !!on })
  }

  static unreadSummary() {
    let total = 0
    for (const [peerId, list] of this._threads) {
      for (const m of list) if (m.dir === 'in' && m.status !== 'read') total++
    }
    return total
  }

  /* ---------------- 连接管理 ---------------- */

  static _startLoops() {
    this._stopLoops()
    const tick = () => {
      this._discoveryTick()
      this._retryTimer = setTimeout(tick, OUTBOX_RETRY)
    }
    this._discTimer = setTimeout(tick, 500)
  }

  static _stopLoops() {
    if (this._discTimer) clearTimeout(this._discTimer)
    if (this._retryTimer) clearTimeout(this._retryTimer)
    this._discTimer = null
    this._retryTimer = null
  }

  static _discoveryTick() {
    if (this._status !== 'online') return
    const tier = EasyTierService.getStateSnapshot()
    if (tier.virtualIp) this._virtualIp = tier.virtualIp
    for (const p of tier.peers) {
      if (!p.ipv4) continue
      if (p.hostname === this._hostname) continue
      // 已有到该 IP 的活动连接则跳过
      let connected = false
      for (const [, link] of this._links) {
        if (link.peer && this._peers.get(link.nodeId)?.ipv4 === p.ipv4) connected = true
      }
      if (connected) continue
      this._dial(p.ipv4)
    }
    // 补投离线队列
    for (const nodeId of this._links.keys()) this._flushOutbox(nodeId)
    const unread = this.unreadSummary()
    this._emit('unread', { total: unread })
  }

  static _dial(ip) {
    if (!ip || this._dialing.has(ip)) return
    this._dialing.add(ip)
    const sock = net.connect({ host: ip, port: CHAT_PORT })
    sock.setNoDelay(true)
    const link = {
      socket: sock,
      outgoing: true,
      peer: null,
      key: null,
      buf: Buffer.alloc(0),
      closed: false,
      nodeId: '',
      ip,
      timer: null
    }
    sock.on('connect', () => {
      this._dialing.delete(ip)
      sock.on('data', (chunk) => this._onData(link, chunk))
      sock.on('error', () => this._closeLink(link))
      sock.on('close', () => this._closeLink(link))
      link.timer = setTimeout(() => {
        if (!link.key) this._closeLink(link)
      }, 10000)
      this._sendRaw(link, {
        t: 'hi',
        v: PROTOCOL_VERSION,
        room: this._room,
        node: this._identity.nodeId,
        name: this._identity.name,
        pub: this._identity.publicKey
      })
    })
    sock.on('error', () => {
      this._dialing.delete(ip)
      try {
        sock.destroy()
      } catch {
        /* 忽略 */
      }
    })
    sock.on('close', () => {
      this._dialing.delete(ip)
      if (!link.closed) {
        link.closed = true
        if (link.timer) clearTimeout(link.timer)
      }
    })
  }

  /* ---------------- 持久化 ---------------- */

  static _saveOutbox() {
    try {
      fs.writeFileSync(this.outboxPath(), JSON.stringify(this._outbox, null, 2))
    } catch {
      /* 忽略 */
    }
  }

  static _savePeers() {
    try {
      const list = []
      for (const [, info] of this._peers) {
        list.push({ nodeId: info.nodeId, name: info.name, pub: info.pub, lastSeen: info.lastSeen })
      }
      fs.writeFileSync(this.peersPath(), JSON.stringify(list, null, 2))
    } catch {
      /* 忽略 */
    }
  }
}

export default PrivateChatService
