'use strict';
const test = require('node:test'), assert = require('node:assert'), http = require('node:http');
const weather = require('../src/weather');

const type = t => ({ weatherCondition: { type: t } });

// One stand-in server for both weather services.
async function services({ googleFails = false, current = { weather_code: 0, precipitation: 0, cloud_cover: 10 } } = {}) {
  const calls = [];
  const server = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x'); calls.push({ path: u.pathname, key: req.headers['x-goog-api-key'], q: u.searchParams });
    const send = (o, s = 200) => { res.writeHead(s, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
    if (u.pathname.startsWith('/g/') && googleFails) return send({}, 403);
    if (u.pathname === '/g/currentConditions:lookup') return send({ temperature: { degrees: 27.6 }, ...type('LIGHT_THUNDERSTORM_RAIN') });
    send({ current: { temperature_2m: 25, ...current } });
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const base = 'http://127.0.0.1:' + server.address().port;
  return { calls, config: { weatherUrl: base + '/om', googleWeatherUrl: base + '/g', googleWeatherKey: 'k-123' }, close: () => { server.closeAllConnections(); server.close(); } };
}

test('Google conditions are used when a key is set, for the school, with the key in a header', async () => {
  const s = await services();
  try {
    const get = weather(s.config), w = await get();
    assert.deepEqual(w, { source: 'google', now: { kind: 'storm', temp: 28 } });
    assert(s.calls.every(c => c.key === 'k-123' && !c.q.has('key') && c.q.get('location.latitude') === '-6.3755'));
    await get(); assert.equal(s.calls.length, 1, 'kept for five minutes');
  } finally { s.close(); }
});

test('Open-Meteo shows what is happening now: rain only while it is falling', async () => {
  for (const [code, precipitation, cloud_cover, kind] of [[0, 0, 10, 'sunny'], [2, 0, 50, 'partly'], [51, 0.05, 98, 'cloudy'], [95, 0, 40, 'partly'], [61, 0.8, 90, 'rain'], [95, 0.8, 90, 'storm']]) {
    const s = await services({ current: { weather_code: code, precipitation, cloud_cover } });
    try { assert.equal((await weather({ ...s.config, googleWeatherKey: '' })()).now.kind, kind, `${code} ${precipitation} ${cloud_cover}`); } finally { s.close(); }
  }
});

test('falls back to Open-Meteo when Google refuses', async () => {
  const s = await services({ googleFails: true });
  try {
    const w = await weather(s.config)();
    assert.deepEqual(w, { source: 'open-meteo', now: { kind: 'sunny', temp: 25 } });
  } finally { s.close(); }
});
