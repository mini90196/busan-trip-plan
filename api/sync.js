const { syncPresenceAndItinerary } = require('../lib/store');

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');

  if (req.method !== 'POST') {
    res.status(405).json({ ok: false, error: 'Method Not Allowed' });
    return;
  }

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {};
    const result = await syncPresenceAndItinerary({
      clientId: body.clientId,
      name: body.name,
      color: body.color,
      editingDayId: body.editingDayId,
      knownUpdatedAt: body.knownUpdatedAt || '',
      leave: Boolean(body.leave)
    });
    res.status(200).json({
      ok: true,
      ...result
    });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
};
