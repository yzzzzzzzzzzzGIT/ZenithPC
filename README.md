# ZenithPC

一个原创的 Minecraft 启动器，桌面端基于 **Electron + Vue 3 + Vite**，界面为 WinUI on Web 风格。

[![构建](https://github.com/yzzzzzzzzzzzGIT/ZenithPC/actions/workflows/build.yml/badge.svg)](https://github.com/yzzzzzzzzzzzGIT/ZenithPC/actions/workflows/build.yml)
[![许可](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)

> 版本：v1.1.0
> 本项目为独立原创实现，无抄袭。

## 功能

### 游戏版本
- 从 Mojang 官方清单获取全部版本（正式版 / 预览版 / 远古版 / 愚人节版）
- 下载客户端 jar、依赖库（libraries）、natives 并解压
- 资源文件（assets）下载与旧版本虚拟目录映射
- 基于 SHA1 校验的下载与跳过（已存在且匹配则不重复下载）
- 版本继承（`inheritsFrom`）链式合并解析，自动补全缺失父版本
- Java 自动探测（JAVA_HOME / PATH / 常见安装目录 / 注册表），按版本要求择优，缺失时自动下载 Adoptium JRE
- 按 CPU 架构（x64 / arm64 / x86）正确选择 natives

### 模组加载器
- **Forge / NeoForge / Fabric / Quilt / OptiFine** 安装
- 加载器版本列表带**兼容性与状态标注**（推荐 / 最新 / 测试版）
- 某个加载器对所选版本不支持时显示"无"

### 账户
- **Microsoft 正版登录**（OAuth 设备码流程，自动打开浏览器）
- **LittleSkin 登录**（Yggdrasil 协议，authlib-injector 注入）
- **离线账户**（可改昵称 + 自定义头像）

### 资源下载
- 模组 / 整合包 / 材质包 / 光影 / 数据包
- 来源：**Modrinth + CurseForge** 双源聚合、跨源同名合并
- **实时搜索** + 按游戏版本 / 加载器筛选
- 模组前置依赖自动补全
- **整合包一键安装**：支持 Modrinth（.mrpack）与 CurseForge（manifest.json），自动装好基础版本 + 加载器 + 全部模组到独立实例

### 实例与启动
- **版本隔离**：每个版本独立的存档 / 模组 / 配置 / 资源包 / 光影，大文件（versions / libraries / assets）共享
- 启动时用 `javaw.exe` 避免黑窗
- **崩溃分析**：游戏异常退出时自动解析 crash-report / latest.log，中文给出原因与解决建议

### 扩展与个性化
- 多主题切换、毛玻璃、背景图片 / 视频 / 音乐
- **插件系统**：`.zns` 插件包，带运行时与插件索引
- **AI 助手**：对话、句级润色（选中文字按 Alt+P）、翻译、启动失败解读
- **TTS**：Edge 语音直连，多语音可选
- **工具箱 / 实验室**：种子地图、配方查询、渐变工具、原理图预览等
- **联机**：EasyTier + Terracotta 组网

### 网络
- **DoH（DNS over HTTPS）解析**，绕开可能被污染的本地 DNS
- **Happy Eyeballs 双栈连接**，自动选择可用地址族
- gzip 自动解压（镜像大 JSON 提速约 10 倍）
- 镜像节点失效时自动回退官方源

## 快速开始

需要 Node.js ≥ 22：

```bash
npm install

npm run electron:dev        # Vite + Electron 一起跑（日常开发）
npm run dev                 # 只跑前端，浏览器打开 http://localhost:5173
npm run build               # 只构建前端到 dist/
npm run electron:build:win  # 打包 Windows 便携版到 dist_portable/
```

游戏文件默认放在启动器数据目录下的 `.minecraft`，具体路径在设置页可见。

## 目录结构

```
ZenithPC/
├── index.html                    Vite 入口
├── vite.config.js                Vite 配置（别名 @ -> src）
├── electron/                     主进程
│   ├── main.js                   窗口 / 生命周期 / IPC 注册
│   ├── preload.js                contextBridge 暴露 window.electronAPI
│   ├── splash.html               启动闪屏
│   ├── generated/aiSecret.js     构建期生成的密钥密文（scripts/build-secret.mjs）
│   ├── data/edgeVoices.json      语音清单
│   └── services/                 业务服务，ESM
│       ├── MainIPC.js            全部 IPC 处理器
│       ├── GamePaths.js          目录布局 + 版本隔离
│       ├── VersionService.js     版本清单 / 详情
│       ├── VersionInstaller.js   版本安装
│       ├── LoaderInstaller.js    加载器安装（Forge / NeoForge / Fabric / Quilt）
│       ├── OptifineInstaller.js  OptiFine 安装
│       ├── LaunchService.js      环境准备与启动
│       ├── JavaService.js        Java 探测 / 下载
│       ├── DownloadService.js    下载 + SHA1 校验
│       ├── DownloadManager.js    并发下载调度
│       ├── ModpackService.js     整合包解析
│       ├── ModpackGenerator.js   整合包导出
│       ├── MicrosoftAuthService.js   正版登录
│       ├── AuthlibInjectorService.js 外置登录注入
│       ├── CurseForgeService.js / ModrinthService.js
│       ├── ModHealthService.js / ModUpdateService.js / ModDependencyService.js
│       ├── AiService.js / AiChatService.js / AiImageService.js / AiKeyStore.js
│       ├── EdgeTtsService.js / msGec.js / OnlineTtsService.js
│       ├── EasyTierService.js / LanService.js / TerracottaService.js
│       ├── CrashService.js       崩溃分析
│       ├── SaveTimeMachine.js    存档时光机
│       ├── PluginService.js / PluginScanner.js
│       └── ...                   镜像、代理、更新、设置、实例等
├── src/                          渲染进程（Vue 3 组合式 API）
│   ├── main.js                   挂载入口
│   ├── App.vue                   主壳：导航与面板切换
│   ├── version.js                APP_VERSION
│   ├── panels/                   主导航面板（11 个）
│   ├── components/               公共组件
│   │   ├── AiIsland.vue          AI 悬浮岛
│   │   ├── AiPolish.vue          Alt+P 句级润色
│   │   ├── ChangelogModal.vue    更新日志弹窗
│   │   ├── SkinViewer3D.vue      3D 皮肤预览
│   │   ├── VoiceSettings.vue     语音设置
│   │   ├── lab/                  实验室子工具
│   │   └── ui/                   轻量 UI 控件
│   ├── services/                 渲染侧服务（种子引擎、插件运行时、浏览合并等）
│   ├── utils/                    markdown / aiSpeech / clipboard / pageState
│   ├── store/                    全局状态
│   ├── locales/ + i18n.js        中英双语
│   ├── styles/launcher.css       主题与样式
│   ├── assets/                   字体与配方数据
│   └── data/changelog.js         更新日志
├── Assets/                       应用图标与贴图
├── public/                       静态资源 + 插件包
├── examples/                     插件示例
└── scripts/build-secret.mjs      生成 electron/generated/aiSecret.js
```

## 使用说明

- **正版登录**：在"账户"页点击 Microsoft 登录，按提示在浏览器完成设备码授权。
- **下载游戏**：在"下载"页选分类与版本，选加载器后一键安装。
- **下载模组**：搜索或浏览热门，可在详情页选择"安装到"哪个版本（或全局）。
- **整合包**：在"整合包"分类点开，一键安装到独立实例。
- **版本隔离**：设置页可开关，默认开启。
- **离线登录**：默认使用离线账户，玩家名即离线 UUID 的生成依据。

## AI 配置

AI 相关功能默认走内置网关。想用自己的接口，在「设置」里改 `aiApiUrl` / `aiApiKey` / `aiModel` 即可，兼容 OpenAI 格式。

内置密钥不在源码里明文出现，由 `scripts/build-secret.mjs` 加密后写入 `electron/generated/aiSecret.js`：

```bash
# PowerShell
$env:ZPC_AI_KEY='你的key'; node scripts/build-secret.mjs

# Bash
ZPC_AI_KEY='你的key' node scripts/build-secret.mjs
```

> 注意：这只是提高提取门槛，解密逻辑同样在客户端，逆向仍可能拿到。真敏感的场景必须走服务端代理。

## 贡献

欢迎提 Issue 和 PR，动手前请先看 [CONTRIBUTING.md](./CONTRIBUTING.md)。

## 许可

本项目采用 [MIT License](./LICENSE) 开源，版权归 Echo 所有。

Minecraft 是 Mojang Studios 的商标，本项目与其无关联，也未获得其认可。
