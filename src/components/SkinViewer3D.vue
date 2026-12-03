<template>
  <div class="sv3d" :style="wrapStyle">
    <canvas
      ref="canvasEl"
      class="sv3d-canvas"
      :style="{ width: size + 'px', height: size + 'px', cursor: interactive ? 'grab' : 'default' }"
      @mousedown="onDown"
      @wheel.prevent="onWheel"
    ></canvas>
  </div>
</template>

<script setup>
/**
 * 3D 皮肤渲染组件
 *
 * 说明：
 *  - 不依赖 three.js / WebGL：用 canvas 2D 手写正交投影 + 仿射变换（ctx.setTransform + drawImage）。
 *  - 采用标准 64x64 皮肤 UV 布局，逐面把纹理矩形映射到投影后的平行四边形上。
 *  - 禁止使用 getImageData（远端皮肤无 CORS 会污染画布），只允许 drawImage。
 *  - 叠加层（帽子 / 外套 / 袖子 / 裤腿）以略微外扩的包围盒 + 正常 alpha 绘制。
 */
import { ref, computed, onMounted, onBeforeUnmount, watch, nextTick } from 'vue'

const props = defineProps({
  // 本地路径 / file:// / https:// / data:
  skin: { type: String, default: '' },
  // classic | slim
  model: { type: String, default: 'classic' },
  // head | body | full
  mode: { type: String, default: 'full' },
  // 渲染边长（CSS 像素）
  size: { type: Number, default: 160 },
  // 初始水平角（弧度）
  yaw: { type: Number, default: 0.5 },
  // 初始俯仰角（弧度）
  pitch: { type: Number, default: 0.12 },
  // 自动旋转
  autoRotate: { type: Boolean, default: false },
  // 交互（拖拽旋转 / 滚轮缩放）
  interactive: { type: Boolean, default: false },
  // 背景色，默认透明
  background: { type: String, default: '' }
})

const emit = defineEmits(['loaded', 'error'])

const canvasEl = ref(null)

/* ---------- 视图参数 ---------- */
const VIEW = {
  head: { span: 16, focusY: 12 },
  body: { span: 26, focusY: 6 },
  full: { span: 38, focusY: 0 }
}

/* ---------- 交互状态 ---------- */
const yaw = ref(props.yaw)
const pitch = ref(props.pitch)
const zoom = ref(1)
let dragging = false
let lastX = 0
let lastY = 0

/* ---------- 皮肤图片 ---------- */
let image = null
let imageReady = false
let loadToken = 0

/** 与 SkinHead.vue 相同的路径归一化策略 */
function toUrl(p) {
  if (!p) return ''
  if (/^(https?|file|data):/i.test(p)) return p
  return 'file:///' + String(p).replace(/\\/g, '/')
}

/* ---------- UV 布局工具 ---------- */
/**
 * 按标准 MC 展开图计算六面 UV。
 * @param {number} bx 展开区左上角 x
 * @param {number} by 展开区左上角 y
 * @param {number} w 宽（纹理像素）
 * @param {number} h 高
 * @param {number} d 深
 * @returns {Record<string, number[]>} 每面 [u, v, uw, vh]
 */
function boxUV(bx, by, w, h, d) {
  return {
    top: [bx + d, by, w, d],
    bottom: [bx + d + w, by, w, d],
    right: [bx, by + d, d, h],
    front: [bx + d, by + d, w, h],
    left: [bx + d + w, by + d, d, h],
    back: [bx + d + w + d, by + d, w, h]
  }
}

/* ---------- 部件定义 ---------- */
const HEAD_UV = boxUV(0, 0, 8, 8, 8)
const HEAD_UV_OV = boxUV(32, 0, 8, 8, 8)
const BODY_UV = boxUV(16, 16, 8, 12, 4)
const BODY_UV_OV = boxUV(16, 32, 8, 12, 4)
const ARM_R_UV = boxUV(40, 16, 4, 12, 4)
const ARM_R_UV_OV = boxUV(40, 32, 4, 12, 4)
const ARM_L_UV = boxUV(32, 48, 4, 12, 4)
const ARM_L_UV_OV = boxUV(48, 48, 4, 12, 4)
const LEG_R_UV = boxUV(0, 16, 4, 12, 4)
const LEG_R_UV_OV = boxUV(0, 32, 4, 12, 4)
const LEG_L_UV = boxUV(16, 48, 4, 12, 4)
const LEG_L_UV_OV = boxUV(0, 48, 4, 12, 4)
// slim 手臂（宽 3px）
const ARM_R_UV_SLIM = boxUV(40, 16, 3, 12, 4)
const ARM_R_UV_SLIM_OV = boxUV(40, 32, 3, 12, 4)
const ARM_L_UV_SLIM = boxUV(32, 48, 3, 12, 4)
const ARM_L_UV_SLIM_OV = boxUV(48, 48, 3, 12, 4)

/**
 * 构造部件列表。
 * 模型坐标系：+x 屏幕右，+y 上，+z 朝观察者；1 单位 = 1 皮肤像素。
 */
function buildParts() {
  const slim = props.model === 'slim'
  const armW = slim ? 3 : 4
  const armR = slim ? ARM_R_UV_SLIM : ARM_R_UV
  const armROv = slim ? ARM_R_UV_SLIM_OV : ARM_R_UV_OV
  const armL = slim ? ARM_L_UV_SLIM : ARM_L_UV
  const armLOv = slim ? ARM_L_UV_SLIM_OV : ARM_L_UV_OV

  const all = [
    {
      name: 'head',
      box: { x0: -4, x1: 4, y0: 8, y1: 16, z0: -4, z1: 4 },
      uv: HEAD_UV,
      uvOv: HEAD_UV_OV,
      inflate: 0.5
    },
    {
      name: 'body',
      box: { x0: -4, x1: 4, y0: -4, y1: 8, z0: -2, z1: 2 },
      uv: BODY_UV,
      uvOv: BODY_UV_OV,
      inflate: 0.25
    },
    {
      name: 'armR',
      box: { x0: -4 - armW, x1: -4, y0: -4, y1: 8, z0: -2, z1: 2 },
      uv: armR,
      uvOv: armROv,
      inflate: 0.25
    },
    {
      name: 'armL',
      box: { x0: 4, x1: 4 + armW, y0: -4, y1: 8, z0: -2, z1: 2 },
      uv: armL,
      uvOv: armLOv,
      inflate: 0.25
    },
    {
      name: 'legR',
      box: { x0: -4, x1: 0, y0: -16, y1: -4, z0: -2, z1: 2 },
      uv: LEG_R_UV,
      uvOv: LEG_R_UV_OV,
      inflate: 0.25
    },
    {
      name: 'legL',
      box: { x0: 0, x1: 4, y0: -16, y1: -4, z0: -2, z1: 2 },
      uv: LEG_L_UV,
      uvOv: LEG_L_UV_OV,
      inflate: 0.25
    }
  ]

  if (props.mode === 'head') return all.filter((p) => p.name === 'head')
  if (props.mode === 'body') return all.filter((p) => p.name !== 'legR' && p.name !== 'legL')
  return all
}

/* ---------- 投影 ---------- */
function project(x, y, z) {
  const ca = Math.cos(yaw.value)
  const sa = Math.sin(yaw.value)
  const cb = Math.cos(pitch.value)
  const sb = Math.sin(pitch.value)
  const x1 = x * ca + z * sa
  const z1 = -x * sa + z * ca
  const y2 = y * cb - z1 * sb
  const z2 = y * sb + z1 * cb
  return { x: x1, y: y2, z: z2 }
}

/** 单面的 4 个 3D 角点（顺序：纹理左上、右上、右下、左下） */
function faceCorners(box, face) {
  const { x0, x1, y0, y1, z0, z1 } = box
  switch (face) {
    case 'front': // +z，观察者在 +z
      return [
        [x0, y1, z1],
        [x1, y1, z1],
        [x1, y0, z1],
        [x0, y0, z1]
      ]
    case 'back': // -z
      return [
        [x1, y1, z0],
        [x0, y1, z0],
        [x0, y0, z0],
        [x1, y0, z0]
      ]
    case 'right': // +x
      return [
        [x1, y1, z1],
        [x1, y1, z0],
        [x1, y0, z0],
        [x1, y0, z1]
      ]
    case 'left': // -x
      return [
        [x0, y1, z0],
        [x0, y1, z1],
        [x0, y0, z1],
        [x0, y0, z0]
      ]
    case 'top': // +y
      return [
        [x0, y1, z1],
        [x1, y1, z1],
        [x1, y1, z0],
        [x0, y1, z0]
      ]
    default: // bottom
      return [
        [x0, y0, z1],
        [x1, y0, z1],
        [x1, y0, z0],
        [x0, y0, z0]
      ]
  }
}

/** 面法线方向（用于光照） */
const FACE_SHADE = {
  top: 1.0,
  bottom: 0.5,
  front: 0.86,
  back: 0.62,
  right: 0.72,
  left: 0.72
}

/** 膨胀包围盒（叠加层用） */
function inflateBox(box, d) {
  return {
    x0: box.x0 - d,
    x1: box.x1 + d,
    y0: box.y0 - d,
    y1: box.y1 + d,
    z0: box.z0 - d,
    z1: box.z1 + d
  }
}

/* ---------- 绘制 ---------- */
function drawPlaceholder(ctx, W) {
  // 简易史蒂夫占位：肤色块
  ctx.fillStyle = '#8a5a3b'
  ctx.fillRect(0, 0, W, W)
  ctx.fillStyle = '#b98a63'
  ctx.fillRect(W * 0.3, W * 0.28, W * 0.4, W * 0.4)
}

function collectFaces() {
  const parts = buildParts()
  const faces = []
  for (const part of parts) {
    const layers = [
      { box: part.box, uv: part.uv, overlay: false },
      { box: inflateBox(part.box, part.inflate), uv: part.uvOv, overlay: true }
    ]
    for (const layer of layers) {
      for (const face of ['top', 'bottom', 'right', 'left', 'front', 'back']) {
        const corners = faceCorners(layer.box, face)
        const proj = corners.map((c) => project(c[0], c[1], c[2]))
        const depth = (proj[0].z + proj[1].z + proj[2].z + proj[3].z) / 4
        faces.push({ proj, uv: layer.uv[face], overlay: layer.overlay, shade: FACE_SHADE[face], depth })
      }
    }
  }
  // 远到近
  faces.sort((a, b) => a.depth - b.depth)
  return faces
}

function render() {
  const canvas = canvasEl.value
  if (!canvas) return
  const size = Math.max(32, props.size)
  const dpr = window.devicePixelRatio || 1
  if (canvas.width !== Math.round(size * dpr)) {
    canvas.width = Math.round(size * dpr)
    canvas.height = Math.round(size * dpr)
  }
  const ctx = canvas.getContext('2d')
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.clearRect(0, 0, canvas.width, canvas.height)
  if (props.background) {
    ctx.fillStyle = props.background
    ctx.fillRect(0, 0, canvas.width, canvas.height)
  }
  ctx.imageSmoothingEnabled = false

  if (!imageReady || !image) {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    drawPlaceholder(ctx, size)
    return
  }

  const view = VIEW[props.mode] || VIEW.full
  const scale = (size / view.span) * zoom.value
  const cx = size / 2
  const cy = size / 2
  const base = dpr

  const faces = collectFaces()
  for (const f of faces) {
    const p = f.proj
    // 屏幕坐标（CSS px）
    const sp = p.map((q) => ({
      x: cx + q.x * scale,
      y: cy - (q.y - view.focusY) * scale
    }))
    // UV 基准是 64×64；高清皮肤（128/256/512）需按比例缩放，
    // 否则会取到错误区域（表现为头像/模型贴图错位、显示成侧面）。
    const uvScale = image.width >= 64 ? image.width / 64 : 1
    const [u0, v0, uw0, vh0] = f.uv
    const u = u0 * uvScale
    const v = v0 * uvScale
    const uw = uw0 * uvScale
    const vh = vh0 * uvScale
    if (!uw || !vh) continue
    // 仿射：纹理空间 → 屏幕空间（平行四边形）
    const du = uw
    const dv = vh
    const a = ((sp[1].x - sp[0].x) / du) * base
    const b = ((sp[1].y - sp[0].y) / du) * base
    const c = ((sp[3].x - sp[0].x) / dv) * base
    const d = ((sp[3].y - sp[0].y) / dv) * base
    const e = (sp[0].x - (a * u) / base - (c * v) / base) * base
    const f2 = (sp[0].y - (b * u) / base - (d * v) / base) * base
    ctx.setTransform(a, b, c, d, e, f2)
    ctx.globalAlpha = f.overlay ? 1 : 1
    try {
      ctx.drawImage(image, u, v, uw, vh, u, v, uw, vh)
    } catch {
      /* 忽略单面绘制异常 */
    }
    // 光照：用半透明黑覆盖同区域
    if (f.shade < 1) {
      ctx.globalAlpha = (1 - f.shade) * (f.overlay ? 0.7 : 1)
      ctx.fillStyle = '#000'
      ctx.fillRect(u, v, uw, vh)
    }
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.globalAlpha = 1
}

/* ---------- 动画 ---------- */
let rafId = 0
function loop() {
  if (props.autoRotate && !dragging) {
    yaw.value += 0.012
    render()
  }
  rafId = requestAnimationFrame(loop)
}
function startLoop() {
  if (rafId) return
  rafId = requestAnimationFrame(loop)
}
function stopLoop() {
  if (rafId) {
    cancelAnimationFrame(rafId)
    rafId = 0
  }
}

/* ---------- 图片加载 ---------- */
function load() {
  const url = toUrl(props.skin)
  imageReady = false
  if (!url) {
    image = null
    render()
    return
  }
  const token = ++loadToken
  const img = new Image()
  img.crossOrigin = 'anonymous'
  img.onload = () => {
    if (token !== loadToken) return
    image = img
    imageReady = true
    render()
    emit('loaded')
  }
  img.onerror = () => {
    if (token !== loadToken) return
    image = null
    imageReady = false
    render()
    emit('error')
  }
  img.src = url
}

/* ---------- 交互 ---------- */
function onDown(e) {
  if (!props.interactive) return
  dragging = true
  lastX = e.clientX
  lastY = e.clientY
  window.addEventListener('mousemove', onMove)
  window.addEventListener('mouseup', onUp)
}
function onMove(e) {
  if (!dragging) return
  const dx = e.clientX - lastX
  const dy = e.clientY - lastY
  lastX = e.clientX
  lastY = e.clientY
  yaw.value += dx * 0.01
  pitch.value = Math.max(-1.2, Math.min(1.2, pitch.value + dy * 0.01))
  render()
}
function onUp() {
  dragging = false
  window.removeEventListener('mousemove', onMove)
  window.removeEventListener('mouseup', onUp)
}
function onWheel(e) {
  if (!props.interactive) return
  const next = zoom.value * (e.deltaY > 0 ? 0.92 : 1.08)
  zoom.value = Math.max(0.5, Math.min(3, next))
  render()
}

/* ---------- 生命周期 ---------- */
onMounted(() => {
  load()
  if (props.autoRotate) startLoop()
})
onBeforeUnmount(() => {
  stopLoop()
  window.removeEventListener('mousemove', onMove)
  window.removeEventListener('mouseup', onUp)
})
watch(() => props.skin, () => nextTick(load))
watch(() => props.model, () => render())
watch(() => props.mode, () => render())
watch(() => props.size, () => render())
watch(() => props.background, () => render())
watch(
  () => props.autoRotate,
  (v) => (v ? startLoop() : stopLoop())
)

const wrapStyle = computed(() => ({
  width: props.size + 'px',
  height: props.size + 'px'
}))

defineExpose({
  toDataURL: () => (canvasEl.value ? canvasEl.value.toDataURL('image/png') : ''),
  redraw: render
})
</script>

<style scoped>
.sv3d {
  display: inline-flex;
  align-items: center;
  justify-content: center;
}
.sv3d-canvas {
  display: block;
  image-rendering: pixelated;
  image-rendering: crisp-edges;
}
</style>
