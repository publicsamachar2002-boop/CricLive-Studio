import express from 'express';
import http from 'http';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { spawn, type ChildProcessWithoutNullStreams } from 'child_process';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { WebSocketServer, WebSocket } from 'ws';
import { GoogleGenAI } from '@google/genai';
import { parseFacebookUrl, parseYouTubeUrl } from './src/shared/youtube.ts';
import type {
  AuthUser,
  BallEvent,
  BroadcastGraphicEvent,
  ExtraType,
  HighlightCategory,
  HighlightClip,
  Match,
  MatchFormat,
  Player,
  PlayerRole,
  StreamOverlaySettings,
  StreamSession,
  Team,
  WicketType,
} from './src/shared/types.ts';
import {
  computeCareerStats,
  computeInningsSummary,
  computeResultText,
  detectGraphicForBall,
  getPlayerName,
} from './src/shared/scoringEngine.ts';
import { createSeedDatabase, DEFAULT_THUMBNAILS, type DatabaseState } from './src/shared/seedData.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

// Shared server-side Gemini clients (API key injected via GEMINI_API_KEY env var)
const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

// Audio TTS requires apiVersion: "v1beta"
const audioAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});
const DATA_DIR = path.resolve(__dirname, 'data');
const DB_FILE = path.resolve(DATA_DIR, 'criclive-store.json');
const USERS_FILE = path.resolve(DATA_DIR, 'b24-users.json');

// Security boundary check for persisted database files
if (!DB_FILE.startsWith(DATA_DIR + path.sep) || !USERS_FILE.startsWith(DATA_DIR + path.sep)) {
  throw new Error('Invalid database path');
}

// ---------------------------------------------------------------------------
// Persistent JSON Database (Atomic writes; swap with SQLite/Postgres/Firebase
// if scaling to multi-tenant cloud deployments.)
// ---------------------------------------------------------------------------
let db: DatabaseState;

function loadDatabase(): DatabaseState {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (fs.existsSync(DB_FILE)) {
      const raw = fs.readFileSync(DB_FILE, 'utf8');
      const parsed = JSON.parse(raw) as DatabaseState;
      if (parsed && Array.isArray(parsed.teams) && Array.isArray(parsed.matches)) {
        return {
          teams: parsed.teams,
          matches: parsed.matches,
          highlights: Array.isArray(parsed.highlights) ? parsed.highlights : [],
          streamSessions: parsed.streamSessions ?? {},
        };
      }
    }
  } catch (err) {
    console.warn('Database read warning, initializing fresh store:', (err as Error).message);
  }
  const seeded = createSeedDatabase();
  saveDatabase(seeded);
  return seeded;
}

function saveDatabase(state: DatabaseState = db): void {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const tmp = path.resolve(DATA_DIR, `criclive-${crypto.randomBytes(4).toString('hex')}.tmp`);
    fs.writeFileSync(tmp, JSON.stringify(state, null, 2), 'utf8');
    fs.renameSync(tmp, DB_FILE);
  } catch (err) {
    console.error('Failed to persist database:', (err as Error).message);
  }
}

db = loadDatabase();

// ---------------------------------------------------------------------------
// Secure User Accounts (scrypt + per-user random salt, opaque Bearer tokens)
// ---------------------------------------------------------------------------
interface StoredServerUser extends AuthUser {
  salt: string;
  passwordHash: string;
}

const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const sessions = new Map<string, { userId: string; expiresAt: number }>();

function loadUsers(): StoredServerUser[] {
  try {
    if (fs.existsSync(USERS_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(USERS_FILE, 'utf8'));
      if (Array.isArray(parsed)) return parsed as StoredServerUser[];
    }
  } catch (err) {
    console.warn('Users store read warning:', (err as Error).message);
  }
  return [];
}

function saveUsers(users: StoredServerUser[]): void {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const tmp = path.resolve(DATA_DIR, `b24-users-${crypto.randomBytes(4).toString('hex')}.tmp`);
    fs.writeFileSync(tmp, JSON.stringify(users, null, 2), 'utf8');
    fs.renameSync(tmp, USERS_FILE);
  } catch (err) {
    console.error('Failed to persist users:', (err as Error).message);
  }
}

let serverUsers: StoredServerUser[] = loadUsers();

function hashPasswordScrypt(password: string, saltHex: string): string {
  return crypto.scryptSync(password, saltHex, 64).toString('hex');
}

function verifyPasswordScrypt(password: string, saltHex: string, storedHex: string): boolean {
  const derived = crypto.scryptSync(password, saltHex, 64);
  const stored = Buffer.from(storedHex, 'hex');
  if (derived.length !== stored.length) return false;
  return crypto.timingSafeEqual(derived, stored);
}

function toPublicUser(u: StoredServerUser): AuthUser {
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    clubName: u.clubName,
    createdAt: u.createdAt,
  };
}

function issueSessionToken(userId: string): string {
  const token = crypto.randomBytes(32).toString('hex');
  sessions.set(token, { userId, expiresAt: Date.now() + SESSION_TTL_MS });
  return token;
}

function readBearerToken(req: express.Request): string | null {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  return token.length >= 32 ? token : null;
}

function getAuthenticatedUser(req: express.Request): { token: string; user: StoredServerUser } | null {
  const token = readBearerToken(req);
  if (!token) return null;
  const sess = sessions.get(token);
  if (!sess) return null;
  if (sess.expiresAt < Date.now()) {
    sessions.delete(token);
    return null;
  }
  const user = serverUsers.find((u) => u.id === sess.userId);
  if (!user) {
    sessions.delete(token);
    return null;
  }
  return { token, user };
}

// In-memory only map of active RTMP ingest config (NEVER write stream keys to disk
// or broadcast them to viewers). In production, pass the target RTMP URL + key to an
// isolated FFmpeg child process or media relay (MediaMTX / LiveKit Egress / AWS IVS).
const activeRtmpRelays = new Map<string, { platform: string; hasKey: boolean; connectedAt: string }>();

function teamsMap(): Record<string, Team> {
  return Object.fromEntries(db.teams.map((t) => [t.id, t]));
}

function sanitizeText(input: unknown, maxLen = 80): string {
  if (typeof input !== 'string') return '';
  return input.trim().slice(0, maxLen);
}

function sanitizeColor(input: unknown, fallback = '#16A34A'): string {
  if (typeof input !== 'string') return fallback;
  return /^#[0-9A-Fa-f]{6}$/.test(input.trim()) ? input.trim() : fallback;
}

function safeId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}`;
}

function ensureStreamSession(matchId: string): StreamSession {
  if (!db.streamSessions[matchId]) {
    db.streamSessions[matchId] = {
      matchId,
      isLive: false,
      platform: 'link',
      destinationLabel: 'Live Score Link',
      rtmpConfigured: Boolean(process.env.RTMP_INGEST_URL && process.env.RTMP_STREAM_KEY),
      viewerCount: getRoomViewerCount(matchId),
      overlay: {
        showScorebug: true,
        showTicker: true,
        showPartnershipBar: true,
        showRunRateBadge: true,
        lowerThirdTheme: 'obsidian',
      },
    };
  }
  return db.streamSessions[matchId];
}

// ---------------------------------------------------------------------------
// Express App & WebSocket Server (Port 3000)
// ---------------------------------------------------------------------------
const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '2mb' }));

// Basic security headers safe for AI Studio iframe previews
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

const server = http.createServer(app);
const wss = new WebSocketServer({ noServer: true });
const rtmpWss = new WebSocketServer({ noServer: true });

const ALLOWED_RTMP_HOSTS = new Set<string>([
  'a.rtmp.youtube.com',
  'b.rtmp.youtube.com',
  'x.rtmp.youtube.com',
  'a.rtmps.youtube.com',
  'b.rtmps.youtube.com',
  'x.rtmps.youtube.com',
  'live-api-s.facebook.com',
  'live-api.facebook.com',
  'rtmp-api.facebook.com',
  ...(process.env.ALLOWED_RTMP_HOSTS
    ? process.env.ALLOWED_RTMP_HOSTS.split(',').map((h) => h.trim().toLowerCase()).filter(Boolean)
    : []),
]);

function buildValidatedRtmpTarget(rtmpUrlRaw: unknown, streamKeyRaw: unknown): string | null {
  if (typeof rtmpUrlRaw !== 'string' || typeof streamKeyRaw !== 'string') return null;
  const key = streamKeyRaw.trim();
  // YouTube keys are alphanumeric/dash/underscore; Facebook Live keys often include query params (?s_bl=...&a=...)
  if (!/^[A-Za-z0-9._-]{4,120}(\?[A-Za-z0-9._=&-]{1,360})?$/.test(key)) return null;
  let cleanedUrl = rtmpUrlRaw.trim();
  if (!cleanedUrl) cleanedUrl = 'rtmps://a.rtmp.youtube.com/live2';
  let parsed: URL;
  try {
    parsed = new URL(cleanedUrl);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'rtmp:' && parsed.protocol !== 'rtmps:') return null;
  const host = parsed.hostname.toLowerCase();
  if (!ALLOWED_RTMP_HOSTS.has(host)) return null;
  const basePath = parsed.pathname.replace(/\/+$/, '');
  const portPart = parsed.port ? `:${parsed.port}` : '';
  const queryPart = !key.includes('?') && parsed.searchParams.get('backup') === '1' ? '?backup=1' : '';
  return `${parsed.protocol}//${host}${portPart}${basePath}/${key}${queryPart}`;
}

server.on('upgrade', (request, socket, head) => {
  const pathname = (request.url ?? '').split('?')[0];
  if (pathname === '/ws') {
    wss.handleUpgrade(request, socket, head, (ws) => {
      wss.emit('connection', ws, request);
    });
  } else if (pathname === '/ws/rtmp') {
    rtmpWss.handleUpgrade(request, socket, head, (ws) => {
      rtmpWss.emit('connection', ws, request);
    });
  } else {
    socket.destroy();
  }
});

// Binary WebSocket -> FFmpeg -> YouTube/Facebook RTMP relay (stream key stays in memory only)
rtmpWss.on('connection', (ws) => {
  let ffmpegProc: ChildProcessWithoutNullStreams | null = null;
  let activeMatchId: string | null = null;
  let started = false;

  const stopRelay = (nextStatus: 'idle' | 'error' = 'idle', errorMsg?: string) => {
    if (ffmpegProc) {
      try {
        ffmpegProc.stdin.end();
      } catch {
        // ignore broken pipe
      }
      try {
        ffmpegProc.kill('SIGTERM');
      } catch {
        // ignore already exited
      }
      ffmpegProc = null;
    }
    started = false;
    if (activeMatchId) {
      const session = ensureStreamSession(activeMatchId);
      session.rtmpStatus = nextStatus;
      session.rtmpError = errorMsg;
      if (nextStatus !== 'idle') {
        activeRtmpRelays.delete(activeMatchId);
      }
      broadcastToRoom(activeMatchId, 'stream:status', session);
    }
  };

  ws.on('message', (data, isBinary) => {
    if (!isBinary) {
      try {
        const msg = JSON.parse(String(data)) as {
          type?: string;
          matchId?: string;
          rtmpUrl?: string;
          streamKey?: string;
          hasAudio?: boolean;
        };
        if (msg.type === 'start') {
          if (started) return;
          const matchId = sanitizeText(msg.matchId, 80);
          if (!matchId || !db.matches.some((m) => m.id === matchId)) {
            ws.send(JSON.stringify({ type: 'error', message: 'Valid match is required.' }));
            return;
          }
          const target = buildValidatedRtmpTarget(msg.rtmpUrl, msg.streamKey);
          if (!target) {
            ws.send(
              JSON.stringify({
                type: 'error',
                message:
                  'Invalid RTMP server or stream key. For YouTube use rtmps://a.rtmp.youtube.com/live2 — for Facebook use rtmps://live-api-s.facebook.com:443/rtmp/ with your exact Stream Key.',
              })
            );
            return;
          }
          const isFacebookTarget = target.includes('facebook.com');
          const targetPlatformLabel = isFacebookTarget ? 'Facebook Live' : target.includes('youtube.com') ? 'YouTube Live' : 'RTMP Live';
          activeMatchId = matchId;
          const session = ensureStreamSession(matchId);
          session.rtmpStatus = 'connecting';
          session.rtmpError = undefined;
          session.rtmpConfigured = true;
          broadcastToRoom(matchId, 'stream:status', session);
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'connecting', message: `Connecting to ${targetPlatformLabel} ingest server...` }));
          }

          const hasAudio = Boolean(msg.hasAudio);
          const ffmpegArgs = [
            '-loglevel', 'info',
            '-fflags', '+genpts+nobuffer',
            '-analyzeduration', '1000000',
            '-probesize', '1000000',
            '-i', 'pipe:0',
            ...(hasAudio
              ? []
              : [
                  '-f', 'lavfi',
                  '-i', 'anullsrc=channel_layout=stereo:sample_rate=44100',
                  '-map', '0:v:0',
                  '-map', '1:a:0',
                ]),
            '-c:v', 'libx264',
            '-preset', 'veryfast',
            '-tune', 'zerolatency',
            '-r', '30',
            '-g', '60',
            '-keyint_min', '60',
            '-sc_threshold', '0',
            '-b:v', '2500k',
            '-maxrate', '2500k',
            '-bufsize', '5000k',
            '-pix_fmt', 'yuv420p',
            '-c:a', 'aac',
            '-b:a', '128k',
            '-ar', '44100',
            '-ac', '2',
            '-flvflags', 'no_duration_filesize',
            '-f', 'flv',
            target,
          ];

          // Spawn FFmpeg directly without shell interpolation
          const proc = spawn('ffmpeg', ffmpegArgs, { shell: false });

          ffmpegProc = proc;
          started = true;

          let announcedLive = false;
          let stderrTail = '';
          const rawKey = typeof msg.streamKey === 'string' ? msg.streamKey.trim() : '';

          const markLiveIfConnected = () => {
            if (announcedLive || ffmpegProc !== proc) return;
            announcedLive = true;
            session.isLive = true;
            session.rtmpStatus = 'live';
            session.startedAt = new Date().toISOString();
            activeRtmpRelays.set(matchId, {
              platform: session.platform,
              hasKey: true,
              connectedAt: session.startedAt,
            });
            broadcastToRoom(matchId, 'stream:status', session);
            if (ws.readyState === WebSocket.OPEN) {
              ws.send(JSON.stringify({ type: 'status', status: 'live', message: `Connected! Streaming LIVE to ${targetPlatformLabel}.` }));
            }
          };

          const baseKey = rawKey.split('?')[0] ?? '';

          proc.stderr.on('data', (chunk: Buffer) => {
            const text = chunk.toString('utf8');
            let redacted = rawKey ? text.split(rawKey).join('***') : text;
            if (baseKey && baseKey.length >= 4 && baseKey !== rawKey) {
              redacted = redacted.split(baseKey).join('***');
            }
            const clean = redacted.replace(/\/(live2|rtmp)\/[^\s'"]+/g, '/$1/***');
            stderrTail = (stderrTail + clean).slice(-360);
            if (clean.includes('Output #0') || clean.includes('frame=')) {
              markLiveIfConnected();
            }
          });

          proc.on('error', () => {
            stopRelay('error', 'FFmpeg unavailable on server.');
            if (ws.readyState === WebSocket.OPEN) {
              ws.send(JSON.stringify({ type: 'error', message: 'FFmpeg is not available on this server.' }));
            }
          });

          proc.on('close', (code) => {
            if (ffmpegProc === proc) {
              ffmpegProc = null;
              started = false;
              const failed = code !== 0 && code !== null;
              const keySource = isFacebookTarget
                ? 'Facebook Live Producer → Use Stream Key'
                : 'YouTube Studio → Go Live → Stream Key';
              let friendlyError = `${targetPlatformLabel} closed the connection. Verify your Stream Key in ${keySource}.`;
              if (/connection refused|timed out|network|unreachable|reset by peer/i.test(stderrTail)) {
                friendlyError = `Could not reach ${targetPlatformLabel} RTMP server from this host network. Check internet/firewall or use a dedicated RTMP relay server.`;
              } else if (/invalid|rejected|403|401|bad/i.test(stderrTail)) {
                friendlyError = `${targetPlatformLabel} rejected the Stream Key. Copy a fresh Stream Key from ${keySource}.`;
              }
              if (activeMatchId) {
                activeRtmpRelays.delete(activeMatchId);
                const s = ensureStreamSession(activeMatchId);
                s.rtmpStatus = failed ? 'error' : 'idle';
                s.rtmpError = failed ? friendlyError : undefined;
                if (failed) {
                  s.isLive = false;
                  s.startedAt = undefined;
                }
                broadcastToRoom(activeMatchId, 'stream:status', s);
              }
              if (ws.readyState === WebSocket.OPEN) {
                ws.send(
                  JSON.stringify({
                    type: failed ? 'error' : 'stopped',
                    message: failed ? friendlyError : 'Stream stopped.',
                  })
                );
              }
            }
          });
        } else if (msg.type === 'stop') {
          stopRelay('idle');
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'stopped', message: 'Stream stopped.' }));
          }
        }
      } catch {
        // Ignore malformed control frames
      }
      return;
    }

    if (ffmpegProc && ffmpegProc.stdin.writable) {
      try {
        ffmpegProc.stdin.write(data as Buffer);
      } catch {
        stopRelay('error', 'Video pipe interrupted.');
      }
    }
  });

  ws.on('close', () => stopRelay('idle'));
  ws.on('error', () => stopRelay('error', 'Relay socket error.'));
});

interface WsClientMeta {
  matchId: string;
  role: 'studio' | 'viewer';
}

const clientMeta = new WeakMap<WebSocket, WsClientMeta>();
const rooms = new Map<string, Set<WebSocket>>();

function getRoomViewerCount(matchId: string): number {
  const room = rooms.get(matchId);
  if (!room) return 0;
  let count = 0;
  for (const ws of room) {
    if (ws.readyState === WebSocket.OPEN) count += 1;
  }
  return count;
}

function broadcastToRoom(matchId: string, event: string, payload: unknown): void {
  const room = rooms.get(matchId);
  if (!room) return;
  const message = JSON.stringify({ event, payload, matchId, timestamp: Date.now() });
  for (const ws of room) {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(message);
    }
  }
}

function broadcastViewerCount(matchId: string): void {
  const count = getRoomViewerCount(matchId);
  const session = ensureStreamSession(matchId);
  session.viewerCount = count;
  broadcastToRoom(matchId, 'viewer:count', { matchId, viewerCount: count });
}

function removeFromRooms(ws: WebSocket): void {
  const meta = clientMeta.get(ws);
  if (!meta) return;
  const room = rooms.get(meta.matchId);
  if (room) {
    room.delete(ws);
    if (room.size === 0) rooms.delete(meta.matchId);
  }
  broadcastViewerCount(meta.matchId);
}

wss.on('connection', (ws) => {
  ws.on('message', (raw) => {
    try {
      const msg = JSON.parse(String(raw)) as {
        type?: string;
        matchId?: string;
        role?: 'studio' | 'viewer';
        graphic?: BroadcastGraphicEvent;
      };
      if (msg.type === 'join' && typeof msg.matchId === 'string') {
        removeFromRooms(ws);
        const matchId = sanitizeText(msg.matchId, 80);
        const role = msg.role === 'studio' ? 'studio' : 'viewer';
        clientMeta.set(ws, { matchId, role });
        if (!rooms.has(matchId)) rooms.set(matchId, new Set());
        rooms.get(matchId)!.add(ws);

        const match = db.matches.find((m) => m.id === matchId);
        if (match) {
          ws.send(
            JSON.stringify({
              event: 'match:init',
              matchId,
              payload: {
                match,
                teams: db.teams,
                highlights: db.highlights.filter((h) => h.matchId === matchId),
                streamSession: {
                  ...ensureStreamSession(matchId),
                  viewerCount: getRoomViewerCount(matchId),
                },
              },
            })
          );
        }
        broadcastViewerCount(matchId);
      } else if (msg.type === 'graphic' && msg.graphic) {
        const meta = clientMeta.get(ws);
        if (meta && meta.role === 'studio') {
          broadcastToRoom(meta.matchId, 'match:graphic', msg.graphic);
        }
      }
    } catch {
      // Ignore malformed socket frames safely
    }
  });

  ws.on('close', () => removeFromRooms(ws));
  ws.on('error', () => removeFromRooms(ws));
});

// ---------------------------------------------------------------------------
// REST API Routes
// ---------------------------------------------------------------------------

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', matches: db.matches.length, teams: db.teams.length });
});

app.get('/api/bootstrap', (_req, res) => {
  const sessions: Record<string, StreamSession> = {};
  for (const m of db.matches) {
    sessions[m.id] = {
      ...ensureStreamSession(m.id),
      viewerCount: getRoomViewerCount(m.id),
    };
  }
  res.json({
    teams: db.teams,
    matches: db.matches,
    highlights: db.highlights,
    streamSessions: sessions,
  });
});

// ---- Teams ----
app.post('/api/teams', (req, res) => {
  const name = sanitizeText(req.body?.name, 50);
  if (!name) {
    res.status(400).json({ error: 'Team name is required.' });
    return;
  }
  const rawShort = sanitizeText(req.body?.shortName, 4).toUpperCase();
  const shortName = rawShort || name.slice(0, 3).toUpperCase();
  const accentColor = sanitizeColor(req.body?.accentColor, '#16A34A');
  const city = sanitizeText(req.body?.city, 40);
  const flag = sanitizeText(req.body?.flag, 8).toUpperCase();
  const allowedRoles: PlayerRole[] = ['Batter', 'Bowler', 'All-Rounder', 'Wicketkeeper'];

  const rawPlayers = Array.isArray(req.body?.players) ? req.body.players : [];
  const players: Player[] = rawPlayers.slice(0, 20).map((p: Record<string, unknown>, idx: number) => ({
    id: safeId('p'),
    name: sanitizeText(p?.name, 40) || `Player ${idx + 1}`,
    role: allowedRoles.includes(p?.role as PlayerRole) ? (p.role as PlayerRole) : 'All-Rounder',
    jerseyNumber: Number.isFinite(Number(p?.jerseyNumber)) ? Number(p.jerseyNumber) : idx + 1,
    battingStyle: sanitizeText(p?.battingStyle, 12) || undefined,
    bowlingStyle: sanitizeText(p?.bowlingStyle, 16) || undefined,
    photoUrl:
      typeof p?.photoUrl === 'string' &&
      (p.photoUrl.startsWith('data:image/') || p.photoUrl.startsWith('/')) &&
      p.photoUrl.length < 300_000
        ? p.photoUrl
        : undefined,
  }));

  const team: Team = {
    id: safeId('team'),
    name,
    shortName,
    accentColor,
    flag: flag || undefined,
    city: city || undefined,
    players,
    createdAt: new Date().toISOString(),
  };

  db.teams.unshift(team);
  saveDatabase();
  res.status(201).json(team);
});

app.put('/api/teams/:id', (req, res) => {
  const team = db.teams.find((t) => t.id === req.params.id);
  if (!team) {
    res.status(404).json({ error: 'Team not found.' });
    return;
  }
  if (req.body?.name) team.name = sanitizeText(req.body.name, 50) || team.name;
  if (req.body?.shortName) team.shortName = sanitizeText(req.body.shortName, 4).toUpperCase() || team.shortName;
  if (req.body?.accentColor) team.accentColor = sanitizeColor(req.body.accentColor, team.accentColor);
  if (req.body?.flag !== undefined) team.flag = sanitizeText(req.body.flag, 8).toUpperCase() || undefined;
  if (req.body?.city !== undefined) team.city = sanitizeText(req.body.city, 40) || undefined;

  if (Array.isArray(req.body?.players)) {
    const allowedRoles: PlayerRole[] = ['Batter', 'Bowler', 'All-Rounder', 'Wicketkeeper'];
    team.players = req.body.players.slice(0, 20).map((p: Record<string, unknown>, idx: number) => ({
      id: typeof p?.id === 'string' && p.id.trim() ? sanitizeText(p.id, 60) : safeId('p'),
      name: sanitizeText(p?.name, 40) || `Player ${idx + 1}`,
      role: allowedRoles.includes(p?.role as PlayerRole) ? (p.role as PlayerRole) : 'All-Rounder',
      jerseyNumber: Number.isFinite(Number(p?.jerseyNumber)) ? Number(p.jerseyNumber) : idx + 1,
      battingStyle: sanitizeText(p?.battingStyle, 12) || undefined,
      bowlingStyle: sanitizeText(p?.bowlingStyle, 16) || undefined,
      photoUrl:
        typeof p?.photoUrl === 'string' &&
        (p.photoUrl.startsWith('data:image/') || p.photoUrl.startsWith('/')) &&
        p.photoUrl.length < 300_000
          ? p.photoUrl
          : undefined,
    }));
  }

  saveDatabase();
  // Broadcast updated player/team names to all active viewers & studio tabs immediately
  for (const m of db.matches) {
    if (m.teamAId === team.id || m.teamBId === team.id) {
      broadcastToRoom(m.id, 'match:init', {
        match: m,
        teams: db.teams,
        highlights: db.highlights.filter((h) => h.matchId === m.id),
        streamSession: {
          ...ensureStreamSession(m.id),
          viewerCount: getRoomViewerCount(m.id),
        },
      });
    }
  }
  res.json(team);
});

app.delete('/api/teams/:id', (req, res) => {
  const idx = db.teams.findIndex((t) => t.id === req.params.id);
  if (idx === -1) {
    res.status(404).json({ error: 'Team not found.' });
    return;
  }
  db.teams.splice(idx, 1);
  saveDatabase();
  res.json({ ok: true });
});

// ---- Matches ----
app.get('/api/matches/:id', (req, res) => {
  const match = db.matches.find((m) => m.id === req.params.id);
  if (!match) {
    res.status(404).json({ error: 'Match not found.' });
    return;
  }
  res.json({
    match,
    teams: db.teams,
    highlights: db.highlights.filter((h) => h.matchId === match.id),
    streamSession: {
      ...ensureStreamSession(match.id),
      viewerCount: getRoomViewerCount(match.id),
    },
  });
});

app.post('/api/matches', (req, res) => {
  const teamA = db.teams.find((t) => t.id === req.body?.teamAId);
  const teamB = db.teams.find((t) => t.id === req.body?.teamBId);
  if (!teamA || !teamB || teamA.id === teamB.id) {
    res.status(400).json({ error: 'Please select two different teams.' });
    return;
  }

  const allowedFormats: MatchFormat[] = ['T20', 'ODI', 'TEST', 'CUSTOM'];
  const format: MatchFormat = allowedFormats.includes(req.body?.format) ? req.body.format : 'T20';
  const defaultOvers = format === 'T20' ? 20 : format === 'ODI' ? 50 : format === 'TEST' ? 90 : 10;
  const oversPerInnings = Math.max(1, Math.min(200, Math.floor(Number(req.body?.oversPerInnings) || defaultOvers)));
  const inningsPerTeam = format === 'TEST' ? 2 : Math.max(1, Math.min(2, Math.floor(Number(req.body?.inningsPerTeam) || 1)));

  const tossWinnerId = req.body?.tossWinnerId === teamB.id ? teamB.id : teamA.id;
  const tossDecision: 'bat' | 'bowl' = req.body?.tossDecision === 'bowl' ? 'bowl' : 'bat';
  const battingFirstId =
    tossDecision === 'bat'
      ? tossWinnerId
      : tossWinnerId === teamA.id
        ? teamB.id
        : teamA.id;
  const bowlingFirstId = battingFirstId === teamA.id ? teamB.id : teamA.id;
  const battingTeam = battingFirstId === teamA.id ? teamA : teamB;
  const bowlingTeam = bowlingFirstId === teamA.id ? teamA : teamB;

  const now = new Date().toISOString();
  const match: Match = {
    id: safeId('match'),
    title: sanitizeText(req.body?.title, 70) || `${teamA.shortName} vs ${teamB.shortName}`,
    venue: sanitizeText(req.body?.venue, 60) || 'Local Turf Ground',
    format,
    oversPerInnings,
    inningsPerTeam,
    teamAId: teamA.id,
    teamBId: teamB.id,
    tossWinnerId,
    tossDecision,
    status: 'live',
    currentInningsIndex: 0,
    innings: [
      {
        battingTeamId: battingFirstId,
        bowlingTeamId: bowlingFirstId,
        strikerId: sanitizeText(req.body?.strikerId, 60) || battingTeam.players[0]?.id || '',
        nonStrikerId: sanitizeText(req.body?.nonStrikerId, 60) || battingTeam.players[1]?.id || '',
        currentBowlerId: sanitizeText(req.body?.bowlerId, 60) || bowlingTeam.players[bowlingTeam.players.length - 1]?.id || bowlingTeam.players[0]?.id || '',
        maxOvers: oversPerInnings,
      },
    ],
    balls: [],
    createdAt: now,
    updatedAt: now,
  };

  db.matches.unshift(match);
  ensureStreamSession(match.id);
  saveDatabase();
  res.status(201).json(match);
});

app.delete('/api/matches/:id', (req, res) => {
  const idx = db.matches.findIndex((m) => m.id === req.params.id);
  if (idx === -1) {
    res.status(404).json({ error: 'Match not found.' });
    return;
  }
  const [removed] = db.matches.splice(idx, 1);
  db.highlights = db.highlights.filter((h) => h.matchId !== removed.id);
  delete db.streamSessions[removed.id];
  saveDatabase();
  res.json({ ok: true });
});

// ---- Record a Ball ----
app.post('/api/matches/:id/ball', (req, res) => {
  const match = db.matches.find((m) => m.id === req.params.id);
  if (!match) {
    res.status(404).json({ error: 'Match not found.' });
    return;
  }

  const inn = match.innings[match.currentInningsIndex];
  if (!inn) {
    res.status(400).json({ error: 'Active innings not found.' });
    return;
  }

  const tMap = teamsMap();
  const prevSummary = computeInningsSummary(match, match.currentInningsIndex, tMap);

  const allowedExtras: ExtraType[] = ['WD', 'NB', 'B', 'LB'];
  const extraType: ExtraType | undefined = allowedExtras.includes(req.body?.extraType)
    ? req.body.extraType
    : undefined;
  const runsOffBat = Math.max(0, Math.min(10, Math.floor(Number(req.body?.runsOffBat) || 0)));
  const extras = extraType ? Math.max(1, Math.min(6, Math.floor(Number(req.body?.extras) || 1))) : 0;
  const isLegalDelivery = extraType !== 'WD' && extraType !== 'NB';

  const allowedWickets: WicketType[] = [
    'Bowled',
    'Caught',
    'LBW',
    'Run Out',
    'Stumped',
    'Hit Wicket',
  ];
  const isWicket = Boolean(req.body?.isWicket);
  const wicketType: WicketType | undefined = isWicket
    ? allowedWickets.includes(req.body?.wicketType)
      ? req.body.wicketType
      : 'Bowled'
    : undefined;

  const ball: BallEvent = {
    id: safeId('ball'),
    inningsIndex: match.currentInningsIndex,
    sequence: match.balls.length + 1,
    batterId: inn.strikerId,
    nonStrikerId: inn.nonStrikerId,
    bowlerId: inn.currentBowlerId,
    runsOffBat,
    extras,
    extraType,
    isLegalDelivery,
    isWicket,
    wicketType,
    dismissedPlayerId: isWicket
      ? sanitizeText(req.body?.dismissedPlayerId, 60) || inn.strikerId
      : undefined,
    fielderName: isWicket ? sanitizeText(req.body?.fielderName, 40) || undefined : undefined,
    commentary: sanitizeText(req.body?.commentary, 140) || undefined,
    timestamp: new Date().toISOString(),
  };

  match.balls.push(ball);

  // Rotate strike on odd completed runs (off bat, byes, leg byes, or wide runs > 1)
  const completedRunsForRotation =
    extraType === 'B' || extraType === 'LB'
      ? extras
      : extraType === 'WD'
        ? Math.max(0, extras - 1)
        : runsOffBat;
  if (completedRunsForRotation % 2 === 1) {
    const tmp = inn.strikerId;
    inn.strikerId = inn.nonStrikerId;
    inn.nonStrikerId = tmp;
  }

  // Handle next batter immediately if provided
  if (isWicket && typeof req.body?.nextBatterId === 'string' && req.body.nextBatterId.trim()) {
    const nextBatterId = sanitizeText(req.body.nextBatterId, 60);
    if (ball.dismissedPlayerId === inn.strikerId) {
      inn.strikerId = nextBatterId;
    } else if (ball.dismissedPlayerId === inn.nonStrikerId) {
      inn.nonStrikerId = nextBatterId;
    } else {
      inn.strikerId = nextBatterId;
    }
  }

  const nextSummary = computeInningsSummary(match, match.currentInningsIndex, tMap);

  // Rotate strike at end of legal over
  if (
    isLegalDelivery &&
    nextSummary.legalBalls > 0 &&
    nextSummary.legalBalls % 6 === 0 &&
    !nextSummary.isInningsComplete
  ) {
    const tmp = inn.strikerId;
    inn.strikerId = inn.nonStrikerId;
    inn.nonStrikerId = tmp;
  }

  // Update match status if innings completed
  if (nextSummary.isInningsComplete) {
    inn.declaredOrClosed = true;
    const totalInningsPlanned = match.inningsPerTeam * 2;
    if (match.currentInningsIndex + 1 >= totalInningsPlanned) {
      match.status = 'completed';
      match.resultText = computeResultText(match, tMap);
    } else {
      match.status = 'innings_break';
    }
  } else {
    match.status = 'live';
  }

  match.updatedAt = new Date().toISOString();

  // Auto-detect TV broadcast graphic
  const graphic = detectGraphicForBall(prevSummary, nextSummary, ball, tMap);

  // Auto-create highlight entry for wickets, sixes, and milestones
  let autoHighlight: HighlightClip | null = null;
  if (isWicket || runsOffBat === 6 || graphic?.type === 'FIFTY' || graphic?.type === 'CENTURY') {
    const batterName = getPlayerName(tMap[inn.battingTeamId], ball.batterId);
    const category: HighlightCategory = isWicket
      ? 'wicket'
      : runsOffBat === 6
        ? 'six'
        : 'milestone';
    autoHighlight = {
      id: safeId('hl'),
      matchId: match.id,
      title: isWicket
        ? `${wicketType ?? 'Wicket'} — ${getPlayerName(tMap[inn.battingTeamId], ball.dismissedPlayerId || ball.batterId)}`
        : runsOffBat === 6
          ? `${batterName} hits a SIX`
          : `${batterName} reaches ${graphic?.headline ?? 'Milestone'}`,
      category,
      ballId: ball.id,
      overLabel: `${nextSummary.oversDisplay} ov`,
      scoreLabel: `${nextSummary.totalRuns}/${nextSummary.wickets}`,
      durationSec: 12,
      trimStartSec: 1,
      trimEndSec: 11,
      thumbnailUrl: isWicket ? DEFAULT_THUMBNAILS.wicket : DEFAULT_THUMBNAILS.six,
      createdAt: ball.timestamp,
      notes: ball.commentary || graphic?.subline,
    };
    db.highlights.unshift(autoHighlight);
  }

  saveDatabase();

  broadcastToRoom(match.id, 'match:state', { match });
  if (graphic) broadcastToRoom(match.id, 'match:graphic', graphic);
  if (autoHighlight) broadcastToRoom(match.id, 'highlight:created', autoHighlight);

  res.status(201).json({ match, graphic, autoHighlight });
});

// ---- Undo Last Ball ----
app.post('/api/matches/:id/undo', (req, res) => {
  const match = db.matches.find((m) => m.id === req.params.id);
  if (!match) {
    res.status(404).json({ error: 'Match not found.' });
    return;
  }
  const lastBall = match.balls.pop();
  if (!lastBall) {
    res.status(400).json({ error: 'No balls to undo.' });
    return;
  }

  const inn = match.innings[lastBall.inningsIndex];
  if (inn) {
    match.currentInningsIndex = lastBall.inningsIndex;
    inn.strikerId = lastBall.batterId;
    inn.nonStrikerId = lastBall.nonStrikerId;
    inn.currentBowlerId = lastBall.bowlerId;
    inn.declaredOrClosed = false;
  }
  match.status = 'live';
  match.resultText = undefined;
  match.updatedAt = new Date().toISOString();

  // Remove auto-highlight attached to undone ball if any
  db.highlights = db.highlights.filter((h) => h.ballId !== lastBall.id);

  saveDatabase();
  broadcastToRoom(match.id, 'match:state', { match });
  res.json({ match, undoneBall: lastBall });
});

// ---- Edit Previous Ball ----
app.put('/api/matches/:id/ball/:ballId', (req, res) => {
  const match = db.matches.find((m) => m.id === req.params.id);
  if (!match) {
    res.status(404).json({ error: 'Match not found.' });
    return;
  }
  const ball = match.balls.find((b) => b.id === req.params.ballId);
  if (!ball) {
    res.status(404).json({ error: 'Ball not found.' });
    return;
  }

  const allowedExtras: ExtraType[] = ['WD', 'NB', 'B', 'LB'];
  if (req.body?.runsOffBat !== undefined) {
    ball.runsOffBat = Math.max(0, Math.min(10, Math.floor(Number(req.body.runsOffBat) || 0)));
  }
  if (req.body?.extraType === null || req.body?.extraType === '') {
    ball.extraType = undefined;
    ball.extras = 0;
    ball.isLegalDelivery = true;
  } else if (allowedExtras.includes(req.body?.extraType)) {
    ball.extraType = req.body.extraType;
    ball.extras = Math.max(1, Math.min(6, Math.floor(Number(req.body?.extras) || 1)));
    ball.isLegalDelivery = ball.extraType !== 'WD' && ball.extraType !== 'NB';
  }
  if (req.body?.isWicket !== undefined) {
    ball.isWicket = Boolean(req.body.isWicket);
    if (ball.isWicket) {
      ball.wicketType = req.body?.wicketType || ball.wicketType || 'Bowled';
      ball.dismissedPlayerId = req.body?.dismissedPlayerId || ball.batterId;
      ball.fielderName = sanitizeText(req.body?.fielderName, 40) || undefined;
    } else {
      ball.wicketType = undefined;
      ball.dismissedPlayerId = undefined;
      ball.fielderName = undefined;
    }
  }
  if (req.body?.commentary !== undefined) {
    ball.commentary = sanitizeText(req.body.commentary, 140) || undefined;
  }
  if (typeof req.body?.batterId === 'string' && req.body.batterId.trim()) {
    ball.batterId = sanitizeText(req.body.batterId, 60);
  }
  if (typeof req.body?.bowlerId === 'string' && req.body.bowlerId.trim()) {
    ball.bowlerId = sanitizeText(req.body.bowlerId, 60);
  }

  match.updatedAt = new Date().toISOString();
  saveDatabase();
  broadcastToRoom(match.id, 'match:state', { match });
  res.json({ match, ball });
});

// ---- Match Actions (Swap Strike, Change Bowler, Next Batter, Start Next Innings, Graphic Trigger) ----
app.post('/api/matches/:id/action', (req, res) => {
  const match = db.matches.find((m) => m.id === req.params.id);
  if (!match) {
    res.status(404).json({ error: 'Match not found.' });
    return;
  }

  const inn = match.innings[match.currentInningsIndex];
  const tMap = teamsMap();
  const action = sanitizeText(req.body?.action, 40);
  let graphic: BroadcastGraphicEvent | null = null;

  switch (action) {
    case 'swap_strike': {
      if (inn) {
        const tmp = inn.strikerId;
        inn.strikerId = inn.nonStrikerId;
        inn.nonStrikerId = tmp;
      }
      break;
    }
    case 'change_bowler': {
      if (inn && req.body?.bowlerId) {
        inn.currentBowlerId = sanitizeText(req.body.bowlerId, 60);
        const bowlStats = computeInningsSummary(match, match.currentInningsIndex, tMap).bowlers.find(
          (b) => b.playerId === inn.currentBowlerId
        );
        graphic = {
          id: safeId('gfx'),
          type: 'BOWLER_INTRO',
          headline: getPlayerName(tMap[inn.bowlingTeamId], inn.currentBowlerId),
          subline: 'INTO THE ATTACK',
          meta: bowlStats
            ? `${bowlStats.oversDisplay} ov · ${bowlStats.wickets}/${bowlStats.runs}`
            : 'Opening spell',
          accent: 'slate',
          timestamp: Date.now(),
        };
      }
      break;
    }
    case 'select_batter': {
      if (inn && req.body?.batterId) {
        const slot = req.body?.slot === 'nonStriker' ? 'nonStriker' : 'striker';
        const batterId = sanitizeText(req.body.batterId, 60);
        if (slot === 'striker') inn.strikerId = batterId;
        else inn.nonStrikerId = batterId;
        const battingTeam = tMap[inn.battingTeamId];
        const player = battingTeam?.players.find((p) => p.id === batterId);
        graphic = {
          id: safeId('gfx'),
          type: 'BATTER_INTRO',
          headline: player?.name ?? 'New Batter',
          subline: `${player?.role ?? 'Batter'}${player?.jerseyNumber ? ` · #${player.jerseyNumber}` : ''}`,
          meta: `NEW BATTER · ${battingTeam?.shortName ?? ''}`,
          accent: 'pitch',
          timestamp: Date.now(),
        };
      }
      break;
    }
    case 'start_next_innings': {
      const prevInn = match.innings[match.currentInningsIndex];
      const prevSummary = computeInningsSummary(match, match.currentInningsIndex, tMap);
      prevInn.declaredOrClosed = true;

      const nextBattingId = prevInn.bowlingTeamId;
      const nextBowlingId = prevInn.battingTeamId;
      const nextBatTeam = tMap[nextBattingId];
      const nextBowlTeam = tMap[nextBowlingId];

      match.innings.push({
        battingTeamId: nextBattingId,
        bowlingTeamId: nextBowlingId,
        strikerId: sanitizeText(req.body?.strikerId, 60) || nextBatTeam?.players[0]?.id || '',
        nonStrikerId: sanitizeText(req.body?.nonStrikerId, 60) || nextBatTeam?.players[1]?.id || '',
        currentBowlerId:
          sanitizeText(req.body?.bowlerId, 60) ||
          nextBowlTeam?.players[nextBowlTeam.players.length - 1]?.id ||
          nextBowlTeam?.players[0]?.id ||
          '',
        target: prevSummary.totalRuns + 1,
        maxOvers: match.oversPerInnings,
      });
      match.currentInningsIndex = match.innings.length - 1;
      match.status = 'live';
      graphic = {
        id: safeId('gfx'),
        type: 'INNINGS_BREAK',
        headline: `TARGET ${prevSummary.totalRuns + 1}`,
        subline: `${nextBatTeam?.name ?? 'Chasing Team'} to bat`,
        meta: `${match.oversPerInnings} overs chase`,
        accent: 'amber',
        timestamp: Date.now(),
      };
      break;
    }
    case 'end_match': {
      match.status = 'completed';
      match.resultText = computeResultText(match, tMap);
      break;
    }
    case 'update_match_info': {
      const nextTitle = sanitizeText(req.body?.title, 80);
      const nextVenue = sanitizeText(req.body?.venue, 80);
      if (nextTitle) match.title = nextTitle;
      if (nextVenue) match.venue = nextVenue;
      if (req.body?.oversPerInnings !== undefined) {
        const nextOvers = Math.max(1, Math.min(90, Math.floor(Number(req.body.oversPerInnings) || match.oversPerInnings)));
        match.oversPerInnings = nextOvers;
        if (inn) inn.maxOvers = nextOvers;
      }
      break;
    }
    case 'end_current_over': {
      if (inn) {
        const curSummary = computeInningsSummary(match, match.currentInningsIndex, tMap);
        const rem = curSummary.legalBalls % 6;
        const padCount = rem === 0 ? 0 : 6 - rem;
        for (let i = 0; i < padCount; i += 1) {
          match.balls.push({
            id: safeId('ball'),
            inningsIndex: match.currentInningsIndex,
            sequence: match.balls.length + 1,
            batterId: inn.strikerId,
            nonStrikerId: inn.nonStrikerId,
            bowlerId: inn.currentBowlerId,
            runsOffBat: 0,
            extras: 0,
            isLegalDelivery: true,
            isWicket: false,
            commentary: 'Over ended',
            timestamp: new Date().toISOString(),
          });
        }
        const tmp = inn.strikerId;
        inn.strikerId = inn.nonStrikerId;
        inn.nonStrikerId = tmp;
        graphic = {
          id: safeId('gfx'),
          type: 'OVER_COMPLETE',
          headline: `OVER ${Math.floor((curSummary.legalBalls + padCount) / 6)} COMPLETE`,
          subline: `${tMap[inn.battingTeamId]?.shortName ?? ''} ${curSummary.totalRuns}/${curSummary.wickets}`,
          accent: 'slate',
          timestamp: Date.now(),
        };
      }
      break;
    }
    case 'trigger_graphic': {
      if (req.body?.graphic && typeof req.body.graphic === 'object') {
        const g = req.body.graphic;
        graphic = {
          id: safeId('gfx'),
          type: g.type || 'PARTNERSHIP',
          headline: sanitizeText(g.headline, 48) || 'BROADCAST UPDATE',
          subline: sanitizeText(g.subline, 80) || undefined,
          meta: sanitizeText(g.meta, 60) || undefined,
          accent: ['pitch', 'amber', 'crimson', 'slate'].includes(g.accent) ? g.accent : 'amber',
          timestamp: Date.now(),
        };
      }
      break;
    }
    default:
      res.status(400).json({ error: 'Unknown action.' });
      return;
  }

  match.updatedAt = new Date().toISOString();
  saveDatabase();

  broadcastToRoom(match.id, 'match:state', { match });
  if (graphic) broadcastToRoom(match.id, 'match:graphic', graphic);

  res.json({ match, graphic });
});

// ---- Highlights ----
app.get('/api/matches/:id/highlights', (req, res) => {
  res.json(db.highlights.filter((h) => h.matchId === req.params.id));
});

app.post('/api/matches/:id/highlights', (req, res) => {
  const match = db.matches.find((m) => m.id === req.params.id);
  if (!match) {
    res.status(404).json({ error: 'Match not found.' });
    return;
  }
  const tMap = teamsMap();
  const summary = computeInningsSummary(match, match.currentInningsIndex, tMap);
  const allowedCats: HighlightCategory[] = ['wicket', 'six', 'four', 'milestone', 'custom'];
  const category: HighlightCategory = allowedCats.includes(req.body?.category)
    ? req.body.category
    : 'custom';
  const durationSec = Math.max(3, Math.min(180, Number(req.body?.durationSec) || 12));

  const thumb =
    typeof req.body?.thumbnailUrl === 'string' &&
    (req.body.thumbnailUrl.startsWith('data:image/') || req.body.thumbnailUrl.startsWith('/')) &&
    req.body.thumbnailUrl.length < 400_000
      ? req.body.thumbnailUrl
      : category === 'wicket'
        ? DEFAULT_THUMBNAILS.wicket
        : category === 'six'
          ? DEFAULT_THUMBNAILS.six
          : DEFAULT_THUMBNAILS.ground;

  const clip: HighlightClip = {
    id: safeId('hl'),
    matchId: match.id,
    title: sanitizeText(req.body?.title, 80) || `Highlight · ${summary.oversDisplay} ov`,
    category,
    ballId: typeof req.body?.ballId === 'string' ? sanitizeText(req.body.ballId, 60) : undefined,
    overLabel: `${summary.oversDisplay} ov`,
    scoreLabel: `${summary.totalRuns}/${summary.wickets}`,
    durationSec,
    trimStartSec: Math.max(0, Math.min(durationSec - 1, Number(req.body?.trimStartSec) || 0)),
    trimEndSec: Math.max(1, Math.min(durationSec, Number(req.body?.trimEndSec) || durationSec)),
    thumbnailUrl: thumb,
    createdAt: new Date().toISOString(),
    notes: sanitizeText(req.body?.notes, 180) || undefined,
  };

  db.highlights.unshift(clip);
  saveDatabase();
  broadcastToRoom(match.id, 'highlight:created', clip);
  res.status(201).json(clip);
});

app.put('/api/matches/:id/highlights/:hlId', (req, res) => {
  const clip = db.highlights.find(
    (h) => h.id === req.params.hlId && h.matchId === req.params.id
  );
  if (!clip) {
    res.status(404).json({ error: 'Highlight not found.' });
    return;
  }
  if (req.body?.title) clip.title = sanitizeText(req.body.title, 80) || clip.title;
  if (req.body?.notes !== undefined) clip.notes = sanitizeText(req.body.notes, 180) || undefined;
  if (req.body?.trimStartSec !== undefined) {
    clip.trimStartSec = Math.max(0, Math.min(clip.durationSec - 1, Number(req.body.trimStartSec) || 0));
  }
  if (req.body?.trimEndSec !== undefined) {
    clip.trimEndSec = Math.max(clip.trimStartSec + 1, Math.min(clip.durationSec, Number(req.body.trimEndSec) || clip.durationSec));
  }
  saveDatabase();
  res.json(clip);
});

app.delete('/api/matches/:id/highlights/:hlId', (req, res) => {
  const idx = db.highlights.findIndex(
    (h) => h.id === req.params.hlId && h.matchId === req.params.id
  );
  if (idx === -1) {
    res.status(404).json({ error: 'Highlight not found.' });
    return;
  }
  db.highlights.splice(idx, 1);
  saveDatabase();
  res.json({ ok: true });
});

// ---- Career Player Stats ----
app.get('/api/stats/players', (_req, res) => {
  res.json(computeCareerStats(db.teams, db.matches));
});

// ---- Live Stream Control (RTMP bridge hook) ----
app.post('/api/stream/session', (req, res) => {
  const matchId = sanitizeText(req.body?.matchId, 80);
  if (!matchId || !db.matches.some((m) => m.id === matchId)) {
    res.status(400).json({ error: 'Valid matchId is required.' });
    return;
  }
  const session = ensureStreamSession(matchId);
  const allowedPlatforms = ['link', 'youtube', 'facebook', 'rtmp'] as const;
  if (allowedPlatforms.includes(req.body?.platform)) {
    session.platform = req.body.platform;
  }
  if (typeof req.body?.destinationLabel === 'string') {
    session.destinationLabel = sanitizeText(req.body.destinationLabel, 48) || session.destinationLabel;
  }
  if (req.body?.youtubeUrl !== undefined) {
    if (typeof req.body.youtubeUrl === 'string' && req.body.youtubeUrl.trim()) {
      const parsedYt = parseYouTubeUrl(req.body.youtubeUrl);
      session.youtubeUrl = parsedYt?.cleanUrl;
    } else {
      session.youtubeUrl = undefined;
    }
  }
  if (req.body?.facebookUrl !== undefined) {
    if (typeof req.body.facebookUrl === 'string' && req.body.facebookUrl.trim()) {
      const parsedFb = parseFacebookUrl(req.body.facebookUrl);
      session.facebookUrl = parsedFb?.cleanUrl;
    } else {
      session.facebookUrl = undefined;
    }
  }
  if (req.body?.overlay && typeof req.body.overlay === 'object') {
    const ov = req.body.overlay as Partial<StreamOverlaySettings>;
    session.overlay = {
      showScorebug: ov.showScorebug ?? session.overlay.showScorebug,
      showTicker: ov.showTicker ?? session.overlay.showTicker,
      showPartnershipBar: ov.showPartnershipBar ?? session.overlay.showPartnershipBar,
      showRunRateBadge: ov.showRunRateBadge ?? session.overlay.showRunRateBadge,
      lowerThirdTheme:
        ov.lowerThirdTheme && ['obsidian', 'pitch', 'classic'].includes(ov.lowerThirdTheme)
          ? ov.lowerThirdTheme
          : session.overlay.lowerThirdTheme,
      scorecardThemeId:
        typeof ov.scorecardThemeId === 'string' && /^[a-z0-9-]{2,40}$/.test(ov.scorecardThemeId)
          ? ov.scorecardThemeId
          : session.overlay.scorecardThemeId,
      scorecardSize:
        ov.scorecardSize && ['md', 'lg', 'xl'].includes(ov.scorecardSize)
          ? ov.scorecardSize
          : session.overlay.scorecardSize,
      powerplayLabel:
        ov.powerplayLabel !== undefined
          ? sanitizeText(ov.powerplayLabel, 16) || undefined
          : session.overlay.powerplayLabel,
    };
  }

  // PLUG-IN POINT FOR RTMP INGEST (YouTube Live / Facebook Live / Custom RTMP):
  // Pass client MediaRecorder WebM chunks over a dedicated binary WebSocket route into
  // an FFmpeg process:
  //   ffmpeg -i pipe:0 -c:v libx264 -preset veryfast -b:v 3000k -f flv "${rtmpUrl}/${streamKey}"
  // Keep RTMP_STREAM_KEY solely in server memory / process.env (never persist to JSON or
  // return it to browsers).
  const envConfigured = Boolean(process.env.RTMP_INGEST_URL && process.env.RTMP_STREAM_KEY);
  const clientProvidedKey =
    typeof req.body?.hasStreamKey === 'boolean' ? req.body.hasStreamKey : session.rtmpConfigured;
  session.rtmpConfigured = envConfigured || clientProvidedKey;

  if (typeof req.body?.isLive === 'boolean') {
    session.isLive = req.body.isLive;
    if (req.body.isLive) {
      session.startedAt = new Date().toISOString();
      activeRtmpRelays.set(matchId, {
        platform: session.platform,
        hasKey: session.rtmpConfigured,
        connectedAt: session.startedAt,
      });
    } else {
      session.startedAt = undefined;
      activeRtmpRelays.delete(matchId);
    }
  }

  session.viewerCount = getRoomViewerCount(matchId);
  saveDatabase();
  broadcastToRoom(matchId, 'stream:status', session);
  res.json(session);
});

// ---- User Authentication (Sign Up, Login, Session, Account Deletion) ----
app.post('/api/auth/signup', (req, res) => {
  const name = sanitizeText(req.body?.name, 60);
  const email = sanitizeText(req.body?.email, 120).toLowerCase();
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  const clubName = sanitizeText(req.body?.clubName, 80) || undefined;

  if (name.length < 2) {
    res.status(400).json({ error: 'Please enter your full name (min 2 characters).' });
    return;
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    res.status(400).json({ error: 'Please enter a valid email address.' });
    return;
  }
  if (password.length < 6 || password.length > 128) {
    res.status(400).json({ error: 'Password must be between 6 and 128 characters.' });
    return;
  }
  if (serverUsers.some((u) => u.email === email)) {
    res.status(409).json({ error: 'An account with this email already exists.' });
    return;
  }

  const salt = crypto.randomBytes(16).toString('hex');
  const passwordHash = hashPasswordScrypt(password, salt);
  const newUser: StoredServerUser = {
    id: safeId('usr'),
    name,
    email,
    clubName,
    createdAt: new Date().toISOString(),
    salt,
    passwordHash,
  };
  serverUsers.push(newUser);
  saveUsers(serverUsers);

  const token = issueSessionToken(newUser.id);
  res.status(201).json({ token, user: toPublicUser(newUser) });
});

app.post('/api/auth/login', (req, res) => {
  const email = sanitizeText(req.body?.email, 120).toLowerCase();
  const password = typeof req.body?.password === 'string' ? req.body.password : '';

  if (!email || !password) {
    res.status(400).json({ error: 'Email and password are required.' });
    return;
  }
  const user = serverUsers.find((u) => u.email === email);
  if (!user || !verifyPasswordScrypt(password, user.salt, user.passwordHash)) {
    res.status(401).json({ error: 'Invalid email or password.' });
    return;
  }

  const token = issueSessionToken(user.id);
  res.json({ token, user: toPublicUser(user) });
});

app.get('/api/auth/me', (req, res) => {
  const auth = getAuthenticatedUser(req);
  if (!auth) {
    res.status(401).json({ error: 'Not authenticated.' });
    return;
  }
  res.json({ user: toPublicUser(auth.user) });
});

app.post('/api/auth/logout', (req, res) => {
  const token = readBearerToken(req);
  if (token) sessions.delete(token);
  res.json({ ok: true });
});

app.delete('/api/auth/account', (req, res) => {
  const auth = getAuthenticatedUser(req);
  if (!auth) {
    res.status(401).json({ error: 'Not authenticated.' });
    return;
  }
  serverUsers = serverUsers.filter((u) => u.id !== auth.user.id);
  saveUsers(serverUsers);
  for (const [tok, sess] of sessions.entries()) {
    if (sess.userId === auth.user.id) sessions.delete(tok);
  }
  res.json({ ok: true });
});

// ---------------------------------------------------------------------------
// Live AI Cricket Commentary + Instant Natural Voice (Gemini Interactions API)
// ---------------------------------------------------------------------------
interface CommentaryLine {
  speaker: string;
  text: string;
}

app.post('/api/ai/commentary', async (req, res) => {
  if (!process.env.GEMINI_API_KEY) {
    res.status(503).json({
      error: 'GEMINI_API_KEY is not configured on the server yet. Add it in Settings > Secrets.',
    });
    return;
  }

  const body = (req.body ?? {}) as {
    language?: 'hindi' | 'hinglish' | 'english';
    style?: 'single' | 'duo';
    skipTts?: boolean;
    eventSummary?: string;
    note?: string;
    context?: {
      matchTitle?: string;
      format?: string;
      battingTeam?: string;
      bowlingTeam?: string;
      score?: string;
      overs?: string;
      runRate?: string;
      target?: number;
      requiredRuns?: number;
      remainingBalls?: number;
      requiredRunRate?: string;
      partnership?: string;
      striker?: string;
      nonStriker?: string;
      bowler?: string;
      isBigMoment?: boolean;
      recentBalls?: string;
    };
  };

  const language: 'hindi' | 'hinglish' | 'english' =
    body.language === 'hindi' || body.language === 'english' ? body.language : 'hinglish';
  const style: 'single' | 'duo' = body.style === 'single' ? 'single' : 'duo';
  const skipTts = Boolean(body.skipTts);
  const eventSummary = String(body.eventSummary ?? 'Live ball update').slice(0, 220);
  const note = String(body.note ?? '').trim().slice(0, 180);
  const ctx = body.context ?? {};

  const langInstruction =
    language === 'hindi'
      ? 'Write natural, energetic live TV cricket commentary in clean Devanagari Hindi (हिन्दी). Keep cricket terms easy to hear aloud.'
      : language === 'english'
        ? 'Write natural, energetic live TV cricket commentary in crisp broadcast English.'
        : 'Write natural, energetic live TV cricket commentary in authentic Indian Hinglish (Roman script, conversational like live TV commentary — e.g., "Shaandaar shot! Seedha boundary ke bahar!").';

  const styleInstruction =
    style === 'duo'
      ? 'Return exactly 2 short punchy lines alternating between two commentators: "Vikram" (play-by-play lead, high energy) and "Kabir" (analyst, quick tactical insight on pressure, required run rate, partnership, or bowler). Each line must be 1 short sentence (max 18 words) so spoken audio feels fast and live.'
      : 'Return exactly 1 energetic commentator line with speaker "Vikram" (1–2 crisp sentences, max 28 words total) capturing the shot/event and live match situation.';

  const contextLines = [
    ctx.matchTitle ? `Match: ${ctx.matchTitle} (${ctx.format ?? 'T20'})` : '',
    ctx.battingTeam || ctx.bowlingTeam ? `Teams: ${ctx.battingTeam ?? 'Batting'} vs ${ctx.bowlingTeam ?? 'Bowling'}` : '',
    ctx.score ? `Score: ${ctx.score} in ${ctx.overs ?? '0.0'} ov (CRR: ${ctx.runRate ?? '0.00'})` : '',
    ctx.target !== undefined
      ? `Chase: Target ${ctx.target}, need ${ctx.requiredRuns ?? 0} off ${ctx.remainingBalls ?? 0} balls (RRR: ${ctx.requiredRunRate ?? '—'})`
      : '',
    ctx.partnership ? `Partnership: ${ctx.partnership}` : '',
    ctx.striker ? `Striker: ${ctx.striker}` : '',
    ctx.nonStriker ? `Non-striker: ${ctx.nonStriker}` : '',
    ctx.bowler ? `Bowler: ${ctx.bowler}` : '',
    ctx.recentBalls ? `Recent balls: ${ctx.recentBalls}` : '',
    `Latest Event: ${eventSummary}`,
    note ? `Scorer Note: ${note}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  try {
    // 1. Generate match-aware commentary script quickly with gemini-helium
    const textInteraction = await ai.interactions.create({
      model: 'gemini-helium',
      system_instruction: `${langInstruction} ${styleInstruction} Never mention AI or markdown or stage directions.`,
      input: contextLines,
      generation_config: { thinking_level: 'minimal' },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            lines: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  speaker: { type: 'string' },
                  text: { type: 'string' },
                },
                required: ['speaker', 'text'],
              },
            },
          },
          required: ['lines'],
        },
      },
      store: false,
    });

    const rawJson = textInteraction.output_text?.trim() ?? '{}';
    let parsedLines: CommentaryLine[] = [];
    try {
      const parsed = JSON.parse(rawJson) as { lines?: CommentaryLine[] };
      if (Array.isArray(parsed.lines)) {
        parsedLines = parsed.lines
          .filter((l) => l && typeof l.text === 'string' && l.text.trim().length > 0)
          .slice(0, style === 'duo' ? 2 : 1)
          .map((l, idx) => ({
            speaker: style === 'duo' ? (idx === 0 ? 'Vikram' : 'Kabir') : 'Vikram',
            text: l.text.trim().slice(0, 260),
          }));
      }
    } catch {
      // Fallback if JSON wrapper had extra whitespace
      if (rawJson.length > 0 && !rawJson.startsWith('{')) {
        parsedLines = [{ speaker: 'Vikram', text: rawJson.slice(0, 220) }];
      }
    }

    if (parsedLines.length === 0) {
      res.status(502).json({ error: 'Commentary model returned an empty response.' });
      return;
    }

    const combinedText = parsedLines.map((l) => (style === 'duo' ? `${l.speaker}: ${l.text}` : l.text)).join(' ');
    const excited = Boolean(ctx.isBigMoment) || /six|four|wicket|out|lbw|caught|छक्का|चौका|आउट|विकेट/i.test(eventSummary);

    // 2. Synthesize natural broadcast voice audio (WAV 24kHz mono) via Gemini 3.8 TTS unless skipTts is set
    let audioBase64: string | null = null;
    let audioError: string | null = null;
    if (!skipTts) try {
      if (style === 'duo' && parsedLines.length >= 2) {
        const ttsInteraction = await audioAi.interactions.create({
          model: 'gemini-3.8-flash-tts',
          input: parsedLines.map((line, idx) => ({
            type: 'text' as const,
            text: `${line.speaker}: ${line.text}`,
            annotations: [
              {
                type: 'speech_metadata' as const,
                speaker: line.speaker,
                style:
                  idx === 0
                    ? excited
                      ? 'Excited, dramatic live cricket TV play-by-play commentator'
                      : 'Energetic, crisp live cricket TV commentator'
                    : 'Calm, sharp cricket expert analyst responding live',
              },
            ],
          })),
          response_format: { type: 'audio' },
          generation_config: {
            speech_config: {
              speakers: [
                { speaker: 'Vikram', voice: 'Puck' },
                { speaker: 'Kabir', voice: 'Kore' },
              ],
            },
          },
          store: false,
        });
        audioBase64 = ttsInteraction.output_audio?.data ?? null;
      } else {
        const ttsInteraction = await audioAi.interactions.create({
          model: 'gemini-3.8-flash-lite-tts',
          input: [
            {
              type: 'text' as const,
              text: parsedLines.map((l) => l.text).join(' '),
              annotations: [
                {
                  type: 'speech_metadata' as const,
                  style: excited
                    ? 'Excited, high-energy live cricket stadium commentator'
                    : 'Clear, enthusiastic live cricket TV commentator',
                },
              ],
            },
          ],
          response_format: { type: 'audio' },
          generation_config: {
            speech_config: [{ voice: 'Puck' }],
          },
          store: false,
        });
        audioBase64 = ttsInteraction.output_audio?.data ?? null;
      }
    } catch (ttsErr) {
      const msg = ttsErr instanceof Error ? ttsErr.message : 'Voice generation failed';
      console.warn('AI commentary TTS warning:', msg);
      audioError = msg;
    }

    res.json({
      lines: parsedLines,
      text: combinedText,
      audioBase64,
      audioMimeType: audioBase64 ? 'audio/wav' : null,
      audioError,
      language,
      style,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'AI commentary request failed';
    console.error('AI commentary error:', message);
    res.status(502).json({ error: message });
  }
});

// ---------------------------------------------------------------------------
// Frontend Hosting (Vite dev middleware in dev, dist/ static in prod)
// ---------------------------------------------------------------------------
async function start() {
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (req, res) => {
      if (req.path.startsWith('/api/')) {
        res.status(404).json({ error: 'Not found' });
        return;
      }
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Breaking 24 Sports listening on http://localhost:${PORT}`);
  });
}

start().catch((err) => {
  console.error('Failed to start Breaking 24 Sports server:', err);
  process.exit(1);
});
