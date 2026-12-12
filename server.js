// Játékmester admin szerver — IP-kitiltás + karbantartás (Render free tier)
// Csak Node beépített modulok, nincs npm függőség.
// Környezeti változók:
//   PORT         (Render adja meg)
//   ADMIN_TOKEN  kötelező, erős titkos token az admin API-hoz
//   STATE_FILE   állapotfájl (alap: ./state.json)
// FIGYELEM: Render free csomagban a lemez ideiglenes (ephemeral):
// újraindításkor az állapot elveszhet. Később Drive/DB tárolóra
// érdemes áttenni (lásd README.md).
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PORT = process.env.PORT || 3000;
const ADMIN_TOKEN = process.env.ADMIN_TOKEN || '';
const STATE_FILE = process.env.STATE_FILE ||
  path.join(__dirname, 'state.json');
const OWNER_EMAIL = 'rafaelgusztav63@gmail.com';
const MAX_SEEN = 500;

let state = {
  configVersion: 1,
  maintenance: { active: false, message: '', endsAt: '' },
  announcement: { active: false, text: '' },
  bannedIps: [],      // {ip, ok, datum}
  bannedDevices: [],  // {id, ok, datum}
  bannedEmails: [],   // {id, ok, datum}
  seen: []            // {ip, device, email, utoljara}
};

function load() {
  try {
    const raw = fs.readFileSync(STATE_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') {
      state = Object.assign(state, parsed);
    }
  } catch (e) { /* nincs még állapotfájl */ }
}
function save() {
  state.configVersion = (state.configVersion || 1) + 1;
  try {
    fs.writeFileSync(STATE_FILE, JSON.stringify(state, null, 2));
  } catch (e) {
    console.error('Állapot mentése nem sikerült:', e.message);
  }
}
load();

function clientIp(req) {
  // Render proxy mögött az eredeti IP az x-forwarded-for első eleme.
  const xff = req.headers['x-forwarded-for'];
  if (xff) return String(xff).split(',')[0].trim();
  return (req.socket && req.socket.remoteAddress) || '';
}
function clean(v, max) {
  return String(v == null ? '' : v).trim().slice(0, max || 200);
}
function json(res, code, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(code, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Authorization, Content-Type',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Cache-Control': 'no-store'
  });
  res.end(body);
}
function readBody(req) {
  return new Promise((resolve) => {
    let data = '';
    req.on('data', (c) => {
      data += c;
      if (data.length > 65536) req.destroy();
    });
    req.on('end', () => {
      try { resolve(JSON.parse(data || '{}')); }
      catch (e) { resolve({}); }
    });
    req.on('error', () => resolve({}));
  });
}
function adminOk(req) {
  if (!ADMIN_TOKEN) return false;
  const given = String(req.headers.authorization || '')
    .replace(/^Bearer\s+/i, '');
  const a = Buffer.from(given);
  const b = Buffer.from(ADMIN_TOKEN);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
function banReason(ip, device, email) {
  if (email && email.toLowerCase() === OWNER_EMAIL) return null;
  const byIp = state.bannedIps.find((x) => x.ip === ip);
  if (byIp) return byIp.ok || 'IP-cím kitiltva.';
  const byDev = state.bannedDevices.find((x) => x.id === device);
  if (byDev) return byDev.ok || 'Eszköz kitiltva.';
  const byEmail = state.bannedEmails.find(
    (x) => x.id === String(email || '').toLowerCase());
  if (byEmail) return byEmail.ok || 'Fiók kitiltva.';
  return null;
}
function recordSeen(ip, device, email) {
  const now = new Date().toISOString();
  const found = state.seen.find((s) =>
    s.ip === ip && s.device === device && s.email === email);
  if (found) found.utoljara = now;
  else state.seen.unshift({ ip, device, email, utoljara: now });
  state.seen = state.seen.slice(0, MAX_SEEN);
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (req.method === 'OPTIONS') return json(res, 204, {});

  if (url.pathname === '/' && req.method === 'GET') {
    return json(res, 200, {
      service: 'Játékmester admin szerver',
      website: 'https://sites.google.com/view/jatekmester'
    });
  }

  if (url.pathname === '/check' && req.method === 'GET') {
    const ip = clientIp(req);
    const device = clean(url.searchParams.get('device'), 64);
    const email = clean(url.searchParams.get('email'), 200).toLowerCase();
    recordSeen(ip, device, email);
    save();
    const reason = banReason(ip, device, email);
    return json(res, 200, {
      banned: !!reason,
      reason: reason || '',
      maintenance: state.maintenance,
      announcement: state.announcement,
      configVersion: state.configVersion
    });
  }

  if (url.pathname.startsWith('/admin/')) {
    if (!ADMIN_TOKEN) {
      return json(res, 503, { error: 'ADMIN_TOKEN nincs beállítva' });
    }
    if (!adminOk(req)) return json(res, 401, { error: 'unauthorized' });

    if (url.pathname === '/admin/state' && req.method === 'GET') {
      return json(res, 200, {
        configVersion: state.configVersion,
        maintenance: state.maintenance,
        announcement: state.announcement,
        tiltottIp: state.bannedIps,
        tiltottEszkoz: state.bannedDevices,
        tiltottEmail: state.bannedEmails,
        latott: state.seen.slice(0, 100)
      });
    }
    const body = await readBody(req);
    if (url.pathname === '/admin/ban' && req.method === 'POST') {
      const tipus = clean(body.tipus, 16);
      const id = clean(body.id, 200);
      const ok = clean(body.ok, 300);
      if (!id) return json(res, 400, { error: 'id kell' });
      if (tipus === 'ip') {
        if (!state.bannedIps.some((x) => x.ip === id)) {
          state.bannedIps.push({ ip: id, ok, datum: new Date().toISOString() });
        }
      } else if (tipus === 'device') {
        if (!state.bannedDevices.some((x) => x.id === id)) {
          state.bannedDevices.push({ id, ok, datum: new Date().toISOString() });
        }
      } else if (tipus === 'email') {
        const email = id.toLowerCase();
        if (email === OWNER_EMAIL) {
          return json(res, 400, { error: 'A tulajdonos nem tiltható ki' });
        }
        if (!state.bannedEmails.some((x) => x.id === email)) {
          state.bannedEmails.push({ id: email, ok, datum: new Date().toISOString() });
        }
      } else return json(res, 400, { error: 'ismeretlen tipus' });
      save();
      return json(res, 200, { ok: true });
    }
    if (url.pathname === '/admin/unban' && req.method === 'POST') {
      const tipus = clean(body.tipus, 16);
      const id = clean(body.id, 200);
      if (tipus === 'ip') {
        state.bannedIps = state.bannedIps.filter((x) => x.ip !== id);
      } else if (tipus === 'device') {
        state.bannedDevices = state.bannedDevices.filter((x) => x.id !== id);
      } else if (tipus === 'email') {
        state.bannedEmails = state.bannedEmails.filter(
          (x) => x.id !== id.toLowerCase());
      } else return json(res, 400, { error: 'ismeretlen tipus' });
      save();
      return json(res, 200, { ok: true });
    }
    if (url.pathname === '/admin/config' && req.method === 'POST') {
      if (body.maintenance) {
        state.maintenance = {
          active: !!body.maintenance.active,
          message: clean(body.maintenance.message, 500),
          endsAt: clean(body.maintenance.endsAt, 64)
        };
      }
      if (body.announcement) {
        state.announcement = {
          active: !!body.announcement.active,
          text: clean(body.announcement.text, 500)
        };
      }
      save();
      return json(res, 200, { ok: true, configVersion: state.configVersion });
    }
    return json(res, 404, { error: 'not found' });
  }

  return json(res, 404, { error: 'not found' });
});

server.listen(PORT, () => {
  console.log('Játékmester admin szerver fut, port:', PORT);
});
