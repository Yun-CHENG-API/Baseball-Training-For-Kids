import 'dotenv/config';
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
  { pattern: /\bohtani\b/i, label: '大谷翔平', team: 'LAD #17' },
  { pattern: /\bjudge\b/i, label: '亚伦·贾奇', team: 'NYY #99' },
  { pattern: /\bbetts\b/i, label: '穆基·贝茨', team: 'LAD #50' },
  { pattern: /\btrout\b/i, label: '迈克·特劳特', team: 'LAA #27' },
  { pattern: /\bsoto\b/i, label: '胡安·索托', team: 'MLB 强打' },
  { pattern: /\bfreeman\b/i, label: '弗雷迪·弗里曼', team: 'LAD #5' },
  { pattern: /\byamamoto\b/i, label: '山本由伸', team: 'LAD #18' },
  { pattern: /\bskenes\b/i, label: '保罗·斯金斯', team: 'PIT #30' },
  { pattern: /\bharper\b/i, label: '布莱斯·哈珀', team: 'PHI #3' },
  { pattern: /\bacuna\b/i, label: '小罗纳德·阿库尼亚', team: 'ATL #13' },
  { pattern: /\bwitt\b/i, label: '小鲍比·威特', team: 'KC #7' },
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

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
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

  const ALLOWED_IMAGE_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);
  const BASE64_RE = /^[A-Za-z0-9+/=\s]+$/;

  app.post(
    '/api/analyze-form',
    express.json({ limit: '10mb' }),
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

        if (!Array.isArray(body?.frames) || body.frames.length === 0 || body.frames.length > 4) {
          res.status(400).json({ error: '请先录制或上传 1 至 4 张动作关键画面。' });
          return;
        }

        const imageParts: { inlineData: { mimeType: string; data: string } }[] = [];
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
          if (cleaned.length < 100 || cleaned.length > 3_000_000 || !BASE64_RE.test(cleaned)) {
            res.status(400).json({ error: '单张画面过大或编码无效，请重新拍摄或选择更短视频。' });
            return;
          }
          imageParts.push({
            inlineData: {
              mimeType,
              data: cleaned,
            },
          });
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
        const promptText = [
          `请分析这 ${imageParts.length} 张青少年（U10/10岁左右）棒球运动员的「${isSwing ? '挥棒打击' : '投球护臂'}」关键画面。`,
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
            parts: [...imageParts, { text: promptText }],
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
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Diamond Baseball Club server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
