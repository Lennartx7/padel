// node tests/version-browser.cjs [chromium|webkit] mit Playwright.
// Ein lokaler HTTP-Server erlaubt echte Browser-Caches. Routing würde sie abschalten.
const { createServer } = require('node:http');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const assert = require('node:assert/strict');
const pw = require('playwright-core');
const release = require('../scripts/version.cjs');
const read = f => readFileSync(join(__dirname, '../docs', f));
const originals = Object.fromEntries(['index.html','gh-loader.js','version.txt','restore.js','data.json','vendor/three.min.js',
  'manifest.webmanifest','icons/icon.svg','icons/apple-touch-icon.png'].map(f => [f, read(f)]));
const types = { html: 'text/html', js: 'text/javascript', txt: 'text/plain', json: 'application/json',
  webmanifest: 'application/manifest+json', svg: 'image/svg+xml', png: 'image/png' };

async function check(browser, width, owner) {
  const page = await browser.newPage({ viewport: { width, height: 800 }, reducedMotion: 'reduce', hasTouch: width < 800 });
  page.setDefaultTimeout(8000);
  const errors = [], requests = [];
  let files = originals, offline = false, navigations = 0;
  page.on('pageerror', e => errors.push(e.message));
  page.on('framenavigated', frame => { if (frame === page.mainFrame()) navigations++; });
  const server = createServer((req, res) => {
    const file = req.url.split('?')[0].replace(/^\/padel\//, '') || 'index.html';
    requests.push(file);
    if (req.method !== 'GET' || !Object.hasOwn(files, file) || offline) return res.writeHead(503).end();
    res.writeHead(200, { 'Content-Type': types[file.split('.').at(-1)], 'Cache-Control': 'max-age=600' });
    res.end(files[file]);
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    await page.addInitScript(({ owner, data }) => {
      const get = window.fetch;
      if (owner) {
        localStorage.setItem('padel-gh-token','test');
        // Der Abgleich fünf Sekunden nach dem Start käme auf langsamen Rechnern vor dem Öffnen der Eingabe.
        const later = window.setTimeout;
        window.setTimeout = (fn, ms, ...args) => later(fn, ms === 5000 ? 120000 : ms, ...args);
      }
      window.fetch = async (path, opts) => {
        const url = new URL(path, location.href);
        if (opts?.method && opts.method !== 'GET') throw Error('Schreiben gesperrt');
        if (url.origin === location.origin) return get(path, opts);
        if (url.hostname !== 'api.github.com' || !owner) throw Error('Externes Ziel gesperrt');
        const id = 350206001;
        if (url.pathname === '/user') return Response.json({ id });
        if (url.pathname.endsWith('/padel')) return Response.json({ owner: { id }, permissions: { push: true } });
        return Response.json({ sha: 'a'.repeat(40), content: data });
      };
    }, { owner, data: originals['data.json'].toString('base64') });
    const base = 'http://127.0.0.1:' + server.address().port + '/padel/';
    await page.goto(base + '?view=friend#start');
    await page.locator('#ghFoot').waitFor();
    assert.equal(await page.locator('#ladder .lrow').count(), 4);
    // Ein reiner Loader-Wechsel muss trotz zehn Minuten Cache ankommen.
    const loader = originals['gh-loader.js'] + '\nwindow.newLoader = true;';
    files = { ...originals, 'gh-loader.js': loader, ...release(f => f === 'gh-loader.js' ? loader : read(f)) };
    if (owner) {
      await page.locator(width < 860 ? '#openAdd2' : '#openAdd').click();
      const chip = page.locator('.chips [data-side="0"][data-v="5"]').first();
      await chip.click();
      await page.evaluate(() => window.dispatchEvent(new Event('online')));
      assert.equal(await chip.getAttribute('aria-pressed'), 'true');
      assert.equal(requests.includes('version.txt'), false);
      await page.locator('#cancel').click();
    } else {
      offline = true;
      await page.evaluate(() => window.dispatchEvent(new Event('online')));
      await page.locator('#syncIssue').getByText('Abruf fehlgeschlagen').waitFor();
      await page.waitForFunction(() => performance.getEntriesByType('resource').some(r => r.name.includes('version.txt')));
      offline = false;
      await page.evaluate(() => window.dispatchEvent(new Event('online')));
    }
    await page.waitForURL(/padel-v=/);
    await page.locator('#ghFoot').waitFor();
    assert.equal(await page.evaluate(() => window.newLoader), true);
    assert.equal(await page.locator('#appVersion').getAttribute('content'), files['version.txt'].trim());
    assert.equal(new URL(page.url()).searchParams.get('view'), 'friend');
    assert.equal(new URL(page.url()).hash, '#start');
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await page.waitForFunction(() => performance.getEntriesByType('resource').some(r => r.name.includes('version.txt')));
    assert.equal(await page.locator('#ladder .lrow').count(), 4);
    assert.equal(requests.filter(f => f === 'gh-loader.js').length, 2);
    assert.equal(navigations, 2);
    assert.deepEqual(errors, []);
    console.log(width, owner ? 'Eigentümer' : 'Gast', 'OK');
  } finally { await page.close(); server.close(); }
}

(async () => {
  const engine = process.argv[2] || 'chromium';
  const browser = await pw[engine].launch();
  try {
    for (const width of [360,375,390,430,1280])
      for (const owner of [false,true]) await check(browser, width, owner);
  } finally { await browser.close(); }
})().catch(err => { console.error(err); process.exitCode = 1; });
