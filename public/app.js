const grid = document.getElementById('grid');
const editBtn = document.getElementById('edit-btn');
const addBtn = document.getElementById('add-btn');
const watchdogBtn = document.getElementById('watchdog-btn');
const themeBtn = document.getElementById('theme-btn');
const dialog = document.getElementById('tile-dialog');
const form = document.getElementById('tile-form');
const cancelBtn = document.getElementById('cancel-btn');
const dialogTitle = document.getElementById('dialog-title');
const watchdogDialog = document.getElementById('watchdog-dialog');
const watchdogCloseBtn = document.getElementById('watchdog-close-btn');
const addServerBtn = document.getElementById('add-server-btn');
const serverDialog = document.getElementById('server-dialog');
const serverForm = document.getElementById('server-form');
const serverDialogTitle = document.getElementById('server-dialog-title');
const serverCancelBtn = document.getElementById('server-cancel-btn');

let page = { tiles: [], clocks: [], apps: [] };
let tiles = [];
let editing = false;
let editingId = null;
let dragSrc = null;

let SERVERS = [];
let serverConfig = [];
let editingServerId = null;
const SERVERS_REFRESH_MS = 30000;

const FUN_FACTS = {
  PapaStreams:   'Plex began in 2007 as an unofficial port of XBMC Media Center for Mac — the name is a play on "personal media library."',
  Jellyfin:      'Jellyfin was forked from Emby in late 2018 after Emby went closed-source — it stays 100% free and open-source forever.',
  Immich:        'Started in 2022 by Alex Tran during paternity leave, Immich is now one of the fastest-growing self-hosted projects on GitHub.',
  PapaFrame:     'A custom digital photo frame — the Raspberry Pi 4 has enough GPU muscle to fade between 4K photos without breaking a sweat.',
  qBittorrent:   'qBittorrent started in 2006 as a free, ad-free alternative to µTorrent — it is built on the libtorrent library and the Qt toolkit.',
  'Pi Connect':  'Raspberry Pi Connect launched in May 2024, giving every Pi a free browser-based remote desktop without port-forwarding.',
  Roadtrekker:   'YouTube was founded above a pizzeria in San Mateo in 2005 — its first video, "Me at the zoo," is still online.',
  hpenvy:        'The HP Envy line debuted in 2009 — originally HP\'s answer to the MacBook Pro before becoming a desktop family.',
  josephpi4:     'The Raspberry Pi 4 was the first Pi capable of driving two 4K displays at once — a real leap from the Pi 3.',
  pictureframejd: 'The first commercial digital picture frame, the Sony CyberFrame, launched in 2000 — it held a whopping 6 photos.',
  'Google photos': 'Launched in 2015 with free unlimited "high quality" backup — Google ended the unlimited tier on June 1, 2021.'
};

const ICONS = {
  link:     '<path d="M10 14a5 5 0 0 0 7.07 0l3-3a5 5 0 0 0-7.07-7.07l-1.5 1.5"/><path d="M14 10a5 5 0 0 0-7.07 0l-3 3a5 5 0 0 0 7.07 7.07l1.5-1.5"/>',
  music:    '<path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/>',
  photo:    '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="11" r="2"/><path d="m21 17-5-5-9 9"/>',
  film:     '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M7 3v18M17 3v18M3 7h4M3 12h4M3 17h4M17 7h4M17 12h4M17 17h4"/>',
  frame:    '<rect x="3" y="3" width="18" height="18" rx="1"/><rect x="7" y="7" width="10" height="10"/>',
  download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5"/><path d="M12 15V3"/>',
  pi:       '<path d="M4 7h16"/><path d="M8 7v13"/><path d="M16 7c0 8 0 13 2 13"/><path d="M12 7v10"/>',
  youtube:  '<rect x="2" y="6" width="20" height="12" rx="3"/><path d="m10 9 5 3-5 3z" fill="#fff"/>',
  globe:    '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>',
  terminal: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="m7 9 3 3-3 3M13 15h4"/>',
  cloud:    '<path d="M17 18a4 4 0 0 0 0-8 6 6 0 0 0-11.5 2A4 4 0 0 0 6 18Z"/>',
  server:   '<rect x="3" y="3" width="18" height="7" rx="1"/><rect x="3" y="14" width="18" height="7" rx="1"/><circle cx="7" cy="6.5" r="0.8" fill="#fff"/><circle cx="7" cy="17.5" r="0.8" fill="#fff"/>'
};

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function cssUrl(url) {
  return `url("${String(url).replace(/["\\\n]/g, '')}")`;
}

function expandUrl(url) {
  return url.replace(/\{host\}/g, location.hostname || 'localhost');
}

async function loadPage() {
  const res = await fetch('/api/page').catch(() => null);
  if (!res) return toast('PapaStuff doesn’t answer right now.');
  const got = await res.json().catch(() => ({}));
  if (!res.ok) { if (res.status !== 401) toast(got.error || 'Your page can’t be read right now.'); return; }
  page = got;
  tiles = page.tiles;
  // a new page has no clocks yet: it shows the time zone of this browser until somebody changes the clocks
  if (!page.clocks) { const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'; page.clocks = [{ city: cityOf(tz), tz }]; }
  if (page.look) { applyTheme(page.look); localStorage.setItem('papastuff-theme', page.look); }
  document.getElementById('hello').hidden = !page.hello;
  document.getElementById('hello-name').textContent = `Hello ${page.name}, this page is yours.`;
  for (const el of document.querySelectorAll('[data-manage]')) el.hidden = !page.manage;
  document.getElementById('servers-section').hidden = !page.servers;
  if (page.servers && !serverTimer) { loadServers(); serverTimer = setInterval(loadServers, SERVERS_REFRESH_MS); }
  if (page.joke !== false) loadJoke();
  renderClocks(); loadWeather();
  render();
}
let serverTimer = null;
const cityOf = tz => tz.split('/').pop().replace(/_/g, ' ');

// Nothing asks "are you sure?": it is done, and one click brings it back.
let toastTimer = null;
function toast(text, undo) {
  const el = document.getElementById('toast');
  el.textContent = text;
  if (undo) { const b = document.createElement('button'); b.type = 'button'; b.textContent = 'Undo'; b.onclick = () => { el.hidden = true; undo(); }; el.append(b); }
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, 9000);
}

async function loadServers() {
  try {
    const res = await fetch('/api/servers');
    SERVERS = await res.json();
  } catch {
    SERVERS = [];
  }
  renderServers();
}

// Says why a change was refused and shows the saved state again.
async function put(url, value) {
  const res = await fetch(url, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(value) }).catch(() => null);
  if (!res) { toast('Not saved: PapaStuff doesn’t answer right now.'); return { ok: false }; }
  const result = await res.json().catch(() => ({}));
  if (!res.ok) toast(`Not saved: ${result.error || `error ${res.status}`}`);
  return { ...result, ok: res.ok };
}

async function saveTiles() {
  if (!(await put('/api/tiles', tiles)).ok) await loadPage();
}
async function savePart(part) {
  Object.assign(page, part);
  if (!(await put('/api/page', part)).ok) await loadPage();
}

async function loadServerConfig() {
  const res = await fetch('/api/servers/config');
  serverConfig = await res.json();
}

async function saveServerConfig() {
  const result = await put('/api/servers/config', serverConfig);
  if (result.notFound?.length) {
    alert(`Couldn't find the location of: ${result.notFound.join(', ')}.\nTry "City, country", or enter coordinates as "lat, lon".`);
  }
  await loadServers();
}

/* ---------- Server map ---------- */

let serverMap = null;
let serverMapLayer = null;
let serverMapTiles = null;

function setMapTiles() {
  if (!serverMap || serverMapTiles) return;
  // OpenStreetMap's own tiles need no API key; dark mode darkens them in CSS.
  serverMapTiles = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    // The login's page rules hide where a request comes from, and OpenStreetMap refuses such requests: say the address of this site, no more.
    referrerPolicy: 'strict-origin-when-cross-origin',
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
  }).addTo(serverMap);
}

function renderServerMap() {
  const wrap = document.getElementById('server-map-wrap');
  const located = SERVERS.filter(s => Number.isFinite(s.lat) && Number.isFinite(s.lon));
  wrap.hidden = located.length === 0 || typeof L === 'undefined';
  if (wrap.hidden) return;

  const first = !serverMap;
  if (first) {
    serverMap = L.map('server-map', { scrollWheelZoom: false, worldCopyJump: true });
    setMapTiles();
    serverMapLayer = L.layerGroup().addTo(serverMap);
  }
  serverMapLayer.clearLayers();

  // Servers in the same place share one dot.
  const places = new Map();
  for (const s of located) {
    const key = `${s.lat.toFixed(3)},${s.lon.toFixed(3)}`;
    if (!places.has(key)) places.set(key, { lat: s.lat, lon: s.lon, servers: [] });
    places.get(key).servers.push(s);
  }
  // Labels of nearby places go on opposite sides so they don't overlap.
  const labelled = [];
  for (const p of places.values()) {
    const near = labelled.find(q => Math.abs(q.lat - p.lat) < 3 && Math.abs(q.lon - p.lon) < 6);
    p.side = near && near.side === 'right' ? 'left' : 'right';
    labelled.push(p);
  }
  for (const p of places.values()) {
    const allUp = p.servers.every(s => s.status === 'Online');
    const color = allUp ? '#2e9d4f' : '#d63b3b';
    const marker = L.circleMarker([p.lat, p.lon], {
      radius: 8 + 2 * Math.min(p.servers.length - 1, 3),
      color: '#fff', weight: 2, fillColor: color, fillOpacity: 0.9
    }).addTo(serverMapLayer);
    marker.bindTooltip(p.servers.map(s => esc(s.host)).join('<br>'),
      { permanent: true, direction: p.side, offset: [p.side === 'right' ? 10 : -10, 0], className: 'server-map-label' });
    marker.bindPopup(
      `<strong>${esc(p.servers[0].location || '')}</strong><br>` +
      p.servers.map(s => `${esc(s.host)} — ${esc(s.status)}${s.status === 'Online' ? ` · CPU ${esc(s.cpu)}` : ''}`).join('<br>')
    );
  }
  if (first) {
    const pts = [...places.values()].map(p => [p.lat, p.lon]);
    if (pts.length === 1) serverMap.setView(pts[0], 9);
    else serverMap.fitBounds(pts, { padding: [40, 40], maxZoom: 9 });
  }
  setTimeout(() => serverMap.invalidateSize(), 0);
}

function renderServers() {
  renderServerMap();
  const servers = document.getElementById('servers');
  servers.innerHTML = '';
  for (const server of SERVERS) {
    const card = document.createElement('div');
    card.className = 'server-card';
    card.innerHTML = `
      ${server.image ? `<div class="server-photo" style='background-image: ${esc(cssUrl(server.image))}'></div>` : ''}
      <div class="tile-controls">
        <button class="move" data-dir="-1" title="Move left">◀</button>
        <button class="move" data-dir="1"  title="Move right">▶</button>
        <button class="edit" title="Edit">✎</button>
        <button class="del"  title="Remove">×</button>
      </div>
      <div class="server-card-header">
        <div>
          <p class="server-label">${esc(server.host)}</p>
          <p class="server-role">${esc(server.role)}</p>
        </div>
        <p class="status-pill ${server.status === 'Online' ? 'online' : 'offline'}">${esc(server.status)}</p>
      </div>
      <dl class="server-meta">
        <dt>Model</dt><dd>${esc(server.model)}</dd>
        <dt>OS</dt><dd>${esc(server.os)}</dd>
        <dt>Kernel</dt><dd>${esc(server.kernel)}</dd>
        <dt>IP</dt><dd>${esc(server.ip)}</dd>
        <dt>Services</dt><dd>${esc(server.services)}</dd>
      </dl>
      <div class="server-metrics">
        <div><strong>Uptime</strong><span>${esc(server.uptime)}</span></div>
        <div><strong>Load</strong><span>${esc(server.load)}</span></div>
        <div><strong>CPU</strong><span>${esc(server.cpu)}</span></div>
        <div><strong>Memory</strong><span>${esc(server.memory)}</span></div>
        <div><strong>Disk</strong><span>${esc(server.disk)}</span></div>
      </div>
      ${server.fact ? `<p class="server-fact">${esc(server.fact)}</p>` : ''}
    `;
    card.querySelector('.edit').addEventListener('click', () => openServerDialog(server.id));
    for (const btn of card.querySelectorAll('.move')) {
      btn.addEventListener('click', () => moveServer(server.id, Number(btn.dataset.dir)));
    }
    card.querySelector('.del').addEventListener('click', async () => {
      if (!confirm(`Remove server "${server.host}"?`)) return;
      await loadServerConfig();
      serverConfig = serverConfig.filter(s => s.id !== server.id);
      await saveServerConfig();
    });
    servers.appendChild(card);
  }
}

async function moveServer(id, dir) {
  await loadServerConfig();
  const i = serverConfig.findIndex(s => s.id === id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= serverConfig.length) return;
  [serverConfig[i], serverConfig[j]] = [serverConfig[j], serverConfig[i]];
  // Reorder the cards already on screen right away; stats don't change.
  const order = serverConfig.map(s => s.id);
  SERVERS.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
  renderServers();
  await put('/api/servers/config', serverConfig);
}

async function openServerDialog(id) {
  await loadServerConfig();
  const server = serverConfig.find(s => s.id === id);
  editingServerId = server ? server.id : null;
  serverDialogTitle.textContent = server ? 'Edit server' : 'Add server';
  for (const f of ['host', 'role', 'model', 'services', 'location', 'image', 'fact']) {
    serverForm.elements[f].value = server?.[f] || '';
  }
  updatePreview(serverForm.elements.image, 'server-preview');
  serverDialog.showModal();
  setTimeout(() => serverForm.elements.host.focus(), 0);
}

serverForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const data = {};
  for (const f of ['host', 'role', 'model', 'services', 'location', 'image', 'fact']) {
    data[f] = serverForm.elements[f].value.trim();
  }
  if (!data.host) return;
  await loadServerConfig();
  const i = serverConfig.findIndex(s => s.id === editingServerId);
  if (i >= 0) serverConfig[i] = { ...serverConfig[i], ...data };
  else serverConfig.push({ id: 's' + Date.now().toString(36), ...data });
  serverDialog.close();
  await saveServerConfig();
});

function updatePreview(input, previewId) {
  const el = document.getElementById(previewId);
  const url = input.value.trim();
  el.style.backgroundImage = url ? cssUrl(url) : '';
  el.classList.toggle('whole', isLogo(url)); // a logo is shown whole, like on the tile
  el.hidden = !url;
}

const isLogo = url => /(\.svg|-logo\.\w+)(\?|$)/i.test(url);
// Whether an address really is a picture. A link to a page is not one, and would leave the tile empty.
const loads = url => new Promise(r => { const i = new Image(); i.onload = () => r(true); i.onerror = () => r(false); i.src = expandUrl(url); });

function render() {
  grid.innerHTML = '';
  document.getElementById('empty').hidden = tiles.length > 0;
  for (const t of tiles) {
    const a = document.createElement('a');
    a.className = 'tile';
    a.href = t.go || expandUrl(t.url);
    a.target = '_blank';
    a.rel = 'noopener';
    a.dataset.id = t.id;
    a.style.setProperty('--tile-color', t.color || '#4051b5');
    a.draggable = false;

    if (t.image) {
      a.classList.add('has-image');
      const photo = document.createElement('div');
      photo.className = 'photo';
      // A logo as the picture (an .svg, or a file named *-logo.*) is shown
      // whole on white, not cropped.
      if (isLogo(t.image)) {
        photo.classList.add('logo-pic');
        a.classList.add('logo-tile');
      }
      photo.style.backgroundImage = cssUrl(t.image);
      a.appendChild(photo);
      loads(t.image).then(ok => { // then the logo takes its place, or the plain tile
        if (ok) return;
        if (t.logo && t.logo !== t.image) { photo.style.backgroundImage = cssUrl(t.logo); photo.classList.add('logo-pic'); a.classList.add('logo-tile'); }
        else { photo.remove(); a.classList.remove('has-image', 'logo-tile'); a.querySelector('.icon').style.background = `linear-gradient(135deg, ${t.color || '#4051b5'}, rgba(255,255,255,0.12))`; }
      });
    }

    const icon = document.createElement('div');
    icon.className = 'icon';
    if (!t.image) icon.style.background = `linear-gradient(135deg, ${t.color || '#4051b5'}, rgba(255,255,255,0.12))`;

    if (t.logo) {
      const img = document.createElement('img');
      img.src = t.logo;
      img.alt = t.name;
      img.onerror = () => {
        icon.innerHTML = `<svg viewBox="0 0 24 24" stroke-linecap="round" stroke-linejoin="round">${ICONS[t.icon] || ICONS.link}</svg>`;
      };
      icon.appendChild(img);
    } else {
      icon.innerHTML = `<svg viewBox="0 0 24 24" stroke-linecap="round" stroke-linejoin="round">${ICONS[t.icon] || ICONS.link}</svg>`;
    }

    const label = document.createElement('div');
    label.className = 'label';
    label.textContent = t.name;

    const fact = FUN_FACTS[t.name];
    if (fact) {
      const tip = document.createElement('div');
      tip.className = 'tooltip';
      tip.textContent = fact;
      a.appendChild(tip);
    }

    const controls = document.createElement('div');
    controls.className = 'tile-controls';
    controls.innerHTML = `
      <button class="edit" title="Edit">✎</button>
      <button class="del"  title="Remove">×</button>`;
    controls.querySelector('.edit').addEventListener('click', (e) => {
      e.preventDefault(); e.stopPropagation();
      openDialog(t);
    });
    controls.querySelector('.del').addEventListener('click', (e) => {
      e.preventDefault(); e.stopPropagation();
      removeTile(t.id);
    });

    const caption = document.createElement('div');
    caption.className = 'caption';
    caption.appendChild(icon);
    caption.appendChild(label);
    a.appendChild(caption);
    a.appendChild(controls);

    a.addEventListener('click', (e) => {
      if (editing) { e.preventDefault(); return; }
      // which services are used, for the activity page; must not delay the click
      fetch('/api/open', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: t.id }), keepalive: true }).catch(() => {});
    });

    a.addEventListener('dragstart', (e) => {
      if (!editing) { e.preventDefault(); return; }
      dragSrc = a;
      a.classList.add('dragging');
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', t.id);
    });
    a.addEventListener('dragend', () => {
      a.classList.remove('dragging');
      grid.querySelectorAll('.tile').forEach(el => el.classList.remove('drag-over'));
    });
    a.addEventListener('dragover', (e) => {
      if (!editing || !dragSrc || dragSrc === a) return;
      e.preventDefault();
      a.classList.add('drag-over');
    });
    a.addEventListener('dragleave', () => a.classList.remove('drag-over'));
    a.addEventListener('drop', (e) => {
      if (!editing || !dragSrc || dragSrc === a) return;
      e.preventDefault();
      const srcId = dragSrc.dataset.id;
      const dstId = a.dataset.id;
      const srcIdx = tiles.findIndex(x => x.id === srcId);
      const dstIdx = tiles.findIndex(x => x.id === dstId);
      const [moved] = tiles.splice(srcIdx, 1);
      tiles.splice(dstIdx, 0, moved);
      saveTiles();
      render();
    });

    grid.appendChild(a);
  }
  grid.querySelectorAll('.tile').forEach(el => el.draggable = editing);
  grid.append(addTile());
}

function setEditing(on) {
  editing = on;
  document.body.classList.toggle('editing', on);
  editBtn.classList.toggle('active', on);
  editBtn.textContent = on ? 'Done' : 'Edit';
  addBtn.hidden = !on;
  addServerBtn.hidden = !on;
  renderClocks();
  grid.querySelectorAll('a.tile').forEach(el => el.draggable = on);
}

function openDialog(tile) {
  editingId = tile ? tile.id : null;
  dialogTitle.textContent = tile ? 'Edit tile' : 'Add a website';
  form.elements.name.value  = tile?.name  || '';
  form.elements.url.value   = tile?.url   || '';
  form.elements.color.value = tile?.color || '#4051b5';
  form.elements.icon.value  = tile?.icon  || 'link';
  form.elements.image.value = tile?.image || '';
  form.elements.logo.value  = tile?.logo  || '';
  updatePreview(form.elements.image, 'tile-preview');
  resetLogos();
  dialog.showModal();
  setTimeout(() => form.elements.name.focus(), 0);
}

// A logo from a description. The best one is used at once; the others are one click away. Nothing counts before "Save".
const logoWords = document.getElementById('logo-words'), logoFind = document.getElementById('logo-find'), logoSay = document.getElementById('logo-say'), logoChoices = document.getElementById('logo-choices'), logoMore = document.getElementById('logo-more');
let logoRound = 0;
const sayLogo = t => { logoSay.textContent = t; logoSay.hidden = !t; };
function resetLogos() { logoRound++; logoWords.value = ''; logoFind.disabled = false; sayLogo(''); logoChoices.hidden = logoMore.hidden = true; logoChoices.replaceChildren(); }
async function useLogo(l, button) {
  const { logo, image } = form.elements, was = image.value.trim();
  const both = () => { image.value = l.logo; updatePreview(image, 'tile-preview'); }, round = logoRound, own = was && was !== logo.value.trim() && !isLogo(was);
  if (!own) both();
  logo.value = l.logo;
  for (const b of logoChoices.children) b.setAttribute('aria-pressed', b === button);
  // a photo that somebody chose stays; an address that shows no picture gives way to the logo
  if (own && !await loads(was) && round === logoRound && logo.value === l.logo && image.value.trim() === was) both();
}
async function findLogo(more) {
  const words = logoWords.value.trim() || form.elements.name.value.trim(), round = ++logoRound;
  if (!words) { sayLogo('Describe the logo first, for example “excel logo”.'); return logoWords.focus(); }
  logoFind.disabled = true; logoMore.hidden = true; sayLogo('Looking…');
  const res = await fetch(`/api/logos?${new URLSearchParams({ q: words, ...(more ? { more: 1 } : {}) })}`).catch(() => null), got = await res?.json().catch(() => null);
  if (round !== logoRound) return; // the window was closed, or another search began
  logoFind.disabled = false;
  if (!res?.ok || !got?.logos || got.trouble) return sayLogo(got?.error || 'The search didn’t work. Try again in a moment.');
  logoMore.hidden = !!more;
  if (!got.logos.length) { logoChoices.hidden = true; return sayLogo(`Nothing found for “${words}”. Try the name of the program.`); }
  logoChoices.replaceChildren(...got.logos.map(l => {
    const b = document.createElement('button'), i = document.createElement('img'); b.type = 'button'; b.title = l.name; b.setAttribute('aria-label', l.name); i.src = l.logo; i.alt = '';
    i.onerror = () => b.remove(); b.append(i); b.onclick = () => { useLogo(l, b); sayLogo(`${l.name} is chosen.`); }; return b;
  }));
  logoChoices.hidden = false;
  if (more || !got.logos[0].sure) return sayLogo(more ? 'Choose one.' : 'These may fit. Choose one, or try the name of the program.');
  useLogo(got.logos[0], logoChoices.firstChild);
  sayLogo(got.logos.length > 1 ? `${got.logos[0].name} is chosen. Not the right one? Choose another.` : `${got.logos[0].name} is chosen.`);
}
logoFind.addEventListener('click', () => findLogo());
logoMore.addEventListener('click', () => findLogo(true));
logoWords.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); if (!logoFind.disabled) findLogo(); } });

function removeTile(id) {
  const i = tiles.findIndex(t => t.id === id);
  if (i < 0) return;
  const [gone] = tiles.splice(i, 1);
  saveTiles();
  render();
  toast(`${gone.name} is off your page.`, () => { tiles.splice(Math.min(i, tiles.length), 0, gone); saveTiles(); render(); });
}

// The apps this person may open and that are not on the page yet, one click each. The last tile of the page opens it.
const appsDialog = document.getElementById('apps-dialog');
async function openApps() {
  const res = await fetch('/api/page').catch(() => null), got = res?.ok ? await res.json().catch(() => null) : null; // an account may have become ready
  if (!got) return toast('PapaStuff doesn’t answer right now.');
  page.apps = got.apps; tiles = page.tiles = got.tiles; render();
  const more = got.profile ? got.more || [] : [];
  document.getElementById('apps-list').replaceChildren(...page.apps.map(a => {
    const b = document.createElement('button'), name = document.createElement('span'), what = document.createElement('span');
    b.type = 'button'; name.textContent = a.name; what.className = 'what'; what.textContent = '+ Add';
    if (a.logo) { const i = document.createElement('img'); i.src = a.logo; i.alt = ''; b.append(i); }
    b.append(name, what);
    b.onclick = () => { b.disabled = true; what.textContent = '✓ Added'; tiles.push({ ...a, id: tiles.some(t => t.id === a.id) ? newId() : a.id }); saveTiles(); render(); };
    return b;
  }), ...more.map(a => { // needs an account first: one form on the profile
    const l = document.createElement('a'), i = document.createElement('img'), name = document.createElement('span'), what = document.createElement('span');
    l.href = `${got.profile}?add=${encodeURIComponent(a.id)}#apps`; i.src = `/img/${encodeURIComponent(a.id)}.svg`; i.alt = ''; name.textContent = a.name; what.className = 'what'; what.textContent = 'Set up →';
    l.append(i, name, what); return l;
  }));
  document.getElementById('apps-none').hidden = page.apps.length + more.length > 0;
  document.getElementById('apps-hint').hidden = !got.profile;
  document.getElementById('apps-profile').href = got.profile || '#';
  if (!appsDialog.open) appsDialog.showModal();
}
document.getElementById('apps-done').addEventListener('click', () => appsDialog.close());
document.getElementById('apps-link').addEventListener('click', () => { appsDialog.close(); openDialog(null); });
function addTile() {
  const b = document.createElement('button'); b.type = 'button'; b.className = 'tile add-tile'; b.id = 'add-tile';
  b.innerHTML = '<span class="plus" aria-hidden="true">+</span><span>Add apps</span>';
  b.onclick = openApps;
  return b;
}
const newId = () => 't' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

form.addEventListener('submit', (e) => {
  e.preventDefault();
  const data = {
    name:  form.elements.name.value.trim(),
    url:   form.elements.url.value.trim(),
    color: form.elements.color.value,
    icon:  form.elements.icon.value,
    image: form.elements.image.value.trim() || null,
    logo:  form.elements.logo.value.trim() || null
  };
  if (!data.name || !data.url) return;

  if (editingId) {
    const i = tiles.findIndex(t => t.id === editingId);
    if (i >= 0) tiles[i] = { ...tiles[i], ...data, go: data.url === tiles[i].url ? tiles[i].go : undefined };
  } else {
    tiles.push({ id: newId(), ...data });
  }
  saveTiles();
  render();
  dialog.close();
});

cancelBtn.addEventListener('click', () => dialog.close());
serverCancelBtn.addEventListener('click', () => serverDialog.close());
addServerBtn.addEventListener('click', () => openServerDialog(null));
form.elements.image.addEventListener('input', () => updatePreview(form.elements.image, 'tile-preview'));
serverForm.elements.image.addEventListener('input', () => updatePreview(serverForm.elements.image, 'server-preview'));
watchdogCloseBtn.addEventListener('click', () => watchdogDialog.close());
watchdogBtn.addEventListener('click', () => watchdogDialog.showModal());
editBtn.addEventListener('click', () => setEditing(!editing));
addBtn.addEventListener('click', openApps);
document.getElementById('hello-btn').addEventListener('click', () => { document.getElementById('hello').hidden = true; savePart({ hello: false }); });
document.getElementById('joke-off').addEventListener('click', () => { document.getElementById('joke').hidden = true; savePart({ joke: false }); toast('The joke of the day is off your page.', () => { savePart({ joke: true }); loadJoke(); }); });

/* Theme toggle */
function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  themeBtn.textContent = theme === 'light' ? '☀️' : '🌙';
  themeBtn.title = theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode';
}
function initTheme() {
  const saved = localStorage.getItem('papastuff-theme');
  const prefersLight = window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches;
  applyTheme(saved || (prefersLight ? 'light' : 'dark'));
}
themeBtn.addEventListener('click', () => {
  const next = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light';
  applyTheme(next);
  localStorage.setItem('papastuff-theme', next);
  savePart({ look: next });
});

/* Clocks */
const CLOCK_SVG = (() => {
  let ticks = '';
  for (let i = 0; i < 60; i++) {
    const major = i % 5 === 0;
    const quarter = i % 15 === 0;
    ticks += `<line class="${major ? 'tick-major' : 'tick'}" x1="50" y1="${quarter ? 7 : major ? 8 : 8.5}" x2="50" y2="${major ? 15 : 11}"
      transform="rotate(${i * 6} 50 50)" ${quarter ? 'stroke-width="3"' : ''}/>`;
  }
  return `<svg viewBox="0 0 100 100" aria-hidden="true">
    <circle class="dial" cx="50" cy="50" r="46"/>
    ${ticks}
    <line class="hand hour"   x1="50" y1="56" x2="50" y2="28"/>
    <line class="hand minute" x1="50" y1="58" x2="50" y2="16"/>
    <line class="hand second" x1="50" y1="62" x2="50" y2="12"/>
    <circle class="pin" cx="50" cy="50" r="3"/>
  </svg>`;
})();

const clocksEl = document.getElementById('clocks'), clockDialog = document.getElementById('clock-dialog'), clockForm = document.getElementById('clock-form');
let editingClock = null;
function renderClocks() {
  const list = page.clocks || [];
  clocksEl.innerHTML = list.map((c, i) => `<div class="clock" data-tz="${esc(c.tz)}"><button type="button" class="clock-face ${digital() ? 'digital' : ''}" data-turn title="${digital() ? 'Show with hands' : 'Show with digits'}" aria-label="${esc(c.city)}: ${digital() ? 'show with hands' : 'show with digits'}"></button><div class="clock-text"><p class="clock-city">${esc(c.city)}</p><p class="clock-date">--</p><p class="clock-weather" hidden></p></div>
    <div class="clock-controls"><button type="button" data-edit="${i}" title="Change" aria-label="Change the clock ${esc(c.city)}">✎</button><button type="button" class="off" data-off="${i}" title="Remove" aria-label="Remove the clock ${esc(c.city)}">×</button></div></div>`).join('')
    + (editing && list.length < 6 ? '<button type="button" class="clock add-clock" data-edit="-1">+ Add a clock</button>' : '');
  clocksEl.style.setProperty('--n', Math.max(1, Math.min(3, list.length + (editing && list.length < 6 ? 1 : 0))));
  for (const b of document.querySelectorAll('#clock-options button')) b.setAttribute('aria-pressed', b.dataset.face ? b.dataset.face === (page.face || 'analog') : b.dataset.units === units());
  updateClocks(); showWeather();
}
// Hands or digits, °F or °C: for all clocks at once. Also with a click on a clock or on a temperature.
const digital = () => page.face === 'digital', units = () => page.units || (/-(US|LR|MM|BS|BZ|KY|PW)$/i.test(navigator.language) ? 'F' : 'C');
const choose = part => { savePart(part); renderClocks(); };
document.getElementById('clock-options').addEventListener('click', e => { const b = e.target.closest('button'); if (b) choose(b.dataset.face ? { face: b.dataset.face } : { units: b.dataset.units }); });

// Weather codes of the World Meteorological Organization: up to this number, a picture for day and night, and words.
const SKY = [[0, '☀️', '🌙', 'Clear'], [1, '🌤️', '🌙', 'Mostly clear'], [2, '⛅', '☁️', 'Partly cloudy'], [3, '☁️', '☁️', 'Cloudy'], [48, '🌫️', '🌫️', 'Fog'], [57, '🌦️', '🌧️', 'Drizzle'], [65, '🌧️', '🌧️', 'Rain'], [67, '🌧️', '🌧️', 'Freezing rain'], [77, '🌨️', '🌨️', 'Snow'], [82, '🌦️', '🌧️', 'Showers'], [86, '🌨️', '🌨️', 'Snow showers'], [99, '⛈️', '⛈️', 'Thunderstorm']];
let sky = { key: '', list: [] };
const skyKey = () => JSON.stringify(page.clocks || []);
async function loadWeather() {
  const key = skyKey(); if (!page.clocks?.length) return;
  const res = await fetch(`/api/weather?${new URLSearchParams({ tz: page.clocks[0].tz })}`).catch(() => null), list = res?.ok ? await res.json().catch(() => null) : null;
  if (key !== skyKey() || !Array.isArray(list) || list.length !== page.clocks.length) return;
  sky = { key, list: list.map((w, i) => (w.trouble && sky.key === key && sky.list[i]?.temp !== undefined && Date.now() - sky.at < 3 * 3600e3 ? sky.list[i] : w)), at: list.some(w => w.temp !== undefined) ? Date.now() : sky.at }; showWeather();
}
function showWeather() {
  const deg = c => Math.round(units() === 'F' ? c * 9 / 5 + 32 : c);
  clocksEl.querySelectorAll('.clock-weather').forEach((el, i) => {
    const w = sky.key === skyKey() ? sky.list[i] : null, c = page.clocks[i]; el.replaceChildren(); el.hidden = !w; el.removeAttribute('title');
    if (!w) return;
    if (w.temp === undefined) { el.textContent = w.none ? (c.place ? `No weather found for “${c.place}”` : 'Weather: add a town with Edit') : 'No weather right now'; return; }
    const [, day, night, words] = SKY.find(s => w.code <= s[0]) || SKY.at(-1), t = document.createElement('button'), what = document.createElement('span'), range = document.createElement('span');
    t.type = 'button'; t.dataset.degrees = ''; t.textContent = `${w.day ? day : night} ${deg(w.temp)}°${units()}`; t.title = units() === 'F' ? 'Show in °C' : 'Show in °F';
    const other = w.place.toLowerCase() !== c.city.toLowerCase(); what.textContent = other ? `${words} in ${w.place}` : words; // a clock called "Mom": say which town this is
    range.className = 'range'; range.textContent = `↑ ${deg(w.high)}°  ↓ ${deg(w.low)}°`; range.title = 'Highest and lowest today';
    el.append(t, what, range);
  });
}
clocksEl.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.turn !== undefined) return choose({ face: digital() ? 'analog' : 'digital' });
  if (b.dataset.degrees !== undefined) return choose({ units: units() === 'F' ? 'C' : 'F' });
  if (b.dataset.off !== undefined) { const i = Number(b.dataset.off), clocks = [...page.clocks], [gone] = clocks.splice(i, 1); changeClocks(clocks); return toast(`${gone.city} is off your page.`, () => { const back = [...page.clocks]; back.splice(i, 0, gone); changeClocks(back); }); }
  editingClock = Number(b.dataset.edit); const c = page.clocks[editingClock];
  const zones = document.getElementById('zones'); if (!zones.childElementCount) zones.append(...(Intl.supportedValuesOf?.('timeZone') || []).map(z => Object.assign(document.createElement('option'), { value: z })));
  document.getElementById('clock-title').textContent = c ? 'Change this clock' : 'Add a clock';
  clockForm.elements.tz.value = c?.tz || ''; clockForm.elements.city.value = c?.city || ''; clockForm.elements.place.value = c?.place || ''; clockForm.elements.tz.setCustomValidity('');
  clockDialog.showModal();
});
document.getElementById('clock-cancel').addEventListener('click', () => clockDialog.close());
clockForm.elements.tz.addEventListener('input', () => clockForm.elements.tz.setCustomValidity(''));
clockForm.addEventListener('submit', e => {
  e.preventDefault();
  let tz = clockForm.elements.tz.value.trim().replace(/ /g, '_');
  const known = (Intl.supportedValuesOf?.('timeZone') || []).find(z => z.toLowerCase() === tz.toLowerCase() || z.toLowerCase().endsWith(`/${tz.toLowerCase()}`)); // "Tokyo" is enough
  tz = known || tz;
  try { new Intl.DateTimeFormat('en', { timeZone: tz }); } catch { clockForm.elements.tz.setCustomValidity('Choose a time zone from the list, for example Europe/Paris.'); return clockForm.reportValidity(); }
  const clocks = [...page.clocks], c = { city: clockForm.elements.city.value.trim() || cityOf(tz), tz, ...(clockForm.elements.place.value.trim() ? { place: clockForm.elements.place.value.trim() } : {}) };
  if (editingClock >= 0) clocks[editingClock] = c; else clocks.push(c);
  clockDialog.close(); changeClocks(clocks);
});
async function changeClocks(clocks) { const saved = savePart({ clocks }); renderClocks(); await saved; loadWeather(); }

function updateClocks() {
  const now = new Date();
  document.querySelectorAll('.clock[data-tz]').forEach(el => {
    const tz = el.dataset.tz;
    const face = el.querySelector('.clock-face');
    if (!digital() && !face.firstChild) face.innerHTML = CLOCK_SVG;
    const parts = Object.fromEntries(new Intl.DateTimeFormat('en-GB', {
      hour: 'numeric', minute: 'numeric', second: 'numeric', hourCycle: 'h23', timeZone: tz
    }).formatToParts(now).map(p => [p.type, Number(p.value)]));
    const { hour: h, minute: m, second: sec } = parts;
    if (digital()) {
      const p = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit', timeZone: tz }).formatToParts(now), half = p.find(x => x.type === 'dayPeriod')?.value || '', digits = p.filter(x => x.type !== 'dayPeriod').map(x => x.value).join('').trim();
      if (face.dataset.now !== digits + half) { face.dataset.now = digits + half; face.textContent = digits; if (half) face.append(Object.assign(document.createElement('small'), { textContent: half })); }
    } else {
      const set = (cls, deg) => face.querySelector(cls).setAttribute('transform', `rotate(${deg} 50 50)`);
      set('.hour', (h % 12) * 30 + m * 0.5);
      set('.minute', m * 6 + sec * 0.1);
      set('.second', sec * 6);
    }
    el.classList.toggle('night', h < 7 || h >= 19);
    const time = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', timeZone: tz }).format(now);
    el.title = `${el.querySelector('.clock-city').textContent}: ${time}`;
    el.querySelector('.clock-date').textContent = new Intl.DateTimeFormat('en-US', {
      weekday: 'short', month: 'short', day: 'numeric', timeZone: tz
    }).format(now);
  });
}

/* French joke of the day */
async function loadJoke() {
  try {
    const res = await fetch('/api/joke');
    if (!res.ok) return;
    const j = await res.json();
    document.getElementById('joke-amorce').textContent = j.amorce;
    document.getElementById('joke-chute').textContent = j.chute;
    document.getElementById('joke-link').href = j.url;
    const attr = document.getElementById('joke-attr');
    attr.href = j.attribution.url;
    attr.textContent = j.attribution.name;
    document.getElementById('joke').hidden = false;
  } catch { /* leave the banner hidden */ }
}

initTheme();
loadPage().then(() => { if (location.hash === '#add') { history.replaceState(null, '', location.pathname); openApps(); } }); // the links in PapaLogin
setInterval(() => { if (page.joke !== false) loadJoke(); }, 60 * 60 * 1000);
setInterval(updateClocks, 1000);
setInterval(loadWeather, 15 * 60 * 1000);
document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - (sky.at || 0) > 15 * 60 * 1000) loadWeather(); }); // a laptop that slept
