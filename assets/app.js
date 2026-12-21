/* ============================================================
   TESORO · app — state, rendering, interactions, import
   ============================================================ */
(function () {
  'use strict';
  const T = window.Tesoro, C = window.TesoroCharts;
  const $ = (s) => document.querySelector(s);
  const esc = T.esc;
  const MON = T.MON;
  const $$ = (s) => Array.prototype.slice.call(document.querySelectorAll(s));

  const state = {
    tx: [], dsMeta: null,
    settings: { theme: 'ink', decoded: true, pace: {} },
    model: null, cur: null,
    ledger: { q: '', kind: 'all', limit: 80 },
    pending: null, paceEditing: false, open: false
  };

  const keyParts = (key) => ({ y: +key.slice(0, 4), mi: +key.slice(5, 7) - 1 });
  const emptyBox = (msg) => '<div class="empty">' + esc(msg) + '</div>';
  const shortDate = (t) => { const k = keyParts(t.key || t.month); return MON[k.mi] + " ’" + String(k.y).slice(2); };

  function setTheme(t) {
    document.documentElement.dataset.theme = t;
    $$('[data-theme-btn]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.themeBtn === t)));
  }
  function saveSettings() { T.store.set('settings', state.settings); }
  function ensureModel() { if (!state.model) state.model = T.buildModel(state.tx, !!state.settings.decoded); return state.model; }
  function draw(id, fn) {
    const el = document.getElementById(id); if (!el) return;
    const w = Math.floor(el.clientWidth); if (w < 40) { el.innerHTML = ''; return; }
    el.innerHTML = fn(w);
  }
  function setMonth(key) { state.cur = key; state.ledger.limit = 80; state.paceEditing = false; render(); }
  function stepMonth(d) {
    if (!state.model) return; const i = state.model.idx(state.cur) + d;
    if (i < 0 || i >= state.model.months.length) return; setMonth(state.model.months[i].key);
  }

  /* ============================================================
     render
     ============================================================ */
  function render() {
    if (!state.tx.length) { showBoot(); return; }
    $('#boot').hidden = true; $('#dash').style.display = ''; document.body.classList.remove('booting');
    const m = ensureModel();
    if (!state.cur || !m.byMonth[state.cur]) { const dm = m.dataMonths(); state.cur = dm.length ? dm[dm.length - 1].key : m.months[0].key; }
    renderTopbar(); renderHero(); renderFlow(); renderWhere(); renderRhythm(); renderTrend(); renderExceptions(); renderLedger();
    $('#footMeta').textContent = T.num(state.tx.length) + ' rows · ' + (state.dsMeta ? state.dsMeta.name : '');
  }

  function renderTopbar() {
    const m = state.model, key = state.cur, kp = keyParts(key), b = m.byMonth[key];
    $('#mlabelMain').textContent = MON[kp.mi] + ' ' + kp.y;
    $('#mlabelSub').textContent = b.hasData ? 'day ' + b.lastDay + ' of ' + b.dim : 'no data';
    const i = m.idx(key);
    $('#prevMonth').disabled = i <= 0; $('#nextMonth').disabled = i >= m.months.length - 1;
    $$('#decodeSeg button').forEach((btn) => btn.setAttribute('aria-pressed', String((btn.dataset.dec === '1') === !!state.settings.decoded)));
  }

  function renderHero() {
    const m = state.model, key = state.cur, b = m.byMonth[key], kp = keyParts(key);
    const elNum = $('#heroNum');
    if (!b.hasData) {
      $('#heroKicker').innerHTML = '<b>' + T.MONF[kp.mi] + ' ' + kp.y + '</b><span class="dot"></span><span>NO TRANSACTIONS RECORDED</span>';
      elNum.textContent = '—'; elNum.style.fontSize = '130px';
      $('#heroSub').innerHTML = '<span class="hero-tag">Nothing was logged this month.</span>';
      $('#heroMeter').style.display = 'none'; $('#heroMeter').innerHTML = ''; $('#heroMeterLabels').innerHTML = '';
      $('#stmtRows').innerHTML = ['INCOME', 'SPENT', 'KEPT', 'PARKED', 'OWED'].map((l) => '<div class="stmt-row"><span class="l">' + l + '</span><span class="vwrap"><span class="v">—</span></span></div>').join('');
    } else {
      $('#heroKicker').innerHTML = '<b>' + T.MONF[kp.mi] + ' ' + kp.y + '</b><span class="dot"></span><span>SPENT</span><span class="dot"></span><span>DAY ' + b.lastDay + ' OF ' + b.dim + '</span><span class="dot"></span><span>' + b.count + ' TRANSACTIONS</span>';
      elNum.textContent = T.inr(b.spend);
      const avail = Math.max(300, elNum.parentElement.clientWidth - 4);
      elNum.style.fontSize = Math.max(56, Math.min(168, Math.floor(avail / (elNum.textContent.length * 0.6)))) + 'px';

      let sub = '';
      const tr = m.trailing(key, 3);
      if (tr) {
        const exp = tr * (b.lastDay / b.dim), d = (b.spend - exp) / exp * 100;
        sub += '<span class="pill ' + (d <= 0 ? 'good' : 'bad') + '" title="Expected spend by day ' + b.lastDay + ' at your 3-month average"><span class="ar">' + (d >= 0 ? '▲' : '▼') + '</span>' + Math.abs(d).toFixed(0) + '% vs 3-mo pace ' + T.inr(exp) + '</span>';
      }
      const prev = m.prevWithData(key);
      if (prev && prev.spend > 0) {
        const days = Math.min(b.lastDay, prev.dim); let pc = 0;
        for (let i = 0; i < days; i++) pc += prev.daily[i] || 0;
        if (pc > 0) { const d = (b.spend - pc) / pc * 100; if (isFinite(d)) sub += '<span class="pill" title="Same number of days, ' + prev.label + '">' + (d >= 0 ? '▲' : '▼') + ' ' + Math.abs(d).toFixed(0) + '% vs ' + prev.short + ' same days</span>'; }
      }
      sub += '<span class="pill">AVG ' + T.inr(b.avgDay) + ' / DAY</span>';
      $('#heroSub').innerHTML = sub;

      const meterEl = $('#heroMeter');
      if (b.income > 0) {
        const spentShare = Math.min(1, Math.max(0, b.spend / b.income)), keptShare = Math.max(0, 1 - spentShare);
        meterEl.style.display = 'flex';
        meterEl.innerHTML = '<i style="width:' + (spentShare * 100).toFixed(1) + '%;background:var(--neg)"></i><i style="width:' + (keptShare * 100).toFixed(1) + '%;background:var(--pos)"></i>';
        $('#heroMeterLabels').innerHTML = '<span><b>' + Math.round(spentShare * 100) + '%</b> spent of income</span><span><b>' + Math.round(keptShare * 100) + '%</b> kept</span>';
      } else { meterEl.style.display = 'none'; meterEl.innerHTML = ''; $('#heroMeterLabels').innerHTML = ''; }

      const spendN = b.txs.filter((t) => t.kind === 'spend').length;
      const rows = [
        ['INCOME', T.inr(b.income), '', ''],
        ['SPENT', T.inr(b.spend), spendN + ' txns', ''],
        ['KEPT', T.inr(b.kept), Math.round(b.rate * 100) + '% of income', b.kept >= 0 ? 'lime' : 'red'],
        ['PARKED', T.inr(b.parked), b.parked > 0 ? 'to savings' : '', ''],
        ['OWED', T.inr(b.owed), b.owed > 0 ? 'lent / refundable' : '', '']
      ];
      $('#stmtRows').innerHTML = rows.map((r) => '<div class="stmt-row"><span class="l">' + r[0] + '</span><span class="vwrap"><span class="v">' + r[1] + '</span>' + (r[2] ? '<span class="s ' + r[3] + '">' + r[2] + '</span>' : '') + '</span></div>').join('');
    }
    const max = Math.max.apply(null, m.months.map((mo) => m.byMonth[mo.key].spend).concat([1]));
    $('#heroStrip').innerHTML = m.months.map((mo) => {
      const x = m.byMonth[mo.key];
      const h = x.hasData ? Math.max(5, Math.round(54 * x.spend / max)) : 0;
      const cls = (mo.key === key ? 'on ' : '') + (x.hasData ? '' : 'void');
      return '<button data-month="' + mo.key + '" class="' + cls + '" title="' + mo.label + ': ' + (x.hasData ? T.inr(x.spend) : 'no data') + '"><span class="mbar" style="height:' + h + 'px"></span><span class="mlab">' + mo.short + '</span></button>';
    }).join('');
  }

  function renderFlow() {
    const m = state.model, key = state.cur, b = m.byMonth[key];
    $('#sankeySub').textContent = state.settings.decoded ? 'decoded categories · overlay on' : 'Cashew categories · overlay off';
    if (!b.hasData) {
      $('#sankey').innerHTML = emptyBox('No income recorded this month.'); $('#waterfall').innerHTML = emptyBox('Nothing to flow.');
      $('#sankeyCaps').innerHTML = ''; $('#wfCaps').innerHTML = ''; return;
    }
    const cats = b.catList.slice();
    const top = cats.slice(0, 6), rest = cats.slice(6);
    const targets = top.map((c) => ({ name: c.cat, value: c.value, color: T.catVar(c.cat) }));
    if (rest.length) targets.push({ name: 'Other categories', value: rest.reduce((s, c) => s + c.value, 0), color: 'var(--c-other)', sub: rest.length + ' more' });
    const out = b.spend + Math.max(0, b.parked) + Math.max(0, b.owed);
    const drawdown = Math.max(0, out - b.income);
    const unspent = Math.max(0, b.unspent);
    if (b.parked > 0) targets.push({ name: 'Parked', value: b.parked, color: 'var(--c-savings)', sub: 'savings' });
    if (b.owed > 0) targets.push({ name: 'Owed to you', value: b.owed, color: 'var(--c-owed)', sub: 'loans / refundables' });
    if (unspent > 0) targets.push({ name: 'Unspent', value: unspent, color: 'var(--g-unspent)', sub: 'left in account' });
    targets.sort((a, b2) => b2.value - a.value);
    draw('sankey', (w) => C.sankey(w, { source: { name: 'INCOME', value: b.income }, drawdown, targets }));
    $('#sankeyCaps').innerHTML = '<span class="cap lime"><span>KEPT</span><b>' + (b.income ? Math.round(b.rate * 100) : 0) + '%</b></span><span class="cap"><span>PARKED</span><b>' + T.inrC(b.parked) + '</b></span>';

    const g = m.groupsOf(b);
    const funds = b.income + drawdown;
    const steps = [
      { label: drawdown > 0 ? 'Funds' : 'Income', value: funds, total: true },
      { label: 'Essentials', value: -(g.Essentials || 0), color: 'var(--g-essentials)' },
      { label: 'Lifestyle', value: -(g.Lifestyle || 0), color: 'var(--g-lifestyle)' }
    ];
    if (b.owed > 0) steps.push({ label: 'Owed', value: -b.owed, color: 'var(--g-owed)' });
    if (b.parked > 0) steps.push({ label: 'Parked', value: -b.parked, color: 'var(--g-parked)' });
    steps.push({ label: 'Unspent', value: Math.max(0, funds - out), total: true });
    draw('waterfall', (w) => C.waterfall(w, { steps }));
    $('#wfCaps').innerHTML = '<span class="cap"><span>SAVED</span><b>' + T.inrC(b.kept) + '</b></span>';
  }

  function renderWhere() {
    const m = state.model, key = state.cur, b = m.byMonth[key];
    const prev = m.prevWithData(key);
    $('#catSub').textContent = prev ? 'share of spend · change vs ' + shortDate(prev) : 'share of spend';

    if (!b.hasData || !b.catList.length) {
      $('#catBars').innerHTML = emptyBox('No spending recorded this month.');
      $('#topItems').innerHTML = emptyBox('Nothing here.'); $('#treemap').innerHTML = emptyBox('Nothing to map.');
      $('#catCaps').innerHTML = ''; $('#treeCaps').innerHTML = '';
    } else {
      const max = b.catList[0].value || 1;
      $('#catCaps').innerHTML = '<span class="cap"><span>TOP</span><b>' + esc(b.catList[0].cat) + '</b></span><span class="cap"><span>SHARE</span><b>' + Math.round(b.catList[0].value / b.spend * 100) + '%</b></span>';
      $('#catBars').innerHTML = b.catList.map((c) => {
        const col = T.catVar(c.cat), pv = prev ? (prev.cats[c.cat] || 0) : 0;
        let dTxt = '—', dCls = 'flat';
        if (prev && pv > 0) { const d = (c.value - pv) / pv * 100; dTxt = (d >= 0 ? '▲' : '▼') + ' ' + Math.abs(d).toFixed(0) + '%'; dCls = d > 0.5 ? 'up' : (d < -0.5 ? 'down' : 'flat'); }
        return '<div class="barrow"><span class="sw" style="background:' + col + '"></span><div class="bl"><div class="bl-top"><span class="bn">' + esc(c.cat) + '</span><span class="bv">' + T.inr(c.value) + '</span></div><div class="btrack"><i style="width:' + (c.value / max * 100).toFixed(1) + '%;background:' + col + '"></i></div></div><span class="bs">' + (b.spend > 0 ? Math.round(c.value / b.spend * 100) : 0) + '%</span><span class="bd ' + dCls + '">' + dTxt + '</span></div>';
      }).join('');

      const items = Object.keys(b.titles).map((k) => b.titles[k]).sort((x, y) => y.value - x.value).slice(0, 8);
      $('#topItems').innerHTML = items.map((it, i) => '<div class="trow"><span class="rk">' + String(i + 1).padStart(2, '0') + '</span><span class="tn"><i style="display:inline-block;width:8px;height:8px;border-radius:3px;background:' + T.catVar(it.cat) + ';margin-right:9px"></i>' + esc(it.name) + '</span><span class="tc">' + it.n + '×</span><span class="ta">' + T.inr(it.value) + '</span></div>').join('');

      const tree = b.catList.map((c) => ({
        name: c.cat, value: c.value, color: T.catVar(c.cat),
        kids: Object.keys(b.titles).map((k) => b.titles[k]).filter((t) => t.cat === c.cat).sort((x, y) => y.value - x.value).slice(0, 8).map((t) => ({ name: t.name, value: t.value, n: t.n }))
      }));
      $('#treeCaps').innerHTML = '<span class="cap"><span>SPEND</span><b>' + T.inrC(b.spend) + '</b></span>';
      draw('treemap', (w) => C.treemap(w, tree));
    }

    const bills = b.txs.filter((t) => t.kind === 'spend' && t.cat === 'Bills & Fees');
    if (!bills.length) {
      $('#decodeSub').textContent = 'the junk drawer is empty this month';
      $('#decodeBars').innerHTML = emptyBox('Clean month — no entries filed under Bills & Fees.');
    } else {
      const groups = {};
      bills.forEach((t) => { const d = T.decodeBills(t); const g = groups[d] || (groups[d] = { v: 0, n: 0 }); g.v += -t.amount; g.n++; });
      const rows = Object.keys(groups).map((name) => ({ name, v: groups[name].v, n: groups[name].n })).sort((a, b2) => b2.v - a.v);
      const total = rows.reduce((s, r) => s + r.v, 0), mx = rows[0].v || 1;
      $('#decodeSub').textContent = bills.length + ' entries · ' + T.inr(total) + ' · ' + Math.round(total / b.spend * 100) + '% of spend';
      const entries = bills.slice().sort((a, b2) => a.amount - b2.amount).slice(0, 5);
      const entriesHtml = '<div style="margin-top:14px;border-top:1px solid var(--line);padding-top:2px">' + entries.map((t) => {
        const dc = T.decodeBills(t), sec = T.secondary(t);
        return '<div class="lrow" style="padding:8px 0"><div class="lm"><span class="dot" style="background:' + T.catVar(dc) + '"></span>' + esc(T.primary(t)) + '<span class="mut"> · ' + esc(dc) + '</span></div><div class="la" style="font-size:14px">' + T.inr(-t.amount) + '<small>' + t.d + ' ' + MON[t.mi] + '</small></div>' + (sec ? '<div class="ls">' + esc(sec) + '</div>' : '') + '</div>';
      }).join('') + (bills.length > 5 ? '<div class="dnote" style="margin-top:8px">' + (bills.length - 5) + ' more in the ledger below</div>' : '') + '</div>';
      $('#decodeBars').innerHTML = rows.map((r) => '<div class="drow" title="' + r.n + ' entries"><span class="dn">' + esc(r.name) + '</span><span class="dtrack"><i style="width:' + (r.v / mx * 100).toFixed(1) + '%;background:' + T.catVar(r.name) + '"></i></span><span class="da">' + T.inr(r.v) + '</span></div>').join('') + entriesHtml;
    }
  }

  function renderRhythm() {
    const m = state.model, key = state.cur, b = m.byMonth[key], prev = m.prevWithData(key);
    const autoT = m.trailing(key, 3);
    const custom = state.settings.pace && typeof state.settings.pace[key] === 'number';
    const target = custom ? state.settings.pace[key] : (autoT != null ? Math.round(autoT / 100) * 100 : null);
    const ctl = $('#paceCtlWrap');

    if (state.paceEditing) {
      ctl.innerHTML = '<span class="paceedit"><input id="paceInput" type="number" min="0" step="500" value="' + Math.round(target || 0) + '"><button class="btn-solid" id="paceSave" style="height:34px;padding:0 12px">SAVE</button><button class="btn-ghost" id="paceReset" style="height:34px" title="Reset to 3-month average">AUTO</button></span>';
      const input = $('#paceInput'); input.focus(); input.select();
      $('#paceSave').onclick = () => { const v = Math.max(0, Math.round(+input.value || 0)); if (v > 0) { state.settings.pace[key] = v; saveSettings(); } state.paceEditing = false; renderRhythm(); };
      $('#paceReset').onclick = () => { delete state.settings.pace[key]; saveSettings(); state.paceEditing = false; renderRhythm(); };
      input.onkeydown = (e) => { if (e.key === 'Enter') $('#paceSave').click(); if (e.key === 'Escape') { e.stopPropagation(); state.paceEditing = false; renderRhythm(); } };
    } else {
      ctl.innerHTML = '<button class="pacectl" id="paceBtn" title="Click to set your own monthly pace"><span>PACE</span><b>' + (target != null ? T.inr(target) : 'SET') + '</b><span>' + (custom ? 'CUSTOM' : 'AUTO') + '</span><span class="pen">✎</span></button>';
      $('#paceBtn').onclick = () => { state.paceEditing = true; renderRhythm(); };
    }

    if (!b.hasData) {
      $('#paceChart').innerHTML = emptyBox('No data for this month.'); $('#calendar').innerHTML = emptyBox('No data.');
      $('#paceSub').textContent = ''; $('#calSub').textContent = '';
    } else {
      if (target) {
        const expected = target * (b.lastDay / b.dim), diff = b.spend - expected;
        $('#paceSub').innerHTML = (custom ? 'custom target' : '3-month average') + ' · day ' + b.lastDay + ' of ' + b.dim + ' · <b style="color:' + (diff <= 0 ? 'var(--pos)' : 'var(--neg)') + '">' + (diff <= 0 ? 'under pace by ' : 'over pace by ') + T.inr(Math.abs(diff)) + '</b>';
      } else $('#paceSub').textContent = 'day ' + b.lastDay + ' of ' + b.dim + ' · no pace set yet';
      draw('paceChart', (w) => C.cumulative(w, {
        dim: b.dim, lastDay: b.lastDay, daily: b.daily,
        prev: prev ? { dim: prev.dim, lastDay: prev.lastDay, daily: prev.daily, label: prev.short + ' ’' + String(prev.y).slice(2) } : null,
        target: target || 0, paceColor: 'var(--ch3)'
      }));
      $('#calSub').textContent = T.MONF[b.mi] + ' · brightest = heaviest day';
      draw('calendar', (w) => C.calendar(w, { y: b.y, mi: b.mi, dim: b.dim, daily: b.daily, lastDay: b.lastDay, color: 'var(--ch3)' }));
    }

    const wd = m.dowAvg, hiW = wd.indexOf(Math.max.apply(null, wd));
    draw('weekday', (w) => C.cols(w, { labels: ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'], values: wd, color: 'var(--ch3)', highlight: [hiW], height: 238, tips: wd.map((v, i) => ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'][i] + ' · avg ' + T.inr(v) + '/day') }));

    const dom = m.domAvg, hiD = dom.indexOf(Math.max.apply(null, dom));
    draw('domBars', (w) => C.cols(w, { labels: dom.map((_, i) => String(i + 1)), values: dom, color: 'var(--ch3)', highlight: [hiD], height: 238, labelEvery: 5, valueEvery: 5, tips: dom.map((v, i) => 'Day ' + (i + 1) + ' · avg ' + T.inr(v)) }));

    const hrs = m.hourTot, hiH = hrs.indexOf(Math.max.apply(null, hrs));
    const hl = hrs.map((_, h) => h === 0 ? '12A' : h < 12 ? h + 'A' : h === 12 ? '12P' : (h - 12) + 'P');
    draw('hourBars', (w) => C.cols(w, { labels: hl, values: hrs, color: 'var(--ch3)', highlight: [hiH], height: 238, labelEvery: 3, showValues: false, tips: hrs.map((v, h) => hl[h] + ' · ' + T.inr(v) + ' all-time') }));
  }

  function renderTrend() {
    const m = state.model, key = state.cur, b = m.byMonth[key];
    const series = [
      { key: 'Essentials', name: 'Essentials', color: 'var(--g-essentials)' },
      { key: 'Lifestyle', name: 'Lifestyle', color: 'var(--g-lifestyle)' },
      { key: 'Owed', name: 'Owed', color: 'var(--g-owed)' },
      { key: 'Parked', name: 'Parked', color: 'var(--g-parked)' }
    ];
    $('#stackLegend').innerHTML = series.map((s) => '<span><i style="background:' + s.color + '"></i>' + s.name + '</span>').join('') + '<span><i class="line" style="background:var(--ink)"></i>Income</span>';

    const months = m.months.map((mo) => {
      const x = m.byMonth[mo.key], g = x.hasData ? m.groupsOf(x) : { Essentials: 0, Lifestyle: 0 };
      const vals = { Essentials: g.Essentials || 0, Lifestyle: g.Lifestyle || 0, Owed: Math.max(0, x.owed), Parked: Math.max(0, x.parked) };
      return { key: mo.key, short: mo.short, y: mo.y, label: mo.label, hasData: x.hasData, values: vals, total: vals.Essentials + vals.Lifestyle + vals.Owed + vals.Parked, income: x.hasData ? x.income : 0 };
    });
    $('#stackSub').textContent = m.months.length + ' months · ' + m.dataMonths().length + ' with data · gaps marked —';
    draw('stacked', (w) => C.stacked(w, { months, series, current: key }));

    $('#rateCaps').innerHTML = b.hasData ? '<span class="cap ' + (b.rate >= 0 ? 'lime' : '') + '"><span>' + T.MON[b.mi] + ' ’' + String(b.y).slice(2) + '</span><b>' + Math.round(b.rate * 100) + '%</b></span>' : '';
    draw('rateChart', (w) => C.rate(w, { months: m.months.map((mo) => { const x = m.byMonth[mo.key]; return { key: mo.key, short: mo.short, label: mo.label, hasData: x.hasData, rate: x.rate }; }), current: key }));

    $('#keptLegend').innerHTML = '<span><i class="line" style="background:var(--pos)"></i>Kept</span><span><i class="line" style="background:var(--ink)"></i>Parked</span><span><i class="line" style="background:var(--c-owed)"></i>Owed</span>';
    const ks = m.keptSeries.map((s) => { const mo = m.byMonth[s.key]; return Object.assign({}, s, { short: mo.short, y: mo.y, label: mo.label }); });
    draw('keptChart', (w) => C.kept(w, { series: ks }));

    const allCats = {};
    m.months.forEach((mo) => { const x = m.byMonth[mo.key]; if (!x.hasData) return; for (const c in x.cats) allCats[c] = (allCats[c] || 0) + x.cats[c]; });
    const topCats = Object.keys(allCats).sort((a, b2) => allCats[b2] - allCats[a]).slice(0, 6);
    const cont = $('#multiples'); const fullW = cont.clientWidth || 520; const miniW = Math.max(90, Math.floor((fullW - 22) / 2) - 2);
    cont.innerHTML = topCats.map((cat) => {
      const vals = m.months.map((mo) => { const x = m.byMonth[mo.key]; return x.hasData ? (x.cats[cat] || 0) : null; });
      const curV = b.hasData ? (b.cats[cat] || 0) : 0;
      const i = m.idx(key); let acc = 0, k = 0;
      for (let j = i - 1; j >= 0 && k < 3; j--) { const x = m.byMonth[m.months[j].key]; if (x.hasData) { acc += x.cats[cat] || 0; k++; } }
      const tr = k ? acc / k : 0; let dTxt = '—', dCls = 'flat';
      if (tr > 0) { const d = (curV - tr) / tr * 100; dTxt = (d >= 0 ? '▲' : '▼') + ' ' + Math.abs(d).toFixed(0) + '%'; dCls = d > 0.5 ? 'up' : (d < -0.5 ? 'down' : 'flat'); }
      const col = T.catVar(cat);
      return '<div class="mini"><div class="mlab"><span>' + esc(cat) + '</span><span class="d ' + dCls + '">' + dTxt + '</span></div><div class="mval">' + T.inr(curV) + '<small>avg ' + T.inrC(T.avg(vals.filter((v) => v != null))) + '</small></div>' + C.spark(vals, miniW, 34, col) + '</div>';
    }).join('');
  }

  function renderExceptions() {
    const m = state.model, key = state.cur;
    $('#owedCaps').innerHTML = '<span class="cap"><span>OUTSTANDING</span><b>' + T.inr(m.owedTotal) + '</b></span>';
    $('#owedList').innerHTML = m.owedAll.length ? m.owedAll.map((t) => {
      const col = t.cat === 'Loan' ? 'var(--c-loan)' : 'var(--c-refundable)';
      const ds = t.d + ' ' + MON[t.mi] + ' ' + t.y;
      const sec = T.secondary(t);
      return '<div class="lrow"><div class="lm"><span class="dot" style="background:' + col + '"></span>' + esc(T.primary(t)) + '<span class="mut"> · ' + t.cat + '</span></div><div class="la" style="color:' + col + '">' + T.inr(-t.amount) + '<small>' + ds + '</small></div>' + (sec ? '<div class="ls">' + esc(sec) + '</div>' : '') + '</div>';
    }).join('') : emptyBox('Nothing outstanding. Everyone paid you back.');

    const anomalies = m.anomalies(key);
    const an = anomalies.length ? anomalies : m.topSpends(key, 3);
    const fallback = !anomalies.length;
    $('#anomSub').textContent = fallback ? 'no outliers this month · largest spends shown' : 'z-score vs category history';
    $('#anomalies').innerHTML = an.length ? an.map((a) => {
      const sec = T.secondary(a.t);
      const sigma = a.z > 0.05 ? a.z.toFixed(1) + 'σ above avg' : 'typical for ' + a.cat.toLowerCase();
      return '<div class="lrow"><div class="lm"><span class="dot" style="background:' + T.catVar(a.cat) + '"></span>' + esc(T.primary(a.t)) + '<span class="mut"> · ' + esc(a.cat) + '</span></div><div class="la">' + T.inr(a.v) + '<small>' + sigma + '</small></div><div class="ls">' + esc(sec || ('Your usual ' + a.cat.toLowerCase() + ' is ' + T.inr(a.mean))) + ' · ' + a.t.d + ' ' + MON[a.t.mi] + '</div></div>';
    }).join('') : emptyBox('No spending recorded this month.');

    const rec = m.recurring;
    $('#recurringList').innerHTML = rec.length ? rec.map((r) => '<div class="lrow"><div class="lm"><span class="dot" style="background:' + T.catVar(r.cat) + '"></span>' + esc(r.name) + '</div><div class="la">' + T.inr(r.avg) + '<small>avg · ' + r.months + ' of ' + m.dataMonths().length + ' mo</small></div><div class="ls">monthly · ' + esc(r.cat) + '</div></div>').join('') : emptyBox('No recurring items detected yet.');
  }

  function renderLedger() {
    const m = state.model, key = state.cur, b = m.byMonth[key], L = state.ledger;
    const q = L.q.trim().toLowerCase();
    let rows = q ? m.tx.filter((t) => t.kind !== 'transfer') : b.txs.slice();
    if (L.kind !== 'all') rows = rows.filter((t) => t.kind === L.kind);
    if (q) rows = rows.filter((t) => ((t.title + ' ' + t.note + ' ' + t.cat + ' ' + t.account + ' ' + T.displayCat(t, state.settings.decoded)).toLowerCase()).indexOf(q) >= 0);
    rows.sort((x, y) => y.ts - x.ts);
    const total = rows.length, shown = rows.slice(0, L.limit);
    $('#ledgerSub').textContent = q ? 'search · ' + total + ' match' + (total === 1 ? '' : 'es') + ' across all months' : b.label + ' · newest first · press / to search everything';
    $('#ledgerCount').textContent = total + ' transaction' + (total === 1 ? '' : 's') + (total > shown.length ? ' · showing ' + shown.length : '');
    if (!shown.length) { $('#ledger').innerHTML = emptyBox(q ? 'No matches. Try a note or a category.' : 'No transactions this month.'); return; }
    const dec = !!state.settings.decoded;
    $('#ledger').innerHTML = shown.map((t) => {
      const catName = t.kind === 'spend' ? T.displayCat(t, dec) : t.kind === 'parked' ? 'Savings' : t.kind === 'owed' ? t.cat : 'Income';
      const col = t.kind === 'income' ? 'var(--ink)' : t.kind === 'parked' ? 'var(--c-savings)' : t.kind === 'owed' ? (t.cat === 'Loan' ? 'var(--c-loan)' : 'var(--c-refundable)') : T.catVar(catName);
      const amt = t.amount < 0 ? T.inr(t.amount) : '+' + T.inr(t.amount);
      const cls = t.kind === 'income' ? 'in' : t.kind === 'parked' ? 'park' : t.kind === 'owed' ? 'owed' : '';
      const tag = t.kind === 'income' ? 'INCOME' : t.kind === 'parked' ? 'SAVED' : t.kind === 'owed' ? t.cat.toUpperCase() : '';
      const sec = T.secondary(t);
      const dd = String(t.d).padStart(2, '0') + ' ' + MON[t.mi];
      return '<div class="lrow tx"><div class="ld">' + dd + '</div><div class="lm"><b>' + esc(T.primary(t)) + '</b><span class="cat"><i style="background:' + col + '"></i>' + esc(catName) + '</span></div><div class="la ' + cls + '">' + amt + (tag ? '<span class="sub">' + tag + '</span>' : '') + '</div>' + (sec ? '<div class="ls">' + esc(sec) + '</div>' : '') + '</div>';
    }).join('') + (total > shown.length ? '<button class="btn-ghost more" id="ledgerMore">SHOW ' + Math.min(100, total - shown.length) + ' MORE</button>' : '');
    const more = $('#ledgerMore'); if (more) more.onclick = () => { state.ledger.limit += 100; renderLedger(); };
  }

  /* ============================================================
     boot / empty
     ============================================================ */
  function showBoot() {
    $('#boot').hidden = false; $('#dash').style.display = 'none'; document.body.classList.add('booting');
    $$('#subnav a').forEach((a) => a.classList.remove('on'));
  }

  async function boot() {
    try {
      const saved = await T.store.get('settings');
      if (saved) state.settings = Object.assign(state.settings, saved);
    } catch (e) { /* ignore */ }
    setTheme(state.settings.theme || 'ink');
    let ds = null;
    try { ds = await T.store.get('dataset'); } catch (e) { ds = null; }
    if ((!ds || !ds.rows || !ds.rows.length) && window.TESORO_SEED && window.TESORO_SEED.csv) {
      try {
        const tx = T.csvToTx(window.TESORO_SEED.csv);
        ds = { name: window.TESORO_SEED.name, importedAt: Date.now(), rows: tx, seed: true };
        await T.store.set('dataset', ds);
      } catch (e) { console.error('seed failed', e); }
    }
    if (!ds || !ds.rows || !ds.rows.length) { showBoot(); return; }
    state.tx = ds.rows; state.dsMeta = { name: ds.name, importedAt: ds.importedAt };
    state.model = null; ensureModel();
    const dm = state.model.dataMonths();
    state.cur = dm.length ? dm[dm.length - 1].key : null;
    render();
  }

  /* ============================================================
     toast
     ============================================================ */
  let toastT;
  function toast(msg, bad) {
    const el = $('#toast'); if (!el) return;
    el.textContent = msg; el.classList.toggle('bad', !!bad); el.classList.add('show');
    clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('show'), 3400);
  }

  /* ============================================================
     data drawer
     ============================================================ */
  const drawer = $('#drawer'), scrim = $('#scrim');
  function openDrawer() { state.open = true; drawer.classList.add('open'); scrim.classList.add('open'); drawer.setAttribute('aria-hidden', 'false'); renderDrawer(); }
  function closeDrawer() { state.open = false; drawer.classList.remove('open'); scrim.classList.remove('open'); drawer.setAttribute('aria-hidden', 'true'); }
  const fmtKey = (k) => { if (!k) return '—'; const x = keyParts(k); return MON[x.mi] + ' ' + x.y; };

  async function renderDrawer() {
    const body = $('#drawerBody');
    const st = T.datasetStats(state.tx);
    let snaps = [];
    try { snaps = (await T.store.get('snapshots')) || []; } catch (e) { snaps = []; }
    const imp = state.dsMeta && state.dsMeta.importedAt ? new Date(state.dsMeta.importedAt) : null;
    const impTxt = imp ? imp.getDate() + ' ' + MON[imp.getMonth()] + ' ' + imp.getFullYear() : '—';
    body.innerHTML =
      '<div class="dsec"><div class="dh"><span>Current dataset</span><span>' + esc(state.dsMeta ? state.dsMeta.name : '') + '</span></div>' +
        '<div class="dstat">' +
          '<div><div class="k">Transactions</div><div class="v">' + T.num(state.tx.length) + '</div></div>' +
          '<div><div class="k">Range</div><div class="v small">' + fmtKey(st.min) + ' → ' + fmtKey(st.max) + '</div></div>' +
          '<div><div class="k">All-time spend</div><div class="v">' + T.inrC(st.spend) + '</div></div>' +
          '<div><div class="k">Loaded</div><div class="v small">' + impTxt + '</div></div>' +
        '</div></div>' +
      '<div class="dsec"><div class="dh"><span>Upload a new CSV</span><span>Replace or merge</span></div>' +
        '<div class="drop" id="drop"><div class="dt">Drop a Cashew CSV</div><div class="ds">or click to choose · stored in this browser only</div></div>' +
        '<div id="preview" style="margin-top:12px"></div></div>' +
      '<div class="dsec"><div class="dh"><span>History</span><span>' + snaps.length + ' snapshot' + (snaps.length === 1 ? '' : 's') + '</span></div>' +
        '<div class="hist">' + (snaps.length ? snaps.map((s, i) => { const d = new Date(s.at); return '<div class="hrow"><div class="hn">' + esc(s.meta.name) + '</div><div class="hs">' + s.rows.length + ' rows · ' + (s.label || 'previous') + ' · ' + d.getDate() + ' ' + MON[d.getMonth()] + ' ' + d.getFullYear() + '</div><button data-restore="' + i + '">RESTORE</button></div>'; }).join('') : '<div class="dnote">No snapshots yet. Every replace or restore keeps the previous dataset here — up to five.</div>') + '</div></div>' +
      '<div class="dsec"><div class="dh"><span>Backup</span><span>JSON</span></div>' +
        '<div class="dactions"><button class="btn-ghost" id="btnExport">EXPORT BACKUP</button><button class="btn-ghost" id="btnImportJson">IMPORT BACKUP</button><button class="btn-ghost btn-danger" id="btnErase">ERASE ALL</button></div>' +
        '<div class="dnote" style="margin-top:10px">A backup is one JSON file with your transactions and settings. Keep it next to your CSVs.</div></div>';

    const drop = $('#drop');
    drop.onclick = () => $('#filePick').click();
    drop.ondragover = (e) => { e.preventDefault(); drop.classList.add('over'); };
    drop.ondragleave = () => drop.classList.remove('over');
    drop.ondrop = (e) => { e.preventDefault(); drop.classList.remove('over'); if (e.dataTransfer.files && e.dataTransfer.files[0]) handleFile(e.dataTransfer.files[0]); };
    body.querySelectorAll('[data-restore]').forEach((btn) => (btn.onclick = () => restoreSnapshot(+btn.dataset.restore)));
    $('#btnExport').onclick = exportBackup;
    $('#btnImportJson').onclick = () => $('#filePickJson').click();
    $('#btnErase').onclick = eraseAll;
    if (state.pending) renderPreview();
  }

  function renderPreview() {
    const el = $('#preview'); if (!el) return;
    const p = state.pending;
    if (!p) { el.innerHTML = ''; return; }
    if (p.error) {
      el.innerHTML = '<div class="preview"><div class="err">' + esc(p.error) + '</div><div class="acts"><button class="btn-ghost" id="pvCancel">DISMISS</button></div></div>';
      $('#pvCancel').onclick = () => { state.pending = null; renderPreview(); };
      return;
    }
    const hint = p.suggest === 'replace'
      ? 'Looks like a full export. <b>Replace</b> makes the dashboard mirror Cashew exactly — edits and deletions included.'
      : 'Looks like a partial export. <b>Merge</b> adds only the rows you don’t already have.';
    el.innerHTML = '<div class="preview">' +
      '<div class="pname">' + esc(p.name) + '</div>' +
      '<div class="pstat"><span><b>' + T.num(p.tx.length) + '</b> rows</span><span>' + fmtKey(p.st.min) + ' → ' + fmtKey(p.st.max) + '</span><span class="new"><b>+' + T.num(p.newRows) + '</b> new</span><span>' + T.num(p.tx.length - p.newRows) + ' already known</span>' + (p.removed ? '<span><b>' + T.num(p.removed) + '</b> not in new file</span>' : '') + '</div>' +
      '<div class="hint">' + hint + '</div>' +
      '<div class="acts"><button class="btn-solid" id="pvReplace">REPLACE DATA</button><button class="btn-ghost" id="pvMerge">MERGE NEW ROWS</button><button class="btn-ghost" id="pvCancel">CANCEL</button></div>' +
      '</div>';
    $('#pvReplace').onclick = () => applyImport('replace');
    $('#pvMerge').onclick = () => applyImport('merge');
    $('#pvCancel').onclick = () => { state.pending = null; renderPreview(); };
  }

  async function handleFile(file) {
    try {
      const text = await file.text();
      let tx;
      try { tx = T.csvToTx(text); } catch (e) { showPending({ error: e.message, name: file.name }); return; }
      const curIds = new Set(state.tx.map((t) => t.id)), newIds = new Set(tx.map((t) => t.id));
      const newRows = tx.filter((t) => !curIds.has(t.id)).length;
      const removed = state.tx.filter((t) => !newIds.has(t.id)).length;
      const st = T.datasetStats(tx), cs = T.datasetStats(state.tx);
      let suggest = 'replace';
      if (cs.min && st.min) { const covers = st.min <= cs.min && st.max >= cs.max; suggest = (covers || tx.length >= state.tx.length * 0.9) ? 'replace' : 'merge'; }
      showPending({ name: file.name, tx, st, newRows, removed, suggest });
    } catch (e) { showPending({ error: 'Could not read the file: ' + e.message }); }
  }

  function showPending(p) {
    state.pending = p;
    if (state.open) renderPreview(); else openDrawer();
  }

  async function applyImport(mode) {
    const p = state.pending; if (!p || !p.tx) return;
    const added = p.newRows;
    let snaps = [];
    try { snaps = (await T.store.get('snapshots')) || []; } catch (e) { snaps = []; }
    if (state.tx.length) snaps.unshift({ meta: state.dsMeta, at: Date.now(), rows: state.tx, label: mode === 'replace' ? 'before replace' : 'before merge' });
    let rows;
    if (mode === 'replace') rows = p.tx;
    else { const seen = new Set(state.tx.map((t) => t.id)); rows = state.tx.concat(p.tx.filter((t) => !seen.has(t.id))); }
    const ds = { name: p.name, importedAt: Date.now(), rows };
    await T.store.set('dataset', ds); await T.store.set('snapshots', snaps.slice(0, 5));
    state.tx = rows; state.dsMeta = { name: ds.name, importedAt: ds.importedAt };
    state.model = null; state.pending = null; state.ledger = { q: '', kind: 'all', limit: 80 };
    const si = $('#ledgerSearch'); if (si) si.value = '';
    $$('#ledgerChips .chip').forEach((c) => c.classList.toggle('on', c.dataset.kind === 'all'));
    ensureModel();
    const dm = state.model.dataMonths(); state.cur = dm.length ? dm[dm.length - 1].key : null;
    render(); renderDrawer();
    toast(mode === 'replace' ? 'Replaced · ' + T.num(rows.length) + ' transactions loaded' : 'Merged · ' + T.num(added) + ' new transactions added');
  }

  async function restoreSnapshot(i) {
    let snaps = [];
    try { snaps = (await T.store.get('snapshots')) || []; } catch (e) { snaps = []; }
    const s = snaps[i]; if (!s) return;
    snaps.splice(i, 1);
    if (state.tx.length) snaps.unshift({ meta: state.dsMeta, at: Date.now(), rows: state.tx, label: 'before restore' });
    const ds = { name: s.meta.name, importedAt: s.meta.importedAt || Date.now(), rows: s.rows };
    await T.store.set('dataset', ds); await T.store.set('snapshots', snaps.slice(0, 5));
    state.tx = s.rows; state.dsMeta = { name: ds.name, importedAt: ds.importedAt }; state.model = null; state.pending = null;
    ensureModel(); const dm = state.model.dataMonths(); state.cur = dm.length ? dm[dm.length - 1].key : null;
    render(); renderDrawer(); toast('Restored previous dataset');
  }

  async function exportBackup() {
    let snaps = [];
    try { snaps = (await T.store.get('snapshots')) || []; } catch (e) { snaps = []; }
    const data = { v: 1, exportedAt: new Date().toISOString(), dataset: { name: state.dsMeta.name, importedAt: state.dsMeta.importedAt, rows: state.tx }, settings: state.settings, snapshots: snaps };
    const blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'tesoro-backup-' + new Date().toISOString().slice(0, 10) + '.json';
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2500);
    toast('Backup downloaded');
  }

  async function importBackup(file) {
    try {
      const j = JSON.parse(await file.text());
      if (!j || !j.dataset || !Array.isArray(j.dataset.rows)) throw new Error('Not a Tesoro backup');
      const rows = j.dataset.rows.filter((t) => t && t.id && t.month && typeof t.amount === 'number');
      if (!rows.length) throw new Error('No transactions in backup');
      let snaps = [];
      try { snaps = (await T.store.get('snapshots')) || []; } catch (e) { snaps = []; }
      if (state.tx.length) snaps.unshift({ meta: state.dsMeta, at: Date.now(), rows: state.tx, label: 'before backup import' });
      const ds = { name: j.dataset.name || file.name, importedAt: Date.now(), rows };
      await T.store.set('snapshots', snaps.slice(0, 5)); await T.store.set('dataset', ds);
      state.tx = rows; state.dsMeta = { name: ds.name, importedAt: ds.importedAt }; state.model = null;
      if (j.settings) { state.settings = Object.assign(state.settings, j.settings); setTheme(state.settings.theme || 'ink'); saveSettings(); }
      ensureModel(); const dm = state.model.dataMonths(); state.cur = dm.length ? dm[dm.length - 1].key : null;
      render(); renderDrawer(); toast('Backup restored');
    } catch (e) { toast('Backup failed: ' + e.message, true); }
  }

  async function eraseAll() {
    if (!window.confirm('Erase all Tesoro data from this browser? Export a backup first if you might want it back.')) return;
    await T.store.set('dataset', null); await T.store.set('snapshots', []);
    state.tx = []; state.dsMeta = null; state.model = null; state.cur = null; state.pending = null;
    closeDrawer(); showBoot(); toast('All local data erased');
  }

  /* ============================================================
     init
     ============================================================ */
  function onScroll() {
    const ids = ['ch0', 'ch1', 'ch2', 'ch3', 'ch4', 'ch5']; const y = window.scrollY + 150; let cur = 'ch0';
    for (const id of ids) { const el = document.getElementById(id); if (el && el.getBoundingClientRect().top + window.scrollY <= y) cur = id; }
    $$('#subnav a').forEach((a) => a.classList.toggle('on', a.dataset.nav === cur));
  }

  function init() {
    $('#prevMonth').onclick = () => stepMonth(-1);
    $('#nextMonth').onclick = () => stepMonth(1);
    $('#openData').onclick = openDrawer; $('#footData').onclick = openDrawer;
    $('#closeData').onclick = closeDrawer; $('#scrim').onclick = closeDrawer;
    $('#themeSeg').addEventListener('click', (e) => { const b = e.target.closest('[data-theme-btn]'); if (!b) return; state.settings.theme = b.dataset.themeBtn; setTheme(state.settings.theme); saveSettings(); });
    $('#decodeSeg').addEventListener('click', (e) => {
      const b = e.target.closest('[data-dec]'); if (!b) return;
      const val = b.dataset.dec === '1'; if (val === !!state.settings.decoded) return;
      state.settings.decoded = val; saveSettings(); state.model = null; render();
    });
    $('#filePick').onchange = (e) => { if (e.target.files && e.target.files[0]) { handleFile(e.target.files[0]); e.target.value = ''; } };
    $('#filePickJson').onchange = (e) => { if (e.target.files && e.target.files[0]) { importBackup(e.target.files[0]); e.target.value = ''; } };
    const bootDrop = $('#bootDrop');
    bootDrop.onclick = () => $('#filePick').click();
    bootDrop.ondragover = (e) => { e.preventDefault(); bootDrop.classList.add('over'); };
    bootDrop.ondragleave = () => bootDrop.classList.remove('over');
    bootDrop.ondrop = (e) => { e.preventDefault(); bootDrop.classList.remove('over'); if (e.dataTransfer.files && e.dataTransfer.files[0]) { openDrawer(); handleFile(e.dataTransfer.files[0]); } };

    document.addEventListener('click', (e) => { const mb = e.target.closest('[data-month]'); if (mb) setMonth(mb.dataset.month); });

    const si = $('#ledgerSearch');
    si.addEventListener('input', () => { state.ledger.q = si.value; state.ledger.limit = 80; renderLedger(); });
    $('#ledgerChips').addEventListener('click', (e) => {
      const c = e.target.closest('.chip'); if (!c) return;
      state.ledger.kind = c.dataset.kind; state.ledger.limit = 80;
      $$('#ledgerChips .chip').forEach((x) => x.classList.toggle('on', x === c)); renderLedger();
    });

    document.addEventListener('keydown', (e) => {
      const tag = (e.target.tagName || '').toLowerCase(); const typing = tag === 'input' || tag === 'textarea' || e.target.isContentEditable;
      if (e.key === 'Escape') {
        if (document.activeElement === si) { si.value = ''; state.ledger.q = ''; renderLedger(); si.blur(); }
        else if (state.open) closeDrawer();
        return;
      }
      if (typing) return;
      if (e.key === '[') stepMonth(-1);
      if (e.key === ']') stepMonth(1);
      if (e.key === '/') { e.preventDefault(); si.focus(); }
    });

    let rt; window.addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => { if (state.tx.length) render(); }, 160); });
    window.addEventListener('scroll', onScroll, { passive: true });
    boot();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
