# 版本记录

## 1.1.0 — 2026-11-30

**从「只支持 YouTube」改为支持任意网站。**

- `manifest.json`：`content_scripts.matches` 由 3 个 YouTube 域名改为 `http://*/*`、`https://*/*`；只注入顶层文档（`all_frames: false`）；名称改为「音轨翻译 · 全站实时字幕」，版本 `1.1.0`。
- `src/content/overlay.js`（新）：替代 `src/content/youtube.js`，不再绑定 `#movie_player`，改为「YouTube 播放器 → 最大可见 `<video>` → 播放器 iframe → 整屏音频页」四级定位，`position: fixed` 覆盖并逐帧跟随矩形；全屏时搬进全屏元素。
- `src/background/service-worker.js`：`ensureYouTubeContent` → `ensurePageContent`，按 `tab.url` 校验 http/https，注入失败给出可读提示；右键菜单 `documentUrlPatterns` 放开到全站，新增 `video` / `audio` 上下文。
- `src/popup/popup.js`：`isYouTube()` → `isSupportedPage()`，去掉「仅支持 YouTube」判断与文案；纯音频页面提示「字幕显示在页面底部」。
- `src/options/options.html`、`src/offscreen/offscreen.html`、`src/popup/popup.html`：标题与品牌文案统一为「音轨翻译」。
- `src/shared/prompts.js`：翻译系统提示词由 “YouTube live captions” 改为 “spoken audio from any web page — videos, live streams, podcasts, online meetings or voice messages”。
- 图标：改为蓝底黄字「AUTR」，由 `tools/make_icons.py` 从主图生成 128 / 48 / 32 / 16 四张 PNG。

性能与生命周期：

- 扫描节拍 1200 ms，全量 DOM 扫描降频到每 3 个周期，其余只同步几何位置。
- 未开始捕获时不扫描 DOM；`document.hidden` 且未捕获时直接返回；非顶层文档直接退出（避免每个 iframe 各出一层字幕、各发一次翻译）。
- 停止后先显示「已停止」约 4.5 秒再卸载字幕层（YouTube 页面除外，保持常驻）。
- 切换播放器或重建字幕层时补回当前句子并重新翻译；hover 监听成对绑定/解绑，避免泄漏。

测试：`tests/smoke.js`（14 项断言）与 `tests/scenarios.js`（iframe / 纯音频 / YouTube 三种场景）在 jsdom 下全部通过，对打包后的 zip 解压副本复测同样通过。

## 1.0.1 — 上一代

只支持 YouTube 的版本，仓库：[LeoHwang74/YT-Audio-Translator](https://github.com/LeoHwang74/YT-Audio-Translator)。
