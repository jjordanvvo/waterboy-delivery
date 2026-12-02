/* Waterboy Delivery: shared site script. Needs /prices.js (window.WB). */
(function () {
  'use strict';
  var WB = window.WB;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

  /* ---- keep displayed prices in step with prices.js ---- */
  function get(path) { return path.split('.').reduce(function (o, k) { return o == null ? o : o[k]; }, WB); }
  $$('[data-price]').forEach(function (el) {
    var v = get(el.getAttribute('data-price'));
    if (typeof v !== 'number') return;
    var p = el.getAttribute('data-price');
    el.textContent = /\.price|tiers|lostFee/.test(p) ? WB.money(v) : WB.moneyShort(v);
  });

  /* ---- smooth scroll across the site (Lenis), never on reduced motion ---- */
  if (window.Lenis && !(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches)) {
    var lenis = new window.Lenis({ lerp: 0.12, wheelMultiplier: 1, smoothWheel: true, anchors: { offset: -80 } });
    window.wbLenis = lenis;
    (function raf(t) { lenis.raf(t); requestAnimationFrame(raf); })(performance.now());
  }

  /* ---- UTM capture (sent with orders and leads) ---- */
  try {
    var q = new URLSearchParams(location.search), utm = {};
    ['source', 'medium', 'campaign', 'content', 'term'].forEach(function (k) { if (q.get('utm_' + k)) utm[k] = q.get('utm_' + k); });
    if (Object.keys(utm).length) sessionStorage.setItem('wb_utm', JSON.stringify(utm));
  } catch (e) {}
  window.wbUtm = function () { try { return JSON.parse(sessionStorage.getItem('wb_utm') || '{}'); } catch (e) { return {}; } };

  /* ---- drawer ---- */
  var drawer = $('#drawer'), openBtn = $('[data-drawer-open]');
  function setDrawer(open) {
    if (!drawer) return;
    drawer.classList.toggle('open', open);
    drawer.setAttribute('aria-hidden', open ? 'false' : 'true');
    if (openBtn) openBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
    document.body.style.overflow = open ? 'hidden' : '';
    if (window.wbLenis) { if (open) window.wbLenis.stop(); else window.wbLenis.start(); }
    if (open) { var f = $('.drawer-panel a', drawer); if (f) f.focus(); } else if (openBtn) openBtn.focus();
  }
  if (openBtn) openBtn.addEventListener('click', function () { setDrawer(true); });
  $$('[data-drawer-close]').forEach(function (b) { b.addEventListener('click', function () { setDrawer(false); }); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && drawer && drawer.classList.contains('open')) setDrawer(false); });

  /* ---- sticky order bar (phones): appears after the first screen ---- */
  var sbar = $('#sbar');
  if (sbar) {
    var cards = $$('[data-ocard], form[data-lead], [data-nosbar]');
    var cardInView = function () {
      return cards.some(function (c) { var r = c.getBoundingClientRect(); return r.top < window.innerHeight && r.bottom > 0; });
    };
    var onScroll = function () {
      var show = !cardInView() && window.scrollY > window.innerHeight * 0.85 && (window.innerHeight + window.scrollY) < document.body.scrollHeight - 160;
      sbar.classList.toggle('show', show);
      sbar.setAttribute('aria-hidden', show ? 'false' : 'true');
      var a = $('a', sbar); if (a) a.tabIndex = show ? 0 : -1;
    };
    window.addEventListener('scroll', onScroll, { passive: true }); onScroll();
  }

  /* ---- one restrained reveal ---- */
  if ('IntersectionObserver' in window) {
    var io = new IntersectionObserver(function (es) { es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }); }, { rootMargin: '0px 0px -8% 0px' });
    $$('.rv').forEach(function (el) { io.observe(el); });
  } else $$('.rv').forEach(function (el) { el.classList.add('in'); });

  /* ---- ZIP estimate (homepage card, delivery page, free-delivery) ---- */
  window.wbZipMessage = function (zip) {
    zip = String(zip || '').trim();
    if (!/^\d{5}$/.test(zip)) return { cls: '', text: '' };
    var r = WB.estimateForZip(zip);
    if (r.unknown) return { cls: '', text: 'We price delivery from your exact street address at checkout.' };
    if (r.outside) return { cls: 'bad', text: zip + ' is about ' + Math.round(r.miles) + ' miles out, past our 9-mile area. Call ' + WB.store.phone + ' to ask.' };
    return { cls: 'ok', fee: r.fee, text: 'We deliver to ' + zip + '. Delivery is about ' + WB.money(r.fee) + ', and free on your first plan delivery.' };
  };
  /* ZIP checker: result card + pin on the map. data-zipcheck="fees" also shows the fee (delivery page only). */
  function zipCoords(zip) {
    var c = WB.zips[zip];
    if (c) return Promise.resolve({ lat: c[0], lng: c[1] });
    return fetch('https://photon.komoot.io/api/?limit=5&osm_tag=place:postcode&q=' + zip + '%20California')
      .then(function (r) { return r.json(); })
      .then(function (d) { var f = (d.features || []).filter(function (x) { return x.properties && (x.properties.postcode === zip || x.properties.name === zip) && /^(California|CA)$/.test(x.properties.state || ''); })[0]; return f ? { lat: f.geometry.coordinates[1], lng: f.geometry.coordinates[0] } : null; })
      .catch(function () { return null; });
  }
  $$('[data-zipcheck]').forEach(function (form) {
    var inp = $('input', form), btn = $('button', form), old = $('.zipmsg', form), showFees = form.getAttribute('data-zipcheck') === 'fees';
    var card = document.createElement('div'); card.className = 'zipres'; card.setAttribute('role', 'status'); card.setAttribute('aria-live', 'polite');
    if (old) old.replaceWith(card); else form.appendChild(card);
    var lastZip = '';
    function show(kind, title, text, cta) {
      card.className = 'zipres show ' + kind;
      card.innerHTML = '';
      var h = document.createElement('b'); h.textContent = title; card.appendChild(h);
      var p = document.createElement('p'); p.textContent = text; card.appendChild(p);
      if (cta) { var a = document.createElement('a'); a.className = 'btn ' + (kind === 'ok' ? 'btn-primary' : 'btn-ghost') + ' btn-sm'; a.href = cta[1]; a.textContent = cta[0]; card.appendChild(a); }
    }
    function run(e) {
      if (e) e.preventDefault();
      var zip = String(inp.value || '').replace(/\D/g, '').slice(0, 5); inp.value = zip;
      if (zip.length !== 5) { show('bad', 'Enter a 5-digit ZIP', 'For example 95758.'); inp.focus(); return; }
      if (zip === lastZip && card.classList.contains('show') && !e) return;
      lastZip = zip;
      btn.disabled = true; var label = btn.textContent; btn.textContent = 'Checking';
      zipCoords(zip).then(function (c) {
        btn.disabled = false; btn.textContent = label;
        if (!c) { show('maybe', 'We couldn\'t place ' + zip, 'Put your street address in at checkout and we\'ll price it exactly, or call or text ' + WB.store.phone + '.', ['Start your order', '/order?zip=' + zip]); return; }
        var r = WB.feeForLatLng(c.lat, c.lng), mi = Math.max(1, Math.round(r.miles));
        if (r.outside) {
          show('bad', zip + ' is about ' + mi + ' miles out', 'That\'s past our 9-mile area. Call or text ' + WB.store.phone + ' and we\'ll see what we can do.', ['Call or text us', 'tel:' + WB.store.phoneHref]);
        } else {
          show('ok', 'Yes, we deliver to ' + zip, 'About ' + mi + (mi === 1 ? ' mile' : ' miles') + ' from us. ' + (showFees ? 'Delivery is about ' + WB.money(r.fee) + ', free the first time on a plan.' : 'Your first delivery is free when you start a plan.'), ['Start delivery', '/order?sku=ro5&qty=3&plan=biweekly&zip=' + zip]);
        }
        document.dispatchEvent(new CustomEvent('wb:zip', { detail: { zip: zip, lat: c.lat, lng: c.lng, inside: !r.outside } }));
      });
    }
    form.addEventListener('submit', run);
    inp.addEventListener('input', function () { var z = inp.value.replace(/\D/g, ''); if (z.length === 5) run(); });
  });

  /* ---- quick order card ---- */
  $$('[data-ocard]').forEach(function (card) {
    var st = { type: card.getAttribute('data-type') || 'ro', size: 5, qty: parseInt(card.getAttribute('data-qty') || '2', 10), plan: 'once' };
    var lock = card.hasAttribute('data-lock-type');
    function sku() { return st.type === 'alkaline' ? 'alk' + st.size : 'ro' + st.size; }
    function paint() {
      $$('[data-set]', card).forEach(function (b) { var kv = b.getAttribute('data-set').split(':'); b.setAttribute('aria-pressed', String(st[kv[0]]) === kv[1] ? 'true' : 'false'); });
      var w = WB.water[sku()];
      var sub = WB.round2(w.price * st.qty);
      $('[data-o=qty]', card).textContent = st.qty;
      $('[data-o=line]', card).textContent = st.qty + ' × ' + w.name;
      $('[data-o=sub]', card).textContent = WB.money(sub);
      var zipEl = $('[data-o=zip]', card), z = zipEl ? zipEl.value.trim() : '';
      var est = /^\d{5}$/.test(z) ? WB.estimateForZip(z) : null;
      var feeEl = $('[data-o=fee]', card), msg = $('[data-o=zipmsg]', card), tot = $('[data-o=total]', card), go = $('[data-o=go]', card);
      var fee = est && !est.unknown && !est.outside ? est.fee : WB.from.fee;
      if (st.plan === 'once') {
        feeEl.innerHTML = '<span class="strike">' + (est && !est.unknown ? '' : 'from ') + WB.money(fee) + '</span><span class="free">Free</span>';
        tot.textContent = WB.money(sub);
      } else {
        feeEl.textContent = (est && !est.unknown ? '' : 'from ') + WB.money(fee);
        tot.textContent = WB.money(WB.round2(sub + fee)) + ' per delivery';
      }
      if (msg) { var m = z ? window.wbZipMessage(z) : { cls: '', text: '' }; msg.className = 'zipmsg ' + m.cls; msg.textContent = m.text; }
      var params = new URLSearchParams({ sku: sku(), qty: st.qty, plan: st.plan });
      if (/^\d{5}$/.test(z)) params.set('zip', z);
      go.href = '/order?' + params.toString();
      go.toggleAttribute('aria-disabled', !!(est && est.outside));
    }
    card.addEventListener('click', function (e) {
      var b = e.target.closest('[data-set]');
      if (b) { var kv = b.getAttribute('data-set').split(':'); st[kv[0]] = kv[0] === 'size' ? parseInt(kv[1], 10) : kv[1]; paint(); return; }
      var s = e.target.closest('[data-step]');
      if (s) { st.qty = Math.max(1, Math.min(WB.delivery.maxQty, st.qty + parseInt(s.getAttribute('data-step'), 10))); paint(); }
    });
    var zi = $('[data-o=zip]', card); if (zi) zi.addEventListener('input', paint);
    if (lock) st.type = card.getAttribute('data-type');
    paint();
  });

  /* ---- lead forms -> /api/lead ---- */
  $$('form[data-lead]').forEach(function (form) {
    var type = form.getAttribute('data-lead');
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var btn = $('button[type=submit]', form), box = $('.form-result', form);
      var data = {}; new FormData(form).forEach(function (v, k) { data[k] = String(v).trim(); });
      var errs = [];
      $$('.input', form).forEach(function (i) { i.classList.remove('err'); });
      if (!data.name) errs.push(['name', 'Add your name.']);
      var digits = (data.phone || '').replace(/\D/g, '');
      if (type !== 'contact' || !data.email) { if (digits.length < 10) errs.push(['phone', 'Add a 10-digit phone number.']); }
      if (data.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(data.email)) errs.push(['email', 'Check the email address.']);
      if (data.zip && !/^\d{5}$/.test(data.zip)) errs.push(['zip', 'ZIP should be 5 digits.']);
      if (errs.length) {
        errs.forEach(function (x) { var i = form.elements[x[0]]; if (i) i.classList.add('err'); });
        box.className = 'form-result form-bad'; box.textContent = errs.map(function (x) { return x[1]; }).join(' ');
        var first = form.elements[errs[0][0]]; if (first) first.focus();
        return;
      }
      data.type = type; data.page = location.pathname; data.utm = window.wbUtm();
      btn.disabled = true; var label = btn.textContent; btn.textContent = 'Sending…';
      fetch('/api/lead', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) })
        .then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); })
        .then(function (res) {
          if (!res.ok) throw new Error(res.j.error || 'Could not send.');
          form.reset();
          box.className = 'form-result form-ok';
          box.textContent = form.getAttribute('data-ok') || 'Got it. We will call you soon.';
          if (window.fbq) fbq('track', 'Lead', { content_name: type });
        })
        .catch(function (err) { box.className = 'form-result form-bad'; box.textContent = err.message + ' You can also call ' + WB.store.phone + '.'; })
        .then(function () { btn.disabled = false; btn.textContent = label; });
    });
  });

  /* ---- headlines reveal line by line (never letter by letter) ---- */
  var reduceMo = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  function splitWords(el) {
    var walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT), nodes = [], n;
    while ((n = walk.nextNode())) if (n.nodeValue.trim()) nodes.push(n);
    nodes.forEach(function (t) {
      var frag = document.createDocumentFragment();
      t.nodeValue.split(/(\s+)/).forEach(function (part) {
        if (!part) return;
        if (/^\s+$/.test(part)) { frag.appendChild(document.createTextNode(part)); return; }
        var s = document.createElement('span'); s.className = 'lw'; s.textContent = part; frag.appendChild(s);
      });
      t.parentNode.replaceChild(frag, t);
    });
  }
  function lineDelays(el) {
    var tops = [], words = $$('.lw', el);
    words.forEach(function (w) {
      var top = Math.round(w.offsetTop), i = tops.indexOf(top);
      if (i < 0) { tops.push(top); i = tops.length - 1; }
      w.style.transitionDelay = (i * 110) + 'ms';
    });
  }
  if (!reduceMo && 'IntersectionObserver' in window) {
    var heads = $$('.page-home h2, .page-home h1, .phero h1');
    heads.forEach(function (h) { splitWords(h); h.classList.add('lines'); });
    var lio = new IntersectionObserver(function (es) {
      es.forEach(function (e) { if (e.isIntersecting) { lineDelays(e.target); e.target.classList.add('in'); lio.unobserve(e.target); } });
    }, { rootMargin: '0px 0px -10% 0px' });
    heads.forEach(function (h) { lio.observe(h); });
  }

  /* ---- GHL chat widget (id in assets/config.js) + "Questions" links ---- */
  var CFG = window.WB_CONFIG || {};
  if (CFG.ghlChatWidgetId) {
    var gs = document.createElement('script');
    gs.src = 'https://widgets.leadconnectorhq.com/loader.js';
    gs.setAttribute('data-resources-url', 'https://widgets.leadconnectorhq.com/chat-widget/loader.js');
    gs.setAttribute('data-widget-id', CFG.ghlChatWidgetId);
    gs.async = true; document.body.appendChild(gs);
  }
  function openChat() {
    try {
      var lc = window.leadConnector && window.leadConnector.chatWidget;
      if (lc && typeof lc.openWidget === 'function') { lc.openWidget(); return true; }
    } catch (e) {}
    return false;
  }
  window.wbOpenChat = openChat;
  document.addEventListener('click', function (e) {
    var a = e.target.closest('[data-chat]');
    if (!a) return;
    if (openChat()) { e.preventDefault(); setDrawer(false); }
  });

  /* ---- Google map with the 9-mile ring (key in assets/config.js) ---- */
  var gmapEl = $('#gmap');
  if (gmapEl && CFG.mapsBrowserKey) {
    window.wbInitMap = function () {
      var g = window.google.maps, c = { lat: WB.store.lat, lng: WB.store.lng };
      var map = new g.Map(gmapEl, {
        center: c, zoom: 11, disableDefaultUI: true, zoomControl: true, gestureHandling: 'cooperative', clickableIcons: false,
        styles: [
          { elementType: 'geometry', stylers: [{ color: '#eef3f9' }] },
          { elementType: 'labels.text.fill', stylers: [{ color: '#3a4a63' }] },
          { elementType: 'labels.text.stroke', stylers: [{ color: '#ffffff' }] },
          { featureType: 'water', elementType: 'geometry', stylers: [{ color: '#b9d6f2' }] },
          { featureType: 'road', elementType: 'geometry', stylers: [{ color: '#ffffff' }] },
          { featureType: 'road.highway', elementType: 'geometry', stylers: [{ color: '#d6e2ef' }] },
          { featureType: 'poi', stylers: [{ visibility: 'off' }] },
          { featureType: 'transit', stylers: [{ visibility: 'off' }] }
        ]
      });
      new g.Circle({ map: map, center: c, radius: WB.delivery.maxMiles * 1609.34, strokeColor: '#0D47A1', strokeOpacity: .9, strokeWeight: 2, fillColor: '#2384E3', fillOpacity: .12 });
      new g.Marker({ map: map, position: c, title: 'Waterboy, ' + WB.store.street,
        icon: { path: g.SymbolPath.CIRCLE, scale: 9, fillColor: '#0B2350', fillOpacity: 1, strokeColor: '#ffffff', strokeWeight: 3 } });
      gmapEl.classList.add('live');
      var pin = null;
      document.addEventListener('wb:zip', function (e) {
        var d = e.detail, pos = { lat: d.lat, lng: d.lng };
        if (pin) pin.setMap(null);
        pin = new g.Marker({ map: map, position: pos, title: d.zip, label: { text: d.zip, color: '#0B2350', fontWeight: '700', fontSize: '12px' },
          icon: { path: g.SymbolPath.CIRCLE, scale: 7, fillColor: d.inside ? '#2384E3' : '#B3261E', fillOpacity: 1, strokeColor: '#fff', strokeWeight: 3, labelOrigin: new g.Point(0, -2.6) } });
        var bnd = new g.LatLngBounds(); bnd.extend(c); bnd.extend(pos); map.fitBounds(bnd, 70);
        if (map.getZoom() > 12) map.setZoom(12);
      });
    };
    window.gm_authFailure = function () { gmapEl.classList.remove('live'); gmapEl.classList.add('failed'); gmapEl.innerHTML = ''; };
    var ms = document.createElement('script');
    ms.src = 'https://maps.googleapis.com/maps/api/js?key=' + encodeURIComponent(CFG.mapsBrowserKey) + '&callback=wbInitMap&loading=async';
    ms.async = true; ms.onerror = function () { gmapEl.classList.add('failed'); };
    document.head.appendChild(ms);
  }
})();
