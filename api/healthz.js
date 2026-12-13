const { getStorageMode, getRedisPresenceList } = require('../lib/store');

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const users = await getRedisPresenceList().catch(() => []);
    res.status(200).json({
      status: 'ok',
      mode: 'vercel',
      storage: getStorageMode(),
      onlineCount: users.length
    });
  } catch (err) {
    res.status(500).json({ status: 'error', error: err.message });
  }
};
