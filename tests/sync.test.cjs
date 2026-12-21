// node --test tests/*.test.cjs — echte App-Logik, simuliertes Netzwerk und DOM.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const vm = require('node:vm');
const read = file => readFileSync(join(__dirname, '../docs', file), 'utf8');
const loader = read('gh-loader.js');
const html = read('index.html');
const version = read('version.txt').trim();
const release = require('../scripts/version.cjs');
const files = path => readFileSync(join(__dirname, '../docs', path));
const newer = release(path => path === 'index.html' ? html.replace('function loadSeason(text)', 'function loadSeason( text )') : files(path));
const nextId = newer['version.txt'].trim();
const source = html.split('<script type="text/plain" id="app">')[1].split('</script>')[0];
const tick = () => new Promise(resolve => setImmediate(resolve));
const entry = { id: 'm1', date: '2026-12-06', season: 2, at: 1, fun: false,
  a: ['Lennart', 'JB'], b: ['Elia', 'Steven'], sets: [[6, 4]] };
const start = { cfg: { season: 2, length: 27 }, matches: [{ ...entry, pre: true, id: 'pre' }] };
const updated = { ...start, matches: [...start.matches, entry] };
const encoded = data => JSON.stringify(data);
const A = 'a'.repeat(40), B = 'b'.repeat(40);

async function phone(options = {}) {
  const state = { data: start, sha: A, reads: 0, pages: 0, versions: 0, reloads: 0, writes: 0, ...options };
  const handlers = {}, timers = new Map(), nodes = {}, values = state.session ?? new Map();
  const element = id => nodes[id] ??= { style: {}, innerHTML: '', setAttribute() {}, before() {}, remove() {},
    appendChild(child) { if (child.tag === 'button') state.login = child; }, querySelectorAll: () => [], addEventListener() {} };
  element('data').textContent = encoded(start);
  element('app').textContent = source;
  element('style').textContent = html.split('<style>')[1].split('</style>')[0];
  const listen = (event, f) => (handlers[event] ??= []).push(f);
  const local = { getItem: k => values.get(k), setItem: (k,v) => values.set(k,v), removeItem: k => values.delete(k) };
  if (state.owner) local.setItem('padel-gh-token', 'test');
  const doc = { documentElement: { dataset: { version: state.current ?? version } }, hidden: false, addEventListener: listen, getElementById: element, createElement: tag => ({...element(tag),tag}),
    querySelector: element, querySelectorAll: q => q === '.toast.action' && state.undo ? [{}] : [], head: { querySelector: element },
    body: { innerHTML: '', appendChild(node) {
      if (node.tag !== 'script') return;
      const script = node.textContent.replace('/* ---------- Start ---------- */', `
        renderPlan = renderLadder = renderPanel = () => {};
        globalThis.inspect = { S, closeSheet, seasonMatches, stats, preChance, openEdit, save,
          writeCfg, setEnded, pendSave, pendGet, backup, undoSave, persist, editing: () => !!E };
      `);
      vm.runInContext(script, ctx, { timeout: 1000 });
    } } };
  const ctx = vm.createContext({
    prompt: () => 'test', alert: msg => { state.message = msg; },
    Date: state.clock || Date, document: doc, window: {}, addEventListener: listen, localStorage: local, sessionStorage: local,
    ResizeObserver: class { observe() {} }, innerWidth: state.width || 390, matchMedia: () => ({ matches: false }),
    URL, history: { replaceState(_, title, url) { state.clean = url; } },
    location: { href: state.href ?? 'https://padel.test/padel/?a=1#spiele',
      replace(url) { state.target = url; state.reloads++; }, reload() { state.reloads++; } }, TextEncoder, TextDecoder, btoa, atob, AbortController,
    setInterval(f, ms) { state.poll = f; state.period = ms; },
    setTimeout(f, ms) { timers.set(f, ms); return f; }, clearTimeout(f) { timers.delete(f); },
    async fetch(url, opts = {}) {
      if (opts.method === 'PUT') { state.writes++; throw Error('kein Schreibzugriff'); }
      if (url === 'version.txt') {
        state.versions++;
        state.versionOptions = opts;
        if (state.versionDelay) await state.versionDelay;
        if (state.offline) throw Error('offline');
        return { ok: !state.versionError, text: async () => state.remote ?? version };
      }
      if (url.startsWith('https://padel.test/')) {
        state.pageOptions = opts;
        state.pageUrl = url;
        state.pages++;
        if (state.htmlDelay) await state.htmlDelay;
        return { ok: !state.pageError, text: async () => state.html ?? html };
      }
      if (url === 'https://api.github.com/user') {
        assert.equal(opts.headers.Authorization, 'Bearer test');
        return { ok: !state.userError, json: async () => ({ id: state.userId ?? 350206001 }) };
      }
      if (url.endsWith('/padel')) return { ok: !state.permissionError, json: async () => ({ owner: { id: state.repoOwner ?? 350206001 }, permissions: { push: !state.readOnly } }) };
      const api = url.includes('/contents/');
      state.reads++;
      if (state.delay) await state.delay;
      if (state.hang) await new Promise((_,reject) => opts.signal?.addEventListener('abort', () => reject(Error('timeout'))));
      if (state.offline) throw Error('offline');
      if (api && state.apiError) return { ok: false, status: state.apiError };
      const text = state.raw ?? encoded(state.data);
      return { ok: true, text: async () => text,
        json: async () => ({ sha: state.sha, content: Buffer.from(text).toString('base64') }) };
    }
  });
  vm.runInContext(loader, ctx);
  await tick();
  return Object.assign(state, { doc, element, timers, local,
    ui: () => ctx.inspect, handle: () => ctx.window.claude.use('artifact'),
    async fire(name, event = {}) { for (const f of handlers[name] || []) f(event); await tick(); }
  });
}

for (const width of [360, 390, 430]) {
  test(width + 'px: Ersatzstand nach Netzrückkehr ohne Seitenwechsel ersetzen', async () => {
    const s = await phone({ width, offline: true });
    assert.equal(s.ui().S.matches.length, 1);
    s.ui().S.tab = 'matches';
    s.data = updated; s.offline = false;
    await s.fire('online');
    assert.equal(s.ui().S.matches.length, 2);
    assert.equal(s.ui().seasonMatches(2).length, 1);
    assert.equal(s.ui().S.tab, 'matches');
    assert.equal(s.reloads, 0);
    assert.equal(await s.handle(), null);
    assert.equal(s.writes, 0);
  });
}

test('Gast: Fehler beim Erstabruf, Erholung auch ohne Online-Ereignis', async () => {
  const s = await phone({ raw: '{' });
  s.raw = null; s.data = updated;
  await s.poll();
  assert.equal(s.ui().S.matches.length, 2);
  assert.equal(s.reloads, 0);
});

test('Standby, Rückkehr und Wiederherstellung aus dem Seiten-Cache', async () => {
  const s = await phone();
  s.doc.hidden = true; s.data = updated;
  const before = s.reads;
  await s.poll(); await s.fire('online');
  assert.equal(s.reads, before);
  s.doc.hidden = false;
  await s.fire('visibilitychange');
  assert.equal(s.ui().S.matches.length, 2);
  s.data = start;
  await s.fire('pageshow', { persisted: true });
  assert.equal(s.ui().S.matches.length, 1);
  assert.equal(s.reloads, 0);
});

test('Geöffnete Eingabe auch bei verspäteter Antwort schützen und nach Schließen abgleichen', async () => {
  const s = await phone();
  let resolve;
  s.delay = new Promise(done => { resolve = done; });
  s.data = updated;
  const pending = s.poll();
  s.element('layer').innerHTML = 'Eingabe';
  resolve(); await pending;
  assert.equal(s.ui().S.matches.length, 1);
  assert.equal(s.reloads, 0);
  s.ui().closeSheet();
  await tick();
  assert.equal(s.ui().S.matches.length, 2);
});

test('Besitzer: identische Lesekopie darf nach API-Ausfall nur durch Neustart schreibbar werden', async () => {
  const s = await phone({ owner: true, apiError: 503 });
  assert.equal(s.ui().S.canWrite, false);
  s.apiError = 0;
  await s.fire('online');
  assert.equal(s.reloads, 1);
  assert.equal(await s.handle(), null);
  assert.equal(s.writes, 0);
});

test('Besitzer: kein Rückfall von bestätigten Daten auf eine ältere Lesekopie', async () => {
  const s = await phone({ owner: true, data: updated });
  assert.equal(s.ui().S.canWrite, true);
  s.data = start; s.apiError = 503;
  await s.poll();
  assert.equal(s.reloads, 0);
  assert.equal(s.ui().S.matches.length, 2);
  s.apiError = 0; s.sha = B;
  await s.poll();
  assert.equal(s.reloads, 1);
});

test('Ungültige Antworten verwerfen, korrigierte Ergebnisse mit gleicher Match-ID neu berechnen', async () => {
  const s = await phone({ data: updated });
  const prev = s.ui().S.matches;
  s.ui().preChance(prev[1]);
  for (const raw of ['{', '{}', encoded({ ...start, matches: [entry, entry] }),
                     encoded({ ...start, matches: [{ ...entry, date: null }] }),
                     encoded({ ...start, matches: [{ ...entry, b: entry.a }] })]) {
    s.raw = raw; await s.poll();
    assert.equal(s.ui().S.matches, prev);
  }
  s.raw = null;
  s.data = { ...updated, matches: [start.matches[0], { ...entry, sets: [[2,6]] }] };
  await s.poll();
  assert.equal(s.ui().S.matches[1].sets[0][0], 2);
  assert.ok(Number.isFinite(s.ui().preChance(s.ui().S.matches[1])));
  assert.equal(s.reloads, 0);
});

test('Parallele Auslöser bündeln, Seite und Daten unabhängig laden', async () => {
  const s = await phone();
  const before = s.reads;
  let done;
  s.versionDelay = new Promise(resolve => { done = resolve; });
  s.data = updated;
  const batch = [s.poll(), s.poll(), s.poll()];
  await tick();
  assert.equal(s.reads, before + 1);
  assert.equal(s.ui().S.matches.length, 2);
  done(); await Promise.all(batch);
  assert.equal(s.period, 60000);
});

test('Zeitüberschreitung beendet hängenden Abruf und erlaubt den nächsten Abgleich', async () => {
  const s = await phone();
  s.hang = true;
  const waiting = s.poll();
  for (const [fn, ms] of s.timers) if (ms === 12000) fn();
  await waiting;
  s.hang = false; s.data = updated;
  await s.poll();
  assert.equal(s.ui().S.matches.length, 2);
});

test('Bleibt ein Formular offen, wird der nächste Abruf nach dem Schließen nachgeholt', async () => {
  const s = await phone({ owner: true });
  const n = s.reads;
  s.element('layer').innerHTML = 'Eingabe';
  s.sha = B; s.data = updated;
  await s.fire('online'); await s.poll();
  assert.equal(s.reads, n);
  assert.equal(s.reloads, 0);
  s.ui().closeSheet();
  await tick();
  assert.equal(s.reloads, 1);
  assert.equal(s.writes, 0);
});

test('Saisonwechsel oder absichtlich leere Liste ist kein Netzfehler', async () => {
  const s = await phone({ data: updated });
  s.data = { cfg: { ...start.cfg, season: 3 }, matches: [] };
  await s.poll();
  assert.equal(s.ui().S.matches.length, 0);
  assert.equal(s.ui().S.cfg.season, 3);
  assert.equal(s.ui().S.canWrite, false);
});

test('Bei vorübergehend fehlgeschlagener Rechteprüfung die Freigabe frisch laden', async () => {
  const s = await phone({ owner: true, permissionError: true });
  assert.equal(s.ui().S.canWrite, false);
  await s.poll();
  assert.equal(s.reloads, 0);
  s.permissionError = false;
  await s.fire('online');
  assert.equal(s.reloads, 1);
  assert.equal(s.ui().S.canWrite, false);
});

test('Rückkehr während eines verlorenen Netzabrufs löst genau einen Folgeabruf aus', async () => {
  const s = await phone();
  let reject;
  s.delay = new Promise((_,fail) => { reject = fail; });
  const pending = s.poll();
  s.data = updated;
  await s.fire('online'); await s.fire('visibilitychange');
  s.delay = null; reject(Error('Netz verloren')); await pending; await tick();
  assert.equal(s.ui().S.matches.length, 2);
  assert.equal(s.reads, 3);
});

const update = { remote: nextId, html: newer['index.html'] };
test('Version und Cache-Schlüssel stimmen mit den ausgelieferten Dateien überein', () => {
  assert.deepEqual(files('gh-loader.js'), readFileSync(join(__dirname, '../gh-loader.js')));
  for (const [file, text] of Object.entries(release(files))) assert.equal(read(file) === text, true, file + ': node scripts/version.cjs ausführen');
  const dataOnly = release(path => path === 'index.html' ? html.replace(/id="data">[^<]*/, 'id="data">{}') : files(path));
  assert.equal(dataOnly['version.txt'].trim(), version);
  assert.notEqual(nextId, version);
});

for (const file of ['index.html', 'gh-loader.js', 'restore.js', 'vendor/three.min.js', 'manifest.webmanifest', 'icons/icon-192.png']) {
  test('Alleinige Änderung an ' + file + ' erreicht eine laufende App', async () => {
    const changed = release(path => path !== file ? files(path) :
      file === 'index.html' ? html.replace('<title>Padel-Saison', '<title>Neu') : Buffer.concat([files(path), Buffer.from(' ')]));
    const remote = changed['version.txt'].trim();
    assert.notEqual(remote, version);
    const s = await phone({ remote, html: changed['index.html'] });
    await s.poll(); await tick();
    assert.equal(s.reloads, 1);
    assert.equal(s.target, 'https://padel.test/padel/?a=1&padel-v=' + remote + '#spiele');
    assert.equal(s.pageUrl, s.target);
    assert.equal(s.pageOptions.cache, 'reload');
    assert.equal(s.versionOptions.cache, 'no-store');
    assert.equal(s.writes, 0);
  });
}

test('Keine Navigation bei Teil-Rollout, Fehlerseite, falscher Kennung oder abgebrochenem HTML', async () => {
  for (const bad of [{ html }, { remote: '<html>offline</html>' }, { versionError: true },
    { pageError: true }, { html: update.html.slice(0, -30) }]) {
    const s = await phone({ ...update, ...bad, data: updated });
    await s.poll(); await tick();
    assert.equal(s.reloads, 0);
    assert.equal(s.ui().S.matches.length, 2);
    Object.assign(s, update, { pageError: false, versionError: false });
    await s.fire('online');
    assert.equal(s.reloads, 1);
  }
});

test('Kaltstart und lange Nutzung: Ergebnisse minütlich, Version alle fünf Minuten, kein HTML bei gleicher Version', async () => {
  let now = Date.now();
  const s = await phone({ clock: class extends Date { static now() { return now; } } });
  const startCheck = [...s.timers].find(([, ms]) => ms === 5000)[0];
  s.data = updated;
  await startCheck(); await tick();
  assert.equal(s.ui().S.matches.length, 2);
  assert.equal(s.versions, 1);
  for (let i = 0; i < 4; i++) { now += 60000; await s.poll(); }
  assert.deepEqual([s.versions, s.pages, s.reloads, s.reads], [1, 0, 0, 6]);
  now += 60000;
  Object.assign(s, update);
  await s.poll(); await tick();
  assert.deepEqual([s.versions, s.pages, s.reloads], [2, 1, 1]);
});

test('Erfolgreiche Versionsprüfung bündelt mehrere Online-Ereignisse', async () => {
  let finish;
  const s = await phone({ ...update, versionDelay: new Promise(resolve => { finish = resolve; }) });
  await s.poll();
  await s.fire('online'); await s.fire('online');
  assert.equal(s.versions, 1);
  s.versionDelay = null;
  finish(); await tick();
  assert.equal(s.reloads, 1);
  assert.equal(s.versions, 1);
});

test('Netzrückkehr während einer scheiternden Versionsprüfung löst genau einen Folgeversuch aus', async () => {
  let fail;
  const s = await phone({ ...update, versionDelay: new Promise((_, reject) => { fail = reject; }) });
  await s.poll();
  await s.fire('online'); await s.fire('online');
  s.versionDelay = null;
  fail(Error('offline')); await tick();
  assert.deepEqual([s.versions, s.pages, s.reloads], [2, 1, 1]);
});

test('Schleifenschutz bei veralteter Navigation, sauberer Link nach erfolgreichem Wechsel', async () => {
  const session = new Map();
  const s = await phone({ ...update, session });
  await s.poll(); await tick();
  assert.equal(s.reloads, 1);
  for (const options of [{ session }, { href: s.target }]) {
    const stale = await phone({ ...update, ...options });
    await stale.poll(); await tick();
    assert.equal(stale.reloads, 0);
    assert.equal(stale.pages, 0);
  }
  const retry = await phone({ ...update, href: s.target, session,
    clock: class extends Date { static now() { return Date.now() + 301000; } } });
  await retry.poll(); await tick();
  assert.equal(retry.target, 'https://padel.test/padel/?a=1#spiele');
  const fresh = await phone({ current: nextId, remote: nextId, href: s.target, session });
  await fresh.poll(); await tick();
  assert.equal(fresh.clean, 'https://padel.test/padel/?a=1#spiele');
  assert.equal(fresh.reloads, 0);
  assert.equal(fresh.pages, 0);
});

for (const width of [360, 375, 390, 430, 1280]) for (const owner of [false, true]) {
  test(width + 'px, ' + (owner ? 'Eigentümer' : 'Gast') + ': Update nach Netzrückkehr und Schließen der Ansicht', async () => {
    const s = await phone({ width, owner, ...update });
    s.offline = true;
    await s.poll(); await tick();
    s.offline = false;
    s.doc.hidden = true;
    await s.fire('online');
    assert.equal(s.versions, 1);
    let finish;
    s.htmlDelay = new Promise(resolve => { finish = resolve; });
    s.doc.hidden = false;
    await s.fire('visibilitychange');
    assert.equal(s.pages, 1);
    s.element('layer').innerHTML = owner ? 'Eingabe' : 'Profil';
    finish(); await tick();
    assert.equal(s.reloads, 0);
    s.ui().closeSheet(); await tick();
    assert.equal(s.reloads, 1);
    assert.equal(s.writes, 0);
  });
}

test('Ein später Versionsabruf darf ein laufendes Speichern nicht unterbrechen', async () => {
  let reply, finish;
  const s = await phone({ owner: true, ...update, htmlDelay: new Promise(resolve => { reply = resolve; }) });
  await s.poll();
  const art = await s.handle();
  s.delay = new Promise(resolve => { finish = resolve; });
  const saving = art.publish('<script type="application/json" id="data">' + encoded(updated) + '</script>');
  reply(); await tick();
  assert.equal(s.reloads, 0);
  s.sha = B;
  finish();
  await assert.rejects(saving, { code: 'conflict' });
  assert.equal(s.writes, 0);
});

test('Nach dem Speichern ist auch die Verzögerung vor der Rückgängig-Meldung geschützt', async () => {
  const session = new Map([['padel-saved-sha', A], ['padel-flash', JSON.stringify({ undo: { id: 'm1' } })]]);
  const s = await phone({ owner: true, ...update, session });
  await s.fire('online');
  assert.equal(s.reloads, 0);
  assert.equal(s.versions, 0);
  const show = [...s.timers].find(([, ms]) => ms === 300)[0];
  const notice = s.element('div');
  notice.firstChild = {};
  notice.querySelector = s.element;
  s.undo = true;
  show(); await tick();
  assert.equal(s.versions, 0);
  s.undo = false;
  [...s.timers].find(([, ms]) => ms === 9000)[0]();
  await tick();
  assert.equal(s.reloads, 1);
});

test('Während Rückgängig oder Wiederherstellung bleibt die Seite erhalten', async () => {
  const s = await phone({ owner: true, ...update, undo: true });
  await s.poll(); await s.fire('pageshow', { persisted: true });
  assert.equal(s.versions, 0);
  s.undo = false;
  s.element('layer').innerHTML = 'Wiederherstellung';
  await s.poll();
  assert.equal(s.reloads, 0);
  s.ui().closeSheet(); await tick();
  assert.equal(s.reloads, 1);
  assert.equal(s.writes, 0);
});

test('Kein ständiges Neuladen bei wechselnder Erreichbarkeit derselben Version', async () => {
  const session = new Map();
  for (const reloads of [1, 0]) {
    const s = await phone({ owner: true, session, offline: true });
    s.offline = false;
    await s.fire('online');
    assert.equal(s.reloads, reloads);
    assert.equal(await s.handle(), null);
  }
});

test('Beim Speichern weder den Stand austauschen noch die Seite neu laden', async () => {
  const s = await phone({ owner: true });
  const art = await s.handle();
  let resolve;
  s.delay = new Promise(done => { resolve = done; });
  const saving = art.publish('<script type="application/json" id="data">' + encoded(updated) + '</script>');
  const n = s.reads;
  await s.fire('online');
  assert.equal(s.reads, n);
  s.sha = B;
  resolve();
  await assert.rejects(saving, { code: 'conflict' });
  assert.equal(s.reloads, 0);
  assert.equal(s.writes, 0);
});

test('Admin-Knöpfe bleiben auch mit dem normalen Button-Layout bis zur Freigabe ausgeblendet', () => {
  assert.match(html, /\.btn\[hidden\]\s*\{\s*display:\s*none\s*!important/);
  for (const id of ['openAdd','openCfg']) assert.match(html, new RegExp('id="' + id + '" hidden'));
});

for (const width of [360, 390, 430, 1280]) {
  test(width + 'px: Gäste können weder Formulare öffnen noch Ergebnisse vormerken', async () => {
    const s = await phone({ width, data: updated });
    const ui = s.ui(), before = encoded([ui.S.cfg, ui.S.matches]);
    assert.equal(ui.S.canWrite, false);
    assert.equal(s.element('openCfg').hidden, true);
    assert.equal(s.element('openAdd').hidden, true);
    assert.equal(s.element('fab').style.display, 'none');
    for (const id of ['openCfg','openAdd','openAdd2']) s.element(id).onclick();
    ui.openEdit('m1');
    assert.equal(ui.editing(), false);
    assert.equal(s.element('layer').innerHTML, '');
    await ui.save();
    await ui.writeCfg({ season: 3 });
    await ui.setEnded('2026-12-17');
    await ui.pendSave();
    await ui.backup();
    await ui.undoSave({ id: 'm1' })();
    assert.equal(await ui.persist(updated), false);
    assert.equal(ui.pendGet().length, 0);
    assert.equal(encoded([ui.S.cfg, ui.S.matches]), before);
    assert.equal(s.writes, 0);
  });
  test(width + 'px: Eigentümer kann weiterhin Ergebnisse und Saison öffnen', async () => {
    const s = await phone({ width, data: updated, owner: true });
    const ui = s.ui();
    assert.equal(ui.S.canWrite, true);
    assert.equal(s.element('fab').style.display, width < 860 ? 'flex' : 'none');
    assert.equal(s.element('openAdd').hidden, false);
    assert.equal(s.element('openCfg').hidden, false);
    s.element(width < 860 ? 'openAdd2' : 'openAdd').onclick();
    assert.ok(ui.editing());
    assert.match(s.element('sheetAdd').innerHTML, /Ergebnis eintragen/);
    ui.closeSheet();
    ui.openEdit('m1');
    assert.match(s.element('sheetAdd').innerHTML, /Match löschen/);
    ui.closeSheet();
    s.element('openCfg').onclick();
    assert.match(s.element('layer').innerHTML, /Neue Saison/);
    ui.closeSheet();
    ui.S.view = 1;
    s.element('openAdd2').onclick();
    assert.equal(ui.editing(), false);
    assert.equal(s.writes, 0);
  });
}

for (const options of [{ userId: 123 }, { repoOwner: 123 }, { readOnly: true }, { apiError: 401 },
                       { userError: true }, { permissionError: true }, { offline: true }]) {
  test('Lesemodus trotz hinterlegtem Schlüssel ' + JSON.stringify(options), async () => {
    const s = await phone({ owner: true, ...options });
    assert.equal(await s.handle(), null);
    assert.equal(s.ui().S.canWrite, false);
    s.element('openCfg').onclick();
    s.element('openAdd2').onclick();
    assert.equal(s.element('layer').innerHTML, '');
    assert.equal(s.ui().editing(), false);
    assert.equal(s.writes, 0);
  });
}

test('Abmeldung in anderem Tab sperrt bereits geöffneten Editor', async () => {
  const s = await phone({ owner: true });
  const art = await s.handle();
  s.local.removeItem('padel-gh-token');
  await s.fire('storage', { storageArea: s.local, key: 'padel-gh-token' });
  assert.equal(s.reloads, 1);
  assert.equal(await s.handle(), null);
  await assert.rejects(art.publish('<script type="application/json" id="data">' + encoded(updated) + '</script>'));
  assert.equal(s.writes, 0);
});

test('Neues Gerät speichert nur den geprüften Schlüssel und kann sich wieder abmelden', async () => {
  const session = new Map(), key = 'padel-gh-token';
  for (const options of [{ userId: 123 }, { userError: true }, { readOnly: true }]) {
    const s = await phone({ session, ...options });
    await s.login.onclick();
    assert.ok(s.message);
    assert.equal(session.has(key), false);
    assert.equal(s.reloads, 0);
    assert.equal(s.writes, 0);
  }
  const guest = await phone({ session });
  await guest.login.onclick();
  assert.equal(guest.reloads, 1);
  assert.equal(session.has(key), true);
  const owner = await phone({ session });
  assert.equal(owner.ui().S.canWrite, true);
  await owner.login.onclick();
  assert.equal(session.has(key), false);
  assert.equal(owner.reloads, 1);
  assert.equal((await phone({ session })).ui().S.canWrite, false);
});

test('Manuell abgleichen, auch bei identischem Inhalt. Fehler behalten Zeit und Daten', async () => {
  let now = Date.parse('2026-12-16T18:35:00Z');
  class Clock extends Date {
    constructor(...args) { super(...(args.length ? args : [now])); }
    static now() { return now; }
  }
  const s = await phone({ data: updated, clock: Clock });
  const button = s.element('refreshResults'), stamp = s.element('syncTime');
  const first = stamp.dateTime;
  assert.ok(Date.parse(first));
  assert.match(stamp.textContent, /Letzter Abgleich \d\d:\d\d/);
  const old = s.ui().S.matches;
  now += 86400000;
  s.offline = true;
  await button.onclick();
  assert.equal(stamp.dateTime, first);
  assert.match(stamp.textContent, /16\.12\.2026/);
  assert.match(s.element('syncIssue').textContent, /fehlgeschlagen/);
  s.offline = false;
  s.raw = encoded({ ...start, matches: [{ ...entry, a: ['Unbekannt','JB'] }] });
  await button.onclick();
  assert.equal(stamp.dateTime, first);
  assert.equal(s.ui().S.matches, old);
  s.raw = null;
  await button.onclick();
  assert.equal(s.element('syncIssue').textContent, '');
  assert.equal(s.reads, 4);
  assert.equal(Date.parse(stamp.dateTime), now);
  assert.equal(s.ui().S.matches, old);
  assert.equal(s.writes, 0);
});

test('Erster Start ohne Netz zeigt den Ersatzstand ohne erfundene Uhrzeit', async () => {
  const s = await phone({ offline: true });
  assert.match(s.element('syncTime').textContent, /Ersatzstand/);
  assert.ok(!s.element('syncTime').dateTime);
  assert.match(s.element('syncIssue').textContent, /fehlgeschlagen/);
  s.offline = false;
  await s.poll();
  assert.ok(Date.parse(s.element('syncTime').dateTime));
  assert.equal(s.element('syncIssue').textContent, '');
});

for (const owner of [false, true]) {
  test('Letzte Lesekopie beim Neustart ohne Netz behalten, Eigentümer ' + owner, async () => {
    const session = new Map();
    const s = await phone({ session, owner, data: updated });
    const cached = await phone({ session, owner, offline: true });
    assert.equal(cached.ui().S.matches.length, 2);
    assert.equal(cached.ui().S.canWrite, false);
    assert.equal(cached.element('syncTime').dateTime, s.element('syncTime').dateTime);
    assert.match(cached.element('syncIssue').textContent, /fehlgeschlagen/);
    cached.offline = false;
    await cached.element('refreshResults').onclick();
    if (owner) assert.equal(cached.reloads, 1);
    else assert.equal(cached.ui().S.matches.length, 1);
  });
}

test('Manueller Abruf und Timer teilen eine Anfrage. Nachträglich geöffnete Eingabe bleibt erhalten', async () => {
  const s = await phone({ owner: true });
  const refresh = s.element('refreshResults'), before = s.element('syncTime').dateTime;
  let finish;
  s.delay = new Promise(resolve => { finish = resolve; });
  s.data = updated; s.sha = B;
  const waiting = refresh.onclick();
  assert.equal(refresh.disabled, true);
  await s.poll();
  assert.equal(s.reads, 2);
  s.ui().openEdit('pre');
  s.element('layer').innerHTML = s.element('sheetAdd').innerHTML; // Im DOM liegt das Formular im Layer.
  finish(); await waiting;
  assert.equal(s.reloads, 0);
  assert.equal(s.ui().editing(), true);
  assert.equal(s.element('syncTime').dateTime, before);
  assert.equal(refresh.disabled, false);
  s.ui().closeSheet();
  await tick();
  assert.equal(s.reloads, 1);
  assert.equal(s.writes, 0);
});

test('Ausfall der Eigentümer-API macht eine ältere öffentliche Kopie nicht zum aktuellen Stand', async () => {
  const session = new Map();
  const s = await phone({ session, owner: true, data: updated });
  const next = await phone({ session, owner: true, apiError: 503 });
  assert.equal(next.ui().S.matches.length, 2);
  assert.equal(next.element('syncTime').dateTime, s.element('syncTime').dateTime);
  assert.equal(next.ui().S.canWrite, false);
  const fallback = await phone({ owner: true, apiError: 503 });
  assert.ok(!fallback.element('syncTime').dateTime);
  assert.match(fallback.element('syncIssue').textContent, /fehlgeschlagen/);
});

test('Fehlerhafter Tab-Speicher kann keinen Datenstand oder Schreibzugriff vortäuschen', async () => {
  const session = new Map([['padel-sync-owner', JSON.stringify({ at: Date.now(), text: '{' })]]);
  const s = await phone({ session, owner: true, offline: true });
  assert.equal(s.ui().S.canWrite, false);
  assert.match(s.element('syncTime').textContent, /Ersatzstand/);
  assert.ok(!s.element('syncTime').dateTime);
  assert.equal(s.writes, 0);
});

test('Automatischer Fehlschlag nach manuellem Erfolg ersetzt die kurzzeitige Bestätigung', async () => {
  const s = await phone();
  await s.element('refreshResults').onclick();
  assert.equal(s.element('refreshLabel').textContent, 'Geprüft');
  s.offline = true;
  await s.poll();
  assert.equal(s.element('refreshLabel').textContent, 'Aktualisieren');
  assert.match(s.element('syncIssue').textContent, /fehlgeschlagen/);
});

for (const owner of [false, true]) {
  test('Beim erneuten Start sofort lesen, Schreibzugriff erst nach frischem Abgleich, Eigentümer ' + owner, async () => {
    const session = new Map();
    const previous = await phone({ session, owner });
    let finish;
    const delay = new Promise(resolve => { finish = resolve; });
    const s = await phone({ session, owner, delay, data: updated, sha: B });
    assert.equal(s.ui().S.matches.length, 1);
    assert.equal(s.element('syncTime').dateTime, previous.element('syncTime').dateTime);
    assert.equal(s.element('refreshResults').disabled, true);
    assert.equal(s.ui().S.canWrite, false);
    s.element('openAdd2').onclick();
    assert.equal(s.ui().editing(), false);
    finish(); await tick();
    assert.equal(s.ui().S.matches.length, 2);
    assert.equal(s.ui().S.canWrite, owner);
    assert.equal(s.element('refreshResults').disabled, false);
    assert.equal(s.reads, 1);
    assert.equal(s.writes, 0);
    if (owner) assert.deepEqual(JSON.parse((await s.handle()).currentSnapshot()), updated);
  });

  test('Detailfenster während des schnellen Starts bewahren, Eigentümer ' + owner, async () => {
    const session = new Map();
    await phone({ session, owner });
    let finish;
    const delay = new Promise(resolve => { finish = resolve; });
    const s = await phone({ session, owner, delay, data: updated, sha: B });
    s.element('layer').innerHTML = 'Details';
    finish(); await tick();
    assert.equal(s.ui().S.matches.length, 1);
    assert.equal(s.ui().S.canWrite, false);
    assert.equal(s.element('layer').innerHTML, 'Details');
    assert.equal(s.reloads, 0);
    s.ui().closeSheet();
    await tick();
    if (owner) assert.equal(s.reloads, 1);
    else assert.equal(s.ui().S.matches.length, 2);
    assert.equal(s.writes, 0);
  });
}

test('Nach dem Speichern keine veraltete Vorschau oder vorzeitiges Rückgängig', async () => {
  const session = new Map();
  await phone({ session, owner: true });
  session.set('padel-saved-sha', B);
  let finish;
  const delay = new Promise(resolve => { finish = resolve; });
  const s = await phone({ session, owner: true, delay, data: updated, sha: B });
  assert.equal(s.ui(), undefined);
  finish(); await tick();
  assert.equal(s.ui().S.matches.length, 2);
  assert.equal(s.ui().S.canWrite, true);
  assert.equal(s.writes, 0);
});
