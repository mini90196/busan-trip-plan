const fs = require('fs');
const path = require('path');
const { createDefaultItinerary, createDefaultMembers } = require('../data/default-itinerary');

const DATA_DIR = process.env.DATA_DIR
  ? path.resolve(process.env.DATA_DIR)
  : path.join(__dirname, '..', 'data');
const DATA_FILE = path.join(DATA_DIR, 'itinerary.json');

const UPSTASH_URL = (process.env.UPSTASH_REDIS_REST_URL || '')
  .trim()
  .replace(/^["']|["']$/g, '')
  .replace(/\/+$/, '');
const UPSTASH_TOKEN = (process.env.UPSTASH_REDIS_REST_TOKEN || '')
  .trim()
  .replace(/^["']|["']$/g, '');
const REDIS_KEY = (process.env.UPSTASH_REDIS_KEY || 'busan:itinerary:v1').trim();
const PRESENCE_KEY = (process.env.UPSTASH_PRESENCE_KEY || 'busan:presence:v1').trim();
const USE_UPSTASH = Boolean(UPSTASH_URL && UPSTASH_TOKEN);
const PRESENCE_TTL_MS = 14000;

function getStorageMode() {
  return USE_UPSTASH ? 'upstash' : 'local';
}

function sanitizeText(value, maxLen = 240) {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

function sanitizeItinerary(input) {
  const allowedCategories = new Set(['food', 'spot', 'cafe', 'transport', 'shopping', 'relax']);
  const allowedAccents = new Set(['ocean', 'sky', 'terracotta', 'sage', 'lavender', 'sand']);
  const allowedMemberColors = new Set([
    'ocean',
    'terracotta',
    'sage',
    'lavender',
    'rose',
    'sand',
    'sky',
    'olive'
  ]);

  const rawMembers = Array.isArray(input.members)
    ? input.members.slice(0, 30)
    : createDefaultMembers();
  const cleanMembers = rawMembers
    .map((m, idx) => ({
      id: sanitizeText(String(m?.id || `m-${idx + 1}-${Date.now()}`), 60),
      name: sanitizeText(typeof m === 'string' ? m : m?.name || '', 30),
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
      items: items
        .map((item, iIdx) => ({
          id: sanitizeText(String(item.id || `d${idx + 1}-i${iIdx + 1}-${Date.now()}`), 80),
          text: sanitizeText(item.text || '', 240),
          time: sanitizeText(item.time || '', 20),
          category: allowedCategories.has(item.category) ? item.category : 'spot',
          note: sanitizeText(item.note || '', 300),
          done: Boolean(item.done)
        }))
        .filter((item) => item.text.length > 0)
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

async function upstashPipeline(commands) {
  const res = await fetch(`${UPSTASH_URL}/pipeline`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${UPSTASH_TOKEN}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(commands)
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Upstash pipeline HTTP ${res.status}: ${errText.slice(0, 200)}`);
  }

  const results = await res.json();
  return Array.isArray(results) ? results.map((r) => r?.result) : [];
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
          return parsed;
        }
      }
      const defaults = createDefaultItinerary();
      await upstashCommand(['SET', REDIS_KEY, JSON.stringify(defaults)]);
      return defaults;
    } catch (err) {
      console.error('[Store] Failed to load from Upstash Redis:', err.message);
    }
  }

  const local = loadLocalFile();
  if (local) {
    if (!Array.isArray(local.members)) {
      local.members = createDefaultMembers();
      try {
        saveLocalFile(local);
      } catch {
        // ignore read-only fs on serverless
      }
    }
    return local;
  }

  const defaults = createDefaultItinerary();
  try {
    saveLocalFile(defaults);
  } catch {
    // ignore read-only fs on serverless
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
    if (!USE_UPSTASH) throw err;
  }
}

function parsePresenceHash(rawHash) {
  const now = Date.now();
  const active = [];
  const staleIds = [];

  if (Array.isArray(rawHash)) {
    for (let i = 0; i < rawHash.length; i += 2) {
      const field = rawHash[i];
      const val = rawHash[i + 1];
      try {
        const entry = JSON.parse(val);
        if (entry && now - (entry.lastSeen || 0) <= PRESENCE_TTL_MS) {
          active.push({
            clientId: entry.clientId,
            name: entry.name,
            color: entry.color,
            editingDayId: entry.editingDayId || null,
            joinedAt: entry.joinedAt || new Date(entry.lastSeen || now).toISOString()
          });
        } else {
          staleIds.push(field);
        }
      } catch {
        staleIds.push(field);
      }
    }
  }

  active.sort((a, b) => (a.joinedAt || '').localeCompare(b.joinedAt || ''));
  return { active, staleIds };
}

async function syncPresenceAndItinerary({ clientId, name, color, editingDayId, knownUpdatedAt, leave }) {
  const cleanId = sanitizeText(clientId || '', 60);
  const now = Date.now();

  if (!USE_UPSTASH) {
    const itinerary = await loadItinerary();
    return {
      storage: 'local',
      changed: !knownUpdatedAt || itinerary.updatedAt !== knownUpdatedAt,
      itinerary: !knownUpdatedAt || itinerary.updatedAt !== knownUpdatedAt ? itinerary : null,
      presence: {
        onlineCount: cleanId && !leave ? 1 : 0,
        users: cleanId && !leave
          ? [{ clientId: cleanId, name: sanitizeText(name || '釜山旅伴', 30), color: sanitizeText(color || '#456f8c', 20), editingDayId: editingDayId || null }]
          : []
      }
    };
  }

  const commands = [];
  if (cleanId) {
    if (leave) {
      commands.push(['HDEL', PRESENCE_KEY, cleanId]);
    } else {
      const entry = {
        clientId: cleanId,
        name: sanitizeText(name || '釜山旅伴', 30) || '釜山旅伴',
        color: sanitizeText(color || '#456f8c', 20) || '#456f8c',
        editingDayId: editingDayId ? sanitizeText(String(editingDayId), 60) : null,
        lastSeen: now
      };
      commands.push(['HSET', PRESENCE_KEY, cleanId, JSON.stringify(entry)]);
    }
  }

  const getAllIdx = commands.length;
  commands.push(['HGETALL', PRESENCE_KEY]);
  const getItinIdx = commands.length;
  commands.push(['GET', REDIS_KEY]);

  const results = await upstashPipeline(commands);
  const { active, staleIds } = parsePresenceHash(results[getAllIdx]);

  // Lazily prune expired users so the hash stays tiny
  if (staleIds.length > 0) {
    upstashCommand(['HDEL', PRESENCE_KEY, ...staleIds]).catch(() => {});
  }

  let itinerary = null;
  const rawItin = results[getItinIdx];
  if (typeof rawItin === 'string' && rawItin.trim()) {
    try {
      const parsed = JSON.parse(rawItin);
      if (parsed && Array.isArray(parsed.days)) {
        if (!Array.isArray(parsed.members)) {
          parsed.members = createDefaultMembers();
          await upstashCommand(['SET', REDIS_KEY, JSON.stringify(parsed)]);
        }
        itinerary = parsed;
      }
    } catch {
      itinerary = null;
    }
  }

  if (!itinerary) {
    itinerary = createDefaultItinerary();
    await upstashCommand(['SET', REDIS_KEY, JSON.stringify(itinerary)]);
  }

  const changed = !knownUpdatedAt || itinerary.updatedAt !== knownUpdatedAt;
  return {
    storage: 'upstash',
    changed,
    itinerary: changed ? itinerary : null,
    presence: {
      onlineCount: active.length,
      users: active
    }
  };
}

async function getRedisPresenceList() {
  if (!USE_UPSTASH) return [];
  const rawHash = await upstashCommand(['HGETALL', PRESENCE_KEY]);
  const { active, staleIds } = parsePresenceHash(rawHash);
  if (staleIds.length > 0) {
    upstashCommand(['HDEL', PRESENCE_KEY, ...staleIds]).catch(() => {});
  }
  return active;
}

module.exports = {
  DATA_FILE,
  REDIS_KEY,
  USE_UPSTASH,
  getStorageMode,
  sanitizeText,
  sanitizeItinerary,
  loadItinerary,
  saveItinerary,
  syncPresenceAndItinerary,
  getRedisPresenceList,
  createDefaultItinerary
};
