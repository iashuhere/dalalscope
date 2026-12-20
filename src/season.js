/* DalalScope seasonal decorations (Christmas).
   Self-contained: its own styles, gentle snowfall behind the content, string lights along the header,
   a Santa hat on the logo and a Snow on/off switch. Purely decorative (aria-hidden), skips motion for
   people who ask for reduced motion, and switches itself off after the end date in its script tag. */
(function () {
  'use strict';
  var me = document.currentScript, doc = document.documentElement;
  var from = Date.parse(((me && me.getAttribute('data-from')) || '2026-12-19') + 'T00:00:00+05:30');
  var until = Date.parse(((me && me.getAttribute('data-until')) || '2026-12-26') + 'T23:59:59+05:30');
  var now = Date.now();
  if (!(now >= from && now <= until)) return;

  var still = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  var KEY = 'ds-snow';
  var off = false; try { off = localStorage.getItem(KEY) === 'off'; } catch (e) {}

  var css = [
    '.xmas .wrap,.xmas .ann{position:relative;z-index:1}',
    '.xs{position:fixed;inset:0;width:100%;height:100%;z-index:0;pointer-events:none}',
    '.xmas .bar-top{position:relative}',
    '.xl{position:absolute;left:0;right:0;bottom:-19px;height:22px;pointer-events:none;overflow:hidden;',
    "background:url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='48' height='12'%3E%3Cpath d='M0 1Q24 13 48 1' fill='none' stroke='%237d93ad' stroke-width='1.3'/%3E%3C/svg%3E\") repeat-x 0 0/48px 12px}",
    '.xl i{position:absolute;top:6px;width:8px;height:12px;margin-left:-4px;border-radius:50% 50% 50% 50%/42% 42% 58% 58%;background:var(--c);box-shadow:0 0 9px 1px var(--c);animation:xtw 2.8s ease-in-out infinite}',
    '.xl i::before{content:"";position:absolute;left:1.5px;top:-3px;width:5px;height:4px;border-radius:1px;background:#7d93ad}',
    ':root[data-theme="light"] .xl i{box-shadow:0 0 5px var(--c)}',
    '@keyframes xtw{0%,100%{opacity:1}50%{opacity:.35;box-shadow:none}}',
    '.xh-w{position:relative;display:inline-flex;flex:none}',
    '.xh{position:absolute;left:5px;top:-12px;width:22px;height:19px;transform:rotate(12deg);pointer-events:none;filter:drop-shadow(0 1px 1px rgb(0 0 0 / .35))}',
    '.xs-btn{all:unset;cursor:pointer;display:inline-flex;align-items:center;gap:6px;padding:5px 11px;border:1px solid var(--edge);background:var(--well);color:var(--dim);font-size:.8rem;flex:none}',
    '.xs-btn svg{width:15px;height:15px}',
    '@media (max-width:480px){.xs-btn{padding:5px 9px}.xs-btn span{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}}',
    '.xs-btn[aria-pressed="true"]{color:var(--ink);border-color:var(--edge-hi)}',
    '.xs-btn[aria-pressed="true"] svg{color:#8fd3ff}',
    '.xs-btn:hover{color:var(--ink);border-color:var(--trace)}',
    '.xs-btn:focus-visible{outline:2px solid var(--lock);outline-offset:2px}',
    '.xmas .ann-tag{background:#C62828;color:#fff;border-color:#C62828}',
    '@media (prefers-reduced-motion:reduce){.xl i{animation:none}}'
  ].join('\n');
  var st = document.createElement('style'); st.id = 'xmas-css'; st.textContent = css; document.head.appendChild(st);
  doc.classList.add('xmas');

  /* string lights along the header rule */
  var bar = document.querySelector('.bar-top');
  var lights = null;
  var COLORS = ['#FF4D5E', '#FFC64D', '#3DDC84', '#4FD8FF'];
  function hang() {
    if (!bar) return;
    if (!lights) { lights = document.createElement('div'); lights.className = 'xl'; lights.setAttribute('aria-hidden', 'true'); bar.appendChild(lights); }
    var n = Math.max(1, Math.floor(bar.clientWidth / 48)), html = '';
    for (var i = 0; i < n; i++) html += '<i style="left:' + (i * 48 + 24) + 'px;--c:' + COLORS[i % 4] + ';animation-delay:' + ((i * 0.53) % 2.8).toFixed(2) + 's"></i>';
    lights.innerHTML = html;
  }
  hang();
  var rt = 0; addEventListener('resize', function () { clearTimeout(rt); rt = setTimeout(function () { hang(); if (snowing) size(); }, 150); });

  /* Santa hat on the logo */
  var logo = document.querySelector('.nav-top .nt-logo svg, .bar-top .mark svg');
  if (logo) {
    var wrap = document.createElement('span'); wrap.className = 'xh-w';
    logo.parentNode.insertBefore(wrap, logo); wrap.appendChild(logo);
    wrap.insertAdjacentHTML('beforeend', '<svg class="xh" viewBox="0 0 24 20" aria-hidden="true"><path d="M3.2 14.6C4.4 7.4 8.6 3 14.4 2.6c3.6-.3 6.6 1.6 7.8 5.6l-3 1.2c-.8-2-2.4-3-4.2-2.8-3 .3-4.6 3.2-5 8z" fill="#E5383B"/><path d="M14.4 2.6c3.6-.3 6.6 1.6 7.8 5.6l-1.4.6c-1-2.8-3.4-4.6-6.4-4.4z" fill="#B71F2C"/><rect x="1" y="13.4" width="13.6" height="5" rx="2.5" fill="#F3F6FA"/><circle cx="21.3" cy="9.6" r="2.6" fill="#F3F6FA"/></svg>');
  }

  /* gentle snowfall behind the content */
  if (still) return;
  var cv = document.createElement('canvas'); cv.className = 'xs'; cv.setAttribute('aria-hidden', 'true');
  document.body.insertBefore(cv, document.body.firstChild);
  var ctx = cv.getContext('2d'), W = 0, H = 0, flakes = [], raf = 0, last = 0, snowing = false, tint = '';
  function light() { return getComputedStyle(doc).colorScheme.indexOf('light') === 0 || doc.getAttribute('data-theme') === 'light'; }
  function setTint() { tint = light() ? '118,146,180' : '222,240,255'; }
  function size() {
    var d = Math.min(2, window.devicePixelRatio || 1); W = innerWidth; H = innerHeight;
    cv.width = Math.round(W * d); cv.height = Math.round(H * d); ctx.setTransform(d, 0, 0, d, 0, 0);
    var want = Math.max(30, Math.min(110, Math.round(W * H / 11000)));
    while (flakes.length < want) flakes.push(flake(true));
    flakes.length = want;
  }
  function flake(anywhere) {
    var big = Math.random() < 0.1;
    return { x: Math.random() * W, y: anywhere ? Math.random() * H : -12, big: big, r: big ? 3.4 + Math.random() * 2.8 : 1 + Math.random() * 1.5,
      vy: big ? 16 + Math.random() * 10 : 20 + Math.random() * 30, ph: Math.random() * 6.28, sp: 0.35 + Math.random() * 0.7, amp: 6 + Math.random() * 16,
      rot: Math.random() * 6.28, vr: (Math.random() - 0.5) * 0.5, a: big ? 0.7 : 0.4 + Math.random() * 0.45 };
  }
  function crystal(f, x) {
    ctx.save(); ctx.translate(x, f.y); ctx.rotate(f.rot); ctx.strokeStyle = 'rgba(' + tint + ',' + f.a + ')'; ctx.lineWidth = 1; ctx.lineCap = 'round'; ctx.beginPath();
    for (var k = 0; k < 3; k++) {
      ctx.rotate(Math.PI / 3); ctx.moveTo(-f.r, 0); ctx.lineTo(f.r, 0);
      var b = f.r * 0.55, s = f.r * 0.3;
      ctx.moveTo(b, 0); ctx.lineTo(b + s, -s); ctx.moveTo(b, 0); ctx.lineTo(b + s, s);
      ctx.moveTo(-b, 0); ctx.lineTo(-b - s, -s); ctx.moveTo(-b, 0); ctx.lineTo(-b - s, s);
    }
    ctx.stroke(); ctx.restore();
  }
  function frame(t) {
    var dt = last ? Math.min(0.05, (t - last) / 1000) : 0.016; last = t;
    ctx.clearRect(0, 0, W, H);
    for (var i = 0; i < flakes.length; i++) {
      var f = flakes[i];
      f.y += f.vy * dt; f.ph += f.sp * dt; f.rot += f.vr * dt;
      if (f.y > H + 12) { flakes[i] = f = flake(false); }
      var x = f.x + Math.sin(f.ph) * f.amp;
      if (f.big) crystal(f, x);
      else { ctx.fillStyle = 'rgba(' + tint + ',' + f.a + ')'; ctx.beginPath(); ctx.arc(x, f.y, f.r, 0, 6.2832); ctx.fill(); }
    }
    raf = requestAnimationFrame(frame);
  }
  function start() { if (snowing) return; snowing = true; cv.hidden = false; setTint(); size(); last = 0; raf = requestAnimationFrame(frame); }
  function stop() { snowing = false; cancelAnimationFrame(raf); ctx.clearRect(0, 0, W, H); cv.hidden = true; }
  new MutationObserver(setTint).observe(doc, { attributes: true, attributeFilter: ['data-theme'] });
  document.addEventListener('visibilitychange', function () { if (document.hidden) { if (snowing) { cancelAnimationFrame(raf); raf = 0; } } else if (snowing && !raf) { last = 0; raf = requestAnimationFrame(frame); } });

  /* Snow on/off, next to the theme switch (moving content must be stoppable) */
  var btn = document.createElement('button');
  btn.type = 'button'; btn.className = 'xs-btn';
  btn.innerHTML = '<svg viewBox="0 0 16 16" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"><path d="M8 1.5v13M2.4 4.75l11.2 6.5M2.4 11.25l11.2-6.5"/><path d="M6.4 2.6 8 4.2l1.6-1.6M6.4 13.4 8 11.8l1.6 1.6"/></g></svg><span>Snow</span>';
  function mark() { btn.setAttribute('aria-pressed', String(!off)); btn.title = off ? 'Turn the Christmas snow on' : 'Turn the Christmas snow off'; }
  btn.onclick = function () { off = !off; try { localStorage.setItem(KEY, off ? 'off' : 'on'); } catch (e) {} mark(); off ? stop() : start(); };
  mark();
  var row = document.getElementById('snowRow'), tg = document.getElementById('snowTg');
  if (row && tg) {
    /* new header: an On/Off switch inside the menu */
    tg.innerHTML = '<button type="button" data-v="on">On</button><button type="button" data-v="off">Off</button>';
    var paint = function () { tg.querySelectorAll('button').forEach(function (b) { b.setAttribute('aria-pressed', String((b.getAttribute('data-v') === 'off') === off)); }); };
    tg.onclick = function (e) { var b = e.target.closest('button'); if (!b) return; var want = b.getAttribute('data-v') === 'off'; if (want === off) return; btn.onclick(); paint(); };
    row.hidden = false; paint();
  } else {
    var theme = document.querySelector('.bar-top .theme');
    if (theme) theme.parentNode.insertBefore(btn, theme.nextSibling); else if (bar) bar.appendChild(btn);
  }
  if (!off) start(); else cv.hidden = true;
})();
