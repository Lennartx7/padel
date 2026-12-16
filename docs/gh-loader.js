// Padel-Saison · © 2026 Lennartx7 · Alle Rechte vorbehalten.
// GitHub-Pages-Ersatz für die Artifact-Laufzeit (window.claude): liest data.json, speichert per GitHub-API.
(() => {
  const OWNER = 'Lennartx7', REPO = 'padel', FILE = 'data.json', REPO_PATH = 'docs/data.json', KEY = 'padel-gh-token';
  const API = `https://api.github.com/repos/${OWNER}/${REPO}`;
  const $ = id => document.getElementById(id);
  let token = null, expired = false;
  // Nur der beim Start angezeigte API-Stand darf die Basis eines Schreibvorgangs sein.
  let base = null, saving = false;
  try { token = localStorage.getItem(KEY) } catch (e) {}
  const hdr = () => ({ Authorization: 'Bearer ' + token, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' });
  const b64dec = s => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/\n/g, '')), c => c.charCodeAt(0)));
  const b64enc = s => { const u = new TextEncoder().encode(s); let r = ''; for (let i = 0; i < u.length; i += 8192) r += String.fromCharCode.apply(null, u.subarray(i, i + 8192)); return btoa(r) };

  function matchIds(text) {
    const data = JSON.parse(text);
    if (!Number.isInteger(data?.cfg?.season) || data.cfg.season < 1 || !Array.isArray(data.matches))
      throw new Error('Ungültige Saisondaten');
    const ids = new Set();
    for (const match of data.matches) {
      if (typeof match?.id !== 'string' || !match.id || ids.has(match.id) ||
          !Array.isArray(match.a) || match.a.length !== 2 || !Array.isArray(match.b) || match.b.length !== 2 ||
          !Array.isArray(match.sets) || !match.sets.length || match.sets.length > 3 ||
          match.sets.some(pair => !Array.isArray(pair) || pair.length !== 2 ||
            pair.some(v => !Number.isInteger(v) || v < 0 || v > 20)))
        throw new Error('Fehlendes oder doppeltes Match');
      ids.add(match.id);
    }
    return ids;
  }

  async function readOwner() {
    const r = await fetch(`${API}/contents/${REPO_PATH}?t=${Date.now()}`, { headers: hdr(), cache: 'no-store' });
    if (r.status === 401) {
      try { localStorage.removeItem(KEY) } catch (e) {}
      token = null; expired = true;
    }
    if (!r.ok) throw new Error('GitHub ' + r.status);
    const j = await r.json();
    if (!/^[a-f0-9]{40}$/i.test(j.sha) || typeof j.content !== 'string')
      throw new Error('Dateiversion fehlt');
    const text = b64dec(j.content);
    return { text, sha: j.sha, ids: matchIds(text) };
  }

  async function readData() {
    if (token) {
      try { return await readOwner() } catch (e) { /* Pages nur als Lesekopie nutzen */ }
    }
    const r = await fetch(`${FILE}?t=${Date.now()}`, { cache: 'no-store' });
    if (!r.ok) throw new Error('Ergebnisse nicht erreichbar');
    const text = await r.text();
    matchIds(text);
    return { text };
  }

  async function canPush() {
    if (!token) return false;
    try { const r = await fetch(API, { headers: hdr() }); return r.ok && !!(await r.json()).permissions?.push } catch (e) { return false }
  }

  const conflict = () => Object.assign(new Error('Datenstand geändert'), { code: 'conflict' });
  const art = {
    async publish(html, { removeId } = {}) {
      if (!base || !token || saving) throw conflict();
      const m = html.match(/<script type="application\/json" id="data">([\s\S]*?)<\/script>/);
      if (!m) throw new Error('kein data-Block');
      const ids = matchIds(m[1]);
      // Nur explizites Löschen oder Rückgängig darf genau diese eine ID entfernen.
      for (const id of base.ids) if (!ids.has(id) && id !== removeId) throw conflict();

      saving = true;
      try {
        const latest = await readOwner();
        if (latest.sha !== base.sha || latest.text !== base.text) throw conflict();
        // Auch wenn sich nach der Vorprüfung etwas ändert, gilt die ursprüngliche Version.
        const r = await fetch(`${API}/contents/${REPO_PATH}`, {
          method: 'PUT', headers: hdr(),
          body: JSON.stringify({ message: 'Ergebnis gespeichert', content: b64enc(m[1]), sha: base.sha })
        });
        if (r.status === 409 || r.status === 422) throw conflict();
        if (!r.ok) throw new Error('GitHub ' + r.status);
        base = null;
        // Rückgängig gehört nur zu genau dem Stand, den dieser Tab gespeichert hat.
        try {
          const saved = await r.json();
          if (saved.content?.sha) sessionStorage.setItem('padel-saved-sha', saved.content.sha);
        } catch (e) { /* Das Schreiben war erfolgreich, auch ohne Rückgängig. */ }
        location.reload();
      } finally { saving = false }
    }
  };

  // Speichern-Knopf für Bild, Video und Sicherung, wo der Browser keine Dateien teilen kann (z. B. Desktop)
  let canShareFiles = false;
  try { canShareFiles = !!navigator.canShare?.({ files: [new File([''], 'a.png', { type: 'image/png' })] }) } catch (e) {}
  const downloads = {
    async save({ filename, data }) {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(data); a.download = filename;
      document.body.appendChild(a); a.click();
      setTimeout(() => { URL.revokeObjectURL(a.href); a.remove() }, 1000);
    }
  };

  window.claude = {
    use: async n => {
      if (n === 'artifact') return base && await canPush() ? art : null;
      if (n === 'user') return { canEdit: () => !!base && canPush() };
      if (n === 'downloads' && !canShareFiles) return downloads;
      throw new Error('nicht verfügbar');
    }
  };

  function footer() {
    const f = document.createElement('div');
    f.id = 'ghFoot';
    f.style.cssText = 'text-align:center;padding:8px 16px calc(' + (token ? 104 : 24) + 'px + env(safe-area-inset-bottom))';
    const b = document.createElement('button');
    b.className = token || expired ? 'btn sec' : 'btn';
    // Zuschauer sehen nur einen unauffälligen Link, Lennart einen echten Knopf
    b.style.cssText = 'font-size:14px;min-height:44px' + (token || expired ? '' : ';background:none;border:0;color:#5B6472;text-decoration:underline');
    b.textContent = token ? 'Eintragen auf diesem Gerät beenden' : expired ? 'Schlüssel abgelaufen, neu freischalten' : 'Eintragen (nur Lennart)';
    b.onclick = async () => {
      if (token) { try { localStorage.removeItem(KEY) } catch (e) {} return location.reload() }
      const t = (prompt('GitHub-Schlüssel einfügen') || '').trim();
      if (!t) return;
      token = t;
      if (!(await canPush())) { token = null; alert('Der Schlüssel passt nicht oder darf das Repo „padel“ nicht ändern.'); return }
      try { localStorage.setItem(KEY, t) } catch (e) {}
      location.reload();
    };
    f.appendChild(b);
    const c = document.createElement('p');
    c.style.cssText = 'margin:8px 0 0;font-size:12px;color:#5B6472';
    c.textContent = '© 2026 Lennartx7 · Alle Rechte vorbehalten';
    f.appendChild(c);
    document.body.appendChild(f);
  }

  // Neue Ergebnisse und neue App-Fassungen von selbst übernehmen: beim Zurückkehren in die App und jede Minute.
  // Nie während ein Fenster offen ist (z. B. beim Eintragen), damit nichts Getipptes verloren geht.
  let dataTxt = null;
  const page = () => fetch('./', { cache: 'reload' }).then(r => r.ok ? r.text() : null).catch(() => null);
  async function check() {
    if (document.hidden || saving || $('layer')?.innerHTML) return;
    try {
      const [d, p] = await Promise.all([readData(), page()]);
      // Ein Formular kann sich auch während der beiden Abrufe geöffnet haben.
      if (document.hidden || saving || $('layer')?.innerHTML) return;
      if (base && !d.sha) return;
      if (dataTxt !== null && d.text !== dataTxt) return location.reload();
      // Neue Fassung: Programm oder Gestaltung im frischen HTML weichen von der geladenen Seite ab. Höchstens alle 5 Minuten, damit ein träger Cache keine Schleife auslöst.
      const part = re => (p.match(re) || [])[1];
      if (p && (part(/<script type="text\/plain" id="app">([\s\S]*?)<\/script>/) !== $('app').textContent || part(/<style>([\s\S]*?)<\/style>/) !== document.querySelector('style').textContent)) {
        const last = +sessionStorage.getItem('padel-rl') || 0;
        if (Date.now() - last > 300000) { sessionStorage.setItem('padel-rl', Date.now()); location.reload() }
      }
    } catch (e) {}
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden) check() });
  addEventListener('pageshow', e => { if (e.persisted) check() });
  setInterval(check, 60000);
  setTimeout(check, 5000);

  (async () => {
    const owner = !!token;
    try {
      const loaded = await readData();
      $('data').textContent = loaded.text.replace(/</g, '\\u003c');
      dataTxt = loaded.text;
      if (loaded.sha) base = loaded;
    } catch (e) {}
    try {
      const version = sessionStorage.getItem('padel-saved-sha');
      sessionStorage.removeItem('padel-saved-sha');
      if (!base || version !== base.sha) sessionStorage.removeItem('padel-flash');
    } catch (e) {}
    if (owner && !base) {
      const warning = document.createElement('div');
      warning.className = 'banner';
      warning.setAttribute('role', 'alert');
      warning.textContent = expired
        ? 'Zugang abgelaufen. Bitte unten erneut freischalten.'
        : 'Ergebnisse möglicherweise veraltet. Speichern gesperrt. Bitte mit Internetverbindung neu laden.';
      $('banner')?.before(warning);
    }
    const s = document.createElement('script');
    s.textContent = $('app').textContent;
    document.body.appendChild(s);
    footer();
  })();
})();
