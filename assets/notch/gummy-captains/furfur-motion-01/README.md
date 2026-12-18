# Furfur · 13 位小队长的六态动画

[打开交互预览](index.html)　[六态对照图](overview.png)　[全员执行动画](running.gif)　[资源清单](manifest.json)

## 看动画

在浏览器打开 `index.html`。也可单独打开项目 `output/Furfur-Motion.html`，两个入口都能离线运行。默认同时播放全员的「执行」。点击上方状态查看整组变化，点击角色放大，右侧同时展示 22 pt 与 66 pt。左右键切换角色，Esc 返回全员。切换角色或视图保持播放位置。

点击播放键暂停或继续，拖动滑块停在任一时间点，用 1× 切换到半速。唤醒到达终点会停下，点击重播再看一次。右上角圆形按钮切换深浅底。系统开启减少动态效果时，切换状态默认停在代表姿势。「保存当前帧」在全员模式保存带名字的对照图，在单人模式保存透明 PNG。

| 状态 | 时长 | 设计 |
|---|---|---|
| 思考 thinking | 2.8 秒 | 抬眼、歪头，圆点依次浮起 |
| 失败 failure | 2.1 秒 | 受惊、软塌、短颤、整团回色 |
| 等待 waiting | 3.7 秒 | 左右观察，随开口弧和小点分四拍点头 |
| 执行 running | 6.9 秒 | 每位有独立的发力部位和节奏 |
| 休眠 sleeping | 3.8 秒 | 放低重心、合眼呼吸，圆角 Z 漂浮 |
| 唤醒 waking | 1.8 秒 | 从休眠姿势起跳，三道圆头短线依次亮起，落地回稳 |

前五态循环，唤醒只播一次。唤醒首帧与休眠循环起点一致，末帧接思考起点。沿用 Nova 的时长，响应速度、表情、晃动方向和起伏幅度按角色调整。整组待验收，当前未更改应用默认皮肤或任务栏交互。

全员只用眼睛表达神态。受惊时先睁大再向内挤紧，开心时弯成月牙，休眠时合眼，唤醒时睁大再轻眨。西瓜和蜜桃的动画回退图省去原有嘴层，保留立绘原稿。

## 看每位的执行动作

| 编号 | 角色 | 观察重点 |
|---|---|---|
| 01 | 小熊软糖 | 两耳交替弹动，起跳后落向另一侧 |
| 02 | 酸砂圆圈 | 重心绕着偏心孔摆动，保留单眼表情 |
| 03 | 毛毛虫磨砂软糖 | 头向右探，身体贴地伸长，再拱背收尾。每步 2.3 秒，画面跟着它向前走 |
| 05 | 圆角金字塔 | 底边站稳，塔顶左右蓄力后向上伸 |
| 06 | 圆柱形软糖 | 回正、提起，短促地下压盖章 |
| 07 | 一牙西瓜 | 沿弧边摇摆，笑眼随摆动倾斜 |
| 08 | 彩虹糖带 | 圆拱向左倾弹两下，再向右倾弹两下。每组一高一低，蜜桃粉沿雾蓝色的拱顶向右晕开，再向左返回 |
| 09 | Peek · 弯豆软糖 | 先探头，两端轮流翘起 |
| 10 | 扁圆蜜桃 | 两瓣错开弹起，着地再轻弹一次 |
| 11 | 积木软糖 | 顶部像按键一样伸缩，底座跟着小跳 |
| 12 | Nova · 三叠泡泡糖 | 沿用确认过的三球拆分与重组 |
| 13 | 心形软糖 | 一重一轻两次心跳 |
| 14 | 甘草卷 | 内圈收紧再放松，卷尾随重心转动 |

04 号樱桃继续暂停。每位沿用定稿 ID。保留已有的 Peek、Nova 和其余角色的中文名称。

彩虹糖带的底色和绒毛独立绘制。立绘和实时动画共用项目中的 `tools/furfur_wash.cjs`，先画带有不规则湿边的水彩底色，再叠短绒和反光。预览包中的 `cast.js` 已包含这段绘制代码。调色后先执行 `node tools/build_furfur_cast.cjs 08-rainbow` 更新立绘，再重建该角色的动画。

## 使用素材

`manifest.json` 按 ID 提供 `portrait` 静态回退和六个 `states`。每个状态的 `file`、`still` 路径相对于清单所在目录。所有独立动画均为 512 × 512 透明 WebP，每秒采样 30 次，编码器会合并相同帧。按清单中的实际时长、播放次数和帧数使用。Nova 使用原目录 `nova/`。

实时渲染只依赖三个脚本。将代码放到本目录的页面中即可运行。以下示例让两种尺寸共用时间轴。

```html
<canvas id="mini" width="44" height="44" style="width:22px;height:22px"></canvas>
<canvas id="hover" width="132" height="132" style="width:66px;height:66px"></canvas>
<script src="nova/nova.js"></script>
<script src="cast.js"></script>
<script src="ensemble.js"></script>
<script>
const targets = ['mini','hover'].map(id => document.getElementById(id).getContext('2d'));
const start = performance.now();
function draw(now) {
  const ms = Math.max(0, now - start);
  for (const c of targets) FurfurMotion.render(c, '14-licorice', 'running', ms);
  requestAnimationFrame(draw);
}
requestAnimationFrame(draw);
</script>
```

为每个目标提供独立方形 2D 画布。时间单位为毫秒，唤醒在 1800 毫秒后保持最后姿势。全员预览用 `{preview:true}` 简化小图绒毛，单人和透明导出使用完整材质。颜色从各自母版生成，轮廓、毛束、表情、卷线、状态符号都由代码绘制。真实刘海区的气泡与任务结束退场由展示层控制，参见项目 `skills/mascot-motion/SKILL.md`。

## 在原项目中复查及重建

需要可加载 `playwright-core`、`sharp` 的 Node.js、Chrome、FFmpeg 及带 Pillow 的 Python。以下命令在项目根目录执行。保留 Nova 目录，其他 12 位根据定稿几何和反光参数重建。

```sh
node tools/furfur_motion_data.cjs
node tools/check_furfur_nova.cjs
node tools/check_furfur_motion.cjs
node tools/build_furfur_nova.cjs
node tools/build_furfur_motion.cjs
node tools/preview_furfur_motion.cjs
node tools/test_furfur_motion.cjs
python3 tools/check_furfur_webp.py
```

只改预览界面可执行 `node tools/build_furfur_motion.cjs --offline`。只重建个别角色可指定 ID，例如 `node tools/build_furfur_motion.cjs 01-bear 14-licorice`，然后用 `--manifest` 刷新整组清单，用 `--offline` 刷新单文件预览，并重新生成对照图。
