# YinXue Milayer

纯前端音乐播放器：本地文件 + 网易云音源，歌词走 Apple Music 的 TTML / AMLL 渲染。

入口：`index.html`

## 特性

- **AMLL 歌词**：逐字擦除、弹簧滚动、模糊、放大、对唱双声部、和声小字、翻译 / 罗马音
- **TTML 歌词源**：`amll-ttml-db` 镜像，无 TTML 时自动回退 yrc / lrc
- **双歌词引擎**：设置里可切回经典滚动模式
- **折行不缩字号**，已唱行 `opacity: 0`，拖动进度时临时显示
- **波浪进度条**：已播段正弦波、未播段直线、播放头竖条 ⇄ 圆点形变
- **间奏动画**：≥7s 空白段落自动显示三点等待
- **响应式布局**：宽屏侧边栏（`sb-side`）/ 窄屏顶部胶囊 tab（`sb-top`）
- **系统媒体信息**：媒体键快进 / 快退切歌；锁屏与系统媒体面板可显示当前歌词，歌手栏显示「歌曲名-歌手」，支持开关
- **迷你播放器**、MV 播放、本地导入、离线缓存、新手引导、快捷键

## 目录

```
index.html          播放器主页面
css/main.css        全局样式
css/amll.css        AMLL 歌词样式
js1/                31 个模块：播放、搜索、歌词、设置、账号、MV…
AMLL-歌词说明.md    歌词引擎的实现记录与参数说明
```

## 首次运行

`js1/cookie.js` 不在仓库里（含真实登录凭据，等同账号密码）。需要自己建：

```js
// js1/cookie.js
window.NC_COOKIE = "MUSIC_U=你的值; __csrf=你的值";
```

不建也能跑，只是拿不到需要登录的音质和接口。

```bash
python3 -m http.server 8960
# 打开 http://127.0.0.1:8960/
```

不要用 `file://` 直接打开，跨域会拦掉 TTML 和音频请求。

## 接口

- 网易云 API：`https://api.replow.org`
- TTML 主源：`https://amll-ttml-db.gbclstudio.cn/ncm-lyrics/{id}.ttml`
- TTML 备用：`https://amll-ttml-db.stevexmh.net/ncm/{id}`

## 说明

仅供个人学习与自用。音源、歌词均来自第三方公开接口，版权归各权利人所有，请勿用于商业分发。
