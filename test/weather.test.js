'use strict';
const test = require('node:test'), assert = require('node:assert'), http = require('node:http');
const weather = require('../src/weather');

const type = t => ({ weatherCondition: { type: t }, precipitation: { probability: { percent: 0 } } });
const day = (n, dayType, dayRain, nightRain) => ({
  displayDate: { year: 2026, month: 12, day: n }, maxTemperature: { degrees: 31.4 }, minTemperature: { degrees: 23.6 },
  daytimeForecast: { ...type(dayType), precipitation: { probability: { percent: dayRain } } },
  nighttimeForecast: { ...type('CLEAR'), precipitation: { probability: { percent: nightRain } } },
});

// One stand-in server for both weather services.
async function services({ googleFails = false } = {}) {
  const calls = [];
  const server = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x'); calls.push({ path: u.pathname, key: req.headers['x-goog-api-key'], q: u.searchParams });
    const send = (o, s = 200) => { res.writeHead(s, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
    if (u.pathname.startsWith('/g/') && googleFails) return send({}, 403);
    if (u.pathname === '/g/currentConditions:lookup') return send({ temperature: { degrees: 27.6 }, ...type('LIGHT_THUNDERSTORM_RAIN') });
    if (u.pathname === '/g/forecast/days:lookup') return send({ forecastDays: [day(23, 'MOSTLY_CLEAR', 10, 40), day(24, 'PARTLY_CLOUDY', 0, 0), day(25, 'MOSTLY_CLOUDY', 5, 5), day(26, 'SCATTERED_SHOWERS', 70, 20), day(27, 'THUNDERSTORM', 90, 90)] });
    send({ current: { temperature_2m: 25, weather_code: 0 }, daily: { time: ['2026-12-23'], weather_code: [2], temperature_2m_max: [30], temperature_2m_min: [24], precipitation_probability_max: [15] } });
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const base = 'http://127.0.0.1:' + server.address().port;
  return { calls, config: { weatherUrl: base + '/om', googleWeatherUrl: base + '/g', googleWeatherKey: 'k-123' }, close: () => { server.closeAllConnections(); server.close(); } };
}

test('Google forecast is used when a key is set, with the key in a header', async () => {
  const s = await services();
  try {
    const get = weather(s.config), w = await get();
    assert.equal(w.source, 'google');
    assert.deepEqual(w.now, { kind: 'storm', temp: 28 });
    assert.deepEqual(w.days.map(d => d.kind), ['sunny', 'partly', 'cloudy', 'rain', 'storm']);
    assert.deepEqual(w.days[0], { date: '2026-12-23', kind: 'sunny', hi: 31, lo: 24, rain: 40 });
    assert(s.calls.every(c => c.key === 'k-123' && !c.q.has('key') && c.q.get('location.latitude') === '-6.40'));
    await get(); assert.equal(s.calls.length, 2, 'kept for 30 minutes');
  } finally { s.close(); }
});

test('falls back to Open-Meteo without a key, or when Google refuses', async () => {
  for (const [opts, key, googleCalls] of [[{}, '', 0], [{ googleFails: true }, 'k-123', 2]]) {
    const s = await services(opts);
    try {
      const w = await weather({ ...s.config, googleWeatherKey: key })();
      assert.equal(w.source, 'open-meteo'); assert.equal(w.now.temp, 25);
      assert.equal(s.calls.filter(c => c.path.startsWith('/g/')).length, googleCalls);
    } finally { s.close(); }
  }
});
