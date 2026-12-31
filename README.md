# Toda

Toda 把编程任务放在桌面边缘。展开面板即可查看最近 24 小时的任务列表、最近七天的 Token 用量和小队长的私聊进度。

## 正式版 v1.0.3

**[下载 Toda v1.0.3 便携版 ZIP](https://github.com/JessYLBYN/Toda/releases/download/v1.0.3/Toda-v1.0.3.zip)** · [查看更新说明和校验值](https://github.com/JessYLBYN/Toda/releases/tag/v1.0.3)

同一位小队长接管多个任务时，可以在私聊中切换任务，分别查看未读消息和进度。发送前请核对选中的任务，消息会发往该任务绑定的原始智能体会话。顶部数字显示最近 24 小时的输出 Token。

需要 Python 3.9 或更高版本。先退出旧版，将 ZIP 解压到新目录，进入 `Toda` 文件夹。macOS 和 Linux 运行 `python3 tools/notch_usage.py`，Windows 运行 `py -3 tools/notch_usage.py`。在浏览器打开终端显示的本机地址，使用期间保持终端开启。

v1.0.1 用户首次升级需手动下载。Mac 和 Windows 的正式安装包将在完成签名验证后另行提供。当前便携版不会触发桌面预览版的更新提醒。

## 桌面预览版

[v1.0.2-preview.1](https://github.com/JessYLBYN/Toda/releases/tag/v1.0.2-preview.1) 是较早的桌面预览版，无需另装 Python，未包含本次正式版的全部改动。更新前请先退出原来的 Toda。

| 平台 | 安装包 | 使用条件 |
| --- | --- | --- |
| macOS | [下载通用 PKG](https://github.com/JessYLBYN/Toda/releases/download/v1.0.2-preview.1/Toda-v1.0.2-preview.1-macOS.pkg) | macOS 13 及以上，Apple 芯片或 Intel |
| Windows | [下载 x64 MSI](https://github.com/JessYLBYN/Toda/releases/download/v1.0.2-preview.1/Toda-v1.0.2-preview.1-Windows-x64.msi) | Windows 10 或 11 x64，.NET Framework 4.8 和 [WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/) |

两个预览安装包均没有发布者签名，Mac 包尚未通过 Apple 公证。系统可能提示风险或阻止安装。建议核对发布页的 SHA-256，受管设备请遵循管理员的安装要求。此预览版不会触发正式版的更新红点。

## Windows 应用

双击 MSI，点击「Install」。安装范围为当前用户。可以从开始菜单打开 Toda，或通过托盘图标展开和退出。默认贴在主屏幕工作区顶部，悬停展开即可确认接入，在「设置 → 排列」里可改到左侧、右侧或底部。缺少 WebView2 时，请到微软官网下载 Evergreen Runtime。卸载使用 Windows 的「设置 → 应用」，本机聊天和接入选择会保留在用户的 `%LOCALAPPDATA%\Toda` 目录。

## Mac 应用

Mac 版使用系统安装器，适用于 macOS 13 及以上的 Apple 芯片和 Intel Mac。双击下载的 PKG 并按系统提示安装。系统会将 `Toda.app` 放入「应用程序」，安装完成后为当前桌面用户启动。仅下载文件不会运行程序。安装器不添加登录项、浏览器扩展或系统插件。应用内置本机服务，启动无需终端或另装 Python。

在顶部停靠时，Toda 优先把小队长和 Token 统计排在系统「实时活动」胶囊的左右两侧。胶囊消失后优先避开刘海。两者都没有时，小队长和统计合并居中。没有进行中的任务时只显示统计。

要识别菜单栏里的系统胶囊，右键点 Toda 的数字区，选择「识别菜单栏实时活动…」，按 macOS 提示在「系统设置 → 隐私与安全性 → 辅助功能」中允许 Toda。此功能只在本机读取系统菜单栏项目的类型与位置、尺寸。未授权时，仍会根据屏幕刘海自动排列。

首次启动时，展开面板选择允许接入的智能体，或选择「暂不接入」。同一用户在本机再次打开 Toda 时会直接进入主页，更新后也保留原来的选择。以后可在「设置 → 通用 → 智能体接入」修改，在「设置 → 排列」切换停靠位置。右键点击小队长可退出。在没有登录用户的环境中安装后，从「应用程序 → Toda」启动。具体智能体的会话接管仍需对应的本机工具和授权。

**接入智能体**　打开「设置 → 通用 → 智能体接入」，开启已登录的 Codex、Claude Code、Cursor CLI、Antigravity CLI 或 Grok CLI 并保存。旧版的「部分接入」可点一次切换到完整接入。在原工具开始任务后，Toda 自动分配小队长。点选头像即可查看进度、发送文字或回答问题。请先确认当前项目可信，发送可能调用原工具并消耗其账户额度。[各工具的识别条件、等待规则与排查方法](tools/notch_notify/README.md#自动绑定命令行任务)。

开发者可按[Mac 打包与验证](RELEASING.md#mac-打包与验证)生成测试包。带 `-local` 的安装包仅供本机构建测试。

## 拖动面板换边

按住屏幕边缘的小队长、Token 数字或侧边黑色凸起，直接拖到另一条边。面板已展开时，可以拖顶部短横条、标题旁的空白处、左栏头像或任务列表里的头像。拖动任一小队长会移动整个队伍，单击左栏头像仍会打开私聊。

靠近目标边时，浮条对应的一侧会亮起一条短线。松手后自动停靠并记住位置。拖到屏幕中间松手，或在拖动时按 Esc，可以取消。也可以在「设置 → 排列」里预览，离开排列页后生效。

- 顶部和底部的黑色条内最多显示 5 个同尺寸的完整头像，超过 5 个用「+N」表示其余人数。头像在左，近 24 小时输出 Token 在右，空闲时只显示数字。macOS 菜单栏隐藏时，顶部的 Toda 和点击热区也会隐藏。顶部避开刘海或实时活动，底部距左边缘留一个头像位。
- 悬停数字看计数详情，悬停小队长看任务名称、执行时长、状态和模型。单击头像、数字或热区内的空白处，打开上次使用的页面。有刘海时，悬停刘海中间也能展开。
- 左右侧的小队长以 64 × 64 的尺寸正向排列，露出半张脸，头像之间能看到桌面。悬停头像可放大并查看任务详情，悬停下方独立的黑色凸起可打开面板。所有任务完成后，凸起回到所选侧边的中央。
- 开启系统的「减少动态效果」后，松手直接停靠。

## 先看效果

下载仓库并解压后，用浏览器打开 [桌面演示](output/Toda-Desktop.html)、[私聊演示](output/Toda-Chat.html) 或 [设置演示](output/Toda-Settings.html)。这些文件可以离线打开，使用演示数据。设置支持 33 种界面语言，提供 Furfur 和 Tough Guy 两套皮肤。选中 Tough Guy 后，可以在形象展示区右上角打开「圣诞版」。

## 便携版与源码开发

在项目根目录用 Python 3.9 或更高版本运行以下命令。Windows 可把 `python3` 换成 `py -3`。

```sh
python3 tools/notch_usage.py
```

打开终端显示的本机网址。首次使用时选择允许接入的智能体，之后可在「设置 → 通用 → 智能体接入」修改。数据存放在本机用户目录中。请勿向公网开放本机端口。

- [接管原任务会话](tools/notch_notify/README.md)说明各智能体支持的发送、确认和回复方式。
- [任务进度](tools/notch_notify/active-tasks.md)说明如何提供步骤和当前节点。可选摘要服务只处理已授权的计划步骤。
- [用量与隐私](tools/notch_notify/usage.md)说明各来源的计数范围、权限和离线导入方式。密钥不应提交到 Git。
- [软件更新](tools/notch_notify/README.md#软件更新)直接读取 [GitHub Releases](https://github.com/JessYLBYN/Toda/releases) 中带有对应平台附件的正式版，用户无需登录。普通提交、草稿和预发布不会触发更新提示。发布者请看[发布流程](RELEASING.md)。

## 开发与验证

入口为 [notch-preview.html](notch-preview.html)，界面和皮肤资源在 [assets/notch](assets/notch)，本机服务、构建脚本和测试在 [tools](tools)。离线演示由 `node tools/build_toda_desktop.cjs` 在 macOS 上构建，需要 Node.js、sharp、Swift 和系统壁纸资源。

```sh
python3 -B -m unittest discover -s tools -p 'test_*.py'
node tools/test_notch_updates.cjs
node tools/test_panel_docking.cjs
```

从新检出的源码运行皮肤、多任务聊天和进度预览测试前，先在 macOS 上生成对应的离线页面。Furfur 使用 `--offline` 只生成预览，保留原动画素材。

```sh
node tools/build_furfur_motion.cjs --offline
node tools/build_toda_desktop.cjs --task-tabs
node tools/build_toda_desktop.cjs --review
node tools/build_toda_desktop.cjs --project
node tools/test_furfur_motion.cjs
node tools/test_task_tabs.cjs
node tools/test_branch_preview.cjs
node tools/test_project_preview.cjs
```

界面测试需要 Chrome 和 playwright-core。早期美术制作脚本会修改本地素材，运行前请保留备份。`apply_tattoo_free_sheet.py` 与 `apply_new_tattoo_sheet.py` 接收一个 PNG 原图路径作为参数。
