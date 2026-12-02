/* lib/geo.js: turn the customer's address into trusted lat/lng on the server.
   Order: Google Place Details (placeId) -> Google Geocoding (address) ->
   (no key only) client lat/lng, sanity-checked against the ZIP centroid. */
const WB = require('../prices.js');

function haversine(lat1, lng1, lat2, lng2) {
  const R = 3958.8, t = Math.PI / 180;
  const dLat = (lat2 - lat1) * t, dLng = (lng2 - lng1) * t;
  const x = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * t) * Math.cos(lat2 * t) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}
const okCoord = (lat, lng) => Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && !(lat === 0 && lng === 0);

async function gjson(url) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 6000);
  try { const r = await fetch(url, { signal: ctl.signal }); return await r.json(); }
  finally { clearTimeout(t); }
}

async function placeDetails(placeId, key) {
  try {
    const d = await gjson('https://maps.googleapis.com/maps/api/place/details/json?place_id=' + encodeURIComponent(placeId) + '&fields=geometry&key=' + key);
    const l = d.status === 'OK' && d.result && d.result.geometry && d.result.geometry.location;
    return l && okCoord(l.lat, l.lng) ? { lat: l.lat, lng: l.lng } : null;
  } catch (_) { return null; }
}
async function geocode(address, key) {
  try {
    const d = await gjson('https://maps.googleapis.com/maps/api/geocode/json?address=' + encodeURIComponent(address) + '&components=country:US&key=' + key);
    const l = d.status === 'OK' && d.results && d.results[0] && d.results[0].geometry && d.results[0].geometry.location;
    return l && okCoord(l.lat, l.lng) ? { lat: l.lat, lng: l.lng } : null;
  } catch (_) { return null; }
}

const NEED_ADDRESS = 'Enter your street address so we can price delivery.';

/* v = result of validateOrderBody. Returns {lat,lng,source} or {error}. */
/* Keyless fallback: Photon (OpenStreetMap) geocode, house-number match only. */
async function photon(v) {
  try {
    const q = encodeURIComponent(v.fullAddress);
    const r = await fetch('https://photon.komoot.io/api/?limit=3&lat=' + WB.store.lat + '&lon=' + WB.store.lng + '&q=' + q, { headers: { 'User-Agent': 'waterboy-delivery-site' } });
    if (!r.ok) return null;
    const d = await r.json();
    const num = String(v.fullAddress).trim().split(/\s+/)[0];
    const inCA = (x) => x.properties && /^(California|CA)$/.test(x.properties.state || '');
    const feats = (d.features || []).filter(inCA);
    // Prefer an exact house-number match; else the street itself (checked against the ZIP by the caller).
    const f = feats.find((x) => x.properties.housenumber === num) || feats.find((x) => x.properties.type === 'street' || x.properties.type === 'house');
    if (!f) return null;
    const [lng, lat] = f.geometry.coordinates;
    return okCoord(lat, lng) ? { lat, lng } : null;
  } catch (e) { return null; }
}

function plausible(v, lat, lng) {
  const c = WB.zips[v.zip];
  return !c || haversine(c[0], c[1], lat, lng) <= 6;
}

async function resolveLocation(v) {
  const key = process.env.GOOGLE_MAPS_API_KEY;
  if (key) {
    let loc = v.placeId ? await placeDetails(v.placeId, key) : null;
    if (loc) return Object.assign(loc, { source: 'place' });
    loc = await geocode(v.fullAddress, key);
    if (loc) return Object.assign(loc, { source: 'geocode' });
  }
  // Google missing or failed: OpenStreetMap geocode, checked against the ZIP.
  const p = await photon(v);
  if (p && plausible(v, p.lat, p.lng)) return Object.assign(p, { source: 'osm' });
  // Last resort: the browser's coordinates, only if plausible for the ZIP.
  if (!okCoord(v.clientLat, v.clientLng)) return { error: NEED_ADDRESS };
  const c = WB.zips[v.zip];
  if (c && haversine(c[0], c[1], v.clientLat, v.clientLng) > 4) return { error: NEED_ADDRESS };
  return { lat: v.clientLat, lng: v.clientLng, source: 'client' };
}

module.exports = { haversine, resolveLocation, okCoord };
