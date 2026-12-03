/* 时段配色：按小时选择强调色，只改强调色，不动背景与布局 */
(async function () {
  const zpc = window.zpc
  const palettes = [
    { from: 0, to: 6, accent: '#7C3AED', label: '深夜紫' },
    { from: 6, to: 12, accent: '#4C8BF5', label: '晨间蓝' },
    { from: 12, to: 18, accent: '#8B5CF6', label: '午后紫' },
    { from: 18, to: 24, accent: '#10B981', label: '夜间绿' }
  ]
  const hour = new Date().getHours()
  const picked = palettes.find((p) => hour >= p.from && hour < p.to) || palettes[0]
  try {
    await zpc.ui.setTheme({ accent: picked.accent })
    await zpc.ui.toast('已应用「' + picked.label + '」强调色 ' + picked.accent)
  } catch (err) {
    console.error('[accent-clock]', err)
  }
})()
