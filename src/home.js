/* DalalScope home page: the calculator.
   view() is pure: the build uses it to write the first answer into the page (fast first paint, readable
   without JavaScript), and the browser uses the same function after every change. */
var DSHome = (function () {
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function inr(n, dec) { dec = dec == null ? 2 : dec; return '₹' + Number(n).toLocaleString('en-IN', { minimumFractionDigits: dec, maximumFractionDigits: dec }); }
  function fullName(b) { return b.name + (b.plan && b.plan !== 'Standard' ? ' ' + b.plan : ''); }
  function join(a) { return a.length <= 1 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]; }
  function ord(n) { return n + (n % 10 === 1 && n % 100 !== 11 ? 'st' : n % 10 === 2 && n % 100 !== 12 ? 'nd' : n % 10 === 3 && n % 100 !== 13 ? 'rd' : 'th'); }
  function slugify(s) { return s.toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''); }
  function pct(p) { return (+(p * 100).toFixed(4)) + '%'; }
  function ruleText(r) {
    if (!r) return 'Not offered';
    switch (r.t) {
      case 'z': return '₹0';
      case 'f': return '₹' + r.a + ' an order';
      case 'l': return (r.p >= 0.025 ? '₹' + r.a + ' an order' : '₹' + r.a + ' or ' + pct(r.p)) + (r.mn ? ', min ₹5' : '');
      case 'p': return pct(r.p) + ' of value' + (r.min ? ', min ₹' + r.min : '');
      case 'lot': return '₹' + r.a + ' a lot' + (r.p ? ' or ' + pct(r.p) + ' if higher' : '');
    }
    return '';
  }
  function bar(c, max) {
    return '<span class="hm-bar" aria-hidden="true"><i class="b1" style="width:' + (c.brokerSide / max * 100).toFixed(2) + '%"></i><i class="b2" style="width:' + (c.statutory / max * 100).toFixed(2) + '%"></i></span>';
  }

  /* futures and options: priced on contract value (or premium) per lot, not on a stock price */
  var DERIV = { fut: 'futures', opt: 'options', mfut: 'commodity futures', mopt: 'commodity options', cfut: 'currency futures', copt: 'currency options' };
  var PREM = { opt: 1, mopt: 1, copt: 1 };
  function lotsTxt(n) { return n.toLocaleString('en-IN') + (n === 1 ? ' lot' : ' lots'); }
  function taxName(seg) { return seg === 'mfut' || seg === 'mopt' ? 'CTT' : seg === 'cfut' || seg === 'copt' ? '' : 'STT'; }

  /* S: { qty, type: a segment id, val: ₹ per lot and lots (derivatives), side: 'both'|'buy'|'sell', mine, all }, x: stock row, d: { BROKERS, compute, closeShort } */
  function view(S, x, d) {
    var dv = !!DERIV[S.type], v = dv ? S.val * S.lots : x.p * S.qty, t2t = !dv && (x.t === 'T2T' || x.t === 'Z'), seg = t2t ? 'del' : S.type;
    var buy = S.side !== 'sell' ? v : 0, sell = S.side !== 'buy' ? v : 0;
    var sideTxt = S.side === 'buy' ? 'buy' : S.side === 'sell' ? 'sell' : 'buy and sell';
    var rows = d.BROKERS.map(function (b) { return { b: b, c: d.compute(b, seg, buy, sell, 1, dv ? S.lots : 1) }; }).filter(function (r) { return r.c; });
    rows.sort(function (a, z) { return a.c.total - z.c.total; });
    var min = rows[0].c.total, worst = rows[rows.length - 1], max = worst.c.total;
    var cheapest = rows.filter(function (r) { return r.c.total - min < 0.005; }), best = rows[0];
    var what = dv ? sideTxt : (seg === 'del' ? 'delivery' : 'intraday') + ', ' + sideTxt;
    var item = dv ? lotsTxt(S.lots) + ' of ' + DERIV[seg] : S.qty.toLocaleString('en-IN') + ' ' + x.s;
    var skip = d.BROKERS.length - rows.length;
    var bs = best.c.brokerSide, gv = best.c.statutory;
    var o = { seg: seg, buy: buy, sell: sell, rows: rows, t2t: t2t && S.type === 'intra' };
    o.ctx = dv ? lotsTxt(S.lots) + ' × ' + inr(S.val, 0) + ' = ' + inr(v, 0) + (PREM[seg] ? ' premium' : ' contract value') + (S.side === 'both' ? ' each way' : '') : S.qty.toLocaleString('en-IN') + ' × ' + inr(x.p) + ' = ' + inr(v, 0) + (S.side === 'both' ? ' each way' : '') + ' · NSE close ' + d.closeShort;
    o.ansLab = 'Cheapest for ' + item + ', ' + what;
    o.bestName = esc(join(cheapest.map(function (r) { return fullName(r.b); })));
    o.bestTot = inr(min) + '<small>all in</small>';
    o.s1 = min > 0 ? (bs / min * 100).toFixed(2) : '0'; o.s2 = min > 0 ? (gv / min * 100).toFixed(2) : '0';
    o.splitLabel = inr(bs) + ' to the broker, ' + inr(gv) + ' tax and exchange fees';
    o.k1 = bs < 0.005 ? '<span><b>₹0</b> goes to ' + esc(best.b.name) + ': no brokerage on this trade</span>'
      : '<span><b>' + inr(bs) + '</b> goes to ' + esc(best.b.name) + (seg === 'del' && sell > 0 ? ' (brokerage, GST and DP)' : ' (brokerage and GST)') + '</span>';
    o.k2 = '<span><b>' + inr(gv) + '</b> is ' + (taxName(seg) ? taxName(seg) + ', stamp duty' : 'stamp duty') + ' and exchange fees, the same at every broker</span>';
    o.worst = 'The priciest plan, ' + esc(fullName(worst.b)) + ', charges <b>' + inr(max) + '</b> for the same trade: ' + inr(max - min) + ' more.';
    var agg = cheapest.filter(function (r) { return r.b.src === 'agg'; });
    o.cav = agg.length ? esc(join(agg.map(function (r) { return r.b.name; }))) + ' rates come from comparison sites, not the broker’s own page. Confirm before you open an account.' : '';
    o.top5 = rows.slice(0, 5).map(function (r, i) {
      return '<li class="' + (r.b.id === S.mine ? 'me' : '') + '"><span class="hm-r">' + (i + 1) + '</span><span class="hm-n">' + esc(fullName(r.b)) + '</span>' + bar(r.c, max) + '<span class="hm-t">' + inr(r.c.total) + '</span></li>';
    }).join('');
    var mi = -1; rows.forEach(function (r, i) { if (mi < 0 && r.b.id === S.mine) mi = i; });
    var mb = S.mine && mi < 0 ? d.BROKERS.filter(function (b) { return b.id === S.mine; })[0] : null;
    o.mineOut = mb ? '<b>' + esc(fullName(mb)) + '</b> ' + ((mb.unl || []).indexOf(seg) >= 0 ? 'doesn’t publish a rate for ' : 'doesn’t offer ') + (DERIV[seg] || 'this trade') + '.' : mi < 0 ? '' : rows[mi].c.total - min < 0.005 ? '<b>' + esc(fullName(rows[mi].b)) + '</b> is the cheapest for this trade. Nothing to save here.'
      : 'At <b>' + esc(fullName(rows[mi].b)) + '</b> you’d pay <b>' + inr(rows[mi].c.total) + '</b>, ' + ord(mi + 1) + ' of ' + rows.length + '. That’s <b style="color:var(--lock)">' + inr(rows[mi].c.total - min) + ' more</b> than the cheapest on this trade.';
    o.plansSub = item + ', ' + what + '. Tap a plan for the full breakdown and the small print.' + (skip ? ' ' + skip + (skip === 1 ? ' plan is' : ' plans are') + ' left out: no ' + DERIV[seg] + ', or no published rate.' : '');
    o.plist = (S.all ? rows : rows.slice(0, 10)).map(function (r, i) {
      var c = r.c, b = r.b, top = c.total - min < 0.005;
      return '<li class="' + (top ? 'top' : '') + (b.id === S.mine ? ' me' : '') + '"><details data-id="' + esc(b.id) + '"><summary><span class="hm-r">' + (i + 1) + '</span>' +
        '<span class="hm-pn"><b>' + esc(b.name) + '</b><small>' + esc(b.plan === 'Standard' ? 'Standard plan' : b.plan) + (b.src === 'agg' ? ' · rates from comparison sites' : '') + '</small></span>' +
        '<span class="hm-pc">' + esc(ruleText(b.r[seg])) + '<small>brokerage</small></span>' + bar(c, max) +
        '<span class="hm-pt"><b>' + inr(c.total) + '</b><small>' + (top ? 'cheapest' : '+' + inr(c.total - min)) + '</small></span><span class="hm-chev" aria-hidden="true">▶</span></summary></details></li>';
    }).join('');
    o.count = rows.length;
    o.more = S.all ? 'Show the top 10 only' : 'Show all ' + rows.length + ' plans';
    return o;
  }
  function breakdown(r, seg, sell, root) {
    var c = r.c, b = r.b;
    var tr = function (a, z, cls) { return '<tr' + (cls ? ' class="' + cls + '"' : '') + '><td>' + a + '</td><td>' + z + '</td></tr>'; };
    return '<div class="hm-bd"><table><tbody>' +
      tr('Paid to ' + esc(b.name), '', 'g') + tr('Brokerage (' + esc(ruleText(b.r[seg])) + ')', inr(c.brok)) + tr('GST on brokerage (18%)', inr(c.gstBrok)) +
      (seg === 'del' && sell > 0 ? tr('DP charge on the sell', c.dpMissing ? 'not published' : inr(c.dp)) : '') +
      tr('Government and exchange', '', 'g') + (taxName(seg) ? tr(taxName(seg), inr(c.stt)) : '') + tr('Exchange and SEBI fees', inr(c.txn)) + tr('GST on exchange fees', inr(c.gstOther)) + tr('Stamp duty', inr(c.stamp)) +
      tr('Total you pay', inr(c.total), 'tt') + '</tbody></table>' +
      '<div><h3>Watch out for</h3><ul>' + (b.notes || []).map(function (n) { return '<li>' + esc(n) + '</li>'; }).join('') + '</ul><p style="margin-top:10px">AMC: ' + esc(b.amc || 'not published') +
      ' · <a href="' + root + 'brokers/' + slugify(b.name) + '/">' + esc(b.name) + ' charges page</a></p></div></div>';
  }
  return { DERIV: DERIV, PREM: PREM, view: view, breakdown: breakdown, esc: esc, inr: inr, fullName: fullName };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = DSHome;

/* ---------- browser ---------- */
if (typeof document !== 'undefined') (function () {
  var $ = function (id) { return document.getElementById(id); };
  var H = DSHome, esc = H.esc;
  var ROOT = (document.body && document.body.getAttribute('data-root')) || '';
  var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var closeShort = function (iso) { var p = iso.split('-'); return +p[2] + ' ' + MON[+p[1] - 1]; };
  var STOCKS = [], BY = {};
  function indexStocks(list) { STOCKS = list; BY = {}; list.forEach(function (x) { BY[x.s] = x; }); }
  indexStocks(parseStocks(STOCK_DATA).filter(function (x) { return x.s && x.n && x.p > 0; }));
  function load(k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } }
  function store(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }

  var saved = load('brc-stock') || {};
  var S = { sym: 'HDFCBANK', qty: 250, type: 'del', side: 'both', mine: load('ds-mine') || '', all: false };
  if (saved.s) S.sym = saved.s;
  if (saved.q > 0) S.qty = Math.min(1e7, Math.floor(saved.q));
  if (saved.t === 'del' || saved.t === 'intra' || H.DERIV[saved.t]) S.type = saved.t;
  var DV = {};
  Object.keys(H.DERIV).forEach(function (k) { var z = (saved.dv || {})[k] || {}; DV[k] = { v: z.v > 0 ? +z.v : REF[k], l: z.l >= 1 ? Math.min(1e4, Math.floor(z.l)) : 1 }; });
  if (saved.side === 'both' || saved.side === 'buy' || saved.side === 'sell') S.side = saved.side;
  var pendingSym = BY[S.sym] ? null : S.sym;
  if (!BY[S.sym]) S.sym = BY.HDFCBANK ? 'HDFCBANK' : STOCKS[0].s;
  function persist() { store('brc-stock', { s: S.sym, q: S.qty, t: S.type, side: S.side, dv: DV }); store('ds-mine', S.mine); }

  var inp = $('stk'), lb = $('stkList'), qty = $('qty'), hits = [], act = -1, CUR = null;
  function render() {
    var dv = DV[S.type]; if (dv) { S.val = dv.v; S.lots = dv.l; }
    var x = BY[S.sym], o = H.view(S, x, { BROKERS: BROKERS, compute: compute, closeShort: closeShort(STOCK_ISO) });
    CUR = o;
    inp.placeholder = x.s + ' · ' + x.n;
    if (document.activeElement !== qty) qty.value = S.qty;
    var grp = o.seg.charAt(0) === 'm' || o.seg.charAt(0) === 'c' ? o.seg.charAt(0) + 'fut' : o.seg, sub = grp === 'mfut' || grp === 'cfut';
    $('types').querySelectorAll('button').forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-t') === grp)); });
    $('kind').hidden = !sub;
    $('kind').querySelectorAll('button').forEach(function (b) { b.setAttribute('aria-pressed', String(o.seg.slice(1) === b.getAttribute('data-k'))); });
    document.querySelectorAll('.hm-eq').forEach(function (e) { e.hidden = !!dv; }); document.querySelectorAll('.hm-dv').forEach(function (e) { e.hidden = !dv; });
    if (dv) {
      $('dvalL').textContent = (H.PREM[o.seg] ? 'Premium' : 'Contract value') + ' per lot (₹)';
      if (document.activeElement !== $('dval')) $('dval').value = dv.v;
      if (document.activeElement !== $('dlots')) $('dlots').value = dv.l;
    }
    $('plans-h').textContent = (o.count === BROKERS.length ? 'All ' : '') + o.count + ' plans for this trade';
    $('side').value = S.side; $('mine').value = S.mine;
    $('pop').querySelectorAll('button').forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-s') === x.s)); });
    $('t2t').hidden = !o.t2t; $('t2t').textContent = x.s + ' trades in the trade-to-trade segment, so intraday isn’t allowed. Showing delivery.';
    $('ctx').textContent = o.ctx;
    $('ansLab').textContent = o.ansLab; $('bestName').innerHTML = o.bestName; $('bestTot').innerHTML = o.bestTot;
    $('s1').style.width = o.s1 + '%'; $('s2').style.width = o.s2 + '%'; $('split').setAttribute('aria-label', o.splitLabel);
    $('k1').innerHTML = o.k1; $('k2').innerHTML = o.k2; $('worst').innerHTML = o.worst;
    $('cav').hidden = !o.cav; $('cav').innerHTML = o.cav;
    $('top5').innerHTML = o.top5; $('mineOut').innerHTML = o.mineOut;
    $('plansSub').textContent = o.plansSub; $('plist').innerHTML = o.plist;
    $('moreB').textContent = o.more; $('moreB').setAttribute('aria-expanded', String(S.all));
  }
  function change() { persist(); render(); }

  /* stock search across every NSE stock */
  function openList() {
    var q = inp.value.trim();
    if (!q) { closeList(); return; }
    hits = searchStocks(STOCKS, q, 8); act = hits.length ? 0 : -1;
    lb.innerHTML = hits.length ? hits.map(function (x, i) { return '<li role="option" id="o' + i + '" aria-selected="' + (i === act) + '" data-i="' + i + '"><b>' + esc(x.s) + '</b><small>' + esc(x.n) + '</small></li>'; }).join('')
      : '<li role="option" aria-disabled="true"><small>' + (STOCK_PARTIAL ? 'Loading the full stock list…' : 'No NSE stock matches that') + '</small></li>';
    lb.hidden = false; inp.setAttribute('aria-expanded', 'true');
  }
  function closeList() { lb.hidden = true; inp.setAttribute('aria-expanded', 'false'); inp.removeAttribute('aria-activedescendant'); act = -1; }
  function mark() { lb.querySelectorAll('li[data-i]').forEach(function (li) { li.setAttribute('aria-selected', String(+li.getAttribute('data-i') === act)); }); if (act >= 0) inp.setAttribute('aria-activedescendant', 'o' + act); }
  function choose(x) { S.sym = x.s; pendingSym = null; inp.value = ''; closeList(); change(); }
  inp.addEventListener('input', openList);
  inp.addEventListener('keydown', function (e) {
    if (e.key === 'ArrowDown' && hits.length) { act = (act + 1) % hits.length; mark(); e.preventDefault(); }
    else if (e.key === 'ArrowUp' && hits.length) { act = (act - 1 + hits.length) % hits.length; mark(); e.preventDefault(); }
    else if (e.key === 'Enter') { if (act >= 0 && hits[act]) choose(hits[act]); e.preventDefault(); }
    else if (e.key === 'Escape') closeList();
  });
  lb.addEventListener('mousedown', function (e) { var li = e.target.closest('li[data-i]'); if (li) { e.preventDefault(); choose(hits[+li.getAttribute('data-i')]); } });
  inp.addEventListener('blur', function () { setTimeout(closeList, 150); });
  $('pop').addEventListener('click', function (e) { var b = e.target.closest('button'); if (b && BY[b.getAttribute('data-s')]) { S.sym = b.getAttribute('data-s'); pendingSym = null; change(); } });

  function step(dir) { var s = S.qty >= 1000 ? 100 : S.qty >= 100 ? 10 : 1; S.qty = Math.max(1, S.qty + dir * s); change(); }
  $('qm').addEventListener('click', function () { step(-1); });
  $('qp').addEventListener('click', function () { step(1); });
  qty.addEventListener('input', function () { var n = Math.floor(+qty.value); if (n >= 1) { S.qty = Math.min(n, 1e7); change(); } });
  qty.addEventListener('blur', function () { qty.value = S.qty; });
  $('types').addEventListener('click', function (e) { var b = e.target.closest('button'); if (b) { S.type = b.getAttribute('data-t'); change(); } });
  $('kind').addEventListener('click', function (e) { var b = e.target.closest('button'); if (b) { S.type = S.type.charAt(0) + b.getAttribute('data-k'); change(); } });
  $('dval').addEventListener('input', function () { var n = +this.value; if (n > 0 && DV[S.type]) { DV[S.type].v = Math.min(n, 1e10); change(); } });
  $('dlots').addEventListener('input', function () { var n = Math.floor(+this.value); if (n >= 1 && DV[S.type]) { DV[S.type].l = Math.min(n, 1e4); change(); } });
  $('dval').addEventListener('blur', render); $('dlots').addEventListener('blur', render);
  function lot(n) { var z = DV[S.type]; if (z) { z.l = Math.min(1e4, Math.max(1, z.l + n)); change(); } }
  $('lm').addEventListener('click', function () { lot(-1); });
  $('lp').addEventListener('click', function () { lot(1); });
  $('side').addEventListener('change', function (e) { S.side = e.target.value; change(); });
  $('mine').addEventListener('change', function (e) { S.mine = e.target.value; change(); });
  $('moreB').addEventListener('click', function () { S.all = !S.all; render(); if (!S.all) $('plans').scrollIntoView(); });
  $('jobCalc').addEventListener('click', function () { setTimeout(function () { (DV[S.type] ? $('dval') : inp).focus({ preventScroll: true }); }, 350); });

  /* a plan's breakdown is drawn when it is opened */
  $('plist').addEventListener('toggle', function (e) {
    var dl = e.target; if (!dl.open || dl.querySelector('.hm-bd') || !CUR) return;
    var id = dl.getAttribute('data-id'), r = CUR.rows.filter(function (z) { return z.b.id === id; })[0];
    if (r) dl.insertAdjacentHTML('beforeend', H.breakdown(r, CUR.seg, CUR.sell, ROOT));
  }, true);

  /* news: three at first */
  $('newsMore').addEventListener('click', function () {
    var l = $('newsList'), open = !l.classList.contains('open');
    l.classList.toggle('open', open); this.textContent = open ? 'Fewer headlines' : 'More headlines'; this.setAttribute('aria-expanded', String(open));
  });

  /* old links to the rate-card table still land on it */
  function openRates() { if (location.hash === '#rate-cards') { var d = $('rate-cards'); d.open = true; d.scrollIntoView(); } }
  addEventListener('hashchange', openRates); openRates();

  render();

  /* the page ships with popular stocks; every NSE stock loads in the background */
  function getJSON(name) { return fetch(ROOT + 'data/' + name + '?t=' + Date.now(), { cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; }); }
  function applyPrices(doc) {
    if (!doc || typeof doc.data !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(doc.date) || doc.date < STOCK_ISO) return;
    var fresh = parseStocks(doc.data).filter(function (x) { return x.s && x.n && x.p > 0; });
    if (fresh.length < 500) return;
    indexStocks(fresh); STOCK_PARTIAL = false; STOCK_ISO = doc.date;
    if (pendingSym && BY[pendingSym]) { S.sym = pendingSym; pendingSym = null; }
    if (!BY[S.sym]) S.sym = BY.HDFCBANK ? 'HDFCBANK' : STOCKS[0].s;
    render();
    if (document.activeElement === inp && inp.value.trim()) openList();
  }
  if (location.protocol !== 'file:') {
    var busy = false;
    var go = function () { if (busy) return; busy = true; getJSON('prices-meta.json').then(function (pm) { if (pm && pm.date && (STOCK_PARTIAL || pm.date > STOCK_ISO)) getJSON('prices.json').then(applyPrices); }); };
    if (document.readyState === 'complete') setTimeout(go, 300); else addEventListener('load', function () { setTimeout(go, 300); });
    inp.addEventListener('focus', function once() { inp.removeEventListener('focus', once); if (STOCK_PARTIAL) go(); });
  }
})();
