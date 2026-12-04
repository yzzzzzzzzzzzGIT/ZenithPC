# 启动器界面与配置体系重做（侧栏重排 · 游戏目录树 · Java 自动扫描 · 即时生效设置）

> 本 PR 汇总本轮所有界面与配置改动。截图见文末「截图」一节（`docs/pr-assets/`）。
> 分支：`feat/ui-overhaul`（基于 `main`）。

---

## 一、主页（启动游戏）

| 改动 | 说明 |
| --- | --- |
| 左右两栏重新配比 | 右栏不再用 `1fr` 撑满，而是按「刚好放下全部按钮」的宽度收窄；左栏吃掉剩余宽度。两栏都用 `fr` 单位，窗口拉大时按比例一起缩放，不会只让右栏变宽。 |
| 右栏按钮不换行 | 版本管理按钮改为固定 2×2 栅格，任何宽度下都不会换行把卡片撑高。 |
| 游戏目录树 | 左栏顶部改为「游戏目录」列表：主用 / 备用 / 自定义，每个目录前有小箭头，可展开收起，展开后列出该目录下的已安装版本。目录行右侧可直接在文件管理器打开，自定义目录可移除。 |
| 跨目录扫描 | `VersionService.getInstalledVersions()` 现在会扫描**全部**游戏目录，返回结果带上 `rootId / rootPath / rootRole`，主页据此把版本挂到对应目录下。 |
| 线程/进度 | 进度条、六阶段、报错弹窗 + AI 解读保持不变。 |

## 二、侧栏顺序与职责

新顺序：

```
启动游戏 → 账户 → 实例 → 下载 → 联机 → 实验室 → 个性化 → AI 助手 → 设置 → 更多
```

- **账户**：账户管理现在统一管理**所有**账户（微软 / LittleSkin / 自定义 Yggdrasil / **离线**）。新增「添加离线账户」按钮，离线账户也进入账户列表，可一键切换；切换到离线账户会同步昵称与身份。
- **实例**（原「工具箱」侧栏）：负责这个实例本身的管理。
  - 标签页：模组体检、**游戏目录**、存档时光机、备份/还原、崩溃分析、服务器列表、整合包导入、Java 管理。
  - 按需求**去掉了「实例管理」标签**（旧版工具箱里的那一页），其它全部保留。
  - 「启动器更新」已移出（见下文「更多」）。
  - 「Java 管理」现在也在这里（设置页里那份已删除，见第五节）。
- **下载**：见第四节。
- **联机**：只保留「陶瓦联机」，并**直接进入陶瓦联机页面**（原来的模式选择页已删除，内置联机 / 红石联机两个占位项一并移除）。`MultiplayerTool.vue` 源码未改动。
- **更多**：「启动器更新」从工具箱移到这里（检查更新 / 下载 / 安装并重启 / 更新源 / 自动检查）。

## 三、账号侧栏

- 账户列表 + 离线账户合并为一套「账户管理」。
- 切换、刷新头像、删除、复制等操作都在同一处完成。
- 皮肤库、本地皮肤、皮肤模型等原有功能保留。

## 四、下载页

| 改动 | 说明 |
| --- | --- |
| CurseForge API Key | 内置一份可用 Key（`LauncherSettings.curseforgeApiKey` 默认值），设置页可覆盖；留空时自动回退到内置值。渲染层与主进程都无需再手填。 |
| 搜索栏 | 搜索按钮移到输入框**右侧同一行**，不再另起一行。 |
| 筛选下拉 | 版本 / 加载器筛选改为 fixed 定位的覆盖层菜单，展开时**直接浮在触发框下方**，不再把整栏撑高、不再被容器裁剪；空间不足时自动向上翻。 |
| 分页 | 「上一页 / 下一页」从筛选栏上方移到**列表最底部**。 |
| 分页行布局 | `filter-row` 栅格从 5 列修正为 4 列（原来多了一列 16px 占位，导致标签与下拉错位）。 |

## 五、设置页

- 删掉最底部的「登录 ID」（`microsoftClientId` 输入框），直接使用内置值 `b26fdc83-5f17-42f4-aab6-83c5018ceb7e`。
- 删掉「Java 路径」手动配置项（统一由实例侧栏的 Java 管理接管，自动扫描 + 自动选择）。
- **所有设置即时生效**：语言、内存、下载线程、镜像、版本隔离、插件市场索引、CurseForge Key、代理、内存优化、AI 解读……改完立刻写盘，底部不再有「保存」按钮。
- 游戏目录改为只读展示 + 「管理游戏目录」跳转到实例侧栏。

## 六、个性化

- 去掉底部「保存个性化设置」按钮，主题 / 玻璃强度 / 动画速度 / OLED / 强调色 / 背景媒体全部**即时生效并落盘**（滑杆做了 180ms 合并写入）。
- 修复**液态玻璃主题下右下角下载按钮显示异常**：玻璃环境光层 `.lg-ambient` 的 `z-index` 从 2 降到 0（它原本会盖在下载按钮之上），下载/结束按钮自身抬到 `z-index: 2` 并加 `isolation: isolate`；同时把 `.download-dock` 从液态玻璃的卡片样式列表里移除（它只是定位容器，套卡片样式反而造成遮挡）。

## 七、Java

| 改动 | 说明 |
| --- | --- |
| 自动扫描 | `JavaService.detectAll()` 扩展扫描范围：`JAVA_HOME`、`PATH`、`Program Files` 下各家 JDK、启动器自带 `runtime/`、官方启动器 `%APPDATA%\.minecraft\runtime`、HMCL / PCL 缓存、`~/.jdks`、Scoop、`LOCALAPPDATA` 下的 Adoptium / Microsoft JDK。 |
| 只认 java.exe / javaw.exe | 扫描与手动选择都只接受这两个文件名（`JavaService.isJavaExeName`）；手动选其它 exe 会直接提示「只能选择 java.exe 或 javaw.exe」。 |
| 自动选合适版本 | 每个主版本挑一个最新次版本（`compareVersionText`），「Java 管理」表格里标出「自动选用」；启动时仍按游戏版本精确匹配主版本。 |
| 统一到实例侧栏 | 设置页的 Java 路径管理已删除；实例侧栏的 Java 管理可扫描、手动选择、一键下载安装。 |

## 八、游戏目录

- **不再是单个「选择目录」**，而是一个可增删的目录列表：
  - **主用**：启动器 exe 同级 `.minecraft`（默认）
  - **备用**：`%APPDATA%\.minecraft`（默认）
  - **自定义**：用户点「添加游戏目录」自选，可移除（只从列表移除，不删磁盘文件）
- 存储结构 `gameDirs: [{ id, name, path, role }]`；`GamePaths` 增加 `GameDirs` / `ActiveRoot` / `rootForVersion()`，版本相关路径现在都按「该版本实际所在的目录」解析。
- 启动 / 打开目录 / 安装时会先把所在目录设为 ActiveRoot，因此 `mods`、`saves`、`instances` 等既有路径逻辑无需改签名。
- 主页左栏按目录分树展示（见第一节）；实例侧栏 →「游戏目录」里增删与查看。

## 九、其它小修

- **小 Z 屿不居中**：闲置小圆点 34px 在 44px 标题栏里原先顶到 `top: 2px`，且胶囊内「Z 标 + 文字」是横向 flex，收成圆点后残留间隙 → 表现为偏左偏上。现在圆点 `margin-top: 3px`、改为绝对居中，字标 `position: absolute; inset: 0; margin: auto`。实测圆心与字形中心都在 y=21.5（标题栏中线 22）。
- 主窗口默认尺寸从 1060×720 提到 **1280×840**（最小 1020×620），两栏按比例缩放更从容。

---

## 验证

```bash
node node_modules/vite/bin/vite.js build          # ✓ built
node node_modules/electron-builder/out/cli/cli.js --win --publish never
```

- 主进程模块全部通过 `node --check`。
- 实机启动 dev 构建逐页截图验证（见下）。
- 下载坞逻辑自检：`node scripts/check-dock-state.mjs`（进度推送不再把收起的面板弹开）。
- 下载坞在浏览器里跑过真实订阅路径：portal 路径（DOM 挂在 `body`）与 inline 路径（挂在 `.window`）都验过；
  收起后连推 8 次进度仍保持收起、角标计数正确、新任务仍会自动展开。

### 下载坞修复（本次）

| 问题 | 根因 | 处理 |
| --- | --- | --- |
| 下载中收起后又自己弹开 | `onDownloadProgress` 每条推送都执行 `dockOpen = true`，进度每秒好几条 | 抽出 `collectFreshTasks()`：只有出现**新任务**才自动展开，老任务的进度更新不再动开合状态 |
| 只能靠悬浮按钮开合 | 面板没有关闭入口 | 面板右上角新增「×」收起按钮 |
| 收起后看不出还在下载 | 无进度提示 | 悬浮按钮加进行中任务数角标 |
| 渲染路径单一 | 下载坞只能内嵌在 `.window` 里，被窗口圆角/`overflow` 裁切，液态玻璃下容易糊 | 抽出 `components/DownloadDock.vue`，`<Teleport to="body">` 走独立层（默认），设置页可切回「窗口内嵌」 |

### 编译好的 EXE

| 项 | 值 |
| --- | --- |
| 文件 | `ZenithPC Pre 1.1.0.2.exe` |
| 类型 | Windows 便携版（electron-builder `portable` target，免安装，双击即用） |
| 大小 | 136.8 MB |
| SHA256 | `486225918E5A4988B4BA7C9EFC3B65E6132B6BF63B3742C2A6F998ADFEAAF156` |
| 构建 | `npm run build && electron-builder --win --publish never`（产物在 `dist_portable/`） |

**备用产物（推荐给遇到 NSIS 解压报错的同学）**

| 项 | 值 |
| --- | --- |
| 文件 | `ZenithPC Pre 1.1.0.2.zip` |
| 类型 | 免安装压缩包，解压后直接运行其中的 `ZenithPC.exe` |
| 大小 | 131.7 MB |
| SHA256 | `7D4449D515768E96ED584B700E77B8F042DCF470D8FB5AAD6D76673010FB18F6` |

> ⚠️ 两个文件都超过 GitHub / Gitee 单文件 100 MB 的限制，**不随分支提交**。
> 请到本 PR 对应的 Release 页面下载附件，并核对上面的 SHA256。

#### 关于 `NSIS Error: Error writing temporary file. Make sure your temp folder is valid.`

便携版（`.exe`）本身是个 NSIS 自解压包，运行时会先**解压到 `%TEMP%` 再启动**。
这条报错来自 NSIS，不是启动器代码，通常表示当前机器的临时目录不可用：

1. `%TEMP%` / `%TMP%` 指向的目录不存在、无写权限，或被改到了网络盘 / 已断开的移动硬盘；
2. 磁盘剩余空间不足（解压需要约 400 MB 可用空间）；
3. 安全软件在解压瞬间锁住或删除了刚释放的文件。

排查顺序（任选其一）：

```powershell
# 1) 看临时目录到底是什么、能不能写
$env:TEMP; Test-Path $env:TEMP
Set-Content "$env:TEMP\probe.txt" "ok"; Remove-Item "$env:TEMP\probe.txt"

# 2) 看 C: 剩余空间（建议 ≥ 1 GB）
(Get-PSDrive C).Free / 1GB

# 3) 清掉残留的 ns*.tmp 解压目录后重试
Get-ChildItem $env:TEMP -Directory -Filter 'ns*' | Remove-Item -Recurse -Force
```

如果确认是环境问题但仍无法解决，**直接用上面的 zip 版**：它不需要临时目录解压，解压到任意目录运行 `ZenithPC.exe` 即可。

## 截图

### 主页（版本目录树 + 收窄的启动栏）
![home](pr-assets/01-home.png)

### 实例侧栏
![instance](pr-assets/02-instance-panel.png)

### Java 管理（自动扫描 + 自动选用）
![java](pr-assets/03-java.png)

### 游戏目录管理
![dirs](pr-assets/04-dirs.png)

### 下载页（搜索按钮同行、分页置底）
![download](pr-assets/05-download.png)
![mods](pr-assets/06-mods.png)

### 筛选下拉直接展开（不再撑高整栏）
![filter](pr-assets/07-download-filter.png)

### 联机（直接进入陶瓦联机）
![mp](pr-assets/08-mp.png)

### 设置（无保存按钮、无登录 ID、无 Java 路径）
![settings](pr-assets/09-settings.png)

### 更多（内含启动器更新）
![more](pr-assets/10-more.png)

### 账户（统一管理，含离线账户）
![account](pr-assets/11-account.png)

### 个性化（即时生效）
![personalize](pr-assets/12-personalize.png)

### 液态玻璃主题 + 右下角下载按钮修复
![liquid](pr-assets/13-liquid.png)
![liquid-home](pr-assets/14-liquid-home.png)
