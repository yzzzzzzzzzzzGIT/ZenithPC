/**
 * dockState 自检：`node scripts/check-dock-state.mjs`
 *
 * 守的是这次修的 bug —— 进度推送不能把用户收起的面板重新拉开。
 */
import { collectFreshTasks, activeTasks, isActiveTask } from '../src/utils/dockState.js'

const assert = (cond, msg) => {
  if (!cond) {
    console.error('FAIL:', msg)
    process.exit(1)
  }
}

// 1) 进行中判定
assert(isActiveTask({ status: 'downloading' }), 'downloading 算进行中')
assert(isActiveTask({ status: 'paused' }), 'paused 算进行中')
assert(!isActiveTask({ status: 'completed' }), 'completed 不算进行中')
assert(!isActiveTask(null), 'null 不算进行中')

// 2) 首次推送：任务全是新的 → 值得自动展开
{
  const tasks = [{ id: 'a', status: 'downloading', progress: 1 }]
  const r = collectFreshTasks(tasks, new Set())
  assert(r.fresh.length === 1, '首个任务应判为新任务')
  assert(r.fresh[0].id === 'a', '新任务 id 正确')
  assert(r.known.has('a'), '已知集合应记录新 id')
}

// 3) 同一任务的后续进度推送：不再算新，面板不该被重新拉开
{
  const known = new Set(['a'])
  for (const pct of [5, 30, 60, 99]) {
    const tasks = [{ id: 'a', status: 'downloading', progress: pct }]
    const r = collectFreshTasks(tasks, known)
    assert(r.fresh.length === 0, `进度 ${pct}% 不应再触发自动展开`)
  }
}

// 4) 已结束的任务不算新任务（避免刷新时把已完成任务当新任务弹面板）
{
  const r = collectFreshTasks([{ id: 'b', status: 'completed' }], new Set())
  assert(r.fresh.length === 0, 'completed 任务不触发展开')
}

// 5) 混合：老任务 + 新任务 → 只挑出新的
{
  const known = new Set(['a'])
  const tasks = [
    { id: 'a', status: 'downloading', progress: 50 },
    { id: 'c', status: 'downloading', progress: 0 }
  ]
  const r = collectFreshTasks(tasks, known)
  assert(r.fresh.length === 1 && r.fresh[0].id === 'c', '只挑出新任务 c')
  assert(r.known.size === 2, '已知集合更新为 2 个')
}

// 6) 进行中统计（角标数字）
{
  const n = activeTasks([
    { id: 'a', status: 'downloading' },
    { id: 'b', status: 'paused' },
    { id: 'c', status: 'completed' },
    { id: 'd', status: 'failed' }
  ]).length
  assert(n === 2, '角标只数进行中的 2 个')
}

// 7) 空输入不炸
{
  assert(collectFreshTasks(null, null).fresh.length === 0, 'null 任务列表安全')
  assert(collectFreshTasks([], new Set()).known.size === 0, '空列表安全')
}

console.log('dockState 自检通过')
