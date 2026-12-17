// Playwright mit installiertem Chrome. Alle HTTP-Ziele werden lokal simuliert.
const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const read = file => readFileSync(join(__dirname, '../docs', file));
const url = 'https://padel.test/';
const version = 'b'.repeat(40);
const cfg = { season: 2, length: 27, days: 9, fmt: 2 };
const game = i => ({ id: 'm' + i, at: 1797366511454 + i, date: '2026-12-15', season: 2,
  a: ['Lennart','JB'], b: ['Elia','Steven'], sets: [[6, 4]], fun: false, n: 3 });
const current = { cfg, matches: [game(1), game(3)] };
const backup = { cfg, matches: [game(1), game(2)] };

async function check(browser, width, owner) {
  const page = await browser.newPage({ viewport: { width, height: 780 }, hasTouch: width < 800, reducedMotion: 'reduce', serviceWorkers: 'block' });
  page.setDefaultTimeout(8000);
  const errors = [], writes = [];
  let latest = 'a'.repeat(40), saved = current;
  page.on('pageerror', e => errors.push(e.message));
  if (owner) await page.addInitScript(() => localStorage.setItem('padel-gh-token', 'test'));
  await page.route('**/*', route => {
    const req = route.request(), u = new URL(req.url());
    if (u.origin + '/' === url) {
      const file = u.pathname.slice(1) || 'index.html';
      if (['index.html','gh-loader.js','restore.js'].includes(file))
        return route.fulfill({ contentType: file.endsWith('.html') ? 'text/html' : 'text/javascript', body: read(file) });
      if (file === 'data.json') return route.fulfill({ json: current });
    }
    if (u.hostname !== 'api.github.com' || !owner) return route.abort();
    if (u.pathname === '/user') return route.fulfill({ json: { id: 350206001 } });
    if (u.pathname.endsWith('/padel')) return route.fulfill({ json: { owner: { id: 350206001 }, permissions: { push: true } } });
    if (u.pathname.endsWith('/commits')) return route.fulfill({ json: [
      { sha: version, commit: { committer: { date: '2026-12-15T20:28:49Z' } } }
    ] });
    if (u.pathname.endsWith('/contents/docs/data.json')) {
      if (req.method() === 'PUT') {
        const payload = req.postDataJSON();
        writes.push(payload);
        if (payload.sha !== latest) return route.fulfill({ status: 409, json: {} });
        saved = JSON.parse(Buffer.from(payload.content, 'base64'));
        latest = 'c'.repeat(40);
        return route.fulfill({ json: { content: { sha: latest } } });
      }
      const historical = u.searchParams.get('ref') === version;
      return route.fulfill({ json: { sha: historical ? version : latest,
        content: Buffer.from(JSON.stringify(historical ? backup : saved)).toString('base64') } });
    }
    return route.abort();
  });
  const button = name => page.getByRole('button', { name, exact: true });
  const layout = async () => {
    assert.equal(await page.evaluate(() => [document.documentElement, ...document.querySelectorAll('.sheet')]
      .every(el => el.scrollWidth <= el.clientWidth + 1)), true, 'Horizontaler Überlauf bei ' + width);
  };
  try {
    await page.goto(url);
    await page.locator('#ghFoot').waitFor();
    await require('./sync-browser.cjs')(page, owner, width, current, version);
    await page.getByRole('tab', { name: 'Matches', exact: true }).click();
    await page.locator('.mrow').first().waitFor();
    await layout();
    if (!owner) {
      assert.equal(await page.locator('#openCfg').isVisible(), false);
      assert.equal(await page.locator('#restore').count(), 0);
      assert.equal(writes.length, 0);
      return;
    }
    await page.locator('#openCfg').click();
    await layout();
    const download = page.waitForEvent('download');
    await button('Sicherung speichern').click();
    assert.deepEqual(JSON.parse(readFileSync(await (await download).path(), 'utf8')), current);
    if (width === 390) {
      // Der erste Modulabruf scheitert. Ein zweiter Versuch muss ohne Neuladen funktionieren.
      await page.route('**/restore.js?*', route => route.abort(), { times: 1 });
      await button('Wiederherstellen').click();
      await page.getByText('Wiederherstellung nicht geladen. Bitte erneut versuchen.').waitFor();
      assert.equal(writes.length, 0);
    }
    await button('Wiederherstellen').click();
    await page.locator('input[type=file]').waitFor({ state: 'attached' });
    await layout();
    const upload = text => page.locator('input[type=file]').setInputFiles({
      name: 'padel-sicherung.json', mimeType: 'application/json', buffer: Buffer.from(text)
    });
    await upload('{');
    await page.locator('.restore-footer').getByText(/ungültig/).waitFor();
    assert.equal(writes.length, 0);
    await button('Zurück').click();
    if (width === 390) await upload(JSON.stringify(backup));
    else {
      await button('Frühere Speicherstände').click();
      await page.locator('.restore-stack button').first().click();
    }
    const next = page.getByRole('button', { name: /Auswahl prüfen/ });
    await next.waitFor();
    assert.ok(await next.isDisabled());
    await page.locator('.restore-choice').click();
    await layout();
    await next.click();
    await layout();
    await button('Zurück').click();
    assert.ok(await page.locator('.restore-choice input').isChecked());
    await next.click();
    assert.equal(writes.length, 0);
    if (width === 375) latest = 'd'.repeat(40);
    await button('Wiederherstellen').evaluate(b => { b.click(); b.click(); });
    if (width === 375) {
      await page.locator('.restore-footer').getByText(/Datenstand geändert/).waitFor();
      assert.equal(writes.length, 0);
    } else {
      await page.getByText('Auswahl wiederhergestellt.', { exact: true }).waitFor();
      assert.equal(writes.length, 1);
      assert.equal(writes[0].sha, 'a'.repeat(40));
      assert.deepEqual(JSON.parse(Buffer.from(writes[0].content, 'base64')), { cfg, matches: [game(1), game(2), game(3)] });
    }
  } catch (e) {
    console.error('Simulierte Schreibvorgänge', writes.length, 'Hinweis', await page.locator('.restore-footer [role=status]').allTextContents());
    throw e;
  } finally {
    await page.close();
    if (errors.length) throw Error(errors.join('\n'));
  }
}

(async () => {
  const browser = await chromium.launch({ channel: 'chrome' });
  try {
    // Start, Bildschirmwechsel und sichtbaren Platz vor den Eingabeabläufen prüfen.
    await require('./performance-browser.cjs')(browser);
    for (const width of [360, 375, 390, 430, 1280]) {
      for (const owner of [false, true]) {
        console.log('Abgleich und Wiederherstellung', width + 'px', owner ? 'Eigentümer' : 'Gast');
        await check(browser, width, owner);
      }
    }
  } finally { await browser.close(); }
})().catch(err => { console.error(err); process.exitCode = 1; });
