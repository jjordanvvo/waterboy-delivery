/* Water Boy Delivery: my-orders, manage-subscription and thanks pages.
   Runs after prices.js and wb.js. Server text always goes in with textContent. */
(function () {
  'use strict';
  var WB = window.WB;
  var PHONE = WB && WB.store ? WB.store.phone : '(916) 753-3866';
  var TEL = 'tel:' + (WB && WB.store ? WB.store.phoneHref : '+19167533866');
  var $ = function (s, r) { return (r || document).querySelector(s); };

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function api(path, body) {
    return fetch(path, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { return { ok: r.ok, status: r.status, j: j }; }); });
  }
  function say(box, kind, text) {
    box.className = 'acct-msg ' + (kind === 'ok' ? 'form-ok' : 'form-bad');
    box.textContent = text;
  }
  function clear(box) { box.className = 'acct-msg'; box.textContent = ''; }
  function prettyDate(iso) {
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ''));
    if (!m) return String(iso || '');
    return new Date(+m[1], +m[2] - 1, +m[3]).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
  }
  function todayISO() {
    var d = new Date();
    return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
  }
  function field(label, value) {
    var w = el('div');
    w.appendChild(el('dt', null, label));
    w.appendChild(el('dd', null, value));
    return w;
  }
  function callLink() {
    var a = el('a', null, PHONE); a.href = TEL; return a;
  }

  /* ================= my-orders ================= */
  var mo = $('[data-page=my-orders]');
  if (mo) {
    var gate = $('[data-gate]', mo), view = $('[data-view]', mo), list = $('[data-list]', mo), empty = $('[data-empty]', mo);
    var form = $('[data-auth]', mo), msg = $('[data-auth-msg]', mo), submit = $('[data-auth-submit]', mo);
    var tabs = mo.querySelectorAll('[data-mode]'), signupOnly = mo.querySelectorAll('[data-signup-only]');
    var mode = 'signin';

    function setMode(m) {
      mode = m;
      Array.prototype.forEach.call(tabs, function (b) { b.setAttribute('aria-pressed', b.getAttribute('data-mode') === m ? 'true' : 'false'); });
      Array.prototype.forEach.call(signupOnly, function (n) { n.classList.toggle('hidden', m !== 'signup'); });
      submit.textContent = m === 'signup' ? 'Create account' : 'Sign in';
      form.elements.password.setAttribute('autocomplete', m === 'signup' ? 'new-password' : 'current-password');
      clear(msg);
    }
    Array.prototype.forEach.call(tabs, function (b) { b.addEventListener('click', function () { setMode(b.getAttribute('data-mode')); }); });

    function showGate() { gate.classList.remove('hidden'); view.classList.add('hidden'); }
    function showView(user) {
      gate.classList.add('hidden'); view.classList.remove('hidden');
      $('[data-who]', mo).textContent = 'Signed in as ' + (user && user.email ? user.email : 'your account');
      loadOrders();
    }

    function renderOrder(o) {
      var card = el('article', 'ocard2');
      var top = el('div', 'top'), left = el('div');
      var id = el('div', 'oid', '#' + (o.orderId || ''));
      if (o.source === 'subscription') id.appendChild(el('span', 'pill', 'Plan'));
      var upcoming = !!o.deliveryDate && o.deliveryDate >= todayISO() && o.status !== 'cancelled';
      if (upcoming) id.appendChild(el('span', 'pill up', 'Upcoming'));
      left.appendChild(id);
      if (o.placedAt) left.appendChild(el('div', 'placed', 'Placed ' + new Date(o.placedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })));
      top.appendChild(left);
      top.appendChild(el('div', 'num', typeof o.amount === 'number' ? '$' + o.amount.toFixed(2) : ''));
      card.appendChild(top);
      var dl = el('dl', 'dl-grid');
      dl.appendChild(field('Items', o.items || 'Water delivery'));
      if (o.deliveryDate) dl.appendChild(field('Delivery', prettyDate(o.deliveryDate)));
      if (o.deliveryWindow) dl.appendChild(field('Window', o.deliveryWindow));
      if (o.address) dl.appendChild(field('Address', o.address));
      card.appendChild(dl);
      if (upcoming) {
        var chg = el('div', 'chg');
        chg.appendChild(document.createTextNode('Need to change this delivery? Call or text '));
        chg.appendChild(callLink());
        chg.appendChild(document.createTextNode('.'));
        if (o.source === 'subscription') {
          chg.appendChild(document.createTextNode(' To pause or cancel a plan, go to '));
          var m2 = el('a', null, 'Manage plan'); m2.href = '/manage-subscription';
          chg.appendChild(m2);
          chg.appendChild(document.createTextNode('.'));
        }
        card.appendChild(chg);
      }
      return card;
    }

    function loadOrders() {
      list.textContent = ''; empty.classList.add('hidden');
      list.appendChild(el('p', 'muted', 'Loading your orders...'));
      api('/api/auth', { action: 'orders' }).then(function (res) {
        list.textContent = '';
        if (res.status === 401) { showGate(); return; }
        if (!res.ok) { list.appendChild(el('div', 'form-bad', (res.j.error || 'Could not load orders.') + ' You can also call ' + PHONE + '.')); return; }
        var orders = res.j.orders || [];
        if (!orders.length) { empty.classList.remove('hidden'); return; }
        orders.forEach(function (o) { list.appendChild(renderOrder(o)); });
      }).catch(function () { list.textContent = ''; list.appendChild(el('div', 'form-bad', 'Could not load orders. Call ' + PHONE + '.')); });
    }

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var f = form.elements, email = f.email.value.trim(), pw = f.password.value;
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { say(msg, 'bad', 'Check the email address.'); return; }
      if (!pw) { say(msg, 'bad', 'Enter your password.'); return; }
      var body = { action: mode === 'signup' ? 'signup' : 'login', email: email, password: pw };
      if (mode === 'signup') {
        if (!f.firstName.value.trim()) { say(msg, 'bad', 'Add your first name.'); return; }
        if (pw.length < 8) { say(msg, 'bad', 'Use a password with at least 8 characters.'); return; }
        body.firstName = f.firstName.value.trim(); body.lastName = f.lastName.value.trim(); body.phone = f.phone.value.trim();
      }
      submit.disabled = true;
      api('/api/auth', body).then(function (res) {
        if (!res.ok) { say(msg, 'bad', res.j.error || 'Something went wrong. Try again.'); return; }
        form.reset(); clear(msg);
        showView(res.j.user);
      }).catch(function () { say(msg, 'bad', 'Could not reach the server. Call ' + PHONE + '.'); })
        .then(function () { submit.disabled = false; });
    });

    $('[data-logout]', mo).addEventListener('click', function () {
      api('/api/auth', { action: 'logout' }).then(function () { showGate(); });
    });

    if (/[?&]subscribed=1/.test(location.search)) $('[data-subscribed]', mo).classList.remove('hidden');
    setMode('signin');
    api('/api/auth', { action: 'me' }).then(function (res) {
      if (res.ok && res.j.user) showView(res.j.user); else showGate();
    }).catch(showGate);
  }

  /* ================= manage-subscription ================= */
  var ms = $('[data-page=manage-subscription]');
  if (ms) {
    var pform = $('[data-portal]', ms), pmsg = $('[data-portal-msg]', ms), plans = $('[data-plans]', ms);
    pform.addEventListener('submit', function (e) {
      e.preventDefault();
      var email = pform.elements.email.value.trim(), phone = pform.elements.phone.value.trim();
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { say(pmsg, 'bad', 'Check the email address.'); return; }
      if (phone.replace(/\D/g, '').length < 10) { say(pmsg, 'bad', 'Add the 10-digit phone number on your plan.'); return; }
      var btn = $('button[type=submit]', pform), label = btn.textContent;
      btn.disabled = true; btn.textContent = 'Looking up your plan...';
      clear(pmsg); plans.textContent = '';
      api('/api/create-portal-session', { email: email, phone: phone }).then(function (res) {
        if (!res.ok) {
          say(pmsg, 'bad', (res.j.error || 'Something went wrong.') + ' Check both and try again, or call ' + PHONE + '.');
          return;
        }
        var subs = res.j.subscriptions || [];
        plans.appendChild(el('h2', 'subhead', subs.length === 1 ? 'Your plan' : 'Your plans'));
        var stack = el('div', 'stack');
        subs.forEach(function (s) {
          var c = el('article', 'card plan-card');
          c.appendChild(el('h3', null, s.planName || 'Water plan'));
          var dl = el('dl', 'dl-grid');
          if (s.deliveryWindow) dl.appendChild(field('Delivery window', s.deliveryWindow));
          if (s.nextDeliveryDate) dl.appendChild(field('Next delivery', prettyDate(s.nextDeliveryDate)));
          if (s.nextBillingDate) dl.appendChild(field('Next billing', prettyDate(s.nextBillingDate)));
          if (s.address) dl.appendChild(field('Address', s.address));
          c.appendChild(dl);
          stack.appendChild(c);
        });
        plans.appendChild(stack);
        var act = el('div', 'plan-actions');
        if (res.j.url) {
          var go = el('a', 'btn btn-primary btn-lg', 'Change card, pause or cancel');
          go.href = res.j.url; go.rel = 'noopener';
          act.appendChild(go);
        }
        var p = el('p', 'muted');
        p.style.marginTop = '14px';
        p.appendChild(document.createTextNode('To change a delivery day or window, call or text '));
        p.appendChild(callLink());
        p.appendChild(document.createTextNode('.'));
        act.appendChild(p);
        plans.appendChild(act);
        plans.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }).catch(function () { say(pmsg, 'bad', 'Could not reach the server. Call ' + PHONE + '.'); })
        .then(function () { btn.disabled = false; btn.textContent = label; });
    });
  }

  /* ================= thanks ================= */
  var th = $('[data-page=thanks]');
  if (th) {
    var q = new URLSearchParams(location.search);
    var isSub = q.get('type') === 'sub', v = q.get('v'), sid = q.get('session_id');
    $('[data-thanks-sub]', th).classList.toggle('hidden', !isSub);
    $('[data-thanks-generic]', th).classList.toggle('hidden', isSub);
    if (isSub && sid && v && isFinite(Number(v)) && window.fbq) {
      try {
        var key = 'wb_purchase_' + sid;
        if (!sessionStorage.getItem(key)) {
          fbq('track', 'Purchase', { value: Number(v), currency: 'USD' });
          sessionStorage.setItem(key, '1');
        }
      } catch (e) {}
    }
  }
})();
