const {
  getStorageMode,
  saveItinerary,
  sanitizeText,
  createDefaultItinerary
} = require('../../lib/store');

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');

  if (req.method !== 'POST') {
    res.status(405).json({ ok: false, error: 'Method Not Allowed' });
    return;
  }

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {};
    const next = createDefaultItinerary();
    next.updatedBy = sanitizeText(body.updatedBy || '', 40);
    await saveItinerary(next);
    res.status(200).json({
      ok: true,
      storage: getStorageMode(),
      itinerary: next
    });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
};
