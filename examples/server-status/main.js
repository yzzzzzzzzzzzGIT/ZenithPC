/**
 * 官方示例插件：服务器状态
 *
 * 演示内容：
 * 1. 只申请最小权限：ui.toast + network.http:api.mcsrvstat.us
 * 2. 通过 zpc.network.fetch 访问白名单域名
 * 3. 用 zpc.ui.toast 向用户反馈结果
 *
 * 注意：插件运行在无 same-origin 的 sandbox iframe 中，
 * 不能直接访问宿主 DOM，也不能使用 localStorage。
 */
;(function () {
  const HOST = 'mc.hypixel.net'
  const INTERVAL = 10 * 60 * 1000

  async function poll() {
    try {
      const res = await window.zpc.network.fetch('https://api.mcsrvstat.us/2/' + HOST, { method: 'GET' })
      if (res.status !== 200) throw new Error('HTTP ' + res.status)
      const data = JSON.parse(res.text)
      if (data.online) {
        const online = data.players && data.players.online != null ? data.players.online : '?'
        const max = data.players && data.players.max != null ? data.players.max : '?'
        window.zpc.ui.toast('🟢 ' + (data.hostname || HOST) + ' 在线：' + online + '/' + max + ' 人')
      } else {
        window.zpc.ui.toast('🔴 ' + HOST + ' 当前离线')
      }
    } catch (e) {
      console.error('[server-status] 查询失败：', e)
    }
  }

  poll()
  setInterval(poll, INTERVAL)
})()
