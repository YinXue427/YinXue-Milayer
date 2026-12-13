<div align="center">

# Milayer

**一个把 Apple Music 的镜头感搬进浏览器的网易云播放器**

逐字歌词 · 液态玻璃 · 一镜到底的转场 · 电视遥控器可用

![version](https://img.shields.io/badge/version-2.79--1211-7c5cff?style=flat-square)
![frontend](https://img.shields.io/badge/frontend-vanilla%20JS-f7df1e?style=flat-square&logo=javascript&logoColor=111)
![backend](https://img.shields.io/badge/backend-Rust%20axum-b7410e?style=flat-square&logo=rust&logoColor=fff)
![desktop](https://img.shields.io/badge/desktop-Tauri%202-24c8db?style=flat-square&logo=tauri&logoColor=fff)

纯静态前端（没有构建步骤，`index.html` 直接打开就是全部）+ 可选的 Rust axum 内置后端 + Tauri 2 桌面壳。

桌面 / 平板客户端（Windows · Linux · Android）：**[YinXue-Milayer-Desktop](https://github.com/YinXue427/YinXue-Milayer-Desktop)**
官网 / 下载页：**[milayer.kesug.com](https://milayer.kesug.com/)**

</div>

![主页](screenshots/home.jpg)

## 这是什么

一个自己用的网易云音乐客户端。目标不是"能播放"，而是**让播放这件事本身有镜头感**：点开一张卡片，卡片会变成一整页；向上滚一下，播放条会缩成一颗圆钮；歌词逐字亮起时，同一行里的字不是整块变白，而是跟着人声从左到右被擦出来。

界面语言参考 Apple Music 与 iOS 26 的 Liquid Glass，控件尺寸和间距参考 Apple HIG；交互反馈（涟漪、状态层、焦点环）参考 Material 3。

下面每一节都是真实界面截图，不是概念稿。

---

## 界面

### 传统板块

`设置 → 歌曲展示模式 → 传统板块`。按 Apple Music 的列表节奏重排过：72px 行高、56px 圆角封面、标题与"歌手 · 专辑"两行、时长用**等宽数字贴到最右**（`margin-left:auto` + `tabular-nums`，距边 18px），行间是一条 `inset` 细线而不是色块。

悬停时不是"图标变亮"，而是整个播放面板浮到封面位置——10px 圆角、1px 白描边、磨砂背板，和 Apple Music 点住专辑封面时浮出播放键是同一个动作。操作按钮改成绝对定位浮在时长左侧，不再挤占布局，所以时长永远是齐的。

![传统板块](screenshots/list.jpg)

### 全屏播放器

左侧封面带轻微 3D 倾斜（随鼠标位置偏转），右侧是滚动歌词。当前行左侧有一条竖线指示，已唱行淡出，间奏 ≥7 秒时会给三个点的等待动画。底部进度条是**正弦波**：已播段是波、未播段是直线，播放头在竖条和圆点之间形变。

顶栏在 3 秒无操作后自动淡出进入沉浸，鼠标一动就回来——全屏时右上角那组按钮是 iOS 26 式的玻璃胶囊。

![全屏播放器](screenshots/player.jpg)

### 播放队列

拖拽排序（行跟着指针走、中间画插入指示线、落定高亮），删除按钮按下去图标转 90° 变红，当前行是三根跳动的柱子。所有按压反馈都是 Material 3 的涟漪 + 状态层，不是简单的 `opacity`。

抽屉打开时背景整体虚化，只留 440px 的一条。

![播放队列](screenshots/queue.jpg)

### 歌单 / 专辑详情

封面是 24px 圆角的玻璃片，背后带一圈同色光晕；标题、副标题、曲目数依次排开，下面是整张列表。这一页本身也是从被点的卡片"长"出来的（见下面的转场一节）。

![歌单详情](screenshots/detail.jpg)

### 设置

左边是设置项，右边是**实时歌词预览**——改字号、行距、逐字淡入宽度、弹簧参数，右边立刻按当前歌词重排，不用退出去看效果。两套歌词引擎（AMLL / 经典）的参数各自独立保存，来回切不会互相覆盖。

音质、接口地址、背景模式（封面 / 流体 / 随机 / 自定义）、模糊度、黑色遮罩、界面缩放（75%–130%）、展示模式、遥控器开关都在这一页。

![设置](screenshots/settings.jpg)

### 遥控器模式

给电视和大屏用的。方向键在卡片、导航、按钮之间按**几何方向**跳焦点——不是"下一个 tab"，而是按主轴距离 + 垂直偏移罚分找最近的那个，所以从卡片往下会落在正下方那一列，不会跳到隔壁。

**OK 短按 = 点击，长按 520ms = 直接进全屏播放器**；返回键逐层退（队列抽屉 → 子页 → 播放页 → 详情/歌手页 → 列表）。

焦点环没有用浏览器那套：不调 `el.focus()`、不调 `scrollIntoView()`。系统 focus 会触发 UA 的滚动和 TV 浏览器的空间导航，跟自定义光环抢控制权；`scrollIntoView` 是平滑滚动，连按方向键时上一帧还在滚、下一帧就拿中间坐标去选目标，必然跳错格。这里的做法是自己算滚动容器的目标 `scrollTop` 瞬时写入，环的位置每帧重测、用与帧率无关的指数跟随追上，所以滚动、容器形变、界面缩放、页面转场都能跟上。

环是内黑 / 中白 / 外黑三圈描边，白底（侧栏选中项）和白卡上都看得见。

![遥控器模式](screenshots/remote.jpg)

---

## 歌词

- **AMLL 逐字**：逐字擦除、弹簧滚动、模糊、放大、对唱双声部、和声小字、翻译 / 罗马音
- **TTML 主源**：`amll-ttml-db` 镜像（两个备用域名），拿不到 TTML 时自动回退 yrc / lrc
- **双引擎**：设置里可切回经典滚动模式，两套参数各自保存
- 折行不缩字号；已唱行 `opacity: 0`，拖动进度时临时显示
- 间奏 ≥7s 自动显示三点等待
- 行距、字号、逐字淡入宽度、弹簧过渡、3D 倾斜、背景模糊都可调
- 系统媒体信息：媒体键切歌，锁屏与系统媒体面板可显示当前歌词

## 播放

- **交叉淡化**：当前歌最后 N 秒渐弱、下一首同时渐强，0–12 秒可调（0 = 关闭）。开启后自动预取下一首地址并后台缓冲，交接时 seek 到对应位置，中间不留空档
- **两种点歌方式**：替换队列（接上整张列表）/ 插播下一首（播完自动回原列表，类似 Apple Music 的「接下来播放」）
- **列表播完自动续**：任意队列播到最后一首，会拿它作种子接着取相似歌曲，一直延伸；提前一首预取，播完不用等接口
- **随心听**：起点 7 首 = 我喜欢的随机 1 + 官方四榜单各 1 + 每日推荐 1 + 私人雷达 1，可「换一批」；点一首开播后以它为种子取相似歌接在后面，播到链尾再拿链尾继续。候选池一次拉够存本地，**一天内「换一换」只重抽、不再打接口**（`RADIO_POOL_TTL = 24h`）
- 波浪进度条；播放进度记忆，启动接着上次位置继续
- 本地导入、离线缓存、MV 播放

## 转场与动效

- **卡片 → 整页（一镜到底）**：点歌单 / 专辑 / 歌手卡片、设置与关于的行，都从被点的那个方块长成整页，返回时收回原处。点卡片时把整张卡（封面 + 渐变 + 标题）做成快照，等比放大到铺满视口再淡出，同时新页面淡入并轻微回缩——看到的是这张卡本身变成了一整页。放大时封面自动换 800×800 高清图
- **飞行用 Web Animations**：显式 `from/to`，不依赖"上一帧已经渲染过"，所以不会出现起点丢帧导致的瞬移或闪；`transform` 与 `opacity` 都跑在合成器上
- **关闭用双重缓冲**：先建快照与详情页逐像素重合，再切视图，最后启动动画——列表不会晚半拍出现
- **mini 条 → 全屏播放器**：`clip-path` 一镜到底；向上滚动时播放条收缩成右下角圆钮（封面变正圆、带描边），滚回顶部或切 tab 复原，单击展开、双击进播放器。收起期间 mini 只压透明度、不离开渲染层，回弹时逐像素接续不闪
- **背景换图**：双层交叉淡变，不再"啪"地换一张
- 转场期间不停毛玻璃、不切背景、不让迷你条滑入，避免和别的动画叠在一起
- 曲线：进场 `cubic-bezier(.32,.72,0,1)` 460ms、退场 340ms（进慢出快）

## 界面与适配

- 响应式：宽屏侧边栏（可折叠成图标栏）/ 窄屏顶部胶囊 tab，全部页面适配竖屏
- **顶栏渐变模糊**：越靠上模糊越重、压暗越深，往下平滑放开——父级 `mask` 裁子级 `backdrop-filter`，绕开 Chromium 里同元素失效的问题
- 侧栏通透毛玻璃、滚动内容顶部渐变遮罩
- 播放页沉浸模式；右上角按钮组为玻璃胶囊
- **界面缩放** 75%–130%（用 `.app` 的 transform 并补回宽高，不牵扯 `100vh`）
- 主题色、背景模糊度、黑色遮罩不透明度可调；背景跟随封面取色
- 歌曲详情页（磨砂玻璃）：歌名别名、歌手、专辑资料、词曲编、专辑介绍
- **播放器显隐规则**：设置 / 关于 / 开发者子页不显示播放器；全屏播放页不显示 mini 条与圆钮；遥控器模式下只留右下角圆钮
- 新手引导、快捷键、开发者模式（连点版本号 5 次开启，可改接口地址 / 类型 / 请求头、查看 Cookie）

## 工程

- **零构建**：没有 bundler、没有 npm 依赖。`index.html` 里按顺序 `<script>` 引 40 个模块，改完刷新即可
- **性能策略**：页面切换期间临时关掉毛玻璃（`body.ui-moving`）；离屏 tab 挂 `content-visibility: hidden`；卡片用 `contain-intrinsic-size` 占位；动画结束交还图层
- **资源版本**：所有 css/js 都带 `?v=` 查询串，改哪个 bump 哪个，避免吃旧缓存

## 目录

```
index.html            播放器主页面
css/main.css          全局样式
css/amll.css          AMLL 歌词样式
js1/                  40 个模块：播放、搜索、歌词、队列、设置、账号、MV…
  zoom-transition.js  一镜到底的转场引擎（卡片→整页、mini↔播放器）
  lyrics-engine.js    歌词引擎切换与 AMLL 渲染
  remote-mode.js      遥控器模式（自算焦点与滚动）
  queue.js            播放队列（拖拽 / 涟漪 / 均衡器）
screenshots/          README 截图
AMLL-歌词说明.md      歌词引擎的实现记录与参数说明
```

## 跑起来

仓库里**没有** `js1/cookie.js`，它也不是配置文件。它属于**扩展类型**——给第三方插件预留的一个加载入口：`js1/devcookie.js` 在「关于」页连点头像 5 次后弹出输入框，填任意脚本路径，页面就用 `loadScript` 把它挂进来，再读取它写下的 `window.NC_COOKIE`。所以「快捷登录」只是这个钩子的第一个用例，以后换主题、接别的音源、挂脚本都可以走同一条路，主代码一行不用改。

```js
// js1/cookie.js —— 示例插件，照这个约定写就行，非必需
window.NC_COOKIE = "MUSIC_U=你的值; __csrf=你的值";
```

被加载的脚本只要暴露 `window.NC_COOKIE`（字符串，或 `{ MUSIC_U, __csrf }` 对象）；`normalizeCookie()` 只保留 `MUSIC_U` / `MUSIC_A` / `__csrf` / `MUSIC_R_U` / `MUSIC_SNS` 五个键，其余会被丢掉。

不加载任何插件也能跑，只是拿不到需要登录的音质、每日推荐和私人雷达。

```bash
python3 -m http.server 8960
# 打开 http://127.0.0.1:8960/
```

不要用 `file://` 直接打开，跨域会拦掉 TTML 和音频请求。

## 桌面版

[**YinXue-Milayer-Desktop**](https://github.com/YinXue427/YinXue-Milayer-Desktop) 是独立的 Tauri 2 工程，同一套前端 + 内置 Rust 后端，Windows / Linux / Android 三端：

```
milayer-desktop/
├── ui/            前端副本（与根目录同步）
├── backend/       Rust axum 内置后端，固定 http://127.0.0.1:17890
├── src-tauri/     Tauri 2 外壳（含 gen/android 平板工程）
└── ci/build.yml   三平台构建流水线
```

内置后端已实现 `/song/*`、`/album`、`/artist`、`/playlist`、`/search`、`/simi/*` 等路由，不需要外网 API 也能用；`/simi/song` 支持 `limit` / `offset` 翻页（网页版用的公有后端只回 5 首）。

## 接口

| 用途 | 地址 |
| --- | --- |
| 网易云 API | [`https://api.replow.org`](https://api.replow.org)（兼容 [`wyy.4z.ink`](https://wyy.4z.ink) 的 `X-API-Token` / `X-Registered-Origin`） |
| TTML 主源 | [`https://amll-ttml-db.gbclstudio.cn/ncm-lyrics/{id}.ttml`](https://amll-ttml-db.gbclstudio.cn/ncm-lyrics/{id}.ttml) |
| TTML 备用 | [`https://amll-ttml-db.stevexmh.net/ncm/{id}`](https://amll-ttml-db.stevexmh.net/ncm/{id}) |
| 相似歌曲 | `/simi/song?id=`、`/simi/playlist?id=`、`/simi/artist?id=`（后两个需登录） |
| 主页文案 | 一言音乐分类 [`https://v1.hitokoto.cn/?c=j`](https://v1.hitokoto.cn/?c=j) |

## 说明

仅供个人学习与自用。音源、歌词均来自第三方公开接口，版权归各权利人所有，请勿用于商业分发。
