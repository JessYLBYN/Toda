# Furfur / Nova · 三叠泡泡糖

[实时预览](index.html)　[六态 GIF](overview.gif)　[代码](nova.js)　[播放清单](manifest.json)

立绘已确认，角色编号 `12-bubbles`。沿用第二版动作和配色。全程仅用眼睛表达神态，三颗绒球分开时分别展示一双眼睛。原有皮肤和播放器均保留。

## 预览

用浏览器打开本目录的 `index.html` 即可。点击下方角色切换状态，左侧大图、22 点刘海图和 66 点悬停图共用同一播放时间。拖动进度条会暂停，点击 1× 可切到半速。系统开启减少动态效果时，先显示代表姿势，按播放可继续。右上角按钮切换深浅背景。

| 动作 | 透明文件 | 时长 | 播放 | 观察重点 |
| --- | --- | --- | --- | --- |
| 思考 | [thinking.webp](thinking.webp) | 2.8 秒 | 循环 | 抬眼，左右歪头，三个软圆点依次出现 |
| 失败 | [failure.webp](failure.webp) | 2.1 秒 | 循环 | 压扁、颤动后回弹，整团从珊瑚粉过渡到蓝紫色，圆头叉号一起变色并淡出 |
| 等待 | [waiting.webp](waiting.webp) | 3.7 秒 | 循环 | 左右观察，开口弧和小圆点每转四分之一圈就点一次头 |
| 执行 | [running.webp](running.webp) | 6.9 秒 | 循环 | 每 2.3 秒蓄力、分开、合拢，三次落点有差异 |
| 休眠 | [sleeping.webp](sleeping.webp) | 3.8 秒 | 循环 | 闭眼趴低，绒面变暗，随呼吸浮起圆角 Z |
| 唤醒 | [waking.webp](waking.webp) | 1.8 秒 | 单次 | 从休眠起势，蹦起时依次亮起三道圆头短线，落地后眨眼 |

六格 GIF 仅用于总览。为了让画面一起回到开头，部分循环节奏略有调整，唤醒格在展示结束后会重新闭眼。实际播放时长以预览页和六个独立 WebP 为准。

## 调用

页面使用原生 JavaScript 和 Canvas 2D。仅需加载 `nova.js` 即可实时绘制，运行时不读取图片或视频，也不需要联网。代码沿用定稿的六条外侧贝塞尔曲线，补齐三颗泡泡各自的背面。绒面、彩色反光、眼睛和符号均由代码绘制。

合拢时，三瓣轮廓共用一层绒面，整团只回色一次。执行时分开的泡泡各自携带绒面，接触时重新衔接。符号沿用本体的薄荷绿、天蓝和淡紫，跟随失败和休眠的色调变化。预览默认播放失败，可切换至半速或拖到 1.32 至 1.54 秒检查回弹。

```html
<canvas width="44" height="44" style="width:22px;height:22px"></canvas>
<script src="nova.js"></script>
<script>
const context = document.querySelector('canvas').getContext('2d');
const start = performance.now();
function frame(now) {
  FurfurNova.render(context, 'running', Math.max(0, now - start));
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
</script>
```

传入独立正方形画布的 2D 上下文、状态 ID 和从动作开始经过的毫秒数。小图可传第四个参数 `{small:true}` 加粗眼睛。唤醒达到 1800 毫秒后固定在结束姿势，此时可以停止刷新。每个循环在自身时长边界自动回绕。

## 项目内重建

在桌宠项目根目录，使用可加载 `playwright-core`、`sharp` 的 Node.js 环境，需本机可用的 Chrome 和 FFmpeg。

```sh
node tools/check_furfur_nova.cjs
node tools/build_furfur_nova.cjs
```

检查脚本在 512、66、44、22 像素分别绘制身体、五官和状态符号，检查越界、遮挡、分合、循环衔接，以及等待和唤醒符号是否偏离冷色。512 像素下还会检测绒面内部的颜色突变，重点检查失败回色阶段。导出脚本以每秒 30 次采样，写出透明 WebP、代表帧和 GIF。编码器可合并重复帧，清单记录解码后的帧数和时长。`portrait.png` 是定稿立绘的副本，供静态回退使用。
