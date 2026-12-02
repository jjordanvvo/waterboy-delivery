/* lib/places.js: Google address autocomplete + place details.
   Uses Places API (New) first (the only one new Google Cloud projects can
   enable), then falls back to the legacy Places API for older keys.
   Server-side only, so GOOGLE_MAPS_API_KEY never reaches the browser. */
const WB = require('../prices.js');

async function call(url, opts) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 6000);
  try {
    const r = await fetch(url, Object.assign({ signal: ctl.signal }, opts));
    const j = await r.json().catch(() => ({}));
    return { ok: r.ok, j };
  } catch (_) { return { ok: false, j: {} }; }
  finally { clearTimeout(t); }
}

/* -> { ok, predictions:[{placeId, main, sub}], error } */
async function autocomplete(q, key) {
  const n = await call('https://places.googleapis.com/v1/places:autocomplete', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': key },
    body: JSON.stringify({
      input: q, includedRegionCodes: ['us'],
      locationBias: { circle: { center: { latitude: WB.store.lat, longitude: WB.store.lng }, radius: 40000 } }
    })
  });
  if (n.ok) {
    const predictions = (n.j.suggestions || []).filter((s) => s.placePrediction).slice(0, 5).map((s) => {
      const p = s.placePrediction, f = p.structuredFormat || {};
      return { placeId: p.placeId, main: (f.mainText && f.mainText.text) || (p.text && p.text.text) || '', sub: (f.secondaryText && f.secondaryText.text) || '' };
    });
    return { ok: true, predictions };
  }
  const l = await call('https://maps.googleapis.com/maps/api/place/autocomplete/json?input=' + encodeURIComponent(q) +
    '&types=address&components=country:us&location=' + WB.store.lat + ',' + WB.store.lng + '&radius=40000&key=' + key);
  if (l.j.status === 'OK' || l.j.status === 'ZERO_RESULTS') {
    return { ok: true, predictions: (l.j.predictions || []).slice(0, 5).map((p) => ({
      placeId: p.place_id,
      main: (p.structured_formatting && p.structured_formatting.main_text) || p.description,
      sub: (p.structured_formatting && p.structured_formatting.secondary_text) || ''
    })) };
  }
  return { ok: false, predictions: [], error: (n.j.error && n.j.error.status) || l.j.status || 'request_failed' };
}

/* -> { ok, street, city, state, zip, lat, lng } */
async function details(placeId, key) {
  const n = await call('https://places.googleapis.com/v1/places/' + encodeURIComponent(placeId), {
    headers: { 'X-Goog-Api-Key': key, 'X-Goog-FieldMask': 'addressComponents,location' }
  });
  if (n.ok && n.j.location) {
    const comps = n.j.addressComponents || [];
    const get = (type) => { const c = comps.find((x) => (x.types || []).includes(type)); return c ? (c.shortText || c.longText) : ''; };
    return {
      ok: true, street: [get('street_number'), get('route')].filter(Boolean).join(' '),
      city: get('locality') || get('sublocality') || get('postal_town'),
      state: get('administrative_area_level_1'), zip: get('postal_code'),
      lat: n.j.location.latitude, lng: n.j.location.longitude
    };
  }
  const l = await call('https://maps.googleapis.com/maps/api/place/details/json?place_id=' + encodeURIComponent(placeId) + '&fields=address_component,geometry&key=' + key);
  if (l.j.status === 'OK' && l.j.result) {
    const comps = l.j.result.address_components || [];
    const get = (type) => { const c = comps.find((x) => x.types.includes(type)); return c ? (c.short_name || c.long_name) : ''; };
    const loc = l.j.result.geometry && l.j.result.geometry.location;
    return {
      ok: true, street: [get('street_number'), get('route')].filter(Boolean).join(' '),
      city: get('locality') || get('sublocality') || get('postal_town'),
      state: get('administrative_area_level_1'), zip: get('postal_code'),
      lat: loc ? loc.lat : null, lng: loc ? loc.lng : null
    };
  }
  return { ok: false };
}

module.exports = { autocomplete, details };
