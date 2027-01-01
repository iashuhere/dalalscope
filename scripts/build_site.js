#!/usr/bin/env node
/*
 * Builds the DalalScope site into _site/ from src/ templates and data/*.json.
 *
 *   SITE_URL=https://example.github.io/dalalscope/ node scripts/build_site.js
 *   node scripts/build_site.js --preview out.html   (single self-contained file, full stock list inline)
 *
 * Runs on every deploy, so the static pages (broker pages, rate table, FAQ answers,
 * sitemap) always match the latest rates and prices.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.resolve(__dirname, '..');
const SRC = path.join(ROOT, 'src');
const DATA = path.join(ROOT, 'data');
const OUT = path.join(ROOT, '_site');
const args = process.argv.slice(2);
const PREVIEW = args[0] === '--preview' ? path.resolve(args[1] || 'preview.html') : null;
let SITE_URL = process.env.SITE_URL || 'http://127.0.0.1:8765/';
if (!SITE_URL.endsWith('/')) SITE_URL += '/';
// Pages reports http:// for a custom domain until HTTPS is enforced; links should always be https.
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(SITE_URL)) SITE_URL = SITE_URL.replace(/^http:\/\//, 'https://');
const BRAND = 'DalalScope';
/* Search titles: keep the brand only when the whole title fits in about 60 characters (Google shows the site name separately anyway) */
const fitTitle = (main) => (main.length + BRAND.length + 3 <= 60 ? `${main} | ${BRAND}` : main);

const read = (p) => fs.readFileSync(p, 'utf8');
const readJSON = (p, d) => { try { return JSON.parse(read(p)); } catch (e) { return d; } };
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const hash = (s) => crypto.createHash('sha1').update(s).digest('hex').slice(0, 10);

/* ---------- engine (the same code the browser runs) ---------- */
const engineSrc = read(path.join(SRC, 'engine.js'));
const uiSrc = read(path.join(SRC, 'home.js'));
const HOME = require(path.join(SRC, 'home.js'));
const fullStocks = readJSON(path.join(DATA, 'prices.json'), null);
const engineForNode = engineSrc.replace('"__STOCKS__"', JSON.stringify(fullStocks ? fullStocks.data : ''));
const tmpEngine = path.join(require('os').tmpdir(), 'dalalscope-engine-' + process.pid + '.js');
fs.writeFileSync(tmpEngine, engineForNode);
const E = require(tmpEngine);
fs.unlinkSync(tmpEngine);

const brokersDoc = readJSON(path.join(DATA, 'brokers.json'), {});
const live = E.cleanBrokers(brokersDoc.list);
if (live) { E.BROKERS.length = 0; Array.prototype.push.apply(E.BROKERS, live); }
const BROKERS = E.BROKERS;
const newsDoc = readJSON(path.join(DATA, 'news.json'), { items: [] });
const status = readJSON(path.join(DATA, 'status.json'), {});
const meta = readJSON(path.join(DATA, 'prices-meta.json'), {});

const CONFIG = readJSON(path.join(ROOT, 'site.config.json'), {});
const changeLog = readJSON(path.join(DATA, 'changes.json'), { items: [] });
const REPO_URL = CONFIG.repo ? 'https://github.com/' + CONFIG.repo : '';
/* wrong-rate reports go to the contact email when one is set (no account needed), otherwise to a GitHub issue */
const REPORT_BODY = 'Broker and plan:\nWhich charge looks wrong:\nCorrect rate:\nLink to the broker’s page that shows it:\n';
const REPORT_URL = CONFIG.contactEmail ? 'mailto:' + CONFIG.contactEmail + '?subject=' + encodeURIComponent('Wrong rate on DalalScope') + '&body=' + encodeURIComponent(REPORT_BODY)
  : REPO_URL ? REPO_URL + '/issues/new?title=' + encodeURIComponent('Wrong rate: ') : '';
const REPORT_ATTRS = REPORT_URL.startsWith('mailto:') ? '' : ' target="_blank" rel="noopener"';
/* Product Hunt badge: shown from the launch time in site.config.json (PH_PREVIEW=1 shows it early for a local preview) */
const PH_CFG = CONFIG.productHunt || {};
const PH_URL = /^https:\/\/www\.producthunt\.com\/[^\s"'<>]+$/.test(PH_CFG.url || '') && (process.env.PH_PREVIEW === '1' || !PH_CFG.from || Date.now() >= Date.parse(PH_CFG.from)) ? PH_CFG.url : '';
const PH_BADGE = PH_URL ? `<a class="hm-ph" href="${esc(PH_URL)}" target="_blank" rel="noopener"><span class="hm-ph-i" aria-hidden="true"><svg viewBox="0 0 12 12"><path d="M6 2.2l4.2 7H1.8z"/></svg></span><span>We’re on <b>Product Hunt</b></span><span class="hm-ph-go" aria-hidden="true">→</span></a>` : '';
/* LaunchPad India badge, home-page footer only: our own markup, so visitors' browsers make no request to their server */
const LP_CFG = CONFIG.launchPadIndia || {};
const LP_URL = /^https:\/\/launchpadindia\.co\/[^\s"'<>]+$/.test(LP_CFG.url || '') ? LP_CFG.url : '';
const LP_BADGE = LP_URL ? `<p class="foot-lp"><a href="${esc(LP_URL)}" target="_blank" rel="nofollow noopener" aria-label="Featured on LaunchPad India"><svg viewBox="0 0 24 24" aria-hidden="true"><path fill-rule="evenodd" d="M21 3c-5.2-.3-9.300 1.300-12 5.300L5 8.800 2.800 12.300l4.200.9 3.800 3.800.9 4.200 3.500-2.200.5-4c4-2.700 5.600-6.800 5.300-12zM15.500 6.500a2 2 0 1 1 0 4 2 2 0 0 1 0-4zM5.800 15.700l2.500 2.500c-.9 1.700-2.900 2.700-5.300 2.800.1-2.400 1.100-4.400 2.800-5.300z"/></svg><span><small>Featured on</small><b>LaunchPad<i>India</i></b></span></a></p>` : '';
function siteLinks(root) {
  return [`<li><a href="${root}cheapest-broker/">Cheapest broker by segment</a></li>`, `<li><a href="${root}compare/">Compare brokers</a></li>`, `<li><a href="${root}switch/">Switch savings calculator</a></li>`, `<li><a href="${root}hidden-charges/">Hidden broker charges</a></li>`, `<li><a href="${root}crypto/">Crypto exchange fees</a></li>`, `<li><a href="${root}report/">Broker charges report</a></li>`, `<li><a href="${root}about/">About DalalScope</a></li>`, `<li><a href="${root}how-we-calculate/">How we calculate</a></li>`, `<li><a href="${root}privacy/">Privacy</a></li>`].concat(CONSENT ? ['<li><button type="button" class="foot-btn" data-ck-open>Cookie settings</button></li>'] : [])
    .concat(REPORT_URL ? [`<li><a href="${esc(REPORT_URL)}"${REPORT_ATTRS}>Report a wrong rate</a></li>`] : [])
    .concat(CONFIG.contactEmail ? [`<li><a href="mailto:${esc(CONFIG.contactEmail)}">Contact</a></li>`] : [])
    .concat(PH_URL ? [`<li><a href="${esc(PH_URL)}" target="_blank" rel="noopener">DalalScope on Product Hunt</a></li>`] : []).join('');
}
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const fmtISODate = (d) => { const p = d.split('-'); return +p[2] + ' ' + MON[+p[1] - 1] + ' ' + p[0]; };
const istDate = (iso) => new Date(iso).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
const pricesISO = meta.date || (fullStocks && fullStocks.date) || '2026-10-23';
const PRICES_DATE = fmtISODate(pricesISO);
const RATES_DATE = status.ratesCheckedAt ? fmtISODate(istDate(status.ratesCheckedAt)) : PRICES_DATE;
/* "2 Nov, 3:43 am IST"; the page swaps in "today …" once it loads the latest status.json */
const istWhen = (iso) => { if (!iso) return '—'; const t = new Date(iso); const p = istDate(iso).split('-'); return +p[2] + ' ' + MON[+p[1] - 1] + ', ' + t.toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit', hour12: true }).replace(/\s?([ap])\.?m\.?/i, (_, x) => ' ' + x.toLowerCase() + 'm') + ' IST'; };
const YEAR = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }).slice(0, 4);
const inr = (n, dec) => { dec = dec == null ? 2 : dec; return '₹' + Number(n).toLocaleString('en-IN', { minimumFractionDigits: dec, maximumFractionDigits: dec }); };
const pct = (p) => (+(p * 100).toFixed(4)).toString() + '%';
function ruleText(r) {
  if (!r) return 'Not offered';
  switch (r.t) {
    case 'z': return '₹0';
    case 'f': return '₹' + r.a + ' per order';
    case 'l': return (r.p >= 0.025 ? '₹' + r.a + ' per order' : '₹' + r.a + ' or ' + pct(r.p) + ' (whichever is lower)') + (r.mn ? ' (min ₹5)' : '');
    case 'p': return pct(r.p) + ' of trade value' + (r.min ? ' (min ₹' + r.min + ')' : '');
    case 'lot': return '₹' + r.a + ' per lot' + (r.p ? ' or ' + pct(r.p) + ' of premium (whichever is higher)' : '');
  }
  return '—';
}
const shortRule = (r) => ruleText(r).replace(' per order', '').replace(' of trade value', '').replace(' (whichever is lower)', '').replace(' of premium (whichever is higher)', ' of premium, if higher');
const joinNames = (a) => a.length <= 1 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1];
const slugify = (s) => s.toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const fullName = (b) => b.name + (b.plan && b.plan !== 'Standard' ? ' ' + b.plan : '');

/* one page per broker; plans of the same broker share a page */
const groups = [];
BROKERS.forEach((b) => {
  let g = groups.find((x) => x.name === b.name);
  if (!g) { g = { name: b.name, slug: slugify(b.name), plans: [] }; groups.push(g); }
  g.plans.push(b);
});
const groupOf = (b) => groups.find((g) => g.name === b.name);

/* rank of each plan per segment on one buy + one sell at the reference size */
function segRanks(seg) {
  const v = E.REF[seg];
  const rows = BROKERS.map((b) => ({ b, c: E.compute(b, seg, v, v, 1, 1) })).filter((r) => r.c);
  rows.sort((a, z) => a.c.total - z.c.total);
  return rows;
}
const RANKS = {};
E.SEGS.forEach((s) => { RANKS[s] = segRanks(s); });
const rankOf = (b, seg) => { const rows = RANKS[seg]; const best = rows.length ? rows[0].c.total : 0; const i = rows.findIndex((r) => r.b === b); if (i < 0) return null; return { pos: rows.filter((r) => r.c.total < rows[i].c.total - 0.005).length + 1, of: rows.length, best: rows[0], c: rows[i].c, gap: rows[i].c.total - best }; };
const EX_LABEL = { del: '₹1 lakh delivery, buy + sell', intra: '₹1 lakh intraday, buy + sell', fut: '₹10 lakh futures contract, buy + sell', opt: '₹10,000 options premium, buy + sell', cfut: '₹85,000 currency futures, buy + sell', copt: '₹1,000 currency options premium, buy + sell', mfut: '₹6 lakh commodity futures, buy + sell', mopt: '₹10,000 commodity options premium, buy + sell' };
const ord = (n) => n + (n % 10 === 1 && n % 100 !== 11 ? 'st' : n % 10 === 2 && n % 100 !== 12 ? 'nd' : n % 10 === 3 && n % 100 !== 13 ? 'rd' : 'th');

/* ---------- shared bits ---------- */
const FONT_PRELOAD = (root) => ['saira-400', 'rajdhani-700', 'rajdhani-600'].map((f) => `<link rel="preload" href="${root}assets/font-${f}.woff2" as="font" type="font/woff2" crossorigin>`).join('\n');
const css = read(path.join(SRC, 'site.css'));
const appJs = engineSrc.replace('"__STOCKS__"', '""') + '\n' + uiSrc;
const CSS_V = hash(css), JS_V = hash(appJs);
const THEME_INIT = "<script>try{var _t=localStorage.getItem('brc-theme');if(_t==='light'||_t==='dark')document.documentElement.setAttribute('data-theme',_t)}catch(e){}</script>";
const THEME_TOGGLE = `<div class="theme" role="group" aria-label="Colour theme">
      <button type="button" id="thLight" aria-pressed="false"><svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="3.2" fill="currentColor"></circle><g stroke="currentColor" stroke-width="1.4" stroke-linecap="round"><path d="M8 1v1.6M8 13.4V15M1 8h1.6M13.4 8H15M3 3l1.1 1.1M11.9 11.9 13 13M3 13l1.1-1.1M11.9 4.1 13 3"></path></g></svg>Light</button>
      <button type="button" id="thDark" aria-pressed="true"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M13.5 10.2A6 6 0 0 1 5.8 2.5a6 6 0 1 0 7.7 7.7z" fill="currentColor"></path></svg>Dark</button>
    </div>`;
const THEME_JS = "<script>(function(){var r=document.documentElement;function p(){var t=r.getAttribute('data-theme')==='light'?'light':'dark';document.getElementById('thLight').setAttribute('aria-pressed',t==='light');document.getElementById('thDark').setAttribute('aria-pressed',t==='dark')}function s(t){r.setAttribute('data-theme',t);try{localStorage.setItem('brc-theme',t)}catch(e){}p()}document.getElementById('thLight').onclick=function(){s('light')};document.getElementById('thDark').onclick=function(){s('dark')};p()})();(function(){var b=document.getElementById('ntMenu'),s=document.getElementById('ntSheet');if(!b||!s)return;function set(o){s.hidden=!o;b.setAttribute('aria-expanded',String(o))}b.onclick=function(e){e.stopPropagation();set(s.hidden)};document.addEventListener('click',function(e){if(!s.hidden&&!s.contains(e.target))set(false)});document.addEventListener('keydown',function(e){if(e.key==='Escape'&&!s.hidden){set(false);b.focus()}});s.addEventListener('click',function(e){if(e.target.closest('a'))set(false)})})();</script>";
const MARK_SVG = '<svg viewBox="0 0 32 32" aria-hidden="true"><circle cx="16" cy="16" r="10" fill="none" stroke="var(--trace)" stroke-width="1.6"/><path d="M16 2v7M16 23v7M2 16h7M23 16h7" stroke="var(--trace)" stroke-width="1.6"/><circle cx="16" cy="16" r="3" fill="var(--lock)"/></svg>';

/* analytics: Cloudflare (cookieless) and, when googleTagId is set, Google Analytics 4 (sets first-party cookies) */
const CONSENT = !!(CONFIG.analytics && CONFIG.analytics.consent === 'opt-in' && CONFIG.analytics.googleTagId);
function analyticsTags(preview) {
  const a = CONFIG.analytics || {};
  if (preview) return '';
  let t = '';
  if (a.cloudflareToken && /^[A-Za-z0-9]+$/.test(a.cloudflareToken)) t += `<script defer src="https://static.cloudflareinsights.com/beacon.min.js" data-cf-beacon='{"token": "${a.cloudflareToken}"}'></script>\n`;
  if (a.goatcounterCode && /^[a-z0-9-]+$/.test(a.goatcounterCode)) t += `<script data-goatcounter="https://${a.goatcounterCode}.goatcounter.com/count" async src="https://gc.zgo.at/count.js"></script>\n`;
  /* Google Analytics 4 via the Google tag Google issued for the stream (GTM-… container, or a plain G-… measurement ID).
     The library is fetched after the page's load event so it never competes with the page itself. */
  if (a.googleTagId && /^(GTM|GT|G)-[A-Z0-9]+$/.test(a.googleTagId)) {
    const id = a.googleTagId, lib = id.startsWith('GTM-') ? 'gtm.js' : 'gtag/js';
    if (CONSENT) {
      /* Google Consent Mode v2, basic: nothing is requested from Google and no cookie is set until the visitor allows it.
         Ads storage is never granted. Saying no later turns storage off again and deletes the _ga cookies. */
      t += `<script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments)}gtag('consent','default',{ad_storage:'denied',ad_user_data:'denied',ad_personalization:'denied',analytics_storage:'denied'});(function(){var K='ds-consent',on=false;function load(){if(on)return;on=true;gtag('consent','update',{analytics_storage:'granted'});gtag('js',new Date());${id.startsWith('G-') ? `gtag('config','${id}');` : ''}var s=document.createElement('script');s.async=true;s.src='https://www.googletagmanager.com/${lib}?id=${id}';document.head.appendChild(s)}function wipe(){var h=location.hostname.replace(/^www\\./,'');document.cookie.split(';').forEach(function(c){var n=c.split('=')[0].trim();if(/^_ga/.test(n))['','; domain='+h,'; domain=.'+h].forEach(function(d){document.cookie=n+'=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/'+d})})}window.dsConsent={get:function(){try{return localStorage.getItem(K)}catch(e){return null}},set:function(v){try{localStorage.setItem(K,v)}catch(e){}if(v==='yes')load();else{gtag('consent','update',{analytics_storage:'denied'});wipe()}}};if(dsConsent.get()==='yes'){if(document.readyState==='complete')load();else addEventListener('load',load)}})();</script>\n`;
    } else {
      t += `<script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments)}gtag('js',new Date());${id.startsWith('G-') ? `gtag('config','${id}');` : ''}addEventListener('load',function(){var s=document.createElement('script');s.async=true;s.src='https://www.googletagmanager.com/${lib}?id=${id}';document.head.appendChild(s)});</script>\n`;
    }
  }
  return t;
}

function head({ title, desc, canonical, root, jsonld, preview, noindex }) {
  const ogImage = SITE_URL + 'assets/og.png';
  const styles = preview ? `<style>${css}</style>` : `<link rel="stylesheet" href="${root}assets/site.css?v=${CSS_V}">`;
  const icons = preview ? `<link rel="icon" href="data:image/svg+xml,${encodeURIComponent(read(path.join(ROOT, 'assets/favicon.svg')))}">`
    : `<link rel="icon" href="${root}assets/favicon.svg" type="image/svg+xml">\n<link rel="icon" href="${root}assets/icon-32.png" sizes="32x32" type="image/png">\n<link rel="apple-touch-icon" href="${root}assets/apple-touch-icon.png">\n<link rel="manifest" href="${root}manifest.webmanifest">`;
  return `<!doctype html>
<html lang="en-IN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${esc(canonical)}">
<meta name="robots" content="${noindex ? 'noindex, follow' : 'index, follow, max-image-preview:large'}">
<meta property="og:site_name" content="${BRAND}">
<meta property="og:type" content="website">
<meta property="og:locale" content="en_IN">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${esc(canonical)}">
<meta property="og:image" content="${esc(ogImage)}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="DalalScope brokerage calculator">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(title)}">
<meta name="twitter:description" content="${esc(desc)}">
<meta name="twitter:image" content="${esc(ogImage)}">
<meta name="theme-color" content="#061020">
${CONFIG.googleSiteVerification ? `<meta name="google-site-verification" content="${esc(CONFIG.googleSiteVerification)}">\n` : ''}${CONFIG.bingSiteVerification ? `<meta name="msvalidate.01" content="${esc(CONFIG.bingSiteVerification)}">\n` : ''}<link rel="alternate" type="application/rss+xml" title="DalalScope broker news" href="${SITE_URL}feed.xml">
${icons}
${analyticsTags(preview)}${preview ? '' : FONT_PRELOAD(root) + '\n'}${styles}
${THEME_INIT}
${jsonld.map((j) => '<script type="application/ld+json">' + JSON.stringify(j).replace(/</g, '\\u003c') + '</script>').join('\n')}
</head>
`;
}

const NAV_ITEMS = (root) => [[root + '#calculator', 'Trade cost', 'calc'], [root + 'switch/', 'Switch &amp; save<i class="nt-new">New</i>', 'switch'], [root + 'compare/', 'Compare brokers', 'compare'], [root + 'cheapest-broker/', 'Cheapest by segment', 'cheap'], [root + '#news', 'News', 'news']];
function topBar(root, homeLink, cur) {
  const links = NAV_ITEMS(root).map(([h, t, k]) => `<a href="${h}"${k === cur ? ' aria-current="page"' : ''}>${t}</a>`).join('');
  return `<header class="nav-top">
    <a class="nt-logo mark" href="${root || './'}" aria-label="DalalScope home">${MARK_SVG}<span>DalalScope</span></a>
    <nav class="nt-links" aria-label="Main">${links}</nav>
    <button type="button" class="nt-menu" id="ntMenu" aria-expanded="false" aria-controls="ntSheet"><svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M3 6h14M3 10h14M3 14h14"/></svg>Menu</button>
    <div class="nt-sheet" id="ntSheet" hidden>
      <nav class="nt-sl" aria-label="Menu">${links}</nav>
      <div class="nt-row"><span>Theme</span>${THEME_TOGGLE}</div>
      <div class="nt-row" id="snowRow" hidden><span>Christmas snow</span><div class="nt-tg" id="snowTg"></div></div>
      <a class="nt-more" href="${root}how-we-calculate/">How we calculate</a>
    </div>
  </header>`;
}

/* ---------- home: static sections that search engines can read ---------- */
function rateTable(root) {
  const rows = BROKERS.map((b) => {
    const g = groupOf(b);
    return `<tr><th scope="row"><a href="${root}brokers/${g.slug}/">${esc(b.name)}</a>${b.plan !== 'Standard' ? `<small>${esc(b.plan)}</small>` : ''}</th><td>${esc(shortRule(b.r.del))}</td><td>${esc(shortRule(b.r.intra))}</td><td>${esc(shortRule(b.r.fut))}</td><td>${esc(shortRule(b.r.opt))}</td><td>${b.dp == null ? 'not published' : inr(b.dp)}</td><td>${esc(b.amc)}</td></tr>`;
  }).join('\n          ');
  return `  <section class="ratecards" id="rate-cards" aria-labelledby="rc-h">
    <div class="sec-head"><h2 id="rc-h">Rate cards at a glance</h2><p>Brokerage per order for an individual account, before GST. Open a broker for its full charges and what a typical trade costs.</p></div>
    <div class="panel"><div class="table-scroll"><table class="rc-t">
      <thead><tr><th scope="col">Broker</th><th scope="col">Delivery</th><th scope="col">Intraday</th><th scope="col">Futures</th><th scope="col">Options</th><th scope="col">DP per sell</th><th scope="col">Demat AMC</th></tr></thead>
      <tbody>
          ${rows}
      </tbody>
    </table></div><p class="fine">Rates checked ${RATES_DATE} against each broker’s published charges page.</p></div>
  </section>`;
}

function faqItems() {
  const zeroDel = BROKERS.filter((b) => b.r.del && b.r.del.t === 'z').map(fullName);
  const fo = E.rankFor(['fut', 'opt'], E.REF).full.sort((a, z) => a.total - z.total);
  const dps = BROKERS.filter((b) => b.dp != null).map((b) => b.dp);
  const hd = E.parseStocks(fullStocks ? fullStocks.data : '').find((x) => x.s === 'HDFCBANK');
  let taxShare = '';
  if (hd) {
    const v = hd.p * 250; const rows = BROKERS.map((b) => E.compute(b, 'del', v, v, 1, 1)).sort((a, z) => a.total - z.total);
    taxShare = Math.round(rows[0].statutory / rows[0].total * 100) + '%';
  }
  return [
    ['Which broker charges zero brokerage on delivery?', `${joinNames(zeroDel)} charge ₹0 brokerage on equity delivery. You still pay STT, exchange fees, stamp duty and a DP charge when you sell, so a delivery trade is never completely free.`],
    ['Which broker is cheapest for F&O?', fo.length > 1 ? `For one futures trade (₹10 lakh contract) and one options trade (₹10,000 premium), each bought and sold, ${fullName(fo[0].b)} is cheapest at ${inr(fo[0].total)} including taxes, followed by ${fullName(fo[1].b)} at ${inr(fo[1].total)}. Use the segment comparison to try your own trade sizes.` : 'Use the segment comparison to rank brokers on your own trade sizes.'],
    ['What do I pay besides brokerage?', 'Securities transaction tax (0.1% on both sides for delivery, 0.025% on the sell side for intraday), exchange transaction charges, SEBI’s fee of ₹10 per crore, stamp duty on the buy side, 18% GST on brokerage and exchange charges, and a DP charge each time you sell delivery shares.'],
    ['What is a DP charge?', dps.length ? `A depository charge for moving shares out of your demat account when you sell delivery holdings. It is a flat fee per stock per day, from ${inr(Math.min.apply(null, dps))} to ${inr(Math.max.apply(null, dps))} including GST among the brokers compared here.` : 'A depository charge for moving shares out of your demat account when you sell delivery holdings.'],
    ['Why are delivery totals so close across brokers?', `Government taxes and exchange fees make up most of the cost of a delivery trade, and they are the same at every broker.${taxShare ? ` For 250 HDFCBANK shares bought and sold, ${taxShare} of the cheapest total is tax and fees.` : ''}`],
    ['Does the share price change the brokerage?', 'Only for plans that charge a percentage of the trade value. Flat-fee and zero-brokerage plans charge the same whatever the price. Taxes scale with trade value, so a 2% move in the price changes the total by about 2%.'],
    ['How current is this data?', `Stock prices are NSE closing prices, refreshed after each trading day (latest: ${PRICES_DATE}). Broker rate cards are re-checked daily against each broker’s official charges page, and broker news is checked every hour.`],
  ];
}
function faqSection(items) {
  return `  <section class="faq" id="faq" aria-labelledby="faq-h">
    <div class="sec-head"><h2 id="faq-h">Questions traders ask</h2></div>
    <div class="faq-list">
${items.map(([q, a]) => `      <details class="panel"><summary><h3>${esc(q)}</h3></summary><p>${esc(a)}</p></details>`).join('\n')}
    </div>
  </section>`;
}

const PROFILES = ['https://x.com/iashuhere', 'https://www.quora.com/profile/Ashok-Kumar-1023', 'https://github.com/iashuhere'];
const ORG_PROFILES = ['https://x.com/dalalscope', 'https://www.linkedin.com/company/dalalscope/', 'https://www.facebook.com/profile.php?id=61596207647602'];
const PERSON_LD = CONFIG.owner ? { '@context': 'https://schema.org', '@type': 'Person', '@id': SITE_URL + '#owner', name: CONFIG.owner, description: CONFIG.ownerNote || undefined, url: SITE_URL + 'about/', sameAs: PROFILES } : null;
const ORG_LD = { '@context': 'https://schema.org', '@type': 'Organization', '@id': SITE_URL + '#org', name: BRAND, alternateName: ['Dalal Scope', 'dalalscope.com'], url: SITE_URL, logo: SITE_URL + 'assets/icon-512.png', description: 'Independent brokerage cost comparison for Indian stock traders.', email: CONFIG.contactEmail || undefined, founder: CONFIG.owner ? { '@type': 'Person', name: CONFIG.owner, url: SITE_URL + 'about/' } : undefined, sameAs: ORG_PROFILES.concat(REPO_URL ? [REPO_URL] : []).concat(PROFILES) };
/* Page dates. Each page's dateModified (and sitemap lastmod) is the latest of: the last rewrite of its
   copy (CONTENT_REVISED), the last logged rate change that touches it, and for broker pages the newest
   news item about that broker. The daily check does not count, and one broker's rate change does not
   re-date another broker's page. Bump CONTENT_REVISED when the page copy itself is rewritten. */
const CONTENT_REVISED = '2026-12-30';
const latestDate = (...ds) => ds.filter(Boolean).map((d) => String(d).slice(0, 10)).sort().pop();
const SEG_IN_CHANGE = [[/commodity futures/i, 'mfut'], [/commodity options/i, 'mopt'], [/currency futures/i, 'cfut'], [/currency options/i, 'copt'], [/delivery|\bDP\b/, 'del'], [/intraday/i, 'intra']];
const changeSegs = (c) => {
  if (/^(Added|Launched|Removed) /.test(c)) return E.SEGS.slice();
  const out = SEG_IN_CHANGE.filter(([re]) => re.test(c)).map(([, s]) => s);
  const rest = c.replace(/(commodity|currency) (futures|options)/gi, '');
  if (/futures|F&O/i.test(rest)) out.push('fut');
  if (/options|F&O/i.test(rest)) out.push('opt');
  return out.length ? out : E.SEGS.slice();
};
const isRateChange = (c) => !/^(Added|Launched) /.test(c);
const brokerChangedOn = (name) => latestDate(...(changeLog.items || []).filter((it) => it.changes.some((c) => isRateChange(c) && c.includes(name))).map((it) => istDate(it.at)));
const brokerNewsOn = (g) => { const ids = new Set(g.plans.map((p) => p.news).filter(Boolean)); return latestDate(...(newsDoc.items || []).filter((n) => ids.has(n.who)).map((n) => n.d)); };
const modBroker = (g) => latestDate(CONTENT_REVISED, brokerChangedOn(g.name), brokerNewsOn(g));
const modPair = (p) => latestDate(CONTENT_REVISED, brokerChangedOn(p.A.name), brokerChangedOn(p.B.name));
const modSegs = (segs) => latestDate(CONTENT_REVISED, ...(changeLog.items || []).filter((it) => it.changes.some((c) => changeSegs(c).some((s) => segs.includes(s)))).map((it) => istDate(it.at)));
const articleLD = (headline, url, datePublished, dateModified) => ({ '@context': 'https://schema.org', '@type': 'Article', headline, mainEntityOfPage: url, datePublished, dateModified: dateModified || latestDate(CONTENT_REVISED, datePublished), inLanguage: 'en-IN', author: CONFIG.owner ? { '@type': 'Person', name: CONFIG.owner, url: SITE_URL + 'about/' } : { '@id': SITE_URL + '#org' }, publisher: { '@id': SITE_URL + '#org' } });

/* visible byline: who compiled the page and where its rates come from (E-E-A-T for a finance site) */
const byline = (root, rest) => `<p class="checked byline">${CONFIG.owner ? `By <a href="${root}about/" rel="author">${esc(CONFIG.owner)}</a> · ` : ''}${rest}.</p>`;
const srcLinks = (b) => b.links.map((l) => `<a href="${esc(l[1])}" target="_blank" rel="noopener">${esc(l[0])}</a>`).join(', ');

function buildHome(preview) {
  const root = '';
  const items = faqItems();
  const title = `Brokerage Calculator: Compare ${BROKERS.length} Indian Brokers | ${BRAND}`;
  const desc = `Pick any NSE stock and quantity to see what Zerodha, Groww, Angel One, Upstox, Dhan and ${BROKERS.length - 5} more plans charge, with STT, GST, stamp duty and DP charges included.`;
  const jsonld = [
    ORG_LD,
    { '@context': 'https://schema.org', '@type': 'WebSite', name: BRAND, alternateName: ['Dalal Scope', 'dalalscope.com'], url: SITE_URL, inLanguage: 'en-IN', publisher: { '@id': SITE_URL + '#org' } },
    { '@context': 'https://schema.org', '@type': 'WebApplication', name: 'DalalScope brokerage calculator', url: SITE_URL, applicationCategory: 'FinanceApplication', operatingSystem: 'Any', isAccessibleForFree: true, offers: { '@type': 'Offer', price: '0', priceCurrency: 'INR' }, description: desc },
    { '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: items.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) },
  ];
  /* starter list: popular stocks inline so the calculator works at once; the full list loads in the background */
  const all = fullStocks ? fullStocks.data.split('\n') : [];
  const want = new Set(Object.keys(E.BIG).concat(['RELIANCE', 'HDFCBANK', 'TCS', 'INFY', 'SBIN', 'ITC', 'TMPV', 'ETERNAL', 'IRFC', 'NIFTYBEES']));
  const starter = all.filter((l) => want.has(l.split('|')[0])).join('\n');
  const seed = {
    stocks: preview ? (fullStocks ? fullStocks.data : '') : starter, partial: !preview, iso: pricesISO, date: PRICES_DATE,
    brokers: BROKERS,
  };
  const brokerLinks = groups.map((g) => `<li><a href="${root}brokers/${g.slug}/">${esc(g.name)}</a></li>`).join('');
  /* first answer written into the page: 250 HDFCBANK, delivery, buy and sell (the script redraws it with the visitor's last choice) */
  const stocksAll = E.parseStocks(fullStocks ? fullStocks.data : '');
  const hd = stocksAll.find((x) => x.s === 'HDFCBANK') || stocksAll[0];
  const pricesShort = PRICES_DATE.replace(/ \d{4}$/, '');
  const V = HOME.view({ qty: 250, type: 'del', side: 'both', mine: '', all: false }, hd, { BROKERS, compute: E.compute, closeShort: pricesShort });
  const POP = ['RELIANCE', 'HDFCBANK', 'TCS', 'INFY', 'SBIN', 'ITC'].filter((s) => stocksAll.some((x) => x.s === s));
  const newsList = (newsDoc.items || []).slice().sort((a, z) => z.d.localeCompare(a.d)).slice(0, 9);
  const okUrl = (u) => /^https:\/\/[^\s"'<>]+$/.test(u || '');
  const news = newsList.map((n, i) => `<li${i >= 3 ? ' class="more"' : ''}><p class="hm-nm"><b>${esc(n.who)}</b><span>${esc(n.tag)}</span><time datetime="${esc(n.d)}">${fmtISODate(n.d).replace(/ \d{4}$/, '')}</time></p><h3>${esc(n.title)}</h3><p>${esc(n.body)}</p>${okUrl(n.srcUrl) ? `<a href="${esc(n.srcUrl)}" target="_blank" rel="noopener">Source: ${esc(n.srcName || 'link')}</a>` : ''}</li>`).join('');
  const segChips = CHEAP.map((c) => `<a href="${root}${cheapUrl(c)}">${esc(c.tile === 'F&O' ? 'F&O' : cap(c.tile))}</a>`).join('') + `<a href="${root}crypto/">Crypto</a>`;
  const cmpChips = FEATURED.slice(0, 6).map((p) => `<a href="${root}compare/${p.slug}/">${esc(p.A.name)} vs ${esc(p.B.name)}</a>`).join('') + `<a href="${root}compare/">All ${pairList.length} →</a>`;
  const cmpEx = FEATURED.length >= 2 ? `${FEATURED[0].A.name} vs ${FEATURED[0].B.name}, ${FEATURED[1].A.name} vs ${FEATURED[1].B.name} and ${pairList.length - 2} more` : 'Side by side, for every kind of trade';
  const fill = {
    ROOT: root, TOPBAR: topBar(root, false, 'calc'), PLAN_COUNT: String(BROKERS.length), PRICES_DATE, PRICES_SHORT: pricesShort,
    RATES_WHEN: status.ratesCheckedAt ? istWhen(status.ratesCheckedAt).replace(' IST', '') : RATES_DATE,
    NEWS_WHEN: status.newsCheckedAt ? `Checked every hour, last at ${istWhen(status.newsCheckedAt)}.` : 'Checked every hour.',
    STOCK_COUNT: (meta.count || (fullStocks && fullStocks.count) || 0).toLocaleString('en-IN'),
    CMP_EXAMPLES: esc(cmpEx), STOCK_PH: esc(hd.s + ' · ' + hd.n), QTY: '250',
    POP: POP.map((x) => `<button type="button" data-s="${esc(x)}" aria-pressed="${x === hd.s}">${esc(x)}</button>`).join(''),
    CTX: esc(V.ctx), ANS_LAB: esc(V.ansLab), BEST_NAME: V.bestName, BEST_TOT: V.bestTot, SPLIT_LABEL: esc(V.splitLabel), S1: V.s1, S2: V.s2,
    K1: V.k1, K2: V.k2, WORST: V.worst, CAV: V.cav, CAV_HIDDEN: V.cav ? '' : ' hidden', TOP5: V.top5,
    MINE_OPTS: BROKERS.map((b) => `<option value="${esc(b.id)}">${esc(fullName(b))}</option>`).join(''),
    PLANS_SUB: esc(V.plansSub), PLIST: V.plist, SEG_CHIPS: segChips, CMP_CHIPS: cmpChips, NEWS: news,
    FAQ_SECTION: faqSection(items), RATES_SECTION: rateTable(root).replace(' id="rate-cards"', ''),
    BROKER_LINKS: brokerLinks, SITE_LINKS: siteLinks(root), PH_BADGE, LP_BADGE,
  };
  let body = read(path.join(SRC, '_body.html')).replace(/\{\{([A-Z0-9_]+)\}\}/g, (m, k) => { if (!(k in fill)) throw new Error('home template: no value for ' + k); return fill[k]; });
  const seedTag = `<script>window.__SEED=${JSON.stringify(seed).replace(/</g, '\\u003c')};</script>`;
  const appTag = preview ? `<script>${appJs}</script>` : `<script src="assets/app.js?v=${JS_V}" defer></script>`;
  return head({ title, desc, canonical: SITE_URL, root, jsonld, preview }) + body + THEME_JS + '\n' + seedTag + '\n' + appTag + '\n</body>\n</html>\n';
}

/* ---------- other charges: the fees outside brokerage (data: each plan's "extra") ---------- */
const EXTRA_ROWS = [
  ['open', 'Account opening', 'The one-time fee to open the trading and demat account.'],
  ['callTrade', 'Call & trade', 'Placing, changing or cancelling an order by phone through a dealer instead of the app.'],
  ['sqoff', 'Auto square-off', 'What the broker charges when it closes an intraday or margin position you left open past its cut-off time.'],
  ['pledge', 'Pledge', 'Pledging shares you own as margin for F&O, or for margin trading (MTF). Unpledging often costs the same.'],
  ['mtf', 'MTF interest', 'Interest on the money the broker lends you to buy shares under its margin trading facility.'],
  ['dpc', 'Late payment interest', 'Interest when your trading account goes into debit, for example after a margin shortfall or unpaid charges.'],
];
const EXTRA_LABEL = Object.fromEntries(EXTRA_ROWS.map(([k, l]) => [k, l]));
/* a rupee amount per order ("Free" = 0), or a yearly interest rate, read from the stored text for comparisons */
const exRupees = (t) => { if (!t) return null; if (/^(free|₹0\b|nil\b)/i.test(t)) return 0; const m = /₹\s?(\d[\d,]*(?:\.\d+)?)/.exec(t); return m ? +m[1].replace(/,/g, '') : null; };
const exYearly = (t) => {
  if (!t) return null;
  let m = /(\d+(?:\.\d+)?)%(?: to \d+(?:\.\d+)?%)? a year/.exec(t); if (m) return Math.round(+m[1]);
  m = /₹\s?(\d+(?:\.\d+)?) a day for every ₹\s?([\d,]+)/.exec(t); if (m) return Math.round(m[1] / m[2].replace(/,/g, '') * 36500);
  m = /(\d*\.?\d+)% a day/.exec(t); if (m) return Math.round(m[1] * 365);
  m = /(\d+(?:\.\d+)?)% a month/.exec(t); if (m) return Math.round(m[1] * 12);
  return null;
};
const EXTRA_NUM = { callTrade: exRupees, sqoff: exRupees, mtf: exYearly, dpc: exYearly };
const exFmt = (k, v) => (k === 'mtf' || k === 'dpc' ? `${v}% a year` : `₹${v}`);
const exFree = (t) => !!t && /^free\b/i.test(t) && !/not listed/i.test(t);
/* per field: the plans that list it, and the spread of comparable figures */
const EXTRA_STATS = Object.fromEntries(EXTRA_ROWS.map(([k]) => {
  const listed = BROKERS.filter((b) => b.extra && b.extra[k]);
  const f = EXTRA_NUM[k];
  const vals = f ? listed.map((b) => f(b.extra[k])).filter((v) => v != null).sort((a, z) => a - z) : [];
  return [k, { listed, vals, min: vals[0], max: vals[vals.length - 1], med: vals.length ? vals[Math.floor((vals.length - 1) / 2)] : null, free: listed.filter((b) => exFree(b.extra[k])).length }];
}));
function extraCompare(k, t) {
  const st = EXTRA_STATS[k], n = st.listed.length;
  if (!t) return '—';
  if (k === 'open') return exFree(t) ? `Free, like ${st.free - 1} of the other ${n - 1} plans that list it` : `${st.free} of the ${n} plans that list it open accounts free`;
  const f = EXTRA_NUM[k]; if (!f) return '—';
  const v = f(t); if (v == null || st.vals.length < 3) return '—';
  const same = (x) => st.vals.filter((y) => y === x).length;
  const of = `of the ${st.vals.length} plans that list it`;
  if (st.min === st.max) return `The same at every plan that lists it`;
  if (v === st.min) return `${same(v) > 1 ? 'Joint lowest' : 'Lowest'} ${of}${k === 'mtf' ? ' (starting rate)' : ''}`;
  if (v === st.max) return `${same(v) > 1 ? 'Joint highest' : 'Highest'} ${of}`;
  if (v === st.med) return `The typical figure here (${exFmt(k, st.med)})`;
  return `${v < st.med ? 'Below' : 'Above'} the typical ${exFmt(k, st.med)}`;
}
const HIDDEN_URL = 'hidden-charges/';
const EXTRA_CHECKED = BROKERS.map((b) => (b.extra && b.extra.checked) || '').sort().pop() || '2026-12-29';
const cmpCell = (t) => (t === '—' ? '<td class="nc">—</td>' : `<td>${esc(t)}</td>`);
/* DP charge per sell and demat AMC, compared across plans */
const amcYearly = (t) => {
  if (!t) return null;
  if (/once|lifetime/i.test(t)) return null;
  let m = /then ₹\s?(\d[\d,]*)/.exec(t); if (m) return +m[1].replace(/,/g, '');
  if (/^(₹0|free)\b/i.test(t) && !/year one/i.test(t)) return 0;
  m = /^₹\s?(\d[\d,]*)(?: \+ GST)?\/yr/.exec(t); return m ? +m[1].replace(/,/g, '') : null;
};
const DP_VALS = BROKERS.map((b) => b.dp).filter((v) => v != null).sort((a, z) => a - z);
const AMC_VALS = BROKERS.map((b) => amcYearly(b.amc)).filter((v) => v != null).sort((a, z) => a - z);
const median = (v) => v[Math.floor((v.length - 1) / 2)];
const inrZ = (v) => (v === 0 ? '₹0' : inr(v));
function rankWords(v, vals, fmt) {
  const n = vals.length, same = vals.filter((x) => x === v).length, min = vals[0], max = vals[n - 1], med = median(vals);
  if (v === min) return `${same > 1 ? 'Joint lowest' : 'Lowest'} of the ${n} plans that list it`;
  if (v === max) return `${same > 1 ? 'Joint highest' : 'Highest'} of the ${n} plans that list it`;
  if (v === med) return `The typical figure here (${fmt(med)})`;
  return `${v < med ? 'Below' : 'Above'} the typical ${fmt(med)}`;
}
const dpCompare = (b) => (b.dp == null ? '—' : b.dp === 0 ? `No DP charge; ${DP_VALS.filter((x) => x > 0).length} of the ${DP_VALS.length} plans that list one charge it` : rankWords(b.dp, DP_VALS, inr));
function amcCompare(b) {
  const v = amcYearly(b.amc), zero = AMC_VALS.filter((x) => x === 0).length, n = AMC_VALS.length;
  if (v == null) return /once|lifetime/i.test(b.amc || '') ? 'A one-time fee, not a yearly charge' : '—';
  if (v === 0) return `No yearly AMC, like ${zero - 1} of the other ${n - 1} plans with a stated fee`;
  return `${zero} of the ${n} plans with a stated fee charge no AMC${v === AMC_VALS[n - 1] ? '; this is the highest' : ''}`;
}
const dpText = (b) => (b.dp == null ? null : b.dp === 0 ? '₹0' : `${inr(b.dp)} per stock, each day you sell, GST included`);
const amcText = (b) => (b.amc && !/not on plan page/i.test(b.amc) ? b.amc : null);
function otherChargesSection(g, root) {
  const b = g.plans.find((x) => x.extra) || g.plans[0], x = b.extra || {}, name = g.name;
  const when = x.checked ? fmtISODate(x.checked) : RATES_DATE;
  const all = ` <a href="${root}${HIDDEN_URL}">Compare these fees across all ${BROKERS.length} plans</a>.`;
  const dead = EXTRA_ROWS.every(([k]) => !x[k]);
  const row = (l, d, v, c, na) => v
    ? `<tr><th scope="row"><abbr title="${esc(d)}">${esc(l)}</abbr></th><td>${esc(v)}</td>${cmpCell(c)}</tr>`
    : `<tr class="na"><th scope="row"><abbr title="${esc(d)}">${esc(l)}</abbr></th><td>${na}</td>${cmpCell('—')}</tr>`;
  const rows = [
    row('DP charge per sell', 'The depository fee each time you sell shares from your demat, once per stock per day.', dpText(b), dpCompare(b), 'Not published on the plan page'),
    row('Demat AMC', 'The yearly fee for keeping the demat account open.', amcText(b), amcCompare(b), 'Not published on the plan page'),
  ].concat(dead ? [] : EXTRA_ROWS.map(([k, l, d]) => row(l, d, x[k], x[k] ? extraCompare(k, x[k]) : '—', 'Not listed on the charges page'))).join('\n          ');
  const missing = dead ? [] : EXTRA_ROWS.filter(([k]) => !x[k]).map(([, l]) => l.toLowerCase().replace('mtf', 'MTF'));
  const intro = dead
    ? `${esc(name)}’s DP charge and AMC are below. Its charges pages could not be opened when we checked on ${when}, so its account opening, call &amp; trade, square-off, pledge, MTF and late-payment charges are not shown; ask ${esc(name)} for them before you open an account.`
    : `Brokerage is not the whole bill. These are the fees ${esc(name)} lists for things a brokerage calculator leaves out${g.plans.length > 1 ? `, for the ${esc(b.plan)} plan` : ''}; <a href="${root}${HIDDEN_URL}#hc-what">what each one is</a>.${missing.length ? ` ${esc(name)} does not list ${esc(listAnd(missing))} there, so ask before you assume ${missing.length > 1 ? 'they are' : 'it is'} free.` : ''}`;
  const src = x.src ? ` Source: <a href="${esc(x.src)}" target="_blank" rel="noopener">${esc(x.src.replace(/^https:\/\/(www\.)?/, '').replace(/\/$/, ''))}</a>, checked ${when}.` : '';
  return `<section class="panel oc" aria-labelledby="oc-h">
      <h2 id="oc-h">${esc(name)} DP charges, AMC and other fees</h2>
      <p class="sub">${intro}</p>
      <div class="table-scroll"><table class="ex-t gt oc-t">
        <thead><tr><th scope="col">Charge</th><th scope="col">${esc(name)}</th><th scope="col">How it compares</th></tr></thead>
        <tbody>
          ${rows}
        </tbody>
      </table></div>
      <p class="fine">The DP charge includes GST. Other rupee figures are before GST where the broker adds it, and interest comparisons convert daily rates to a year.${src}${all}</p>
    </section>`;
}

/* questions people search for, answered from the same data */
function brokerQA(g) {
  const b = g.plans.find((x) => x.extra) || g.plans[0], x = b.extra || {}, name = g.name;
  const plan = g.plans.length > 1 ? ` on the ${b.plan} plan` : '';
  const qa = [];
  const cheaper = (v, vals) => vals.filter((y) => y > v).length, dearer = (v, vals) => vals.filter((y) => y < v).length;
  qa.push([`What are ${name}’s DP charges?`, b.dp == null
    ? `${name} does not publish its DP charge on the plan page${plan}, so check its demat tariff before you sell; ${DP_VALS.length} of the ${BROKERS.length} plans here do publish one.`
    : b.dp === 0 ? `${name} charges no DP fee when you sell shares from your demat${plan}. ${DP_VALS.filter((v) => v > 0).length} of the ${DP_VALS.length} plans here that publish a DP charge do charge one.`
    : `${inr(b.dp)} including GST${plan}, charged once for each stock you sell from your demat on a day, whatever the quantity. ${cheaper(b.dp, DP_VALS) ? `${cheaper(b.dp, DP_VALS)} of the other plans here charge more` : 'No plan here charges more'} and ${dearer(b.dp, DP_VALS) ? `${dearer(b.dp, DP_VALS)} charge less` : 'none charges less'}.`]);
  const av = amcYearly(b.amc);
  qa.push([`Does ${name} charge an AMC?`, !amcText(b)
    ? `${name} does not list its demat AMC on the plan page${plan}, so ask before you open the account.`
    : av === 0 ? `No. ${name} lists its demat AMC as ${b.amc}${plan}.`
    : av == null ? `${name} lists its demat AMC as ${b.amc}${plan}.`
    : `Yes: ${b.amc}${plan}. ${AMC_VALS.filter((v) => v < av).length} of the ${AMC_VALS.length} plans here with a stated AMC charge less${av === AMC_VALS[AMC_VALS.length - 1] ? ', and none charges more' : ''}.`]);
  if (x.callTrade || x.sqoff) qa.push([`What does ${name} charge for call & trade and auto square-off?`,
    [x.callTrade ? `Call & trade: ${x.callTrade}.` : `${name} does not list a call & trade charge.`, x.sqoff ? `Auto square-off: ${x.sqoff}.` : `${name} does not list an auto square-off charge.`].join(' ')]);
  if (x.mtf) { const c = extraCompare('mtf', x.mtf); qa.push([`What is ${name}’s MTF interest rate?`, `${x.mtf}, as listed on ${name}’s charges page.${c !== '—' ? ` ${c.replace(/^The typical figure here/, 'That is the typical starting rate here')}.` : ''}`]); }
  if (x.pledge) qa.push([`What are ${name}’s pledge charges?`, `${x.pledge}.`]);
  return qa;
}

/* ---------- broker pages ---------- */
function brokerPage(g) {
  const root = '../../';
  const canonical = SITE_URL + 'brokers/' + g.slug + '/';
  const p0 = g.plans[0];
  const mod = modBroker(g);
  const title = fitTitle(`${g.name} Brokerage Calculator & Charges ${YEAR}`);
  const subject = g.plans.length > 1 ? `On its ${p0.plan} plan, ${g.name}` : g.name;
  const card = cardSentence(p0, subject);
  const facts = brokerFacts(g, root);
  const leadFact = facts.find((f) => !f.html);
  const rest = facts.filter((f) => f !== leadFact);
  const lead = card + (leadFact ? ' ' + leadFact.text : '');
  const av0 = amcYearly(p0.amc);
  const fee = [p0.dp != null ? `DP charge ${p0.dp === 0 ? '₹0' : inr(p0.dp)} per sell` : '', av0 != null ? `AMC ${av0 ? '₹' + av0 + '/yr' : '₹0'}` : ''].filter(Boolean).join(', ');
  const rates = ['del', 'intra', 'opt'].filter((s) => p0.r[s]).map((s) => `${shortRule(p0.r[s]).replace(/ or [^,]* of premium, if higher$/, '')} ${SEG_WORD[s]}`).join(', ');
  const desc = clip(`${g.name} ${fee ? fee + '. Brokerage' : 'brokerage'}: ${rates}. Plus call & trade, square-off, pledge and MTF fees, with a calculator.`, 158);
  const others = nearestGroups(g, 6);
  const vsWith = pairList.filter((p) => p.A === g || p.B === g).sort((x, y) => indexedPair(y) - indexedPair(x));
  const qa = brokerQA(g);
  const jsonld = [Object.assign(articleLD(g.name + ' brokerage charges and calculator', canonical, trackedSince(g), mod), { about: { '@type': 'Organization', name: g.name, url: p0.links[0] ? p0.links[0][1] : undefined, foundingDate: (HIST[g.name] || {}).founded } }),
  { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [
    { '@type': 'ListItem', position: 1, name: BRAND, item: SITE_URL },
    { '@type': 'ListItem', position: 2, name: 'Rate cards', item: SITE_URL + '#rate-cards' },
    { '@type': 'ListItem', position: 3, name: g.name + ' brokerage charges', item: canonical },
  ] }, faqLD(qa)];
  const planBlocks = g.plans.map((b) => {
    const segRows = E.SEGS.map((s) => {
      const r = b.r[s];
      if (!r) return `<tr class="na"><th scope="row">${E.SEG_LABEL[s]}</th><td>${b.unl && b.unl.includes(s) ? 'Rate not published' : 'Not offered'}</td><td>—</td><td>—</td><td>—</td></tr>`;
      const k = rankOf(b, s);
      return `<tr><th scope="row">${E.SEG_LABEL[s]}<small>${EX_LABEL[s]}</small></th><td>${esc(ruleText(r))}</td><td>${inr(k.c.brok)}</td><td><b>${inr(k.c.total)}</b></td><td>${k.pos === 1 ? '<span class="best">Cheapest</span>' : ord(k.pos) + ' of ' + k.of + `<small>+${inr(k.gap)} vs <a href="${root}brokers/${groupOf(k.best.b).slug}/">${esc(k.best.b.name)}</a></small>`}</td></tr>`;
    }).join('\n            ');
    return `<section class="panel plan" aria-labelledby="plan-${esc(b.id)}">
        <h2 id="plan-${esc(b.id)}">${esc(g.plans.length > 1 ? b.plan + ' plan, segment by segment' : g.name + ' charges by segment')}</h2>
        <div class="table-scroll"><table class="ex-t">
          <thead><tr><th scope="col">Segment and example trade</th><th scope="col">Brokerage</th><th scope="col">Brokerage on the example</th><th scope="col">Total with taxes</th><th scope="col">Rank of ${BROKERS.length}</th></tr></thead>
          <tbody>
            ${segRows}
          </tbody>
        </table></div>
        <dl class="facts">
          <div><dt>DP charge per sell</dt><dd>${b.dp == null ? 'Not published on the plan page' : inr(b.dp) + ' including GST'}</dd></div>
          <div><dt>Demat AMC</dt><dd>${esc(b.amc)}</dd></div>
          <div><dt>Rate source</dt><dd>${srcLinks(b)}${b.src === 'agg' ? ' (comparison site; confirm before you open an account)' : ''}</dd></div>
        </dl>
        <h3>Watch out for</h3>
        <ul class="notes">${b.notes.map((n) => `<li>${esc(n)}</li>`).join('')}</ul>
      </section>`;
  }).join('\n      ');
  return head({ title, desc, canonical, root, jsonld }) + `<body data-root="${root}">
<div class="wrap page">
  ${topBar(root, true)}
  <nav class="crumbs" aria-label="Breadcrumb"><ol><li><a href="${root}">DalalScope</a></li><li><a href="${root}#rate-cards">Rate cards</a></li><li aria-current="page">${esc(g.name)}</li></ol></nav>
  <article class="bp">
    <header class="bp-head">
      <h1>${esc(g.name)} brokerage charges and calculator</h1>
      <p class="lead">${esc(lead)}</p>
      ${byline(root, `Updated <time datetime="${mod}">${fmtISODate(mod)}</time> · Rates checked ${RATES_DATE} against ${srcLinks(p0)}${p0.src === 'agg' ? ' (comparison site)' : ''}`)}
      <a class="cta" href="${root}#calculator">Check any NSE stock in the calculator</a>
    </header>
    ${miniCalc(g.plans, `${g.name} brokerage calculator`)}
    ${fitSection(g, root, rest)}
    <p class="sw-cta"><a href="${root}switch/#b=${encodeURIComponent(g.plans[0].id)}&amp;del=4x50000&amp;intra=10x100000&amp;opt=20x10000x1">With ${esc(g.name)}? See how much you’d save by switching →</a></p>
      ${planBlocks}
    ${otherChargesSection(g, root)}
    ${stockExample(g, groups.indexOf(g))}
    ${brokerHistory(g, root)}
    ${faqBlock(qa)}
    <section class="panel" aria-labelledby="cmp-h">
${vsWith.length ? `      <h2 id="cmp-h">${esc(g.name)} head to head</h2>
      <ul class="cmp-links">${vsWith.map((p) => `<li><a href="${root}compare/${p.slug}/">${esc(p.A.name)} vs ${esc(p.B.name)}</a></li>`).join('')}</ul>
      <h2 class="h-gap">Brokers priced closest to ${esc(g.name)}</h2>` : `      <h2 id="cmp-h">Brokers priced closest to ${esc(g.name)}</h2>`}
      <ul class="cmp-links">${others.map((o) => `<li><a href="${root}brokers/${o.slug}/">${esc(o.name)}</a></li>`).join('')}<li><a href="${root}#rate-cards">All ${BROKERS.length} plans</a></li></ul>
      <h2 class="h-gap">Cheapest broker by segment</h2>
      <ul class="cmp-links">${CHEAP.map((c) => `<li><a href="${root}${cheapUrl(c)}">${esc(cap(c.name))}</a></li>`).join('')}</ul>
    </section>
  </article>
  <footer><p>Rates come from each broker’s published charges page and change often; your contract note is the final word. DalalScope compares published prices; it is not investment advice.</p><ul class="foot-site">${siteLinks(root)}<li><a href="${root}">Brokerage calculator</a></li></ul></footer>
</div>
${THEME_JS}
${calcScripts(root)}
</body>
</html>
`;
}

function notFound() {
  const root = SITE_URL.replace(/^https?:\/\/[^/]+/, '') || '/';
  return head({ title: 'Page not found | ' + BRAND, desc: 'This page does not exist. Go back to the DalalScope brokerage calculator.', canonical: SITE_URL, root, jsonld: [] }).replace('index, follow', 'noindex') + `<body>
<div class="wrap page">
  ${topBar(root, true)}
  <section class="lost panel"><h1>Nothing at this address</h1><p>The page may have moved. The calculator and every broker’s rate card start from the home page.</p><a class="cta" href="${root}">Go to the brokerage calculator</a></section>
</div>
${THEME_JS}
</body>
</html>
`;
}

/* ---------- trust pages ---------- */
function shell({ title, desc, canonical, root, jsonld, crumbs, body }) {
  return head({ title, desc, canonical, root, jsonld }) + `<body data-root="${root}">
<div class="wrap page">
  ${topBar(root, true)}
  <nav class="crumbs" aria-label="Breadcrumb"><ol><li><a href="${root}">DalalScope</a></li><li aria-current="page">${esc(crumbs)}</li></ol></nav>
  <article class="bp doc">
${body}
  </article>
  <footer><p>DalalScope compares published prices; it is not investment advice. Your broker’s contract note is the final word on what you paid.</p><ul class="foot-site">${siteLinks(root)}<li><a href="${root}">Brokerage calculator</a></li></ul></footer>
</div>
${THEME_JS}
</body>
</html>
`;
}
const crumbLD = (name, url) => ({ '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [{ '@type': 'ListItem', position: 1, name: BRAND, item: SITE_URL }, { '@type': 'ListItem', position: 2, name, item: url }] });

function aboutPage() {
  const root = '../';
  const url = SITE_URL + 'about/';
  const who = CONFIG.owner ? `DalalScope is built and maintained by ${esc(CONFIG.owner)}${CONFIG.ownerNote ? ', ' + esc(CONFIG.ownerNote) : ''}.` : 'DalalScope is an independent project run from Bengaluru.';
  const contact = CONFIG.contactEmail ? `email <a href="${esc(REPORT_URL)}">${esc(CONFIG.contactEmail)}</a> with the broker, the charge and a link to the broker’s page` : REPORT_URL ? `<a href="${REPORT_URL}" target="_blank" rel="noopener">report it on GitHub</a>` : '';
  const body = `    <header class="bp-head">
      <h1>About DalalScope</h1>
      <p class="lead">DalalScope answers one question for Indian traders: what will this exact trade cost me at each broker? Pick any NSE stock and a quantity, and it works out every plan’s commission, taxes and fees, cheapest first.</p>
    </header>
    <section class="panel prose" aria-labelledby="ab-ind"><h2 id="ab-ind">Independent and free</h2>
      <p>DalalScope is not owned by, paid by or affiliated with any broker, exchange or regulator. There are no referral links, paid placements or ads, and brokers are ranked by cost alone.</p>
      <p>There are no accounts either. The calculators run on your device, and nothing you type or add to them is sent to DalalScope. <a href="${root}privacy/">How DalalScope handles privacy</a>.</p>
      <p>${who} The code and every data file are public${REPO_URL ? ` on <a href="${REPO_URL}" target="_blank" rel="noopener">GitHub</a>` : ''}, so anyone can check how a number was worked out.</p></section>
    <section class="panel prose" aria-labelledby="ab-why"><h2 id="ab-why">Why this exists</h2>
      <p>India has added crores of first-time investors in the last few years. Most of us start the same way: download an app, see “zero brokerage” in the ad, and tap buy. Then the contract note arrives, and the “free” trade has STT, exchange charges, stamp duty, GST and a DP charge on it. None of that is hidden exactly, but it is spread across rate cards, circulars and fine print that a new investor has no reason to have read.</p>
      <p>I built DalalScope so that nobody new to the market gets fooled by a headline price. Put in the exact trade you are about to make and see the full cost at every broker plan, before you place it, with every number traceable to the broker’s own published page or the official tax rate. Awareness is the whole point of this site; there is nothing to sign up for and nothing being sold.</p></section>
    <section class="panel prose" aria-labelledby="ab-data"><h2 id="ab-data">Where the numbers come from</h2>
      <ul>
        <li><b>Stock prices:</b> NSE’s official end-of-day bhavcopy, refreshed after every trading day. Latest: ${PRICES_DATE}.</li>
        <li><b>F&amp;O and currency contracts:</b> lot sizes and closing prices from NSE’s end-of-day derivatives files, with SENSEX and BANKEX from BSE’s.</li>
        <li><b>Commodity contracts:</b> MCX metals and energy, with lot sizes and previous closes from the public symbol list FYERS publishes, because MCX has no plain download. FYERS gets nothing for this and is ranked like every other broker.</li>
        <li><b>Broker rates:</b> each broker’s published charges page, re-checked every day. ${BROKERS.length} plans from ${groups.length} brokers, last checked ${RATES_DATE}.</li>
        <li><b>Taxes and exchange fees:</b> current STT, stamp duty, exchange transaction charges, SEBI fees and GST. <a href="${root}how-we-calculate/">See every rate and formula</a>.</li>
        <li><b>Broker news:</b> checked every hour; each headline is summarised in plain language and links to the original report.</li>
      </ul></section>
    <section class="panel prose" aria-labelledby="ab-fix"><h2 id="ab-fix">Corrections</h2>
      <p>Brokers change their rate cards often. If a rate here doesn’t match a broker’s official page${contact ? `, ${contact}` : ''}. Corrections go live as soon as they are checked against the broker’s own page, and every rate change is listed on <a href="${root}how-we-calculate/#changes">How we calculate</a>.</p></section>
    <section class="panel prose" aria-labelledby="ab-nfa"><h2 id="ab-nfa">Not investment advice</h2>
      <p>DalalScope compares published prices to help you understand costs. It does not recommend brokers, stocks or trades. Some plans are only for new accounts or need a paid subscription; check the broker’s terms before you open an account.</p></section>`;
  return shell({ title: 'About DalalScope: Independent Broker Cost Comparison', desc: 'Who runs DalalScope, where its stock prices and broker rates come from, how often they are checked, and how to report a wrong rate.', canonical: url, root, crumbs: 'About', jsonld: [ORG_LD].concat(PERSON_LD ? [PERSON_LD] : []).concat([{ '@context': 'https://schema.org', '@type': 'AboutPage', name: 'About DalalScope', url, about: { '@id': SITE_URL + '#org' } }, crumbLD('About', url)]), body });
}

function privacyPage() {
  const root = '../';
  const url = SITE_URL + 'privacy/';
  const UPDATED = '2026-12-14';
  const mail = CONFIG.contactEmail ? `<a href="mailto:${esc(CONFIG.contactEmail)}">${esc(CONFIG.contactEmail)}</a>` : 'the contact address in the footer';
  const ico = {
    user: '<path d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-7 8a7 7 0 0 1 14 0" /><path d="M3 3l18 18" />',
    device: '<rect x="6" y="2.5" width="12" height="19" rx="2" /><path d="M9.5 12v-1.5a2.5 2.5 0 0 1 5 0V12" /><rect x="9" y="12" width="6" height="4.5" />',
    tag: '<path d="M3 12V4h8l10 10-7 7z" /><circle cx="7.5" cy="8.5" r="1.4" /><path d="M3 21 21 3" />',
    count: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />'
  };
  const svg = (k) => `<svg viewBox="0 0 24 24" aria-hidden="true">${ico[k]}</svg>`;
  const promises = [
    ['user', 'No account. Ever.', 'You never give us your name, email, phone number, PAN or broker login. There is nothing to sign up for.'],
    ['device', 'Your trades stay on your device.', 'The calculators and the tradebook check run in your browser. What you type and the files you add are never sent to us.'],
    ['tag', 'Nothing to sell.', 'No ads, no referral links, no data deals. We don’t sell or share data with brokers, advertisers or anyone else.'],
    ['count', 'We count visits. That’s all.', 'A cookie-free counter shows us which pages help people. Google Analytics runs only if you allow it. Neither sees your trades, your files or your name.']
  ];
  const services = [
    ['Google Analytics, only if you allow it', 'Nothing at all unless you choose “Allow analytics” in the cookie banner. If you do: the pages you view, how you arrived (for example from a search engine), your device and browser type, rough location (city or region) and time on page. It then sets first-party cookies to tell a new visit from a returning one. Google says Analytics doesn’t log or store IP addresses.', 'To learn which pages are useful', 'https://policies.google.com/privacy'],
    ['Cloudflare Web Analytics', 'Page views and how fast pages load. It uses no cookies, and Cloudflare says it doesn’t fingerprint visitors.', 'To keep the site fast', 'https://www.cloudflare.com/privacypolicy/'],
    ['GitHub Pages, our host', 'GitHub keeps server logs, including visitor IP addresses, for security.', 'To serve the site and keep it safe', 'https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement'],
    ['Email, only if you write to us', 'Your email address and your message.', 'To reply to you. Nothing else.', '']
  ];
  const body = `    <header class="bp-head pv-hero">
      <h1>Your trades are yours.<br>We keep it that way.</h1>
      <p class="lead">DalalScope is built to know as little about you as possible. No accounts. No ads. No selling data. The calculators run on your device, and what you put into them stays there.</p>
      <p class="checked">Privacy at DalalScope · Last updated ${fmtISODate(UPDATED)}</p>
    </header>
    <ul class="pv-grid" aria-label="Our privacy promises">
      ${promises.map(([k, h, t]) => `<li class="panel pv-c">${svg(k)}<h2>${h}</h2><p>${t}</p></li>`).join('\n      ')}
    </ul>
    <section class="panel prose pv-sec" aria-labelledby="pv-tb"><h2 id="pv-tb">Your tradebook never leaves your device</h2>
      <p>The <a href="${root}switch/">switch calculator</a> can price a year of your real trades. Here is exactly what happens when you add your tradebook.</p>
      <ol class="pv-steps">
        <li><b>You pick a file.</b> Your browser opens it on your device, the same way it shows a photo you choose to attach.</li>
        <li><b>The maths happens right there.</b> DalalScope’s code, already loaded in the page, reads the trades and prices them at every plan inside your browser.</li>
        <li><b>Nothing goes out.</b> There is no hidden upload. DalalScope is a set of plain web pages on GitHub Pages, with no server of ours that could receive a file.</li>
        <li><b>Close the tab, and it’s gone.</b> The file isn’t saved anywhere, not even in your browser.</li>
      </ol>
      <p class="pv-proof"><b>Check it yourself.</b> Open the switch calculator, let it load, then turn off your internet and add your file. It still works, because nothing needs to leave your device.${REPO_URL ? ` The site’s code is also <a href="${REPO_URL}" target="_blank" rel="noopener">public on GitHub</a>, so anyone can read exactly what it does.` : ''}</p>
      <p>One thing to know: if you share a result from the switch calculator, the estimate in it (your broker and average trade sizes, never your trades) is written into the link itself. Anyone who opens the link can see it, so share it like anything else you post.</p>
    </section>
    <section class="panel prose pv-sec" aria-labelledby="pv-do"><h2 id="pv-do">What we do collect</h2>
      <p>Like most websites, DalalScope relies on a few outside services. This is everything they receive when you visit.</p>
      <div class="table-scroll"><table class="ex-t pv-t"><thead><tr><th scope="col">Service</th><th scope="col">What it receives</th><th scope="col">Why</th></tr></thead><tbody>
        ${services.map(([s, w, y, l]) => `<tr><th scope="row">${l ? `<a href="${l}" target="_blank" rel="noopener">${s}</a>` : s}</th><td data-l="What it receives">${w}</td><td data-l="Why">${y}</td></tr>`).join('\n        ')}
      </tbody></table></div>
      <p>None of these services ever receives your tradebook, your trades or the numbers you type into the calculators.</p>
    </section>
    <section class="panel prose pv-sec" aria-labelledby="pv-local"><h2 id="pv-local">What stays in your browser</h2>
      <p>To save you retyping, a few choices are remembered in your browser’s own storage. They stay on your device and never reach us.</p>
      <ul>
        <li>Light or dark theme.</li>
        <li>The stock, quantity and trade type you last used on the home page calculator.</li>
        <li>The segments and trade sizes you picked to compare.</li>
        <li>Whether you’ve seen the quick tour or closed the announcement bar.</li>
        <li>Your cookie choice, so we don’t ask again on every page.</li>${SEASON ? '\n        <li>Whether you switched off the Christmas snow.</li>' : ''}
      </ul>
      <p>Clearing this site’s data in your browser removes all of them.</p>
    </section>
    <section class="panel prose pv-sec" aria-labelledby="pv-never"><h2 id="pv-never">What we never collect</h2>
      <ul class="pv-never">
        <li>Your tradebook, or any trade in it</li>
        <li>The numbers you type into the calculators</li>
        <li>Your name, phone number, PAN, Aadhaar, bank details or broker login</li>
        <li>Anything to sell to brokers, advertisers or data companies</li>
      </ul>
    </section>
    <section class="panel prose pv-sec" aria-labelledby="pv-choice"><h2 id="pv-choice">Your choices</h2>
      <p>Google Analytics, and its cookies, run only if you choose “Allow analytics” in the cookie banner. Until you do, nothing is sent to Google Analytics. Change your mind any time with Cookie settings at the bottom of every page; saying no switches it off and deletes its cookies.</p>
      ${CONSENT ? '<p><button type="button" class="sw-btn" data-ck-open>Change cookie settings</button></p>' : ''}
      <p>Everything on DalalScope works the same whatever you choose, and with cookies blocked, tracking protection on or an ad blocker running. To switch off Google Analytics on every site you visit, Google offers an <a href="https://tools.google.com/dlpage/gaoptout" target="_blank" rel="noopener">opt-out browser add-on</a>.</p>
    </section>
    <section class="panel prose pv-sec" aria-labelledby="pv-q"><h2 id="pv-q">Questions and changes</h2>
      <p>Write to ${mail} with any question about privacy. If this page changes, the date at the top changes too${REPO_URL ? `, and every earlier version stays public in the site’s <a href="${REPO_URL}/commits/main" target="_blank" rel="noopener">history on GitHub</a>` : ''}.</p>
    </section>`;
  return shell({ title: 'Privacy: Your Trades Stay on Your Device | DalalScope', desc: 'DalalScope runs its calculators on your device: no accounts, no ads, no selling data, and your tradebook is never uploaded. Here is everything the site collects.', canonical: url, root, crumbs: 'Privacy', jsonld: [ORG_LD, { '@context': 'https://schema.org', '@type': 'WebPage', name: 'Privacy at DalalScope', url, dateModified: UPDATED, about: { '@id': SITE_URL + '#org' } }, crumbLD('Privacy', url)], body });
}

function methodPage() {
  const root = '../';
  const url = SITE_URL + 'how-we-calculate/';
  const pc = (p) => p ? (+(p * 100).toFixed(5)).toString() + '%' : '—';
  const statRows = E.SEGS.map((s) => { const t = E.STAT[s]; return `<tr><th scope="row">${E.SEG_LABEL[s]}</th><td>${t.sttB ? pc(t.sttB) + ' buy, ' : ''}${t.sttS ? pc(t.sttS) + ' sell' : 'None'}</td><td>${pc(t.txn)}</td><td>${pc(t.stampB)}</td></tr>`; }).join('\n          ');
  const hd = E.parseStocks(fullStocks ? fullStocks.data : '').find((x) => x.s === 'HDFCBANK');
  let example = '';
  if (hd) {
    const qty = 250, v = hd.p * qty;
    const rows = BROKERS.map((b) => ({ b, c: E.compute(b, 'del', v, v, 1, 1) })).sort((a, z) => a.c.total - z.c.total);
    const pick = [rows[0], rows.find((r) => r.b.id === 'zerodha'), rows[rows.length - 1]].filter((r, i, a) => r && a.indexOf(r) === i);
    const line = (label, f) => `<tr><th scope="row">${label}</th>${pick.map((r) => `<td>${inr(f(r.c))}</td>`).join('')}</tr>`;
    example = `<section class="panel prose" aria-labelledby="m-ex"><h2 id="m-ex">Worked example</h2>
      <p>Buying and then selling ${qty} HDFCBANK shares for delivery at the ${PRICES_DATE} close of ${inr(hd.p)}: ${inr(v, 0)} each way.</p>
      <div class="table-scroll"><table class="ex-t"><thead><tr><th scope="col">Line item</th>${pick.map((r) => `<th scope="col">${esc(fullName(r.b))}</th>`).join('')}</tr></thead><tbody>
          ${line('Commission (both orders)', (c) => c.brok)}
          ${line('GST on commission (18%)', (c) => c.gstBrok)}
          ${line('DP charge on the sell', (c) => c.dp)}
          ${line('STT (0.1% each side)', (c) => c.stt)}
          ${line('Exchange and SEBI fees', (c) => c.txn)}
          ${line('GST on exchange and SEBI fees', (c) => c.gstOther)}
          ${line('Stamp duty (buy side)', (c) => c.stamp)}
          <tr class="tot-row"><th scope="row">Total you pay</th>${pick.map((r) => `<td><b>${inr(r.c.total)}</b></td>`).join('')}</tr>
      </tbody></table></div></section>`;
  }
  const log = (changeLog.items || []).slice(0, 30).map((it) => `<li><time datetime="${esc(it.at)}">${fmtISODate(istDate(it.at))}</time><ul>${it.changes.map((c) => `<li>${esc(c)}</li>`).join('')}</ul></li>`).join('\n        ');
  const body = `    <header class="bp-head">
      <h1>How DalalScope calculates your costs</h1>
      <p class="lead">Every total on DalalScope is the broker’s commission plus the government and exchange charges that apply to that trade. Here is exactly what goes in, at today’s rates.</p>
      <p class="checked">Broker rates last checked ${RATES_DATE}. Stock prices are NSE closing prices for ${PRICES_DATE}.</p>
    </header>
    <section class="panel prose" aria-labelledby="m-f"><h2 id="m-f">The formula</h2>
      <p class="formula">Total = commission + 18% GST on commission + STT + exchange transaction charges + SEBI fee + 18% GST on exchange and SEBI fees + stamp duty + DP charge on delivery sells</p>
      <ul>
        <li>One buy order and one sell order are assumed unless you pick only one side.</li>
        <li>Trade value is quantity × the latest NSE closing price. F&amp;O comparisons use one lot at the size you set; option charges apply to the premium.</li>
        <li>Brokerage on cash-market trades is capped at 2.5% of the trade value, the SEBI maximum.</li>
      </ul></section>
    <section class="panel prose" aria-labelledby="m-b"><h2 id="m-b">How brokerage is charged</h2>
      <ul>
        <li><b>Flat per order:</b> the same fee whatever the trade size, for example ₹20 per order.</li>
        <li><b>Lower of a flat fee or a percentage:</b> for example ₹20 or 0.03%, whichever is lower, so small trades cost less than ₹20.</li>
        <li><b>Percentage of trade value:</b> for example 0.25% on delivery, common at full-service brokers.</li>
        <li><b>Per lot:</b> some brokers charge options by the lot, so five lots in one order cost five times as much.</li>
        <li><b>Zero:</b> some plans charge nothing on delivery, or on every segment.</li>
      </ul></section>
    <section class="panel prose" aria-labelledby="m-s"><h2 id="m-s">Government and exchange charges</h2>
      <p>These are the same at every broker. SEBI’s fee is ₹10 per crore of turnover, and GST is 18% of brokerage, exchange charges and the SEBI fee.</p>
      <div class="table-scroll"><table class="ex-t"><thead><tr><th scope="col">Segment</th><th scope="col">STT / CTT</th><th scope="col">Exchange transaction charge</th><th scope="col">Stamp duty (buy)</th></tr></thead><tbody>
          ${statRows}
      </tbody></table></div></section>
    ${example}
    <section class="panel prose" aria-labelledby="m-out"><h2 id="m-out">What is left out</h2>
      <ul>
        <li>Separate clearing fees some brokers add on F&amp;O, and STT on exercised options.</li>
        <li>Fees for call &amp; trade, auto square-off, pledging, margin funding interest and physical settlement. They are listed under each broker’s “Watch out for”.</li>
        <li>Account opening fees and demat AMC, which are shown beside each broker but not added to a single trade.</li>
        <li>Higher BSE transaction charges on some BSE-only stocks; every stock is priced at NSE rates.</li>
      </ul></section>
    <section class="panel prose" aria-labelledby="m-up"><h2 id="m-up">How the data stays current</h2>
      <ul>
        <li>Closing prices for every NSE-listed stock are loaded from NSE’s bhavcopy after each trading day.</li>
        <li>F&amp;O, currency and MCX contracts, their lot sizes and closing prices are refreshed the same way. An option that did not trade that day uses the exchange’s settlement price.</li>
        <li>Every broker plan is re-checked daily against the broker’s official charges page, and a rate only changes when that page states a different number.</li>
        <li>Plans marked “rates from comparison sites” are the exception: their own pages don’t publish full rates.</li>
      </ul></section>
    <section class="panel prose" id="changes" aria-labelledby="m-log"><h2 id="m-log">Rate changes</h2>
      <ol class="changes">
        ${log}
      </ol></section>`;
  return shell({ title: 'How We Calculate Brokerage, STT and GST | DalalScope', desc: 'The exact formula and rates DalalScope uses: brokerage, STT, stamp duty, exchange and SEBI fees, GST and DP charges, with a worked example and a rate change log.', canonical: url, root, crumbs: 'How we calculate', jsonld: [{ '@context': 'https://schema.org', '@type': 'WebPage', name: 'How DalalScope calculates your costs', url, dateModified: status.ratesUpdatedAt || status.ratesCheckedAt, publisher: { '@id': SITE_URL + '#org' } },
  { '@context': 'https://schema.org', '@type': 'Dataset', name: 'Indian stock broker rate cards', description: 'Brokerage rules, DP charges and demat AMC for ' + BROKERS.length + ' Indian broker plans, checked daily against each broker\u2019s published charges page, with a public change log.', url, license: REPO_URL ? REPO_URL + '/blob/main/LICENSE' : undefined, isAccessibleForFree: true, creator: { '@id': SITE_URL + '#org' }, dateModified: status.ratesUpdatedAt || status.ratesCheckedAt, distribution: [{ '@type': 'DataDownload', encodingFormat: 'application/json', contentUrl: SITE_URL + 'data/brokers.json' }, { '@type': 'DataDownload', encodingFormat: 'application/json', contentUrl: SITE_URL + 'data/changes.json' }] },
  crumbLD('How we calculate', url)], body });
}

/* ---------- guides: cheapest broker by segment, head-to-head comparisons, mini calculator ---------- */
const MC = require(path.join(SRC, 'mini.js'));
const engineAsset = engineSrc.replace('"__STOCKS__"', '""');
const miniSrc = read(path.join(SRC, 'mini.js'));
const ENG_V = hash(engineAsset), MINI_V = hash(miniSrc);
const MONTH_YEAR = new Date().toLocaleDateString('en-IN', { month: 'long', year: 'numeric', timeZone: 'Asia/Kolkata' });
const amt = (v) => v >= 1e7 ? '₹' + +(v / 1e7).toFixed(2) + ' crore' : v >= 1e5 ? '₹' + +(v / 1e5).toFixed(2) + ' lakh' : '₹' + v.toLocaleString('en-IN');
const PREM = MC.PREM;
const SEG_WORD = { del: 'delivery', intra: 'intraday', fut: 'futures', opt: 'options', cfut: 'currency futures', copt: 'currency options', mfut: 'commodity futures', mopt: 'commodity options' };
const TRADE_PHRASE = { del: 'a ₹1 lakh delivery buy and sell', intra: 'a ₹1 lakh intraday buy and sell', fut: 'a ₹10 lakh futures contract bought and sold', opt: 'an options trade with ₹10,000 premium, bought and sold', cfut: 'a ₹85,000 currency futures contract bought and sold', copt: 'currency options with ₹1,000 premium, bought and sold', mfut: 'a ₹6 lakh commodity futures contract bought and sold', mopt: 'commodity options with ₹10,000 premium, bought and sold' };
const SHORT_EX = { del: '₹1 lakh buy + sell', intra: '₹1 lakh buy + sell', fut: '₹10 lakh contract', opt: '₹10,000 premium, buy + sell', cfut: '₹85,000 contract, buy + sell', copt: '₹1,000 premium', mfut: '₹6 lakh contract, buy + sell', mopt: '₹10,000 premium' };
/* trade sizes used to show whether the cheapest plan changes as a trade gets bigger */
const SIZES = {
  del: [{ v: 10000 }, { v: 100000 }, { v: 500000 }, { v: 2500000 }],
  intra: [{ v: 25000 }, { v: 100000 }, { v: 500000 }, { v: 2500000 }],
  fut: [{ v: 500000 }, { v: 1000000 }, { v: 2500000 }, { v: 5000000 }],
  opt: [{ v: 5000, lots: 1 }, { v: 10000, lots: 1 }, { v: 25000, lots: 5 }, { v: 100000, lots: 20 }],
  cfut: [{ v: 85000, lots: 1 }, { v: 850000, lots: 10 }, { v: 4250000, lots: 50 }],
  copt: [{ v: 1000, lots: 2 }, { v: 5000, lots: 10 }, { v: 25000, lots: 50 }],
  mfut: [{ v: 100000 }, { v: 600000 }, { v: 2500000 }],
  mopt: [{ v: 10000, lots: 1 }, { v: 50000, lots: 5 }, { v: 200000, lots: 20 }],
};
const sizeLabel = (s, z) => amt(z.v) + (PREM[s] ? ' premium' : s === 'del' || s === 'intra' ? '' : ' contract') + (z.lots && (PREM[s] || s === 'cfut') ? ', ' + z.lots + ' lot' + (z.lots > 1 ? 's' : '') : '');
const REF_SIZE = (s) => ({ v: E.REF[s], lots: 1 });
const lotsTxt = (s, z) => z.lots && (PREM[s] || s === 'cfut') ? ', ' + z.lots + ' lot' + (z.lots > 1 ? 's' : '') : '';
const sizePhrase = (s, z) => PREM[s] ? amt(z.v) + ' premium' + lotsTxt(s, z) : 'a ' + amt(z.v) + (s === 'del' || s === 'intra' ? ' trade' : ' contract') + lotsTxt(s, z);
const article = (w) => /^[aeiou]/i.test(w) ? 'an' : 'a';
function ranked(s, z) {
  return BROKERS.map((b) => ({ b, c: E.compute(b, s, z.v, z.v, 1, z.lots || 1) })).filter((r) => r.c).sort((a, q) => a.c.total - q.c.total || (a.b.name < q.b.name ? -1 : 1));
}
const tied = (rows) => rows.filter((r) => r.c.total < rows[0].c.total + 0.005);
const lastGroup = (rows) => rows.filter((r) => r.c.total > rows[rows.length - 1].c.total - 0.005);
const nextGroup = (rows) => { const n = rows.find((r) => r.c.total >= rows[0].c.total + 0.005); return n ? rows.filter((r) => Math.abs(r.c.total - n.c.total) < 0.005) : []; };
const namesOf = (rows, max) => { max = max || 4; const n = rows.map((r) => fullName(r.b)); return n.length > max ? n.slice(0, max).join(', ') + ' and ' + (n.length - max) + ' more' : joinNames(n); };
const isAre = (rows) => rows.length > 1 ? 'are' : 'is';
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const planCell = (b, root) => `<a href="${root}brokers/${groupOf(b).slug}/">${esc(b.name)}</a>${b.plan !== 'Standard' ? `<small>${esc(b.plan)}</small>` : ''}`;
const posOf = (rows, r) => rows.filter((x) => x.c.total < r.c.total - 0.005).length + 1;
const calcScripts = (root) => `<script src="${root}assets/engine.js?v=${ENG_V}" defer></script>\n<script src="${root}assets/mini.js?v=${MINI_V}" defer></script>`;

function miniCalc(plans, title) {
  const segs = E.SEGS.filter((s) => plans.some((p) => p.r[s]));
  const s0 = segs[0];
  const data = { plans: plans.map((p) => ({ id: p.id, name: p.name, plan: p.plan, r: p.r, dp: p.dp })), ref: E.REF };
  return `<section class="panel mc" aria-labelledby="mc-h">
      <h2 id="mc-h">${esc(title)}</h2>
      <p class="sub">Enter your own trade size. Totals include brokerage, 18% GST, STT, exchange and SEBI fees, stamp duty and, on delivery sells, the DP charge.</p>
      <form class="mc-f" id="mc">
        <label>Segment<select name="seg">${segs.map((s) => `<option value="${s}">${E.SEG_LABEL[s]}</option>`).join('')}</select></label>
        <label><span id="mc-vl">${PREM[s0] ? 'Total premium (₹)' : 'Trade value (₹)'}</span><input name="v" type="number" inputmode="decimal" min="0" step="any" value="${E.REF[s0]}"></label>
        <label id="mc-lw"${MC.LOTSEG[s0] ? '' : ' hidden'}>Lots<input name="lots" type="number" inputmode="numeric" min="1" step="1" value="1"></label>
        <label>Orders<select name="side"><option value="both">Buy and sell</option><option value="buy">Buy only</option><option value="sell">Sell only</option></select></label>
      </form>
      <div id="mc-out" aria-live="polite">${MC.render(E.compute, data.plans, s0, E.REF[s0], E.REF[s0], 1)}</div>
      <script type="application/json" id="mc-data">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>
    </section>`;
}

function guidePage({ title, desc, canonical, root, jsonld, crumbs, body, calc, noindex, scripts }) {
  const trail = crumbs.map(([n, href]) => href ? `<li><a href="${href}">${esc(n)}</a></li>` : `<li aria-current="page">${esc(n)}</li>`).join('');
  return head({ title, desc, canonical, root, jsonld, noindex }) + `<body data-root="${root}">
<div class="wrap page">
  ${topBar(root, true)}
  <nav class="crumbs" aria-label="Breadcrumb"><ol><li><a href="${root}">DalalScope</a></li>${trail}</ol></nav>
  <article class="bp guide">
${body}
  </article>
  <footer><p>Rates come from each broker’s published charges page and change often; your contract note is the final word. DalalScope compares published prices; it is not investment advice.</p><ul class="foot-site">${siteLinks(root)}<li><a href="${root}">Brokerage calculator</a></li></ul></footer>
</div>
${THEME_JS}
${calc ? calcScripts(root) : ''}${scripts || ''}
</body>
</html>
`;
}
const crumbsLD = (items) => ({ '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [[BRAND, SITE_URL]].concat(items).map(([name, item], i) => ({ '@type': 'ListItem', position: i + 1, name, item })) });
const faqLD = (qa) => ({ '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: qa.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) });
const faqBlock = (qa) => `<section class="faq" aria-labelledby="gq-h"><div class="sec-head"><h2 id="gq-h">Common questions</h2></div><div class="faq-list">
${qa.map(([q, a]) => `      <details class="panel"><summary><h3>${esc(q)}</h3></summary><p>${esc(a)}</p></details>`).join('\n')}
    </div></section>`;

/* --- a year of trading: three typical activity levels, costed at every plan.
   Trading costs only (brokerage, STT, GST, exchange and SEBI fees, stamp duty, DP on delivery sells); AMC is shown separately as published. --- */
/* label: plural, for "cheaper for …"; who: one person, for sentences; short: the table caption */
const ACTIVITY = [
  { id: 'inv', name: 'Investor', label: 'buy-and-hold investors', who: 'an investor who buys and later sells ₹50,000 of shares four times a month', short: '4 delivery round trips of ₹50,000 a month', s: 'del', v: 50000, n: 4 },
  { id: 'swing', name: 'Swing trader', label: 'swing traders', who: 'a swing trader doing 10 delivery round trips of ₹2 lakh a month', short: '10 delivery round trips of ₹2 lakh a month', s: 'del', v: 200000, n: 10 },
  { id: 'dayS', name: 'Small intraday trader', label: 'intraday traders with small orders', who: 'an intraday trader doing 40 round trips of ₹25,000 a month', short: '40 intraday round trips of ₹25,000 a month', s: 'intra', v: 25000, n: 40 },
  { id: 'day', name: 'Intraday trader', label: 'intraday traders with ₹1 lakh orders', who: 'an intraday trader doing 20 round trips of ₹1 lakh a month', short: '20 intraday round trips of ₹1 lakh a month', s: 'intra', v: 100000, n: 20 },
  { id: 'opt', name: 'Options buyer', label: 'single-lot options traders', who: 'an options trader buying and selling ₹10,000 of premium, one lot, 40 times a month', short: '40 options round trips of ₹10,000 premium, 1 lot', s: 'opt', v: 10000, n: 40, lots: 1 },
  { id: 'optM', name: 'Multi-lot options trader', label: 'multi-lot options traders', who: 'an options trader doing 20 round trips a month of ₹1 lakh premium across 10 lots', short: '20 options round trips of ₹1 lakh premium, 10 lots', s: 'opt', v: 100000, n: 20, lots: 10 },
  { id: 'fut', name: 'Futures trader', label: 'futures traders', who: 'a futures trader doing 10 round trips a month on a ₹15 lakh contract', short: '10 futures round trips of ₹15 lakh a month', s: 'fut', v: 1500000, n: 10 },
];
const yearCost = (b, pr) => { const c = E.compute(b, pr.s, pr.v, pr.v, 1, pr.lots || 1); return c ? c.total * pr.n * 12 : null; };
const YEAR_ROWS = {};
ACTIVITY.forEach((pr) => { YEAR_ROWS[pr.id] = BROKERS.map((b) => ({ b, y: yearCost(b, pr) })).filter((r) => r.y != null).sort((a, z) => a.y - z.y); });
const yearRankOf = (b, pr) => {
  const rows = YEAR_ROWS[pr.id], r = rows.find((x) => x.b === b);
  if (!r) return null;
  return { y: r.y, pos: rows.filter((x) => x.y < r.y - 0.5).length + 1, of: rows.length, best: rows.filter((x) => x.y < rows[0].y + 0.5), gap: r.y - rows[0].y };
};
const inr0 = (n) => inr(Math.round(n), 0);
const niceAmt = (v) => amt(v < 1e5 ? Math.round(v / 1000) * 1000 : v < 1e6 ? Math.round(v / 10000) * 10000 : Math.round(v / 1e5) * 1e5);
const YEAR_NOTE = 'Trading costs only: brokerage, STT, GST, exchange and SEBI fees, stamp duty and the DP charge on delivery sells, for twelve months of the activity shown.';

/* ---------- plain-English copy worked out from each rate card ----------
   Every sentence below is chosen by the numbers: which segments a plan groups together, where it ranks,
   which trading patterns it suits. Two plans with different rate cards get different pages. */
const listAnd = (a) => a.length <= 2 ? a.join(' and ') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1];
/* list items that contain "and" themselves read better with a comma before the last one */
const listGroups = (a) => a.length <= 1 ? a.join('') : a.some((x) => / and /.test(x)) ? a.slice(0, -1).join(', ') + ', and ' + a[a.length - 1] : listAnd(a);
/* "currency and commodity futures", "currency futures and commodity options", "currency and commodity derivatives" */
function segGroupLabel(segs) {
  const w = segs.map((s) => SEG_WORD[s]);
  if (segs.length === 4 && segs.every((s) => DERIV.includes(s))) return 'currency and commodity derivatives';
  const tails = Array.from(new Set(w.map((x) => x.split(' ').pop())));
  if (w.length > 1 && tails.length === 1 && w.every((x) => x.includes(' '))) return listAnd(w.map((x) => x.split(' ').slice(0, -1).join(' '))) + ' ' + tails[0];
  return listAnd(w);
}
const clip = (s, n) => s.length <= n ? s : s.slice(0, s.lastIndexOf(' ', n - 1)).replace(/[,;:(]$/, '') + '…';
const ruleProse = (r) => !r ? null : r.t === 'z' ? 'nothing'
  : r.t === 'f' || (r.t === 'l' && r.p >= 0.025) ? `a flat ₹${r.a} an order`
  : r.t === 'l' ? `₹${r.a} or ${pct(r.p)} (whichever is lower${r.mn ? ', minimum ₹5' : ''})`
  : r.t === 'p' ? `${pct(r.p)} of the trade value${r.min ? ` (minimum ₹${r.min} an order)` : ''}`
  : `₹${r.a} per lot${r.p ? ` (or ${pct(r.p)} of the premium if higher)` : ''}`;
const EQ = ['del', 'intra', 'fut', 'opt'], DERIV = ['cfut', 'copt', 'mfut', 'mopt'];
const offers = (b, s) => !!b.r[s];
const unpub = (b, s) => !b.r[s] && (b.unl || []).includes(s);
const zeroDel = BROKERS.filter((x) => x.r.del && x.r.del.t === 'z').length;
/* other single-plan brokers with an identical stock and F&O rate card and DP charge */
const twinsOf = (g) => g.plans.length !== 1 ? [] : groups.filter((x) => x !== g && x.plans.length === 1 && x.plans[0].dp === g.plans[0].dp && EQ.every((s) => ruleProse(x.plans[0].r[s]) === ruleProse(g.plans[0].r[s])));
const amcRupees = (s) => { if (/^₹0\b/.test(s || '')) return 0; const m = /₹\s?(\d[\d,]*)/.exec(s || ''); return m ? +m[1].replace(/,/g, '') : null; };

/* the rate card in one sentence, grouping segments that share a rule */
function cardSentence(b, name) {
  if (E.SEGS.every((s) => b.r[s] && b.r[s].t === 'z')) return `${name} charges no brokerage at all, in any segment.`;
  const grp = [];
  EQ.forEach((s) => { const p = ruleProse(b.r[s]); if (!p) return; let x = grp.find((y) => y.p === p); if (!x) grp.push(x = { p, segs: [] }); x.segs.push(s); });
  let t;
  if (grp.length === 1 && grp[0].segs.length === EQ.length) t = grp[0].p === 'nothing' ? `${name} charges no brokerage on delivery, intraday, futures or options` : `${name} charges ${grp[0].p} on every stock and F&O trade, delivery included`;
  else t = `${name} charges ` + listGroups(grp.map((x) => `${x.p} on ${listAnd(x.segs.map((s) => SEG_WORD[s]))}`));
  const missEq = EQ.filter((s) => !offers(b, s));
  if (missEq.length) t += `, and ${missEq.some((s) => unpub(b, s)) ? 'does not publish a rate for' : 'does not offer'} ${listAnd(missEq.map((s) => SEG_WORD[s]))}`;
  t += '.';
  const cur = ['cfut', 'copt'], com = ['mfut', 'mopt'];
  const none = (ss) => ss.every((s) => !offers(b, s) && !unpub(b, s));
  const hidden = (ss) => ss.every((s) => !offers(b, s)) && ss.some((s) => unpub(b, s));
  const extra = [];
  if (none(cur) && none(com)) extra.push('It does not offer currency or commodity trading.');
  else {
    if (none(cur)) extra.push('It does not offer currency derivatives.');
    if (none(com)) extra.push('It does not offer commodity trading.');
    const hid = [hidden(cur) ? 'currency' : null, hidden(com) ? 'commodity' : null].filter(Boolean);
    if (hid.length) extra.push(`It offers ${listAnd(hid)} derivatives but does not publish the brokerage.`);
    const odd = DERIV.filter((s) => offers(b, s) && ruleProse(b.r[s]) !== ruleProse(b.r[s.endsWith('fut') ? 'fut' : 'opt']));
    const og = [];
    odd.forEach((s) => { const p = ruleProse(b.r[s]); let x = og.find((y) => y.p === p); if (!x) og.push(x = { p, segs: [] }); x.segs.push(s); });
    if (og.length) extra.push(cap(listGroups(og.map((x) => `${segGroupLabel(x.segs)} cost ${x.p}`))) + '.');
  }
  return t + (extra.length ? ' ' + extra.join(' ') : '');
}

/* what stands out about one plan, most notable first; each item is {score, text} or {score, html} */
function brokerFacts(g, root) {
  const b = g.plans[0], name = g.name, out = [];
  const add = (score, text) => out.push({ score, text });
  const segs = E.SEGS.filter((s) => b.r[s]).map((s) => ({ s, k: rankOf(b, s), tie: tied(RANKS[s]).length }));
  const top = segs.filter((x) => x.k.pos === 1 && x.tie <= 3);
  const bottom = segs.filter((x) => x.k.of > 5 && lastGroup(RANKS[x.s]).length <= 2 && x.k.c.total > RANKS[x.s][RANKS[x.s].length - 1].c.total - 0.005);
  if (top.length) add(9, `On a typical trade it is the ${top.every((x) => x.tie === 1) ? '' : 'joint '}cheapest plan here for ${listAnd(top.map((x) => SEG_WORD[x.s]))}.`);
  if (bottom.length) add(8, `On a typical trade it is the most expensive plan here for ${listAnd(bottom.map((x) => SEG_WORD[x.s]))}.`);
  const d = b.r.del;
  if (d) {
    if (d.t === 'z') add(zeroDel <= 6 ? 6 : 4, b.dp == null ? `Delivery is free, and ${name} does not publish a DP charge on the plan page, so the delivery totals here leave that fee out.` : `Delivery is free, so the only charge ${name} sets on a delivery trade is the ${inr(b.dp)} DP fee when you sell.`);
    else if (d.t === 'p') { const c = E.compute(b, 'del', 500000, 500000, 1, 1); add(9, `Delivery brokerage is ${pct(d.p)}${d.min ? ` with a ₹${d.min} minimum per order and` : ' with'} no upper limit, so a ₹5 lakh buy and sell pays ${inr0(c.brok)} in brokerage alone, where ${zeroDel} plans here charge nothing.`); }
    else if (d.t === 'f' || d.p >= 0.025) add(7, `Even a ₹5,000 delivery buy pays ₹${d.a} in brokerage, ${+(d.a / 5000 * 100).toFixed(1)}% of the order, so small regular buys cost more here than at the ${zeroDel} plans with free delivery.`);
    else add(5, `Delivery brokerage stops rising at ₹${d.a} once an order passes ${amt(Math.round(d.a / d.p))}${d.mn ? ', and even a tiny order pays at least ₹5' : ''}.`);
  }
  if (b.r.opt && b.r.opt.t === 'lot') { const c = E.compute(b, 'opt', 100000, 100000, 1, 10); add(9, `Options brokerage is ₹${b.r.opt.a} per lot${b.r.opt.p ? ` (or ${pct(b.r.opt.p)} of the premium, if that is more)` : ''}, not per order. A 10-lot order costs ${inr0(c.brok / 2)} each way, where most discount brokers charge ₹20.`); }
  const lowCap = ['intra', 'fut', 'opt'].filter((s) => b.r[s] && (b.r[s].t === 'f' || b.r[s].t === 'l') && b.r[s].a < 20);
  if (lowCap.length >= 2) { const caps = Array.from(new Set(lowCap.map((s) => b.r[s].a))); add(7, `${cap(listAnd(lowCap.map((s) => SEG_WORD[s])))} orders top out at ${caps.length === 1 ? '₹' + caps[0] : '₹' + Math.min(...caps) + ' to ₹' + Math.max(...caps)}, below the ₹20 that most discount brokers charge.`); }
  const dps = BROKERS.filter((x) => x.dp != null).map((x) => x.dp).sort((p, q) => p - q);
  if (b.dp === 0) add(9, `It charges no DP fee when you sell shares from your demat${dps.filter((x) => x === 0).length === 1 ? ', the only plan here that doesn’t' : ''}.`);
  else if (b.dp != null && dps.filter((x) => x < b.dp).length <= 2) add(6, `Its DP charge of ${inr(b.dp)} per sell is one of the three lowest here; across the plans it runs from ${inr(dps[0])} to ${inr(dps[dps.length - 1])}.`);
  else if (b.dp != null && dps.filter((x) => x > b.dp).length <= 1) add(7, `Its DP charge of ${inr(b.dp)} per sell is ${b.dp === dps[dps.length - 1] ? 'the highest' : 'the second highest'} here, and you pay it on every stock you sell from your demat, whatever the amount.`);
  else if (b.dp == null && d && d.t !== 'z') add(5, `${name} does not publish a DP charge on the plan page, so the delivery totals here leave it out.`);
  const amcs = BROKERS.map((x) => amcRupees(x.amc)).filter((x) => x != null), mine = amcRupees(b.amc);
  if (mine && mine === Math.max(...amcs)) add(6, `Its demat AMC, ${b.amc}, is the highest of the plans here.`);
  if (b.src === 'agg') add(5, `${name} does not publish a full rate card, so these rates come from comparison sites. Check with ${name} before you open an account.`);
  /* brokers whose stock and F&O rate card is identical: say so, and point at what does separate them */
  const twins = twinsOf(g);
  twins.forEach((x) => {
    const t = x.plans[0], pr = pairOf(g, x);
    const dOff = DERIV.filter((s) => !!t.r[s] !== !!b.r[s]);
    let h = `${esc(name)}’s stock and F&amp;O rate card is identical to <a href="${root}brokers/${x.slug}/">${esc(x.name)}</a>’s, ${b.dp != null ? `down to the ${inr(b.dp)} DP charge` : 'and neither publishes a DP charge'}, so any delivery, intraday, futures or options trade costs exactly the same at both. `;
    if (dOff.length) h += esc(`They differ on what else is offered: ${listAnd(Array.from(new Set(dOff.map((s) => SEG_WORD[s].split(' ')[0]))))} trading is available at ${!!b.r[dOff[0]] ? name : x.name} only. `);
    h += b.amc !== t.amc ? esc(`Where the yearly bill can differ is the demat AMC: ${b.amc} at ${name}, ${t.amc} at ${x.name}. `) : esc('Even the demat AMC matches, so the choice comes down to the app and the fine print. ');
    if (pr) h += `<a href="${root}compare/${pr.slug}/">${esc(pr.A.name)} vs ${esc(pr.B.name)}</a>.`;
    out.push({ score: 8, html: h });
  });
  /* the broker priced closest, and where the two swap places */
  const near = nearestGroups(g, 1)[0];
  if (near && !twins.includes(near)) {
    const r = near.plans[0];
    const xs = ['del', 'intra', 'fut'].map((s) => crossover(b, r, s)).filter(Boolean);
    const gaps = ACTIVITY.map((pr) => ({ pr, a: yearCost(b, pr), z: yearCost(r, pr) })).filter((x) => x.a != null && x.z != null).map((x) => Object.assign(x, { d: x.a - x.z })).sort((p, q) => Math.abs(q.d) - Math.abs(p.d));
    const pr = pairOf(g, near);
    let t = `Priced closest to ${esc(name)}: <a href="${root}brokers/${near.slug}/">${esc(fullName(r))}</a>. `;
    if (xs.length) t += esc(xs.map(xoText).join(' ')) + ' ';
    if (gaps.length && Math.abs(gaps[0].d) >= 100) t += esc(`The widest gap is for ${gaps[0].pr.label}, where ${gaps[0].d < 0 ? name : near.name} saves ${inr0(Math.abs(gaps[0].d))} a year.`);
    else if (gaps.length) t += esc('For every trading pattern below, the two land within ₹100 a year of each other.');
    if (pr) t += ` <a href="${root}compare/${pr.slug}/">${esc(pr.A.name)} vs ${esc(pr.B.name)}</a>.`;
    out.push({ score: 3, html: t });
  }
  return out.sort((p, q) => q.score - p.score);
}

/* who the plan is cheap for, over a year of each trading pattern */
function fitSection(g, root, facts) {
  const b = g.plans[0], name = g.name;
  const rows = ACTIVITY.map((pr) => ({ pr, k: yearRankOf(b, pr) })).filter((x) => x.k);
  const good = rows.filter((x) => x.k.pos <= 3 || x.k.gap <= Math.max(300, 0.03 * x.k.y));
  const bad = rows.filter((x) => !good.includes(x) && x.k.pos > x.k.of / 3 && x.k.gap >= Math.max(1000, 0.15 * x.k.y));
  const mid = rows.filter((x) => !good.includes(x) && !bad.includes(x));
  /* what drives the gap against the cheapest plan: its brokerage, or its DP charge */
  const why = (x) => {
    const best = x.k.best[0].b, s = x.pr.s;
    const c = E.compute(b, s, x.pr.v, x.pr.v, 1, x.pr.lots || 1), cb = E.compute(best, s, x.pr.v, x.pr.v, 1, x.pr.lots || 1);
    const brokGap = (c.brok + c.gstBrok) - (cb.brok + cb.gstBrok), dpGap = c.dp - cb.dp;
    return dpGap > brokGap ? `its ${inr(b.dp)} DP charge on every sell` : `its brokerage of ${ruleProse(b.r[s])} on ${SEG_WORD[s]}`;
  };
  const ps = [];
  if (good.length) {
    const g0 = good.slice().sort((p, q) => p.k.pos - q.k.pos || p.k.gap - q.k.gap)[0];
    ps.push(`<p><b>Cheap for</b> ${esc(listAnd(good.map((x) => x.pr.label)))}. ${esc(cap(g0.pr.who))} pays ${inr0(g0.k.y)} a year here, ${g0.k.pos === 1 ? 'less than at any other plan.' : `${inr0(g0.k.gap)} more than at the cheapest, ${esc(namesOf(g0.k.best, 2))}.`}</p>`);
  }
  if (bad.length) {
    const w = bad.slice().sort((p, q) => q.k.gap - p.k.gap)[0];
    ps.push(`<p><b>Costs more for</b> ${esc(listAnd(bad.map((x) => x.pr.label)))}. ${esc(cap(w.pr.who))} pays ${inr0(w.k.y)} a year at ${esc(name)}, ${inr0(w.k.gap)} more than at ${esc(namesOf(w.k.best, 2))}, mostly because of ${esc(why(w))}.</p>`);
  }
  if (mid.length) {
    const lo = Math.min(...mid.map((x) => x.k.pos)), hi = Math.max(...mid.map((x) => x.k.pos));
    ps.push(`<p><b>Middle of the pack</b> for ${esc(listAnd(mid.map((x) => x.pr.label)))}, ranking ${lo === hi ? ord(lo) : ord(lo) + ' to ' + ord(hi)} of ${mid[0].k.of}.</p>`);
  }
  const missing = ACTIVITY.filter((pr) => !rows.some((x) => x.pr === pr));
  if (missing.length) ps.push(`<p>${esc(name)} is left out for ${esc(listAnd(missing.map((pr) => pr.label)))} because it does not offer or publish a rate for that segment.</p>`);
  const tRows = ACTIVITY.map((pr) => {
    const k = yearRankOf(b, pr);
    if (!k) return `<tr class="na"><th scope="row">${pr.name}<small>${esc(pr.short)}</small></th><td colspan="3">Not offered</td></tr>`;
    return `<tr><th scope="row">${pr.name}<small>${esc(pr.short)}</small></th><td class="num"><b>${inr0(k.y)}</b></td><td>${k.pos === 1 ? '<span class="best">Cheapest</span>' : ord(k.pos) + `<small>of ${k.of}</small>`}</td><td>${k.pos === 1 ? '—' : '+' + inr0(k.gap) + ' a year vs ' + planCell(k.best[0].b, root)}</td></tr>`;
  }).join('\n          ');
  return `<section class="panel prose-s" aria-labelledby="yr-h">
      <h2 id="yr-h">Is ${esc(name)} cheap?</h2>
      ${ps.join('\n      ')}
      <div class="table-scroll"><table class="ex-t gt yr-t">
        <thead><tr><th scope="col">A year of trading${g.plans.length > 1 ? ` <small>${esc(b.plan)} plan</small>` : ''}</th><th scope="col" class="num">Cost at ${esc(name)}</th><th scope="col">Rank</th><th scope="col">Cheapest plan</th></tr></thead>
        <tbody>
          ${tRows}
        </tbody>
      </table></div>
      <p class="fine">${YEAR_NOTE} Demat AMC is extra: ${esc(b.amc)}.${b.dp == null ? ` ${esc(name)} does not publish a DP charge on the plan page, so it is left out.` : ''}</p>
      ${facts.length ? `<h3>Worth knowing</h3>
      <ul class="insights">${facts.map((f) => `<li>${f.html || esc(f.text)}</li>`).join('')}</ul>` : ''}
    </section>`;
}

/* where two plans swap places as a trade grows (percentage vs flat fees) */
function crossover(a, b, s) {
  const f = (v) => { const ca = E.compute(a, s, v, v, 1, 1), cb = E.compute(b, s, v, v, 1, 1); return ca && cb ? ca.total - cb.total : null; };
  let pv = null, pd = null;
  for (let v = 2000; v <= 5e6; v = Math.ceil(v * 1.08)) {
    const d = f(v);
    if (d == null) return null;
    if (Math.abs(d) < 0.5) continue;
    if (pd != null && Math.sign(d) !== Math.sign(pd)) {
      let lo = pv, hi = v;
      for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2, dm = f(m); if (Math.abs(dm) >= 0.5 && Math.sign(dm) === Math.sign(pd)) lo = m; else hi = m; }
      return { s, v: hi, small: pd < 0 ? a : b, large: pd < 0 ? b : a };
    }
    pd = d; pv = v;
  }
  return null;
}
const xoText = (x) => `On ${SEG_WORD[x.s]}, ${x.small.name} is cheaper on trades below about ${niceAmt(x.v)} and ${x.large.name} on larger ones${x.s === 'del' ? ' (DP charge included)' : ''}.`;

/* ---------- what is specific to one broker, worked out from its own rate card ---------- */
const STOCK_ROWS = E.parseStocks(fullStocks ? fullStocks.data : '');
const LAUNCH_AT = (changeLog.items || []).length ? changeLog.items[changeLog.items.length - 1].at : null;
/* each broker page works through a different large-cap stock, so every page carries its own worked numbers */
const STOCK_ROTA = ['RELIANCE', 'HDFCBANK', 'ICICIBANK', 'INFY', 'TCS', 'SBIN', 'ITC', 'BHARTIARTL', 'LT', 'AXISBANK', 'KOTAKBANK', 'HINDUNILVR', 'MARUTI', 'SUNPHARMA', 'TITAN', 'NTPC', 'TATASTEEL', 'BAJFINANCE', 'HCLTECH', 'ASIANPAINT', 'WIPRO', 'COALINDIA', 'POWERGRID', 'ONGC', 'BEL'];
const rankWord = (k) => (k.pos === 1 ? 'cheapest' : k.pos === k.of ? 'costliest' : ord(k.pos)) + ' of ' + k.of;
const segRankText = (x) => SEG_WORD[x.s] + ' (' + rankWord(x.k) + ')';

/* other brokers whose year-of-trading costs sit closest to this one's, across the three activity profiles */
function nearestGroups(g, n) {
  const vec = (b) => ACTIVITY.map((pr) => yearCost(b, pr));
  const mine = vec(g.plans[0]);
  return groups.filter((x) => x !== g).map((x) => {
    const v = vec(x.plans[0]);
    const d = mine.reduce((s, y, i) => s + (y == null || v[i] == null ? (y == null && v[i] == null ? 0 : 2) : Math.abs(y - v[i]) / Math.max(y, v[i], 1)), 0);
    return { g: x, d };
  }).sort((a, z) => a.d - z.d).slice(0, n).map((x) => x.g);
}
const pairOf = (g1, g2) => pairList.find((p) => (p.A === g1 && p.B === g2) || (p.A === g2 && p.B === g1));

/* a delivery trade in a real stock at the latest close, line by line, against the cheapest other broker */
function stockExample(g, idx) {
  const b = g.plans[0];
  if (!b.r.del) return '';
  const st = STOCK_ROWS.find((x) => x.s === STOCK_ROTA[idx % STOCK_ROTA.length]);
  if (!st || !(st.p > 0)) return '';
  const raw = 150000 / st.p;
  const qty = raw >= 100 ? Math.round(raw / 10) * 10 : raw >= 10 ? Math.round(raw / 5) * 5 : Math.max(1, Math.round(raw));
  const v = qty * st.p;
  const rows = ranked('del', { v });
  const mine = rows.find((r) => r.b === b), others = rows.filter((r) => groupOf(r.b) !== g);
  if (!mine || !others.length) return '';
  const rival = others[0], best = mine.c.total <= rival.c.total + 0.005, gap = Math.abs(mine.c.total - rival.c.total);
  const own = mine.c.brokerSide, theirs = rival.c.brokerSide;
  const ownWhat = mine.c.dpMissing ? 'brokerage with GST (its DP charge is not published)' : mine.c.brok > 0 ? 'brokerage with GST plus the DP charge' : 'just the DP charge, since delivery brokerage is ₹0';
  const said = `Say you buy ${qty} ${st.s} shares at the ${PRICES_DATE} NSE close of ${inr(st.p)}, ${inr(v, 0)} in all, and later sell them at the same price. ${g.name} takes ${inr(mine.c.total)} for the round trip. Of that, ${inr(mine.c.statutory)} is STT, stamp duty and exchange fees, which you would pay at any broker. The part ${g.name} sets is ${ownWhat}: ${inr(own)}. `
    + (best ? `No other plan here charges less on this trade; the next cheapest, ${fullName(rival.b)}, sets ${inr(theirs)}.`
      : `At ${fullName(rival.b)}, the cheapest plan for this trade, that part is ${inr(theirs)}, so ${g.name} costs ${inr(gap)} more.`);
  const line = (label, f) => `<tr><th scope="row">${label}</th><td class="num">${inr(f(mine.c))}</td><td class="num">${inr(f(rival.c))}</td></tr>`;
  return `<section class="panel" aria-labelledby="ex-h">
      <h2 id="ex-h">${qty} ${esc(st.s)} shares, bought and sold at ${esc(g.name)}</h2>
      <p>${esc(said)}</p>
      <div class="table-scroll"><table class="ex-t gt">
        <thead><tr><th scope="col">Line item</th><th scope="col" class="num">${esc(fullName(b))}</th><th scope="col" class="num">${esc(fullName(rival.b))} <small>(${best ? 'next cheapest' : 'cheapest'})</small></th></tr></thead>
        <tbody>
          ${line('Brokerage (both orders)', (c) => c.brok)}
          ${line('GST on brokerage (18%)', (c) => c.gstBrok)}
          ${line('DP charge on the sell', (c) => c.dp)}
          ${line('STT (0.1% each side)', (c) => c.stt)}
          ${line('Exchange and SEBI fees', (c) => c.txn)}
          ${line('GST on exchange and SEBI fees', (c) => c.gstOther)}
          ${line('Stamp duty (buy side)', (c) => c.stamp)}
          <tr class="tot-row"><th scope="row">Total you pay</th><td class="num"><b>${inr(mine.c.total)}</b></td><td class="num"><b>${inr(rival.c.total)}</b></td></tr>
        </tbody>
      </table></div>
      ${mine.c.dpMissing || rival.c.dpMissing ? `<p class="fine">${esc(joinNames([mine, rival].filter((r) => r.c.dpMissing).map((r) => r.b.name)))} does not publish a DP charge, so it is left out; the real cost is higher by that fee.</p>` : ''}
    </section>`;
}

/* ---------- background, pricing history and news (data/history.json, data/news-archive.json) ---------- */
const HIST = (readJSON(path.join(DATA, 'history.json'), { brokers: {} }).brokers) || {};
const ARCHIVE = (readJSON(path.join(DATA, 'news-archive.json'), { items: [] }).items) || [];
const ALL_NEWS = (() => { const seen = new Set(); return (newsDoc.items || []).concat(ARCHIVE).filter((n) => !seen.has(n.id) && seen.add(n.id)).sort((a, b) => b.d.localeCompare(a.d)); })();
const newsFor = (g) => { const ids = new Set(g.plans.map((p) => p.news).filter(Boolean)); return ALL_NEWS.filter((n) => ids.has(n.who)); };
const histDate = (d) => d.length === 7 ? MON[+d.slice(5, 7) - 1] + ' ' + d.slice(0, 4) : fmtISODate(d);
/* one leg's brokerage under a rule from history.json: same caps as the engine, plus an explicit rupee minimum */
function histLeg(r, s, v) {
  if (!r || v <= 0) return 0;
  const cap = s === 'del' || s === 'intra' ? 0.025 * v : Infinity;
  if (r.t === 'z') return 0;
  if (r.t === 'f') return Math.min(r.a, cap);
  if (r.t === 'lot') return Math.max(r.a, r.p ? r.p * v : 0);
  let b = r.t === 'p' ? r.p * v : Math.min(r.a, r.p * v);
  const mn = r.min != null ? r.min : r.mn ? 5 : 0;
  if (b < mn) b = Math.min(mn, 0.025 * v);
  return Math.min(b, cap);
}
const histTrip = (r, s, v) => 2 * histLeg(r, s, v) * 1.18;
const HIST_SIZES = { del: [100000, 10000, 1000], intra: [100000, 25000, 1000], fut: [1000000, 100000], opt: [10000], cfut: [85000], copt: [1000], mfut: [600000], mopt: [10000] };
/* "On a ₹1 lakh delivery buy and sell, brokerage with GST went from nothing to ₹47.20." at a size where the change shows */
function thenNow(rules) {
  return Object.keys(rules).map((s) => {
    const { from, to } = rules[s];
    const v = HIST_SIZES[s].find((x) => Math.abs(histTrip(from, s, x) - histTrip(to, s, x)) >= 0.01);
    if (!v) return '';
    const a = histTrip(from, s, v), b = histTrip(to, s, v);
    const trade = PREM[s] ? `${amt(v)} of ${SEG_WORD[s]} premium bought and sold` : `a ${amt(v)} ${SEG_WORD[s]} buy and sell`;
    return `On ${trade}, brokerage with GST went from ${a < 0.005 ? 'nothing' : inr(a)} to ${b < 0.005 ? 'nothing' : inr(b)}.`;
  }).filter(Boolean).join(' ');
}
const srcLink = (name, url) => `<a href="${esc(url)}" target="_blank" rel="noopener">${esc(name)}</a>`;
const histItems = (g, prefix) => ((HIST[g.name] || {}).changes || []).map((c) => ({ d: c.d,
  html: `<time datetime="${esc(c.d)}">${histDate(c.d)}</time>: ${prefix && !c.text.startsWith(g.name) ? `<b>${esc(g.name)}.</b> ` : ''}${esc(c.text)}${c.rules ? ' ' + esc(thenNow(c.rules)) : ''} <span class="src">Source: ${srcLink(c.src[0], c.src[1])}</span>` }));
const factList = (g) => ((HIST[g.name] || {}).facts || []);
const newsLi = (n, withWho) => `<li><time datetime="${esc(n.d)}">${fmtISODate(n.d)}</time>: ${withWho && !n.title.startsWith(n.who) ? `<b>${esc(n.who)}:</b> ` : ''}<b>${esc(n.title)}.</b> ${esc(n.body)} ${srcLink(n.srcName, n.srcUrl)}</li>`;

/* background, the dated story of its charges (researched and logged), and its news */
function brokerHistory(g, root) {
  const items = changeLog.items || [];
  const mentions = items.filter((it) => it.changes.some((c) => c.includes(g.name)));
  const added = mentions.find((it) => it.changes.some((c) => /^Added /.test(c) && c.includes(g.name)));
  const sinceAt = added ? added.at : LAUNCH_AT;
  const since = sinceAt ? fmtISODate(istDate(sinceAt)) : null;
  const logged = mentions.filter((it) => it !== added).map((it) => ({ d: istDate(it.at),
    html: `<time datetime="${esc(it.at)}">${fmtISODate(istDate(it.at))}</time>: ${esc(it.changes.filter((c) => c.includes(g.name)).join('; '))} <span class="src">Logged by DalalScope</span>` }));
  const story = histItems(g, false).concat(logged).sort((a, b) => b.d.localeCompare(a.d));
  const facts = factList(g), news = newsFor(g).slice(0, 6);
  const track = `DalalScope has checked ${g.name}’s charges page every day since ${since || 'it started tracking'}${logged.length ? ` and logged ${logged.length === 1 ? 'one change' : logged.length + ' changes'} in that time` : ', with no change to the published rates so far'}. Every change on any broker is listed on <a href="${root}how-we-calculate/#changes">How we calculate</a>.`;
  return `<section class="panel prose-s" aria-labelledby="hi-h">
      <h2 id="hi-h">${esc(g.name)}${facts.length ? ': background, price changes and news' : ' rate changes and news'}</h2>
      ${facts.length ? `<dl class="facts">${facts.map(([k, v, sn, su]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)} <span class="src">${srcLink(sn, su)}</span></dd></div>`).join('')}</dl>` : ''}
      ${story.length ? `<h3>How ${esc(g.name)}’s charges have changed</h3>
      <ul class="notes">${story.map((x) => `<li>${x.html}</li>`).join('')}</ul>` : ''}
      <p>${track}</p>
      ${news.length ? `<h3>${esc(g.name)} in the news</h3>
      <ul class="notes">${news.map((n) => newsLi(n, false)).join('')}</ul>` : ''}
    </section>`;
}

/* compare pages: both brokers' background and price changes on one timeline, and their latest news */
function pairStory(p, root) {
  const fa = factList(p.A)[0], fb = factList(p.B)[0];
  const story = histItems(p.A, true).concat(histItems(p.B, true)).sort((a, b) => b.d.localeCompare(a.d));
  const news = newsFor(p.A).concat(newsFor(p.B)).sort((a, b) => b.d.localeCompare(a.d)).slice(0, 4);
  if (!fa && !fb && !story.length && !news.length) return '';
  const bg = [[p.A, fa], [p.B, fb]].filter(([, f]) => f).map(([g, f]) => `<li><b>${esc(g.name)}</b> (${esc(f[0].toLowerCase())}): ${esc(f[1])}. <span class="src">${srcLink(f[2], f[3])}</span></li>`).join('');
  return `<section class="panel prose-s" aria-labelledby="vs-hist">
      <h2 id="vs-hist">How ${esc(p.A.name)} and ${esc(p.B.name)} got here</h2>
      ${bg ? `<ul class="notes">${bg}</ul>` : ''}
      ${story.length ? `<h3>Price changes over the years</h3>
      <ul class="notes">${story.map((x) => `<li>${x.html}</li>`).join('')}</ul>` : `<p>${esc(`DalalScope has not found or logged a change to either broker’s brokerage since it started tracking them.`)}</p>`}
      ${news.length ? `<h3>Latest news</h3>
      <ul class="notes">${news.map((n) => newsLi(n, true)).join('')}</ul>` : ''}
    </section>`;
}
const trackedSince = (g) => { const it = (changeLog.items || []).find((x) => x.changes.some((c) => /^Added /.test(c) && c.includes(g.name))); const at = it ? it.at : LAUNCH_AT; return at ? istDate(at) : '2026-10-26'; };

/* --- cheapest broker by segment --- */
const CHEAP = [
  { slug: 'delivery', segs: ['del'], name: 'delivery trading', tile: 'delivery', h1: 'Cheapest broker for delivery trading', title: 'Cheapest Broker for Delivery Trading in India',
    about: 'Delivery trades pay 0.1% STT on both the buy and the sell, plus stamp duty on the buy, so taxes are the largest part of the cost at every broker. What differs is the brokerage, which runs from ₹0 to a percentage of the trade, and the DP charge each time you sell shares out of your demat account.' },
  { slug: 'intraday', segs: ['intra'], name: 'intraday trading', tile: 'intraday', h1: 'Cheapest broker for intraday trading', title: 'Cheapest Broker for Intraday Trading in India',
    about: 'Intraday trades pay STT of only 0.025% on the sell side, so brokerage is a much bigger share of the cost than on delivery. Most discount brokers cap intraday brokerage at ₹20 an order or less, while full-service plans charge a percentage that grows with the trade.' },
  { slug: 'f-and-o', segs: ['opt', 'fut'], name: 'F&O trading', tile: 'F&O', h1: 'Cheapest broker for F&O and options trading', title: 'Cheapest Broker for F&O and Options Trading in India',
    about: 'Most discount brokers charge a flat fee per options order however many lots it holds, but a few plans charge per lot, which adds up fast on multi-lot orders. Since 1 April 2026, STT is 0.05% of the sell value on futures and 0.15% of the premium sold on options.' },
  { slug: 'commodity', segs: ['mfut', 'mopt'], name: 'commodity trading', tile: 'commodity', h1: 'Cheapest broker for commodity trading', title: 'Cheapest Broker for Commodity (MCX) Trading in India',
    about: 'MCX futures on non-agricultural commodities pay commodity transaction tax (CTT) of 0.01% on the sell side, and commodity options 0.05% of the premium sold. Not every broker offers commodity trading; those that don’t are listed below the rankings.' },
  { slug: 'currency', segs: ['cfut', 'copt'], name: 'currency trading', tile: 'currency', h1: 'Cheapest broker for currency trading', title: 'Cheapest Broker for Currency Trading in India',
    about: 'Currency futures and options carry no STT, so brokerage and exchange charges make up almost the whole cost. Not every broker offers currency derivatives; those that don’t are listed below the rankings.' },
];
const cheapUrl = (c) => 'cheapest-broker/' + c.slug + '/';

function segFacts(s) {
  const rows = ranked(s, REF_SIZE(s));
  const win = tied(rows), last = rows[rows.length - 1], lastG = lastGroup(rows);
  const notOffered = BROKERS.filter((b) => !b.r[s] && !(b.unl || []).includes(s)).map(fullName);
  const unpublished = BROKERS.filter((b) => !b.r[s] && (b.unl || []).includes(s)).map(fullName);
  const costly = lastG.length === 1 ? `The costliest plan, ${fullName(last.b)}, charges ${inr(last.c.total)} for the same trade.` : `The costliest, ${namesOf(lastG, 3)}, charge ${inr(last.c.total)} each for the same trade.`;
  return { s, rows, win, last, lastG, notOffered, unpublished,
    lead: `On ${TRADE_PHRASE[s]}, ${namesOf(win)} ${isAre(win)} cheapest at ${inr(win[0].c.total)} including taxes and fees. ${costly}` };
}

function rankTable(f, root) {
  const best = f.rows[0].c.total;
  const body = f.rows.map((r) => {
    const w = r.c.total < best + 0.005;
    return `<tr${w ? ' class="win"' : ''}><td class="num rk">${posOf(f.rows, r)}</td><th scope="row">${planCell(r.b, root)}${r.b.src === 'agg' ? '<small>Rates from comparison sites *</small>' : ''}</th><td>${esc(ruleText(r.b.r[f.s]))}</td><td class="num">${inr(r.c.brok)}</td><td class="num"><b>${inr(r.c.total)}</b></td><td class="num">${w ? '<span class="best">Cheapest</span>' : '+' + inr(r.c.total - best)}</td></tr>`;
  }).join('\n          ');
  const aggs = f.rows.filter((r) => r.b.src === 'agg');
  const noDp = f.s === 'del' ? f.rows.filter((r) => r.b.dp == null) : [];
  const missing = [noDp.length ? `<p class="fine">${esc(joinNames(noDp.map((r) => fullName(r.b))))} ${noDp.length > 1 ? 'do' : 'does'} not publish a DP charge, so ${noDp.length > 1 ? 'their totals leave' : 'its total leaves'} it out; the real cost is higher by that fee.</p>` : '', aggs.length ? `<p class="fine">* ${esc(joinNames(aggs.map((r) => r.b.name)))} ${aggs.length > 1 ? 'do' : 'does'} not publish ${aggs.length > 1 ? 'their' : 'its'} full rate card, so ${aggs.length > 1 ? 'their' : 'its'} rates come from comparison sites. Confirm with the broker before opening an account.</p>` : '', f.notOffered.length ? `<p class="fine">Not offered by ${esc(joinNames(f.notOffered))}.</p>` : '', f.unpublished.length ? `<p class="fine">Offered but no rate published by ${esc(joinNames(f.unpublished))}.</p>` : ''].join('');
  return `<section class="panel" aria-labelledby="rk-${f.s}">
      <h2 id="rk-${f.s}">${E.SEG_LABEL[f.s]}: all ${f.rows.length} plans ranked</h2>
      <p class="sub">${esc(cap(TRADE_PHRASE[f.s]))}. Totals include brokerage, 18% GST, STT${f.s.startsWith('m') ? ' or CTT' : ''}, exchange and SEBI fees, stamp duty${f.s === 'del' ? ' and the DP charge on the sell' : ''}.</p>
      <div class="table-scroll"><table class="ex-t gt rk-t">
        <thead><tr><th scope="col" class="num">#</th><th scope="col">Broker and plan</th><th scope="col">Brokerage rule</th><th scope="col" class="num">Brokerage on this trade</th><th scope="col" class="num">Total with taxes</th><th scope="col" class="num">More than cheapest</th></tr></thead>
        <tbody>
          ${body}
        </tbody>
      </table></div>
      ${missing}
    </section>`;
}

function sizeTable(s) {
  const sizes = SIZES[s].map((z) => { const rows = ranked(s, z); return { z, rows, win: tied(rows), next: nextGroup(rows), last: rows[rows.length - 1] }; });
  const cell = (g) => g.length ? `${esc(namesOf(g, 2))}<small>${inr(g[0].c.total)}</small>` : '—';
  const body = sizes.map((x) => `<tr><th scope="row">${esc(sizeLabel(s, x.z))}</th><td>${cell(x.win)}</td><td>${cell(x.next)}</td><td>${cell(lastGroup(x.rows))}</td></tr>`).join('\n          ');
  const keys = sizes.map((x) => x.win.map((r) => r.b.id).sort().join(','));
  const same = keys.every((k) => k === keys[0]);
  const note = same ? `${namesOf(sizes[0].win)} ${isAre(sizes[0].win) === 'are' ? 'stay' : 'stays'} cheapest at every size tested, from ${sizePhrase(s, sizes[0].z)} to ${sizePhrase(s, sizes[sizes.length - 1].z)}.`
    : 'The cheapest plan changes with trade size: ' + sizes.map((x) => `${namesOf(x.win, 2)} on ${sizePhrase(s, x.z)}`).join('; ') + '.';
  return { note, html: `<h3>Does trade size change the answer?</h3>
      <div class="table-scroll"><table class="ex-t gt">
        <thead><tr><th scope="col">${PREM[s] ? 'Premium bought and sold' : 'Trade bought and sold'}</th><th scope="col">Cheapest</th><th scope="col">Next cheapest</th><th scope="col">Costliest</th></tr></thead>
        <tbody>
          ${body}
        </tbody>
      </table></div>` };
}

function segInsights(f) {
  const out = [];
  const best = f.rows[0];
  const bs = f.rows.map((r) => r.c.brokerSide);
  out.push(`Taxes and exchange fees come to ${inr(best.c.statutory)} on this trade at every broker. ${f.s === 'del' ? 'Brokerage, its GST and the DP charge' : 'Brokerage and its GST'} add ${inr(Math.min.apply(null, bs))} to ${inr(Math.max.apply(null, bs))} on top, which is where the plans differ.`);
  const zero = f.rows.filter((r) => r.b.r[f.s].t === 'z');
  if (zero.length) {
    let t = zero.length > 1 ? `${zero.length} plans charge ₹0 brokerage here: ${joinNames(zero.map((r) => fullName(r.b)))}.` : `${fullName(zero[0].b)} is the only plan with ₹0 brokerage here.`;
    if (f.s === 'del' && zero.length > 1) {
      const dps = zero.filter((r) => r.b.dp != null).sort((a, q) => a.b.dp - q.b.dp);
      if (dps.length > 1 && dps[0].b.dp !== dps[dps.length - 1].b.dp) t += ` Their totals differ only by the DP charge on the sell, from ${inr(dps[0].b.dp)} at ${fullName(dps[0].b)} to ${inr(dps[dps.length - 1].b.dp)} at ${fullName(dps[dps.length - 1].b)}.`;
    }
    out.push(t);
  }
  const pctPlans = f.rows.filter((r) => r.b.r[f.s].t === 'p');
  if (pctPlans.length && !PREM[f.s]) {
    const big = SIZES[f.s][SIZES[f.s].length - 1];
    const worst = pctPlans.map((r) => ({ b: r.b, c: E.compute(r.b, f.s, big.v, big.v, 1, 1) })).sort((a, q) => q.c.brok - a.c.brok)[0];
    out.push(`${joinNames(pctPlans.map((r) => fullName(r.b)))} charge${pctPlans.length > 1 ? '' : 's'} a percentage of the trade, so the bill grows with size: on ${sizePhrase(f.s, big)} bought and sold, ${fullName(worst.b)}’s brokerage alone is ${inr(worst.c.brok)}.`);
  }
  const lotPlans = f.rows.filter((r) => r.b.r[f.s].t === 'lot');
  if (lotPlans.length) {
    const big = SIZES[f.s][SIZES[f.s].length - 1];
    const worst = lotPlans.map((r) => ({ b: r.b, c: E.compute(r.b, f.s, big.v, big.v, 1, big.lots || 1) })).sort((a, q) => q.c.brok - a.c.brok)[0];
    out.push(`${joinNames(lotPlans.map((r) => fullName(r.b)))} charge${lotPlans.length > 1 ? '' : 's'} per lot rather than per order. On ${sizePhrase(f.s, big)}, bought and sold, ${fullName(worst.b)}’s brokerage alone is ${inr(worst.c.brok)}.`);
  }
  return out;
}

function cheapFaq(cfg, facts) {
  const qa = [[`Which is the cheapest broker for ${cfg.name} in India?`, facts.map((f) => f.lead).join(' ') + ` Rates checked ${RATES_DATE}.`]];
  const f = facts[0];
  if (cfg.slug === 'delivery') {
    const zero = f.rows.filter((r) => r.b.r.del.t === 'z');
    const dps = zero.filter((r) => r.b.dp != null).map((r) => r.b.dp);
    const dpTxt = dps.length > 1 && Math.min.apply(null, dps) !== Math.max.apply(null, dps) ? ` (${inr(Math.min.apply(null, dps))} to ${inr(Math.max.apply(null, dps))} at the zero-brokerage plans here)` : dps.length ? ` (${inr(dps[0])} at ${fullName(zero[0].b)})` : '';
    if (zero.length) qa.push(['Is zero-brokerage delivery really free?', `No. Even at ₹0 brokerage you pay 0.1% STT on the buy and on the sell, stamp duty, exchange fees, GST on those fees and a DP charge each time you sell${dpTxt}. On a ₹1 lakh buy and sell that comes to ${inr(zero[0].c.total)} at ${fullName(zero[0].b)}.`]);
  } else if (cfg.slug === 'intraday') {
    const bs = f.rows.map((r) => r.c.brokerSide);
    qa.push(['How much tax is there on an intraday trade?', `On a ₹1 lakh intraday buy and sell, STT, exchange and SEBI fees, stamp duty and GST on the fees add up to ${inr(f.rows[0].c.statutory)} at every broker. Brokerage and GST on it come on top: from ${inr(Math.min.apply(null, bs))} to ${inr(Math.max.apply(null, bs))} across the plans compared.`]);
  } else if (cfg.slug === 'f-and-o') {
    const lotPlans = f.rows.filter((r) => r.b.r.opt.t === 'lot');
    const big = SIZES.opt[SIZES.opt.length - 1];
    const rows = ranked('opt', big);
    if (lotPlans.length) {
      const worst = lotPlans.map((r) => rows.find((x) => x.b === r.b)).sort((a, q) => q.c.brok - a.c.brok)[0];
      const flat = rows.find((x) => x.b.id === 'zerodha' && x.b.r.opt.t === 'f') || rows.find((x) => x.b.r.opt.t === 'f' && x.b.r.opt.a === 20) || rows.find((x) => x.b.r.opt.t === 'f');
      qa.push(['Do brokers charge options brokerage per order or per lot?', `Most charge a flat fee per order, whatever the number of lots. ${joinNames(lotPlans.map((r) => fullName(r.b)))} charge per lot instead. On ${sizePhrase('opt', big)}, bought and sold, brokerage is ${inr(flat.c.brok)} at ${fullName(flat.b)}, which charges ${ruleText(flat.b.r.opt)}, and ${inr(worst.c.brok)} at ${fullName(worst.b)}.`]);
    }
  } else {
    const all = facts.reduce((a, x) => a.concat(x.notOffered), []);
    const none = Array.from(new Set(all)).filter((n) => facts.every((x) => x.notOffered.includes(n)));
    const unp = Array.from(new Set(facts.reduce((a, x) => a.concat(x.unpublished), [])));
    if (none.length || unp.length) qa.push([`Which brokers don’t offer ${cfg.name}?`, (none.length ? `${joinNames(none)} ${none.length > 1 ? 'do' : 'does'} not offer ${cfg.name}.` : '') + (unp.length ? ` ${joinNames(unp)} ${unp.length > 1 ? 'offer' : 'offers'} it but ${unp.length > 1 ? 'do' : 'does'} not publish ${unp.length > 1 ? 'their' : 'its'} rates, so ${unp.length > 1 ? 'they are' : 'it is'} left out of the ranking.` : '')]);
  }
  return qa.map(([q, a]) => [q, a.trim()]);
}

function cheapPage(cfg) {
  const root = '../../';
  const url = SITE_URL + cheapUrl(cfg);
  const facts = cfg.segs.map(segFacts);
  const f0 = facts[0];
  const sizes = cfg.segs.map(sizeTable);
  const qa = cheapFaq(cfg, facts);
  const title = fitTitle(`${cfg.title} ${YEAR}`);
  const desc = `${namesOf(f0.win, 3)} ${isAre(f0.win)} cheapest for ${cfg.name} on ${SHORT_EX[f0.s]}: ${inr(f0.win[0].c.total)} with all taxes. ${f0.rows.length} plans ranked with STT, GST${cfg.slug === 'delivery' ? ' and DP charges' : ''} included.`;
  const others = CHEAP.filter((c) => c !== cfg);
  const pops = FEATURED.slice(0, 10);
  const sections = facts.map((f, i) => `${rankTable(f, root)}
    <section class="panel" aria-labelledby="ins-${f.s}">
      <h2 id="ins-${f.s}">What changes the ${SEG_WORD[f.s]} ranking</h2>
      <ul class="insights">${segInsights(f).concat([sizes[i].note]).map((t) => `<li>${esc(t)}</li>`).join('')}</ul>
      ${sizes[i].html}
    </section>`).join('\n    ');
  const body = `    <header class="bp-head">
      <h1>${esc(cfg.h1)}</h1>
      <p class="lead">${esc(facts.map((f) => f.lead).join(' '))}</p>
      ${byline(root, `Updated <time datetime="${modSegs(cfg.segs)}">${fmtISODate(modSegs(cfg.segs))}</time> · Broker rates checked ${RATES_DATE} against each broker’s official charges page`)}
      <a class="cta" href="${root}#calculator">Check any NSE stock in the calculator</a>
    </header>
    <section class="panel prose-s" aria-labelledby="ab-h"><h2 id="ab-h">What ${article(SEG_WORD[f0.s])} ${SEG_WORD[f0.s]} trade costs</h2><p>${esc(cfg.about)}</p></section>
    ${sections}
    ${faqBlock(qa)}
    <section class="panel" aria-labelledby="more-h">
      <h2 id="more-h">Cheapest broker for other segments</h2>
      <ul class="cmp-links">${others.map((c) => `<li><a href="${root}${cheapUrl(c)}">${esc(cap(c.name))}</a></li>`).join('')}<li><a href="${root}cheapest-broker/">All segments</a></li></ul>
      <h2 class="h-gap">Popular head-to-head comparisons</h2>
      <ul class="cmp-links">${pops.map((p) => `<li><a href="${root}compare/${p.slug}/">${esc(p.A.name)} vs ${esc(p.B.name)}</a></li>`).join('')}</ul>
    </section>`;
  const rankLD = { '@context': 'https://schema.org', '@type': 'ItemList', name: cfg.h1 + ', all plans ranked', itemListOrder: 'https://schema.org/ItemListOrderAscending', numberOfItems: f0.rows.length, itemListElement: f0.rows.map((r, i) => ({ '@type': 'ListItem', position: i + 1, name: fullName(r.b), url: SITE_URL + 'brokers/' + groupOf(r.b).slug + '/' })) };
  return guidePage({ title, desc, canonical: url, root, body, crumbs: [['Cheapest brokers', root + 'cheapest-broker/'], [cap(cfg.name), null]],
    jsonld: [articleLD(cfg.title, url, '2026-10-31', modSegs(cfg.segs)), rankLD, crumbsLD([['Cheapest brokers', SITE_URL + 'cheapest-broker/'], [cap(cfg.name), url]]), faqLD(qa)] });
}

function cheapHub() {
  const root = '../';
  const url = SITE_URL + 'cheapest-broker/';
  const tiles = CHEAP.map((c) => { const f = segFacts(c.segs[0]); return `<li><a class="g-tile panel" href="${root}${cheapUrl(c)}"><span class="g-k">Cheapest for ${esc(c.tile)}</span><b>${esc(namesOf(f.win, 2))}</b><span class="g-v">${inr(f.win[0].c.total)} on ${esc(SHORT_EX[f.s])}</span></a></li>`; }).join('');
  const rows = E.SEGS.map((s) => { const f = segFacts(s); return `<tr><th scope="row">${E.SEG_LABEL[s]}<small>${esc(cap(TRADE_PHRASE[s]))}</small></th><td>${esc(namesOf(f.win, 3))}</td><td class="num"><b>${inr(f.win[0].c.total)}</b></td><td>${esc(namesOf(f.lastG, 2))}</td><td class="num">${inr(f.last.c.total)}</td></tr>`; }).join('\n          ');
  const zero = BROKERS.filter((b) => b.r.del && b.r.del.t === 'z').map((b) => ({ b, c: E.compute(b, 'del', 100000, 100000, 1, 1) }));
  const zt = zero.map((r) => r.c.total), zdp = zero.filter((r) => r.b.dp != null).map((r) => r.b.dp);
  const intraSmall = tied(ranked('intra', { v: 25000 })), intraBig = tied(ranked('intra', { v: 2500000 }));
  const opt1 = tied(ranked('opt', { v: 10000, lots: 1 })), opt20 = tied(ranked('opt', { v: 100000, lots: 20 }));
  const perLot = BROKERS.filter((b) => b.r.opt && b.r.opt.t === 'lot');
  const same = (x, y) => x.length === y.length && x.every((r) => y.some((q) => q.b === r.b));
  const moves = [
    zero.length ? `${zero.length} of ${BROKERS.length} plans charge ₹0 brokerage on delivery, yet a ₹1 lakh buy and sell still costs between ${inr(Math.min(...zt))} and ${inr(Math.max(...zt))} at them, mostly because DP charges run from ${inr(Math.min(...zdp))} to ${inr(Math.max(...zdp))} per sell.` : '',
    same(intraSmall, intraBig) ? `On intraday, ${namesOf(intraSmall, 3)} ${isAre(intraSmall)} cheapest on both a ₹25,000 and a ₹25 lakh trade.` : `On intraday, ${namesOf(intraSmall, 3)} ${isAre(intraSmall)} cheapest on a ₹25,000 trade, but ${namesOf(intraBig, 3)} on a ₹25 lakh trade, because percentage fees grow with the order while flat fees do not.`,
    perLot.length ? `${perLot.length} plan${perLot.length > 1 ? 's charge' : ' charges'} options brokerage per lot rather than per order (${joinNames(perLot.map(fullName))}), which looks cheap on one lot and expensive on twenty.` : '',
    same(opt1, opt20) ? `On options, ${namesOf(opt1, 3)} ${isAre(opt1)} cheapest on both a one-lot and a twenty-lot order.` : `On options, ${namesOf(opt1, 3)} ${isAre(opt1)} cheapest on a one-lot ₹10,000 premium order, and ${namesOf(opt20, 3)} on a twenty-lot ₹1 lakh order.`,
  ].filter(Boolean);
  const body = `    <header class="bp-head">
      <h1>Cheapest broker in India, segment by segment</h1>
      <p class="lead">No broker is cheapest at everything. A plan that charges nothing on delivery can cost more on options, and a percentage-based plan that looks cheap on a small trade gets expensive on a big one. Each page below ranks all ${BROKERS.length} plans on real trades, with every tax and fee included.</p>
      <p class="checked">${MONTH_YEAR}. Broker rates checked ${RATES_DATE}.</p>
    </header>
    <ul class="g-grid">${tiles}</ul>
    <section class="panel" aria-labelledby="hub-t">
      <h2 id="hub-t">Cheapest and costliest plan in every segment</h2>
      <div class="table-scroll"><table class="ex-t gt">
        <thead><tr><th scope="col">Segment and example trade</th><th scope="col">Cheapest</th><th scope="col" class="num">Total</th><th scope="col">Costliest</th><th scope="col" class="num">Total</th></tr></thead>
        <tbody>
          ${rows}
        </tbody>
      </table></div>
    </section>
    <section class="panel prose-s" aria-labelledby="hub-m">
      <h2 id="hub-m">What changes the ranking</h2>
      <ul class="notes">${moves.map((m) => `<li>${esc(m)}</li>`).join('')}</ul>
    </section>`;
  return guidePage({ title: `Cheapest Broker in India by Segment (${YEAR}) | ${BRAND}`, desc: `The cheapest stock broker for delivery, intraday, F&O, commodity and currency trading, with all ${BROKERS.length} plans ranked on real trades including STT, GST and DP charges.`, canonical: url, root, body, crumbs: [['Cheapest brokers', null]], jsonld: [crumbsLD([['Cheapest brokers', url]])] });
}

/* --- head-to-head comparisons --- */
const POP = ['Zerodha', 'Groww', 'Angel One', 'Upstox', 'Dhan', 'ICICI Direct', 'Kotak Neo', 'HDFC Sky', '5paisa'];
const PAIR_NAMES = [];
POP.forEach((a, i) => POP.slice(i + 1).forEach((b) => PAIR_NAMES.push([a, b])));
PAIR_NAMES.push(['Zerodha', 'FYERS'], ['Zerodha', 'm.Stock'], ['Zerodha', 'Motilal Oswal'], ['Zerodha', 'Shoonya'], ['Zerodha', 'Flattrade'], ['Groww', 'Paytm Money']);
const grp = (n) => groups.find((x) => x.name === n);
const pairList = PAIR_NAMES.map(([a, b]) => ({ A: grp(a), B: grp(b) })).filter((p) => p.A && p.B).map((p) => Object.assign(p, { slug: p.A.slug + '-vs-' + p.B.slug }));
const FEATURED = [['Zerodha', 'Groww'], ['Groww', 'Angel One'], ['Zerodha', 'Angel One'], ['Zerodha', 'Upstox'], ['Groww', 'Upstox'], ['Angel One', 'Upstox'], ['Zerodha', 'Dhan'], ['Groww', 'Dhan'], ['Zerodha', 'Kotak Neo'], ['Zerodha', 'ICICI Direct'], ['Zerodha', 'FYERS'], ['Upstox', 'Dhan']]
  .map(([a, b]) => pairList.find((p) => p.A.name === a && p.B.name === b)).filter(Boolean);
/* Comparison pages kept in search engines' index: the most-searched match-ups (FEATURED) plus pairs
   already earning Search Console impressions. The rest stay live and linked for visitors but carry
   noindex and are left out of the sitemap, so a young domain is not judged on dozens of near-identical
   pages. To promote a pair, add its slug here. */
const INDEX_PAIRS = new Set(FEATURED.map((p) => p.slug).concat(['zerodha-vs-flattrade', 'groww-vs-icici-direct']));
const indexedPair = (p) => INDEX_PAIRS.has(p.slug);
const TIE = 1;
const listSegs = (rows) => joinNames(rows.map((r) => SEG_WORD[r.s]));

function vsFacts(p) {
  const a = p.A.plans[0], b = p.B.plans[0];
  const rows = E.SEGS.map((s) => { const ca = E.compute(a, s, E.REF[s], E.REF[s], 1, 1), cb = E.compute(b, s, E.REF[s], E.REF[s], 1, 1); return { s, ca, cb, d: ca && cb ? ca.total - cb.total : null }; });
  const winsA = rows.filter((r) => r.d != null && r.d <= -TIE), winsB = rows.filter((r) => r.d != null && r.d >= TIE), ties = rows.filter((r) => r.d != null && Math.abs(r.d) < TIE);
  const onlyA = rows.filter((r) => r.ca && !r.cb), onlyB = rows.filter((r) => r.cb && !r.ca);
  const parts = [];
  const both = rows.filter((r) => r.d != null);
  if (both.length > 2 && winsA.length === both.length) parts.push(`${p.A.name} is cheaper in every segment both brokers offer.`);
  else if (both.length > 2 && winsB.length === both.length) parts.push(`${p.B.name} is cheaper in every segment both brokers offer.`);
  else if (winsA.length && winsB.length) parts.push(`${p.A.name} is cheaper for ${listSegs(winsA)}, and ${p.B.name} for ${listSegs(winsB)}.`);
  else if (winsA.length) parts.push(`${p.A.name} is cheaper for ${listSegs(winsA)}.`);
  else if (winsB.length) parts.push(`${p.B.name} is cheaper for ${listSegs(winsB)}.`);
  if (ties.length) parts.push(`${winsA.length || winsB.length ? 'They' : `${p.A.name} and ${p.B.name}`} cost about the same (within ₹1) for ${listSegs(ties)}.`);
  if (onlyA.length) parts.push(`Only ${p.A.name} offers ${listSegs(onlyA)}.`);
  if (onlyB.length) parts.push(`Only ${p.B.name} offers ${listSegs(onlyB)}.`);
  const del = rows[0];
  const noDp = [a, b].filter((x) => x.dp == null);
  if (del.ca && del.cb) parts.push(`On a ₹1 lakh delivery buy and sell, ${p.A.name} costs ${inr(del.ca.total)} and ${p.B.name} ${inr(del.cb.total)} including taxes${noDp.length ? '' : ' and the DP charge'}.` + (noDp.length ? ` ${joinNames(noDp.map((x) => x.name))} ${noDp.length > 1 ? 'do' : 'does'} not publish a DP charge, so ${noDp.length > 1 ? 'their totals leave' : 'its total leaves'} it out.` : ''));
  return { a, b, rows, winsA, winsB, ties, verdict: parts.join(' ') };
}

/* ---------- head to head: only where two plans actually differ ----------
   Each segment is costed across realistic order sizes (or lot counts for options), and the page talks
   about the ranges where one plan is cheaper. Segments where the two cost the same get one line. */
const VS_RANGE = { del: [5000, 2500000], intra: [10000, 5000000], fut: [200000, 10000000], cfut: [20000, 5000000], mfut: [50000, 5000000] };
const LOT_STEPS = [1, 2, 5, 10, 20];
const ROUND_SIZES = [10000, 25000, 50000, 100000, 200000, 500000, 1000000, 2500000, 5000000, 10000000];
const geoSizes = (lo, hi) => { const a = []; for (let v = lo; v < hi; v *= 1.1) a.push(Math.round(v)); a.push(hi); return a; };
const lotsWord = (n) => n + ' lot' + (n > 1 ? 's' : '');
const sizeWords = (s, v, lots) => PREM[s] ? `${lotsWord(lots)} (${amt(v)} premium)` : amt(v);

function segDiff(a, b, s) {
  const oa = !!a.r[s], ob = !!b.r[s];
  if (!oa || !ob) return { s, kind: oa ? 'onlyA' : ob ? 'onlyB' : 'none' };
  const at = (v, l) => { const x = E.compute(a, s, v, v, 1, l), y = E.compute(b, s, v, v, 1, l), d = x.total - y.total; return { v, lots: l, x, y, d, sg: Math.abs(d) < TIE ? 0 : Math.sign(d) }; };
  const pts = PREM[s] ? LOT_STEPS.map((l) => at(E.REF[s] * l, l)) : geoSizes(VS_RANGE[s][0], VS_RANGE[s][1]).map((v) => at(v, 1));
  const runs = [];
  pts.forEach((p) => { const r = runs[runs.length - 1]; if (r && r.sg === p.sg) { r.to = p; r.pts.push(p); } else runs.push({ sg: p.sg, from: p, to: p, pts: [p] }); });
  for (let i = 1; i < runs.length; i++) {
    if (PREM[s]) { runs[i].edge = runs[i].from.lots; continue; }
    let L = runs[i - 1].to.v, H = runs[i].from.v; const sg0 = runs[i - 1].sg;
    for (let k = 0; k < 40; k++) { const m = (L + H) / 2; if (at(m, 1).sg === sg0) L = m; else H = m; }
    runs[i].edge = H;
  }
  /* a stretch where one side is ahead by less than ₹3 a trade is treated as level */
  runs.forEach((r) => { if (r.sg !== 0 && Math.max(...r.pts.map((q) => Math.abs(q.d))) < 3) { r.sg = 0; r.minor = true; } });
  const merged = [];
  runs.forEach((r) => { const m = merged[merged.length - 1]; if (m && m.sg === r.sg) { m.to = r.to; m.pts = m.pts.concat(r.pts); m.minor = m.minor || r.minor; } else merged.push(r); });
  const ds = pts.map((p) => p.d);
  return { s, kind: merged.every((r) => r.sg === 0) ? 'same' : 'diff', runs: merged, pts, constant: Math.max(...ds) - Math.min(...ds) < 1, ref: at(E.REF[s], 1), at,
    maxA: Math.max(0, ...pts.map((q) => -q.d)), maxB: Math.max(0, ...pts.map((q) => q.d)) };
}

/* each stretch where one side is cheaper: { side, w: "intraday", range: "under about ₹65,000" } (range '' = every size) */
function winPhrases(D) {
  const w = SEG_WORD[D.s], out = [];
  D.runs.forEach((r, i) => {
    if (r.sg === 0) return;
    const first = i === 0, last = i === D.runs.length - 1;
    let range;
    if (first && last) range = '';
    else if (PREM[D.s]) range = first ? (r.to.lots === 1 ? 'of one lot' : `of up to ${r.to.lots} lots`) : last ? `of ${r.from.lots} lots or more` : `of ${r.from.lots} to ${r.to.lots} lots`;
    else range = first ? `under about ${niceAmt(D.runs[i + 1].edge)}` : last ? `above about ${niceAmt(r.edge)}` : `between about ${niceAmt(r.edge)} and ${niceAmt(D.runs[i + 1].edge)}`;
    out.push({ side: r.sg < 0 ? 'A' : 'B', w, range, text: range ? `${w} orders ${range}` : w });
  });
  return out;
}
/* "delivery at any size and intraday orders under about ₹65,000"; segments sharing a range are merged */
function winText(list) {
  const by = [];
  list.forEach((x) => { let g = by.find((y) => y.range === x.range); if (!g) by.push(g = { range: x.range, ws: [] }); g.ws.push(x.w); });
  by.sort((p, q) => (p.range === '' ? 0 : 1) - (q.range === '' ? 0 : 1));
  return by.map((g) => g.range ? `${listAnd(g.ws)} orders ${g.range}` : `${listAnd(g.ws)} at any size`);
}

/* a round order size inside a stretch, for a worked number */
function sampleIn(D, r) {
  if (PREM[D.s]) return r.pts[Math.floor(r.pts.length / 2)];
  const lo = r.from.v, hi = r.to.v, mid = Math.sqrt(lo * hi);
  const inside = ROUND_SIZES.filter((v) => v >= lo && v <= hi);
  const v = inside.length ? inside.reduce((p, q) => Math.abs(Math.log(q / mid)) < Math.abs(Math.log(p / mid)) ? q : p) : Math.round(mid);
  return D.at(v, 1);
}

function diffBullet(D, a, b, A, B, label) {
  const w = label || SEG_WORD[D.s];
  const ra = ruleProse(a.r[D.s]), rb = ruleProse(b.r[D.s]);
  let t = ra === rb ? `Both charge ${ra}` : `${A} charges ${ra}, ${B} ${rb}`;
  if (D.s === 'del' && a.dp != null && b.dp != null && Math.abs(a.dp - b.dp) >= 0.5) t += `${ra === rb ? ', but' : ', and'} ${a.dp > b.dp ? A : B}’s DP charge is ${inr(Math.abs(a.dp - b.dp))} higher (${inr(Math.max(a.dp, b.dp))} against ${inr(Math.min(a.dp, b.dp))} per sell)`;
  else if (D.s === 'del' && (a.dp == null) !== (b.dp == null)) t += `; ${a.dp == null ? A : B} does not publish a DP charge, so its delivery figures leave it out`;
  t += '. ';
  const sideName = (sg) => sg < 0 ? A : B;
  if (D.runs.length === 1) {
    const r = D.runs[0];
    if (D.constant) t += `That makes ${sideName(r.sg)} ${inr(Math.abs(D.ref.d))} cheaper on every ${w} buy and sell, whatever the size.`;
    else {
      const p0 = D.pts[0], p1 = D.pts[D.pts.length - 1];
      t += `${sideName(r.sg)} is cheaper at every size and the gap ${Math.abs(p1.d) >= Math.abs(p0.d) ? 'widens' : 'narrows'} as orders grow: ${inr(Math.abs(p0.d))} on ${sizeWords(D.s, p0.v, p0.lots)} bought and sold, ${inr(Math.abs(p1.d))} on ${sizeWords(D.s, p1.v, p1.lots)}.`;
    }
    return t;
  }
  const sameCap = a.r[D.s].a != null && a.r[D.s].a === b.r[D.s].a && a.r[D.s].t !== 'lot' && b.r[D.s].t !== 'lot';
  const parts = D.runs.map((r, i) => {
    const first = i === 0, last = i === D.runs.length - 1;
    const range = PREM[D.s] ? (first ? `up to ${lotsWord(r.to.lots)}` : last ? `from ${lotsWord(r.from.lots)} up` : `from ${r.from.lots} to ${lotsWord(r.to.lots)}`)
      : (first ? `under about ${niceAmt(D.runs[i + 1].edge)}` : last ? `above about ${niceAmt(r.edge)}` : `between about ${niceAmt(r.edge)} and ${niceAmt(D.runs[i + 1].edge)}`);
    if (r.sg === 0) return r.minor ? `${range} they are within a couple of rupees of each other` : sameCap && last ? `${range} both hit the ₹${a.r[D.s].a} cap and cost the same` : `${range} they cost the same`;
    const p = sampleIn(D, r);
    return `${range} ${sideName(r.sg)} is cheaper (${inr(Math.abs(p.d))} less on ${sizeWords(D.s, p.v, p.lots)} bought and sold)`;
  });
  return t + cap(parts.join('; ')) + '.';
}

function pairVerdict(p, diffs, yr) {
  const A = p.A.name, B = p.B.name;
  const live = diffs.filter((D) => D.kind === 'diff');
  const eqWins = (side) => winText(live.filter((D) => EQ.includes(D.s)).reduce((acc, D) => acc.concat(winPhrases(D).filter((x) => x.side === side)), []));
  /* currency and commodity: whole segments won outright, or only part of the size range */
  const dvWins = (side) => {
    const ds = live.filter((D) => DERIV.includes(D.s));
    const full = ds.filter((D) => D.runs.length === 1 && winPhrases(D)[0].side === side).map((D) => D.s);
    const part = ds.filter((D) => !full.includes(D.s) && winPhrases(D).some((x) => x.side === side)).map((D) => D.s);
    if (full.length === 4) return ['currency and commodity trades'];
    if (full.length + part.length >= 3) return [full.length >= 2 ? 'most currency and commodity trades' : 'some currency and commodity trades'];
    const out = [];
    if (full.length) out.push(segGroupLabel(full));
    if (part.length) out.push(`some ${segGroupLabel(part)} orders`);
    return out;
  };
  const aw = eqWins('A'), bw = eqWins('B'), ad = dvWins('A'), bd = dvWins('B');
  const eqMax = (k) => Math.max(0, ...diffs.filter((D) => EQ.includes(D.s) && D[k] != null).map((D) => D[k]));
  const never = (X, m) => m < 0.01 ? `${X} is never cheaper` : `${X} is never more than ${inr(m)} a trade cheaper`;
  let t;
  if (aw.length && !bw.length) t = `For stocks and F&O, ${A} is the cheaper of the two: it costs less for ${listGroups(aw)}, and ${never(B, eqMax('maxB'))}.`;
  else if (bw.length && !aw.length) t = `For stocks and F&O, ${B} is the cheaper of the two: it costs less for ${listGroups(bw)}, and ${never(A, eqMax('maxA'))}.`;
  else if (aw.length) t = `Neither wins outright. ${A} costs less for ${listGroups(aw)}; ${B} for ${listGroups(bw)}.`;
  else t = `On stocks and F&O, ${A} and ${B} cost the same${eqMax('maxA') + eqMax('maxB') >= 0.01 ? ', give or take a rupee or two' : ''}.`;
  if (ad.length || bd.length) {
    const lead = !aw.length && !bw.length ? 'The real difference is in currency and commodity: ' : 'In currency and commodity, ';
    t += ' ' + lead + [ad.length ? `${A} is cheaper on ${listGroups(ad)}` : '', bd.length ? `${B} on ${listGroups(bd)}` : ''].filter(Boolean).join(' and ').replace(/^(\w)/, (m) => m) + '.';
    if (!ad.length) t = t.replace(`: ${B} on `, `: ${B} is cheaper on `).replace(`, ${B} on `, `, ${B} is cheaper on `);
  }
  const big = yr.filter((r) => r.d != null).sort((x, y) => Math.abs(y.d) - Math.abs(x.d))[0];
  if (big && Math.abs(big.d) >= 100) t += ` Over a year, the biggest gap is for ${big.pr.label}: ${inr0(Math.abs(big.d))} less at ${big.d < 0 ? A : B}.`;
  else if (big) t += ' Over a year, none of the trading patterns below differ by more than ₹100.';
  const sameEq = diffs.filter((D) => D.kind === 'same' && EQ.includes(D.s)).map((D) => SEG_WORD[D.s]);
  if (sameEq.length && (aw.length || bw.length)) t += ` ${cap(listAnd(sameEq))} cost the same at both.`;
  return t;
}

/* a real stock, traded where the two differ, line by line */
function pairExample(p, diffs, idx) {
  const a = p.A.plans[0], b = p.B.plans[0], A = p.A.name, B = p.B.name;
  const D = diffs.find((x) => x.kind === 'diff' && x.s === 'del') || diffs.find((x) => x.kind === 'diff' && x.s === 'intra');
  if (!D) return '';
  const run = D.runs.find((r) => r.sg !== 0);
  const target = sampleIn(D, run).v;
  const st = STOCK_ROWS.find((x) => x.s === STOCK_ROTA[(idx * 7 + 3) % STOCK_ROTA.length]);
  if (!st || !(st.p > 0) || st.p > target) return '';
  const qty = Math.max(1, Math.round(target / st.p));
  const v = qty * st.p, s = D.s;
  const ca = E.compute(a, s, v, v, 1, 1), cb = E.compute(b, s, v, v, 1, 1), d = ca.total - cb.total;
  const parts = [];
  if (Math.abs((ca.brok + ca.gstBrok) - (cb.brok + cb.gstBrok)) >= 0.01) parts.push('brokerage (with its GST)');
  const dpGap = !ca.dpMissing && !cb.dpMissing && Math.abs(ca.dp - cb.dp) >= 0.01;
  if (dpGap) parts.push('the DP charge');
  const noDp = [[ca, A], [cb, B]].filter(([c]) => c.dpMissing).map(([, n]) => n);
  const said = `Take ${qty} ${st.s} shares at the ${PRICES_DATE} NSE close of ${inr(st.p)}: ${inr(v, 0)}, ${s === 'intra' ? 'bought and sold the same day' : 'bought now and sold later at the same price'}. ${A} charges ${inr(ca.total)} in all and ${B} ${inr(cb.total)}. `
    + (Math.abs(d) < 0.005 ? 'On this exact trade they come out level.' : `STT, stamp duty and exchange fees are the same ${inr(ca.statutory)} at both, so the ${inr(Math.abs(d))} difference comes down ${noDp.length ? 'mostly ' : ''}to ${listAnd(parts)}.`);
  const line = (label, f) => `<tr><th scope="row">${label}</th><td class="num">${inr(f(ca))}</td><td class="num">${inr(f(cb))}</td></tr>`;
  return `<section class="panel" aria-labelledby="vs-ex">
      <h2 id="vs-ex">${qty} ${esc(st.s)} shares at ${esc(A)} and ${esc(B)}</h2>
      <p>${esc(said)}</p>
      <div class="table-scroll"><table class="ex-t gt">
        <thead><tr><th scope="col">${s === 'intra' ? 'Intraday' : 'Delivery'}, line by line</th><th scope="col" class="num">${esc(A)}</th><th scope="col" class="num">${esc(B)}</th></tr></thead>
        <tbody>
          ${line('Brokerage (both orders)', (c) => c.brok)}
          ${line('GST on brokerage (18%)', (c) => c.gstBrok)}
          ${s === 'del' ? `<tr><th scope="row">DP charge on the sell</th><td class="num">${ca.dpMissing ? 'Not published' : inr(ca.dp)}</td><td class="num">${cb.dpMissing ? 'Not published' : inr(cb.dp)}</td></tr>` : ''}
          ${line(s === 'del' ? 'STT (0.1% each side)' : 'STT (0.025% on the sell)', (c) => c.stt)}
          ${line('Exchange and SEBI fees, with GST', (c) => c.txn + c.gstOther)}
          ${line('Stamp duty (buy side)', (c) => c.stamp)}
          <tr class="tot-row"><th scope="row">Total you pay</th><td class="num"><b>${inr(ca.total)}</b></td><td class="num"><b>${inr(cb.total)}</b></td></tr>
        </tbody>
      </table></div>
      ${s === 'del' && noDp.length ? `<p class="fine">${esc(listAnd(noDp))} does not publish a DP charge, so its total leaves that fee out and the real gap is ${ca.dpMissing ? 'smaller' : 'larger'} by that amount.</p>` : ''}
    </section>`;
}

function vsPage(p) {
  const root = '../../';
  const url = SITE_URL + 'compare/' + p.slug + '/';
  const a = p.A.plans[0], b = p.B.plans[0], A = p.A.name, B = p.B.name;
  const idx = pairList.indexOf(p);
  const mod = modPair(p);
  const diffs = E.SEGS.map((s) => segDiff(a, b, s));
  const yr = ACTIVITY.map((pr) => { const ya = yearCost(a, pr), yb = yearCost(b, pr); return { pr, ya, yb, d: ya != null && yb != null ? ya - yb : null }; });
  const verdict = pairVerdict(p, diffs, yr);
  const planNote = (x) => x.plan !== 'Standard' ? ` <small>${esc(x.plan)}</small>` : '';
  /* where they differ */
  const eqDiff = diffs.filter((D) => D.kind === 'diff' && EQ.includes(D.s)), dvDiff = diffs.filter((D) => D.kind === 'diff' && DERIV.includes(D.s));
  const bullets = (list) => {
    const grp = [];
    list.forEach((D) => { const key = diffBullet(D, a, b, A, B, '§'); let x = grp.find((y) => y.key === key); if (!x) grp.push(x = { key, ds: [] }); x.ds.push(D); });
    return grp.map((x) => { const label = segGroupLabel(x.ds.map((D) => D.s)); return `<li><b>${esc(cap(label))}.</b> ${esc(diffBullet(x.ds[0], a, b, A, B, x.ds.length > 1 ? label.replace(' and ', ' or ') : null))}</li>`; }).join('');
  };
  const only = (side) => diffs.filter((D) => D.kind === side).map((D) => SEG_WORD[D.s]);
  const onlyTxt = [only('onlyA').length ? `Only ${A} offers ${listAnd(only('onlyA'))}.` : '', only('onlyB').length ? `Only ${B} offers ${listAnd(only('onlyB'))}.` : ''].filter(Boolean).join(' ');
  const same = diffs.filter((D) => D.kind === 'same');
  const sameRules = same.length && same.every((D) => ruleProse(a.r[D.s]) === ruleProse(b.r[D.s])) ? Array.from(new Set(same.map((D) => ruleProse(a.r[D.s])))) : null;
  const sameTxt = same.length ? `${cap(listAnd(same.map((D) => SEG_WORD[D.s])))} cost the same at both${sameRules && sameRules.length === 1 ? `: each charges ${sameRules[0]} there` : ' at every order size tested'}.` : '';
  /* if one side prices exactly like a third broker, say so: the reader can use that comparison too */
  const twinTxt = [p.A, p.B].map((g) => {
    const other = g === p.A ? p.B : p.A, tw = twinsOf(g).filter((x) => x !== other);
    if (!tw.length) return '';
    const alt = tw.map((x) => pairOf(other, x)).filter(Boolean);
    return `${g.name} prices stocks and F&O exactly like ${listAnd(tw.map((x) => x.name))}, DP charge included, so everything above holds for ${other.name} against ${tw.length > 1 ? 'them' : tw[0].name} too${alt.length ? `; see <a href="${root}compare/${alt[0].slug}/">${esc(alt[0].A.name)} vs ${esc(alt[0].B.name)}</a> for the full table` : ''}.`;
  }).filter(Boolean);
  const amcOf = (x) => /not (on|published)/i.test(x.amc) ? 'not listed on the plan page' : x.amc;
  const amcTxt = a.amc !== b.amc ? `Demat AMC: ${amcOf(a)} at ${A}, ${amcOf(b)} at ${B}. It is billed whether or not you trade, so it is not in the totals above.` : '';
  const diffSec = `<section class="panel prose-s" aria-labelledby="vs-diff">
      <h2 id="vs-diff">Where ${esc(A)} and ${esc(B)} differ</h2>
      ${eqDiff.length ? `<ul class="insights">${bullets(eqDiff)}</ul>` : `<p>On stocks and F&amp;O, nothing: ${esc(A)} and ${esc(B)} cost the same on every equity trade both offer.</p>`}
      ${dvDiff.length ? `<h3>Currency and commodity</h3><ul class="insights">${bullets(dvDiff)}</ul>` : ''}
      ${[sameTxt, onlyTxt, amcTxt].filter(Boolean).map((t) => `<p>${esc(t)}</p>`).concat(twinTxt.map((t) => `<p>${t}</p>`)).join('\n      ')}
    </section>`;
  /* how the gap moves with size, only where it does */
  const movingAll = diffs.filter((D) => D.kind === 'diff' && !D.constant);
  const moving = (movingAll.some((D) => EQ.includes(D.s)) ? movingAll.filter((D) => EQ.includes(D.s)) : movingAll).slice(0, 2);
  const sizeRows = (D) => {
    if (PREM[D.s]) return [1, 5, 20].map((l) => D.at(E.REF[D.s] * l, l));
    const vs = new Set(D.runs.map((r) => sampleIn(D, r).v).concat([E.REF[D.s], Math.min(VS_RANGE[D.s][1], 2500000), ROUND_SIZES.find((v) => v >= VS_RANGE[D.s][0])]));
    return Array.from(vs).sort((x, y) => x - y).map((v) => D.at(v, 1));
  };
  const sizeSec = moving.length ? `<section class="panel" aria-labelledby="vs-size">
      <h2 id="vs-size">How the gap changes with order size</h2>
      <div class="table-scroll"><table class="ex-t gt">
        <thead><tr><th scope="col">Bought and sold</th><th scope="col" class="num">${esc(A)}${planNote(a)}</th><th scope="col" class="num">${esc(B)}${planNote(b)}</th><th scope="col">Cheaper</th></tr></thead>
        <tbody>
          ${moving.map((D) => sizeRows(D).map((q) => { const z = { v: q.v, lots: q.lots }; return `<tr><th scope="row">${E.SEG_LABEL[D.s]}<small>${esc(sizeLabel(D.s, z))}</small></th><td class="num">${inr(q.x.total)}</td><td class="num">${inr(q.y.total)}</td><td>${Math.abs(q.d) < 0.005 ? 'Same' : `<span class="best">${esc(q.d < 0 ? A : B)}</span> by ${inr(Math.abs(q.d))}`}</td></tr>`; }).join('\n          ')).join('\n          ')}
        </tbody>
      </table></div>
    </section>` : '';
  /* a year of trading, only the patterns where they differ */
  const yrDiff = yr.filter((r) => r.d != null && Math.abs(r.d) >= 100).sort((x, y) => Math.abs(y.d) - Math.abs(x.d));
  const yrSame = yr.filter((r) => r.d != null && Math.abs(r.d) < 100);
  const yrNone = yr.filter((r) => r.d == null);
  const yrSec = `<section class="panel prose-s" aria-labelledby="vs-yr">
      <h2 id="vs-yr">Over a year of trading</h2>
      ${yrDiff.length ? `<div class="table-scroll"><table class="ex-t gt yr-t">
        <thead><tr><th scope="col">Trading pattern</th><th scope="col" class="num">${esc(A)}${planNote(a)}</th><th scope="col" class="num">${esc(B)}${planNote(b)}</th><th scope="col">Cheaper</th></tr></thead>
        <tbody>
          ${yrDiff.map((r) => `<tr><th scope="row">${r.pr.name}<small>${esc(r.pr.short)}</small></th><td class="num">${inr0(r.ya)}</td><td class="num">${inr0(r.yb)}</td><td><span class="best">${esc(r.d < 0 ? A : B)}</span> by ${inr0(Math.abs(r.d))}</td></tr>`).join('\n          ')}
        </tbody>
      </table></div>` : ''}
      ${yrSame.length ? `<p>${esc(`For ${listAnd(yrSame.map((r) => r.pr.label))}, a year costs the same at both, within ₹100${yrSame.length === 1 ? ` (${inr0(yrSame[0].ya)})` : ''}.`)}</p>` : ''}
      ${yrNone.length ? `<p>${esc(`No comparison for ${listAnd(yrNone.map((r) => r.pr.label))}: ${yrNone.every((r) => !a.r[r.pr.s]) ? A : yrNone.every((r) => !b.r[r.pr.s]) ? B : 'one of them'} does not offer or publish that segment.`)}</p>` : ''}
      <p class="fine">${YEAR_NOTE} Demat AMC is extra.</p>
    </section>`;
  const rc = (x) => (s) => x.r[s] ? esc(ruleText(x.r[s])) : (x.unl || []).includes(s) ? 'Rate not published' : 'Not offered';
  const cardRows = E.SEGS.map((s) => `<tr><th scope="row">${E.SEG_LABEL[s]}</th><td>${rc(a)(s)}</td><td>${rc(b)(s)}</td></tr>`).join('\n          ')
    + `\n          <tr><th scope="row">DP charge per sell</th><td>${a.dp == null ? 'Not published' : inr(a.dp)}</td><td>${b.dp == null ? 'Not published' : inr(b.dp)}</td></tr>`
    + `\n          <tr><th scope="row">Demat AMC</th><td>${esc(a.amc)}</td><td>${esc(b.amc)}</td></tr>`;
  const extraPlans = [p.A, p.B].filter((g) => g.plans.length > 1).map((g) => `<p class="fine">${esc(g.name)} also offers the ${esc(joinNames(g.plans.slice(1).map((x) => x.plan)))} plan, which changes some of these numbers. <a href="${root}brokers/${g.slug}/">See every ${esc(g.name)} plan</a>.</p>`).join('');
  const aggNote = [a, b].filter((x) => x.src === 'agg').map((x) => `<p class="fine">${esc(x.name)} does not publish its full rate card, so its rates come from comparison sites. Confirm with ${esc(x.name)} before opening an account.</p>`).join('');
  const related = pairList.filter((x) => x !== p && (x.A === p.A || x.B === p.A || x.A === p.B || x.B === p.B)).sort((x, y) => indexedPair(y) - indexedPair(x)).slice(0, 8);
  /* lead with the verdict sentence that names the brokers, so no two comparison pages share a description */
  const vs = verdict.split(/(?<=\.) /);
  const lead = vs[0].includes(A) ? vs[0] : vs.slice(0, 2).join(' ');
  const desc = clip(lead + ' Brokerage, DP and AMC side by side, with real trade costs including STT and GST.', 158);
  const body = `    <header class="bp-head">
      <h1>${esc(A)} vs ${esc(B)}: which is cheaper?</h1>
      <p class="lead verdict">${esc(verdict)}</p>
      ${byline(root, `Updated <time datetime="${mod}">${fmtISODate(mod)}</time> · Rates checked ${RATES_DATE} against ${srcLinks(a)} and ${srcLinks(b)}`)}
    </header>
    ${diffSec}
    ${pairExample(p, diffs, idx)}
    ${sizeSec}
    ${yrSec}
    ${pairStory(p, root)}
    ${miniCalc([a, b], `Try your own trade at ${A} and ${B}`)}
    <section class="panel" aria-labelledby="vs-rc">
      <h2 id="vs-rc">Rate cards side by side</h2>
      <div class="table-scroll"><table class="ex-t gt">
        <thead><tr><th scope="col">Charge</th><th scope="col"><a href="${root}brokers/${p.A.slug}/">${esc(A)}</a>${planNote(a)}</th><th scope="col"><a href="${root}brokers/${p.B.slug}/">${esc(B)}</a>${planNote(b)}</th></tr></thead>
        <tbody>
          ${cardRows}
        </tbody>
      </table></div>
      ${extraPlans}${aggNote}
    </section>
    <section class="panel" aria-labelledby="vs-w">
      <h2 id="vs-w">Fine print from each rate card</h2>
      <div class="two-col">
        <div><h3>${esc(A)}</h3><ul class="notes">${a.notes.map((n) => `<li>${esc(n)}</li>`).join('')}</ul></div>
        <div><h3>${esc(B)}</h3><ul class="notes">${b.notes.map((n) => `<li>${esc(n)}</li>`).join('')}</ul></div>
      </div>
    </section>
    <section class="panel" aria-labelledby="vs-more">
      <h2 id="vs-more">Related comparisons</h2>
      <ul class="cmp-links">${related.map((x) => `<li><a href="${root}compare/${x.slug}/">${esc(x.A.name)} vs ${esc(x.B.name)}</a></li>`).join('')}<li><a href="${root}compare/">All comparisons</a></li></ul>
      <h2 class="h-gap">Full rate cards</h2>
      <ul class="cmp-links"><li><a href="${root}brokers/${p.A.slug}/">${esc(A)} charges</a></li><li><a href="${root}brokers/${p.B.slug}/">${esc(B)} charges</a></li><li><a href="${root}cheapest-broker/">Cheapest broker by segment</a></li></ul>
    </section>`;
  return guidePage({ title: fitTitle(`${A} vs ${B} Brokerage Charges ${YEAR}`), desc, canonical: url, root, body, calc: true, noindex: !indexedPair(p),
    crumbs: [['Compare brokers', root + 'compare/'], [`${A} vs ${B}`, null]], jsonld: [articleLD(`${A} vs ${B}: brokerage charges compared`, url, '2026-10-31', mod), crumbsLD([['Compare brokers', SITE_URL + 'compare/'], [`${A} vs ${B}`, url]])] });
}

function compareHub() {
  const root = '../';
  const url = SITE_URL + 'compare/';
  const by = [];
  pairList.forEach((p) => { let g = by.find((x) => x.g === p.A); if (!g) { g = { g: p.A, items: [] }; by.push(g); } g.items.push(p); });
  const cell = (F, sg) => { const r = F.rows.find((x) => x.s === sg); return r.d == null ? 'Not offered by both' : Math.abs(r.d) < TIE ? 'About the same' : `${esc(r.d < 0 ? F.pA : F.pB)} by ${inr(Math.abs(r.d))}`; };
  const topRows = FEATURED.map((p) => { const F = Object.assign(vsFacts(p), { pA: p.A.name, pB: p.B.name }); return `<tr><th scope="row"><a href="${root}compare/${p.slug}/">${esc(p.A.name)} vs ${esc(p.B.name)}</a></th><td>${cell(F, 'del')}</td><td>${cell(F, 'intra')}</td><td>${cell(F, 'opt')}</td></tr>`; }).join('\n          ');
  const splits = pairList.filter((p) => { const F = vsFacts(p), d = F.rows.find((x) => x.s === 'del').d, o = F.rows.find((x) => x.s === 'opt').d; return d != null && o != null && Math.abs(d) >= TIE && Math.abs(o) >= TIE && Math.sign(d) !== Math.sign(o); });
  const splitSaid = splits.length ? `In ${splits.length} of these ${pairList.length} match-ups, the broker that is cheaper for delivery is the more expensive one for options, which is why every comparison goes segment by segment.` : `Every comparison goes segment by segment, because a broker that is cheap on one kind of trade is not always cheap on another.`;
  const blocks = by.map((x) => `<section class="panel" aria-labelledby="cg-${x.g.slug}"><h2 id="cg-${x.g.slug}">${esc(x.g.name)} compared</h2><ul class="cmp-links">${x.items.map((p) => `<li><a href="${root}compare/${p.slug}/">${esc(p.A.name)} vs ${esc(p.B.name)}</a></li>`).join('')}</ul></section>`).join('\n    ');
  const body = `    <header class="bp-head">
      <h1>Compare brokers head to head</h1>
      <p class="lead">${pairList.length} side-by-side comparisons of India’s most-used brokers: who is cheaper in each segment, what small and large trades really cost with every tax included, and the fees to check before you open an account.</p>
      <p class="checked">Broker rates checked ${RATES_DATE}.</p>
      <a class="cta" href="${root}#calculator">Rank all ${BROKERS.length} plans for any NSE stock</a>
    </header>
    <section class="panel" aria-labelledby="cg-top">
      <h2 id="cg-top">The most-searched match-ups at a glance</h2>
      <p>${esc(splitSaid)}</p>
      <div class="table-scroll"><table class="ex-t gt">
        <thead><tr><th scope="col">Comparison</th><th scope="col">Delivery <small>₹1 lakh buy + sell</small></th><th scope="col">Intraday <small>₹1 lakh buy + sell</small></th><th scope="col">Options <small>₹10,000 premium</small></th></tr></thead>
        <tbody>
          ${topRows}
        </tbody>
      </table></div>
    </section>
    ${blocks}`;
  return guidePage({ title: `Compare Indian Brokers Head to Head (${YEAR}) | ${BRAND}`, desc: `${pairList.length} broker comparisons, including Zerodha vs Groww, Angel One vs Upstox and Dhan vs Zerodha: brokerage, DP and AMC side by side with real trade costs.`, canonical: url, root, body, crumbs: [['Compare brokers', null]], jsonld: [crumbsLD([['Compare brokers', url]])] });
}

/* --- crypto exchange fees --- */
const CRYPTO = JSON.parse(read(path.join(ROOT, 'data', 'crypto.json')));
const CRYPTO_DATE = fmtISODate(istDate(CRYPTO.checkedAt));
function cryptoCosts(v) {
  return CRYPTO.list.filter((e) => e.fee != null).map((e) => {
    const fees = v * e.fee * 1.18 * 2, tds = v * 0.01;
    return { e, fees, tds, total: fees + tds };
  }).sort((a, b) => a.total - b.total);
}
/* --- "How much would you save by switching broker?" --- */
const SW = require(path.join(SRC, 'switch.js'));
const switchSrc = read(path.join(SRC, 'switch.js'));
const SW_V = hash(switchSrc);
const stmtSrc = read(path.join(SRC, 'statement.js'));
const ST_V = hash(stmtSrc);
function switchPage() {
  const root = '../';
  const url = SITE_URL + 'switch/';
  const plans = BROKERS.map((b) => ({ id: b.id, name: b.name, plan: b.plan, slug: groupOf(b).slug, r: b.r, dp: b.dp, amc: b.amc }));
  const start = SW.PRESETS.mix, startId = 'zerodha';
  const opts = plans.slice().sort((a, z) => SW.label(a).localeCompare(SW.label(z))).map((p) => `<option value="${esc(p.id)}"${p.id === startId ? ' selected' : ''}>${esc(SW.label(p))}</option>`).join('');
  const row = (sg) => {
    const a = start[sg.k];
    return `<div class="sw-row"><div class="sw-lab"><b>${sg.label}</b><small>${sg.hint}</small></div>
          <label>Trades a month<input name="${sg.k}n" type="number" inputmode="numeric" min="0" step="1" value="${a[0]}"></label>
          <label>${sg.unit}<input name="${sg.k}v" type="number" inputmode="decimal" min="0" step="any" value="${a[1]}"></label>
          ${sg.lots ? `<label>Lots per trade<input name="${sg.k}l" type="number" inputmode="numeric" min="1" step="1" value="${a[2]}"></label>` : '<span class="sw-pad" aria-hidden="true"></span>'}</div>`;
  };
  /* figures for the FAQ, worked out from today's rate cards */
  const yr = (key) => { const pr = SW.PRESETS[key]; const r = plans.map((p) => SW.yearOf(E.compute, p, pr)).filter((y) => !y.missing.length).map((y) => y.total).sort((a, z) => a - z); return [r[0], r[r.length - 1]]; };
  const [oLo, oHi] = yr('options'), [iLo, iHi] = yr('investor'), [dLo, dHi] = yr('intraday');
  const r0 = (n) => inr(Math.round(n), 0);
  const qa = [
    ['Is it worth switching stock broker to save on charges?', `It depends on how much you trade. For an investor who buys and sells \u20B950,000 of shares four times a month, a year of charges ranges from ${r0(iLo)} to ${r0(iHi)} across the plans DalalScope compares. For an intraday trader doing 20 round trips of \u20B91 lakh a month it ranges from ${r0(dLo)} to ${r0(dHi)}, and for an options trader doing 40 round trips at \u20B910,000 premium from ${r0(oLo)} to ${r0(oHi)}. The more often you trade, the more the choice of broker matters.`],
    ['What does this calculator include?', 'Brokerage on both sides of each trade, 18% GST, STT, exchange transaction charges, the SEBI fee, stamp duty and, when you sell delivery shares, the broker\u2019s DP charge. Demat account maintenance (AMC) is listed separately as each broker publishes it, because it is charged whether or not you trade. Margin interest, pledge fees and account-opening offers are not included.'],
    ['Do I have to move my shares if I open an account with another broker?', 'No. You can keep your existing demat account and its shares, and trade new positions through the new broker. If you do want everything in one place, shares can be moved to the new demat account through your depository (CDSL or NSDL); your current broker may charge a fee for each holding transferred.'],
    ['Can I use my actual trades instead of an estimate?', 'Yes. Download your tradebook or trade history from your broker as a CSV or Excel file and add it on this page, and every order in it is priced at each plan. Same-day buys and sells of a stock count as intraday, the way exchanges treat them, and the DP charge is counted once per stock on each day you sell delivery shares.'],
    ['Can it show how much of my profit went on charges?', 'Yes. With a tradebook added, DalalScope works out the profit on the trades you closed, first in, first out, and shows how much of it went on charges at your broker and at the cheapest plan: STT, exchange fees and stamp duty, which are the same at every broker, and brokerage and DP charges, which are not. Sells of shares bought before the file starts, contracts held to expiry and shares you still hold are left out, along with their charges.'],
    ['Is my tradebook safe to add here?', 'Yes. Your browser reads the file and every calculation runs on your device. Nothing from it is uploaded, stored or sent to DalalScope or anyone else, and once the page has loaded it works with your internet switched off. Like most sites, DalalScope counts page visits, but that never includes your file or your trades. The privacy page lists everything the site does and doesn’t collect.'],
    ['Does DalalScope earn money if I switch?', 'No. DalalScope has no affiliate links and no broker pays to be listed, so the ranking only reflects published charges.'],
  ];
  const data = { plans, site: root, stmt: `${root}assets/statement.js?v=${ST_V}` };
  const body = `    <header class="bp-head">
      <h1>How much would you save by switching broker?</h1>
      <p class="lede">Pick your broker, then add your tradebook or tell us how you trade. DalalScope prices those trades at all ${BROKERS.length} plans, with STT, GST, exchange fees, stamp duty and DP charges included, and shows what you would save.</p>
      ${byline(root, 'Rate cards checked ' + RATES_DATE)}
    </header>
    <section class="panel sw-in" aria-labelledby="sw-h">
      <h2 id="sw-h">Your broker and your trades</h2>
      <form id="sw" class="mc-f sw-f" novalidate>
        <label class="sw-broker">Your broker<select name="broker">${opts}</select></label>
        <div class="sw-up" id="sw-up">
          <div class="sw-up-t"><b>Use your real trades. Privately.</b><span>Add your tradebook or trade history (CSV or Excel) and every order in it is priced at all ${BROKERS.length} plans.</span></div>
          <div class="sw-up-a">
            <label class="sw-btn sw-file">Choose file<input type="file" name="file" accept=".csv,.xlsx,.xls,.txt,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel" multiple></label>
            <span class="sw-or">or drop it here</span>
            <button type="button" class="sw-lnk" data-act="sample">Try a made-up example</button>
          </div>
          <div class="sw-pv" role="note" aria-label="Privacy">
            <p class="sw-pv-h"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4.5 7V5a3.5 3.5 0 0 1 7 0v2" fill="none" stroke="currentColor" stroke-width="1.5"/><rect x="3" y="7" width="10" height="7" fill="none" stroke="currentColor" stroke-width="1.5"/></svg>Your trades never leave your device.</p>
            <ul class="sw-pv-l">
              <li><b>Never uploaded.</b><span>Your browser reads the file right here.</span></li>
              <li><b>Never stored.</b><span>Close the tab and it’s gone.</span></li>
              <li><b>Never tracked.</b><span>Nothing from your file reaches us, our analytics or anyone else.</span></li>
            </ul>
            <p class="sw-pv-p">Don’t take our word for it: once this page has loaded, switch off your internet and add your file. It still works. <a href="${root}privacy/">Our privacy promise</a></p>
          </div>
          <details class="sw-how"><summary>Where to download your tradebook</summary><ul>
            <li><b>Zerodha:</b> Console → Reports → Tradebook. Pick a segment and up to a year, then download CSV. Do it for Equity and for F&amp;O and add both files.</li>
            <li><b>Groww:</b> Profile → Reports → Transaction report → Order history (Excel).</li>
            <li><b>Angel One:</b> Account → Trades and charges → Download trade history.</li>
            <li><b>Upstox:</b> the Trade report under Reports, for a financial year, in Excel.</li>
            <li><b>Other brokers:</b> look for “tradebook”, “trade history” or “trade report” under Reports and pick Excel or CSV. P&amp;L statements and contract notes won’t work.</li>
          </ul></details>
          <div class="sw-msg" id="sw-msg" role="status" aria-live="polite"></div>
        </div>
        <div class="sw-pre"><span class="lab">Or estimate how you trade</span><div class="chips" role="group" aria-label="Example traders">${Object.keys(SW.PRESETS).map((k) => `<button type="button" data-preset="${k}" aria-pressed="${k === 'mix'}">${SW.PRESETS[k].name}</button>`).join('')}</div></div>
        <div class="sw-acts">
          ${SW.SEGS.map(row).join('\n          ')}
        </div>
      </form>
    </section>
    <section class="panel sw-res" aria-labelledby="sw-rh">
      <h2 id="sw-rh">Your result</h2>
      <div id="sw-out" aria-live="polite">${SW.render(E.compute, plans, startId, start, root)}</div>
      <p class="fine">Trading charges only, at each broker\u2019s published rates today. Your contract note is the final word. This is a cost comparison, not investment advice.</p>
      <script type="application/json" id="sw-data">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>
    </section>
    ${faqBlock(qa)}`;
  const jsonld = [
    { '@context': 'https://schema.org', '@type': 'WebApplication', name: 'Broker switch savings calculator', url, applicationCategory: 'FinanceApplication', operatingSystem: 'Any', isAccessibleForFree: true, offers: { '@type': 'Offer', price: '0', priceCurrency: 'INR' }, publisher: { '@id': SITE_URL + '#org' }, description: 'Prices a year of your trades at ' + BROKERS.length + ' Indian broker plans and shows how much you would save by switching.' },
    crumbsLD([['Switch savings calculator', url]]), faqLD(qa)];
  return guidePage({ title: `Broker Switch Savings Calculator for India | ${BRAND}`, desc: `Add your tradebook or how you trade and see a year of charges at all ${BROKERS.length} Indian broker plans, with STT, GST and DP charges, and what you\u2019d save by switching.`, canonical: url, root, jsonld, body, crumbs: [['Switch savings calculator', null]],
    scripts: `\n<script src="${root}assets/engine.js?v=${ENG_V}" defer></script>\n<script src="${root}assets/switch.js?v=${SW_V}" defer></script>\n<script src="${root}assets/statement.js?v=${ST_V}" defer></script>` });
}

function cryptoPage() {
  const root = '../';
  const url = SITE_URL + 'crypto/';
  const big = cryptoCosts(100000), small = cryptoCosts(10000);
  const lo = big[0], hi = big[big.length - 1];
  const unpub = CRYPTO.list.filter((e) => e.fee == null);
  const lead = `On a \u20B91 lakh buy and sell, published trading fees with GST run from ${inr(lo.fees)} at ${lo.e.name} to ${inr(hi.fees)} at ${hi.e.name} \u2014 and on top of that, every exchange must deduct 1% TDS (${inr(1000)}) when you sell, whichever you use. The TDS is not a fee: you claim it back against your income tax.`;
  const rows = big.map((r, i) => {
    const sm = small.find((x) => x.e === r.e);
    return `<tr${i === 0 ? ' class="win"' : ''}><td class="num rk">${i + 1}</td><th scope="row">${esc(r.e.name)}<small>${esc(r.e.feeLabel)}</small></th><td class="num c-s">${inr(sm.fees)}</td><td class="num"><b>${inr(r.fees)}</b></td><td class="num c-s">${inr(r.tds)}</td><td class="num">${inr(r.total)}</td></tr>`;
  }).join('\n          ');
  const unpubRows = unpub.map((e) => `<tr><td class="num rk">\u2014</td><th scope="row">${esc(e.name)}<small>${esc(e.feeLabel)}</small></th><td class="cx-note" colspan="4">Fee shown on the order screen; part of the cost sits in the spread</td></tr>`).join('\n          ');
  const cards = CRYPTO.list.map((e) => `<section class="panel" aria-labelledby="cx-${e.id}">
      <h2 id="cx-${e.id}">${esc(e.name)}</h2>
      <div class="table-scroll"><table class="ex-t gt"><tbody>
        <tr><th scope="row">Spot trading fee</th><td>${esc(e.feeLabel)}</td></tr>
        <tr><th scope="row">GST on the fee</th><td>${e.fee != null ? '18%, on top of the fee' : '18% on whatever fee is charged'}</td></tr>
        <tr><th scope="row">INR deposit</th><td>${esc(e.inrDeposit)}</td></tr>
        <tr><th scope="row">INR withdrawal</th><td>${esc(e.inrWithdrawal)}</td></tr>
      </tbody></table></div>
      <ul class="notes">${e.notes.map((n) => `<li>${esc(n)}</li>`).join('')}</ul>
      <p class="fine">Source: <a href="${esc(e.src)}" target="_blank" rel="noopener">official fee page</a>, checked ${CRYPTO_DATE}.</p>
    </section>`).join('\n    ');
  const qa = [
    ['Which crypto exchange has the lowest fees in India?', `Among exchanges that publish their rates, ${lo.e.name} charges the lowest spot fee (${lo.e.feeLabel}): ${inr(lo.fees)} in fees and GST on a \u20B91 lakh buy and sell. ${hi.e.name} charges ${hi.e.feeLabel}, which comes to ${inr(hi.fees)} on the same trade. Checked ${CRYPTO_DATE}.`],
    ['Is the 1% TDS a fee?', 'No. Under section 194S, 1% of every sell is deducted at source and deposited against your PAN, like TDS on salary. You claim it back when you file your return, so it is a cash-flow cost, not money lost \u2014 but it does come out of every sell, at every exchange, on top of trading fees.'],
    ['How is crypto taxed in India?', 'Gains on crypto (virtual digital assets) are taxed at a flat 30% plus 4% cess, with no deduction except the cost of acquisition. Losses cannot be set off against other income or other crypto gains, and cannot be carried forward. This tax usually dwarfs the difference in exchange fees.'],
    ['Why do crypto trades cost more than stock trades?', 'A \u20B91 lakh delivery trade in stocks costs \u20B9233\u2013930 all-in at the brokers we track. The same value traded in crypto costs ' + inr(lo.total) + '\u2013' + inr(hi.total) + ' once fees, GST and the 1% TDS deduction are counted \u2014 and crypto gains are then taxed at 30% with no loss set-off, against 12.5% long-term capital gains for equity.']
  ];
  const body = `    <header class="bp-head">
      <h1>Crypto exchange fees in India</h1>
      <p class="lead">${esc(lead)}</p>
      <p class="checked">Rates checked ${CRYPTO_DATE} against each exchange\u2019s official fee page. FIU-registered exchanges only.</p>
      <a class="cta" href="${root}">Compare stock broker charges</a>
    </header>
    <section class="panel" aria-labelledby="cx-rank">
      <h2 id="cx-rank">What a round trip really deducts</h2>
      <p class="sub">One buy and one sell at the same price, market orders. \u201CFees + GST\u201D is what the exchange keeps; TDS is deducted on the sell and claimable against your income tax.</p>
      <div class="table-scroll"><table class="ex-t gt cx-t">
        <thead><tr><th scope="col" class="num">#</th><th scope="col">Exchange and spot fee</th><th scope="col" class="num c-s">Fees + GST on \u20B910,000</th><th scope="col" class="num">Fees + GST on \u20B91 lakh</th><th scope="col" class="num c-s">TDS on the \u20B91 lakh sell</th><th scope="col" class="num">Total deducted</th></tr></thead>
        <tbody>
          ${rows}
          ${unpubRows}
        </tbody>
      </table></div>
      <p class="fine">Fee tiers above assume a regular user below each exchange\u2019s volume threshold, paying fees in INR (no token discounts). Spreads are extra and vary by pair and moment.</p>
    </section>
    <section class="panel prose-s" aria-labelledby="cx-tax"><h2 id="cx-tax">The costs no exchange controls</h2>
      <p>Three costs are identical everywhere: <b>1% TDS</b> on every sell under section 194S (claimable in your return); <b>18% GST</b> on whatever fee the exchange charges; and <b>30% tax plus 4% cess</b> on gains, with no loss set-off. An exchange can only compete on its own fee and its spread \u2014 which is why the fee table above, small as the numbers look next to the taxes, is still the only part you can choose.</p>
    </section>
    ${cards}
    ${faqBlock(qa)}
    <section class="panel" aria-labelledby="cx-more">
      <h2 id="cx-more">Trading stocks too?</h2>
      <ul class="cmp-links"><li><a href="${root}">Brokerage calculator</a></li>${CHEAP.map((c) => `<li><a href="${root}${cheapUrl(c)}">Cheapest for ${esc(c.tile)}</a></li>`).join('')}<li><a href="${root}compare/">Compare brokers</a></li></ul>
    </section>`;
  const rankLD = { '@context': 'https://schema.org', '@type': 'ItemList', name: 'Indian crypto exchanges by published spot fee', itemListOrder: 'https://schema.org/ItemListOrderAscending', numberOfItems: big.length, itemListElement: big.map((r, i) => ({ '@type': 'ListItem', position: i + 1, name: r.e.name })) };
  return guidePage({ title: `Crypto Exchange Fees in India Compared (${YEAR}) | ${BRAND}`, desc: `What a \u20B91 lakh crypto trade really deducts at ${joinNames(big.map((r) => r.e.name))}: trading fees, 18% GST and the 1% TDS, from each exchange\u2019s official fee page.`, canonical: url, root, body,
    crumbs: [['Crypto exchange fees', null]], jsonld: [articleLD('Crypto Exchange Fees in India Compared', url, '2026-11-16', latestDate('2026-11-17', istDate(CRYPTO.checkedAt))), rankLD, crumbsLD([['Crypto exchange fees', url]]), faqLD(qa)] });
}

/* ---------- hidden charges: every plan's fees outside brokerage on one page ---------- */
function hiddenChargesPage() {
  const root = '../', url = SITE_URL + HIDDEN_URL, S = EXTRA_STATS;
  const gOf = (b) => groups.find((g) => g.plans.includes(b));
  const rng = (k, lo) => { lo = lo == null ? S[k].min : lo; return k === 'mtf' || k === 'dpc' ? `${lo}% to ${S[k].max}% a year` : `₹${lo} to ₹${S[k].max}`; };
  const paidMin = (k) => S[k].vals.find((v) => v > 0);
  const isAre = (a) => (a.length > 1 ? 'are' : 'is');
  const at = (k, v) => S[k].listed.filter((b) => EXTRA_NUM[k](b.extra[k]) === v).map(fullName);
  const free = (k) => S[k].listed.filter((b) => exFree(b.extra[k])).map(fullName);
  const lead = `A brokerage calculator stops at the order. These fees don’t. Across the ${BROKERS.length} plans we track, the DP charge on a sale runs from ${inrZ(DP_VALS[0])} to ${inr(DP_VALS[DP_VALS.length - 1])}, call & trade costs ${rng('callTrade')} an order where it is listed, an auto square-off ${rng('sqoff')}, and margin trading (MTF) interest starts anywhere from ${S.mtf.min}% to ${S.mtf.max}% a year.`;
  const dpAt = (v) => BROKERS.filter((b) => b.dp === v).map(fullName);
  const baseTiles = `<div><dt>DP charge per sell</dt><dd><b>${inrZ(DP_VALS[0])} to ${inr(DP_VALS[DP_VALS.length - 1])}</b><small>Typical ${inr(median(DP_VALS))} · listed by ${DP_VALS.length} of ${BROKERS.length}</small></dd></div><div><dt>Demat AMC</dt><dd><b>₹0 at ${AMC_VALS.filter((v) => v === 0).length} of ${AMC_VALS.length}</b><small>Up to ₹${AMC_VALS[AMC_VALS.length - 1]} a year · ${BROKERS.length - AMC_VALS.length} are slab-based, one-time or unlisted</small></dd></div>`;
  const tiles = baseTiles + EXTRA_ROWS.map(([k, l]) => {
    const st = S[k], n = st.listed.length;
    const v = k === 'open' ? `Free at ${st.free} of ${n}` : k === 'pledge' ? `${n} of ${BROKERS.length} list a fee` : rng(k);
    const sub = k === 'open' || k === 'pledge' ? `${BROKERS.length - n} plans do not list it` : `Typical ${exFmt(k, st.med)}${k === 'mtf' ? ' (starting rate)' : ''} · listed by ${n} of ${BROKERS.length}`;
    return `<div><dt>${esc(l)}</dt><dd><b>${esc(v)}</b><small>${esc(sub)}</small></dd></div>`;
  }).join('');
  const list = BROKERS.slice().sort((a, z) => fullName(a).localeCompare(fullName(z)));
  const rows = list.map((b) => {
    const x = b.extra || {}, g = gOf(b);
    const none = EXTRA_ROWS.every(([k]) => !x[k]);
    const base = `<td${b.dp == null ? ' class="na"' : ''}>${b.dp == null ? 'Not published' : esc(inrZ(b.dp))}</td><td${amcText(b) ? '' : ' class="na"'}>${amcText(b) ? esc(b.amc) : 'Not published'}</td>`;
    const cells = base + (none ? `<td class="na" colspan="${EXTRA_ROWS.length}">The charges page could not be opened when we checked</td>` : EXTRA_ROWS.map(([k]) => x[k] ? `<td>${esc(x[k])}</td>` : `<td class="na">Not listed</td>`).join(''));
    return `<tr><th scope="row"><a href="${root}brokers/${g.slug}/">${esc(g.name)}</a>${g.plans.length > 1 || b.plan !== 'Standard' ? `<small>${esc(b.plan)}</small>` : ''}${x.src ? `<small><a href="${esc(x.src)}" target="_blank" rel="noopener">source</a></small>` : ''}</th>${cells}</tr>`;
  }).join('\n          ');
  const tips = [
    ['open', 'Most plans here open accounts free. Where there is a fee, it is usually taken once, from your first pay-in.'],
    ['callTrade', 'Use the app or website. Keep the dealer line for when the app is down; at ₹50 an order, a few calls cost more than a month of flat-fee brokerage.'],
    ['sqoff', 'Close intraday and margin positions yourself before the broker’s cut-off time. The square-off fee is charged on top of the normal brokerage for the closing order.'],
    ['pledge', 'Most brokers charge per stock (ISIN) per request, so pledging ten small holdings costs ten fees. Some charge again to unpledge.'],
    ['mtf', 'MTF interest runs every day the position stays open, so a long hold can cost more than all your brokerage. Many brokers use slabs: the rate shown is the starting one, and it often rises with the amount you borrow.'],
    ['dpc', 'Keep enough cash in the account for charges and margin calls. A debit of a few days costs little, but at 15% to 24% a year it adds up if left.'],
  ].map(([k, t]) => `<li><b>${esc(EXTRA_LABEL[k])}.</b> ${esc(EXTRA_ROWS.find((r) => r[0] === k)[2])} ${esc(t)}</li>`).join('');
  const qa = [
    ['Which brokers charge nothing for call and trade?', `${free('callTrade').length ? listAnd(free('callTrade')) + ' list call & trade as free.' : 'None of the plans here list call & trade as free.'} Where it is charged, it runs from ${rng('callTrade', paidMin('callTrade'))} an order, and ${exFmt('callTrade', S.callTrade.med)} is typical. ${BROKERS.length - S.callTrade.listed.length} of the ${BROKERS.length} plans do not list it on their charges page.`],
    ['What does an auto square-off cost?', `From ${rng('sqoff')} an order at the ${S.sqoff.listed.length} plans that list it, usually plus GST. The lowest ${isAre(at('sqoff', S.sqoff.min))} ${listAnd(at('sqoff', S.sqoff.min))}; the highest ${isAre(at('sqoff', S.sqoff.max))} ${listAnd(at('sqoff', S.sqoff.max))}. You avoid it by closing the position yourself before the broker’s cut-off.`],
    ['Which broker has the lowest MTF interest rate?', `By starting rate, ${listAnd(at('mtf', S.mtf.min))} at about ${S.mtf.min}% a year, against ${S.mtf.med}% for a typical plan here. Many brokers charge more as the amount you borrow grows, so check the slab for your amount before you compare.`],
    ['Which broker has the lowest DP charge?', `${listAnd(dpAt(DP_VALS[0]))} ${dpAt(DP_VALS[0]).length > 1 ? 'have' : 'has'} the lowest DP charge here, at ${inrZ(DP_VALS[0])} per sell. ${inr(median(DP_VALS))} is typical, and the highest is ${listAnd(dpAt(DP_VALS[DP_VALS.length - 1]))} at ${inr(DP_VALS[DP_VALS.length - 1])}. It is charged once per stock on each day you sell from your demat, so it matters most to investors who sell small amounts often.`],
    ['Are these all the charges I pay?', `No. Brokerage, GST, STT, exchange and SEBI fees and stamp duty are in our calculator and on each broker’s page. This page covers the broker fees outside the order: DP charges, demat AMC, account opening, call & trade, auto square-off, pledge, MTF interest and late-payment interest.`],
  ];
  const body = `    <header class="bp-head">
      <h1>Hidden broker charges in India</h1>
      <p class="lead">${esc(lead)}</p>
      ${byline(root, `Each figure is from the broker’s own charges page, checked ${fmtISODate(EXTRA_CHECKED)}`)}
      <a class="cta" href="${root}#calculator">Work out brokerage and taxes in the calculator</a>
    </header>
    <section class="panel" aria-labelledby="hc-sum">
      <h2 id="hc-sum">The fees at a glance</h2>
      <dl class="facts hc-sum">${tiles}</dl>
      <p class="fine">DP charges include GST. Other rupee ranges are per order, before GST where the broker adds it. Interest rates are a year; daily rates are converted at 365 days.</p>
    </section>
    <section class="panel" aria-labelledby="hc-all">
      <h2 id="hc-all">Every plan, fee by fee</h2>
      <p class="sub">As each broker words it. “Not listed” means the charges page does not mention the fee, not that it is free.</p>
      <div class="table-scroll"><table class="ex-t gt hc-t">
        <thead><tr><th scope="col">Broker</th><th scope="col">DP charge per sell</th><th scope="col">Demat AMC</th>${EXTRA_ROWS.map(([, l]) => `<th scope="col">${esc(l)}</th>`).join('')}</tr></thead>
        <tbody>
          ${rows}
        </tbody>
      </table></div>
    </section>
    <section class="panel prose-s" aria-labelledby="hc-what">
      <h2 id="hc-what">What each fee is, and how to avoid it</h2>
      <ul class="notes">${tips}</ul>
    </section>
    ${faqBlock(qa)}
    <section class="panel" aria-labelledby="hc-more">
      <h2 id="hc-more">Compare the brokerage too</h2>
      <ul class="cmp-links"><li><a href="${root}">Brokerage calculator</a></li>${CHEAP.map((c) => `<li><a href="${root}${cheapUrl(c)}">Cheapest for ${esc(c.tile)}</a></li>`).join('')}<li><a href="${root}compare/">Compare brokers</a></li><li><a href="${root}switch/">Switch savings calculator</a></li></ul>
    </section>`;
  return guidePage({ title: fitTitle(`Hidden Broker Charges in India Compared (${YEAR})`), desc: `DP charges, demat AMC, call & trade, auto square-off, pledge and MTF interest at ${BROKERS.length} Indian broker plans, from each broker’s own charges page.`, canonical: url, root, body,
    crumbs: [['Hidden broker charges', null]], jsonld: [articleLD('Hidden Broker Charges in India Compared', url, '2026-12-30', latestDate('2026-12-30', istDate(status.ratesUpdatedAt || status.ratesCheckedAt || new Date().toISOString()))), crumbsLD([['Hidden broker charges', url]]), faqLD(qa)] });
}

/* home page section linking into the guides */
function guidesSection(root) {
  const tiles = CHEAP.map((c) => { const f = segFacts(c.segs[0]); return `<li><a class="g-tile panel" href="${root}${cheapUrl(c)}"><span class="g-k">Cheapest for ${esc(c.tile)}</span><b>${esc(namesOf(f.win, 2))}</b><span class="g-v">${inr(f.win[0].c.total)} on ${esc(SHORT_EX[f.s])}</span></a></li>`; }).join('');
  return `  <section class="guides" id="guides" aria-labelledby="gd-h">
    <div class="sec-head"><h2 id="gd-h">Cheapest broker by segment</h2><p>Who costs least right now on a typical trade, with every tax and fee included. Rankings update whenever a broker changes its rates.</p></div>
    <ul class="g-grid">${tiles}</ul>
    <a class="g-cta panel" href="${root}switch/"><span class="g-k">Already have a broker?</span><b>See how much you’d save by switching</b><span class="g-v">Pick your broker and how you trade. A year of your charges at all ${BROKERS.length} plans, side by side.</span></a>
    <nav aria-label="Popular comparisons"><p class="foot-h">Popular comparisons</p><ul class="cmp-links">${FEATURED.map((p) => `<li><a href="${root}compare/${p.slug}/">${esc(p.A.name)} vs ${esc(p.B.name)}</a></li>`).join('')}<li><a href="${root}compare/">All ${pairList.length} comparisons</a></li><li><a href="${root}crypto/">Crypto exchange fees</a></li></ul></nav>
  </section>`;
}

function rssFeed() {
  const items = (newsDoc.items || []).slice(0, 40).map((n) => `  <item>
    <title>${esc(n.who + ': ' + n.title)}</title>
    <link>${esc(n.srcUrl)}</link>
    <guid isPermaLink="false">dalalscope-${esc(n.id)}</guid>
    <pubDate>${new Date(n.d + 'T12:00:00+05:30').toUTCString()}</pubDate>
    <category>${esc(n.tag)}</category>
    <description>${esc(n.body + ' (Source: ' + n.srcName + ')')}</description>
  </item>`).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
<channel>
  <title>DalalScope broker news</title>
  <link>${esc(SITE_URL)}</link>
  <atom:link href="${esc(SITE_URL)}feed.xml" rel="self" type="application/rss+xml"/>
  <description>Pricing changes, new products and SEBI rules that change what Indian traders pay their brokers.</description>
  <language>en-IN</language>
  <lastBuildDate>${new Date(status.newsUpdatedAt || Date.now()).toUTCString()}</lastBuildDate>
${items}
</channel>
</rss>
`;
}

/* ---------- write ---------- */
if (PREVIEW) {
  fs.writeFileSync(PREVIEW, buildHome(true));
  console.log('preview', PREVIEW);
  process.exit(0);
}
fs.rmSync(OUT, { recursive: true, force: true });
/* announcement ribbon: site.config.json "announcement" {id, label, text, href, until}; drops itself after "until" (builds run every two hours) */
const IST_TODAY = new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
const inWindow = (x) => x && (!x.from || IST_TODAY >= x.from) && (!x.until || IST_TODAY <= x.until);
/* first announcement whose dates cover today (IST) */
const ANN = (CONFIG.announcements || [CONFIG.announcement]).filter((a) => a && a.text && a.href && inWindow(a))[0] || null;
/* seasonal decorations (src/season.js) while today is inside the window; the script re-checks the dates itself */
const SEASON = inWindow(CONFIG.season) ? CONFIG.season : null;
const seasonSrc = SEASON ? read(path.join(SRC, 'season.js')) : '';
const SEASON_V = SEASON ? hash(seasonSrc) : '';
function annRibbon(root, rel) {
  if (!ANN || rel === ANN.href.replace(/\/?$/, '/') + 'index.html') return '';
  const id = JSON.stringify(String(ANN.id || ANN.href));
  return `<aside class="ann" id="ann" aria-label="Site update">
  <a class="ann-a" href="${root}${ANN.href}"><span class="ann-tag">${esc(ANN.label || 'New')}</span><span class="ann-t">${esc(ANN.text)}<span class="ann-go" aria-hidden="true">\u2192</span></span></a>
  <button type="button" class="ann-x" aria-label="Dismiss this update"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg></button>
</aside>
<script>(function(){var a=document.getElementById('ann'),k='ds-ann',v=${id.replace(/</g, '\\u003c')};try{if(localStorage.getItem(k)===v){a.hidden=true;return}}catch(e){}a.querySelector('.ann-x').onclick=function(){a.hidden=true;try{localStorage.setItem(k,v)}catch(e){}}})();</script>`;
}
function cookieBanner(root) {
  return `<div class="ck" id="ck" role="region" aria-label="Cookie choice" hidden>
  <div class="ck-in">
    <p class="ck-h">Cookies, only if you say so.</p>
    <p class="ck-t">We\u2019d like Google Analytics to see which pages help. It sets cookies. Everything works the same either way, and your trades never leave your device. <a href="${root}privacy/">Privacy</a></p>
    <p class="ck-s" aria-live="polite"></p>
    <div class="ck-b"><button type="button" class="ck-y">Allow analytics</button><button type="button" class="ck-n">No thanks</button></div>
  </div>
</div>
<script>(function(){var b=document.getElementById('ck'),C=window.dsConsent;if(!b||!C)return;var st=b.querySelector('.ck-s');function show(re){var v=C.get();st.textContent=re&&v?(v==='yes'?'Right now Google Analytics is allowed.':'Right now Google Analytics is off.'):'';b.hidden=false}function done(v){C.set(v);b.hidden=true;try{dispatchEvent(new Event('ds-consent'))}catch(e){}}if(!C.get())show(false);b.querySelector('.ck-y').onclick=function(){done('yes')};b.querySelector('.ck-n').onclick=function(){done('no')};document.addEventListener('click',function(e){var o=e.target.closest&&e.target.closest('[data-ck-open]');if(!o)return;e.preventDefault();show(true);b.querySelector('.ck-y').focus()})})();</script>`;
}
const w = (rel, s) => {
  if (CONSENT && rel.endsWith('.html') && !/<meta name="robots" content="noindex[^"]*">\s*<meta http-equiv="refresh"/.test(s)) {
    const r = /<body[^>]*data-root="([^"]*)"/.exec(s);
    s = s.replace(/<\/body>/, cookieBanner(r ? r[1] : rel === '404.html' ? SITE_URL : '../'.repeat(rel.split('/').length - 1)) + '\n</body>');
  }
  if (SEASON && rel.endsWith('.html')) {
    const r = /<body[^>]*data-root="([^"]*)"/.exec(s);
    const root = r ? r[1] : rel === '404.html' ? SITE_URL : '../'.repeat(rel.split('/').length - 1);
    s = s.replace(/<\/body>/, `<script src="${root}assets/season.js?v=${SEASON_V}" data-from="${SEASON.from}" data-until="${SEASON.until}" defer></script>\n</body>`);
  }
  if (ANN && rel.endsWith('.html')) {
    s = s.replace(/<body([^>]*)>/, (m, attrs) => {
      const r = /data-root="([^"]*)"/.exec(attrs);
      return m + '\n' + annRibbon(r ? r[1] : SITE_URL, rel);
    });
  }
  const f = path.join(OUT, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, s);
};
w('index.html', buildHome(false));
w('assets/site.css', css);
w('assets/app.js', appJs);
for (const f of fs.readdirSync(path.join(ROOT, 'assets'))) fs.copyFileSync(path.join(ROOT, 'assets', f), path.join(OUT, 'assets', f));
/* browsers and Googlebot ask for /favicon.ico at the site root whatever the <link rel=icon> says */
if (fs.existsSync(path.join(ROOT, 'assets', 'favicon.ico'))) fs.copyFileSync(path.join(ROOT, 'assets', 'favicon.ico'), path.join(OUT, 'favicon.ico'));
for (const f of fs.readdirSync(DATA)) if (f.endsWith('.json')) w('data/' + f, read(path.join(DATA, f)));
groups.forEach((g) => w('brokers/' + g.slug + '/index.html', brokerPage(g)));
w('assets/engine.js', engineAsset);

/* ---------- broker charges report: a citable summary built from the live data ---------- */
function barChart(rows, opt) {
  /* rows: [{label, tax, broker}] in display order; stacked horizontal bars, taxes first */
  const W = 560, L = 112, R = 58, rowH = 26, top = 8, max = Math.max.apply(null, rows.map((r) => r.tax + r.broker)) * 1.02;
  const H = top + rows.length * rowH + 30, sx = (v) => (W - L - R) * v / max;
  const hot = opt.hot;
  const bars = rows.map((r, i) => {
    const y = top + i * rowH, t = r.tax + r.broker, c = r.broker > hot ? '#f59e0b' : '#22d3ee';
    return `<text x="${L - 8}" y="${y + 17}" text-anchor="end" font-size="14" fill="currentColor">${esc(r.label)}</text>`
      + `<rect x="${L}" y="${y + 4}" width="${sx(r.tax).toFixed(1)}" height="18" fill="#64748b" opacity="0.55"/>`
      + `<rect x="${(L + sx(r.tax)).toFixed(1)}" y="${y + 4}" width="${sx(r.broker).toFixed(1)}" height="18" fill="${c}"/>`
      + `<text x="${(L + sx(t) + 6).toFixed(1)}" y="${y + 17}" font-size="14" font-weight="700" fill="currentColor">${inr(t, 0)}</text>`;
  }).join('');
  const ly = top + rows.length * rowH + 18;
  return `<figure class="rpt-fig" style="margin:1em 0"><div style="overflow-x:auto"><svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="${esc(opt.aria)}" style="max-width:${W}px;min-width:460px;font-family:inherit">${bars}`
    + `<rect x="${L}" y="${ly - 10}" width="12" height="12" fill="#64748b" opacity="0.55"/><text x="${L + 18}" y="${ly}" font-size="13" fill="currentColor" opacity="0.8">Taxes and fees (same everywhere)</text>`
    + `<rect x="${L + 250}" y="${ly - 10}" width="12" height="12" fill="#22d3ee"/><rect x="${L + 264}" y="${ly - 10}" width="12" height="12" fill="#f59e0b"/><text x="${L + 282}" y="${ly}" font-size="13" fill="currentColor" opacity="0.8">Broker’s charges</text></svg></div>`
    + `<figcaption>${opt.caption}</figcaption></figure>`;
}

function reportPage() {
  const root = '../';
  const url = SITE_URL + 'report/';
  const ym = RATES_DATE.split(' ').slice(1).join(' ');
  /* one plan per broker: its first (default) plan, with an official rate card and a published DP charge */
  const mains = groups.map((g) => g.plans[0]);
  const deliv = (v) => mains.map((b) => ({ b, c: E.compute(b, 'del', v, v, 1, 1) })).filter((r) => r.c && r.b.src !== 'agg' && !r.c.dpMissing).sort((a, z) => a.c.total - z.c.total);
  const small = deliv(10000), big = deliv(100000);
  const tax10 = small[0].c.statutory, tax1L = big[0].c.statutory;
  const pct = (x, v) => (x / v * 100).toFixed(2).replace(/0$/, '') + '%';
  const s0 = small[0], sN = small[small.length - 1], b0 = big[0], bN = big[big.length - 1];
  const freeDel = big.filter((r) => r.c.brok === 0).map((r) => r.b.name);
  const flat20 = small.filter((r) => Math.abs(r.c.brok - 40) < 0.01).map((r) => r.b.name);
  const chartRows = (rs) => rs.map((r) => ({ label: r.b.name, tax: r.c.statutory, broker: r.c.brokerSide }));
  /* dated price changes, newest first */
  const changes = [];
  Object.keys(HIST).forEach((n) => (HIST[n].changes || []).forEach((c) => { if (c.d >= '2024-01') changes.push({ n, c }); }));
  changes.sort((a, z) => (z.c.d > a.c.d ? 1 : -1));
  const changeLis = changes.map(({ n, c }) => `<li style="margin:0 0 1em"><b><time datetime="${esc(c.d)}">${histDate(c.d)}</time> · ${esc(n)}.</b> ${esc(c.text)}${c.src ? ' <span class="fine">Source: ' + srcLink(c.src[0], c.src[1]) + '.</span>' : ''}</li>`).join('\n        ');
  /* a year of charges per trader type: cheapest, two popular brokers, dearest */
  const pick = (id) => BROKERS.find((b) => b.id === id);
  const yRows = ACTIVITY.map((pr) => {
    const rows = YEAR_ROWS[pr.id].filter((r) => r.b.src !== 'agg'), lo = rows[0], hi = rows[rows.length - 1];
    const at = (b) => { const r = b && rows.find((x) => x.b === b); return r ? inr0(r.y) : '—'; };
    return `<tr><th scope="row">${esc(pr.name)}<span style="display:block;font-size:.85em;font-weight:400;opacity:.75">${esc(pr.short)}</span></th><td>${inr0(lo.y)}<span style="display:block;font-size:.85em;font-weight:400;opacity:.75">${esc(fullName(lo.b))}</span></td><td>${at(pick('zerodha'))}</td><td>${at(pick('groww'))}</td><td>${inr0(hi.y)}<span style="display:block;font-size:.85em;font-weight:400;opacity:.75">${esc(fullName(hi.b))}</span></td></tr>`;
  }).join('\n          ');
  const opt = ACTIVITY.find((p) => p.id === 'opt'), optRows = YEAR_ROWS.opt.filter((r) => r.b.src !== 'agg');
  const opt20 = optRows.find((r) => r.b.id === 'zerodha');
  const findings = [
    `<li><b>Small trades are where broker choice matters most.</b> Buying and selling ₹10,000 of shares costs ${inr(s0.c.total, 0)} at ${esc(s0.b.name)} and ${inr(sN.c.total, 0)} at ${esc(sN.b.name)}: ${pct(s0.c.total, 10000)} versus ${pct(sN.c.total, 10000)} of the trade. Taxes and exchange fees are only ${inr(tax10, 0)} of that, everywhere.</li>`,
    `<li><b>At ₹1 lakh the gap looks smaller in percentage terms.</b> The same trade at ₹1 lakh costs ${inr(b0.c.total, 0)} to ${inr(bN.c.total, 0)}, of which ${inr(tax1L, 0)} is tax. Most comparisons use this size, which hides what flat fees do to small orders.</li>`,
    flat20.length ? `<li><b>₹20 delivery fees fall hardest on small investors.</b> At ${esc(joinNames(flat20))}, even a ₹10,000 delivery order pays the full ₹20, so the round trip carries ₹40 of brokerage before GST and the DP charge.</li>` : '',
    `<li><b>“Zero brokerage” on delivery is now the exception.</b> Of the ${big.length} brokers here with complete published charges, ${freeDel.length} charge nothing on delivery (${esc(joinNames(freeDel))}). Several that used to, stopped; see the timeline below.</li>`,
    opt20 ? `<li><b>For options traders, brokerage still adds up.</b> ${esc(opt.who.charAt(0).toUpperCase() + opt.who.slice(1))} pays about ${inr0(optRows[0].y)} a year at ${esc(fullName(optRows[0].b))} and ${inr0(opt20.y)} at a ₹20-an-order broker such as Zerodha.</li>` : '',
  ].join('\n        ');
  const tableRows = small.map((r) => { const B = big.find((x) => x.b === r.b); return `<tr><th scope="row"><a href="${root}brokers/${groupOf(r.b).slug}/">${esc(r.b.name)}</a></th><td>${inr(r.c.total)}</td><td>${pct(r.c.total, 10000)}</td><td>${B ? inr(B.c.total) : '—'}</td><td>${B ? pct(B.c.total, 100000) : '—'}</td></tr>`; }).join('\n          ');
  const cite = `DalalScope, “Indian Broker Charges Report”, ${ym}. ${url}`;
  const body = `    <header class="bp-head">
      <h1>Indian Broker Charges Report, ${esc(ym)}</h1>
      <p class="lead">What a trade really costs at ${big.length} Indian stock brokers, why small investors pay the most for the same trade, and every price change since 2024, with sources. Built from DalalScope’s rate data, which is checked daily against each broker’s published charges page.</p>
      <p class="checked">Rates checked ${RATES_DATE}. This page updates itself when a broker changes its prices.</p>
    </header>
    <section class="panel prose" aria-labelledby="r-key"><h2 id="r-key">Key findings</h2>
      <ul>
        ${findings}
      </ul></section>
    <section class="panel prose" aria-labelledby="r-small"><h2 id="r-small">What a ₹10,000 trade costs</h2>
      <p>One delivery buy and one sell of ₹10,000 each, all charges included. The grey part is STT, stamp duty, exchange and SEBI fees and their GST, identical at every broker. The coloured part is brokerage, GST on it and the DP charge on the sell.</p>
      ${barChart(chartRows(small), { hot: 60, aria: 'Cost of a ₹10,000 delivery buy and sell at each broker', caption: `₹10,000 delivery buy + sell. Default plan of each broker with a full published rate card. Rates checked ${RATES_DATE}. Source: DalalScope.` })}
    </section>
    <section class="panel prose" aria-labelledby="r-tab"><h2 id="r-tab">Small trade versus ₹1 lakh trade</h2>
      <div class="table-scroll"><table class="ex-t"><thead><tr><th scope="col">Broker (default plan)</th><th scope="col">₹10,000 buy + sell</th><th scope="col">% of trade</th><th scope="col">₹1 lakh buy + sell</th><th scope="col">% of trade</th></tr></thead><tbody>
          ${tableRows}
      </tbody></table></div>
      <p class="fine">${esc(joinNames(mains.filter((b) => b.src === 'agg').map((b) => b.name)))} ${mains.filter((b) => b.src === 'agg').length > 1 ? 'are' : 'is'} left out because the rates come from comparison sites, and ${esc(joinNames(mains.filter((b) => b.src !== 'agg' && !small.some((r) => r.b === b)).map((b) => b.name)))} because the DP charge isn’t published, which would understate the total.</p></section>
    <section class="panel prose" aria-labelledby="r-year"><h2 id="r-year">A year of charges by type of trader</h2>
      <div class="table-scroll"><table class="ex-t rpt-y"><thead><tr><th scope="col">Trader</th><th scope="col">Cheapest</th><th scope="col">Zerodha</th><th scope="col">Groww</th><th scope="col">Dearest</th></tr></thead><tbody>
          ${yRows}
      </tbody></table></div>
      <p class="fine">Totals include all taxes and fees for the stated pattern over 12 months. Brokers whose rates come from comparison sites are left out.</p></section>
    <section class="panel prose" aria-labelledby="r-chg"><h2 id="r-chg">Price changes since 2024</h2>
      <ul class="rpt-chg" style="list-style:none;padding:0">
        ${changeLis}
      </ul></section>
    <section class="panel prose" aria-labelledby="r-use"><h2 id="r-use">Using these numbers</h2>
      <p>You are welcome to quote these figures and redraw the charts. Please credit and link DalalScope.</p>
      <p class="formula">${esc(cite)}</p>
      <ul>
        <li>The method, every tax rate and a worked example are on <a href="${root}how-we-calculate/">How we calculate</a>.</li>
        <li>The raw rate data is public: <a href="${root}data/brokers.json">brokers.json</a>${REPO_URL ? `, with the code on <a href="${REPO_URL}" target="_blank" rel="noopener">GitHub</a>` : ''}.</li>
        ${CONFIG.contactEmail ? `<li>Questions or a different trade size for your story: <a href="mailto:${esc(CONFIG.contactEmail)}">${esc(CONFIG.contactEmail)}</a>.</li>` : ''}
      </ul></section>`;
  const desc = clip(`A ₹10,000 trade costs ${inr(s0.c.total, 0)} to ${inr(sN.c.total, 0)} depending on the broker. Costs at ${big.length} Indian brokers, yearly totals by trader type and every price change since 2024.`, 158);
  return shell({ title: `Indian Broker Charges Report ${ym} | DalalScope`, desc, canonical: url, root, crumbs: 'Broker charges report', jsonld: [Object.assign(articleLD(`Indian Broker Charges Report, ${ym}`, url, '2026-12-01', latestDate('2026-12-01', istDate(status.ratesUpdatedAt || status.ratesCheckedAt || new Date().toISOString()))), {}), crumbLD('Broker charges report', url)], body });
}

w('assets/mini.js', miniSrc);
w('cheapest-broker/index.html', cheapHub());
CHEAP.forEach((c) => w(cheapUrl(c) + 'index.html', cheapPage(c)));
w('compare/index.html', compareHub());
w('crypto/index.html', cryptoPage());
w(HIDDEN_URL + 'index.html', hiddenChargesPage());
w('switch/index.html', switchPage());
w('assets/switch.js', switchSrc);
if (SEASON) w('assets/season.js', seasonSrc);
w('assets/statement.js', stmtSrc);
pairList.forEach((p) => w('compare/' + p.slug + '/index.html', vsPage(p)));
w('404.html', notFound());
w('about/index.html', aboutPage());
w('privacy/index.html', privacyPage());
w('how-we-calculate/index.html', methodPage());
w('report/index.html', reportPage());
w('feed.xml', rssFeed());
if (CONFIG.indexNowKey) w(CONFIG.indexNowKey + '.txt', CONFIG.indexNowKey);
w('robots.txt', `User-agent: *\nAllow: /\n\nSitemap: ${SITE_URL}sitemap.xml\n`);
/* lastmod per page: the same date as the page's dateModified (see CONTENT_REVISED above) */
const lastRates = istDate(status.ratesUpdatedAt || status.ratesCheckedAt || new Date().toISOString());
const allSegs = modSegs(E.SEGS);
const urls = [[SITE_URL, latestDate(pricesISO, lastRates), 'daily', '1.0'], [SITE_URL + 'how-we-calculate/', lastRates, 'weekly', '0.6'], [SITE_URL + 'about/', latestDate('2026-11-14', lastRates), 'monthly', '0.4'], [SITE_URL + 'privacy/', '2026-12-21', 'monthly', '0.3'], [SITE_URL + 'report/', latestDate('2026-12-01', lastRates), 'weekly', '0.7']].concat(groups.map((g) => [SITE_URL + 'brokers/' + g.slug + '/', modBroker(g), 'weekly', '0.8']))
  .concat([[SITE_URL + 'cheapest-broker/', allSegs, 'weekly', '0.8']], CHEAP.map((c) => [SITE_URL + cheapUrl(c), modSegs(c.segs), 'weekly', '0.8']))
  .concat([[SITE_URL + 'compare/', allSegs, 'weekly', '0.7']], pairList.filter(indexedPair).map((p) => [SITE_URL + 'compare/' + p.slug + '/', modPair(p), 'weekly', '0.7']))
  .concat([[SITE_URL + 'crypto/', latestDate('2026-11-17', istDate(CRYPTO.checkedAt)), 'weekly', '0.7'], [SITE_URL + 'switch/', latestDate('2026-12-21', lastRates), 'weekly', '0.8'], [SITE_URL + HIDDEN_URL, latestDate('2026-12-30', lastRates), 'weekly', '0.8']]);
w('urls.txt', urls.map((u) => u[0]).join('\n') + '\n');
w('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map(([u, d, f, p]) => `  <url><loc>${esc(u)}</loc><lastmod>${d}</lastmod><changefreq>${f}</changefreq><priority>${p}</priority></url>`).join('\n')}\n</urlset>\n`);
w('manifest.webmanifest', JSON.stringify({ name: 'DalalScope brokerage calculator', short_name: BRAND, start_url: './', scope: './', display: 'standalone', background_color: '#061020', theme_color: '#061020', icons: [{ src: 'assets/icon-192.png', sizes: '192x192', type: 'image/png' }, { src: 'assets/icon-512.png', sizes: '512x512', type: 'image/png' }, { src: 'assets/icon-512-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }] }, null, 1));
w('.nojekyll', '');
console.log('built', OUT, 'pages in sitemap:', urls.length, '(brokers ' + groups.length + ', cheapest ' + (CHEAP.length + 1) + ', comparisons ' + (pairList.filter(indexedPair).length + 1) + ' indexed of ' + (pairList.length + 1) + ')');
