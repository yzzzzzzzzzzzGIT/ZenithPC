# 启动器界面与配置体系重做（feat/ui-overhaul 全量 · Pre 1.1.0.1 → Pre 1.1.0.2）

> 一个 PR 汇总整个 `feat/ui-overhaul` 分支：`037d591` 的界面与配置重做（发布为 **Pre 1.1.0.1**），
> 加上后续 Apple 风格圆角 / 液态玻璃 / 侧栏打磨，以及下载坞修复（发布为 **Pre 1.1.0.2**）。
>
> - 基线：`main` = `b4ef82d`
> - 头：`efeedc6`
> - 规模：**62 个文件，+2789 / −1310**

---

## 版本线一览

| 版本 | tag | 提交 | 产物 |
| --- | --- | --- | --- |
| Pre 1.1.0.1 | `Pre1.1.0.1` | `d530563` | `ZenithPC Pre1.1.0.1.exe` |
| Pre 1.1.0.2 | （本轮新增） | `efeedc6` | `ZenithPC Pre 1.1.0.2.exe` / `.zip` |

### Pre 1.1.0.1 线（5 个提交）

```
037d591  重做界面与配置体系：侧栏重排、游戏目录树、Java 自动扫描、设置即时生效
2bee99b  PR 说明补充编译产物信息（文件名/大小/SHA256/构建命令）
aac8be4  便携版打包更稳：同时产出 zip 免解压版，并补充 NSIS 临时目录报错排查说明
fdeaaae  同步重新打包后的产物 SHA256
d530563  沿用现有便携版产物：去掉产物改名的 artifactName，文件名与文档对齐
```

### Pre 1.1.0.2 线（5 个提交）

```
b821a3b  统一 Apple 风格圆角与丝滑动效，修复右下角下载按钮方形色块
52dc3c9  侧栏收窄到 156px，窗口圆角从 26px 减半到 13px
87876b5  侧栏再收窄、修复圆角硬边、液态玻璃移到末位并全控件玻璃化
bc00f71  Pre 1.1.0.2：侧栏微调、液态玻璃去掉多余描边、修复明亮白圆角脏阴影
efeedc6  修复下载坞：收起后不再被进度推送弹开，改为多路径渲染，编译 Pre 1.1.0.2
```

---

# 第一部分：Pre 1.1.0.1 —— 界面与配置体系重做（`037d591`）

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

- **小 Z 不居中**：闲置小圆点 34px 在 44px 标题栏里原先顶到 `top: 2px`，且胶囊内「Z 标 + 文字」是横向 flex，收成圆点后残留间隙 → 表现为偏左偏上。现在圆点 `margin-top: 3px`、改为绝对居中，字标 `position: absolute; inset: 0; margin: auto`。实测圆心与字形中心都在 y=21.5（标题栏中线 22）。
- 主窗口默认尺寸从 1060×720 提到 **1280×840**（最小 1020×620），两栏按比例缩放更从容。

## 十、打包与分发（1.1.0.1 线）

- electron-builder 的 `win.target` 增加 `zip`，便携版同时产出免解压包，应对 NSIS 解压失败。
- PR 说明补充构建命令与产物 SHA256。

---

# 第二部分：Pre 1.1.0.2 —— 视觉统一与下载坞修复

## 一、Apple 风格圆角与丝滑动效（`b821a3b`）

- **右下角下载按钮方形色块**（老 bug）：
  - 去掉 `box-shadow` 外发光 + `isolation` 合成层，圆角外发光改为 `::before` 圆形径向渐变，彻底消除圆形按钮周围的方形模糊暗块；
  - `.download-dock` 不再叠加 `backdrop-filter`——它会把包围盒整块栅格化成方形色块。
- **圆角令牌化**：建立 `--win-radius` / `--radius-*`，全项目 26 个文件统一到 Apple 风格刻度（窗口 26 / 卡片 18 / 控件 12 / 胶囊 999）。
- **窗口圆角**：系统 DWM 只给 ~8px 圆角，大圆角会被切出台阶；改用 `setShape` 逐行绘制与 CSS 完全一致的圆角，并在缩放 / 最大化 / 还原时同步。
- **动效**：新增 `--ease-standard` / `--ease-spring` 曲线，按钮 / 开关 / 导航 / 卡片增加回弹缩放，下载坞与浮动按钮换用弹性进出场，面板切换去掉生硬的 3D 旋转。

## 二、侧栏与圆角三连修（`52dc3c9` → `87876b5` → `bc00f71`）

| 提交 | 改动 |
| --- | --- |
| `52dc3c9` | 侧栏收窄到 156px；窗口圆角从 26px 减半到 13px |
| `87876b5` | 侧栏再收窄到 132px；修圆角硬边：容器内边距必须 ≥ 子项圆角，否则子项圆角撞进容器裁剪区、边缘呈阶梯状硬边（看起来像脏阴影）。`listbox` 内边距 4→8，`dir-row` 圆角 11→10，形成同心圆角 |
| `bc00f71` | 侧栏回到 144px；圆角脏阴影按主题底色自适应（亮色压到 0.05，暗色才用 0.3），新增 `html.light-ui` 关掉浅色下的外发光与悬浮阴影 |

## 三、液态玻璃主题重做（`87876b5` + `bc00f71`）

- 主题列表中从中间**移到末尾**（特效主题放最后，避免误选）。
- 全控件玻璃化：卡片 / 面板 / 列表项 / 输入框 / 按钮 / 标签 / 弹窗 / 遮罩 / 滚动条 统一改为半透明 + `backdrop-filter` 模糊 + 顶部高光，不再出现实心色块。
- **不再逐个控件加描边**：大容器只靠底色和模糊分层，行 / 列表项 / 输入框全部去掉 `border` 和 `box-shadow`，文字与徽标完全不加框。
- 导航按钮刻意不加 `backdrop-filter`，避免把下方滑动的选中块糊暗。

## 四、下载坞修复（`efeedc6`）

| 问题 | 根因 | 处理 |
| --- | --- | --- |
| 下载中收起后又自己弹开 | `onDownloadProgress` 每条推送都执行 `dockOpen = true`，而进度每秒好几条 | 抽出 `collectFreshTasks()`：只有出现**新任务**才自动展开，老任务的进度更新不再动开合状态 |
| 只能靠悬浮按钮开合 | 面板没有关闭入口 | 面板右上角新增「×」收起按钮 |
| 收起后看不出还在下载 | 无进度提示 | 悬浮按钮加进行中任务数角标 |
| 渲染路径单一 | 下载坞只能内嵌在 `.window` 里，被窗口圆角 / `overflow` 裁切，液态玻璃下容易糊 | 抽出 `components/DownloadDock.vue`，`<Teleport to="body">` 走独立层（默认），设置页可切回「窗口内嵌」 |
| 暂停按钮不出现 | 判定只看 `status` 不看 `controllable` | 改为 `task.status === 'paused' && task.controllable` |

**多路径渲染**：同一个 `DownloadDock.vue`，用 `<Teleport to="body" :disabled>` 跑两条路径——

- `portal`（默认）：独立层，不受窗口圆角 / `overflow` 裁切，液态玻璃下不糊；
- `inline`：留在 `.window` 内，作为回退。

设置项 `settings.dockRenderPath`（`portal` / `inline`）持久化到 `LauncherSettings`，设置页可切换。

**回归自检**：新增 `scripts/check-dock-state.mjs`，锁住「进度推送不弹开」「新任务仍自动展开」两个行为点。

## 五、版本号方案

- `package.json` 的 `version` 保持标准 semver `1.1.0`（electron-builder 只认 semver，写成 `1.1.0.2` 会直接拒绝构建）。
- 发布号放在 `build.buildVersion = "1.1.0.2"`，产物命名 `artifactName: "${productName} Pre ${buildVersion}.${ext}"`。
- 界面显示取 `src/version.js` 的 `APP_VERSION = '1.1.0.2'`。

---

## 变更文件分布（`main` → `efeedc6`）

| 区域 | 主要文件 | 说明 |
| --- | --- | --- |
| 主进程 | `electron/main.js`（+77）、`electron/services/MainIPC.js`（+127）、`LauncherSettings.js`（+84）、`JavaService.js`（+101）、`GamePaths.js`（+96）、`VersionService.js`（+28）、`BuiltinThemes.js` | 窗口圆角 `setShape`、多游戏目录、Java 扫描、设置即时写盘、内置主题与 API Key |
| 渲染层 | `src/App.vue`（+335/−…，净减）、`src/components/DownloadDock.vue`（新增 362）、`src/panels/LaunchPanel.vue`（+276）、`ToolboxPanel.vue`（净减）、`SettingsPanel.vue`（+174）、`MorePanel.vue`（+180）、`MultiplayerPanel.vue`（−321） | 侧栏重排、下载坞拆分、设置即时生效、联机页收缩 |
| 样式 | `src/styles/launcher.css`（+543） | 圆角令牌、动效曲线、液态玻璃、（后续）明亮白主题修正 |
| 工具与文档 | `src/utils/dockState.js`（新增）、`scripts/check-dock-state.mjs`（新增）、`docs/PR-description.md` | 下载坞状态判定抽离 + 自检 |

---

## 验证

```powershell
node node_modules\vite\bin\vite.js build
node node_modules\electron-builder\out\cli\cli.js --win --publish never
```

- 主进程模块全部通过 `node --check`。
- 下载坞逻辑自检：`node scripts/check-dock-state.mjs`（进度推送不再把收起的面板弹开）。
- Vite 构建的退出码 1 仅来自 chunk 体积与 `INEFFECTIVE_DYNAMIC_IMPORT` 警告，产物正常生成（`✓ built`）。

---

## 编译产物

### Pre 1.1.0.2（本轮推荐）

| 项 | 值 |
| --- | --- |
| 文件 | `ZenithPC Pre 1.1.0.2.exe` |
| 类型 | Windows 便携版（electron-builder `portable` target，免安装，双击即用） |
| 大小 | 136.8 MB |
| SHA256 | `486225918E5A4988B4BA7C9EFC3B65E6132B6BF63B3742C2A6F998ADFEAAF156` |

| 项 | 值 |
| --- | --- |
| 文件 | `ZenithPC Pre 1.1.0.2.zip` |
| 类型 | 免安装压缩包，解压后直接运行其中的 `ZenithPC.exe` |
| 大小 | 136.1 MB |
| SHA256 | `9BFB2D5011541EE62CEA7B5AF4B31FFAE6C3A460441F93016B59E4F6F7EA179D` |

### Pre 1.1.0.1（上一版，留档）

| 项 | 值 |
| --- | --- |
| 文件 | `ZenithPC Pre1.1.0.1.exe` |
| 大小 | 136.7 MB |
| SHA256 | `2041E1C935AED3183B645A7B7DE09FB3F1080C9C833AB796A3B4F5C0137AFC4F` |

> ⚠️ 两个版本的单文件都超过 GitHub / Gitee 100 MB 限制，**不随分支提交**。
> 请到对应 Release 页面下载附件，并核对上面的 SHA256。

---

## 附：`NSIS Error: Error writing temporary file. Make sure your temp folder is valid.`

便携版 `.exe` 本身是 NSIS 自解压包，运行时会先**解压到 `%TEMP%` 再启动**。这条报错来自 NSIS，不是启动器代码，通常是当前机器临时目录不可用：

1. `%TEMP%` / `%TMP%` 指向的目录不存在、无写权限，或被改到网络盘 / 已断开的移动硬盘；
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

确认是环境问题但仍无法解决时，**直接用 zip 版**：不需要临时目录解压，解压到任意目录运行 `ZenithPC.exe` 即可。
