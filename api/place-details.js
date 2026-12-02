/* place-details.js: Resolve a Google Place ID into a structured address.
   GET ?placeId=<id> -> { ok, street, city, state, zip, lat, lng }
   Server-side proxy so GOOGLE_MAPS_API_KEY never reaches the browser. */
const { details } = require('../lib/places');

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const KEY = process.env.GOOGLE_MAPS_API_KEY;
  const placeId = (req.query.placeId || '').toString().trim().slice(0, 300);
  if (!KEY || !placeId) return res.status(200).json({ ok: false });
  return res.status(200).json(await details(placeId, KEY));
};
