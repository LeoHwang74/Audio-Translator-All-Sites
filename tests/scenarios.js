/* Scenario tests: iframe player, audio-only page, YouTube mock. */
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

const root = process.argv[2];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
function check(name, fn) {
  try {
    const v = fn();
    results.push(['PASS', name, v === true || v === undefined ? '' : String(v)]);
  } catch (e) {
    results.push(['FAIL', name, e && e.message]);
  }
}

function boot(html, url, rects) {
  const errors = [];
  const dom = new JSDOM(html, { runScripts: 'outside-only', pretendToBeVisual: true, url });
  const w = dom.window;
  w.innerWidth = 1280;
  w.innerHeight = 800;
  w.Element.prototype.getBoundingClientRect = function () {
    const id = this.id || (this.getAttribute && this.getAttribute('data-key')) || '';
    if (rects[id]) return rects[id];
    if (id === 'ds-overlay-host') return rects.__host || { x: 0, y: 0, width: 0, height: 0, top: 0, left: 0, right: 0, bottom: 0 };
    return { x: 0, y: 0, width: 0, height: 0, top: 0, left: 0, right: 0, bottom: 0 };
  };
  Object.defineProperty(w.HTMLElement.prototype, 'clientHeight', {
    configurable: true,
    get() {
      return this.id === 'ds-overlay-host' ? (rects.__host ? rects.__host.height : 0) : 0;
    }
  });
  const R = {};
  w.chrome = {
    storage: { local: { get: () => Promise.resolve({}), set: () => Promise.resolve() }, onChanged: { addListener: () => {} } },
    runtime: {
      connect() {
        return { name: 'dsl-translate', onMessage: { addListener: (f) => (R.port = f) }, onDisconnect: { addListener: () => {} }, postMessage: () => {} };
      },
      onMessage: { addListener: (f) => (R.msg = f) },
      sendMessage: (m, cb) => cb && cb(),
      lastError: null
    }
  };
  for (const f of ['src/shared/settings.js', 'src/shared/languages.js', 'src/shared/text.js', 'src/content/overlay.js']) {
    w.eval(fs.readFileSync(path.join(root, f), 'utf8'));
  }
  return { dom, w, R, errors };
}

(async () => {
  /* ---- scenario A: iframe 播放器 ---- */
  {
    const rect = { x: 160, y: 80, width: 960, height: 540, top: 80, left: 160, right: 1120, bottom: 620 };
    const { w, R } = boot(
      '<!doctype html><body><div><iframe data-key="player" src="https://www.youtube.com/embed/abc" allowfullscreen></iframe></div></body>',
      'https://blog.example.com/post/1',
      { player: rect }
    );
    await sleep(150);
    R.msg({ type: 'dsl:audio-status', state: 'capturing', message: 'x' });
    await sleep(150);
    const host = w.document.getElementById('ds-overlay-host');
    check('iframe: overlay attached to iframe rect', () => {
      if (!host) throw new Error('no host');
      if (host.style.left !== '160px' || host.style.top !== '80px') throw new Error(host.style.left + '/' + host.style.top);
      if (host.style.width !== '960px') throw new Error('width ' + host.style.width);
      return true;
    });
    check('iframe: host placed in body', () => {
      if (host.parentElement !== w.document.body) throw new Error('parent ' + host.parentElement.tagName);
      return true;
    });
    w.close();
  }

  /* ---- scenario B: 纯音频页面 ---- */
  {
    const { w, R } = boot('<!doctype html><body><h1>Podcast</h1><audio src="a.mp3"></audio></body>', 'https://podcast.example.com/ep1', {});
    await sleep(150);
    R.msg({ type: 'dsl:audio-status', state: 'capturing', message: 'x' });
    await sleep(150);
    const host = w.document.getElementById('ds-overlay-host');
    check('audio-only: page mode overlay', () => {
      if (!host) throw new Error('no host');
      if (host.style.position !== 'fixed') throw new Error(host.style.position);
      if (host.style.left !== '0px' || host.style.top !== '0px') throw new Error('inset ' + host.style.left);
      return true;
    });
    check('audio-only: status reports page kind', () => {
      let st = null;
      R.msg({ type: 'dsl:status' }, null, (r) => (st = r));
      if (!st || st.playerKind !== 'page') throw new Error(JSON.stringify(st));
      return true;
    });
    w.close();
  }

  /* ---- scenario C: YouTube mock（无音频也应显示提示层） ---- */
  {
    const rect = { x: 0, y: 60, width: 1280, height: 720, top: 60, left: 0, right: 1280, bottom: 780 };
    const { w, R } = boot(
      '<!doctype html><body><div id="movie_player"><video></video></div></body>',
      'https://www.youtube.com/watch?v=1',
      { movie_player: rect, __host: rect }
    );
    await sleep(150);
    // 触发一次 tick（等待周期较长，这里直接发 status 触发不了 tick，改发 audio-status idle）
    R.msg({ type: 'dsl:audio-status', state: 'idle', message: '' });
    await sleep(1600);
    const host = w.document.getElementById('ds-overlay-host');
    check('youtube: host attached without audio', () => {
      if (!host) throw new Error('no host');
      if (host.parentElement && host.parentElement.id !== 'movie_player' && host.parentElement !== w.document.body) {
        throw new Error('parent ' + (host.parentElement.id || host.parentElement.tagName));
      }
      return true;
    });
    check('youtube: uses absolute inset mode', () => {
      if (!host) throw new Error('no host');
      if (host.style.position !== 'absolute') throw new Error(host.style.position);
      if (host.style.right !== '0px' || host.style.bottom !== '0px') throw new Error('inset ' + host.style.right);
      return true;
    });
    w.close();
  }

  for (const [s, n, m] of results) console.log(`${s}  ${n}${m ? '  -> ' + m : ''}`);
  const fails = results.filter((r) => r[0] === 'FAIL').length;
  console.log(fails ? `\n${fails} FAILED` : '\nALL PASS');
  process.exit(fails ? 1 : 0);
})();

