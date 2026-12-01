/**
 * Accounting app – data link.
 * Paste this into Extensions > Apps Script of the "Accounting App Data" sheet.
 * 1. Run setup() once: it creates the tabs and lists, and prints your secret key.
 * 2. Deploy > New deployment > Web app (Execute as: Me, Who has access: Anyone).
 */

const TABS = {
  Accounts: {
    headers: ['id', 'name', 'parent', 'type', 'currency', 'active', 'note'],
    rows: [
      ['tyme',          'TymeBank',      '',     'bank',   'ZAR', true,  'One account with three pockets'],
      ['tyme-ratna',    'Dada Ratna',    'tyme', 'pocket', 'ZAR', true,  ''],
      ['tyme-guna',     'Dada Guna',     'tyme', 'pocket', 'ZAR', true,  ''],
      ['tyme-transit',  'Transit',       'tyme', 'pocket', 'ZAR', true,  ''],
      ['fnb',           'FNB',           '',     'bank',   'ZAR', false, 'Closed 8 Sep 2026'],
      ['cash-zar',      'Cash ZAR',      '',     'cash',   'ZAR', true,  ''],
      ['cash-eur',      'Cash EUR',      '',     'cash',   'EUR', true,  ''],
      ['agricoop-cash', 'Agricoop Cash', '',     'cash',   'ZAR', true,  ''],
    ],
  },
  Funds: {
    headers: ['id', 'name', 'active', 'note'],
    rows: [
      ['personal', 'Personal',                true, ''],
      ['guna',     'Dada Guna',               true, ''],
      ['feeding',  "Dada K's feeding program", true, ''],
      ['amsai',    'AMSAI solar',             true, ''],
      ['agricoop', 'Agricoop',                true, ''],
      ['ajbulk',   'AJ Bulk',                 true, 'Stock paid from the feeding program'],
    ],
  },
  Categories: {
    headers: ['id', 'name', 'kind', 'active', 'note'],
    rows: [
      ['donations',      'Donations',      'both',    true, ''],
      ['communication',  'Communication',  'expense', true, 'Includes phone data'],
      ['subscriptions',  'Subscriptions',  'expense', true, ''],
      ['fees',           'Fees',           'expense', true, ''],
      ['groceries',      'Groceries',      'expense', true, ''],
      ['transportation', 'Transportation', 'expense', true, ''],
      ['stipends',       'Stipends',       'both',    true, ''],
      ['investments',    'Investments',    'expense', true, 'Support to people and the Agricoop initiative'],
      ['expenses',       'Expenses',       'expense', true, ''],
      ['sales',          'Sales',          'income',  true, ''],
      ['exchange',       'Exchange',       'both',    true, ''],
      ['miscellaneous',  'Miscellaneous',  'both',    true, ''],
    ],
  },
  People: {
    headers: ['id', 'name', 'active', 'note'],
    rows: [
      ['mohapi',    'Mohapi',    true, ''],
      ['dadak',     'Dada K',    true, ''],
      ['indrajiit', 'Indrajiit', true, ''],
      ['tumelo',    'Tumelo',    true, ''],
      ['phillemon', 'Phillemon', true, ''],
      ['stanley',   'Stanley',   true, ''],
      ['abel',      'Abel',      true, ''],
      ['gugu',      'Gugu',      true, 'Advance until salary, 4 Nov 2026'],
    ],
  },
  Transactions: {
    headers: ['id', 'date', 'type', 'amount', 'currency', 'rate', 'amount_zar',
              'account', 'to_account', 'fund', 'to_fund', 'category', 'person',
              'fee', 'note', 'receipt_url', 'created_at', 'source', 'group_id', 'paid_to', 'planned'],
    rows: [],
  },
  // Planned spending: bills (monthly or once) and allocations (money set aside, once or monthly).
  Planned: {
    headers: ['id', 'name', 'kind', 'type', 'amount', 'account', 'fund', 'category', 'person',
              'repeat', 'day', 'date', 'start', 'active', 'note', 'updated_at', 'skip'],
    rows: [],
  },
  // Unfinished split payments, and TymeBank SMS waiting to be finished. "data" holds the app's form as text.
  Drafts: {
    headers: ['id', 'updated_at', 'data'],
    rows: [],
  },
  // Item lines read from scanned receipts (for reports and later stock tracking).
  'Receipt items': {
    headers: ['receipt_id', 'receipt_url', 'date', 'shop', 'item', 'qty', 'amount', 'part', 'entry_id', 'group_id', 'created_at'],
    rows: [],
  },
};

/** Run once from the editor. Safe to run again: it only fills tabs that are empty. */
function setup() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  Object.entries(TABS).forEach(([name, def]) => {
    const sh = ss.getSheetByName(name) || ss.insertSheet(name);
    if (sh.getLastRow() === 0) {
      sh.getRange(1, 1, 1, def.headers.length).setValues([def.headers]).setFontWeight('bold');
      if (def.rows.length) sh.getRange(2, 1, def.rows.length, def.headers.length).setValues(def.rows);
      sh.setFrozenRows(1);
    }
  });
  const first = ss.getSheetByName('Sheet1');
  if (first && first.getLastRow() === 0 && ss.getSheets().length > 1) ss.deleteSheet(first);

  const props = PropertiesService.getScriptProperties();
  let key = props.getProperty('API_KEY');
  if (!key) {
    key = Utilities.getUuid().replace(/-/g, '').slice(0, 20);
    props.setProperty('API_KEY', key);
  }
  console.log('Your secret key: ' + key);
}

function readTab_(name) {
  const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(name);
  if (!sh || sh.getLastRow() < 2) return [];
  const [headers, ...rows] = sh.getDataRange().getValues();
  return rows.filter(r => r.some(v => v !== '')).map(r =>
    Object.fromEntries(headers.map((h, i) => [h, r[i] instanceof Date ? r[i].toISOString() : r[i]])));
}

// The tab, created with its headers if it doesn't exist yet.
function sheet_(name) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(name);
  if (!sh) sh = ss.insertSheet(name);
  if (sh.getLastRow() === 0) {
    const h = TABS[name].headers;
    sh.getRange(1, 1, 1, h.length).setValues([h]).setFontWeight('bold');
    sh.setFrozenRows(1);
  }
  return sh;
}

// The tab's headers, adding any missing ones at the end (older sheets keep their columns and rows).
function headers_(sh, want) {
  let h = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0];
  const missing = want.filter(x => !h.includes(x));
  if (missing.length) {
    sh.getRange(1, h.length + 1, 1, missing.length).setValues([missing]).setFontWeight('bold');
    h = h.concat(missing);
  }
  return h;
}

function appendRows_(sh, headers, objs) {
  if (!objs.length) return;
  const values = objs.map(t => headers.map(h => t[h] === undefined ? '' : t[h]));
  sh.getRange(sh.getLastRow() + 1, 1, values.length, headers.length).setValues(values);
}

// Deletes every row for which test(row object) is true. Returns how many.
function deleteRowsWhere_(sh, test) {
  const data = sh.getDataRange().getValues();
  const h = data[0];
  let n = 0;
  for (let i = data.length - 1; i >= 1; i--) {
    const row = Object.fromEntries(h.map((k, j) => [k, data[i][j]]));
    if (test(row)) { sh.deleteRow(i + 1); n++; }
  }
  return n;
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function checkKey_(key) {
  const real = PropertiesService.getScriptProperties().getProperty('API_KEY');
  if (!real || key !== real) throw new Error('Wrong secret key');
}

function doGet(e) {
  try {
    checkKey_(e.parameter.key);
    switch (e.parameter.action) {
      case 'ping':  return json_({ ok: true, data: 'pong' });
      case 'lists': return json_({ ok: true, data: {
        Accounts: readTab_('Accounts'), Funds: readTab_('Funds'),
        Categories: readTab_('Categories'), People: readTab_('People') } });
      case 'transactions': return json_({ ok: true, data: readTab_('Transactions') });
      case 'drafts': return json_({ ok: true, data: readTab_('Drafts') });
      case 'planned': return json_({ ok: true, data: readTab_('Planned') });
      default: throw new Error('Unknown action');
    }
  } catch (err) {
    return json_({ ok: false, error: err.message });
  }
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  try {
    const req = JSON.parse(e.postData.contents);
    checkKey_(req.key);
    // Reading a receipt takes a few seconds and writes no rows, so it runs without the lock.
    if (req.action === 'scanReceipt') return json_({ ok: true, data: scanReceipt_(req.data) });
    lock.waitLock(10000);
    switch (req.action) {
      // A TymeBank SMS sent by the iPhone Shortcut. It becomes a draft; nothing touches the balances.
      // The Shortcut may send the text as "text" at the top level (simplest to set up) or inside "data".
      case 'smsDraft': {
        const text = String(req.text || (req.data && req.data.text) || '').trim();
        if (!text) throw new Error('No SMS text given');
        // Every money SMS ends with the balance. SMS without one (OTPs, news from the bank) are not saved.
        if (!/\bBal\b|available balance/i.test(text)) return json_({ ok: true, data: { ignored: true } });
        const sh = sheet_('Drafts');
        const headers = headers_(sh, TABS.Drafts.headers);
        // The same SMS sent twice (the automation ran twice) is saved only once.
        const same = readTab_('Drafts').find(r => { try { const x = JSON.parse(r.data); return x.sms && x.sms.text === text; } catch (e) { return false; } });
        if (same) return json_({ ok: true, data: { id: same.id, duplicate: true } });
        // The last bank balance seen, to work out amounts the SMS doesn't give ("You bought … bundle").
        const props = PropertiesService.getScriptProperties();
        const prev = props.getProperty('SMS_LAST_BAL');
        const draft = smsDraft_(text, new Date(), prev === null || prev === '' ? null : Number(prev));
        if (draft.sms.bal !== null) props.setProperty('SMS_LAST_BAL', String(draft.sms.bal));
        const row = { id: Utilities.getUuid(), updated_at: new Date().toISOString(), data: JSON.stringify(draft) };
        appendRows_(sh, headers, [row]);
        return json_({ ok: true, data: { id: row.id } });
      }
      case 'addTransaction': {
        const sh = sheet_('Transactions');
        const headers = headers_(sh, TABS.Transactions.headers);
        const t = Object.assign({}, req.data, {
          id: Utilities.getUuid(), created_at: new Date().toISOString() });
        sh.appendRow(headers.map(h => t[h] === undefined ? '' : t[h]));
        return json_({ ok: true, data: { id: t.id } });
      }
      case 'deleteTransaction': {
        const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Transactions');
        const ids = sh.getRange(1, 1, sh.getLastRow(), 1).getValues();
        for (let i = ids.length - 1; i >= 1; i--) {
          if (ids[i][0] === req.data.id) { sh.deleteRow(i + 1); return json_({ ok: true, data: { id: req.data.id } }); }
        }
        throw new Error('Entry not found');
      }
      // A payment with one or more parts: one row per part, all with the same group_id.
      // When editing, the old rows are removed only after the new ones are written.
      case 'savePayment': {
        const d = req.data;
        if (!d.rows || !d.rows.length) throw new Error('No parts to save');
        const sh = sheet_('Transactions');
        const headers = headers_(sh, TABS.Transactions.headers);
        const group = d.group_id || Utilities.getUuid();
        const now = new Date().toISOString();
        const rows = d.rows.map(r => Object.assign({}, r, { id: Utilities.getUuid(), group_id: group, created_at: now }));
        appendRows_(sh, headers, rows);
        const keep = new Set(rows.map(r => r.id));
        const replaceIds = new Set(d.replace_ids || []);
        deleteRowsWhere_(sh, r => !keep.has(r.id) &&
          ((d.group_id && r.group_id === d.group_id) || replaceIds.has(r.id)));
        if (d.draft_id) deleteRowsWhere_(sheet_('Drafts'), r => r.id === d.draft_id);
        return json_({ ok: true, data: { group_id: group, ids: rows.map(r => r.id), created_at: now } });
      }
      case 'deletePayment': {
        const g = req.data.group_id;
        if (!g) throw new Error('No payment given');
        const n = deleteRowsWhere_(sheet_('Transactions'), r => r.group_id === g);
        if (!n) throw new Error('Payment not found');
        return json_({ ok: true, data: { group_id: g, deleted: n } });
      }
      case 'saveDraft': {
        const sh = sheet_('Drafts');
        const headers = headers_(sh, TABS.Drafts.headers);
        const id = req.data.id || Utilities.getUuid();
        const row = { id, updated_at: new Date().toISOString(), data: req.data.data };
        deleteRowsWhere_(sh, r => r.id === id);
        appendRows_(sh, headers, [row]);
        return json_({ ok: true, data: row });
      }
      case 'deleteDraft': {
        // A deleted draft's receipt goes to the Drive bin (it can be restored there for 30 days).
        readTab_('Drafts').filter(r => r.id === req.data.id).forEach(r => {
          try { const x = JSON.parse(r.data); if (x.receipt && x.receipt.file_id) DriveApp.getFileById(x.receipt.file_id).setTrashed(true); } catch (err) {}
        });
        deleteRowsWhere_(sheet_('Drafts'), r => r.id === req.data.id);
        return json_({ ok: true, data: { id: req.data.id } });
      }
      // A planned item, new or edited (same id = replaced).
      case 'savePlanned': {
        const sh = sheet_('Planned');
        const headers = headers_(sh, TABS.Planned.headers);
        const id = req.data.id || Utilities.getUuid();
        const row = Object.assign({}, req.data, { id, updated_at: new Date().toISOString() });
        deleteRowsWhere_(sh, r => r.id === id);
        appendRows_(sh, headers, [row]);
        return json_({ ok: true, data: Object.assign({ columns: headers }, row) });
      }
      case 'deletePlanned': {
        deleteRowsWhere_(sheet_('Planned'), r => r.id === req.data.id);
        return json_({ ok: true, data: { id: req.data.id } });
      }
      // Links a scanned receipt to entries: sets receipt_url on those rows, renames the Drive file
      // ("2026-11-20 R1486.50 Build It.pdf") and saves the item lines in the Receipt items tab.
      case 'attachReceipt': {
        const d = req.data;
        // A receipt not saved yet comes with its file; it is saved now, already with its final name.
        if (d.b64) {
          const file = saveReceiptFile_(d.b64, d.mime, d.name);
          d.file_id = file.getId(); d.url = file.getUrl(); d.name = '';
        }
        if (!d.url) throw new Error('No receipt given');
        const sh = sheet_('Transactions');
        const headers = headers_(sh, TABS.Transactions.headers);
        const idCol = headers.indexOf('id'), urlCol = headers.indexOf('receipt_url');
        const ids = new Set(d.ids || []);
        const data = sh.getDataRange().getValues();
        let n = 0;
        for (let i = 1; i < data.length; i++) {
          if (ids.has(data[i][idCol])) { sh.getRange(i + 1, urlCol + 1).setValue(d.url); n++; }
        }
        if (d.file_id && d.name) { try { DriveApp.getFileById(d.file_id).setName(d.name); } catch (err) {} }
        if (d.file_id && d.items && d.items.length) {
          const ish = sheet_('Receipt items');
          const ih = headers_(ish, TABS['Receipt items'].headers);
          deleteRowsWhere_(ish, r => r.receipt_id === d.file_id);
          const now = new Date().toISOString();
          appendRows_(ish, ih, d.items.map(it => ({ receipt_id: d.file_id, receipt_url: d.url, date: d.date || '',
            shop: d.shop || '', item: it.name || '', qty: it.qty || '', amount: it.amount || 0, part: it.part || '',
            entry_id: (d.ids || [])[0] || '', group_id: d.group_id || '', created_at: now })));
        }
        return json_({ ok: true, data: { updated: n, url: d.url, file_id: d.file_id || '' } });
      }
      // A new person from the app. The id is made from the name and never changes;
      // the name can be edited in the sheet later.
      case 'addPerson': {
        const name = String(req.data.name || '').trim();
        if (!name) throw new Error('No name given');
        const sh = sheet_('People');
        const headers = headers_(sh, TABS.People.headers);
        const people = readTab_('People');
        const squash = s => String(s).toLowerCase().replace(/[^a-z0-9]/g, '');
        const same = people.find(p => squash(p.name) === squash(name));
        if (same) throw new Error(same.name + ' is already in the list');
        const base = squash(name) || 'person';
        let id = base, n = 2;
        while (people.some(p => String(p.id) === id)) id = base + n++;
        const row = { id, name, active: true, note: String(req.data.note || '').trim() };
        appendRows_(sh, headers, [row]);
        return json_({ ok: true, data: row });
      }
      default: throw new Error('Unknown action');
    }
  } catch (err) {
    return json_({ ok: false, error: err.message });
  } finally {
    try { lock.releaseLock(); } catch (e) {}
  }
}

// ---------- TymeBank SMS ----------
// "GoTyme(*TymeBank). R432.76 purchase at Shoprite Orange Farm SB047541 ZA from Acc......5262. Bal R5937.49, 22Nov 14:33"
// "GoTyme(*TymeBank). R10000.00 payment received for INV#008-REGENESYS FOUNDATION to Acc......5262. Bal R11155.90, 07Sep 18:21"
// "GoTyme(*TymeBank). R1090.00 cash voucher sent voucher to 0847875809 from Acc......5262. Bal R10723.90; 09Sep 16:15"
// Payments made in the GoTyme app (no date: the time the SMS came is used):
// "GoTyme Bank. You paid R300.00 to J. PHALATSE. Your available balance is R5577.99"
// "GoTyme Bank formerly TymeBank. You bought Monthly WhatsApp 1.2GB and Voice Bundle from MTN, for 0787312560. Your available balance is 4255.12"
//   (no amount: it is worked out from the last balance, and the app asks to check it)
// "GoTyme Bank formerly TymeBank. R1,000 was withdrawn from your account via Pick n Pay. Bal R4,241.51."
// Anything not understood still becomes a draft, with the whole SMS as the note.
const MONTHS_ = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };

function parseSms_(text, now) {
  const t = String(text).replace(/\s+/g, ' ').trim();
  const rand = s => Number(String(s).replace(/,/g, ''));
  const out = { total: 0, mode: 'out', note: '', bal: null, date: '', time: '', ok: false };
  const bal = t.match(/(?:\bBal\.?|available balance is)\s*R?\s?(-?[\d,]+(?:\.\d{1,2})?)/i);
  if (bal) out.bal = rand(bal[1]);
  // Date at the end: "22Nov 14:33" (no year: this year, or last year if that would be in the future).
  const dm = t.match(/(\d{1,2})\s?([A-Za-z]{3})[a-z]*\.?\s+(\d{1,2}):(\d{2})(?!.*\d{1,2}\s?[A-Za-z]{3}\s+\d{1,2}:\d{2})/);
  const pad = n => (n < 10 ? '0' : '') + n;
  if (dm && MONTHS_[dm[2].toLowerCase()]) {
    const m = MONTHS_[dm[2].toLowerCase()], d = Number(dm[1]);
    let y = now.getFullYear();
    if (new Date(y, m - 1, d) - now > 2 * 864e5) y--;
    out.date = y + '-' + pad(m) + '-' + pad(d);
    out.time = pad(Number(dm[3])) + ':' + dm[4];
  }
  // "R432.76 <what> from Acc…" (money out) or "R10000.00 <what> to Acc…" (money in).
  const main = t.match(/R\s?([\d,]+(?:\.\d{1,2})?)\s+(.*?)\s+(from|to)\s+Acc\b/i);
  let m;
  if (!main) {
    const clean = s => s.trim().replace(/[.,]+$/, '');
    if ((m = t.match(/You paid R\s?([\d,]+(?:\.\d{1,2})?) to (.+?)\.\s+Your available balance/i))) {
      out.total = rand(m[1]); out.note = clean(m[2]);
    } else if ((m = t.match(/You (?:have )?received R\s?([\d,]+(?:\.\d{1,2})?) from (.+?)\.\s+Your available balance/i))) {
      out.total = rand(m[1]); out.mode = 'in'; out.note = clean(m[2]);
    } else if ((m = t.match(/R\s?([\d,]+(?:\.\d{1,2})?) was withdrawn from your account (?:via|at) (.+?)\.\s+Bal\b/i))) {
      // "R1,000 was withdrawn from your account via Pick n Pay. Bal R4,241.51."
      out.total = rand(m[1]); out.note = 'Cash withdrawal at ' + clean(m[2]);
    } else if ((m = t.match(/You bought (.+?) from (.+?), for (\S+?)\.?\s+Your available balance/i))) {
      out.note = clean(m[1]) + ' (' + clean(m[2]) + ', ' + clean(m[3]) + ')';
      out.noAmount = true;
    } else if ((m = t.match(/R\s?([\d,]+(?:\.\d{1,2})?)/)) && m.index < t.search(/available balance|\bBal\b/i)) {
      // Another kind: the first amount, the SMS as the note.
      out.total = rand(m[1]); out.note = t; out.mode = /\breceived\b|\bdeposit/i.test(t) ? 'in' : 'out';
      return out;
    } else { out.note = t; return out; }
    out.ok = out.total > 0 || !!out.noAmount;
    return out;
  }
  out.total = rand(main[1]);
  let what = main[2];
  out.mode = /^to$/i.test(main[3]) || /\breceived\b/i.test(what) ? 'in' : 'out';
  if ((m = what.match(/^purchase at (.+)$/i))) {
    // Drop the shop code and country at the end ("SB047541 ZA").
    out.note = m[1].replace(/\s+\S*\d\S*\s+[A-Z]{2}$/, '').replace(/\s+ZA$/, '').trim();
  } else if ((m = what.match(/^payment received (?:for|from) (.+)$/i))) {
    out.note = m[1].trim();
  } else if ((m = what.match(/^cash voucher sent (?:voucher )?to (.+)$/i))) {
    out.note = 'Cash voucher to ' + m[1].trim();
  } else {
    out.note = what.charAt(0).toUpperCase() + what.slice(1);
  }
  out.ok = out.total > 0;
  return out;
}

// The draft in the same shape as the app's split screen ("Save as draft").
function smsDraft_(text, now, prevBal) {
  const p = parseSms_(text, now);
  const tz = Session.getScriptTimeZone();
  const date = p.date || Utilities.formatDate(now, tz, 'yyyy-MM-dd');
  if (!p.time) p.time = Utilities.formatDate(now, tz, 'HH:mm');
  // No amount in the SMS: the drop in the balance since the last SMS (only money out).
  let fromBal = null;
  if (!p.total && p.noAmount && p.bal !== null && prevBal !== null && !isNaN(prevBal)) {
    const drop = Math.round((prevBal - p.bal) * 100) / 100;
    if (drop > 0) { p.total = drop; fromBal = prevBal; }
  }
  const amount = p.total ? String(p.total) : '';
  return {
    mode: p.mode, total: amount, date, account: 'tyme', paid_to: '', note: p.note, fee: '', fee_part: 0,
    parts: [{ type: p.mode === 'in' ? 'income' : 'expense', amount, pocket: '', fund: '', category: '', person: '',
      advance: '', note: '', from: '' }],
    receipt: null,
    sms: { text: String(text), bal: p.bal, time: p.time, ok: p.ok, at: now.toISOString(), from_bal: fromBal },
  };
}

// ---------- Receipts ----------
// The app sends a scanned PDF or a photo. It is saved in the "Receipts" folder (next to this sheet)
// and read by OpenAI. Needs the script property OPENAI_API_KEY (Project Settings > Script Properties).
// OPENAI_MODEL can be set there too, to change the model without changing this code.

function receiptsFolder_() {
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty('RECEIPTS_FOLDER_ID');
  if (id) { try { return DriveApp.getFolderById(id); } catch (e) {} }
  const parents = DriveApp.getFileById(SpreadsheetApp.getActiveSpreadsheet().getId()).getParents();
  const parent = parents.hasNext() ? parents.next() : DriveApp.getRootFolder();
  const found = parent.getFoldersByName('Receipts');
  const folder = found.hasNext() ? found.next() : parent.createFolder('Receipts');
  props.setProperty('RECEIPTS_FOLDER_ID', folder.getId());
  return folder;
}

const receiptExt_ = mime => mime === 'application/pdf' ? 'pdf' : mime === 'image/png' ? 'png' : 'jpg';

// Saves the file in the Receipts folder. The app calls this only when an entry (or draft) is saved,
// so receipts that were scanned but not used never reach Drive.
function saveReceiptFile_(b64, mime, name) {
  mime = mime || 'application/pdf';
  const ext = receiptExt_(mime);
  const stamp = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd HHmmss');
  const base = String(name || 'Receipt ' + stamp).replace(/\.(pdf|jpe?g|png)$/i, '');
  return receiptsFolder_().createFile(Utilities.newBlob(Utilities.base64Decode(b64), mime, base + '.' + ext));
}

// Reads the receipt. With save: false (the app from 0.9.3) nothing is stored in Drive yet.
function scanReceipt_(d) {
  if (!d || !d.b64) throw new Error('No file received');
  const mime = d.mime || 'application/pdf';
  const out = { ext: receiptExt_(mime) };
  if (d.save !== false) {
    const file = saveReceiptFile_(d.b64, mime, 'Scan ' + Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd HHmmss'));
    Object.assign(out, { file_id: file.getId(), url: file.getUrl(), name: file.getName() });
  }
  try { Object.assign(out, readReceipt_(d.b64, mime, 'receipt.' + out.ext)); }
  catch (err) { out.read_error = err.message; }
  return out;
}

const RECEIPT_PROMPT = 'This is a shop receipt or invoice, usually from South Africa. Read it and return: ' +
  'shop: the store name, short, with the branch if printed (e.g. "Build It Soweto"); ' +
  'date: the purchase date as YYYY-MM-DD (printed dates are usually day/month/year), or "" if none; ' +
  'total: the final amount paid including VAT, after discounts (not the cash tendered or change); ' +
  'currency: ISO code, usually ZAR; ' +
  'items: every product line, in order, with a short readable name, the quantity (1 if not printed) and the line amount as printed. ' +
  'Discount lines are items with a negative amount. Leave out subtotal, VAT, tendered and change lines. ' +
  'If something cannot be read, use "" or 0.';

const RECEIPT_SCHEMA = {
  type: 'object', additionalProperties: false, required: ['shop', 'date', 'total', 'currency', 'items'],
  properties: {
    shop: { type: 'string' }, date: { type: 'string' }, total: { type: 'number' }, currency: { type: 'string' },
    items: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['name', 'qty', 'amount'],
      properties: { name: { type: 'string' }, qty: { type: 'number' }, amount: { type: 'number' } } } },
  },
};

function readReceipt_(b64, mime, filename) {
  const props = PropertiesService.getScriptProperties();
  const key = props.getProperty('OPENAI_API_KEY');
  if (!key) throw new Error('No OpenAI key yet. Add OPENAI_API_KEY in the Apps Script settings.');
  const model = props.getProperty('OPENAI_MODEL') || 'gpt-5-mini';
  const file = mime === 'application/pdf'
    ? { type: 'input_file', filename, file_data: 'data:application/pdf;base64,' + b64 }
    : { type: 'input_image', image_url: 'data:' + mime + ';base64,' + b64 };
  const body = {
    model,
    input: [{ role: 'user', content: [file, { type: 'input_text', text: RECEIPT_PROMPT }] }],
    text: { format: { type: 'json_schema', name: 'receipt', strict: true, schema: RECEIPT_SCHEMA } },
  };
  if (/^(gpt-5|o\d)/.test(model)) body.reasoning = { effort: 'low' };
  const res = UrlFetchApp.fetch('https://api.openai.com/v1/responses', {
    method: 'post', contentType: 'application/json', headers: { Authorization: 'Bearer ' + key },
    payload: JSON.stringify(body), muteHttpExceptions: true });
  let j = {};
  try { j = JSON.parse(res.getContentText()); } catch (e) {}
  if (res.getResponseCode() !== 200) throw new Error('OpenAI: ' + ((j.error && j.error.message) || 'error ' + res.getResponseCode()));
  let text = j.output_text || '';
  if (!text) (j.output || []).forEach(o => (o.content || []).forEach(c => { if (c.type === 'output_text') text += c.text; }));
  if (!text) throw new Error('OpenAI gave no answer');
  const r = JSON.parse(text);
  return { shop: r.shop || '', date: /^\d{4}-\d{2}-\d{2}$/.test(r.date) ? r.date : '', total: Number(r.total) || 0,
    currency: r.currency || 'ZAR', items: (r.items || []).map(it => ({ name: it.name || '', qty: Number(it.qty) || 1, amount: Number(it.amount) || 0 })) };
}

/** Run once from the editor after pasting: it asks for Drive access and checks the OpenAI key. */
function checkReceipts() {
  console.log('Receipts folder: ' + receiptsFolder_().getUrl());
  const key = PropertiesService.getScriptProperties().getProperty('OPENAI_API_KEY');
  if (!key) { console.log('No OPENAI_API_KEY yet: Project Settings > Script Properties > Add script property.'); return; }
  const res = UrlFetchApp.fetch('https://api.openai.com/v1/models', { headers: { Authorization: 'Bearer ' + key }, muteHttpExceptions: true });
  console.log(res.getResponseCode() === 200 ? 'OpenAI key works.' : 'OpenAI key problem: ' + res.getContentText().slice(0, 300));
}
