# 小队长 · 圣诞版

双击 `index.html` 可离线选择 30 位队长及其六种状态。关闭「动态」可看静态头像。

- 每个角色文件夹中的 `portrait.png` 是带帽的 512×512 透明头像。
- `thinking`、`failure`、`waiting`、`running`、`sleeping`、`waking` 分别对应思考、失败、等待、执行、休眠和唤醒。
- 动图是 160×160 的透明 GIF 和无损 WebP，刘海按 22×22 显示。各状态持续时间见 `manifest.json`。
- `cast-overview.png` 为静态总览，`contact.gif` 为六态动态选集。

原版在相邻的 `captain-motion-01` 目录中，没有被覆盖。刘海任务预览默认使用圣诞版；在预览网址加入参数 `captainStyle=classic` 即可对照原版。

经典版和圣诞版共用 30 个固定英文名，每个名字不超过 5 个字母。`manifest.json` 中的 `name` 直接用于显示，无需翻译。`trait` 记录性格，`id` 仍用于定位原有素材。
