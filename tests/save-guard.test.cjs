// node --test tests/save-guard.test.cjs — keine Netzwerkzugriffe, keine echten Spieldaten.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const vm = require('node:vm');
const loader = readFileSync(join(__dirname, '../docs/gh-loader.js'), 'utf8');
const A = 'a'.repeat(40), B = 'b'.repeat(40);
const match = id => ({ id, season: 2, at: 1, date: '2026-12-04', fun: false,
  a: ['Lennart', 'JB'], b: ['Elia', 'Steven'], sets: [[6, 4]] });
const old = { cfg: { season: 2, length: 27 }, matches: [{ ...match('pre'), pre: true }] };
const current = { ...old, matches: [...old.matches, match('second')] };
const wrap = d => '<script type="application/json" id="data">' + JSON.stringify(d) + '</script>';
const tick = () => new Promise(resolve => setImmediate(resolve));

async function boot(options = {}) {
  const state = { sha: A, data: current, puts: [], reloads: 0, ...options };
  const nodes = { data: { textContent: JSON.stringify(old) }, app: { textContent: 'app' }, layer: { innerHTML: '' } };
  const noop = () => {};
  const ctx = {
    AbortController, TextDecoder, TextEncoder, atob, btoa, window: {}, sessionStorage: state.sessionStorage,
    localStorage: { getItem: () => state.guest ? null : 'test', removeItem: noop },
    document: {
      getElementById: id => nodes[id], addEventListener: noop,
      createElement: () => ({ style: {}, appendChild: noop, setAttribute: noop }),
      body: { appendChild: noop }
    },
    location: { reload() { state.reloads++; } },
    addEventListener: noop, setTimeout: noop, clearTimeout: noop, setInterval: f => { state.check = f; },
    async fetch(url, opts = {}) {
      if (url === './') return { ok: false };
      if (url.startsWith('data.json?')) return { ok: true, text: async () => JSON.stringify(old) };
      if (url === 'https://api.github.com/user') {
        assert.equal(opts.headers.Authorization, 'Bearer test');
        return { ok: !state.userError, json: async () => ({ id: state.userId ?? 350206001 }) };
      }
      if (url.endsWith('/padel')) return { ok: true, json: async () => ({ owner: { id: state.repoOwner ?? 350206001 }, permissions: { push: !state.readOnly } }) };
      if (url.includes('/commits?') || url.includes('?ref=')) {
        state.historyReads ??= [];
        state.historyReads.push(url);
        assert.equal(opts.headers.Authorization, 'Bearer test');
        assert.equal(opts.method, undefined);
        if (state.historyOffline) return { ok: false, status: 503 };
        return { ok: true, json: async () => url.includes('/commits?')
          ? [{ sha: B, commit: { committer: { date: '2026-12-15T20:31:11Z' } } }]
          : { content: Buffer.from(JSON.stringify(old)).toString('base64') } };
      }
      assert.match(url, /\/contents\/docs\/data\.json/);
      if (opts.method === 'PUT') {
        const { sha, content } = JSON.parse(opts.body);
        state.puts.push({ sha, data: JSON.parse(Buffer.from(content, 'base64').toString()) });
        if (state.race) state.sha = B;
        if (sha !== state.sha) return { ok: false, status: 409 };
        return { ok: true, json: async () => ({ content: { sha: B } }) };
      }
      if (state.delay) await state.delay;
      if (state.offline) throw new Error('offline');
      if (state.status) return { ok: false, status: state.status };
      const raw = state.raw ?? JSON.stringify(state.data);
      return { ok: true, json: async () => ({ sha: state.sha, content: Buffer.from(raw).toString('base64') }) };
    }
  };
  vm.runInNewContext(loader, ctx);
  await tick();
  state.use = ctx.window.claude.use;
  state.art = () => state.use('artifact');
  state.displayed = () => JSON.parse(nodes.data.textContent);
  state.layer = nodes.layer;
  return state;
}

for (const opts of [{ offline: true }, { status: 503 }, { status: 401 }, { guest: true },
                     { raw: '{' }, { data: { cfg: {} } }, { sha: null },
                     { data: { ...old, matches: [match('x'), match('x')] } }]) {
  test('Keine Schreibfreigabe nach unsicherem Start ' + JSON.stringify(opts).slice(0, 40), async () => {
    const s = await boot(opts);
    const handle = await s.art();
    s.offline = false; s.status = 0; s.raw = null; s.sha = B; s.data = current;
    await s.check();
    if (handle) await handle.publish(wrap(old)).catch(() => {});
    assert.equal(s.puts.length, 0);
    assert.equal(handle, null);
    assert.equal(await s.art(), null);
  });
}

test('Gültiger leerer Start bleibt beschreibbar', async () => {
  const s = await boot({ data: { ...old, matches: [] } });
  assert.equal(s.displayed().matches.length, 0);
  assert.ok(await s.art());
});

test('Nur ein Speichervorgang bis zum Neuladen, alle Einträge erhalten', async () => {
  const s = await boot(), art = await s.art();
  const next = { ...current, matches: [...current.matches, match('new')] };
  const results = await Promise.allSettled([art.publish(wrap(next)), art.publish(wrap(next))]);
  assert.equal(results.filter(r => r.status === 'fulfilled').length, 1);
  await assert.rejects(art.publish(wrap(next)));
  assert.deepEqual(s.puts, [{ sha: A, data: next }]);
  assert.equal(s.reloads, 1);
});

test('Änderung auf zweitem Gerät vor dem Speichern stoppt schon vor dem PUT', async () => {
  const s = await boot(), art = await s.art();
  s.sha = B;
  await assert.rejects(art.publish(wrap(current)), { code: 'conflict' });
  assert.equal(s.puts.length, 0);
  assert.equal(s.reloads, 0);
});

test('Eingabe während eines laufenden Abgleichs bleibt offen und auf Version A', async () => {
  const s = await boot(), art = await s.art();
  let release;
  s.delay = new Promise(resolve => { release = resolve; });
  const checking = s.check();
  s.layer.innerHTML = 'Eingabe';
  s.sha = B; s.data = { ...current, matches: [...current.matches, match('remote')] };
  release(); await checking;
  assert.equal(s.reloads, 0);
  assert.deepEqual(s.displayed(), current);
  await assert.rejects(art.publish(wrap(current)), { code: 'conflict' });
  assert.equal(s.puts.length, 0);
});

test('Änderung zwischen Vorprüfung und PUT greift auf den Versionsschutz zurück', async () => {
  const s = await boot({ race: true }), art = await s.art();
  await assert.rejects(art.publish(wrap(current)), { code: 'conflict' });
  assert.equal(s.puts[0].sha, A);
  assert.equal(s.reloads, 0);
  await assert.rejects(art.publish(wrap(current)), { code: 'conflict' });
  assert.equal(s.puts.length, 1);
});

test('Vorübergehender Lesefehler erlaubt sicheren zweiten Versuch', async () => {
  const s = await boot(), art = await s.art();
  s.offline = true;
  await assert.rejects(art.publish(wrap(current)));
  assert.equal(s.puts.length, 0);
  s.offline = false;
  await art.publish(wrap(current));
  assert.equal(s.puts.length, 1);
});

test('Keine ungültigen oder doppelten Einträge schreiben', async () => {
  const s = await boot(), art = await s.art();
  await assert.rejects(art.publish(wrap({})));
  await assert.rejects(art.publish(wrap({ ...old, matches: [match('x'), match('x')] })));
  assert.equal(s.puts.length, 0);
});

test('Kein implizites Entfernen, auch nicht bei expliziter Freigabe einer anderen ID', async () => {
  const s = await boot(), art = await s.art();
  await assert.rejects(art.publish(wrap(old)), { code: 'conflict' });
  await assert.rejects(art.publish(wrap(old), { removeId: 'pre' }), { code: 'conflict' });
  assert.equal(s.puts.length, 0);
});

test('Änderung des Inhalts bei unveränderter Versionsangabe blockiert', async () => {
  const s = await boot(), art = await s.art();
  s.data = { ...current, matches: [match('second'), match('third')] };
  await assert.rejects(art.publish(wrap(current)), { code: 'conflict' });
  assert.equal(s.puts.length, 0);
});

// Originale Eingabe- und Speicherfunktionen mit simulierten DOM-Elementen ausführen.
const source = readFileSync(join(__dirname, '../docs/index.html'), 'utf8')
  .split('<script type="text/plain" id="app">')[1].split('</script>')[0];

async function app(s, storage = new Map()) {
  const noop = () => {};
  const elements = {};
  const element = id => elements[id] ??= { style: {}, querySelectorAll: () => [], addEventListener: noop };
  const doc = s.displayed();
  element('data').textContent = JSON.stringify(doc);
  const localStorage = { getItem: k => storage.get(k), setItem: (k,v) => storage.set(k,v), removeItem: k => storage.delete(k) };
  const ctx = {
    document: { getElementById: element, querySelectorAll: () => [], addEventListener: noop,
      head: { querySelector: noop }, body: { innerHTML: wrap(doc) } },
    window: { claude: { use: s.use } },
    addEventListener: noop, setTimeout: noop, clearTimeout: noop, ResizeObserver: class { observe() {} },
    localStorage, sessionStorage: localStorage, innerWidth: 390, matchMedia: () => ({ matches: false })
  };
  const injected = source.replace('/* ---------- Start ---------- */', `
    render = () => {};
    toast = () => {};
    globalThis.ui = { openEdit, undoSave, pendSave, save, pendGet,
      add() { openAdd(2); E.sets = [[6, 3]]; drawSheet(); },
      ready() { return S.canWrite; }
    };`);
  vm.runInNewContext(injected, ctx, { timeout: 1000 });
  await tick();
  assert.ok(ctx.ui.ready());
  return { ...ctx.ui, element };
}

test('Konflikt merkt neue Eingabe vor, Nachtragen nutzt frische Daten und erhält Pre-Matches', async () => {
  const pending = new Map();
  const s = await boot(), ui = await app(s, pending);
  ui.add();
  s.sha = B;
  await ui.save();
  assert.equal(s.puts.length, 0);
  assert.match(ui.element('live').textContent, /vorgemerkt.*neu laden/);
  assert.equal(ui.pendGet().length, 1);
  const data = { ...current, matches: [...current.matches, match('remote')] };
  const next = await boot({ sha: B, data });
  const fresh = await app(next, pending);
  await fresh.pendSave();
  assert.deepEqual(next.puts[0].data.matches.slice(0, 3), data.matches);
  assert.equal(next.puts[0].data.matches.length, 4);
  assert.equal(fresh.pendGet().length, 0);
});

test('Änderung bei Konflikt bleibt im Formular, keine neue Partie vorgemerkt', async () => {
  const s = await boot(), ui = await app(s);
  ui.openEdit('second');
  s.sha = B;
  await ui.save();
  assert.match(ui.element('live').textContent, /Änderung nicht gespeichert/);
  assert.equal(ui.element('save').disabled, false);
  assert.equal(ui.pendGet().length, 0);
  assert.equal(s.puts.length, 0);
});

test('Bestätigtes Löschen und Rückgängig nach einem neuen Match dürfen genau eine ID entfernen', async () => {
  const s = await boot(), ui = await app(s);
  ui.openEdit('second');
  await ui.element('delM').onclick();
  await ui.element('delM').onclick();
  assert.deepEqual(s.puts[0].data, old);
  const next = await boot(), fresh = await app(next);
  await fresh.undoSave({ id: 'second', cfg: current.cfg })();
  await tick();
  assert.deepEqual(next.puts[0].data, old);
});

test('Kein Rückgängig auf einem fremden oder veralteten Stand', async () => {
  const values = new Map();
  const sessionStorage = { getItem: k => values.get(k), setItem: (k,v) => values.set(k,v), removeItem: k => values.delete(k) };
  const s = await boot({ sessionStorage }), art = await s.art();
  values.set('padel-flash', 'Test');
  await art.publish(wrap(current));
  const saved = [...values];
  await boot({ sessionStorage, sha: B });
  assert.equal(values.get('padel-flash'), 'Test');
  saved.forEach(([k,v]) => values.set(k,v));
  await boot({ sessionStorage, sha: A });
  assert.equal(values.has('padel-flash'), false);
});

test('Fehler im zweiten Satz darf keinen Schreibzugriff freischalten', async () => {
  const s = await boot({ data: { ...old, matches: [{ ...match('m'), sets: [[6, 4], [3]] }] } });
  assert.equal(await s.art(), null);
});

for (const options of [{ userId: 123 }, { readOnly: true }, { repoOwner: 123 }, { userError: true }]) {
  test('Vor Speichern neu prüfen, bei fehlender Freigabe kein PUT ' + JSON.stringify(options), async () => {
    const s = await boot(), art = await s.art();
    assert.ok(art);
    Object.assign(s, options);
    await assert.rejects(art.publish(wrap(current)), { code: 'denied' });
    assert.equal(s.puts.length, 0);
    assert.equal(s.reloads, 0);
  });
}

test('Lesen einer früheren Sicherung ändert die Schreibbasis nicht', async () => {
  const s = await boot(), api = await s.art();
  assert.deepEqual(JSON.parse(api.currentSnapshot()), current);
  const versions = await api.versions(2);
  assert.equal(versions[0].sha, B);
  assert.deepEqual(JSON.parse(await api.snapshotAt(B)), old);
  assert.match(s.historyReads[0], /path=docs%2Fdata.json&per_page=20&page=2/);
  assert.match(s.historyReads[1], /data.json\?ref=b{40}$/);
  assert.equal(s.puts.length, 0);
  assert.deepEqual(JSON.parse(api.currentSnapshot()), current);
  await assert.rejects(api.publish(wrap(old)), { code: 'conflict' });
  s.sha = B;
  await assert.rejects(api.publish(wrap(current)), { code: 'conflict' });
  assert.equal(s.puts.length, 0);
});

test('Kein Schreiben oder Datenwechsel bei ungültigem oder nicht erreichbarem Verlauf', async () => {
  const s = await boot({ historyOffline: true }), api = await s.art();
  await assert.rejects(api.versions(0));
  await assert.rejects(api.snapshotAt('invalid'));
  assert.equal(s.historyReads, undefined);
  await assert.rejects(api.versions());
  await assert.rejects(api.snapshotAt(B));
  assert.deepEqual(JSON.parse(api.currentSnapshot()), current);
  assert.equal(s.puts.length, 0);
});
