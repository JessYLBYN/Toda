# Toda

Toda 把编程任务放在桌面边缘。每个小队长对应一个任务，展开面板即可查看任务清单、最近七天的 Token 用量和私聊进度。

## 先看效果

下载仓库并解压后，用浏览器打开 [桌面演示](output/Toda-Desktop.html)、[私聊演示](output/Toda-Chat.html) 或 [设置演示](output/Toda-Settings.html)。这些文件可以离线打开，使用演示数据。设置支持 33 种界面语言，以及 Furfur、Tough Guy 和 Tough Guy Xmas 三套皮肤。

## 启动本机服务

在项目根目录用 Python 3.9 或更高版本运行以下命令。Windows 可把 `python3` 换成 `py -3`。

```sh
python3 tools/notch_usage.py
```

打开终端显示的本机网址。首次使用时选择允许接入的智能体，之后可在「设置 → 通用 → 智能体接入」修改。数据存放在本机用户目录中。请勿向公网开放本机端口。

- [接管原任务会话](tools/notch_notify/README.md)说明各智能体支持的发送、确认和回复方式。
- [任务进度](tools/notch_notify/active-tasks.md)说明如何提供步骤和当前节点。可选摘要服务只处理已授权的计划步骤。
- [用量与隐私](tools/notch_notify/usage.md)说明各来源的计数范围、权限和离线导入方式。密钥不应提交到 Git。
- [软件更新](tools/notch_notify/README.md#软件更新)读取 Supabase 中已完成分发的正式版。GitHub 仓库保持私有，用户无需登录。普通提交、草稿和预发布不会触发更新提示。发布者请看[发布流程](RELEASING.md)。

## 开发与验证

入口为 [notch-preview.html](notch-preview.html)，界面和皮肤资源在 [assets/notch](assets/notch)，本机服务、构建脚本和测试在 [tools](tools)。离线演示由 `node tools/build_toda_desktop.cjs` 在 macOS 上构建，需要 Node.js、sharp、Swift 和系统壁纸资源。

```sh
python3 -B -m unittest discover -s tools -p 'test_*.py'
node tools/test_notch_updates.cjs
```

界面测试需要 Chrome 和 playwright-core。早期美术制作脚本会修改本地素材，运行前请保留备份。`apply_tattoo_free_sheet.py` 与 `apply_new_tattoo_sheet.py` 接收一个 PNG 原图路径作为参数。
