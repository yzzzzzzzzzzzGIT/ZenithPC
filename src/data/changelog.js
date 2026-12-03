/**
 * 更新日志
 *
 * 新增版本时：在数组最前面插入一条，并把 src/version.js 的 APP_VERSION 改成同一个版本号。
 * 弹窗只在「本地记录的已读版本 ≠ APP_VERSION」时显示一次。
 */
export const CHANGELOG = [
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
