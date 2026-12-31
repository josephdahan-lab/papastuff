import express from 'express';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import { execFile, spawn } from 'child_process';
import { promisify } from 'util';
import { createRequire } from 'module';
import { logoFinder } from './logos.js';
import { weatherFinder } from './weather.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const { version } = require('./package.json');
// The shared login of all Papa apps (see github papalogin). Everybody has a page of their own and changes it as they
// like. The servers, their map and the upgrades are for managers, also for looking.
const papa = require('./papa-auth.cjs').create({
  app: 'papastuff', version, people: true,
  view: [['POST', '/api/open'], ['PUT', '/api/tiles'], ['PUT', '/api/page']],
  manage: [['*', /^\/api\/servers\/./], ['*', /^\/api\/admin(\/|$)/], ['*', '/admin.html'], ['*', /^\/file-analysis(\/|$)/]],
  features: [['PUT', '/api/tiles', 'Edit the tiles'], ['GET', '/api/logos', 'Find a logo'], ['PUT', '/api/servers/config', 'Edit the servers'], ['POST', /^\/api\/admin\/apps\/[^/]+\/upgrade$/, 'Upgrade an app']]
});
const PORT = parseInt(process.env.PORT || '80', 10);
const DATA = process.env.PAPASTUFF_DATA || path.join(__dirname, 'data');      // people/<number of the person>/page.json
const OLD_TILES = process.env.PAPASTUFF_OLD_TILES || path.join(__dirname, 'tiles.json'); // the one page of everybody, before 2.0
const SERVERS_FILE = process.env.PAPASTUFF_SERVERS || path.join(__dirname, 'servers.json');
const GLANCES_PORT = 61208;
const GLANCES_TIMEOUT_MS = 2500;
// Servers without Glances are read from PapaMonitor's /api/stats instead.
const PAPAMONITOR_PORT = parseInt(process.env.PAPAMONITOR_PORT || '8088', 10);
const PAPAMONITOR_TIMEOUT_MS = 8000;

const DEFAULT_SERVERS = [
  {
    id: 's-precision',
    host: 'precision',
    image: '/img/photos/precision.jpg',
    role: 'Home server · photos · NAS',
    model: 'Dell Precision 3630 Tower',
    services: 'Immich · Jellyfin · PapaStreams · PapaStuff · qBittorrent',
    fact: 'Dell launched the Precision workstation line in 1997, aimed at engineers and 3D designers who needed more than a desktop PC.'
  },
  {
    id: 's-josephpi4',
    host: 'josephpi4',
    image: '/img/photos/pi4-board.jpg',
    role: 'Edge node · digital frame',
    model: 'Raspberry Pi 4 Model B (8 GB)',
    services: 'PapaFrame',
    fact: 'The Raspberry Pi 4 was the first Pi capable of driving two 4K displays at once — a leap from the Pi 3\'s single 1080p output.'
  },
  {
    id: 's-pictureframejd',
    host: 'pictureframejd',
    image: '/img/photos/papaframe.jpg',
    role: 'Digital picture frame',
    model: 'Raspberry Pi',
    services: 'PictureFrame',
    fact: 'The first commercial digital picture frame, the Sony CyberFrame, launched in 2000 — it held a whopping 6 photos.'
  },
  {
    id: 's-pictureframedidier2',
    host: 'pictureframedidier2',
    image: '/img/photos/pictureframe.jpg',
    role: 'Digital picture frame',
    model: 'Raspberry Pi',
    services: 'PictureFrame',
    fact: 'The first commercial digital picture frame, the Sony CyberFrame, launched in 2000 — it held a whopping 6 photos.'
  }
];

// Settings files are written next to the old one and then swapped, so a power cut can't leave half a file.
function loadFile(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (err) {
    if (err.code === 'ENOENT') saveFile(file, fallback); else console.error(`Failed to load ${path.basename(file)}:`, err.message);
    return fallback;
  }
}
function saveFile(file, value) {
  fs.writeFileSync(`${file}.tmp`, JSON.stringify(value, null, 2), { mode: 0o600 });
  fs.renameSync(`${file}.tmp`, file);
}

/* ---------- Everybody's own page ---------- */

// How the apps look as a tile. Their addresses come from PapaLogin, which knows what each person may open.
const LOOKS = { papastreams: '#e91e63', paparecipes: '#ad1230', papabookmarks: '#4051b5', papaframe: '#ff9800', papamonitor: '#2196f3', papabackup: '#4051b5', papasecurity: '#4051b5', jellyfin: '#7c4dff', immich: '#4051b5', qbittorrent: '#2f67ba' };
const TOOLS = ['papamonitor', 'papabackup', 'papasecurity']; // not on a new page unless asked for
function appTiles(req) {
  const host = String(req.headers.host || '').replace(/:\d+$/, '');
  return (req.papa.apps || []).filter(a => a.icon !== 'papastuff').map(a => {
    const u = new URL(a.url), own = u.hostname === host, url = own ? `${u.protocol}//{host}${u.port ? `:${u.port}` : ''}${u.pathname === '/' || u.search ? '' : u.pathname}` : u.search ? u.origin : a.url, pic = LOOKS[a.icon] && `/img/${a.icon}.svg`;
    return { id: `app-${a.id}`, name: a.name, url, icon: 'link', color: LOOKS[a.icon] || '#4051b5', ...(pic ? { image: pic, logo: pic } : {}), app: a.icon };
  });
}
const hostOf = req => String(req.headers.host || '').replace(/:\d+$/, '');
const keepTile = t => keep(t, ['id', 'name', 'url', 'icon', 'color', 'image', 'logo']);
const same = (t, a, host) => t.name.trim().toLowerCase() === a.name.toLowerCase() || [t, a].map(x => x.url.replace(/\{host\}/g, host).replace(/\/$/, '').toLowerCase()).reduce((x, y) => x === y);
// PapaLogin can know a longer address that opens a service without its own login (Immich). The tile keeps the short one.
function quick(req, tiles) {
  const host = String(req.headers.host || '').replace(/:\d+$/, ''), links = (req.papa.apps || []).map(a => new URL(a.url)).filter(u => u.search);
  return tiles.map(t => { let u; try { u = new URL(t.url.replace(/\{host\}/g, host)); } catch { return t; } const l = u.pathname === '/' && !u.search && !u.hash && links.find(l => l.origin === u.origin); return l ? { ...t, go: l.href } : t; });
}
const pageFile = who => path.join(papa.place(DATA, who), 'page.json');
const savePage = (who, page) => { papa.home(DATA, who); saveFile(pageFile(who), page); };
// What the one page of everybody was belongs to the person who set this server up.
function oldPage() {
  let tiles; try { tiles = JSON.parse(fs.readFileSync(OLD_TILES, 'utf8')); } catch (e) { if (e.code === 'ENOENT') return null; throw e; }
  return { tiles, clocks: [{ city: 'Seattle', tz: 'America/Los_Angeles' }, { city: 'New York', tz: 'America/New_York' }, { city: 'Marseille', tz: 'Europe/Paris' }], look: null, joke: true, hello: false };
}
// Films and photos can be picked on the welcome page before their account is ready. They come to the page once it is.
const notYet = req => (req.papa.start?.apps || []).filter(a => !appTiles(req).some(t => t.app === a));
function arrived(req, page) {
  const who = req.papa;
  if (who.service || who.offline || !who.start?.apps || page.later && !page.later.length) return page;
  const later = notYet(req), here = appTiles(req).filter(t => page.later?.includes(t.app)), host = hostOf(req);
  if (page.later && !here.length) return page;
  const next = { ...page, later: page.later ? page.later.filter(a => later.includes(a)) : later, tiles: [...page.tiles, ...here.filter(t => !page.tiles.some(x => same(x, t, host))).map(keepTile)] };
  savePage(who, next);
  return next;
}
// Films or photos added later on the profile come to the page too, one time each, once the account is ready.
function chosen(req, page) {
  const who = req.papa, added = who.start?.added, ready = appTiles(req), host = hostOf(req);
  if (!added || who.service || who.offline) return page;
  const now = Object.entries(added).filter(([a, t]) => t > (page.added?.[a] || 0) && ready.some(r => r.app === a));
  if (!now.length) return page;
  const next = { ...page, added: { ...page.added, ...Object.fromEntries(now) }, tiles: [...page.tiles, ...ready.filter(t => now.some(([a]) => a === t.app) && !page.tiles.some(x => same(x, t, host))).map(keepTile)] };
  savePage(who, next);
  return next;
}
function pageOf(req) {
  const who = req.papa;
  papa.adopt(DATA, who, dir => { const old = oldPage(); if (old && !fs.existsSync(path.join(dir, 'page.json'))) saveFile(path.join(dir, 'page.json'), old); });
  try { return chosen(req, arrived(req, JSON.parse(fs.readFileSync(pageFile(who), 'utf8')))); } catch (e) { if (e.code !== 'ENOENT') throw e; } // a damaged page is said, never replaced by an empty one
  const wanted = who.start?.apps, tiles = appTiles(req).filter(t => (wanted ? wanted.includes(t.app) : !TOOLS.includes(t.app))).map(keepTile);
  const page = { tiles, later: notYet(req), clocks: null, look: who.start?.look || null, joke: true, hello: true }; // no clocks: the browser fills in the time zone it is in
  if (who.service || who.offline) return page; // somebody else asks, or not all is known: don't write down a first page
  savePage(who, page);
  return page;
}
const loadServersConfig = () => loadFile(SERVERS_FILE, DEFAULT_SERVERS);
const saveServersConfig = (servers) => { saveFile(SERVERS_FILE, servers); statusCache.at = 0; };

// What a browser may save. Links must be web links: a "javascript:" tile would run in everybody's page.
const WEB_LINK = /^https?:\/\/[^\s"'<>\\]+$/i, PICTURE = /^(\/(?!\/)[\w./%-]+|https?:\/\/[^\s"'<>\\]+)$/i;
const text = (v, max) => typeof v === 'string' && v.length <= max;
function badTile(t) {
  if (!t || typeof t !== 'object') return 'not a tile';
  if (!text(t.id, 60) || !text(t.name, 60) || !t.name.trim()) return 'a tile needs a name';
  if (!text(t.url, 2000) || !WEB_LINK.test(t.url)) return `“${t.name}”: the address must start with http:// or https://`;
  for (const k of ['image', 'logo']) if (t[k] != null && t[k] !== '' && !(text(t[k], 2000) && PICTURE.test(t[k]))) return `“${t.name}”: this picture address can’t be used`;
  if (t.color != null && !/^#[0-9a-f]{3,8}$/i.test(t.color)) return `“${t.name}”: not a color`;
  if (t.icon != null && !/^[a-z]{1,20}$/.test(t.icon)) return `“${t.name}”: unknown icon`;
  return '';
}
function badServer(s) {
  if (!s || typeof s !== 'object' || !text(s.host, 253) || !/^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$/i.test(s.host.trim())) return 'each server needs a host name or address';
  for (const k of ['id', 'role', 'model', 'services', 'location', 'fact']) if (s[k] != null && !text(s[k], 400)) return `${s.host}: “${k}” is too long`;
  if (s.image != null && s.image !== '' && !(text(s.image, 2000) && PICTURE.test(s.image))) return `${s.host}: this picture address can’t be used`;
  return '';
}
const keep = (o, keys) => Object.fromEntries(keys.filter(k => o[k] !== undefined).map(k => [k, o[k]]));

const app = express();
app.disable('x-powered-by');
app.use(papa.middleware);
// The very first visit starts on the welcome page of PapaLogin, which also asks what should be on this page.
app.get(['/', '/index.html'], (req, res, next) => (req.papa.welcomed === false ? res.redirect(302, `${papa.loginUrl(req)}welcome`) : next()));
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

const manager = req => req.papa.level === 'manage';
// PapaMonitor opens this page once a day and looks whether the map still comes. Its account only looks, at the map too.
const seesServers = req => manager(req) || req.papa.user === 'pagecheck';
app.get('/api/page', (req, res) => {
  const page = pageOf(req);
  res.json({ ...page, tiles: quick(req, page.tiles), name: req.papa.name, manage: manager(req), servers: seesServers(req), profile: papa.loginUrl(req) && `${papa.loginUrl(req)}profile`, more: req.papa.start?.more || [], apps: appTiles(req).filter(t => !page.tiles.some(x => same(x, t, String(req.headers.host || '').replace(/:\d+$/, '')))).map(keepTile) });
});
app.get('/api/tiles', (req, res) => res.json(pageOf(req).tiles));

// A logo from a description, for the window of a tile.
const logos = logoFinder({ folder: path.join(DATA, 'logos'), own: () => fs.readdirSync(path.join(__dirname, 'public/img')).filter(f => /\.(svg|png)$/.test(f)) });
const looking = new Set();
app.get('/api/logos', async (req, res) => {
  const q = String(req.query.q || '').trim(), who = req.papa.id || req.papa.user;
  if (!q || q.length > 150) return res.status(400).json({ error: 'Describe the logo in a few words.' });
  if (looking.has(who)) return res.status(429).json({ error: 'Still looking for the last one. Try again in a moment.' });
  looking.add(who);
  try { const { logos: list, trouble } = await logos.find(q, req.query.more === '1'); res.set('Cache-Control', 'no-store').json({ logos: list, trouble: !!trouble }); }
  catch (e) { console.error('logos:', e.message); res.status(502).json({ error: 'The search didn’t work. Try again in a moment.' }); }
  finally { looking.delete(who); }
});
app.get('/api/logos/:file', (req, res) => { // these come from elsewhere: shown as pictures, never run
  const p = logos.read(req.params.file); if (!p) return res.status(404).end();
  res.set({ 'Content-Type': p.type, 'Cache-Control': 'private, max-age=31536000, immutable', 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; img-src data:; sandbox" }).send(p.body);
});

app.put('/api/tiles', (req, res) => {
  if (!Array.isArray(req.body) || req.body.length > 300) return res.status(400).json({ error: 'expected a list of tiles' });
  const error = req.body.map(badTile).find(Boolean);
  if (error) return res.status(400).json({ error });
  logos.keep(req.body.flatMap(t => [t.logo, t.image]));
  savePage(req.papa, { ...pageOf(req), tiles: req.body.map(keepTile) });
  res.json({ ok: true });
});

const zone = tz => { try { new Intl.DateTimeFormat('en', { timeZone: tz }); return true; } catch { return false; } };
const PARTS = {
  clocks: v => Array.isArray(v) && v.length <= 6 && v.every(c => c && text(c.city, 40) && c.city.trim() && text(c.tz, 60) && zone(c.tz) && (c.place === undefined || text(c.place, 80))) && v.map(c => ({ city: c.city.trim(), tz: c.tz, ...(c.place?.trim() ? { place: c.place.trim() } : {}) })),
  face: v => ['analog', 'digital'].includes(v) && v, units: v => ['F', 'C'].includes(v) && v,
  look: v => ['light', 'dark'].includes(v) && v, joke: v => typeof v === 'boolean' && [v], hello: v => typeof v === 'boolean' && [v],
};
app.put('/api/page', (req, res) => {
  const page = pageOf(req), more = {};
  for (const [k, ok] of Object.entries(PARTS)) if (Object.hasOwn(req.body || {}, k)) { const v = ok(req.body[k]); if (!v) return res.status(400).json({ error: `this can’t be saved: ${k}` }); more[k] = ['joke', 'hello'].includes(k) ? v[0] : v; }
  savePage(req.papa, { ...page, ...more });
  res.json({ ok: true });
});

// The weather for the clocks on somebody's page, in the same order. A page without clocks of its own says which one it shows.
const weather = weatherFinder();
app.get('/api/weather', async (req, res) => {
  const tz = String(req.query.tz || ''), list = pageOf(req).clocks || (text(tz, 60) && tz && zone(tz) ? [{ city: tz.split('/').pop().replace(/_/g, ' '), tz }] : []);
  res.set('Cache-Control', 'no-store').json(await weather.all(list));
});

// What PapaLogin shows on somebody's profile, and their part of "Download everything".
app.get('/api/mine', (req, res) => res.json({ counts: [[pageOf(req).tiles.length, 'tile', 'tiles']] }));
app.get('/api/mine/export', (req, res) => res.json({ app: 'PapaStuff', page: pageOf(req) }));

// Counts which service was opened, for the activity page. The Papa apps count their own visits.
app.post('/api/open', (req, res) => {
  const tile = pageOf(req).tiles.find(t => t.id === req.body?.id);
  // the names people give their own links are theirs: only the services everybody knows are counted by name
  const known = tile && (req.papa.apps || []).some(a => a.name === tile.name) || tile && manager(req);
  if (tile && !/^papa/i.test(tile.name)) papa.count(req.papa, 'Visit', 1, known ? tile.name : 'Own links');
  res.status(204).end();
});

async function fetchGlances(server) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), GLANCES_TIMEOUT_MS);
  try {
    for (const v of [4, 3]) {
      const res = await fetch(`http://${server.host}:${GLANCES_PORT}/api/${v}/all`, { signal: ctrl.signal });
      if (res.ok) return await res.json();
      if (res.status !== 404) throw new Error(`HTTP ${res.status}`);
    }
    throw new Error('no compatible glances API (tried v4, v3)');
  } finally {
    clearTimeout(timer);
  }
}

async function fetchPapaMonitor(server) {
  const res = await papa.fetchFrom(`papamonitor-${server.host.toLowerCase()}`, `http://${server.host}:${PAPAMONITOR_PORT}/api/stats`, {
    signal: AbortSignal.timeout(PAPAMONITOR_TIMEOUT_MS)
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const live = (await res.json()).live;
  if (!live) throw new Error('no live stats');
  return live;
}

function pct(n) {
  return n != null && Number.isFinite(n) ? `${Math.round(n)}%` : '—';
}

function formatUptime(seconds) {
  if (!Number.isFinite(seconds)) return '—';
  const d = Math.floor(seconds / 86400);
  if (d >= 1) return `${d} day${d === 1 ? '' : 's'}`;
  const h = Math.floor(seconds / 3600);
  if (h >= 1) return `${h}h`;
  const m = Math.floor(seconds / 60);
  return `${m}m`;
}

function pickRootFs(fs) {
  if (!Array.isArray(fs) || fs.length === 0) return '—';
  const root = fs.find(f => f.mnt_point === '/') || fs[0];
  return pct(root?.percent);
}

function buildServer(cfg, data) {
  if (!data) {
    return {
      ...cfg, status: 'Offline',
      os: '—', kernel: '—', ip: '—',
      uptime: '—', cpu: '—', memory: '—', disk: '—', load: '—'
    };
  }
  const sys = data.system || {};
  const ip = data.ip || {};
  const load = data.load || {};
  return {
    ...cfg,
    status: 'Online',
    os: sys.linux_distro || sys.os_name || '—',
    kernel: sys.os_version || sys.platform || '—',
    ip: ip.address || '—',
    uptime: typeof data.uptime === 'string' ? data.uptime : formatUptime(data.uptime),
    cpu: pct(data.cpu?.total),
    memory: pct(data.mem?.percent),
    disk: pickRootFs(data.fs),
    load: Number.isFinite(load.min1) ? load.min1.toFixed(2) : '—'
  };
}

// `uptime -p` text ("up 23 weeks, 1 day, 18 hours, 11 minutes") to seconds.
function parseUptimePretty(text) {
  const unit = { year: 31536000, month: 2592000, week: 604800, day: 86400, hour: 3600, minute: 60 };
  let secs = 0;
  for (const [, n, u] of String(text || '').matchAll(/(\d+)\s+(year|month|week|day|hour|minute)s?/g)) {
    secs += Number(n) * unit[u];
  }
  return secs > 0 ? secs : NaN;
}

function buildServerFromMonitor(cfg, live) {
  const num = (v) => (v === '' || v == null ? NaN : Number(v));
  const memUsed = num(live.mem_used), memTotal = num(live.mem_total);
  const root = (live.disks || []).find(d => d.mount === '/');
  const load1 = num(String(live.load || '').split(/\s+/)[0]);
  return {
    ...cfg,
    status: 'Online',
    os: live.os || '—',
    kernel: live.kernel || '—',
    ip: live.ip || '—',
    uptime: formatUptime(parseUptimePretty(live.uptime)),
    cpu: pct(num(live.cpu_pct)),
    memory: memTotal > 0 ? pct((memUsed / memTotal) * 100) : '—',
    disk: pct(root?.pct),
    load: Number.isFinite(load1) ? load1.toFixed(2) : '—'
  };
}

app.get('/api/servers/config', (req, res) => {
  res.json(loadServersConfig());
});

app.put('/api/servers/config', async (req, res) => {
  if (!Array.isArray(req.body) || req.body.length > 50) return res.status(400).json({ error: 'expected a list of servers' });
  const error = req.body.map(badServer).find(Boolean);
  if (error) return res.status(400).json({ error });
  const servers = req.body.map(s => ({ ...keep(s, ['id', 'host', 'image', 'role', 'model', 'services', 'fact', 'location', 'lat', 'lon', 'geoFor']), host: s.host.trim() }));
  const failed = [];
  for (const s of servers) {
    if (!(await locateServer(s))) failed.push(s.host);
  }
  saveServersConfig(servers);
  res.json({ ok: true, ...(failed.length && { notFound: failed }) });
});

/* ---------- Server locations for the map ---------- */

// Fills in lat/lon from the free-text `location` ("Marseille, France", or
// "43.29, 5.37"). Looks a place up only when its text changed since the last
// lookup (`geoFor`), so OpenStreetMap is asked once per new location.
// Returns false when the location could not be found.
async function locateServer(s) {
  const loc = typeof s.location === 'string' ? s.location.trim() : '';
  if (!loc) {
    delete s.lat; delete s.lon; delete s.geoFor;
    return true;
  }
  if (s.geoFor === loc && Number.isFinite(s.lat) && Number.isFinite(s.lon)) return true;
  const m = loc.match(/^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)$/);
  if (m) {
    Object.assign(s, { lat: Number(m[1]), lon: Number(m[2]), geoFor: loc });
    return true;
  }
  try {
    const url = 'https://nominatim.openstreetmap.org/search?format=json&limit=1&q=' + encodeURIComponent(loc);
    const r = await fetch(url, {
      headers: { 'User-Agent': 'home-dashboard/1.0' },
      signal: AbortSignal.timeout(8000)
    });
    const hit = r.ok ? (await r.json())[0] : null;
    if (!hit) throw new Error('no match');
    Object.assign(s, { lat: Number(hit.lat), lon: Number(hit.lon), geoFor: loc });
    return true;
  } catch (err) {
    console.error(`Geocoding "${loc}" failed:`, err.message);
    delete s.lat; delete s.lon; delete s.geoFor;
    return false;
  }
}

// Asking every server takes seconds, so one answer serves all open pages for a moment.
const STATUS_MS = 20000;
const statusCache = { at: 0, value: null, asking: null };
function serverStatus() {
  if (statusCache.value && Date.now() - statusCache.at < STATUS_MS) return statusCache.value;
  statusCache.asking ||= askServers().then(v => { statusCache.value = v; statusCache.at = Date.now(); return v; }).finally(() => { statusCache.asking = null; });
  return statusCache.asking;
}
app.get('/api/servers', async (req, res) => (seesServers(req) ? res.json(await serverStatus()) : res.status(403).json({ error: 'Only for administrators.' })));

async function askServers() {
  return Promise.all(loadServersConfig().map(async (cfg) => {
    try {
      return buildServer(cfg, await fetchGlances(cfg));
    } catch {}
    try {
      return buildServerFromMonitor(cfg, await fetchPapaMonitor(cfg));
    } catch {
      return buildServer(cfg, null);
    }
  }));
}

/* ---------- French joke of the day (deviens-marrant.fr) ---------- */

const JOKE_URL = 'https://deviens-marrant.fr/api/widget/v1/vanne-du-jour';
const JOKE_RETRY_MS = 10 * 60 * 1000;
let jokeCache = null;      // last good response
let jokeLastTry = 0;

function parisDate() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(new Date());
}

app.get('/api/joke', async (req, res) => {
  const stale = !jokeCache || jokeCache.date !== parisDate();
  if (stale && Date.now() - jokeLastTry > JOKE_RETRY_MS) {
    jokeLastTry = Date.now();
    try {
      const r = await fetch(JOKE_URL, { signal: AbortSignal.timeout(5000) });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const j = await r.json();
      if (!j.amorce) throw new Error('unexpected response');
      jokeCache = {
        date: j.date, amorce: j.amorce, chute: j.chute || '', url: j.url,
        attribution: j.attribution || { name: 'Deviens Marrant', url: 'https://deviens-marrant.fr/' }
      };
    } catch (err) {
      console.error('Joke fetch failed:', err.message);
    }
  }
  if (!jokeCache) return res.status(503).json({ error: 'joke unavailable' });
  res.json(jokeCache);
});

/* ---------- Admin: application upgrades from GitHub ---------- */

const execFileP = promisify(execFile);
const HOME = os.homedir();

// Apps installed on this machine: repo folder, folder holding package.json (null = none), and systemd units to restart.
const APPS = [
  { id: 'papastuff',     name: 'PapaStuff',     dir: __dirname,                         npmDir: '',       services: ['papastuff'] },
  { id: 'papastreams',   name: 'PapaStreams',   dir: path.join(HOME, 'papastreams'),   npmDir: 'server', services: ['papastreams'] },
  { id: 'papabackup',    name: 'PapaBackup',    dir: path.join(HOME, 'papabackup'),    npmDir: null,     services: ['papabackup'] },
  { id: 'papabookmarks', name: 'PapaBookmarks', dir: path.join(HOME, 'papabookmarks'), npmDir: '',       services: ['papabookmarks'] },
  { id: 'papamonitor',   name: 'PapaMonitor',   dir: path.join(HOME, 'papamonitor'),   npmDir: null,     services: ['papamonitor', 'papamonitor-web'] },
  { id: 'papasecurity',  name: 'PapaSecurity',  dir: path.join(HOME, 'papasecurity'),  npmDir: null,     services: ['papasecurity'] },
  { id: 'paparecipes',   name: 'PapaRecipes',   dir: path.join(HOME, 'paparecipes'),   npmDir: '',       services: ['paparecipes'] },
  { id: 'papalogin',     name: 'PapaLogin',     dir: path.join(HOME, 'papalogin'),     npmDir: '',       services: ['papalogin'] }
];

const upgrading = new Set();

async function git(app, args, timeout = 30000) {
  const { stdout } = await execFileP('git', [
    '-C', app.dir,
    '-c', 'credential.helper=',
    '-c', 'credential.helper=!gh auth git-credential',
    ...args
  ], { timeout, maxBuffer: 4 * 1024 * 1024 });
  return stdout.trim();
}

async function gitOr(app, args, fallback = null) {
  try { return await git(app, args); } catch { return fallback; }
}

async function versionAt(app, ref) {
  let pkgVersion = null;
  if (app.npmDir !== null) {
    const pkg = await gitOr(app, ['show', `${ref}:${app.npmDir ? app.npmDir + '/' : ''}package.json`]);
    if (pkg) {
      try { pkgVersion = JSON.parse(pkg).version || null; } catch { /* ignore */ }
    }
  }
  const tag = await gitOr(app, ['describe', '--tags', '--abbrev=0', ref]);
  const [commit, date, subject] = (await gitOr(app, ['log', '-1', '--format=%h%x09%cI%x09%s', ref], '')).split('\t');
  const version = pkgVersion ? `v${pkgVersion.replace(/^v/, '')}` : (tag || null);
  return { version, commit: commit || null, date: date || null, subject: subject || null };
}

async function appStatus(app, { fetch = true } = {}) {
  const base = { id: app.id, name: app.name, services: app.services, upgrading: upgrading.has(app.id) };
  if (!fs.existsSync(path.join(app.dir, '.git'))) return { ...base, error: 'not a git checkout' };
  try {
    const branch = await git(app, ['rev-parse', '--abbrev-ref', 'HEAD']);
    const upstream = await gitOr(app, ['rev-parse', '--abbrev-ref', '@{u}'], `origin/${branch}`);
    let fetchError = null;
    if (fetch) {
      try { await git(app, ['fetch', '--quiet', '--tags', 'origin'], 20000); }
      catch (err) { fetchError = (err.stderr || err.message).trim().split('\n').pop(); }
    }
    // rev-list prints "<only in HEAD> <only in upstream>"
    const [ahead, behind] = (await git(app, ['rev-list', '--left-right', '--count', `HEAD...${upstream}`])).split(/\s+/).map(Number);
    const incoming = behind > 0
      ? (await git(app, ['log', '--format=%h %s', `HEAD..${upstream}`, '-n', '15'])).split('\n').filter(Boolean)
      : [];
    const localChanges = (await git(app, ['status', '--porcelain', '--untracked-files=no'])).split('\n').filter(Boolean).length;
    const remoteUrl = await gitOr(app, ['remote', 'get-url', 'origin'], '');
    return {
      ...base, branch, upstream, fetchError,
      repoUrl: remoteUrl.replace(/\.git$/, '').replace(/^git@github\.com:/, 'https://github.com/'),
      current: await versionAt(app, 'HEAD'),
      latest: await versionAt(app, upstream),
      behind, ahead, incoming, localChanges,
      canUpgrade: behind > 0 && ahead === 0 && !upgrading.has(app.id)
    };
  } catch (err) {
    return { ...base, error: (err.stderr || err.message).trim() };
  }
}

app.get('/api/admin/apps', async (req, res) => {
  const fetch = req.query.fetch !== '0';
  res.json({ host: os.hostname(), apps: await Promise.all(APPS.map(a => appStatus(a, { fetch }))) });
});

app.post('/api/admin/apps/:id/upgrade', async (req, res) => {
  const target = APPS.find(a => a.id === req.params.id);
  if (!target) return res.status(404).json({ error: 'unknown app' });
  if (upgrading.has(target.id)) return res.status(409).json({ error: 'upgrade already running' });

  upgrading.add(target.id);
  const steps = [];
  try {
    const status = await appStatus(target);
    if (status.error) throw new Error(status.error);
    if (status.ahead > 0) throw new Error(`this copy has ${status.ahead} local commit(s) not on GitHub — push or reset them first`);
    if (status.behind === 0) return res.json({ ok: true, steps: ['Already up to date'] });

    const before = await git(target, ['rev-parse', 'HEAD']);
    try {
      await git(target, ['merge', '--ff-only', status.upstream]);
    } catch (err) {
      throw new Error(`git refused the update (local edits to files this update changes?): ${(err.stderr || err.message).trim()}`);
    }
    steps.push(`Updated ${status.current.commit} → ${status.latest.commit} (${status.behind} commit${status.behind === 1 ? '' : 's'})`);

    const changed = (await git(target, ['diff', '--name-only', before, 'HEAD'])).split('\n').filter(Boolean);
    if (target.npmDir !== null) {
      const prefix = target.npmDir ? `${target.npmDir}/` : '';
      if (changed.some(f => f === `${prefix}package.json` || f === `${prefix}package-lock.json`)) {
        await execFileP('npm', ['install', '--omit=dev', '--no-audit', '--no-fund'],
          { cwd: path.join(target.dir, target.npmDir), timeout: 300000, maxBuffer: 8 * 1024 * 1024 });
        steps.push('Installed npm dependencies');
      }
    }
    if (changed.some(f => f.endsWith('requirements.txt'))) steps.push('⚠ requirements.txt changed — install Python packages by hand');
    if (changed.some(f => /\.(service|timer)$/.test(f))) steps.push('⚠ systemd unit files changed — copy them to /etc/systemd/system and run daemon-reload');

    if (target.dir === __dirname) {
      // Restarting ourselves: answer first, then restart from a detached process.
      spawn('sh', ['-c', `sleep 1; sudo -n systemctl restart ${target.services.join(' ')}`], { detached: true, stdio: 'ignore' }).unref();
      steps.push(`Restarting ${target.services.join(', ')} — this page will reload in a few seconds`);
    } else {
      await execFileP('sudo', ['-n', 'systemctl', 'restart', ...target.services], { timeout: 60000 });
      steps.push(`Restarted ${target.services.join(', ')}`);
    }
    res.json({ ok: true, steps });
  } catch (err) {
    res.status(500).json({ error: err.message, steps });
  } finally {
    upgrading.delete(target.id);
  }
});

app.use((err, req, res, next) => { if (res.headersSent) return next(err); if (!err.status || err.status >= 500) console.error(req.method, req.path, err.message); res.status(err.status || 500).json({ error: err.status && err.status < 500 ? 'this can’t be read' : 'your page can’t be read right now' }); });

app.listen(PORT, () => {
  console.log(`\n  PapaStuff launcher running on http://localhost:${PORT}\n`);
}).on('error', (err) => {
  if (err.code === 'EACCES') {
    console.error(`\nERROR: permission denied binding port ${PORT}.`);
    console.error('Either run with sudo, set PORT=8080, or grant the node binary the cap_net_bind_service capability:');
    console.error('  sudo setcap cap_net_bind_service=+ep $(readlink -f $(which node))\n');
  } else {
    console.error(err);
  }
  process.exit(1);
});
