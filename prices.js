/* ================================================================
   prices.js: Waterboy Delivery price list and delivery-fee math.
   THE ONLY PLACE PRICES LIVE. Every page reads this file in the
   browser, and every API function require()s the same file, so the
   amount a customer sees is the amount the server charges.
   To change a price: edit the number here, nothing else.
   ================================================================ */
(function (root) {
  var WB = {
    store: {
      name: 'Waterboy Delivery',
      phone: '(916) 753-3866',
      phoneHref: '+19167533866',
      email: 'info@elkgrovewaterboy.com',
      street: '7119 Elk Grove Blvd',
      city: 'Elk Grove', state: 'CA', zip: '95758',
      lat: 38.40903, lng: -121.42073,          // geocoded 7119 Elk Grove Blvd
      hours: 'Mon to Sat, 8 AM to 6 PM',
      days: [1, 2, 3, 4, 5, 6],                 // 0 = Sunday (closed)
      cutoffHour: 14,                           // same-day orders until 2 PM
      windows: [
        { id: 'am',  label: 'Morning',   time: '8 AM to 12 PM', start: 8,  end: 12 },
        { id: 'mid', label: 'Afternoon', time: '12 to 4 PM',    start: 12, end: 16 },
        { id: 'pm',  label: 'Evening',   time: '4 to 6 PM',     start: 16, end: 18 }
      ]
    },

    /* Water. `per` is what the price is for. */
    water: {
      ro5:   { name: '5-gallon RO water',       type: 'ro',       size: 5, price: 8.99,  per: 'bottle', subscribe: true },
      ro3:   { name: '3-gallon RO water',       type: 'ro',       size: 3, price: 6.99,  per: 'bottle', subscribe: true },
      alk5:  { name: '5-gallon alkaline water', type: 'alkaline', size: 5, price: 10.99, per: 'bottle', subscribe: true },
      alk3:  { name: '3-gallon alkaline water', type: 'alkaline', size: 3, price: 8.99,  per: 'bottle', subscribe: true },
      hyd1:  { name: '1 gallon hydrogen water', type: 'hydrogen', size: 1, price: 6.99,  per: 'gallon', subscribe: false },
      hyd3:  { name: '3 gallons hydrogen water', type: 'hydrogen', size: 3, price: 20.97, per: '3 gallons', subscribe: false }
    },
    waterTypes: {
      ro:       { name: 'Reverse osmosis (RO)', short: 'RO',       sizes: [5, 3] },
      alkaline: { name: 'Alkaline (pH 8.5+)',   short: 'Alkaline', sizes: [5, 3] },
      hydrogen: { name: 'Hydrogen',             short: 'Hydrogen', sizes: [1, 3] }
    },

    /* Dispensers: buy once, or rent monthly (rent includes delivery). */
    dispensers: {
      brioBottom: { name: 'Brio bottom-load dispenser', short: 'Bottom-load', buy: 339, rent: 25, img: '/img/dispenser-bottom.webp' },
      brioTop:    { name: 'Brio top-load dispenser',    short: 'Top-load',    buy: 300, rent: 15, img: '/img/dispenser-top.webp' }
    },

    /* Add-ons, one-time orders only. */
    addons: {
      lmntCan:    { name: 'LMNT sparkling electrolyte can (16 oz)', price: 4.99 },
      lmntPacket: { name: 'LMNT zero-sugar electrolyte packet',     price: 2.99 },
      zipfizz:    { name: 'Zipfizz energy drink mix, 30-pack',      price: 34.99 },
      echo:       { name: 'Echo hydrogen drink mix packet',         price: 1.99 }
    },

    /* Bottles: first order includes them; empties are swapped. */
    bottles: {
      lostAfterDays: 30,
      lostFee: { 5: 12.99, 3: 9.99 }
    },

    /* Recurring delivery. Billed per delivery, same bottle price. */
    plans: {
      weekly:   { label: 'Every week',    interval: 'week', count: 1 },
      biweekly: { label: 'Every 2 weeks', interval: 'week', count: 2 },
      every4:   { label: 'Every 4 weeks', interval: 'week', count: 4 }
    },

    /* Delivery fee by straight-line miles from the store. */
    delivery: {
      maxMiles: 9,
      tiers: [ [1, 2.99], [2, 3.99], [3, 5.99], [4, 6.99], [5, 7.99], [6, 8.99], [7, 9.99], [8, 10.99], [9, 11.99] ],
      firstOrderFree: false,        // one-time orders pay delivery (free delivery is a plan perk)
      firstOrderFreeOnPlans: true,  // first delivery of a new water plan: fee credited once
      maxQty: 20
    },

    /* ZIP centroids (OpenStreetMap, Dec 2026) for quick estimates only.
       Checkout always prices from the exact address. */
    zips: {
      '95757': [38.3943, -121.4296], '95759': [38.4088, -121.3716] /* Elk Grove PO boxes: city center */, '95758': [38.4226, -121.4361], '95624': [38.4224, -121.3686],
      '95823': [38.4660, -121.4374], '95828': [38.4690, -121.3970], '95829': [38.4595, -121.3613],
      '95832': [38.4670, -121.4924], '95824': [38.5190, -121.4296], '95831': [38.4952, -121.5220],
      '95822': [38.5158, -121.5042], '95820': [38.5302, -121.4371], '95693': [38.4166, -121.2769],
      '95826': [38.5435, -121.3559], '95817': [38.5526, -121.4570], '95830': [38.5151, -121.2480],
      '95632': [38.2699, -121.3011], '95655': [38.5665, -121.3011], '95742': [38.5784, -121.2651],
      '95670': [38.6033, -121.2751], '95816': [38.5758, -121.4674], '95818': [38.5589, -121.4975],
      '95819': [38.5624, -121.4284], '95811': [38.5764, -121.4873], '95814': [38.5823, -121.4929],
      '95827': [38.5503, -121.3373], '95690': [38.2446, -121.5124], '95638': [38.2940, -121.2377]
    }
  };

  /* ---------- math shared by browser and server ---------- */
  WB.round2 = function (n) { return Math.round(n * 100) / 100; };
  WB.money = function (n) { return '$' + (Math.round(n * 100) / 100).toFixed(2); };
  WB.moneyShort = function (n) { return n % 1 === 0 ? '$' + n : WB.money(n); };

  WB.miles = function (lat, lng) {
    var R = 3958.8, toR = Math.PI / 180;
    var dLat = (lat - WB.store.lat) * toR, dLng = (lng - WB.store.lng) * toR;
    var x = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(WB.store.lat * toR) * Math.cos(lat * toR) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
    return 2 * R * Math.asin(Math.sqrt(x));
  };

  /* -> { fee, miles, outside } ; fee null when outside */
  WB.feeForMiles = function (miles) {
    if (typeof miles !== 'number' || isNaN(miles)) return { fee: null, miles: null, outside: false, unknown: true };
    if (miles > WB.delivery.maxMiles) return { fee: null, miles: miles, outside: true };
    for (var i = 0; i < WB.delivery.tiers.length; i++) {
      if (miles <= WB.delivery.tiers[i][0]) return { fee: WB.delivery.tiers[i][1], miles: miles, outside: false };
    }
    return { fee: null, miles: miles, outside: true };
  };
  WB.feeForLatLng = function (lat, lng) { return WB.feeForMiles(WB.miles(lat, lng)); };
  WB.estimateForZip = function (zip) {
    var c = WB.zips[String(zip || '').trim()];
    if (!c) return { fee: null, unknown: true };
    var r = WB.feeForLatLng(c[0], c[1]);
    r.estimate = true;
    return r;
  };

  /* Cart: { kind:'water', sku:'ro5', qty:2, plan:'once'|'weekly'|'biweekly'|'every4', addons:{lmntCan:1} }
           { kind:'dispenser', model:'brioBottom', mode:'buy'|'rent', qty:1 }
     ctx:  { miles: number, firstOrder: bool, promoPercent: number }
     -> { ok, error, lines:[{label,amount}], subtotal, fee, feeWaived, discount, total, recurring, interval, count } */
  WB.quote = function (cart, ctx) {
    ctx = ctx || {};
    var out = { ok: true, lines: [], subtotal: 0, fee: 0, feeWaived: false, discount: 0, total: 0, recurring: false };
    var qty = Math.max(1, Math.min(WB.delivery.maxQty, parseInt(cart && cart.qty, 10) || 1));

    if (cart && cart.kind === 'dispenser') {
      var d = WB.dispensers[cart.model];
      if (!d) return { ok: false, error: 'Pick a dispenser.' };
      if (cart.mode === 'rent') {
        out.lines.push({ label: d.name + ' rental', amount: d.rent });
        out.subtotal = d.rent; out.total = d.rent;
        out.recurring = true; out.interval = 'month'; out.count = 1;
        return out;   // rental: delivery and setup included
      }
      qty = Math.min(qty, 5);
      out.lines.push({ label: qty + ' × ' + d.name, amount: WB.round2(d.buy * qty) });
      out.subtotal = WB.round2(d.buy * qty);
    } else {
      var w = WB.water[cart && cart.sku];
      if (!w) return { ok: false, error: 'Pick a water and size.' };
      var plan = cart.plan && cart.plan !== 'once' ? WB.plans[cart.plan] : null;
      if (cart.plan && cart.plan !== 'once' && !plan) return { ok: false, error: 'Pick how often.' };
      if (plan && !w.subscribe) return { ok: false, error: 'Hydrogen water is one-time orders only.' };
      out.lines.push({ label: qty + ' × ' + w.name, amount: WB.round2(w.price * qty) });
      out.subtotal = WB.round2(w.price * qty);
      if (!plan && cart.addons) {
        Object.keys(cart.addons).forEach(function (k) {
          var a = WB.addons[k], n = Math.max(0, Math.min(20, parseInt(cart.addons[k], 10) || 0));
          if (a && n) { out.lines.push({ label: n + ' × ' + a.name, amount: WB.round2(a.price * n) }); out.subtotal = WB.round2(out.subtotal + a.price * n); }
        });
      }
      if (plan) { out.recurring = true; out.interval = plan.interval; out.count = plan.count; out.planLabel = plan.label; }
    }

    var f = WB.feeForMiles(ctx.miles);
    if (f.outside) return { ok: false, outside: true, miles: f.miles, error: 'That address is about ' + Math.round(f.miles) + ' miles from us, past our 9-mile delivery area. Call ' + WB.store.phone + ' and we will see what we can do.' };
    if (f.unknown) return { ok: false, unknown: true, error: 'Enter your street address so we can price delivery.' };
    out.fee = f.fee; out.miles = f.miles;
    if (WB.delivery.firstOrderFree && ctx.firstOrder && !out.recurring) { out.feeWaived = true; }
    // Plans: price per delivery stays the same; the first delivery's fee is credited once.
    if (WB.delivery.firstOrderFreeOnPlans && ctx.firstOrder && out.recurring && cart.kind !== 'dispenser') { out.firstCredit = out.fee; }

    var pct = Math.max(0, Math.min(100, Number(ctx.promoPercent) || 0));
    if (pct) out.discount = WB.round2(out.subtotal * pct / 100);
    out.total = WB.round2(out.subtotal - out.discount + (out.feeWaived ? 0 : out.fee));
    if (out.firstCredit) out.firstTotal = WB.round2(out.total - out.firstCredit);
    return out;
  };

  /* Lowest prices, for "from $X" lines */
  WB.from = {
    water5: Math.min(WB.water.ro5.price, WB.water.alk5.price),
    fee: WB.delivery.tiers[0][1],
    rent: Math.min(WB.dispensers.brioBottom.rent, WB.dispensers.brioTop.rent)
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = WB;
  else { root.WB = WB; root.WB_PRICES = WB; }
})(typeof window !== 'undefined' ? window : this);
