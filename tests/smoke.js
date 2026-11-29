/* Smoketest: load the extension's content script in a jsdom page and drive the
 * message API like the service worker would. Prints PASS/FAIL per assertion. */
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole } = require('jsdom');

const root = process.argv[2];
const results = [];
function check(name, fn) {
  try {
    const v = fn();
    if (v === false) results.push(['FAIL', name, 'assertion false']);
    else results.push(['PASS', name, v === true ? '' : String(v)]);
  } catch (e) {
    results.push(['FAIL', name, e && e.message]);
  }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const vc = new VirtualConsole();
  const errors = [];
  vc.on('jsdomError', (e) => errors.push('jsdomError: ' + e.message));
  vc.on('error', (...a) => errors.push('console.error: ' + a.join(' ')));

  const dom = new JSDOM(
    '<!doctype html><html><head><title>test</title></head><body><div id="wrap"><video id="v" src="https://x/y.mp4"></video></div></body></html>',
    { runScripts: 'outside-only', pretendToBeVisual: true, virtualConsole: vc, url: 'https://example.com/watch' }
  );
  const { window } = dom;
  window.innerWidth = 1280;
  window.innerHeight = 800;

  window.Element.prototype.getBoundingClientRect = function () {
    const id = this.id || '';
    if (id === 'v') return { x: 240, y: 100, width: 800, height: 450, top: 100, left: 240, right: 1040, bottom: 550 };
    if (id === 'ds-overlay-host') return { x: 240, y: 100, width: 800, height: 450, top: 100, left: 240, right: 1040, bottom: 550 };
    return { x: 0, y: 0, width: 0, height: 0, top: 0, left: 0, right: 0, bottom: 0 };
  };
  Object.defineProperty(window.HTMLElement.prototype, 'clientHeight', {
    configurable: true,
    get() {
      return this.id === 'ds-overlay-host' ? 450 : 0;
    }
  });
  Object.defineProperty(window.HTMLElement.prototype, 'clientWidth', {
    configurable: true,
    get() {
      return this.id === 'ds-overlay-host' ? 800 : 0;
    }
  });

  const hostRef = {};
  window.chrome = {
    storage: {
      local: {
        get: () => Promise.resolve({}),
        set: () => Promise.resolve()
      },
      onChanged: { addListener: (f) => (hostRef.onStorage = f) }
    },
    runtime: {
      connect() {
        const port = {
          name: 'dsl-translate',
          onMessage: { addListener: (f) => (hostRef.onPortMessage = f) },
          onDisconnect: { addListener: () => {} },
          postMessage: (m) => {
            hostRef.posted = hostRef.posted || [];
            hostRef.posted.push(m);
          }
        };
        return port;
      },
      onMessage: { addListener: (f) => (hostRef.onMessage = f) },
      sendMessage: (m, cb) => cb && cb(),
      lastError: null
    }
  };

  const files = ['src/shared/settings.js', 'src/shared/languages.js', 'src/shared/text.js', 'src/content/overlay.js'];
  for (const f of files) {
    window.eval(fs.readFileSync(path.join(root, f), 'utf8'));
  }

  await sleep(200);

  check('load: no jsdom errors', () => {
    if (errors.length) throw new Error(errors.join(' | '));
    return true;
  });
  check('load: DSL globals present', () => {
    if (!window.DSL || typeof window.DSL.sanitizeSettings !== 'function') throw new Error('DSL missing');
    return true;
  });
  check('load: message listener registered', () => {
    if (typeof hostRef.onMessage !== 'function') throw new Error('no message listener');
    return true;
  });

  let status = null;
  hostRef.onMessage({ type: 'dsl:status' }, null, (r) => (status = r));
  check('status before start', () => {
    if (!status || status.ok !== true) throw new Error('bad status ' + JSON.stringify(status));
    if (status.attached !== false) throw new Error('should not be attached before audio starts');
    return true;
  });

  // start capturing like the service worker does
  hostRef.onMessage({ type: 'dsl:audio-status', state: 'capturing', message: '正在监听音轨' });
  await sleep(100);

  let host = window.document.getElementById('ds-overlay-host');
  check('attach: overlay host created', () => {
    if (!host) throw new Error('#ds-overlay-host missing');
    if (!host.shadowRoot) throw new Error('no shadow root');
    return true;
  });
  check('attach: host tracks the video rect', () => {
    const st = host.style;
    if (st.position !== 'fixed') throw new Error('position=' + st.position);
    if (st.left !== '240px' || st.top !== '100px') throw new Error(`left/top=${st.left}/${st.top}`);
    if (st.width !== '800px' || st.height !== '450px') throw new Error(`size=${st.width}/${st.height}`);
    if (st.display !== 'block') throw new Error('display=' + st.display);
    return true;
  });
  check('attach: panel + toolbar rendered', () => {
    const sr = host.shadowRoot;
    if (!sr.querySelector('.panel')) throw new Error('panel missing');
    if (!sr.querySelector('.trans')) throw new Error('trans missing');
    if (!sr.querySelector('.bar')) throw new Error('bar missing');
    const brand = sr.querySelector('.brand').textContent;
    if (brand !== '音轨') throw new Error('brand=' + brand);
    return true;
  });
  check('attach: font scaled to player height', () => {
    const fs = host.style.getPropertyValue('--ds-font');
    const n = parseInt(fs, 10);
    // 39 * min(1.25, 450/720) = 39 * .625 -> clamped >= 13
    if (!(n >= 13 && n <= 64)) throw new Error('font=' + fs);
    return true;
  });

  // ASR text arrives -> debounce -> translate over the port
  hostRef.onMessage({ type: 'dsl:audio-text', text: 'Hello everyone, welcome back.' });
  await sleep(420);
  check('translate: request posted', () => {
    const p = hostRef.posted || [];
    const job = p[p.length - 1];
    if (!job || job.type !== 'translate') throw new Error('no translate job ' + JSON.stringify(p));
    if (!job.text) throw new Error('empty text');
    hostRef.jobId = job.id;
    return 'id=' + job.id + ' text=' + job.text;
  });
  check('translate: panel visible with original line', () => {
    const sr = host.shadowRoot;
    if (sr.querySelector('.panel').dataset.visible !== '1') throw new Error('panel hidden');
    return true;
  });

  // stream a translation back
  hostRef.onPortMessage({ type: 'delta', id: hostRef.jobId, text: '大家好，' });
  await sleep(80);
  hostRef.onPortMessage({ type: 'done', id: hostRef.jobId, text: '大家好，欢迎回来。' });
  await sleep(80);

  check('render: translated text shown', () => {
    const t = host.shadowRoot.querySelector('.trans').textContent;
    if (t !== '大家好，欢迎回来。') throw new Error('trans=' + t);
    return true;
  });
  check('render: status label ok', () => {
    const meta = host.shadowRoot.querySelector('.meta');
    if (meta.dataset.kind !== 'ok') throw new Error('kind=' + meta.dataset.kind);
    return true;
  });
  check('no stray page errors', () => {
    if (errors.length) throw new Error(errors.join(' | '));
    return true;
  });

  // stop -> host should go away after the next scan
  hostRef.onMessage({ type: 'dsl:audio-status', state: 'stopped', message: '已停止' });
  await sleep(9000);
  check('stop: overlay detached', () => {
    if (window.document.getElementById('ds-overlay-host')) throw new Error('host still present');
    return true;
  });

  dom.window.close();
  for (const [s, n, m] of results) console.log(`${s}  ${n}${m ? '  -> ' + m : ''}`);
  const fails = results.filter((r) => r[0] === 'FAIL').length;
  console.log(fails ? `\n${fails} FAILED` : '\nALL PASS');
  process.exit(fails ? 1 : 0);
})();
