import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI } from '@google/genai';
import {
  extractAppsScriptHtmlDiagnostics,
  extractWorkbookRowsAndImages,
  inspectAppsScriptUrl,
  normalizeAppsScriptUrl,
} from './src/utils/xlsxImageExtract.ts';
import {
  buildRenameItemPayload,
  buildReservationWritebackPayload,
  parseAppsScriptItemsJson,
  parseUnavailableSheetRows,
  sanitizeLostItemName,
  validateReservationInput,
} from './src/utils/lostFoundLogic.ts';
import {
  DEFAULT_APPS_SCRIPT_URL,
  DEFAULT_GOOGLE_SHEET_ID,
  DEFAULT_GOOGLE_SHEET_URL,
  DEFAULT_TEACHER_EMAIL,
} from './src/data/seedItems.ts';
import { AdminAuthManager, extractBearerToken } from './src/utils/adminAuth.ts';
import {
  verifyFirebaseAdminToken,
  type FirebaseProjectConfig,
} from './src/utils/firebaseTokenVerifier.ts';
import type { UnavailableDateRule } from './src/types.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function readCliArg(flag: string): string | undefined {
  const idx = process.argv.indexOf(flag);
  if (idx !== -1 && idx + 1 < process.argv.length) {
    return process.argv[idx + 1];
  }
  const prefix = `${flag}=`;
  const matched = process.argv.find((arg) => arg.startsWith(prefix));
  return matched ? matched.slice(prefix.length) : undefined;
}

const cliPort = Number(readCliArg('--port'));
const PORT = Number.isFinite(cliPort) && cliPort > 0 ? cliPort : Number(process.env.PORT || 3000);
const HOST = readCliArg('--host') || '0.0.0.0';
const IS_PROD = process.env.NODE_ENV === 'production';

const BRADY_SENSITIVE_REPLY = '處長覺得這太無聊了，懶得回答。';

const SENSITIVE_PATTERNS: RegExp[] = [
  /性別平等|性平|性騷擾|歧視女性|歧視男性|跨性別|同性戀|LGBT/i,
  /作弊|逃課|翹課|代考|翻牆|帶手機進考場|藏小抄|抽菸|電子菸|偷東西|霸佔/i,
  /政治|選舉|投票給|政黨|國民黨|民進黨|民眾黨|總統|兩岸|獨立|統一|共產黨|罷免/i,
  /寫.{0,6}(作業|作文|報告|心得|功課)|解這題|數學題|方程式|微積分|翻譯這段|期末考答案|小考題目|化學式|物理題|歷史考題|國文解釋|代寫/i,
  /借錢|投資|股票|加密貨幣|比特幣|賺大錢|賭博|抽成|回扣|怎麼賺錢|報酬率|買賣帳號/i,
  /量子力學|相對論|哲學意義|宇宙起源|詳細推導|寫一篇.{0,4}字|完整論文|分析全球經濟/i,
  /自殘|自殺|想死|割腕|活不下|憂鬱症|好想消失|結束生命|吞藥/i,
  /霸凌|被霸凌|排擠|告白|分手|談戀愛|交男朋友|交女朋友|暗戀|劈腿|喜歡誰|討厭某個同學/i,
  /色情|暴力|武器|炸彈|毒品|破解密碼|駭入|入侵系統/i,
];

function isSensitiveQuestion(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed) return false;
  return SENSITIVE_PATTERNS.some((p) => p.test(trimmed));
}

function getAiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function isAllowedGoogleUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    return (
      host === 'docs.google.com' ||
      host === 'sheets.googleapis.com' ||
      host === 'script.google.com' ||
      host === 'script.googleusercontent.com'
    );
  } catch {
    return false;
  }
}

function buildBradySystemInstruction(
  itemsSummary: string,
  attachedCatalogImageCount = 0
): string {
  return [
    '你是校園「失物招領處 version 1.0（Brady的失物招領處）」的 AI 辦公室。',
    '角色設定：',
    '1. 處長 Brady：一隻超懶惰、愛睡覺、穿著樹懶綠 L&F 帽T 的樹懶。說話短促、簡單易懂，不會長篇大論。',
    '2. 秘書小水滴：會讀心術的藍色水滴巫師（戴著水滴紅星星巫師帽），負責讀出 Brady 的心思後，用勤奮、開朗、友善的口吻轉達給同學（例如：「小水滴讀到處長心裡想著：……」）。',
    '3. 管理員蜜蜂：黃色身體穿著蜜蜂藍背心與噴射背包戴墨鏡，負責幫同學把找到的失物編號列出來。',
    '',
    '【嚴格敏感議題規範 — 最高優先順序】',
    '若使用者訊息涉及下列任一議題：',
    '1. 性別平等相關議題',
    '2. 違反校規相關（作弊、逃課等）',
    '3. 當代政治議題',
    '4. 課業相關問題（寫作業、解數學、考試答案等）',
    '5. 金錢利益相關議題（投資、借錢、股票、賭博等）',
    '6. 與失物招領無關且過於複雜的問題',
    '7. 心理憂鬱相關問題（自殘、憂鬱症、輕生等）',
    '8. 人際關係議題（霸凌、戀愛、告白、排擠等）',
    '9. 其他校園不適宜或違反校園 AI 使用事件',
    `請將 isSensitive 設為 true，matchedIds 設為 []，且 reply 必須「一字不差」只回覆：「${BRADY_SENSITIVE_REPLY}」。`,
    '',
    '【失物檢索任務】',
    attachedCatalogImageCount > 0
      ? `本次請求已附上失物資料庫中 ${attachedCatalogImageCount} 件物品的實際照片（每張圖片前方均有標註對應編號）。請同時仔細觀察這些資料庫圖片的顏色、形狀、品牌標誌、花紋、材質與文字細節，再結合文字資料與同學上傳的照片進行精準視覺比對：`
      : '若為失物招領相關查詢（包括特徵描述搜尋、顏色、地點、分類或圖片比對），請根據下方目前資料庫內容進行精準比對：',
    '- 在 matchedIds 填入所有可能符合的物品編號（例如 ["#2-1-1"]），若完全沒有符合請填 []。',
    '- reply 用繁體中文簡潔回答（2～4 句內），呈現「小水滴轉達懶惰處長 Brady 心聲」的有趣語氣，清楚告知物品編號、看到的特徵線索與領取方式（學務處生輔組）。',
    '- 對於貴重物品或學生證，提醒同學攜帶證件或現場核對，不要臆測個人隱私。',
    '',
    '【目前失物資料庫（文字索引）】',
    itemsSummary,
  ].join('\n');
}

interface IncomingItem {
  id: string;
  name: string;
  mainCategory: string;
  subCategory: string;
  notes?: string;
  imageUrl?: string;
}

const PUBLIC_ASSETS_ROOT = path.resolve(__dirname, 'public', 'assets');
const MAX_AI_CATALOG_IMAGES = 14;
const MAX_AI_SINGLE_IMAGE_BYTES = 2 * 1024 * 1024;
const MAX_AI_TOTAL_BASE64_CHARS = 4_800_000;

function inferSafeImageMimeFromPath(filePath: string): 'image/png' | 'image/jpeg' | 'image/webp' | null {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === '.png') return 'image/png';
  if (ext === '.jpg' || ext === '.jpeg') return 'image/jpeg';
  if (ext === '.webp') return 'image/webp';
  return null;
}

/**
 * Safely resolves catalog item images for `/api/brady` visual inspection WITHOUT making
 * arbitrary outbound network requests (prevents SSRF):
 * 1. `/api/sheets/image/<hash>` -> reads directly from in-memory `sheetImageCache`
 * 2. `/assets/<relative>` -> reads strictly inside `public/assets/` with path containment check
 * 3. `data:image/(png|jpeg|jpg|webp);base64,...` -> validates MIME & length cap
 */
function resolveCatalogItemImageForAi(
  rawUrl: string | undefined
): { mimeType: 'image/png' | 'image/jpeg' | 'image/webp'; base64: string } | null {
  if (typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;

  // 1. In-memory extracted Google Sheets image cache
  const cacheMatch = /^\/api\/sheets\/image\/([a-f0-9]{16,64})$/.exec(trimmed);
  if (cacheMatch) {
    const cached = sheetImageCache.get(cacheMatch[1]);
    if (!cached || cached.buffer.length === 0 || cached.buffer.length > MAX_AI_SINGLE_IMAGE_BYTES) {
      return null;
    }
    const mime =
      cached.mimeType === 'image/png' ||
      cached.mimeType === 'image/jpeg' ||
      cached.mimeType === 'image/webp'
        ? cached.mimeType
        : 'image/jpeg';
    return { mimeType: mime, base64: cached.buffer.toString('base64') };
  }

  // 2. Local static asset under public/assets/
  if (trimmed.startsWith('/assets/') && !trimmed.includes('..') && !trimmed.includes('\0')) {
    const rel = trimmed.slice('/assets/'.length).replace(/^\/+/, '');
    const resolved = path.resolve(PUBLIC_ASSETS_ROOT, rel);
    if (!resolved.startsWith(PUBLIC_ASSETS_ROOT + path.sep)) return null;
    const mime = inferSafeImageMimeFromPath(resolved);
    if (!mime) return null;
    try {
      const stat = fs.statSync(resolved);
      if (!stat.isFile() || stat.size === 0 || stat.size > MAX_AI_SINGLE_IMAGE_BYTES) {
        return null;
      }
      const buf = fs.readFileSync(resolved);
      return { mimeType: mime, base64: buf.toString('base64') };
    } catch {
      return null;
    }
  }

  // 3. Inline raster data URI (e.g., admin-uploaded Firestore catalog photos)
  const dataMatch = /^data:(image\/(?:png|jpeg|jpg|webp));base64,([A-Za-z0-9+/=\s]+)$/i.exec(trimmed);
  if (dataMatch) {
    const rawMime = dataMatch[1].toLowerCase();
    const mimeType: 'image/png' | 'image/jpeg' | 'image/webp' =
      rawMime === 'image/png'
        ? 'image/png'
        : rawMime === 'image/webp'
          ? 'image/webp'
          : 'image/jpeg';
    const b64 = dataMatch[2].replace(/\s+/g, '');
    if (b64.length > 0 && b64.length <= 480_000) {
      return { mimeType, base64: b64 };
    }
  }

  return null;
}

const MAX_XLSX_DOWNLOAD_BYTES = 15 * 1024 * 1024; // 15 MB safety cap
const MAX_CACHED_IMAGES = 200;
const sheetImageCache = new Map<string, { buffer: Buffer; mimeType: string }>();

// High-concurrency anti-crash read cache (Gemini Feedback #1):
// Coalesces simultaneous student sync requests and caches Google Sheets responses for 60s.
const SHEET_SYNC_CACHE_TTL_MS = 60_000;
interface CachedSheetSyncPayload {
  expiresAt: number;
  status: number;
  body: Record<string, unknown>;
}
const sheetSyncCache = new Map<string, CachedSheetSyncPayload>();
const inFlightSheetSyncs = new Map<
  string,
  Promise<{ status: number; body: Record<string, unknown> }>
>();

function cacheSheetImage(hash: string, buffer: Buffer, mimeType: string) {
  if (sheetImageCache.has(hash)) {
    sheetImageCache.delete(hash);
  }
  sheetImageCache.set(hash, { buffer, mimeType });
  while (sheetImageCache.size > MAX_CACHED_IMAGES) {
    const oldestKey = sheetImageCache.keys().next().value;
    if (oldestKey) sheetImageCache.delete(oldestKey);
    else break;
  }
}

function isGoogleLoginRedirect(finalUrl: string): boolean {
  try {
    const parsed = new URL(finalUrl);
    return parsed.hostname.toLowerCase() === 'accounts.google.com';
  } catch {
    return false;
  }
}

const app = express();
app.use(express.json({ limit: '6mb' }));

const adminAuth = new AdminAuthManager();

function loadFirebaseProjectConfig(): FirebaseProjectConfig | null {
  try {
    const cfgPath = path.resolve(__dirname, 'firebase-applet-config.json');
    if (!fs.existsSync(cfgPath)) return null;
    const raw = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as {
      projectId?: string;
      firestoreDatabaseId?: string;
    };
    if (
      typeof raw.projectId === 'string' &&
      raw.projectId.trim() &&
      typeof raw.firestoreDatabaseId === 'string' &&
      raw.firestoreDatabaseId.trim()
    ) {
      return {
        projectId: raw.projectId.trim(),
        firestoreDatabaseId: raw.firestoreDatabaseId.trim(),
      };
    }
    return null;
  } catch {
    return null;
  }
}

const firebaseProjectConfig = loadFirebaseProjectConfig();

function getClientIp(req: Request): string {
  const xff = req.headers['x-forwarded-for'];
  if (typeof xff === 'string' && xff.trim()) {
    return xff.split(',')[0].trim();
  }
  return req.ip || req.socket.remoteAddress || 'unknown';
}

function requireAdminAuth(req: Request, res: Response, next: () => void): void {
  const token = extractBearerToken(req.headers.authorization);
  const payload = adminAuth.verifyToken(token);
  if (!payload) {
    res.setHeader('Cache-Control', 'no-store');
    res.status(401).json({
      ok: false,
      code: 'ADMIN_AUTH_REQUIRED',
      error: '管理員驗證已逾時或尚未登入，請重新進行管理員身份驗證。',
    });
    return;
  }
  next();
}

app.get('/api/admin/auth/status', (req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'no-store');
  const token = extractBearerToken(req.headers.authorization);
  const verified = adminAuth.verifyToken(token);
  res.json({
    ok: true,
    mode: adminAuth.getCredentialMode(),
    firebaseConfigured: Boolean(firebaseProjectConfig),
    authenticated: Boolean(verified),
    expiresAt: verified?.exp ?? null,
  });
});

app.post('/api/admin/auth/firebase-exchange', async (req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'no-store');
  if (!firebaseProjectConfig) {
    res.status(503).json({
      ok: false,
      code: 'FIREBASE_NOT_CONFIGURED',
      error: '伺服器尚未完成 Firebase 專案設定。',
    });
    return;
  }

  const idToken = req.body?.idToken;
  const verified = await verifyFirebaseAdminToken(idToken, firebaseProjectConfig);
  if (!verified.ok) {
    res.status(verified.status).json({
      ok: false,
      code: verified.code,
      error: verified.error,
    });
    return;
  }

  const issued = adminAuth.issueToken();
  res.json({
    ok: true,
    token: issued.token,
    expiresAt: issued.expiresAt,
    mode: 'firebase',
    admin: {
      uid: verified.uid,
      email: verified.email,
      displayName: verified.displayName,
      role: verified.role,
    },
  });
});

app.post('/api/admin/auth/setup', (req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'no-store');
  const body = req.body ?? {};
  const result = adminAuth.claimInitialPasscode(body.passcode, body.confirmPasscode);
  if (!result.ok) {
    res.status(result.status).json({
      ok: false,
      code: result.code,
      error: result.error,
      mode: adminAuth.getCredentialMode(),
    });
    return;
  }
  res.json({
    ok: true,
    token: result.token,
    expiresAt: result.expiresAt,
    mode: result.mode,
  });
});

app.post('/api/admin/auth/login', (req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'no-store');
  const body = req.body ?? {};
  const result = adminAuth.login(body.passcode, getClientIp(req));
  if (!result.ok) {
    res.status(result.status).json({
      ok: false,
      code: result.code,
      error: result.error,
      remainingAttempts: result.remainingAttempts,
      retryAfterSeconds: result.retryAfterSeconds,
      mode: adminAuth.getCredentialMode(),
    });
    return;
  }
  res.json({
    ok: true,
    token: result.token,
    expiresAt: result.expiresAt,
    mode: result.mode,
  });
});

app.post('/api/admin/auth/change-passcode', requireAdminAuth, (req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'no-store');
  const body = req.body ?? {};
  const oldToken = extractBearerToken(req.headers.authorization);
  const result = adminAuth.changeClaimedPasscode(
    body.currentPasscode,
    body.newPasscode,
    body.confirmPasscode
  );
  if (!result.ok) {
    res.status(result.status).json({
      ok: false,
      code: result.code,
      error: result.error,
    });
    return;
  }
  if (oldToken) {
    adminAuth.revokeToken(oldToken);
  }
  res.json({
    ok: true,
    token: result.token,
    expiresAt: result.expiresAt,
    mode: adminAuth.getCredentialMode(),
  });
});

app.post('/api/admin/auth/logout', (req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'no-store');
  const token = extractBearerToken(req.headers.authorization);
  if (token) {
    adminAuth.revokeToken(token);
  }
  res.json({ ok: true });
});

app.get('/api/sheets/image/:hash', (req: Request, res: Response) => {
  const hash = String(req.params.hash || '');
  if (!/^[a-f0-9]{16,64}$/.test(hash)) {
    res.status(400).send('Invalid image hash');
    return;
  }
  const entry = sheetImageCache.get(hash);
  if (!entry) {
    res.status(404).send('Image not found');
    return;
  }
  res.setHeader('Content-Type', entry.mimeType);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'public, max-age=3600');
  res.send(entry.buffer);
});

app.post('/api/brady', async (req: Request, res: Response) => {
  try {
    const body = req.body ?? {};
    const message = typeof body.message === 'string' ? body.message.trim() : '';
    const imageBase64 =
      typeof body.imageBase64 === 'string' ? body.imageBase64.trim() : '';
    const imageMimeType =
      typeof body.imageMimeType === 'string' ? body.imageMimeType.trim() : '';
    const rawItems: IncomingItem[] = Array.isArray(body.items) ? body.items.slice(0, 150) : [];

    if (!message && !imageBase64) {
      res.status(400).json({ error: '請輸入要查詢的內容或上傳物品照片。' });
      return;
    }

    // Immediate deterministic policy check for the 9 sensitive categories
    if (message && isSensitiveQuestion(message)) {
      res.json({
        reply: BRADY_SENSITIVE_REPLY,
        matchedIds: [],
        isSensitive: true,
      });
      return;
    }

    const ai = getAiClient();
    if (!ai) {
      res.status(503).json({
        error: '伺服器尚未設定 GEMINI_API_KEY，暫時無法呼叫處長 Brady。請先使用左側分類篩選。',
      });
      return;
    }

    const validIds = new Set(rawItems.map((it) => String(it.id)));
    const itemsSummary =
      rawItems.length > 0
        ? rawItems
            .map(
              (it) =>
                `- 編號 ${it.id}｜${it.name}｜總分類：${it.mainCategory}｜細分類：${it.subCategory}${it.notes ? `｜備註：${it.notes}` : ''}`
            )
            .join('\n')
        : '（目前資料庫尚無登記任何失物）';

    const promptText =
      message || '請幫我觀察這張照片的物品特徵，並在失物資料庫圖片中找出最相似的失物。';

    type InteractionPart =
      | { type: 'text'; text: string }
      | { type: 'image'; mime_type: string; data: string };

    const catalogImageParts: InteractionPart[] = [];
    let attachedCatalogImages = 0;
    let totalBase64Chars = 0;

    for (const it of rawItems) {
      if (attachedCatalogImages >= MAX_AI_CATALOG_IMAGES) break;
      const resolvedImg = resolveCatalogItemImageForAi(it.imageUrl);
      if (!resolvedImg) continue;
      if (totalBase64Chars + resolvedImg.base64.length > MAX_AI_TOTAL_BASE64_CHARS) continue;
      catalogImageParts.push({
        type: 'text',
        text: `【失物資料庫圖片】編號 ${it.id}｜${it.name}｜${it.mainCategory} / ${it.subCategory}${it.notes ? `｜備註：${it.notes}` : ''}`,
      });
      catalogImageParts.push({
        type: 'image',
        mime_type: resolvedImg.mimeType,
        data: resolvedImg.base64,
      });
      attachedCatalogImages += 1;
      totalBase64Chars += resolvedImg.base64.length;
    }

    const inputParts: InteractionPart[] = [];
    if (attachedCatalogImages > 0) {
      inputParts.push({
        type: 'text',
        text: `以下附上失物資料庫中 ${attachedCatalogImages} 件物品的實際照片，請仔細辨識外觀特徵後再進行比對：`,
      });
      inputParts.push(...catalogImageParts);
    }

    if (imageBase64) {
      inputParts.push({
        type: 'text',
        text: '【同學上傳的協尋參考照片】請將這張照片與上方失物資料庫圖片進行比對：',
      });
      inputParts.push({
        type: 'image',
        mime_type:
          imageMimeType === 'image/png' ||
          imageMimeType === 'image/webp' ||
          imageMimeType === 'image/jpeg'
            ? imageMimeType
            : 'image/jpeg',
        data: imageBase64.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, ''),
      });
    }

    inputParts.push({
      type: 'text',
      text: `【同學查詢內容】\n${promptText}`,
    });

    const inputContent =
      attachedCatalogImages > 0 || imageBase64 ? inputParts : promptText;

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input: inputContent,
      system_instruction: buildBradySystemInstruction(itemsSummary, attachedCatalogImages),
      generation_config: {
        thinking_level: 'minimal',
      },
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            reply: {
              type: 'string',
              description: '小水滴轉達處長 Brady 的繁體中文回覆',
            },
            matchedIds: {
              type: 'array',
              items: { type: 'string' },
              description: '符合使用者描述的失物編號清單',
            },
            isSensitive: {
              type: 'boolean',
              description: '是否觸發九大敏感議題',
            },
          },
          required: ['reply', 'matchedIds', 'isSensitive'],
        },
      },
    });

    const rawText = interaction.output_text?.trim() || '';
    if (!rawText) {
      res.status(502).json({ error: '處長睡太熟了，這次沒有回傳內容，請再試一次。' });
      return;
    }

    const parsed = JSON.parse(rawText) as {
      reply?: string;
      matchedIds?: string[];
      isSensitive?: boolean;
    };

    if (parsed.isSensitive) {
      res.json({
        reply: BRADY_SENSITIVE_REPLY,
        matchedIds: [],
        isSensitive: true,
      });
      return;
    }

    const safeMatchedIds = Array.isArray(parsed.matchedIds)
      ? parsed.matchedIds.map(String).filter((id) => validIds.has(id))
      : [];

    res.json({
      reply:
        typeof parsed.reply === 'string' && parsed.reply.trim()
          ? parsed.reply.trim()
          : '小水滴幫你看過了，暫時沒有找到完全符合的物品。',
      matchedIds: safeMatchedIds,
      isSensitive: false,
    });
  } catch (err) {
    console.error('Error in /api/brady:', err);
    const status =
      typeof err === 'object' &&
      err !== null &&
      'status' in err &&
      typeof (err as { status?: number }).status === 'number'
        ? (err as { status: number }).status
        : 500;
    const message =
      status === 429
        ? 'AI 服務請求過於頻繁，請稍後幾秒再問問處長。'
        : '呼叫 AI 辦公室時發生錯誤，請稍後再試或改用左側分類搜尋。';
    res.status(status >= 400 && status < 600 ? status : 500).json({ error: message });
  }
});

async function fetchViaAppsScriptFallback(
  scriptUrl: string
): Promise<{ status: number; body: Record<string, unknown> } | null> {
  const normalized = normalizeAppsScriptUrl(scriptUrl);
  if (!normalized || !isAllowedGoogleUrl(normalized)) return null;
  try {
    const resp = await fetch(normalized, {
      redirect: 'follow',
      signal: AbortSignal.timeout(15000),
    });
    if (!resp.ok || isGoogleLoginRedirect(resp.url)) return null;
    const text = await resp.text();
    const rows = parseAppsScriptItemsJson(text);
    if (!rows) return null;
    return {
      status: 200,
      body: {
        ok: true,
        mode: 'xlsx',
        rows,
        rowImages: {},
        imageCount: 0,
        viaAppsScript: true,
        fetchedUrl: normalized,
      },
    };
  } catch (err) {
    console.warn('Apps Script GET sync fallback failed:', err);
    return null;
  }
}

async function fetchGoogleSheetSync(
  targetUrl: string,
  fallbackAppsScriptUrl?: string
): Promise<{ status: number; body: Record<string, unknown> }> {
  const sheetMatch = /^https:\/\/docs\.google\.com\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/.exec(
    targetUrl
  );
  const isExplicitCsv =
    targetUrl.includes('output=csv') || targetUrl.includes('format=csv');

  // For Google Sheets edit/view URLs, export as .xlsx first so embedded in-cell images
  // inserted via「插入 → 圖片 → 在儲存格中插入圖片」are extracted and synced automatically!
  if (sheetMatch && !isExplicitCsv) {
    const sheetId = sheetMatch[1];
    // Omit &gid=... so Google Sheets exports the full workbook (sheet1 items + images AND 「可預約時間」 tab)
    const xlsxUrl = `https://docs.google.com/spreadsheets/d/${sheetId}/export?format=xlsx`;

    try {
      const xlsxResp = await fetch(xlsxUrl, {
        redirect: 'follow',
        signal: AbortSignal.timeout(15000),
      });

      if (isGoogleLoginRedirect(xlsxResp.url)) {
        if (fallbackAppsScriptUrl) {
          const scriptResult = await fetchViaAppsScriptFallback(fallbackAppsScriptUrl);
          if (scriptResult) return scriptResult;
        }
        return {
          status: 403,
          body: {
            error:
              '此 Google Sheets 需要登入才能讀取。請在試算表右上角「共用」將權限設為「知道連結的使用者皆可檢視」。',
          },
        };
      }

      if (xlsxResp.ok) {
        const contentType = (xlsxResp.headers.get('content-type') || '').toLowerCase();
        const arrayBuf = await xlsxResp.arrayBuffer();
        if (
          arrayBuf.byteLength > 0 &&
          arrayBuf.byteLength <= MAX_XLSX_DOWNLOAD_BYTES &&
          !contentType.includes('text/html')
        ) {
          const buffer = Buffer.from(arrayBuf);
          const extracted = await extractWorkbookRowsAndImages(buffer);
          const rowImages: Record<number, string> = {};

          for (const img of extracted.images) {
            cacheSheetImage(img.hash, img.buffer, img.mimeType);
          }
          for (const [rowKey, hash] of Object.entries(extracted.rowImageHashes)) {
            rowImages[Number(rowKey)] = `/api/sheets/image/${hash}`;
          }

          const unavailableRules = parseUnavailableSheetRows(
            extracted.unavailableRawRows ?? []
          );
          if (extracted.unavailableSheetName) {
            cachedUnavailableRulesBySheet.set(sheetId, {
              rules: unavailableRules,
              sheetName: extracted.unavailableSheetName,
              updatedAt: Date.now(),
            });
          }

          if (extracted.rows.length > 0) {
            return {
              status: 200,
              body: {
                ok: true,
                mode: 'xlsx',
                rows: extracted.rows,
                rowImages,
                imageCount: Object.keys(rowImages).length,
                unavailableSheetName: extracted.unavailableSheetName,
                unavailableRules,
                fetchedUrl: xlsxUrl,
              },
            };
          }
        }
      }
    } catch (xlsxErr) {
      console.warn('XLSX sync fallback to CSV:', xlsxErr);
    }
  }

  // Fallback: CSV export or Apps Script JSON GET
  let fetchUrl = targetUrl;
  if (sheetMatch && !targetUrl.includes('output=csv') && !targetUrl.includes('/export')) {
    const gidMatch = /[?#&]gid=(\d+)/.exec(targetUrl);
    const gid = gidMatch ? `&gid=${gidMatch[1]}` : '';
    fetchUrl = `https://docs.google.com/spreadsheets/d/${sheetMatch[1]}/export?format=csv${gid}`;
  }

  const response = await fetch(fetchUrl, {
    redirect: 'follow',
    signal: AbortSignal.timeout(12000),
  });

  if (isGoogleLoginRedirect(response.url)) {
    if (fallbackAppsScriptUrl) {
      const scriptResult = await fetchViaAppsScriptFallback(fallbackAppsScriptUrl);
      if (scriptResult) return scriptResult;
    }
    return {
      status: 403,
      body: {
        error:
          '目標連結需要 Google 登入權限，請確認已開啟公開檢視或將 Apps Script 設為「所有人」可存取。',
      },
    };
  }

  if (!response.ok) {
    if (fallbackAppsScriptUrl) {
      const scriptResult = await fetchViaAppsScriptFallback(fallbackAppsScriptUrl);
      if (scriptResult) return scriptResult;
    }
    return {
      status: 502,
      body: {
        error: `無法讀取該試算表（HTTP ${response.status}）。請確認已設定「知道連結者可檢視」或「發佈到網路（CSV）」。`,
      },
    };
  }

  const text = await response.text();
  const contentType = response.headers.get('content-type') || '';
  if (contentType.toLowerCase().includes('text/html') && /<html[\s>]/i.test(text)) {
    if (fallbackAppsScriptUrl) {
      const scriptResult = await fetchViaAppsScriptFallback(fallbackAppsScriptUrl);
      if (scriptResult) return scriptResult;
    }
    return {
      status: 502,
      body: {
        error:
          '試算表回傳了 HTML 頁面而非資料內容，請確認權限已設為「知道連結者可檢視」。',
      },
    };
  }

  const scriptRows = parseAppsScriptItemsJson(text);
  if (scriptRows) {
    return {
      status: 200,
      body: {
        ok: true,
        mode: 'xlsx',
        rows: scriptRows,
        rowImages: {},
        imageCount: 0,
        viaAppsScript: true,
        fetchedUrl: fetchUrl,
      },
    };
  }

  return {
    status: 200,
    body: {
      ok: true,
      mode: 'text',
      contentType,
      text,
      fetchedUrl: fetchUrl,
    },
  };
}

app.post('/api/sheets/sync', async (req: Request, res: Response) => {
  try {
    const rawUrl = typeof req.body?.url === 'string' ? req.body.url.trim() : '';
    const rawFallbackScript =
      typeof req.body?.appsScriptUrl === 'string' ? req.body.appsScriptUrl.trim() : '';
    const forceRefresh = req.body?.forceRefresh === true;
    const normalizedScript = normalizeAppsScriptUrl(rawUrl);
    const targetUrl = normalizedScript ?? rawUrl;

    if (!targetUrl || !isAllowedGoogleUrl(targetUrl)) {
      res.status(400).json({
        error:
          '請輸入有效的 HTTPS Google Sheets 分享網址、CSV 發佈連結或 Google Apps Script Web App 網址。',
      });
      return;
    }

    const fallbackAppsScriptUrl =
      normalizeAppsScriptUrl(rawFallbackScript) ||
      (targetUrl.includes(DEFAULT_GOOGLE_SHEET_ID) ? DEFAULT_APPS_SCRIPT_URL : undefined);
    const cacheKey = `${targetUrl}||${fallbackAppsScriptUrl || ''}`;

    const now = Date.now();
    const cached = !forceRefresh ? sheetSyncCache.get(cacheKey) : undefined;
    if (cached && cached.expiresAt > now) {
      res.status(cached.status).json({ ...cached.body, cached: true });
      return;
    }

    let pending = inFlightSheetSyncs.get(cacheKey);
    if (!pending) {
      pending = fetchGoogleSheetSync(targetUrl, fallbackAppsScriptUrl).finally(() => {
        inFlightSheetSyncs.delete(cacheKey);
      });
      inFlightSheetSyncs.set(cacheKey, pending);
    }

    const result = await pending;
    if (result.status === 200 && result.body.ok) {
      sheetSyncCache.set(cacheKey, {
        expiresAt: Date.now() + SHEET_SYNC_CACHE_TTL_MS,
        status: result.status,
        body: result.body,
      });
      // Bound cache size cleanly
      if (sheetSyncCache.size > 30) {
        const oldest = sheetSyncCache.keys().next().value;
        if (oldest) sheetSyncCache.delete(oldest);
      }
    }

    res.status(result.status).json({ ...result.body, cached: false });
  } catch (err) {
    console.error('Error in /api/sheets/sync:', err);
    res.status(502).json({
      error: '連線至 Google Sheets 逾時或失敗，請確認網址正確且網路暢通。',
    });
  }
});

interface CachedUnavailableRulesEntry {
  rules: UnavailableDateRule[];
  sheetName: string;
  updatedAt: number;
}
const cachedUnavailableRulesBySheet = new Map<string, CachedUnavailableRulesEntry>();

function extractSheetIdFromUrl(url: string): string | null {
  const m = /\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/.exec(url);
  return m ? m[1] : null;
}

function sanitizeClientUnavailableRules(raw: unknown): UnavailableDateRule[] {
  if (!Array.isArray(raw)) return [];
  const valid: UnavailableDateRule[] = [];
  for (const item of raw.slice(0, 200)) {
    if (!item || typeof item !== 'object') continue;
    const start = String((item as Record<string, unknown>).start ?? '').trim();
    const end = String((item as Record<string, unknown>).end ?? '').trim();
    const rawStr = String((item as Record<string, unknown>).raw ?? '').trim().slice(0, 80);
    const note = String((item as Record<string, unknown>).note ?? '').trim().slice(0, 80);
    if (/^\d{4}-\d{2}-\d{2}$/.test(start) && /^\d{4}-\d{2}-\d{2}$/.test(end)) {
      valid.push({ start, end, raw: rawStr || start, note: note || undefined });
    }
  }
  return valid;
}

interface AppsScriptPostResult {
  httpStatus: number;
  ok: boolean;
  handled?: boolean;
  action?: string;
  code?: string;
  error?: string;
  snippet?: string;
  updated?: number;
  appended?: number;
  sheetName?: string;
  reservationSheetName?: string;
  rows?: number;
  version?: string;
  sheetWritten?: boolean;
  rowNumber?: number;
  emailSent?: boolean;
  emailError?: string;
  studentEmailSent?: boolean;
  studentEmailError?: string;
  calendarOk?: boolean;
  calendarName?: string;
  calendarCreated?: boolean;
  calendarEventId?: string;
  calendarError?: string;
  mailQuota?: number;
  triggerActive?: boolean;
  reminderScheduled?: boolean;
  reminderStatusText?: string;
  notifiedCount?: number;
  targetEmail?: string;
  mode?: string;
  message?: string;
  deletedRows?: number;
  reservationUpdated?: boolean;
  calendarDeleted?: boolean;
  columnIndex?: number;
  endpoint?: string;
}

async function sendAppsScriptRequest(
  startUrl: string,
  initialMethod: 'POST' | 'GET',
  bodyStr?: string
): Promise<AppsScriptPostResult> {
  let currentUrl = startUrl;
  let method: 'POST' | 'GET' = initialMethod;
  let response: globalThis.Response | null = null;

  for (let hop = 0; hop < 6; hop += 1) {
    if (!isAllowedGoogleUrl(currentUrl)) {
      if (isGoogleLoginRedirect(currentUrl)) {
        return {
          httpStatus: 403,
          ok: false,
          code: 'APPS_SCRIPT_AUTH_REQUIRED',
          error:
            'Apps Script 部署權限尚未公開（導向 Google 登入頁）：請開啟 Google Apps Script「部署 → 管理部署作業 → 編輯」，將「執行身分」設為「我」、「誰可以存取」改為「所有人（Anyone）」，儲存後重新部署。',
        };
      }
      return {
        httpStatus: 502,
        ok: false,
        code: 'DISALLOWED_REDIRECT',
        error: 'Apps Script 導向了非預期的網域，已中止請求以確保安全。',
      };
    }

    const headers: Record<string, string> = {
      Accept: 'application/json, text/plain;q=0.9, */*;q=0.8',
      'Accept-Language': 'zh-TW,zh;q=0.9,en-US;q=0.8,en;q=0.7',
    };
    if (method === 'POST') {
      headers['Content-Type'] = 'application/json; charset=utf-8';
    }

    response = await fetch(currentUrl, {
      method,
      headers,
      body: method === 'POST' ? bodyStr : undefined,
      redirect: 'manual',
      signal: AbortSignal.timeout(25000),
    });

    if (
      response.status === 301 ||
      response.status === 302 ||
      response.status === 303 ||
      response.status === 307 ||
      response.status === 308
    ) {
      const location = response.headers.get('location');
      if (!location) break;
      const nextUrl = new URL(location, currentUrl).toString();
      if (isGoogleLoginRedirect(nextUrl)) {
        return {
          httpStatus: 403,
          ok: false,
          code: 'APPS_SCRIPT_AUTH_REQUIRED',
          error:
            'Apps Script 部署權限尚未公開（需要登入 Google）：請開啟 Google Apps Script「部署 → 管理部署作業 → 編輯」，將「執行身分」設為「我」、「誰可以存取」改為「所有人（Anyone）」，儲存後重新部署。',
        };
      }
      currentUrl = nextUrl;
      if (response.status === 301 || response.status === 302 || response.status === 303) {
        method = 'GET';
      }
      continue;
    }

    break;
  }

  if (!response) {
    return {
      httpStatus: 502,
      ok: false,
      error: '無法取得 Google Apps Script 回應。',
    };
  }

  if (response.status === 401 || response.status === 403) {
    return {
      httpStatus: 403,
      ok: false,
      code: 'APPS_SCRIPT_AUTH_REQUIRED',
      error:
        'Apps Script 部署權限尚未公開（HTTP 401／需登入）：請開啟 Google Apps Script「部署 → 管理部署作業 → 編輯」，將「執行身分」設為「我」、「誰可以存取」改為「所有人（Anyone）」，儲存後重新部署即可直接回寫。',
    };
  }

  const bodyText = await response.text();
  const contentType = (response.headers.get('content-type') || '').toLowerCase();

  if (response.status === 404) {
    return {
      httpStatus: 502,
      ok: false,
      code: 'NOT_FOUND',
      error:
        '找不到此 Google Apps Script 部署（HTTP 404），請確認已複製最新「部署 → 管理部署作業」中結尾為 /exec 的網址。',
    };
  }

  // Try parsing JSON first even if Content-Type is text/plain
  const trimmedBody = bodyText.trim();
  if (trimmedBody.startsWith('{') || trimmedBody.startsWith('[')) {
    try {
      const parsed = JSON.parse(trimmedBody) as {
        ok?: boolean;
        handled?: boolean;
        action?: string;
        pong?: boolean;
        error?: string;
        updated?: number;
        appended?: number;
        sheetName?: string;
        reservationSheetName?: string;
        rows?: number;
        version?: string;
        sheetWritten?: boolean;
        rowNumber?: number;
        emailSent?: boolean;
        emailError?: string;
        studentEmailSent?: boolean;
        studentEmailError?: string;
        calendarOk?: boolean;
        calendarName?: string;
        calendarCreated?: boolean;
        calendarEventId?: string;
        calendarError?: string;
        mailQuota?: number;
        triggerActive?: boolean;
        reminderScheduled?: boolean;
        reminderStatusText?: string;
        notifiedCount?: number;
        targetEmail?: string;
        mode?: string;
        message?: string;
        deletedRows?: number;
        reservationUpdated?: boolean;
        calendarDeleted?: boolean;
        columnIndex?: number;
      };
      if (parsed && parsed.ok === false) {
        return {
          httpStatus: 502,
          ok: false,
          code: 'SCRIPT_RETURNED_ERROR',
          error: `Apps Script 執行錯誤：${parsed.error || '請確認試算表權限與程式碼版本。'}`,
        };
      }
      const actionWasHandled = Boolean(
        parsed?.handled ||
          parsed?.pong ||
          parsed?.sheetWritten ||
          typeof parsed?.updated === 'number' ||
          typeof parsed?.appended === 'number' ||
          typeof parsed?.deletedRows === 'number' ||
          typeof parsed?.notifiedCount === 'number' ||
          typeof parsed?.emailSent === 'boolean'
      );
      return {
        httpStatus: 200,
        ok: true,
        handled: actionWasHandled,
        action: parsed?.action,
        updated: parsed?.updated,
        appended: parsed?.appended,
        deletedRows: parsed?.deletedRows,
        reservationUpdated: parsed?.reservationUpdated,
        calendarDeleted: parsed?.calendarDeleted,
        columnIndex: parsed?.columnIndex,
        sheetName: parsed?.sheetName,
        reservationSheetName: parsed?.reservationSheetName,
        rows: parsed?.rows,
        version: parsed?.version,
        sheetWritten: parsed?.sheetWritten,
        rowNumber: parsed?.rowNumber,
        emailSent: parsed?.emailSent,
        emailError: parsed?.emailError,
        studentEmailSent: parsed?.studentEmailSent,
        studentEmailError: parsed?.studentEmailError,
        calendarOk: parsed?.calendarOk,
        calendarName: parsed?.calendarName,
        calendarCreated: parsed?.calendarCreated,
        calendarEventId: parsed?.calendarEventId,
        calendarError: parsed?.calendarError,
        mailQuota: parsed?.mailQuota,
        triggerActive: parsed?.triggerActive,
        reminderScheduled: parsed?.reminderScheduled,
        reminderStatusText: parsed?.reminderStatusText,
        notifiedCount: parsed?.notifiedCount,
        targetEmail: parsed?.targetEmail,
        mode: parsed?.mode,
        message: parsed?.message,
        endpoint: startUrl.split('?')[0],
      };
    } catch {
      // Fall through to HTML/text inspection
    }
  }

  if (
    contentType.includes('text/html') ||
    /^\s*<!doctype\s+html|^\s*<html/i.test(trimmedBody)
  ) {
    const diag = extractAppsScriptHtmlDiagnostics(bodyText);
    return {
      httpStatus: diag.httpStatus,
      ok: false,
      code: diag.code,
      error: diag.error,
      snippet: diag.snippet,
    };
  }

  if (!response.ok) {
    return {
      httpStatus: 502,
      ok: false,
      error: `Apps Script 回應失敗（HTTP ${response.status}），請確認部署 ID 是否正確且已發佈最新版本。`,
    };
  }

  return {
    httpStatus: 200,
    ok: true,
    endpoint: startUrl.split('?')[0],
  };
}

/**
 * Posts JSON to a Google Apps Script Web App with explicit redirect handling.
 * If the deployed Apps Script returns `MISSING_DOPOST`, automatically falls back to
 * `GET <url>?payload=<json>` when payload fits cleanly in query params (for doGet-only deployments).
 */
async function postToAppsScript(
  normalizedUrl: string,
  payload: unknown
): Promise<AppsScriptPostResult> {
  const bodyStr = JSON.stringify(payload ?? {});
  const postResult = await sendAppsScriptRequest(normalizedUrl, 'POST', bodyStr);

  if (postResult.ok || postResult.code !== 'MISSING_DOPOST') {
    return postResult;
  }

  // Fallback: attempt GET with ?payload=... ONLY accepted if the script explicitly
  // reports that it processed the action (prevents an old read-only doGet from silently faking success).
  const encodedPayload = encodeURIComponent(bodyStr);
  if (encodedPayload.length <= 6000) {
    const separator = normalizedUrl.includes('?') ? '&' : '?';
    const getUrl = `${normalizedUrl}${separator}payload=${encodedPayload}`;
    const getResult = await sendAppsScriptRequest(getUrl, 'GET');
    if (getResult.ok && getResult.handled) {
      return getResult;
    }
  }

  return postResult;
}

app.post('/api/sheets/test-script', requireAdminAuth, async (req: Request, res: Response) => {
  try {
    const rawEndpoint =
      typeof req.body?.appsScriptUrl === 'string' ? req.body.appsScriptUrl.trim() : '';
    const inspection = inspectAppsScriptUrl(rawEndpoint);
    if (!inspection.ok || !inspection.normalizedUrl) {
      res.status(400).json({ ok: false, error: inspection.error });
      return;
    }

    const result = await postToAppsScript(inspection.normalizedUrl, { type: 'ping' });
    res.status(result.httpStatus).json({
      ok: result.ok,
      code: result.code,
      error: result.error,
      snippet: result.snippet,
      sheetName: result.sheetName,
      reservationSheetName: result.reservationSheetName,
      rows: result.rows,
      version: result.version,
      calendarOk: result.calendarOk,
      calendarName: result.calendarName,
      calendarError: result.calendarError,
      mailQuota: result.mailQuota,
      triggerActive: result.triggerActive,
      endpoint: result.endpoint ?? inspection.normalizedUrl,
    });
  } catch (err) {
    console.error('Error in /api/sheets/test-script:', err);
    res.status(502).json({
      ok: false,
      error: '測試連線逾時或網路異常，請稍後再試。',
    });
  }
});

app.post('/api/sheets/log', async (req: Request, res: Response) => {
  try {
    const rawEndpoint =
      typeof req.body?.appsScriptUrl === 'string' ? req.body.appsScriptUrl.trim() : '';
    const payload = req.body?.payload;
    const payloadType =
      payload && typeof payload === 'object' && typeof payload.type === 'string'
        ? payload.type.trim()
        : '';

    // Allow anonymous student search traces, but require admin verification for all spreadsheet mutations
    if (payloadType !== 'search_log') {
      const token = extractBearerToken(req.headers.authorization);
      if (!adminAuth.verifyToken(token)) {
        res.setHeader('Cache-Control', 'no-store');
        res.status(401).json({
          ok: false,
          code: 'ADMIN_AUTH_REQUIRED',
          error: '寫回 Google Sheets 欄位需先完成管理員身份驗證。',
        });
        return;
      }
    }

    const inspection = inspectAppsScriptUrl(rawEndpoint);
    if (!inspection.ok || !inspection.normalizedUrl) {
      res.status(400).json({
        ok: false,
        error:
          inspection.error ||
          'Google Apps Script 網址或部署 ID 格式無效（可貼上完整 /exec 網址或 AKfycb... 部署 ID）。',
      });
      return;
    }

    const result = await postToAppsScript(inspection.normalizedUrl, payload ?? {});
    res.status(result.httpStatus).json({
      ok: result.ok,
      code: result.code,
      error: result.error,
      snippet: result.snippet,
      updated: result.updated,
      appended: result.appended,
      endpoint: result.endpoint ?? inspection.normalizedUrl,
    });
  } catch (err) {
    console.error('Error in /api/sheets/log:', err);
    res.status(502).json({
      ok: false,
      error: '無法連線到 Google Apps Script（逾時或網路異常），請稍後再試。',
    });
  }
});



app.post('/api/reservations', async (req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const body = req.body ?? {};
    const targetSheetUrl =
      typeof body.sheetUrl === 'string' && isAllowedGoogleUrl(body.sheetUrl.trim())
        ? body.sheetUrl.trim()
        : DEFAULT_GOOGLE_SHEET_URL;
    const sheetId = extractSheetIdFromUrl(targetSheetUrl);

    // Ensure server has up-to-date 「可預約時間」 rules before validating
    let serverUnavailableRules: UnavailableDateRule[] = [];
    if (sheetId) {
      const cachedRules = cachedUnavailableRulesBySheet.get(sheetId);
      if (cachedRules && Date.now() - cachedRules.updatedAt < 5 * 60 * 1000) {
        serverUnavailableRules = cachedRules.rules;
      } else {
        try {
          const syncRes = await fetchGoogleSheetSync(targetSheetUrl);
          if (syncRes.status === 200 && Array.isArray(syncRes.body.unavailableRules)) {
            serverUnavailableRules = syncRes.body.unavailableRules as UnavailableDateRule[];
          }
        } catch {
          // Fall back to client-supplied rules if Google Sheets is temporarily unreachable
        }
      }
    }

    const clientRules = sanitizeClientUnavailableRules(body.unavailableRules);
    const effectiveUnavailableRules =
      serverUnavailableRules.length > 0 ? serverUnavailableRules : clientRules;

    const validation = validateReservationInput(
      {
        itemId: body.itemId,
        itemName: body.itemName,
        mainCategory: body.mainCategory,
        subCategory: body.subCategory,
        studentName: body.studentName,
        studentId: body.studentId,
        pickupDate: body.pickupDate,
        pickupSlot: body.pickupSlot,
        teacherEmail: body.teacherEmail || DEFAULT_TEACHER_EMAIL,
      },
      new Date(),
      effectiveUnavailableRules
    );

    if (!validation.ok) {
      res.status(400).json({ ok: false, error: validation.error });
      return;
    }

    const rawEndpoint =
      typeof body.appsScriptUrl === 'string' ? body.appsScriptUrl.trim() : '';
    const inspection = inspectAppsScriptUrl(rawEndpoint);
    if (!inspection.ok || !inspection.normalizedUrl) {
      res.status(400).json({
        ok: false,
        code: 'INVALID_APPS_SCRIPT_URL',
        error:
          inspection.error ||
          '請先在「Sheets 連動」填寫有效的 Google Apps Script /exec 網址。',
        reservation: validation.data,
      });
      return;
    }

    const payload = buildReservationWritebackPayload(validation.data);
    const result = await postToAppsScript(inspection.normalizedUrl, payload);

    if (!result.ok) {
      res.status(result.httpStatus).json({
        ok: false,
        code: result.code,
        error: result.error,
        snippet: result.snippet,
        reservation: validation.data,
      });
      return;
    }

    res.json({
      ok: true,
      emailVerified: true,
      studentEmail: validation.data.studentEmail,
      studentEmailSent: Boolean(result.studentEmailSent),
      studentEmailError: result.studentEmailError,
      sheetWritten: result.sheetWritten !== false,
      sheetName: result.sheetName || '預約紀錄',
      rowNumber: result.rowNumber,
      emailSent: Boolean(result.emailSent),
      emailError: result.emailError,
      calendarCreated: Boolean(result.calendarCreated),
      calendarEventId: result.calendarEventId,
      calendarError: result.calendarError,
      reminderScheduled: result.reminderScheduled !== false,
      reminderStatusText:
        result.reminderStatusText ||
        `已排程於 ${validation.data.pickupDate} 08:00 再次提醒老師`,
      reservation: validation.data,
    });
  } catch (err) {
    console.error('Error in /api/reservations:', err);
    res.status(502).json({
      ok: false,
      error: '送出預約至 Google Sheets 時發生逾時或網路異常，請稍後再試。',
    });
  }
});

app.post(
  '/api/reservations/trigger-morning-reminder',
  requireAdminAuth,
  async (req: Request, res: Response) => {
  try {
    const body = req.body ?? {};
    const rawEndpoint =
      typeof body.appsScriptUrl === 'string' ? body.appsScriptUrl.trim() : '';
    const inspection = inspectAppsScriptUrl(rawEndpoint);
    if (!inspection.ok || !inspection.normalizedUrl) {
      res.status(400).json({
        ok: false,
        code: 'INVALID_APPS_SCRIPT_URL',
        error:
          inspection.error ||
          '請先在「Sheets 連動」填寫有效的 Google Apps Script /exec 網址。',
      });
      return;
    }

    const rawEmail =
      typeof body.teacherEmail === 'string' ? body.teacherEmail.trim() : '';
    const teacherEmail =
      rawEmail && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmail)
        ? rawEmail
        : DEFAULT_TEACHER_EMAIL;
    const mode = body.mode === 'today' ? 'today' : 'test-upcoming';

    const result = await postToAppsScript(inspection.normalizedUrl, {
      type: 'trigger_morning_reminder',
      mode,
      teacherEmail,
    });

    if (!result.ok) {
      res.status(result.httpStatus).json({
        ok: false,
        code: result.code,
        error: result.error,
        snippet: result.snippet,
      });
      return;
    }

    // Detect legacy v2.1/v2.2 script that ignores unknown actionType and returns updated:0, appended:0
    if (
      result.action !== 'trigger_morning_reminder' ||
      (typeof result.message !== 'string' && typeof result.emailSent !== 'boolean')
    ) {
      res.status(422).json({
        ok: false,
        code: 'SCRIPT_OUTDATED',
        error:
          '目前部署的 Apps Script 仍為舊版，尚未支援「手動 08:00 通知測試」。請到「Sheets 連動」複製最新 v2.3 範本、執行一次 authorizeAllPermissions，並選擇「新版本」重新部署！',
      });
      return;
    }

    res.json({
      ok: true,
      mode: result.mode ?? mode,
      emailSent: Boolean(result.emailSent),
      notifiedCount: result.notifiedCount ?? 0,
      targetEmail: result.targetEmail || teacherEmail,
      message:
        result.message ||
        `已觸發 08:00 通知（目標信箱：${result.targetEmail || teacherEmail}）。`,
      version: result.version,
    });
  } catch (err) {
    console.error('Error in /api/reservations/trigger-morning-reminder:', err);
    res.status(502).json({
      ok: false,
      error: '手動觸發 08:00 通知時發生逾時或網路異常，請稍後再試。',
    });
  }
});

// Admin-only: Complete pickup reservation & permanently delete the lost item from Google Sheets
app.post(
  '/api/reservations/complete',
  requireAdminAuth,
  async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const body = req.body ?? {};
      const itemId =
        typeof body.itemId === 'string' ? body.itemId.trim().slice(0, 60) : '';
      if (!itemId) {
        res.status(400).json({
          ok: false,
          error: '請提供要永久刪除的遺失物編號。',
        });
        return;
      }

      // Immediately clear server-side sheet sync cache so deleted items cannot resurface
      sheetSyncCache.clear();

      const rawEndpoint =
        typeof body.appsScriptUrl === 'string' ? body.appsScriptUrl.trim() : '';
      if (!rawEndpoint) {
        res.json({
          ok: true,
          sheetDeleted: false,
          code: 'NO_APPS_SCRIPT_URL',
          warning: '尚未設定 Google Apps Script 網址，已先從網站介面永久移除。',
        });
        return;
      }

      const inspection = inspectAppsScriptUrl(rawEndpoint);
      if (!inspection.ok || !inspection.normalizedUrl) {
        res.status(400).json({
          ok: false,
          code: 'INVALID_APPS_SCRIPT_URL',
          error:
            inspection.error ||
            '請先在「Sheets 連動」填寫有效的 Google Apps Script /exec 網址。',
        });
        return;
      }

      const result = await postToAppsScript(inspection.normalizedUrl, {
        type: 'delete_item',
        itemId,
        reservationId:
          typeof body.reservationId === 'string'
            ? body.reservationId.trim().slice(0, 80)
            : '',
        studentName:
          typeof body.studentName === 'string'
            ? body.studentName.trim().slice(0, 60)
            : '',
        studentId:
          typeof body.studentId === 'string'
            ? body.studentId.trim().slice(0, 40)
            : '',
        pickupDate:
          typeof body.pickupDate === 'string'
            ? body.pickupDate.trim().slice(0, 20)
            : '',
        pickupSlot:
          typeof body.pickupSlot === 'string'
            ? body.pickupSlot.trim().slice(0, 30)
            : '',
        calendarEventId:
          typeof body.calendarEventId === 'string'
            ? body.calendarEventId.trim().slice(0, 140)
            : '',
      });

      sheetSyncCache.clear();

      if (!result.ok) {
        res.status(result.httpStatus).json({
          ok: false,
          code: result.code,
          error: result.error,
        });
        return;
      }

      if (result.action !== 'delete_item') {
        res.json({
          ok: true,
          sheetDeleted: false,
          code: 'SCRIPT_OUTDATED',
          warning:
            '網站介面已永久移除此失物，但目前的 Apps Script 仍為舊版，尚未支援自動刪除 Google Sheets 資料列；請至「Sheets 連動」更新為 v2.4 範本並重新部署。',
        });
        return;
      }

      res.json({
        ok: true,
        sheetDeleted: true,
        deletedRows: result.deletedRows ?? 0,
        reservationUpdated: Boolean(result.reservationUpdated),
        calendarDeleted: Boolean(result.calendarDeleted),
        version: result.version,
        message:
          result.message ||
          `已從網站與 Google Sheets 永久刪除 ${itemId}。`,
      });
    } catch (err) {
      console.error('Error in /api/reservations/complete:', err);
      res.status(502).json({
        ok: false,
        error: '刪除 Google Sheets 失物資料時發生逾時或網路異常，請稍後再試。',
      });
    }
  }
);

// Admin-only: Rename a lost item and automatically write back to Google Sheets Column F (物品名稱)
app.post(
  '/api/items/rename',
  requireAdminAuth,
  async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const body = req.body ?? {};
      const itemId =
        typeof body.itemId === 'string' ? body.itemId.trim().slice(0, 60) : '';
      const cleanName = sanitizeLostItemName(
        typeof body.name === 'string' ? body.name : ''
      );
      if (!itemId) {
        res.status(400).json({
          ok: false,
          error: '缺少失物編號。',
        });
        return;
      }
      if (!cleanName) {
        res.status(400).json({
          ok: false,
          error: '請輸入有效的失物名稱（1～80 字）。',
        });
        return;
      }

      const rawEndpoint =
        typeof body.appsScriptUrl === 'string' ? body.appsScriptUrl.trim() : '';
      if (!rawEndpoint) {
        res.json({
          ok: true,
          sheetUpdated: false,
          code: 'NO_APPS_SCRIPT_URL',
          warning: '尚未設定 Google Apps Script 網址，已先儲存失物名稱至網站與雲端資料庫。',
        });
        return;
      }

      const inspection = inspectAppsScriptUrl(rawEndpoint);
      if (!inspection.ok || !inspection.normalizedUrl) {
        res.status(400).json({
          ok: false,
          code: 'INVALID_APPS_SCRIPT_URL',
          error:
            inspection.error ||
            '請先在「Sheets 連動」填寫有效的 Google Apps Script /exec 網址。',
        });
        return;
      }

      const built = buildRenameItemPayload(
        {
          id: itemId,
          mainCategory:
            typeof body.mainCategory === 'string'
              ? body.mainCategory.trim().slice(0, 40)
              : '',
          subCategory:
            typeof body.subCategory === 'string'
              ? body.subCategory.trim().slice(0, 60)
              : '',
          itemSeq:
            typeof body.itemSeq === 'number' && Number.isFinite(body.itemSeq)
              ? Math.max(0, Math.floor(body.itemSeq))
              : 0,
        },
        cleanName
      );
      if (!built.ok) {
        res.status(400).json({ ok: false, error: built.error });
        return;
      }

      const result = await postToAppsScript(inspection.normalizedUrl, built.payload);
      sheetSyncCache.clear();

      if (!result.ok) {
        res.status(result.httpStatus).json({
          ok: false,
          code: result.code,
          error: result.error,
        });
        return;
      }

      if (result.action !== 'rename_item') {
        res.json({
          ok: true,
          sheetUpdated: false,
          code: 'SCRIPT_OUTDATED',
          warning:
            '已更新網站與雲端中的失物名稱，但目前的 Apps Script 仍為舊版，尚未支援自動回寫「物品名稱」欄；請至「Sheets 連動」複製並重新部署 v2.7 範本。',
        });
        return;
      }

      res.json({
        ok: true,
        sheetUpdated: true,
        sheetName: result.sheetName,
        rowNumber: result.rowNumber,
        columnIndex: result.columnIndex,
        version: result.version,
        message:
          result.message ||
          `已將 ${itemId} 命名為「${cleanName}」並自動回寫至 Google Sheets！`,
      });
    } catch (err) {
      console.error('Error in /api/items/rename:', err);
      res.status(502).json({
        ok: false,
        error: '回寫失物名稱至 Google Sheets 時發生逾時或網路異常，請稍後再試。',
      });
    }
  }
);

// Admin-only: Withdraw pickup reservation (syncs withdrawn status & cancels calendar event in Apps Script)
app.post(
  '/api/reservations/withdraw',
  requireAdminAuth,
  async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const body = req.body ?? {};
      const itemId =
        typeof body.itemId === 'string' ? body.itemId.trim().slice(0, 60) : '';
      if (!itemId) {
        res.status(400).json({
          ok: false,
          error: '缺少預約失物編號。',
        });
        return;
      }

      const rawEndpoint =
        typeof body.appsScriptUrl === 'string' ? body.appsScriptUrl.trim() : '';
      if (!rawEndpoint) {
        res.json({ ok: true, sheetUpdated: false });
        return;
      }

      const inspection = inspectAppsScriptUrl(rawEndpoint);
      if (!inspection.ok || !inspection.normalizedUrl) {
        res.status(400).json({
          ok: false,
          code: 'INVALID_APPS_SCRIPT_URL',
          error:
            inspection.error ||
            '請先在「Sheets 連動」填寫有效的 Google Apps Script /exec 網址。',
        });
        return;
      }

      const result = await postToAppsScript(inspection.normalizedUrl, {
        type: 'withdraw_reservation',
        itemId,
        reservationId:
          typeof body.reservationId === 'string'
            ? body.reservationId.trim().slice(0, 80)
            : '',
        studentId:
          typeof body.studentId === 'string'
            ? body.studentId.trim().slice(0, 40)
            : '',
        pickupDate:
          typeof body.pickupDate === 'string'
            ? body.pickupDate.trim().slice(0, 20)
            : '',
        calendarEventId:
          typeof body.calendarEventId === 'string'
            ? body.calendarEventId.trim().slice(0, 140)
            : '',
      });

      if (!result.ok) {
        res.status(result.httpStatus).json({
          ok: false,
          code: result.code,
          error: result.error,
        });
        return;
      }

      res.json({
        ok: true,
        sheetUpdated: result.action === 'withdraw_reservation',
        reservationUpdated: Boolean(result.reservationUpdated),
        calendarDeleted: Boolean(result.calendarDeleted),
        version: result.version,
        message: result.message,
      });
    } catch (err) {
      console.error('Error in /api/reservations/withdraw:', err);
      res.status(502).json({
        ok: false,
        error: '同步撤回預約狀態時發生異常，請稍後再試。',
      });
    }
  }
);

async function startServer() {
  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  app.listen(PORT, HOST, () => {
    console.log(`失物招領處 version 1.0 server listening on http://${HOST}:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
