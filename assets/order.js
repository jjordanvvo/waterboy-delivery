/* Waterboy checkout: four short screens. Prices come from prices.js; the
   server recomputes every amount with the same file (see docs/API.md). */
(function () {
  'use strict';
  var WB = window.WB;
  var PK = 'pk_live_51Tqi6kLXa6QDwCZAvbMmFTcFOaLMaNQOApvlYV2GBUnH90DXSJySe23wyFW4wogkwhyswHdHnnyg5mXIvC8yY4Wm00LxlXeDfz';
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var ADDON_IMG = { lmntCan: '/img/addon-lmnt-can.webp', lmntPacket: '/img/addon-lmnt-packet.webp', zipfizz: '/img/addon-zipfizz.webp', echo: '/img/addon-echo.webp' };
  var ADDON_ADMIN_ID = { lmntCan: 'lmnt-cans', lmntPacket: 'lmnt-packets', zipfizz: 'zipfizz', echo: 'echo-hydrogen' };
  var STEP_NAMES = ['Your water', 'Where', 'When', 'You'];
  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  var st = {
    kind: 'water', type: 'ro', size: 5, qty: 2, plan: 'biweekly', prevPlan: 'biweekly', addons: {},
    model: 'brioBottom', dmode: 'buy',
    addr: { street: '', apt: '', city: 'Elk Grove', state: 'CA', zip: '', lat: null, lng: null, placeId: '' },
    miles: null, date: '', win: '', notes: '',
    firstOrder: true, promo: '', promoPct: 0,
    step: 1, cfg: { blockedDates: [], cutoffHour: WB.store.cutoffHour, disabledProducts: [] }
  };

  /* ---------- helpers ---------- */
  function sku() {
    if (st.type === 'alkaline') return 'alk' + st.size;
    if (st.type === 'hydrogen') return 'hyd' + st.size;
    return 'ro' + st.size;
  }
  function cart() {
    if (st.kind === 'dispenser') return { kind: 'dispenser', model: st.model, mode: st.dmode, qty: st.dmode === 'rent' ? 1 : st.qty };
    return { kind: 'water', sku: sku(), qty: st.qty, plan: st.plan, addons: st.plan === 'once' ? st.addons : {} };
  }
  function recurring() { return st.kind === 'dispenser' ? st.dmode === 'rent' : st.plan !== 'once'; }
  function digits(s) { return String(s || '').replace(/\D/g, ''); }
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function pt() {
    var p = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hour12: false, weekday: 'short' }).formatToParts(new Date());
    var o = {}; p.forEach(function (x) { o[x.type] = x.value; });
    return { ymd: o.year + '-' + o.month + '-' + o.day, hour: parseInt(o.hour, 10) % 24 };
  }
  function addDays(ymd, n) { var d = new Date(ymd + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
  function dow(ymd) { return new Date(ymd + 'T12:00:00Z').getUTCDay(); }
  function nice(ymd) { return new Date(ymd + 'T12:00:00Z').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' }); }
  function post(url, body) {
    return fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { j.__ok = r.ok; return j; }); });
  }
  function body(extra) {
    var b = {
      cart: cart(),
      address: { street: st.addr.street, apt: st.addr.apt, city: st.addr.city, state: 'CA', zip: st.addr.zip, lat: st.addr.lat, lng: st.addr.lng, placeId: st.addr.placeId },
      contact: { name: $('#name').value.trim(), phone: digits($('#phone').value), email: $('#email').value.trim() },
      delivery: { date: st.date, window: st.win }, promo: st.promo, notes: st.notes, utm: window.wbUtm ? window.wbUtm() : {}
    };
    for (var k in extra) b[k] = extra[k];
    return b;
  }
  function showErr(id, msg) { var el = $('#' + id); if (!el) return; el.textContent = msg || ''; el.hidden = !msg; }

  /* ---------- URL params (ads and buttons deep-link here) ---------- */
  (function readParams() {
    var q = new URLSearchParams(location.search);
    var s = q.get('sku'), legacyWater = q.get('water');
    if (s && WB.water[s]) { var w = WB.water[s]; st.type = w.type; st.size = w.size; }
    else if (legacyWater) { st.type = legacyWater === 'alkaline' ? 'alkaline' : legacyWater === 'hydrogen' ? 'hydrogen' : 'ro'; st.size = st.type === 'hydrogen' ? 1 : 5; }
    if (q.get('qty')) st.qty = Math.max(1, Math.min(WB.delivery.maxQty, parseInt(q.get('qty'), 10) || 2));
    if (q.get('plan') && (q.get('plan') === 'once' || WB.plans[q.get('plan')])) st.plan = q.get('plan');
    if (st.type === 'hydrogen') { st.plan = 'once'; }
    if (/^\d{5}$/.test(q.get('zip') || '')) st.addr.zip = q.get('zip');
    if (q.get('product') === 'dispenser' || q.get('model')) {
      st.kind = 'dispenser';
      if (WB.dispensers[q.get('model')]) st.model = q.get('model');
      if (q.get('mode') === 'rent') st.dmode = 'rent';
      st.qty = 1;
    }
    st.jump = !!(s || legacyWater || q.get('product') || q.get('model'));
  })();
  try { var draft = JSON.parse(sessionStorage.getItem('wb_contact') || '{}'); ['name', 'phone', 'email'].forEach(function (k) { if (draft[k]) $('#' + k).value = draft[k]; }); } catch (e) {}

  /* ---------- screen 1: your water ---------- */
  function paintSizes() {
    var sizes = WB.waterTypes[st.type].sizes;
    if (sizes.indexOf(st.size) < 0) st.size = sizes[0];
    $('#sizes').innerHTML = sizes.map(function (z) {
      var w = WB.water[(st.type === 'alkaline' ? 'alk' : st.type === 'hydrogen' ? 'hyd' : 'ro') + z];
      var label = st.type === 'hydrogen' ? (z === 1 ? '1 gal' : '3 gal') : z + ' gal';
      return '<button type="button" data-size="' + z + '" aria-pressed="' + (z === st.size) + '">' + label + '<small>' + WB.money(w.price) + '</small></button>';
    }).join('');
    $('#qtl').textContent = st.type === 'hydrogen' ? 'Quantity' : 'Bottles';
  }
  function paintPlans() {
    var hyd = st.type === 'hydrogen';
    $$('input[name=plan]').forEach(function (i) { i.checked = i.value === st.plan; });
    $('#plansbox').hidden = hyd;
    $('#planhint').hidden = !hyd;
    $('#planline').textContent = st.plan === 'once' ? 'One delivery. You can switch to automatic later.' : 'Automatic delivery: same day and window each time. Change or cancel online.';
    $('#addons').hidden = st.plan !== 'once';
  }
  function paintAddons() {
    var off = st.cfg.disabledProducts || [];
    $('#addonlist').innerHTML = Object.keys(WB.addons).filter(function (k) { return off.indexOf(ADDON_ADMIN_ID[k]) < 0; }).map(function (k) {
      var a = WB.addons[k], n = st.addons[k] || 0;
      return '<div class="addon"><img src="' + ADDON_IMG[k] + '" alt="" width="48" height="64" loading="lazy"><div><b>' + esc(a.name) + '</b><span>' + WB.money(a.price) + '</span></div>' +
        '<div class="stepper"><button type="button" data-addon="' + k + '" data-d="-1" aria-label="Remove one">−</button><output>' + n + '</output><button type="button" data-addon="' + k + '" data-d="1" aria-label="Add one">+</button></div></div>';
    }).join('');
  }
  function openMore(open) {
    $('#more').hidden = !open;
    $('#morebtn').setAttribute('aria-expanded', String(open));
  }
  function paintStep1() {
    var disp = st.kind === 'dispenser', hyd = !disp && st.type === 'hydrogen';
    $$('[data-pane=water]').forEach(function (p) { p.hidden = disp; });
    $('[data-pane=dispenser]').hidden = !disp;
    $$('input[name=wtype]').forEach(function (i) { i.checked = !disp && !hyd && i.value === st.type; });
    $$('[data-pick]').forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-pick') === 'dispenser' ? disp : hyd)); });
    if (disp || hyd) openMore(true);
    $$('input[name=dmodel]').forEach(function (i) { i.checked = i.value === st.model; });
    $$('[data-dmode]').forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-dmode') === st.dmode)); });
    $('#qty').textContent = st.qty;
    paintSizes(); paintPlans(); paintAddons();
  }
  function setType(t) {
    if (t === 'hydrogen') { if (st.plan !== 'once') st.prevPlan = st.plan; st.plan = 'once'; }
    else if (st.type === 'hydrogen') st.plan = st.prevPlan || 'biweekly';
    st.type = t;
  }
  function setKind(k) {
    var was = st.kind;
    if (k === 'dispenser' && was !== 'dispenser') { st.waterQty = st.qty; st.qty = 1; }
    else if (k === 'water' && was === 'dispenser') st.qty = st.waterQty || 2;
    st.kind = k;
  }

  document.addEventListener('click', function (e) {
    var t;
    if ((t = e.target.closest('[data-pick]'))) {
      var pick = t.getAttribute('data-pick'), on = t.getAttribute('aria-pressed') === 'true';
      if (pick === 'dispenser') { if (on) { setKind('water'); setType('ro'); } else setKind('dispenser'); }
      else { setKind('water'); if (on) setType('ro'); else setType('hydrogen'); }
      paintStep1(); update();
    }
    else if ((t = e.target.closest('[data-size]'))) { st.size = parseInt(t.getAttribute('data-size'), 10); paintSizes(); update(); }
    else if ((t = e.target.closest('[data-q]'))) { var max = st.kind === 'dispenser' ? 5 : WB.delivery.maxQty; st.qty = Math.max(1, Math.min(max, st.qty + parseInt(t.getAttribute('data-q'), 10))); $('#qty').textContent = st.qty; update(); }
    else if ((t = e.target.closest('[data-addon]'))) { var k = t.getAttribute('data-addon'); st.addons[k] = Math.max(0, Math.min(20, (st.addons[k] || 0) + parseInt(t.getAttribute('data-d'), 10))); if (!st.addons[k]) delete st.addons[k]; paintAddons(); update(); }
    else if ((t = e.target.closest('[data-dmode]'))) { st.dmode = t.getAttribute('data-dmode'); paintStep1(); update(); }
    else if ((t = e.target.closest('[data-day]'))) { st.date = t.getAttribute('data-day'); paintDays(); paintWins(); update(); }
    else if ((t = e.target.closest('[data-win]'))) { st.win = t.getAttribute('data-win'); paintWins(); update(); }
    else if ((t = e.target.closest('[data-goto]'))) { var n = parseInt(t.getAttribute('data-goto'), 10); if (n < st.step) show(n); }
    else if ((t = e.target.closest('[data-back]'))) { if (st.step > 1) show(st.step - 1); }
    else if ((t = e.target.closest('.js-go'))) { primary(); }
  });
  $('#morebtn').addEventListener('click', function () { openMore($('#more').hidden); });
  $$('input[name=wtype]').forEach(function (i) { i.addEventListener('change', function () { setKind('water'); setType(i.value); paintStep1(); update(); }); });
  $$('input[name=plan]').forEach(function (i) { i.addEventListener('change', function () { st.plan = i.value; if (i.value !== 'once') st.prevPlan = i.value; paintPlans(); update(); }); });
  $$('input[name=dmodel]').forEach(function (i) { i.addEventListener('change', function () { st.model = i.value; update(); }); });

  /* ---------- screen 2: address ---------- */
  var googleOk = null, sugg = $('#sugg'), items = [], sel = -1, timer, picking = false;
  function showSugg() {
    if (!items.length) { sugg.hidden = true; return; }
    sugg.innerHTML = items.map(function (it, i) { return '<button type="button" role="option" data-i="' + i + '" aria-selected="' + (i === sel) + '">' + esc(it.main) + (it.sub ? '<small>' + esc(it.sub) + '</small>' : '') + '</button>'; }).join('');
    sugg.hidden = false;
  }
  function fetchSugg(q) {
    var photon = function () {
      return fetch('https://photon.komoot.io/api/?limit=5&lat=' + WB.store.lat + '&lon=' + WB.store.lng + '&q=' + encodeURIComponent(q))
        .then(function (r) { return r.json(); }).then(function (d) {
          items = (d.features || []).filter(function (f) { return f.properties.state === 'California'; }).map(function (f) {
            var p = f.properties, street = ((p.housenumber ? p.housenumber + ' ' : '') + (p.street || p.name || '')).trim();
            return { src: 'osm', main: street, sub: [p.city || p.district, p.postcode].filter(Boolean).join(', '), street: street, city: p.city || p.district || '', zip: p.postcode || '', lat: f.geometry.coordinates[1], lng: f.geometry.coordinates[0] };
          }).filter(function (x) { return x.street; });
          sel = -1; showSugg();
        });
    };
    if (googleOk === false) return photon().catch(function () {});
    return fetch('/api/places-autocomplete?q=' + encodeURIComponent(q)).then(function (r) { return r.json(); }).then(function (d) {
      if (!d.configured) { googleOk = false; return photon(); }
      googleOk = true;
      items = (d.predictions || []).map(function (p) { return { src: 'g', main: p.main, sub: p.sub, placeId: p.placeId }; });
      sel = -1; showSugg();
    }).catch(function () { googleOk = false; return photon().catch(function () {}); });
  }
  function paintCity() { $('#citytxt').textContent = (st.addr.city || 'Elk Grove') + ', CA'; }
  function pick(i) {
    var it = items[i]; if (!it) return;
    sugg.hidden = true; picking = true;
    var apply = function (street, city, zip, lat, lng, placeId) {
      picking = false;
      st.addr.street = street || st.addr.street; $('#street').value = st.addr.street;
      if (city) { st.addr.city = city; $('#city').value = city; }
      if (zip) { st.addr.zip = zip; $('#zip').value = zip; }
      st.addr.lat = typeof lat === 'number' ? lat : null; st.addr.lng = typeof lng === 'number' ? lng : null;
      st.addr.placeId = placeId || '';
      st.miles = st.addr.lat != null ? WB.miles(st.addr.lat, st.addr.lng) : null;
      showErr('err2', ''); paintCity();
      paintFee(); update(); checkServer();
      if (st.pend) { st.pend = false; tryAdvance(3); }
    };
    if (it.src === 'g') {
      fetch('/api/place-details?placeId=' + encodeURIComponent(it.placeId)).then(function (r) { return r.json(); })
        .then(function (d) { if (d.ok) apply(d.street, d.city, d.zip, d.lat, d.lng, it.placeId); else apply(it.main, '', '', null, null, it.placeId); })
        .catch(function () { apply(it.main, '', '', null, null, it.placeId); });
    } else apply(it.street, it.city, it.zip, it.lat, it.lng, '');
  }
  function needsPick() { return !st.addr.placeId && st.addr.lat == null && items.length && st.addr.street.trim().length > 5 && !picking; }
  $('#street').addEventListener('input', function () {
    st.addr.street = this.value; st.addr.lat = st.addr.lng = null; st.addr.placeId = ''; st.miles = null;
    clearTimeout(timer); var v = this.value.trim();
    if (v.length < 4) { items = []; showSugg(); paintFee(); return; }
    timer = setTimeout(function () { fetchSugg(v); }, 220);
    paintFee(); update();
  });
  $('#street').addEventListener('keydown', function (e) {
    if (sugg.hidden) return;
    if (e.key === 'ArrowDown') { sel = Math.min(items.length - 1, sel + 1); showSugg(); e.preventDefault(); }
    else if (e.key === 'ArrowUp') { sel = Math.max(0, sel - 1); showSugg(); e.preventDefault(); }
    else if (e.key === 'Enter') { pick(sel >= 0 ? sel : 0); e.preventDefault(); }
    else if (e.key === 'Escape') sugg.hidden = true;
  });
  $('#street').addEventListener('blur', function () {
    setTimeout(function () {
      sugg.hidden = true;
      // Typed without picking a suggestion: use the top one so delivery is priced from an exact location.
      if (needsPick()) pick(0);
      else checkServer();
    }, 160);
  });
  sugg.addEventListener('mousedown', function (e) { var b = e.target.closest('[data-i]'); if (b) { e.preventDefault(); pick(parseInt(b.getAttribute('data-i'), 10)); } });
  $('#apt').addEventListener('input', function () { st.addr.apt = this.value; });
  $('#city').addEventListener('input', function () { st.addr.city = this.value; paintCity(); });
  $('#citychg').addEventListener('click', function () {
    var f = $('#cityfield'); f.hidden = !f.hidden; this.setAttribute('aria-expanded', String(!f.hidden));
    if (!f.hidden) $('#city').focus();
  });
  $('#zip').addEventListener('input', function () {
    var z = digits(this.value).slice(0, 5); this.value = z;
    if (z !== st.addr.zip && st.addr.placeId === '' && st.addr.lat != null) { st.addr.lat = st.addr.lng = null; st.miles = null; }
    st.addr.zip = z; paintFee(); update(); if (z.length === 5) checkServer();
  });
  $('#notes').addEventListener('input', function () { st.notes = this.value; });

  var serverMsg = null, lastCheck = '';
  function checkServer() {
    if (!st.addr.street || !/^\d{5}$/.test(st.addr.zip)) return;
    var key = JSON.stringify([st.addr.street, st.addr.zip, st.addr.lat, cart(), digits($('#phone').value), $('#email').value.trim(), st.promo]);
    if (key === lastCheck) return; lastCheck = key;
    post('/api/create-payment-intent', body({ quoteOnly: true })).then(function (j) {
      if (j.__ok && j.quote) {
        serverMsg = null;
        if (typeof j.quote.miles === 'number') st.miles = j.quote.miles;
        if (typeof j.firstOrder === 'boolean') st.firstOrder = j.firstOrder;
        st.promoPct = j.promoPercent || 0;
      } else if (j.outside || j.unknown) { serverMsg = j; if (j.outside) st.miles = j.miles || 99; }
      paintFee(); update();
    }).catch(function () {});
  }
  function paintFee() {
    var el = $('#feeline'), rent = st.kind === 'dispenser' && st.dmode === 'rent';
    var f = WB.feeForMiles(st.miles);
    if (serverMsg && serverMsg.outside) { el.className = 'feeline bad'; el.textContent = serverMsg.error; return; }
    if (st.miles == null) {
      var e = /^\d{5}$/.test(st.addr.zip) ? WB.estimateForZip(st.addr.zip) : null;
      if (e && e.outside) { el.className = 'feeline bad'; el.textContent = 'ZIP ' + st.addr.zip + ' looks past our 9-mile area. Enter your street address to check, or call ' + WB.store.phone + '.'; return; }
      el.className = 'feeline'; el.textContent = e && !e.unknown ? 'Delivery to ' + st.addr.zip + ' is about ' + WB.money(e.fee) + '. Pick your address to confirm.' : '';
      return;
    }
    if (f.outside) { el.className = 'feeline bad'; el.textContent = 'That address is about ' + Math.round(st.miles) + ' miles away, past our 9-mile area. Call ' + WB.store.phone + ' and we will see what we can do.'; return; }
    el.className = 'feeline ok';
    var firstFree = st.firstOrder && (!recurring() || (st.kind === 'water' && WB.delivery.firstOrderFreeOnPlans));
    el.textContent = rent ? 'We deliver there. Delivery and setup are included with a rental.'
      : (firstFree ? 'We deliver there. Delivery is ' + WB.money(f.fee) + (recurring() ? ' per delivery, free on your first one.' : ', free on your first order.') : 'We deliver there. Delivery is ' + WB.money(f.fee) + (recurring() ? ' per delivery.' : '.'));
  }

  /* ---------- screen 3: days and windows ---------- */
  function openDays() {
    var now = pt(), out = [], d = now.ymd;
    for (var i = 0; out.length < 12 && i < 30; i++, d = addDays(now.ymd, i)) {
      if (WB.store.days.indexOf(dow(d)) < 0 || (st.cfg.blockedDates || []).indexOf(d) >= 0) continue;
      if (d === now.ymd) {
        if (now.hour >= st.cfg.cutoffHour) continue;
        if (!WB.store.windows.some(function (w) { return w.end > now.hour + 1; })) continue;
      }
      out.push(d);
    }
    return out;
  }
  function paintDays() {
    var days = openDays(), now = pt();
    if (!st.date || days.indexOf(st.date) < 0) st.date = days[0] || '';
    $('#days').innerHTML = days.map(function (d) {
      var top = d === now.ymd ? 'Today' : d === addDays(now.ymd, 1) ? 'Tomorrow' : nice(d).split(',')[0];
      var bottom = nice(d).split(', ')[1] || '';
      return '<button type="button" data-day="' + d + '" aria-pressed="' + (d === st.date) + '">' + top + '<small>' + bottom + '</small></button>';
    }).join('');
  }
  function paintWins() {
    var now = pt(), today = st.date === now.ymd;
    $('#wins').innerHTML = WB.store.windows.map(function (w) {
      var dis = today && w.end <= now.hour + 1;
      if (dis && st.win === w.id) st.win = '';
      return '<button type="button" data-win="' + w.id + '" aria-pressed="' + (st.win === w.id) + '"' + (dis ? ' disabled' : '') + '>' + w.label + '<small>' + w.time + '</small></button>';
    }).join('');
  }

  /* ---------- summary ---------- */
  function quote() {
    var miles = st.miles;
    var est = miles == null;
    if (est) miles = 0.5; // price lines without a real fee yet
    var q = WB.quote(cart(), { miles: miles, firstOrder: st.firstOrder, promoPercent: st.promoPct });
    q.estimated = est;
    return q;
  }
  function s1price(q) {
    var el = $('#s1price');
    if (!q.ok && !q.outside) { el.textContent = ''; return; }
    var rent = st.kind === 'dispenser' && st.dmode === 'rent';
    if (st.kind === 'dispenser') el.textContent = rent ? WB.money(q.subtotal) + ' per month. Delivery and setup included.' : WB.money(q.subtotal) + ', plus delivery.';
    else if (recurring()) el.textContent = WB.money(q.subtotal) + ' of water per delivery, plus delivery. Your first delivery is free.';
    else el.textContent = WB.money(q.subtotal) + ' of water, plus delivery. Delivery is free on your first order.';
  }
  function update() {
    var q = quote(), rent = st.kind === 'dispenser' && st.dmode === 'rent', rec = recurring(), lines = [];
    s1price(q);
    if (!q.ok && !q.outside) { $('#sumlines').innerHTML = '<div class="lbl">' + esc(q.error || '') + '</div>'; $('#sumtop').textContent = '$0.00'; $('#sumsub').textContent = ''; sums(); paintGo(q); return; }
    (q.lines || []).forEach(function (l) { lines.push('<div><span class="lbl">' + esc(l.label) + '</span><span class="num">' + WB.money(l.amount) + '</span></div>'); });
    if (q.discount) lines.push('<div><span class="lbl">Promo ' + esc(st.promo) + ' (' + st.promoPct + '%)</span><span class="num">-' + WB.money(q.discount) + '</span></div>');
    var credit = !q.estimated && q.firstCredit != null && q.firstTotal != null;
    if (rent) lines.push('<div><span class="lbl">Delivery</span><span class="free">Included</span></div>');
    else if (q.outside) lines.push('<div><span class="lbl">Delivery</span><span class="ferr">Outside area</span></div>');
    else if (rec && credit) lines.push('<div class="dl"><span class="lbl">Delivery</span><span>First delivery free, then ' + WB.money(q.fee) + ' per delivery</span></div>');
    else if (q.feeWaived) lines.push('<div><span class="lbl">Delivery</span><span>' + (q.estimated ? '' : '<span class="strike">' + WB.money(q.fee) + '</span>') + '<span class="free">Free</span></span></div>');
    else if (q.estimated) lines.push('<div><span class="lbl">Delivery' + (rec ? ' (each time)' : '') + '</span><span class="lbl">from ' + WB.money(WB.from.fee) + '</span></div>');
    else lines.push('<div><span class="lbl">Delivery' + (rec ? ' (each time)' : '') + '</span><span class="num">' + WB.money(q.fee) + '</span></div>');
    var total = q.ok ? q.total : 0;
    var totalTxt = q.estimated && !q.feeWaived && !rent ? WB.money(total - q.fee) + '+' : WB.money(total);
    if (rec && credit) {
      lines.push('<div class="grand"><span>Due today</span><span class="num">' + WB.money(q.firstTotal) + '</span></div>');
      lines.push('<div class="lbl dn">Then ' + WB.money(q.total) + ' every ' + (WB.plans[st.plan].count === 1 ? 'week' : WB.plans[st.plan].count + ' weeks') + '.</div>');
    } else {
      lines.push('<div class="grand"><span>' + (rec ? 'Each ' + (rent ? 'month' : 'delivery') : 'Total') + '</span><span class="num">' + totalTxt + '</span></div>');
      if (rec && !rent) lines.push('<div class="lbl dn">' + esc(WB.plans[st.plan].label) + '. Cancel or change online any time.</div>');
    }
    if (q.estimated && !rent) lines.push('<div class="lbl dn">Delivery is set once we have your address.</div>');
    $('#sumlines').innerHTML = lines.join('');
    $('#sumtop').textContent = rec ? totalTxt + (rent ? ' per month' : ' per delivery') : 'Total ' + totalTxt;
    $('#sumsub').textContent = rec && credit ? 'First delivery ' + WB.money(q.firstTotal) : '';
    sums();
    paintGo(q);
    paintPay(q);
  }
  function s1txt() {
    var w = WB.water[sku()];
    return st.kind === 'dispenser'
      ? (WB.dispensers[st.model].name + ', ' + (st.dmode === 'rent' ? 'rent monthly' : 'buy' + (st.qty > 1 ? ' × ' + st.qty : '')))
      : (st.qty + ' × ' + w.name + ', ' + (st.plan === 'once' ? 'one time' : WB.plans[st.plan].label.toLowerCase()));
  }
  function sums() {
    var parts = [s1txt()];
    if (st.step >= 4) {
      var win = WB.store.windows.filter(function (x) { return x.id === st.win; })[0];
      parts.push([st.date ? nice(st.date) : '', win ? win.label.toLowerCase() : ''].filter(Boolean).join(' '));
    }
    $('#psumtxt').textContent = parts.filter(Boolean).join(' · ');
  }
  function paintGo(q) {
    var txt = 'Continue';
    if (st.step === 4) txt = recurring() ? 'Continue to secure checkout' : 'Pay ' + WB.money(q && q.ok ? q.total : 0);
    if (!paintGo.busy) $$('.js-go').forEach(function (b) { b.textContent = txt; });
  }
  function setBusy(on, label) {
    paintGo.busy = on;
    $$('.js-go').forEach(function (b) { b.disabled = on; if (on) b.textContent = 'Working'; else b.textContent = label; });
  }

  /* ---------- screens ---------- */
  function show(n, init) {
    var prev = st.step; st.step = n;
    $$('.oscreen').forEach(function (s) {
      var k = parseInt(s.getAttribute('data-step'), 10), on = k === n;
      s.hidden = !on; s.classList.remove('fwd', 'back');
      if (on && !init && !reduce) { void s.offsetWidth; s.classList.add(n > prev ? 'fwd' : 'back'); }
    });
    $$('.oprog-steps button').forEach(function (b) {
      var k = parseInt(b.getAttribute('data-goto'), 10);
      b.disabled = k >= n;
      b.parentNode.className = k < n ? 'done' : k === n ? 'cur' : '';
      if (k === n) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current');
      b.setAttribute('aria-label', STEP_NAMES[k - 1] + (k < n ? ', done. Go back' : k === n ? ', current step' : ''));
    });
    $('#pfill').style.width = (n * 25) + '%';
    $('#psum').hidden = n === 1;
    sums(); paintGo(quote());
    if (!init) {
      var h = $('#s' + n + 'h'); if (h) h.focus({ preventScroll: true });
      var r = $('.oprog').getBoundingClientRect();
      if (r.top < 0 || r.top > 160) window.scrollTo({ top: Math.max(0, window.scrollY + r.top - 90), behavior: reduce ? 'auto' : 'smooth' });
    }
    if (n === 4) {
      paintPay(quote()); mountPay();
      if (window.fbq && !show.ic) { show.ic = 1; fbq('track', 'InitiateCheckout', { value: quote().total, currency: 'USD' }); }
    }
  }
  function tryAdvance(n) {
    if (n === 3) {
      if (needsPick()) { st.pend = true; pick(0); return; }
      if (picking) { st.pend = true; return; }
      var errs = [];
      if (!st.addr.street.trim()) errs.push('Enter your street address.');
      if (!/^\d{5}$/.test(st.addr.zip)) errs.push('Enter a 5-digit ZIP.');
      var f = WB.feeForMiles(st.miles);
      if (f.outside || (serverMsg && serverMsg.outside)) errs.push('That address is outside our delivery area.');
      if (errs.length) { showErr('err2', errs.join(' ')); return; }
      showErr('err2', '');
      checkServer();
    }
    if (n === 4) {
      var e2 = [];
      if (!st.date) e2.push('Pick a delivery day.');
      if (!st.win) e2.push('Pick a time window.');
      if (e2.length) { showErr('err3', e2.join(' ')); return; }
      showErr('err3', '');
    }
    show(n);
  }
  function primary() {
    if (st.step < 4) tryAdvance(st.step + 1);
    else pay();
  }
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Enter' || e.defaultPrevented || e.isComposing) return;
    var t = e.target;
    if (!t || t.tagName !== 'INPUT' || t.type === 'radio' || t.type === 'checkbox') return;
    e.preventDefault();
    if (t.id === 'promo') { $('#promobtn').click(); return; }
    if (t.id === 'street' && needsPick()) { pick(0); st.pend = true; return; }
    primary();
  });

  /* ---------- payment ---------- */
  var stripe, elements, payEl, mountedFor = '';
  function cents(n) { return Math.max(50, Math.round(n * 100)); }
  function mountPay() {
    if (st.step !== 4) return;
    var rec = recurring();
    $('#paynote').hidden = !rec;
    $('#payel').hidden = rec;
    if (rec) { $('#payel').innerHTML = ''; mountedFor = 'sub'; return; }
    if (mountedFor === 'once' && elements) return;
    if (!window.Stripe) { setTimeout(mountPay, 300); return; }
    stripe = stripe || window.Stripe(PK);
    elements = stripe.elements({ mode: 'payment', paymentMethodTypes: ['card'], amount: cents(quote().total), currency: 'usd', appearance: { theme: 'stripe', variables: { colorPrimary: '#0D47A1', borderRadius: '10px', fontFamily: 'Manrope, system-ui, sans-serif' } }, fonts: [{ cssSrc: 'https://fonts.googleapis.com/css2?family=Manrope:wght@500;600&display=swap' }] });
    $('#payel').innerHTML = '';
    payEl = elements.create('payment', { layout: 'tabs', fields: { billingDetails: { name: 'never', email: 'never', phone: 'never', address: 'never' } } });
    payEl.mount('#payel');
    mountedFor = 'once';
  }
  function paintPay(q) {
    $('#bottlenote').hidden = st.kind === 'dispenser';
    $('#promobox').hidden = recurring();
    if (st.step !== 4) return;
    if ((recurring() ? 'sub' : 'once') !== mountedFor) { mountedFor = ''; mountPay(); }
    if (!recurring() && elements && q.ok) { try { elements.update({ amount: cents(q.total) }); } catch (e) {} }
  }
  ['name', 'phone', 'email'].forEach(function (id) {
    $('#' + id).addEventListener('change', function () {
      try { sessionStorage.setItem('wb_contact', JSON.stringify({ name: $('#name').value, phone: $('#phone').value, email: $('#email').value })); } catch (e) {}
      if (id !== 'name') { lastCheck = ''; checkServer(); }
    });
  });
  $('#promobtn').addEventListener('click', function () {
    var code = $('#promo').value.trim().toUpperCase(), msg = $('#promomsg');
    if (!code) return;
    if (!st.addr.street || !/^\d{5}$/.test(st.addr.zip)) { msg.className = 'zipmsg bad'; msg.textContent = 'Add your address first.'; return; }
    st.promo = code; lastCheck = '';
    post('/api/create-payment-intent', body({ quoteOnly: true })).then(function (j) {
      st.promoPct = j.__ok ? (j.promoPercent || 0) : 0;
      if (!st.promoPct) { st.promo = ''; msg.className = 'zipmsg bad'; msg.textContent = 'That code isn\'t valid for this order.'; }
      else { msg.className = 'zipmsg ok'; msg.textContent = code + ' applied: ' + st.promoPct + '% off.'; }
      update();
    });
  });
  function payError(t, step) {
    var b = $('#payerr'); b.hidden = false; b.textContent = t;
    if (step) show(step);
  }
  function pay() {
    $('#payerr').hidden = true;
    var name = $('#name').value.trim(), phone = digits($('#phone').value), email = $('#email').value.trim();
    var errs = [];
    $$('#s4 .input').forEach(function (i) { i.classList.remove('err'); });
    if (!name) { errs.push('Add your name.'); $('#name').classList.add('err'); }
    if (phone.length < 10) { errs.push('Add a 10-digit phone number.'); $('#phone').classList.add('err'); }
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { errs.push('Check your email.'); $('#email').classList.add('err'); }
    if (errs.length) { payError(errs.join(' ')); var bad = $('#s4 .input.err'); if (bad) bad.focus(); return; }
    var label = recurring() ? 'Continue to secure checkout' : 'Pay ' + WB.money(quote().total);
    setBusy(true, label);
    var done = function () { setBusy(false, recurring() ? 'Continue to secure checkout' : 'Pay ' + WB.money(quote().total)); };
    if (recurring()) {
      post('/api/create-subscription-checkout', body({})).then(function (j) {
        if (!j.__ok || !j.url) { done(); return payError(j.error || 'Something went wrong. Call ' + WB.store.phone + '.', j.outside || j.unknown ? 2 : 0); }
        location.href = j.url;
      }).catch(function () { done(); payError('Network problem. Try again, or call ' + WB.store.phone + '.'); });
      return;
    }
    var shown = quote().total;
    if (!elements) { done(); return payError('Payment is still loading. Try again in a moment.'); }
    elements.submit().then(function (r) {
      if (r.error) { done(); throw { handled: true, msg: r.error.message }; }
      return post('/api/create-payment-intent', body({}));
    }).then(function (j) {
      if (!j.__ok || !j.clientSecret) { done(); throw { handled: true, msg: j.error || 'Something went wrong.', step: j.outside || j.unknown ? 2 : 0 }; }
      if (Math.abs(j.quote.total - shown) > 0.009) {
        st.firstOrder = !!j.quote.feeWaived; if (typeof j.quote.miles === 'number') st.miles = j.quote.miles;
        update(); done();
        throw { handled: true, msg: 'Your total changed to ' + WB.money(j.quote.total) + (j.quote.feeWaived ? '' : ' (delivery fee added; the free first delivery is for new customers)') + '. Press pay again to confirm.' };
      }
      return stripe.confirmPayment({
        elements: elements, clientSecret: j.clientSecret, redirect: 'if_required',
        confirmParams: { return_url: location.origin + '/thanks?type=once&v=' + j.quote.total, payment_method_data: { billing_details: { name: name, email: email, phone: phone, address: { line1: st.addr.street, line2: st.addr.apt, city: st.addr.city, state: 'CA', postal_code: st.addr.zip, country: 'US' } } } }
      }).then(function (res) { return { res: res, j: j }; });
    }).then(function (x) {
      if (x.res.error) { done(); throw { handled: true, msg: x.res.error.message }; }
      success(x.j);
    }).catch(function (err) { if (err && err.handled) payError(err.msg, err.step); else { done(); payError('Payment did not go through. Try again, or call ' + WB.store.phone + '.'); } });
  }
  function success(j) {
    if (window.fbq) fbq('track', 'Purchase', { value: j.quote.total, currency: 'USD' });
    try { sessionStorage.removeItem('wb_contact'); } catch (e) {}
    var win = WB.store.windows.filter(function (x) { return x.id === st.win; })[0];
    $('.ogrid').hidden = true;
    var d = $('#done'); d.hidden = false;
    $('#donetext').textContent = 'Order ' + j.orderId + ' is booked for ' + nice(st.date) + ', ' + (win ? win.time : '') + ', at ' + st.addr.street + '.';
    $('#donelines').innerHTML = j.quote.lines.map(function (l) { return '<div><span>' + esc(l.label) + '</span><span class="num">' + WB.money(l.amount) + '</span></div>'; }).join('') +
      '<div><span>Delivery</span><span>' + (j.quote.feeWaived ? '<span class="free">Free</span>' : WB.money(j.quote.fee)) + '</span></div><div class="grand"><span>Paid</span><span class="num">' + WB.money(j.quote.total) + '</span></div>';
    if (st.kind === 'water' && st.type !== 'hydrogen') $('#upsell').href = '/order?sku=' + sku() + '&qty=' + st.qty + '&plan=biweekly';
    else if (st.kind === 'water') $('#upsellbox').hidden = true;
    else { $('#upsellh').textContent = 'You will need water'; $('#upsellp').textContent = 'Order your first bottles for the new dispenser.'; $('#upsell').href = '/order?sku=ro5&qty=2'; $('#upsell').textContent = 'Order water'; }
    window.scrollTo(0, 0);
    $('#doneh').focus({ preventScroll: true });
  }

  /* ---------- mobile summary bar ---------- */
  $('#sumtoggle').addEventListener('click', function () {
    var b = $('#osumbody'), o = !b.classList.contains('open');
    b.classList.toggle('open', o); this.setAttribute('aria-expanded', String(o));
    $('.osum-t3').textContent = o ? 'Hide' : 'Details';
  });

  /* ---------- boot ---------- */
  $('#zip').value = st.addr.zip;
  paintStep1(); paintDays(); paintWins(); paintFee(); paintCity(); update();
  show(st.jump ? 2 : 1, true);
  fetch('/api/delivery-config').then(function (r) { return r.json(); }).then(function (c) {
    if (Array.isArray(c.blockedDates)) st.cfg.blockedDates = c.blockedDates;
    if (typeof c.cutoffHour === 'number') st.cfg.cutoffHour = c.cutoffHour;
    if (Array.isArray(c.disabledProducts)) st.cfg.disabledProducts = c.disabledProducts;
    paintDays(); paintWins(); paintAddons(); update();
  }).catch(function () {});
})();
