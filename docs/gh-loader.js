// Padel-Saison · © 2026 Lennartx7 · Alle Rechte vorbehalten.
// GitHub-Pages-Ersatz für die Artifact-Laufzeit (window.claude): liest data.json, speichert per GitHub-API.
(() => {
  const OWNER = 'Lennartx7', REPO = 'padel', FILE = 'data.json', REPO_PATH = 'docs/data.json', KEY = 'padel-gh-token';
  const API = `https://api.github.com/repos/${OWNER}/${REPO}`;
  const $ = id => document.getElementById(id);
  let token = null, sha = null, expired = false;
  try { token = localStorage.getItem(KEY) } catch (e) {}
  const hdr = () => ({ Authorization: 'Bearer ' + token, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' });
  const b64dec = s => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/\n/g, '')), c => c.charCodeAt(0)));
  const b64enc = s => { const u = new TextEncoder().encode(s); let r = ''; for (let i = 0; i < u.length; i += 8192) r += String.fromCharCode.apply(null, u.subarray(i, i + 8192)); return btoa(r) };

  async function readData() {
    if (token) {
      // Besitzer liest frisch über die API, weil Pages nach dem Speichern noch etwa eine Minute alt ausliefert
      const r = await fetch(`${API}/contents/${REPO_PATH}?t=${Date.now()}`, { headers: hdr(), cache: 'no-store' });
      if (r.ok) { const j = await r.json(); sha = j.sha; return b64dec(j.content) }
      if (r.status === 401) { try { localStorage.removeItem(KEY) } catch (e) {} token = null; expired = true }
    }
    const r = await fetch(`${FILE}?t=${Date.now()}`, { cache: 'no-store' });
    return r.ok ? r.text() : null;
  }

  async function canPush() {
    if (!token) return false;
    try { const r = await fetch(API, { headers: hdr() }); return r.ok && !!(await r.json()).permissions?.push } catch (e) { return false }
  }

  const art = {
    async publish(html) {
      const m = html.match(/<script type="application\/json" id="data">([\s\S]*?)<\/script>/);
      if (!m) throw new Error('kein data-Block');
      JSON.parse(m[1]);
      const r = await fetch(`${API}/contents/${REPO_PATH}`, {
        method: 'PUT', headers: hdr(),
        body: JSON.stringify({ message: 'Ergebnis gespeichert', content: b64enc(m[1]), sha })
      });
      if (r.status === 409 || r.status === 422) { const e = new Error('conflict'); e.code = 'conflict'; throw e }
      if (!r.ok) throw new Error('GitHub ' + r.status);
      sha = (await r.json()).content.sha;
      location.reload();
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
      if (n === 'artifact') return (await canPush()) ? art : null;
      if (n === 'user') return { canEdit: canPush };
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
    if (document.hidden || $('layer')?.innerHTML) return;
    try {
      const [d, p] = await Promise.all([readData(), page()]);
      if (d && dataTxt !== null && d !== dataTxt) return location.reload();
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
    try { const t = await readData(); dataTxt = t; if (t) { JSON.parse(t); $('data').textContent = t.replace(/</g, '\\u003c') } } catch (e) {}
    const s = document.createElement('script');
    s.textContent = $('app').textContent;
    document.body.appendChild(s);
    footer();
  })();
})();
