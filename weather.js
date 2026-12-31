// The weather for the clocks, from open-meteo.com (free, no key). Only the name of the town leaves this server.
const AGENT = 'HomeStartPage/1.0', FRESH = 15 * 60e3, STALE = 3 * 3600e3, PLACE = 30 * 864e5;
const flat = s => String(s || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

export function weatherFinder({ get = fetch, clock = Date.now } = {}) {
  const places = new Map(), known = new Map(), busy = new Map();
  let pause = 0;
  async function json(url) {
    if (clock() < pause) throw new Error('the weather service wants a pause');
    const r = await get(url, { headers: { 'User-Agent': AGENT }, redirect: 'error', signal: AbortSignal.timeout(7000) });
    if (r.status === 429) pause = clock() + Math.min(Number(r.headers.get('retry-after')) || 600, 3600) * 1000;
    if (!r.ok) throw new Error(`weather ${r.status}`);
    return r.json();
  }
  const once = (key, job) => { if (!busy.has(key)) busy.set(key, job().finally(() => busy.delete(key))); return busy.get(key); };

  // "Marseille", or "Portland, Maine" when there are several. With a time zone only a town in that zone counts.
  async function lookUp(words, tz, any) {
    const [town, ...rest] = String(words).split(',').map(x => x.trim()), more = rest.map(flat).filter(Boolean), key = `${flat(words)}|${tz}|${!!any}`, old = places.get(key);
    if (town.length < 2) return null;
    if (old && clock() - old.at < PLACE) return old.place;
    const list = (await once(`p${key}`, () => json(`https://geocoding-api.open-meteo.com/v1/search?${new URLSearchParams({ name: town, count: 30, language: 'en' })}`))).results || [];
    const right = list.filter(p => more.every(m => [p.country, p.country_code, p.admin1, p.admin2].some(x => flat(x) === m || m.length > 3 && flat(x).startsWith(m)))), same = x => any || flat(x.name).replace(/-/g, ' ') === flat(town).replace(/-/g, ' '), p = right.find(x => x.timezone === tz && same(x)) || (any ? right[0] : null);
    const place = p ? { name: p.name, lat: p.latitude.toFixed(2), lon: p.longitude.toFixed(2) } : null;
    places.set(key, { place, at: clock() }); if (places.size > 500) places.delete(places.keys().next().value);
    return place;
  }
  async function now(p) {
    const key = `${p.lat},${p.lon}`, old = known.get(key), age = old ? clock() - old.at : Infinity;
    if (age < FRESH) return old.w;
    try {
      return await once(`w${key}`, async () => {
        const d = await json(`https://api.open-meteo.com/v1/forecast?${new URLSearchParams({ latitude: p.lat, longitude: p.lon, current: 'temperature_2m,weather_code,is_day', daily: 'temperature_2m_max,temperature_2m_min', forecast_days: 1, timezone: 'auto' })}`);
        const w = { temp: d.current.temperature_2m, code: d.current.weather_code, day: !!d.current.is_day, high: d.daily.temperature_2m_max[0], low: d.daily.temperature_2m_min[0] };
        if (![w.temp, w.code].every(Number.isFinite)) throw new Error('weather: an answer without numbers');
        known.set(key, { w, at: clock() }); if (known.size > 500) known.delete(known.keys().next().value);
        return w;
      });
    } catch (e) { if (age < STALE) return old.w; throw e; }
  }
  // c = { city, tz, place }: the town somebody typed for the weather, else the name of the clock, else the town of the time zone.
  async function of(c) {
    const zone = c.tz.includes('/') && !c.tz.startsWith('Etc/') ? c.tz.split('/').pop().replace(/_/g, ' ') : '';
    const p = c.place ? await lookUp(c.place, c.tz, true) : await lookUp(c.city, c.tz) || (zone ? await lookUp(zone, c.tz) : null);
    return p ? { place: p.name, ...await now(p) } : { none: true };
  }
  return { all: list => Promise.all(list.map(c => of(c).catch(e => { console.error('weather:', e.message); return { trouble: true }; }))) };
}
