/* Waterboy checkout: one page, one pay button. Prices come from prices.js;
   the server recomputes every amount with the same file (docs/API.md). */
(function () {
  'use strict';
  var WB = window.WB;
  var PK = 'pk_live_51Tqi6kLXa6QDwCZAvbMmFTcFOaLMaNQOApvlYV2GBUnH90DXSJySe23wyFW4wogkwhyswHdHnnyg5mXIvC8yY4Wm00LxlXeDfz';
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

  var st = {
    kind: 'water', type: 'ro', size: 5, qty: 3, plan: 'biweekly',
    model: 'brioBottom', dmode: 'rent',
    addr: { street: '', apt: '', city: 'Elk Grove', state: 'CA', zip: '', lat: null, lng: null, placeId: '' },
    miles: null, date: '', win: '', notes: '', firstOrder: true, promo: '', promoPct: 0,
    cfg: { blockedDates: [], cutoffHour: WB.store.cutoffHour }
  };

  /* ---------- helpers ---------- */
  var PRE = { ro: 'ro', alkaline: 'alk', hydrogen: 'hyd' };
  function sku() { return PRE[st.type] + st.size; }
  function isRent() { return st.kind === 'dispenser' && st.dmode === 'rent'; }
  function recurring() { return st.kind === 'dispenser' ? st.dmode === 'rent' : st.plan !== 'once'; }
  function cart() {
    if (st.kind === 'dispenser') return { kind: 'dispenser', model: st.model, mode: st.dmode, qty: 1 };
    return { kind: 'water', sku: sku(), qty: st.qty, plan: st.plan, addons: {} };
  }
  function digits(s) { return String(s || '').replace(/\D/g, ''); }
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function pt() {
    var p = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hour12: false }).formatToParts(new Date());
    var o = {}; p.forEach(function (x) { o[x.type] = x.value; });
    return { ymd: o.year + '-' + o.month + '-' + o.day, hour: parseInt(o.hour, 10) % 24 };
  }
  function addDays(ymd, n) { var d = new Date(ymd + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
  function dow(ymd) { return new Date(ymd + 'T12:00:00Z').getUTCDay(); }
  function nice(ymd) { return new Date(ymd + 'T12:00:00Z').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' }); }
  function post(url, b) {
    return fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) })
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

  /* ---------- deep links from the homepage, pricing and ads ---------- */
  (function readParams() {
    var q = new URLSearchParams(location.search), s = q.get('sku'), w = q.get('water');
    if (s && WB.water[s]) { st.type = WB.water[s].type; st.size = WB.water[s].size; }
    else if (w) { st.type = WB.waterTypes[w] ? w : 'ro'; st.size = st.type === 'hydrogen' ? 1 : 5; }
    if (q.get('qty')) st.qty = Math.max(1, Math.min(WB.delivery.maxQty, parseInt(q.get('qty'), 10) || 3));
    var p = q.get('plan'); if (p && (p === 'once' || WB.plans[p])) st.plan = p;
    if (st.type === 'hydrogen') st.plan = 'once';
    if (/^\d{5}$/.test(q.get('zip') || '')) st.addr.zip = q.get('zip');
    if (q.get('product') === 'dispenser' || q.get('model')) {
      st.kind = 'dispenser';
      if (WB.dispensers[q.get('model')]) st.model = q.get('model');
      if (q.get('mode') === 'buy') st.dmode = 'buy';
    }
  })();
  try { var draft = JSON.parse(sessionStorage.getItem('wb_contact') || '{}'); ['name', 'phone', 'email'].forEach(function (k) { if (draft[k]) $('#' + k).value = draft[k]; }); } catch (e) {}

  /* ---------- your water ---------- */
  function fromPrice(type) {
    var sizes = WB.waterTypes[type].sizes, best = WB.water[PRE[type] + sizes[0]];
    return WB.money(best.price) + (type === 'hydrogen' ? ' per gallon' : ' per 5-gal');
  }
  $$('[data-from]').forEach(function (el) { el.textContent = fromPrice(el.getAttribute('data-from')); });

  function paintSizes() {
    var all = WB.waterTypes[st.type].sizes, hydT = st.type === 'hydrogen';
    if (all.indexOf(st.size) < 0) st.size = all[0];
    if (!hydT && st.size !== 5) st.moreSizes = true;
    var sizes = hydT || st.moreSizes ? all : [5];
    var mb = $('#moreSizes');
    mb.hidden = hydT || all.length < 2;
    mb.textContent = st.moreSizes ? 'Fewer size options' : 'More size options';
    mb.setAttribute('aria-expanded', String(!!st.moreSizes));
    $('#sizeOpts').classList.toggle('one', sizes.length === 1);
    $('#sizeOpts').innerHTML = sizes.map(function (z) {
      var w = WB.water[PRE[st.type] + z], hyd = st.type === 'hydrogen';
      var label = hyd ? (z === 1 ? '1 gallon' : '3 gallons') : z + ' gallon';
      var sub = hyd ? (z === 1 ? 'Single gallon' : 'Three gallons') : (z === 5 ? WB.money(w.price / 5) + ' a gallon' : 'Lighter to lift');
      var best = !hyd && z === 5;
      return '<label class="opt' + (best ? ' is-rec' : '') + '"><input type="radio" name="size" value="' + z + '"' + (z === st.size ? ' checked' : '') + '>' +
        (best ? '<span class="opt-badge">Best value</span>' : '') +
        '<span class="opt-t">' + label + '</span><span class="opt-s">' + sub + '</span><span class="opt-p">' + WB.money(w.price) + '</span></label>';
    }).join('');
    $('#lQty').textContent = st.type === 'hydrogen' ? 'How many' : 'Bottles';
  }
  function paintPlans() {
    var hyd = st.type === 'hydrogen';
    $$('input[name=plan]').forEach(function (i) { i.disabled = hyd && i.value !== 'once'; i.checked = i.value === st.plan; });
    var h = $('#planHint');
    if (hyd) h.textContent = 'Hydrogen is filled to order, so it comes as a one-time delivery.';
    else if (st.plan === 'once') h.textContent = 'One delivery. You can set up a schedule any time.';
    else h.textContent = 'Same day and window each time. Change or cancel online whenever you like.';
  }
  function paintWater() {
    $('#waterPane').hidden = st.kind !== 'water';
    $('#dispPane').hidden = st.kind !== 'dispenser';
    $('#toDispenser').hidden = st.kind !== 'water';
    $$('input[name=wtype]').forEach(function (i) { i.checked = i.value === st.type; });
    $$('input[name=dmodel]').forEach(function (i) { i.checked = i.value === st.model; });
    $$('input[name=dmode]').forEach(function (i) { i.checked = i.value === st.dmode; });
    $('#qty').textContent = st.qty;
    paintSizes(); paintPlans();
  }
  document.addEventListener('change', function (e) {
    var t = e.target;
    if (t.name === 'wtype') { st.type = t.value; if (st.type === 'hydrogen') { st.plan = 'once'; st.qty = Math.min(st.qty, 6); } else if (st.plan === 'once' && !st.userPickedOnce) st.plan = 'biweekly'; paintWater(); update(); }
    else if (t.name === 'size') { st.size = parseInt(t.value, 10); update(); }
    else if (t.name === 'plan') { st.plan = t.value; st.userPickedOnce = t.value === 'once'; paintPlans(); paintDays(); update(); }
    else if (t.name === 'dmodel') { st.model = t.value; update(); }
    else if (t.name === 'dmode') { st.dmode = t.value; update(); }
  });
  document.addEventListener('click', function (e) {
    var t;
    if ((t = e.target.closest('[data-q]'))) { st.qty = Math.max(1, Math.min(WB.delivery.maxQty, st.qty + parseInt(t.getAttribute('data-q'), 10))); $('#qty').textContent = st.qty; update(); }
    else if ((t = e.target.closest('[data-win]'))) { if (!t.disabled) { st.win = t.getAttribute('data-win'); paintWins(); } }
  });
  /* typed delivery day: commit on blur / Enter, live hint while typing */
  $('#ddate').addEventListener('change', function () { paintDays(true); paintWins(); });
  $('#ddate').addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); paintDays(true); paintWins(); } });
  $('#ddate').addEventListener('input', function () { paintDays('live'); });
  $('#dateCal').addEventListener('click', function () {
    var pk = $('#ddatePick'); pk.min = $('#ddate').min || ''; pk.max = $('#ddate').max || ''; pk.value = st.date || '';
    try { pk.showPicker(); } catch (err) { pk.focus(); pk.click(); }
  });
  $('#ddatePick').addEventListener('change', function () { if (this.value) { $('#ddate').value = this.value; paintDays(true); paintWins(); } });
  $('#moreSizes').addEventListener('click', function () {
    st.moreSizes = !st.moreSizes;
    if (!st.moreSizes) st.size = 5;
    paintSizes(); update();
    if (st.moreSizes) { var r = $('#sizeOpts input[value="3"]'); if (r) r.focus(); }
  });
  $('#toDispenser').addEventListener('click', function () { st.kind = 'dispenser'; paintWater(); update(); });
  $('#toWater').addEventListener('click', function () { st.kind = 'water'; paintWater(); update(); });

  /* ---------- address ---------- */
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
          items = (d.features || []).filter(function (f) { return /^(California|CA)$/.test(f.properties.state || ''); }).map(function (f) {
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
      clearErr('street'); paintFee(); update(); checkServer();
    };
    if (it.src === 'g') {
      fetch('/api/place-details?placeId=' + encodeURIComponent(it.placeId)).then(function (r) { return r.json(); })
        .then(function (d) { if (d.ok) apply(d.street, d.city, d.zip, d.lat, d.lng, it.placeId); else apply(it.main, '', '', null, null, it.placeId); })
        .catch(function () { apply(it.main, '', '', null, null, it.placeId); });
    } else apply(it.street, it.city, it.zip, it.lat, it.lng, '');
  }
  $('#street').addEventListener('input', function () {
    st.addr.street = this.value; st.addr.lat = st.addr.lng = null; st.addr.placeId = ''; st.miles = null; serverMsg = null;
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
    st.addr.zip = z; clearErr('zip'); paintFee(); update(); if (z.length === 5) checkServer();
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
    var el = $('#feeline'), f = WB.feeForMiles(st.miles);
    if (serverMsg && serverMsg.outside) { el.className = 'feeline bad'; el.textContent = serverMsg.error; return; }
    if (st.miles == null) {
      var e = /^\d{5}$/.test(st.addr.zip) ? WB.estimateForZip(st.addr.zip) : null;
      if (e && e.outside) { el.className = 'feeline bad'; el.textContent = 'ZIP ' + st.addr.zip + ' looks past our 9-mile area. Enter your street address to check, or call ' + WB.store.phone + '.'; return; }
      el.className = 'feeline'; el.textContent = e && !e.unknown ? 'Delivery to ' + st.addr.zip + ' is about ' + WB.money(e.fee) + '. Pick your address from the list to confirm.' : '';
      return;
    }
    if (f.outside) { el.className = 'feeline bad'; el.textContent = 'That address is about ' + Math.round(st.miles) + ' miles away, past our 9-mile area. Call ' + WB.store.phone + ' and we will see what we can do.'; return; }
    el.className = 'feeline ok';
    el.textContent = isRent() ? 'We deliver there. Delivery and setup come with the rental.'
      : (st.firstOrder && recurring() ? 'We deliver there. Delivery is ' + WB.money(f.fee) + ', and your first one is free.' : 'We deliver there. Delivery is ' + WB.money(f.fee) + (recurring() ? ' each time.' : '.'));
  }

  /* ---------- day and window ---------- */
  var MAXDAYS = 60;
  function dayProblem(d) {
    var now = pt();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d || '')) return 'Pick a delivery date.';
    if (d < now.ymd) return 'That date has passed. Pick a day from today on.';
    if (d > addDays(now.ymd, MAXDAYS)) return 'Pick a date within the next two months.';
    if (WB.store.days.indexOf(dow(d)) < 0) return 'We deliver Monday to Saturday. Pick another day.';
    if ((st.cfg.blockedDates || []).indexOf(d) >= 0) return 'We\'re closed that day. Pick another one.';
    if (d === now.ymd && (now.hour >= st.cfg.cutoffHour || !WB.store.windows.some(function (w) { return w.end > now.hour + 1; }))) return 'Today\'s orders are closed. Pick tomorrow or later.';
    return '';
  }
  var WD = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
  var MON = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
  function ymdOf(y, m, d) {
    var dt = new Date(Date.UTC(y, m - 1, d, 12));
    if (dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return '';
    return dt.toISOString().slice(0, 10);
  }
  function withYear(m, d, y) {
    var now = pt(), cy = parseInt(now.ymd.slice(0, 4), 10);
    if (y) { y = parseInt(y, 10); if (y < 100) y += 2000; return ymdOf(y, m, d); }
    var x = ymdOf(cy, m, d);
    return x && x < now.ymd ? ymdOf(cy + 1, m, d) : x;
  }
  /* "tomorrow", "tue", "next friday", "12/8", "12-8-26", "dec 8", "8 december", "2026-12-08" -> YYYY-MM-DD or '' */
  function parseDay(raw) {
    var s = String(raw || '').toLowerCase().replace(/(\d)(st|nd|rd|th)\b/g, '$1').replace(/[,]/g, ' ').replace(/\s+/g, ' ').trim();
    var now = pt(), m;
    if (!s) return '';
    if (s === 'today') return now.ymd;
    if (/^(tomorrow|tmrw|tmr|tomorow|tommorow)$/.test(s)) return addDays(now.ymd, 1);
    if ((m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/))) return ymdOf(+m[1], +m[2], +m[3]);
    if ((m = s.match(/^(\d{1,2})[\/.\-](\d{1,2})(?:[\/.\-](\d{2,4}))?$/))) return withYear(+m[1], +m[2], m[3]);
    if ((m = s.match(/^(next |this )?([a-z]{3,9})$/))) {
      var i = WD.indexOf(m[2].slice(0, 3));
      if (i >= 0) { for (var k = 1; k <= 7; k++) { var x = addDays(now.ymd, k); if (dow(x) === i) return m[1] === 'next ' ? addDays(x, 7) : x; } }
    }
    if ((m = s.match(/^(?:[a-z]+ )?([a-z]{3,9})\.? (\d{1,2})(?: (\d{2,4}))?$/)) && MON.indexOf(m[1].slice(0, 3)) >= 0) return withYear(MON.indexOf(m[1].slice(0, 3)) + 1, +m[2], m[3]);
    if ((m = s.match(/^(\d{1,2}) ([a-z]{3,9})(?: (\d{2,4}))?$/)) && MON.indexOf(m[2].slice(0, 3)) >= 0) return withYear(MON.indexOf(m[2].slice(0, 3)) + 1, +m[1], m[3]);
    return '';
  }
  function firstOpenFrom(d) { for (var i = 0; i < MAXDAYS; i++) { var x = addDays(d, i); if (!dayProblem(x)) return x; } return ''; }
  function paintDays(fromUser) {
    var now = pt(), tomorrow = addDays(now.ymd, 1), inp = $('#ddate'), hint = $('#dateHint');
    inp.min = now.ymd; inp.max = addDays(now.ymd, MAXDAYS);
    function label(d) { return (d === now.ymd ? 'Today, ' : d === tomorrow ? 'Tomorrow, ' : '') + nice(d); }
    function ok(d) { hint.className = 'co-hint'; hint.textContent = label(d) + (recurring() ? '. Your plan repeats on this weekday.' : '.'); }
    if (fromUser === 'live') {               // while typing: preview only, never overwrite the field
      if (!inp.value.trim()) { hint.className = 'co-hint'; hint.textContent = 'Type a day like Tuesday, tomorrow or 12/8.'; return; }
      var pd = parseDay(inp.value), pp = pd ? dayProblem(pd) : '';
      if (pd && !pp) { hint.className = 'co-hint'; hint.textContent = label(pd) + '. Press Enter or tab out to set it.'; }
      else { hint.className = 'co-hint'; hint.textContent = pp || 'Keep typing: a day name, tomorrow, or a date like 12/8.'; }
      return;
    }
    if (fromUser) {
      var d = parseDay(inp.value), prob = d ? dayProblem(d) : (inp.value.trim() ? 'We couldn\'t read that. Try a day like Tuesday, tomorrow or 12/8.' : 'Pick a delivery day.');
      if (prob) { st.date = ''; hint.className = 'co-hint ferr'; hint.textContent = prob; return; }
      st.date = d; inp.value = nice(d); ok(d); return;
    }
    if (!st.date || dayProblem(st.date)) st.date = firstOpenFrom(tomorrow);
    if (document.activeElement !== inp) inp.value = st.date ? nice(st.date) : '';
    if (st.date) ok(st.date);
  }
  function paintWins() {
    var now = pt(), today = st.date === now.ymd, firstOpen = '';
    var html = WB.store.windows.map(function (w) {
      var dis = today && w.end <= now.hour + 1;
      if (!dis && !firstOpen) firstOpen = w.id;
      if (dis && st.win === w.id) st.win = '';
      return '<button type="button" class="opt win" role="radio" data-win="' + w.id + '" aria-checked="__' + w.id + '__"' + (dis ? ' disabled' : '') + '><span class="opt-t">' + w.label + '</span><span class="opt-s">' + w.time + '</span></button>';
    }).join('');
    if (!st.win) st.win = firstOpen;
    $('#wins').innerHTML = html.replace(/__(\w+)__/g, function (_, id) { return String(id === st.win); });
  }

  /* ---------- summary ---------- */
  function quote() {
    var est = st.miles == null;
    var q = WB.quote(cart(), { miles: est ? 0.5 : st.miles, firstOrder: st.firstOrder, promoPercent: st.promoPct });
    q.estimated = est; return q;
  }
  function update() {
    var q = quote(), rent = isRent(), rec = recurring(), L = [];
    if (!q.ok && !q.outside) { $('#sumlines').innerHTML = '<div><span class="lbl">' + esc(q.error || '') + '</span></div>'; return; }
    (q.lines || []).forEach(function (l) { L.push('<div><span class="lbl">' + esc(l.label) + '</span><span class="num">' + WB.money(l.amount) + '</span></div>'); });
    if (q.discount) L.push('<div><span class="lbl">Promo ' + esc(st.promo) + '</span><span class="num">-' + WB.money(q.discount) + '</span></div>');
    var fee;
    if (rent) fee = '<span class="free">Included</span>';
    else if (q.outside) fee = '<span class="ferr">Outside area</span>';
    else if (q.feeWaived || q.firstCredit) fee = (q.estimated ? '' : '<span class="strike">' + WB.money(q.fee) + '</span>') + '<span class="free">' + (rec ? 'Free first time' : 'Free') + '</span>';
    else if (q.estimated) fee = '<span class="lbl">from ' + WB.money(WB.from.fee) + '</span>';
    else fee = '<span class="num">' + WB.money(q.fee) + '</span>';
    L.push('<div><span class="lbl">Delivery</span>' + fee + '</div>');
    var total = q.ok ? (q.firstCredit ? q.firstTotal : q.total) : 0;
    var label = rent ? 'Today, then monthly' : rec ? 'First delivery' : 'Total';
    L.push('<div class="grand"><span>' + label + '</span><span class="num">' + WB.money(total) + '</span></div>');
    $('#sumlines').innerHTML = L.join('');
    var note = '';
    if (rec && !rent && q.ok) note = 'Then ' + (q.estimated ? WB.money(q.subtotal) + ' plus delivery' : WB.money(q.total)) + ' ' + WB.plans[st.plan].label.toLowerCase() + '. Cancel any time.';
    else if (rent) note = 'Billed monthly. Cancel any time and we pick it up.';
    else if (st.kind === 'water' && st.type !== 'hydrogen' && q.ok) note = 'Start a plan instead and your first delivery is free.';
    else if (q.estimated) note = 'Delivery is set once we have your address.';
    $('#sumnote').textContent = note;
    $('#sumtop').textContent = WB.money(total);
    $('#bottleRule').hidden = st.kind === 'dispenser';
    $('#promoToggle').hidden = rec;
    if (rec) $('#promoBox').hidden = true;
    paintPay(q, total);
  }

  /* ---------- payment ---------- */
  var stripe, elements, payEl, mounted = '';
  function cents(n) { return Math.max(50, Math.round(n * 100)); }
  function paintPay(q, total) {
    var rec = recurring();
    $('#paybtn').textContent = rec ? 'Continue to secure payment' : 'Pay ' + WB.money(total);
    if (rec) {
      if (mounted !== 'sub') { $('#payel').innerHTML = '<p class="co-hint">You\'ll confirm your card on Stripe\'s secure page, then come right back here.</p>'; mounted = 'sub'; elements = null; }
      return;
    }
    if (mounted === 'once' && elements) { try { elements.update({ amount: cents(total) }); } catch (e) {} return; }
    if (!window.Stripe) { setTimeout(function () { update(); }, 300); return; }
    stripe = stripe || window.Stripe(PK);
    elements = stripe.elements({ mode: 'payment', paymentMethodTypes: ['card'], amount: cents(total), currency: 'usd', appearance: { theme: 'stripe', variables: { colorPrimary: '#0D47A1', borderRadius: '10px', fontFamily: 'Geist, system-ui, sans-serif' } }, fonts: [{ cssSrc: 'https://fonts.googleapis.com/css2?family=Geist:wght@400;500;600&display=swap' }] });
    $('#payel').innerHTML = '';
    payEl = elements.create('payment', { layout: 'tabs', fields: { billingDetails: { name: 'never', email: 'never', phone: 'never', address: 'never' } } });
    payEl.mount('#payel');
    mounted = 'once';
  }
  ['name', 'phone', 'email'].forEach(function (id) {
    $('#' + id).addEventListener('input', function () { clearErr(id); });
    $('#' + id).addEventListener('change', function () {
      try { sessionStorage.setItem('wb_contact', JSON.stringify({ name: $('#name').value, phone: $('#phone').value, email: $('#email').value })); } catch (e) {}
      if (id !== 'name') { lastCheck = ''; checkServer(); }
    });
  });
  $('#promoToggle').addEventListener('click', function () { $('#promoBox').hidden = !$('#promoBox').hidden; if (!$('#promoBox').hidden) $('#promo').focus(); });
  $('#promobtn').addEventListener('click', function () {
    var code = $('#promo').value.trim().toUpperCase(), msg = $('#promomsg');
    if (!code) return;
    if (!st.addr.street || !/^\d{5}$/.test(st.addr.zip)) { msg.textContent = 'Add your address first, then apply the code.'; return; }
    st.promo = code; lastCheck = '';
    post('/api/create-payment-intent', body({ quoteOnly: true })).then(function (j) {
      st.promoPct = j.__ok ? (j.promoPercent || 0) : 0;
      if (!st.promoPct) { st.promo = ''; msg.textContent = 'That code isn\'t valid for this order.'; }
      else msg.textContent = code + ' applied: ' + st.promoPct + '% off.';
      update();
    });
  });

  /* ---------- validation ---------- */
  function setErr(id, text) {
    var el = $('#' + id); if (!el) return;
    el.classList.add('err'); el.setAttribute('aria-invalid', 'true');
    var m = el.parentNode.querySelector('.ferr');
    if (!m) { m = document.createElement('p'); m.className = 'ferr'; el.parentNode.appendChild(m); }
    m.textContent = text;
  }
  function clearErr(id) {
    var el = $('#' + id); if (!el) return;
    el.classList.remove('err'); el.removeAttribute('aria-invalid');
    var m = el.parentNode.querySelector('.ferr'); if (m) m.remove();
  }
  function validate() {
    var bad = [];
    if (!st.addr.street.trim()) { setErr('street', 'Enter your street address.'); bad.push('street'); }
    if (!/^\d{5}$/.test(st.addr.zip)) { setErr('zip', '5-digit ZIP.'); bad.push('zip'); }
    var f = WB.feeForMiles(st.miles);
    if (f.outside || (serverMsg && serverMsg.outside)) { setErr('street', 'That address is outside our delivery area.'); bad.push('street'); }
    if (!$('#name').value.trim()) { setErr('name', 'Add your name.'); bad.push('name'); }
    if (digits($('#phone').value).length < 10) { setErr('phone', 'Add a 10-digit phone number.'); bad.push('phone'); }
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test($('#email').value.trim())) { setErr('email', 'Check your email address.'); bad.push('email'); }
    if (!st.date || !st.win) bad.push('days');
    if (bad.length) {
      var first = bad[0] === 'days' ? $('#ddate') : $('#' + bad[0]);
      first.scrollIntoView({ behavior: 'smooth', block: 'center' });
      if (first.focus) setTimeout(function () { first.focus({ preventScroll: true }); }, 350);
    }
    return !bad.length;
  }

  /* ---------- pay ---------- */
  function payError(t) { var b = $('#payerr'); b.hidden = false; b.textContent = t; b.scrollIntoView({ behavior: 'smooth', block: 'center' }); }
  $('#paybtn').addEventListener('click', function () {
    var btn = this; $('#payerr').hidden = true;
    if (!validate()) return;
    var name = $('#name').value.trim(), phone = digits($('#phone').value), email = $('#email').value.trim();
    var label = btn.textContent; btn.disabled = true; btn.textContent = 'One moment';
    var done = function () { btn.disabled = false; btn.textContent = label; };
    if (window.fbq && !btn.ic) { btn.ic = 1; fbq('track', 'InitiateCheckout', { value: quote().total, currency: 'USD' }); }
    if (recurring()) {
      post('/api/create-subscription-checkout', body({})).then(function (j) {
        if (!j.__ok || !j.url) { done(); return payError(j.error || 'Something went wrong. Call ' + WB.store.phone + '.'); }
        location.href = j.url;
      }).catch(function () { done(); payError('Network problem. Try again, or call ' + WB.store.phone + '.'); });
      return;
    }
    var shown = quote().total;
    elements.submit().then(function (r) {
      if (r.error) throw { handled: true, msg: r.error.message };
      return post('/api/create-payment-intent', body({}));
    }).then(function (j) {
      if (!j.__ok || !j.clientSecret) throw { handled: true, msg: j.error || 'Something went wrong.' };
      if (Math.abs(j.quote.total - shown) > 0.009) {
        st.firstOrder = !!j.quote.feeWaived; if (typeof j.quote.miles === 'number') st.miles = j.quote.miles;
        update();
        throw { handled: true, msg: 'Your total is now ' + WB.money(j.quote.total) + (j.quote.feeWaived ? '' : ' (the free first delivery is for new customers)') + '. Press pay again to confirm.' };
      }
      return stripe.confirmPayment({
        elements: elements, clientSecret: j.clientSecret, redirect: 'if_required',
        confirmParams: { return_url: location.origin + '/thanks?type=once&v=' + j.quote.total, payment_method_data: { billing_details: { name: name, email: email, phone: phone, address: { line1: st.addr.street, line2: st.addr.apt, city: st.addr.city, state: 'CA', postal_code: st.addr.zip, country: 'US' } } } }
      }).then(function (res) { return { res: res, j: j }; });
    }).then(function (x) {
      if (x.res.error) throw { handled: true, msg: x.res.error.message };
      success(x.j);
    }).catch(function (err) { done(); payError(err && err.handled ? err.msg : 'Payment did not go through. Try again, or call ' + WB.store.phone + '.'); });
  });
  function success(j) {
    if (window.fbq) fbq('track', 'Purchase', { value: j.quote.total, currency: 'USD' });
    try { sessionStorage.removeItem('wb_contact'); } catch (e) {}
    var win = WB.store.windows.filter(function (x) { return x.id === st.win; })[0];
    $('#checkout').hidden = true;
    $('#done').hidden = false;
    $('#donetext').textContent = 'Order ' + j.orderId + ' is booked for ' + nice(st.date) + ', ' + (win ? win.time : '') + ', at ' + st.addr.street + '.';
    $('#donelines').innerHTML = j.quote.lines.map(function (l) { return '<div><span>' + esc(l.label) + '</span><span class="num">' + WB.money(l.amount) + '</span></div>'; }).join('') +
      '<div><span>Delivery</span><span>' + (j.quote.feeWaived ? '<span class="free">Free</span>' : WB.money(j.quote.fee)) + '</span></div><div class="grand"><span>Paid</span><span class="num">' + WB.money(j.quote.total) + '</span></div>';
    if (st.kind === 'water' && st.type !== 'hydrogen') $('#upsell').href = '/order?sku=' + sku() + '&qty=' + st.qty + '&plan=biweekly';
    else { $('#upsell').href = '/order?sku=ro5&qty=3&plan=biweekly'; $('#upsell').textContent = 'Set up water delivery'; }
    window.scrollTo(0, 0);
  }

  /* ---------- mobile summary ---------- */
  $('.co-sum-toggle').addEventListener('click', function () {
    var b = $('#sumBody'), o = !b.classList.contains('open');
    b.classList.toggle('open', o); this.setAttribute('aria-expanded', String(o));
  });

  /* ---------- boot ---------- */
  $('#zip').value = st.addr.zip;
  paintWater(); paintDays(); paintWins(); paintFee(); update();
  fetch('/api/delivery-config').then(function (r) { return r.json(); }).then(function (c) {
    if (Array.isArray(c.blockedDates)) st.cfg.blockedDates = c.blockedDates;
    if (typeof c.cutoffHour === 'number') st.cfg.cutoffHour = c.cutoffHour;
    paintDays(); paintWins();
  }).catch(function () {});
})();
