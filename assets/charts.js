/* ============================================================
   TESORO · charts — hand-built SVG primitives
   ============================================================ */
(function () {
  'use strict';
  const T = window.Tesoro;
  const C = (window.TesoroCharts = {});
  const esc = T.esc;
  const css = (o) => Object.entries(o).map(([k, v]) => k + ':' + v).join(';');

  function txt(x, y, s, o) {
    o = o || {};
    const size = o.size || 11, fill = o.fill || 'var(--muted)', anchor = o.anchor || 'start',
      weight = o.weight || 700, hero = !!o.hero, op = o.op == null ? 1 : o.op, ls = o.ls || 0;
    return '<text x="' + x + '" y="' + y + '" font-size="' + size + '" text-anchor="' + anchor + '" font-weight="' + weight +
      '" letter-spacing="' + ls + '" font-family="' + (hero ? "'Space Grotesk',sans-serif" : "'Tesoro Sans',Helvetica,Arial,sans-serif") +
      '" style="' + css({ fill, opacity: op }) + '">' + esc(s) + '</text>';
  }
  function svg(w, h, body) {
    return '<svg class="chart" width="' + w + '" height="' + h + '" viewBox="0 0 ' + w + ' ' + h + '" xmlns="http://www.w3.org/2000/svg">' + body + '</svg>';
  }
  function line(x1, y1, x2, y2, o) {
    o = o || {};
    return '<line x1="' + x1 + '" y1="' + y1 + '" x2="' + x2 + '" y2="' + y2 + '" style="' + css({ stroke: o.c || 'var(--line)', 'stroke-width': o.w || 1, 'stroke-dasharray': o.dash || 'none', opacity: o.op == null ? 1 : o.op, 'stroke-linecap': 'round' }) + '"/>';
  }
  function rect(x, y, w, h, o) {
    o = o || {};
    return '<rect x="' + x + '" y="' + y + '" width="' + Math.max(0, w) + '" height="' + Math.max(0, h) + '" rx="' + (o.r == null ? 2 : o.r) + '" style="' + css({ fill: o.fill || 'var(--muted)', 'fill-opacity': o.op == null ? 1 : o.op, stroke: o.stroke || 'none', 'stroke-width': o.sw || 1, 'stroke-opacity': o.sop == null ? 1 : o.sop }) + '">' + (o.title ? '<title>' + esc(o.title) + '</title>' : '') + '</rect>';
  }
  function grid(w, pad, ih, maxV, minV, ticks, fmt) {
    let b = '';
    for (let i = 0; i <= ticks; i++) {
      const v = minV + ((maxV - minV) * i) / ticks;
      const y = pad.t + ih - ((v - minV) / (maxV - minV)) * ih;
      b += line(pad.l, y, w - pad.r, y, { c: Math.abs(v) < 1e-6 ? 'var(--line-2)' : 'var(--line)', w: 1 });
      b += txt(pad.l - 8, y + 3.5, fmt(v), { size: 10, anchor: 'end', fill: 'var(--faint)' });
    }
    return b;
  }

  /* ---------- 1 · Sankey (income → destinations) ---------- */
  C.sankey = function (w, d) {
    const H = 392, padT = 30, padB = 6;
    const n = d.targets.length; if (!n) return '';
    const gap = 7, total = d.targets.reduce((s, t) => s + Math.max(0, t.value), 0) || 1;
    const LBL = 188, x0 = 8, nw = 10, x1 = w - LBL - 18, mx = (x0 + nw + x1) / 2;
    const avail = H - padT - padB - gap * (n - 1);
    let b = '';
    // source node (income) + optional drawdown
    const sources = [{ name: 'INCOME', value: d.source.value, color: 'var(--ink)' }];
    if (d.drawdown > 0) sources.push({ name: 'FROM BALANCE', value: d.drawdown, color: 'var(--faint)' });
    const stot = sources.reduce((s, x) => s + x.value, 0) || 1;
    // source stack
    let sy = padT, srcPos = [];
    sources.forEach((s) => { const h = (Math.max(0, s.value) / stot) * (H - padT - padB); srcPos.push({ y: sy, h }); sy += h + 2; });
    // target stack
    let ty = padT; const tpos = d.targets.map((t) => { const h = (Math.max(0, t.value) / total) * avail; const p = { y: ty, h }; ty += h + gap; return p; });
    // ribbons: split each source proportionally to targets
    let srcCur = srcPos.map((p) => p.y), tgtCur = tpos.map((p) => p.y);
    sources.forEach((s, si) => {
      d.targets.forEach((t, ti) => {
        const v = (s.value / stot) * Math.max(0, t.value);
        const rh = (v / total) * avail;
        if (rh < 0.2) return;
        const y0 = srcCur[si], y1 = tgtCur[ti];
        srcCur[si] += rh; tgtCur[ti] += rh;
        const xa = x0 + nw, xb = x1;
        const pth = 'M ' + xa + ' ' + y0 + ' C ' + mx + ' ' + y0 + ', ' + mx + ' ' + y1 + ', ' + xb + ' ' + y1 +
          ' L ' + xb + ' ' + (y1 + rh) + ' C ' + mx + ' ' + (y1 + rh) + ', ' + mx + ' ' + (y0 + rh) + ', ' + xa + ' ' + (y0 + rh) + ' Z';
        b += '<path class="ribbon" d="' + pth + '" style="fill:' + t.color + ';fill-opacity:.3"><title>' + esc(s.name + ' → ' + t.name + ': ' + T.inr(t.value)) + '</title></path>';
      });
    });
    // source nodes + labels
    sources.forEach((s, i) => {
      const p = srcPos[i];
      b += rect(x0, p.y, nw, p.h, { fill: s.color, op: 0.9, r: 2 });
      b += txt(x0, p.y - 10, s.name, { size: 10, fill: 'var(--muted)', ls: 1.2 });
      b += txt(x0, p.y - 24, T.inrC(s.value), { size: 15, fill: 'var(--ink)', hero: true });
    });
    // target nodes + labels
    d.targets.forEach((t, i) => {
      const p = tpos[i];
      b += rect(x1, p.y, nw, Math.max(2, p.h), { fill: t.color, op: 1, r: 2 });
      const cy = p.y + Math.min(p.h / 2, 12) + 4;
      b += txt(x1 + nw + 12, cy, t.name, { size: 12, fill: 'var(--ink)' });
      b += txt(w - 4, cy, T.inrC(t.value), { size: 12, fill: 'var(--muted)', anchor: 'end', hero: true, weight: 600 });
      if (t.sub && p.h > 28) b += txt(x1 + nw + 12, cy + 14, t.sub, { size: 10, fill: 'var(--faint)' });
    });
    return svg(w, H, b);
  };

  /* ---------- 2 · Waterfall ---------- */
  C.waterfall = function (w, d) {
    const H = 318, pad = { l: 10, r: 10, t: 34, b: 46 };
    const iw = w - pad.l - pad.r, ih = H - pad.t - pad.b;
    const bars = []; let run = 0, maxV = 0, minV = 0;
    d.steps.forEach((s) => {
      let y0, y1;
      if (s.total) { y0 = 0; y1 = s.value; run = s.value; }
      else { y0 = run; y1 = run + s.value; run = y1; }
      maxV = Math.max(maxV, y0, y1); minV = Math.min(minV, y0, y1);
      bars.push({ label: s.label, value: s.value, total: !!s.total, y0, y1, color: s.color });
    });
    if (maxV === minV) maxV = minV + 1;
    const Y = (v) => pad.t + ih - ((v - minV) / (maxV - minV)) * ih;
    const n = bars.length, bw = iw / n;
    let b = '';
    // grid
    for (let i = 0; i <= 4; i++) {
      const v = minV + ((maxV - minV) * i) / 4, y = Y(v);
      b += line(pad.l, y, w - pad.r, y, { c: 'var(--line)' });
      b += txt(pad.l, y - 5, T.inrC(Math.abs(v)), { size: 10, fill: 'var(--faint)' });
    }
    // connectors
    for (let i = 0; i < n - 1; i++) {
      const yy = Y(bars[i].y1), xa = pad.l + bw * i + bw / 2, xb = pad.l + bw * (i + 1) + bw / 2;
      b += line(xa, yy, xb, yy, { c: 'var(--line-2)', dash: '2 3' });
    }
    bars.forEach((bar, i) => {
      const x = pad.l + bw * i + bw * 0.24, ww = bw * 0.52;
      const yT = Y(Math.max(bar.y0, bar.y1)), yB = Y(Math.min(bar.y0, bar.y1));
      const hh = Math.max(2, yB - yT);
      const col = bar.color || (bar.total ? (bar.value >= 0 ? 'var(--ink)' : 'var(--neg)') : 'var(--muted)');
      const valTxt = (bar.value < 0 ? '−' : '') + T.inrC(Math.abs(bar.value));
      if (bar.total) {
        b += rect(x, yT, ww, hh, { fill: col, op: 1, r: 4, title: bar.label + ' · ' + T.inr(bar.value) });
      } else {
        b += rect(x, yT, ww, hh, { fill: col, op: 0.92, r: 4, title: bar.label + ' · ' + T.inr(bar.value) });
      }
      const labelAbove = bar.total ? (bar.value >= 0) : true;
      const ly = labelAbove ? yT - 9 : yB + 16;
      b += txt(x + ww / 2, ly, valTxt, { size: 12, anchor: 'middle', fill: bar.total ? 'var(--ink)' : 'var(--muted)', hero: true, weight: 600 });
      b += txt(x + ww / 2, H - 26, bar.label, { size: 11, anchor: 'middle', fill: 'var(--ink)' });
      if (bar.sub) b += txt(x + ww / 2, H - 11, bar.sub, { size: 10, anchor: 'middle', fill: 'var(--faint)' });
    });
    return svg(w, H, b);
  };

  /* ---------- 3 · Treemap ---------- */
  function worstRatio(row, side) {
    const sum = row.reduce((s, r) => s + r.a, 0); if (sum <= 0) return Infinity;
    const thick = sum / side; let worst = 1;
    for (const r of row) { const len = r.a / thick; if (len <= 0.0001) continue; worst = Math.max(worst, thick / len, len / thick); }
    return worst;
  }
  function squarify(items, x, y, w, h) {
    const out = []; if (!items.length || w <= 1 || h <= 1) return out;
    const total = items.reduce((s, d) => s + d.value, 0); if (total <= 0) return out;
    const scale = (w * h) / total;
    let rest = items.slice().sort((a, b) => b.value - a.value).map((d) => Object.assign({}, d, { a: d.value * scale }));
    let cx = x, cy = y, cw = w, ch = h, guard = 0;
    while (rest.length && guard++ < 300) {
      const side = Math.min(cw, ch); if (side <= 0.5) break;
      let row = [], area = 0, best = Infinity;
      while (rest.length) {
        const cand = rest[0], test = row.concat(cand), wr = worstRatio(test, side);
        if (wr > best) break;
        row = test; area += cand.a; best = wr; rest.shift();
      }
      if (!row.length) { row = [rest.shift()]; area = row[0].a; }
      const thick = area / side; if (!isFinite(thick) || thick <= 0) break;
      let off = 0;
      if (cw >= ch) {
        for (const it of row) { const len = it.a / thick; out.push(Object.assign({}, it, { x: cx, y: cy + off, w: thick, h: len })); off += len; }
        cx += thick; cw -= thick;
      } else {
        for (const it of row) { const len = it.a / thick; out.push(Object.assign({}, it, { x: cx + off, y: cy, w: len, h: thick })); off += len; }
        cy += thick; ch -= thick;
      }
    }
    return out;
  }
  C.treemap = function (w, data) {
    const H = 348;
    const cats = data.filter((d) => d.value > 0);
    if (!cats.length) return '';
    const rects = squarify(cats.map((c) => Object.assign({}, c, { value: c.value })), 0, 0, w, H);
    let b = '';
    for (const r of rects) {
      const col = r.color;
      b += rect(r.x + 1, r.y + 1, r.w - 2, r.h - 2, { fill: col, op: 0.16, r: 6, stroke: col, sop: 0.45 });
      if (r.w < 56 || r.h < 38) continue;
      const head = r.w > 92 ? r.name.toUpperCase() : (r.name.length > Math.floor((r.w - 18) / 6.4) ? r.name.slice(0, Math.max(3, Math.floor((r.w - 24) / 6.4))) + '…' : r.name.toUpperCase());
      b += txt(r.x + 9, r.y + 17, head, { size: 10, fill: col, ls: 0.8 });
      if (r.w > 108) b += txt(r.x + r.w - 9, r.y + 17, T.inrC(r.value), { size: 10, fill: 'var(--ink)', anchor: 'end', hero: true, weight: 600 });
      const inner = { x: r.x + 5, y: r.y + 24, w: r.w - 10, h: r.h - 29 };
      if (inner.w < 18 || inner.h < 16) continue;
      const kids = squarify(r.kids, inner.x, inner.y, inner.w, inner.h);
      const maxK = Math.max.apply(null, r.kids.map((k) => k.value)) || 1;
      for (const k of kids) {
        const op = 0.2 + 0.4 * (k.value / maxK);
        b += rect(k.x + 1, k.y + 1, k.w - 2, k.h - 2, { fill: col, op, r: 4, title: k.name + ' · ' + T.inr(k.value) + ' (' + k.n + '×)' });
        if (k.w > 64 && k.h > 24) {
          const showAmt = k.w > 136;
          const maxCh = Math.max(4, Math.floor((k.w - (showAmt ? 74 : 14)) / 6.2));
          const nm = k.name.length > maxCh ? k.name.slice(0, maxCh - 1) + '…' : k.name;
          b += txt(k.x + 8, k.y + 15, nm, { size: 11, fill: 'var(--ink)' });
          if (k.h > 38 && showAmt) b += txt(k.x + k.w - 8, k.y + 15, T.inrC(k.value), { size: 10, fill: 'var(--ink)', anchor: 'end', hero: true, weight: 600, op: 0.72 });
          if (k.h > 54 && k.w > 96) b += txt(k.x + 8, k.y + 29, k.n + '×', { size: 10, fill: 'var(--ink)', op: 0.55 });
        }
      }
    }
    return svg(w, H, b);
  };

  /* ---------- 4 · Calendar heatmap ---------- */
  C.calendar = function (w, d) {
    const days = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'];
    const gap = 5, headH = 24;
    const cw = (w - gap * 6) / 7, ch = 62;
    const first = (new Date(d.y, d.mi, 1).getDay() + 6) % 7;
    const weeks = Math.ceil((first + d.dim) / 7);
    const H = headH + weeks * (ch + gap) - gap + 8;
    const max = Math.max.apply(null, d.daily) || 1;
    let b = '';
    days.forEach((dn, i) => { b += txt(i * (cw + gap), 12, dn, { size: 10, fill: 'var(--faint)', ls: 0.8 }); });
    for (let day = 1; day <= d.dim; day++) {
      const idx = first + day - 1, c = Math.floor(idx / 7), r = idx % 7;
      const x = c * (cw + gap), y = headH + r * (ch + gap);
      const v = d.daily[day - 1] || 0, t = v / max;
      const future = day > d.lastDay;
      b += rect(x, y, cw, ch, { fill: future ? 'var(--panel)' : 'var(--panel-2)', r: 8, stroke: future ? 'var(--line)' : 'none', title: day + ' ' + T.MON[d.mi] + ' · ' + T.inr(v) });
      if (v > 0) b += rect(x, y, cw, ch, { fill: d.color, op: (0.14 + 0.76 * Math.pow(t, 0.6)), r: 8 });
      if (day === d.lastDay) b += '<rect x="' + (x + 0.75) + '" y="' + (y + 0.75) + '" width="' + (cw - 1.5) + '" height="' + (ch - 1.5) + '" rx="8" style="fill:none;stroke:var(--ink);stroke-width:1.5"/>';
      const dark = t > 0.5;
      b += txt(x + 9, y + 18, String(day), { size: 12, fill: future ? 'var(--faint)' : (dark ? '#0A0A0A' : 'var(--ink)'), hero: true, weight: 700 });
      if (v > 0 && cw > 54) b += txt(x + cw - 9, y + ch - 10, T.inrC(v), { size: 11, fill: dark ? '#0A0A0A' : 'var(--muted)', anchor: 'end', hero: true, weight: 600 });
    }
    return svg(w, H, b);
  };

  /* ---------- 5 · Column charts (weekday / day-of-month / hour) ---------- */
  C.cols = function (w, d) {
    const H = d.height || 220, pad = { l: d.padL == null ? 8 : d.padL, r: 8, t: 26, b: 28 };
    const iw = w - pad.l - pad.r, ih = H - pad.t - pad.b;
    const vals = d.values, n = vals.length, max = Math.max.apply(null, vals.filter((v) => isFinite(v))) || 1;
    const bw = iw / n;
    let b = '';
    b += line(pad.l, pad.t + ih, w - pad.r, pad.t + ih, { c: 'var(--line-2)' });
    vals.forEach((v, i) => {
      if (!isFinite(v)) return;
      const bh = Math.max(1.5, (v / max) * ih);
      const x = pad.l + bw * i + bw * 0.16, ww = bw * 0.68, y = pad.t + ih - bh;
      const isHi = d.highlight && d.highlight.indexOf(i) >= 0;
      b += rect(x, y, ww, bh, { fill: d.color, op: isHi ? 1 : (d.dim || 0.42), r: 3, title: (d.tips ? d.tips[i] : (d.labels[i] + ' · ' + T.inr(v))) });
      const showVal = d.valueEvery ? (i % d.valueEvery === 0) : (d.showValues !== false && bw > 30);
      if (showVal && v > 0) b += txt(x + ww / 2, y - 7, T.inrC(v), { size: 10, anchor: 'middle', fill: isHi ? 'var(--ink)' : 'var(--muted)', hero: true, weight: 600 });
      const showLab = d.labelEvery ? (i % d.labelEvery === 0) : true;
      if (showLab) b += txt(x + ww / 2, H - 9, d.labels[i], { size: 10, anchor: 'middle', fill: isHi ? 'var(--ink)' : 'var(--faint)' });
    });
    return svg(w, H, b);
  };

  /* ---------- 6 · Cumulative vs pace ---------- */
  C.cumulative = function (w, d) {
    const H = 318, pad = { l: 52, r: 18, t: 20, b: 30 };
    const iw = w - pad.l - pad.r, ih = H - pad.t - pad.b;
    const dim = d.dim, last = d.lastDay;
    let cum = 0; const pts = [];
    for (let day = 1; day <= last; day++) { cum += d.daily[day - 1] || 0; pts.push({ d: day, v: cum }); }
    const rawMax = Math.max(cum, d.target || 0, 1) * 1.06;
    const rawS = rawMax / 4, magS = Math.pow(10, Math.floor(Math.log10(rawS))), normS = rawS / magS;
    const stepS = ([1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find((s) => normS <= s + 1e-9) || 10) * magS;
    const maxV = Math.ceil(rawMax / stepS) * stepS;
    const ticksS = Math.max(2, Math.round(maxV / stepS));
    const X = (day) => pad.l + ((day - 1) / Math.max(1, dim - 1)) * iw;
    const Y = (v) => pad.t + ih - (v / maxV) * ih;
    let b = grid(w, pad, ih, maxV, 0, ticksS, (v) => T.inrC(v));
    // x ticks
    [1, 5, 10, 15, 20, 25, dim].forEach((day) => { if (day <= dim) b += txt(X(day), H - 9, String(day), { size: 10, anchor: 'middle', fill: 'var(--faint)' }); });
    // previous month ghost
    if (d.prev && d.prev.daily && d.prev.daily.length) {
      let pc = 0; const pp = [];
      for (let day = 1; day <= d.prev.lastDay; day++) { pc += d.prev.daily[day - 1] || 0; pp.push(X((day / d.prev.dim) * dim) + ' ' + Y(pc)); }
      b += '<path d="M ' + pp.join(' L ') + '" style="fill:none;stroke:var(--line-2);stroke-width:1.5;stroke-dasharray:4 4"/>';
      const lastP = pp[pp.length - 1].split(' ');
      b += txt(+lastP[0] + 6, +lastP[1] + 4, d.prev.label, { size: 10, fill: 'var(--faint)' });
    }
    // pace line
    if (d.target > 0) {
      b += line(X(1), Y(0), X(dim), Y(d.target), { c: d.paceColor || 'var(--ch3)', w: 2, dash: '7 6' });
      b += txt(X(dim), Y(d.target) - 9, 'PACE ' + T.inrC(d.target), { size: 10, anchor: 'end', fill: d.paceColor || 'var(--ch3)', ls: 0.8 });
    }
    // actual
    if (pts.length) {
      const lineD = 'M ' + pts.map((p) => X(p.d) + ' ' + Y(p.v)).join(' L ');
      const areaD = lineD + ' L ' + X(pts[pts.length - 1].d) + ' ' + Y(0) + ' L ' + X(1) + ' ' + Y(0) + ' Z';
      b += '<defs><linearGradient id="cumg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="var(--ink)" stop-opacity=".16"/><stop offset="1" stop-color="var(--ink)" stop-opacity="0"/></linearGradient></defs>';
      b += '<path d="' + areaD + '" style="fill:url(#cumg)"/>';
      b += '<path d="' + lineD + '" style="fill:none;stroke:var(--ink);stroke-width:3;stroke-linejoin:round;stroke-linecap:round"/>';
      const lp = pts[pts.length - 1];
      b += '<circle cx="' + X(lp.d) + '" cy="' + Y(lp.v) + '" r="5" style="fill:var(--bg);stroke:var(--ink);stroke-width:2.5"/>';
      const anchorEnd = X(lp.d) > w - 110;
      b += txt(X(lp.d) + (anchorEnd ? -10 : 10), Y(lp.v) - 12, T.inr(lp.v), { size: 13, anchor: anchorEnd ? 'end' : 'start', fill: 'var(--ink)', hero: true, weight: 700 });
    }
    return svg(w, H, b);
  };

  /* ---------- 7 · Stacked months ---------- */
  C.stacked = function (w, d) {
    const H = 336, pad = { l: 52, r: 12, t: 26, b: 30 };
    const iw = w - pad.l - pad.r, ih = H - pad.t - pad.b;
    const n = d.months.length, maxV = Math.max.apply(null, d.months.map((m) => Math.max(m.hasData ? (m.total) : 0, m.hasData ? m.income : 0))) * 1.06 || 1;
    const Y = (v) => pad.t + ih - (v / maxV) * ih;
    const bw = iw / n;
    let b = grid(w, pad, ih, maxV, 0, 4, (v) => T.inrC(v));
    d.months.forEach((m, i) => {
      const xc = pad.l + bw * i + bw / 2;
      if (m.key === d.current) b += rect(pad.l + bw * i + 2, pad.t - 10, bw - 4, ih + 16, { fill: 'var(--ink)', op: 0.055, r: 8 });
      if (m.hasData) {
        let acc = 0;
        d.series.forEach((s) => {
          const v = m.values[s.key] || 0; if (v <= 0) return;
          const y0 = Y(acc), y1 = Y(acc + v);
          b += rect(xc - bw * 0.3, y1, bw * 0.6, Math.max(1, y0 - y1 - 1.5), { fill: s.color, r: 3, title: m.label + ' · ' + s.name + ': ' + T.inr(v) });
          acc += v;
        });
        if (m.income > 0) b += line(xc - bw * 0.34, Y(m.income), xc + bw * 0.34, Y(m.income), { c: 'var(--ink)', w: 2.5 });
        b += txt(xc, H - 10, m.short, { size: 10, anchor: 'middle', fill: m.key === d.current ? 'var(--ink)' : 'var(--faint)' });
        if (i === 0 || m.y !== d.months[i - 1].y) b += txt(xc, H - 24, '’' + String(m.y).slice(2), { size: 9, anchor: 'middle', fill: 'var(--faint)', op: 0.8 });
      } else {
        b += txt(xc, H - 10, m.short, { size: 10, anchor: 'middle', fill: 'var(--faint)', op: 0.45 });
        b += line(xc - 4, Y(0) - 5, xc + 4, Y(0) - 5, { c: 'var(--faint)', w: 1.5, op: 0.5 });
      }
    });
    return svg(w, H, b);
  };

  /* ---------- 8 · Savings rate ---------- */
  C.rate = function (w, d) {
    const H = 250, pad = { l: 46, r: 12, t: 22, b: 30 };
    const iw = w - pad.l - pad.r, ih = H - pad.t - pad.b;
    const rates = d.months.map((m) => (m.hasData ? m.rate : null));
    let maxR = 1, minR = 0;
    rates.forEach((r) => { if (r != null) { maxR = Math.max(maxR, r); minR = Math.min(minR, r); } });
    const step = 0.25;
    const maxV = Math.ceil(maxR / step) * step;
    const minV = Math.min(0, Math.floor(minR / step) * step);
    const Y = (v) => pad.t + ih - ((v - minV) / (maxV - minV)) * ih;
    const bw = iw / d.months.length;
    let b = '';
    for (let v = minV; v <= maxV + 1e-6; v += step) {
      const y = Y(v);
      b += line(pad.l, y, w - pad.r, y, { c: Math.abs(v) < 1e-6 ? 'var(--line-2)' : 'var(--line)' });
      b += txt(pad.l - 8, y + 3.5, Math.round(v * 100) + '%', { size: 10, anchor: 'end', fill: 'var(--faint)' });
    }
    // bars
    const nM = d.months.length, everyM = Math.max(1, Math.ceil(nM / 8));
    const curIdx = d.months.findIndex((m) => m.key === d.current);
    const refIdx = curIdx < 0 ? nM - 1 : curIdx;
    d.months.forEach((m, i) => {
      const xc = pad.l + bw * i + bw / 2;
      const hi = m.key === d.current;
      if (m.hasData && m.rate != null) {
        const v = m.rate, y0 = Y(Math.max(0, v)), y1 = Y(Math.min(0, v));
        b += rect(xc - bw * 0.27, Math.min(y0, y1), bw * 0.54, Math.max(2, Math.abs(y0 - y1)), { fill: v >= 0 ? 'var(--pos)' : 'var(--neg)', op: hi ? 1 : 0.85, r: 3, title: m.label + ' · kept ' + Math.round(v * 100) + '%' });
      }
      const nearRef = !hi && Math.abs(i - refIdx) < 2;
      if (hi || ((i % everyM === 0) && !nearRef)) b += txt(xc, H - 10, m.short, { size: 10, anchor: 'middle', fill: hi ? 'var(--ink)' : 'var(--faint)', op: m.hasData ? 1 : 0.5 });
    });
    // trailing 3-mo line
    const tp = [];
    d.months.forEach((m, i) => {
      if (!m.hasData) return;
      let acc = 0, k = 0;
      for (let j = i; j >= 0 && k < 3; j--) { const bm = d.months[j]; if (bm.hasData) { acc += bm.rate; k++; } }
      if (k) tp.push((pad.l + bw * i + bw / 2) + ' ' + Y(acc / k));
    });
    if (tp.length > 1) b += '<path d="M ' + tp.join(' L ') + '" style="fill:none;stroke:var(--ink);stroke-width:2;stroke-dasharray:3 4;stroke-linejoin:round"/>';
    return svg(w, H, b);
  };

  /* ---------- 9 · Cumulative kept / parked / owed ---------- */
  C.kept = function (w, d) {
    const H = 290, pad = { l: 52, r: 16, t: 20, b: 30 };
    const iw = w - pad.l - pad.r, ih = H - pad.t - pad.b;
    const pts = d.series.filter((s) => s.hasData);
    if (pts.length < 2) return '';
    let maxV = 0, minV = 0;
    pts.forEach((p) => { maxV = Math.max(maxV, p.kept, p.parked, p.invested || 0, p.owed); minV = Math.min(minV, p.kept); });
    maxV = maxV * 1.08 || 1;
    const span = (maxV - minV) || 1, raw = span / 4;
    const mag = Math.pow(10, Math.floor(Math.log10(raw)));
    const norm = raw / mag;
    const step = ([1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find((s) => norm <= s + 1e-9) || 10) * mag;
    maxV = Math.ceil(maxV / step) * step; minV = Math.floor(minV / step) * step;
    if (maxV === minV) maxV = minV + step * 4;
    const ticks = Math.max(2, Math.round((maxV - minV) / step));
    const X = (i) => pad.l + (pts.length === 1 ? iw / 2 : (i / (pts.length - 1)) * iw);
    const Y = (v) => pad.t + ih - ((v - minV) / (maxV - minV)) * ih;
    let b = grid(w, pad, ih, maxV, minV, ticks, (v) => T.inrC(v));
    // x labels
    const every = Math.ceil(pts.length / 8), lastIdx = pts.length - 1;
    pts.forEach((p, i) => {
      const isLast = i === lastIdx;
      const tooClose = !isLast && (lastIdx - i) < Math.max(2, every * 0.6);
      if ((i % every === 0 && !tooClose) || isLast) b += txt(X(i), H - 9, p.short + ' ’' + String(p.y).slice(2), { size: 10, anchor: 'middle', fill: 'var(--faint)' });
    });
    // kept area
    const lineD = 'M ' + pts.map((p, i) => X(i) + ' ' + Y(p.kept)).join(' L ');
    b += '<defs><linearGradient id="kg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="var(--pos)" stop-opacity=".26"/><stop offset="1" stop-color="var(--pos)" stop-opacity="0"/></linearGradient></defs>';
    b += '<path d="' + lineD + ' L ' + X(pts.length - 1) + ' ' + Y(Math.max(0, minV)) + ' L ' + X(0) + ' ' + Y(Math.max(0, minV)) + ' Z" style="fill:url(#kg)"/>';
    b += '<path d="' + lineD + '" style="fill:none;stroke:var(--pos);stroke-width:3;stroke-linejoin:round"/>';
    // invested
    b += '<path d="M ' + pts.map((p, i) => X(i) + ' ' + Y(p.invested || 0)).join(' L ') + '" style="fill:none;stroke:var(--c-investments);stroke-width:2.8;stroke-linejoin:round"/>';
    // parked
    b += '<path d="M ' + pts.map((p, i) => X(i) + ' ' + Y(p.parked)).join(' L ') + '" style="fill:none;stroke:var(--ink);stroke-width:1.8;stroke-dasharray:2 4;stroke-linejoin:round"/>';
    // owed
    b += '<path d="M ' + pts.map((p, i) => X(i) + ' ' + Y(p.owed)).join(' L ') + '" style="fill:none;stroke:var(--c-owed);stroke-width:2;stroke-dasharray:5 4"/>';
    // end labels
    const lastP = pts[pts.length - 1];
    b += txt(X(pts.length - 1) - 8, Y(lastP.kept) - 10, 'KEPT ' + T.inrC(lastP.kept), { size: 10, anchor: 'end', fill: 'var(--pos)', hero: true, weight: 600 });
    return svg(w, H, b);
  };

  /* ---------- 10 · Sparkline ---------- */
  C.spark = function (vals, w, h, color) {
    const pts = [];
    const max = Math.max.apply(null, vals.filter((v) => v != null).concat([1]));
    vals.forEach((v, i) => { if (v == null) return; pts.push({ x: (i / Math.max(1, vals.length - 1)) * (w - 4) + 2, y: h - 3 - (v / max) * (h - 6) }); });
    if (pts.length < 2) return '';
    const d = 'M ' + pts.map((p) => p.x.toFixed(1) + ' ' + p.y.toFixed(1)).join(' L ');
    const last = pts[pts.length - 1];
    return '<svg width="' + w + '" height="' + h + '" viewBox="0 0 ' + w + ' ' + h + '" style="display:block;overflow:visible"><path d="' + d + '" style="fill:none;stroke:' + color + ';stroke-width:2.2;stroke-linejoin:round;stroke-linecap:round"/><circle cx="' + last.x.toFixed(1) + '" cy="' + last.y.toFixed(1) + '" r="3" style="fill:' + color + '"/></svg>';
  };

  /* ---------- 11 · Projection / scenario balance line ---------- */
  C.projection = function (w, d) {
    const H = d.height || 336, pad = { l: 58, r: 20, t: 24, b: 32 };
    const iw = w - pad.l - pad.r, ih = H - pad.t - pad.b;
    const series = (d.series || []).filter((s) => s.values && s.values.length);
    if (!series.length) return '';
    const n = Math.max.apply(null, series.map((s) => s.values.length));
    let minV = Infinity, maxV = -Infinity;
    series.forEach((s) => s.values.forEach((v) => { if (v < minV) minV = v; if (v > maxV) maxV = v; }));
    if (d.buffer != null) { minV = Math.min(minV, d.buffer); maxV = Math.max(maxV, d.buffer); }
    if (minV === maxV) { maxV += 1; minV -= 1; }
    const span = maxV - minV, rawS = span / 4;
    const magS = Math.pow(10, Math.floor(Math.log10(rawS || 1)));
    const normS = rawS / magS;
    const stepS = ([1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find((s) => normS <= s + 1e-9) || 10) * magS;
    minV = Math.floor((minV + span * 0.02) / stepS) * stepS;
    maxV = Math.ceil((maxV - span * 0.02) / stepS) * stepS;
    if (maxV === minV) maxV = minV + stepS * 4;
    const ticks = Math.max(2, Math.round((maxV - minV) / stepS));
    const X = (i) => pad.l + (i / Math.max(1, n - 1)) * iw;
    const Y = (v) => pad.t + ih - ((v - minV) / (maxV - minV)) * ih;
    let b = grid(w, pad, ih, maxV, minV, ticks, (v) => T.inrC(v));

    // x labels: month starts
    const labels = d.labels || [];
    const seen = {};
    for (let i = 0; i < labels.length; i++) {
      const lab = String(labels[i]);
      const mo = lab.slice(0, 7), isLast = i === labels.length - 1;
      if (lab.slice(8, 10) === '01' || i === 0 || isLast) {
        if (seen[mo]) continue;
        seen[mo] = true;
        const x = X(i);
        const anchor = i === 0 ? 'start' : (isLast ? 'end' : 'middle');
        b += txt(x, H - 9, T.MON[+mo.slice(5, 7) - 1] + ' ’' + mo.slice(2, 4), { size: 10, anchor, fill: 'var(--faint)' });
      }
    }

    // zero line
    if (minV < 0 && maxV > 0) b += line(pad.l, Y(0), w - pad.r, Y(0), { c: 'var(--line-2)', w: 1.2 });

    // buffer
    if (d.buffer != null) {
      b += line(pad.l, Y(d.buffer), w - pad.r, Y(d.buffer), { c: 'var(--ch3)', w: 1.4, dash: '4 5' });
      b += txt(w - pad.r, Y(d.buffer) - 7, 'BUFFER ' + T.inrC(d.buffer), { size: 10, anchor: 'end', fill: 'var(--ch3)', ls: .6 });
    }

    series.forEach((s, si) => {
      const pts = s.values.map((v, i) => ({ x: X(i), y: Y(v), v, i }));
      const lineD = 'M ' + pts.map((p) => p.x.toFixed(1) + ' ' + p.y.toFixed(1)).join(' L ');
      if (s.fill) {
        const areaD = lineD + ' L ' + pts[pts.length - 1].x.toFixed(1) + ' ' + Y(minV).toFixed(1) + ' L ' + pts[0].x.toFixed(1) + ' ' + Y(minV).toFixed(1) + ' Z';
        b += '<path d="' + areaD + '" style="fill:' + s.color + ';fill-opacity:.08"/>';
      }
      b += '<path d="' + lineD + '" style="fill:none;stroke:' + s.color + ';stroke-width:' + (s.width || 3) + ';stroke-linejoin:round;stroke-linecap:round' + (s.dash ? ';stroke-dasharray:' + s.dash : '') + '"/>';
      // low point marker + label for the primary series
      if (s.markLow) {
        let low = pts[0];
        for (const p of pts) if (p.v < low.v) low = p;
        b += '<circle cx="' + low.x.toFixed(1) + '" cy="' + low.y.toFixed(1) + '" r="4.5" style="fill:var(--bg);stroke:' + s.color + ';stroke-width:2.5"/>';
        const lx = low.x > w - 150 ? low.x - 10 : low.x + 10;
        const anchor = low.x > w - 150 ? 'end' : 'start';
        b += txt(lx, Math.min(H - 42, low.y + 18), 'low ' + T.inrC(low.v) + ' · ' + String(labels[low.i] || '').slice(8, 10) + ' ' + T.MON[+String(labels[low.i] || '2026-01').slice(5, 7) - 1], { size: 10, anchor, fill: s.color, weight: 700 });
      }
      // end label
      const lastP = pts[pts.length - 1];
      if (s.endLabel) {
        const endText = s.endLabel + ' ' + T.inrC(lastP.v);
        const above = lastP.y > pad.t + 26;
        b += txt(lastP.x, above ? lastP.y - 12 : lastP.y + 20, endText, { size: 11, anchor: 'end', fill: s.color, hero: true, weight: 700 });
      }
    });
    return svg(w, H, b);
  };

  /* ---------- 12 · Bridge (invested → marked value) ---------- */
  C.bridge = function (w, d) {
    const H = d.height || 196, pad = { l: 104, r: 110, t: 24, b: 22 };
    const iw = w - pad.l - pad.r;
    const rows = [
      { label: d.startLabel || 'Invested', value: d.start, color: 'var(--muted)' },
      { label: d.endLabel || 'Marked value', value: d.end, color: d.end >= d.start ? 'var(--pos)' : 'var(--neg)' }
    ];
    const max = Math.max(d.start, d.end, 1) * 1.04;
    let b = '';
    rows.forEach((r, i) => {
      const y = pad.t + i * 68, bh = 26;
      b += txt(pad.l - 12, y + bh / 2 + 4, r.label, { size: 11, anchor: 'end', fill: 'var(--muted)', ls: .2 });
      b += rect(pad.l, y, iw, bh, { fill: 'var(--panel-2)', r: 5 });
      b += rect(pad.l, y, Math.max(2, iw * (Math.max(0, r.value) / max)), bh, { fill: r.color, r: 5, title: r.label + ' · ' + T.inr(r.value) });
      b += txt(w - pad.r + 4, y + bh / 2 + 4, T.inrC(r.value), { size: 12, fill: 'var(--ink)', anchor: 'start', hero: true, weight: 700 });
    });
    const diff = d.end - d.start, pct = d.start ? diff / d.start : 0;
    const col = diff >= 0 ? 'var(--pos)' : 'var(--neg)';
    const midY = pad.t + 68 + 54;
    b += line(pad.l, midY, w - pad.r, midY, { c: 'var(--line)', w: 1 });
    b += txt(pad.l, midY + 24, diff >= 0 ? 'Unrealised gain' : 'Unrealised loss', { size: 10, fill: 'var(--faint)', ls: .8 });
    b += txt(pad.l, midY + 44, (diff >= 0 ? '+' : '−') + T.inr(Math.abs(diff)) + '  ·  ' + (diff >= 0 ? '+' : '−') + Math.abs(pct * 100).toFixed(1) + '%', { size: 17, fill: col, hero: true, weight: 700 });
    if (d.note) b += txt(w - pad.r, midY + 24, d.note, { size: 10, anchor: 'end', fill: 'var(--faint)' });
    return svg(w, H, b);
  };

  /* ---------- 13 · Signed monthly bars (net contributions) ---------- */
  C.barsSigned = function (w, d) {
    const H = d.height || 220, pad = { l: 48, r: 12, t: 26, b: 30 };
    const iw = w - pad.l - pad.r, ih = H - pad.t - pad.b;
    const vals = d.values || [], n = vals.length; if (!n) return '';
    let maxV = Math.max.apply(null, vals.concat([0])), minV = Math.min.apply(null, vals.concat([0]));
    if (maxV === minV) maxV = minV + 1;
    const rawS = (maxV - minV) / 4, magS = Math.pow(10, Math.floor(Math.log10(rawS || 1))), normS = rawS / magS;
    const stepS = ([1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find((s) => normS <= s + 1e-9) || 10) * magS;
    maxV = Math.ceil(maxV / stepS) * stepS; minV = Math.floor(minV / stepS) * stepS;
    if (maxV === minV) maxV = minV + stepS * 4;
    const ticks = Math.max(2, Math.round((maxV - minV) / stepS));
    const Y = (v) => pad.t + ih - ((v - minV) / (maxV - minV)) * ih;
    let b = '';
    for (let i = 0; i <= ticks; i++) {
      const v = minV + ((maxV - minV) * i) / ticks, y = Y(v);
      b += line(pad.l, y, w - pad.r, y, { c: Math.abs(v) < 1e-6 ? 'var(--line-2)' : 'var(--line)', w: 1 });
      b += txt(pad.l - 8, y + 3.5, T.inrC(v), { size: 10, anchor: 'end', fill: 'var(--faint)' });
    }
    const bw = iw / n, y0 = Y(0);
    const every = Math.max(1, Math.ceil(n / 12));
    vals.forEach((v, i) => {
      const xc = pad.l + bw * i + bw / 2, ww = Math.max(4, bw * 0.62);
      const hi = d.highlight && d.highlight.indexOf(i) >= 0;
      const col = v >= 0 ? (d.posColor || 'var(--pos)') : (d.negColor || 'var(--neg)');
      const yv = Y(v), yT = Math.min(y0, yv), yB = Math.max(y0, yv);
      b += rect(xc - ww / 2, yT, ww, Math.max(1.5, yB - yT), { fill: col, op: hi ? 1 : 0.8, r: 3, title: (d.tips ? d.tips[i] : d.labels[i] + ' · ' + T.inr(v)) });
      if ((hi || i === n - 1) && Math.abs(v) > 0.005) {
        const above = v >= 0;
        b += txt(xc, above ? yT - 7 : yB + 15, (v >= 0 ? '+' : '−') + T.inr(Math.abs(v)).replace('−', ''), { size: 10, anchor: 'middle', fill: col, hero: true, weight: 700 });
      }
      const show = (i % every === 0) || i === n - 1;
      if (show) b += txt(xc, H - 9, d.labels[i], { size: 10, anchor: 'middle', fill: hi ? 'var(--ink)' : 'var(--faint)' });
    });
    return svg(w, H, b);
  };

  C.utils = { txt, svg, line, rect, grid };
})();
