'use strict';
// Live forecast for Depok from Open-Meteo (no account needed; only the city's coordinates are sent). Kept for 30 minutes.
module.exports = function weather(config) {
  let cache = null, until = 0, busy = null;
  const kind = c => c <= 1 ? 'sunny' : c === 2 ? 'partly' : c <= 48 ? 'cloudy' : c >= 95 ? 'storm' : 'rain';
  async function load() {
    const q = new URLSearchParams({ latitude: '-6.40', longitude: '106.82', current: 'temperature_2m,weather_code', daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max', timezone: 'Asia/Jakarta', forecast_days: '5' });
    const r = await fetch(config.weatherUrl + '?' + q, { signal: AbortSignal.timeout(8000) });
    if (!r.ok) throw new Error('weather ' + r.status);
    const j = await r.json(), d = j.daily;
    return { now: { kind: kind(j.current.weather_code), temp: Math.round(j.current.temperature_2m) }, days: d.time.map((date, i) => ({ date, kind: kind(d.weather_code[i]), hi: Math.round(d.temperature_2m_max[i]), lo: Math.round(d.temperature_2m_min[i]), rain: d.precipitation_probability_max[i] ?? 0 })) };
  }
  return async () => {
    if (!config.weatherUrl) return null;
    if (Date.now() < until) return cache;
    busy ??= load().then(w => { cache = w; until = Date.now() + 18e5; }, e => { console.error(e.message); until = Date.now() + 12e4; }).finally(() => { busy = null; });
    await busy;
    return cache;
  };
};
