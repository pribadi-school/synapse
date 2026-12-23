'use strict';
const { loadConfig } = require('./src/config');
const { createPool } = require('./src/db');
const { createApp } = require('./src/app');

const config = loadConfig();
const pool = createPool(config.db);
const onReady = () => console.log(`Synapse ${config.version} listening on ${config.port}`);
const app = createApp(config, pool);
// Passenger/LiteSpeed supplies PORT in production. Development only listens on this computer.
const server = config.production ? app.listen(config.port, onReady) : app.listen(config.port, '127.0.0.1', onReady);
// Medication, meeting and task reminders are looked for once a minute while the app is running.
const reminders = setInterval(() => app.locals.push.tick().catch(e => console.error('reminders:', e.message)), 60000);
reminders.unref();
const stop = () => server.close(() => pool.end().then(() => process.exit(0)));
process.once('SIGTERM', stop);
process.once('SIGINT', stop);
