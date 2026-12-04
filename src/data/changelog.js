/**
 * 更新日志
 *
 * 新增版本时：在数组最前面插入一条，并把 src/version.js 的 APP_VERSION 改成同一个版本号。
 * 弹窗只在「本地记录的已读版本 ≠ APP_VERSION」时显示一次。
 */
export const CHANGELOG = [
  {
    version: '1.1.0.2',
    date: '2026-12-04',
    zh: [
      '修复右下角下载坞：下载中收起后会被进度推送立刻弹回来',
      '下载坞改为多路径渲染（独立层 / 窗口内嵌，设置页可切换）',
      '下载坞新增收起按钮与进行中任务角标',
      '修复右下角下载按钮周围的方形模糊色块',
      '统一 Apple 风格圆角：窗口、卡片、控件圆角全部对齐',
      '修复液态玻璃主题下圆角边缘的阶梯状硬边',
      '液态玻璃主题下所有控件改为毛玻璃，且不再逐个加边框',
      '修复明亮白主题下卡片圆角外侧的脏阴影',
      '侧栏收窄并新增折叠开关，窗口圆角更克制',
      '新增弹簧式过渡曲线，按钮 / 开关 / 面板切换更顺滑',
      '液态玻璃主题移至主题列表末位'
    ],
    en: [
      'Fixed the download dock reopening itself on every progress push after collapsing',
      'Download dock now renders on multiple paths (separate layer / inline, switchable in Settings)',
      'Added a collapse button and an in-progress badge to the download dock',
      'Fixed the square blur patch around the download button',
      'Unified Apple-style corner radii across window, cards and controls',
      'Fixed stair-step edges on rounded corners in liquid glass',
      'All controls use frosted glass in liquid glass, without per-item borders',
      'Fixed dirty shadow outside card corners in the light theme',
      'Narrower sidebar with a collapse toggle; more restrained window radius',
      'Added spring easing for buttons, switches and panel transitions',
      'Moved the liquid glass theme to the end of the theme list'
    ]
  },
  {
    version: '1.1.0',
    date: '2026-11-22',
    zh: [
      '「更多」页新增「测试」分区，私人聊天入口移至此处',
      '新增 AI 句级润色：在输入框中选中文字后按 Alt+P',
      'AI 密钥改为加密存储，客户端不再保留明文',
      '优化「更多」页与面板切换的过渡动画',
      '全新的液态玻璃界面风格',
      '修复若干输入与显示细节问题'
    ],
    en: [
      'Added a "Test" section in More; private chat entry moved there',
      'New AI sentence polish: select text in an input and press Alt+P',
      'AI key is now stored encrypted; no plaintext left in the client',
      'Polished transitions on the More page and between panels',
      'All-new liquid glass interface',
      'Fixed several input and rendering details'
    ]
  },
  {
    version: '1.0.0',
    date: '2026-09-22',
    zh: [
      'ZenithPC 首个正式版本',
      '支持 Minecraft 启动、版本下载与账户登录',
      '提供工具箱、实验室、联机与个性化页面'
    ],
    en: [
      'First stable release of ZenithPC',
      'Minecraft launching, version downloads and account login',
      'Toolbox, Lab, Multiplayer and Personalization pages'
    ]
  }
]
