/**
 * ============================================================
 *  SmartNet AI — WiFi Intelligence
 *  Single-file React Dashboard (consolidated for project demo)
 *
 *  REAL DATA, sourced two ways:
 *
 *  1) Always available, pure browser, zero setup:
 *     • Round-trip latency & jitter — timed fetches to this app's own server
 *     • Download throughput — timed fetch of a same-origin payload
 *     • Network Information API (navigator.connection), where supported
 *
 *  2) Available once the local WiFi helper is running
 *     (`node server/wifi-server.mjs`, Windows only — see server/wifi-server.mjs):
 *     • Your ACTUAL connected SSID, signal %, channel, and the real
 *       negotiated link rate (Receive/Transmit Mbps) Windows itself reports
 *       — the same numbers the Windows WiFi panel shows
 *     • The REAL list of WiFi networks visible around you right now
 *       (SSID, signal %, channel, security), from `netsh wlan show networks`
 *     • A REAL measured upload speed (POSTs random bytes to the local
 *       helper and times it) instead of an estimate
 *
 *  The helper only reads this machine's own WiFi radio state — the exact
 *  same data Windows' own WiFi settings panel already shows you. It never
 *  joins a network, never touches a password, never scans past what
 *  Windows itself already lists, and only listens on localhost. That's
 *  what makes this safe to run on your own laptop and safe to hand to
 *  anyone else to run on theirs — no vendor SDK, no router login, no
 *  other company's permission required.
 *
 *  When the helper isn't running (or you're not on Windows), every page
 *  says so plainly and falls back to a clearly-labeled browser-only
 *  estimate instead of silently pretending it's real.
 *
 *  STRUCTURE:
 *  1. Imports & Icon Library
 *  2. Live Network Engine (real measurement + backend client + fallback)
 *  3. Reusable UI Atoms (LiquidButton, StatCard, Badge, SignalMeter)
 *  4. Page: Live Overview   → Real-time connection quality
 *  5. Page: WiFi Scanner    → Real nearby-network scan (+ modeled fallback)
 *  6. Page: Network Health  → Composite health score & diagnostics
 *  7. Page: Speed Booster   → Live speed test + legal boost tips
 *  8. Sidebar Navigation
 *  9. Top Header Bar
 * 10. Root App Component (wires everything together)
 * ============================================================
 */

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Activity, Shield, Settings, Bell, User, ArrowUpRight, ArrowDownRight,
  TrendingUp, AlertCircle, Zap, Cpu, Globe, CheckCircle,
  XCircle, RefreshCw, Play, Pause, Clock, Wifi,
  WifiOff, HardDrive, ChevronRight, Radio, MapPin, ShieldCheck, Cable,
  Layers, Gauge, Signal, Eye, Terminal, Server, LogOut, Save,
} from 'lucide-react';
import {
  AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, PieChart, Pie, Cell, Legend,
  BarChart, Bar, RadarChart, Radar, PolarGrid,
  PolarAngleAxis, PolarRadiusAxis, LineChart, Line,
} from 'recharts';
import { supabase, supabaseConfigured } from './lib/supabaseClient';


// ============================================================
// CONSTANTS
// ============================================================

const COLORS = {
  critical: '#f43f5e',
  high:     '#fb923c',
  medium:   '#38bdf8',
  low:      '#34d399',
  accent:   '#a78bfa',
  accent2:  '#60a5fa',
  gold:     '#fbbf24',
};

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const nowLabel = () => new Date().toLocaleTimeString('en', { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' });

// Generic, non-trademarked SSID flavor text used ONLY in the fallback
// modeled environment (when the local helper isn't running).
const SSID_POOL = [
  'Skyline_5G', 'HomeNet_212', 'Maple_Street_WiFi', 'Orchid_5G_Ext', 'Falcon_2.4G',
  'CityFiber_Guest', 'Sunrise_Broadband', 'NestBox_WiFi', 'Hidden Network', 'Willow_Home_5G',
  'BlueRiver_Net', 'GardenView_WiFi', 'Pixel_Home_5G', 'Northgate_Broadband', 'Lakeside_WiFi',
];

const ICONS = { Radio, Wifi, MapPin, RefreshCw, ShieldCheck, Globe, HardDrive, Cable, Gauge };

const bandFromChannel = (ch) => (ch == null ? 'Unknown' : ch <= 14 ? '2.4 GHz' : '5 GHz');

function phyClassFromRadioType(radioType) {
  if (!radioType) return 'Unknown';
  const t = radioType.toLowerCase();
  if (t.includes('be')) return 'Wi-Fi 7 class';
  if (t.includes('ax')) return 'Wi-Fi 6 class';
  if (t.includes('ac')) return 'Wi-Fi 5 class';
  if (t.includes('n'))  return 'Wi-Fi 4 class';
  if (t.includes('g'))  return '802.11g class';
  if (t.includes('b'))  return '802.11b class';
  return radioType;
}


// ============================================================
// LIVE NETWORK ENGINE
// ============================================================

/** Browser's Network Information API, where supported (Chrome/Edge/Android). */
function getConnectionAPI() {
  if (typeof navigator === 'undefined') return null;
  const c = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
  if (!c) return null;
  return { downlink: c.downlink, effectiveType: c.effectiveType, rtt: c.rtt, saveData: !!c.saveData, type: c.type || 'unknown' };
}

/** Real round-trip latency + jitter, timed against this app's own same-origin asset. */
async function measureLatency(samples = 5) {
  const timings = [];
  for (let i = 0; i < samples; i++) {
    const t0 = performance.now();
    try {
      await fetch(`/favicon.svg?probe=${Date.now()}_${i}`, { cache: 'no-store' });
    } catch (e) { /* offline / blocked — timing still counts as a (slow) sample */ }
    timings.push(performance.now() - t0);
    await new Promise(r => setTimeout(r, 70));
  }
  const avg = timings.reduce((a, b) => a + b, 0) / timings.length;
  const variance = timings.reduce((a, b) => a + (b - avg) ** 2, 0) / timings.length;
  return { avg, jitter: Math.sqrt(variance) };
}

/** Real download throughput — times a same-origin payload fetch. */
async function runDownloadTest() {
  const url = `/speedtest-payload.bin?cb=${Date.now()}`;
  const t0 = performance.now();
  const res = await fetch(url, { cache: 'no-store' });
  const blob = await res.blob();
  const seconds = (performance.now() - t0) / 1000;
  return { mbps: (blob.size * 8) / (seconds * 1_000_000), bytes: blob.size, seconds };
}

const estimateUploadMbps = (downloadMbps) => (downloadMbps ? +(downloadMbps * 0.32).toFixed(1) : null);

/** Real upload throughput via the local helper: POSTs random bytes and times the round trip. */
function randomBlob(sizeBytes) {
  const chunk = 65536;
  const buf = new Uint8Array(sizeBytes);
  for (let off = 0; off < sizeBytes; off += chunk) {
    crypto.getRandomValues(buf.subarray(off, Math.min(off + chunk, sizeBytes)));
  }
  return new Blob([buf]);
}
async function runUploadTest(sizeBytes = 2_000_000) {
  const blob = randomBlob(sizeBytes);
  const t0 = performance.now();
  const res = await fetch('/api/speedtest/upload', { method: 'POST', body: blob });
  if (!res.ok) throw new Error('upload test failed');
  await res.json();
  const seconds = (performance.now() - t0) / 1000;
  return { mbps: (sizeBytes * 8) / (seconds * 1_000_000), bytes: sizeBytes, seconds };
}

/** Best-effort reachability probe for an IP the user types in themselves (e.g. their own gateway). */
function pingHost(ip, timeoutMs = 2500) {
  return new Promise((resolve) => {
    const img = new Image();
    const t0 = performance.now();
    let done = false;
    const finish = (reachable) => { if (done) return; done = true; resolve({ reachable, ms: Math.round(performance.now() - t0) }); };
    const timer = setTimeout(() => finish(false), timeoutMs);
    img.onload = () => { clearTimeout(timer); finish(true); };
    img.onerror = () => { clearTimeout(timer); finish(true); };
    img.src = `http://${ip}/__probe__.png?cb=${Date.now()}`;
  });
}

function computeHealthScore({ latency, jitter, measuredMbps, downlinkApi, realSignal }) {
  const speed = measuredMbps ?? downlinkApi ?? 8;
  const speedScore   = clamp(Math.round((speed / 80) * 100), 5, 100);
  const latencyScore = clamp(Math.round(100 - latency / 3), 5, 100);
  const jitterScore  = clamp(Math.round(100 - jitter * 2.2), 5, 100);
  const stability     = clamp(Math.round((latencyScore + jitterScore) / 2), 5, 100);
  const consistency   = clamp(100 - Math.min(45, Math.round(jitter * 1.5)), 5, 100);
  const signal = realSignal != null ? clamp(Math.round(realSignal), 5, 100) : clamp(Math.round(latencyScore * 0.6 + speedScore * 0.4), 5, 100);
  const overall = clamp(Math.round(speedScore * 0.3 + latencyScore * 0.25 + jitterScore * 0.2 + stability * 0.15 + consistency * 0.1), 5, 100);
  return {
    overall,
    breakdown: [
      { metric: 'Speed', value: speedScore },
      { metric: 'Latency', value: latencyScore },
      { metric: 'Stability', value: stability },
      { metric: 'Signal', value: signal },
      { metric: 'Consistency', value: consistency },
    ],
  };
}

/** Deterministic small PRNG — fallback environment only. */
function mulberry32(seed) {
  return function () {
    seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** FALLBACK ONLY — used when the local helper isn't running. Modeled, not a real scan. */
function generateEnvironment(seed, yourSignal) {
  const rand = mulberry32(seed);
  const count = 5 + Math.floor(rand() * 4);
  const ch24 = [1, 6, 11];
  const ch5 = [36, 40, 44, 149, 157];
  const sec = ['WPA2', 'WPA3', 'WPA2/WPA3', 'Open'];
  const pool = [...SSID_POOL].sort(() => rand() - 0.5);
  const neighbors = Array.from({ length: count }, (_, i) => {
    const band = rand() > 0.45 ? '5 GHz' : '2.4 GHz';
    const channel = band === '5 GHz' ? ch5[Math.floor(rand() * ch5.length)] : ch24[Math.floor(rand() * ch24.length)];
    return {
      id: `nb-${i}`, ssid: pool[i % pool.length] || `Network_${i}`, band, channel,
      signal: Math.round(20 + rand() * 65),
      security: sec[Math.floor(rand() * sec.length)],
      isYours: false, real: false,
    };
  });
  const yours = {
    id: 'yours', ssid: 'Your Network', band: '5 GHz', channel: ch5[Math.floor(rand() * ch5.length)],
    signal: clamp(Math.round(yourSignal), 5, 100), security: 'WPA2/WPA3', isYours: true, real: false,
  };
  return [yours, ...neighbors].sort((a, b) => b.signal - a.signal);
}

function channelCongestionData(networks) {
  const map = {};
  networks.forEach(n => { const key = `${n.band} · Ch ${n.channel}`; map[key] = (map[key] || 0) + 1; });
  return Object.entries(map).map(([channel, count]) => ({ channel, count }));
}

const BOOST_TIPS = [
  { id: 'channel', title: 'Switch to a less congested channel', icon: 'Radio',
    desc: "On your router's admin page, set the 2.4GHz channel to 1, 6, or 11 (the only non-overlapping ones), or move to 5GHz where clean channels are usually easier to find.",
    trigger: (m) => m.congestedChannel },
  { id: 'band', title: "Prefer 5GHz when you're close to the router", icon: 'Wifi',
    desc: '5GHz carries more bandwidth and far less interference than 2.4GHz, at the cost of shorter range through walls.',
    trigger: (m) => ['slow-2g', '2g', '3g'].includes(m.effectiveType) },
  { id: 'placement', title: 'Move the router to a central, open spot', icon: 'MapPin',
    desc: 'Walls, metal, mirrors and distance are the biggest real-world killers of WiFi throughput — line of sight matters more than router price.',
    trigger: (m) => m.jitter > 25 },
  { id: 'reboot', title: 'Restart your router periodically', icon: 'RefreshCw',
    desc: 'Clears memory leaks and stale connection tables that build up over weeks of uptime — a scheduled weekly reboot is a simple, fully legal fix.',
    trigger: (m) => m.latency > 150 },
  { id: 'firmware', title: 'Keep router firmware up to date', icon: 'ShieldCheck',
    desc: 'Vendors regularly ship performance and stability fixes — check your router admin page for an update option.',
    trigger: () => false },
  { id: 'dns', title: 'Try a faster public DNS resolver', icon: 'Globe',
    desc: 'Switching your device or router DNS to a fast resolver can shave real time off page and app loads — configurable in OS or router network settings.',
    trigger: (m) => m.latency > 100 },
  { id: 'devices', title: 'Pause bandwidth-heavy background devices', icon: 'HardDrive',
    desc: 'Large downloads, cloud backups, or 4K streams on other devices sharing your WiFi directly reduce what\'s left for you.',
    trigger: (m) => m.measuredMbps != null && m.measuredMbps < 10 },
  { id: 'wired', title: 'Use a wired connection for critical tasks', icon: 'Cable',
    desc: 'A plain ethernet cable removes wireless interference entirely — the single most reliable speed and latency fix that exists.',
    trigger: (m) => m.jitter > 40 },
];


// ============================================================
// SHARED UI ATOMS
// ============================================================

const LiquidButton = ({ children, onClick, variant = 'primary', size = 'md', icon, disabled = false, id }) => {
  const [ripples, setRipples] = useState([]);
  const handleClick = (e) => {
    if (disabled) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const id_ = Date.now();
    setRipples(r => [...r, { x, y, id: id_ }]);
    setTimeout(() => setRipples(r => r.filter(rr => rr.id !== id_)), 600);
    onClick && onClick(e);
  };
  const sz = { sm: 'px-3 py-1.5 text-xs', md: 'px-5 py-2.5 text-sm', lg: 'px-7 py-3 text-base' }[size];
  const vars = { primary: 'liquid-btn-primary', danger: 'liquid-btn-danger', ghost: 'liquid-btn-ghost', success: 'liquid-btn-success', warning: 'liquid-btn-warning' };
  return (
    <button id={id} className={`liquid-btn ${vars[variant]} ${sz} ${disabled ? 'opacity-50 cursor-not-allowed' : ''}`} onClick={handleClick} disabled={disabled}>
      {ripples.map(r => <span key={r.id} className="liquid-ripple" style={{ left: r.x, top: r.y }} />)}
      {icon && <span style={{ display: 'flex', alignItems: 'center' }}>{icon}</span>}
      {children}
    </button>
  );
};

const StatCard = ({ icon, label, value, trend, trendUp, color, id }) => (
  <motion.div id={id} className="stat-card" whileHover={{ y: -4, scale: 1.02 }} transition={{ type: 'spring', stiffness: 280 }}>
    <div className="stat-card-top">
      <div className="stat-icon" style={{ background: `${color}18`, color }}>{icon}</div>
      {trend && (
        <span className={`trend-chip ${trendUp ? 'trend-up' : trend === 'stable' ? 'trend-stable' : 'trend-down'}`}>
          {trendUp ? <ArrowUpRight size={10} /> : trend === 'stable' ? <Activity size={10} /> : <ArrowDownRight size={10} />}
          {trend}
        </span>
      )}
    </div>
    <div className="stat-value" style={{ color }}>{value}</div>
    <div className="stat-label">{label}</div>
  </motion.div>
);

const SectionTitle = ({ icon, title, subtitle }) => (
  <div className="section-title">
    <div className="section-title-icon">{icon}</div>
    <div><h2>{title}</h2>{subtitle && <p className="section-subtitle">{subtitle}</p>}</div>
  </div>
);

const SignalMeter = ({ value, color }) => (
  <div className="conf-bar-wrap">
    <span style={{ minWidth: 34, textAlign: 'right', fontSize: '0.78rem', fontWeight: 600 }}>{value}%</span>
    <div className="conf-bar"><div style={{ width: `${value}%`, background: color, height: '100%', borderRadius: 4, transition: 'width 0.5s' }} /></div>
  </div>
);

const signalColor = (v) => (v >= 70 ? COLORS.low : v >= 40 ? COLORS.gold : COLORS.critical);
const scoreColor = (v) => (v >= 75 ? COLORS.low : v >= 50 ? COLORS.gold : COLORS.critical);

/** Shown on pages that depend on the local helper when it isn't detected. */
const HelperBanner = ({ backendAvailable, backendChecked }) => {
  if (!backendChecked || backendAvailable) return null;
  return (
    <div className="glass-card" style={{ borderColor: 'rgba(251,191,36,0.35)', display: 'flex', gap: '0.75rem', alignItems: 'flex-start' }}>
      <Terminal size={16} style={{ color: COLORS.gold, marginTop: 2, flexShrink: 0 }} />
      <div style={{ fontSize: '0.82rem', color: 'var(--t2)', lineHeight: 1.7 }}>
        <strong style={{ color: 'var(--t1)' }}>Local WiFi helper not detected.</strong> Real nearby networks, real signal %, and real upload speed need a small local helper that reads your Windows WiFi adapter — the same data the Windows WiFi panel shows. Open a second terminal in the <code>web</code> folder and run:
        <div style={{ marginTop: '0.5rem', padding: '0.6rem 0.9rem', background: 'rgba(0,0,0,0.3)', borderRadius: 8, fontFamily: 'monospace', fontSize: '0.78rem', color: 'var(--accent2)' }}>npm run server</div>
        Until then this page shows a browser-only estimate instead, marked clearly below.
      </div>
    </div>
  );
};


/** Shown instead of the whole app when no Supabase project is wired up yet. */
const SupabaseSetupNotice = () => (
  <div className="root" style={{ alignItems: 'center', justifyContent: 'center' }}>
    <div className="orb orb-1" /><div className="orb orb-2" />
    <div className="glass-card" style={{ maxWidth: 480, position: 'relative', zIndex: 1, borderColor: 'rgba(251,191,36,0.35)' }}>
      <div className="chart-hdr" style={{ marginBottom: '1rem' }}><span className="chart-ttl"><Terminal size={14} /> Accounts Not Configured Yet</span></div>
      <p style={{ fontSize: '0.85rem', color: 'var(--t2)', lineHeight: 1.7, marginBottom: '1rem' }}>
        Login, signup, and saved speed-test history run on a free Supabase project (hosted database + auth). Create one at <strong style={{ color: 'var(--t1)' }}>supabase.com</strong>, then in the <code>web</code> folder create a <code>.env</code> file (copy <code>.env.example</code>) with your project's values:
      </p>
      <pre style={{ background: 'rgba(0,0,0,0.3)', borderRadius: 8, padding: '0.75rem 1rem', fontSize: '0.75rem', color: 'var(--accent2)', overflowX: 'auto', whiteSpace: 'pre-wrap' }}>
{`VITE_SUPABASE_URL=https://YOUR-PROJECT.supabase.co\nVITE_SUPABASE_ANON_KEY=your-anon-public-key`}
      </pre>
      <p style={{ fontSize: '0.8rem', color: 'var(--t2)', marginTop: '1rem', lineHeight: 1.7 }}>
        Then open Supabase's SQL Editor, run the contents of <code>schema.sql</code> once, and restart <code>npm run dev</code>.
      </p>
    </div>
  </div>
);

/** Full-page sign in / sign up screen, shown when Supabase is configured but no session exists. */
const AuthScreen = () => {
  const [mode, setMode] = useState('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const submit = async (e) => {
    e.preventDefault();
    setLoading(true); setError(''); setMessage('');
    try {
      if (mode === 'signup') {
        const { error: err } = await supabase.auth.signUp({ email, password });
        if (err) throw err;
        setMessage('Account created — check your email to confirm it, then sign in.');
      } else {
        const { error: err } = await supabase.auth.signInWithPassword({ email, password });
        if (err) throw err;
      }
    } catch (err) {
      setError(err.message || 'Something went wrong');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="root" style={{ alignItems: 'center', justifyContent: 'center' }}>
      <div className="orb orb-1" /><div className="orb orb-2" />
      <motion.div className="glass-card" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} style={{ width: 380, position: 'relative', zIndex: 1 }}>
        <div className="brand" style={{ border: 'none', padding: 0, marginBottom: '1.5rem', justifyContent: 'center' }}>
          <div className="brand-icon"><Wifi size={20} color="white" /></div>
          <div>
            <div className="brand-name">SmartNet <span style={{ color: 'var(--accent)' }}>AI</span></div>
            <div className="brand-sub">WiFi Intelligence</div>
          </div>
        </div>

        <div className="proto-selector" style={{ marginBottom: '1.25rem' }}>
          <button type="button" className={`proto-tab ${mode === 'signin' ? 'proto-tab-active' : ''}`} style={{ flex: 1 }} onClick={() => { setMode('signin'); setError(''); setMessage(''); }}>Sign In</button>
          <button type="button" className={`proto-tab ${mode === 'signup' ? 'proto-tab-active' : ''}`} style={{ flex: 1 }} onClick={() => { setMode('signup'); setError(''); setMessage(''); }}>Sign Up</button>
        </div>

        <form onSubmit={submit} style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
          <label style={{ fontSize: '0.78rem', color: 'var(--t2)' }}>Email
            <input id="auth-email" type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)}
              style={{ display: 'block', width: '100%', marginTop: 4, background: 'var(--bg3)', border: '1px solid var(--glass-border)', borderRadius: 10, padding: '0.6rem 0.9rem', color: 'var(--t1)', fontSize: '0.85rem' }} />
          </label>
          <label style={{ fontSize: '0.78rem', color: 'var(--t2)' }}>Password
            <input id="auth-password" type="password" required minLength={6} autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} value={password} onChange={(e) => setPassword(e.target.value)}
              style={{ display: 'block', width: '100%', marginTop: 4, background: 'var(--bg3)', border: '1px solid var(--glass-border)', borderRadius: 10, padding: '0.6rem 0.9rem', color: 'var(--t1)', fontSize: '0.85rem' }} />
          </label>
          {error && <div style={{ fontSize: '0.78rem', color: COLORS.critical }}>{error}</div>}
          {message && <div style={{ fontSize: '0.78rem', color: COLORS.low }}>{message}</div>}
          <LiquidButton id="btn-auth-submit" variant="primary" disabled={loading}>
            {loading ? 'Please wait…' : mode === 'signin' ? 'Sign In' : 'Create Account'}
          </LiquidButton>
        </form>
        <p style={{ fontSize: '0.72rem', color: 'var(--t3)', marginTop: '1.25rem', textAlign: 'center', lineHeight: 1.6 }}>
          Accounts are handled by Supabase — passwords never pass through this app's own code.
        </p>
      </motion.div>
    </div>
  );
};


// ============================================================
// PAGE 1: LIVE OVERVIEW
// ============================================================

const LiveOverview = ({ snapshot, history, probeLog, isLive, setIsLive, connectionSupported, health, realCurrent, backendAvailable, backendChecked }) => {
  const statusCounts = useMemo(() => {
    const ok = probeLog.filter(p => p.status === 'ok').length;
    const slow = probeLog.length - ok;
    return [{ name: 'Good', value: Math.max(ok, 1), color: COLORS.low }, { name: 'Slow', value: slow, color: COLORS.high }];
  }, [probeLog]);

  return (
    <div className="page-content">
      <div className="page-header-row">
        <SectionTitle icon={<Activity size={20} />} title="Live Overview" subtitle="Real-time WiFi connection quality — measured on this device" />
        <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'center' }}>
          <span className={`live-dot ${isLive ? 'live-dot-active' : 'live-dot-paused'}`}>{isLive ? 'LIVE' : 'PAUSED'}</span>
          <LiquidButton id="btn-toggle-live" icon={isLive ? <Pause size={14} /> : <Play size={14} />} onClick={() => setIsLive(p => !p)} variant={isLive ? 'danger' : 'success'} size="sm">
            {isLive ? 'Pause' : 'Resume'}
          </LiquidButton>
        </div>
      </div>

      <HelperBanner backendAvailable={backendAvailable} backendChecked={backendChecked} />

      {backendAvailable && realCurrent?.connected && (
        <div className="glass-card" style={{ padding: '0.9rem 1.25rem', display: 'flex', gap: '0.6rem', alignItems: 'center', borderColor: 'rgba(52,211,153,0.3)' }}>
          <Wifi size={16} style={{ color: COLORS.low, flexShrink: 0 }} />
          <span style={{ fontSize: '0.82rem', color: 'var(--t2)' }}>
            Connected to <strong style={{ color: 'var(--t1)' }}>{realCurrent.ssid}</strong> · Signal <strong style={{ color: COLORS.low }}>{realCurrent.signalPercent}%</strong> · Channel {realCurrent.channel} · Real negotiated link rate <strong style={{ color: 'var(--t1)' }}>{realCurrent.receiveMbps}↓ / {realCurrent.transmitMbps}↑ Mbps</strong> ({phyClassFromRadioType(realCurrent.radioType)}) — reported live by Windows.
          </span>
        </div>
      )}

      <div className="cards-grid-4">
        <StatCard id="stat-latency" icon={<Clock size={22} />} label="Measured Latency" value={snapshot ? `${Math.round(snapshot.latency)} ms` : '—'} trend={snapshot ? (snapshot.latency < 60 ? 'good' : snapshot.latency < 150 ? 'stable' : 'high') : undefined} trendUp={snapshot ? snapshot.latency < 60 : undefined} color={COLORS.accent2} />
        <StatCard id="stat-jitter" icon={<TrendingUp size={22} />} label="Jitter" value={snapshot ? `${Math.round(snapshot.jitter)} ms` : '—'} trend={snapshot ? (snapshot.jitter < 15 ? 'stable' : 'variance') : undefined} color={COLORS.accent} />
        <StatCard id="stat-signal" icon={<Signal size={22} />} label={backendAvailable && realCurrent?.connected ? 'Real Signal (Windows)' : connectionSupported ? 'Browser Downlink (est.)' : 'Downlink (unsupported)'}
          value={backendAvailable && realCurrent?.connected ? `${realCurrent.signalPercent}%` : (connectionSupported && snapshot?.downlink != null ? `${snapshot.downlink} Mbps` : '—')}
          trend={backendAvailable && realCurrent?.connected ? 'real' : connectionSupported ? 'API' : 'n/a'} trendUp color={COLORS.low} />
        <StatCard id="stat-health" icon={<ShieldCheck size={22} />} label="Connection Health" value={`${health.overall}/100`} trend={health.overall >= 75 ? 'healthy' : health.overall >= 50 ? 'fair' : 'poor'} trendUp={health.overall >= 75} color={scoreColor(health.overall)} />
      </div>

      <div className="chart-row">
        <div className="glass-card chart-main">
          <div className="chart-hdr"><span className="chart-ttl"><Zap size={14} /> Live Latency &amp; Jitter (measured, last {history.length} samples)</span></div>
          <ResponsiveContainer width="100%" height={260}>
            <AreaChart data={history} margin={{ top: 5, right: 10, left: -10, bottom: 0 }}>
              <defs>
                <linearGradient id="grad_latency" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor={COLORS.accent2} stopOpacity={0.6} /><stop offset="95%" stopColor={COLORS.accent2} stopOpacity={0} />
                </linearGradient>
                <linearGradient id="grad_jitter" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor={COLORS.accent} stopOpacity={0.5} /><stop offset="95%" stopColor={COLORS.accent} stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.05)" />
              <XAxis dataKey="time" stroke="var(--t2)" tick={{ fontSize: 10 }} />
              <YAxis stroke="var(--t2)" tick={{ fontSize: 10 }} unit=" ms" />
              <Tooltip contentStyle={{ background: 'var(--bg2)', border: '1px solid var(--border)', borderRadius: '8px', color: 'var(--t1)', fontSize: '12px' }} />
              <Area type="monotone" dataKey="latency" name="Latency" stroke={COLORS.accent2} strokeWidth={2} fillOpacity={1} fill="url(#grad_latency)" />
              <Area type="monotone" dataKey="jitter" name="Jitter" stroke={COLORS.accent} strokeWidth={2} fillOpacity={1} fill="url(#grad_jitter)" />
            </AreaChart>
          </ResponsiveContainer>
        </div>

        <div className="glass-card chart-side">
          <div className="chart-hdr"><span className="chart-ttl"><Layers size={14} /> Recent Probe Quality</span></div>
          <ResponsiveContainer width="100%" height={220}>
            <PieChart>
              <Pie data={statusCounts} cx="50%" cy="50%" innerRadius={55} outerRadius={90} dataKey="value" paddingAngle={3}>
                {statusCounts.map((e, i) => <Cell key={i} fill={e.color} />)}
              </Pie>
              <Legend wrapperStyle={{ fontSize: '11px', color: 'var(--t2)' }} />
              <Tooltip contentStyle={{ background: 'var(--bg2)', border: '1px solid var(--border)', borderRadius: '8px', fontSize: '12px' }} />
            </PieChart>
          </ResponsiveContainer>
          <div className="donut-info">
            {statusCounts.map(e => (
              <div key={e.name} className="donut-row">
                <span style={{ width: 8, height: 8, borderRadius: '50%', background: e.color, display: 'inline-block' }} />
                <span>{e.name} probes</span><span style={{ marginLeft: 'auto', fontWeight: 600 }}>{e.value}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="glass-card">
        <div className="chart-hdr" style={{ marginBottom: '1rem' }}>
          <span className="chart-ttl"><Activity size={14} /> Live Probe Log</span>
        </div>
        <div className="table-scroll">
          <table className="data-tbl">
            <thead><tr>{['Time', 'Latency', 'Jitter', 'Downlink (API)', 'Effective Type', 'Status'].map(h => <th key={h}>{h}</th>)}</tr></thead>
            <tbody>
              {probeLog.map(p => (
                <tr key={p.id}>
                  <td style={{ fontFamily: 'monospace' }}>{p.time}</td>
                  <td>{Math.round(p.latency)} ms</td>
                  <td>{Math.round(p.jitter)} ms</td>
                  <td>{p.downlink != null ? `${p.downlink} Mbps` : '—'}</td>
                  <td style={{ color: 'var(--t2)' }}>{p.effectiveType || '—'}</td>
                  <td>
                    <span className="priority-chip" style={{ background: `${p.status === 'ok' ? COLORS.low : COLORS.high}18`, color: p.status === 'ok' ? COLORS.low : COLORS.high, border: `1px solid ${p.status === 'ok' ? COLORS.low : COLORS.high}40` }}>
                      <span style={{ width: 6, height: 6, borderRadius: '50%', background: p.status === 'ok' ? COLORS.low : COLORS.high, display: 'inline-block', marginRight: 5 }} />
                      {p.status === 'ok' ? 'Good' : 'Slow'}
                    </span>
                  </td>
                </tr>
              ))}
              {probeLog.length === 0 && <tr><td colSpan={6} style={{ color: 'var(--t2)', textAlign: 'center', padding: '1.5rem' }}>Measuring your connection…</td></tr>}
            </tbody>
          </table>
        </div>
      </div>

      <div className="glass-card">
        <div className="chart-hdr" style={{ marginBottom: '1rem' }}><span className="chart-ttl"><Gauge size={14} /> Health Score Breakdown</span></div>
        <ResponsiveContainer width="100%" height={200}>
          <BarChart data={health.breakdown} margin={{ left: -10 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.05)" />
            <XAxis dataKey="metric" stroke="var(--t2)" tick={{ fontSize: 11 }} />
            <YAxis stroke="var(--t2)" tick={{ fontSize: 11 }} unit="%" domain={[0, 100]} />
            <Tooltip contentStyle={{ background: 'var(--bg2)', border: '1px solid var(--border)', borderRadius: '8px', fontSize: '12px' }} />
            <Bar dataKey="value" name="Score" radius={[4, 4, 0, 0]}>
              {health.breakdown.map((b, i) => <Cell key={i} fill={scoreColor(b.value)} />)}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
};


// ============================================================
// PAGE 2: WIFI SCANNER
// ============================================================

const WifiScanner = ({ networks, onRescan, scanning, backendAvailable, backendChecked, usingReal }) => {
  const [bandFilter, setBandFilter] = useState('All');
  const filtered = bandFilter === 'All' ? networks : networks.filter(n => n.band === bandFilter);
  const congestion = useMemo(() => channelCongestionData(networks), [networks]);

  return (
    <div className="page-content">
      <div className="page-header-row">
        <SectionTitle icon={<Wifi size={20} />} title="WiFi Scanner" subtitle={usingReal ? 'Real networks visible right now, read from your WiFi adapter' : 'Modeled nearby-network environment, seeded from your own live signal quality'} />
        <LiquidButton id="btn-rescan" icon={<RefreshCw size={14} />} onClick={onRescan} disabled={scanning} variant="primary" size="sm">{scanning ? 'Scanning…' : 'Rescan'}</LiquidButton>
      </div>

      <HelperBanner backendAvailable={backendAvailable} backendChecked={backendChecked} />

      <div className="glass-card" style={{ padding: '0.9rem 1.25rem', display: 'flex', gap: '0.6rem', alignItems: 'center' }}>
        <Eye size={14} style={{ color: 'var(--t2)', flexShrink: 0 }} />
        <span style={{ fontSize: '0.8rem', color: 'var(--t2)' }}>
          {usingReal
            ? <>SSID, signal % and channel below are <strong style={{ color: 'var(--t1)' }}>real</strong>, read from Windows via <code>netsh wlan show networks</code>. "Typical Max" is a published spec figure for that radio type, not a live measurement of a network you're not on.</>
            : <>Browsers can't read real nearby SSIDs or signal strength on their own — that's an OS radio permission no web page gets. This view <strong style={{ color: 'var(--t1)' }}>models</strong> a realistic environment from your measured connection quality until the local helper is running.</>}
        </span>
      </div>

      <div className="proto-selector">
        {['All', '2.4 GHz', '5 GHz'].map(b => (
          <button key={b} id={`band-${b.replace(/[^a-zA-Z0-9]/g, '')}`} className={`proto-tab ${bandFilter === b ? 'proto-tab-active' : ''}`} onClick={() => setBandFilter(b)}>{b}</button>
        ))}
      </div>

      <div className="chart-row">
        <div className="glass-card chart-main">
          <div className="chart-hdr"><span className="chart-ttl"><Signal size={14} /> Signal Strength — All Networks</span></div>
          <ResponsiveContainer width="100%" height={280}>
            <BarChart data={filtered} layout="vertical" margin={{ left: 10, right: 20 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.05)" horizontal={false} />
              <XAxis type="number" domain={[0, 100]} stroke="var(--t2)" tick={{ fontSize: 10 }} unit="%" />
              <YAxis dataKey="ssid" type="category" stroke="var(--t2)" tick={{ fontSize: 10 }} width={110} />
              <Tooltip contentStyle={{ background: 'var(--bg2)', border: '1px solid var(--border)', borderRadius: '8px', fontSize: '12px' }} />
              <Bar dataKey="signal" name="Signal %" radius={[0, 4, 4, 0]}>
                {filtered.map((n, i) => <Cell key={i} fill={n.isYours ? COLORS.accent : signalColor(n.signal)} />)}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>

        <div className="glass-card chart-side">
          <div className="chart-hdr"><span className="chart-ttl"><Radio size={14} /> Channel Crowding</span></div>
          <ResponsiveContainer width="100%" height={280}>
            <BarChart data={congestion} margin={{ left: -15, bottom: 45 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.05)" />
              <XAxis dataKey="channel" stroke="var(--t2)" tick={{ fontSize: 9 }} angle={-35} textAnchor="end" interval={0} />
              <YAxis stroke="var(--t2)" tick={{ fontSize: 10 }} allowDecimals={false} />
              <Tooltip contentStyle={{ background: 'var(--bg2)', border: '1px solid var(--border)', borderRadius: '8px', fontSize: '12px' }} />
              <Bar dataKey="count" name="Networks" fill={COLORS.accent2} radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="node-cards-grid">
        {filtered.map(n => (
          <motion.div key={n.id} className="glass-card node-card" whileHover={{ y: -3 }} transition={{ type: 'spring', stiffness: 260 }}>
            <div className="node-card-header" style={{ borderBottom: `2px solid ${(n.isYours ? COLORS.accent : signalColor(n.signal))}40` }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <div style={{ color: n.isYours ? COLORS.accent : signalColor(n.signal) }}>{n.security === 'Open' ? <WifiOff size={18} /> : <Wifi size={18} />}</div>
                <div>
                  <div style={{ fontWeight: 700, fontSize: '0.88rem' }}>{n.ssid}</div>
                  <code style={{ fontSize: '0.72rem', color: 'var(--t2)' }}>{n.band} · Ch {n.channel}</code>
                </div>
              </div>
              {n.isYours && <span className="priority-chip" style={{ background: `${COLORS.accent}18`, color: COLORS.accent, border: `1px solid ${COLORS.accent}40` }}>Yours</span>}
            </div>
            <SignalMeter value={n.signal} color={n.isYours ? COLORS.accent : signalColor(n.signal)} />
            <div className="node-footer" style={{ marginTop: '0.85rem' }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                <span style={{ fontSize: '0.72rem', color: 'var(--t2)' }}>Security</span>
                <span style={{ fontWeight: 700, fontSize: '0.85rem', color: n.security === 'Open' ? COLORS.critical : COLORS.low }}>{n.security}</span>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 2, textAlign: 'right' }}>
                <span style={{ fontSize: '0.72rem', color: 'var(--t2)' }}>{usingReal ? 'Typical Max' : 'Signal'}</span>
                <span style={{ fontWeight: 700, fontSize: '0.85rem' }}>{usingReal ? phyClassFromRadioType(n.radioType) : (n.signal >= 70 ? 'Strong' : n.signal >= 40 ? 'Fair' : 'Weak')}</span>
              </div>
            </div>
          </motion.div>
        ))}
      </div>

      <div className="glass-card">
        <div className="chart-hdr" style={{ marginBottom: '1rem' }}><span className="chart-ttl"><Wifi size={14} /> Network Intelligence Table</span></div>
        <div className="table-scroll">
          <table className="data-tbl">
            <thead><tr>{['SSID', 'Band', 'Channel', 'Signal', 'Security', usingReal ? 'Typical Max (spec)' : ''].map(h => <th key={h}>{h}</th>)}</tr></thead>
            <tbody>
              {filtered.map(n => (
                <tr key={n.id}>
                  <td style={{ fontWeight: 600 }}>{n.ssid} {n.isYours && <span className="badge badge-medium" style={{ background: `${COLORS.accent}18`, color: COLORS.accent, marginLeft: 6 }}>Yours</span>}</td>
                  <td>{n.band}</td>
                  <td style={{ fontFamily: 'monospace' }}>{n.channel}</td>
                  <td><span style={{ color: n.isYours ? COLORS.accent : signalColor(n.signal), fontWeight: 600 }}>{n.signal}%</span></td>
                  <td>{n.security}</td>
                  <td style={{ color: 'var(--t2)' }}>{usingReal ? phyClassFromRadioType(n.radioType) : ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};


// ============================================================
// PAGE 3: NETWORK HEALTH
// ============================================================

const NetworkHealth = ({ health, snapshot, gatewayIp, setGatewayIp, gatewayResult, checkGateway, checking, realCurrent, backendAvailable }) => {
  const radarData = health.breakdown.map(b => ({ metric: b.metric, value: b.value }));
  const statusOf = (v) => (v >= 75 ? { label: 'Good', color: COLORS.low } : v >= 50 ? { label: 'Fair', color: COLORS.gold } : { label: 'Poor', color: COLORS.critical });
  const notes = {
    Speed: 'Based on measured download throughput (or browser downlink estimate as fallback).',
    Latency: 'How fast round-trips to the server complete.',
    Stability: 'Combines latency and jitter consistency.',
    Signal: backendAvailable && realCurrent?.connected ? 'Real signal %, reported live by Windows.' : 'Estimated from latency and speed as a signal-quality proxy.',
    Consistency: 'How much your latency varies sample to sample.',
  };

  return (
    <div className="page-content">
      <div className="page-header-row">
        <SectionTitle icon={<Shield size={20} />} title="Network Health" subtitle="Composite health score, diagnostics & legal reachability check" />
      </div>

      <div className="cards-grid-4">
        <StatCard id="health-overall" icon={<ShieldCheck size={20} />} label="Overall Health" value={`${health.overall}/100`} color={scoreColor(health.overall)} />
        <StatCard id="health-latency" icon={<Clock size={20} />} label="Latency" value={snapshot ? `${Math.round(snapshot.latency)} ms` : '—'} color={COLORS.accent2} />
        <StatCard id="health-jitter" icon={<TrendingUp size={20} />} label="Jitter" value={snapshot ? `${Math.round(snapshot.jitter)} ms` : '—'} color={COLORS.accent} />
        <StatCard id="health-gateway" icon={gatewayResult?.reachable ? <CheckCircle size={20} /> : <XCircle size={20} />} label="Gateway Reachability" value={checking ? 'Checking…' : gatewayResult ? (gatewayResult.reachable ? `${gatewayResult.ms} ms` : 'No response') : 'Not checked'} color={gatewayResult?.reachable ? COLORS.low : gatewayResult ? COLORS.critical : COLORS.accent2} />
      </div>

      <div className="chart-row">
        <div className="glass-card chart-main">
          <div className="chart-hdr"><span className="chart-ttl"><Gauge size={14} /> Health Radar</span></div>
          <ResponsiveContainer width="100%" height={260}>
            <RadarChart data={radarData}>
              <PolarGrid stroke="rgba(255,255,255,0.08)" />
              <PolarAngleAxis dataKey="metric" tick={{ fill: 'var(--t2)', fontSize: 11 }} />
              <PolarRadiusAxis angle={30} domain={[0, 100]} tick={{ fill: 'var(--t2)', fontSize: 9 }} />
              <Radar name="Score" dataKey="value" stroke={COLORS.accent} fill={COLORS.accent} fillOpacity={0.25} />
            </RadarChart>
          </ResponsiveContainer>
        </div>

        <div className="glass-card chart-side">
          <div className="chart-hdr"><span className="chart-ttl"><MapPin size={14} /> Reachability Check</span></div>
          <p style={{ fontSize: '0.78rem', color: 'var(--t2)', lineHeight: 1.6, marginBottom: '0.9rem' }}>
            Type in an address on your own network (e.g. your gateway) and check if it responds. This sends one request to that address only. Works when this app is loaded over plain HTTP on your local network.
          </p>
          <input
            id="gateway-ip-input" type="text" value={gatewayIp} onChange={(e) => setGatewayIp(e.target.value)} placeholder="e.g. 192.168.1.1"
            style={{ width: '100%', background: 'var(--bg3)', border: '1px solid var(--glass-border)', borderRadius: 10, padding: '0.6rem 0.9rem', color: 'var(--t1)', fontSize: '0.85rem', fontFamily: 'monospace', marginBottom: '0.75rem' }}
          />
          <LiquidButton id="btn-check-gateway" icon={<Signal size={14} />} onClick={checkGateway} disabled={checking} variant="primary" size="sm">
            {checking ? 'Checking…' : 'Check Reachability'}
          </LiquidButton>
          {gatewayResult && (
            <div style={{ marginTop: '1rem', padding: '0.75rem 1rem', borderRadius: 10, background: gatewayResult.reachable ? `${COLORS.low}12` : `${COLORS.critical}12`, border: `1px solid ${gatewayResult.reachable ? COLORS.low : COLORS.critical}30` }}>
              <span style={{ color: gatewayResult.reachable ? COLORS.low : COLORS.critical, fontWeight: 700, fontSize: '0.85rem' }}>
                {gatewayResult.reachable ? `● Responded in ${gatewayResult.ms} ms` : '● No response before timeout'}
              </span>
            </div>
          )}
        </div>
      </div>

      <div className="glass-card">
        <div className="chart-hdr" style={{ marginBottom: '1rem' }}><span className="chart-ttl"><Activity size={14} /> Diagnostics</span></div>
        <div>
          {health.breakdown.map(b => {
            const s = statusOf(b.value);
            return (
              <div key={b.metric} className="dscp-row">
                <code style={{ color: s.color, minWidth: 90, fontSize: '0.82rem' }}>{b.value}%</code>
                <span style={{ fontWeight: 600, minWidth: 100, fontSize: '0.85rem' }}>{b.metric}</span>
                <span style={{ color: 'var(--t2)', fontSize: '0.8rem', flex: 1 }}>{notes[b.metric]}</span>
                <span className="priority-chip" style={{ background: `${s.color}18`, color: s.color, border: `1px solid ${s.color}40` }}>{s.label}</span>
              </div>
            );
          })}
        </div>
      </div>

      <div className="glass-card">
        <div className="chart-hdr" style={{ marginBottom: '1rem' }}><span className="chart-ttl"><Cpu size={14} /> How the Health Score Is Calculated</span></div>
        <div className="algo-boxes">
          {[
            { step: '01', title: 'Latency Probe', desc: 'Several timed same-origin fetches measure real round-trip time from your browser.', color: COLORS.accent2 },
            { step: '02', title: 'Jitter Sampling', desc: 'Variance across those samples estimates how consistent your connection is moment to moment.', color: COLORS.accent },
            { step: '03', title: 'Signal & Throughput', desc: 'Uses your real Windows signal % when the local helper is running, plus your last speed test result.', color: COLORS.medium },
            { step: '04', title: 'Composite Score', desc: 'Weighted blend (Speed 30% · Latency 25% · Jitter 20% · Stability 15% · Consistency 10%) into one 0–100 score.', color: COLORS.low },
          ].map(b => (
            <div key={b.step} className="algo-box" style={{ borderColor: `${b.color}40` }}>
              <div className="algo-step" style={{ color: b.color }}>STEP {b.step}</div>
              <div className="algo-title">{b.title}</div>
              <div className="algo-desc">{b.desc}</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};


// ============================================================
// PAGE 4: SPEED BOOSTER
// ============================================================

const SpeedBooster = ({ runTest, testing, results, tips, backendAvailable, backendChecked }) => {
  const latest = results[results.length - 1];
  const prev = results[results.length - 2];
  const trend = (a, b) => (a == null || b == null ? undefined : a > b ? 'up' : a < b ? 'down' : 'stable');
  const chartData = results.map((r, i) => ({ run: `#${i + 1}`, download: +r.downloadMbps.toFixed(1), upload: r.uploadMbps }));

  return (
    <div className="page-content">
      <div className="page-header-row">
        <SectionTitle icon={<Zap size={20} />} title="Speed Booster" subtitle="Live speed test on your current connection + legal, actionable boost tips" />
        <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'center' }}>
          <span className={`live-dot ${testing ? 'live-dot-active' : 'live-dot-paused'}`}>{testing ? 'TESTING' : 'IDLE'}</span>
          <LiquidButton id="btn-run-speedtest" icon={<Zap size={14} />} onClick={runTest} disabled={testing} variant="primary" size="sm">{testing ? 'Running…' : 'Run Speed Test'}</LiquidButton>
        </div>
      </div>

      <HelperBanner backendAvailable={backendAvailable} backendChecked={backendChecked} />

      <div className="cards-grid-4">
        <StatCard id="speed-download" icon={<ArrowDownRight size={22} />} label="Download (measured)" value={latest ? `${latest.downloadMbps.toFixed(1)} Mbps` : '—'} trend={trend(latest?.downloadMbps, prev?.downloadMbps)} trendUp={trend(latest?.downloadMbps, prev?.downloadMbps) === 'up'} color={COLORS.low} />
        <StatCard id="speed-upload" icon={<ArrowUpRight size={22} />} label={latest?.uploadMeasured ? 'Upload (measured)' : 'Upload (estimated)'} value={latest ? `${latest.uploadMbps} Mbps` : '—'} trend={latest?.uploadMeasured ? 'real' : 'est.'} trendUp={latest?.uploadMeasured} color={COLORS.high} />
        <StatCard id="speed-latency" icon={<Clock size={22} />} label="Latency (measured)" value={latest ? `${Math.round(latest.latency)} ms` : '—'} color={COLORS.accent2} />
        <StatCard id="speed-jitter" icon={<TrendingUp size={22} />} label="Jitter (measured)" value={latest ? `${Math.round(latest.jitter)} ms` : '—'} color={COLORS.accent} />
      </div>

      <div className="chart-row">
        <div className="glass-card chart-main">
          <div className="chart-hdr"><span className="chart-ttl"><TrendingUp size={14} /> Speed Test History</span></div>
          {chartData.length > 0 ? (
            <ResponsiveContainer width="100%" height={240}>
              <LineChart data={chartData} margin={{ left: -10 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.05)" />
                <XAxis dataKey="run" stroke="var(--t2)" tick={{ fontSize: 10 }} />
                <YAxis stroke="var(--t2)" tick={{ fontSize: 10 }} unit=" Mb" />
                <Tooltip contentStyle={{ background: 'var(--bg2)', border: '1px solid var(--border)', borderRadius: '8px', fontSize: '12px' }} />
                <Legend wrapperStyle={{ fontSize: '11px' }} />
                <Line type="monotone" dataKey="download" name="Download (Mbps)" stroke={COLORS.low} strokeWidth={2} dot />
                <Line type="monotone" dataKey="upload" name="Upload (Mbps)" stroke={COLORS.high} strokeWidth={2} strokeDasharray="4 3" dot />
              </LineChart>
            </ResponsiveContainer>
          ) : (
            <div style={{ height: 240, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--t2)', fontSize: '0.85rem' }}>Run a speed test to see history here</div>
          )}
        </div>

        <div className="glass-card chart-side">
          <div className="chart-hdr"><span className="chart-ttl"><Layers size={14} /> Latest vs Previous</span></div>
          <div className="cards-grid-4" style={{ gridTemplateColumns: '1fr 1fr', marginTop: '0.5rem' }}>
            <div className="metric-mini"><div className="metric-mini-value" style={{ color: COLORS.low }}>{latest ? latest.downloadMbps.toFixed(1) : '—'}</div><div className="metric-mini-label">Mbps Down</div></div>
            <div className="metric-mini"><div className="metric-mini-value" style={{ color: COLORS.high }}>{latest ? latest.uploadMbps : '—'}</div><div className="metric-mini-label">Mbps Up</div></div>
            <div className="metric-mini"><div className="metric-mini-value" style={{ color: COLORS.accent2 }}>{latest ? Math.round(latest.latency) : '—'}</div><div className="metric-mini-label">ms Latency</div></div>
            <div className="metric-mini"><div className="metric-mini-value" style={{ color: COLORS.accent }}>{latest ? Math.round(latest.jitter) : '—'}</div><div className="metric-mini-label">ms Jitter</div></div>
          </div>
          <p style={{ fontSize: '0.75rem', color: 'var(--t2)', marginTop: '1rem', lineHeight: 1.6 }}>
            {backendAvailable ? 'Upload is measured for real — random bytes are POSTed to the local helper and timed.' : 'Upload is estimated (no upload endpoint without the local helper) using a typical download/upload asymmetry ratio.'}
          </p>
        </div>
      </div>

      <div className="glass-card">
        <div className="chart-hdr" style={{ marginBottom: '1rem' }}><span className="chart-ttl"><ShieldCheck size={14} /> Legal Boost Recommendations</span></div>
        <div className="node-cards-grid">
          {tips.map(tip => {
            const Icon = ICONS[tip.icon] || Zap;
            const recommended = tip.isTriggered;
            return (
              <div key={tip.id} className="glass-card node-card" style={{ borderColor: recommended ? `${COLORS.accent}50` : undefined }}>
                <div className="node-card-header" style={{ borderBottom: `2px solid ${(recommended ? COLORS.accent : 'var(--t3)')}30` }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                    <div style={{ color: recommended ? COLORS.accent : 'var(--t2)' }}><Icon size={18} /></div>
                    <div style={{ fontWeight: 700, fontSize: '0.85rem' }}>{tip.title}</div>
                  </div>
                  {recommended && <span className="priority-chip" style={{ background: `${COLORS.accent}18`, color: COLORS.accent, border: `1px solid ${COLORS.accent}40` }}>Recommended</span>}
                </div>
                <p style={{ fontSize: '0.8rem', color: 'var(--t2)', lineHeight: 1.6 }}>{tip.desc}</p>
              </div>
            );
          })}
        </div>
      </div>

      <div className="glass-card" style={{ borderColor: 'rgba(52,211,153,0.25)' }}>
        <div className="chart-hdr" style={{ marginBottom: '0.75rem' }}><span className="chart-ttl"><ShieldCheck size={14} /> Legal &amp; Scope Notice</span></div>
        <p style={{ fontSize: '0.82rem', color: 'var(--t2)', lineHeight: 1.7 }}>
          This tool only reads and measures the device it's running on — its own WiFi radio state (via the same `netsh wlan` data Windows' own panel shows) and its own connection's real throughput. Nothing here scans, joins, floods, deauthenticates, or otherwise touches a network or device you don't already control, and the local helper only listens on localhost. Every boost recommendation is standard, publicly documented networking advice you apply yourself in your router's admin panel or OS settings — nothing is changed automatically. That's what keeps this safe to run and to share with anyone, on any network, without needing anyone else's permission.
        </p>
      </div>
    </div>
  );
};


// ============================================================
// PAGE 5: SETTINGS
// ============================================================

const SettingsPage = ({ gatewayIp, setGatewayIp, connectionSupported, backendAvailable, backendChecked, session, onSaveGatewayIp, savingSettings }) => (
  <div className="page-content">
    <div className="page-header-row">
      <SectionTitle icon={<Settings size={20} />} title="Settings" subtitle="Account & local preferences" />
    </div>
    {session && (
      <div className="glass-card">
        <div className="chart-hdr" style={{ marginBottom: '1rem' }}><span className="chart-ttl"><User size={14} /> Account</span></div>
        <div className="dscp-row"><span style={{ flex: 1, fontSize: '0.85rem' }}>Signed in as</span><code style={{ color: 'var(--t1)', fontSize: '0.82rem' }}>{session.user.email}</code></div>
      </div>
    )}
    <div className="glass-card">
      <div className="chart-hdr" style={{ marginBottom: '1rem' }}><span className="chart-ttl"><MapPin size={14} /> Default Gateway Address</span></div>
      <p style={{ fontSize: '0.8rem', color: 'var(--t2)', marginBottom: '0.75rem' }}>Used by the reachability check on the Network Health page{session ? ' — saved to your account' : ''}.</p>
      <div style={{ display: 'flex', gap: '0.6rem', alignItems: 'center' }}>
        <input
          type="text" value={gatewayIp} onChange={(e) => setGatewayIp(e.target.value)}
          style={{ width: 260, background: 'var(--bg3)', border: '1px solid var(--glass-border)', borderRadius: 10, padding: '0.6rem 0.9rem', color: 'var(--t1)', fontSize: '0.85rem', fontFamily: 'monospace' }}
        />
        {session && <LiquidButton id="btn-save-gateway" icon={<Save size={13} />} onClick={onSaveGatewayIp} disabled={savingSettings} variant="ghost" size="sm">{savingSettings ? 'Saving…' : 'Save'}</LiquidButton>}
      </div>
    </div>
    <div className="glass-card">
      <div className="chart-hdr" style={{ marginBottom: '1rem' }}><span className="chart-ttl"><Server size={14} /> Local WiFi Helper</span></div>
      <div className="dscp-row">
        <span style={{ flex: 1, fontSize: '0.85rem' }}>Helper server (real WiFi scan, real signal, real upload test)</span>
        <span className="priority-chip" style={{ background: `${backendAvailable ? COLORS.low : COLORS.critical}18`, color: backendAvailable ? COLORS.low : COLORS.critical, border: `1px solid ${backendAvailable ? COLORS.low : COLORS.critical}40` }}>
          {!backendChecked ? 'Checking…' : backendAvailable ? 'Connected' : 'Not running'}
        </span>
      </div>
      <div className="dscp-row">
        <span style={{ flex: 1, fontSize: '0.85rem' }}>Network Information API (browser)</span>
        <span className="priority-chip" style={{ background: `${connectionSupported ? COLORS.low : COLORS.critical}18`, color: connectionSupported ? COLORS.low : COLORS.critical, border: `1px solid ${connectionSupported ? COLORS.low : COLORS.critical}40` }}>
          {connectionSupported ? 'Supported' : 'Not supported in this browser'}
        </span>
      </div>
      {!backendAvailable && (
        <p style={{ fontSize: '0.78rem', color: 'var(--t2)', marginTop: '0.9rem', lineHeight: 1.6 }}>
          Start it with <code style={{ color: COLORS.accent2 }}>npm run server</code> in the <code>web</code> folder (a second terminal, alongside <code>npm run dev</code>). Windows only — reads <code>netsh wlan</code>, listens on localhost only.
        </p>
      )}
    </div>
  </div>
);


// ============================================================
// SIDEBAR
// ============================================================

const NAV_ITEMS = [
  { id: 'overview', label: 'Live Overview',  icon: <Activity size={17} /> },
  { id: 'scanner',  label: 'WiFi Scanner',   icon: <Wifi size={17} /> },
  { id: 'health',   label: 'Network Health', icon: <Shield size={17} /> },
  { id: 'boost',    label: 'Speed Booster',  icon: <Zap size={17} /> },
];

const Sidebar = ({ active, setActive, backendAvailable, backendChecked }) => (
  <aside className="sidebar">
    <div className="brand">
      <div className="brand-icon"><Wifi size={20} color="white" /></div>
      <div>
        <div className="brand-name">SmartNet <span style={{ color: 'var(--accent)' }}>AI</span></div>
        <div className="brand-sub">WiFi Intelligence</div>
      </div>
    </div>

    <nav className="nav">
      {NAV_ITEMS.map(item => (
        <button key={item.id} id={`nav-${item.id}`} className={`nav-btn ${active === item.id ? 'nav-btn-active' : ''}`} onClick={() => setActive(item.id)}>
          <span className="nav-icon">{item.icon}</span>
          <span>{item.label}</span>
          {active === item.id && <ChevronRight size={14} style={{ marginLeft: 'auto', opacity: 0.6 }} />}
        </button>
      ))}
    </nav>

    <div className="sidebar-footer">
      <div className="model-badge">
        <Server size={12} style={{ color: COLORS.accent }} />
        <span>WiFi Helper</span>
        <span className="model-acc" style={{ color: backendAvailable ? COLORS.low : COLORS.critical }}>{!backendChecked ? '…' : backendAvailable ? 'Live' : 'Offline'}</span>
      </div>
      <button id="nav-settings" className={`nav-btn ${active === 'settings' ? 'nav-btn-active' : ''}`} onClick={() => setActive('settings')}>
        <span className="nav-icon"><Settings size={17} /></span>
        <span>Settings</span>
      </button>
    </div>
  </aside>
);


// ============================================================
// HEADER
// ============================================================

const Header = ({ active, session, onSignOut }) => {
  const titles = { overview: 'Live Overview', scanner: 'WiFi Scanner', health: 'Network Health', boost: 'Speed Booster', settings: 'Settings' };
  return (
    <header className="topbar">
      <div style={{ display: 'flex', flexDirection: 'column' }}>
        <span style={{ fontSize: '0.72rem', color: 'var(--t2)', textTransform: 'uppercase', letterSpacing: '0.1em' }}>SmartNet AI</span>
        <span style={{ fontWeight: 700, fontSize: '1rem' }}>{titles[active]}</span>
      </div>
      <div className="topbar-search">
        <input id="search-bar" type="text" placeholder="Search networks, channels, diagnostics…" />
      </div>
      <div className="topbar-actions">
        <button id="btn-notifications" className="icon-btn" aria-label="Notifications"><Bell size={18} /><span className="notif-dot" /></button>
        {session && <span style={{ fontSize: '0.78rem', color: 'var(--t2)' }}>{session.user.email}</span>}
        {session && (
          <button id="btn-sign-out" className="icon-btn" aria-label="Sign out" title="Sign out" onClick={onSignOut}>
            <LogOut size={18} />
          </button>
        )}
        <div className="user-avatar"><User size={18} /></div>
      </div>
    </header>
  );
};


// ============================================================
// ROOT APP
// ============================================================

export default function App() {
  const [active, setActive] = useState('overview');
  const [isLive, setIsLive] = useState(true);
  const connectionSupported = useMemo(() => !!getConnectionAPI(), []);

  // ---- Account (Supabase auth) ----
  const [session, setSession] = useState(null);
  const [authReady, setAuthReady] = useState(false);
  useEffect(() => {
    if (!supabaseConfigured) { setAuthReady(true); return; }
    supabase.auth.getSession().then(({ data }) => { setSession(data.session); setAuthReady(true); });
    const { data: listener } = supabase.auth.onAuthStateChange((_event, s) => setSession(s));
    return () => listener.subscription.unsubscribe();
  }, []);
  const signOut = useCallback(() => { if (supabaseConfigured) supabase.auth.signOut(); }, []);

  // ---- Local WiFi helper detection ----
  const [backendAvailable, setBackendAvailable] = useState(false);
  const [backendChecked, setBackendChecked] = useState(false);
  useEffect(() => {
    let cancelled = false;
    const check = async () => {
      try {
        const res = await fetch('/api/health', { cache: 'no-store' });
        if (!cancelled) { setBackendAvailable(res.ok); setBackendChecked(true); }
      } catch {
        if (!cancelled) { setBackendAvailable(false); setBackendChecked(true); }
      }
    };
    check();
    const id = setInterval(check, 8000);
    return () => { cancelled = true; clearInterval(id); };
  }, []);

  // ---- Live measurement engine (latency/jitter — always real) ----
  const [snapshot, setSnapshot] = useState(null);
  const [history, setHistory] = useState([]);
  const [probeLog, setProbeLog] = useState([]);

  const sample = useCallback(async () => {
    const api = getConnectionAPI();
    const { avg: latency, jitter } = await measureLatency(5);
    const point = { id: Date.now(), time: nowLabel(), latency, jitter, downlink: api?.downlink ?? null, effectiveType: api?.effectiveType ?? null };
    point.status = latency < 200 ? 'ok' : 'slow';
    setSnapshot(point);
    setHistory(h => [...h.slice(-19), { time: point.time, latency: Math.round(latency), jitter: Math.round(jitter) }]);
    setProbeLog(l => [point, ...l].slice(0, 8));
  }, []);

  useEffect(() => { sample(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!isLive) return;
    const id = setInterval(sample, 6000);
    return () => clearInterval(id);
  }, [isLive, sample]);

  // ---- Real WiFi connection + scan, via the local helper ----
  const [realCurrent, setRealCurrent] = useState(null);
  const [realNetworks, setRealNetworks] = useState(null);
  const [scanning, setScanning] = useState(false);

  const fetchCurrent = useCallback(async () => {
    if (!backendAvailable) return;
    try { const res = await fetch('/api/wifi/current'); setRealCurrent(await res.json()); } catch { /* helper dropped mid-session */ }
  }, [backendAvailable]);

  const fetchScan = useCallback(async () => {
    if (!backendAvailable) return;
    setScanning(true);
    try { const res = await fetch('/api/wifi/scan'); const data = await res.json(); setRealNetworks(data.networks || []); }
    catch { /* helper dropped mid-session */ }
    finally { setScanning(false); }
  }, [backendAvailable]);

  useEffect(() => { if (backendAvailable) { fetchCurrent(); fetchScan(); } }, [backendAvailable]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!backendAvailable || !isLive) return;
    const id = setInterval(fetchCurrent, 8000);
    return () => clearInterval(id);
  }, [backendAvailable, isLive, fetchCurrent]);

  // ---- Speed test (download always real; upload real when helper is up) ----
  const [testing, setTesting] = useState(false);
  const [results, setResults] = useState([]);

  // Load this account's saved speed-test history once signed in.
  useEffect(() => {
    if (!supabaseConfigured || !session) return;
    (async () => {
      const { data, error } = await supabase
        .from('speed_tests').select('*')
        .eq('user_id', session.user.id)
        .order('created_at', { ascending: true })
        .limit(10);
      if (!error && data) {
        setResults(data.map(row => ({
          id: row.id, latency: row.latency_ms, jitter: row.jitter_ms,
          downloadMbps: row.download_mbps, uploadMbps: row.upload_mbps, uploadMeasured: row.upload_measured,
        })));
      }
    })();
  }, [session]);

  const runTest = useCallback(async () => {
    setTesting(true);
    try {
      const [{ avg: latency, jitter }, dl] = await Promise.all([measureLatency(4), runDownloadTest()]);
      let uploadMbps = estimateUploadMbps(dl.mbps);
      let uploadMeasured = false;
      if (backendAvailable) {
        try { const ul = await runUploadTest(); uploadMbps = +ul.mbps.toFixed(1); uploadMeasured = true; } catch { /* fall back to estimate below */ }
      }
      setResults(r => [...r.slice(-9), { id: Date.now(), latency, jitter, downloadMbps: dl.mbps, uploadMbps, uploadMeasured }]);
      if (supabaseConfigured && session) {
        const { error } = await supabase.from('speed_tests').insert({
          user_id: session.user.id, download_mbps: dl.mbps, upload_mbps: uploadMbps,
          upload_measured: uploadMeasured, latency_ms: latency, jitter_ms: jitter,
        });
        if (error) console.warn('Could not save speed test to your account:', error.message);
      }
    } catch (e) { /* offline / fetch failure — no result added */ }
    finally { setTesting(false); }
  }, [backendAvailable, session]);

  const latestSpeed = results[results.length - 1];
  const health = useMemo(() => computeHealthScore({
    latency: snapshot?.latency ?? 80,
    jitter: snapshot?.jitter ?? 10,
    measuredMbps: latestSpeed?.downloadMbps,
    downlinkApi: snapshot?.downlink,
    realSignal: backendAvailable && realCurrent?.connected ? realCurrent.signalPercent : null,
  }), [snapshot, latestSpeed, backendAvailable, realCurrent]);

  // ---- Nearby networks: real (from helper) or modeled fallback ----
  const [seed, setSeed] = useState(() => Date.now());
  const usingReal = backendAvailable && Array.isArray(realNetworks);
  const networks = useMemo(() => {
    if (usingReal) {
      return realNetworks.map((n, i) => ({
        id: `real-${i}`,
        ssid: n.ssid,
        band: bandFromChannel(n.channel),
        channel: n.channel ?? '—',
        signal: n.signalPercent ?? 0,
        security: n.security || 'Unknown',
        radioType: n.radioType,
        isYours: realCurrent?.connected && n.ssid === realCurrent.ssid,
        real: true,
      })).sort((a, b) => b.signal - a.signal);
    }
    const yourSignal = health.breakdown.find(b => b.metric === 'Signal')?.value ?? 70;
    return generateEnvironment(seed, yourSignal);
  }, [usingReal, realNetworks, realCurrent, seed]); // eslint-disable-line react-hooks/exhaustive-deps

  const rescan = () => { if (usingReal) fetchScan(); else setSeed(Date.now()); };

  // ---- Gateway reachability (+ saved per account) ----
  const [gatewayIp, setGatewayIp] = useState('192.168.1.1');
  const [gatewayResult, setGatewayResult] = useState(null);
  const [checkingGateway, setCheckingGateway] = useState(false);
  const [savingSettings, setSavingSettings] = useState(false);
  const checkGateway = useCallback(async () => {
    setCheckingGateway(true);
    setGatewayResult(null);
    setGatewayResult(await pingHost(gatewayIp));
    setCheckingGateway(false);
  }, [gatewayIp]);

  useEffect(() => {
    if (!supabaseConfigured || !session) return;
    (async () => {
      const { data } = await supabase.from('user_settings').select('gateway_ip').eq('user_id', session.user.id).maybeSingle();
      if (data?.gateway_ip) setGatewayIp(data.gateway_ip);
    })();
  }, [session]);

  const saveGatewayIp = useCallback(async () => {
    if (!supabaseConfigured || !session) return;
    setSavingSettings(true);
    const { error } = await supabase.from('user_settings').upsert({ user_id: session.user.id, gateway_ip: gatewayIp, updated_at: new Date().toISOString() });
    if (error) console.warn('Could not save settings to your account:', error.message);
    setSavingSettings(false);
  }, [session, gatewayIp]);

  // ---- Boost tips, evaluated against current live metrics ----
  const tips = useMemo(() => {
    const yours = networks.find(n => n.isYours);
    const congestedChannel = yours ? networks.filter(n => !n.isYours && n.band === yours.band && n.channel === yours.channel).length >= 2 : false;
    const metrics = { latency: snapshot?.latency ?? 0, jitter: snapshot?.jitter ?? 0, effectiveType: snapshot?.effectiveType, measuredMbps: latestSpeed?.downloadMbps, congestedChannel };
    return BOOST_TIPS.map(t => ({ ...t, isTriggered: t.trigger(metrics) }));
  }, [networks, snapshot, latestSpeed]);

  const pages = {
    overview: <LiveOverview snapshot={snapshot} history={history} probeLog={probeLog} isLive={isLive} setIsLive={setIsLive} connectionSupported={connectionSupported} health={health} realCurrent={realCurrent} backendAvailable={backendAvailable} backendChecked={backendChecked} />,
    scanner:  <WifiScanner networks={networks} onRescan={rescan} scanning={scanning} backendAvailable={backendAvailable} backendChecked={backendChecked} usingReal={usingReal} />,
    health:   <NetworkHealth health={health} snapshot={snapshot} gatewayIp={gatewayIp} setGatewayIp={setGatewayIp} gatewayResult={gatewayResult} checkGateway={checkGateway} checking={checkingGateway} realCurrent={realCurrent} backendAvailable={backendAvailable} />,
    boost:    <SpeedBooster runTest={runTest} testing={testing} results={results} tips={tips} backendAvailable={backendAvailable} backendChecked={backendChecked} />,
    settings: <SettingsPage gatewayIp={gatewayIp} setGatewayIp={setGatewayIp} connectionSupported={connectionSupported} backendAvailable={backendAvailable} backendChecked={backendChecked} session={session} onSaveGatewayIp={saveGatewayIp} savingSettings={savingSettings} />,
  };

  // No Supabase project wired up yet — show setup instructions instead of a broken login screen.
  if (!supabaseConfigured) return <SupabaseSetupNotice />;
  // Waiting on Supabase to report whether a session already exists (near-instant, but avoids an auth-screen flash).
  if (!authReady) {
    return (
      <div className="root" style={{ alignItems: 'center', justifyContent: 'center' }}>
        <span style={{ color: 'var(--t2)', fontSize: '0.85rem' }}>Loading…</span>
      </div>
    );
  }
  // Signed out — show the login/signup screen instead of the dashboard.
  if (!session) return <AuthScreen />;

  return (
    <div className="root">
      <Sidebar active={active} setActive={setActive} backendAvailable={backendAvailable} backendChecked={backendChecked} />
      <div className="main-col">
        <Header active={active} session={session} onSignOut={signOut} />
        <main className="scroll-area">
          <div className="orb orb-1" />
          <div className="orb orb-2" />
          <AnimatePresence mode="wait">
            <motion.div key={active} initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -12 }} transition={{ duration: 0.25 }} style={{ position: 'relative', zIndex: 1 }}>
              {pages[active]}
            </motion.div>
          </AnimatePresence>
        </main>
      </div>
    </div>
  );
}
