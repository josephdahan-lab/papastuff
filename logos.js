// Finds a logo from a description ("excel logo", "the old whatsapp logo"). First the pictures that are here already, then
// free logo collections (iconify.design), and Wikipedia for what they don't know or when somebody wants more.
// Only the words of the description leave this server. A chosen logo is saved here: it stays when the website changes.
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

const AGENT = 'HomeStartPage/1.0 (personal logo search)', MAX = 800 * 1024, DAY = 864e5;
const HOSTS = ['api.iconify.design', 'en.wikipedia.org', 'www.wikidata.org', 'commons.wikimedia.org', 'upload.wikimedia.org', 'thumb.wikimedia.org'];
const THINGS = 'flat-color-icons,fluent-emoji-flat,noto'; // colored pictures for everyday words (money, house, car)
const COLOR = 'logos,devicon,vscode-icons,skill-icons,thesvg-color,selfhst'; // collections with logos in their own colors
const FILLER = new Set('a an the of for from with and or to in on by my me i want need use using put add find search get show please can you it is as this that its new nice good big small app program software website site service company logo logos icon icons image picture symbol sign brand official un une le la les l de du des d pour avec et je veux mets cherche trouve moi stp logiciel programme application'.split(' '));
const COLORS = new Set('red green blue yellow orange purple pink black white grey gray brown gold silver colorful colored colour color rouge vert verte bleu bleue jaune noir noire blanc blanche dark light round square'.split(' '));
const OLD = new Set('old older original classic retro vintage former previous first ancien ancienne vieux'.split(' '));
const VENDORS = new Set('microsoft google apple amazon adobe meta aws ms openai github atlassian'.split(' '));
export const TYPES = { svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif' };

export function understand(text) {
  const all = String(text).toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/['’]s\b/g, '').split(/[^a-z0-9+#.]+/).map(w => w.replace(/^\.+|\.+$/g, '')).filter(Boolean);
  const real = all.filter(w => !FILLER.has(w)), name = real.filter(w => !COLORS.has(w) && !OLD.has(w));
  return { all, name: name.length ? name : real.length ? real : all, old: all.some(w => OLD.has(w)), dark: all.some(w => ['dark', 'black', 'noir'].includes(w)), light: all.some(w => ['light', 'white', 'blanc'].includes(w)) };
}
// How well the short name of a logo ("microsoft-excel-2013-dark") fits. More is better.
export function fit(slug, u) {
  const parts = slug.toLowerCase().split(/[-_.]/), flat = parts.filter(p => !['dark', 'light'].includes(p)).join(''), want = u.name.join('');
  let n = flat === want ? 6 : flat.startsWith(want) ? 1 : 0;
  for (const w of u.name) n += parts.includes(w) ? 4 : flat.includes(w) ? 1 : -4;
  for (const p of parts) {
    if (u.name.includes(p) || want.includes(p) && p.length > 2) continue;
    if (/^(19|20)\d\d$/.test(p)) n += u.old ? 3 : -3;
    else if (p === 'dark') n += u.dark ? 3 : -2.5; else if (p === 'light') n += u.light ? 3 : -2.5;
    else n -= VENDORS.has(p) ? 0.2 : ['icon', 'logo', 'original'].includes(p) ? 0.3 : ['wordmark', 'monochrome', 'plain', 'file', 'type', 'folder'].includes(p) ? 2 : 1.5;
  }
  return n;
}
const title = slug => slug.replace(/[-_]+/g, ' ').replace(/\b\w/g, c => c.toUpperCase());

export function logoFinder({ own, folder, get = fetch }) {
  const pictures = new Map(), answers = new Map();
  const rest = new Map(), site = h => (/wiki/.test(h) ? 'wiki' : h); // who asked for a pause gets one
  let line = Promise.resolve(); // Wikipedia: one question at a time
  const kept = f => path.join(folder, f), right = f => /^[0-9a-f]{20}-logo\.(svg|png|jpg|webp|gif)$/.test(f);

  async function load(url, wait = 7000) {
    const host = new URL(url).hostname; if (!HOSTS.includes(host)) throw new Error('unknown host');
    if (Date.now() < (rest.get(site(host)) || 0)) throw new Error(`${site(host)} wants a pause`);
    const r = await get(url, { headers: { 'User-Agent': AGENT }, redirect: 'error', signal: AbortSignal.timeout(wait) });
    if (r.status === 429 || r.status === 503) rest.set(site(host), Date.now() + Math.min(Number(r.headers.get('retry-after')) || 300, 3600) * 1000);
    if (!r.ok) throw new Error(`${host} ${r.status}`);
    const parts = []; let n = 0;
    for await (const b of r.body) { n += b.length; if (n > MAX * 2) throw new Error('too large'); parts.push(b); }
    return { body: Buffer.concat(parts), type: String(r.headers.get('content-type')).split(';')[0] };
  }
  const json = async (host, p) => JSON.parse((await load(`https://${host}${p}`)).body);
  const queue = job => { const p = line.then(job); line = p.catch(() => {}); return p; };
  const wiki = (host, q) => queue(() => json(host, `/w/api.php?${new URLSearchParams({ format: 'json', ...q })}`));

  async function collections(words, u) {
    const ask = async sets => ((await json('api.iconify.design', `/search?${new URLSearchParams({ query: words, limit: 64, ...(sets ? { prefixes: sets } : {}) })}`)).icons || []);
    let icons = await ask(COLOR); if (!icons.some(i => fit(i.split(':')[1], u) >= 3.7)) icons = [...icons, ...await ask(THINGS)]; // no brand of exactly that name if (!icons.length) icons = (await ask('simple-icons,mdi')).slice(0, 8);
    return icons.map(i => { const [set, slug] = i.split(':'); return { name: title(slug.replace(/^file-type-/, '')), slug, score: fit(slug, u) + (set === 'logos' ? 0.4 : set === 'selfhst' ? 0.3 : 0), set }; }).filter(x => x.score > -1);
  }
  // Wikipedia understands descriptions; Wikidata knows the logo of what it finds, older ones too.
  async function encyclopedia(words, u) {
    const pages = Object.values((await wiki('en.wikipedia.org', { action: 'query', generator: 'search', gsrsearch: words, gsrlimit: 6, prop: 'pageprops', ppprop: 'wikibase_item' })).query?.pages || {}).sort((a, b) => a.index - b.index).filter(p => p.pageprops?.wikibase_item);
    if (!pages.length) return [];
    const items = (await wiki('www.wikidata.org', { action: 'wbgetentities', ids: pages.map(p => p.pageprops.wikibase_item).join('|'), props: 'claims' })).entities || {}, files = new Map();
    pages.forEach((p, i) => { const c = [...(items[p.pageprops.wikibase_item]?.claims?.P154 || [])].sort((a, b) => ((b.rank === 'preferred') - (a.rank === 'preferred')) * (u.old ? -1 : 1)); c.slice(0, u.old ? 5 : 2).forEach((x, j) => { const f = x.mainsnak?.datavalue?.value; if (f && !files.has(f)) files.set(f, { name: p.title, score: 5 - i - j * 0.1 }); }); });
    if (!files.size) return [];
    const info = await wiki('commons.wikimedia.org', { action: 'query', titles: [...files.keys()].slice(0, 12).map(f => `File:${f}`).join('|'), prop: 'imageinfo', iiprop: 'url', iiurlwidth: 330 });
    return Object.values(info.query?.pages || {}).flatMap(p => { const f = files.get(p.title.replace(/^File:/, '')), url = p.imageinfo?.[0]?.thumburl; return f && url ? [{ ...f, url }] : []; }).sort((a, b) => b.score - a.score);
  }
  // All logos of one collection come in one answer: a request for each would soon be too many for that service.
  async function draw(list) {
    const sets = new Map(); for (const x of list) if (x.set) sets.set(x.set, [...(sets.get(x.set) || []), x]);
    await Promise.all([...sets].map(async ([set, some]) => {
      const d = await json('api.iconify.design', `/${set}.json?icons=${some.map(x => encodeURIComponent(x.slug)).join(',')}`);
      for (const x of some) {
        const a = d.aliases?.[x.slug], i = d.icons?.[x.slug] || d.icons?.[a?.parent]; if (!i?.body) continue;
        const [l, t, w, h] = [i.left ?? d.left ?? 0, i.top ?? d.top ?? 0, i.width ?? d.width ?? 16, i.height ?? d.height ?? 16].map(Number);
        if (Math.max(w, h) > 1.6 * Math.min(w, h)) x.score -= 3; // a wide one with the name in letters is hard to see on a tile
        x.body = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="${l} ${t} ${w} ${h}" width="${Math.round(256 * w / Math.max(w, h))}" height="${Math.round(256 * h / Math.max(w, h))}">${i.body.replace(/currentColor/g, '#1d2330')}</svg>`);
      }
    }));
  }
  async function fetchPicture(x) {
    if (x.set && !x.body) return null;
    const { body, type } = x.body ? { body: x.body, type: TYPES.svg } : await queue(() => load(x.url)), ext = Object.keys(TYPES).find(k => TYPES[k] === type);
    if (!ext || !body.length || body.length > MAX || ext === 'svg' && !/<svg[\s>]/i.test(body)) return null;
    const file = `${crypto.createHash('sha1').update(body).digest('hex').slice(0, 20)}-logo.${ext}`;
    pictures.delete(file); pictures.set(file, { body, type }); while (pictures.size > 300) pictures.delete(pictures.keys().next().value);
    return { name: x.name, logo: `/api/logos/${file}`, ...(x.set && x.score > 2 ? { sure: true } : {}) };
  }
  async function find(text, more) {
    const u = understand(text), words = u.name.join(' '), key = `${!!more}|${u.all.join(' ')}`, old = answers.get(key);
    if (!words) return { logos: [] };
    if (old && Date.now() - old.at < DAY && old.logos.every(l => !l.logo.startsWith('/api/') || pictures.has(path.basename(l.logo)) || fs.existsSync(kept(path.basename(l.logo))))) return old;
    const mine = own().filter(f => u.name.every(w => f.toLowerCase().includes(w)) || f.replace(/\.\w+$/, '') === u.name.join('')).map(f => ({ name: title(f.replace(/(-logo)?\.\w+$/, '')), logo: `/img/${f}`, sure: true }));
    let trouble = 0; const none = e => { trouble++; console.error('logos:', e.message); return []; };
    let found = (await collections(words, u).catch(none)).sort((a, b) => b.score - a.score);
    if (more || u.old || !found.length) { const w = await encyclopedia(u.all.filter(x => !['logo', 'icon', 'the', 'a', 'of'].includes(x)).join(' '), u).catch(none); found = u.old && w.length ? [...w, ...found] : [...found, ...w]; }
    const light = x => x.set && /(^|-)light(-|$)/.test(x.slug), dark = found.some(x => x.set && !light(x));
    found = found.filter(x => u.light || !light(x) || !dark).slice(0, more ? 24 : 12); // light ones are made for dark pages: invisible on a white tile
    await draw(found).catch(none); if (!u.old) found.sort((a, b) => !!b.set - !!a.set || b.score - a.score);
    const got = (await Promise.all(found.map(x => fetchPicture(x).catch(e => { none(e); return null; })))).filter(Boolean), seen = new Set();
    const logos = [...(u.old ? [] : mine), ...got, ...(u.old ? mine : [])].filter(l => !seen.has(l.logo) && seen.add(l.logo)), res = { logos, trouble: !!trouble && !logos.length, at: Date.now() };
    if (!trouble) { answers.set(key, res); if (answers.size > 300) answers.delete(answers.keys().next().value); }
    return res;
  }
  // Pictures that somebody put on a tile go to the disk; all others are forgotten.
  function keep(links) { for (const l of links) { const f = path.basename(String(l || '')); if (String(l).startsWith('/api/logos/') && right(f) && pictures.has(f) && !fs.existsSync(kept(f))) { fs.mkdirSync(folder, { recursive: true, mode: 0o700 }); fs.writeFileSync(`${kept(f)}.tmp`, pictures.get(f).body, { mode: 0o600 }); fs.renameSync(`${kept(f)}.tmp`, kept(f)); } } }
  function read(f) { if (!right(f)) return null; try { return { body: fs.readFileSync(kept(f)), type: TYPES[f.split('.').pop()] }; } catch { return pictures.get(f) || null; } }
  return { find, keep, read };
}
