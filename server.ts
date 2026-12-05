import 'dotenv/config';
import crypto from 'crypto';
import express from 'express';
import type { Request, Response } from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const VIDEO_ID_RE = /^[A-Za-z0-9_-]{11}$/;
const CACHE_TTL_MS = 15 * 60 * 1000;

interface AllowedChannel {
  id: string;
  name: string;
  label: string;
  defaultCategory: 'hitting' | 'pitching';
}

// Strict server-side allowlist of verified baseball training & MLB channels (prevents SSRF)
const ALLOWED_CHANNELS: readonly AllowedChannel[] = [
  {
    id: 'UC8rlhLrIPcgN9E3929MaIRQ',
    name: 'Ultimate Baseball Training',
    label: '打击力学教学',
    defaultCategory: 'hitting',
  },
  {
    id: 'UCANTSXGjfXdmXzlAbELdWXw',
    name: 'Tread Athletics',
    label: '投球与护臂科学',
    defaultCategory: 'pitching',
  },
  {
    id: 'UCZiBQ_cV2C5RqQ-Aez-ecEQ',
    name: '5 Tool Sports Science',
    label: '运动生物力学',
    defaultCategory: 'pitching',
  },
  {
    id: 'UCgf9-zJ1kk7KYOu1y3YwIfw',
    name: 'Antonelli Baseball',
    label: '职业球员动作解析',
    defaultCategory: 'hitting',
  },
  {
    id: 'UCQf4Y_d8CCbDTYv2CRD4Nbw',
    name: 'FoulBall MLB',
    label: 'MLB 球星集锦',
    defaultCategory: 'hitting',
  },
];

interface SyncedProBreakdown {
  id: string;
  player: string;
  team: string;
  category: 'hitting' | 'pitching';
  title: string;
  subtitle: string;
  duration: string;
  youtubeId: string;
  channel: string;
  isNew: boolean;
  publishedAt: string;
  source: 'youtube-sync';
  syncedAt: number;
  image: string;
  fallbackImage: string;
  phases: {
    name: string;
    timestamp: string;
    startSec: number;
    cue: string;
    keyAngle: string;
  }[];
}

const EXCLUDED_TOPIC_RE =
  /\b(lockout|podcast|live watching|livestream|trade rumor|contract|free agency|drama|fight|ejection|umpire ejected)\b/i;

const PITCHING_RE =
  /\b(pitch|pitching|pitcher|throw|throwing|velocity|mph|arm|bullpen|mound|fastball|slider|curveball|cutter|splitter|changeup|sinker|delivery|command|spin|biomechanics)\b/i;

const HITTING_RE =
  /\b(hit|hitting|swing|bat|batter|barrel|exit velo|launch angle|stride|hip|tee|home run|homer|ohtani|judge|betts|trout|soto|freeman|acuna|harper|witt|contact|power)\b/i;

const PRO_PLAYER_PATTERNS: readonly { pattern: RegExp; label: string; team: string }[] = [
  { pattern: /\b(machado|manny machado)\b/i, label: '曼尼·马查多', team: 'SD #13' },
  { pattern: /\b(clayton richard|richard)\b/i, label: '克莱顿·理查德', team: 'SD #3' },
  { pattern: /\btatis\b/i, label: '小费尔南多·塔蒂斯', team: 'SD #23' },
  { pattern: /\bdarvish\b/i, label: '达比修有', team: 'SD #11' },
  { pattern: /\bmerrill\b/i, label: '杰克逊·梅里尔', team: 'SD #3' },
  { pattern: /\bohtani\b/i, label: '大谷翔平', team: 'LAD #17' },
  { pattern: /\bjudge\b/i, label: '亚伦·贾奇', team: 'NYY #99' },
  { pattern: /\bbetts\b/i, label: '穆奇·贝茨', team: 'LAD #50' },
  { pattern: /\btrout\b/i, label: '迈克·特劳特', team: 'LAA #27' },
  { pattern: /\bsoto\b/i, label: '胡安·索托', team: 'NYM #22' },
  { pattern: /\bfreeman\b/i, label: '弗雷迪·弗里曼', team: 'LAD #5' },
  { pattern: /\byamamoto\b/i, label: '山本由伸', team: 'LAD #18' },
  { pattern: /\bskenes\b/i, label: '保罗·斯金斯', team: 'PIT #30' },
  { pattern: /\bharper\b/i, label: '布莱斯·哈珀', team: 'PHI #3' },
  { pattern: /\bacuna\b/i, label: '小罗纳德·阿库尼亚', team: 'ATL #13' },
  { pattern: /\bwitt\b/i, label: '小鲍比·威特', team: 'KC #7' },
  { pattern: /\bde la cruz\b/i, label: '埃利·德拉克鲁兹', team: 'CIN #44' },
  { pattern: /\bhenderson\b/i, label: '冈纳·亨德森', team: 'BAL #2' },
  { pattern: /\blindor\b/i, label: '弗朗西斯科·林多尔', team: 'NYM #12' },
];

function decodeXmlEntities(input: string): string {
  return input
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/g, "'")
    .replace(/&#(\d+);/g, (_match, dec: string) => {
      const code = Number.parseInt(dec, 10);
      return Number.isFinite(code) && code > 31 && code < 0x10ffff
        ? String.fromCodePoint(code)
        : '';
    })
    .replace(/\s+/g, ' ')
    .trim();
}

function classifyCategory(
  title: string,
  defaultCategory: 'hitting' | 'pitching',
): 'hitting' | 'pitching' {
  const isPitching = PITCHING_RE.test(title);
  const isHitting = HITTING_RE.test(title);
  if (isPitching && !isHitting) return 'pitching';
  if (isHitting && !isPitching) return 'hitting';
  return defaultCategory;
}

function buildPhases(category: 'hitting' | 'pitching') {
  if (category === 'pitching') {
    return [
      {
        name: '重心蓄力',
        timestamp: '00:15',
        startSec: 15,
        cue: '观察高抬腿到重心向本垒板平移的稳定节奏，保持头部居中。',
        keyAngle: '重心平移',
      },
      {
        name: '髋肩分离',
        timestamp: '01:00',
        startSec: 60,
        cue: '前脚落地瞬间髋部先行启动，上半身延迟跟进保护手肘韧带。',
        keyAngle: '护臂发力',
      },
      {
        name: '出手随挥',
        timestamp: '02:00',
        startSec: 120,
        cue: '注意指尖压球与自然收臂减速，避免急停拉伤肩袖。',
        keyAngle: '自然收臂',
      },
    ];
  }
  return [
    {
      name: '蓄力准备',
      timestamp: '00:15',
      startSec: 15,
      cue: '重心平稳留在后脚内侧，双手轻放肩后准备启动。',
      keyAngle: '重心稳定',
    },
    {
      name: '转髋挥棒',
      timestamp: '01:00',
      startSec: 60,
      cue: '前脚着地瞬间先转髋再带动棒头入区，保持前肩关紧。',
      keyAngle: '髋部先导',
    },
    {
      name: '击球延伸',
      timestamp: '02:00',
      startSec: 120,
      cue: '棒头沿来球平面充分穿透击球区，头部始终盯住击球点。',
      keyAngle: '平面穿透',
    },
  ];
}

function parseAtomFeed(
  xml: string,
  channel: AllowedChannel,
  syncedAt: number,
): SyncedProBreakdown[] {
  const entries = xml.match(/<entry>[\s\S]*?<\/entry>/g) ?? [];
  const results: SyncedProBreakdown[] = [];

  for (const entry of entries) {
    const rawId = entry.match(/<yt:videoId>([^<]+)<\/yt:videoId>/)?.[1]?.trim() ?? '';
    if (!VIDEO_ID_RE.test(rawId)) continue;

    const rawTitle = entry.match(/<title>([\s\S]*?)<\/title>/)?.[1] ?? '';
    const title = decodeXmlEntities(rawTitle).slice(0, 120);
    if (!title || EXCLUDED_TOPIC_RE.test(title)) continue;

    // Skip vertical Shorts links when detectable so embedded 16:9 player looks crisp
    const linkHref = entry.match(/<link[^>]+href="([^"]+)"/)?.[1] ?? '';
    if (linkHref.includes('/shorts/')) continue;

    const rawPublished = entry.match(/<published>([^<]+)<\/published>/)?.[1] ?? '';
    const publishedDate = rawPublished.slice(0, 10) || new Date(syncedAt).toISOString().slice(0, 10);

    const category = classifyCategory(title, channel.defaultCategory);
    const matchedPlayer = PRO_PLAYER_PATTERNS.find((p) => p.pattern.test(title));

    results.push({
      id: `yt-${rawId}`,
      player: matchedPlayer ? matchedPlayer.label : channel.name,
      team: matchedPlayer ? matchedPlayer.team : channel.label,
      category,
      title,
      subtitle: `${channel.name} · 发布于 ${publishedDate} · YouTube 定期同步教学`,
      duration: 'YouTube HD',
      youtubeId: rawId,
      channel: channel.name,
      isNew: true,
      publishedAt: publishedDate,
      source: 'youtube-sync',
      syncedAt,
      image: `https://i.ytimg.com/vi/${rawId}/hqdefault.jpg`,
      fallbackImage:
        category === 'pitching'
          ? '/src/assets/images/pitching_drill_hero_1796297423165.jpg'
          : '/src/assets/images/pro_batter_mechanics_1796297423222.jpg',
      phases: buildPhases(category),
    });
  }

  return results;
}

let cachedFeed: { fetchedAt: number; items: SyncedProBreakdown[] } | null = null;

async function fetchAllAllowedFeeds(forceRefresh: boolean): Promise<{
  items: SyncedProBreakdown[];
  fromCache: boolean;
}> {
  const now = Date.now();
  if (!forceRefresh && cachedFeed && now - cachedFeed.fetchedAt < CACHE_TTL_MS) {
    return { items: cachedFeed.items, fromCache: true };
  }

  const settled = await Promise.allSettled(
    ALLOWED_CHANNELS.map(async (channel) => {
      const feedUrl = `https://www.youtube.com/feeds/videos.xml?channel_id=${encodeURIComponent(channel.id)}`;
      const response = await fetch(feedUrl, {
        headers: {
          Accept: 'application/atom+xml, application/xml, text/xml',
          'User-Agent': 'DiamondBaseballClub/1.0',
        },
        signal: AbortSignal.timeout(8000),
      });
      if (!response.ok) {
        throw new Error(`Feed HTTP ${response.status}`);
      }
      const xml = await response.text();
      return parseAtomFeed(xml, channel, now);
    }),
  );

  const combined: SyncedProBreakdown[] = [];
  const seenVideoIds = new Set<string>();

  for (const result of settled) {
    if (result.status !== 'fulfilled') continue;
    for (const item of result.value) {
      if (seenVideoIds.has(item.youtubeId)) continue;
      seenVideoIds.add(item.youtubeId);
      combined.push(item);
    }
  }

  // Sort newest first by ISO publish date
  combined.sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));

  if (combined.length > 0) {
    cachedFeed = { fetchedAt: now, items: combined };
  }

  return {
    items: combined.length > 0 ? combined : (cachedFeed?.items ?? []),
    fromCache: false,
  };
}

function selectBalancedItems(
  pool: SyncedProBreakdown[],
  excludeSet: Set<string>,
  limit: number,
  rotateOffset: number,
): SyncedProBreakdown[] {
  const fresh = pool.filter((item) => !excludeSet.has(item.youtubeId));
  const source = fresh.length >= limit ? fresh : pool;

  const hitting = source.filter((item) => item.category === 'hitting');
  const pitching = source.filter((item) => item.category === 'pitching');

  const rotate = <T,>(arr: T[], offset: number): T[] => {
    if (arr.length <= 1) return arr;
    const shift = offset % arr.length;
    return [...arr.slice(shift), ...arr.slice(0, shift)];
  };

  const hList = rotate(hitting, rotateOffset);
  const pList = rotate(pitching, rotateOffset);

  const picked: SyncedProBreakdown[] = [];
  const used = new Set<string>();

  // Interleave hitting and pitching so every weekly refresh covers both skills
  let hIdx = 0;
  let pIdx = 0;
  while (picked.length < limit && (hIdx < hList.length || pIdx < pList.length)) {
    if (hIdx < hList.length) {
      const h = hList[hIdx++];
      if (!used.has(h.youtubeId)) {
        used.add(h.youtubeId);
        picked.push(h);
      }
    }
    if (picked.length < limit && pIdx < pList.length) {
      const p = pList[pIdx++];
      if (!used.has(p.youtubeId)) {
        used.add(p.youtubeId);
        picked.push(p);
      }
    }
  }

  return picked;
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  /* ------------------------------------------------------------------------ */
  /* Microsoft OneDrive OAuth 2.0 (PKCE + State) & AppFolder Backup Endpoints */
  /* ------------------------------------------------------------------------ */

  const ONEDRIVE_COOKIE_NAME = 'dbc_onedrive_sid';
  const ONEDRIVE_BACKUP_FILENAME = 'diamond-baseball-club-backup.json';
  const ONEDRIVE_SCOPES = 'offline_access User.Read Files.ReadWrite.AppFolder';
  const ALLOWED_MS_TENANTS = new Set(['common', 'consumers', 'organizations']);
  const STATE_TTL_MS = 10 * 60 * 1000;
  const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

  interface PendingOneDriveState {
    codeVerifier: string;
    redirectUri: string;
    createdAt: number;
  }

  interface OneDriveSessionRecord {
    accessToken: string;
    refreshToken?: string;
    expiresAt: number;
    account: {
      id: string;
      displayName: string;
      email: string;
    };
    lastBackupAt?: number;
    lastBackupSize?: number;
    createdAt: number;
  }

  const pendingOAuthStates = new Map<string, PendingOneDriveState>();
  const oneDriveSessions = new Map<string, OneDriveSessionRecord>();

  function getOneDriveConfig() {
    const clientId = (process.env.ONEDRIVE_CLIENT_ID ?? '').trim();
    const clientSecret = (process.env.ONEDRIVE_CLIENT_SECRET ?? '').trim();
    const rawTenant = (process.env.ONEDRIVE_TENANT ?? 'common').trim().toLowerCase();
    const tenant = ALLOWED_MS_TENANTS.has(rawTenant) ? rawTenant : 'common';
    return {
      configured: Boolean(clientId && clientId !== 'MY_ONEDRIVE_CLIENT_ID'),
      clientId,
      clientSecret,
      tenant,
    };
  }

  function getOneDriveRedirectUri(req: Request): string {
    const envAppUrl = (process.env.APP_URL ?? '').trim();
    if (
      envAppUrl &&
      envAppUrl !== 'MY_APP_URL' &&
      /^https?:\/\/[^/\s]+/i.test(envAppUrl)
    ) {
      return `${envAppUrl.replace(/\/+$/, '')}/auth/onedrive/callback`;
    }
    const renderUrl = (process.env.RENDER_EXTERNAL_URL ?? '').trim();
    if (renderUrl && /^https?:\/\/[^/\s]+/i.test(renderUrl)) {
      return `${renderUrl.replace(/\/+$/, '')}/auth/onedrive/callback`;
    }
    const proto = req.headers['x-forwarded-proto']?.toString().split(',')[0]?.trim() || req.protocol || 'https';
    const host = req.headers['x-forwarded-host']?.toString().split(',')[0]?.trim() || req.get('host') || 'localhost:3000';
    return `${proto}://${host}/auth/onedrive/callback`;
  }

  function pruneExpiredOneDriveMaps() {
    const now = Date.now();
    for (const [k, v] of pendingOAuthStates.entries()) {
      if (now - v.createdAt > STATE_TTL_MS) pendingOAuthStates.delete(k);
    }
    for (const [k, v] of oneDriveSessions.entries()) {
      if (now - v.createdAt > SESSION_TTL_MS) oneDriveSessions.delete(k);
    }
  }

  function parseCookies(req: Request): Record<string, string> {
    const raw = req.headers.cookie ?? '';
    const out: Record<string, string> = {};
    for (const part of raw.split(';')) {
      const idx = part.indexOf('=');
      if (idx <= 0) continue;
      const key = part.slice(0, idx).trim();
      const val = part.slice(idx + 1).trim();
      if (key) out[key] = decodeURIComponent(val);
    }
    return out;
  }

  function extractOneDriveSession(req: Request): {
    token: string;
    record: OneDriveSessionRecord;
    viaBearer: boolean;
  } | null {
    pruneExpiredOneDriveMaps();
    const authHeader = req.headers.authorization ?? '';
    if (authHeader.startsWith('Bearer ')) {
      const bearer = authHeader.slice(7).trim();
      const rec = oneDriveSessions.get(bearer);
      if (rec) return { token: bearer, record: rec, viaBearer: true };
    }
    const cookies = parseCookies(req);
    const sid = cookies[ONEDRIVE_COOKIE_NAME];
    if (sid) {
      const rec = oneDriveSessions.get(sid);
      if (rec) return { token: sid, record: rec, viaBearer: false };
    }
    return null;
  }

  function verifyMutationCsrf(req: Request, viaBearer: boolean): boolean {
    if (viaBearer) return true;
    const xrw = req.headers['x-requested-with'];
    if (xrw === 'XMLHttpRequest') return true;
    const origin = req.headers.origin;
    const expectedHost = (
      req.headers['x-forwarded-host']?.toString().split(',')[0]?.trim() ||
      req.get('host') ||
      ''
    ).toLowerCase();
    if (!origin || !expectedHost) return false;
    try {
      return new URL(origin).host.toLowerCase() === expectedHost;
    } catch {
      return false;
    }
  }

  function setOneDriveCookie(res: Response, sid: string) {
    res.setHeader(
      'Set-Cookie',
      `${ONEDRIVE_COOKIE_NAME}=${encodeURIComponent(sid)}; Path=/; HttpOnly; Secure; SameSite=None; Partitioned; Max-Age=2592000`,
    );
  }

  function clearOneDriveCookie(res: Response) {
    res.setHeader(
      'Set-Cookie',
      `${ONEDRIVE_COOKIE_NAME}=; Path=/; HttpOnly; Secure; SameSite=None; Partitioned; Max-Age=0`,
    );
  }

  async function ensureFreshOneDriveToken(
    record: OneDriveSessionRecord,
  ): Promise<string> {
    if (record.accessToken && Date.now() < record.expiresAt - 90_000) {
      return record.accessToken;
    }
    if (!record.refreshToken) {
      throw new Error('ONEDRIVE_REAUTH_REQUIRED');
    }
    const cfg = getOneDriveConfig();
    if (!cfg.configured) {
      throw new Error('ONEDRIVE_NOT_CONFIGURED');
    }
    const tokenParams = new URLSearchParams({
      client_id: cfg.clientId,
      grant_type: 'refresh_token',
      refresh_token: record.refreshToken,
      scope: ONEDRIVE_SCOPES,
    });
    if (cfg.clientSecret) {
      tokenParams.set('client_secret', cfg.clientSecret);
    }
    const tokenRes = await fetch(
      `https://login.microsoftonline.com/${cfg.tenant}/oauth2/v2.0/token`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: tokenParams.toString(),
        signal: AbortSignal.timeout(10_000),
      },
    );
    if (!tokenRes.ok) {
      throw new Error('ONEDRIVE_REAUTH_REQUIRED');
    }
    const tokenJson = (await tokenRes.json()) as {
      access_token?: string;
      refresh_token?: string;
      expires_in?: number;
    };
    if (!tokenJson.access_token) {
      throw new Error('ONEDRIVE_REAUTH_REQUIRED');
    }
    record.accessToken = tokenJson.access_token;
    if (tokenJson.refresh_token) {
      record.refreshToken = tokenJson.refresh_token;
    }
    record.expiresAt = Date.now() + Math.max(300, Number(tokenJson.expires_in) || 3600) * 1000;
    return record.accessToken;
  }

  function safeScriptJson(value: unknown): string {
    return JSON.stringify(value)
      .replace(/</g, '\\u003c')
      .replace(/>/g, '\\u003e')
      .replace(/&/g, '\\u0026');
  }

  app.get('/api/onedrive/status', (req: Request, res: Response) => {
    const cfg = getOneDriveConfig();
    const redirectUri = getOneDriveRedirectUri(req);
    const session = extractOneDriveSession(req);
    res.json({
      configured: cfg.configured,
      connected: Boolean(session),
      redirectUri,
      account: session?.record.account ?? null,
      lastBackupAt: session?.record.lastBackupAt ?? null,
      lastBackupSize: session?.record.lastBackupSize ?? null,
    });
  });

  app.get('/api/onedrive/auth-url', (req: Request, res: Response) => {
    const cfg = getOneDriveConfig();
    const redirectUri = getOneDriveRedirectUri(req);
    if (!cfg.configured) {
      res.status(503).json({
        error: '尚未配置 ONEDRIVE_CLIENT_ID，请先在微软应用注册中心创建免费应用并填入环境变量。',
        redirectUri,
      });
      return;
    }

    pruneExpiredOneDriveMaps();
    const state = crypto.randomBytes(24).toString('base64url');
    const codeVerifier = crypto.randomBytes(32).toString('base64url');
    const codeChallenge = crypto
      .createHash('sha256')
      .update(codeVerifier)
      .digest('base64url');

    pendingOAuthStates.set(state, {
      codeVerifier,
      redirectUri,
      createdAt: Date.now(),
    });

    const params = new URLSearchParams({
      client_id: cfg.clientId,
      response_type: 'code',
      redirect_uri: redirectUri,
      response_mode: 'query',
      scope: ONEDRIVE_SCOPES,
      state,
      code_challenge: codeChallenge,
      code_challenge_method: 'S256',
      prompt: 'select_account',
    });

    const url = `https://login.microsoftonline.com/${cfg.tenant}/oauth2/v2.0/authorize?${params.toString()}`;
    res.json({ url, redirectUri });
  });

  const handleOneDriveCallback = async (req: Request, res: Response) => {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');

    const renderCallbackPage = (
      payload: Record<string, unknown>,
      heading: string,
      detail: string,
    ) => {
      res.send(`<!doctype html>
<html lang="zh-CN">
<head><meta charset="utf-8" /><meta name="viewport" content="width=device-width,initial-scale=1" /><title>OneDrive 授权</title></head>
<body style="font-family:-apple-system,BlinkMacSystemFont,sans-serif;background:#F6F8FA;color:#0F1C34;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;padding:20px;text-align:center;">
  <div style="max-width:340px;background:#fff;border-radius:20px;padding:24px;box-shadow:0 8px 30px rgba(15,28,52,0.08);">
    <h2 style="margin:0 0 8px;font-size:18px;">${heading}</h2>
    <p style="margin:0;font-size:13px;color:#475569;line-height:1.5;">${detail}</p>
  </div>
  <script>
    (function () {
      var msg = ${safeScriptJson(payload)};
      try {
        if (window.opener) {
          window.opener.postMessage(msg, '*');
          setTimeout(function () { window.close(); }, 350);
          return;
        }
      } catch (e) {}
      if (msg.type === 'ONEDRIVE_OAUTH_SUCCESS') {
        setTimeout(function () { window.location.href = '/'; }, 600);
      }
    })();
  </script>
</body>
</html>`);
    };

    try {
      const oauthError = typeof req.query.error === 'string' ? req.query.error : '';
      if (oauthError) {
        renderCallbackPage(
          { type: 'ONEDRIVE_OAUTH_ERROR', error: '微软授权已取消或未完成，请重试。' },
          '未完成 OneDrive 登录',
          '你可以关闭此窗口并返回钻石棒球俱乐部。',
        );
        return;
      }

      const code = typeof req.query.code === 'string' ? req.query.code.trim() : '';
      const state = typeof req.query.state === 'string' ? req.query.state.trim() : '';
      const pending = state ? pendingOAuthStates.get(state) : undefined;
      if (state) pendingOAuthStates.delete(state);

      if (!code || !pending || Date.now() - pending.createdAt > STATE_TTL_MS) {
        renderCallbackPage(
          { type: 'ONEDRIVE_OAUTH_ERROR', error: '授权状态已过期，请重新点击绑定 OneDrive。' },
          '授权状态已过期',
          '请关闭窗口后重新点击“绑定 OneDrive”。',
        );
        return;
      }

      const cfg = getOneDriveConfig();
      if (!cfg.configured) {
        renderCallbackPage(
          { type: 'ONEDRIVE_OAUTH_ERROR', error: '服务器尚未配置 OneDrive 应用密钥。' },
          '尚未完成配置',
          '请先配置 ONEDRIVE_CLIENT_ID 环境变量。',
        );
        return;
      }

      const tokenParams = new URLSearchParams({
        client_id: cfg.clientId,
        grant_type: 'authorization_code',
        code,
        redirect_uri: pending.redirectUri,
        code_verifier: pending.codeVerifier,
        scope: ONEDRIVE_SCOPES,
      });
      if (cfg.clientSecret) {
        tokenParams.set('client_secret', cfg.clientSecret);
      }

      const tokenRes = await fetch(
        `https://login.microsoftonline.com/${cfg.tenant}/oauth2/v2.0/token`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: tokenParams.toString(),
          signal: AbortSignal.timeout(10_000),
        },
      );

      if (!tokenRes.ok) {
        renderCallbackPage(
          {
            type: 'ONEDRIVE_OAUTH_ERROR',
            error: '微软令牌交换失败，请检查回调地址和 Client ID/Secret 是否匹配。',
          },
          'OneDrive 连接失败',
          '请检查微软应用配置中的回调地址与环境变量是否正确。',
        );
        return;
      }

      const tokenJson = (await tokenRes.json()) as {
        access_token?: string;
        refresh_token?: string;
        expires_in?: number;
      };
      if (!tokenJson.access_token) {
        throw new Error('MISSING_ACCESS_TOKEN');
      }

      const meRes = await fetch('https://graph.microsoft.com/v1.0/me', {
        headers: { Authorization: `Bearer ${tokenJson.access_token}` },
        signal: AbortSignal.timeout(8_000),
      });
      const meJson = meRes.ok
        ? ((await meRes.json()) as {
            id?: string;
            displayName?: string;
            mail?: string;
            userPrincipalName?: string;
          })
        : {};

      const account = {
        id: String(meJson.id || 'ms-user').slice(0, 80),
        displayName: String(meJson.displayName || 'OneDrive 家长账号').slice(0, 60),
        email: String(meJson.mail || meJson.userPrincipalName || '').slice(0, 100),
      };

      const sessionToken = crypto.randomBytes(32).toString('hex');
      oneDriveSessions.set(sessionToken, {
        accessToken: tokenJson.access_token,
        refreshToken: tokenJson.refresh_token,
        expiresAt:
          Date.now() + Math.max(300, Number(tokenJson.expires_in) || 3600) * 1000,
        account,
        createdAt: Date.now(),
      });

      setOneDriveCookie(res, sessionToken);
      renderCallbackPage(
        { type: 'ONEDRIVE_OAUTH_SUCCESS', sessionToken, account },
        'OneDrive 绑定成功',
        '正在返回钻石棒球俱乐部并开启自动同步…',
      );
    } catch {
      renderCallbackPage(
        { type: 'ONEDRIVE_OAUTH_ERROR', error: '连接 OneDrive 时出现网络异常，请稍后重试。' },
        '连接异常',
        '请关闭此窗口后重试。',
      );
    }
  };

  app.get(['/auth/onedrive/callback', '/auth/onedrive/callback/'], handleOneDriveCallback);

  app.post(
    '/api/onedrive/backup',
    express.json({ limit: '6mb' }),
    async (req: Request, res: Response) => {
      const session = extractOneDriveSession(req);
      if (!session) {
        res.status(401).json({ error: '尚未登录 OneDrive，请先重新绑定。' });
        return;
      }
      if (!verifyMutationCsrf(req, session.viaBearer)) {
        res.status(403).json({ error: '请求来源校验失败。' });
        return;
      }

      const body = req.body as { backup?: unknown };
      if (!body?.backup || typeof body.backup !== 'object' || Array.isArray(body.backup)) {
        res.status(400).json({ error: '备份数据格式无效。' });
        return;
      }

      try {
        const accessToken = await ensureFreshOneDriveToken(session.record);
        const serialized = JSON.stringify(body.backup);
        const uploadUrl = `https://graph.microsoft.com/v1.0/me/drive/special/approot:/${encodeURIComponent(
          ONEDRIVE_BACKUP_FILENAME,
        )}:/content`;

        const uploadRes = await fetch(uploadUrl, {
          method: 'PUT',
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/json; charset=utf-8',
          },
          body: serialized,
          signal: AbortSignal.timeout(15_000),
        });

        if (uploadRes.status === 401) {
          oneDriveSessions.delete(session.token);
          clearOneDriveCookie(res);
          res.status(401).json({ error: 'OneDrive 授权已失效，请重新登录绑定。' });
          return;
        }
        if (!uploadRes.ok) {
          res.status(502).json({ error: '上传备份到 OneDrive 失败，请稍后重试。' });
          return;
        }

        const uploadedMeta = (await uploadRes.json()) as {
          size?: number;
          lastModifiedDateTime?: string;
        };
        const syncedAt = Date.now();
        session.record.lastBackupAt = syncedAt;
        session.record.lastBackupSize =
          typeof uploadedMeta.size === 'number'
            ? uploadedMeta.size
            : Buffer.byteLength(serialized, 'utf8');

        res.json({
          ok: true,
          syncedAt,
          size: session.record.lastBackupSize,
          fileName: ONEDRIVE_BACKUP_FILENAME,
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : '';
        if (msg === 'ONEDRIVE_REAUTH_REQUIRED') {
          oneDriveSessions.delete(session.token);
          clearOneDriveCookie(res);
          res.status(401).json({ error: 'OneDrive 登录已过期，请重新绑定。' });
          return;
        }
        res.status(502).json({ error: '连接 OneDrive 同步服务失败，本地数据已安全保存。' });
      }
    },
  );

  app.get('/api/onedrive/backup', async (req: Request, res: Response) => {
    const session = extractOneDriveSession(req);
    if (!session) {
      res.status(401).json({ error: '尚未登录 OneDrive，请先绑定。' });
      return;
    }

    try {
      const accessToken = await ensureFreshOneDriveToken(session.record);
      const itemBaseUrl = `https://graph.microsoft.com/v1.0/me/drive/special/approot:/${encodeURIComponent(
        ONEDRIVE_BACKUP_FILENAME,
      )}`;

      const metaRes = await fetch(itemBaseUrl, {
        headers: { Authorization: `Bearer ${accessToken}` },
        signal: AbortSignal.timeout(10_000),
      });

      if (metaRes.status === 404) {
        res.json({ exists: false });
        return;
      }
      if (metaRes.status === 401) {
        oneDriveSessions.delete(session.token);
        clearOneDriveCookie(res);
        res.status(401).json({ error: 'OneDrive 授权已失效，请重新登录。' });
        return;
      }
      if (!metaRes.ok) {
        res.status(502).json({ error: '读取 OneDrive 备份信息失败。' });
        return;
      }

      const meta = (await metaRes.json()) as {
        size?: number;
        lastModifiedDateTime?: string;
      };

      const contentRes = await fetch(`${itemBaseUrl}:/content`, {
        headers: { Authorization: `Bearer ${accessToken}` },
        signal: AbortSignal.timeout(15_000),
      });
      if (!contentRes.ok) {
        res.status(502).json({ error: '下载 OneDrive 备份内容失败。' });
        return;
      }

      const rawText = await contentRes.text();
      const parsed = JSON.parse(rawText) as Record<string, unknown>;
      const modifiedMs = meta.lastModifiedDateTime
        ? Date.parse(meta.lastModifiedDateTime)
        : Date.now();
      session.record.lastBackupAt = Number.isFinite(modifiedMs) ? modifiedMs : Date.now();
      session.record.lastBackupSize =
        typeof meta.size === 'number' ? meta.size : Buffer.byteLength(rawText, 'utf8');

      res.json({
        exists: true,
        lastModifiedDateTime: meta.lastModifiedDateTime ?? null,
        size: session.record.lastBackupSize,
        backup: parsed,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg === 'ONEDRIVE_REAUTH_REQUIRED') {
        oneDriveSessions.delete(session.token);
        clearOneDriveCookie(res);
        res.status(401).json({ error: 'OneDrive 登录已过期，请重新绑定。' });
        return;
      }
      res.status(502).json({ error: '从 OneDrive 读取备份失败，请稍后重试。' });
    }
  });

  app.post('/api/onedrive/disconnect', (req: Request, res: Response) => {
    const session = extractOneDriveSession(req);
    if (session && !verifyMutationCsrf(req, session.viaBearer)) {
      res.status(403).json({ error: '请求来源校验失败。' });
      return;
    }
    if (session) {
      oneDriveSessions.delete(session.token);
    }
    clearOneDriveCookie(res);
    res.json({ ok: true });
  });

  app.get('/api/youtube-mechanics', async (req: Request, res: Response) => {
    try {
      const rawLimit = typeof req.query.limit === 'string' ? Number.parseInt(req.query.limit, 10) : 8;
      const limit = Number.isFinite(rawLimit) ? Math.min(Math.max(rawLimit, 1), 12) : 8;
      const force = req.query.force === '1';

      const rawRotate = typeof req.query.rotate === 'string' ? Number.parseInt(req.query.rotate, 10) : 0;
      const rotateOffset = Number.isFinite(rawRotate) && rawRotate >= 0 ? rawRotate % 50 : 0;

      const excludeSet = new Set<string>();
      if (typeof req.query.excludeIds === 'string' && req.query.excludeIds.length > 0) {
        const parts = req.query.excludeIds.split(',').slice(0, 50);
        for (const id of parts) {
          const trimmed = id.trim();
          if (VIDEO_ID_RE.test(trimmed)) {
            excludeSet.add(trimmed);
          }
        }
      }

      const { items: allItems, fromCache } = await fetchAllAllowedFeeds(force);

      if (allItems.length === 0) {
        res.status(503).json({
          error: '暂时无法连接 YouTube 频道源，请稍后重试。',
          items: [],
        });
        return;
      }

      const selected = selectBalancedItems(allItems, excludeSet, limit, rotateOffset);

      res.json({
        syncedAt: Date.now(),
        fromCache,
        totalPool: allItems.length,
        channels: ALLOWED_CHANNELS.map((c) => c.name),
        items: selected,
      });
    } catch {
      res.status(500).json({
        error: '同步 YouTube 视频列表失败，请稍后再试。',
        items: [],
      });
    }
  });

  // Helper: fetch real YouTube MLB videoRenderer results from hardcoded youtube.com host only
  async function searchYouTubeMlbVideos(params: {
    query: string;
    label: string;
    team: string;
    starId: string;
    category: 'hitting' | 'pitching';
    limit: number;
  }): Promise<{ items: (SyncedProBreakdown & { starId?: string })[]; searchUrl: string }> {
    const ytUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(params.query)}`;
    const response = await fetch(ytUrl, {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
        'Accept-Language': 'en-US,en;q=0.9',
      },
      signal: AbortSignal.timeout(8000),
    });

    if (!response.ok) {
      throw new Error(`YouTube HTTP ${response.status}`);
    }

    const html = await response.text();
    const syncedAt = Date.now();
    const todayIso = new Date(syncedAt).toISOString().slice(0, 10);
    const results: (SyncedProBreakdown & { starId?: string })[] = [];
    const seenIds = new Set<string>();
    const rendererRe =
      /"videoRenderer":\{"videoId":"([A-Za-z0-9_-]{11})"[\s\S]*?"title":\{"runs":\[\{"text":"([^"\\]*(?:\\.[^"\\]*)*)"\}\]/g;

    let match: RegExpExecArray | null;
    while ((match = rendererRe.exec(html)) !== null && results.length < params.limit) {
      const videoId = match[1];
      if (!VIDEO_ID_RE.test(videoId) || seenIds.has(videoId)) continue;
      let rawTitle = match[2];
      try {
        rawTitle = JSON.parse(`"${rawTitle}"`) as string;
      } catch {
        // keep rawTitle
      }
      const cleanTitle = decodeXmlEntities(rawTitle).slice(0, 110);
      if (!cleanTitle || EXCLUDED_TOPIC_RE.test(cleanTitle)) continue;
      seenIds.add(videoId);

      const category = classifyCategory(cleanTitle, params.category);
      results.push({
        id: `yt-star-${videoId}`,
        starId: params.starId || undefined,
        player: params.label,
        team: params.team || 'MLB',
        category,
        title: cleanTitle,
        subtitle: `${params.label} · MLB 比赛与动作集锦 · YouTube`,
        duration: 'YouTube HD',
        youtubeId: videoId,
        channel: 'MLB YouTube',
        isNew: true,
        publishedAt: todayIso,
        source: 'youtube-sync',
        syncedAt,
        image: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
        fallbackImage:
          category === 'pitching'
            ? '/src/assets/images/pitching_drill_hero_1796297423165.jpg'
            : '/src/assets/images/pro_batter_mechanics_1796297423222.jpg',
        phases: buildPhases(category),
      });
    }

    return { items: results, searchUrl: ytUrl };
  }

  // Search real YouTube MLB mechanics / highlights for ANY MLB star
  app.get('/api/mlb-star-videos', async (req: Request, res: Response) => {
    try {
      const rawName = (
        (typeof req.query.q === 'string' && req.query.q.trim()) ||
        (typeof req.query.nameEn === 'string' && req.query.nameEn.trim()) ||
        (typeof req.query.nameCn === 'string' && req.query.nameCn.trim()) ||
        ''
      ).slice(0, 60);
      const rawLabel = (
        (typeof req.query.label === 'string' && req.query.label.trim()) ||
        (typeof req.query.nameCn === 'string' && req.query.nameCn.trim()) ||
        rawName
      ).slice(0, 40);
      const rawTeam = typeof req.query.team === 'string' ? req.query.team.trim().slice(0, 32) : 'MLB';
      const rawStarId = typeof req.query.starId === 'string' ? req.query.starId.trim().slice(0, 64) : '';
      const rawCat: 'hitting' | 'pitching' =
        req.query.category === 'pitching' ? 'pitching' : 'hitting';

      if (!rawName) {
        res.status(400).json({ error: '请输入 MLB 球星名字。', items: [] });
        return;
      }

      const primarySuffix =
        rawCat === 'pitching'
          ? 'MLB pitching highlights mechanics'
          : 'MLB swing highlights mechanics';
      let fetched = await searchYouTubeMlbVideos({
        query: `${rawName} ${primarySuffix}`,
        label: rawLabel || rawName,
        team: rawTeam,
        starId: rawStarId,
        category: rawCat,
        limit: 4,
      });

      if (fetched.items.length === 0) {
        fetched = await searchYouTubeMlbVideos({
          query: `${rawName} MLB baseball highlights`,
          label: rawLabel || rawName,
          team: rawTeam,
          starId: rawStarId,
          category: rawCat,
          limit: 4,
        });
      }

      res.json({
        syncedAt: Date.now(),
        items: fetched.items,
        searchUrl: fetched.searchUrl,
      });
    } catch {
      res.status(503).json({
        error: '暂时无法连接 YouTube 搜索该球星视频，请稍后再试。',
        items: [],
      });
    }
  });

  // Live MLB Official Player Card API (statsapi.mlb.com + official MLB headshots + latest match video)
  const MLB_STAR_CARD_CACHE = new Map<
    string,
    { expiresAt: number; data: Record<string, unknown> }
  >();

  function feetInchesToCm(heightStr?: string): number | null {
    if (typeof heightStr !== 'string') return null;
    const m = heightStr.match(/(\d+)\s*'\s*(\d+)/);
    if (!m) return null;
    const totalInches = Number(m[1]) * 12 + Number(m[2]);
    if (!Number.isFinite(totalInches) || totalInches <= 0) return null;
    return Math.round(totalInches * 2.54);
  }

  function formatBatsThrowsCn(batCode?: string, pitchCode?: string): string {
    const pitchLabel =
      pitchCode === 'L' ? '左投' : pitchCode === 'S' ? '左右投' : '右投';
    const batLabel =
      batCode === 'L' ? '左打' : batCode === 'S' ? '左右开弓' : '右打';
    return `${pitchLabel}${batLabel}`;
  }

  app.get('/api/mlb-star-card', async (req: Request, res: Response) => {
    try {
      const rawNameEn =
        typeof req.query.nameEn === 'string'
          ? req.query.nameEn.replace(/[^a-zA-Z0-9 .'\-]/g, '').trim().slice(0, 60)
          : '';
      const rawLabel =
        typeof req.query.nameCn === 'string'
          ? req.query.nameCn.trim().slice(0, 40)
          : rawNameEn;
      const rawStarId =
        typeof req.query.starId === 'string'
          ? req.query.starId.trim().slice(0, 64)
          : '';
      const rawCat: 'hitting' | 'pitching' =
        req.query.category === 'pitching' ? 'pitching' : 'hitting';
      const parsedMlbId =
        typeof req.query.mlbId === 'string' && /^\d{1,8}$/.test(req.query.mlbId.trim())
          ? Number(req.query.mlbId.trim())
          : null;

      if (!rawNameEn && !parsedMlbId) {
        res.status(400).json({ error: '缺少 MLB 球星英文名或编号。' });
        return;
      }

      const cacheKey = `${parsedMlbId ?? rawNameEn.toLowerCase()}:${rawCat}`;
      const cached = MLB_STAR_CARD_CACHE.get(cacheKey);
      if (cached && cached.expiresAt > Date.now()) {
        res.json(cached.data);
        return;
      }

      let personId = parsedMlbId;
      if (!personId) {
        const searchUrl = `https://statsapi.mlb.com/api/v1/people/search?names=${encodeURIComponent(rawNameEn)}&hydrate=currentTeam`;
        const searchRes = await fetch(searchUrl, {
          signal: AbortSignal.timeout(8000),
        });
        if (!searchRes.ok) {
          throw new Error(`MLB search HTTP ${searchRes.status}`);
        }
        const searchJson = (await searchRes.json()) as {
          people?: { id: number; fullName?: string; active?: boolean }[];
        };
        const people = Array.isArray(searchJson.people) ? searchJson.people : [];
        const exact =
          people.find(
            (p) =>
              p.fullName?.toLowerCase() === rawNameEn.toLowerCase(),
          ) ??
          people.find((p) => p.active) ??
          people[0];
        if (!exact?.id || !Number.isInteger(exact.id)) {
          res.status(404).json({ error: '未在 MLB 官方球员库中检索到该球员。' });
          return;
        }
        personId = exact.id;
      }

      const detailUrl = `https://statsapi.mlb.com/api/v1/people/${personId}?hydrate=currentTeam,stats(group=%5Bhitting,pitching%5D,type=%5ByearByYear,gameLog,career%5D)`;
      const detailRes = await fetch(detailUrl, {
        signal: AbortSignal.timeout(8000),
      });
      if (!detailRes.ok) {
        throw new Error(`MLB detail HTTP ${detailRes.status}`);
      }
      const detailJson = (await detailRes.json()) as {
        people?: Array<{
          id: number;
          fullName?: string;
          primaryNumber?: string;
          currentAge?: number;
          birthDate?: string;
          birthCountry?: string;
          height?: string;
          weight?: number;
          active?: boolean;
          mlbDebutDate?: string;
          currentTeam?: { id?: number; name?: string };
          primaryPosition?: { abbreviation?: string; name?: string };
          batSide?: { code?: string };
          pitchHand?: { code?: string };
          stats?: Array<{
            group?: { displayName?: string };
            type?: { displayName?: string };
            splits?: Array<{
              season?: string;
              date?: string;
              isWin?: boolean;
              isHome?: boolean;
              opponent?: { name?: string };
              team?: { name?: string };
              game?: { gamePk?: number };
              stat?: Record<string, unknown>;
            }>;
          }>;
        }>;
      };

      const person = detailJson.people?.[0];
      if (!person) {
        res.status(404).json({ error: '未找到该 MLB 球员资料。' });
        return;
      }

      const statsList = Array.isArray(person.stats) ? person.stats : [];
      const findSplits = (group: string, type: string) =>
        statsList.find(
          (s) =>
            s.group?.displayName?.toLowerCase() === group &&
            s.type?.displayName?.toLowerCase() === type,
        )?.splits ?? [];

      const hitSeasons = findSplits('hitting', 'yearbyyear');
      const pitchSeasons = findSplits('pitching', 'yearbyyear');
      const hitLogs = findSplits('hitting', 'gamelog');
      const pitchLogs = findSplits('pitching', 'gamelog');
      const hitCareer = findSplits('hitting', 'career')[0];
      const pitchCareer = findSplits('pitching', 'career')[0];

      const latestHitSeason = hitSeasons[hitSeasons.length - 1];
      const latestPitchSeason = pitchSeasons[pitchSeasons.length - 1];

      const formatHittingBlock = (
        split: { season?: string; stat?: Record<string, unknown> } | undefined,
        fallbackCareer?: { stat?: Record<string, unknown> },
      ) => {
        const src = split?.stat ?? fallbackCareer?.stat;
        if (!src) return null;
        return {
          season: split?.season ? `${split.season} 赛季` : '职业生涯',
          games: Number(src.gamesPlayed ?? 0),
          avg: String(src.avg ?? '.000'),
          homeRuns: Number(src.homeRuns ?? 0),
          rbi: Number(src.rbi ?? 0),
          ops: String(src.ops ?? '.000'),
          stolenBases: Number(src.stolenBases ?? 0),
        };
      };

      const formatPitchingBlock = (
        split: { season?: string; stat?: Record<string, unknown> } | undefined,
        fallbackCareer?: { stat?: Record<string, unknown> },
      ) => {
        const src = split?.stat ?? fallbackCareer?.stat;
        if (!src) return null;
        return {
          season: split?.season ? `${split.season} 赛季` : '职业生涯',
          games: Number(src.gamesPlayed ?? 0),
          era: String(src.era ?? '0.00'),
          wins: Number(src.wins ?? 0),
          losses: Number(src.losses ?? 0),
          strikeOuts: Number(src.strikeOuts ?? 0),
          whip: String(src.whip ?? '0.00'),
          inningsPitched: String(src.inningsPitched ?? '0.0'),
        };
      };

      const hittingStats = formatHittingBlock(latestHitSeason, hitCareer);
      const pitchingStats = formatPitchingBlock(latestPitchSeason, pitchCareer);

      // Pick the most recent game log (prefer pitching log for pitchers, otherwise latest date)
      const latestHitLog = hitLogs[hitLogs.length - 1];
      const latestPitchLog = pitchLogs[pitchLogs.length - 1];
      let latestLog = latestHitLog;
      if (rawCat === 'pitching' && latestPitchLog) {
        latestLog = latestPitchLog;
      } else if (
        latestPitchLog &&
        (!latestHitLog || (latestPitchLog.date ?? '') > (latestHitLog.date ?? ''))
      ) {
        latestLog = latestPitchLog;
      }

      const lastGame = latestLog
        ? {
            date: latestLog.date ?? '',
            opponent: latestLog.opponent?.name ?? 'MLB 对手',
            isHome: Boolean(latestLog.isHome),
            isWin:
              typeof latestLog.isWin === 'boolean' ? latestLog.isWin : null,
            summary: String(latestLog.stat?.summary ?? '').trim() || '出场完成比赛',
          }
        : null;

      // Fetch next scheduled game for active MLB team (hardcoded statsapi.mlb.com host)
      let nextGame: {
        date: string;
        gameDateIso: string;
        opponent: string;
        isHome: boolean;
        venue: string;
        gameTypeLabel: string;
      } | null = null;

      const teamId = person.currentTeam?.id;
      if (person.active && typeof teamId === 'number' && Number.isInteger(teamId) && teamId > 0) {
        try {
          const today = new Date();
          const startDate = today.toISOString().slice(0, 10);
          const future = new Date(today.getTime() + 180 * 24 * 60 * 60 * 1000);
          const endDate = future.toISOString().slice(0, 10);
          const schedUrl = `https://statsapi.mlb.com/api/v1/schedule?sportId=1&teamId=${teamId}&startDate=${startDate}&endDate=${endDate}`;
          const schedRes = await fetch(schedUrl, {
            signal: AbortSignal.timeout(6000),
          });
          if (schedRes.ok) {
            const schedJson = (await schedRes.json()) as {
              dates?: Array<{
                date?: string;
                games?: Array<{
                  gameDate?: string;
                  gameType?: string;
                  status?: { abstractGameState?: string };
                  venue?: { name?: string };
                  teams?: {
                    away?: { team?: { id?: number; name?: string } };
                    home?: { team?: { id?: number; name?: string } };
                  };
                }>;
              }>;
            };
            const upcomingDate = (schedJson.dates ?? []).find((d) =>
              (d.games ?? []).some(
                (g) => g.status?.abstractGameState !== 'Final',
              ),
            );
            const g = upcomingDate?.games?.find(
              (item) => item.status?.abstractGameState !== 'Final',
            );
            if (g && upcomingDate?.date) {
              const isHome = g.teams?.home?.team?.id === teamId;
              const oppName = isHome
                ? g.teams?.away?.team?.name ?? '待定对手'
                : g.teams?.home?.team?.name ?? '待定对手';
              const gt = g.gameType;
              const gameTypeLabel =
                gt === 'S'
                  ? '春训热身赛'
                  : gt === 'P' || gt === 'F' || gt === 'D' || gt === 'L' || gt === 'W'
                    ? '季后赛'
                    : '常规赛';
              nextGame = {
                date: upcomingDate.date,
                gameDateIso: g.gameDate ?? upcomingDate.date,
                opponent: oppName,
                isHome,
                venue: g.venue?.name ?? '',
                gameTypeLabel,
              };
            }
          }
        } catch {
          // Non-blocking: schedule fallback renders gracefully
        }
      }

      // Fetch latest game / highlight YouTube clip in parallel best-effort
      let latestGameVideo: (SyncedProBreakdown & { starId?: string }) | null = null;
      try {
        const videoQuery = lastGame?.date
          ? `${person.fullName || rawNameEn} ${lastGame.opponent} ${lastGame.date.slice(0, 4)} MLB highlights`
          : `${person.fullName || rawNameEn} MLB highlights`;
        const yt = await searchYouTubeMlbVideos({
          query: videoQuery,
          label: rawLabel || person.fullName || rawNameEn,
          team: person.currentTeam?.name || 'MLB',
          starId: rawStarId,
          category: rawCat,
          limit: 1,
        });
        latestGameVideo = yt.items[0] ?? null;
        if (!latestGameVideo) {
          const ytBroad = await searchYouTubeMlbVideos({
            query: `${person.fullName || rawNameEn} MLB highlights`,
            label: rawLabel || person.fullName || rawNameEn,
            team: person.currentTeam?.name || 'MLB',
            starId: rawStarId,
            category: rawCat,
            limit: 1,
          });
          latestGameVideo = ytBroad.items[0] ?? null;
        }
      } catch {
        // Non-blocking: card still renders without video
      }

      // Resolve a verified real player portrait photo:
      // During MLB offseason/CBA photo blackouts, img.mlbstatic.com serves a generic 37KB home-plate PNG
      // for active MLBPA players while keeping JPEG headshots for retired players.
      // Strategy: 1) ESPN official MLB cutout PNG (real portraits for active players),
      //           2) img.mlbstatic.com verified non-placeholder photo (works great for retired players),
      //           3) Wikipedia REST summary portrait thumbnail.
      const resolveVerifiedHeadshot = async (): Promise<string> => {
        const targetName = (person.fullName || rawNameEn).trim();
        const normalizeName = (s: string) =>
          s
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .toLowerCase()
            .replace(/[^a-z0-9 ]/g, '')
            .trim();
        const targetNorm = normalizeName(targetName);

        // 1. ESPN Official MLB Cutout Headshot (hardcoded trusted ESPN hosts)
        try {
          const espnSearchUrl = `https://site.web.api.espn.com/apis/common/v3/search?query=${encodeURIComponent(targetName)}&limit=5&type=player&sport=baseball&league=mlb`;
          const espnRes = await fetch(espnSearchUrl, {
            signal: AbortSignal.timeout(5000),
          });
          if (espnRes.ok) {
            const espnJson = (await espnRes.json()) as {
              items?: Array<{ id?: string; displayName?: string }>;
            };
            const items = Array.isArray(espnJson.items) ? espnJson.items : [];
            const matched =
              items.find((i) => normalizeName(i.displayName ?? '') === targetNorm) ??
              items.find((i) => {
                const dn = normalizeName(i.displayName ?? '');
                return dn && (dn.includes(targetNorm) || targetNorm.includes(dn));
              });
            const espnId = matched?.id?.trim() ?? '';
            if (/^\d{1,10}$/.test(espnId)) {
              const espnHeadshot = `https://a.espncdn.com/i/headshots/mlb/players/full/${espnId}.png`;
              const headRes = await fetch(espnHeadshot, {
                method: 'HEAD',
                signal: AbortSignal.timeout(4000),
              });
              const len = Number(headRes.headers.get('content-length') ?? 0);
              if (headRes.ok && len > 5000) {
                return espnHeadshot;
              }
            }
          }
        } catch {
          // Fall through to MLB CDN / Wikipedia
        }

        // 2. MLB Static Headshot (only accept if it is NOT the generic 37312-byte PNG placeholder)
        const mlbHeadshot = `https://img.mlbstatic.com/mlb-photos/image/upload/w_426,q_auto:best/v1/people/${person.id}/headshot/67/current`;
        try {
          const mlbHead = await fetch(mlbHeadshot, {
            method: 'HEAD',
            signal: AbortSignal.timeout(4000),
          });
          const ct = (mlbHead.headers.get('content-type') ?? '').toLowerCase();
          const len = Number(mlbHead.headers.get('content-length') ?? 0);
          const isGenericPlaceholder = ct.includes('image/png') && len === 37312;
          if (mlbHead.ok && len > 5000 && !isGenericPlaceholder) {
            return mlbHeadshot;
          }
        } catch {
          // Fall through to Wikipedia
        }

        // 3. Wikipedia REST API Portrait Thumbnail (hardcoded en.wikipedia.org host)
        try {
          const wikiSlug = encodeURIComponent(targetName.replace(/\s+/g, '_'));
          const wikiRes = await fetch(
            `https://en.wikipedia.org/api/rest_v1/page/summary/${wikiSlug}`,
            {
              headers: { 'User-Agent': 'DiamondBaseballClub/1.0' },
              signal: AbortSignal.timeout(4000),
            },
          );
          if (wikiRes.ok) {
            const wikiJson = (await wikiRes.json()) as {
              thumbnail?: { source?: string };
            };
            const thumb = wikiJson.thumbnail?.source ?? '';
            if (/^https:\/\/(upload|thumb)\.wikimedia\.org\//i.test(thumb)) {
              return thumb;
            }
          }
        } catch {
          // Fall back cleanly to empty string so card shows jersey badge
        }

        return '';
      };

      const headshotUrl = await resolveVerifiedHeadshot();

      const heightCm = feetInchesToCm(person.height);
      const weightKg =
        typeof person.weight === 'number' && Number.isFinite(person.weight)
          ? Math.round(person.weight * 0.453592)
          : null;

      const cardPayload = {
        mlbId: person.id,
        fullName: person.fullName ?? rawNameEn,
        headshotUrl,
        active: Boolean(person.active),
        primaryNumber: person.primaryNumber ?? '',
        clubNameEn: person.currentTeam?.name ?? '',
        positionAbbr: person.primaryPosition?.abbreviation ?? '',
        positionNameEn: person.primaryPosition?.name ?? '',
        batsThrowsCn: formatBatsThrowsCn(
          person.batSide?.code,
          person.pitchHand?.code,
        ),
        age: typeof person.currentAge === 'number' ? person.currentAge : null,
        heightImperial: person.height ?? '',
        heightCm,
        weightKg,
        birthCountry: person.birthCountry ?? '',
        mlbDebutDate: person.mlbDebutDate ?? '',
        hittingStats,
        pitchingStats,
        lastGame,
        nextGame,
        latestGameVideo,
        fetchedAt: Date.now(),
      };

      if (MLB_STAR_CARD_CACHE.size >= 100) {
        const firstKey = MLB_STAR_CARD_CACHE.keys().next().value;
        if (firstKey) MLB_STAR_CARD_CACHE.delete(firstKey);
      }
      MLB_STAR_CARD_CACHE.set(cacheKey, {
        expiresAt: Date.now() + CACHE_TTL_MS,
        data: cardPayload,
      });

      res.json(cardPayload);
    } catch {
      res.status(503).json({
        error: '暂时无法连接 MLB 官方数据接口，请稍后重试。',
      });
    }
  });

  const ALLOWED_IMAGE_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);
  const ALLOWED_VIDEO_MIMES = new Set([
    'video/mp4',
    'video/quicktime',
    'video/webm',
    'video/x-m4v',
    'video/3gpp',
  ]);
  const BASE64_RE = /^[A-Za-z0-9+/=\s]+$/;

  app.post(
    '/api/analyze-form',
    express.json({ limit: '28mb' }),
    async (req: Request, res: Response) => {
      try {
        const apiKey = process.env.GEMINI_API_KEY?.trim();
        if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
          res.status(503).json({
            error:
              '尚未配置 GEMINI_API_KEY，请在 Settings > Secrets 面板检查密钥配置后再试。',
          });
          return;
        }

        const body = req.body as {
          captureType?: unknown;
          frames?: unknown;
          video?: unknown;
          userNote?: unknown;
        };

        const captureType =
          body?.captureType === 'swing' || body?.captureType === 'pitch'
            ? body.captureType
            : null;
        if (!captureType) {
          res.status(400).json({ error: '动作类型无效，请选择挥棒或投球。' });
          return;
        }

        const mediaParts: { inlineData: { mimeType: string; data: string } }[] = [];

        if (Array.isArray(body?.frames) && body.frames.length > 0) {
          if (body.frames.length > 6) {
            res.status(400).json({ error: '单次最多分析 6 张动作关键画面。' });
            return;
          }
          for (const rawFrame of body.frames) {
            if (!rawFrame || typeof rawFrame !== 'object') {
              res.status(400).json({ error: '画面数据格式无效。' });
              return;
            }
            const frame = rawFrame as { mimeType?: unknown; data?: unknown };
            const mimeType = typeof frame.mimeType === 'string' ? frame.mimeType.trim() : '';
            if (!ALLOWED_IMAGE_MIMES.has(mimeType)) {
              res.status(400).json({ error: '仅支持 JPEG、PNG 或 WebP 画面格式。' });
              return;
            }
            const rawData = typeof frame.data === 'string' ? frame.data : '';
            const cleaned = rawData.replace(/^data:image\/[a-z+]+;base64,/i, '').replace(/\s+/g, '');
            if (cleaned.length < 100 || cleaned.length > 3_500_000 || !BASE64_RE.test(cleaned)) {
              res.status(400).json({ error: '单张画面过大或编码无效，请重新拍摄或选择更短视频。' });
              return;
            }
            mediaParts.push({
              inlineData: {
                mimeType,
                data: cleaned,
              },
            });
          }
        } else if (body?.video && typeof body.video === 'object') {
          const rawVid = body.video as { mimeType?: unknown; data?: unknown };
          const rawMime = typeof rawVid.mimeType === 'string' ? rawVid.mimeType.trim().toLowerCase() : 'video/mp4';
          const normalizedMime = ALLOWED_VIDEO_MIMES.has(rawMime) ? rawMime : 'video/mp4';
          const rawData = typeof rawVid.data === 'string' ? rawVid.data : '';
          const cleaned = rawData.replace(/^data:video\/[a-z0-9.+-]+;base64,/i, '').replace(/\s+/g, '');
          if (cleaned.length < 200 || cleaned.length > 26_000_000 || !BASE64_RE.test(cleaned)) {
            res.status(400).json({ error: '视频体积超过直传上限（18MB），请剪短片段后重试。' });
            return;
          }
          mediaParts.push({
            inlineData: {
              mimeType: normalizedMime,
              data: cleaned,
            },
          });
        } else {
          res.status(400).json({ error: '请先录制或上传动作视频或照片。' });
          return;
        }

        const userNote =
          typeof body?.userNote === 'string' ? body.userNote.trim().slice(0, 200) : '';

        const ai = new GoogleGenAI({
          apiKey,
          httpOptions: {
            headers: {
              'User-Agent': 'aistudio-build',
            },
          },
        });

        const isSwing = captureType === 'swing';
        const isDirectVideo =
          mediaParts.length === 1 && mediaParts[0].inlineData.mimeType.startsWith('video/');
        const promptText = [
          isDirectVideo
            ? `请分析这段青少年（U10/10岁左右）棒球运动员的「${isSwing ? '挥棒打击' : '投球护臂'}」训练短视频。`
            : `请分析这 ${mediaParts.length} 张按时间顺序提取的青少年（U10/10岁左右）棒球运动员「${isSwing ? '挥棒打击' : '投球护臂'}」连续关键帧。`,
          userNote ? `球员/家长补充说明：${userNote}` : '',
          isSwing
            ? '请重点评估：蓄力重心（Load）、前脚跨步与前肩关闭（Stride）、转髋顺序（Hip Turn）、击球点与棒头平面（Contact）。'
            : '请重点评估：高抬腿平衡（Balance）、跨步髋肩分离与手肘高度（Arm Slot & Protection）、出手释放与护臂收尾（Follow Through）。',
          '请基于画面里真实可见的身体姿态、重心、肩髋角度和运动环境给出专业、具体且鼓励孩子的中文教练反馈；如果画面不够清晰或未拍到完整棒球动作，请诚实指出拍摄建议并给出基础姿势提醒。',
          isSwing
            ? 'recommendedDrillId 必须从以下值中选一个：high-tee-liner, inside-out-oppo, two-strike-battle, fastball-timing。'
            : 'recommendedDrillId 必须从以下值中选一个：four-seam-grip, high-leg-balance, spot-command, towel-arm-path。',
        ]
          .filter(Boolean)
          .join('\n');

        const response = await ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: {
            parts: [...mediaParts, { text: promptText }],
          },
          config: {
            systemInstruction:
              '你是美国青少年棒球协会（USA Baseball / Pitch Smart）认证的少儿棒球生物力学教练，擅长用清晰、准确、积极鼓励的简体中文给 9–12 岁小球员和家长做动作拆解，始终把运动安全与护臂放在首位。',
            responseMimeType: 'application/json',
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                title: {
                  type: Type.STRING,
                  description: '简短的中文分析标题，例如：侧面挥棒 AI 动作诊断',
                },
                score: {
                  type: Type.INTEGER,
                  description: '综合动作评分，50 到 98 之间的整数',
                },
                estimatedSpeedMph: {
                  type: Type.INTEGER,
                  description: '基于青少年 U10 动作发力效率估算的挥棒或球速参考值（MPH，35-65）',
                },
                summary: {
                  type: Type.STRING,
                  description: '2-3 句核心教练总评，先表扬亮点再指出 1 个最关键的改进方向',
                },
                phases: {
                  type: Type.ARRAY,
                  description: '3 个核心动作阶段的逐项评估',
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      label: { type: Type.STRING },
                      leoMetric: { type: Type.STRING, description: '画面观察到的当前姿态特征（简短）' },
                      proMetric: { type: Type.STRING, description: '职业标准参考特征（简短）' },
                      feedback: { type: Type.STRING, description: '一句具体动作点评' },
                    },
                    required: ['label', 'leoMetric', 'proMetric', 'feedback'],
                  },
                },
                findings: {
                  type: Type.ARRAY,
                  description: '2 条结构化诊断建议（1 条 needs-work 需改进 + 1 条 strength 保持优势）',
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      status: { type: Type.STRING, description: '必须是 needs-work 或 strength' },
                      statusLabel: { type: Type.STRING, description: '例如：需要改进 或 保持优势' },
                      metricLabel: { type: Type.STRING, description: '例如：前肩早开 或 平衡稳固' },
                      title: { type: Type.STRING, description: '简短建议标题' },
                      description: { type: Type.STRING, description: '1-2 句适合少儿理解的具体练习提示' },
                      actionLabel: { type: Type.STRING, description: '按钮文案，例如：去练高位打击座' },
                      recommendedDrillId: { type: Type.STRING },
                    },
                    required: ['status', 'statusLabel', 'metricLabel', 'title', 'description'],
                  },
                },
              },
              required: ['title', 'score', 'estimatedSpeedMph', 'summary', 'phases', 'findings'],
            },
          },
        });

        const rawJson = (response.text ?? '').trim();
        if (!rawJson) {
          res.status(502).json({ error: 'AI 未返回分析结果，请重新尝试。' });
          return;
        }

        const parsed = JSON.parse(rawJson) as {
          title: string;
          score: number;
          estimatedSpeedMph: number;
          summary: string;
          phases: { label: string; leoMetric: string; proMetric: string; feedback: string }[];
          findings: {
            status: string;
            statusLabel: string;
            metricLabel: string;
            title: string;
            description: string;
            actionLabel?: string;
            recommendedDrillId?: string;
          }[];
        };

        const safeScore = Math.min(99, Math.max(50, Math.round(Number(parsed.score) || 82)));
        const safeSpeed = Math.min(75, Math.max(30, Math.round(Number(parsed.estimatedSpeedMph) || (isSwing ? 54 : 48))));
        const targetView = isSwing ? 'batting-planner' : 'pitching-builder';

        res.json({
          title: String(parsed.title || (isSwing ? 'AI 挥棒动作诊断' : 'AI 投球动作诊断')).slice(0, 60),
          score: safeScore,
          speedMph: safeSpeed,
          notes: String(parsed.summary || '').slice(0, 320),
          phases: Array.isArray(parsed.phases) ? parsed.phases.slice(0, 4) : [],
          findings: Array.isArray(parsed.findings)
            ? parsed.findings.slice(0, 2).map((f, idx) => ({
                id: `ai-finding-${Date.now()}-${idx}`,
                category: captureType,
                status: f.status === 'strength' ? 'strength' : 'needs-work',
                statusLabel: String(f.statusLabel || (f.status === 'strength' ? '保持优势' : '需要改进')).slice(0, 16),
                metricLabel: String(f.metricLabel || 'AI 诊断').slice(0, 24),
                title: String(f.title || '动作优化建议').slice(0, 50),
                description: String(f.description || '').slice(0, 220),
                actionLabel:
                  f.status === 'strength'
                    ? undefined
                    : String(f.actionLabel || (isSwing ? '安排专项打击练习' : '安排专项护臂练习')).slice(0, 24),
                targetView: f.status === 'strength' ? undefined : targetView,
                targetDrillId:
                  f.status === 'strength'
                    ? undefined
                    : String(f.recommendedDrillId || (isSwing ? 'high-tee-liner' : 'high-leg-balance')).slice(0, 40),
              }))
            : [],
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : '';
        if (msg.includes('API_KEY_INVALID') || msg.includes('PERMISSION_DENIED') || msg.includes('403')) {
          res.status(403).json({
            error: 'Gemini API 密钥无效或权限不足，请在 Settings > Secrets 面板检查配置。',
          });
          return;
        }
        if (msg.includes('RESOURCE_EXHAUSTED') || msg.includes('429')) {
          res.status(429).json({
            error: '当前 AI 分析请求较繁忙，请稍候片刻再试。',
          });
          return;
        }
        res.status(500).json({
          error: 'AI 动作分析服务暂时异常，请稍后重试。',
        });
      }
    },
  );

  // Endless Baseball Rules & Difficulty-Graded Quiz Generator (with SVG Diagram Specs)
  app.post('/api/generate-rules', express.json({ limit: '1mb' }), async (req: Request, res: Response) => {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      res.status(503).json({
        error: '当前未配置 GEMINI_API_KEY，已为你使用内置规则扩展题库。',
      });
      return;
    }

    const body = req.body as {
      mode?: 'rules' | 'quiz';
      difficulty?: 'beginner' | 'intermediate' | 'pro';
      excludeTitles?: string[];
    };

    const mode = body.mode === 'quiz' ? 'quiz' : 'rules';
    const difficulty =
      body.difficulty === 'beginner' ||
      body.difficulty === 'intermediate' ||
      body.difficulty === 'pro'
        ? body.difficulty
        : 'beginner';
    const excludeTitles = Array.isArray(body.excludeTitles)
      ? body.excludeTitles
          .filter((t): t is string => typeof t === 'string')
          .slice(0, 40)
      : [];

    const difficultyPrompt =
      difficulty === 'beginner'
        ? '入门级（面向 7-10 岁棒球新手，语言像绘本一样简单直观，避免拗口术语）'
        : difficulty === 'intermediate'
          ? '进阶级（面向青少年校队/俱乐部实战，涵盖跑垒判断、守备配合、常见判罚）'
          : '职业级（面向 MLB/正式锦标赛高阶裁判规则，如复杂判例、申诉、干扰、细则）';

    try {
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
      });

      if (mode === 'quiz') {
        const prompt = `你是一位幽默又专业的青少年棒球规则教练。请生成 3 道全新的中文棒球规则选择题。
难度要求：${difficultyPrompt}
请避开以下已经出过的主题：${excludeTitles.join('、') || '无'}
要求：
1. 每道题必须有 3 个选项（A/B/C），只有 1 个正确答案，反馈简短鼓励。
2. 每道题必须附带一个清晰的矢量图解配置 diagram（kind 选择 diamond 球场俯视图 / strike-zone 好球区图 / scoreboard 记分板图，确保小朋友一眼看懂答案）。
3. 球场坐标参考：本垒(160,174)、一垒(226,122)、二垒(160,74)、三垒(94,122)、投手丘(160,126)、外野草地 y=30~70。`;

        const response = await ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: prompt,
          config: {
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                quizzes: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      badge: { type: Type.STRING },
                      questionTitle: { type: Type.STRING },
                      scenario: { type: Type.STRING },
                      options: {
                        type: Type.ARRAY,
                        items: {
                          type: Type.OBJECT,
                          properties: {
                            id: { type: Type.STRING },
                            label: { type: Type.STRING },
                            isCorrect: { type: Type.BOOLEAN },
                          },
                          required: ['id', 'label', 'isCorrect'],
                        },
                      },
                      correctFeedback: { type: Type.STRING },
                      wrongFeedback: { type: Type.STRING },
                      diagramKind: { type: Type.STRING },
                      diagramCaption: { type: Type.STRING },
                      occupiedBases: { type: Type.ARRAY, items: { type: Type.STRING } },
                      highlightBases: { type: Type.ARRAY, items: { type: Type.STRING } },
                      calloutText: { type: Type.STRING },
                      calloutTone: { type: Type.STRING },
                      balls: { type: Type.NUMBER },
                      strikes: { type: Type.NUMBER },
                      outs: { type: Type.NUMBER },
                    },
                    required: [
                      'badge',
                      'questionTitle',
                      'scenario',
                      'options',
                      'correctFeedback',
                      'wrongFeedback',
                      'diagramKind',
                      'diagramCaption',
                      'calloutText',
                      'calloutTone',
                    ],
                  },
                },
              },
              required: ['quizzes'],
            },
          },
        });

        const parsed = JSON.parse(response.text || '{}') as {
          quizzes?: Array<{
            badge: string;
            questionTitle: string;
            scenario: string;
            options: { id: string; label: string; isCorrect: boolean }[];
            correctFeedback: string;
            wrongFeedback: string;
            diagramKind: string;
            diagramCaption: string;
            occupiedBases?: string[];
            highlightBases?: string[];
            calloutText: string;
            calloutTone: string;
            balls?: number;
            strikes?: number;
            outs?: number;
          }>;
        };

        const validBases = new Set(['1B', '2B', '3B', 'HOME']);
        const quizzes = (parsed.quizzes ?? []).slice(0, 3).map((q, idx) => {
          const kind =
            q.diagramKind === 'strike-zone' || q.diagramKind === 'scoreboard'
              ? q.diagramKind
              : 'diamond';
          const tone =
            q.calloutTone === 'safe' ||
            q.calloutTone === 'out' ||
            q.calloutTone === 'warn'
              ? q.calloutTone
              : 'info';

          return {
            id: `ai-quiz-${difficulty}-${Date.now()}-${idx}`,
            difficulty,
            badge: String(q.badge || 'AI 新题挑战').slice(0, 24),
            questionTitle: String(q.questionTitle || '实战规则判断').slice(0, 40),
            scenario: String(q.scenario || '').slice(0, 160),
            options: Array.isArray(q.options) ? q.options.slice(0, 3) : [],
            correctFeedback: String(q.correctFeedback || '答对了！').slice(0, 160),
            wrongFeedback: String(q.wrongFeedback || '再结合图解看看哦！').slice(0, 160),
            diagram:
              kind === 'scoreboard'
                ? {
                    kind: 'scoreboard' as const,
                    caption: String(q.diagramCaption || '').slice(0, 120),
                    balls: Math.max(0, Math.min(4, Math.round(q.balls ?? 2))),
                    strikes: Math.max(0, Math.min(3, Math.round(q.strikes ?? 2))),
                    outs: Math.max(0, Math.min(3, Math.round(q.outs ?? 1))),
                    resultBadge: String(q.calloutText || '规则图解').slice(0, 28),
                    resultTone: tone === 'info' ? ('safe' as const) : tone,
                  }
                : kind === 'strike-zone'
                  ? {
                      kind: 'strike-zone' as const,
                      caption: String(q.diagramCaption || '').slice(0, 120),
                      pitches: [
                        { x: 180, y: 106, label: '好球 ✓', result: 'strike' as const },
                        { x: 244, y: 112, label: '坏球 ✗', result: 'ball' as const },
                      ],
                      callouts: [
                        {
                          x: 160,
                          y: 26,
                          text: String(q.calloutText || '好球区判罚').slice(0, 22),
                          tone,
                        },
                      ],
                    }
                  : {
                      kind: 'diamond' as const,
                      caption: String(q.diagramCaption || '').slice(0, 120),
                      occupiedBases: (q.occupiedBases ?? []).filter((b) =>
                        validBases.has(b),
                      ) as ('1B' | '2B' | '3B' | 'HOME')[],
                      highlightBases: (q.highlightBases ?? ['1B']).filter((b) =>
                        validBases.has(b),
                      ) as ('1B' | '2B' | '3B' | 'HOME')[],
                      callouts: [
                        {
                          x: 160,
                          y: 36,
                          text: String(q.calloutText || '赛场图解').slice(0, 22),
                          tone,
                        },
                      ],
                    },
          };
        });

        res.json({ quizzes });
        return;
      }

      // Generate 6 fresh BaseballRules (3 baserunning + 3 pitching)
      const prompt = `你是一位青少年棒球规则教练。请生成 6 条全新的中文棒球规则知识点（3 条跑垒与出局 baserunning，3 条好坏球/投球判罚 pitching），兼顾入门、进阶、职业难度。
请严格避开以下已学过的规则标题：${excludeTitles.join('、') || '无'}
每条规则用小朋友易懂的口吻写简短 summary 和实战情景 example，并给出对应的矢量图解参数。`;

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              rules: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    category: { type: Type.STRING },
                    difficulty: { type: Type.STRING },
                    title: { type: Type.STRING },
                    summary: { type: Type.STRING },
                    example: { type: Type.STRING },
                    diagramKind: { type: Type.STRING },
                    diagramCaption: { type: Type.STRING },
                    occupiedBases: { type: Type.ARRAY, items: { type: Type.STRING } },
                    highlightBases: { type: Type.ARRAY, items: { type: Type.STRING } },
                    calloutText: { type: Type.STRING },
                    calloutTone: { type: Type.STRING },
                  },
                  required: [
                    'category',
                    'difficulty',
                    'title',
                    'summary',
                    'example',
                    'diagramKind',
                    'diagramCaption',
                    'calloutText',
                    'calloutTone',
                  ],
                },
              },
            },
            required: ['rules'],
          },
        },
      });

      const parsed = JSON.parse(response.text || '{}') as {
        rules?: Array<{
          category: string;
          difficulty: string;
          title: string;
          summary: string;
          example: string;
          diagramKind: string;
          diagramCaption: string;
          occupiedBases?: string[];
          highlightBases?: string[];
          calloutText: string;
          calloutTone: string;
        }>;
      };

      const validBases = new Set(['1B', '2B', '3B', 'HOME']);
      const rules = (parsed.rules ?? []).slice(0, 6).map((r, idx) => {
        const cat = r.category === 'pitching' ? 'pitching' : 'baserunning';
        const diff =
          r.difficulty === 'beginner' ||
          r.difficulty === 'intermediate' ||
          r.difficulty === 'pro'
            ? r.difficulty
            : 'intermediate';
        const kind =
          r.diagramKind === 'strike-zone' || r.diagramKind === 'scoreboard'
            ? r.diagramKind
            : 'diamond';
        const tone =
          r.calloutTone === 'safe' ||
          r.calloutTone === 'out' ||
          r.calloutTone === 'warn'
            ? r.calloutTone
            : 'info';

        return {
          id: `ai-rule-${Date.now()}-${idx}`,
          category: cat,
          difficulty: diff,
          title: String(r.title || '新棒球规则').slice(0, 32),
          summary: String(r.summary || '').slice(0, 100),
          example: String(r.example || '').slice(0, 160),
          icon:
            cat === 'pitching'
              ? idx % 2 === 0
                ? 'zone'
                : 'baseball'
              : idx % 2 === 0
                ? 'sprint'
                : 'check',
          mastered: false,
          diagram:
            kind === 'scoreboard'
              ? {
                  kind: 'scoreboard' as const,
                  caption: String(r.diagramCaption || '').slice(0, 120),
                  balls: 3,
                  strikes: 2,
                  outs: 1,
                  resultBadge: String(r.calloutText || '规则要点').slice(0, 28),
                  resultTone: tone === 'info' ? ('safe' as const) : tone,
                }
              : kind === 'strike-zone'
                ? {
                    kind: 'strike-zone' as const,
                    caption: String(r.diagramCaption || '').slice(0, 120),
                    pitches: [
                      { x: 180, y: 104, label: '好球 ✓', result: 'strike' as const },
                    ],
                    callouts: [
                      {
                        x: 160,
                        y: 26,
                        text: String(r.calloutText || '判罚要点').slice(0, 22),
                        tone,
                      },
                    ],
                  }
                : {
                    kind: 'diamond' as const,
                    caption: String(r.diagramCaption || '').slice(0, 120),
                    occupiedBases: (r.occupiedBases ?? []).filter((b) =>
                      validBases.has(b),
                    ) as ('1B' | '2B' | '3B' | 'HOME')[],
                    highlightBases: (r.highlightBases ?? ['1B']).filter((b) =>
                      validBases.has(b),
                    ) as ('1B' | '2B' | '3B' | 'HOME')[],
                    callouts: [
                      {
                        x: 160,
                        y: 36,
                        text: String(r.calloutText || '球场图解').slice(0, 22),
                        tone,
                      },
                    ],
                  },
        };
      });

      res.json({ rules });
    } catch {
      res.status(500).json({
        error: 'AI 规则生成暂时繁忙，请稍后重试。',
      });
    }
  });

  const httpServer = http.createServer(app);

  const isProduction =
    process.env.NODE_ENV === 'production' ||
    process.env.RENDER === 'true' ||
    Boolean(process.env.RAILWAY_ENVIRONMENT) ||
    Boolean(process.env.FLY_APP_NAME) ||
    Boolean(process.env.ZEABUR);

  if (!isProduction) {
    // Self-unregister any previously installed vite-plugin-pwa dev service worker
    // so browsers never serve stale cached index.html missing the React Refresh preamble.
    app.get('/dev-sw.js', (_req, res) => {
      res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store, max-age=0');
      res.send(`
self.addEventListener('install', () => { self.skipWaiting(); });
self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.map((k) => caches.delete(k)));
    await self.registration.unregister();
  })());
});
`);
    });

    app.use((req, res, next) => {
      if (req.method === 'GET' && req.accepts('html')) {
        res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
      }
      next();
    });

    const disableHmr = process.env.DISABLE_HMR === 'true';
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: { server: httpServer },
        watch: disableHmr ? null : {},
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(
      express.static(distPath, {
        setHeaders: (res, filePath) => {
          const base = path.basename(filePath);
          if (
            base === 'index.html' ||
            base === 'sw.js' ||
            base === 'registerSW.js' ||
            base === 'manifest.webmanifest'
          ) {
            res.setHeader(
              'Cache-Control',
              'no-store, no-cache, must-revalidate, proxy-revalidate',
            );
            res.setHeader('Pragma', 'no-cache');
            res.setHeader('Expires', '0');
          }
        },
      }),
    );
    app.get('*', (_req, res) => {
      res.setHeader(
        'Cache-Control',
        'no-store, no-cache, must-revalidate, proxy-revalidate',
      );
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Diamond Baseball Club server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
