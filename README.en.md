# Audio Translator · Real-time Subtitles on Any Site

English | [简体中文](README.md)

Chrome / Edge extension (Manifest V3). Press play on **any** web page, and the tab's audio is transcribed and translated locally, then shown as Simplified Chinese subtitles overlaid on the page video.

This is the successor of [YT-Audio-Translator](https://github.com/LeoHwang74/YT-Audio-Translator), which only worked on YouTube. YouTube is still fully supported (it keeps using the official player container, so theater mode and fullscreen placement behave exactly as before).

```text
tab audio ──▶ tabCapture ──▶ local faster-whisper  ──▶ local Ollama (qwen2.5:3b) ──▶ subtitle overlay
              (16 kHz PCM)      /v1/audio/transcriptions    /v1/chat/completions
```

## Features

- **Works everywhere**: YouTube, Bilibili, Netflix, Twitch, Youku, podcasts, online meetings, any HTML5 audio player.
- **Fully local**: ASR and translation both run on `127.0.0.1`, no API key needed, audio never leaves the machine.
- **Follows the video**: picks the largest visible `<video>`, then tracks its rectangle with `requestAnimationFrame`, so scrolling, zooming and layout changes do not break the overlay.
- **Audio-only pages**: when a page has no video, subtitles sit at the bottom of the window.
- **Three ways to start**: popup button, `Alt+Shift+A`, or the page context menu.
- **Translate selected text**: context menu item “翻译所选内容（本地模型）” reuses the same local model.
- **Adjustable look**: font size, bottom offset, backdrop opacity, optional original text line.

## Requirements

- Chrome / Edge **116+** (`offscreen`, `tabCapture`)
- Python 3.9+ for the local ASR service, [Ollama](https://ollama.com/) for translation
- Windows PowerShell for the one-click installer (any OS works if you start the services manually)

## Install

### 1. Local backend

```powershell
git clone https://github.com/LeoHwang74/Audio-Translator-All-Sites.git
cd Audio-Translator-All-Sites
powershell -ExecutionPolicy Bypass -File .\install.ps1
```

It installs into `%LOCALAPPDATA%\audio-translator` and generates `start-asr.ps1` / `start-all.ps1`; afterwards just run:

```powershell
& "$env:LOCALAPPDATA\audio-translator\start-all.ps1"
```

Manual setup:

```bash
pip install faster-whisper fastapi uvicorn python-multipart
python tools/asr_server.py        # 127.0.0.1:8000
ollama pull qwen2.5:3b            # separate terminal
```

### 2. Load the extension

1. Open `chrome://extensions` and enable **Developer mode**.
2. **Load unpacked** → select this repository root (where `manifest.json` lives).
3. The options page opens on first install: check the ASR URL (`http://127.0.0.1:8000/v1`) and the translation URL (`http://127.0.0.1:11434/v1`), hit **Test service**, then save.

Chrome will ask for permission to read data on all websites — that is required to inject the subtitle layer anywhere. The extension only captures the **current tab's audio track**, never page content.

### 3. Use it

Open any video / live stream / podcast page → click the extension → **开始音频翻译**, press `Alt+Shift+A`, or right-click the page → “开始/停止 实时音轨翻译”.

## How the overlay is placed

1. **YouTube**: the official player container (`#movie_player` / `.html5-video-player`) is used first.
2. **Regular pages**: the visible `<video>` with the largest weighted area wins; a `position: fixed` layer is placed over it and follows its rect on every animation frame.
3. **iframe players** (embedded YouTube, Vimeo, custom players): the top document cannot see the inner `<video>`, so the biggest player-like `iframe / embed / object` is used instead (boosts for `src` matching youtube/vimeo/bilibili/twitch/player, `allowfullscreen`, and a 16:9-ish aspect ratio).
4. **Audio-only pages**: full-width subtitles pinned to the bottom.
5. **Fullscreen**: the layer is moved into the fullscreen element; if the browser makes the `<video>` element itself fullscreen, no node can be inserted, and only audio translation continues.

The layer is `pointer-events: none`, so it never blocks clicks.

## Known limitations

- `chrome://` pages and the extension store cannot be injected — the popup reports it.
- Only one tab is captured at a time.
- DRM video (Netflix) cannot be screenshotted, but the **audio track is still capturable**, so subtitles work.
- No subtitle in `<video>`-element fullscreen (Chrome platform limit).
- Videos wrapped in Shadow DOM are not searched.
- Subtitles lag speech by about a second (segment-based recognition).

## Tests

```bash
npm init -y && npm i jsdom
node tests/smoke.js .        # overlay rendering, rect tracking, translation round-trip, unmount on stop
node tests/scenarios.js .    # iframe player, audio-only page, YouTube player
```

## License

[MIT](LICENSE)
