'use strict';
// Every calendar day in Synapse is a WIB day, whatever the server's own time zone is.
const fmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit', day: '2-digit' });
const today = () => fmt.format(new Date());
const addDays = (s, n) => { const d = new Date(s + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const weekStart = s => addDays(s, -((new Date(s + 'T12:00:00Z').getUTCDay() + 6) % 7));
// Weekly targets run Friday to Thursday: they start fresh every Friday at 00:00.
const targetWeek = s => addDays(s, -((new Date(s + 'T12:00:00Z').getUTCDay() + 2) % 7));
module.exports = { today, addDays, weekStart, targetWeek };
