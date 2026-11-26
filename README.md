# 广州塔 · Canton Tower

> 广州塔与猎德大桥的交互式三维光色研究 —— 24 小时城市光照、0–600 米自由视点、塔与桥的结构拆解。

![广州塔全景](preview-tower.png)

**在线预览** · [主版本](https://fastanya10-web.github.io/canton-tower-3d/) &nbsp;|&nbsp; [单文件版](https://fastanya10-web.github.io/canton-tower-3d/dist/canton-tower.html)

`three.js 0.169` · `原生 HTML / CSS / JS` · `无构建步骤` · `零外部素材`

---

## 预览

| 黄昏 · 黄金时刻 | 夜间 · 车流 |
| --- | --- |
| ![黄昏](preview-dusk.png) | ![夜间](preview-night.png) |

| 正午 · 猎德大桥 | 全景 · 结构标注 |
| --- | --- |
| ![正午](preview-pylon.png) | ![全景](preview-tower.png) |

## 这是什么

以广州塔与猎德大桥为对象的**程序化三维场景**：塔身双曲面、24 根钢柱与 46 道钢环、观光摩天轮与天线桅杆、
猎德大桥的贝壳形桥塔、主缆与吊索、天河 CBD 天际线、江面与车流，全部由代码实时生成，
不加载任何外部模型或贴图。界面以"观察仪器"为设计语言：左侧是 24 小时光色环，右侧是视点高度刻度，
底部是视角与结构操作台。

## 功能

- **24H 光色环** — 拖动太阳／月亮改变时刻，天空、色温、反射与灯光连续过渡；双击回到"现在"。
- **0–600 m 视点高度** — 从江面一路升到天线桅杆顶端，右侧刻度尺与滑块实时联动。
- **视角预设** — 全景 / 塔腰 / 塔顶 / 大桥 / 车流 / 天河 / 结构，七组镜头一键切换。
- **结构拆解** — 广州塔与猎德大桥的爆炸视图，钢柱、钢环、桥塔、主缆分层展开。
- **实时车流** — 猎德大桥与天河主干道上的车辆按车道行驶，车灯与尾灯随昼夜变化。
- **结构标注** — 600 m 天线桅杆 / 450 m 塔顶观景·摩天轮 / 280 m 纤细腰身 / 168 m 钢结构栈道。
- **光色预设** — 四组色板，配合环境雾与水面反射调整整体氛围。

## 技术

- **three.js 0.169**：以 ES Module + `importmap` 从 CDN 加载，无打包器、无 `node_modules`。
- **原生前端**：一个 `index.html` + 一个 `style.css` + 一个 `app.js`，改完刷新即可看到效果。
- **几何程序化**：塔身由带扭转的双曲面扫掠而成，钢柱钢环按参数阵列分布；桥梁主缆走抛物线，
  吊索按等间距布置；城市体块与车辆为实例化几何，全部由数学与噪声生成。
- **单文件导出**：`dist/canton-tower.html` 把 three.js、样式与逻辑全部内联，双击即可离线运行。

## 目录结构

```
.
├── index.html              主页面：DOM 骨架与界面文案
├── style.css               界面样式：仪器面板、刻度尺、光色环
├── app.js                  三维场景、光照、车流与交互逻辑
├── dist/
│   └── canton-tower.html   单文件版（three.js 与全部资源内联，离线可开）
├── design/                 设计方案图：总览与细节
└── preview-*.png           预览截图（1440 × 900）
```

## 本地运行

主版本通过 ES Module 加载 three.js，需要用 HTTP 访问：

```bash
# 任选其一
python -m http.server 8080
npx serve .
```

然后打开 <http://localhost:8080>。

不想起服务器的话，直接双击 `dist/canton-tower.html` 即可。

## 部署

仓库 **Settings → Pages → Source** 选择 `Deploy from a branch`，分支 `main`、目录 `/ (root)`。

发布后：

- 主版本 `https://fastanya10-web.github.io/canton-tower-3d/`（首次加载需联网取 three.js）
- 单文件版 `https://fastanya10-web.github.io/canton-tower-3d/dist/canton-tower.html`（完全离线）

## 设计方案

| 总览 | 细节 |
| --- | --- |
| ![方案总览](design/方案-总览.png) | ![方案细节](design/方案-细节.png) |

## 说明

本项目为写意还原的三维展示实验，塔与桥的比例、构件数量均按视觉表现调整，非测绘级模型。
页面中的时间、天气与车流为模拟数据。
