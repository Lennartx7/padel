// Reproduzierbare Startmessung in Chromium. Nur lokale Dateien, keine Live-Abfragen.
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const read = file => readFileSync(join(__dirname, '../docs', file), 'utf8');
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const median = xs => xs.slice().sort((a,b) => a-b)[Math.floor(xs.length/2)];

module.exports = async function measure(browser) {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, serviceWorkers: 'block' });
  page.setDefaultTimeout(6000);
  const errors = [], samples = { cold: [], warm: [] };
  page.on('pageerror', e => errors.push(e.message));
  const html = read('index.html'), matches = read('data.json');
  const scripts = { 'restore.js': read('restore.js'), 'gh-loader.js': read('gh-loader.js') };
  await page.route('**/*', async route => {
    const req = route.request(), url = new URL(req.url());
    if (url.host !== 'padel.test' || req.method() !== 'GET') return route.abort();
    const file = url.pathname.slice(1);
    if (!file) return route.fulfill({ contentType: 'text/html', body: html });
    if (Object.hasOwn(scripts, file)) {
      await wait(100);
      return route.fulfill({ contentType: 'text/javascript', body: scripts[file] });
    }
    if (file === 'data.json') {
      await wait(650);
      return route.fulfill({ contentType: 'application/json', body: matches });
    }
    return route.abort();
  });
  await page.addInitScript(() => {
    // Gleicher 2D-Pfad für alle Läufe, unabhängig vom Grafiktreiber des Runners.
    const getContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function(type, ...args) {
      return type.startsWith('webgl') ? null : getContext.call(this, type, ...args);
    };
    const stats = window.bootStats = { rows: 0, courts: 0 };
    const watch = new MutationObserver(list => {
      for (const change of list) {
        if (change.target.id === 'ladder' && change.target.querySelector('.lrow[data-k]')) {
          stats.rows++;
          if (stats.rows === 1) requestAnimationFrame(() => { stats.table = Math.round(performance.now()); });
        }
        if (change.target.matches?.('#court > svg') && change.addedNodes.length) stats.courts++;
      }
    });
    watch.observe(document, { subtree: true, childList: true });
  });
  try {
    for (let i = 0; i < 3; i++) {
      for (const mode of ['cold','warm']) {
        await page.goto('https://padel.test/');
        await page.waitForFunction(() => window.bootStats.table && document.querySelector('#syncTime[datetime]') && !document.querySelector('#refreshResults').disabled);
        await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
        const result = await page.evaluate(() => ({
          ...window.bootStats,
          end: performance.getEntriesByType('resource').find(r => r.name.includes('/data.json?'))?.responseEnd,
          restore: performance.getEntriesByType('resource').filter(r => r.name.includes('/restore.js')).length,
          data: performance.getEntriesByType('resource').filter(r => r.name.includes('/data.json?')).length
        }));
        samples[mode].push(result);
        assert.equal(result.data, 1);
        assert.equal(await page.locator('#ladder .lrow').count(), 4);
      }
      await page.evaluate(() => sessionStorage.clear());
    }
    for (const [mode, list] of Object.entries(samples)) {
      console.log('Startmessung', mode, 'Median (ms)', median(list.map(s => s.table)), JSON.stringify(list));
    }
    for (const sample of [...samples.cold, ...samples.warm]) {
      assert.equal(sample.rows, 1, 'Gasttabelle nur einmal aufbauen');
      assert.equal(sample.courts, 1, '2D-Platz nur einmal aufbauen');
      assert.equal(sample.restore, 0, 'Kein Wiederherstellungsskript für Gäste');
    }
    assert.ok(samples.warm.every(s => s.table < s.end), 'Lesekopie vor Abschluss der Netzabfrage sichtbar');
    assert.deepEqual(errors, []);
  } finally { await page.close(); }
  await checkCourt(browser);
};

// Kleines Sichtfenster, anschließend zum Platz scrollen. Mit echtem WebGL, falls verfügbar.
async function checkCourt(browser) {
  const page = await browser.newPage({ viewport: { width: 390, height: 330 }, hasTouch: true });
  const errors = [];
  let downloads = 0;
  page.on('pageerror', e => errors.push(e.message));
  page.setDefaultTimeout(12000);
  await page.route('**/*', route => {
    const req = route.request(), url = new URL(req.url());
    if (url.host !== 'padel.test' || req.method() !== 'GET') return route.abort();
    const file = url.pathname.slice(1) || 'index.html';
    if (file === 'vendor/three.min.js') downloads++;
    if (!['index.html','gh-loader.js','data.json','vendor/three.min.js'].includes(file)) return route.abort();
    const contentType = file === 'index.html' ? 'text/html' : file === 'data.json' ? 'application/json' : 'text/javascript';
    return route.fulfill({ contentType, body: read(file) });
  });
  await page.addInitScript(() => {
    const Observer = IntersectionObserver;
    window.IntersectionObserver = class extends Observer {
      constructor(fn, options) {
        super((entries, observer) => {
          fn(entries, observer);
          if (entries.some(e => e.target.id === 'court')) window.courtVisible = entries.at(-1).isIntersecting;
        }, options);
      }
    };
  });
  try {
    await page.goto('https://padel.test/');
    await page.waitForFunction(() => window.courtVisible === false);
    assert.equal(downloads, 0);
    const supports3D = await page.evaluate(() => {
      const probe = document.createElement('canvas');
      const gl = probe.getContext('webgl2') || probe.getContext('webgl');
      gl?.getExtension('WEBGL_lose_context')?.loseContext();
      return !!gl;
    });
    await page.locator('#court').scrollIntoViewIfNeeded();
    await page.waitForFunction(() => window.courtVisible === true);
    if (supports3D) {
      await page.locator('#court.is3d canvas').waitFor();
      assert.equal(downloads, 1);
    } else {
      await page.locator('#court > svg rect').first().waitFor();
      assert.equal(downloads, 0);
    }
    await page.setViewportSize({ width: 800, height: 600 });
    await page.locator('#court').scrollIntoViewIfNeeded();
    await page.waitForFunction(() => document.querySelector('#court').clientWidth > 500);
    assert.equal(downloads, supports3D ? 1 : 0);
    assert.deepEqual(errors, []);
    console.log('Platz außerhalb des Sichtbereichs ohne Download, nach Scrollen:', supports3D ? 'WebGL' : 'SVG');
  } finally { await page.close(); }
}
