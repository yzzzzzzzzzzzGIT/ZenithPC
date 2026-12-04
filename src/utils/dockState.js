/**
 * 右下角下载坞的纯逻辑。
 *
 * 抽出来单独放：一是「什么时候该自动展开」原来写死在进度回调里，
 * 每次进度推送都会把面板重新拉开（用户点收起后下一帧又弹回来）；
 * 二是这些判断可以脱离 Vue 直接跑自检脚本。
 */

/** 是否属于「进行中」的任务（会持续推送进度） */
export function isActiveTask(task) {
  return !!task && (task.status === 'downloading' || task.status === 'paused')
}

/** 过滤出进行中的任务 */
export function activeTasks(tasks) {
  return (tasks || []).filter(isActiveTask)
}

/**
 * 找出「这次推送里新出现的进行中任务」。
 * 只有新任务才值得把面板自动拉开；老任务的进度更新不能动用户的展开状态。
 *
 * @param {Array} tasks 本次推送的完整任务列表
 * @param {Set<string>} knownIds 之前已经见过的任务 id
 * @returns {{fresh: Array, known: Set<string>}}
 */
export function collectFreshTasks(tasks, knownIds) {
  const list = tasks || []
  const seen = knownIds instanceof Set ? knownIds : new Set()
  const fresh = list.filter((t) => !seen.has(t?.id) && isActiveTask(t))
  return { fresh, known: new Set(list.map((t) => t?.id).filter(Boolean)) }
}
