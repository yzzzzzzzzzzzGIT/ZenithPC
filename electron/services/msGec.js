/**
 * Edge「大声朗读」接口 Sec-MS-GEC v2 签名生成器。
 *
 * 微软在 2025-10 之后要求 WebSocket 请求携带 v2 签名：
 *   Sec-MS-GEC = <8 字节自定义摘要>-<输入串的 SHA-256>
 * 输入串 = 以 100ns 为单位、按 5 分钟取整的 Windows 时间戳 + TrustedClientToken。
 *
 * 下方哈希实现为社区逆向得到的等价算法（纯计算，无外部依赖）。
 */

const B = 0xFFFFFFFFn
  , F = 0x100000001n
  , H = [1779033703, 3144134277, 1013904242, 2773480762, 1359893119, 2600822924, 528734635, 1541459225]
  , k = [4255104674, 2435071207, 3192492180, 3442351626, 1811967817, 79508907, 4272990180, 66059218]
  , W = [3945054110, 358115615, 2696978146, 217723578, 2787307148, 3520959633, 3235718560, 4192668342, 4039316851, 1884868174, 1904797190, 15051571, 3529027680, 1920361828]
  , T = [1116352408, 1899447441, 3049323471, 3921009573, 961987163, 1508970993, 2453635748, 2870763221, 3624381080, 310598401, 607225278, 1426881987, 1925078388, 2162078206, 2614888103, 3248222580, 3835390401, 4022224774, 264347078, 604807628, 770255983, 1249150122, 1555081692, 1996064986, 2554220882, 2821834349, 2952996808, 3210313671, 3336571891, 3584528711, 113926993, 338241895, 666307205, 773529912, 1294757372, 1396182291, 1695183700, 1986661051, 2177026350, 2456956037, 2730485921, 2820302411, 3259730800, 3345764771, 3516065817, 3600352804, 4094571909, 275423344, 430227734, 506948616, 659060556, 883997877, 958139571, 1322822218, 1537002063, 1747873779, 1955562222, 2024104815, 2227730452, 2361852424, 2428436474, 2756734187, 3204031479, 3329325298]
  , U = 3386640039
  , V = [...T.slice(0, 14), U, ...T.slice(15)]
  , b = 94112640
  , G = 758464
  , y = [[3895366065, 3005677776], [1155409094, 2296378653], [1005282748, 693190712], [3365689651, 3005795295], [2367603217, 3557143765], [827258325, 652566332], [3911487921, 1618477510], [4037392853, 2192753147], [101076211, 4199654362], [3665427040, 545047652], [3201434976, 1010595059], [2314848760, 3536931681], [905590982, 3137643201], [3410617286, 3311559015]]
  , $ = 2190031155
  , P = 4076407578
  , v = 186253312;
function M() {
    return new Date().toUTCString().replace("GMT", "GMT+0000 (Coordinated Universal Time)")
}
function p(n) {
    return n = n >>> 0,
    (n << 16 | n >>> 16) >>> 0
}
function j(n) {
    const r = (4 - n.length % 4) % 4
      , o = new Uint8Array(n.length + r);
    o.set(n);
    const s = new DataView(o.buffer)
      , t = [];
    for (let e = 0; e < o.length; e += 4)
        t.push(s.getUint32(e, !0));
    return t.length % 2 && t.push(0),
    t
}
function _(n) {
    return (n >>> 7 ^ n << 25 ^ n >>> 18 ^ n << 14 ^ n >>> 3) >>> 0
}
function w(n) {
    return (n >>> 17 ^ n << 15 ^ n >>> 19 ^ n << 13 ^ n >>> 10) >>> 0
}
function O(n, r, o=0) {
    let s = BigInt(n[0])
      , t = BigInt(n[1])
      , e = BigInt(n[2])
      , x = BigInt(n[3])
      , u = BigInt(n[4])
      , l = BigInt(n[5])
      , c = BigInt(n[6])
      , C = BigInt(n[7]);
    const a = (o === 14 ? V : T).map(BigInt)
      , A = r.map(BigInt)
      , f = Math.min(64, Math.floor((o + 7) / 8) * 8);
    for (let E = o; E < f; E++) {
        const h = u * F
          , i = s * F
          , d = C + (h >> 6n ^ h >> 11n ^ h >> 25n) + (c ^ u & (l ^ c)) + a[E] + A[E]
          , m = (i >> 2n ^ i >> 13n ^ i >> 22n) + (s & t | e & (s | t))
          , L = d + m & B
          , R = x + d & B;
        x = e,
        e = t,
        t = s,
        s = L,
        C = c,
        c = l,
        l = u,
        u = R
    }
    for (let E = f; E < 64; E += 8) {
        let h = u * F
          , i = s * F
          , d = C + (h >> 6n ^ h >> 11n ^ h >> 25n) + (c ^ u & (l ^ c)) + a[E] + A[E];
        x = x + d & B,
        C = d + (i >> 2n ^ i >> 13n ^ i >> 22n) + (s & t | e & (s | t)) & B,
        h = x * F,
        i = C * F,
        d = c + (h >> 6n ^ h >> 11n ^ h >> 25n) + (l ^ x & (u ^ l)) + a[E + 1] + A[E + 1],
        e = e + d & B,
        c = d + (i >> 2n ^ i >> 13n ^ i >> 22n) + (C & s | t & (C | s)) & B,
        h = e * F,
        i = c * F,
        d = l + (h >> 6n ^ h >> 11n ^ h >> 25n) + (u ^ e & (x ^ u)) + a[E + 2] + A[E + 2],
        t = t + d & B,
        l = d + (i >> 2n ^ i >> 13n ^ i >> 22n) + (c & C | s & (c | C)) & B,
        h = t * F,
        i = l * F,
        d = u + (h >> 6n ^ h >> 11n ^ h >> 25n) + (x ^ t & (e ^ x)) + a[E + 3] + A[E + 3],
        s = s + d & B,
        u = d + (i >> 2n ^ i >> 13n ^ i >> 22n) + (l & c | C & (l | c)) & B,
        h = s * F,
        i = u * F,
        d = x + (h >> 6n ^ h >> 11n ^ h >> 25n) + (e ^ s & (t ^ e)) + a[E + 4] + A[E + 4],
        C = C + d & B,
        x = d + (i >> 2n ^ i >> 13n ^ i >> 22n) + (u & l | c & (u | l)) & B,
        h = C * F,
        i = x * F,
        d = e + (h >> 6n ^ h >> 11n ^ h >> 25n) + (t ^ C & (s ^ t)) + a[E + 5] + A[E + 5],
        c = c + d & B,
        e = d + (i >> 2n ^ i >> 13n ^ i >> 22n) + (x & u | l & (x | u)) & B,
        h = c * F,
        i = e * F,
        d = t + (h >> 6n ^ h >> 11n ^ h >> 25n) + (s ^ c & (C ^ s)) + a[E + 6] + A[E + 6],
        l = l + d & B,
        t = d + (i >> 2n ^ i >> 13n ^ i >> 22n) + (e & x | u & (e | x)) & B,
        h = l * F,
        i = t * F,
        d = s + (h >> 6n ^ h >> 11n ^ h >> 25n) + (C ^ l & (c ^ C)) + a[E + 7] + A[E + 7],
        u = u + d & B,
        s = d + (i >> 2n ^ i >> 13n ^ i >> 22n) + (t & e | x & (t | e)) & B
    }
    return [s, t, e, x, u, l, c, C].map(Number)
}
function N(n, r=16) {
    for (let o = r; o < 64; o++) {
        const s = n[o - 2]
          , t = n[o - 15]
          , e = (s >>> 17 ^ s << 15 ^ s >>> 19 ^ s << 13 ^ s >>> 10) >>> 0
          , x = (t >>> 7 ^ t << 25 ^ t >>> 18 ^ t << 14 ^ t >>> 3) >>> 0;
        n.push(e + n[o - 7] + x + n[o - 16] >>> 0)
    }
}
function J(n) {
    const r = (t, e) => (t[e] << 24 | t[e + 1] << 16 | t[e + 2] << 8 | t[e + 3]) >>> 0
      , o = new Array(14).fill(0);
    o[14] = (n[0] << 16 | n[1] << 8 | n[2]) >>> 0,
    o[15] = r(n, 3);
    for (let t = 16; t < 30; t++) {
        let e = W[t - 16];
        t - 2 >= 14 && (e += t === 16 ? w(o[t - 2]) ^ G : w(o[t - 2])),
        t - 7 >= 14 && (e += o[t - 7]),
        t - 15 >= 14 && (e += t === 29 ? _(o[t - 15]) ^ b : _(o[t - 15])),
        o.push(e >>> 0)
    }
    o.push(w(o[28]) + o[23] + _(o[15]) + o[14] + U - T[14] >>> 0),
    N(o, 31);
    const s = O(k, o, 14);
    return H.map( (t, e) => t + s[e] >>> 0)
}
function K(n) {
    if (n.length < 7)
        throw new Error("Token salt must contain at least seven bytes");
    const r = 57 + n.length
      , o = ((55 - r) % 64 + 64) % 64
      , s = new Uint8Array(n.length - 7 + 1 + o + 8);
    s.set(n.subarray(7), 0),
    s[n.length - 7] = 128;
    const t = new DataView(s.buffer);
    t.setBigUint64(s.length - 8, BigInt(r) * 8n, !1);
    let e = J(n.subarray(0, 7));
    for (let l = 0; l < s.length; l += 64) {
        const c = [];
        for (let a = 0; a < 16; a++)
            c.push(t.getUint32(l + a * 4, !1));
        N(c);
        const C = O(e, c);
        e = e.map( (a, A) => a + C[A] >>> 0)
    }
    const x = new Uint8Array(32)
      , u = new DataView(x.buffer);
    return e.forEach( (l, c) => u.setUint32(c * 4, l, !1)),
    x
}
function X(n, r) {
    const o = new DataView(r.buffer,r.byteOffset,r.byteLength)
      , s = (o.getUint32(0, !0) | 1) >>> 0
      , t = (o.getUint32(4, !0) | 1) >>> 0
      , e = [Math.imul(s, $) >>> 0, Math.imul(t, $) >>> 0]
      , x = y.map( ([f], E) => Math.imul(f, e[E % 2]) >>> 0)
      , u = y.map( ([,f]) => f)
      , l = new Uint8Array(n.length + 1);
    l.set(n, 1),
    j(l).forEach( (f, E) => {
        let h = Math.imul(f, E % 2 === 0 ? s : t) >>> 0
          , i = Math.imul(p(f), E % 2 === 0 ? 4010109435 : 3273069531) >>> 0;
        E === 0 && (h = h + (Math.imul(P, e[0]) >>> 0) >>> 0,
        i = i + v >>> 0),
        x.push(h),
        u.push(i)
    }
    );
    let c = 0
      , C = 0
      , a = 0
      , A = 0;
    for (let f = 0; f < x.length; f += 2) {
        const E = x[f]
          , h = x[f + 1];
        let i = p(u[f] + E >>> 0)
          , d = Math.imul(i, 1995771700) >>> 0;
        c = c + ((Math.imul(p(d), 3287280279) >>> 0) + d) >>> 0,
        i = p(u[f + 1] + h >>> 0),
        d = Math.imul(i, 411160124) >>> 0,
        C = (Math.imul(p(d), 901586633) >>> 0) + d >>> 0,
        c = c + C >>> 0,
        a = (Math.imul(a, s) >>> 0) + E >>> 0,
        a = Math.imul(p(a), 3482890513) >>> 0,
        a = Math.imul(p(a), 2265471903) >>> 0,
        a = Math.imul(p(a), 315537773) >>> 0,
        a = Math.imul(p(a), 629022083) >>> 0,
        A = A + a >>> 0;
        let m = (Math.imul(a, t) >>> 0) + h >>> 0;
        m = Math.imul(p(m), 2725517045) >>> 0,
        m = Math.imul(p(m), 3548616447) >>> 0,
        a = Math.imul(p(Math.imul(p(m), 2090019721) >>> 0), 3215236969) >>> 0,
        A = A + a >>> 0
    }
    return [(C ^ a) >>> 0, (c ^ A) >>> 0]
}
function z(n) {
    return Array.from(n).map(r => r.toString(16).padStart(2, "0")).join("").toUpperCase()
}
function I(n) {
    return [n & 255, n >>> 8 & 255, n >>> 16 & 255, n >>> 24 & 255].map(r => r.toString(16).padStart(2, "0")).join("")
}
function q(n) {
    const r = new TextEncoder().encode(n)
      , o = K(r)
      , [s,t] = X(r, o);
    return `${(I(s) + I(t)).toUpperCase()}-${z(o)}`
}

const WIN_EPOCH = 11644473600
const TRUSTED_CLIENT_TOKEN = '6A5AA1D4EAFF4E9FB37E23D68491D6F4'

/** 生成当前时间片的 Sec-MS-GEC */
export function generateSecMsGec(offsetSec = 0) {
  let ticks = Math.floor(Date.now() / 1e3) + WIN_EPOCH + offsetSec
  ticks -= ticks % 300
  ticks *= 1e9 / 100
  return q(`${Math.round(ticks)}${TRUSTED_CLIENT_TOKEN}`)
}

export { TRUSTED_CLIENT_TOKEN }
