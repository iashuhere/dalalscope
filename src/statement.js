/* DalalScope: price a real tradebook at every broker plan.
   Everything here runs on the visitor's own device. Files are read by the browser and never sent anywhere.
   Reads CSV, Excel (.xlsx) and HTML-table ".xls" exports; works in Node too, for tests. */
(function (root) {
  'use strict';

  function fail(code, extra) { var e = new Error(code); e.code = code; if (extra) e.extra = extra; return e; }

  /* ---------------- file readers ---------------- */
  function parseCSV(text) {
    text = String(text).replace(/^﻿/, '');
    var head = text.slice(0, 8000).split(/\r?\n/).slice(0, 20).join('\n'), delim = ',', most = -1;
    [',', ';', '\t', '|'].forEach(function (d) { var n = head.split(d).length; if (n > most) { most = n; delim = d; } });
    var rows = [], row = [], cell = '', q = false, c;
    for (var i = 0, n = text.length; i < n; i++) {
      c = text[i];
      if (q) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
      else if (c === '"' && cell === '') q = true;
      else if (c === delim) { row.push(cell); cell = ''; }
      else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
      else cell += c;
    }
    if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
    return rows;
  }
  var ENT = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'", nbsp: ' ' };
  function unxml(s) {
    return String(s).replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, function (m, e) {
      if (e[0] === '#') { var n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : +e.slice(1); return isFinite(n) ? String.fromCharCode(n) : m; }
      return ENT[e.toLowerCase()] != null ? ENT[e.toLowerCase()] : m;
    });
  }
  /* some brokers' ".xls" downloads are really HTML tables */
  function parseHTMLTable(html) {
    var rows = [];
    String(html).replace(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi, function (m, inner) {
      var r = [];
      inner.replace(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi, function (m2, c) { r.push(unxml(c.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim()); });
      if (r.length) rows.push(r);
    });
    return rows;
  }
  function u16(b, o) { return b[o] | (b[o + 1] << 8); }
  function u32(b, o) { return (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16)) + b[o + 3] * 16777216; }
  function utf8(a) { return new TextDecoder('utf-8').decode(a); }
  function unzip(buf) {
    var b = new Uint8Array(buf), eocd = -1, files = {};
    for (var i = b.length - 22; i >= Math.max(0, b.length - 65557); i--) if (u32(b, i) === 0x06054b50) { eocd = i; break; }
    if (eocd < 0) throw fail('zip');
    var count = u16(b, eocd + 10), off = u32(b, eocd + 16);
    for (var k = 0; k < count && u32(b, off) === 0x02014b50; k++) {
      var nlen = u16(b, off + 28), lho = u32(b, off + 42), name = utf8(b.subarray(off + 46, off + 46 + nlen));
      var start = lho + 30 + u16(b, lho + 26) + u16(b, lho + 28);
      files[name] = { method: u16(b, off + 10), data: b.subarray(start, start + u32(b, off + 20)) };
      off += 46 + nlen + u16(b, off + 30) + u16(b, off + 32);
    }
    return files;
  }
  function inflate(f) {
    if (!f) return Promise.resolve('');
    if (f.method === 0) return Promise.resolve(utf8(f.data));
    if (f.method !== 8 || typeof DecompressionStream === 'undefined') return Promise.reject(fail('old-browser'));
    return new Response(new Blob([f.data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text();
  }
  function colIdx(s) { var n = 0; for (var i = 0; i < s.length; i++) n = n * 26 + s.charCodeAt(i) - 64; return n - 1; }
  function tText(x) { var t = ''; x.replace(/<t\b[^>]*\/>/g, '').replace(/<t\b[^>]*>([\s\S]*?)<\/t>/g, function (m, v) { t += v; }); return unxml(t); }
  function sheetRows(xml, ss) {
    var rows = [];
    xml.replace(/<row\b[^>]*>([\s\S]*?)<\/row>/g, function (m, inner) {
      var r = [];
      inner.replace(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g, function (m2, attrs, body) {
        var ref = /\br="([A-Z]+)\d+"/.exec(attrs), t = /\bt="(\w+)"/.exec(attrs), v = '';
        if (body) {
          if (t && t[1] === 'inlineStr') v = tText(body);
          else { var vv = /<v>([\s\S]*?)<\/v>/.exec(body); v = vv ? unxml(vv[1]) : ''; if (t && t[1] === 's') v = ss[+v] || ''; }
        }
        r[ref ? colIdx(ref[1]) : r.length] = v;
      });
      for (var i = 0; i < r.length; i++) if (r[i] === undefined) r[i] = '';
      rows.push(r);
    });
    return rows;
  }
  function readXlsx(buf) {
    var z = unzip(buf);
    var sheets = Object.keys(z).filter(function (n) { return /^xl\/worksheets\/sheet\d+\.xml$/.test(n); })
      .sort(function (a, b) { return +a.replace(/\D/g, '') - +b.replace(/\D/g, ''); });
    if (!sheets.length) throw fail('zip');
    return inflate(z['xl/sharedStrings.xml']).then(function (sx) {
      var ss = []; sx.replace(/<si\b[^>]*>([\s\S]*?)<\/si>/g, function (m, inner) { ss.push(tText(inner.replace(/<rPh\b[\s\S]*?<\/rPh>/g, ''))); });
      return Promise.all(sheets.map(function (n) { return inflate(z[n]).then(function (x) { return sheetRows(x, ss); }); }));
    });
  }
  /* -> Promise of an array of tables (one per sheet) */
  function readBuffer(buf, name) {
    var b = new Uint8Array(buf), low = String(name || '').toLowerCase();
    if (b[0] === 0x50 && b[1] === 0x4b) return readXlsx(buf);
    if (b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46) return Promise.reject(fail('pdf'));
    if (b[0] === 0xD0 && b[1] === 0xCF) return Promise.reject(fail('xls'));
    var text = utf8(b);
    if (/^\s*</.test(text) && /<table/i.test(text)) return Promise.resolve([parseHTMLTable(text)]);
    if (/\.(pdf|zip|png|jpe?g)$/.test(low)) return Promise.reject(fail('pdf'));
    return Promise.resolve([parseCSV(text)]);
  }

  /* ---------------- finding the columns ---------------- */
  var COLS = {
    date: ['tradedate', 'date', 'orderdate', 'executiondate', 'executiondateandtime', 'tradedateandtime', 'tradedatetime', 'transactiondate', 'tradetime', 'orderexecutiontime', 'executiontime', 'ordertime', 'datetime', 'time'],
    sym: ['symbol', 'tradingsymbol', 'scrip', 'scripname', 'stock', 'stockname', 'instrument', 'instrumentname', 'security', 'securityname', 'contract', 'contractname', 'scripcontract', 'contractdescription', 'name', 'companyname'],
    side: ['tradetype', 'buysell', 'transactiontype', 'type', 'side', 'action', 'bs', 'buyorsell', 'txntype', 'tradeside'],
    qty: ['quantity', 'qty', 'tradedqty', 'tradeqty', 'tradequantity', 'filledqty', 'executedqty', 'tradedquantity', 'quantityfilled'],
    price: ['price', 'tradeprice', 'rate', 'avgprice', 'averageprice', 'executionprice', 'tradedprice', 'grossrate', 'avgtradedprice', 'marketrate', 'netrate'],
    value: ['value', 'tradevalue', 'amount', 'totalvalue', 'ordervalue', 'grossamount', 'turnover', 'totalamount', 'netamount'],
    order: ['orderid', 'orderno', 'ordernumber', 'exchangeorderid', 'exchorderno', 'orderref', 'orderreference', 'brokerorderid', 'exchangeorderno'],
    trade: ['tradeid', 'tradeno', 'tradenumber', 'exchangetradeid', 'traderef'],
    exch: ['exchange', 'exch', 'exchangename', 'exchangesegment', 'market'],
    seg: ['segment', 'instrumenttype', 'insttype', 'assetclass', 'producttype', 'series'],
    status: ['status', 'orderstatus', 'tradestatus'],
    expiry: ['expirydate', 'expiry'],
    lot: ['lotsize', 'marketlot'],
    time: ['orderexecutiontime', 'tradetime', 'executiontime', 'ordertime', 'time']
  };
  var PREFIX = { date: 1, qty: 1, price: 1, value: 1, sym: 1, order: 1, trade: 1 };
  function norm(h) { return String(h == null ? '' : h).toLowerCase().replace(/[^a-z0-9]/g, '').replace(/(rs|inr)$/, ''); }
  function headerMap(row) {
    var map = {}, used = {}, score = 0;
    Object.keys(COLS).forEach(function (f) {
      var best = -1, rank = 1e9;
      row.forEach(function (h, i) {
        if (used[i]) return;
        var n = norm(h); if (!n || n.length > 40) return;
        COLS[f].forEach(function (s, k) {
          var r = n === s ? k : PREFIX[f] && s.length >= 3 && n.indexOf(s) === 0 ? 100 + k : 1e9;
          if (r < rank) { rank = r; best = i; }
        });
      });
      if (best >= 0) { map[f] = best; used[best] = 1; score += f === 'seg' || f === 'status' || f === 'expiry' || f === 'lot' || f === 'time' ? 0.5 : 1; }
    });
    return { map: map, score: score };
  }

  /* ---------------- values ---------------- */
  function num(v) {
    if (typeof v === 'number') return v;
    var s = String(v == null ? '' : v).replace(/[,\s₹]|Rs\.?|INR/gi, '');
    var neg = /^\(.*\)$/.test(s); s = s.replace(/[()]/g, '');
    var n = parseFloat(s); return isFinite(n) ? (neg ? -n : n) : NaN;
  }
  function side(v) {
    var s = String(v == null ? '' : v).trim().toUpperCase();
    if (/^(B|BUY|BOUGHT|PURCHASE|BUY[\s\-_].*)$/.test(s)) return 'B';
    if (/^(S|SELL|SOLD|SALE|SELL[\s\-_].*)$/.test(s)) return 'S';
    return '';
  }
  var MON = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12 };
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function ymd(y, m, d) {
    y = +y; m = +m; d = +d; if (y < 100) y += 2000;
    if (!(y > 1990 && y < 2100 && m >= 1 && m <= 12 && d >= 1 && d <= 31)) return '';
    return y + '-' + pad(m) + '-' + pad(d);
  }
  function date(v) {
    var s = String(v == null ? '' : v).trim(), m;
    if (/^\d{5}(\.\d+)?$/.test(s) && +s > 20000 && +s < 80000) { var t = new Date(Date.UTC(1899, 11, 30) + Math.floor(+s) * 864e5); return ymd(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate()); }
    if ((m = /^(\d{4})[\-\/.](\d{1,2})[\-\/.](\d{1,2})/.exec(s))) return ymd(m[1], m[2], m[3]);
    if ((m = /^(\d{1,2})[\-\/. ](\d{1,2})[\-\/. ](\d{2,4})\b/.exec(s))) return +m[2] > 12 ? ymd(m[3], m[1], m[2]) : ymd(m[3], m[2], m[1]);
    if ((m = /^(\d{1,2})(?:st|nd|rd|th)?[\-\/ ]?([A-Za-z]{3,9})[\-\/ ,]*(\d{2,4})\b/.exec(s)) && MON[m[2].slice(0, 3).toLowerCase()]) return ymd(m[3], MON[m[2].slice(0, 3).toLowerCase()], m[1]);
    if ((m = /^([A-Za-z]{3,9})[\-\/ ]+(\d{1,2}),?[\-\/ ]+(\d{4})/.exec(s)) && MON[m[1].slice(0, 3).toLowerCase()]) return ymd(m[3], MON[m[1].slice(0, 3).toLowerCase()], m[2]);
    return '';
  }

  /* seconds since midnight from a time or date-time cell, or -1 */
  function secs(v) {
    if (typeof v === 'number' || /^\d+\.\d+$/.test(String(v))) { var fr = +v % 1; return fr > 0 ? Math.round(fr * 86400) : -1; }
    var m = /(\d{1,2}):(\d{2})(?::(\d{2}))?\s*([AaPp][Mm])?/.exec(String(v == null ? '' : v));
    if (!m) return -1;
    var h = +m[1]; if (m[4]) { var pm = /p/i.test(m[4]); h = h === 12 ? (pm ? 12 : 0) : pm ? h + 12 : h; }
    return h * 3600 + +m[2] * 60 + (+m[3] || 0);
  }

  /* ---------------- what kind of trade ---------------- */
  var CUR = /^(USDINR|EURINR|GBPINR|JPYINR|EURUSD|GBPUSD|USDJPY)/;
  var COM = /^(CRUDEOIL|CRUDEOILM|NATURALGAS|NATGASMINI|GOLD|GOLDM|GOLDPETAL|GOLDGUINEA|GOLDTEN|SILVER|SILVERM|SILVERMIC|COPPER|ZINC|ZINCMINI|ALUMINIUM|ALUMINI|LEAD|LEADMINI|NICKEL|COTTON|COTTONCNDY|MENTHAOIL|KAPAS|CARDAMOM|ELECDMBL)/;
  function family(t) {
    var ex = String(t.exch || '').toUpperCase().replace(/[^A-Z]/g, ''), sg = String(t.seg || '').toUpperCase(), sym = t.symU;
    if (/^(NFO|BFO|NSEFO|BSEFO|NSEFNO|FO)$/.test(ex)) return 'eqfo';
    if (/^(CDS|BCD|NSECD|BSECD|NSECDS|CD)$/.test(ex)) return 'cur';
    if (/^(MCX|NCDEX|MCXFO|NSECOM|BSECOM|NCO|MCXCOMM)/.test(ex)) return 'com';
    if (/\b(CURRENCY|CDS)\b|^CD/.test(sg)) return 'cur';
    if (/COMMOD|MCX|^COM/.test(sg)) return 'com';
    if (/\bFO\b|F&O|FNO|DERIV|OPT|FUT/.test(sg)) return CUR.test(sym) ? 'cur' : COM.test(sym) ? 'com' : 'eqfo';
    if (/^(NSE|BSE|NSEEQ|BSEEQ)$/.test(ex) && !/(\d)(CE|PE)$|FUT$/.test(sym.replace(/\s/g, ''))) return 'cash';
    if (isOpt(t) || isFut(t)) return CUR.test(sym) ? 'cur' : COM.test(sym) ? 'com' : 'eqfo';
    return 'cash';
  }
  function isOpt(t) { var s = t.symU, sg = String(t.seg || '').toUpperCase(); return /\d(CE|PE)$/.test(s.replace(/\s/g, '')) || /\b(CE|PE|CALL|PUT)\b/.test(s) || /OPT/.test(sg); }
  function isFut(t) { var s = t.symU, sg = String(t.seg || '').toUpperCase(); return /FUT$/.test(s.replace(/\s/g, '')) || /\bFUT(URES?)?\b/.test(s) || /FUT/.test(sg); }
  var DSEG = { eqfo: ['fut', 'opt'], cur: ['cfut', 'copt'], com: ['mfut', 'mopt'] };
  function underlying(sym) { var m = /^[A-Z&\-]+/.exec(sym.replace(/^\s+/, '')); return m ? m[0] : sym.split(/\s+/)[0]; }
  function gcd(a, b) { a = Math.round(a); b = Math.round(b); while (b) { var t = a % b; a = b; b = t; } return a; }

  /* ---------------- tables -> trades ---------------- */
  function tableTrades(rows, forced) {
    var hdr = -1, map = null, best = 0;
    if (forced) { hdr = forced.hdr; map = forced.map; }
    else for (var i = 0; i < Math.min(rows.length, 80); i++) {
      var h = headerMap(rows[i]);
      if (h.score > best && h.map.qty != null && h.map.sym != null && h.map.date != null && (h.map.price != null || h.map.value != null)) { best = h.score; hdr = i; map = h.map; }
    }
    if (hdr < 0) return null;
    var data = rows.slice(hdr + 1).filter(function (r) { return r && r.some(function (c) { return String(c).trim() !== ''; }); });
    /* no recognisable buy/sell column? look for one by its values */
    if (map.side == null || data.slice(0, 50).filter(function (r) { return side(r[map.side]); }).length < Math.min(5, data.length) * 0.8) {
      var w = rows[hdr].length, found = -1;
      for (var c = 0; c < w && found < 0; c++) { var s = data.slice(0, 50), hit = s.filter(function (r) { return side(r[c]); }).length; if (s.length && hit / s.length > 0.8) found = c; }
      if (found >= 0) map.side = found; else if (!forced) map.side = null;
    }
    var out = [], skipped = 0, cancelled = 0;
    data.forEach(function (r) {
      var g = function (f) { return map[f] != null ? r[map[f]] : ''; };
      if (map.status != null) {
        var st = String(g('status')).toLowerCase();
        if (/reject|cancel|fail|pending|open|lapse|expired|trigger/.test(st)) { cancelled++; return; }
      }
      var q = num(g('qty')), p = num(g('price')), v = num(g('value')), sd = side(g('side')), d = date(g('date')), sym = String(g('sym') || '').trim();
      if (!sd && q < 0) { sd = 'S'; } else if (!sd && q > 0 && map.side == null) sd = 'B';
      q = Math.abs(q);
      if (!(q > 0) && !(Math.abs(v) > 0)) { skipped++; return; }
      if (!(p > 0)) p = Math.abs(v) / q;
      var val = q > 0 && p > 0 ? q * p : Math.abs(v);
      if (!d || !sym || !sd || !(val > 0)) { skipped++; return; }
      var ts = secs(g('time')); if (ts < 0) ts = secs(g('date'));
      out.push({ d: d, ts: ts, sym: sym, symU: sym.toUpperCase(), side: sd, q: q, v: val, oid: String(g('order') || '').trim(), tid: String(g('trade') || '').trim(),
        exch: g('exch'), seg: g('seg'), exp: g('expiry'), lot: num(g('lot')) });
    });
    return { trades: out, skipped: skipped, cancelled: cancelled, headers: rows[hdr], hdr: hdr, map: map };
  }
  /* best header-ish row of a table, for the manual column picker */
  function guessHeader(rows) {
    var best = 0, at = 0;
    for (var i = 0; i < Math.min(rows.length, 80); i++) { var n = rows[i].filter(function (c) { return /[a-z]/i.test(c) && String(c).length < 40; }).length; if (n > best) { best = n; at = i; } }
    return { hdr: at, headers: rows[at] || [] };
  }

  /* ---------------- trades -> orders ready to price ---------------- */
  function analyse(trades, extra) {
    var seen = {}, list = [];
    trades.forEach(function (t) {
      var k = t.tid ? 't|' + t.tid + '|' + t.oid + '|' + t.symU + '|' + t.d : '';
      if (k) { if (seen[k]) return; seen[k] = 1; }
      t.fam = family(t); t.i = list.length; list.push(t);
    });
    /* fills of one order become one order: brokerage is charged per order */
    var orders = [], byKey = {};
    list.forEach(function (t, i) {
      var k = t.oid ? t.fam + '|' + t.oid + '|' + t.d + '|' + t.side + '|' + t.symU : 'row' + i;
      var o = byKey[k];
      if (!o) { o = byKey[k] = { d: t.d, sym: t.symU, side: t.side, q: 0, v: 0, fam: t.fam, opt: isOpt(t), lot: t.lot > 0 ? t.lot : 0, mq: 0 }; orders.push(o); }
      o.q += t.q; o.v += t.v; t.ord = o;
    });
    /* equity: same-day buys and sells of a stock are intraday, the rest is delivery */
    var days = {}, dpDays = 0;
    orders.forEach(function (o) {
      if (o.fam !== 'cash') return;
      var k = o.d + '|' + o.sym, g = days[k] || (days[k] = { b: 0, s: 0 });
      g[o.side === 'B' ? 'b' : 's'] += o.q;
    });
    var anyIntra = false;
    Object.keys(days).forEach(function (k) { var g = days[k]; g.i = Math.min(g.b, g.s); if (g.i > 0) anyIntra = true; if (g.s - g.i > 1e-9) dpDays++; });
    /* realised profit, first in first out, so charges can be set against it.
       Each order records how much of it was closed (mq), so only those charges count against the profit. */
    var pBy = {}, gross = 0, unmatchedSell = 0, openPos = 0, heldStocks = 0, dpFr = [];
    var addP = function (sg, x) { pBy[sg] = (pBy[sg] || 0) + x; gross += x; };
    var cashBy = {};
    orders.forEach(function (o) { if (o.fam === 'cash') (cashBy[o.sym] || (cashBy[o.sym] = [])).push(o); });
    Object.keys(cashBy).forEach(function (sym) {
      var os = cashBy[sym].slice().sort(function (a, b) { return a.d < b.d ? -1 : a.d > b.d ? 1 : 0; }), held = [], i = 0;
      while (i < os.length) {
        var d = os[i].d, day = [];
        while (i < os.length && os[i].d === d) day.push(os[i++]);
        var g = days[d + '|' + sym], bq = 0, bv = 0, sq = 0, sv = 0;
        day.forEach(function (o) { if (o.side === 'B') { bq += o.q; bv += o.v; } else { sq += o.q; sv += o.v; } });
        if (g.i > 0) { addP('intra', g.i * (sv / sq - bv / bq)); day.forEach(function (o) { o.mq += o.q * g.i / (o.side === 'B' ? bq : sq); }); }
        day.forEach(function (o) { if (o.side !== 'B') return; var r = o.q * (1 - g.i / bq); if (r > 1e-9) held.push({ q: r, p: o.v / o.q, o: o }); });
        var dSell = 0, dMatched = 0;
        day.forEach(function (o) {
          if (o.side !== 'S') return;
          var r = o.q * (1 - g.i / sq), p = o.v / o.q;
          if (r <= 1e-9) return;
          dSell += r;
          while (r > 1e-9 && held.length) {
            var L = held[0], k = Math.min(r, L.q);
            addP('del', k * (p - L.p)); L.q -= k; r -= k; L.o.mq += k; o.mq += k; dMatched += k;
            if (L.q <= 1e-9) held.shift();
          }
          if (r > 1e-9) unmatchedSell++;
        });
        if (dSell > 1e-9) dpFr.push(dMatched / dSell);
      }
      if (held.some(function (L) { return L.q > 1e-9; })) heldStocks++;
    });
    var derBy = {};
    list.forEach(function (t) { if (t.fam !== 'cash') (derBy[t.symU] || (derBy[t.symU] = [])).push(t); });
    Object.keys(derBy).forEach(function (sym) {
      var ts = derBy[sym].slice().sort(function (a, b) { return a.d < b.d ? -1 : a.d > b.d ? 1 : a.ts >= 0 && b.ts >= 0 && a.ts !== b.ts ? a.ts - b.ts : a.i - b.i; });
      var open = [];
      ts.forEach(function (t) {
        var r = t.q, p = t.v / t.q, sg = DSEG[t.fam][isOpt(t) ? 1 : 0];
        while (r > 1e-9 && open.length && open[0].side !== t.side) {
          var L = open[0], k = Math.min(r, L.q);
          addP(sg, k * (t.side === 'S' ? p - L.p : L.p - p));
          L.q -= k; r -= k; L.t.ord.mq += k; t.ord.mq += k;
          if (L.q <= 1e-9) open.shift();
        }
        if (r > 1e-9) open.push({ side: t.side, q: r, p: p, t: t });
      });
      if (open.length) openPos++;
    });

    /* F&O lots: from a lot-size column if there is one, else the largest lot that fits every order of that contract month */
    var lotG = {};
    orders.forEach(function (o) { if (o.fam === 'cash' || o.lot) return; var k = underlying(o.sym) + '|' + o.d.slice(0, 7); lotG[k] = lotG[k] ? gcd(lotG[k], o.q) : Math.round(o.q); });
    var lotsGuessed = false, segs = {};
    var priced = orders.map(function (o) {
      var parts, bseg, lots = 1;
      if (o.fam === 'cash') {
        var g = days[o.d + '|' + o.sym], f = (o.side === 'B' ? g.b : g.s) > 0 ? g.i / (o.side === 'B' ? g.b : g.s) : 0;
        parts = []; if (f > 1e-9) parts.push(['intra', o.v * f]); if (f < 1 - 1e-9) parts.push(['del', o.v * (1 - f)]);
        bseg = f >= 0.5 ? 'intra' : 'del';
      } else {
        bseg = DSEG[o.fam][o.opt ? 1 : 0]; parts = [[bseg, o.v]];
        var ls = o.lot || lotG[underlying(o.sym) + '|' + o.d.slice(0, 7)] || 1;
        if (!o.lot) lotsGuessed = true;
        lots = Math.max(1, Math.round(o.q / ls));
      }
      parts.forEach(function (pt) { var s = segs[pt[0]] || (segs[pt[0]] = { orders: 0, turnover: 0 }); s.turnover += pt[1]; });
      (segs[bseg] || (segs[bseg] = { orders: 0, turnover: 0 })).orders++;
      return { d: o.d, side: o.side, v: o.v, bseg: bseg, parts: parts, lots: lots, frac: o.q > 0 ? Math.min(1, o.mq / o.q) : 0 };
    });
    var ds = list.map(function (t) { return t.d; }).sort();
    var from = ds[0], to = ds[ds.length - 1];
    var span = from ? Math.round((Date.parse(to) - Date.parse(from)) / 864e5) + 1 : 0;
    var closed = priced.filter(function (o) { return o.frac > 1e-9; }).length;
    return { orders: priced, dpDays: dpDays, segs: segs,
      pnl: { gross: gross, by: pBy, closed: closed, unmatchedSell: unmatchedSell, openPos: openPos, heldStocks: heldStocks, dpFr: dpFr }, nTrades: list.length, nOrders: priced.length, from: from, to: to, days: span,
      anyIntra: anyIntra, lotsGuessed: lotsGuessed && priced.some(function (o) { return o.bseg !== 'del' && o.bseg !== 'intra'; }),
      skipped: (extra && extra.skipped) || 0, cancelled: (extra && extra.cancelled) || 0, files: (extra && extra.files) || [], broker: (extra && extra.broker) || '' };
  }

  /* tables from one or more files -> { model } or { needMap } */
  function fromTables(files, forced) {
    var trades = [], skipped = 0, cancelled = 0, used = [], broker = '', pending = null;
    files.forEach(function (f) {
      f.tables.forEach(function (rows) {
        var r = tableTrades(rows, forced && forced.name === f.name ? forced : null);
        if (!r) { if (!pending && rows.length > 1) pending = { name: f.name, rows: rows }; return; }
        if (!r.trades.length && !r.skipped) return;
        trades = trades.concat(r.trades); skipped += r.skipped; cancelled += r.cancelled;
        if (used.indexOf(f.name) < 0) used.push(f.name);
        var hs = r.headers.map(norm);
        if (hs.indexOf('tradetype') >= 0 && hs.indexOf('series') >= 0 && hs.indexOf('auction') >= 0) broker = 'zerodha';
      });
    });
    if (!trades.length) {
      if (pending) { var gh = guessHeader(pending.rows); return { needMap: { name: pending.name, rows: pending.rows, hdr: gh.hdr, headers: gh.headers } }; }
      return { error: 'empty' };
    }
    return { model: analyse(trades, { skipped: skipped, cancelled: cancelled, files: used, broker: broker }) };
  }
  function readFiles(fileList) {
    var arr = [].slice.call(fileList || []);
    if (!arr.length) return Promise.reject(fail('none'));
    return Promise.all(arr.map(function (f) {
      if (f.size > 40 * 1024 * 1024) return Promise.reject(fail('big', f.name));
      return f.arrayBuffer().then(function (buf) { return readBuffer(buf, f.name); }).then(function (tables) { return { name: f.name, tables: tables }; },
        function (e) { e.extra = f.name; throw e; });
    })).then(function (files) { var r = fromTables(files); r.files = files; return r; });
  }

  /* ---------------- pricing ---------------- */
  /* closed: count only the part of each order that closed a position (for the profit view) */
  function priceAt(compute, plan, m, closed) {
    var by = {}, brok = 0, stat = 0, miss = {};
    var add = function (s, v) { by[s] = (by[s] || 0) + v; };
    for (var i = 0; i < m.orders.length; i++) {
      var o = m.orders[i], B = o.side === 'B', w = closed ? o.frac : 1;
      if (!(w > 1e-9)) continue;
      var c = compute(plan, o.bseg, B ? o.v : 0, B ? 0 : o.v, 1, o.lots);
      if (!c) { miss[o.bseg] = 1; continue; }
      var b = (c.brok + c.gstBrok) * w; brok += b; add(o.bseg, b);
      if (o.parts.length === 1 && o.parts[0][0] === o.bseg) { stat += c.statutory * w; add(o.bseg, c.statutory * w); }
      else for (var j = 0; j < o.parts.length; j++) {
        var pt = o.parts[j], c2 = compute(plan, pt[0], B ? pt[1] : 0, B ? 0 : pt[1], 1, 1);
        if (!c2) { miss[pt[0]] = 1; continue; }
        stat += c2.statutory * w; add(pt[0], c2.statutory * w);
      }
    }
    var dpN = closed ? m.pnl.dpFr.reduce(function (a, x) { return a + x; }, 0) : m.dpDays;
    var dp = plan.dp != null ? plan.dp * dpN : 0;
    if (dp) add('del', dp);
    return { total: brok + stat + dp, by: by, brok: brok, stat: stat, dp: dp, dpMissing: plan.dp == null && m.dpDays > 0, missing: Object.keys(miss) };
  }

  /* ---------------- output ---------------- */
  var SEG_NAME = { del: 'Delivery', intra: 'Intraday', fut: 'Futures', opt: 'Options', cfut: 'Currency futures', copt: 'Currency options', mfut: 'Commodity futures', mopt: 'Commodity options' };
  var ORDER = ['del', 'intra', 'opt', 'fut', 'copt', 'cfut', 'mopt', 'mfut'];
  function inr(n) { return '₹' + Math.round(n).toLocaleString('en-IN'); }
  function amt(v) { return v >= 1e7 ? '₹' + +(v / 1e7).toFixed(2) + ' crore' : v >= 1e5 ? '₹' + +(v / 1e5).toFixed(2) + ' lakh' : inr(v); }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  var MN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function fmtD(s) { var p = s.split('-'); return +p[2] + ' ' + MN[+p[1] - 1] + ' ' + p[0]; }
  function label(p) { return p.plan === 'Standard' || /^by /.test(p.plan) ? p.name + (/^by /.test(p.plan) ? ' ' + p.plan : '') : p.name + ' (' + p.plan.replace(/\s*\(default\)/i, '') + ')'; }
  function plural(n, w) { return n.toLocaleString('en-IN') + ' ' + w + (n === 1 ? '' : 's'); }

  /* "Where did your profit go?": profit on the trades closed in the file, against the charges on those same trades */
  function pct(x) { return x >= 10 ? Math.round(x) + '×' : Math.round(x * 100) + '%'; }
  function profitBlock(compute, me, best, m, cheaper) {
    var P = m.pnl; if (!P || !P.closed) return '';
    var a = priceAt(compute, me, m, true), b = cheaper ? priceAt(compute, best, m, true) : null;
    var G = P.gross, C = a.total, nm = label(me), bn = cheaper ? label(best) : '';
    var fees = a.stat, brk = a.brok + a.dp;
    var head, sub;
    if (G > 0.5 && C < G) {
      head = 'Charges took ' + pct(C / G) + ' of your profit';
      sub = 'On the trades you closed, you made ' + inr(G) + ' before charges. ' + nm + ' charges came to ' + inr(C) + ': ' + inr(fees) + ' in STT, exchange fees and stamp duty, and ' + inr(brk) + ' in brokerage and DP. You kept ' + inr(G - C) + '.' +
        (b ? ' At ' + bn + ' you’d have kept ' + inr(G - b.total) + ', with charges at ' + pct(b.total / G) + '.' : '');
    } else if (G > 0.5) {
      head = 'Charges were bigger than your profit';
      sub = 'On the trades you closed, you made ' + inr(G) + ' before charges and paid ' + inr(C) + ' in charges at ' + nm + ', so you ended ' + inr(C - G) + ' down. ' + inr(fees) + ' of that was STT, exchange fees and stamp duty.' +
        (b ? ' At ' + bn + ' charges would have been ' + inr(b.total) + (b.total < G ? ', leaving you ' + inr(G - b.total) + ' ahead.' : '.') : '');
    } else {
      head = 'Charges added ' + inr(C) + ' to your losses';
      sub = 'Before charges you were down ' + inr(-G) + ' on the trades you closed. Charges at ' + nm + ' took that to ' + inr(-G + C) + ': ' + inr(fees) + ' in STT, exchange fees and stamp duty, and ' + inr(brk) + ' in brokerage and DP.' +
        (b ? ' At ' + bn + ' they’d have added ' + inr(b.total) + '.' : '');
    }
    var S = Math.max(G > 0 ? G : 0, C, b ? b.total : 0, 1);
    var w = function (x) { return Math.max(0, x / S * 100).toFixed(2) + '%'; };
    var row = function (name, r) {
      var kept = G - r.total;
      return '<div class="pf-row"><span class="pf-l">' + esc(name) + '</span><span class="pf-v">' + (G > 0.5 ? (kept >= 0 ? 'You keep <b>' + inr(kept) + '</b>' : '<b>' + inr(-kept) + '</b> down') : 'Charges <b>' + inr(r.total) + '</b>') + '</span>' +
        '<span class="pf-t">' + (r.stat > 0 ? '<i class="pf-fee" style="width:' + w(r.stat) + '"></i>' : '') + '<i class="pf-brk" style="width:' + w(r.brok + r.dp) + '"></i>' + (G > 0.5 && kept > 0 ? '<i class="pf-kept" style="width:' + w(kept) + '"></i>' : '') +
        (G > 0.5 ? '<b class="pf-mark" style="left:' + w(G) + '" title="Profit before charges"></b>' : '') + '</span></div>';
    };
    var segs = ORDER.filter(function (s2) { return P.by[s2] != null; });
    var tr = segs.map(function (s2) {
      var g = P.by[s2], c = a.by[s2] || 0, cb = b ? b.by[s2] || 0 : 0;
      var cell = function (x) { return '<td class="num"><span class="' + (x >= 0 ? 'sw-pos' : 'sw-neg') + '">' + (x < 0 ? '\u2212' : '') + inr(Math.abs(x)) + '</span></td>'; };
      return '<tr><th scope="row">' + SEG_NAME[s2] + '</th>' + cell(g) + '<td class="num pf-c">' + inr(c) + '</td>' + cell(g - c) + (b ? cell(g - cb) : '') + '</tr>';
    }).join('');
    var notes = ['Profit is worked out first in, first out, from the trades in this file. A stock bought and sold the same day counts as intraday.'];
    var left = [];
    if (P.unmatchedSell) left.push(plural(P.unmatchedSell, 'sell') + ' of shares bought before the file starts');
    if (P.openPos) left.push(plural(P.openPos, 'contract') + ' still open or held to expiry');
    if (P.heldStocks) left.push(plural(P.heldStocks, 'stock') + ' you still held at the end of the file');
    if (left.length) notes.push('Left out, with their charges: ' + left.slice(0, -1).join(', ') + (left.length > 1 ? ' and ' : '') + left[left.length - 1] + '. Their full result isn’t in the file.');
    if (C < priceAt(compute, me, m).total - 1) notes.push('Charges here are only those on the trades you closed, so they are less than the total above.');
    return '<section class="pf" aria-labelledby="pf-h"><h3 class="sw-h3" id="pf-h">Where did your profit go?</h3>' +
      '<p class="pf-head">' + esc(head) + '</p><p class="pf-sub">' + esc(sub) + '</p>' +
      '<div class="pf-bars">' + row(nm + ' (yours)', a) + (b ? row(bn + ' (cheapest)', b) : '') + '</div>' +
      '<p class="pf-key">' + (G > 0.5 ? '<span><i class="pf-kept"></i>Kept</span>' : '') + '<span><i class="pf-brk"></i>Brokerage and DP</span><span><i class="pf-fee"></i>STT, exchange fees, stamp duty</span>' + (G > 0.5 ? '<span><b class="pf-mark pf-mk"></b>Profit before charges</span>' : '') + '</p>' +
      '<div class="table-scroll"><table class="ex-t gt sw-t sw-st"><thead><tr><th scope="col">Trades</th><th scope="col" class="num sw-wrap">Before charges</th><th scope="col" class="num pf-c">Charges</th><th scope="col" class="num sw-wrap">After charges</th>' + (b ? '<th scope="col" class="num sw-wrap">At ' + esc(best.name) + '</th>' : '') + '</tr></thead><tbody>' + tr + '</tbody></table></div>' +
      '<ul class="sw-notes">' + notes.map(function (n) { return '<li>' + esc(n) + '</li>'; }).join('') + '</ul></section>';
  }

  function render(compute, plans, id, m, site) {
    var me = plans.filter(function (p) { return p.id === id; })[0] || plans[0];
    var mine = priceAt(compute, me, m);
    var period = fmtD(m.from) + (m.to !== m.from ? ' to ' + fmtD(m.to) : '');
    var k2 = 'Your file: ' + plural(m.nTrades, 'trade') + (m.nOrders !== m.nTrades ? ' in ' + plural(m.nOrders, 'order') : '') + ', ' + period;
    if (mine.missing.length) return '<div class="verdict2 sw-v"><span class="k2">' + esc(k2) + '</span></div><p class="empty">Your file has ' + esc(mine.missing.map(function (s) { return SEG_NAME[s].toLowerCase(); }).join(' and ')) + ' trades, which ' + esc(label(me)) + ' doesn’t offer on the plan we track. Pick the broker this file came from.</p>' + actions(true);
    var rows = plans.map(function (p) { return { p: p, y: priceAt(compute, p, m) }; });
    var ok = rows.filter(function (r) { return !r.y.missing.length; }).sort(function (a, z) { return a.y.total - z.y.total; });
    var skippedPlans = rows.length - ok.length, best = ok[0], dear = ok[ok.length - 1];
    var pos = ok.filter(function (r) { return r.y.total < mine.total - 0.5; }).length + 1;
    var save = mine.total - best.y.total;
    var tied = ok.filter(function (r) { return r.y.total < best.y.total + 0.5; }).map(function (r) { return label(r.p); });
    var bestTxt = tied.length > 2 ? tied.slice(0, 2).join(', ') + ' and ' + (tied.length - 2) + ' more' : tied.join(' or ');
    var yearly = m.days >= 28 && m.days < 330 ? 365 / m.days : 0;
    var head, sub;
    if (save < 0.5) {
      head = label(me) + ' was already the cheapest for these trades';
      var next = ok.filter(function (r) { return r.y.total >= mine.total + 0.5; })[0];
      sub = 'They cost ' + inr(mine.total) + ' in charges at today’s rates.' + (next ? ' The next cheapest plan, ' + label(next.p) + ', would have charged ' + inr(next.y.total) + '.' : '');
    } else {
      head = save < 1000 ? 'You’d have saved only ' + inr(save) : 'You’d have saved ' + inr(save) + ' with ' + bestTxt;
      sub = 'These trades cost ' + inr(mine.total) + ' at ' + label(me) + ' at today’s rates. The same trades would cost ' + inr(best.y.total) + ' at ' + bestTxt + '.' +
        (save < 1000 ? ' That is probably not worth the effort of moving.' : '') + (yearly && save >= 0.5 ? ' At this pace that’s about ' + inr(save * yearly) + ' a year.' : '');
    }
    var max = Math.max(mine.total, best.y.total, 1);
    var bar = function (name, v, cls) { return '<div class="sw-bar ' + cls + '"><span class="sw-bl">' + esc(name) + '</span><span class="sw-bt"><i style="width:' + Math.max(2, v / max * 100).toFixed(1) + '%"></i></span><b>' + inr(v) + '</b></div>'; };
    var top = ok.slice(0, 6), inTop = top.some(function (r) { return r.p === me; });
    var trow = function (r, i) {
      var isMe = r.p === me, d = mine.total - r.y.total;
      return '<tr' + (isMe ? ' class="sw-me"' : '') + '><td class="sw-rk">' + i + '</td><th scope="row"><a href="' + site + 'brokers/' + r.p.slug + '/">' + esc(r.p.name) + '</a>' + (r.p.plan !== 'Standard' ? '<small>' + esc(r.p.plan) + '</small>' : '') + (isMe ? '<small class="sw-you">Your broker</small>' : '') + '<small class="sw-amc-m">AMC ' + esc(r.p.amc) + '</small></th><td class="num"><b>' + inr(r.y.total) + '</b>' + (r.y.dpMissing ? '<small class="sw-nodp">excl. DP</small>' : '') + '</td><td class="num">' + (isMe ? '—' : d > 0.5 ? '<span class="sw-pos">' + inr(d) + '</span>' : d < -0.5 ? '<span class="sw-neg">costs ' + inr(-d) + ' more</span>' : 'Same') + '</td><td class="sw-amc">' + esc(r.p.amc) + '</td></tr>';
    };
    var table = top.map(function (r) { return trow(r, ok.indexOf(r) + 1); }).join('') + (inTop ? '' : '<tr class="sw-gap"><td colspan="5">…</td></tr>' + trow(ok.filter(function (r) { return r.p === me; })[0], pos));

    var segRows = ORDER.filter(function (s) { return m.segs[s] && (m.segs[s].orders || m.segs[s].turnover); }).map(function (s) {
      var a = mine.by[s] || 0, b = best.y.by[s] || 0;
      var no = m.segs[s].orders || 0;
      return '<tr><th scope="row">' + SEG_NAME[s] + '<small class="sw-o-m">' + plural(no, 'order') + '</small></th><td class="num sw-o">' + no.toLocaleString('en-IN') + '</td><td class="num">' + amt(m.segs[s].turnover) + '</td><td class="num">' + inr(a) + '</td>' + (save >= 0.5 ? '<td class="num">' + inr(b) + '</td>' : '') + '</tr>';
    }).join('');
    var whatIn = '<h3 class="sw-h3">What was in your file</h3><div class="table-scroll"><table class="ex-t gt sw-t sw-st"><thead><tr><th scope="col">Trades</th><th scope="col" class="num sw-o">Orders</th><th scope="col" class="num">Turnover</th><th scope="col" class="num sw-wrap">' + esc(me.name) + '</th>' + (save >= 0.5 ? '<th scope="col" class="num sw-wrap">' + esc(best.p.name) + '</th>' : '') + '</tr></thead><tbody>' + segRows + '</tbody></table></div>';
    var parts = [['Brokerage and GST on it', mine.brok, best.y.brok], ['DP charges on delivery sells', mine.dp, best.y.dp], ['STT, exchange fees, stamp duty and GST on fees', mine.stat, best.y.stat]];
    var money = '<h3 class="sw-h3">Where the money went</h3><div class="table-scroll"><table class="ex-t gt sw-t sw-st"><thead><tr><th scope="col">Charge</th><th scope="col" class="num sw-wrap">' + esc(me.name) + '</th>' + (save >= 0.5 ? '<th scope="col" class="num sw-wrap">' + esc(best.p.name) + '</th>' : '') + '</tr></thead><tbody>' +
      parts.map(function (x) { return '<tr><th scope="row">' + x[0] + '</th><td class="num">' + inr(x[1]) + '</td>' + (save >= 0.5 ? '<td class="num">' + inr(x[2]) + '</td>' : '') + '</tr>'; }).join('') + '</tbody></table></div>' +
      '<p class="sw-rank">' + inr(mine.stat) + ' of your ' + inr(mine.total) + ' is taxes and exchange fees that every broker collects. Only brokerage and DP charges change when you switch.</p>';
    var notes = [];
    if (m.anyIntra) notes.push('Same-day buys and sells of a stock are counted as intraday, the way exchanges treat them. The rest is delivery.');
    if (m.dpDays) notes.push('DP charge counted once per stock on each day you sold delivery shares (' + plural(m.dpDays, 'time') + ').');
    if (m.lotsGuessed) notes.push('Lots per F&O order are worked out from your quantities. This only matters for plans that charge per lot.');
    notes.push('Priced at each broker’s published rates today, so this shows what the same trades would cost now. Demat AMC is not included.');
    if (m.skipped || m.cancelled) notes.push((m.cancelled ? plural(m.cancelled, 'cancelled or rejected order') + ' left out. ' : '') + (m.skipped ? plural(m.skipped, 'row') + ' we couldn’t read were skipped.' : ''));
    return '<div class="verdict2 sw-v"><span class="k2">' + esc(k2) + '</span><span class="w2">' + esc(head) + '</span><span class="x2">' + esc(sub) + '</span></div>' +
      '<div class="sw-bars">' + bar(label(me) + ' (yours)', mine.total, 'me') + (save >= 0.5 ? bar(label(best.p) + ' (cheapest)', best.y.total, 'best') : '') + '</div>' +
      '<p class="sw-rank">' + esc(label(me)) + ' ranks <b>' + pos + (pos === 1 ? 'st' : pos === 2 ? 'nd' : pos === 3 ? 'rd' : 'th') + ' of ' + ok.length + '</b> plans for these trades. The dearest, ' + esc(label(dear.p)) + ', would have charged ' + inr(dear.y.total) + '.' + (skippedPlans ? ' ' + skippedPlans + ' plan' + (skippedPlans > 1 ? 's don’t' : ' doesn’t') + ' offer every segment in your file and ' + (skippedPlans > 1 ? 'are' : 'is') + ' left out.' : '') + '</p>' +
      profitBlock(compute, me, best.p, m, save >= 0.5) +
      '<h3 class="sw-h3">Cheapest plans for these trades</h3><div class="table-scroll"><table class="ex-t gt sw-t"><thead><tr><th scope="col">#</th><th scope="col">Plan</th><th scope="col" class="num">Charges</th><th scope="col" class="num sw-wrap">You’d have saved</th><th scope="col" class="sw-amc-h">Demat AMC</th></tr></thead><tbody>' + table + '</tbody></table></div>' +
      whatIn + money + '<ul class="sw-notes">' + notes.map(function (n) { return '<li>' + esc(n) + '</li>'; }).join('') + '</ul>' + actions(false);
  }
  function actions(onlyClear) {
    return '<div class="sw-btns sw-acts2">' + (onlyClear ? '' : '<button type="button" class="sw-btn" data-act="toest">Turn this into a monthly estimate</button>') + '<button type="button" class="sw-btn sw-ghost" data-act="clear">Clear the file</button></div>' +
      (onlyClear ? '' : '<p class="fine">The estimate uses your monthly averages, so you can tweak it and share a link. Your trades themselves are never put in a link.</p>');
  }
  /* averages for the switch form: round trips a month and average order size */
  function toProfile(m) {
    var months = Math.max(1, m.days / 30.44), p = { del: [0, 50000], intra: [0, 100000], opt: [0, 10000, 1], fut: [0, 1000000] };
    var lots = 0, optN = 0;
    m.orders.forEach(function (o) { if (o.bseg === 'opt') { lots += o.lots; optN++; } });
    ['del', 'intra', 'opt', 'fut'].forEach(function (s) {
      var g = m.segs[s]; if (!g || !g.turnover) return;
      var n = Math.max(1, g.orders || Math.round(g.turnover / 50000)), avg = g.turnover / n;
      var r = s === 'opt' ? 10 : 100;
      p[s] = [Math.max(1, Math.round(n / 2 / months)), Math.max(r, Math.round(avg / r) * r)];
      if (s === 'opt') p[s].push(Math.max(1, Math.round(optN ? lots / optN : 1)));
    });
    return p;
  }
  function mapForm(need) {
    var opts = function (sel) { return '<option value="">—</option>' + need.headers.map(function (h, i) { return '<option value="' + i + '"' + (sel === i ? ' selected' : '') + '>' + esc(String(h).slice(0, 40) || 'Column ' + (i + 1)) + '</option>'; }).join(''); };
    var guess = headerMap(need.headers).map;
    var f = [['date', 'Trade date'], ['sym', 'Stock or contract'], ['side', 'Buy or sell'], ['qty', 'Quantity'], ['price', 'Price'], ['value', 'Value (if no price)'], ['order', 'Order ID (optional)'], ['exch', 'Exchange (optional)']];
    return '<div class="sw-map"><p>We couldn’t match the columns in <b>' + esc(need.name) + '</b>. Tell us which is which:</p><div class="sw-map-g">' +
      f.map(function (x) { return '<label>' + x[1] + '<select data-col="' + x[0] + '">' + opts(guess[x[0]]) + '</select></label>'; }).join('') +
      '</div><button type="button" class="sw-btn" data-act="map">Use these columns</button></div>';
  }
  /* box: the element holding the column pickers */
  function applyMap(need, box) {
    var map = {};
    [].forEach.call(box.querySelectorAll('select[data-col]'), function (s) { if (s.value !== '') map[s.getAttribute('data-col')] = +s.value; });
    if (map.date == null || map.sym == null || map.qty == null || (map.price == null && map.value == null)) return { error: 'map' };
    var r = fromTables([{ name: need.name, tables: [need.rows] }], { name: need.name, hdr: need.hdr, map: map });
    return r.model ? r : { error: 'empty' };
  }
  var ERR = {
    pdf: 'That looks like a PDF. Download the tradebook as Excel (.xlsx) or CSV instead.',
    xls: 'That is an old-style Excel file (.xls). Open it and save it as .xlsx or CSV, then try again.',
    zip: 'We couldn’t open that file. Download the tradebook again as Excel (.xlsx) or CSV.',
    big: 'That file is over 40 MB. Split it into smaller date ranges.',
    'old-browser': 'Your browser can’t open Excel files here. Download the tradebook as CSV instead.',
    empty: 'We couldn’t find any trades in that file. Make sure it is a tradebook or trade history, not a P&L or ledger.',
    map: 'Pick at least the date, stock, quantity and price (or value) columns.',
    none: 'No file chosen.'
  };
  function errText(e) { return (e && ERR[e.code || e]) || 'Something went wrong reading that file. Try the CSV download instead.'; }

  /* ---------------- a made-up year, for "try an example" ---------------- */
  function sample(endISO) {
    var seed = 20261211; function rnd() { seed |= 0; seed = seed + 0x6D2B79F5 | 0; var t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }
    var pick = function (a) { return a[Math.floor(rnd() * a.length)]; };
    var stocks = [['RELIANCE', 1420], ['HDFCBANK', 1960], ['INFY', 1610], ['TCS', 3480], ['ITC', 425], ['SBIN', 815], ['TATAMOTORS', 690], ['ICICIBANK', 1380]];
    var end = new Date((endISO || '2026-11-30') + 'T00:00:00Z'), start = new Date(end.getTime() - 364 * 864e5);
    var rows = [['symbol', 'isin', 'trade_date', 'exchange', 'segment', 'series', 'trade_type', 'auction', 'quantity', 'price', 'trade_id', 'order_id', 'order_execution_time', 'expiry_date']];
    var oid = 1000000000, tid = 50000000, held = [];
    var put = function (d, sym, ex, seg, ser, side, q, p, exp, fills) {
      oid++; var left = q;
      for (var f = 0; f < fills; f++) { var fq = f === fills - 1 ? left : Math.max(1, Math.round(q / fills)); left -= fq; if (fq <= 0) continue; tid++; rows.push([sym, '', d, ex, seg, ser, side, 'false', String(fq), p.toFixed(2), String(tid), String(oid), d + 'T10:' + pad(Math.floor(rnd() * 60)) + ':00', exp || '']); }
    };
    for (var t = start.getTime(); t <= end.getTime(); t += 864e5) {
      var dt = new Date(t), wd = dt.getUTCDay(); if (wd === 0 || wd === 6) continue;
      var d = dt.toISOString().slice(0, 10), r = rnd();
      if (r < 0.14) { var s = pick(stocks), q = Math.max(1, Math.round((20000 + rnd() * 60000) / s[1])); put(d, s[0], 'NSE', 'EQ', 'EQ', 'buy', q, s[1] * (0.95 + rnd() * 0.1), '', rnd() < 0.2 ? 2 : 1); held.push([s, q]); }
      else if (r < 0.22 && held.length) { var h = held.splice(Math.floor(rnd() * held.length), 1)[0]; put(d, h[0][0], 'NSE', 'EQ', 'EQ', 'sell', h[1], h[0][1] * (0.97 + rnd() * 0.12), '', 1); }
      if (rnd() < 0.42) { var s2 = pick(stocks), q2 = Math.max(1, Math.round((50000 + rnd() * 100000) / s2[1])), p2 = s2[1] * (0.97 + rnd() * 0.06); put(d, s2[0], 'NSE', 'EQ', 'EQ', 'buy', q2, p2, '', rnd() < 0.3 ? 2 : 1); put(d, s2[0], 'NSE', 'EQ', 'EQ', 'sell', q2, p2 * (0.99 + rnd() * 0.02), '', 1); }
      if (rnd() < 0.6) {
        var mo = MN[dt.getUTCMonth()].toUpperCase(), yy = String(dt.getUTCFullYear()).slice(2), k = Math.round((23500 + rnd() * 2500) / 50) * 50, typ = rnd() < 0.5 ? 'CE' : 'PE';
        var lots = rnd() < 0.7 ? 1 : 2, pr = 60 + rnd() * 160, exp = dt.getUTCFullYear() + '-' + pad(dt.getUTCMonth() + 1) + '-28';
        var sym = 'NIFTY' + yy + mo + k + typ;
        put(d, sym, 'NFO', 'FO', 'OPTIDX', 'buy', 75 * lots, pr, exp, 1); put(d, sym, 'NFO', 'FO', 'OPTIDX', 'sell', 75 * lots, pr * (0.7 + rnd() * 0.6), exp, 1);
      }
    }
    return rows;
  }
  function sampleModel(endISO) { return fromTables([{ name: 'example-tradebook.csv', tables: [sample(endISO)] }]).model; }

  var api = { parseCSV: parseCSV, parseHTMLTable: parseHTMLTable, readBuffer: readBuffer, readFiles: readFiles, fromTables: fromTables, tableTrades: tableTrades, analyse: analyse,
    priceAt: priceAt, render: render, toProfile: toProfile, mapForm: mapForm, applyMap: applyMap, errText: errText, sample: sample, sampleModel: sampleModel, date: date, side: side, num: num, family: family };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.DSStatement = api;
})(this);
