/* Lets Synapse add, list and remove sites. Paste into a NEW script file named "Synapse"
   in the whitelist sheet's Apps Script project. It uses the functions already there.
   The key is not in this code: store it in Project Settings > Script properties as SYNAPSE_KEY. */

function doPost(e) {
  const out = function (o) {
    return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
  };
  try {
    const req = JSON.parse(e.postData.contents);
    const key = PropertiesService.getScriptProperties().getProperty('SYNAPSE_KEY');
    if (!key || req.key !== key) return out({ ok: false, error: 'The sheet does not accept this key.' });
    const lock = LockService.getScriptLock();
    lock.waitLock(30000);
    try {
      return out(synapse_(req));
    } finally {
      lock.releaseLock();
    }
  } catch (err) {
    return out({ ok: false, error: err.message });
  }
}

function synapse_(req) {
  const ss = SpreadsheetApp.getActive();
  const log = getLog_(ss);
  const by = String(req.by || '').replace(/^[=+\-@]+/, '').slice(0, 80);
  if (log.getRange('D1').getValue() === '') log.getRange('D1').setValue('By');
  let result = '';

  if (req.action === 'add') {
    const hosts = extractHosts_(req.site);
    if (hosts.length !== 1) throw new Error('Type one website address, such as khanacademy.org');
    const host = hosts[0];
    // "co.id" or "com.au" alone would open every site under it.
    if (/^(co|com|net|org|ac|go|sch|or|web|edu|gov|my|biz)\.[a-z]{2}$/.test(host)) throw new Error(host + ' is too broad. Type the full website.');
    const entries = readList_();
    const covered = entries.indexOf(host) >= 0 || entries.some(function (x) {
      return x.indexOf('/') < 0 && x.indexOf(':') < 0 && host.endsWith('.' + x);
    });
    if (!covered) {
      if (entries.length >= CONFIG.MAX_ENTRIES) throw new Error('The list is full (' + CONFIG.MAX_ENTRIES + ' sites).');
      writeGrid_(entries.concat(host));
    }
    result = covered ? 'already covered' : 'added';
    log.appendRow([new Date(), host, result, by]);
  } else if (req.action === 'remove') {
    const entries = readList_();
    const rest = entries.filter(function (x) { return x !== req.site; });
    if (rest.length === entries.length) throw new Error('That site is not on the list.');
    writeGrid_(rest);
    result = 'removed';
    log.appendRow([new Date(), String(req.site), result, by]);
  } else if (req.action === 'exam') {
    const sheet = ss.getSheetByName('Exam');
    if (!sheet) throw new Error('There is no Exam tab.');
    sheet.getRange('B1').setValue(!!req.on);
    result = req.on ? 'exam on' : 'exam off';
    log.appendRow([new Date(), 'Exam mode', result, by]);
  } else if (req.action !== 'list') {
    throw new Error('Unknown request.');
  }
  SpreadsheetApp.flush();

  const last = log.getLastRow();
  const from = Math.max(2, last - 29);
  const rows = last < 2 ? [] : log.getRange(from, 1, last - from + 1, 4).getValues();
  const exam = ss.getSheetByName('Exam');
  const live = examList_();
  return {
    ok: true,
    result: result,
    entries: readList_(),
    max: CONFIG.MAX_ENTRIES,
    exam: { manual: !!exam && exam.getRange('B1').getValue() === true, active: !!live, sites: live || [] },
    log: rows.reverse().map(function (r) {
      return { time: r[0] instanceof Date ? r[0].toISOString() : String(r[0]), site: String(r[1]), result: String(r[2]), by: String(r[3] || '') };
    }),
  };
}
