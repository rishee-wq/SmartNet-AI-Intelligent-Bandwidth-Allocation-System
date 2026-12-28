/**
 * SmartNet AI — local WiFi helper
 * ------------------------------------------------------------
 * A tiny local-only Node server (no dependencies) that reads REAL data
 * about the WiFi this machine is on, using Windows' own `netsh wlan`
 * command — the exact same data source the Windows WiFi settings panel
 * itself uses. It never joins a network, never touches a password, and
 * never scans anything beyond what Windows already shows you in its own
 * WiFi list. It only listens on localhost, so nothing outside this
 * machine can reach it.
 *
 * Run it:   node server/wifi-server.mjs
 * Then run the app as usual (npm run dev) — vite proxies /api to this.
 *
 * Windows only (uses `netsh`). On macOS/Linux the frontend automatically
 * falls back to browser-only estimates and says so.
 * ------------------------------------------------------------
 */
import http from 'node:http';
import { execFile } from 'node:child_process';
import os from 'node:os';

const PORT = process.env.SMARTNET_PORT || 5175;
const IS_WINDOWS = os.platform() === 'win32';

function runNetsh(args) {
  return new Promise((resolve, reject) => {
    execFile('netsh', args, { encoding: 'utf8', windowsHide: true, timeout: 10000 }, (err, stdout) => {
      if (err && !stdout) return reject(err);
      resolve(stdout || '');
    });
  });
}

function parseKeyValueBlock(text) {
  return text.split(/\r?\n/).map(line => {
    const m = line.match(/^(\s*)([^:]+?)\s*:\s*(.*)$/);
    if (!m) return null;
    return { indent: m[1].length, key: m[2].trim(), value: m[3].trim() };
  }).filter(Boolean);
}

async function getCurrentConnection() {
  if (!IS_WINDOWS) return { supported: false, connected: false, reason: 'netsh is Windows-only' };
  const out = await runNetsh(['wlan', 'show', 'interfaces']);
  const lines = parseKeyValueBlock(out);
  const get = (k) => lines.find(l => l.key.toLowerCase() === k.toLowerCase())?.value;
  const state = get('State');
  if (!state || !state.toLowerCase().includes('connected')) {
    return { supported: true, connected: false };
  }
  return {
    supported: true,
    connected: true,
    ssid: get('SSID'),
    bssid: get('BSSID'),
    signalPercent: parseInt(get('Signal')) || null,
    radioType: get('Radio type'),
    channel: parseInt(get('Channel')) || null,
    receiveMbps: parseInt(get('Receive rate (Mbps)')) || null,
    transmitMbps: parseInt(get('Transmit rate (Mbps)')) || null,
    authentication: get('Authentication'),
  };
}

async function getVisibleNetworks() {
  if (!IS_WINDOWS) return { supported: false, networks: [] };
  const out = await runNetsh(['wlan', 'show', 'networks', 'mode=bssid']);
  const lines = out.split(/\r?\n/);
  const networks = [];
  let current = null;
  let currentBss = null;
  for (const raw of lines) {
    const line = raw.trimEnd();
    let m;
    if ((m = line.match(/^SSID \d+ : (.*)$/))) {
      if (current) networks.push(current);
      current = { ssid: m[1].trim() || '(hidden)', authentication: null, encryption: null, bssids: [] };
      currentBss = null;
    } else if (current && (m = line.match(/^\s*Authentication\s*:\s*(.*)$/))) {
      current.authentication = m[1].trim();
    } else if (current && (m = line.match(/^\s*Encryption\s*:\s*(.*)$/))) {
      current.encryption = m[1].trim();
    } else if (current && (m = line.match(/^\s*BSSID \d+\s*:\s*(.*)$/))) {
      currentBss = { bssid: m[1].trim() };
      current.bssids.push(currentBss);
    } else if (currentBss && (m = line.match(/^\s*Signal\s*:\s*(\d+)%/))) {
      currentBss.signalPercent = parseInt(m[1]);
    } else if (currentBss && (m = line.match(/^\s*Radio type\s*:\s*(.*)$/))) {
      currentBss.radioType = m[1].trim();
    } else if (currentBss && (m = line.match(/^\s*Channel\s*:\s*(\d+)/))) {
      currentBss.channel = parseInt(m[1]);
    }
  }
  if (current) networks.push(current);

  const list = networks.map(n => {
    const best = n.bssids.reduce((a, b) => (!a || (b.signalPercent || 0) > (a.signalPercent || 0) ? b : a), null);
    return {
      ssid: n.ssid,
      security: n.authentication || 'Unknown',
      apCount: n.bssids.length,
      signalPercent: best?.signalPercent ?? null,
      channel: best?.channel ?? null,
      radioType: best?.radioType ?? null,
    };
  }).sort((a, b) => (b.signalPercent || 0) - (a.signalPercent || 0));

  return { supported: true, networks: list };
}

function send(res, status, obj) {
  res.writeHead(status, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' });
  res.end(JSON.stringify(obj));
}

const server = http.createServer(async (req, res) => {
  try {
    if (req.method === 'OPTIONS') { send(res, 204, {}); return; }
    const url = new URL(req.url, `http://${req.headers.host}`);

    if (url.pathname === '/api/health') return send(res, 200, { ok: true, platform: os.platform() });

    if (url.pathname === '/api/wifi/current') {
      return send(res, 200, await getCurrentConnection());
    }
    if (url.pathname === '/api/wifi/scan') {
      return send(res, 200, await getVisibleNetworks());
    }
    if (url.pathname === '/api/speedtest/upload' && req.method === 'POST') {
      let bytes = 0;
      req.on('data', (chunk) => { bytes += chunk.length; });
      req.on('end', () => send(res, 200, { bytes }));
      req.on('error', () => send(res, 500, { error: 'upload failed' }));
      return;
    }
    send(res, 404, { error: 'not found' });
  } catch (err) {
    send(res, 500, { error: String((err && err.message) || err) });
  }
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`SmartNet AI WiFi helper running at http://localhost:${PORT} (localhost only)`);
  console.log(IS_WINDOWS
    ? 'Reading real WiFi data via `netsh wlan` — the same source Windows\' own WiFi panel uses.'
    : 'netsh is Windows-only — this platform will report "unsupported" and the app falls back to browser-only estimates.');
});
