/* DalalScope: "How much would you save by switching broker?"
   Works in Node (build-time first render) and in the browser (live updates).
   Costs come from the shared engine's compute(): brokerage, GST, STT, exchange and SEBI fees,
   stamp duty and, on delivery sells, the DP charge. Demat AMC is shown separately, as published. */
(function (root) {
  var SEGS = [
    { k: 'del', seg: 'del', label: 'Delivery', unit: 'Value per trade (₹)', hint: 'Shares you buy and later sell' },
    { k: 'intra', seg: 'intra', label: 'Intraday', unit: 'Value per trade (₹)', hint: 'Bought and sold the same day' },
    { k: 'opt', seg: 'opt', label: 'Options', unit: 'Premium per trade (₹)', hint: 'Index or stock options', lots: true },
    { k: 'fut', seg: 'fut', label: 'Futures', unit: 'Contract value (₹)', hint: 'Index or stock futures' }
  ];
  var PRESETS = {
    investor: { name: 'Investor', del: [4, 50000], intra: [0, 100000], opt: [0, 10000, 1], fut: [0, 1000000] },
    intraday: { name: 'Intraday trader', del: [0, 50000], intra: [20, 100000], opt: [0, 10000, 1], fut: [0, 1000000] },
    options: { name: 'Options trader', del: [0, 50000], intra: [0, 100000], opt: [40, 10000, 1], fut: [0, 1000000] },
    mix: { name: 'A bit of everything', del: [4, 50000], intra: [10, 100000], opt: [20, 10000, 1], fut: [0, 1000000] }
  };
  var SMALL = 1000; /* below this yearly saving, say it is probably not worth moving */

  function inr(n) { return '₹' + Math.round(n).toLocaleString('en-IN'); }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function label(p) { return p.plan === 'Standard' ? p.name : /^by /.test(p.plan) ? p.name + ' ' + p.plan : p.name + ' · ' + p.plan; }
  function short(p) { return p.plan === 'Standard' || /^by /.test(p.plan) ? label(p) : p.name + ' (' + p.plan.replace(/\s*\(default\)/i, '') + ')'; }
  function amt(v) { return v >= 1e7 ? '₹' + +(v / 1e7).toFixed(2) + ' crore' : v >= 1e5 ? '₹' + +(v / 1e5).toFixed(2) + ' lakh' : '₹' + Math.round(v).toLocaleString('en-IN'); }

  /* yearly trading cost of one plan for a profile; null if the plan lacks a segment the profile uses */
  function yearOf(compute, p, prof) {
    var by = {}, total = 0, missing = [];
    SEGS.forEach(function (s) {
      var a = prof[s.k]; if (!a || !(a[0] > 0) || !(a[1] > 0)) return;
      var c = compute(p, s.seg, a[1], a[1], 1, s.lots ? (a[2] || 1) : 1);
      if (!c) { missing.push(s.label.toLowerCase()); return; }
      by[s.k] = c.total * a[0] * 12; total += by[s.k];
    });
    return { total: total, by: by, missing: missing };
  }
  function used(prof) { return SEGS.filter(function (s) { var a = prof[s.k]; return a && a[0] > 0 && a[1] > 0; }); }
  function profText(prof) {
    return used(prof).map(function (s) {
      var a = prof[s.k];
      return a[0] + ' ' + s.label.toLowerCase() + ' trade' + (a[0] > 1 ? 's' : '') + ' of ' + amt(a[1]) + (s.k === 'opt' ? ' premium' + (a[2] > 1 ? ', ' + a[2] + ' lots' : '') : s.k === 'fut' ? ' contract value' : '');
    }).join(', ') + ' a month';
  }

  function encode(id, prof) {
    var h = 'b=' + encodeURIComponent(id);
    SEGS.forEach(function (s) { var a = prof[s.k]; if (a && a[0] > 0) h += '&' + s.k + '=' + a.slice(0, s.lots ? 3 : 2).join('x'); });
    return h;
  }
  function decode(hash, plans) {
    var q = {}; String(hash || '').replace(/^#/, '').split('&').forEach(function (kv) { var p = kv.split('='); if (p[1]) q[p[0]] = decodeURIComponent(p[1]); });
    if (!q.b || !plans.some(function (p) { return p.id === q.b; })) return null;
    var prof = { del: [0, 50000], intra: [0, 100000], opt: [0, 10000, 1], fut: [0, 1000000] }, any = false;
    SEGS.forEach(function (s) {
      if (!q[s.k]) return;
      var n = q[s.k].split('x').map(Number);
      if (n.every(function (x) { return isFinite(x) && x >= 0; })) { prof[s.k] = [Math.min(n[0], 2000), Math.min(n[1] || 0, 1e9), s.lots ? Math.max(1, Math.min(n[2] || 1, 1000)) : 1]; any = any || n[0] > 0; }
    });
    return any ? { id: q.b, prof: prof } : null;
  }

  function render(compute, plans, id, prof, site) {
    var me = plans.filter(function (p) { return p.id === id; })[0] || plans[0];
    var segsUsed = used(prof);
    if (!segsUsed.length) return '<p class="empty">Enter how many trades you make in a month to see what a year costs.</p>';
    var mine = yearOf(compute, me, prof);
    if (mine.missing.length) return '<p class="empty">' + esc(short(me)) + ' does not offer ' + esc(mine.missing.join(' or ')) + ' trading on the plan we track. Pick another broker or set those trades to 0.</p>';
    var rows = plans.map(function (p) { var y = yearOf(compute, p, prof); return { p: p, y: y }; });
    var ok = rows.filter(function (r) { return !r.y.missing.length; }).sort(function (a, z) { return a.y.total - z.y.total; });
    var skipped = rows.length - ok.length;
    var best = ok[0], dear = ok[ok.length - 1];
    var pos = ok.filter(function (r) { return r.y.total < mine.total - 0.5; }).length + 1;
    var save = mine.total - best.y.total;
    var tiedBest = ok.filter(function (r) { return r.y.total < best.y.total + 0.5; });
    var bestNames = tiedBest.map(function (r) { return short(r.p); });
    var bestTxt = bestNames.length > 2 ? bestNames.slice(0, 2).join(', ') + ' and ' + (bestNames.length - 2) + ' more' : bestNames.join(' or ');

    var head, sub;
    if (save < 0.5) {
      head = short(me) + ' is already the cheapest for how you trade';
      sub = 'You pay ' + inr(mine.total) + ' a year in trading charges. The next cheapest plan costs ' + inr((ok.filter(function (r) { return r.y.total >= mine.total + 0.5; })[0] || best).y.total) + '.';
    } else if (save < SMALL) {
      head = 'You’d save only ' + inr(save) + ' a year';
      sub = bestTxt + (tiedBest.length > 1 ? ' cost ' : ' costs ') + inr(best.y.total) + ' a year against ' + inr(mine.total) + ' at ' + short(me) + '. That is probably not worth the effort of moving.';
    } else {
      head = 'Save ' + inr(save) + ' a year by switching to ' + bestTxt;
      sub = 'You pay ' + inr(mine.total) + ' a year at ' + short(me) + '. The same trades cost ' + inr(best.y.total) + ' at ' + bestTxt + '.';
    }
    var max = Math.max(mine.total, best.y.total, 1);
    var bar = function (name, v, cls) { return '<div class="sw-bar ' + cls + '"><span class="sw-bl">' + esc(name) + '</span><span class="sw-bt"><i style="width:' + Math.max(2, v / max * 100).toFixed(1) + '%"></i></span><b>' + inr(v) + '</b></div>'; };

    var top = ok.slice(0, 6), inTop = top.some(function (r) { return r.p === me; });
    var trow = function (r, i) {
      var isMe = r.p === me, d = mine.total - r.y.total;
      return '<tr' + (isMe ? ' class="sw-me"' : '') + '><td class="sw-rk">' + i + '</td><th scope="row"><a href="' + site + 'brokers/' + r.p.slug + '/">' + esc(r.p.name) + '</a>' + (r.p.plan !== 'Standard' ? '<small>' + esc(r.p.plan) + '</small>' : '') + (isMe ? '<small class="sw-you">Your broker</small>' : '') + '<small class="sw-amc-m">AMC ' + esc(r.p.amc) + '</small></th><td class="num"><b>' + inr(r.y.total) + '</b></td><td class="num">' + (isMe ? '—' : d > 0.5 ? '<span class="sw-pos">' + inr(d) + '</span>' : d < -0.5 ? '<span class="sw-neg">costs ' + inr(-d) + ' more</span>' : 'Same') + '</td><td class="sw-amc">' + esc(r.p.amc) + '</td></tr>';
    };
    var table = top.map(function (r) { return trow(r, ok.indexOf(r) + 1); }).join('') + (inTop ? '' : '<tr class="sw-gap"><td colspan="5">…</td></tr>' + trow(ok.filter(function (r) { return r.p === me; })[0], pos));

    var brk = '';
    if (segsUsed.length > 1 && save >= 0.5) {
      brk = '<h3 class="sw-h3">Where the difference comes from</h3><div class="table-scroll"><table class="ex-t gt sw-t"><thead><tr><th scope="col">Activity</th><th scope="col" class="num">' + esc(short(me)) + '</th><th scope="col" class="num">' + esc(short(best.p)) + '</th><th scope="col" class="num">Difference</th></tr></thead><tbody>' +
        segsUsed.map(function (s) { var a = mine.by[s.k], b = best.y.by[s.k], d = a - b; return '<tr><th scope="row">' + s.label + '</th><td class="num">' + inr(a) + '</td><td class="num">' + inr(b) + '</td><td class="num">' + (Math.abs(d) < 0.5 ? 'Same' : d > 0 ? '<span class="sw-pos">' + inr(d) + '</span>' : '<span class="sw-neg">\u2212' + inr(-d) + '</span>') + '</td></tr>'; }).join('') + '</tbody></table></div>';
    }

    var link = 'https://dalalscope.com/switch/#' + encode(me.id, prof);
    var shareTxt = save >= SMALL ? 'I’d save ' + inr(save) + ' a year in trading charges by moving from ' + short(me) + ' to ' + short(best.p) + '. Check what your broker costs you:'
      : 'I checked what my broker costs me in a year across 25 Indian broker plans. Check yours:';

    return '<div class="verdict2 sw-v"><span class="k2">For ' + esc(profText(prof)) + '</span><span class="w2">' + esc(head) + '</span><span class="x2">' + esc(sub) + '</span></div>' +
      '<div class="sw-bars">' + bar(short(me) + ' (yours)', mine.total, 'me') + (save >= 0.5 ? bar(short(best.p) + ' (cheapest)', best.y.total, 'best') : '') + '</div>' +
      '<p class="sw-rank">' + esc(short(me)) + ' ranks <b>' + pos + (pos === 1 ? 'st' : pos === 2 ? 'nd' : pos === 3 ? 'rd' : 'th') + ' of ' + ok.length + '</b> plans for how you trade. The dearest, ' + esc(short(dear.p)) + ', would cost ' + inr(dear.y.total) + ' a year.' + (skipped ? ' ' + skipped + ' plan' + (skipped > 1 ? 's don’t' : ' doesn’t') + ' offer every segment you trade and ' + (skipped > 1 ? 'are' : 'is') + ' left out.' : '') + '</p>' +
      '<h3 class="sw-h3">Cheapest plans for how you trade</h3><div class="table-scroll"><table class="ex-t gt sw-t"><thead><tr><th scope="col">#</th><th scope="col">Plan</th><th scope="col" class="num">Cost a year</th><th scope="col" class="num">You’d save</th><th scope="col" class="sw-amc-h">Demat AMC</th></tr></thead><tbody>' + table + '</tbody></table></div>' + brk +
      '<div class="sw-share" data-link="' + esc(link) + '" data-text="' + esc(shareTxt) + '"><h3 class="sw-h3">Share your result</h3><p class="sw-card">' + esc(shareTxt) + ' <span class="sw-url">' + esc(link) + '</span></p><div class="sw-btns">' +
      '<button type="button" class="sw-btn" data-act="copy">Copy link</button>' +
      '<a class="sw-btn" target="_blank" rel="noopener" href="https://wa.me/?text=' + encodeURIComponent(shareTxt + ' ' + link) + '">Share on WhatsApp</a>' +
      '<a class="sw-btn" target="_blank" rel="noopener" href="https://x.com/intent/post?text=' + encodeURIComponent(shareTxt) + '&url=' + encodeURIComponent(link) + '">Post on X</a></div></div>';
  }

  function init(compute) {
    var form = document.getElementById('sw'), out = document.getElementById('sw-out'), dataEl = document.getElementById('sw-data');
    if (!form || !out || !dataEl) return;
    var D = JSON.parse(dataEl.textContent), plans = D.plans, site = D.site;
    var f = form.elements;
    function prof() {
      var p = {};
      SEGS.forEach(function (s) { p[s.k] = [Math.max(0, +f[s.k + 'n'].value || 0), Math.max(0, +f[s.k + 'v'].value || 0), s.lots ? Math.max(1, +f[s.k + 'l'].value || 1) : 1]; });
      return p;
    }
    function setProf(p) { SEGS.forEach(function (s) { f[s.k + 'n'].value = p[s.k][0]; f[s.k + 'v'].value = p[s.k][1]; if (s.lots) f[s.k + 'l'].value = p[s.k][2] || 1; }); }
    function pressed(key) { [].forEach.call(form.querySelectorAll('[data-preset]'), function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-preset') === key)); }); }
    function draw() { out.innerHTML = render(compute, plans, f.broker.value, prof(), site); }
    var start = decode(location.hash, plans);
    if (start) { f.broker.value = start.id; setProf(start.prof); pressed(''); draw(); }
    form.addEventListener('input', function (e) { if (e.target.name !== 'broker') pressed(''); draw(); });
    form.addEventListener('change', draw);
    form.addEventListener('submit', function (e) { e.preventDefault(); });
    form.addEventListener('click', function (e) {
      var b = e.target.closest('[data-preset]'); if (!b) return;
      var p = PRESETS[b.getAttribute('data-preset')]; setProf(p); pressed(b.getAttribute('data-preset')); draw();
    });
    out.addEventListener('click', function (e) {
      var b = e.target.closest('[data-act="copy"]'); if (!b) return;
      var box = out.querySelector('.sw-share'), link = box.getAttribute('data-link');
      var done = function () { b.textContent = 'Link copied'; setTimeout(function () { b.textContent = 'Copy link'; }, 1800); };
      try { navigator.clipboard.writeText(link).then(done, function () { selectUrl(box); }); } catch (err) { selectUrl(box); }
    });
    function selectUrl(box) { var u = box.querySelector('.sw-url'), r = document.createRange(); r.selectNodeContents(u); var s = getSelection(); s.removeAllRanges(); s.addRange(r); }
  }

  var api = { SEGS: SEGS, PRESETS: PRESETS, render: render, yearOf: yearOf, label: label, short: short, encode: encode, decode: decode, init: init };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else { root.DSSwitch = api; var go = function () { init(root.compute); }; if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', go); else go(); }
})(this);
