// „Was wäre, wenn …?“ im Browser, als Gast und als Eigentümer. Alle HTTP-Ziele werden lokal simuliert.
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const read = file => readFileSync(join(__dirname, '../docs', file));
const cfg = { season: 2, length: 27, days: 9, fmt: 2, start: 1 };
const game = (i, day, a, b, set) => ({ id: 'm' + i, at: Date.parse(day + 'T18:00:00Z') + i, date: day, season: 2, a, b, sets: [set], fun: false, n: 3 });
const evening = [[6, 4], [3, 6], [6, 5]].map((s, i) => game(i, '2026-12-15', ['Elia', 'Lennart'], ['JB', 'Steven'], s));

async function check(browser, width, height, owner) {
  const page = await browser.newPage({ viewport: { width, height }, hasTouch: width < 800, serviceWorkers: 'block' });
  page.setDefaultTimeout(8000);
  const errors = [], writes = [];
  let data = { cfg, matches: evening }, sha = 'a'.repeat(40);
  page.on('pageerror', e => errors.push(e.message));
  if (owner) await page.addInitScript(() => localStorage.setItem('padel-gh-token', 'test'));
  await page.route('**/*', route => {
    const req = route.request(), u = new URL(req.url());
    if (req.method() !== 'GET') { writes.push(req.url()); return route.abort(); }
    if (u.host === 'padel.test') {
      const file = u.pathname.slice(1) || 'index.html';
      if (['index.html', 'gh-loader.js'].includes(file)) return route.fulfill({ contentType: file.endsWith('.html') ? 'text/html' : 'text/javascript', body: read(file) });
      if (file === 'data.json') return route.fulfill({ json: data });
    }
    if (u.hostname !== 'api.github.com' || !owner) return route.abort();
    if (u.pathname === '/user') return route.fulfill({ json: { id: 350206001 } });
    if (u.pathname.endsWith('/padel')) return route.fulfill({ json: { owner: { id: 350206001 }, permissions: { push: true } } });
    if (u.pathname.endsWith('/contents/docs/data.json')) return route.fulfill({ json: { sha, content: Buffer.from(JSON.stringify(data)).toString('base64') } });
    return route.abort();
  });
  const at = sel => page.locator(sel).first(), text = sel => at(sel).innerText();
  const put = async (x, y) => { await at(`#sheetSim [data-side="0"][data-v="${x}"]`).click(); await at(`#sheetSim [data-side="1"][data-v="${y}"]`).click(); };
  const fits = async () => assert.ok(await page.evaluate(() => [document.documentElement, ...document.querySelectorAll('.sheet')].every(el => el.scrollWidth <= el.clientWidth + 1)), 'Überlauf bei ' + width);
  const synced = () => page.waitForFunction(() => document.querySelector('#syncTime[datetime]') && !document.querySelector('#refreshResults').disabled);
  try {
    await page.clock.setFixedTime(new Date('2026-12-17T12:00:00+01:00'));
    await page.goto('https://padel.test/');
    await synced();
    if (owner) await at('button.pslot.next').waitFor();
    const ladder = await text('#ladder');
    await at('#simBtn').click();
    assert.equal(await page.locator('#sheetSim #save').count(), 0);
    await put(6, 4);
    assert.equal(await text('.sim-c span'), 'Zwischenstand, 1 von 3');
    // Nach einem fertigen Match öffnet sich das nächste, nach zweien erscheinen die Ausgänge des dritten.
    assert.match(await text('.sim-open .mn'), /^Match 5/);
    await put(6, 3);
    assert.ok(await page.locator('.sim-tip').count());
    await put(5, 6);
    assert.equal(await text('.sim-c span'), 'Stand nach Matchday 2');
    assert.equal(await page.locator('.sim-open').count(), 0);
    await fits();
    // Beim Ändern bleibt das Match offen, bis beide Zahlen stimmen.
    await at('#sheetSim [data-open="0"]').click();
    await at('#sheetSim [data-side="0"][data-v="3"]').click();
    assert.equal(await page.locator('.sim-open').count(), 1);
    await at('#sheetSim [data-side="1"][data-v="6"]').click();
    await at('#simNext').click();
    assert.match(await text('.sim-open .mn'), /^Match 7/);
    await put(6, 0);
    assert.match(await text('.sim-open .mn'), /^Match 8/);
    await at('#simClose').click();
    await page.locator('#sheetSim').waitFor({ state: 'detached' });
    assert.match(await text('#simBtn'), /4 Ergebnisse/);
    assert.equal(await page.evaluate(() => document.activeElement.id), 'simBtn');
    assert.equal(await text('#ladder'), ladder);
    // Beim erneuten Öffnen ist alles noch da. Trifft danach ein echtes Ergebnis ein, beginnt die Simulation neu.
    await at('#simBtn').click();
    assert.equal(await text('.sim-c span'), 'Zwischenstand, 4 von 6');
    data = { cfg, matches: [...evening, game(9, '2026-12-17', ['Elia', 'Steven'], ['JB', 'Lennart'], [6, 1])] };
    sha = 'b'.repeat(40);
    await page.keyboard.press('Escape');
    await page.locator('#sheetSim').waitFor({ state: 'detached' });
    await at('#refreshResults').click();
    await page.waitForFunction(old => document.querySelector('#ladder').innerText !== old, ladder);
    await synced();
    assert.doesNotMatch(await text('#simBtn'), /Ergebnis/);
    await at('#simBtn').click();
    // Beim Eigentümer lädt der Abgleich die ganze Seite neu, dort entfällt der Hinweis.
    if (owner) assert.equal(await page.locator('.sim-note').count(), 0);
    else assert.match(await text('.sim-note'), /neue Ergebnisse/);
    assert.equal(await page.locator('.sim-m.fix').count(), 1);
    assert.equal(await text('.sim-c span'), 'Aktueller Stand');
    await put(6, 2);
    await at('#simReset').click();
    assert.equal(await text('.sim-c span'), 'Aktueller Stand');
    await fits();
    await at('#simClose').click();
    if (owner) {
      // Das echte Eintragen beginnt leer, ohne Zahlen aus der Simulation.
      await at('button.pslot.next').click();
      assert.equal(await page.locator('#sheetAdd .chips [aria-pressed=true]').count(), 0);
      assert.ok(await at('#save').isDisabled());
    }
    assert.deepEqual(writes, []);
    assert.equal(await page.evaluate(() => localStorage.getItem('padel-pending')), null);
  } finally {
    await page.close();
    if (errors.length) throw Error(errors.join('\n'));
  }
}

module.exports = async browser => {
  await Promise.all([[360, 740], [375, 667], [390, 844], [430, 932], [1280, 800]].flatMap(([w, h]) => [false, true].map(async owner => {
    try { await check(browser, w, h, owner); } catch (e) { e.message = `Simulator ${w}px, ${owner ? 'Eigentümer' : 'Gast'}: ${e.message}`; throw e; }
  })));
  console.log('Simulator geprüft');
};
