# Furfur · 01 覆盆子小熊

已选 B 的稍长绒和[加强反光版](fluff-sheen/compare.png)。[全员静态预览](../cast-10-furfur/index.html)沿用此版，应用皮肤和动画未改动。重建试样时先运行下方命令，再加 `--sheen` 生成加强反光版。保留 [几何版小熊](../cast-09-geometry/01-bear.svg) 原有的色彩、轮廓和两笔短眼。

[深底对照](compare.png) · [浅底对照](light.png)

对照图下方分别展示黑底、浅底的 22 和 66 两档逻辑尺寸，按 2 倍分辨率输出。光滑列使用原图。细磨砂是为这次比较制作的颗粒样张，未核实 Dodo 的原始样图。

| 方案 | 透明大图 | 刘海尺寸 | 处理 |
| --- | --- | --- | --- |
| 细磨砂 | [512](matte/01-bear.png) | [1×](matte/01-bear@1x.png) · [2×](matte/01-bear@2x.png) | 只加细颗粒 |
| A 短绒 | [512](furfur/01-bear.png) | [1×](furfur/01-bear@1x.png) · [2×](furfur/01-bear@2x.png) | 贴顺的绒边，眼睛周围减少纹理 |
| B 稍长绒 | [512](fluff/01-bear.png) | [1×](fluff/01-bear@1x.png) · [2×](fluff/01-bear@2x.png) | 毛长参数比 A 增加约 53%，耳缘和下巴更蓬松 |

## 制作

从项目根目录在可加载 `sharp` 的 Node.js 环境里运行 `node tools/build_furfur_study.cjs`。脚本只重建本目录的试样。每档的 SVG 内包含固定的透明绒面图层和独立的矢量眼睛。小图使用原版小尺寸眼睛，边缘以小簇毛尖表现。脚本固定随机种子，重复输出时毛流保持一致。

<details>
<summary>额外概念参考的尝试记录</summary>

内置 imagegen 未返回额外概念图，已停止等待。未使用其他模型或需要 OPENAI_API_KEY 的 CLI。以上成品均由本地脚本绘制。尝试时使用的提示词如下。

```text
Use case: precise-object-edit. Edit Image 1, the user's original minimal Toda bear-shaped vector icon. A single extremely simple and adorable character prototype for a 22-point Mac notch. KEEP EXACTLY the supplied 2D silhouette (a single softly squared gumdrop with round bear-ear bumps), front view, same ear dips, same proportions, asymmetry, raspberry pink/coral/apricot gradient, and especially the same tiny two flat ivory capsule eyes at precisely the same locations, angles and size. Preserve the two short white graphic strokes, they float crisply above the surface. No other facial features. Keep the full original shape centered within a transparent square with comfortable margins.
CHANGE ONLY THE SURFACE: show a tender extra-short micro-plush coat, like extremely fine close-cropped shorthaired kitten fur, just a step longer than a frosted matte finish. It should feel like the illustrated icon has grown a whisper of peach fuzz, immediately legible as fluffy at the silhouette but still minimal and graphic. Almost all of the texture is visualized in the edges. A velvety fine uneven wispy perimeter with soft little directional hairs extending about 2% of the width of the body, slightly more over ears, short at cheeks. A few very subtle broader wisps/groupings giving the edge a tiny irregularity at icon size. Smooth, luminous continuous pink and orange gradient flows cleanly across the entire inside, very restrained tonal down, the faintest directional brushing, no contrasts or surface patterns. Soft diffuse frontal light. Keep geometry flat, simple and abstract. Pure clean alpha background right up to the wispy hair tips, one 1:1 transparent PNG.
Never add a nose, mouth, pupils, brows, paws, inner-ear marks, cheek patches, accessories, outline or cast shadow. No realistic animal, no extra anatomy, no long strands, shaggy shag rug fur, visible threads, spines, tufts jutting out, dark hairs, coarse texture, noisy dots, sugar, glitter, glass, fabric, plush seams, 3D highlights, text, frame, floor, or background color. No comparison sheet. One isolated edited icon.
```

</details>
