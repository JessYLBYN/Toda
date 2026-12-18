# Toda

Toda 把编程任务放在桌面边缘。每个小队长对应一个任务，展开面板即可查看任务清单、最近七天的 Token 用量和私聊进度。

## 下载安装包

[桌面预览版 v1.0.2-preview.1](https://github.com/JessYLBYN/Toda/releases/tag/v1.0.2-preview.1) 可以直接下载安装。无需另装 Python。更新前请先退出原来的 Toda。

| 平台 | 安装包 | 使用条件 |
| --- | --- | --- |
| macOS | [下载通用 PKG](https://github.com/JessYLBYN/Toda/releases/download/v1.0.2-preview.1/Toda-v1.0.2-preview.1-macOS.pkg) | macOS 13 及以上，Apple 芯片或 Intel |
| Windows | [下载 x64 MSI](https://github.com/JessYLBYN/Toda/releases/download/v1.0.2-preview.1/Toda-v1.0.2-preview.1-Windows-x64.msi) | Windows 10 或 11 x64，.NET Framework 4.8 和 [WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/) |

两个预览安装包均没有发布者签名，Mac 包尚未通过 Apple 公证。系统可能提示风险或阻止安装。建议核对发布页的 SHA-256，受管设备请遵循管理员的安装要求。此预览版不会触发正式版的更新红点。

## Windows 应用

双击 MSI，点击「Install」。安装范围为当前用户。可以从开始菜单打开 Toda，或通过托盘图标展开和退出。默认贴在主屏幕工作区顶部，悬停展开即可确认接入，在「设置 → 排列」里可改到左侧、右侧或底部。缺少 WebView2 时，请到微软官网下载 Evergreen Runtime。卸载使用 Windows 的「设置 → 应用」，本机聊天和接入选择会保留在用户的 `%LOCALAPPDATA%\Toda` 目录。

## Mac 应用

Mac 版使用系统安装器，适用于 macOS 13 及以上的 Apple 芯片和 Intel Mac。双击下载的 PKG 并按系统提示安装。系统会将 `Toda.app` 放入「应用程序」，安装完成后为当前桌面用户启动。仅下载文件不会运行程序。安装器不添加登录项、浏览器扩展或系统插件。应用内置本机服务，启动无需终端或另装 Python。

首次启动时，小队长在刘海左侧，Token 统计在右侧。没有刘海时两者合并在菜单栏中央。悬停展开面板，确认允许接入的智能体。以后可在「设置 → 通用 → 智能体接入」修改，在「设置 → 排列」切换停靠位置。右键点击小队长可退出。在没有登录用户的环境中安装后，从「应用程序 → Toda」启动。具体智能体的会话接管仍需对应的本机工具和授权。

**查看正在执行的 Codex 项目**　悬停展开面板，在「设置 → 通用 → 智能体接入」找到 Codex (GPT)，打开名称下方的「任务清单」并保存。用量、任务清单和聊天进度分别授权。只想看哪几个项目在跑时，聊天进度可保持关闭。[了解识别条件和排查方法](tools/notch_notify/active-tasks.md#codex-自动发现)。

开发者可按[Mac 打包与验证](RELEASING.md#mac-打包与验证)生成测试包。带 `-local` 的安装包仅供本机构建测试。

## 先看效果

下载仓库并解压后，用浏览器打开 [桌面演示](output/Toda-Desktop.html)、[私聊演示](output/Toda-Chat.html) 或 [设置演示](output/Toda-Settings.html)。这些文件可以离线打开，使用演示数据。设置支持 33 种界面语言，以及 Furfur、Tough Guy 和 Tough Guy Xmas 三套皮肤。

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
```

界面测试需要 Chrome 和 playwright-core。早期美术制作脚本会修改本地素材，运行前请保留备份。`apply_tattoo_free_sheet.py` 与 `apply_new_tattoo_sheet.py` 接收一个 PNG 原图路径作为参数。
