'use strict';
// Current conditions at the school (Kemiri Muka, Beji, Depok), refreshed every five minutes; only these coordinates
// are sent. Only what is happening now is shown, never a summary of the day. Google Weather is used when
// GOOGLE_WEATHER_KEY is set. Open-Meteo (no account needed) is the default, and the backup if Google fails.
const LAT = '-6.3755', LON = '106.8369';
const FRESH = 3e5, STALE = 18e5;

// Rain is shown only while it is measurably falling (0.1 mm in the last quarter hour); otherwise the cloud cover decides.
const fromNow = ({ weather_code: c, precipitation: mm, cloud_cover: cloud }) =>
  mm >= 0.1 ? (c >= 95 ? 'storm' : 'rain') : cloud < 25 ? 'sunny' : cloud < 75 ? 'partly' : 'cloudy';
const fromType = t => /THUNDER/.test(t) ? 'storm' : /RAIN|SHOWER|SNOW|HAIL/.test(t) ? 'rain' : /^(MOSTLY_)?CLEAR$/.test(t) ? 'sunny' : t === 'PARTLY_CLOUDY' ? 'partly' : 'cloudy';

async function getJson(name, url, headers) {
  const r = await fetch(url, { headers, signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error(name + ' ' + r.status);
  return r.json();
}

module.exports = function weather(config) {
  let cache = null, got = 0, until = 0, busy = null;

  async function google() {
    const now = await getJson('google weather', `${config.googleWeatherUrl}/currentConditions:lookup?` + new URLSearchParams({ 'location.latitude': LAT, 'location.longitude': LON }), { 'x-goog-api-key': config.googleWeatherKey });
    return { source: 'google', now: { kind: fromType(now.weatherCondition.type), temp: Math.round(now.temperature.degrees) } };
  }

  async function openMeteo() {
    const q = new URLSearchParams({ latitude: LAT, longitude: LON, current: 'temperature_2m,weather_code,precipitation,cloud_cover', timezone: 'Asia/Jakarta' });
    const { current } = await getJson('weather', config.weatherUrl + '?' + q);
    return { source: 'open-meteo', now: { kind: fromNow(current), temp: Math.round(current.temperature_2m) } };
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
    busy ??= load().then(w => { cache = w; got = Date.now(); until = got + FRESH; }, e => {
      console.error(e.message); until = Date.now() + 6e4;
      // An old reading is not "now": after half an hour without an answer, show nothing.
      if (Date.now() - got > STALE) cache = null;
    }).finally(() => { busy = null; });
    await busy;
    return cache;
  };
};
