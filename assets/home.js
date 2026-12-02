/* Waterboy homepage: hero photo + order bar, sticky order pill, zig-zag
   water path, delivery route with the van, expandable services. */
(function () {
  'use strict';
  var WB = window.WB;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var clamp = function (v, a, b) { return Math.max(a, Math.min(b, v)); };

  /* ---------------- hero order bar ---------------- */
  var st = { type: 'ro', qty: 3, plan: 'biweekly' };
  var LABEL = { weekly: 'weekly', biweekly: 'bi-weekly', every4: 'monthly', once: 'one time' };
  var NAME = { ro: 'RO', alkaline: 'alkaline', hydrogen: 'hydrogen' };
  function sku() { return st.type === 'hydrogen' ? 'hyd1' : (st.type === 'alkaline' ? 'alk' : 'ro') + '5'; }
  function paintHero() {
    var hyd = st.type === 'hydrogen';
    if (hyd) st.plan = 'once';
    $$('[data-hw]').forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-hw') === st.type)); });
    $$('[data-hp]').forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-hp') === st.plan)); b.disabled = hyd && b.getAttribute('data-hp') !== 'once'; });
    $('#hpqty').textContent = hyd ? 'Gallons' : '5-gallon bottles';
    $('#hpQty').textContent = st.qty;
    $('#hpOfferText').textContent = hyd ? 'Hydrogen is filled to order and comes one time. Prices are on the next step.'
      : st.plan === 'once' ? 'when you start a plan instead. Prices are on the next step.'
      : 'when you start a plan. Prices are on the next step.';
    $('#hpOffer').classList.toggle('is-plan', !hyd && st.plan !== 'once');
    var href = '/order?sku=' + sku() + '&qty=' + st.qty + '&plan=' + st.plan;
    ['#hpGo', '#hsGo', '#hxGo'].forEach(function (id) { var el = $(id); if (el) el.href = href; });
    $('#hsText').textContent = st.qty + (hyd ? ' gal hydrogen, ' : ' × 5-gal ' + NAME[st.type] + ', ') + LABEL[st.plan];
  }
  var hero = $('#heroOrder');
  if (hero) {
    hero.addEventListener('click', function (e) {
      var t;
      if ((t = e.target.closest('[data-hw]'))) { var was = st.type; st.type = t.getAttribute('data-hw'); if (was === 'hydrogen' && st.type !== 'hydrogen') st.plan = 'biweekly'; paintHero(); }
      else if ((t = e.target.closest('[data-hp]'))) { if (!t.disabled) { st.plan = t.getAttribute('data-hp'); paintHero(); } }
      else if ((t = e.target.closest('[data-hq]'))) { var n = clamp(st.qty + parseInt(t.getAttribute('data-hq'), 10), 1, WB.delivery.maxQty); if (n !== st.qty) { st.qty = n; paintHero(); } }
    });
    paintHero();
  }
  /* photo drifts up slightly as you scroll past (no pinning) */
  var photo = $('.hx-photo img'), vid = $('.hx-vid');
  function onPhoto() {
    if (!photo || reduce) return;
    var r = $('.hx-photo').getBoundingClientRect();
    if (r.bottom < 0) return;
    var t = 'scale(' + (1 + Math.min(0.05, Math.max(0, -r.top) / 6000)).toFixed(4) + ')';
    photo.style.transform = t; if (vid) vid.style.transform = t;
  }
  /* hero film: leaf shadows drifting over the still. Skipped for reduced motion and data saver; paused off screen */
  if (vid && !reduce && !(navigator.connection && navigator.connection.saveData)) {
    vid.src = window.matchMedia('(max-width:700px)').matches ? '/img/hero-loop-m.mp4' : '/img/hero-loop.mp4';
    vid.addEventListener('playing', function () { vid.classList.add('on'); });
    var tryPlay = function () { var pr = vid.play(); if (pr && pr.catch) pr.catch(function () {}); };
    if ('IntersectionObserver' in window) {
      new IntersectionObserver(function (es) { es.forEach(function (e) { if (e.isIntersecting) tryPlay(); else vid.pause(); }); }).observe(vid);
    } else tryPlay();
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
  var rider = $('#zzRider'), zz = $('#zz'), svg = $('#zzSvg'), base = $('#zzBase'), wet = $('#zzWater'), items = $$('.zz-item'), len = 0, nodeAt = [];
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
      var sway = narrow ? 0 : (i % 2 ? 1 : -1) * Math.min(84, r.width * .08);  // stays in the gap between cards so the rider never crosses one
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
    /* the rider sits on the front of the water: van, then the free gift, then a jug */
    if (rider) {
      var k = -1;
      for (var i = 0; i < nodeAt.length - 1; i++) if (p > nodeAt[i] + .015 && p < nodeAt[i + 1] - .015) k = i;
      rider.setAttribute('data-k', k);
      if (k >= 0) {
        var at = wet.getPointAtLength(len * p), ahead = wet.getPointAtLength(Math.min(len, len * p + 4));
        rider.style.transform = 'translate(' + at.x.toFixed(1) + 'px,' + at.y.toFixed(1) + 'px)';
        rider.classList.toggle('flip', ahead.x < at.x - .2);
      }
    }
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
    requestAnimationFrame(function () { ticking = false; onStickyScroll(); onZz(); onRoute(); onPhoto(); });
  }
  window.addEventListener('scroll', onScroll, { passive: true });
  var rt; window.addEventListener('resize', function () { clearTimeout(rt); rt = setTimeout(function () { buildPath(); onRoute(); }, 120); });
  window.addEventListener('load', buildPath);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(buildPath);
  buildPath(); onRoute(); onStickyScroll();
})();
