# 贡献指南

感谢你对 ZenithPC 感兴趣。提 PR 前请先看下面几条，能省下双方不少时间。

## 开发环境

- Node.js ≥ 22
- npm ≥ 10

```bash
npm install
npm run electron:dev   # Vite + Electron 一起跑
```

只想看界面不启 Electron：

```bash
npm run dev            # 浏览器打开 http://localhost:5173
```

## 代码结构约定

- **主进程**（`electron/`）走 CommonJS；`electron/services/` 下有 `package.json` 标了 `"type": "module"`，那里面的服务用 ESM。
- **渲染进程**（`src/`）是 Vue 3 组合式 API + `<script setup>`。
- 所有跨进程通信走 `electron/preload.js` 暴露的 `window.electronAPI`，不要在渲染层直接用 `require('electron')`。
- 新加 IPC 处理器请放在 `electron/services/MainIPC.js`，并在 `preload.js` 里补上对应的方法。

## 代码风格

- 缩进 2 空格，不加分号，字符串用单引号（跟现有代码保持一致）。
- 文件统一用 **LF** 换行、**UTF-8 无 BOM**。
- 提交前请跑一次 `npm run build`，确保能构建通过。

## 提交信息

用简短的祈使句描述做了什么，中文英文都行：

```
修复 Fabric 安装时版本号解析错误
新增 Quilt 加载器支持
```

## 提 PR

1. Fork 后从 `main` 拉分支，分支名说明用途，例如 `fix/fabric-version`。
2. 一个 PR 只做一件事，别把重构和功能混在一起。
3. 描述里写清楚**改了什么**和**为什么改**，涉及界面的请附截图。

## 不要做的事

- 不要提交 `node_modules/`、`dist/`、`dist_portable/` 等构建产物。
- 不要提交任何真实的 API 密钥、令牌、账号凭据。
- 不要为了「统一风格」大规模重排无关文件，那会让 diff 无法审阅。

## 许可

提交的代码默认按本项目 [MIT License](./LICENSE) 授权。
