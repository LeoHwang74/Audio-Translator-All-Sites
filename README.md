# 音轨翻译 · 全站实时字幕

> 监听任意网页的音轨，在本地完成识别与翻译，把简体中文实时叠在视频画面上。不需要 API Key，音频不出本机。

Chrome / Edge 扩展（Manifest V3）。上一代 `YT-Audio-Translator` 只支持 YouTube，本项目把它改成**支持任意网站**：
`tabCapture` 抓当前标签页音轨 → 本地 faster-whisper（Speaches / OpenAI 兼容）识别 → 本地 Ollama（`qwen2.5:3b`）翻译 → 内容脚本把字幕层贴到页面播放器上。

YouTube 依然完整支持（仍使用官方播放器容器，剧场模式、全屏位置与旧版一致）。

## 功能

- **全站可用**：YouTube、B 站、Netflix、Twitch、优酷、播客、在线会议、网页音频播放器都能挂字幕。
- **纯本地**：语音识别与翻译都在本机（`127.0.0.1`），只读取当前标签页的音轨，不读取页面内容。
- **字幕跟着画面走**：自动找页面上可见面积最大的视频，字幕层用 `requestAnimationFrame` 跟随矩形，滚动、缩放、布局变化都不跑位。
- **纯音频页面也能用**：页面没有视频时，字幕铺在窗口底部。
- **三种启动方式**：扩展弹窗按钮、快捷键 `Alt+Shift+A`、页面右键「开始/停止 实时音轨翻译」。
- **顺手翻译选中文本**：右键「翻译所选内容（本地模型）」，用同一套本地模型翻译页面上选中的文字。
- **外观可调**：字号、距底部、背景不透明度，可同时显示识别出的原文。

## 工作原理

```text
当前标签页
  └─ chrome.tabCapture  ──▶  Offscreen 文档（AudioContext + AudioWorklet）
                                 │  16 kHz 单声道 PCM
                                 ▼
                        POST http://127.0.0.1:8000/v1/audio/transcriptions   (faster-whisper)
                                 │  识别文本
                                 ▼
                        POST http://127.0.0.1:11434/v1/chat/completions     (Ollama qwen2.5:3b)
                                 │  增量翻译
                                 ▼
                        Content Script ──▶ 页面播放器上的字幕层
```

## 环境要求

- Chrome / Edge **116+**（`offscreen` + `tabCapture` 需要）
- Windows 上的后端一键脚本依赖 PowerShell（其他平台可手动起服务）
- Python 3.9+（`faster-whisper` / `fastapi` / `uvicorn`）
- [Ollama](https://ollama.com/)（默认模型 `qwen2.5:3b`）

## 安装

### 1. 本地后端

```powershell
git clone https://github.com/LeoHwang74/Audio-Translator-All-Sites.git
cd Audio-Translator-All-Sites

# 装模型 + 起服务（默认 small 模型、20 线程）
powershell -ExecutionPolicy Bypass -File .\install.ps1
```

脚本会把服务装到 `%LOCALAPPDATA%\audio-translator`，并生成 `start-asr.ps1` / `start-all.ps1`；之后日常只需：

```powershell
& "$env:LOCALAPPDATA\audio-translator\start-all.ps1"
```

常用参数：

```powershell
.\install.ps1 -AsrModel small -Threads 20      # 识别模型/线程
.\install.ps1 -OllamaModel qwen2.5:7b          # 换更大的翻译模型
.\install.ps1 -SkipOllama                      # 不用 Ollama，翻译走云端 DeepSeek
.\install.ps1 -NoStart                         # 只安装，不启动
.\install.ps1 -InstallDir D:\tools\audio-translator
```

手动安装（不用脚本时）：

```bash
pip install faster-whisper fastapi uvicorn python-multipart
python tools/asr_server.py          # 监听 127.0.0.1:8000

ollama pull qwen2.5:3b              # 另开一个终端
```

### 2. 加载扩展

1. 打开 `chrome://extensions`，启用右上角「开发者模式」。
2. 点「加载已解压的扩展程序」，选择本仓库根目录（`manifest.json` 所在目录）。
   Release 里的 zip 已经是「根目录直接是 `manifest.json`」的平铺结构，解压后选解压出来的那一层即可；
   如果解压工具又多套了一层同名文件夹，选到里面含 `manifest.json` 的那一层，否则会报「清单文件缺失或不可读取」。
3. 首次安装会打开设置页，确认 ASR 地址（`http://127.0.0.1:8000/v1`）与翻译地址（`http://127.0.0.1:11434/v1`），点「测试服务」验证连通。
4. 点「保存设置」。

安装时浏览器会提示「读取和更改您在所有网站上的数据」——这是给任意站点挂字幕层所必需的权限；扩展只捕获**当前标签页的音轨**，不读取页面内容。

### 3. 使用

打开任意视频 / 直播 / 播客页面 → 点扩展图标「开始音频翻译」，或按 `Alt+Shift+A`，或在页面右键「开始/停止 实时音轨翻译」。仪表盘上的字幕会随识别结果逐句出现。

## 字幕层怎么定位

1. **YouTube**：优先用官方播放器容器（`#movie_player` / `.html5-video-player`），剧场模式与全屏位置和旧版一致。
2. **普通网页**：取当前**可见面积最大**的 `<video>`（按面积、是否在视口内、是否正在播放加权，过小的元素忽略），
   在它上方盖一层 `position: fixed` 字幕层，用 `requestAnimationFrame` 跟随视频矩形。
3. **iframe 播放器**（YouTube 嵌入、Vimeo、站点自绘播放器）：顶层文档看不到 iframe 内的 `<video>`，
   于是退化为找**最大且最像播放器**的 `iframe / embed / object`（`src` 命中 youtube/vimeo/bilibili/twitch/player 等词、带 `allowfullscreen`、宽高比接近 16:9 的加权更高）。
4. **纯音频页面**（播客、在线会议、音乐站）：页面上没有视频就铺整屏底部字幕。
5. **全屏**：播放器把外层容器全屏时，字幕层会被搬进全屏元素；如果浏览器直接把 `<video>` 元素全屏，页面无法再往里插节点，此时只保留音频翻译、不显示字幕（Chrome 平台限制）。

字幕后层是 `pointer-events: none`，不会挡点击；B 站、优酷这类自绘控制条可能被压住一点，用设置里的「距底部」调开即可。

## 设置项

| 项目 | 说明 |
| --- | --- |
| ASR Base URL | 默认 `http://127.0.0.1:8000/v1`，OpenAI 兼容 `/audio/transcriptions` |
| ASR 模型 | 默认 `Systran/faster-whisper-base`（`small` / `medium` 更准但更吃资源） |
| 字号 | 14–64 px |
| 距底部 | 0–55 %，字幕层离视频底边的距离 |
| 字幕背景不透明度 | 20–100 % |
| 同时显示原文 | 译文上方附加识别出的原文 |
| 显示状态提示 | 页面右下角的状态浮条 |

翻译模型和云端兜底（DeepSeek API Key）在设置页里同样可配，默认走本地 Ollama。

## 目录结构

```text
manifest.json               扩展清单（MV3，content script 匹配 http/https 全站）
install.ps1                 Windows 后端一键安装（Python venv + faster-whisper + Ollama）
tools/
  asr_server.py             本地 faster-whisper 的 OpenAI 兼容服务
icons/                      16/32/48/128 图标
src/
  background/               标签页音轨捕获编排、右键菜单、徽标与状态
  content/
    overlay.js              通用字幕层：定位、跟随、渲染（替代旧版 youtube.js）
    selection.js            选中文本翻译
  offscreen/                AudioContext + AudioWorklet，把音轨切成 16k PCM
  options/                  设置页
  popup/                    弹窗（开始/停止、状态、出错提示）
  shared/                   设置、ASR 客户端、翻译、语言表、提示词、文本处理
tests/
  smoke.js                  jsdom 冒烟测试：字幕层渲染、矩形跟随、翻译回传、停止后卸载
  scenarios.js              iframe 播放器 / 纯音频页面 / YouTube 播放器三种定位场景
```

## 已知限制

- 浏览器内部页面（`chrome://`、扩展商店等）禁止注入脚本，弹窗会给出提示。
- 同一时间只捕获一个标签页的音轨（与旧版一致）。
- 受 DRM 保护的内容（Netflix 等）画面无法截取，但标签页音轨仍可被 `tabCapture` 捕获，字幕可用。
- 播放器把 `<video>` 本身全屏时，全屏状态下无法叠加字幕。
- 个别站点把 `<video>` 包在 Shadow DOM 里，当前不会深入 Shadow DOM 查找。
- 识别是分段进行的，字幕会比说话晚 1 秒左右；段太长会按静音切分。

## 自测

`tests/` 下是 jsdom 测试，不需要真实浏览器、不联网：

```bash
npm init -y && npm i jsdom
node tests/smoke.js .        # 字幕层渲染、视频矩形跟随、翻译端口回传、停止后卸载
node tests/scenarios.js .    # iframe 播放器、纯音频页面、YouTube 播放器
```

## 版本

- **v1.1.0** — 全站化：去掉 YouTube 绑定，通用字幕层定位，右键菜单与注入放开到所有 http/https 页面。
- **v1.0.1** — 上一代只支持 YouTube 的版本，见 [LeoHwang74/YT-Audio-Translator](https://github.com/LeoHwang74/YT-Audio-Translator)。

## 许可

[MIT](LICENSE)
