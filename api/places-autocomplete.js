/* places-autocomplete.js: Google address suggestions near Elk Grove.
   GET ?q=<partial address> -> { configured, predictions:[{placeId, main, sub}] }
   If GOOGLE_MAPS_API_KEY isn't set, returns { configured:false } so the
   checkout falls back to the keyless OpenStreetMap autocomplete. */
const { autocomplete } = require('../lib/places');

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const KEY = process.env.GOOGLE_MAPS_API_KEY;
  if (!KEY) return res.status(200).json({ configured: false, predictions: [] });
  const q = (req.query.q || '').toString().trim().slice(0, 200);
  if (!q) return res.status(200).json({ configured: true, predictions: [] });
  const r = await autocomplete(q, KEY);
  // A denied/broken key: tell the browser to use the keyless fallback instead.
  if (!r.ok) return res.status(200).json({ configured: false, predictions: [], error: r.error });
  return res.status(200).json({ configured: true, predictions: r.predictions });
};
