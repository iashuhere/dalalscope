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
    var item = dv ? lotsTxt(S.lots) + ' of ' + (S.ct ? S.ct.label : DERIV[seg]) : S.qty.toLocaleString('en-IN') + ' ' + x.s;
    var skip = d.BROKERS.length - rows.length;
    var bs = best.c.brokerSide, gv = best.c.statutory;
    var o = { seg: seg, buy: buy, sell: sell, rows: rows, t2t: t2t && S.type === 'intra' };
    o.ctx = dv && S.ct ? S.ct.lot.toLocaleString('en-IN') + ' a lot × ' + (S.lots > 1 ? lotsTxt(S.lots) + ' × ' : '') + '₹' + S.ct.price.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 4 }) + ' = ' + inr(v, 0) + (PREM[seg] ? ' premium' : ' contract value') + (S.side === 'both' ? ' each way' : '') + ' · ' + S.ct.src
      : dv ? lotsTxt(S.lots) + ' × ' + inr(S.val, 0) + ' = ' + inr(v, 0) + (PREM[seg] ? ' premium' : ' contract value') + (S.side === 'both' ? ' each way' : '') : S.qty.toLocaleString('en-IN') + ' × ' + inr(x.p) + ' = ' + inr(v, 0) + (S.side === 'both' ? ' each way' : '') + ' · NSE close ' + d.closeShort;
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
  function persist() { store('brc-stock', { s: S.sym, q: S.qty, t: S.type, side: S.side, dv: DV, c: SEL }); store('ds-mine', S.mine); }

  /* futures and options contracts: lot sizes and closing prices, loaded the first time they are needed.
     CT: undefined = not asked for yet, null = could not load (the form then asks for a value per lot) */
  var CT, ctBusy = null, PX = {};
  var GRP = { fut: 'fo', opt: 'fo', mfut: 'mcx', mopt: 'mcx', cfut: 'cds', copt: 'cds' };
  var SEL = { fo: { s: 'NIFTY' }, mcx: { s: 'GOLDM' }, cds: { s: 'USDINR' } };
  Object.keys(SEL).forEach(function (g) { var z = (saved.c || {})[g]; if (z && typeof z.s === 'string') SEL[g] = { s: z.s, e: z.e, k: +z.k || 0, c: z.c === 'PE' ? 'PE' : 'CE' }; });
  var CPOP = { fo: ['NIFTY', 'BANKNIFTY', 'SENSEX', 'FINNIFTY', 'RELIANCE', 'HDFCBANK'], mcx: ['GOLD', 'GOLDM', 'SILVER', 'SILVERM', 'CRUDEOIL', 'NATURALGAS'], cds: ['USDINR', 'EURINR', 'GBPINR', 'JPYINR'] };
  function loadCT() {
    if (ctBusy) return ctBusy;
    var ac = typeof AbortController === 'function' ? new AbortController() : null;
    if (ac) setTimeout(function () { ac.abort(); }, 12000);
    var bust = STOCK_ISO + '-' + new Date().toISOString().slice(0, 13);
    ctBusy = fetch(ROOT + 'data/contracts.json?t=' + bust, ac ? { signal: ac.signal } : {}).then(function (r) { return r.ok ? r.json() : null; }).then(function (d) { CT = d && d.fo ? d : null; }).catch(function () { CT = null; });
    return ctBusy;
  }
  var dt = new Date(), TODAY = dt.getFullYear() + '-' + ('0' + (dt.getMonth() + 1)).slice(-2) + '-' + ('0' + dt.getDate()).slice(-2);
  function live(list) { return (list || []).filter(function (z) { return z[0] >= TODAY; }); }
  function expTxt(iso) { var p = iso.split('-'); return +p[2] + ' ' + MON[+p[1] - 1] + ' ' + p[0]; }
  function legs(txt, c) { return txt.split('|').map(function (z) { var q = z.split(':'); return { k: +q[0], p: +q[c === 'PE' ? 2 : 1] }; }).filter(function (z) { return z.p > 0; }); }
  function pool(type) { var g = CT && CT[GRP[type]]; return g ? g.list.filter(function (x) { return live(H.PREM[type] ? x.o : x.f).length; }) : []; }
  /* the chosen contract, with anything missing or expired replaced by the nearest sensible choice */
  function contract(type) {
    var g = GRP[type], L = pool(type), z = SEL[g], prem = !!H.PREM[type]; if (!L.length) return null;
    var pick = function (s) { return L.filter(function (x) { return x.s === s; })[0]; };
    var x = pick(z.s) || pick(CPOP[g][0]) || L[0], ex = live(prem ? x.o : x.f);
    var e = ex.filter(function (q) { return q[0] === z.e; })[0] || ex[0];
    var o = { x: x, exps: ex.map(function (q) { return q[0]; }), e: e[0], lot: e[1], c: z.c === 'PE' ? 'PE' : 'CE' };
    if (prem) {
      o.ks = legs(e[2], o.c); if (!o.ks.length) { o.c = o.c === 'CE' ? 'PE' : 'CE'; o.ks = legs(e[2], o.c); }
      if (!o.ks.length) return null;
      var ref = x.x === 'MCX' ? (x.f.filter(function (q) { return q[0] >= e[0]; })[0] || x.f[0])[2] : x.u;
      o.atm = o.ks.reduce(function (a, b) { return Math.abs(b.k - ref) < Math.abs(a.k - ref) ? b : a; });
      var k = o.ks.filter(function (q) { return q.k === z.k; })[0] || o.atm; o.k = k.k; o.close = k.p;
    } else o.close = e[2];
    o.key = [type, x.s, o.e, prem ? o.k + o.c : ''].join('|');
    o.price = PX[o.key] || o.close;
    o.label = x.s + (prem ? ' ' + o.k.toLocaleString('en-IN') + (o.c === 'CE' ? ' call' : ' put') : ' futures') + ' (' + expTxt(o.e).replace(/ \d{4}$/, '') + ')';
    o.src = PX[o.key] ? 'your price' : x.x === 'MCX' ? 'MCX previous close' : x.x + ' close ' + closeShort(CT[g].date);
    return o;
  }
  function choice(ch) { var g = GRP[S.type], c = contract(S.type), z = { s: c.x.s, e: c.e, k: c.k, c: c.c }; for (var i in ch) z[i] = ch[i]; SEL[g] = z; change(); }
  function opts(el, list, val) { var h = list.map(function (z) { return '<option value="' + esc(z[0]) + '">' + esc(z[1]) + '</option>'; }).join(''); if (el._h !== h) { el.innerHTML = h; el._h = h; } el.value = val; }

  var inp = $('stk'), qty = $('qty'), CUR = null;
  function render() {
    var dv = DV[S.type], ct = null;
    if (dv && CT === undefined) { /* keep the last answer on screen until the contract list arrives */
      var want = /^[mc]/.test(S.type) ? S.type.charAt(0) + 'fut' : S.type;
      $('types').querySelectorAll('button').forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-t') === want)); });
      $('ansLab').textContent = 'Loading contracts…'; loadCT().then(render); return;
    }
    if (dv) { ct = contract(S.type); S.val = ct ? ct.lot * ct.price : dv.v; S.lots = dv.l; }
    S.ct = ct;
    var x = BY[S.sym], o = H.view(S, x, { BROKERS: BROKERS, compute: compute, closeShort: closeShort(STOCK_ISO) });
    CUR = o;
    inp.placeholder = x.s + ' · ' + x.n;
    if (document.activeElement !== qty) qty.value = S.qty;
    var grp = o.seg.charAt(0) === 'm' || o.seg.charAt(0) === 'c' ? o.seg.charAt(0) + 'fut' : o.seg, sub = grp === 'mfut' || grp === 'cfut';
    $('types').querySelectorAll('button').forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-t') === grp)); });
    $('kind').hidden = !sub;
    $('kind').querySelectorAll('button').forEach(function (b) { b.setAttribute('aria-pressed', String(o.seg.slice(1) === b.getAttribute('data-k'))); });
    document.querySelectorAll('.hm-eq').forEach(function (e) { e.hidden = !!dv; }); [['.hm-ct', !!ct], ['.hm-op', !!ct && !!H.PREM[S.type]], ['.hm-dv', !!dv && !ct], ['.hm-lt', !!dv]].forEach(function (z) { document.querySelectorAll(z[0]).forEach(function (e) { e.hidden = !z[1]; }); });
    if (ct) {
      var g = GRP[S.type], L = pool(S.type);
      $('ctrL').textContent = g === 'fo' ? 'Index or stock' : g === 'mcx' ? 'Commodity' : 'Currency pair';
      $('ctr').placeholder = ct.x.s + ' · ' + ct.x.n;
      opts($('exp'), ct.exps.map(function (e) { return [e, expTxt(e)]; }), ct.e);
      if (ct.ks) {
        opts($('strike'), ct.ks.map(function (q) { return [q.k, q.k.toLocaleString('en-IN', { maximumFractionDigits: 4 }) + (q === ct.atm ? ' (ATM)' : '')]; }), ct.k);
        $('cp').querySelectorAll('button').forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-c') === ct.c)); });
      }
      $('cpxL').textContent = (ct.ks ? 'Premium' : 'Price') + ' (₹)';
      if (document.activeElement !== $('cpx')) $('cpx').value = ct.price;
      /* rewrite only on a real change: a redraw between press and release would swallow the tap */
      var ph = CPOP[g].filter(function (s) { return L.some(function (x) { return x.s === s; }); }).map(function (s) { return '<button type="button" data-s="' + esc(s) + '" aria-pressed="' + (s === ct.x.s) + '">' + esc(s) + '</button>'; }).join('');
      if ($('cpop')._h !== ph) { $('cpop').innerHTML = ph; $('cpop')._h = ph; }
    }
    if (dv) {
      $('dvalL').textContent = (H.PREM[o.seg] ? 'Premium' : 'Contract value') + ' per lot (₹)';
      if (document.activeElement !== $('dval')) $('dval').value = dv.v;
      if (document.activeElement !== $('dlots')) $('dlots').value = dv.l;
    }
    $('plans-h').textContent = (o.count === BROKERS.length ? 'All ' : '') + o.count + ' plans for this trade';
    $('side').value = S.side; $('mine').value = S.mine;
    $('pop').querySelectorAll('button').forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-s') === x.s)); });
    var bse = ct && ct.x.x === 'BSE';
    $('t2t').hidden = !o.t2t && !bse; $('t2t').textContent = bse ? ct.x.s + ' trades on BSE. Its exchange fee is worked out at NSE’s rate here, so the tax part can be slightly off. The ranking isn’t affected.' : x.s + ' trades in the trade-to-trade segment, so intraday isn’t allowed. Showing delivery.';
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

  /* a search box with a list under it, used for stocks and for contracts */
  function combo(inp, lb, find, none, pick) {
    var hits = [], act = -1;
    function open() {
      hits = find(inp.value.trim()); if (!hits) { close(); return; }
      act = hits.length ? 0 : -1;
      lb.innerHTML = hits.length ? hits.map(function (x, i) { return '<li role="option" id="' + lb.id + i + '" aria-selected="' + (i === act) + '" data-i="' + i + '"><b>' + esc(x.s) + '</b><small>' + esc(x.n) + '</small></li>'; }).join('')
        : '<li role="option" aria-disabled="true"><small>' + none() + '</small></li>';
      lb.hidden = false; lb.scrollTop = 0; inp.setAttribute('aria-expanded', 'true');
    }
    function close() { lb.hidden = true; inp.setAttribute('aria-expanded', 'false'); inp.removeAttribute('aria-activedescendant'); act = -1; }
    function mark() { lb.querySelectorAll('li[data-i]').forEach(function (li) { var on = +li.getAttribute('data-i') === act; li.setAttribute('aria-selected', String(on)); if (on) { if (li.offsetTop < lb.scrollTop) lb.scrollTop = li.offsetTop; else if (li.offsetTop + li.offsetHeight > lb.scrollTop + lb.clientHeight) lb.scrollTop = li.offsetTop + li.offsetHeight - lb.clientHeight; } }); if (act >= 0) inp.setAttribute('aria-activedescendant', lb.id + act); }
    function choose(x) { inp.value = ''; close(); pick(x); }
    inp.addEventListener('input', open);
    inp.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { if (lb.hidden) open(); else if (hits.length) { act = (act + (e.key === 'ArrowDown' ? 1 : hits.length - 1)) % hits.length; mark(); } e.preventDefault(); }
      else if (e.key === 'Enter') { if (act >= 0 && hits[act]) choose(hits[act]); e.preventDefault(); }
      else if (e.key === 'Escape') close();
    });
    lb.addEventListener('mousedown', function (e) { e.preventDefault(); });
    lb.addEventListener('click', function (e) { var li = e.target.closest('li[data-i]'); if (li) choose(hits[+li.getAttribute('data-i')]); });
    inp.addEventListener('blur', function () { setTimeout(close, 150); });
    return open;
  }
  /* stock search across every NSE stock */
  var openList = combo(inp, $('stkList'), function (q) { return q ? searchStocks(STOCKS, q, 8) : null; }, function () { return STOCK_PARTIAL ? 'Loading the full stock list…' : 'No NSE stock matches that'; },
    function (x) { S.sym = x.s; pendingSym = null; change(); });
  /* contracts: the whole list opens on focus, typing narrows it */
  var openCt = combo($('ctr'), $('ctrList'), function (q) {
    var L = pool(S.type), n = q.toLowerCase().replace(/[^a-z0-9&]/g, ''); if (!n) return L;
    var score = function (x) { var s = x.s.toLowerCase(), m = x.n.toLowerCase().replace(/[^a-z0-9&]/g, ''); return s === n ? 0 : s.indexOf(n) === 0 ? 1 : m.indexOf(n) === 0 ? 2 : s.indexOf(n) > 0 ? 3 : m.indexOf(n) > 0 ? 4 : 9; };
    return L.map(function (x, i) { return { x: x, r: score(x), i: i }; }).filter(function (z) { return z.r < 9; }).sort(function (a, b) { return a.r - b.r || a.i - b.i; }).map(function (z) { return z.x; });
  }, function () { return 'No contract matches that'; }, function (x) { choice({ s: x.s, e: '', k: 0 }); });
  $('ctr').addEventListener('focus', openCt); $('ctr').addEventListener('click', openCt);
  $('cpop').addEventListener('click', function (e) { var b = e.target.closest('button'); if (b) choice({ s: b.getAttribute('data-s'), e: '', k: 0 }); });
  $('exp').addEventListener('change', function () { choice({ e: this.value }); });
  $('strike').addEventListener('change', function () { choice({ k: +this.value }); });
  $('cp').addEventListener('click', function (e) { var b = e.target.closest('button'); if (b) choice({ c: b.getAttribute('data-c') }); });
  $('cpx').addEventListener('input', function () { var c = contract(S.type), n = +this.value; if (!c) return; if (n > 0 && n !== c.close) PX[c.key] = Math.min(n, 1e7); else delete PX[c.key]; render(); });
  $('cpx').addEventListener('blur', render);
  ['pointerover', 'focusin'].forEach(function (ev) { $('types').addEventListener(ev, loadCT, { once: true }); });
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
  $('jobCalc').addEventListener('click', function () { setTimeout(function () { (DV[S.type] ? S.ct ? $('ctr') : $('dval') : inp).focus({ preventScroll: true }); }, 350); });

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
