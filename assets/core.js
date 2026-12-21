/* ============================================================
   TESORO v2 · core — parsing, classification, storage, model
   ============================================================ */
(function () {
  'use strict';
  const T = (window.Tesoro = window.Tesoro || {});

  /* ---------------- formatting + small helpers ---------------- */
  const NF = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 });
  T.inr = (n) => (n < 0 ? '−' : '') + '₹' + NF.format(Math.abs(Math.round(n)));
  T.inrC = (n) => {
    const a = Math.abs(n), s = n < 0 ? '−' : '';
    if (a >= 1e7) return s + '₹' + (a / 1e7).toFixed(2) + 'Cr';
    if (a >= 1e5) return s + '₹' + (a / 1e5).toFixed(2) + 'L';
    if (a >= 10000) return s + '₹' + Math.round(a / 1000) + 'k';
    if (a >= 1000) return s + '₹' + (a / 1000).toFixed(1) + 'k';
    return s + '₹' + Math.round(a);
  };
  T.num = (n) => NF.format(Math.round(n));
  T.pct = (n, d = 0) => (n * 100).toFixed(d) + '%';
  T.MON = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
  T.MONF = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const pad2 = (n) => String(n).padStart(2, '0');
  T.pad2 = pad2;
  T.ym = (y, mi) => y + '-' + pad2(mi + 1);
  T.dimOf = (y, mi) => new Date(y, mi + 1, 0).getDate();
  T.esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  T.avg = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);
  T.std = (a) => { if (a.length < 2) return 0; const m = T.avg(a); return Math.sqrt(T.avg(a.map((v) => (v - m) ** 2))); };
  T.clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  T.isoOfDate = (d) => d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  T.parseISODate = (s) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(s || ''));
    return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null;
  };
  T.addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
  T.dayDiff = (a, b) => Math.round((new Date(a.getFullYear(), a.getMonth(), a.getDate()) - new Date(b.getFullYear(), b.getMonth(), b.getDate())) / 86400000);
  T.median = (a) => {
    const v = a.filter((x) => isFinite(x)).slice().sort((x, y) => x - y);
    if (!v.length) return 0;
    const m = Math.floor(v.length / 2);
    return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
  };
  T.mode = (a) => {
    const c = {}; let best = null, bn = -1;
    for (const x of a) { c[x] = (c[x] || 0) + 1; if (c[x] > bn) { bn = c[x]; best = x; } }
    return best;
  };

  /* ---------------- colours ---------------- */
  const SLUG = {
    'Bills & Fees': 'bills', 'Bills & misc': 'bills',
    'Phone & Net': 'utilities', 'Utilities': 'utilities',
    'Savings': 'savings', 'Investments': 'investments',
    'Income': 'income', 'Loan': 'loan', 'Refundable': 'refundable',
    'Parked': 'savings', 'Owed': 'owed', 'Unspent': 'unspent', 'Drawdown': 'drawdown'
  };
  const KNOWN_SLUGS = new Set(['bills', 'utilities', 'savings', 'investments', 'income', 'loan', 'refundable', 'owed', 'unspent', 'drawdown', 'dining', 'groceries', 'rent', 'housing', 'health', 'vehicle', 'fitness', 'insurance', 'people', 'petrol', 'shopping', 'entertainment', 'transit', 'gifts', 'other']);
  const PALETTE = ['#D08B5B', '#7C9A92', '#B48EAD', '#D9A441', '#5B8DEF', '#E06C75'];
  T.slug = (s) => SLUG[s] || String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
  T.catVar = function (s) {
    const slug = T.slug(s);
    if (KNOWN_SLUGS.has(slug)) return 'var(--c-' + slug + ')';
    let h = 0; for (let i = 0; i < slug.length; i++) h = (h * 31 + slug.charCodeAt(i)) >>> 0;
    return PALETTE[h % PALETTE.length];
  };
  T.grpVar = (g) => 'var(--g-' + String(g).toLowerCase() + ')';

  /* ---------------- overlay: decoding "Bills & Fees" ---------------- */
  const RULES = [
    ['Insurance', /insurance|policy/i],
    ['Housing', /rent|house advance|agreement|deposit/i],
    ['Health', /medical|physio|doc fee|doctor|medic|allergy|drip|nausea|hospital|pharmacy|dentist|mindcare|therap|clinic|dressing|feet/i],
    ['Fitness', /gym|fitness/i],
    ['Utilities', /recharge|wifi|internet|electricity|\bvi\b|airtel|jio|broadband/i],
    ['Vehicle', /mechanic|bike service|\bcar\b|oil chn|chain|tyre|puncture/i],
    ['People', /kadam/i]
  ];
  T.decodeBills = function (t) {
    const s = (t.title || '') + ' ' + (t.note || '');
    for (const [name, re] of RULES) if (re.test(s)) return name;
    return 'Bills & misc';
  };
  T.displayCat = (t, decoded) => (t.cat === 'Bills & Fees' ? (decoded ? T.decodeBills(t) : 'Bills & Fees') : t.cat);
  T.isDecodedCat = (name, decoded) => decoded && ['Housing', 'Health', 'Fitness', 'Utilities', 'Vehicle', 'People', 'Bills & misc', 'Insurance'].includes(name) && name !== 'Insurance';

  const GRP = {
    Rent: 'Essentials', Housing: 'Essentials', Groceries: 'Essentials', Utilities: 'Essentials', Insurance: 'Essentials',
    Health: 'Essentials', Vehicle: 'Essentials', Petrol: 'Essentials', Transit: 'Essentials', Fitness: 'Essentials',
    'Bills & misc': 'Essentials', 'Bills & Fees': 'Essentials',
    Dining: 'Lifestyle', Shopping: 'Lifestyle', Entertainment: 'Lifestyle', Gifts: 'Lifestyle', Other: 'Lifestyle', People: 'Lifestyle'
  };
  T.groupOf = (cat) => GRP[cat] || 'Lifestyle';

  /* ---------------- labels ---------------- */
  const firstLine = (s) => { const l = String(s || '').split(/\r?\n/)[0].trim(); return l; };
  T.primary = (t) => t.title || firstLine(t.note) || 'Untitled';
  T.secondary = (t) => {
    if (!t.note) return '';
    const n = t.note.replace(/\s*\n\s*/g, ' · ').trim();
    if (t.title) return n;
    const rest = t.note.split(/\r?\n/).slice(1).join(' · ').trim();
    return rest;
  };
  T.titleLabel = (t) => {
    const s = T.primary(t);
    return s.length > 26 ? s.slice(0, 24).trim() + '…' : s;
  };

  /* ---------------- hashing ---------------- */
  T.hash = function (s) {
    let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
    for (let i = 0; i < s.length; i++) { const ch = s.charCodeAt(i); h1 = Math.imul(h1 ^ ch, 2654435761); h2 = Math.imul(h2 ^ ch, 1597334677); }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return (h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0');
  };

  /* ---------------- CSV ---------------- */
  T.parseCSV = function (text) {
    if (text.charCodeAt(0) === 0xFEFF) text = text.slice(1);
    const rows = []; let row = [], field = '', inQ = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (inQ) {
        if (ch === '"') { if (text[i + 1] === '"') { field += '"'; i++; } else inQ = false; }
        else field += ch;
      } else if (ch === '"') inQ = true;
      else if (ch === ',') { row.push(field); field = ''; }
      else if (ch === '\n' || ch === '\r') {
        if (ch === '\r' && text[i + 1] === '\n') i++;
        row.push(field); field = '';
        if (row.length > 1 || row[0] !== '') rows.push(row);
        row = [];
      } else field += ch;
    }
    if (field !== '' || row.length) { row.push(field); if (row.length > 1 || row[0] !== '') rows.push(row); }
    if (!rows.length) return [];
    const header = rows.shift().map((h) => h.trim().toLowerCase());
    return rows.map((r) => { const o = {}; header.forEach((h, i) => (o[h] = (r[i] == null ? '' : r[i]).trim())); return o; });
  };

  const REQ = ['account', 'amount', 'date', 'income', 'category name', 'title', 'note'];

  function parseDate(s) {
    const m = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?/.exec(String(s || '').trim());
    if (m) return new Date(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0));
    const d = new Date(s); return isNaN(d) ? null : d;
  }

  T.classify = function (cat, incomeFlag) {
    if (cat === 'Balance Correction') return 'transfer';
    if (incomeFlag && cat === 'Income') return 'income';
    if (cat === 'Investments') return 'invested';
    if (cat === 'Savings') return 'parked';
    if (cat === 'Loan' || cat === 'Refundable') return 'owed';
    if (incomeFlag) return 'income';
    return 'spend';
  };

  T.csvToTx = function (text) {
    const objs = T.parseCSV(text);
    if (!objs.length) throw new Error('The file is empty.');
    const cols = Object.keys(objs[0]);
    const missing = REQ.filter((c) => !cols.includes(c));
    if (missing.length) throw new Error('Not a Cashew export — missing column' + (missing.length > 1 ? 's' : '') + ': ' + missing.join(', '));
    const out = [];
    for (const o of objs) {
      const d = parseDate(o.date); if (!d) continue;
      const amount = parseFloat(String(o.amount).replace(/,/g, ''));
      if (!isFinite(amount)) continue;
      const cat = (o['category name'] || 'Other').trim() || 'Other';
      const incomeFlag = /^true$/i.test(String(o.income).trim());
      const kind = T.classify(cat, incomeFlag);
      const title = (o.title || '').trim();
      const note = (o.note || '').replace(/\r\n/g, '\n').trim();
      const account = (o.account || '').trim();
      const rawDate = (o.date || '').trim();
      const y = d.getFullYear(), mi = d.getMonth(), day = d.getDate();
      out.push({
        id: T.hash([rawDate, amount.toFixed(2), title, note, cat, account].join('|')),
        ts: d.getTime(), date: y + '-' + pad2(mi + 1) + '-' + pad2(day), month: T.ym(y, mi),
        y, mi, d: day, dow: (d.getDay() + 6) % 7, hour: d.getHours(),
        title, note, cat, account, amount, income: incomeFlag, kind
      });
    }
    return out;
  };

  /* companion bank reconciliation ledger (bank-reconciliation-*.csv) */
  const LEDGER_REQ = ['bank_ref', 'bank', 'date', 'amount', 'flag', 'outcome'];
  T.csvToLedger = function (text) {
    const objs = T.parseCSV(text);
    if (!objs.length) throw new Error('The ledger file is empty.');
    const cols = Object.keys(objs[0]);
    const missing = LEDGER_REQ.filter((c) => !cols.includes(c));
    if (missing.length) throw new Error('Not a bank reconciliation ledger — missing column' + (missing.length > 1 ? 's' : '') + ': ' + missing.join(', '));
    const out = [];
    for (const o of objs) {
      const amount = parseFloat(String(o.amount).replace(/,/g, ''));
      if (!isFinite(amount)) continue;
      const bal = parseFloat(String(o.balance || '').replace(/,/g, ''));
      const date = (o.date || '').slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
      out.push({
        bank_ref: o.bank_ref || '', bank: o.bank || '', date, amount, balance: isFinite(bal) ? bal : null,
        flag: o.flag || '', outcome: o.outcome || '', cashew_refs: o.cashew_refs || '', credit_refs: o.credit_refs || '',
        paired_ref: o.paired_ref || '', added_ref: o.added_ref || '', review: o.review || '', narration: o.narration || ''
      });
    }
    if (!out.length) throw new Error('No usable bank rows in this ledger.');
    return out;
  };

  T.datasetStats = function (tx) {
    let min = null, max = null, income = 0, spend = 0, invested = 0, parked = 0, owed = 0;
    for (const t of tx) {
      if (t.kind === 'transfer') continue;
      if (!min || t.month < min) min = t.month;
      if (!max || t.month > max) max = t.month;
      if (t.kind === 'income') income += t.amount;
      else if (t.kind === 'spend') spend += -t.amount;
      else if (t.kind === 'invested') invested += -t.amount;
      else if (t.kind === 'parked') parked += -t.amount;
      else if (t.kind === 'owed') owed += -t.amount;
    }
    return { rows: tx.length, min, max, income, spend, invested, parked, owed };
  };

  /* ---------------- storage (IndexedDB, localStorage fallback) ---------------- */
  const store = T.store = (function () {
    let dbp = null, useLS = false;
    function open() {
      if (dbp) return dbp;
      dbp = new Promise((res, rej) => {
        try {
          if (!('indexedDB' in window)) return rej(new Error('no idb'));
          const rq = indexedDB.open('tesoro-v2', 1);
          rq.onupgradeneeded = () => { if (!rq.result.objectStoreNames.contains('kv')) rq.result.createObjectStore('kv'); };
          rq.onsuccess = () => res(rq.result);
          rq.onerror = () => rej(rq.error || new Error('idb error'));
          rq.onblocked = () => rej(new Error('idb blocked'));
          setTimeout(() => rej(new Error('idb timeout')), 2000);
        } catch (e) { rej(e); }
      });
      return dbp;
    }
    function lsGet(k) { try { const v = localStorage.getItem('tesoro2:' + k); return v ? JSON.parse(v) : undefined; } catch (e) { return undefined; } }
    function lsSet(k, v) { try { localStorage.setItem('tesoro2:' + k, JSON.stringify(v)); return true; } catch (e) { return false; } }
    async function get(k) {
      if (useLS) return lsGet(k);
      try {
        const db = await open();
        return await new Promise((res, rej) => {
          const tx = db.transaction('kv', 'readonly');
          const rq = tx.objectStore('kv').get(k);
          rq.onsuccess = () => res(rq.result);
          rq.onerror = () => rej(rq.error);
        });
      } catch (e) { useLS = true; return lsGet(k); }
    }
    async function set(k, v) {
      if (!useLS) {
        try {
          const db = await open();
          await new Promise((res, rej) => {
            const tx = db.transaction('kv', 'readwrite');
            tx.objectStore('kv').put(v, k);
            tx.oncomplete = () => res();
            tx.onerror = () => rej(tx.error);
            tx.onabort = () => rej(tx.error);
          });
          return true;
        } catch (e) { useLS = true; }
      }
      return lsSet(k, v);
    }
    return { get, set };
  })();

  /* ---------------- recurring key ---------------- */
  T.recKey = function (t) {
    if (t.kind === 'parked') return 'parked:' + (T.titleLabel(t) || 'Savings').toLowerCase();
    if (t.kind === 'spend' && t.cat === 'Rent') return 'spend:rent';
    if (t.kind === 'spend' && /^recharge/i.test(T.titleLabel(t) || '')) return 'spend:recharge';
    return t.kind + ':' + (T.titleLabel(t) || '').toLowerCase();
  };

  /* ---------------- model ---------------- */
  T.buildModel = function (tx, decoded) {
    let min = null, max = null;
    for (const t of tx) {
      if (t.kind === 'transfer') continue;
      if (!min || t.month < min) min = t.month;
      if (!max || t.month > max) max = t.month;
    }
    const months = [];
    if (min) {
      let y = +min.slice(0, 4), mi = +min.slice(5, 7) - 1;
      for (let g = 0; g < 600; g++) {
        const key = T.ym(y, mi);
        months.push({ key, y, mi, label: T.MON[mi] + ' ' + y, short: T.MON[mi], hasData: false, count: 0 });
        if (key === max) break;
        mi++; if (mi > 11) { mi = 0; y++; }
      }
    }

    const byMonth = {};
    for (const mo of months) {
      const dim = T.dimOf(mo.y, mo.mi);
      byMonth[mo.key] = Object.assign({}, mo, {
        dim, avgDay: 0, spendN: 0,
        income: 0, spend: 0, parked: 0, invested: 0, owed: 0, unspent: 0, count: 0,
        cats: {}, titles: {}, txs: [], daily: new Array(dim).fill(0), hours: new Array(24).fill(0), lastDay: 0, hasData: false
      });
    }

    for (const t of tx) {
      if (t.kind === 'transfer') continue;
      const b = byMonth[t.month]; if (!b) continue;
      b.count++; b.txs.push(t);
      if (t.d > b.lastDay) b.lastDay = t.d;
      if (t.kind === 'income') b.income += t.amount;
      else if (t.kind === 'spend') {
        const cat = T.displayCat(t, decoded); const v = -t.amount;
        b.spend += v; b.cats[cat] = (b.cats[cat] || 0) + v;
        const lb = T.titleLabel(t); const tk = cat + '|' + lb;
        const ti = b.titles[tk] || (b.titles[tk] = { cat, name: lb, value: 0, n: 0 });
        ti.value += v; ti.n++;
        b.daily[t.d - 1] += v; b.hours[t.hour] += v;
      } else if (t.kind === 'parked') b.parked += -t.amount;
      else if (t.kind === 'invested') b.invested += -t.amount;
      else if (t.kind === 'owed') b.owed += -t.amount;
    }

    for (const mo of months) {
      const b = byMonth[mo.key];
      b.hasData = b.count > 0;
      b.unspent = b.income - b.spend - b.parked - b.invested - b.owed;
      b.kept = b.income - b.spend;
      b.rate = b.income ? b.kept / b.income : 0;
      b.avgDay = b.lastDay ? b.spend / b.lastDay : 0;
      b.spendN = b.txs.filter((t) => t.kind === 'spend').length;
      mo.hasData = b.hasData; mo.count = b.count;
      b.catList = Object.keys(b.cats).map((c) => ({ cat: c, value: b.cats[c] })).sort((a, b2) => b2.value - a.value);
    }

    const model = { tx, months, byMonth, decoded };
    model.keyIndex = {}; months.forEach((m, i) => (model.keyIndex[m.key] = i));
    model.idx = (key) => (key in model.keyIndex ? model.keyIndex[key] : -1);
    model.dataMonths = () => months.filter((m) => m.hasData);

    model.trailing = function (key, n) {
      n = n || 3;
      const i = model.idx(key); if (i < 0) return null;
      let acc = 0, k = 0;
      for (let j = i - 1; j >= 0 && k < n; j--) { const b = byMonth[months[j].key]; if (b.hasData) { acc += b.spend; k++; } }
      return k ? acc / k : null;
    };
    model.prevWithData = function (key) {
      const i = model.idx(key); if (i < 0) return null;
      for (let j = i - 1; j >= 0; j--) { const b = byMonth[months[j].key]; if (b.hasData) return b; }
      return null;
    };
    model.nextWithData = function (key) {
      const i = model.idx(key); if (i < 0) return null;
      for (let j = i + 1; j < months.length; j++) { const b = byMonth[months[j].key]; if (b.hasData) return b; }
      return null;
    };

    /* weekday, day-of-month, hour profiles */
    const dowSum = [0, 0, 0, 0, 0, 0, 0], dowN = [0, 0, 0, 0, 0, 0, 0];
    const domSum = new Array(31).fill(0), domN = new Array(31).fill(0);
    const hourTot = new Array(24).fill(0);
    const dmon = model.dataMonths();
    const lastKey = dmon.length ? dmon[dmon.length - 1].key : null;
    for (const mo of dmon) {
      const b = byMonth[mo.key];
      for (let d = 1; d <= T.dimOf(mo.y, mo.mi); d++) {
        if (mo.key === lastKey && d > b.lastDay) continue;
        const dow = (new Date(mo.y, mo.mi, d).getDay() + 6) % 7;
        const v = b.daily[d - 1] || 0;
        dowSum[dow] += v; dowN[dow]++;
        domSum[d - 1] += v; domN[d - 1]++;
      }
      b.hours.forEach((v, h) => (hourTot[h] += v));
    }
    model.dowAvg = dowSum.map((s, i) => (dowN[i] ? s / dowN[i] : 0));
    model.domAvg = domSum.map((s, i) => (domN[i] ? s / domN[i] : 0));
    model.hourTot = hourTot;

    /* cumulative kept / parked / invested / owed */
    let ck = 0, cp = 0, ci = 0, co = 0;
    model.keptSeries = months.map((mo) => {
      const b = byMonth[mo.key];
      if (b.hasData) { ck += b.kept; cp += b.parked; ci += b.invested; co += b.owed; }
      return { key: mo.key, hasData: b.hasData, kept: ck, parked: cp, invested: ci, owed: co, monthKept: b.hasData ? b.kept : 0 };
    });

    /* all-time totals */
    const tot = { income: 0, spend: 0, parked: 0, invested: 0, owed: 0, unspent: 0 };
    for (const mo of months) {
      const b = byMonth[mo.key]; if (!b.hasData) continue;
      tot.income += b.income; tot.spend += b.spend; tot.parked += b.parked; tot.invested += b.invested; tot.owed += b.owed; tot.unspent += b.unspent;
    }
    model.totals = tot;

    /* owed to you */
    model.owedAll = tx.filter((t) => t.kind === 'owed').sort((a, b) => b.ts - a.ts);
    model.owedTotal = model.owedAll.reduce((s, t) => s - t.amount, 0);
    model.investedAll = tx.filter((t) => t.kind === 'invested').sort((a, b) => b.ts - a.ts);

    /* recurring candidates */
    (function () {
      const g = {};
      for (const t of tx) {
        if (t.kind !== 'spend' && t.kind !== 'parked') continue;
        const key = T.recKey(t);
        if (!key || key === 'parked:' || key === 'spend:') continue;
        const kindWord = t.title || T.primary(t) || 'Savings';
        const name = t.kind === 'parked' ? (kindWord + ' · savings') : (key === 'spend:rent' ? 'Rent' : key === 'spend:recharge' ? 'Recharge' : T.titleLabel(t));
        const cat = T.displayCat(t, decoded);
        const o = g[key] || (g[key] = { key, name, cat, months: new Set(), amts: [], days: [], lastTs: 0 });
        o.months.add(t.month); o.amts.push(-t.amount); o.days.push(t.d); if (t.ts > o.lastTs) o.lastTs = t.ts;
      }
      const out = [];
      for (const k in g) {
        const o = g[k], n = o.months.size; if (n < 4) continue;
        if (k === 'parked:savings') continue;
        const m = T.avg(o.amts), sd = T.std(o.amts), cv = m ? sd / m : 9;
        if (cv < 0.4 || /^spend:(rent|recharge)$/.test(k)) {
          out.push({
            key: k, name: o.name, cat: o.cat, avg: m, months: n, total: o.amts.reduce((a, b) => a + b, 0), cv,
            expectedDay: T.clamp(Math.round(T.median(o.days)), 1, 31), lastTs: o.lastTs, lastDate: T.isoOfDate(new Date(o.lastTs))
          });
        }
      }
      out.sort((a, b) => b.avg - a.avg);
      model.recurringAll = out;
      model.recurring = out.slice(0, 6);
    })();

    /* expected income helpers */
    (function () {
      const incMonths = model.dataMonths().filter((mo) => byMonth[mo.key].income > 0);
      const last = incMonths.slice(-3).map((mo) => byMonth[mo.key].income);
      model.expectedIncome = last.length ? T.median(last) : 0;
      const incTx = tx.filter((t) => t.kind === 'income');
      model.incomeDay = T.mode(incTx.map((t) => t.d)) || 1;
    })();

    /* anomalies within a month */
    const catAmounts = {};
    for (const t of tx) {
      if (t.kind !== 'spend') continue;
      const c = T.displayCat(t, decoded);
      (catAmounts[c] = catAmounts[c] || []).push(-t.amount);
    }
    model.anomalies = function (key) {
      const b = byMonth[key]; if (!b) return [];
      const res = [];
      for (const t of b.txs) {
        if (t.kind !== 'spend') continue;
        const c = T.displayCat(t, decoded); const arr = catAmounts[c];
        if (!arr || arr.length < 8) continue;
        const m = T.avg(arr), sd = T.std(arr), v = -t.amount;
        if (sd > 0 && v > m + 2 * sd && v > 1000) res.push({ t, cat: c, v, z: (v - m) / sd, mean: m });
      }
      return res.sort((a, b2) => b2.z - a.z).slice(0, 3);
    };
    model.topSpends = function (key, n) {
      const b = byMonth[key]; if (!b) return [];
      const out = [];
      for (const t of b.txs) {
        if (t.kind !== 'spend') continue;
        const c = T.displayCat(t, decoded), arr = catAmounts[c] || [];
        const m = T.avg(arr), sd = T.std(arr), v = -t.amount;
        out.push({ t, cat: c, v, mean: m, z: sd > 0 ? (v - m) / sd : 0 });
      }
      return out.sort((a, b2) => b2.v - a.v).slice(0, n || 3);
    };

    /* group totals */
    model.groupsOf = function (b) {
      const g = { Essentials: 0, Lifestyle: 0 };
      for (const c of b.catList) { const grp = T.groupOf(c.cat); g[grp] = (g[grp] || 0) + c.value; }
      return g;
    };

    return model;
  };

  /* ---------------- companion ledger analysis ---------------- */
  T.shareFromReview = function (s) {
    const m = /Unmatched partner share\s+₹?([0-9][0-9,]*(?:\.[0-9]{1,2})?)/i.exec(String(s || ''));
    if (!m) return 0;
    const v = parseFloat(m[1].replace(/,/g, ''));
    return isFinite(v) ? v : 0;
  };

  T.buildBooks = function (ledger) {
    const rows = (ledger || []).map((r, i) => ({
      idx: i, bank_ref: r.bank_ref || '', bank: r.bank || '', date: String(r.date || '').slice(0, 10),
      amount: +r.amount || 0, balance: r.balance == null || r.balance === '' ? null : +r.balance,
      flag: r.flag || '', outcome: r.outcome || r.flag || '', cashew_refs: r.cashew_refs || '', credit_refs: r.credit_refs || '',
      paired_ref: r.paired_ref || '', added_ref: r.added_ref || '', review: r.review || '', narration: r.narration || ''
    })).filter((r) => r.bank_ref && isFinite(r.amount));
    if (!rows.length) return null;

    const accountsBy = {};
    rows.forEach((r) => (accountsBy[r.bank || 'Bank'] = accountsBy[r.bank || 'Bank'] || []).push(r));
    const accounts = Object.keys(accountsBy).map((bank) => {
      const rs = accountsBy[bank].slice().sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.idx - b.idx));
      const first = rs[0], last = rs[rs.length - 1];
      const net = rs.reduce((s, r) => s + r.amount, 0);
      const opening = first.balance != null ? first.balance - first.amount : null;
      return { bank, rows: rs.length, net, opening, closing: last.balance, firstDate: first.date, lastDate: last.date };
    }).sort((a, b) => (a.bank < b.bank ? -1 : 1));

    const outcomes = {};
    rows.forEach((r) => {
      const o = outcomes[r.outcome] || (outcomes[r.outcome] = { outcome: r.outcome, n: 0, sum: 0 });
      o.n++; o.sum += r.amount;
    });
    const outcomeList = Object.keys(outcomes).map((k) => outcomes[k]).sort((a, b) => b.n - a.n || Math.abs(b.sum) - Math.abs(a.sum));

    const directRows = rows.filter((r) => r.flag === 'direct_debit' || r.flag === 'metro_topup');
    const creditRows = rows.filter((r) => r.flag === 'other_credit');
    const directBankAbs = directRows.reduce((s, r) => s + Math.abs(r.amount), 0);
    const missingAddedAbs = directRows.filter((r) => r.outcome === 'missing_own_spend').reduce((s, r) => s + Math.abs(r.amount), 0);
    const matchedOutcomes = (o) => /^exact_/.test(o) || o === 'near_1to1' || o === 'shared_1C_1K' || o === 'shared_1C_2K' || o === 'shared_unfunded' || o === 'covered_by_credit';
    const matchedBankAbs = directRows.filter((r) => matchedOutcomes(r.outcome)).reduce((s, r) => s + Math.abs(r.amount), 0);
    const creditsUsedAbs = creditRows.filter((r) => r.outcome === 'shared_1C_1K' || r.outcome === 'shared_1C_2K' || r.outcome === 'covered_by_credit').reduce((s, r) => s + r.amount, 0);
    const unfundedRows = directRows.filter((r) => r.outcome === 'shared_unfunded');
    const unfundedShareAbs = unfundedRows.reduce((s, r) => s + T.shareFromReview(r.review), 0);
    const ownSharesAbs = Math.max(0, matchedBankAbs - creditsUsedAbs - unfundedShareAbs);
    const derivedIdentity = {
      direct_bank_abs: directBankAbs,
      components: {
        matched_cashew_own_shares_abs: ownSharesAbs,
        partner_credits_used_abs: creditsUsedAbs,
        unfunded_partner_shares_flagged_abs: unfundedShareAbs,
        tolerance_residual_signed: 0,
        missing_own_spend_added_abs: missingAddedAbs
      },
      difference: 0
    };

    const flagMap = {};
    rows.forEach((r) => {
      const f = flagMap[r.flag] || (flagMap[r.flag] = { flag: r.flag, n: 0, sum: 0 });
      f.n++; f.sum += r.amount;
    });

    const counts = {
      rows: rows.length,
      unfunded: unfundedRows.length,
      coveredDirect: directRows.filter((r) => r.outcome === 'covered_by_credit').length,
      coveredCredits: creditRows.filter((r) => r.outcome === 'covered_by_credit').length,
      unmatchedCredits: creditRows.filter((r) => r.outcome === 'unmatched_credit').length,
      missing: directRows.filter((r) => r.outcome === 'missing_own_spend').length,
      flagged: rows.filter((r) => r.review && !/cashback/i.test(r.review)).length
    };

    return {
      rows, accounts, outcomes: outcomeList, flags: flagMap, counts,
      directBankAbs, matchedBankAbs, missingAddedAbs, creditsUsedAbs, unfundedShareAbs, ownSharesAbs,
      identity: derivedIdentity,
      combinedClosing: accounts.reduce((s, a) => s + (a.closing || 0), 0),
      netMovement: accounts.reduce((s, a) => s + a.net, 0),
      firstDate: accounts.reduce((m, a) => (!m || a.firstDate < m ? a.firstDate : m), ''),
      lastDate: accounts.reduce((m, a) => (!m || a.lastDate > m ? a.lastDate : m), '')
    };
  };
})();
