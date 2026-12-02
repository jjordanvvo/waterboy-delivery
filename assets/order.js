/* Water Boy checkout. Prices come from prices.js; the server recomputes
   every amount with the same file (see docs/API.md). */
(function () {
  'use strict';
  var WB = window.WB;
  var PK = 'pk_live_51Tqi6kLXa6QDwCZAvbMmFTcFOaLMaNQOApvlYV2GBUnH90DXSJySe23wyFW4wogkwhyswHdHnnyg5mXIvC8yY4Wm00LxlXeDfz';
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var ADDON_IMG = { lmntCan: '/img/addon-lmnt-can.webp', lmntPacket: '/img/addon-lmnt-packet.webp', zipfizz: '/img/addon-zipfizz.webp', echo: '/img/addon-echo.webp' };
  var ADDON_ADMIN_ID = { lmntCan: 'lmnt-cans', lmntPacket: 'lmnt-packets', zipfizz: 'zipfizz', echo: 'echo-hydrogen' };

  var st = {
    kind: 'water', type: 'ro', size: 5, qty: 2, plan: 'once', addons: {},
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

  /* ---------- URL params (ads and buttons deep-link here) ---------- */
  (function readParams() {
    var q = new URLSearchParams(location.search);
    var s = q.get('sku'), legacyWater = q.get('water');
    if (s && WB.water[s]) { var w = WB.water[s]; st.type = w.type; st.size = w.size; }
    else if (legacyWater) { st.type = legacyWater === 'alkaline' ? 'alkaline' : legacyWater === 'hydrogen' ? 'hydrogen' : 'ro'; st.size = st.type === 'hydrogen' ? 1 : 5; }
    if (q.get('qty')) st.qty = Math.max(1, Math.min(WB.delivery.maxQty, parseInt(q.get('qty'), 10) || 2));
    if (q.get('plan') && (q.get('plan') === 'once' || WB.plans[q.get('plan')])) st.plan = q.get('plan');
    if (st.type === 'hydrogen') st.plan = 'once';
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

  /* ---------- step 1 ---------- */
  function paintSizes() {
    var sizes = WB.waterTypes[st.type].sizes;
    if (sizes.indexOf(st.size) < 0) st.size = sizes[0];
    $('#sizes').innerHTML = sizes.map(function (z) {
      var w = WB.water[(st.type === 'alkaline' ? 'alk' : st.type === 'hydrogen' ? 'hyd' : 'ro') + z];
      var label = st.type === 'hydrogen' ? (z === 1 ? '1 gallon' : '3 gallons') : z + ' gallon';
      return '<button type="button" data-size="' + z + '" aria-pressed="' + (z === st.size) + '">' + label + '<small>' + WB.money(w.price) + '</small></button>';
    }).join('');
    $('#qtl').textContent = st.type === 'hydrogen' ? 'Quantity' : 'Bottles';
  }
  function paintPlans() {
    var hyd = st.type === 'hydrogen';
    $$('input[name=plan]').forEach(function (i) { i.disabled = hyd && i.value !== 'once'; i.checked = i.value === st.plan; });
    $('#planhint').hidden = !hyd;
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
  function paintStep1() {
    $$('[data-kind]').forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-kind') === st.kind)); });
    $('[data-pane=water]').hidden = st.kind !== 'water';
    $('[data-pane=dispenser]').hidden = st.kind !== 'dispenser';
    $$('input[name=wtype]').forEach(function (i) { i.checked = i.value === st.type; });
    $$('input[name=dmodel]').forEach(function (i) { i.checked = i.value === st.model; });
    $$('[data-dmode]').forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-dmode') === st.dmode)); });
    $('#qty').textContent = st.qty;
    paintSizes(); paintPlans(); paintAddons();
  }
  document.addEventListener('click', function (e) {
    var t;
    if ((t = e.target.closest('[data-kind]'))) { var was = st.kind; st.kind = t.getAttribute('data-kind'); if (st.kind === 'dispenser' && was !== 'dispenser') { st.waterQty = st.qty; st.qty = 1; } else if (st.kind === 'water' && was === 'dispenser') st.qty = st.waterQty || 2; paintStep1(); update(); }
    else if ((t = e.target.closest('[data-size]'))) { st.size = parseInt(t.getAttribute('data-size'), 10); paintSizes(); update(); }
    else if ((t = e.target.closest('[data-q]'))) { var max = st.kind === 'dispenser' ? 5 : WB.delivery.maxQty; st.qty = Math.max(1, Math.min(max, st.qty + parseInt(t.getAttribute('data-q'), 10))); $('#qty').textContent = st.qty; update(); }
    else if ((t = e.target.closest('[data-addon]'))) { var k = t.getAttribute('data-addon'); st.addons[k] = Math.max(0, Math.min(20, (st.addons[k] || 0) + parseInt(t.getAttribute('data-d'), 10))); if (!st.addons[k]) delete st.addons[k]; paintAddons(); update(); }
    else if ((t = e.target.closest('[data-dmode]'))) { st.dmode = t.getAttribute('data-dmode'); paintStep1(); update(); }
    else if ((t = e.target.closest('[data-next]'))) { tryAdvance(parseInt(t.getAttribute('data-next'), 10)); }
    else if ((t = e.target.closest('[data-edit]'))) { open(parseInt(t.getAttribute('data-edit'), 10)); }
    else if ((t = e.target.closest('[data-day]'))) { st.date = t.getAttribute('data-day'); paintDays(); paintWins(); update(); }
    else if ((t = e.target.closest('[data-win]'))) { st.win = t.getAttribute('data-win'); paintWins(); update(); }
  });
  $$('input[name=wtype]').forEach(function (i) { i.addEventListener('change', function () { st.type = i.value; if (st.type === 'hydrogen') st.plan = 'once'; paintStep1(); update(); }); });
  $$('input[name=plan]').forEach(function (i) { i.addEventListener('change', function () { st.plan = i.value; paintPlans(); update(); }); });
  $$('input[name=dmodel]').forEach(function (i) { i.addEventListener('change', function () { st.model = i.value; update(); }); });

  /* ---------- step 2: address ---------- */
  var googleOk = null, sugg = $('#sugg'), items = [], sel = -1, timer;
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
  function pick(i) {
    var it = items[i]; if (!it) return;
    sugg.hidden = true;
    var apply = function (street, city, zip, lat, lng, placeId) {
      st.addr.street = street || st.addr.street; $('#street').value = st.addr.street;
      if (city) { st.addr.city = city; $('#city').value = city; }
      if (zip) { st.addr.zip = zip; $('#zip').value = zip; }
      st.addr.lat = typeof lat === 'number' ? lat : null; st.addr.lng = typeof lng === 'number' ? lng : null;
      st.addr.placeId = placeId || '';
      st.miles = st.addr.lat != null ? WB.miles(st.addr.lat, st.addr.lng) : null;
      paintFee(); update(); checkServer();
    };
    if (it.src === 'g') {
      fetch('/api/place-details?placeId=' + encodeURIComponent(it.placeId)).then(function (r) { return r.json(); })
        .then(function (d) { if (d.ok) apply(d.street, d.city, d.zip, d.lat, d.lng, it.placeId); else apply(it.main, '', '', null, null, it.placeId); })
        .catch(function () { apply(it.main, '', '', null, null, it.placeId); });
    } else apply(it.street, it.city, it.zip, it.lat, it.lng, '');
  }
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
    else if (e.key === 'Enter' && sel >= 0) { pick(sel); e.preventDefault(); }
    else if (e.key === 'Escape') sugg.hidden = true;
  });
  $('#street').addEventListener('blur', function () {
    setTimeout(function () {
      sugg.hidden = true;
      // Typed without picking a suggestion: use the top one so delivery is priced from an exact location.
      if (!st.addr.placeId && st.addr.lat == null && items.length && st.addr.street.trim().length > 5) pick(0);
      else checkServer();
    }, 160);
  });
  sugg.addEventListener('mousedown', function (e) { var b = e.target.closest('[data-i]'); if (b) { e.preventDefault(); pick(parseInt(b.getAttribute('data-i'), 10)); } });
  $('#apt').addEventListener('input', function () { st.addr.apt = this.value; });
  $('#city').addEventListener('input', function () { st.addr.city = this.value; });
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
    el.textContent = rent ? 'We deliver there. Delivery and setup are included with a rental.'
      : (!recurring() && st.firstOrder ? 'We deliver there. Delivery is ' + WB.money(f.fee) + ', free on your first order.' : 'We deliver there. Delivery is ' + WB.money(f.fee) + (recurring() ? ' each delivery.' : '.'));
  }

  /* ---------- step 2: days and windows ---------- */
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
  function update() {
    var q = quote(), rent = st.kind === 'dispenser' && st.dmode === 'rent', rec = recurring(), lines = [];
    if (!q.ok && !q.outside) { $('#sumlines').innerHTML = '<div class="lbl">' + esc(q.error || '') + '</div>'; return; }
    (q.lines || []).forEach(function (l) { lines.push('<div><span class="lbl">' + esc(l.label) + '</span><span class="num">' + WB.money(l.amount) + '</span></div>'); });
    if (q.discount) lines.push('<div><span class="lbl">Promo ' + esc(st.promo) + ' (' + st.promoPct + '%)</span><span class="num">−' + WB.money(q.discount) + '</span></div>');
    var feeTxt;
    if (rent) feeTxt = '<span class="free">Included</span>';
    else if (q.outside) feeTxt = '<span class="ferr">Outside area</span>';
    else if (q.feeWaived) feeTxt = (q.estimated ? '' : '<span class="strike">' + WB.money(q.fee) + '</span>') + '<span class="free">Free</span>';
    else if (q.estimated) feeTxt = '<span class="lbl">from ' + WB.money(WB.from.fee) + '</span>';
    else feeTxt = '<span class="num">' + WB.money(q.fee) + '</span>';
    lines.push('<div><span class="lbl">Delivery' + (rec && !rent ? ' (each time)' : '') + '</span>' + feeTxt + '</div>');
    var total = q.ok ? q.total : 0;
    var per = rent ? ' / month' : rec ? ' / delivery' : '';
    var totalTxt = q.estimated && !q.feeWaived && !rent ? WB.money(total - q.fee) + '+' : WB.money(total);
    lines.push('<div class="grand"><span>' + (rec ? 'Each ' + (rent ? 'month' : 'delivery') : 'Total') + '</span><span class="num">' + totalTxt + '</span></div>');
    if (rec && !rent) lines.push('<div class="lbl" style="font-size:14px">' + esc(WB.plans[st.plan].label) + '. Cancel or change online any time.</div>');
    if (q.estimated && !rent) lines.push('<div class="lbl" style="font-size:14px">Delivery is set once we have your address.</div>');
    $('#sumlines').innerHTML = lines.join('');
    $('#sumtop').textContent = totalTxt + per;
    sums();
    paintPay(q);
  }
  function sums() {
    var w = WB.water[sku()];
    var s1 = st.kind === 'dispenser'
      ? (WB.dispensers[st.model].name + ', ' + (st.dmode === 'rent' ? 'rent monthly' : 'buy' + (st.qty > 1 ? ' × ' + st.qty : '')))
      : (st.qty + ' × ' + w.name + ', ' + (st.plan === 'once' ? 'one time' : WB.plans[st.plan].label.toLowerCase()));
    $('[data-sum="1"]').textContent = s1;
    var win = WB.store.windows.filter(function (x) { return x.id === st.win; })[0];
    $('[data-sum="2"]').textContent = [st.addr.street + (st.addr.apt ? ' ' + st.addr.apt : ''), st.addr.zip, st.date ? nice(st.date) : '', win ? win.time : ''].filter(Boolean).join(' · ');
  }

  /* ---------- steps ---------- */
  function open(n) {
    st.step = n;
    $$('.ostep').forEach(function (s) {
      var k = parseInt(s.getAttribute('data-step'), 10);
      s.classList.toggle('active', k === n);
      if (k < n) s.classList.add('done');
    });
    var sec = $('#s' + n);
    if (sec && n > 1) setTimeout(function () { sec.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, 30);
    if (n === 3) { mountPay(); if (window.fbq && !open.ic) { open.ic = 1; fbq('track', 'InitiateCheckout', { value: quote().total, currency: 'USD' }); } }
  }
  function tryAdvance(n) {
    if (n === 3) {
      var errs = [];
      if (!st.addr.street.trim()) errs.push('Enter your street address.');
      if (!/^\d{5}$/.test(st.addr.zip)) errs.push('Enter a 5-digit ZIP.');
      var f = WB.feeForMiles(st.miles);
      if (f.outside || (serverMsg && serverMsg.outside)) errs.push('That address is outside our delivery area.');
      if (!st.date) errs.push('Pick a delivery day.');
      if (!st.win) errs.push('Pick a time window.');
      if (errs.length) { var el = $('#feeline'); el.className = 'feeline bad'; el.textContent = errs.join(' '); return; }
      checkServer();
    }
    open(n);
  }

  /* ---------- payment ---------- */
  var stripe, elements, payEl, mountedFor = '';
  function cents(n) { return Math.max(50, Math.round(n * 100)); }
  function mountPay() {
    var rec = recurring();
    $('#paybtn').textContent = rec ? 'Continue to secure checkout' : 'Pay ' + WB.money(quote().total);
    if (rec) { $('#payel').innerHTML = '<div class="muted">You will enter your card on Stripe\'s secure checkout page, then come back here.</div>'; mountedFor = 'sub'; return; }
    if (mountedFor === 'once' && elements) return;
    if (!window.Stripe) { setTimeout(mountPay, 300); return; }
    stripe = stripe || window.Stripe(PK);
    elements = stripe.elements({ mode: 'payment', paymentMethodTypes: ['card'], amount: cents(quote().total), currency: 'usd', appearance: { theme: 'stripe', variables: { colorPrimary: '#0D47A1', borderRadius: '10px', fontFamily: 'Figtree, system-ui, sans-serif' } }, fonts: [{ cssSrc: 'https://fonts.googleapis.com/css2?family=Figtree:wght@500;600&display=swap' }] });
    $('#payel').innerHTML = '';
    payEl = elements.create('payment', { layout: 'tabs', fields: { billingDetails: { name: 'never', email: 'never', phone: 'never', address: 'never' } } });
    payEl.mount('#payel');
    mountedFor = 'once';
  }
  function paintPay(q) {
    $('#bottlenote').hidden = st.kind === 'dispenser';
    $('#promobox').hidden = recurring();
    if (st.step !== 3) return;
    if ((recurring() ? 'sub' : 'once') !== mountedFor) { mountedFor = ''; mountPay(); }
    if (!recurring() && elements && q.ok) { try { elements.update({ amount: cents(q.total) }); } catch (e) {} }
    $('#paybtn').textContent = recurring() ? 'Continue to secure checkout' : 'Pay ' + WB.money(q.ok ? q.total : 0);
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
    if (step) open(step);
  }
  $('#paybtn').addEventListener('click', function () {
    var btn = this; $('#payerr').hidden = true;
    var name = $('#name').value.trim(), phone = digits($('#phone').value), email = $('#email').value.trim();
    var errs = [];
    $$('#s3 .input').forEach(function (i) { i.classList.remove('err'); });
    if (!name) { errs.push('Add your name.'); $('#name').classList.add('err'); }
    if (phone.length < 10) { errs.push('Add a 10-digit phone number.'); $('#phone').classList.add('err'); }
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { errs.push('Check your email.'); $('#email').classList.add('err'); }
    if (errs.length) return payError(errs.join(' '));
    var label = btn.textContent; btn.disabled = true; btn.textContent = 'Working…';
    var done = function () { btn.disabled = false; btn.textContent = label; };
    if (recurring()) {
      post('/api/create-subscription-checkout', body({})).then(function (j) {
        if (!j.__ok || !j.url) { done(); return payError(j.error || 'Something went wrong. Call ' + WB.store.phone + '.', j.outside || j.unknown ? 2 : 0); }
        location.href = j.url;
      }).catch(function () { done(); payError('Network problem. Try again, or call ' + WB.store.phone + '.'); });
      return;
    }
    var shown = quote().total;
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
  });
  function success(j) {
    if (window.fbq) fbq('track', 'Purchase', { value: j.quote.total, currency: 'USD' });
    try { sessionStorage.removeItem('wb_contact'); } catch (e) {}
    var win = WB.store.windows.filter(function (x) { return x.id === st.win; })[0];
    $('.ogrid').hidden = true; $('.ohead').hidden = true;
    var d = $('#done'); d.hidden = false;
    $('#donetext').textContent = 'Order ' + j.orderId + ' is booked for ' + nice(st.date) + ', ' + (win ? win.time : '') + ', at ' + st.addr.street + '.';
    $('#donelines').innerHTML = j.quote.lines.map(function (l) { return '<div><span>' + esc(l.label) + '</span><span class="num">' + WB.money(l.amount) + '</span></div>'; }).join('') +
      '<div><span>Delivery</span><span>' + (j.quote.feeWaived ? '<span class="free">Free</span>' : WB.money(j.quote.fee)) + '</span></div><div class="grand"><span>Paid</span><span class="num">' + WB.money(j.quote.total) + '</span></div>';
    if (st.kind === 'water') $('#upsell').href = '/order?sku=' + sku() + '&qty=' + st.qty + '&plan=biweekly';
    else { $('#upsell').href = '/order?sku=ro5&qty=2'; $('#upsell').textContent = 'Now order water'; }
    window.scrollTo(0, 0);
  }

  /* ---------- mobile summary toggle ---------- */
  $('.osum-toggle').addEventListener('click', function () {
    var b = $('#osumbody'), o = !b.classList.contains('open');
    b.classList.toggle('open', o); this.setAttribute('aria-expanded', String(o));
  });

  /* ---------- boot ---------- */
  $('#zip').value = st.addr.zip;
  paintStep1(); paintDays(); paintWins(); paintFee(); update();
  open(st.jump ? 2 : 1);
  if (st.jump) $('#s1').classList.add('done');
  fetch('/api/delivery-config').then(function (r) { return r.json(); }).then(function (c) {
    if (Array.isArray(c.blockedDates)) st.cfg.blockedDates = c.blockedDates;
    if (typeof c.cutoffHour === 'number') st.cfg.cutoffHour = c.cutoffHour;
    if (Array.isArray(c.disabledProducts)) st.cfg.disabledProducts = c.disabledProducts;
    paintDays(); paintWins(); paintAddons(); update();
  }).catch(function () {});
})();
