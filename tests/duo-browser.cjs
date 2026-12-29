// Saison mit festen Teams im Browser: über „Verwalten“ starten, eintragen, gewinnen. Alle HTTP-Ziele werden lokal simuliert.
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const read = file => readFileSync(join(__dirname, '../docs', file));
const A = ['Elia', 'Lennart'], B = ['JB', 'Steven'];
const day = (season, date, scores) => scores.map((s, i) => ({ id: `s${season}-${date}-${i}`, at: Date.parse(date + 'T18:00:00Z') + i,
  date, season, a: A, b: B, sets: [s], fun: false, n: 3 }));
const cfg = { season: 2, length: 27, days: 6, fmt: 2, start: 1 }, old = day(2, '2026-12-15', [[6, 4], [3, 6], [6, 5]]);

async function open(browser, width, owner, data, now) {
  const page = await browser.newPage({ viewport: { width, height: 844 }, hasTouch: true, serviceWorkers: 'block' });
  page.setDefaultTimeout(8000);
  const state = { data, sha: 'a'.repeat(40), errors: [] };
  page.on('pageerror', e => state.errors.push(e.message));
  if (owner) await page.addInitScript(() => localStorage.setItem('padel-gh-token', 'test'));
  await page.route('**/*', async route => {
    const req = route.request(), u = new URL(req.url());
    if (u.host === 'padel.test') {
      const file = u.pathname.slice(1) || 'index.html';
      if (['index.html', 'gh-loader.js'].includes(file)) return route.fulfill({ contentType: file.endsWith('.html') ? 'text/html' : 'text/javascript', body: read(file) });
      if (file === 'data.json') return route.fulfill({ json: state.data });
    }
    if (u.hostname !== 'api.github.com' || !owner) return route.abort();
    if (u.pathname === '/user') return route.fulfill({ json: { id: 350206001 } });
    if (u.pathname.endsWith('/padel')) return route.fulfill({ json: { owner: { id: 350206001 }, permissions: { push: true } } });
    if (!u.pathname.endsWith('/contents/docs/data.json')) return route.abort();
    if (req.method() === 'PUT') {
      // Die App zeigt die neue Einstellung schon vor dem Speichern, wie bei langsamer Verbindung.
      await new Promise(done => setTimeout(done, 300));
      state.data = JSON.parse(Buffer.from(req.postDataJSON().content, 'base64'));
      state.sha = (state.sha[0] === 'a' ? 'b' : 'a').repeat(40);
      return route.fulfill({ json: { content: { sha: state.sha } } });
    }
    return route.fulfill({ json: { sha: state.sha, content: Buffer.from(JSON.stringify(state.data)).toString('base64') } });
  });
  await page.clock.setFixedTime(new Date(now + 'T20:00:00+01:00'));
  const synced = () => page.waitForFunction(() => document.querySelector('#syncTime[datetime]') && !document.querySelector('#refreshResults').disabled);
  // Nach dem Speichern lädt die Seite neu. Erst danach stehen Daten und Ansicht fest.
  const save = async sel => {
    await Promise.all([page.waitForEvent('load'), page.locator(sel).first().click()]);
    await synced();
    await page.waitForFunction(() => !document.querySelector('#openCfg').hidden);
  };
  await page.goto('https://padel.test/');
  await synced();
  return { page, state, save, at: sel => page.locator(sel).first(), text: sel => page.locator(sel).first().innerText() };
}
const fits = async page => assert.ok(await page.evaluate(() => [document.documentElement, ...document.querySelectorAll('.sheet,.card')]
  .every(el => el.scrollWidth <= el.clientWidth + 1)), 'Überlauf');

async function starting(browser) {
  const { page, state, save, at, text } = await open(browser, 375, true, { cfg, matches: old }, '2027-01-02');
  await at('#openCfg').click();
  assert.equal(await page.locator('#kinds [aria-pressed=true]').count(), 1);
  await page.getByRole('button', { name: 'Elia und Lennart gegen JB und Steven' }).click();
  await fits(page);
  await at('#newS').click();
  assert.equal(state.data.cfg.season, 2);
  await save('#newS');
  assert.equal(await page.locator('.duo-row').count(), 2);
  assert.deepEqual(state.data.cfg, { ...cfg, season: 3, duo: { 3: 1 } });
  assert.deepEqual(state.data.matches.map(m => m.id), old.map(m => m.id));
  // Ohne Match lässt sich die Auswahl noch ändern, ohne eine Saison zu überspringen.
  await at('#openCfg').click();
  assert.equal(await text('#newS'), 'Auswahl übernehmen');
  await page.getByRole('button', { name: 'Wechselnde Paarungen' }).click();
  await save('#newS');
  assert.equal(await page.locator('#ladder [data-player]').count(), 4);
  assert.deepEqual(state.data.cfg, { ...cfg, season: 3 });
  await page.close();
  assert.deepEqual(state.errors, []);
}

async function winning(browser) {
  const matches = [...old, ...day(3, '2027-01-04', [[6, 2], [6, 3], [4, 6]]), ...day(3, '2027-01-08', [[6, 2], [6, 3]])];
  const { page, state, save, at, text } = await open(browser, 390, true, { cfg: { ...cfg, season: 3, duo: { 3: 1 } }, matches }, '2027-01-08');
  await at('button.pslot.next').click();
  assert.equal(await page.locator('#pickPair').count(), 0);
  await at('#sheetAdd [data-side="0"][data-v="6"]').click();
  await at('#sheetAdd [data-side="1"][data-v="4"]').click();
  await save('#save');
  assert.equal(state.data.matches.length, 9);
  assert.equal(state.data.matches.at(-1).season, 3);
  assert.deepEqual(state.data.cfg.duo, { 3: 1 });
  assert.match(await text('#title'), /Elia und Lennart gewinnen Saison 3/i);
  assert.match(await text('.duo-champ'), /2:0 nach Matchdays/);
  await page.close();
  assert.deepEqual(state.errors, []);
}

// Gäste sehen bei 1:1 den offenen dritten Matchday, und alle Reiter bleiben ohne Überlauf.
async function watching(browser, width) {
  const matches = [...old, ...day(3, '2027-01-04', [[6, 2], [6, 3], [4, 6]]), ...day(3, '2027-01-08', [[2, 6], [3, 6], [6, 4]])];
  const { page, state, at, text } = await open(browser, width, false, { cfg: { ...cfg, season: 3, duo: { 3: 1 } }, matches }, '2027-01-09');
  assert.match(await text('#title'), /Es steht 1:1/i);
  assert.match(await text('.duo-days li:nth-child(3)'), /offen/);
  await fits(page);
  for (const tab of ['spieler', 'teams', 'duell', 'matches', 'saisons', 'start']) { await at(`#tabs [data-t="${tab}"]`).click(); await fits(page); }
  await at('.duo-row').click();
  await fits(page);
  await page.close();
  assert.deepEqual(state.errors, []);
}

module.exports = async browser => {
  await starting(browser);
  await winning(browser);
  await watching(browser, 360);
  await watching(browser, 1280);
  console.log('Feste Teams geprüft');
};
// Dieselbe Umgebung nutzt auch der Test mit rotierenden Teams.
Object.assign(module.exports, { open, fits });
