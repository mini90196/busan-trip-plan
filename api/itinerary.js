const {
  getStorageMode,
  loadItinerary,
  saveItinerary,
  sanitizeItinerary,
  getRedisPresenceList
} = require('../lib/store');

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');

  if (req.method === 'GET') {
    try {
      const [itinerary, users] = await Promise.all([
        loadItinerary(),
        getRedisPresenceList().catch(() => [])
      ]);
      res.status(200).json({
        itinerary,
        storage: getStorageMode(),
        presence: {
          onlineCount: users.length,
          users
        }
      });
    } catch (err) {
      res.status(500).json({ ok: false, error: err.message });
    }
    return;
  }

  if (req.method === 'PUT') {
    try {
      const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {};
      const next = sanitizeItinerary(body);
      await saveItinerary(next);
      res.status(200).json({
        ok: true,
        storage: getStorageMode(),
        itinerary: next
      });
    } catch (err) {
      res.status(500).json({ ok: false, error: err.message });
    }
    return;
  }

  res.status(405).json({ ok: false, error: 'Method Not Allowed' });
};
