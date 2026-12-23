'use strict';
// Live forecast for Depok, kept for 30 minutes; only the city's coordinates are sent. Google Weather is used when
// GOOGLE_WEATHER_KEY is set. Open-Meteo (no account needed) is the default, and the backup if Google fails.
const LAT = '-6.40', LON = '106.82', DAYS = '5';

const fromCode = c => c <= 1 ? 'sunny' : c === 2 ? 'partly' : c <= 48 ? 'cloudy' : c >= 95 ? 'storm' : 'rain';
const fromType = t => /THUNDER/.test(t) ? 'storm' : /RAIN|SHOWER|SNOW|HAIL/.test(t) ? 'rain' : /^(MOSTLY_)?CLEAR$/.test(t) ? 'sunny' : t === 'PARTLY_CLOUDY' ? 'partly' : 'cloudy';

async function getJson(name, url, headers) {
  const r = await fetch(url, { headers, signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error(name + ' ' + r.status);
  return r.json();
}

module.exports = function weather(config) {
  let cache = null, until = 0, busy = null;

  async function google() {
    const get = (path, extra) => getJson('google weather', `${config.googleWeatherUrl}/${path}?` + new URLSearchParams({ 'location.latitude': LAT, 'location.longitude': LON, ...extra }), { 'x-goog-api-key': config.googleWeatherKey });
    const [now, forecast] = await Promise.all([get('currentConditions:lookup'), get('forecast/days:lookup', { days: DAYS, pageSize: DAYS })]);
    const pad = n => String(n).padStart(2, '0'), chance = part => part?.precipitation?.probability?.percent ?? 0;
    return {
      source: 'google',
      now: { kind: fromType(now.weatherCondition.type), temp: Math.round(now.temperature.degrees) },
      days: forecast.forecastDays.map(d => ({
        date: `${d.displayDate.year}-${pad(d.displayDate.month)}-${pad(d.displayDate.day)}`,
        kind: fromType(d.daytimeForecast.weatherCondition.type),
        hi: Math.round(d.maxTemperature.degrees), lo: Math.round(d.minTemperature.degrees),
        rain: Math.max(chance(d.daytimeForecast), chance(d.nighttimeForecast)),
      })),
    };
  }

  async function openMeteo() {
    const q = new URLSearchParams({ latitude: LAT, longitude: LON, current: 'temperature_2m,weather_code', daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max', timezone: 'Asia/Jakarta', forecast_days: DAYS });
    const j = await getJson('weather', config.weatherUrl + '?' + q), d = j.daily;
    return { source: 'open-meteo', now: { kind: fromCode(j.current.weather_code), temp: Math.round(j.current.temperature_2m) }, days: d.time.map((date, i) => ({ date, kind: fromCode(d.weather_code[i]), hi: Math.round(d.temperature_2m_max[i]), lo: Math.round(d.temperature_2m_min[i]), rain: d.precipitation_probability_max[i] ?? 0 })) };
  }

  async function load() {
    if (config.googleWeatherKey) {
      try { return await google(); } catch (e) { console.error(e.message); if (!config.weatherUrl) throw e; }
    }
    return openMeteo();
  }

  return async () => {
    if (!config.weatherUrl && !config.googleWeatherKey) return null;
    if (Date.now() < until) return cache;
    busy ??= load().then(w => { cache = w; until = Date.now() + 18e5; }, e => { console.error(e.message); until = Date.now() + 12e4; }).finally(() => { busy = null; });
    await busy;
    return cache;
  };
};
