# Nano3 Image Editor · Nano3图片编辑器

**English** · [中文](#中文)

Click any object in a picture, describe the change in one sentence, get a new version. Runs entirely in your browser and is powered by **Nano Banana 3** through the [cllapi](https://cllapi.com) API.

<p align="center"><img src="docs/demo.webp" alt="Click an object, write one sentence, get a new version" width="800"></p>

**[Try it online](https://cllapi-oss.github.io/nano3-image-editor/)** · **[No key? Sign up at cllapi →](https://cllapi.com/register?aff=AYE6VPLLWKQ4)** · [Pricing](https://cllapi.com/plaza/pricing.html)

## What it does

| | |
|---|---|
| **Finds objects and text for you** | Hover to see boxes and names; or drag your own box |
| **Edit an object** | Click it, write what to change (optionally add a reference picture) |
| **Recolor** | Pick a colour for the selected object<br><img src="docs/color.webp" alt="Recolor" width="280"> |
| **Change text** | Click a block of text, type the new words<br><img src="docs/text.webp" alt="Change text" width="280"> |
| **Remove** | The object disappears, the background is filled in<br><img src="docs/remove.webp" alt="Remove" width="280"> |
| **Move / resize / rotate** | Drag the box, pull a corner, spin the handle |
| **Inpaint** | Turn it on in settings: only the boxed area is redrawn and pasted back (aligned, colour-matched, feathered); everything outside stays pixel-identical. If the seam doesn't match, it falls back to a normal full redraw<br><img src="docs/inpaint.webp" alt="Inpaint" width="280"> |
| **Remove background / cut out** | Transparent PNG of the whole subject or one object |
| **Split into layers** | One background plus one transparent PNG per element, in place; view them as a tilted 3D stack (spacing slider, 3D / flat), download each layer or all as a zip. Billed per layer, usually 3–8 layers<br><img src="docs/layers.webp" alt="Split into layers" width="280"> |
| **Extend to a ratio** | Pick a ratio in settings, the picture grows to fit<br><img src="docs/expand.webp" alt="Extend" width="280"> |
| **Crop, colour adjust** | Done locally, free |
| **Versions** | Every result is a version you can go back to; download any of them |

Several changes are collected as cards and applied in **one** generation.

## Get started in 3 steps

1. Sign up at [cllapi](https://cllapi.com/register?aff=AYE6VPLLWKQ4), create an API key in the console.
2. Open the editor and paste the key (top right).
3. Drop in a picture and start clicking.

## Run it yourself

```bash
npm ci
npm run dev        # http://localhost:5173 (requests to /v1 are forwarded to the API)
npm test
npm run build      # static files in dist/, host them anywhere
```

Try it for free with the local mock API (pictures come back unchanged):

```bash
npm run mock                                   # terminal 1
NANO3_API=http://127.0.0.1:8791 npm run dev    # terminal 2 (PowerShell: $env:NANO3_API="http://127.0.0.1:8791"; npm run dev)
```

API address, models, prices and links are all in `src/shell/config.ts`.

## Privacy and safety

- Your key is stored only in your own browser (and only if you tick “Remember”). It is sent only to `https://api.cllapi.com`; the built page has a Content-Security-Policy that blocks any other destination.
- **Only paste your key into the official page or a copy you deployed yourself. We suggest creating a separate key with a spending limit for this tool.**
- Pictures stay in your browser (IndexedDB) and are sent only to the API when you generate.
- No analytics, no tracking, no third-party scripts or fonts.

## Cost

Billed at normal cllapi prices, per generation: `Nano-Banana-3` ¥0.15 (1K / 2K), ¥0.18 (4K); `Nano-Banana-3-官转` (official line) ¥0.20 / ¥0.25 / ¥0.35. Split into layers is billed **per returned layer** (the background counts as one; usually 3–8 layers, and the number is only known after the split): `Nano-Banana-3-Layers` ¥0.10 per layer (1K / 2K), ¥0.15 (4K); if it fails you can retry on `Nano-Banana-3-Layers-官转` (official line) at ¥0.20 / ¥0.25 / ¥0.35 per layer. Finding objects uses a small vision model, usually well under ¥0.01 per picture. See the [pricing page](https://cllapi.com/plaza/pricing.html) for current prices.

## Notes

Not affiliated with Google. “Nano Banana” is the name of a Google model; this project is not a Google product.

## License

MIT

---

<a id="中文"></a>
# 中文

点一下图里的东西，写一句话怎么改，就出一个新版本。整个编辑器在你自己的浏览器里运行，通过 [cllapi](https://cllapi.com) 接口调用 **Nano Banana 3**。

<p align="center"><img src="docs/demo.webp" alt="点物体、写一句、出新版本" width="800"></p>

**[在线试用](https://cllapi-oss.github.io/nano3-image-editor/)** · **[没有密钥？去 cllapi 注册 →](https://cllapi.com/register?aff=AYE6VPLLWKQ4)** · [价格](https://cllapi.com/plaza/pricing.html)

## 能做什么

| | |
|---|---|
| **自动认出物体和文字** | 鼠标移上去就有框和名字；也可以自己拖框 |
| **改东西** | 点一下，写要怎么改（可以带一张参考图） |
| **换颜色** | 给选中的东西挑一个颜色<br><img src="docs/color.webp" alt="换颜色" width="280"> |
| **改字** | 点一块文字，写新的字<br><img src="docs/text.webp" alt="改字" width="280"> |
| **移除** | 东西去掉，背景自然补上<br><img src="docs/remove.webp" alt="移除" width="280"> |
| **移动 / 缩放 / 旋转** | 拖框、拉四角、转顶上的圆点 |
| **局部重绘** | 在设置里打开：只重画框里的部分，再自动对齐、校色、柔化边缘贴回原图，框外一个像素都不变；接不上时自动改成整张重绘<br><img src="docs/inpaint.webp" alt="局部重绘" width="280"> |
| **移除背景 / 提取** | 整个主体或某一个东西，出透明背景 PNG |
| **拆图层** | 拆成一张背景 + 每个元素一张透明 PNG，位置和原图一致；可以立体查看（各层斜着错开，调层间距、切立体 / 平面），一层层下载，或全部打包成 zip。按层收费，一般 3～8 层<br><img src="docs/layers.webp" alt="拆图层" width="280"> |
| **按比例扩图** | 在设置里选比例，画面往外补<br><img src="docs/expand.webp" alt="扩图" width="280"> |
| **裁剪、调色** | 在本机算，不花钱 |
| **历史版本** | 每次生成都是一个版本，可以来回切、随时下载 |

几处改动先攒成卡片，最后**一次**生成。

## 3 步上手

1. 在 [cllapi](https://cllapi.com/register?aff=AYE6VPLLWKQ4) 注册，在控制台「API 密钥」里新建一把。
2. 打开编辑器，把密钥粘贴到右上角。
3. 拖一张图进来，开始点。

## 自己运行

```bash
npm ci
npm run dev        # 打开 http://localhost:5173（/v1 的请求会转发给接口）
npm test
npm run build      # 静态文件在 dist/，放到任何静态网站空间都行
```

不花钱试一试（本机模拟接口，图原样返回）：

```bash
npm run mock                                   # 第一个终端
NANO3_API=http://127.0.0.1:8791 npm run dev    # 第二个终端（PowerShell：$env:NANO3_API="http://127.0.0.1:8791"; npm run dev）
```

接口地址、模型、价格、链接都在 `src/shell/config.ts`。

## 隐私和安全

- 密钥只存在你自己的浏览器里（勾了「记住」才存），只发给 `https://api.cllapi.com`；打包后的网页带安全规则（CSP），技术上发不到别的地方。
- **只在官方页面或你自己部署的页面里粘贴密钥；建议为这个工具单独建一把带花费上限的密钥。**（cllapi 文档说「密钥不要写进前端网页」，指的是不要把密钥写死在网页代码里；这里是你自己在自己的浏览器里粘贴，不冲突。）
- 图片只存在你的浏览器里（IndexedDB），生成时才发给接口。
- 没有统计、埋点，不加载任何第三方脚本或字体。

## 费用

按 cllapi 正常价格、每次生成计费：`Nano-Banana-3` 1K / 2K ¥0.15、4K ¥0.18；`Nano-Banana-3-官转`（官方转发）¥0.20 / ¥0.25 / ¥0.35。拆图层**按拆出的层数收费**（背景也算一层，一般 3～8 层，拆之前不知道几层）：`Nano-Banana-3-Layers` 每层 1K / 2K ¥0.10、4K ¥0.15；没拆成可以换 `Nano-Banana-3-Layers-官转`（官方转发）重试，每层 ¥0.20 / ¥0.25 / ¥0.35。认物体用一个小的看图模型，一张图通常不到 1 分钱。以 [价格页](https://cllapi.com/plaza/pricing.html) 为准。

## 说明

本项目与 Google 无关。Nano Banana 是 Google 的模型名，本项目不是 Google 的产品。

## 许可证

MIT
