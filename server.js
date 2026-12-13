const http = require('http');
const fs = require('fs');
const path = require('path');
const { URL } = require('url');
const { createDefaultItinerary, createDefaultMembers } = require('./data/default-itinerary');

const PORT = Number(process.env.PORT) || 3456;
const HOST = process.env.HOST || '0.0.0.0';
const PUBLIC_DIR = path.join(__dirname, 'public');
const DATA_DIR = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.join(__dirname, 'data');
const DATA_FILE = path.join(DATA_DIR, 'itinerary.json');

// Optional Upstash Redis REST API for permanent cloud persistence (zero dependencies)
const UPSTASH_URL = (process.env.UPSTASH_REDIS_REST_URL || '').trim().replace(/^["']|["']$/g, '').replace(/\/+$/, '');
const UPSTASH_TOKEN = (process.env.UPSTASH_REDIS_REST_TOKEN || '').trim().replace(/^["']|["']$/g, '');
const REDIS_KEY = (process.env.UPSTASH_REDIS_KEY || 'busan:itinerary:v1').trim();
const USE_UPSTASH = Boolean(UPSTASH_URL && UPSTASH_TOKEN);

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon'
};

// In-memory state synced to Upstash Redis (cloud) or local disk
let itinerary = createDefaultItinerary();

// Active SSE clients: Map<connectionId, { res, clientId, name, color, editingDayId, joinedAt, lastSeen }>
const connections = new Map();
let nextConnId = 1;

async function upstashCommand(commandArray) {
  const res = await fetch(UPSTASH_URL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${UPSTASH_TOKEN}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(commandArray)
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Upstash HTTP ${res.status}: ${errText.slice(0, 200)}`);
  }

  const data = await res.json();
  if (data.error) {
    throw new Error(`Upstash error: ${data.error}`);
  }
  return data.result;
}

function saveLocalFile(data) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmpPath = `${DATA_FILE}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf-8');
  fs.renameSync(tmpPath, DATA_FILE);
}

function loadLocalFile() {
  try {
    if (fs.existsSync(DATA_FILE)) {
      const raw = fs.readFileSync(DATA_FILE, 'utf-8');
      const parsed = JSON.parse(raw);
      if (parsed && Array.isArray(parsed.days)) {
        return parsed;
      }
    }
  } catch (err) {
    console.error('[Store] Failed to read local itinerary.json:', err.message);
  }
  return null;
}

async function loadItinerary() {
  if (USE_UPSTASH) {
    try {
      const raw = await upstashCommand(['GET', REDIS_KEY]);
      if (typeof raw === 'string' && raw.trim()) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.days)) {
          if (!Array.isArray(parsed.members)) {
            parsed.members = createDefaultMembers();
            await upstashCommand(['SET', REDIS_KEY, JSON.stringify(parsed)]);
          }
          console.log(`[Store] Loaded itinerary from Upstash Redis (${REDIS_KEY})`);
          return parsed;
        }
      }
      // First run on fresh Redis: seed with default Busan 6-day itinerary
      const defaults = createDefaultItinerary();
      await upstashCommand(['SET', REDIS_KEY, JSON.stringify(defaults)]);
      console.log(`[Store] Seeded default itinerary into Upstash Redis (${REDIS_KEY})`);
      return defaults;
    } catch (err) {
      console.error('[Store] Failed to load from Upstash Redis, falling back to local/default:', err.message);
    }
  }

  const local = loadLocalFile();
  if (local) {
    if (!Array.isArray(local.members)) {
      local.members = createDefaultMembers();
      try { saveLocalFile(local); } catch { /* ignore */ }
    }
    return local;
  }

  const defaults = createDefaultItinerary();
  try {
    saveLocalFile(defaults);
  } catch (err) {
    console.error('[Store] Failed to write local default file:', err.message);
  }
  return defaults;
}

async function saveItinerary(data) {
  if (USE_UPSTASH) {
    await upstashCommand(['SET', REDIS_KEY, JSON.stringify(data)]);
  }
  try {
    saveLocalFile(data);
  } catch (err) {
    // Non-fatal when Upstash is active
    if (!USE_UPSTASH) throw err;
  }
}

function getStorageMode() {
  return USE_UPSTASH ? 'upstash' : 'local';
}

function getPresenceList() {
  const byClient = new Map();
  for (const conn of connections.values()) {
    byClient.set(conn.clientId, {
      clientId: conn.clientId,
      name: conn.name,
      color: conn.color,
      editingDayId: conn.editingDayId || null,
      joinedAt: conn.joinedAt
    });
  }
  return Array.from(byClient.values());
}

function broadcast(event, payload) {
  const message = `event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const [id, conn] of connections.entries()) {
    try {
      conn.res.write(message);
    } catch {
      connections.delete(id);
    }
  }
}

function broadcastPresence() {
  broadcast('presence', {
    onlineCount: getPresenceList().length,
    users: getPresenceList()
  });
}

function sendJson(res, statusCode, data) {
  const body = JSON.stringify(data);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  });
  res.end(body);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 1024 * 1024) {
        reject(new Error('Payload too large'));
        req.destroy();
      }
    });
    req.on('end', () => {
      if (!raw) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error('Invalid JSON'));
      }
    });
    req.on('error', reject);
  });
}

function sanitizeText(value, maxLen = 240) {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

function sanitizeItinerary(input) {
  const allowedCategories = new Set(['food', 'spot', 'cafe', 'transport', 'shopping', 'relax']);
  const allowedAccents = new Set(['ocean', 'sky', 'terracotta', 'sage', 'lavender', 'sand']);
  const allowedMemberColors = new Set(['ocean', 'terracotta', 'sage', 'lavender', 'rose', 'sand', 'sky', 'olive']);

  const rawMembers = Array.isArray(input.members)
    ? input.members.slice(0, 30)
    : createDefaultMembers();
  const cleanMembers = rawMembers
    .map((m, idx) => ({
      id: sanitizeText(String(m?.id || `m-${idx + 1}-${Date.now()}`), 60),
      name: sanitizeText(typeof m === 'string' ? m : (m?.name || ''), 30),
      color: allowedMemberColors.has(m?.color) ? m.color : 'ocean'
    }))
    .filter((m) => m.name.length > 0);

  const days = Array.isArray(input.days) ? input.days.slice(0, 20) : [];
  const cleanDays = days.map((day, idx) => {
    const items = Array.isArray(day.items) ? day.items.slice(0, 80) : [];
    return {
      id: sanitizeText(String(day.id || `day-${idx + 1}`), 60) || `day-${idx + 1}`,
      dayNumber: idx + 1,
      date: sanitizeText(day.date || '', 40),
      title: sanitizeText(day.title || `第 ${idx + 1} 天`, 80) || `第 ${idx + 1} 天`,
      koreanTag: sanitizeText(day.koreanTag || '', 40),
      accent: allowedAccents.has(day.accent) ? day.accent : 'ocean',
      items: items.map((item, iIdx) => ({
        id: sanitizeText(String(item.id || `d${idx + 1}-i${iIdx + 1}-${Date.now()}`), 80),
        text: sanitizeText(item.text || '', 240),
        time: sanitizeText(item.time || '', 20),
        category: allowedCategories.has(item.category) ? item.category : 'spot',
        note: sanitizeText(item.note || '', 300),
        done: Boolean(item.done)
      })).filter((item) => item.text.length > 0)
    };
  });

  return {
    title: sanitizeText(input.title || '釜山 6 日慢遊手帖', 80) || '釜山 6 日慢遊手帖',
    subtitle: sanitizeText(input.subtitle || 'BUSAN TRIP', 100),
    members: cleanMembers,
    updatedAt: new Date().toISOString(),
    updatedBy: sanitizeText(input.updatedBy || '', 40),
    days: cleanDays
  };
}

function serveStatic(req, res, pathname) {
  let filePath = pathname === '/' ? '/index.html' : pathname;
  filePath = path.normalize(filePath).replace(/^(\.\.[/\\])+/, '');
  const fullPath = path.join(PUBLIC_DIR, filePath);

  if (!fullPath.startsWith(PUBLIC_DIR)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }

  fs.readFile(fullPath, (err, content) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not Found');
      return;
    }
    const ext = path.extname(fullPath).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
      'Cache-Control': 'no-cache'
    });
    res.end(content);
  });
}

// Keep SSE connections alive through proxies/browsers
setInterval(() => {
  for (const [id, conn] of connections.entries()) {
    try {
      conn.res.write(`: ping ${Date.now()}\n\n`);
    } catch {
      connections.delete(id);
    }
  }
}, 15000);

const server = http.createServer(async (req, res) => {
  const parsedUrl = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const { pathname, searchParams } = parsedUrl;

  // Healthcheck for Render / container orchestrators & mode detection
  if (req.method === 'GET' && (pathname === '/healthz' || pathname === '/api/healthz')) {
    sendJson(res, 200, {
      status: 'ok',
      mode: 'sse',
      storage: getStorageMode(),
      onlineCount: getPresenceList().length
    });
    return;
  }

  // Real-time Server-Sent Events stream
  if (req.method === 'GET' && pathname === '/api/events') {
    const clientId = sanitizeText(searchParams.get('clientId') || `guest-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, 60);
    const name = sanitizeText(searchParams.get('name') || '釜山旅伴', 30) || '釜山旅伴';
    const color = sanitizeText(searchParams.get('color') || '#4D7C6F', 20) || '#4D7C6F';

    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no'
    });
    if (typeof res.flushHeaders === 'function') {
      res.flushHeaders();
    }

    const connId = nextConnId++;
    connections.set(connId, {
      res,
      clientId,
      name,
      color,
      editingDayId: null,
      joinedAt: new Date().toISOString(),
      lastSeen: Date.now()
    });

    // Initial state snapshot for newly connected client
    res.write(`event: init\ndata: ${JSON.stringify({
      itinerary,
      storage: getStorageMode(),
      presence: {
        onlineCount: getPresenceList().length,
        users: getPresenceList()
      }
    })}\n\n`);

    broadcastPresence();

    req.on('close', () => {
      connections.delete(connId);
      broadcastPresence();
    });
    return;
  }

  // Get current itinerary + presence
  if (req.method === 'GET' && pathname === '/api/itinerary') {
    sendJson(res, 200, {
      itinerary,
      storage: getStorageMode(),
      presence: {
        onlineCount: getPresenceList().length,
        users: getPresenceList()
      }
    });
    return;
  }

  // Update itinerary and persist + broadcast to all online users
  if (req.method === 'PUT' && pathname === '/api/itinerary') {
    try {
      const body = await readJsonBody(req);
      const next = sanitizeItinerary(body);
      await saveItinerary(next);
      itinerary = next;
      broadcast('itinerary', itinerary);
      sendJson(res, 200, { ok: true, storage: getStorageMode(), itinerary });
    } catch (err) {
      console.error('[API] PUT /api/itinerary failed:', err.message);
      sendJson(res, 500, { ok: false, error: err.message });
    }
    return;
  }

  // Reset to default Busan itinerary
  if (req.method === 'POST' && pathname === '/api/itinerary/reset') {
    try {
      const body = await readJsonBody(req);
      const next = createDefaultItinerary();
      next.updatedBy = sanitizeText(body.updatedBy || '', 40);
      await saveItinerary(next);
      itinerary = next;
      broadcast('itinerary', itinerary);
      sendJson(res, 200, { ok: true, storage: getStorageMode(), itinerary });
    } catch (err) {
      console.error('[API] POST /api/itinerary/reset failed:', err.message);
      sendJson(res, 500, { ok: false, error: err.message });
    }
    return;
  }

  // Update user's nickname / color / active editing card without login
  if (req.method === 'POST' && pathname === '/api/presence') {
    try {
      const body = await readJsonBody(req);
      const clientId = sanitizeText(body.clientId || '', 60);
      if (clientId) {
        let changed = false;
        for (const conn of connections.values()) {
          if (conn.clientId === clientId) {
            if (typeof body.name === 'string' && body.name.trim()) {
              conn.name = sanitizeText(body.name, 30);
              changed = true;
            }
            if (typeof body.color === 'string' && body.color.trim()) {
              conn.color = sanitizeText(body.color, 20);
              changed = true;
            }
            if (body.editingDayId !== undefined) {
              conn.editingDayId = body.editingDayId ? sanitizeText(String(body.editingDayId), 60) : null;
              changed = true;
            }
            conn.lastSeen = Date.now();
          }
        }
        if (changed) {
          broadcastPresence();
        }
      }
      sendJson(res, 200, {
        ok: true,
        presence: {
          onlineCount: getPresenceList().length,
          users: getPresenceList()
        }
      });
    } catch (err) {
      sendJson(res, 400, { ok: false, error: err.message });
    }
    return;
  }

  if (req.method === 'GET') {
    serveStatic(req, res, pathname);
    return;
  }

  res.writeHead(405);
  res.end('Method Not Allowed');
});

async function start() {
  itinerary = await loadItinerary();
  server.listen(PORT, HOST, () => {
    console.log(`\n  ✦ 釜山行程共編 Web App 已啟動`);
    console.log(`  ➜ 本機開啟：http://localhost:${PORT}`);
    console.log(`  ➜ 儲存模式：${USE_UPSTASH ? `Upstash Redis 雲端永久儲存 (${REDIS_KEY})` : `本機檔案 (${DATA_FILE})`}\n`);
  });
}

start();
