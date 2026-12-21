/* ============================================================
   TESORO v2 · app — views, projections, books, wealth, ledger
   ============================================================ */
(function () {
  'use strict';
  const T = window.Tesoro, C = window.TesoroCharts;
  const $ = (s) => document.querySelector(s);
  const $$ = (s) => Array.prototype.slice.call(document.querySelectorAll(s));
  const esc = T.esc, MON = T.MON, MONF = T.MONF;
  const VIEWS = ['now', 'horizon', 'lab', 'books', 'wealth', 'review'];
  const DEFAULT_PROFILE = {
    cash: null, bankAsOf: null, buffer: 0, investments: null, invested: null, receivable: null, creditDue: 0,
    verifiedStart: null, goals: [], brokerName: '', flowCount: null, accountRoles: {}
  };

  const state = {
    tx: [], dsMeta: null, profile: Object.assign({}, DEFAULT_PROFILE), settings: { theme: 'ink', decoded: true, pace: {} },
    model: null, cur: null, view: 'now',
    ledger: { q: '', kind: 'all', limit: 80 },
    pending: null, paceEditing: false, open: false,
    lab: { oneOff: 0, oneOffDay: 0, incomeDelta: 0, spendDelta: 0 },
    books: null, booksFilter: 'unfunded', booksLimit: 25
  };

  /* ============================================================
     helpers
     ============================================================ */
  const keyParts = (key) => ({ y: +key.slice(0, 4), mi: +key.slice(5, 7) - 1 });
  const emptyBox = (msg) => '<div class="empty">' + esc(msg) + '</div>';
  const shortDate = (t) => { const k = keyParts(t.key || t.month); return MON[k.mi] + ' ’' + String(k.y).slice(2); };
  const numOrNull = (v) => (v === null || v === undefined || v === '' || !isFinite(+v) ? null : +v);
  const num = (v) => { const n = numOrNull(v); return n == null ? 0 : n; };
  const signedInr = (v) => (v >= 0 ? '+' : '−') + T.inr(Math.abs(v)).replace('−', '');
  const dateLabel = (iso) => {
    const d = T.parseISODate(iso); if (!d) return '—';
    return d.getDate() + ' ' + MONF[d.getMonth()].slice(0, 3) + ' ' + d.getFullYear();
  };
  const isoOfTs = (ts) => T.isoOfDate(new Date(ts));
  function fitBig(el, max, min) {
    if (!el || !el.parentElement) return;
    const text = el.textContent || '';
    const avail = Math.max(300, el.parentElement.clientWidth - 4);
    el.style.fontSize = Math.max(min || 60, Math.min(max || 168, Math.floor(avail / (Math.max(1, text.length) * 0.6)))) + 'px';
  }
  function saveSettings() { return T.store.set('settings', state.settings); }
  function saveProfile() { return T.store.set('profile', state.profile); }
  function brokerLabel() { return state.profile.brokerName || 'Investments'; }
  function setTheme(t) {
    document.documentElement.dataset.theme = t;
    $$('[data-theme-btn]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.themeBtn === t)));
  }
  function draw(id, fn) {
    const el = document.getElementById(id); if (!el) return;
    const w = Math.floor(el.clientWidth); if (w < 40) { el.innerHTML = ''; return; }
    el.innerHTML = fn(w);
  }
  function stmtRow(label, value, sub, cls) {
    return '<div class="stmt-row"><span class="l">' + label + '</span><span class="vwrap"><span class="v">' + value + '</span>' +
      (sub ? '<span class="s ' + (cls || '') + '">' + sub + '</span>' : '') + '</span></div>';
  }
  function statBlock(k, v, sub, cls) {
    return '<div class="stat ' + (cls || '') + '"><div class="k">' + esc(k) + '</div><div class="v">' + v + '</div><div class="s">' + (sub || '') + '</div></div>';
  }
  function renderUseBar(barId, legendId, segments) {
    const bar = document.getElementById(barId), leg = document.getElementById(legendId);
    if (!bar || !leg) return;
    const total = segments.reduce((a, s) => a + Math.max(0, s.value || 0), 0);
    if (total <= 0) {
      bar.innerHTML = segments.length ? '' : '<span class="use-empty">No breakdown yet.</span>';
      leg.innerHTML = '';
      return;
    }
    bar.innerHTML = segments.filter((s) => (s.value || 0) > 0).map((s) =>
      '<i style="width:' + ((s.value / total) * 100).toFixed(2) + '%;background:' + s.color + '" title="' + esc(s.name + ' · ' + T.inr(s.value)) + '"></i>'
    ).join('');
    leg.innerHTML = segments.map((s) =>
      '<span><i style="background:' + s.color + '"></i>' + esc(s.name) + ' <b>' + T.inr(s.value) + '</b></span>'
    ).join('');
  }

  /* ============================================================
     model / state
     ============================================================ */
  function verifiedTx() {
    const start = state.profile.verifiedStart;
    if (!start) return state.tx;
    const rows = state.tx.filter((t) => t.date >= start);
    return rows.length ? rows : state.tx;
  }
  function ensureModel() {
    if (!state.model) state.model = T.buildModel(verifiedTx(), !!state.settings.decoded);
    return state.model;
  }
  function latestKey() {
    const dm = ensureModel().dataMonths();
    return dm.length ? dm[dm.length - 1].key : null;
  }
  function legacyHiddenCount() { return Math.max(0, state.tx.length - ensureModel().tx.length); }
  function asOfInfo() {
    const m = ensureModel();
    const latest = m.dataMonths().slice(-1)[0];
    if (!latest) return null;
    let date = state.profile.bankAsOf ? T.parseISODate(state.profile.bankAsOf) : null;
    if (!date) {
      const lastTx = m.tx.reduce((a, t) => Math.max(a, t.ts), 0);
      date = new Date(lastTx || Date.now());
    }
    date = new Date(date.getFullYear(), date.getMonth(), date.getDate());
    let key = T.ym(date.getFullYear(), date.getMonth());
    let b = m.byMonth[key];
    if (!b) {
      b = m.byMonth[latest.key];
      key = latest.key;
      date = new Date(b.y, b.mi, Math.min(date.getDate(), b.dim));
    }
    const day = Math.min(date.getDate(), b.dim);
    const daysLeft = Math.max(0, b.dim - day);
    return { date, iso: T.isoOfDate(date), key, b, day, daysLeft, dim: b.dim, label: b.label, paceDay: Math.min(day, Math.max(1, b.lastDay || day)) };
  }
  function activeRecurring(asOf) {
    const m = ensureModel();
    return m.recurringAll.filter((r) => r.lastTs && T.dayDiff(asOf.date, new Date(r.lastTs)) <= 45);
  }
  function upcomingForMonth(asOf) {
    const b = asOf.b; const items = [];
    for (const r of activeRecurring(asOf)) {
      const ed = Math.min(r.expectedDay || 1, b.dim);
      if (ed <= asOf.day) continue;
      if (b.txs.some((t) => T.recKey(t) === r.key)) continue;
      items.push({ name: r.name, amount: r.avg, day: ed, date: T.ym(b.y, b.mi) + '-' + T.pad2(ed), cat: r.cat });
    }
    items.sort((a, b2) => a.day - b2.day);
    return { items, total: items.reduce((s, x) => s + x.amount, 0), monthly: activeRecurring(asOf).reduce((s, r) => s + r.avg, 0) };
  }
  function nowMetrics() {
    const asOf = asOfInfo(); if (!asOf) return null;
    const cash = numOrNull(state.profile.cash);
    const buffer = Math.max(0, num(state.profile.buffer));
    const due = Math.max(0, num(state.profile.creditDue));
    const upcoming = upcomingForMonth(asOf);
    const safe = cash == null ? null : cash - buffer - due - upcoming.total;
    const perDay = safe == null ? null : (asOf.daysLeft > 0 ? safe / asOf.daysLeft : safe);
    return { asOf, cash, buffer, due, upcoming, safe, perDay };
  }

  /* ============================================================
     projection engine
     ============================================================ */
  function project(scenario) {
    const m = ensureModel(), asOf = asOfInfo();
    const cash = numOrNull(state.profile.cash);
    if (!asOf || cash == null) return null;
    const s = scenario || {};
    const oneOff = Math.max(0, +s.oneOff || 0), oneOffDay = Math.max(0, Math.round(+s.oneOffDay || 0));
    const incomeDelta = +s.incomeDelta || 0, spendDelta = +s.spendDelta || 0;
    const latest = latestKey();
    let avgMonthlySpend = m.trailing(latest, 3);
    if (avgMonthlySpend == null) {
      const dm = m.dataMonths();
      avgMonthlySpend = dm.length ? T.avg(dm.map((mo) => m.byMonth[mo.key].spend)) : 0;
    }
    const recs = activeRecurring(asOf);
    const monthlyFixed = recs.reduce((a, r) => a + r.avg, 0);
    const variableMonthly = Math.max(0, avgMonthlySpend - monthlyFixed);
    const monthlyIncome = state.profile.expectedIncome != null && isFinite(+state.profile.expectedIncome) ? +state.profile.expectedIncome : m.expectedIncome;
    const incomeDay = m.incomeDay || 1;
    const goals = Array.isArray(state.profile.goals) ? state.profile.goals : [];
    const goalMonthly = goals.reduce((a, g) => a + Math.max(0, +g.monthly || 0), 0);
    const buffer = Math.max(0, num(state.profile.buffer));
    const dailyVar = Math.max(0, variableMonthly + spendDelta) / 30.4375;
    const days = 90;
    let bal = cash;
    if (oneOff > 0 && oneOffDay <= 0) bal -= oneOff;
    const points = [{ i: 0, iso: asOf.iso, date: asOf.iso, value: bal }];
    let firstBelow = null;
    if (bal < buffer) firstBelow = { i: 0, iso: asOf.iso, value: bal };
    for (let i = 1; i <= days; i++) {
      const d = T.addDays(asOf.date, i), y = d.getFullYear(), mi = d.getMonth(), dim = T.dimOf(y, mi), dom = d.getDate();
      if (dom === Math.min(incomeDay, dim)) { bal += monthlyIncome + incomeDelta; bal -= goalMonthly; }
      for (const r of recs) { const ed = Math.min(r.expectedDay || 1, dim); if (dom === ed) bal -= r.avg; }
      bal -= dailyVar;
      if (oneOff > 0 && oneOffDay === i) bal -= oneOff;
      const iso = T.isoOfDate(d);
      points.push({ i, iso, date: iso, value: bal });
      if (firstBelow == null && bal < buffer) firstBelow = { i, iso, value: bal };
    }
    let low = points[0]; for (const p of points) if (p.value < low.value) low = p;
    const end = points[points.length - 1];
    const baseMonthlySpend = monthlyFixed + variableMonthly;
    const branchMonthlySpend = monthlyFixed + Math.max(0, variableMonthly + spendDelta);
    return {
      points, days, startDate: asOf.date, asOf, cash, buffer, monthlyIncome, incomeDay, monthlyFixed, variableMonthly,
      dailyVar, goalMonthly, recs, goals, oneOff, oneOffDay, incomeDelta, spendDelta,
      monthlySurplus: monthlyIncome + incomeDelta - branchMonthlySpend - goalMonthly,
      baseMonthlySurplus: monthlyIncome - baseMonthlySpend - goalMonthly,
      low, end, firstBelow, endValue: end.value, lowValue: low.value, baseMonthlySpend, branchMonthlySpend
    };
  }

  /* ============================================================
     view routing + boot
     ============================================================ */
  function applyViewVisibility() {
    VIEWS.forEach((v) => { const el = document.getElementById('view-' + v); if (el) el.hidden = (v !== state.view); });
    $$('#viewNav [data-view-btn]').forEach((b) => b.classList.toggle('on', b.dataset.viewBtn === state.view));
    document.body.dataset.view = state.view;
  }
  function showBoot() {
    $('#boot').hidden = false; $('#app').hidden = true; document.body.classList.add('booting');
    $('#monthNavWrap').hidden = true; $('#openBalances').hidden = true;
    $$('#viewNav [data-view-btn]').forEach((b) => b.classList.remove('on'));
  }
  function showApp() {
    $('#boot').hidden = true; $('#app').hidden = false; document.body.classList.remove('booting');
  }
  function setView(view, opts) {
    if (!VIEWS.includes(view)) view = 'now';
    state.view = view;
    if (opts && opts.bookFilter) { state.booksFilter = opts.bookFilter; state.booksLimit = 25; }
    if (location.hash !== '#' + view) { try { history.replaceState(null, '', '#' + view); } catch (e) { location.hash = view; } }
    applyViewVisibility(); renderAll();
    window.scrollTo(0, 0);
  }
  function setMonth(key) { state.cur = key; state.ledger.limit = 80; state.paceEditing = false; renderAll(); }
  function stepMonth(d) {
    if (!state.model) return;
    const i = state.model.idx(state.cur) + d;
    if (i < 0 || i >= state.model.months.length) return;
    setMonth(state.model.months[i].key);
  }

  function renderAll() {
    if (!state.tx.length) { showBoot(); return; }
    showApp();
    const m = ensureModel();
    if (!state.cur || !m.byMonth[state.cur]) state.cur = latestKey();
    applyViewVisibility();
    renderTopbar();
    if (state.view === 'now') renderNow();
    else if (state.view === 'horizon') renderHorizon();
    else if (state.view === 'lab') renderLab();
    else if (state.view === 'books') renderBooks();
    else if (state.view === 'wealth') renderWealth();
    else renderReview();
    renderFoot();
  }

  function renderFoot() {
    const m = ensureModel(); const legacy = state.tx.length - m.tx.length;
    $('#footMeta').textContent = T.num(m.tx.length) + ' verified rows · ' + (state.dsMeta ? state.dsMeta.name : '') + (legacy > 0 ? ' · ' + legacy + ' legacy rows hidden' : '');
  }

  function renderTopbar() {
    const hasData = !!state.tx.length, isReview = hasData && state.view === 'review';
    $('#monthNavWrap').hidden = !isReview;
    $('#openBalances').hidden = !hasData;
    if (isReview && state.model && state.cur) {
      const m = state.model, key = state.cur, kp = keyParts(key), b = m.byMonth[key];
      $('#mlabelMain').textContent = MON[kp.mi] + ' ' + kp.y;
      $('#mlabelSub').textContent = b.hasData ? 'day ' + b.lastDay + ' of ' + b.dim : 'no data';
      const i = m.idx(key);
      $('#prevMonth').disabled = i <= 0; $('#nextMonth').disabled = i >= m.months.length - 1;
    }
    $$('#viewNav [data-view-btn]').forEach((b) => b.classList.toggle('on', b.dataset.viewBtn === state.view));
  }

  /* ============================================================
     NOW
     ============================================================ */
  function renderNow() {
    const m = ensureModel(), nm = nowMetrics(); if (!nm) return;
    const asOf = nm.asOf, b = asOf.b;
    const dObj = asOf.date;
    $('#nowEyebrow').innerHTML = '<b>' + b.label + '</b><span class="dot"></span><span>AS OF ' + asOf.day + ' ' + MON[b.mi] + ' ' + b.y + '</span><span class="dot"></span><span>' + b.count + ' ENTRIES</span>';
    const elNum = $('#nowNum');
    elNum.classList.remove('unset', 'neg');
    if (nm.cash == null) {
      elNum.textContent = '—'; elNum.classList.add('unset');
      $('#nowSub').innerHTML = '<span class="hero-tag">Set your bank balance to unlock safe-to-spend.</span><span class="pill">BUFFER ' + T.inr(nm.buffer) + '</span>';
    } else {
      elNum.textContent = T.inr(nm.safe);
      if (nm.safe < 0) elNum.classList.add('neg');
      let sub = '<span class="pill ' + (nm.safe >= 0 ? 'good' : 'bad') + '"><span class="ar">' + (nm.safe >= 0 ? '●' : '▲') + '</span>' + T.inr(nm.perDay) + ' / day for ' + asOf.daysLeft + ' more day' + (asOf.daysLeft === 1 ? '' : 's') + '</span>';
      sub += '<span class="pill">CASH ' + T.inr(nm.cash) + '</span>';
      if (nm.upcoming.total > 0) sub += '<span class="pill">' + nm.upcoming.items.length + ' BILL' + (nm.upcoming.items.length === 1 ? '' : 'S') + ' STILL DUE</span>';
      if (nm.safe < 0) sub += '<span class="pill bad">SHORT BY ' + T.inr(Math.abs(nm.safe)) + '</span>';
      $('#nowSub').innerHTML = sub;
    }
    fitBig(elNum, 172, 72);

    const rows = [];
    rows.push(stmtRow('CASH IN BANK', nm.cash == null ? 'Not set' : T.inr(nm.cash), nm.cash == null ? 'edit balances' : 'as of ' + asOf.day + ' ' + MON[b.mi], nm.cash == null ? 'red' : ''));
    rows.push(stmtRow('BUFFER', T.inr(nm.buffer), nm.buffer > 0 ? 'kept untouched' : 'none set', ''));
    rows.push(stmtRow('CREDIT CARD DUE', T.inr(nm.due), nm.due > 0 ? 'reserved' : 'nothing due', ''));
    const upNames = nm.upcoming.items.map((x) => x.name).slice(0, 3).join(' · ');
    rows.push(stmtRow('STILL DUE THIS MONTH', T.inr(nm.upcoming.total), nm.upcoming.items.length ? nm.upcoming.items.length + ' recurring' + (upNames ? ' · ' + esc(upNames) : '') : 'none projected', ''));
    rows.push(stmtRow('= SAFE TO SPEND', nm.safe == null ? '—' : T.inr(nm.safe), nm.cash == null ? '' : (nm.safe >= 0 ? 'left after reserves' : 'shortfall'), nm.safe == null ? '' : (nm.safe >= 0 ? 'lime' : 'red')));
    rows.push(stmtRow('DAYS LEFT', String(asOf.daysLeft), asOf.daysLeft ? T.inr(nm.perDay) + ' / day' : 'month complete', ''));
    $('#nowSide').innerHTML = rows.join('');

    if (nm.cash == null) {
      $('#nowBar').innerHTML = '<span class="use-empty">Set bank balance, card due and buffer to see how cash is allocated.</span>';
      $('#nowBarLegend').innerHTML = '';
    } else {
      const segs = [
        { name: 'Buffer', value: nm.buffer, color: 'var(--faint)' },
        { name: 'Card due', value: nm.due, color: 'var(--blue)' },
        { name: 'Upcoming', value: nm.upcoming.total, color: 'var(--amber)' },
        { name: 'Safe', value: Math.max(0, nm.safe), color: 'var(--pos)' }
      ];
      if (nm.safe < 0) segs.push({ name: 'Shortfall', value: -nm.safe, color: 'var(--neg)' });
      renderUseBar('nowBar', 'nowBarLegend', segs);
    }

    /* pace chart */
    const target = m.trailing(asOf.key, 3);
    const prev = m.prevWithData(asOf.key);
    if (!b.hasData) {
      $('#nowPace').innerHTML = emptyBox('No entries in this month yet.');
      $('#nowPaceSub').textContent = 'no spending recorded';
      $('#nowPaceCaps').innerHTML = '';
    } else {
      const paceDay = Math.max(1, asOf.paceDay);
      if (target) {
        const expected = target * (paceDay / b.dim), diff = b.spend - expected;
        $('#nowPaceSub').innerHTML = 'day ' + paceDay + ' of ' + b.dim + ' · 3-month average pace ' + T.inr(target) + ' · <b style="color:' + (diff <= 0 ? 'var(--pos)' : 'var(--neg)') + '">' + (diff <= 0 ? 'under pace by ' : 'over pace by ') + T.inr(Math.abs(diff)) + '</b>';
      } else $('#nowPaceSub').textContent = 'day ' + paceDay + ' of ' + b.dim + ' · no prior months to set a pace';
      $('#nowPaceCaps').innerHTML = '<span class="cap"><span>SPENT</span><b>' + T.inr(b.spend) + '</b></span><span class="cap"><span>AVG / DAY</span><b>' + T.inr(b.lastDay ? b.spend / b.lastDay : 0) + '</b></span>';
      draw('nowPace', (w) => C.cumulative(w, {
        dim: b.dim, lastDay: paceDay, daily: b.daily,
        prev: prev ? { dim: prev.dim, lastDay: prev.lastDay, daily: prev.daily, label: prev.short + ' ’' + String(prev.y).slice(2) } : null,
        target: target || 0, paceColor: 'var(--pos)'
      }));
    }

    /* month statement */
    if (!b.hasData) {
      $('#nowMonth').innerHTML = emptyBox('Nothing recorded this month.');
      $('#nowMonthSub').textContent = b.label;
    } else {
      $('#nowMonthSub').textContent = b.label + ' · through day ' + b.lastDay;
      const mr = [
        stmtRow('INCOME', T.inr(b.income), '', ''),
        stmtRow('SPENT', T.inr(b.spend), b.spendN + ' txns', ''),
        stmtRow('KEPT', T.inr(b.kept), Math.round(b.rate * 100) + '% of income', b.kept >= 0 ? 'lime' : 'red'),
        stmtRow('INVESTED', T.inr(b.invested), b.invested > 0 ? 'from bank' : '', ''),
        stmtRow('SAVED', T.inr(b.parked), b.parked > 0 ? 'parked' : '', ''),
        stmtRow('OWED', T.inr(b.owed), b.owed > 0 ? 'lent / refundable' : '', ''),
        stmtRow('UNSPENT', T.inr(b.unspent), '', '')
      ];
      $('#nowMonth').innerHTML = mr.join('');
    }

    /* categories */
    if (!b.catList.length) {
      $('#nowCats').innerHTML = emptyBox('No spending recorded this month.');
      $('#nowCatsSub').textContent = '—';
    } else {
      const max = b.catList[0].value || 1;
      $('#nowCatsSub').textContent = b.spend > 0 ? 'share of ' + T.inr(b.spend) + ' spent' : '';
      $('#nowCats').innerHTML = b.catList.slice(0, 6).map((c) => {
        const col = T.catVar(c.cat);
        return '<div class="barrow"><span class="sw" style="background:' + col + '"></span><div class="bl"><div class="bl-top"><span class="bn">' + esc(c.cat) + '</span><span class="bv">' + T.inr(c.value) + '</span></div><div class="btrack"><i style="width:' + (c.value / max * 100).toFixed(1) + '%;background:' + col + '"></i></div></div><span class="bs">' + (b.spend > 0 ? Math.round(c.value / b.spend * 100) : 0) + '%</span><span class="bd flat">' + (c.cat === 'Other' ? 'review' : '') + '</span></div>';
      }).join('');
    }

    /* latest activity */
    const recent = m.tx.slice().sort((a, b2) => b2.ts - a.ts).slice(0, 6);
    $('#nowRecent').innerHTML = recent.length ? recent.map((t) => {
      const amt = t.amount < 0 ? T.inr(t.amount) : '+' + T.inr(t.amount);
      const catName = t.kind === 'spend' ? T.displayCat(t, state.settings.decoded) : t.kind === 'income' ? 'Income' : t.kind === 'parked' ? 'Savings' : t.kind === 'invested' ? 'Investments' : t.cat;
      const col = t.kind === 'income' ? 'var(--ink)' : t.kind === 'parked' ? 'var(--c-savings)' : t.kind === 'invested' ? 'var(--c-investments)' : t.kind === 'owed' ? (t.cat === 'Loan' ? 'var(--c-loan)' : 'var(--c-refundable)') : T.catVar(catName);
      const sec = T.secondary(t);
      return '<div class="lrow"><div class="lm"><span class="dot" style="background:' + col + '"></span>' + esc(T.primary(t)) + '<span class="mut"> · ' + esc(catName) + '</span></div><div class="la' + (t.amount > 0 ? ' lime' : '') + '">' + amt + '<small>' + t.d + ' ' + MON[t.mi] + '</small></div>' + (sec ? '<div class="ls">' + esc(sec) + '</div>' : '') + '</div>';
    }).join('') : emptyBox('No transactions yet.');
  }

  /* ============================================================
     HORIZON
     ============================================================ */
  function renderHorizon() {
    const asOf = asOfInfo(); if (!asOf) return;
    const p = project({});
    const cash = numOrNull(state.profile.cash);
    $('#horizonHeadNote').innerHTML = 'As of <b>' + asOf.day + ' ' + MONF[asOf.b.mi].slice(0, 3) + ' ' + asOf.b.y + '</b> · 90 days forward<br>' + (cash == null ? 'Add a bank balance to see your line.' : 'Built from your cash, recurring history and a 3-month spend baseline.');
    $('#horizonSub').textContent = p ? '90 days from ' + dateLabel(asOf.iso) + ' · income lands on day ' + p.incomeDay + ' · repeated bills are timed from your own history' : '';

    if (!p) {
      $('#horizonStats').innerHTML = statBlock('TODAY', '—', 'cash not set') + statBlock('DAY 90', '—', 'projection paused') + statBlock('LOWEST POINT', '—', 'projection paused') + statBlock('BELOW BUFFER', '—', 'projection paused');
      $('#horizonCaps').innerHTML = '';
      $('#horizonChart').innerHTML = emptyBox('Set your bank balance to project the next 90 days.');
      $('#horizonChart').innerHTML += '<div style="text-align:center;padding-bottom:20px"><button class="btn-lime" data-open-balances>SET BANK BALANCE</button></div>';
      $('#horizonAssumptions').innerHTML = emptyBox('Add a bank balance first.');
      renderGoals();
      return;
    }
    const cols = p.buffer > 0 ? 'lime' : '';
    const firstTxt = p.firstBelow ? (p.firstBelow.i === 0 ? 'Already below' : dateLabel(p.firstBelow.iso)) : 'Never';
    const firstSub = p.firstBelow ? 'low ' + T.inr(p.firstBelow.value) + ' · buffer ' + T.inr(p.buffer) : 'buffer stays untouched';
    $('#horizonStats').innerHTML =
      statBlock('TODAY', T.inr(p.cash), 'as of ' + asOf.day + ' ' + MON[asOf.b.mi]) +
      statBlock('DAY 90', T.inr(p.endValue), signedInr(p.endValue - p.cash) + ' vs today') +
      statBlock('LOWEST POINT', T.inr(p.lowValue), dateLabel(p.low.iso)) +
      statBlock('BELOW BUFFER', firstTxt, firstSub, p.firstBelow ? 'neg' : 'pos');
    $('#horizonCaps').innerHTML = '<span class="cap"><span>LOW</span><b>' + T.inrC(p.lowValue) + '</b></span><span class="cap ' + cols + '"><span>END</span><b>' + T.inrC(p.endValue) + '</b></span>';
    draw('horizonChart', (w) => C.projection(w, {
      height: 342, labels: p.points.map((x) => x.iso), buffer: p.buffer,
      series: [{ name: 'Projected balance', color: 'var(--ink)', values: p.points.map((x) => x.value), fill: true, markLow: true, endLabel: 'DAY 90' }]
    }));

    const recNames = p.recs.slice(0, 4).map((r) => r.name + ' (' + T.inrC(r.avg) + ')').join(' · ');
    $('#horizonAssumptions').innerHTML = [
      '<div class="lrow"><div class="lm">Starting cash<span class="mut"> · ' + dateLabel(asOf.iso) + '</span></div><div class="la">' + T.inr(p.cash) + '</div></div>',
      '<div class="lrow"><div class="lm">Expected monthly income<span class="mut"> · median of last 3 income months</span></div><div class="la">' + T.inr(p.monthlyIncome) + '<small>lands on day ' + p.incomeDay + '</small></div></div>',
      '<div class="lrow"><div class="lm">Recurring obligations<span class="mut"> · ' + p.recs.length + ' active item' + (p.recs.length === 1 ? '' : 's') + '</span></div><div class="la">' + T.inr(p.monthlyFixed) + '<small>' + esc(recNames || 'none detected') + '</small></div></div>',
      '<div class="lrow"><div class="lm">Baseline variable spend<span class="mut"> · trailing 3-month spend minus recurring</span></div><div class="la">' + T.inr(p.variableMonthly) + '<small>' + T.inr(p.variableMonthly / 30.4375) + ' / day</small></div></div>',
      '<div class="lrow"><div class="lm">Goal set-asides<span class="mut"> · on income day</span></div><div class="la">' + T.inr(p.goalMonthly) + '<small>' + p.goals.length + ' goal' + (p.goals.length === 1 ? '' : 's') + '</small></div></div>',
      '<div class="lrow"><div class="lm">Cash buffer<span class="mut"> · line turns red below this level</span></div><div class="la">' + T.inr(p.buffer) + '</div></div>'
    ].join('');
    renderGoals();
  }

  function renderGoals() {
    const el = $('#goalList'); if (!el) return;
    const goals = Array.isArray(state.profile.goals) ? state.profile.goals : [];
    if (!goals.length) {
      el.innerHTML = '<div class="empty" style="padding:18px 0 10px;text-align:left">No goals yet. Add one below and its monthly set-aside will appear in the projection.</div>';
      return;
    }
    el.innerHTML = goals.map((g) => {
      const target = Math.max(1, +g.target || 0), saved = Math.max(0, +g.saved || 0), monthly = Math.max(0, +g.monthly || 0);
      const prog = T.clamp(saved / target, 0, 1);
      const remain = Math.max(0, target - saved);
      const eta = remain <= 0 ? 'complete' : (monthly > 0 ? Math.ceil(remain / monthly) + ' mo to go' : 'no monthly set-aside');
      return '<div class="goal"><div class="goal-head"><b>' + esc(g.name || 'Goal') + '</b><button class="goal-del" data-goal-del="' + esc(g.id) + '" title="Remove goal" aria-label="Remove goal">×</button></div>' +
        '<div class="goal-progress"><i style="width:' + (prog * 100).toFixed(1) + '%"></i></div>' +
        '<div class="goal-meta"><span>' + T.inr(saved) + ' of ' + T.inr(target) + '</span><span>' + T.inr(monthly) + ' / mo · ' + eta + '</span></div></div>';
    }).join('');
  }

  /* ============================================================
     LAB
     ============================================================ */
  const LAB_PRESETS = {
    purchase: { oneOff: 10000, oneOffDay: 0, incomeDelta: 0, spendDelta: 0 },
    less: { oneOff: 0, oneOffDay: 0, incomeDelta: 0, spendDelta: -3000 },
    more: { oneOff: 0, oneOffDay: 0, incomeDelta: 0, spendDelta: 3000 },
    cut: { oneOff: 0, oneOffDay: 0, incomeDelta: -5000, spendDelta: 0 },
    raise: { oneOff: 0, oneOffDay: 0, incomeDelta: 5000, spendDelta: 0 }
  };
  function syncLabInputs() {
    const L = state.lab;
    if ($('#labOneOff')) $('#labOneOff').value = L.oneOff || 0;
    if ($('#labOneOffWhen')) $('#labOneOffWhen').value = String(L.oneOffDay || 0);
    if ($('#labIncome')) $('#labIncome').value = L.incomeDelta || 0;
    if ($('#labSpend')) $('#labSpend').value = L.spendDelta || 0;
    $$('#labPresets .chip').forEach((c) => {
      const p = LAB_PRESETS[c.dataset.preset];
      c.classList.toggle('on', !!p && p.oneOff === L.oneOff && p.oneOffDay === L.oneOffDay && p.incomeDelta === L.incomeDelta && p.spendDelta === L.spendDelta);
    });
  }
  function renderLab() {
    syncLabInputs();
    renderLabResults();
  }
  function renderLabResults() {
    const base = project({}), branch = project(state.lab);
    const L = state.lab;
    if (!base || !branch) {
      $('#labStats').innerHTML = statBlock('DAY 90', '—', 'cash not set') + statBlock('LOWEST POINT', '—', 'cash not set') + statBlock('MONTHLY SURPLUS', '—', 'cash not set');
      $('#labCaps').innerHTML = '';
      $('#labChart').innerHTML = emptyBox('Set your bank balance to run scenarios.');
      $('#labChart').innerHTML += '<div style="text-align:center;padding-bottom:20px"><button class="btn-lime" data-open-balances>SET BANK BALANCE</button></div>';
      $('#labNote').textContent = '';
      $('#labSub').textContent = '';
      return;
    }
    const dEnd = branch.endValue - base.endValue, dLow = branch.lowValue - base.lowValue, dSurplus = branch.monthlySurplus - base.baseMonthlySurplus;
    $('#labStats').innerHTML =
      statBlock('DAY 90 BALANCE', T.inr(branch.endValue), signedInr(dEnd) + ' vs base', dEnd < 0 ? 'neg' : (dEnd > 0 ? 'pos' : '')) +
      statBlock('LOWEST POINT', T.inr(branch.lowValue), dateLabel(branch.low.iso) + ' · ' + signedInr(dLow) + ' vs base') +
      statBlock('MONTHLY SURPLUS', T.inr(branch.monthlySurplus), signedInr(dSurplus) + ' / mo vs base', branch.monthlySurplus < 0 ? 'neg' : 'pos');
    $('#labSub').textContent = '90 days from ' + dateLabel(base.asOf.iso) + ' · base starts at ' + T.inr(base.cash);
    const changed = !!(L.oneOff || L.incomeDelta || L.spendDelta);
    $('#labCaps').innerHTML = '<span class="cap' + (changed ? '' : ' lime') + '"><span>BRANCH</span><b>' + (changed ? 'WHAT IF' : 'BASE') + '</b></span><span class="cap"><span>LOW</span><b>' + T.inrC(branch.lowValue) + '</b></span>';
    draw('labChart', (w) => C.projection(w, {
      height: 322, labels: base.points.map((x) => x.iso), buffer: base.buffer,
      series: [
        { name: 'Base', color: 'var(--ink)', values: base.points.map((x) => x.value), fill: false, width: 2.4, markLow: false },
        { name: 'Branch', color: changed ? 'var(--ch2)' : 'var(--faint)', values: branch.points.map((x) => x.value), fill: true, width: 3, dash: changed ? '' : '3 5', markLow: changed, endLabel: 'BRANCH' }
      ]
    }));
    let note = '';
    if (!changed) note = 'This is the base case. Change a number or pick a preset to see what moves.';
    else {
      const bits = [];
      if (L.oneOff) bits.push('a ' + T.inr(L.oneOff) + ' purchase ' + (L.oneOffDay ? 'in ' + L.oneOffDay + ' days' : 'today'));
      if (L.incomeDelta) bits.push((L.incomeDelta > 0 ? 'income up ' : 'income down ') + T.inr(Math.abs(L.incomeDelta)) + ' a month');
      if (L.spendDelta) bits.push((L.spendDelta > 0 ? 'spending up ' : 'spending down ') + T.inr(Math.abs(L.spendDelta)) + ' a month');
      note = 'With ' + bits.join(', ') + ', the 90-day balance ' + (dEnd < 0 ? 'falls' : 'rises') + ' by ' + T.inr(Math.abs(dEnd)) + ' to ' + T.inr(branch.endValue) + '. The lowest point ' + (dLow < 0 ? 'drops' : 'improves') + ' by ' + T.inr(Math.abs(dLow)) + ' to ' + T.inr(branch.lowValue) + ' on ' + dateLabel(branch.low.iso) + '.';
    }
    $('#labNote').textContent = note;
  }
  function setLabPreset(name) {
    const p = LAB_PRESETS[name]; if (!p) return;
    state.lab = Object.assign({}, p);
    syncLabInputs(); renderLabResults();
  }

  /* ============================================================
     BOOKS
     ============================================================ */
  const OUTCOME_LABEL = {
    exact_1to1: 'Exact 1:1', exact_1B_2C: '1 bank = 2 Cashew', exact_1B_3C: '1 bank = 3 Cashew',
    exact_2B_1C: '2 bank = 1 Cashew', exact_3B_1C: '3 bank = 1 Cashew', near_1to1: 'Near 1:1',
    shared_1C_1K: 'Shared: 1 own + 1 credit', shared_1C_2K: 'Shared: 1 own + 2 credits', shared_unfunded: 'Unfunded partner share',
    covered_by_credit: 'Repaid by credit', missing_own_spend: 'Missing own spend added', unmatched_credit: 'Unmatched credit',
    internal_transfer: 'Own-account transfer', credit_card_payment: 'Credit-card settlement', salary: 'Salary', salary_income: 'Salary',
    one_off_income: 'One-off income', bank_interest: 'Bank interest', added_bank_interest: 'Bank interest added',
    bank_charge: 'Bank charge', added_bank_charge: 'Bank charge added', atm_cash: 'ATM cash withdrawal', added_atm_gifts: 'ATM cash added',
    pass_through_loan: 'Loan pass-through', pass_through_membership: 'Membership pass-through',
    reversal: 'Reversal'
  };
  const outcomeLabel = (o) => {
    if (String(o || '').indexOf('invest') >= 0) return 'Investment flow';
    return OUTCOME_LABEL[o] || String(o || '—').replace(/_/g, ' ');
  };
  function getBooksData() {
    if (!state.books || !Array.isArray(state.books.ledger)) return null;
    const base = T.buildBooks(state.books.ledger); if (!base) return null;
    const summary = state.books.summary || null;
    const ident = summary && summary.matching && summary.matching.identity ? summary.matching.identity : base.identity;
    const matched = summary && summary.matching && summary.matching.matched ? summary.matching.matched : null;
    const residual = summary && summary.matching && summary.matching.residual_bank ? summary.matching.residual_bank : null;
    return { base, summary, ident, matched, residual, source: state.books.source || 'ledger', name: state.books.name || 'bank reconciliation ledger' };
  }
  function renderBooks() {
    const data = getBooksData();
    const head = $('#booksHeadActions');
    if (data) {
      head.innerHTML = '<button class="btn-ghost" id="booksPick">' + (data.source === 'bundled' ? 'REPLACE BANK LEDGER' : 'LOAD ANOTHER LEDGER') + '</button>' + (data.source === 'bundled' ? '' : '<button class="btn-ghost btn-danger" id="booksClear">CLEAR</button>');
    } else {
      head.innerHTML = '<button class="btn-lime" id="booksPick">LOAD BANK LEDGER</button>';
    }
    const pick = $('#booksPick'); if (pick) pick.onclick = () => $('#filePickLedger').click();
    const clear = $('#booksClear'); if (clear) clear.onclick = clearLedger;
    const body = $('#booksBody');
    if (!data) {
      const m = ensureModel(), st = T.datasetStats(m.tx);
      const accounts = {};
      m.tx.forEach((t) => { if (t.kind === 'transfer') return; const a = accounts[t.account || 'Bank'] || (accounts[t.account || 'Bank'] = { n: 0, spend: 0, income: 0 }); a.n++; if (t.kind === 'spend') a.spend += -t.amount; if (t.kind === 'income') a.income += t.amount; });
      const accRows = Object.keys(accounts).map((k) => '<div class="lrow"><div class="lm">' + esc(k) + '<span class="mut"> · ' + accounts[k].n + ' rows</span></div><div class="la">' + T.inr(accounts[k].spend) + '<small>spent' + (accounts[k].income ? ' · ' + T.inr(accounts[k].income) + ' in' : '') + '</small></div></div>').join('');
      body.innerHTML =
        '<div class="books-empty grid">' +
          '<div class="books-empty-copy c7">' +
            '<div class="eyebrow">Cashew-only books</div><h2>The flow is here. The bank proof is one file away.</h2>' +
            '<p>Cashew records your side of each bill. Drop the companion <b>bank-reconciliation ledger CSV</b> (the one your reconciliation script writes) to verify every bank debit against it, see partner credits, and surface what needs review.</p>' +
            '<div class="drop" id="ledgerDrop"><div class="dt">Drop the bank ledger CSV</div><div class="ds">or click to choose · bank-reconciliation-…csv · stays in this browser</div></div>' +
            '<div class="books-steps"><div><b>1</b><span>Compare</span><small>every bank debit vs Cashew own share</small></div><div><b>2</b><span>Flag</span><small>unfunded shares, unmatched credits, review items</small></div><div><b>3</b><span>Reconcile</span><small>see the identity close to ₹0.00</small></div></div>' +
          '</div>' +
          '<aside class="card c5">' +
            '<div class="chead"><div><h3>Cashew side</h3><div class="sub">' + (state.profile.verifiedStart ? 'verified rows from ' + dateLabel(state.profile.verifiedStart) : 'all rows in the current CSV') + '</div></div></div>' +
            '<div class="cbody">' +
              '<div class="ebook-nums"><div><span>VERIFIED ROWS</span><b>' + T.num(m.tx.length) + '</b></div><div><span>SPENT</span><b>' + T.inrC(st.spend) + '</b></div><div><span>INCOME</span><b>' + T.inrC(st.income) + '</b></div><div><span>INVESTED</span><b>' + T.inrC(m.totals.invested) + '</b></div></div>' +
              accRows +
              (legacyHiddenCount() > 0 ? '<div class="dnote" style="margin-top:12px">' + legacyHiddenCount() + ' legacy rows before the verified start are hidden from verified books.</div>' : '') +
            '</div>' +
          '</aside>' +
        '</div>';
      wireLedgerDrop();
      return;
    }

    const base = data.base, ident = data.ident, comps = ident.components || {};
    const direct = ident.direct_bank_abs || base.directBankAbs;
    const own = comps.matched_cashew_own_shares_abs || 0, credits = comps.partner_credits_used_abs || 0, unf = comps.unfunded_partner_shares_flagged_abs || 0, tol = comps.tolerance_residual_signed || 0, miss = comps.missing_own_spend_added_abs || 0;
    const role = (bank) => (state.profile.accountRoles && state.profile.accountRoles[bank]) || '';
    const accCards = base.accounts.map((a) =>
      '<article class="card c6 book-account"><div class="account-top"><div><div class="eyebrow">' + esc(a.bank) + '</div><h3>' + (role(a.bank) ? esc(role(a.bank)) : 'Bank account') + '</h3></div><div class="account-close"><span>CLOSING</span><b>' + T.inr(a.closing || 0) + '</b></div></div>' +
      '<div class="account-meta"><span>' + dateLabel(a.firstDate) + ' → ' + dateLabel(a.lastDate) + '</span><span>' + T.num(a.rows) + ' rows</span></div>' +
      '<div class="account-nums"><div><span>OPENING</span><b>' + (a.opening == null ? '—' : T.inr(a.opening)) + '</b></div><div><span>CLOSING</span><b>' + T.inr(a.closing || 0) + '</b></div><div><span>NET MOVE</span><b class="' + (a.net >= 0 ? 'pos' : 'neg') + '">' + signedInr(a.net) + '</b></div></div></article>'
    ).join('');
    const periodFirst = base.firstDate, periodLast = base.lastDate;
    const segs = [
      { name: 'Cashew own shares', value: own, color: 'var(--pos)' },
      { name: 'Partner credits used', value: credits, color: 'var(--blue)' },
      { name: 'Unfunded partner shares', value: unf, color: 'var(--amber)' },
      { name: 'Tolerance', value: Math.max(0, tol), color: 'var(--faint)' },
      { name: 'Missing own spend added', value: miss, color: 'var(--ch2)' }
    ];
    const compRows = [
      ['Cashew own shares matched', data.matched ? T.num(data.matched.cashew_rows) + ' rows' : '—', own, 'var(--pos)'],
      ['Partner credits used (not income)', data.matched ? T.num(data.matched.credits_used_n) + ' credits' : '—', credits, 'var(--blue)'],
      ['Unfunded partner shares — review', data.matched ? T.num(data.matched.unfunded_partner_share_n) + ' items' : T.num(base.counts.unfunded) + ' items', unf, 'var(--amber)'],
      ['Tolerance in matched pairs', 'rounding / fee gaps', tol, 'var(--faint)'],
      ['Missing own spend added', data.residual ? T.num(data.residual.added_missing_own_n) + ' rows' : T.num(base.counts.missing) + ' rows', miss, 'var(--ch2)']
    ].map((r) => '<div class="idrow"><span class="sw" style="background:' + r[3] + '"></span><div class="idmain"><b>' + esc(r[0]) + '</b><small>' + esc(r[1]) + '</small></div><div class="idval">' + T.inr(r[2]) + '</div></div>').join('');

    const topOut = base.outcomes.slice().sort((a, b) => b.n - a.n).slice(0, 10);
    const maxOut = topOut.length ? topOut[0].n : 1;
    const outRows = topOut.map((o) => '<div class="drow"><span class="dn" title="' + esc(o.outcome) + '">' + esc(outcomeLabel(o.outcome)) + '</span><span class="dtrack"><i style="width:' + (o.n / maxOut * 100).toFixed(1) + '%;background:var(--muted)"></i></span><span class="da" title="net ' + esc(T.inr(o.sum)) + '">' + T.num(o.n) + '</span></div>').join('');

    const filt = state.booksFilter || 'unfunded';
    const isDirect = (r) => r.flag === 'direct_debit' || r.flag === 'metro_topup';
    const filters = [
      { id: 'unfunded', label: 'Unfunded shares', count: base.counts.unfunded, test: (r) => r.outcome === 'shared_unfunded' },
      { id: 'covered', label: 'Repaid pass-through', count: base.counts.coveredDirect, test: (r) => isDirect(r) && r.outcome === 'covered_by_credit' },
      { id: 'credits', label: 'Unmatched credits', count: base.counts.unmatchedCredits, test: (r) => r.flag === 'other_credit' && r.outcome === 'unmatched_credit' },
      { id: 'missing', label: 'Added spends', count: base.counts.missing, test: (r) => r.outcome === 'missing_own_spend' },
      { id: 'flagged', label: 'All flagged', count: base.counts.flagged, test: (r) => r.review && !/cashback/i.test(r.review) }
    ];
    const activeF = filters.find((f) => f.id === filt) || filters[0];
    const qrows = base.rows.filter(activeF.test).sort((a, b) => Math.abs(b.amount) - Math.abs(a.amount) || (a.date < b.date ? 1 : -1));
    const shown = qrows.slice(0, state.booksLimit);
    const chips = filters.map((f) => '<button class="chip' + (f.id === activeF.id ? ' on' : '') + '" data-book-chip="' + f.id + '">' + esc(f.label) + ' · ' + T.num(f.count) + '</button>').join('');
    const qrowsHtml = shown.length ? shown.map((r) => {
      const amt = r.amount < 0 ? T.inr(r.amount) : '+' + T.inr(r.amount);
      const sub = [r.bank, r.date, r.narration ? r.narration.replace(/\s+/g, ' ').slice(0, 110) : ''].filter(Boolean).join(' · ');
      return '<div class="book-rrow"><div class="br-main"><div class="br-top"><b>' + esc(r.bank_ref) + '</b><span class="tag">' + esc(outcomeLabel(r.outcome)) + '</span><span class="br-date">' + esc(r.date) + '</span></div>' +
        (r.review ? '<div class="br-review">' + esc(r.review) + '</div>' : '') +
        '<div class="br-sub">' + esc(sub) + '</div></div><div class="br-amt ' + (r.amount > 0 ? 'pos' : '') + '">' + amt + '</div></div>';
    }).join('') : emptyBox('Nothing in this review filter.');
    const more = qrows.length > shown.length ? '<button class="btn-ghost more" id="booksMore">SHOW ' + Math.min(25, qrows.length - shown.length) + ' MORE</button>' : '';

    body.innerHTML =
      '<div class="books-bar"><div><span class="eyebrow">' + (data.source === 'bundled' ? 'LOCAL RECONCILIATION' : 'BANK LEDGER') + '</span><b>' + esc(data.name) + '</b></div>' +
        '<div class="books-bar-meta">' + T.num(base.rows.length) + ' ledger rows · ' + dateLabel(periodFirst) + ' → ' + dateLabel(periodLast) + '</div></div>' +
      '<div class="stat-row stat-row-4">' +
        statBlock('COMBINED CLOSING', T.inr(base.combinedClosing), base.accounts.length + ' bank account' + (base.accounts.length === 1 ? '' : 's')) +
        statBlock('NET MOVEMENT', signedInr(base.netMovement), 'all accounts, all rows') +
        statBlock('DIRECT BANK SPEND', T.inr(direct), 'debits + metro top-ups') +
        statBlock('UNEXPLAINED DIFFERENCE', T.inr(ident.difference || 0), 'reconciled', Math.abs(ident.difference || 0) < 0.011 ? 'pos' : 'neg') +
      '</div>' +
      '<div class="grid books-grid">' + accCards + '</div>' +
      '<div class="grid" style="margin-top:16px">' +
        '<article class="card c7">' +
          '<div class="chead"><div><h3>What the bank debits became</h3><div class="sub">every direct bank debit is matched, flagged or added</div></div><div class="caps"><span class="cap lime"><span>DIRECT</span><b>' + T.inrC(direct) + '</b></span></div></div>' +
          '<div class="use-wrap" style="margin-top:0"><div class="use-bar">' + segs.filter((s) => s.value > 0).map((s) => '<i style="width:' + (s.value / Math.max(1, segs.reduce((a, x) => a + x.value, 0)) * 100).toFixed(2) + '%;background:' + s.color + '" title="' + esc(s.name + ' · ' + T.inr(s.value)) + '"></i>').join('') + '</div></div>' +
          '<div class="idrows">' + compRows + '</div>' +
        '</article>' +
        '<article class="card c5">' +
          '<div class="chead"><div><h3>Rows by outcome</h3><div class="sub">all ledger rows · bank debits, credits and excluded flows</div></div></div>' +
          '<div class="cbody outcome-list">' + outRows + '</div>' +
        '</article>' +
        '<article class="card c12">' +
          '<div class="chead"><div><h3>Review queue</h3><div class="sub">items worth a human look before trusting the totals</div></div><div class="ledger-count" style="margin:0">' + T.num(qrows.length) + ' item' + (qrows.length === 1 ? '' : 's') + '</div></div>' +
          '<div class="chips" style="margin-bottom:6px">' + chips + '</div>' +
          '<div class="cbody">' + qrowsHtml + more + '</div>' +
        '</article>' +
      '</div>';

    $$('#booksBody [data-book-chip]').forEach((b) => (b.onclick = () => { state.booksFilter = b.dataset.bookChip; state.booksLimit = 25; renderBooks(); }));
    const moreBtn = $('#booksMore'); if (moreBtn) moreBtn.onclick = () => { state.booksLimit += 25; renderBooks(); };
  }
  function wireLedgerDrop() {
    const dz = document.getElementById('ledgerDrop'); if (!dz) return;
    dz.onclick = () => $('#filePickLedger').click();
    dz.ondragover = (e) => { e.preventDefault(); dz.classList.add('over'); };
    dz.ondragleave = () => dz.classList.remove('over');
    dz.ondrop = (e) => { e.preventDefault(); dz.classList.remove('over'); if (e.dataTransfer.files && e.dataTransfer.files[0]) handleLedgerFile(e.dataTransfer.files[0]); };
  }
  async function handleLedgerFile(file) {
    try {
      const text = await file.text();
      const ledger = T.csvToLedger(text);
      state.books = { ledger, name: file.name, source: 'upload', summary: null };
      state.booksFilter = 'unfunded'; state.booksLimit = 25;
      try { await T.store.set('booksLedger', state.books); } catch (e) { /* ignore */ }
      renderBooks(); toast('Bank ledger loaded · ' + T.num(ledger.length) + ' rows');
    } catch (e) { toast('Ledger failed: ' + e.message, true); }
  }
  async function clearLedger() {
    state.books = null; state.booksFilter = 'unfunded'; state.booksLimit = 25;
    try { await T.store.set('booksLedger', null); } catch (e) { /* ignore */ }
    renderBooks(); toast('Bank ledger cleared');
  }

  /* ============================================================
     WEALTH
     ============================================================ */
  function investmentFlows() {
    const rows = [];
    if (state.books && Array.isArray(state.books.ledger)) {
      state.books.ledger.forEach((r) => {
        // A bank debit is a contribution (+); a credit back from the broker is a withdrawal (−).
        if (String(r.flag).indexOf('invest') >= 0) rows.push({ date: String(r.date).slice(0, 10), amount: -(+r.amount) });
      });
    }
    if (!rows.length) {
      ensureModel().investedAll.forEach((t) => rows.push({ date: t.date, amount: -t.amount }));
    }
    return rows.sort((a, b) => (a.date < b.date ? -1 : 1));
  }
  function renderWealth() {
    const m = ensureModel();
    const cash = numOrNull(state.profile.cash);
    const cashewInvested = m.totals.invested;
    const invested = numOrNull(state.profile.invested) != null ? +state.profile.invested : cashewInvested;
    const value = numOrNull(state.profile.investments);
    const receivable = numOrNull(state.profile.receivable) != null ? +state.profile.receivable : m.owedTotal;
    const due = Math.max(0, num(state.profile.creditDue));
    const valueForNet = value != null ? value : invested;
    const hasPosition = cash != null || value != null || numOrNull(state.profile.invested) != null || numOrNull(state.profile.receivable) != null || cashewInvested > 0 || m.owedTotal > 0;
    const net = (cash || 0) + valueForNet + receivable - due;
    const el = $('#wealthNum'); el.classList.remove('unset', 'neg');
    if (!hasPosition) {
      el.textContent = '—'; el.classList.add('unset');
      $('#wealthSub').innerHTML = '<span class="hero-tag">Add cash, investments and receivables to see your net worth.</span>';
    } else {
      el.textContent = T.inr(net); if (net < 0) el.classList.add('neg');
      const sub = [];
      if (value != null && invested > 0) sub.push('<span class="pill ' + (value - invested >= 0 ? 'good' : 'bad') + '">' + brokerLabel() + ' ' + signedInr(value - invested) + ' vs invested</span>');
      if (state.profile.bankAsOf) sub.push('<span class="pill">AS OF ' + String(state.profile.bankAsOf).slice(8, 10) + ' ' + MON[+String(state.profile.bankAsOf).slice(5, 7) - 1] + ' ' + String(state.profile.bankAsOf).slice(0, 4) + '</span>');
      if (due > 0) sub.push('<span class="pill">CARD DUE ' + T.inr(due) + '</span>');
      $('#wealthSub').innerHTML = sub.join('');
    }
    fitBig(el, 172, 72);

    const rows = [
      stmtRow('CASH IN BANK', cash == null ? 'Not set' : T.inr(cash), 'liquid', ''),
      stmtRow(brokerLabel().toUpperCase(), T.inr(valueForNet), value != null ? 'manual mark' : 'at cost', ''),
      stmtRow('RECEIVABLE', T.inr(receivable), numOrNull(state.profile.receivable) != null ? 'manual mark' : 'Cashew owed rows', ''),
      stmtRow('CREDIT CARD DUE', due > 0 ? '−' + T.inr(due) : T.inr(0), due > 0 ? 'liability' : 'nothing due', due > 0 ? 'red' : ''),
      stmtRow('= NET WORTH', hasPosition ? T.inr(net) : '—', hasPosition ? 'assets less card due' : 'set balances', hasPosition && net >= 0 ? 'lime' : '')
    ];
    $('#wealthSide').innerHTML = rows.join('');

    const segs = [
      { name: 'Cash', value: Math.max(0, cash || 0), color: 'var(--blue)' },
      { name: brokerLabel(), value: Math.max(0, valueForNet), color: 'var(--c-investments)' },
      { name: 'Receivable', value: Math.max(0, receivable), color: 'var(--c-owed)' }
    ];
    if (due > 0) segs.push({ name: 'Card due', value: -due, color: 'var(--neg)' });
    const barSegs = segs.filter((s) => s.value > 0);
    if (barSegs.length) renderUseBar('wealthBar', 'wealthBarLegend', barSegs);
    else { $('#wealthBar').innerHTML = '<span class="use-empty">Set balances to see what your net worth is made of.</span>'; $('#wealthBarLegend').innerHTML = ''; }
    if (due > 0) $('#wealthBarLegend').innerHTML += '<span><i style="background:var(--neg)"></i>Card due <b>−' + T.inr(due) + '</b></span>';

    /* bridge */
    const hasInvest = invested > 0 || value != null;
    $('#wealthBridgeTitle').textContent = brokerLabel() + ' bridge';
    if (!hasInvest) {
      $('#wealthBridgeSub').textContent = 'how net contributions compare with the current mark';
      $('#wealthBridgeCaps').innerHTML = '';
      $('#wealthBridge').innerHTML = emptyBox('Add an investment value or an Investments row to see the bridge.') + '<div style="text-align:center;padding-bottom:16px"><button class="btn-lime" data-open-balances>SET BALANCES</button></div>';
    } else {
      const marked = value != null;
      const endVal = marked ? value : invested;
      $('#wealthBridgeSub').textContent = marked ? 'net contributions vs your manual mark · ' + brokerLabel() : 'at cost until you add a current value';
      $('#wealthBridgeCaps').innerHTML = '<span class="cap"><span>INVESTED</span><b>' + T.inrC(invested) + '</b></span>' + (marked ? '<span class="cap ' + (value >= invested ? 'lime' : '') + '"><span>' + (value >= invested ? 'GAIN' : 'LOSS') + '</span><b>' + T.inrC(Math.abs(value - invested)) + '</b></span>' : '<span class="cap"><span>MARK</span><b>not set</b></span>');
      draw('wealthBridge', (w) => C.bridge(w, {
        start: invested, end: endVal, startLabel: 'Invested', endLabel: marked ? 'Marked value' : 'At cost',
        note: marked ? 'manual mark' : 'value not set', height: 200
      }));
    }

    /* flows */
    const flows = investmentFlows();
    if (!flows.length) {
      $('#wealthFlowSub').textContent = 'no investment flows found yet';
      $('#wealthFlows').innerHTML = emptyBox('Nothing recorded under Investments or in a bank ledger.');
    } else {
      const total = flows.reduce((a, f) => a + f.amount, 0);
      const byMonth = {};
      flows.forEach((f) => { const k = f.date.slice(0, 7); byMonth[k] = (byMonth[k] || 0) + f.amount; });
      const keys = Object.keys(byMonth).sort();
      let y = +keys[0].slice(0, 4), mi = +keys[0].slice(5, 7) - 1;
      const series = [], labels = [];
      for (let g = 0; g < 240; g++) {
        const k = T.ym(y, mi); labels.push(MON[mi]); series.push(byMonth[k] || 0);
        if (k === keys[keys.length - 1]) break;
        mi++; if (mi > 11) { mi = 0; y++; }
      }
      $('#wealthFlowSub').textContent = T.num(flows.length) + ' bank flow' + (flows.length === 1 ? '' : 's') + ' · net ' + T.inr(total) + ' invested';
      $('#wealthFlows').innerHTML = '<div class="flow-total"><span>NET CONTRIBUTED</span><b>' + T.inr(total) + '</b></div><div id="wealthFlowChart"></div><div class="dnote" style="margin-top:8px">' + dateLabel(flows[0].date) + ' → ' + dateLabel(flows[flows.length - 1].date) + ' · monthly net: added above zero, withdrawn below</div>';
      draw('wealthFlowChart', (w) => C.barsSigned(w, {
        values: series, labels, height: 210, posColor: 'var(--c-investments)', negColor: 'var(--neg)', highlight: [series.length - 1],
        tips: series.map((v, i) => labels[i] + ' · ' + (v >= 0 ? 'added ' : 'withdrew ') + T.inr(Math.abs(v)))
      }));
    }

    /* owed */
    $('#wealthOwedCaps').innerHTML = '<span class="cap"><span>OUTSTANDING</span><b>' + T.inr(m.owedTotal) + '</b></span>';
    $('#wealthOwed').innerHTML = m.owedAll.length ? m.owedAll.map((t) => {
      const col = t.cat === 'Loan' ? 'var(--c-loan)' : 'var(--c-refundable)';
      const sec = T.secondary(t);
      return '<div class="lrow"><div class="lm"><span class="dot" style="background:' + col + '"></span>' + esc(T.primary(t)) + '<span class="mut"> · ' + t.cat + '</span></div><div class="la" style="color:' + col + '">' + T.inr(-t.amount) + '<small>' + t.d + ' ' + MON[t.mi] + ' ' + t.y + '</small></div>' + (sec ? '<div class="ls">' + esc(sec) + '</div>' : '') + '</div>';
    }).join('') : emptyBox('Nothing outstanding in Cashew.');

    /* notes */
    const notes = [
      ['Cash in bank', cash == null ? 'not set' : T.inr(cash), state.profile.bankAsOf ? 'copied from bank balance as of ' + dateLabel(state.profile.bankAsOf) : 'derived from your latest row date'],
      ['Investments', value == null ? 'at cost' : 'manual mark', value == null ? 'no current value set yet' : 'current value is a manual mark; not a live quote'],
      ['Receivable', numOrNull(state.profile.receivable) != null ? 'manual mark' : 'Cashew rows', numOrNull(state.profile.receivable) != null ? 'taken from your balances, not Cashew' : 'Loan + Refundable rows in the verified books'],
      ['Credit card', due === 0 ? 'nothing due' : T.inr(due), 'subtracted from net worth'],
      ['Verified books', state.profile.verifiedStart ? 'from ' + dateLabel(state.profile.verifiedStart) : 'all rows', legacyHiddenCount() > 0 ? legacyHiddenCount() + ' earlier rows hidden' : 'no rows hidden']
    ];
    $('#wealthNotes').innerHTML = notes.map((r) => '<div class="lrow"><div class="lm">' + esc(r[0]) + '<span class="mut"> · ' + esc(r[2]) + '</span></div><div class="la" style="font-size:14px">' + esc(r[1]) + '</div></div>').join('');
  }

  /* ============================================================
     REVIEW
     ============================================================ */
  function renderReview() {
    const m = state.model, key = state.cur, b = m.byMonth[key], kp = keyParts(key), prev = m.prevWithData(key);
    const legacy = legacyHiddenCount();
    $('#reviewKicker').innerHTML = 'VERIFIED BOOKS <span class="dot"></span> ' + m.months.length + ' MONTHS <span class="dot"></span> ' + m.dataMonths().length + ' WITH DATA' + (legacy > 0 ? ' <span class="dot"></span> ' + legacy + ' LEGACY HIDDEN' : '');
    $('#reviewMonth').textContent = MONF[kp.mi] + ' ' + kp.y;
    $$('#rDecodeSeg button').forEach((btn) => btn.setAttribute('aria-pressed', String((btn.dataset.dec === '1') === !!state.settings.decoded)));

    if (!b.hasData) {
      $('#reviewPills').innerHTML = '<span class="pill">No entries recorded</span>';
      $('#reviewStats').innerHTML = '';
      $('#reviewFlags').innerHTML = '';
      renderReviewFlow(); renderReviewWhere(); renderReviewRhythm(); renderReviewTrend(); renderReviewExceptions(); renderLedger();
      return;
    }
    let pills = '';
    const tr = m.trailing(key, 3);
    if (tr) {
      const exp = tr * (b.lastDay / b.dim), d = (b.spend - exp) / exp * 100;
      pills += '<span class="pill ' + (d <= 0 ? 'good' : 'bad') + '" title="Expected spend by day ' + b.lastDay + ' at your 3-month average"><span class="ar">' + (d >= 0 ? '▲' : '▼') + '</span>' + Math.abs(d).toFixed(0) + '% vs 3-mo pace ' + T.inr(exp) + '</span>';
    }
    if (prev && prev.spend > 0) {
      const days = Math.min(b.lastDay, prev.dim); let pc = 0;
      for (let i = 0; i < days; i++) pc += prev.daily[i] || 0;
      if (pc > 0) { const d = (b.spend - pc) / pc * 100; if (isFinite(d)) pills += '<span class="pill" title="Same number of days, ' + prev.label + '">' + (d >= 0 ? '▲' : '▼') + ' ' + Math.abs(d).toFixed(0) + '% vs ' + prev.short + ' same days</span>'; }
    }
    pills += '<span class="pill">AVG ' + T.inr(b.avgDay) + ' / DAY</span><span class="pill">' + b.count + ' ENTRIES</span>';
    $('#reviewPills').innerHTML = pills;
    $('#reviewStats').innerHTML =
      statBlock('INCOME', T.inr(b.income), '') + statBlock('SPENT', T.inr(b.spend), b.spendN + ' txns') +
      statBlock('KEPT', T.inr(b.kept), Math.round(b.rate * 100) + '% of income', b.kept >= 0 ? 'pos' : 'neg') +
      statBlock('INVESTED', T.inr(b.invested), b.invested > 0 ? 'from bank' : '—');

    /* review flags */
    const otherRows = b.txs.filter((t) => t.kind === 'spend' && t.cat === 'Other');
    const otherSum = otherRows.reduce((s, t) => s + -t.amount, 0);
    const books = getBooksData();
    let flags;
    if (books) {
      const ident = books.ident, comps = ident.components || {};
      const base = books.base;
      const unmatched = base.rows.filter((r) => r.flag === 'other_credit' && r.outcome === 'unmatched_credit').reduce((s, r) => s + r.amount, 0);
      const covered = base.rows.filter((r) => (r.flag === 'direct_debit' || r.flag === 'metro_topup') && r.outcome === 'covered_by_credit').reduce((s, r) => s + Math.abs(r.amount), 0);
      flags = [
        { label: 'Other this month', value: T.inr(otherSum), sub: otherRows.length + ' rows to categorise' },
        { label: 'Unfunded partner shares', value: T.inr(comps.unfunded_partner_shares_flagged_abs || 0), sub: (base.counts.unfunded || 0) + ' items · receivable / review', action: 'books', filter: 'unfunded' },
        { label: 'Unmatched credits', value: T.inr(unmatched), sub: (base.counts.unmatchedCredits || 0) + ' credits · not income', action: 'books', filter: 'credits' },
        { label: 'Repaid pass-throughs', value: T.inr(covered), sub: (base.counts.coveredDirect || 0) + ' bank debits · net zero', action: 'books', filter: 'covered' }
      ];
    } else {
      const recs = activeRecurring(asOfInfo()).reduce((s, r) => s + r.avg, 0);
      const top = m.topSpends(key, 1)[0];
      flags = [
        { label: 'Other this month', value: T.inr(otherSum), sub: otherRows.length + ' rows to categorise' },
        { label: 'Recurring obligations', value: T.inr(recs), sub: activeRecurring(asOfInfo()).length + ' active items / month' },
        { label: 'Owed to you', value: T.inr(m.owedTotal), sub: m.owedAll.length + ' open rows in Cashew' },
        { label: 'Largest spend', value: top ? T.inr(top.v) : '—', sub: top ? T.primary(top.t) : 'nothing this month' }
      ];
    }
    $('#reviewFlags').innerHTML = flags.map((f) => {
      const inner = '<div class="k">' + esc(f.label) + '</div><div class="v">' + f.value + '</div><div class="s">' + esc(f.sub) + '</div>';
      return f.action ? '<button class="flag" data-goto="' + f.action + '" data-book-filter="' + (f.filter || '') + '">' + inner + '</button>' : '<div class="flag">' + inner + '</div>';
    }).join('');

    renderReviewFlow(); renderReviewWhere(); renderReviewRhythm(); renderReviewTrend(); renderReviewExceptions(); renderLedger();
  }

  function renderReviewFlow() {
    const m = state.model, key = state.cur, b = m.byMonth[key];
    $('#rSankeySub').textContent = state.settings.decoded ? 'decoded categories · overlay on' : 'Cashew categories · overlay off';
    if (!b.hasData) {
      $('#rSankey').innerHTML = emptyBox('No income recorded this month.'); $('#rWaterfall').innerHTML = emptyBox('Nothing to flow.');
      $('#rSankeyCaps').innerHTML = ''; $('#rWfCaps').innerHTML = ''; return;
    }
    const cats = b.catList.slice();
    const top = cats.slice(0, 6), rest = cats.slice(6);
    const targets = top.map((c) => ({ name: c.cat, value: c.value, color: T.catVar(c.cat) }));
    if (rest.length) targets.push({ name: 'Other categories', value: rest.reduce((s, c) => s + c.value, 0), color: 'var(--c-other)', sub: rest.length + ' more' });
    const out = b.spend + Math.max(0, b.parked) + Math.max(0, b.invested) + Math.max(0, b.owed);
    const drawdown = Math.max(0, out - b.income);
    const unspent = Math.max(0, b.unspent);
    if (b.parked > 0) targets.push({ name: 'Parked', value: b.parked, color: 'var(--c-savings)', sub: 'savings' });
    if (b.invested > 0) targets.push({ name: 'Invested', value: b.invested, color: 'var(--c-investments)', sub: 'from bank' });
    if (b.owed > 0) targets.push({ name: 'Owed to you', value: b.owed, color: 'var(--c-owed)', sub: 'loans / refundables' });
    if (unspent > 0) targets.push({ name: 'Unspent', value: unspent, color: 'var(--g-unspent)', sub: 'left in account' });
    targets.sort((a, b2) => b2.value - a.value);
    draw('rSankey', (w) => C.sankey(w, { source: { name: 'INCOME', value: b.income }, drawdown, targets }));
    $('#rSankeyCaps').innerHTML = '<span class="cap lime"><span>KEPT</span><b>' + (b.income ? Math.round(b.rate * 100) : 0) + '%</b></span><span class="cap"><span>INVESTED</span><b>' + T.inrC(b.invested) + '</b></span>';

    const g = m.groupsOf(b);
    const funds = b.income + drawdown;
    const steps = [
      { label: drawdown > 0 ? 'Funds' : 'Income', value: funds, total: true },
      { label: 'Essentials', value: -(g.Essentials || 0), color: 'var(--g-essentials)' },
      { label: 'Lifestyle', value: -(g.Lifestyle || 0), color: 'var(--g-lifestyle)' }
    ];
    if (b.owed > 0) steps.push({ label: 'Owed', value: -b.owed, color: 'var(--g-owed)' });
    if (b.parked > 0) steps.push({ label: 'Saved', value: -b.parked, color: 'var(--g-parked)' });
    if (b.invested > 0) steps.push({ label: 'Invested', value: -b.invested, color: 'var(--c-investments)' });
    steps.push({ label: 'Unspent', value: Math.max(0, funds - out), total: true });
    draw('rWaterfall', (w) => C.waterfall(w, { steps }));
    $('#rWfCaps').innerHTML = '<span class="cap"><span>SAVED</span><b>' + T.inrC(b.kept) + '</b></span>';
  }

  function renderReviewWhere() {
    const m = state.model, key = state.cur, b = m.byMonth[key], prev = m.prevWithData(key);
    $('#rCatSub').textContent = prev ? 'share of spend · change vs ' + shortDate(prev) : 'share of spend';
    if (!b.hasData || !b.catList.length) {
      $('#rCatBars').innerHTML = emptyBox('No spending recorded this month.');
      $('#rTopItems').innerHTML = emptyBox('Nothing here.'); $('#rTreemap').innerHTML = emptyBox('Nothing to map.');
      $('#rCatCaps').innerHTML = ''; $('#rTreeCaps').innerHTML = '';
    } else {
      const max = b.catList[0].value || 1;
      $('#rCatCaps').innerHTML = '<span class="cap"><span>TOP</span><b>' + esc(b.catList[0].cat) + '</b></span><span class="cap"><span>SHARE</span><b>' + Math.round(b.catList[0].value / b.spend * 100) + '%</b></span>';
      $('#rCatBars').innerHTML = b.catList.map((c) => {
        const col = T.catVar(c.cat), pv = prev ? (prev.cats[c.cat] || 0) : 0;
        let dTxt = '—', dCls = 'flat';
        if (prev && pv > 0) { const d = (c.value - pv) / pv * 100; dTxt = (d >= 0 ? '▲' : '▼') + ' ' + Math.abs(d).toFixed(0) + '%'; dCls = d > 0.5 ? 'up' : (d < -0.5 ? 'down' : 'flat'); }
        return '<div class="barrow"><span class="sw" style="background:' + col + '"></span><div class="bl"><div class="bl-top"><span class="bn">' + esc(c.cat) + '</span><span class="bv">' + T.inr(c.value) + '</span></div><div class="btrack"><i style="width:' + (c.value / max * 100).toFixed(1) + '%;background:' + col + '"></i></div></div><span class="bs">' + (b.spend > 0 ? Math.round(c.value / b.spend * 100) : 0) + '%</span><span class="bd ' + dCls + '">' + dTxt + '</span></div>';
      }).join('');
      const items = Object.keys(b.titles).map((k) => b.titles[k]).sort((x, y) => y.value - x.value).slice(0, 8);
      $('#rTopItems').innerHTML = items.map((it, i) => '<div class="trow"><span class="rk">' + String(i + 1).padStart(2, '0') + '</span><span class="tn"><i style="display:inline-block;width:8px;height:8px;border-radius:3px;background:' + T.catVar(it.cat) + ';margin-right:9px"></i>' + esc(it.name) + '</span><span class="tc">' + it.n + '×</span><span class="ta">' + T.inr(it.value) + '</span></div>').join('');
      const tree = b.catList.map((c) => ({
        name: c.cat, value: c.value, color: T.catVar(c.cat),
        kids: Object.keys(b.titles).map((k) => b.titles[k]).filter((t) => t.cat === c.cat).sort((x, y) => y.value - x.value).slice(0, 8).map((t) => ({ name: t.name, value: t.value, n: t.n }))
      }));
      $('#rTreeCaps').innerHTML = '<span class="cap"><span>SPEND</span><b>' + T.inrC(b.spend) + '</b></span>';
      draw('rTreemap', (w) => C.treemap(w, tree));
    }

    const bills = b.txs.filter((t) => t.kind === 'spend' && t.cat === 'Bills & Fees');
    if (!bills.length) {
      $('#rDecodeSub').textContent = 'the junk drawer is empty this month';
      $('#rDecodeBars').innerHTML = emptyBox('Clean month — no entries filed under Bills & Fees.');
    } else {
      const groups = {};
      bills.forEach((t) => { const d = T.decodeBills(t); const g = groups[d] || (groups[d] = { v: 0, n: 0 }); g.v += -t.amount; g.n++; });
      const rows = Object.keys(groups).map((name) => ({ name, v: groups[name].v, n: groups[name].n })).sort((a, b2) => b2.v - a.v);
      const total = rows.reduce((s, r) => s + r.v, 0), mx = rows[0].v || 1;
      $('#rDecodeSub').textContent = bills.length + ' entries · ' + T.inr(total) + ' · ' + Math.round(total / b.spend * 100) + '% of spend';
      const entries = bills.slice().sort((a, b2) => a.amount - b2.amount).slice(0, 5);
      const entriesHtml = '<div style="margin-top:14px;border-top:1px solid var(--line);padding-top:2px">' + entries.map((t) => {
        const dc = T.decodeBills(t), sec = T.secondary(t);
        return '<div class="lrow" style="padding:8px 0"><div class="lm"><span class="dot" style="background:' + T.catVar(dc) + '"></span>' + esc(T.primary(t)) + '<span class="mut"> · ' + esc(dc) + '</span></div><div class="la" style="font-size:14px">' + T.inr(-t.amount) + '<small>' + t.d + ' ' + MON[t.mi] + '</small></div>' + (sec ? '<div class="ls">' + esc(sec) + '</div>' : '') + '</div>';
      }).join('') + (bills.length > 5 ? '<div class="dnote" style="margin-top:8px">' + (bills.length - 5) + ' more in the ledger below</div>' : '') + '</div>';
      $('#rDecodeBars').innerHTML = rows.map((r) => '<div class="drow" title="' + r.n + ' entries"><span class="dn">' + esc(r.name) + '</span><span class="dtrack"><i style="width:' + (r.v / mx * 100).toFixed(1) + '%;background:' + T.catVar(r.name) + '"></i></span><span class="da">' + T.inr(r.v) + '</span></div>').join('') + entriesHtml;
    }
  }

  function renderReviewRhythm() {
    const m = state.model, key = state.cur, b = m.byMonth[key], prev = m.prevWithData(key);
    const autoT = m.trailing(key, 3);
    const custom = state.settings.pace && typeof state.settings.pace[key] === 'number';
    const target = custom ? state.settings.pace[key] : (autoT != null ? Math.round(autoT / 100) * 100 : null);
    const ctl = $('#rPaceCtlWrap');
    if (state.paceEditing) {
      ctl.innerHTML = '<span class="paceedit"><input id="rPaceInput" type="number" min="0" step="500" value="' + Math.round(target || 0) + '"><button class="btn-solid" id="rPaceSave" style="height:34px;padding:0 12px">SAVE</button><button class="btn-ghost" id="rPaceReset" style="height:34px" title="Reset to 3-month average">AUTO</button></span>';
      const input = $('#rPaceInput'); input.focus(); input.select();
      $('#rPaceSave').onclick = () => { const v = Math.max(0, Math.round(+input.value || 0)); if (v > 0) { state.settings.pace[key] = v; saveSettings(); } state.paceEditing = false; renderReviewRhythm(); };
      $('#rPaceReset').onclick = () => { delete state.settings.pace[key]; saveSettings(); state.paceEditing = false; renderReviewRhythm(); };
      input.onkeydown = (e) => { if (e.key === 'Enter') $('#rPaceSave').click(); if (e.key === 'Escape') { e.stopPropagation(); state.paceEditing = false; renderReviewRhythm(); } };
    } else {
      ctl.innerHTML = '<button class="pacectl" id="rPaceBtn" title="Click to set your own monthly pace"><span>PACE</span><b>' + (target != null ? T.inr(target) : 'SET') + '</b><span>' + (custom ? 'CUSTOM' : 'AUTO') + '</span><span class="pen">✎</span></button>';
      $('#rPaceBtn').onclick = () => { state.paceEditing = true; renderReviewRhythm(); };
    }
    if (!b.hasData) {
      $('#rPaceChart').innerHTML = emptyBox('No data for this month.'); $('#rCalendar').innerHTML = emptyBox('No data.');
      $('#rPaceSub').textContent = ''; $('#rCalSub').textContent = '';
    } else {
      if (target) {
        const expected = target * (b.lastDay / b.dim), diff = b.spend - expected;
        $('#rPaceSub').innerHTML = (custom ? 'custom target' : '3-month average') + ' · day ' + b.lastDay + ' of ' + b.dim + ' · <b style="color:' + (diff <= 0 ? 'var(--pos)' : 'var(--neg)') + '">' + (diff <= 0 ? 'under pace by ' : 'over pace by ') + T.inr(Math.abs(diff)) + '</b>';
      } else $('#rPaceSub').textContent = 'day ' + b.lastDay + ' of ' + b.dim + ' · no pace set yet';
      draw('rPaceChart', (w) => C.cumulative(w, {
        dim: b.dim, lastDay: b.lastDay, daily: b.daily,
        prev: prev ? { dim: prev.dim, lastDay: prev.lastDay, daily: prev.daily, label: prev.short + ' ’' + String(prev.y).slice(2) } : null,
        target: target || 0, paceColor: 'var(--ch3)'
      }));
      $('#rCalSub').textContent = MONF[b.mi] + ' · brightest = heaviest day';
      draw('rCalendar', (w) => C.calendar(w, { y: b.y, mi: b.mi, dim: b.dim, daily: b.daily, lastDay: b.lastDay, color: 'var(--ch3)' }));
    }
    const wd = m.dowAvg, hiW = wd.indexOf(Math.max.apply(null, wd));
    draw('rWeekday', (w) => C.cols(w, { labels: ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'], values: wd, color: 'var(--ch3)', highlight: [hiW], height: 238, tips: wd.map((v, i) => ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'][i] + ' · avg ' + T.inr(v) + '/day') }));
    const dom = m.domAvg, hiD = dom.indexOf(Math.max.apply(null, dom));
    draw('rDomBars', (w) => C.cols(w, { labels: dom.map((_, i) => String(i + 1)), values: dom, color: 'var(--ch3)', highlight: [hiD], height: 238, labelEvery: 5, valueEvery: 5, tips: dom.map((v, i) => 'Day ' + (i + 1) + ' · avg ' + T.inr(v)) }));
    const hrs = m.hourTot, hiH = hrs.indexOf(Math.max.apply(null, hrs));
    const hl = hrs.map((_, h) => h === 0 ? '12A' : h < 12 ? h + 'A' : h === 12 ? '12P' : (h - 12) + 'P');
    draw('rHourBars', (w) => C.cols(w, { labels: hl, values: hrs, color: 'var(--ch3)', highlight: [hiH], height: 238, labelEvery: 3, showValues: false, tips: hrs.map((v, h) => hl[h] + ' · ' + T.inr(v) + ' all-time') }));
  }

  function renderReviewTrend() {
    const m = state.model, key = state.cur, b = m.byMonth[key];
    const series = [
      { key: 'Essentials', name: 'Essentials', color: 'var(--g-essentials)' },
      { key: 'Lifestyle', name: 'Lifestyle', color: 'var(--g-lifestyle)' },
      { key: 'Owed', name: 'Owed', color: 'var(--g-owed)' },
      { key: 'Saved', name: 'Saved', color: 'var(--g-parked)' },
      { key: 'Invested', name: 'Invested', color: 'var(--c-investments)' }
    ];
    $('#rStackLegend').innerHTML = series.map((s) => '<span><i style="background:' + s.color + '"></i>' + s.name + '</span>').join('') + '<span><i class="line" style="background:var(--ink)"></i>Income</span>';
    const months = m.months.map((mo) => {
      const x = m.byMonth[mo.key], g = x.hasData ? m.groupsOf(x) : { Essentials: 0, Lifestyle: 0 };
      const vals = { Essentials: g.Essentials || 0, Lifestyle: g.Lifestyle || 0, Owed: Math.max(0, x.owed), Saved: Math.max(0, x.parked), Invested: Math.max(0, x.invested) };
      return { key: mo.key, short: mo.short, y: mo.y, label: mo.label, hasData: x.hasData, values: vals, total: vals.Essentials + vals.Lifestyle + vals.Owed + vals.Saved + vals.Invested, income: x.hasData ? x.income : 0 };
    });
    $('#rStackSub').textContent = m.months.length + ' months · ' + m.dataMonths().length + ' with data · gaps marked —';
    draw('rStacked', (w) => C.stacked(w, { months, series, current: key }));
    $('#rRateCaps').innerHTML = b.hasData ? '<span class="cap ' + (b.rate >= 0 ? 'lime' : '') + '"><span>' + T.MON[b.mi] + ' ’' + String(b.y).slice(2) + '</span><b>' + Math.round(b.rate * 100) + '%</b></span>' : '';
    draw('rRateChart', (w) => C.rate(w, { months: m.months.map((mo) => { const x = m.byMonth[mo.key]; return { key: mo.key, short: mo.short, label: mo.label, hasData: x.hasData, rate: x.rate }; }), current: key }));
    $('#rKeptLegend').innerHTML = '<span><i class="line" style="background:var(--pos)"></i>Kept</span><span><i class="line" style="background:var(--c-investments)"></i>Invested</span><span><i class="line" style="background:var(--ink)"></i>Saved</span><span><i class="line" style="background:var(--c-owed)"></i>Owed</span>';
    const ks = m.keptSeries.map((s) => { const mo = m.byMonth[s.key]; return Object.assign({}, s, { short: mo.short, y: mo.y, label: mo.label }); });
    draw('rKeptChart', (w) => C.kept(w, { series: ks }));
    const allCats = {};
    m.months.forEach((mo) => { const x = m.byMonth[mo.key]; if (!x.hasData) return; for (const c in x.cats) allCats[c] = (allCats[c] || 0) + x.cats[c]; });
    const topCats = Object.keys(allCats).sort((a, b2) => allCats[b2] - allCats[a]).slice(0, 6);
    const cont = $('#rMultiples'); if (!cont) return;
    const fullW = cont.clientWidth || 520; const miniW = Math.max(90, Math.floor((fullW - 22) / 2) - 2);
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

  function renderReviewExceptions() {
    const m = state.model, key = state.cur;
    $('#rOwedCaps').innerHTML = '<span class="cap"><span>OUTSTANDING</span><b>' + T.inr(m.owedTotal) + '</b></span>';
    $('#rOwedList').innerHTML = m.owedAll.length ? m.owedAll.map((t) => {
      const col = t.cat === 'Loan' ? 'var(--c-loan)' : 'var(--c-refundable)';
      const sec = T.secondary(t);
      return '<div class="lrow"><div class="lm"><span class="dot" style="background:' + col + '"></span>' + esc(T.primary(t)) + '<span class="mut"> · ' + t.cat + '</span></div><div class="la" style="color:' + col + '">' + T.inr(-t.amount) + '<small>' + t.d + ' ' + MON[t.mi] + ' ' + t.y + '</small></div>' + (sec ? '<div class="ls">' + esc(sec) + '</div>' : '') + '</div>';
    }).join('') : emptyBox('Nothing outstanding. Everyone paid you back.');
    const anomalies = m.anomalies(key);
    const an = anomalies.length ? anomalies : m.topSpends(key, 3);
    const fallback = !anomalies.length;
    $('#rAnomSub').textContent = fallback ? 'no outliers this month · largest spends shown' : 'z-score vs category history';
    $('#rAnomalies').innerHTML = an.length ? an.map((a) => {
      const sec = T.secondary(a.t);
      const sigma = a.z > 0.05 ? a.z.toFixed(1) + 'σ above avg' : 'typical for ' + a.cat.toLowerCase();
      return '<div class="lrow"><div class="lm"><span class="dot" style="background:' + T.catVar(a.cat) + '"></span>' + esc(T.primary(a.t)) + '<span class="mut"> · ' + esc(a.cat) + '</span></div><div class="la">' + T.inr(a.v) + '<small>' + sigma + '</small></div><div class="ls">' + esc(sec || ('Your usual ' + a.cat.toLowerCase() + ' is ' + T.inr(a.mean))) + ' · ' + a.t.d + ' ' + MON[a.t.mi] + '</div></div>';
    }).join('') : emptyBox('No spending recorded this month.');
    const rec = m.recurring;
    $('#rRecurringList').innerHTML = rec.length ? rec.map((r) => '<div class="lrow"><div class="lm"><span class="dot" style="background:' + T.catVar(r.cat) + '"></span>' + esc(r.name) + '</div><div class="la">' + T.inr(r.avg) + '<small>avg · ' + r.months + ' of ' + m.dataMonths().length + ' mo</small></div><div class="ls">monthly · ' + esc(r.cat) + '</div></div>').join('') : emptyBox('No recurring items detected yet.');
  }

  function renderLedger() {
    const m = state.model, key = state.cur, b = m.byMonth[key], L = state.ledger;
    const q = L.q.trim().toLowerCase();
    let rows = q ? m.tx.slice() : b.txs.slice();
    if (L.kind !== 'all') rows = rows.filter((t) => t.kind === L.kind);
    if (q) rows = rows.filter((t) => ((t.title + ' ' + t.note + ' ' + t.cat + ' ' + t.account + ' ' + T.displayCat(t, state.settings.decoded)).toLowerCase()).indexOf(q) >= 0);
    rows.sort((x, y) => y.ts - x.ts);
    const total = rows.length, shown = rows.slice(0, L.limit);
    $('#rLedgerSub').textContent = q ? 'search · ' + total + ' match' + (total === 1 ? '' : 'es') + ' across all verified months' : b.label + ' · newest first · press / to search everything';
    $('#rLedgerCount').textContent = total + ' transaction' + (total === 1 ? '' : 's') + (total > shown.length ? ' · showing ' + shown.length : '');
    if (!shown.length) { $('#rLedger').innerHTML = emptyBox(q ? 'No matches. Try a note or a category.' : 'No transactions this month.'); return; }
    const dec = !!state.settings.decoded;
    $('#rLedger').innerHTML = shown.map((t) => {
      const catName = t.kind === 'spend' ? T.displayCat(t, dec) : t.kind === 'parked' ? 'Savings' : t.kind === 'invested' ? 'Investments' : t.kind === 'owed' ? t.cat : 'Income';
      const col = t.kind === 'income' ? 'var(--ink)' : t.kind === 'parked' ? 'var(--c-savings)' : t.kind === 'invested' ? 'var(--c-investments)' : t.kind === 'owed' ? (t.cat === 'Loan' ? 'var(--c-loan)' : 'var(--c-refundable)') : T.catVar(catName);
      const amt = t.amount < 0 ? T.inr(t.amount) : '+' + T.inr(t.amount);
      const cls = t.kind === 'income' ? 'in' : t.kind === 'parked' ? 'park' : t.kind === 'invested' ? 'inv' : t.kind === 'owed' ? 'owed' : '';
      const tag = t.kind === 'income' ? 'INCOME' : t.kind === 'parked' ? 'SAVED' : t.kind === 'invested' ? 'INVESTED' : t.kind === 'owed' ? t.cat.toUpperCase() : '';
      const sec = T.secondary(t);
      const dd = String(t.d).padStart(2, '0') + ' ' + MON[t.mi];
      return '<div class="lrow tx"><div class="ld">' + dd + '</div><div class="lm"><b>' + esc(T.primary(t)) + '</b><span class="cat"><i style="background:' + col + '"></i>' + esc(catName) + '</span></div><div class="la ' + cls + '">' + amt + (tag ? '<span class="sub">' + tag + '</span>' : '') + '</div>' + (sec ? '<div class="ls">' + esc(sec) + '</div>' : '') + '</div>';
    }).join('') + (total > shown.length ? '<button class="btn-ghost more" id="rLedgerMore">SHOW ' + Math.min(100, total - shown.length) + ' MORE</button>' : '');
    const more = $('#rLedgerMore'); if (more) more.onclick = () => { state.ledger.limit += 100; renderLedger(); };
  }

  /* ============================================================
     BALANCE DIALOG
     ============================================================ */
  const balDialog = $('#balDialog');
  function fillBalanceDialog() {
    const p = state.profile;
    const set = (id, v) => { const el = document.getElementById(id); if (el) el.value = (v === null || v === undefined) ? '' : v; };
    set('balCash', p.cash); set('balAsOf', p.bankAsOf || ''); set('balBuffer', p.buffer == null ? 0 : p.buffer); set('balDue', p.creditDue == null ? 0 : p.creditDue);
    set('balInvestValue', p.investments); set('balInvested', p.invested); set('balReceivable', p.receivable); set('balVerifiedStart', p.verifiedStart || '');
    const label = brokerLabel();
    $('#balInvestValueLabel').textContent = label + ' — current value (₹)';
    $('#balInvestedLabel').textContent = label + ' — amount invested (₹)';
  }
  function openBalanceDialog() {
    fillBalanceDialog();
    if (balDialog && typeof balDialog.showModal === 'function') { if (!balDialog.open) balDialog.showModal(); }
    else if (balDialog) balDialog.setAttribute('open', '');
  }
  function closeBalanceDialog() {
    if (balDialog && balDialog.open && typeof balDialog.close === 'function') balDialog.close();
    else if (balDialog) balDialog.removeAttribute('open');
  }
  async function submitBalanceForm(e) {
    e.preventDefault();
    const p = state.profile;
    const val = (id) => { const el = document.getElementById(id); return el ? el.value : ''; };
    state.profile = Object.assign({}, p, {
      cash: numOrNull(val('balCash')), bankAsOf: val('balAsOf') || null,
      buffer: Math.max(0, numOrNull(val('balBuffer')) || 0), creditDue: Math.max(0, numOrNull(val('balDue')) || 0),
      investments: numOrNull(val('balInvestValue')), invested: numOrNull(val('balInvested')), receivable: numOrNull(val('balReceivable')),
      verifiedStart: val('balVerifiedStart') || null
    });
    await saveProfile();
    state.model = null; ensureModel();
    if (!state.cur || !state.model.byMonth[state.cur]) state.cur = latestKey();
    closeBalanceDialog(); renderAll(); toast('Balances saved');
  }

  /* ============================================================
     toast + data drawer + import
     ============================================================ */
  let toastT;
  function toast(msg, bad) {
    const el = $('#toast'); if (!el) return;
    el.textContent = msg; el.classList.toggle('bad', !!bad); el.classList.add('show');
    clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('show'), 3400);
  }
  const drawer = $('#drawer'), scrim = $('#scrim');
  function openDrawer() { state.open = true; drawer.classList.add('open'); scrim.classList.add('open'); drawer.setAttribute('aria-hidden', 'false'); renderDrawer(); }
  function closeDrawer() { state.open = false; drawer.classList.remove('open'); scrim.classList.remove('open'); drawer.setAttribute('aria-hidden', 'true'); }
  const fmtKey = (k) => { if (!k) return '—'; const x = keyParts(k); return MON[x.mi] + ' ' + x.y; };

  async function renderDrawer() {
    const body = $('#drawerBody'); if (!body) return;
    const st = T.datasetStats(state.tx);
    let snaps = [];
    try { snaps = (await T.store.get('snapshots')) || []; } catch (e) { snaps = []; }
    const imp = state.dsMeta && state.dsMeta.importedAt ? new Date(state.dsMeta.importedAt) : null;
    const impTxt = imp ? imp.getDate() + ' ' + MON[imp.getMonth()] + ' ' + imp.getFullYear() : '—';
    body.innerHTML =
      '<div class="dsec"><div class="dh"><span>Current dataset</span><span>' + esc(state.dsMeta ? state.dsMeta.name : '') + '</span></div>' +
        '<div class="dstat">' +
          '<div><div class="k">Rows</div><div class="v">' + T.num(state.tx.length) + '</div></div>' +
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
        '<div class="dnote" style="margin-top:10px">One JSON file with transactions, manual balances, goals and settings. Keep it next to your CSVs.</div></div>';
    const drop = $('#drop');
    drop.onclick = () => $('#filePick').click();
    drop.ondragover = (e) => { e.preventDefault(); drop.classList.add('over'); };
    drop.ondragleave = () => drop.classList.remove('over');
    drop.ondrop = (e) => { e.preventDefault(); drop.classList.remove('over'); if (e.dataTransfer.files && e.dataTransfer.files[0]) handleFile(e.dataTransfer.files[0]); };
    body.querySelectorAll('[data-restore]').forEach((btn) => (btn.onclick = () => restoreSnapshot(+btn.dataset.restore)));
    $('#btnExport').onclick = exportBackup; $('#btnImportJson').onclick = () => $('#filePickJson').click(); $('#btnErase').onclick = eraseAll;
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
    const hint = p.suggest === 'replace' ? 'Looks like a full export. <b>Replace</b> makes Tesoro mirror Cashew exactly — edits and deletions included.' : 'Looks like a partial export. <b>Merge</b> adds only the rows you don’t already have.';
    el.innerHTML = '<div class="preview"><div class="pname">' + esc(p.name) + '</div>' +
      '<div class="pstat"><span><b>' + T.num(p.tx.length) + '</b> rows</span><span>' + fmtKey(p.st.min) + ' → ' + fmtKey(p.st.max) + '</span><span class="new"><b>+' + T.num(p.newRows) + '</b> new</span><span>' + T.num(p.tx.length - p.newRows) + ' already known</span>' + (p.removed ? '<span><b>' + T.num(p.removed) + '</b> not in new file</span>' : '') + '</div>' +
      '<div class="hint">' + hint + '</div>' +
      '<div class="acts"><button class="btn-solid" id="pvReplace">REPLACE DATA</button><button class="btn-ghost" id="pvMerge">MERGE NEW ROWS</button><button class="btn-ghost" id="pvCancel">CANCEL</button></div></div>';
    $('#pvReplace').onclick = () => applyImport('replace'); $('#pvMerge').onclick = () => applyImport('merge'); $('#pvCancel').onclick = () => { state.pending = null; renderPreview(); };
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
  function showPending(p) { state.pending = p; if (state.open) renderPreview(); else openDrawer(); }
  async function applyImport(mode) {
    const p = state.pending; if (!p || !p.tx) return;
    const added = p.newRows;
    let snaps = []; try { snaps = (await T.store.get('snapshots')) || []; } catch (e) { snaps = []; }
    if (state.tx.length) snaps.unshift({ meta: state.dsMeta, at: Date.now(), rows: state.tx, label: mode === 'replace' ? 'before replace' : 'before merge' });
    let rows;
    if (mode === 'replace') rows = p.tx;
    else { const seen = new Set(state.tx.map((t) => t.id)); rows = state.tx.concat(p.tx.filter((t) => !seen.has(t.id))); }
    const ds = { name: p.name, importedAt: Date.now(), rows };
    await T.store.set('dataset', ds); await T.store.set('snapshots', snaps.slice(0, 5));
    state.tx = rows; state.dsMeta = { name: ds.name, importedAt: ds.importedAt };
    state.model = null; state.pending = null; state.ledger = { q: '', kind: 'all', limit: 80 };
    const si = $('#rLedgerSearch'); if (si) si.value = '';
    $$('#rLedgerChips .chip').forEach((c) => c.classList.toggle('on', c.dataset.kind === 'all'));
    ensureModel(); state.cur = latestKey();
    renderAll(); renderDrawer();
    toast(mode === 'replace' ? 'Replaced · ' + T.num(rows.length) + ' transactions loaded' : 'Merged · ' + T.num(added) + ' new transactions added');
  }
  async function restoreSnapshot(i) {
    let snaps = []; try { snaps = (await T.store.get('snapshots')) || []; } catch (e) { snaps = []; }
    const s = snaps[i]; if (!s) return;
    snaps.splice(i, 1);
    if (state.tx.length) snaps.unshift({ meta: state.dsMeta, at: Date.now(), rows: state.tx, label: 'before restore' });
    const ds = { name: s.meta.name, importedAt: s.meta.importedAt || Date.now(), rows: s.rows };
    await T.store.set('dataset', ds); await T.store.set('snapshots', snaps.slice(0, 5));
    state.tx = s.rows; state.dsMeta = { name: ds.name, importedAt: ds.importedAt }; state.model = null; state.pending = null;
    ensureModel(); state.cur = latestKey(); renderAll(); renderDrawer(); toast('Restored previous dataset');
  }
  async function exportBackup() {
    let snaps = []; try { snaps = (await T.store.get('snapshots')) || []; } catch (e) { snaps = []; }
    const data = {
      v: 2, exportedAt: new Date().toISOString(), dataset: { name: state.dsMeta.name, importedAt: state.dsMeta.importedAt, rows: state.tx },
      settings: state.settings, profile: state.profile, snapshots: snaps,
      booksLedger: state.books && state.books.source !== 'bundled' ? state.books : null
    };
    const blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'tesoro-backup-' + new Date().toISOString().slice(0, 10) + '.json';
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2500); toast('Backup downloaded');
  }
  async function importBackup(file) {
    try {
      const j = JSON.parse(await file.text());
      if (!j || !j.dataset || !Array.isArray(j.dataset.rows)) throw new Error('Not a Tesoro backup');
      const rows = j.dataset.rows.filter((t) => t && t.id && t.month && typeof t.amount === 'number');
      if (!rows.length) throw new Error('No transactions in backup');
      let snaps = []; try { snaps = (await T.store.get('snapshots')) || []; } catch (e) { snaps = []; }
      if (state.tx.length) snaps.unshift({ meta: state.dsMeta, at: Date.now(), rows: state.tx, label: 'before backup import' });
      const ds = { name: j.dataset.name || file.name, importedAt: Date.now(), rows };
      await T.store.set('snapshots', snaps.slice(0, 5)); await T.store.set('dataset', ds);
      if (j.profile) { state.profile = Object.assign({}, DEFAULT_PROFILE, state.profile, j.profile); await saveProfile(); }
      if (j.booksLedger && Array.isArray(j.booksLedger.ledger)) { state.books = j.booksLedger; try { await T.store.set('booksLedger', state.books); } catch (e) { /* ignore */ } }
      state.tx = rows; state.dsMeta = { name: ds.name, importedAt: ds.importedAt }; state.model = null;
      if (j.settings) { state.settings = Object.assign(state.settings, j.settings); setTheme(state.settings.theme || 'ink'); saveSettings(); }
      ensureModel(); state.cur = latestKey(); renderAll(); renderDrawer(); toast('Backup restored');
    } catch (e) { toast('Backup failed: ' + e.message, true); }
  }
  async function eraseAll() {
    if (!window.confirm('Erase all Tesoro data from this browser? Export a backup first if you might want it back.')) return;
    await T.store.set('dataset', null); await T.store.set('snapshots', []); await T.store.set('profile', null); await T.store.set('booksLedger', null); await T.store.set('settings', null);
    state.tx = []; state.dsMeta = null; state.model = null; state.cur = null; state.pending = null; state.books = null;
    state.profile = Object.assign({}, DEFAULT_PROFILE, window.TESORO_PROFILE || {});
    state.settings = { theme: 'ink', decoded: true, pace: {} }; setTheme('ink');
    closeDrawer(); showBoot(); toast('All local data erased');
  }

  /* ============================================================
     init
     ============================================================ */
  async function boot() {
    try { const saved = await T.store.get('settings'); if (saved) state.settings = Object.assign(state.settings, saved); } catch (e) { /* ignore */ }
    setTheme(state.settings.theme || 'ink');
    let baseProfile = Object.assign({}, DEFAULT_PROFILE, window.TESORO_PROFILE || {});
    try {
      const savedProfile = await T.store.get('profile');
      if (savedProfile) {
        state.profile = Object.assign({}, baseProfile, savedProfile);
        if (!Array.isArray(savedProfile.goals)) state.profile.goals = Array.isArray(baseProfile.goals) ? baseProfile.goals : [];
      } else state.profile = baseProfile;
    } catch (e) { state.profile = baseProfile; }

    try {
      const savedLedger = await T.store.get('booksLedger');
      if (savedLedger && Array.isArray(savedLedger.ledger) && savedLedger.ledger.length) state.books = savedLedger;
      else if (window.TESORO_BOOKS && Array.isArray(window.TESORO_BOOKS.ledger)) state.books = { ledger: window.TESORO_BOOKS.ledger, summary: window.TESORO_BOOKS.summary || null, name: window.TESORO_BOOKS.name || 'local reconciliation', source: 'bundled' };
    } catch (e) { /* ignore */ }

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
    state.model = null; ensureModel(); state.cur = latestKey();
    const hash = (location.hash || '').replace('#', '');
    state.view = VIEWS.includes(hash) ? hash : 'now';
    applyViewVisibility(); renderAll();
  }

  function init() {
    $('#prevMonth').onclick = () => stepMonth(-1);
    $('#nextMonth').onclick = () => stepMonth(1);
    $('#openData').onclick = openDrawer; $('#footData').onclick = openDrawer;
    $('#closeData').onclick = closeDrawer; $('#scrim').onclick = closeDrawer;
    $('#themeSeg').addEventListener('click', (e) => { const b = e.target.closest('[data-theme-btn]'); if (!b) return; state.settings.theme = b.dataset.themeBtn; setTheme(state.settings.theme); saveSettings(); });
    $$('#viewNav [data-view-btn]').forEach((b) => (b.onclick = () => setView(b.dataset.viewBtn)));
    const si = $('#rLedgerSearch');
    if (si) si.addEventListener('input', () => { state.ledger.q = si.value; state.ledger.limit = 80; renderLedger(); });
    $('#rLedgerChips').addEventListener('click', (e) => {
      const c = e.target.closest('.chip'); if (!c) return;
      state.ledger.kind = c.dataset.kind; state.ledger.limit = 80;
      $$('#rLedgerChips .chip').forEach((x) => x.classList.toggle('on', x === c)); renderLedger();
    });
    $('#rDecodeSeg').addEventListener('click', (e) => {
      const b = e.target.closest('[data-dec]'); if (!b) return;
      const val = b.dataset.dec === '1'; if (val === !!state.settings.decoded) return;
      state.settings.decoded = val; saveSettings(); state.model = null; renderAll();
    });
    $('#filePick').onchange = (e) => { if (e.target.files && e.target.files[0]) { handleFile(e.target.files[0]); e.target.value = ''; } };
    $('#filePickJson').onchange = (e) => { if (e.target.files && e.target.files[0]) { importBackup(e.target.files[0]); e.target.value = ''; } };
    $('#filePickLedger').onchange = (e) => { if (e.target.files && e.target.files[0]) { handleLedgerFile(e.target.files[0]); e.target.value = ''; } };
    const bootDrop = $('#bootDrop');
    bootDrop.onclick = () => $('#filePick').click();
    bootDrop.ondragover = (e) => { e.preventDefault(); bootDrop.classList.add('over'); };
    bootDrop.ondragleave = () => bootDrop.classList.remove('over');
    bootDrop.ondrop = (e) => { e.preventDefault(); bootDrop.classList.remove('over'); if (e.dataTransfer.files && e.dataTransfer.files[0]) { if (state.tx.length) { openDrawer(); handleFile(e.dataTransfer.files[0]); } else handleFile(e.dataTransfer.files[0]); } };

    /* balance dialog */
    $('#balClose').onclick = closeBalanceDialog; $('#balCancel').onclick = closeBalanceDialog;
    $('#balForm').addEventListener('submit', submitBalanceForm);
    if (balDialog) balDialog.addEventListener('click', (e) => { if (e.target === balDialog) closeBalanceDialog(); });

    /* goal form */
    $('#goalForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const name = $('#goalName').value.trim(); const target = numOrNull($('#goalTarget').value); const monthly = numOrNull($('#goalMonthly').value); const savedEl = $('#goalSaved'); const saved = savedEl ? (numOrNull(savedEl.value) || 0) : 0;
      if (!name || target == null || target <= 0) { toast('Give the goal a name and a target above zero', true); return; }
      state.profile.goals = Array.isArray(state.profile.goals) ? state.profile.goals : [];
      state.profile.goals.push({ id: 'g' + Date.now().toString(36) + Math.floor(Math.random() * 1000), name, target, saved: Math.max(0, saved), monthly: Math.max(0, monthly || 0) });
      await saveProfile(); e.target.reset(); renderHorizon(); toast('Goal added');
    });

    /* lab controls */
    const labIds = [['labOneOff', 'oneOff'], ['labIncome', 'incomeDelta'], ['labSpend', 'spendDelta']];
    labIds.forEach(([id, prop]) => { const el = document.getElementById(id); if (el) el.addEventListener('input', () => { state.lab[prop] = Math.max(prop === 'oneOff' ? 0 : -9e9, +el.value || 0); syncLabInputs(); renderLabResults(); }); });
    const whenEl = $('#labOneOffWhen'); if (whenEl) whenEl.addEventListener('change', () => { state.lab.oneOffDay = +whenEl.value || 0; syncLabInputs(); renderLabResults(); });
    $$('#labPresets .chip').forEach((c) => (c.onclick = () => setLabPreset(c.dataset.preset)));
    $('#labReset').onclick = () => { state.lab = { oneOff: 0, oneOffDay: 0, incomeDelta: 0, spendDelta: 0 }; syncLabInputs(); renderLabResults(); };

    /* global delegation */
    document.addEventListener('click', (e) => {
      const g = e.target.closest('[data-goto]');
      if (g) { setView(g.dataset.goto, { bookFilter: g.dataset.bookFilter || null }); return; }
      if (e.target.closest('[data-open-balances]')) { openBalanceDialog(); return; }
      const del = e.target.closest('[data-goal-del]');
      if (del) {
        state.profile.goals = (state.profile.goals || []).filter((g2) => g2.id !== del.dataset.goalDel);
        saveProfile(); renderHorizon(); return;
      }
    });

    document.addEventListener('keydown', (e) => {
      const tag = (e.target.tagName || '').toLowerCase(); const typing = tag === 'input' || tag === 'textarea' || tag === 'select' || e.target.isContentEditable;
      if (e.key === 'Escape') {
        if (balDialog && balDialog.open) { closeBalanceDialog(); return; }
        if (document.activeElement === si) { si.value = ''; state.ledger.q = ''; renderLedger(); si.blur(); return; }
        if (state.paceEditing && state.view === 'review') { state.paceEditing = false; renderReviewRhythm(); return; }
        if (state.open) closeDrawer();
        return;
      }
      if (typing) return;
      if (state.view === 'review') {
        if (e.key === '[') stepMonth(-1);
        if (e.key === ']') stepMonth(1);
        if (e.key === '/') { e.preventDefault(); if (si) si.focus(); }
      }
    });

    window.addEventListener('hashchange', () => { const v = (location.hash || '').replace('#', ''); if (!VIEWS.includes(v) || v === state.view) return; state.view = v; applyViewVisibility(); if (state.tx.length) renderAll(); });
    let rt; window.addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => { if (state.tx.length) renderAll(); }, 160); });
    boot();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
