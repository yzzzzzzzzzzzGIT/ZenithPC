/* 实例速览：只读演示，不修改任何启动器数据 */
(async function () {
  const zpc = window.zpc
  try {
    const instances = await zpc.launcher.listInstances()
    const list = Array.isArray(instances) ? instances : []
    const names = list
      .map((item) => item.name || item.id)
      .filter(Boolean)
      .slice(0, 3)
    let text = '实例速览：还没有安装任何版本'
    if (list.length) {
      text = '实例速览：共 ' + list.length + ' 个版本'
      if (names.length) {
        text += '（' + names.join('、') + (list.length > names.length ? ' 等' : '') + '）'
      }
    }
    await zpc.ui.toast(text)
  } catch (err) {
    console.error('[instance-summary]', err)
  }
})()
