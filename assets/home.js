/* Waterboy homepage: live jug + order panel, sticky order pill, zig-zag
   water path, delivery route with the van, expandable services. */
(function () {
  'use strict';
  var WB = window.WB;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var clamp = function (v, a, b) { return Math.max(a, Math.min(b, v)); };

  /* ---------------- hero order + jug ---------------- */
  var st = { type: 'ro', qty: 3, plan: 'biweekly' };
  var LABEL = { weekly: 'every week', biweekly: 'every 2 weeks', every4: 'every 4 weeks', once: 'one time' };
  var NAME = { ro: 'RO', alkaline: 'alkaline', hydrogen: 'hydrogen' };
  var water = $('#jugWater'), bubbles = $('#jugBubbles');
  var BOTTOM = 95.5, TOP = 21; // % of image height: jug base and shoulder
  var level = 0, target = 0, amp = 0, phase = 0, raf = 0, visible = true;

  function frac(n) { return [0, .34, .55, .7, .82, .9, .95][Math.min(n, 6)]; }
  function drawWater() {
    var top = BOTTOM - level * (BOTTOM - TOP), pts = [], N = 16;
    for (var i = 0; i <= N; i++) {
      var x = i / N * 100;
      var y = top + Math.sin(i / N * Math.PI * 2.2 + phase) * amp + Math.sin(i / N * Math.PI * 5 + phase * 1.7) * amp * .35;
      pts.push(x.toFixed(2) + '% ' + y.toFixed(2) + '%');
    }
    water.style.clipPath = 'polygon(0% 100%, 100% 100%, ' + pts.reverse().join(', ') + ')';
  }
  function tick() {
    raf = 0;
    level += (target - level) * 0.06;
    amp += ((Math.abs(target - level) > .002 ? 1.6 : .28) - amp) * 0.05;
    phase += 0.06;
    drawWater();
    if (visible) raf = requestAnimationFrame(tick);
  }
  function pour() {
    if (reduce || !bubbles) return;
    for (var i = 0; i < 7; i++) {
      var b = document.createElement('i');
      b.style.left = (10 + Math.random() * 80) + '%';
      b.style.width = b.style.height = (3 + Math.random() * 6) + 'px';
      b.style.animationDelay = (Math.random() * .6) + 's';
      b.style.setProperty('--dx', (Math.random() * 20 - 10) + 'px');
      bubbles.appendChild(b);
      setTimeout(function (el) { el.remove(); }.bind(null, b), 3400);
    }
  }
  function sku() { return st.type === 'hydrogen' ? 'hyd1' : (st.type === 'alkaline' ? 'alk' : 'ro') + '5'; }
  function paintHero(changedQty) {
    var hyd = st.type === 'hydrogen';
    if (hyd) st.plan = 'once';
    $$('[data-hw]').forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-hw') === st.type)); });
    $$('[data-hp]').forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-hp') === st.plan)); b.disabled = hyd && b.getAttribute('data-hp') !== 'once'; });
    $('#hpqty').textContent = hyd ? 'Gallons' : '5-gallon bottles';
    $('#hpQty').textContent = st.qty;
    var w = WB.water[sku()], sub = WB.round2(w.price * st.qty);
    var unit = hyd ? (st.qty === 1 ? ' gallon' : ' gallons') : (st.qty === 1 ? ' bottle' : ' bottles');
    $('#hpLine').textContent = st.qty + unit + ', ' + LABEL[st.plan] + (st.plan === 'once' ? '' : ', per delivery');
    $('#hpPrice').textContent = WB.money(sub);
    $('#hpNote').textContent = hyd ? 'Hydrogen is filled to order, so it comes one time. Delivery from ' + WB.money(WB.from.fee) + ', free on your first order.'
      : st.plan === 'once' ? 'Delivery from ' + WB.money(WB.from.fee) + ', free on your first order.'
      : 'Plus delivery from ' + WB.money(WB.from.fee) + ' each time. The first one is free.';
    var href = '/order?sku=' + sku() + '&qty=' + st.qty + '&plan=' + st.plan;
    $('#hpGo').href = href; $('#hsGo').href = href;
    $('#hsText').textContent = st.qty + (hyd ? ' gal hydrogen, ' : ' × 5-gal ' + NAME[st.type] + ', ') + LABEL[st.plan];
    target = frac(Math.min(st.qty, 6));
    if (changedQty) pour();
    if (reduce) { level = target; amp = 0; drawWater(); }
    else if (!raf) raf = requestAnimationFrame(tick);
  }
  var hero = $('#heroOrder');
  if (hero && water) {
    hero.addEventListener('click', function (e) {
      var t;
      if ((t = e.target.closest('[data-hw]'))) { var was = st.type; st.type = t.getAttribute('data-hw'); if (was === 'hydrogen' && st.type !== 'hydrogen') st.plan = 'biweekly'; paintHero(); }
      else if ((t = e.target.closest('[data-hp]'))) { if (!t.disabled) { st.plan = t.getAttribute('data-hp'); paintHero(); } }
      else if ((t = e.target.closest('[data-hq]'))) { var n = clamp(st.qty + parseInt(t.getAttribute('data-hq'), 10), 1, WB.delivery.maxQty); if (n !== st.qty) { st.qty = n; paintHero(true); } }
    });
    drawWater();
    setTimeout(function () { paintHero(true); }, reduce ? 0 : 350);
    if ('IntersectionObserver' in window) {
      new IntersectionObserver(function (es) {
        visible = es[0].isIntersecting;
        if (visible && !raf && !reduce) raf = requestAnimationFrame(tick);
      }).observe($('#jug'));
    }
  }

  /* ---------------- sticky order pill ---------------- */
  var sticky = $('#hSticky'), heroSec = $('.h-hero'), final = $('.h-final'), footer = $('.ftr');
  function onStickyScroll() {
    if (!sticky || !heroSec) return;
    var past = heroSec.getBoundingClientRect().bottom < 40;
    var end = (final && final.getBoundingClientRect().top < window.innerHeight - 40) || (footer && footer.getBoundingClientRect().top < window.innerHeight);
    var show = past && !end;
    sticky.classList.toggle('show', show);
    sticky.setAttribute('aria-hidden', show ? 'false' : 'true');
    $('#hsGo').tabIndex = show ? 0 : -1;
  }

  /* ---------------- zig-zag water path ---------------- */
  var zz = $('#zz'), svg = $('#zzSvg'), base = $('#zzBase'), wet = $('#zzWater'), items = $$('.zz-item'), len = 0, nodeAt = [];
  function buildPath() {
    if (!zz) return;
    var r = zz.getBoundingClientRect(), pts = items.map(function (it) {
      var n = $('.zz-node', it).getBoundingClientRect();
      return [n.left - r.left + n.width / 2, n.top - r.top + n.height / 2];
    });
    if (!pts.length) return;
    var narrow = window.innerWidth < 860, d = 'M' + pts[0][0] + ' ' + Math.max(0, pts[0][1] - 60);
    d += ' L' + pts[0][0] + ' ' + pts[0][1];
    for (var i = 1; i < pts.length; i++) {
      var a = pts[i - 1], b = pts[i], my = (a[1] + b[1]) / 2;
      var sway = narrow ? (i % 2 ? 18 : -18) : (i % 2 ? 1 : -1) * Math.min(260, r.width * .22);
      d += ' C' + (a[0] + sway) + ' ' + my + ' ' + (b[0] + sway) + ' ' + my + ' ' + b[0] + ' ' + b[1];
    }
    svg.setAttribute('viewBox', '0 0 ' + r.width + ' ' + r.height);
    base.setAttribute('d', d); wet.setAttribute('d', d);
    len = wet.getTotalLength();
    wet.style.strokeDasharray = len; wet.style.strokeDashoffset = len;
    // where each node sits along the path
    nodeAt = pts.map(function (p) {
      var best = 0, bd = 1e9;
      for (var s = 0; s <= 120; s++) { var q = wet.getPointAtLength(len * s / 120), dd = Math.hypot(q.x - p[0], q.y - p[1]); if (dd < bd) { bd = dd; best = s / 120; } }
      return best;
    });
    onZz();
  }
  function onZz() {
    if (!zz || !len) return;
    var r = zz.getBoundingClientRect(), vh = window.innerHeight;
    var p = reduce ? 1 : clamp((vh * .78 - r.top) / (r.height), 0, 1);
    wet.style.strokeDashoffset = len * (1 - p);
    items.forEach(function (it, i) { it.classList.toggle('wet', p >= nodeAt[i] - .01); });
  }

  /* ---------------- delivery route ---------------- */
  var route = $('.h-route'), road = $('#road'), truck = $('#truck'), done = $('#roadDone'), steps = $$('#routeSteps li'), stops = $$('.road .stop');
  function onRoute() {
    if (!route || reduce) { steps.forEach(function (s) { s.classList.add('on'); }); stops.forEach(function (s) { s.classList.add('on'); }); return; }
    var r = road.getBoundingClientRect(), vh = window.innerHeight;
    // 0 when the road enters near the bottom, 1 when it reaches the upper third: drives with the scroll, never pins it
    var p = clamp((vh * 0.92 - r.top) / (vh * 0.62), 0, 1);
    var rw = road.clientWidth, tw = truck.clientWidth;
    var x = p * (rw - tw * .55) - tw * .2;
    truck.style.transform = 'translateX(' + x.toFixed(1) + 'px)';
    done.style.width = clamp(x + tw * .75, 0, rw) + 'px';
    var idx = Math.min(3, Math.floor(p * 4.02));
    steps.forEach(function (s, i) { s.classList.toggle('on', i <= idx); });
    stops.forEach(function (s, i) { s.classList.toggle('on', i <= idx); });
  }

  /* ---------------- services expand ---------------- */
  $$('.svc-toggle').forEach(function (b) {
    b.addEventListener('click', function () {
      var open = b.getAttribute('aria-expanded') !== 'true', panel = document.getElementById(b.getAttribute('aria-controls'));
      b.setAttribute('aria-expanded', String(open)); panel.hidden = !open;
    });
  });

  /* ---------------- wiring ---------------- */
  var ticking = false;
  function onScroll() {
    if (ticking) return; ticking = true;
    requestAnimationFrame(function () { ticking = false; onStickyScroll(); onZz(); onRoute(); });
  }
  window.addEventListener('scroll', onScroll, { passive: true });
  var rt; window.addEventListener('resize', function () { clearTimeout(rt); rt = setTimeout(function () { buildPath(); onRoute(); }, 120); });
  window.addEventListener('load', buildPath);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(buildPath);
  buildPath(); onRoute(); onStickyScroll();
})();
