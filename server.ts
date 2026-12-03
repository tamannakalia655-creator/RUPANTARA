import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import express, { type Request, type Response, type NextFunction } from 'express';
import {
  AiServiceError,
  formatAiServiceError,
  generateFluxSchnellImage,
  generatePlainText,
  generateStructuredJson,
  getAiCapabilities,
  normalizeIncomingTurns,
  setRuntimeAiTextConfig,
} from './src/server/aiService.ts';
import {
  createNotebookCraftBrief,
  formatGeminiAudioError,
  generateCraftVoiceDescription,
  getGeminiAudioCapabilities,
  transcribeAudioWithGemini,
} from './src/server/geminiAudioService.ts';
import {
  checkSupabaseSchemaHealth,
  deleteProductInSupabase,
  ensureRootAdminProfileInSupabase,
  fetchPublicDataFromSupabase,
  fetchUserScopedDataFromSupabase,
  getSupabaseRootAdminEmail,
  isServerSupabaseConfigured,
  promoteArtisanProfileInSupabase,
  provisionArtisanInSupabase,
  provisionPublicUserInSupabase,
  syncAndConfirmSupabaseAuthUsers,
  updateProfileInSupabase,
  uploadImageToSupabaseStorage,
  upsertAdminAuthCredentialsInSupabase,
  upsertCraftInSupabase,
  upsertCustomizationRequestInSupabase,
  upsertOrderInSupabase,
  upsertPassportInSupabase,
  upsertProductInSupabase,
  upsertSavedCustomizationInSupabase,
  upsertStudentProjectInSupabase,
  verifySupabaseAccessToken,
  type SupabaseStorageBucket,
} from './src/server/supabase.ts';
import {
  CRAFTPULSE_ANALYTICS,
  SEED_ARTISANS,
  SEED_COMPLAINTS,
  SEED_CRAFTLOOP_PROJECTS,
  SEED_CRAFTS,
  SEED_CUSTOMIZATION_REQUESTS,
  SEED_ENQUIRIES,
  SEED_MOTIFS,
  SEED_NOTIFICATIONS,
  SEED_ORDERS,
  SEED_PASSPORTS,
  SEED_PRODUCTS,
  SEED_REVIEWS,
  SEED_STUDENT_CREATORS,
  SEED_SUPPORT_TICKETS,
  SEED_TEAM_MEMBERS,
  STUDENT_COLLECTION_POLICY,
} from './src/data/seedData.ts';
import type {
  AccountStatus,
  AppNotification,
  ArtisanCustomizationRequest,
  ArtisanProfile,
  AuthUser,
  Complaint,
  CraftHeritage,
  CraftLoopCommunityProject,
  CraftMotif,
  CraftPassport,
  CustomizableProductType,
  CustomizationConfig,
  CustomizationRequestHistoryEntry,
  CustomizationRequestStatus,
  Enquiry,
  MediaImageItem,
  MotifContribution,
  NotificationType,
  Order,
  OrderStatus,
  Product,
  ProductCategory,
  Review,
  StudentCreatorProfile,
  SupportTicket,
  TeamMemberInfo,
  UserRole,
  VoiceDescriptionEntry,
  VoiceLanguage,
} from './src/types/index.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT) || 3000;
const STORE_PATH = path.resolve(__dirname, '.rupantara-store.json');
const ACCOUNTS_REGISTRY_PATH = path.resolve(__dirname, 'server-accounts.json');
const CATALOG_REGISTRY_PATH = path.resolve(__dirname, 'server-catalog.json');
const UPLOADS_DIR = path.resolve(__dirname, 'server-uploads');
const LEGACY_UPLOADS_DIR = path.resolve(__dirname, '.rupantara-uploads');

if (!fs.existsSync(UPLOADS_DIR)) {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

const SAFE_IMAGE_FILENAME_RE = /^[a-zA-Z0-9_-]+\.(jpg|jpeg|png|webp)$/;
const SAFE_UPLOAD_FILENAME_RE = /^[a-zA-Z0-9_-]+\.(jpg|jpeg|png|webp|wav)$/;

function resolveUploadFilePath(filename: string): string | null {
  if (!SAFE_UPLOAD_FILENAME_RE.test(filename)) return null;
  const primary = path.resolve(UPLOADS_DIR, filename);
  if (primary.startsWith(UPLOADS_DIR + path.sep) && fs.existsSync(primary)) {
    return primary;
  }
  const legacy = path.resolve(LEGACY_UPLOADS_DIR, filename);
  if (legacy.startsWith(LEGACY_UPLOADS_DIR + path.sep) && fs.existsSync(legacy)) {
    return legacy;
  }
  return null;
}

function isAllowedSupabasePublicStorageUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return (
      parsed.protocol === 'https:' &&
      parsed.hostname.endsWith('.supabase.co') &&
      parsed.pathname.startsWith('/storage/v1/object/public/')
    );
  } catch {
    return false;
  }
}

function persistImageInput(raw: unknown, prefix = 'img'): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  if (isAllowedSupabasePublicStorageUrl(trimmed)) {
    return trimmed;
  }
  if (trimmed.startsWith('/api/uploads/')) {
    const base = trimmed.slice('/api/uploads/'.length);
    return SAFE_IMAGE_FILENAME_RE.test(base) ? trimmed : undefined;
  }
  if (trimmed.startsWith('/src/assets/images/') && !trimmed.includes('..')) {
    return trimmed;
  }
  const match = trimmed.match(/^data:image\/(jpeg|jpg|png|webp);base64,([A-Za-z0-9+/=\s]+)$/i);
  if (!match) return undefined;
  const extRaw = match[1].toLowerCase();
  const ext = extRaw === 'jpeg' ? 'jpg' : extRaw;
  const base64Clean = match[2].replace(/\s+/g, '');
  const buf = Buffer.from(base64Clean, 'base64');
  // Limit stored image size to 10MB
  if (buf.length < 32 || buf.length > 10 * 1024 * 1024) return undefined;
  const safePrefix = prefix.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 20) || 'img';
  const filename = `${safePrefix}-${Date.now()}-${crypto.randomBytes(4).toString('hex')}.${ext}`;
  const targetPath = path.resolve(UPLOADS_DIR, filename);
  if (!targetPath.startsWith(UPLOADS_DIR + path.sep)) return undefined;
  fs.writeFileSync(targetPath, buf);
  return `/api/uploads/${filename}`;
}

async function persistImageWithStorage(
  raw: unknown,
  bucket: SupabaseStorageBucket,
  prefix: string,
  userId?: string,
  accessToken?: string
): Promise<string | undefined> {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  if (isAllowedSupabasePublicStorageUrl(trimmed)) return trimmed;
  if (trimmed.startsWith('/src/assets/images/') && !trimmed.includes('..')) return trimmed;
  if (trimmed.startsWith('/api/uploads/')) {
    const base = trimmed.slice('/api/uploads/'.length);
    return SAFE_IMAGE_FILENAME_RE.test(base) ? trimmed : undefined;
  }
  if (/^data:image\/(jpeg|jpg|png|webp);base64,/i.test(trimmed)) {
    const sbUrl = await uploadImageToSupabaseStorage({
      bucket,
      dataUrl: trimmed,
      userId,
      prefix,
      accessToken,
    });
    if (sbUrl) return sbUrl;
  }
  return persistImageInput(trimmed, prefix);
}

function persistVoiceAudioBuffer(wavBuffer: Buffer, filenameBase: string): string {
  const safeBase = filenameBase.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 80) || 'voice';
  const filename = `${safeBase}.wav`;
  const targetPath = path.resolve(UPLOADS_DIR, filename);
  if (!targetPath.startsWith(UPLOADS_DIR + path.sep)) {
    throw new Error('Invalid voice audio target path.');
  }
  fs.writeFileSync(targetPath, wavBuffer);
  return `/api/uploads/${filename}`;
}

function uploadAssetExists(audioUrl?: string): boolean {
  if (!audioUrl || !audioUrl.startsWith('/api/uploads/')) return false;
  const filename = audioUrl.slice('/api/uploads/'.length);
  return resolveUploadFilePath(filename) !== null;
}

function deleteUploadAssetIfSafe(assetUrl?: string) {
  if (!assetUrl || !assetUrl.startsWith('/api/uploads/')) return;
  const filename = assetUrl.slice('/api/uploads/'.length);
  const targetPath = resolveUploadFilePath(filename);
  if (targetPath) {
    try {
      fs.unlinkSync(targetPath);
    } catch {
      // Non-fatal cleanup error
    }
  }
}

const MAX_GALLERY_IMAGES = 24;

function hasValidImageMagicBytes(buf: Buffer, ext: string): boolean {
  if (buf.length < 12) return false;
  if (ext === 'jpg' || ext === 'jpeg') {
    return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  }
  if (ext === 'png') {
    return (
      buf[0] === 0x89 &&
      buf[1] === 0x50 &&
      buf[2] === 0x4e &&
      buf[3] === 0x47 &&
      buf[4] === 0x0d &&
      buf[5] === 0x0a &&
      buf[6] === 0x1a &&
      buf[7] === 0x0a
    );
  }
  if (ext === 'webp') {
    return (
      buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buf.subarray(8, 12).toString('ascii') === 'WEBP'
    );
  }
  return false;
}

function validateAndPersistAdminImage(
  rawImage: unknown,
  prefix: string
): { url?: string; error?: string } {
  const trimmed = typeof rawImage === 'string' ? rawImage.trim() : '';
  if (!trimmed) {
    return { error: 'Please select a valid JPG, JPEG, PNG, or WEBP image.' };
  }
  const match = trimmed.match(/^data:image\/(jpeg|jpg|png|webp);base64,([A-Za-z0-9+/=\s]+)$/i);
  if (!match) {
    return {
      error: 'Unsupported image format. Only JPG, JPEG, PNG, and WEBP files are allowed.',
    };
  }
  const extRaw = match[1].toLowerCase();
  const ext = extRaw === 'jpeg' ? 'jpg' : extRaw;
  const buf = Buffer.from(match[2].replace(/\s+/g, ''), 'base64');
  if (buf.length < 32 || buf.length > 6 * 1024 * 1024) {
    return { error: 'Image file must be a valid image under 6 MB.' };
  }
  if (!hasValidImageMagicBytes(buf, ext)) {
    return {
      error: 'The uploaded file does not appear to be a valid JPG, PNG, or WEBP image.',
    };
  }
  const safePrefix = prefix.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 20) || 'img';
  const filename = `${safePrefix}-${Date.now()}-${crypto.randomBytes(4).toString('hex')}.${ext}`;
  const targetPath = path.resolve(UPLOADS_DIR, filename);
  if (!targetPath.startsWith(UPLOADS_DIR + path.sep)) {
    return { error: 'Unable to store uploaded image safely.' };
  }
  fs.writeFileSync(targetPath, buf);
  return { url: `/api/uploads/${filename}` };
}

function normalizeProductGallery(prod: Product): boolean {
  let mutated = false;
  const rawGallery = Array.isArray(prod.imageGallery) ? prod.imageGallery : [];
  const rawUrls = Array.isArray(prod.images) ? prod.images.filter((u) => typeof u === 'string' && u.trim()) : [];

  const gallery: MediaImageItem[] = [];
  const seenUrls = new Set<string>();

  for (const item of rawGallery) {
    if (!item || typeof item.url !== 'string' || !item.url.trim()) continue;
    const url = item.url.trim();
    if (seenUrls.has(url)) continue;
    seenUrls.add(url);
    gallery.push({
      id: typeof item.id === 'string' && item.id.trim() ? item.id.trim() : `img-${crypto.randomBytes(4).toString('hex')}`,
      url,
      alt: typeof item.alt === 'string' && item.alt.trim() ? item.alt.trim() : undefined,
      isPrimary: Boolean(item.isPrimary),
      addedAt: item.addedAt || prod.createdAt || '2026-10-01T08:00:00Z',
    });
  }

  for (const urlRaw of rawUrls) {
    const url = urlRaw.trim();
    if (!url || seenUrls.has(url)) continue;
    seenUrls.add(url);
    gallery.push({
      id: `img-${crypto.createHash('sha1').update(`${prod.id}:${url}`).digest('hex').slice(0, 10)}`,
      url,
      alt: gallery.length === 0 ? prod.imageAlt : undefined,
      isPrimary: gallery.length === 0,
      addedAt: prod.createdAt || '2026-10-01T08:00:00Z',
    });
    mutated = true;
  }

  if (gallery.length > 0) {
    let primaryIdx = gallery.findIndex((g) => g.isPrimary);
    if (primaryIdx === -1) {
      primaryIdx = 0;
      mutated = true;
    }
    const primaryItem = gallery[primaryIdx];
    const orderedGallery: MediaImageItem[] = [
      { ...primaryItem, isPrimary: true },
      ...gallery
        .filter((_, idx) => idx !== primaryIdx)
        .map((g) => ({ ...g, isPrimary: false })),
    ];
    const orderedUrls = orderedGallery.map((g) => g.url);
    const sameUrls =
      Array.isArray(prod.images) &&
      prod.images.length === orderedUrls.length &&
      prod.images.every((u, idx) => u === orderedUrls[idx]);
    if (!sameUrls || !Array.isArray(prod.imageGallery) || prod.imageGallery.length !== orderedGallery.length) {
      mutated = true;
    }
    prod.imageGallery = orderedGallery;
    prod.images = orderedUrls;
    if (orderedGallery[0].alt && prod.imageAlt !== orderedGallery[0].alt) {
      prod.imageAlt = orderedGallery[0].alt;
      mutated = true;
    }
  } else if (!Array.isArray(prod.imageGallery)) {
    prod.imageGallery = [];
    mutated = true;
  }

  return mutated;
}

function normalizeCraftGallery(craft: CraftHeritage): boolean {
  let mutated = false;
  const rawGallery = Array.isArray(craft.imageGallery) ? craft.imageGallery : [];
  const rawUrls = [
    ...(typeof craft.image === 'string' && craft.image.trim() ? [craft.image.trim()] : []),
    ...(Array.isArray(craft.images) ? craft.images.filter((u) => typeof u === 'string' && u.trim()) : []),
  ];

  const gallery: MediaImageItem[] = [];
  const seenUrls = new Set<string>();

  for (const item of rawGallery) {
    if (!item || typeof item.url !== 'string' || !item.url.trim()) continue;
    const url = item.url.trim();
    if (seenUrls.has(url)) continue;
    seenUrls.add(url);
    gallery.push({
      id: typeof item.id === 'string' && item.id.trim() ? item.id.trim() : `img-${crypto.randomBytes(4).toString('hex')}`,
      url,
      alt: typeof item.alt === 'string' && item.alt.trim() ? item.alt.trim() : undefined,
      isPrimary: Boolean(item.isPrimary),
      addedAt: item.addedAt || '2026-10-01T08:00:00Z',
    });
  }

  for (const urlRaw of rawUrls) {
    const url = urlRaw.trim();
    if (!url || seenUrls.has(url)) continue;
    seenUrls.add(url);
    gallery.push({
      id: `img-${crypto.createHash('sha1').update(`${craft.id}:${url}`).digest('hex').slice(0, 10)}`,
      url,
      alt: gallery.length === 0 ? craft.imageAlt : undefined,
      isPrimary: gallery.length === 0,
      addedAt: '2026-10-01T08:00:00Z',
    });
    mutated = true;
  }

  if (gallery.length > 0) {
    let primaryIdx = gallery.findIndex((g) => g.isPrimary);
    if (primaryIdx === -1) {
      primaryIdx = 0;
      mutated = true;
    }
    const primaryItem = gallery[primaryIdx];
    const orderedGallery: MediaImageItem[] = [
      { ...primaryItem, isPrimary: true },
      ...gallery
        .filter((_, idx) => idx !== primaryIdx)
        .map((g) => ({ ...g, isPrimary: false })),
    ];
    const orderedUrls = orderedGallery.map((g) => g.url);
    const sameUrls =
      Array.isArray(craft.images) &&
      craft.images.length === orderedUrls.length &&
      craft.images.every((u, idx) => u === orderedUrls[idx]);
    if (
      craft.image !== orderedUrls[0] ||
      !sameUrls ||
      !Array.isArray(craft.imageGallery) ||
      craft.imageGallery.length !== orderedGallery.length
    ) {
      mutated = true;
    }
    craft.imageGallery = orderedGallery;
    craft.images = orderedUrls;
    craft.image = orderedUrls[0];
    if (orderedGallery[0].alt && craft.imageAlt !== orderedGallery[0].alt) {
      craft.imageAlt = orderedGallery[0].alt;
      mutated = true;
    }
  } else if (!Array.isArray(craft.imageGallery)) {
    craft.imageGallery = [];
    craft.images = [];
    mutated = true;
  }

  return mutated;
}

function isUploadImageReferencedAnywhere(storeRef: StoreState, targetUrl: string): boolean {
  if (!targetUrl.startsWith('/api/uploads/')) return true;
  for (const p of storeRef.products) {
    if (p.images?.includes(targetUrl)) return true;
    if (p.imageGallery?.some((g) => g.url === targetUrl)) return true;
  }
  for (const c of storeRef.crafts) {
    if (c.image === targetUrl) return true;
    if (c.images?.includes(targetUrl)) return true;
    if (c.imageGallery?.some((g) => g.url === targetUrl)) return true;
  }
  for (const a of storeRef.artisans) {
    if (a.image === targetUrl) return true;
  }
  for (const m of storeRef.motifs) {
    if (m.image === targetUrl || m.imageUrl === targetUrl) return true;
  }
  return false;
}

function readStoredImageAsDataUrl(imageUrl: string | undefined): string | undefined {
  if (!imageUrl) return undefined;
  const trimmed = imageUrl.trim();
  if (trimmed.startsWith('data:image/')) return trimmed;
  if (trimmed.startsWith('/api/uploads/')) {
    const filename = trimmed.slice('/api/uploads/'.length);
    const resolved = resolveUploadFilePath(filename);
    if (resolved) {
      const ext = path.extname(resolved).toLowerCase();
      const mime = ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
      return `data:${mime};base64,${fs.readFileSync(resolved).toString('base64')}`;
    }
  }
  if (trimmed.startsWith('/src/assets/images/') && !trimmed.includes('..')) {
    const assetsDir = path.resolve(__dirname, 'src', 'assets', 'images');
    const resolved = path.resolve(__dirname, trimmed.replace(/^\/+/, ''));
    if (resolved.startsWith(assetsDir + path.sep) && fs.existsSync(resolved)) {
      const ext = path.extname(resolved).toLowerCase();
      const mime = ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
      return `data:${mime};base64,${fs.readFileSync(resolved).toString('base64')}`;
    }
  }
  return undefined;
}

// Session signing key (never hardcoded; uses env SESSION_SECRET or a locally persisted 256-bit random key)
const SESSION_KEY_PATH = path.resolve(__dirname, '.rupantara-session.key');
function loadOrCreateSessionSecret(): string {
  const fromEnv = String(process.env.SESSION_SECRET || '').trim();
  if (fromEnv.length >= 16) return fromEnv;
  try {
    if (fs.existsSync(SESSION_KEY_PATH)) {
      const stored = fs.readFileSync(SESSION_KEY_PATH, 'utf8').trim();
      if (stored.length >= 32) return stored;
    }
    const generated = crypto.randomBytes(32).toString('hex');
    fs.writeFileSync(SESSION_KEY_PATH, generated, { encoding: 'utf8', mode: 0o600 });
    return generated;
  } catch {
    return crypto.randomBytes(32).toString('hex');
  }
}
const SESSION_SECRET = loadOrCreateSessionSecret();

// Password hashing via scrypt
function hashPassword(password: string, existingSalt?: string): { hash: string; salt: string } {
  const salt = existingSalt || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return { hash: derived, salt };
}

function verifyPassword(password: string, storedHash: string, salt: string): boolean {
  const candidate = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(storedHash, 'hex');
  if (candidate.length !== expected.length) return false;
  return crypto.timingSafeEqual(candidate, expected);
}

// HMAC-signed Bearer token (7-day validity so artisan sessions remain active across days)
interface SessionPayload {
  id: string;
  email: string;
  role: UserRole;
  artisanId?: string;
  studentCreatorId?: string;
  exp: number;
}

function signToken(payload: Omit<SessionPayload, 'exp'>): string {
  const full: SessionPayload = {
    ...payload,
    exp: Date.now() + 1000 * 60 * 60 * 24 * 7,
  };
  const body = Buffer.from(JSON.stringify(full)).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(body).digest('base64url');
  return `${body}.${sig}`;
}

function verifyToken(token: string): SessionPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(body).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as SessionPayload;
    if (!parsed.exp || parsed.exp < Date.now()) return null;
    return parsed;
  } catch {
    return null;
  }
}

interface StoredUser extends AuthUser {
  passwordHash: string;
  passwordSalt: string;
}

interface StoreState {
  mayurbhanjV1Migrated?: boolean;
  v2PlatformMigrated?: boolean;
  users: StoredUser[];
  artisans: ArtisanProfile[];
  studentProfiles: StudentCreatorProfile[];
  crafts: CraftHeritage[];
  motifs: CraftMotif[];
  motifContributions: MotifContribution[];
  products: Product[];
  orders: Order[];
  reviews: Review[];
  enquiries: Enquiry[];
  complaints: Complaint[];
  supportTickets: SupportTicket[];
  passports: CraftPassport[];
  notifications: AppNotification[];
  craftLoopProjects: CraftLoopCommunityProject[];
  teamMembers: TeamMemberInfo[];
  customizations: Record<string, CustomizationConfig[]>;
  customizationRequests: ArtisanCustomizationRequest[];
  wishlists: Record<string, string[]>;
  newsletterEmails: string[];
  deletedProductIds?: string[];
  deletedCraftIds?: string[];
  analytics?: {
    productViews: Record<string, number>;
    searches: Record<string, number>;
  };
}

function createInitialStore(): StoreState {
  const adminPass = process.env.RUPANTARA_ADMIN_PASS || 'RupantaraAdmin#2026';
  const artisanPass = process.env.RUPANTARA_ARTISAN_PASS || 'RupantaraArtisan#2026';
  const buyerPass = process.env.RUPANTARA_BUYER_PASS || 'RupantaraBuyer#2026';
  const studentPass = process.env.RUPANTARA_STUDENT_PASS || 'RupantaraStudent#2026';

  const makeUser = (
    id: string,
    fullName: string,
    email: string,
    role: UserRole,
    rawPassword: string,
    extra: Partial<AuthUser> = {}
  ): StoredUser => {
    const { hash, salt } = hashPassword(rawPassword);
    return {
      id,
      fullName,
      email: email.toLowerCase(),
      role,
      phone: extra.phone || '+91 98610 00000',
      district: extra.district || 'Mayurbhanj',
      artisanId: extra.artisanId,
      studentCreatorId: extra.studentCreatorId,
      authProvider: 'credentials',
      isDemo: extra.isDemo ?? true,
      accountStatus: extra.accountStatus || 'ACTIVE',
      createdAt: '2026-10-01T08:00:00Z',
      passwordHash: hash,
      passwordSalt: salt,
    };
  };

  return {
    mayurbhanjV1Migrated: true,
    v2PlatformMigrated: true,
    users: [
      makeUser('user-buyer-1', 'Aditi Senapati', 'buyer@rupantara.in', 'BUYER', buyerPass, {
        phone: '+91 98610 11223',
        district: 'Baripada, Mayurbhanj',
      }),
      makeUser('user-artisan-1', 'Gohaldihi Sabai Weavers Collective', 'artisan@rupantara.in', 'ARTISAN', artisanPass, {
        phone: '+91 94370 44556',
        district: 'Mayurbhanj',
        artisanId: 'art-sabai-01',
      }),
      makeUser('user-artisan-2', 'Kuliana Dhokra Metal Studio', 'dhokra@rupantara.in', 'ARTISAN', artisanPass, {
        phone: '+91 94370 77889',
        district: 'Mayurbhanj',
        artisanId: 'art-dhokra-02',
      }),
      makeUser('user-artisan-3', 'Khiching & Kesana Stone Guild', 'stone@rupantara.in', 'ARTISAN', artisanPass, {
        phone: '+91 94370 33221',
        district: 'Mayurbhanj',
        artisanId: 'art-stone-03',
      }),
      makeUser('user-student-1', 'Ananya Murmu', 'student@rupantara.in', 'STUDENT', studentPass, {
        phone: '+91 98610 55441',
        district: 'Baripada, Mayurbhanj',
        studentCreatorId: 'stu-baripada-01',
      }),
      makeUser('user-admin-1', 'RUPANTARA Platform Admin', 'admin@rupantara.in', 'ADMIN', adminPass, {
        phone: '+91 98610 99000',
        district: 'Baripada, Mayurbhanj',
      }),
    ],
    artisans: [...SEED_ARTISANS],
    studentProfiles: [...SEED_STUDENT_CREATORS],
    crafts: [...SEED_CRAFTS],
    motifs: [...SEED_MOTIFS],
    motifContributions: [],
    products: [...SEED_PRODUCTS],
    orders: [...SEED_ORDERS],
    reviews: [...SEED_REVIEWS],
    enquiries: [...SEED_ENQUIRIES],
    complaints: [...SEED_COMPLAINTS],
    supportTickets: [...SEED_SUPPORT_TICKETS],
    passports: [...SEED_PASSPORTS],
    notifications: [...SEED_NOTIFICATIONS],
    craftLoopProjects: [...SEED_CRAFTLOOP_PROJECTS],
    teamMembers: [...SEED_TEAM_MEMBERS],
    customizations: {
      'user-buyer-1': [
        {
          id: 'cust-seed-1',
          name: 'Mayurbhanj Sabai & Natural-Dye Tote',
          baseProductId: 'prod-mbj-sabai-01',
          productType: 'Tote Bag',
          artStyle: 'Geometric Tribal Patterns',
          colorCombination: 'Earthy Brown & Beige',
          placement: 'Bag Centre',
          motifDensity: 'Balanced',
          basePrice: 899,
          customizationFee: 200,
          finalPrice: 1099,
          notes: 'Hand-braided Sabai grass border with terracotta natural dye diamond band.',
          createdAt: '2026-11-16T11:20:00Z',
        },
      ],
    },
    customizationRequests: [...SEED_CUSTOMIZATION_REQUESTS],
    wishlists: {
      'user-buyer-1': ['prod-mbj-sabai-01', 'prod-mbj-dhokra-01'],
    },
    newsletterEmails: [],
    analytics: {
      productViews: {
        'prod-saura-saree-01': 142,
        'prod-terracotta-jewellery-03': 128,
        'prod-saura-tote-04': 119,
        'prod-tribal-dupatta-02': 94,
        'prod-pattachitra-art-05': 88,
        'prod-sabai-basket-06': 81,
        'prod-sambalpuri-kurti-07': 106,
        'prod-pipili-cushion-08': 67,
        'prod-dhokra-sculpture-09': 61,
        'prod-terracotta-plaque-10': 74,
      },
      searches: {
        saura: 64,
        terracotta: 52,
        saree: 49,
        tote: 31,
        pattachitra: 29,
        sabai: 24,
        custom: 38,
      },
    },
  };
}

const DEMO_USER_IDS = new Set([
  'user-buyer-1',
  'user-artisan-1',
  'user-artisan-2',
  'user-artisan-3',
  'user-artisan-4',
  'user-student-1',
  'user-admin-1',
]);
const SEED_ARTISAN_IDS = new Set(SEED_ARTISANS.map((a) => a.id));
const SEED_STUDENT_IDS = new Set(SEED_STUDENT_CREATORS.map((s) => s.id));
const SEED_PRODUCT_IDS = new Set(SEED_PRODUCTS.map((p) => p.id));
const SEED_CRAFT_IDS = new Set(SEED_CRAFTS.map((c) => c.id));
const SEED_ORDER_IDS = new Set(SEED_ORDERS.map((o) => o.id));
const SEED_PASSPORT_IDS = new Set(SEED_PASSPORTS.map((p) => p.id));
const SEED_CRAFTLOOP_IDS = new Set(SEED_CRAFTLOOP_PROJECTS.map((p) => p.id));
const SEED_CUSTOM_REQ_IDS = new Set(SEED_CUSTOMIZATION_REQUESTS.map((r) => r.id));

function loadStore(): StoreState {
  try {
    if (fs.existsSync(STORE_PATH)) {
      const raw = fs.readFileSync(STORE_PATH, 'utf8');
      const parsed = JSON.parse(raw) as StoreState;
      if (parsed && Array.isArray(parsed.users) && Array.isArray(parsed.products)) {
        let changed = false;
        if (!Array.isArray(parsed.crafts)) parsed.crafts = [...SEED_CRAFTS];
        if (!Array.isArray(parsed.artisans)) parsed.artisans = [...SEED_ARTISANS];
        if (!Array.isArray(parsed.passports)) parsed.passports = [];
        if (!Array.isArray(parsed.studentProfiles)) {
          parsed.studentProfiles = [...SEED_STUDENT_CREATORS];
          changed = true;
        }
        if (!Array.isArray(parsed.customizationRequests)) {
          parsed.customizationRequests = [];
          changed = true;
        }

        // One-time non-destructive Mayurbhanj & Campus Collective migration (NEVER drops real user-created artisans)
        if (!parsed.mayurbhanjV1Migrated) {
          parsed.crafts = [...SEED_CRAFTS];
          const existingRealArtisans = (parsed.artisans || []).filter(
            (a) => !SEED_ARTISAN_IDS.has(a.id) && a.isDemo === false
          );
          parsed.artisans = [...existingRealArtisans, ...SEED_ARTISANS];
          parsed.passports = [...SEED_PASSPORTS];
          const nonDemoCustomProducts = parsed.products.filter((p) => !p.isDemoListing);
          parsed.products = [...SEED_PRODUCTS, ...nonDemoCustomProducts];
          const demoArtisanUser = parsed.users.find((u) => u.email === 'artisan@rupantara.in');
          if (demoArtisanUser) {
            demoArtisanUser.artisanId = 'art-sabai-01';
            demoArtisanUser.fullName = 'Gohaldihi Sabai Weavers Collective';
            demoArtisanUser.district = 'Mayurbhanj';
          }
          if (!parsed.users.some((u) => u.email === 'student@rupantara.in')) {
            const studentPass = process.env.RUPANTARA_STUDENT_PASS || 'RupantaraStudent#2026';
            const { hash, salt } = hashPassword(studentPass);
            parsed.users.push({
              id: 'user-student-1',
              fullName: 'Ananya Murmu',
              email: 'student@rupantara.in',
              phone: '+91 98610 55441',
              district: 'Baripada, Mayurbhanj',
              role: 'STUDENT',
              studentCreatorId: 'stu-baripada-01',
              authProvider: 'credentials',
              isDemo: true,
              accountStatus: 'ACTIVE',
              createdAt: '2026-10-01T08:00:00Z',
              passwordHash: hash,
              passwordSalt: salt,
            });
          }
          for (const stu of SEED_STUDENT_CREATORS) {
            if (!parsed.studentProfiles.some((s) => s.id === stu.id)) {
              parsed.studentProfiles.push(stu);
            }
          }
          for (const seedOrd of SEED_ORDERS) {
            if (!parsed.orders.some((o) => o.id === seedOrd.id)) {
              parsed.orders.unshift(seedOrd);
            }
          }
          parsed.mayurbhanjV1Migrated = true;
          changed = true;
        }

        // One-time non-destructive Platform V2 migration
        if (!parsed.v2PlatformMigrated) {
          if (!Array.isArray(parsed.notifications) || parsed.notifications.length === 0) {
            parsed.notifications = [...SEED_NOTIFICATIONS];
          }
          if (!Array.isArray(parsed.supportTickets) || parsed.supportTickets.length === 0) {
            parsed.supportTickets = [...SEED_SUPPORT_TICKETS];
          }
          if (!Array.isArray(parsed.craftLoopProjects) || parsed.craftLoopProjects.length === 0) {
            parsed.craftLoopProjects = [...SEED_CRAFTLOOP_PROJECTS];
          }
          if (!Array.isArray(parsed.motifs) || parsed.motifs.length === 0) {
            parsed.motifs = [...SEED_MOTIFS];
          }
          if (!Array.isArray(parsed.motifContributions)) {
            parsed.motifContributions = [];
          }
          if (!Array.isArray(parsed.teamMembers) || parsed.teamMembers.length === 0) {
            parsed.teamMembers = [...SEED_TEAM_MEMBERS];
          }
          if (!Array.isArray(parsed.customizationRequests) || parsed.customizationRequests.length === 0) {
            parsed.customizationRequests = [...SEED_CUSTOMIZATION_REQUESTS];
          }
          parsed.artisans = parsed.artisans.map((a) => {
            const seedMatch = SEED_ARTISANS.find((s) => s.id === a.id);
            return {
              ...a,
              availabilityStatus: a.availabilityStatus || seedMatch?.availabilityStatus || 'Available',
              typicalTurnaroundDays: a.typicalTurnaroundDays ?? seedMatch?.typicalTurnaroundDays ?? 10,
            };
          });
          parsed.v2PlatformMigrated = true;
          changed = true;
        }

        // Non-destructive account & profile reconciliation:
        // 1. Preserve all 4 seeded demo artisans if missing (never deleting real accounts)
        for (const seedArt of SEED_ARTISANS) {
          if (!parsed.artisans.some((a) => a.id === seedArt.id)) {
            parsed.artisans.push({ ...seedArt, createdAt: '2026-10-01T08:00:00Z', accountStatus: 'ACTIVE' });
            changed = true;
          }
        }

        // 2. Ensure every user has accurate isDemo and accountStatus flags
        for (const u of parsed.users) {
          const expectedDemo = DEMO_USER_IDS.has(u.id);
          if (typeof u.isDemo !== 'boolean') {
            u.isDemo = expectedDemo;
            changed = true;
          }
          if (!u.accountStatus) {
            u.accountStatus = 'ACTIVE';
            changed = true;
          }
        }

        // 3. Ensure every artisan profile has accurate isDemo (only the 4 seed artisans are demo), createdAt, and accountStatus
        for (const a of parsed.artisans) {
          const isSeedArtisan = SEED_ARTISAN_IDS.has(a.id);
          if (a.isDemo !== isSeedArtisan) {
            a.isDemo = isSeedArtisan;
            changed = true;
          }
          const linkedUser = parsed.users.find((u) => u.id === a.userId || u.artisanId === a.id);
          if (!a.createdAt) {
            a.createdAt = linkedUser?.createdAt || '2026-10-01T08:00:00Z';
            changed = true;
          }
          if (!a.accountStatus) {
            a.accountStatus = linkedUser?.accountStatus || 'ACTIVE';
            changed = true;
          }
          if (!a.email && linkedUser?.email) {
            a.email = linkedUser.email;
            changed = true;
          }
        }

        // 4. Reconcile any real ARTISAN user record that has no matching artisan profile
        for (const u of parsed.users) {
          if (u.role === 'ARTISAN') {
            const artId = u.artisanId || `art-${u.id}`;
            if (!u.artisanId) {
              u.artisanId = artId;
              changed = true;
            }
            if (!parsed.artisans.some((a) => a.id === artId || a.userId === u.id)) {
              const fallbackCraft = parsed.crafts[0] || SEED_CRAFTS[0];
              parsed.artisans.unshift({
                id: artId,
                userId: u.id,
                name: u.fullName,
                studioName: `${u.fullName} Craft Studio`,
                craftId: fallbackCraft.id,
                craftSpecialty: fallbackCraft.name,
                district: u.district || 'Mayurbhanj',
                village: u.district || 'Mayurbhanj',
                experienceYears: 5,
                bio: `Registered Mayurbhanj artisan studio led by ${u.fullName}.`,
                story: `Dedicated to authentic traditional craftsmanship in ${u.district || 'Mayurbhanj'}.`,
                image: fallbackCraft.image,
                verified: true,
                isDemo: DEMO_USER_IDS.has(u.id),
                email: u.email,
                phone: u.phone,
                accountStatus: u.accountStatus || 'ACTIVE',
                createdAt: u.createdAt || new Date().toISOString(),
                availabilityStatus: 'Available',
                typicalTurnaroundDays: 10,
              });
              changed = true;
            }
          }
          if (u.role === 'STUDENT') {
            const stuId = u.studentCreatorId || `stu-${u.id}`;
            if (!u.studentCreatorId) {
              u.studentCreatorId = stuId;
              changed = true;
            }
            if (!parsed.studentProfiles.some((s) => s.id === stuId || s.userId === u.id)) {
              parsed.studentProfiles.unshift({
                id: stuId,
                userId: u.id,
                fullName: u.fullName,
                email: u.email,
                phone: u.phone,
                college: 'Mayurbhanj Campus Collective',
                department: 'Student Creators',
                yearOfStudy: 'Student',
                district: u.district || 'Mayurbhanj',
                craftFocus: 'Handmade Campus Craft',
                bio: `Registered student creator on Rupantara Campus Collective.`,
                story: `Sharing handmade student creations with 0% platform commission.`,
                avatar: '/src/assets/images/campus_student_collective_crafts_1795658426760.jpg',
                joinedAt: u.createdAt || new Date().toISOString(),
                accountStatus: u.accountStatus || 'ACTIVE',
                isDemo: DEMO_USER_IDS.has(u.id),
              });
              changed = true;
            }
          }
        }

        // 5. Ensure studentProfiles have accurate isDemo and accountStatus
        for (const sp of parsed.studentProfiles) {
          const isSeedStu = SEED_STUDENT_IDS.has(sp.id);
          if (typeof sp.isDemo !== 'boolean') {
            sp.isDemo = isSeedStu;
            changed = true;
          }
          const linkedUser = parsed.users.find((u) => u.id === sp.userId || u.studentCreatorId === sp.id);
          if (!sp.email && linkedUser?.email) {
            sp.email = linkedUser.email;
            changed = true;
          }
          if (!sp.accountStatus) {
            sp.accountStatus = linkedUser?.accountStatus || 'ACTIVE';
            changed = true;
          }
        }

        if (!Array.isArray(parsed.notifications)) { parsed.notifications = []; changed = true; }
        if (!Array.isArray(parsed.supportTickets)) { parsed.supportTickets = []; changed = true; }
        if (!Array.isArray(parsed.craftLoopProjects)) { parsed.craftLoopProjects = [...SEED_CRAFTLOOP_PROJECTS]; changed = true; }
        if (!Array.isArray(parsed.motifs)) { parsed.motifs = [...SEED_MOTIFS]; changed = true; }
        if (!Array.isArray(parsed.motifContributions)) { parsed.motifContributions = []; changed = true; }
        if (!Array.isArray(parsed.teamMembers)) { parsed.teamMembers = [...SEED_TEAM_MEMBERS]; changed = true; }

        // 6. Non-destructively initialize persistent multi-image galleries for all crafts and products
        for (const prod of parsed.products) {
          if (normalizeProductGallery(prod)) changed = true;
        }
        for (const craft of parsed.crafts) {
          if (normalizeCraftGallery(craft)) changed = true;
        }

        if (mergePersistedAccounts(parsed)) changed = true;
        if (mergePersistedCatalog(parsed)) changed = true;

        if (changed) {
          saveStore(parsed);
        }
        return parsed;
      }
    }
  } catch (err) {
    console.warn('Reinitializing store after read error:', err);
  }
  const fresh = createInitialStore();
  for (const prod of fresh.products) normalizeProductGallery(prod);
  for (const craft of fresh.crafts) normalizeCraftGallery(craft);
  mergePersistedAccounts(fresh);
  mergePersistedCatalog(fresh);
  saveStore(fresh);
  return fresh;
}

interface PersistedAccountsRegistryV2 {
  version: 2;
  users: StoredUser[];
  artisans: ArtisanProfile[];
  studentProfiles: StudentCreatorProfile[];
}

function mergePersistedAccounts(state: StoreState): boolean {
  try {
    if (!fs.existsSync(ACCOUNTS_REGISTRY_PATH)) return false;
    const raw = fs.readFileSync(ACCOUNTS_REGISTRY_PATH, 'utf8');
    const parsed = JSON.parse(raw) as StoredUser[] | PersistedAccountsRegistryV2;
    const persistedUsers: StoredUser[] = Array.isArray(parsed)
      ? parsed
      : Array.isArray(parsed?.users)
        ? parsed.users
        : [];
    const persistedArtisans: ArtisanProfile[] =
      !Array.isArray(parsed) && Array.isArray(parsed?.artisans) ? parsed.artisans : [];
    const persistedStudents: StudentCreatorProfile[] =
      !Array.isArray(parsed) && Array.isArray(parsed?.studentProfiles) ? parsed.studentProfiles : [];

    let changed = false;

    for (const art of persistedArtisans) {
      if (!art || !art.id || SEED_ARTISAN_IDS.has(art.id)) continue;
      const idx = state.artisans.findIndex((a) => a.id === art.id);
      const normalizedArt: ArtisanProfile = {
        ...art,
        isDemo: false,
        accountStatus: art.accountStatus || 'ACTIVE',
      };
      if (idx < 0) {
        state.artisans.unshift(normalizedArt);
        changed = true;
      } else {
        const cur = state.artisans[idx];
        if (!cur.email && normalizedArt.email) {
          state.artisans[idx] = { ...cur, email: normalizedArt.email, userId: normalizedArt.userId || cur.userId };
          changed = true;
        }
      }
    }

    if (!Array.isArray(state.studentProfiles)) state.studentProfiles = [];
    for (const sp of persistedStudents) {
      if (!sp || !sp.id || SEED_STUDENT_IDS.has(sp.id)) continue;
      const idx = state.studentProfiles.findIndex((s) => s.id === sp.id);
      const normalizedSp: StudentCreatorProfile = {
        ...sp,
        isDemo: false,
        accountStatus: sp.accountStatus || 'ACTIVE',
      };
      if (idx < 0) {
        state.studentProfiles.unshift(normalizedSp);
        changed = true;
      } else {
        const cur = state.studentProfiles[idx];
        if (!cur.email && normalizedSp.email) {
          state.studentProfiles[idx] = { ...cur, email: normalizedSp.email, userId: normalizedSp.userId || cur.userId };
          changed = true;
        }
      }
    }

    for (const acc of persistedUsers) {
      if (!acc || !acc.email || !acc.passwordHash || !acc.passwordSalt || !acc.role) continue;
      const emailLower = String(acc.email).trim().toLowerCase();
      const existingIdx = state.users.findIndex(
        (u) =>
          u.email.toLowerCase() === emailLower ||
          u.id === acc.id ||
          (acc.artisanId && u.artisanId === acc.artisanId) ||
          (acc.studentCreatorId && u.studentCreatorId === acc.studentCreatorId)
      );
      const normalizedUser: StoredUser = {
        ...acc,
        email: emailLower,
        isDemo: false,
        accountStatus: acc.accountStatus || 'ACTIVE',
      };
      if (existingIdx >= 0) {
        const cur = state.users[existingIdx];
        if (
          cur.email.toLowerCase() !== normalizedUser.email ||
          cur.passwordHash !== normalizedUser.passwordHash ||
          cur.passwordSalt !== normalizedUser.passwordSalt ||
          cur.artisanId !== normalizedUser.artisanId ||
          cur.studentCreatorId !== normalizedUser.studentCreatorId
        ) {
          state.users[existingIdx] = { ...cur, ...normalizedUser };
          changed = true;
        }
      } else {
        state.users.unshift(normalizedUser);
        changed = true;
      }

      if (normalizedUser.artisanId) {
        const art = state.artisans.find((a) => a.id === normalizedUser.artisanId);
        if (art) {
          if (art.email !== normalizedUser.email || art.userId !== normalizedUser.id) {
            art.email = normalizedUser.email;
            art.userId = normalizedUser.id;
            changed = true;
          }
        }
      }
      if (normalizedUser.studentCreatorId) {
        const sp = state.studentProfiles.find((s) => s.id === normalizedUser.studentCreatorId);
        if (sp) {
          if (sp.email !== normalizedUser.email || sp.userId !== normalizedUser.id) {
            sp.email = normalizedUser.email;
            sp.userId = normalizedUser.id;
            changed = true;
          }
        }
      }
    }
    return changed;
  } catch (err) {
    console.warn('Could not read persisted accounts registry:', err);
    return false;
  }
}

function persistAccountsRegistry(state: StoreState) {
  try {
    const nonDemoAccounts = state.users.filter(
      (u) =>
        !u.isDemo &&
        !DEMO_USER_IDS.has(u.id) &&
        Boolean(u.email && u.passwordHash && u.passwordSalt)
    );
    const nonDemoArtisans = state.artisans.filter(
      (a) => !a.isDemo && !SEED_ARTISAN_IDS.has(a.id)
    );
    const nonDemoStudents = (state.studentProfiles || []).filter(
      (s) => !s.isDemo && !SEED_STUDENT_IDS.has(s.id)
    );
    if (
      nonDemoAccounts.length === 0 &&
      nonDemoArtisans.length === 0 &&
      nonDemoStudents.length === 0
    ) {
      return;
    }
    const payload: PersistedAccountsRegistryV2 = {
      version: 2,
      users: nonDemoAccounts,
      artisans: nonDemoArtisans,
      studentProfiles: nonDemoStudents,
    };
    const tmpPath = `${ACCOUNTS_REGISTRY_PATH}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(payload, null, 2), 'utf8');
    fs.renameSync(tmpPath, ACCOUNTS_REGISTRY_PATH);
  } catch (err) {
    console.warn('Could not persist accounts registry:', err);
  }
}

interface PersistedCatalogRegistryV1 {
  version: 1;
  updatedAt: string;
  products: Product[];
  deletedProductIds: string[];
  crafts: CraftHeritage[];
  deletedCraftIds: string[];
  orders: Order[];
  customizationRequests: ArtisanCustomizationRequest[];
  passports: CraftPassport[];
  craftLoopProjects: CraftLoopCommunityProject[];
}

function recordDeletedProductId(state: StoreState, productId: string) {
  if (!Array.isArray(state.deletedProductIds)) state.deletedProductIds = [];
  if (productId && !state.deletedProductIds.includes(productId)) {
    state.deletedProductIds.push(productId);
  }
}

function isProductDeleted(state: StoreState, productId: string): boolean {
  return Array.isArray(state.deletedProductIds) && state.deletedProductIds.includes(productId);
}

function isCraftDeleted(state: StoreState, craftId: string): boolean {
  return Array.isArray(state.deletedCraftIds) && state.deletedCraftIds.includes(craftId);
}

function mergePersistedCatalog(state: StoreState): boolean {
  try {
    if (!fs.existsSync(CATALOG_REGISTRY_PATH)) return false;
    const raw = fs.readFileSync(CATALOG_REGISTRY_PATH, 'utf8');
    const parsed = JSON.parse(raw) as Partial<PersistedCatalogRegistryV1>;
    if (!parsed || typeof parsed !== 'object') return false;

    let changed = false;

    if (!Array.isArray(state.deletedProductIds)) state.deletedProductIds = [];
    const deletedProdSet = new Set<string>(state.deletedProductIds);
    for (const id of Array.isArray(parsed.deletedProductIds) ? parsed.deletedProductIds : []) {
      if (typeof id === 'string' && id && !deletedProdSet.has(id)) {
        deletedProdSet.add(id);
        state.deletedProductIds.push(id);
        changed = true;
      }
    }

    if (!Array.isArray(state.deletedCraftIds)) state.deletedCraftIds = [];
    const deletedCraftSet = new Set<string>(state.deletedCraftIds);
    for (const id of Array.isArray(parsed.deletedCraftIds) ? parsed.deletedCraftIds : []) {
      if (typeof id === 'string' && id && !deletedCraftSet.has(id)) {
        deletedCraftSet.add(id);
        state.deletedCraftIds.push(id);
        changed = true;
      }
    }

    // Merge persisted crafts (custom or updated) and enforce craft tombstones
    for (const craft of Array.isArray(parsed.crafts) ? parsed.crafts : []) {
      if (!craft || !craft.id || deletedCraftSet.has(craft.id)) continue;
      const idx = state.crafts.findIndex((c) => c.id === craft.id);
      if (idx < 0) {
        const clone = { ...craft };
        normalizeCraftGallery(clone);
        state.crafts.push(clone);
        changed = true;
      } else {
        const cur = state.crafts[idx];
        const nextStr = JSON.stringify({ ...cur, ...craft });
        if (nextStr !== JSON.stringify(cur)) {
          state.crafts[idx] = { ...cur, ...craft };
          normalizeCraftGallery(state.crafts[idx]);
          changed = true;
        }
      }
    }
    if (deletedCraftSet.size > 0) {
      const before = state.crafts.length;
      state.crafts = state.crafts.filter((c) => !deletedCraftSet.has(c.id));
      if (state.crafts.length !== before) changed = true;
    }

    // Merge persisted products (all non-demo + any modified products) and enforce deleted tombstones
    for (const prod of Array.isArray(parsed.products) ? parsed.products : []) {
      if (!prod || !prod.id || deletedProdSet.has(prod.id)) continue;
      const idx = state.products.findIndex((p) => p.id === prod.id);
      if (idx < 0) {
        const clone = { ...prod };
        normalizeProductGallery(clone);
        state.products.unshift(clone);
        changed = true;
      } else {
        const cur = state.products[idx];
        const merged = { ...cur, ...prod };
        if (JSON.stringify(merged) !== JSON.stringify(cur)) {
          state.products[idx] = merged;
          normalizeProductGallery(state.products[idx]);
          changed = true;
        }
      }
    }
    if (deletedProdSet.size > 0) {
      const before = state.products.length;
      state.products = state.products.filter((p) => !deletedProdSet.has(p.id));
      if (state.products.length !== before) changed = true;
    }

    // Merge persisted non-demo orders, customization requests, passports, and CraftLoop projects
    for (const ord of Array.isArray(parsed.orders) ? parsed.orders : []) {
      if (!ord || !ord.id) continue;
      const idx = state.orders.findIndex((o) => o.id === ord.id);
      if (idx < 0) {
        state.orders.unshift(ord);
        changed = true;
      } else if (JSON.stringify(state.orders[idx]) !== JSON.stringify(ord)) {
        state.orders[idx] = { ...state.orders[idx], ...ord };
        changed = true;
      }
    }

    if (!Array.isArray(state.customizationRequests)) state.customizationRequests = [];
    for (const reqItem of Array.isArray(parsed.customizationRequests) ? parsed.customizationRequests : []) {
      if (!reqItem || !reqItem.id) continue;
      const idx = state.customizationRequests.findIndex((r) => r.id === reqItem.id);
      if (idx < 0) {
        state.customizationRequests.unshift(reqItem);
        changed = true;
      } else if (JSON.stringify(state.customizationRequests[idx]) !== JSON.stringify(reqItem)) {
        state.customizationRequests[idx] = { ...state.customizationRequests[idx], ...reqItem };
        changed = true;
      }
    }

    for (const pp of Array.isArray(parsed.passports) ? parsed.passports : []) {
      if (!pp || !pp.id) continue;
      if (!state.passports.some((x) => x.id === pp.id)) {
        state.passports.unshift(pp);
        changed = true;
      }
    }

    if (!Array.isArray(state.craftLoopProjects)) state.craftLoopProjects = [];
    for (const proj of Array.isArray(parsed.craftLoopProjects) ? parsed.craftLoopProjects : []) {
      if (!proj || !proj.id) continue;
      if (!state.craftLoopProjects.some((x) => x.id === proj.id)) {
        state.craftLoopProjects.unshift(proj);
        changed = true;
      }
    }

    return changed;
  } catch (err) {
    console.warn('Could not read persisted catalog registry:', err);
    return false;
  }
}

function persistCatalogRegistry(state: StoreState) {
  try {
    const seedProductById = new Map(SEED_PRODUCTS.map((p) => [p.id, p]));
    const persistedProducts = state.products.filter((p) => {
      if (!SEED_PRODUCT_IDS.has(p.id) || p.isDemoListing === false) return true;
      const seedRef = seedProductById.get(p.id);
      if (!seedRef) return true;
      // Persist any seed product whose stock, price, name, description, customizable, approvalStatus, or images changed
      return (
        p.stock !== seedRef.stock ||
        p.price !== seedRef.price ||
        p.name !== seedRef.name ||
        p.description !== seedRef.description ||
        p.customizable !== seedRef.customizable ||
        p.approvalStatus !== seedRef.approvalStatus ||
        p.craftId !== seedRef.craftId ||
        JSON.stringify(p.images || []) !== JSON.stringify(seedRef.images || [])
      );
    });

    const seedCraftById = new Map(SEED_CRAFTS.map((c) => [c.id, c]));
    const persistedCrafts = state.crafts.filter((c) => {
      if (!SEED_CRAFT_IDS.has(c.id)) return true;
      const seedRef = seedCraftById.get(c.id);
      if (!seedRef) return true;
      return (
        c.name !== seedRef.name ||
        c.summary !== seedRef.summary ||
        c.image !== seedRef.image ||
        (c.images?.length || 0) > 1
      );
    });

    const persistedOrders = state.orders.filter((o) => !SEED_ORDER_IDS.has(o.id));
    const persistedCustomReqs = (state.customizationRequests || []).filter(
      (r) => !SEED_CUSTOM_REQ_IDS.has(r.id)
    );
    const persistedPassports = state.passports.filter((p) => !SEED_PASSPORT_IDS.has(p.id));
    const persistedCraftLoop = (state.craftLoopProjects || []).filter(
      (p) => !SEED_CRAFTLOOP_IDS.has(p.id)
    );
    const deletedProductIds = Array.isArray(state.deletedProductIds) ? state.deletedProductIds : [];
    const deletedCraftIds = Array.isArray(state.deletedCraftIds) ? state.deletedCraftIds : [];

    const payload: PersistedCatalogRegistryV1 = {
      version: 1,
      updatedAt: new Date().toISOString(),
      products: persistedProducts,
      deletedProductIds,
      crafts: persistedCrafts,
      deletedCraftIds,
      orders: persistedOrders,
      customizationRequests: persistedCustomReqs,
      passports: persistedPassports,
      craftLoopProjects: persistedCraftLoop,
    };
    const tmpPath = `${CATALOG_REGISTRY_PATH}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(payload, null, 2), 'utf8');
    fs.renameSync(tmpPath, CATALOG_REGISTRY_PATH);
  } catch (err) {
    console.warn('Could not persist catalog registry:', err);
  }
}

function saveStore(state: StoreState) {
  try {
    const tmpPath = `${STORE_PATH}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(state, null, 2), 'utf8');
    fs.renameSync(tmpPath, STORE_PATH);
    persistAccountsRegistry(state);
    persistCatalogRegistry(state);
  } catch (err) {
    console.warn('Could not persist store to disk:', err);
  }
}

const store = loadStore();

function findUserIdByArtisanId(artisanId?: string): string | undefined {
  if (!artisanId) return undefined;
  const userMatch = store.users.find((u) => u.artisanId === artisanId);
  if (userMatch) return userMatch.id;
  const profile = store.artisans.find((a) => a.id === artisanId);
  return profile?.userId;
}

function findUserIdByStudentId(studentCreatorId?: string): string | undefined {
  if (!studentCreatorId) return undefined;
  const userMatch = store.users.find((u) => u.studentCreatorId === studentCreatorId);
  if (userMatch) return userMatch.id;
  const profile = (store.studentProfiles || []).find((s) => s.id === studentCreatorId);
  return profile?.userId;
}

function createNotification(params: {
  recipientUserId: string;
  recipientRole: UserRole;
  type: NotificationType;
  title: string;
  message: string;
  relatedId?: string;
  relatedUrl?: string;
  relatedLabel?: string;
}): AppNotification {
  if (!Array.isArray(store.notifications)) {
    store.notifications = [];
  }
  const recipientArtisanId =
    params.recipientRole === 'ARTISAN'
      ? store.users.find((u) => u.id === params.recipientUserId)?.artisanId
      : undefined;
  const notif: AppNotification = {
    id: `notif-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
    recipientUserId: params.recipientUserId,
    recipientRole: params.recipientRole,
    artisanId: recipientArtisanId,
    type: params.type,
    title: params.title.slice(0, 140),
    message: params.message.slice(0, 420),
    relatedId: params.relatedId,
    relatedUrl: params.relatedUrl,
    relatedLabel: params.relatedLabel,
    isRead: false,
    createdAt: new Date().toISOString(),
  };
  store.notifications.unshift(notif);
  // Keep latest 500 notifications
  if (store.notifications.length > 500) {
    store.notifications = store.notifications.slice(0, 500);
  }
  return notif;
}

function ensureDeadlineRemindersForUser(user: StoredUser) {
  const todayStr = new Date().toISOString().slice(0, 10);
  const nowMs = Date.now();
  const activeStatuses = new Set<string>([
    'Pending',
    'PENDING_REVIEW',
    'Accepted',
    'ACCEPTED',
    'In Production',
    'Awaiting Buyer Approval',
    'Modification Requested',
  ]);
  let created = false;
  for (const reqItem of store.customizationRequests || []) {
    if (!activeStatuses.has(reqItem.status)) continue;
    const deadlineStr = reqItem.committedCompletionDate || reqItem.preferredCompletionDate;
    if (!deadlineStr) continue;
    const deadlineMs = Date.parse(`${deadlineStr}T23:59:59Z`);
    if (!Number.isFinite(deadlineMs)) continue;
    const daysLeft = Math.ceil((deadlineMs - nowMs) / (1000 * 60 * 60 * 24));
    if (daysLeft > 3) continue;

    const isArtisanRecipient = user.role === 'ARTISAN' && user.artisanId === reqItem.artisanId;
    const isBuyerRecipient = user.role === 'BUYER' && (reqItem.buyerId === user.id || reqItem.buyerEmail.toLowerCase() === user.email.toLowerCase());
    if (!isArtisanRecipient && !isBuyerRecipient) continue;

    const alreadySentToday = (store.notifications || []).some(
      (n) =>
        n.recipientUserId === user.id &&
        n.type === 'DEADLINE_REMINDER' &&
        n.relatedId === reqItem.id &&
        n.createdAt.slice(0, 10) === todayStr
    );
    if (alreadySentToday) continue;

    const overdue = daysLeft < 0;
    createNotification({
      recipientUserId: user.id,
      recipientRole: user.role,
      type: 'DEADLINE_REMINDER',
      title: overdue
        ? `Overdue Production Deadline — ${reqItem.requestNumber}`
        : `Upcoming Deadline (${daysLeft === 0 ? 'Today' : `${daysLeft}d left`}) — ${reqItem.requestNumber}`,
      message: overdue
        ? `"${reqItem.designTitle}" passed its target date (${deadlineStr}). Please review status and update the timeline.`
        : `"${reqItem.designTitle}" has a target completion date of ${deadlineStr}.`,
      relatedId: reqItem.id,
      relatedUrl: user.role === 'ARTISAN' ? '/dashboard/artisan?tab=customizations' : '/dashboard/buyer',
      relatedLabel: 'Review Request',
    });
    created = true;
  }
  if (created) {
    saveStore(store);
  }
}

function sanitizeUser(u: StoredUser): AuthUser {
  const { passwordHash: _h, passwordSalt: _s, ...publicUser } = u;
  return publicUser;
}

interface AuthedRequest extends Request {
  authUser?: StoredUser;
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!token) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  const payload = verifyToken(token);
  if (!payload) {
    res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
    return;
  }
  const user = store.users.find((u) => u.id === payload.id);
  if (!user) {
    res.status(401).json({ error: 'Account no longer exists.' });
    return;
  }
  if (user.accountStatus === 'SUSPENDED') {
    res.status(403).json({ error: 'This account is currently suspended. Please contact RUPANTARA support.' });
    return;
  }
  req.authUser = user;
  next();
}

function requireRole(...roles: UserRole[]) {
  return (req: AuthedRequest, res: Response, next: NextFunction) => {
    if (!req.authUser || !roles.includes(req.authUser.role)) {
      res.status(403).json({
        error: 'You do not have permission to perform this action.',
        requiredRoles: roles,
        currentRole: req.authUser?.role || null,
      });
      return;
    }
    next();
  };
}

/**
 * Deterministically links an authenticated ARTISAN user to their studio record
 * (by artisanId, userId, or verified studio email for active non-demo artisans)
 * so every /api/artisan/* route scopes strictly to that artisan's own data.
 */
function resolveArtisanContextForUser(user: StoredUser): {
  artisanId: string | undefined;
  profile: ArtisanProfile | undefined;
} {
  const emailLower = user.email.trim().toLowerCase();
  const profile =
    (user.artisanId ? store.artisans.find((a) => a.id === user.artisanId) : undefined) ||
    store.artisans.find((a) => a.userId === user.id) ||
    store.artisans.find((a) => !a.isDemo && a.email && a.email.trim().toLowerCase() === emailLower);

  let changed = false;
  if (profile) {
    if (user.artisanId !== profile.id) {
      user.artisanId = profile.id;
      changed = true;
    }
    if (profile.userId !== user.id) {
      profile.userId = user.id;
      changed = true;
    }
    if (!profile.email && emailLower) {
      profile.email = emailLower;
      changed = true;
    }
  }
  if (changed) {
    saveStore(store);
  }
  return {
    artisanId: profile?.id || user.artisanId,
    profile,
  };
}

function optionalAuth(req: AuthedRequest, _res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (token) {
    const payload = verifyToken(token);
    if (payload) {
      const user = store.users.find((u) => u.id === payload.id);
      if (user) {
        req.authUser = user;
      }
    }
  }
  next();
}

const app = express();
app.use(express.json({ limit: '15mb' }));

// Security headers (iframe-friendly, no X-Frame-Options conflict)
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

// Serve persisted generated & uploaded images and voice audio safely with strict filename validation & path confinement
app.get('/api/uploads/:filename', (req, res) => {
  const filename = String(req.params.filename || '');
  if (!SAFE_UPLOAD_FILENAME_RE.test(filename)) {
    res.status(400).json({ error: 'Invalid asset filename.' });
    return;
  }
  const targetPath = resolveUploadFilePath(filename);
  if (!targetPath) {
    res.status(404).json({ error: 'Media asset not found.' });
    return;
  }
  const ext = path.extname(targetPath).toLowerCase();
  const contentType =
    ext === '.wav'
      ? 'audio/wav'
      : ext === '.png'
        ? 'image/png'
        : ext === '.webp'
          ? 'image/webp'
          : 'image/jpeg';
  res.setHeader('Content-Type', contentType);
  if (ext === '.wav') {
    res.setHeader('Accept-Ranges', 'bytes');
  }
  res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  res.sendFile(targetPath);
});

// ========================
// PUBLIC CATALOG ENDPOINTS
// ========================
app.get('/api/bootstrap', (_req, res) => {
  const approvedProducts = store.products.filter((p) => p.approvalStatus === 'APPROVED');
  res.json({
    crafts: store.crafts,
    motifs: store.motifs || SEED_MOTIFS,
    artisans: store.artisans.map(({ email: _e, ...pub }) => pub),
    studentProfiles: store.studentProfiles || [],
    studentPolicy: STUDENT_COLLECTION_POLICY,
    products: approvedProducts,
    reviews: store.reviews,
    passports: store.passports,
    craftLoopProjects: store.craftLoopProjects || [],
    teamMembers: store.teamMembers || SEED_TEAM_MEMBERS,
  });
});

app.get('/api/passports/:id', (req, res) => {
  const lookup = String(req.params.id || '').trim().toLowerCase();
  const passport = store.passports.find(
    (p) => p.id.toLowerCase() === lookup || p.accessionCode.toLowerCase() === lookup
  );
  if (!passport) {
    res.status(404).json({ error: 'Kala Passport record not found.' });
    return;
  }
  const artisan = passport.issuedByArtisanId
    ? store.artisans.find((a) => a.id === passport.issuedByArtisanId)
    : store.artisans.find((a) => a.studioName === passport.artisanStudioName);
  const linkedProduct = passport.linkedProductIds?.[0]
    ? store.products.find((p) => p.id === passport.linkedProductIds[0])
    : undefined;
  const customizationRequest = passport.linkedCustomizationRequestId
    ? (store.customizationRequests || []).find((r) => r.id === passport.linkedCustomizationRequestId)
    : undefined;
  const safeArtisan = artisan ? (({ email: _e, ...pub }) => pub)(artisan) : null;
  res.json({
    passport,
    artisan: safeArtisan,
    product: linkedProduct || null,
    customizationRequest: customizationRequest
      ? {
          id: customizationRequest.id,
          requestNumber: customizationRequest.requestNumber,
          designTitle: customizationRequest.designTitle,
          status: customizationRequest.status,
          completedAt: customizationRequest.completedAt,
        }
      : null,
  });
});

app.get('/api/motifs', (_req, res) => {
  res.json({ motifs: store.motifs || SEED_MOTIFS });
});

app.get('/api/craftloop/projects', (_req, res) => {
  res.json({ projects: store.craftLoopProjects || [] });
});

app.post('/api/craftloop/projects', requireAuth, async (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const title = String(req.body?.title || '').trim().slice(0, 140);
  const sourceMaterial = String(req.body?.sourceMaterial || '').trim().slice(0, 160);
  const outputProduct = String(req.body?.outputProduct || '').trim().slice(0, 140);
  const description = String(req.body?.description || '').trim().slice(0, 1500);
  const stepsRaw = Array.isArray(req.body?.steps)
    ? req.body.steps.map((s: unknown) => String(s || '').trim().slice(0, 260)).filter(Boolean).slice(0, 10)
    : [];

  if (title.length < 3 || sourceMaterial.length < 3 || description.length < 10) {
    res.status(400).json({ error: 'Please include project title, source material, and description.' });
    return;
  }

  const sbToken = String(req.headers['x-supabase-access-token'] || '').trim();
  const storedImage = await persistImageWithStorage(
    req.body?.imageDataUrl || req.body?.imageUrl,
    'craftloop-references',
    'craftloop',
    user.id,
    sbToken || undefined
  );
  const project: CraftLoopCommunityProject = {
    id: `cl-proj-${Date.now()}`,
    authorId: user.id,
    authorUserId: user.id,
    authorName: user.fullName,
    authorRole: user.role,
    title,
    sourceMaterial,
    outputProduct: outputProduct || 'Upcycled Craft Creation',
    description,
    steps: stepsRaw.length > 0 ? stepsRaw : ['Sort and clean leftover materials', 'Assemble and finish using eco-friendly craft methods'],
    imageUrl: storedImage || '/src/assets/images/product_sabai_basket_1795528726689.jpg',
    district: user.district || 'Mayurbhanj',
    createdAt: new Date().toISOString(),
  };

  if (!Array.isArray(store.craftLoopProjects)) store.craftLoopProjects = [];
  store.craftLoopProjects.unshift(project);
  saveStore(store);
  const sbRes = await upsertStudentProjectInSupabase(project, user.id, sbToken || undefined);
  res.status(201).json({ project, projects: store.craftLoopProjects, supabaseSynced: sbRes.ok });
});

app.get('/api/team', (_req, res) => {
  res.json({ teamMembers: store.teamMembers || SEED_TEAM_MEMBERS });
});

// ========================
// HELP CENTRE SUPPORT TICKETS
// ========================
app.post('/api/support-tickets', optionalAuth, (req: AuthedRequest, res) => {
  const user = req.authUser;
  const name = String(req.body?.name || user?.fullName || '').trim().slice(0, 120);
  const email = String(req.body?.email || user?.email || '').trim().toLowerCase().slice(0, 160);
  const category = String(req.body?.category || 'General Help').trim().slice(0, 60) as SupportTicket['category'];
  const subject = String(req.body?.subject || '').trim().slice(0, 180);
  const message = String(req.body?.message || '').trim().slice(0, 2500);

  if (name.length < 2 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    res.status(400).json({ error: 'Please enter your name and a valid email address.' });
    return;
  }
  if (subject.length < 3 || message.length < 8) {
    res.status(400).json({ error: 'Please enter a subject and detailed description of your issue.' });
    return;
  }

  const seq = 101 + (store.supportTickets?.length || 0);
  const ticket: SupportTicket = {
    id: `tkt-${Date.now()}`,
    ticketNumber: `RUP-HELP-${seq}`,
    userId: user?.id,
    userRole: user?.role || 'GUEST',
    name,
    email,
    category,
    subject,
    message,
    status: 'OPEN',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  if (!Array.isArray(store.supportTickets)) store.supportTickets = [];
  store.supportTickets.unshift(ticket);

  for (const adminUser of store.users.filter((u) => u.role === 'ADMIN')) {
    createNotification({
      recipientUserId: adminUser.id,
      recipientRole: 'ADMIN',
      type: 'SUPPORT_TICKET',
      title: `New Support Ticket ${ticket.ticketNumber}`,
      message: `${name} (${category}): "${subject}"`,
      relatedId: ticket.id,
      relatedUrl: '/dashboard/admin?tab=support',
      relatedLabel: 'Review Ticket',
    });
  }

  saveStore(store);
  res.status(201).json({ ticket });
});

app.get('/api/support-tickets/my', requireAuth, (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const tickets = (store.supportTickets || []).filter(
    (t) => t.userId === user.id || (t.email || t.submitterEmail || '').toLowerCase() === user.email.toLowerCase()
  );
  res.json({ tickets });
});

// ========================
// PERSISTENT NOTIFICATIONS
// ========================
app.get('/api/notifications', requireAuth, (req: AuthedRequest, res) => {
  const user = req.authUser!;
  ensureDeadlineRemindersForUser(user);
  const belongs = (n: AppNotification) =>
    n.recipientUserId === user.id ||
    (user.role === 'ARTISAN' && Boolean(user.artisanId) && n.artisanId === user.artisanId);
  const notifications = (store.notifications || []).filter(belongs);
  const unreadCount = notifications.filter((n) => !n.isRead).length;
  res.json({ notifications, unreadCount });
});

app.patch('/api/notifications/:id/read', requireAuth, (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const belongs = (n: AppNotification) =>
    n.recipientUserId === user.id ||
    (user.role === 'ARTISAN' && Boolean(user.artisanId) && n.artisanId === user.artisanId);
  const target = (store.notifications || []).find(
    (n) => n.id === req.params.id && belongs(n)
  );
  if (!target) {
    res.status(404).json({ error: 'Notification not found.' });
    return;
  }
  target.isRead = true;
  saveStore(store);
  const unreadCount = (store.notifications || []).filter((n) => belongs(n) && !n.isRead).length;
  res.json({ notification: target, unreadCount });
});

app.post('/api/notifications/read-all', requireAuth, (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const belongs = (n: AppNotification) =>
    n.recipientUserId === user.id ||
    (user.role === 'ARTISAN' && Boolean(user.artisanId) && n.artisanId === user.artisanId);
  for (const n of store.notifications || []) {
    if (belongs(n)) {
      n.isRead = true;
    }
  }
  saveStore(store);
  res.json({ ok: true, unreadCount: 0 });
});

app.get('/api/student-collection', (_req, res) => {
  const studentProducts = store.products.filter(
    (p) => p.approvalStatus === 'APPROVED' && p.creatorType === 'STUDENT'
  );
  res.json({
    profiles: store.studentProfiles || [],
    products: studentProducts,
    policy: STUDENT_COLLECTION_POLICY,
  });
});

app.get('/api/crafts', (_req, res) => {
  res.json({ crafts: store.crafts, count: store.crafts.length });
});

app.get('/api/products', (_req, res) => {
  const approvedProducts = store.products.filter((p) => p.approvalStatus === 'APPROVED');
  res.json({ products: approvedProducts, count: approvedProducts.length });
});

app.get('/api/products/:id', (req, res) => {
  const product = store.products.find(
    (p) => p.id === req.params.id && p.approvalStatus === 'APPROVED'
  );
  if (!product) {
    res.status(404).json({ error: 'Product not found.' });
    return;
  }
  res.json({ product });
});

app.post('/api/newsletter', (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    res.status(400).json({ error: 'Please provide a valid email address.' });
    return;
  }
  if (!store.newsletterEmails.includes(email)) {
    store.newsletterEmails.push(email);
    saveStore(store);
  }
  res.json({ ok: true, message: 'Thank you for subscribing to RUPANTARA cultural dispatches.' });
});

app.post('/api/analytics/event', (req, res) => {
  if (!store.analytics) {
    store.analytics = { productViews: {}, searches: {} };
  }
  const type = String(req.body?.type || '');
  if (type === 'product_view') {
    const productId = String(req.body?.productId || '').trim().slice(0, 80);
    if (productId && store.products.some((p) => p.id === productId)) {
      store.analytics.productViews[productId] = (store.analytics.productViews[productId] || 0) + 1;
      saveStore(store);
    }
  } else if (type === 'search') {
    const term = String(req.body?.term || '').trim().toLowerCase().slice(0, 60);
    if (term.length >= 2) {
      store.analytics.searches[term] = (store.analytics.searches[term] || 0) + 1;
      saveStore(store);
    }
  }
  res.json({ ok: true });
});

app.post('/api/passports', requireAuth, requireRole('ARTISAN', 'ADMIN'), async (req: AuthedRequest, res) => {
  const craftName = String(req.body?.craftName || '').trim().slice(0, 140);
  if (craftName.length < 2) {
    res.status(400).json({ error: 'Craft name is required to save a digital passport.' });
    return;
  }
  const codeSuffix = String(100 + store.passports.length + 1);
  const accessionCode =
    String(req.body?.accessionCode || '').trim().slice(0, 40) ||
    `RUP-OD-DEMO-2026-${codeSuffix}`;
  const passport: CraftPassport = {
    id: `kp-draft-${Date.now()}`,
    accessionCode,
    craftId: String(req.body?.craftId || 'sabai-grass').slice(0, 64),
    craftName,
    originDistrict: String(req.body?.originDistrict || 'Mayurbhanj, Odisha').slice(0, 120),
    state: String(req.body?.state || 'Odisha, India').slice(0, 80),
    culturalHistory: String(req.body?.culturalHistory || '').slice(0, 1800),
    materials: Array.isArray(req.body?.materials)
      ? req.body.materials.slice(0, 10).map((m: unknown) => String(m).slice(0, 100))
      : [],
    traditionalMethods: Array.isArray(req.body?.traditionalMethods)
      ? req.body.traditionalMethods.slice(0, 10).map((m: unknown) => String(m).slice(0, 120))
      : [],
    associatedMotifs: Array.isArray(req.body?.associatedMotifs)
      ? req.body.associatedMotifs.slice(0, 10).map((m: unknown) => String(m).slice(0, 100))
      : [],
    artisanStudioName: String(req.body?.artisanStudioName || req.authUser?.fullName || 'Artisan Studio').slice(0, 140),
    issuedByArtisanId: req.authUser?.artisanId,
    linkedProductIds: Array.isArray(req.body?.linkedProductIds)
      ? req.body.linkedProductIds.slice(0, 6).map((id: unknown) => String(id))
      : [],
    physicalProductVerified: false,
    verificationUrl: `/passport/kp-draft-${Date.now()}`,
    recordClassification: 'Demonstration Product Record',
    lastUpdated: new Date().toISOString().slice(0, 10),
    verifiedClaims: Array.isArray(req.body?.verifiedClaims)
      ? req.body.verifiedClaims.slice(0, 8).map((c: unknown) => String(c).slice(0, 220))
      : [],
    needsVerification: Array.isArray(req.body?.needsVerification)
      ? req.body.needsVerification.slice(0, 8).map((c: unknown) => String(c).slice(0, 220))
      : [],
  };
  passport.verificationUrl = `/passport/${passport.id}`;

  store.passports.unshift(passport);
  saveStore(store);
  const sbToken = String(req.headers['x-supabase-access-token'] || '').trim();
  const sbRes = await upsertPassportInSupabase(
    passport,
    req.authUser?.id,
    undefined,
    sbToken || undefined
  );
  res.status(201).json({ passport, passports: store.passports, supabaseSynced: sbRes.ok });
});

// ========================
// UNIFIED AUTH ENDPOINTS
// ========================
app.post('/api/auth/register', async (req, res) => {
  const fullName = String(req.body?.fullName || '').trim().slice(0, 120);
  const email = String(req.body?.email || '').trim().toLowerCase().slice(0, 160);
  const phone = String(req.body?.phone || '').trim().slice(0, 24);
  const password = String(req.body?.password || '');
  const district =
    String(req.body?.district || 'Mayurbhanj, Odisha').trim().slice(0, 80) || 'Mayurbhanj, Odisha';

  if (fullName.length < 2) {
    res.status(400).json({ error: 'Please enter your full name.' });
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
  if (store.users.some((u) => u.email.toLowerCase() === email)) {
    res.status(409).json({ error: 'An account with this email already exists. Please sign in instead.' });
    return;
  }

  let resolvedUserId = `user-${crypto.randomUUID().slice(0, 8)}`;
  let supabaseSynced = false;
  if (isServerSupabaseConfigured()) {
    const sbRes = await provisionPublicUserInSupabase({
      role: 'BUYER',
      fullName,
      email,
      phone,
      password,
      district,
    });
    if (sbRes.alreadyExists) {
      res.status(409).json({
        error: sbRes.error || 'An account with this email already exists. Please sign in instead.',
      });
      return;
    }
    if (sbRes.ok && sbRes.userId) {
      resolvedUserId = sbRes.userId;
      supabaseSynced = true;
    } else if (sbRes.fallbackAllowed) {
      // Do NOT create a temporary local-only user when Supabase is configured;
      // direct the client to complete permanent registration via Supabase Auth signUp.
      res.status(503).json({
        error: 'Register directly with Supabase Auth.',
        fallbackToClientSupabase: true,
      });
      return;
    } else {
      res.status(sbRes.status || 400).json({
        error: sbRes.error || 'Unable to create Supabase account right now.',
      });
      return;
    }
  }

  // Strictly enforce BUYER role on all public registrations (never trust client-supplied role)
  const { hash, salt } = hashPassword(password);
  const newUser: StoredUser = {
    id: resolvedUserId,
    fullName,
    email,
    phone,
    district,
    role: 'BUYER',
    authProvider: supabaseSynced ? 'password' : 'credentials',
    isDemo: false,
    accountStatus: 'ACTIVE',
    createdAt: new Date().toISOString(),
    passwordHash: hash,
    passwordSalt: salt,
  };
  store.users.unshift(newUser);
  saveStore(store);

  const token = signToken({ id: newUser.id, email: newUser.email, role: 'BUYER' });
  res.status(201).json({ user: sanitizeUser(newUser), token, supabaseSynced });
});

app.post('/api/auth/register-student', async (req, res) => {
  const fullName = String(req.body?.fullName || '').trim().slice(0, 120);
  const email = String(req.body?.email || '').trim().toLowerCase().slice(0, 160);
  const phone = String(req.body?.phone || '').trim().slice(0, 24);
  const password = String(req.body?.password || '');
  const college = String(req.body?.college || '').trim().slice(0, 140);
  const department = String(req.body?.department || '').trim().slice(0, 120);
  const yearOfStudy = String(req.body?.yearOfStudy || '2nd Year').trim().slice(0, 40);
  const craftFocus = String(req.body?.craftFocus || 'Handmade Campus Craft').trim().slice(0, 140);
  const bio = String(req.body?.bio || '').trim().slice(0, 800);
  const story = String(req.body?.story || '').trim().slice(0, 1200);

  if (fullName.length < 2) {
    res.status(400).json({ error: 'Please enter your full name.' });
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
  if (college.length < 2) {
    res.status(400).json({ error: 'Please enter your college or university name.' });
    return;
  }
  if (store.users.some((u) => u.email.toLowerCase() === email)) {
    res.status(409).json({ error: 'An account with this email already exists. Please sign in instead.' });
    return;
  }

  let userId = `user-stu-${crypto.randomUUID().slice(0, 8)}`;
  let studentCreatorId = `stu-${crypto.randomUUID().slice(0, 8)}`;
  const resolvedBio =
    bio || `Student maker from ${college} crafting original handmade creations in Mayurbhanj.`;
  const resolvedStory =
    story ||
    `Creating small-batch handmade goods while studying at ${college}, retaining 100% of every sale through Rupantara’s 0% commission Campus Collective.`;
  const resolvedDepartment = department || 'Campus Creative Collective';

  let supabaseSynced = false;
  if (isServerSupabaseConfigured()) {
    const sbRes = await provisionPublicUserInSupabase({
      role: 'STUDENT',
      fullName,
      email,
      phone,
      password,
      district: 'Mayurbhanj',
      studentCreatorId,
      college,
      department: resolvedDepartment,
      yearOfStudy,
      craftFocus,
      bio: resolvedBio,
      story: resolvedStory,
    });
    if (sbRes.alreadyExists) {
      res.status(409).json({
        error: sbRes.error || 'An account with this email already exists. Please sign in instead.',
      });
      return;
    }
    if (sbRes.ok && sbRes.userId) {
      userId = sbRes.userId;
      supabaseSynced = true;
    } else if (sbRes.fallbackAllowed) {
      res.status(503).json({
        error: 'Register directly with Supabase Auth.',
        fallbackToClientSupabase: true,
      });
      return;
    } else {
      res.status(sbRes.status || 400).json({
        error: sbRes.error || 'Unable to create Supabase student account right now.',
      });
      return;
    }
  }

  const { hash, salt } = hashPassword(password);
  const nowIso = new Date().toISOString();

  const newUser: StoredUser = {
    id: userId,
    fullName,
    email,
    phone,
    district: 'Mayurbhanj',
    role: 'STUDENT',
    studentCreatorId,
    authProvider: supabaseSynced ? 'password' : 'credentials',
    isDemo: false,
    accountStatus: 'ACTIVE',
    createdAt: nowIso,
    passwordHash: hash,
    passwordSalt: salt,
  };

  const newProfile: StudentCreatorProfile = {
    id: studentCreatorId,
    userId,
    fullName,
    email,
    phone,
    college,
    department: resolvedDepartment,
    yearOfStudy,
    district: 'Mayurbhanj',
    craftFocus,
    bio: resolvedBio,
    story: resolvedStory,
    avatar: '/src/assets/images/campus_student_collective_crafts_1795658426760.jpg',
    joinedAt: nowIso,
    accountStatus: 'ACTIVE',
    isDemo: false,
  };

  store.users.unshift(newUser);
  if (!Array.isArray(store.studentProfiles)) store.studentProfiles = [];
  store.studentProfiles.unshift(newProfile);
  saveStore(store);

  const token = signToken({
    id: newUser.id,
    email: newUser.email,
    role: 'STUDENT',
    studentCreatorId,
  });
  res.status(201).json({ user: sanitizeUser(newUser), profile: newProfile, token, supabaseSynced });
});

app.post('/api/auth/login', (req, res) => {
  const identifier = String(req.body?.identifier || req.body?.email || '').trim().toLowerCase();
  const password = String(req.body?.password || '');

  if (!identifier || !password) {
    res.status(400).json({ error: 'Please enter your email/username and password.' });
    return;
  }

  const user = store.users.find(
    (u) => u.email.toLowerCase() === identifier || u.email.toLowerCase().split('@')[0] === identifier
  );

  const rootAdminEmail = getSupabaseRootAdminEmail();
  const envAdminPass = String(process.env.RUPANTARA_ADMIN_PASS || '');
  let envAdminPassMatches = false;
  if (user && user.role === 'ADMIN' && user.email.toLowerCase() === rootAdminEmail && envAdminPass) {
    const a = Buffer.from(password, 'utf8');
    const b = Buffer.from(envAdminPass, 'utf8');
    envAdminPassMatches = a.length === b.length && crypto.timingSafeEqual(a, b);
  }

  if (!user || (!envAdminPassMatches && !verifyPassword(password, user.passwordHash, user.passwordSalt))) {
    res.status(401).json({ error: 'Invalid credentials. Please check your email and password.' });
    return;
  }

  if (user.accountStatus === 'SUSPENDED') {
    res.status(403).json({ error: 'This account has been suspended by an administrator. Please contact support.' });
    return;
  }

  if (user.role === 'ARTISAN') {
    resolveArtisanContextForUser(user);
  }

  const token = signToken({
    id: user.id,
    email: user.email,
    role: user.role,
    artisanId: user.artisanId,
    studentCreatorId: user.studentCreatorId,
  });
  res.json({ user: sanitizeUser(user), token });
});

// Load public Firebase Web config from firebase-applet-config.json for server-side ID token verification & Firestore REST hydration
let firebaseWebApiKey = '';
let firebaseProjectId = '';
let firebaseDatabaseId = '(default)';
try {
  const fbCfgPath = path.resolve(__dirname, 'firebase-applet-config.json');
  if (fs.existsSync(fbCfgPath)) {
    const fbCfg = JSON.parse(fs.readFileSync(fbCfgPath, 'utf8')) as {
      apiKey?: string;
      projectId?: string;
      firestoreDatabaseId?: string;
    };
    firebaseWebApiKey = fbCfg.apiKey || '';
    firebaseProjectId = fbCfg.projectId || '';
    firebaseDatabaseId = fbCfg.firestoreDatabaseId || '(default)';
  }
} catch {
  firebaseWebApiKey = '';
}

function decodeFirestoreRestValue(val: unknown): unknown {
  if (!val || typeof val !== 'object') return undefined;
  const obj = val as Record<string, unknown>;
  if ('stringValue' in obj) return String(obj.stringValue);
  if ('booleanValue' in obj) return Boolean(obj.booleanValue);
  if ('integerValue' in obj) return Number(obj.integerValue);
  if ('doubleValue' in obj) return Number(obj.doubleValue);
  if ('timestampValue' in obj) return String(obj.timestampValue);
  if ('nullValue' in obj) return null;
  if ('arrayValue' in obj) {
    const arr = (obj.arrayValue as { values?: unknown[] })?.values;
    return Array.isArray(arr) ? arr.map(decodeFirestoreRestValue) : [];
  }
  if ('mapValue' in obj) {
    const fields = (obj.mapValue as { fields?: Record<string, unknown> })?.fields || {};
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(fields)) {
      out[k] = decodeFirestoreRestValue(v);
    }
    return out;
  }
  return undefined;
}

function encodeFirestoreRestValue(val: unknown): Record<string, unknown> | null {
  if (val === undefined) return null;
  if (val === null) return { nullValue: null };
  if (typeof val === 'string') return { stringValue: val };
  if (typeof val === 'boolean') return { booleanValue: val };
  if (typeof val === 'number') {
    return Number.isInteger(val) ? { integerValue: String(val) } : { doubleValue: val };
  }
  return null;
}

function encodeFirestoreFields(obj: Record<string, unknown>): Record<string, unknown> {
  const fields: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(obj)) {
    const encoded = encodeFirestoreRestValue(val);
    if (encoded) fields[key] = encoded;
  }
  return fields;
}

async function readFirestoreDocWithIdToken(
  collectionName: string,
  docId: string,
  idToken: string
): Promise<Record<string, unknown> | null> {
  if (!firebaseProjectId || !docId || !idToken) return null;
  const safeId = docId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    firebaseProjectId
  )}/databases/${encodeURIComponent(firebaseDatabaseId)}/documents/${encodeURIComponent(
    collectionName
  )}/${encodeURIComponent(safeId)}`;
  try {
    const res = await fetch(url, {
      method: 'GET',
      headers: { Authorization: `Bearer ${idToken}` },
    });
    if (!res.ok) return null;
    const raw = (await res.json()) as { fields?: Record<string, unknown> };
    if (!raw.fields || typeof raw.fields !== 'object') return null;
    const decoded: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(raw.fields)) {
      decoded[k] = decodeFirestoreRestValue(v);
    }
    return decoded;
  } catch {
    return null;
  }
}

async function commitFirestoreCreateWithServerTime(
  writes: Array<{ collection: string; docId: string; fields: Record<string, unknown> }>,
  adminIdToken: string
): Promise<boolean> {
  if (!firebaseProjectId || !adminIdToken || writes.length === 0) return false;
  const baseDocPrefix = `projects/${firebaseProjectId}/databases/${firebaseDatabaseId}/documents`;
  const url = `https://firestore.googleapis.com/v1/${baseDocPrefix}:commit`;
  const commitWrites = writes.map((w) => {
    const safeId = w.docId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
    const docName = `${baseDocPrefix}/${w.collection}/${safeId}`;
    return {
      update: {
        name: docName,
        fields: encodeFirestoreFields(w.fields),
      },
      updateTransforms: [
        { fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' },
        { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
      ],
    };
  });

  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminIdToken}`,
      },
      body: JSON.stringify({ writes: commitWrites }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

async function commitFirestoreRelinkArtisanCredentials(
  firebaseUid: string,
  userFields: Record<string, unknown>,
  artisanId: string,
  adminIdToken: string
): Promise<boolean> {
  if (!firebaseProjectId || !adminIdToken) return false;
  const baseDocPrefix = `projects/${firebaseProjectId}/databases/${firebaseDatabaseId}/documents`;
  const url = `https://firestore.googleapis.com/v1/${baseDocPrefix}:commit`;
  const safeUid = firebaseUid.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
  const safeArtId = artisanId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);

  const writes = [
    {
      update: {
        name: `${baseDocPrefix}/users/${safeUid}`,
        fields: encodeFirestoreFields(userFields),
      },
      updateTransforms: [
        { fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' },
        { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
      ],
    },
    {
      update: {
        name: `${baseDocPrefix}/artisans/${safeArtId}`,
        fields: encodeFirestoreFields({ uid: safeUid }),
      },
      updateMask: {
        fieldPaths: ['uid'],
      },
      updateTransforms: [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }],
    },
  ];

  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminIdToken}`,
      },
      body: JSON.stringify({ writes }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

async function hydratePublicArtisansFromFirestore(): Promise<void> {
  if (!firebaseProjectId || !firebaseWebApiKey) return;
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    firebaseProjectId
  )}/databases/${encodeURIComponent(
    firebaseDatabaseId
  )}/documents:runQuery?key=${encodeURIComponent(firebaseWebApiKey)}`;

  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ structuredQuery: { from: [{ collectionId: 'artisans' }] } }),
    });
    if (!res.ok) return;
    const rows = (await res.json()) as Array<{
      document?: { name?: string; fields?: Record<string, unknown> };
    }>;

    let changed = false;
    for (const row of rows) {
      const docFields = row.document?.fields;
      if (!docFields) continue;
      const d: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(docFields)) {
        d[k] = decodeFirestoreRestValue(v);
      }
      if (d.isDemo === true) continue;
      const docId =
        typeof d.artisanId === 'string' && d.artisanId.trim()
          ? d.artisanId.trim().slice(0, 128)
          : String(row.document?.name || '').split('/').pop() || '';
      if (!docId) continue;

      const existing = store.artisans.find((a) => a.id === docId);
      const uid = typeof d.uid === 'string' && d.uid.trim() ? d.uid.trim() : existing?.userId || `user-${docId}`;
      const studioName = String(d.studioName || existing?.studioName || 'Registered Artisan Studio').slice(0, 140);
      const name = String(d.name || existing?.name || studioName).slice(0, 120);
      const specialty = String(d.craftSpecialty || existing?.craftSpecialty || 'Sabai Grass Craft').slice(0, 100);
      const craft =
        store.crafts.find((c) => c.id === String(d.craftId || '')) ||
        store.crafts.find((c) => c.name.toLowerCase() === specialty.toLowerCase()) ||
        store.crafts[0];
      const district = String(d.district || existing?.district || 'Mayurbhanj').slice(0, 80);
      const village = String(d.village || existing?.village || `${district} Craft Cluster`).slice(0, 80);

      if (!existing) {
        const hydrated: ArtisanProfile = {
          id: docId,
          userId: uid,
          name,
          studioName,
          craftId: craft.id,
          craftSpecialty: specialty || craft.name,
          district,
          village,
          experienceYears: Math.max(0, Math.min(100, Math.round(Number(d.experienceYears) || 8))),
          bio: String(d.bio || `Registered artisan studio specializing in ${specialty}.`).slice(0, 1500),
          story: String(d.bio || `Dedicated to preserving ${specialty} in ${district}.`).slice(0, 1500),
          image: typeof d.image === 'string' && d.image ? d.image : craft.image,
          verified: Boolean(d.verified ?? true),
          isDemo: false,
          accountStatus: d.accountStatus === 'SUSPENDED' ? 'SUSPENDED' : 'ACTIVE',
          createdAt: typeof d.createdAt === 'string' ? d.createdAt : new Date().toISOString(),
          availabilityStatus: 'Available',
          typicalTurnaroundDays: 10,
        };
        store.artisans.unshift(hydrated);
        changed = true;
      } else if (uid && existing.userId !== uid) {
        existing.userId = uid;
        changed = true;
      }
    }
    if (changed) {
      saveStore(store);
    }
  } catch {
    // Non-blocking startup hydration
  }
}

async function hydratePublicCatalogFromFirestore(): Promise<void> {
  if (!firebaseProjectId || !firebaseWebApiKey) return;
  const runQueryUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    firebaseProjectId
  )}/databases/${encodeURIComponent(
    firebaseDatabaseId
  )}/documents:runQuery?key=${encodeURIComponent(firebaseWebApiKey)}`;

  let changed = false;

  // 1. Hydrate public Crafts from Firestore
  try {
    const craftRes = await fetch(runQueryUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ structuredQuery: { from: [{ collectionId: 'crafts' }] } }),
    });
    if (craftRes.ok) {
      const rows = (await craftRes.json()) as Array<{
        document?: { name?: string; fields?: Record<string, unknown> };
      }>;
      for (const row of rows) {
        const docFields = row.document?.fields;
        if (!docFields) continue;
        const d: Record<string, unknown> = {};
        for (const [k, v] of Object.entries(docFields)) {
          d[k] = decodeFirestoreRestValue(v);
        }
        const craftId =
          typeof d.craftId === 'string' && d.craftId.trim()
            ? d.craftId.trim().slice(0, 128)
            : String(row.document?.name || '').split('/').pop() || '';
        if (!craftId || isCraftDeleted(store, craftId)) continue;
        if (!store.crafts.some((c) => c.id === craftId)) {
          const imgList = Array.isArray(d.imageUrls)
            ? (d.imageUrls as unknown[]).filter((x): x is string => typeof x === 'string' && x.length > 0)
            : [];
          const primaryImg =
            typeof d.primaryImageUrl === 'string' && d.primaryImageUrl
              ? d.primaryImageUrl
              : imgList[0] || store.crafts[0]?.image || '/src/assets/images/artisan_odisha_studio_1795528728371.jpg';
          const hydratedCraft: CraftHeritage = {
            id: craftId,
            name: String(d.name || 'Odisha Craft').slice(0, 120),
            subtitle: `Documented craft heritage of ${String(d.district || 'Mayurbhanj')}, Odisha`,
            district: String(d.district || 'Mayurbhanj').slice(0, 80),
            regionCoordinates: { x: 320, y: 210 },
            craftType: (String(d.craftType || 'Natural Fibre') as CraftHeritage['craftType']),
            material: String(d.material || 'Natural Materials').slice(0, 120),
            artCategory: 'Tribal Art',
            image: primaryImg,
            images: imgList.length > 0 ? imgList : [primaryImg],
            summary: String(d.summary || 'Mayurbhanj traditional heritage craft.').slice(0, 2000),
            historicalBackground: String(d.summary || '').slice(0, 1000),
            culturalSignificance: String(d.summary || '').slice(0, 800),
            materialsUsed: [String(d.material || 'Natural Local Materials')],
            productionTechniques: ['Traditional handcrafting by regional Odisha artisans'],
            traditionalMotifs: ['Regional Heritage Geometry'],
            contemporaryApplication: 'Contemporary home decor and lifestyle creations.',
            verifiedNote: 'Synced from Cloud Firestore heritage catalog.',
            communityContext: `Regional artisan cluster in ${String(d.district || 'Mayurbhanj')}, Odisha.`,
            passportId: `kp-${craftId}`,
          };
          normalizeCraftGallery(hydratedCraft);
          store.crafts.push(hydratedCraft);
          changed = true;
        }
      }
    }
  } catch {
    // Non-blocking startup hydration
  }

  // 2. Hydrate public Approved Products from Firestore (respecting deleted tombstones)
  try {
    const prodRes = await fetch(runQueryUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        structuredQuery: {
          from: [{ collectionId: 'products' }],
          where: {
            fieldFilter: {
              field: { fieldPath: 'approvalStatus' },
              op: 'EQUAL',
              value: { stringValue: 'APPROVED' },
            },
          },
        },
      }),
    });
    if (prodRes.ok) {
      const rows = (await prodRes.json()) as Array<{
        document?: { name?: string; fields?: Record<string, unknown> };
      }>;
      for (const row of rows) {
        const docFields = row.document?.fields;
        if (!docFields) continue;
        const d: Record<string, unknown> = {};
        for (const [k, v] of Object.entries(docFields)) {
          d[k] = decodeFirestoreRestValue(v);
        }
        const prodId =
          typeof d.productId === 'string' && d.productId.trim()
            ? d.productId.trim().slice(0, 128)
            : String(row.document?.name || '').split('/').pop() || '';
        if (!prodId || isProductDeleted(store, prodId) || SEED_PRODUCT_IDS.has(prodId)) continue;
        if (!store.products.some((p) => p.id === prodId)) {
          const craft =
            store.crafts.find((c) => c.id === String(d.craftId || '')) || store.crafts[0];
          const artId = String(d.artisanId || 'art-sabai-01');
          const studentProfile = (store.studentProfiles || []).find((s) => s.id === artId);
          const artisan = !studentProfile ? store.artisans.find((a) => a.id === artId) : undefined;
          const isStudentProd = Boolean(studentProfile) || artId.startsWith('stu-');
          const imgList = Array.isArray(d.imageUrls)
            ? (d.imageUrls as unknown[]).filter((x): x is string => typeof x === 'string' && x.length > 0)
            : [];
          const primaryImg =
            typeof d.primaryImageUrl === 'string' && d.primaryImageUrl
              ? d.primaryImageUrl
              : imgList[0] || craft.image;
          const hydratedProd: Product = {
            id: prodId,
            name: String(d.title || 'Handcrafted Piece').slice(0, 160),
            price: Math.max(1, Number(d.price) || 500),
            category: (String(d.category || 'Sabai Grass Craft') as ProductCategory),
            craftId: craft.id,
            craftName: craft.name,
            artisanId: artId,
            artisanName: studentProfile
              ? `${studentProfile.fullName} · ${studentProfile.college}`
              : artisan?.studioName || 'Mayurbhanj Artisan Studio',
            district: String(d.district || studentProfile?.district || artisan?.district || 'Mayurbhanj').slice(0, 80),
            verifiedOriginLocation: studentProfile?.college || artisan?.village || 'Mayurbhanj',
            ...(isStudentProd
              ? {
                  creatorType: 'STUDENT' as const,
                  studentCreatorId: artId,
                  studentCreatorName: studentProfile?.fullName || 'Campus Creator',
                  studentCollege: studentProfile?.college || 'Mayurbhanj Campus',
                }
              : {}),
            rating: 5.0,
            reviewCount: 0,
            images: imgList.length > 0 ? imgList : [primaryImg],
            description: String(d.description || '').slice(0, 2500),
            materials: craft.material || 'Natural Materials',
            manufacturingDetails: isStudentProd
              ? `Handcrafted by ${studentProfile?.fullName || 'Campus Creator'}.`
              : 'Handcrafted in Mayurbhanj, Odisha.',
            culturalStory: craft.summary,
            availableColors: ['Natural Earth', 'Terracotta & Ivory'],
            availableSizes: ['Standard'],
            stock: Math.max(0, Math.round(Number(d.stock ?? 5))),
            customizable: Boolean(d.customizable),
            deliveryEstimate: isStudentProd ? '3–6 business days' : '5–7 business days',
            approvalStatus: 'APPROVED',
            featured: Boolean(d.featured),
            isDemoListing: false,
            createdAt: typeof d.createdAt === 'string' ? d.createdAt : new Date().toISOString(),
          };
          normalizeProductGallery(hydratedProd);
          store.products.unshift(hydratedProd);
          changed = true;
        }
      }
    }
  } catch {
    // Non-blocking startup hydration
  }

  if (changed) {
    saveStore(store);
  }
}

async function handleFirebaseSessionSync(req: Request, res: Response) {
  const idToken = String(req.body?.idToken || '').trim();
  if (!idToken || idToken.length > 4096) {
    res.status(400).json({ error: 'A valid Firebase ID token is required.' });
    return;
  }
  if (!firebaseWebApiKey) {
    res.status(503).json({ error: 'Firebase configuration is unavailable on the server.' });
    return;
  }

  try {
    const verifyRes = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(firebaseWebApiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
      }
    );
    if (!verifyRes.ok) {
      res.status(401).json({ error: 'Firebase session could not be verified. Please sign in again.' });
      return;
    }
    const verifyData = (await verifyRes.json()) as {
      users?: Array<{
        localId?: string;
        email?: string;
        displayName?: string;
        emailVerified?: boolean;
        createdAt?: string;
        providerUserInfo?: Array<{ providerId?: string }>;
      }>;
    };
    const verifiedUser = verifyData.users?.[0];
    const uid = String(verifiedUser?.localId || '').trim().replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
    const email = String(verifiedUser?.email || '').trim().toLowerCase().slice(0, 160);
    const displayName = String(verifiedUser?.displayName || '').trim().slice(0, 120);
    const emailVerified = Boolean(verifiedUser?.emailVerified);
    const isGoogleProvider = Boolean(
      verifiedUser?.providerUserInfo?.some((p) => p.providerId === 'google.com')
    );

    if (!email || !uid) {
      res.status(401).json({ error: 'A valid Firebase user account is required.' });
      return;
    }

    // Retrieve permanent authoritative role and profile from Cloud Firestore users/{uid}
    const fsUser = await readFirestoreDocWithIdToken('users', uid, idToken);

    const isVerifiedRootAdmin = emailVerified && email === 'tamannakalia745@gmail.com';
    const rawFsRole = typeof fsUser?.role === 'string' ? fsUser.role.toUpperCase() : '';
    const resolvedRole: UserRole = isVerifiedRootAdmin
      ? 'ADMIN'
      : rawFsRole === 'ADMIN' || rawFsRole === 'ARTISAN' || rawFsRole === 'STUDENT' || rawFsRole === 'BUYER'
        ? (rawFsRole as UserRole)
        : 'BUYER';

    const resolvedStatus: AccountStatus =
      fsUser?.accountStatus === 'SUSPENDED' ? 'SUSPENDED' : 'ACTIVE';

    if (resolvedStatus === 'SUSPENDED') {
      res.status(403).json({
        error: 'This account is currently suspended. Please contact RUPANTARA support.',
      });
      return;
    }

    const resolvedName = String(
      fsUser?.fullName || displayName || email.split('@')[0] || 'RUPANTARA Member'
    )
      .trim()
      .slice(0, 120);
    const resolvedPhone = typeof fsUser?.phone === 'string' ? fsUser.phone.slice(0, 24) : '';
    const resolvedDistrict =
      typeof fsUser?.district === 'string' && fsUser.district.trim()
        ? fsUser.district.trim().slice(0, 80)
        : 'Mayurbhanj, Odisha';
    const resolvedArtisanId =
      typeof fsUser?.artisanId === 'string' && fsUser.artisanId.trim()
        ? fsUser.artisanId.trim().slice(0, 128)
        : undefined;
    const resolvedStudentId =
      typeof fsUser?.studentCreatorId === 'string' && fsUser.studentCreatorId.trim()
        ? fsUser.studentCreatorId.trim().slice(0, 128)
        : undefined;
    const resolvedCreatedAt =
      typeof fsUser?.createdAt === 'string' && fsUser.createdAt
        ? fsUser.createdAt
        : verifiedUser?.createdAt && /^\d+$/.test(verifiedUser.createdAt)
          ? new Date(Number(verifiedUser.createdAt)).toISOString()
          : new Date().toISOString();

    // Hydrate permanent user into runtime session mirror keyed by exact Firebase UID
    let user = store.users.find((u) => u.id === uid) || store.users.find((u) => u.email === email);
    let storeChanged = false;

    if (!user) {
      const { hash, salt } = hashPassword(crypto.randomBytes(24).toString('hex'));
      user = {
        id: uid,
        fullName: resolvedName,
        email,
        phone: resolvedPhone,
        district: resolvedDistrict,
        role: resolvedRole,
        artisanId: resolvedRole === 'ARTISAN' ? resolvedArtisanId : undefined,
        studentCreatorId: resolvedRole === 'STUDENT' ? resolvedStudentId : undefined,
        authProvider: isGoogleProvider ? 'google' : 'password',
        isDemo: false,
        accountStatus: resolvedStatus,
        createdAt: resolvedCreatedAt,
        passwordHash: hash,
        passwordSalt: salt,
      };
      store.users.push(user);
      storeChanged = true;
    } else {
      // Keep runtime mirror aligned with authoritative Firestore profile & Firebase UID
      if (user.id !== uid && !user.isDemo) {
        const oldId = user.id;
        user.id = uid;
        for (const art of store.artisans) {
          if (art.userId === oldId) art.userId = uid;
        }
        for (const sp of store.studentProfiles || []) {
          if (sp.userId === oldId) sp.userId = uid;
        }
        storeChanged = true;
      }
      if (user.fullName !== resolvedName) {
        user.fullName = resolvedName;
        storeChanged = true;
      }
      if (resolvedPhone && user.phone !== resolvedPhone) {
        user.phone = resolvedPhone;
        storeChanged = true;
      }
      if (resolvedDistrict && user.district !== resolvedDistrict) {
        user.district = resolvedDistrict;
        storeChanged = true;
      }
      if (user.role !== resolvedRole) {
        user.role = resolvedRole;
        storeChanged = true;
      }
      if (resolvedRole === 'ARTISAN' && resolvedArtisanId && user.artisanId !== resolvedArtisanId) {
        user.artisanId = resolvedArtisanId;
        storeChanged = true;
      }
      if (resolvedRole === 'STUDENT' && resolvedStudentId && user.studentCreatorId !== resolvedStudentId) {
        user.studentCreatorId = resolvedStudentId;
        storeChanged = true;
      }
      if (user.accountStatus !== resolvedStatus) {
        user.accountStatus = resolvedStatus;
        storeChanged = true;
      }
      user.authProvider = isGoogleProvider ? 'google' : 'password';
      user.isDemo = false;
    }

    // Hydrate Artisan studio profile from Cloud Firestore if missing after container restart
    let hydratedArtisan: ArtisanProfile | undefined;
    if (resolvedRole === 'ARTISAN') {
      const targetArtisanId = resolvedArtisanId || user.artisanId || `art-${uid.slice(0, 12)}`;
      user.artisanId = targetArtisanId;
      let existingArtisan = store.artisans.find(
        (a) => a.id === targetArtisanId || a.userId === user!.id
      );
      if (!existingArtisan) {
        const fsArtisan = await readFirestoreDocWithIdToken('artisans', targetArtisanId, idToken);
        const craftIdStr = String(fsArtisan?.craftId || fsUser?.craftId || 'sabai-grass');
        const matchedCraft = store.crafts.find((c) => c.id === craftIdStr) || store.crafts[0];
        existingArtisan = {
          id: targetArtisanId,
          userId: user.id,
          name: String(fsArtisan?.name || resolvedName).slice(0, 120),
          studioName: String(fsArtisan?.studioName || fsUser?.studioName || `${resolvedName} Studio`).slice(0, 140),
          craftId: matchedCraft.id,
          craftSpecialty: String(fsArtisan?.craftSpecialty || matchedCraft.name).slice(0, 100),
          district: String(fsArtisan?.district || resolvedDistrict || 'Mayurbhanj').slice(0, 80),
          village: String(fsArtisan?.village || fsUser?.village || 'Mayurbhanj Craft Cluster').slice(0, 80),
          experienceYears: Number(fsArtisan?.experienceYears || 8),
          bio: String(
            fsArtisan?.bio || `Registered artisan studio specializing in ${matchedCraft.name}.`
          ).slice(0, 1500),
          story: String(
            fsArtisan?.bio || `Dedicated to preserving ${matchedCraft.name} in Mayurbhanj.`
          ).slice(0, 1500),
          image: String(fsArtisan?.image || matchedCraft.image),
          verified: Boolean(fsArtisan?.verified ?? true),
          isDemo: false,
          email,
          phone: resolvedPhone,
          accountStatus: resolvedStatus,
          createdAt: resolvedCreatedAt,
          availabilityStatus:
            (fsArtisan?.availabilityStatus as ArtisanProfile['availabilityStatus']) || 'Available',
          typicalTurnaroundDays: Number(fsArtisan?.typicalTurnaroundDays || 10),
        };
        store.artisans.unshift(existingArtisan);
        storeChanged = true;
      }
      hydratedArtisan = existingArtisan;
    }

    // Hydrate Student Creator profile from Cloud Firestore if missing after container restart
    let hydratedStudent: StudentCreatorProfile | undefined;
    if (resolvedRole === 'STUDENT') {
      const targetStudentId = resolvedStudentId || user.studentCreatorId || `stu-${uid.slice(0, 14)}`;
      user.studentCreatorId = targetStudentId;
      if (!Array.isArray(store.studentProfiles)) store.studentProfiles = [];
      let existingStudent = store.studentProfiles.find(
        (s) => s.id === targetStudentId || s.userId === user!.id
      );
      if (!existingStudent) {
        const fsStudent = await readFirestoreDocWithIdToken('student_profiles', targetStudentId, idToken);
        const college = String(fsStudent?.college || 'Mayurbhanj Campus Collective').slice(0, 140);
        existingStudent = {
          id: targetStudentId,
          userId: user.id,
          fullName: String(fsStudent?.fullName || resolvedName).slice(0, 120),
          email,
          phone: resolvedPhone,
          college,
          department: String(fsStudent?.department || 'Campus Creative Collective').slice(0, 120),
          yearOfStudy: String(fsStudent?.yearOfStudy || '2nd Year').slice(0, 40),
          district: String(fsStudent?.district || 'Mayurbhanj').slice(0, 80),
          craftFocus: String(fsStudent?.craftFocus || 'Handmade Campus Craft').slice(0, 140),
          bio: String(fsStudent?.bio || `Student creator from ${college}.`).slice(0, 800),
          story: String(fsStudent?.story || `Creating small-batch handmade goods at ${college}.`).slice(0, 1200),
          avatar: '/src/assets/images/campus_student_collective_crafts_1795658426760.jpg',
          joinedAt: resolvedCreatedAt,
          accountStatus: resolvedStatus,
          isDemo: false,
        };
        store.studentProfiles.unshift(existingStudent);
        storeChanged = true;
      }
      hydratedStudent = existingStudent;
    }

    if (storeChanged) {
      saveStore(store);
    }

    const token = signToken({
      id: user.id,
      email: user.email,
      role: user.role,
      artisanId: user.artisanId,
      studentCreatorId: user.studentCreatorId,
    });
    res.json({
      user: sanitizeUser(user),
      token,
      artisanProfile: hydratedArtisan,
      studentProfile: hydratedStudent,
    });
  } catch {
    res.status(502).json({ error: 'Unable to verify Firebase session right now.' });
  }
}

app.post('/api/auth/firebase-sync', handleFirebaseSessionSync);
app.post('/api/auth/firebase-session', handleFirebaseSessionSync);

async function syncSupabaseAccountsIntoStore() {
  const syncRes = await syncAndConfirmSupabaseAuthUsers();
  if (!syncRes.ok) return syncRes;

  let changed = false;
  for (const a of syncRes.artisans) {
    if (!store.artisans.some((x) => x.id === a.id)) {
      store.artisans.unshift(a);
      changed = true;
    }
  }
  if (!Array.isArray(store.studentProfiles)) store.studentProfiles = [];
  for (const sp of syncRes.studentProfiles) {
    if (!store.studentProfiles.some((x) => x.id === sp.id)) {
      store.studentProfiles.unshift(sp);
      changed = true;
    }
  }
  for (const acc of syncRes.accounts) {
    const existing = store.users.find(
      (u) => u.id === acc.id || u.email.toLowerCase() === acc.email
    );
    if (!existing) {
      const { hash, salt } = hashPassword(crypto.randomBytes(24).toString('hex'));
      store.users.unshift({
        id: acc.id,
        fullName: acc.fullName,
        email: acc.email,
        phone: acc.phone,
        district: acc.district,
        role: acc.role,
        artisanId: acc.artisanId,
        studentCreatorId: acc.studentCreatorId,
        authProvider: acc.provider,
        isDemo: false,
        accountStatus: acc.accountStatus,
        createdAt: acc.createdAt,
        passwordHash: hash,
        passwordSalt: salt,
      });
      changed = true;
    } else {
      if (acc.artisanId && !existing.artisanId) {
        existing.artisanId = acc.artisanId;
        changed = true;
      }
      if (acc.studentCreatorId && !existing.studentCreatorId) {
        existing.studentCreatorId = acc.studentCreatorId;
        changed = true;
      }
    }
  }
  if (changed) {
    saveStore(store);
  }
  return syncRes;
}

app.get('/api/supabase/status', async (_req, res) => {
  const health = await checkSupabaseSchemaHealth();
  res.json(health);
});

app.post('/api/admin/supabase/sync-users', requireAuth, requireRole('ADMIN'), async (_req, res) => {
  const syncRes = await syncSupabaseAccountsIntoStore();
  res.json({
    ok: syncRes.ok,
    serviceRoleValid: syncRes.serviceRoleValid,
    error: syncRes.error,
    totalAuthUsers: syncRes.totalAuthUsers,
    confirmedCount: syncRes.confirmedCount,
    profilesCreatedCount: syncRes.profilesCreatedCount,
    accounts: syncRes.accounts.map((a) => ({
      id: a.id,
      email: a.email,
      fullName: a.fullName,
      role: a.role,
      wasUnconfirmed: a.wasUnconfirmed,
      nowConfirmed: a.nowConfirmed,
      createdAt: a.createdAt,
    })),
  });
});

app.post('/api/admin/account/credentials', requireAuth, requireRole('ADMIN'), async (req: AuthedRequest, res) => {
  const requestedEmail = String(req.body?.email || req.authUser?.email || getSupabaseRootAdminEmail())
    .trim()
    .toLowerCase();
  const password = String(req.body?.password || '');
  const fullName = String(req.body?.fullName || 'RUPANTARA Platform Admin').trim().slice(0, 120);

  const rootAdminEmail = getSupabaseRootAdminEmail();
  const callerEmail = String(req.authUser?.email || '').trim().toLowerCase();
  if (requestedEmail !== rootAdminEmail && requestedEmail !== callerEmail) {
    res.status(403).json({
      error: 'Admin credential management is restricted to the platform admin email.',
    });
    return;
  }
  if (password.length < 8 || password.length > 128) {
    res.status(400).json({ error: 'Password must be between 8 and 128 characters.' });
    return;
  }
  const { hash, salt } = hashPassword(password);
  let adminUser = store.users.find((u) => u.email.toLowerCase() === requestedEmail);
  if (!adminUser) {
    adminUser = {
      id: `admin-${crypto.randomBytes(6).toString('hex')}`,
      fullName,
      email: requestedEmail,
      phone: '',
      district: 'Baripada, Mayurbhanj',
      role: 'ADMIN',
      authProvider: 'credentials',
      isDemo: false,
      accountStatus: 'ACTIVE',
      createdAt: new Date().toISOString(),
      passwordHash: hash,
      passwordSalt: salt,
    };
    store.users.unshift(adminUser);
  } else {
    adminUser.role = 'ADMIN';
    adminUser.accountStatus = 'ACTIVE';
    adminUser.passwordHash = hash;
    adminUser.passwordSalt = salt;
    if (fullName && !adminUser.fullName) {
      adminUser.fullName = fullName;
    }
  }
  saveStore(store);

  let supabaseSynced = false;
  let supabaseUserId: string | undefined;
  let profilePersisted = false;
  if (isServerSupabaseConfigured()) {
    const sbResult = await upsertAdminAuthCredentialsInSupabase({
      email: requestedEmail,
      password,
      fullName: adminUser.fullName || fullName,
    });
    if (sbResult.ok) {
      supabaseSynced = true;
      supabaseUserId = sbResult.userId;
      profilePersisted = Boolean(sbResult.profilePersisted);
    }
  }

  res.status(200).json({
    ok: true,
    email: requestedEmail,
    userId: supabaseUserId || adminUser.id,
    role: 'ADMIN',
    supabaseSynced,
    profilePersisted,
  });
});

app.post('/api/auth/supabase-session', async (req, res) => {
  const accessToken = String(req.body?.accessToken || '').trim();
  if (!accessToken || accessToken.length > 8192) {
    res.status(400).json({ error: 'A valid Supabase access token is required.' });
    return;
  }
  if (!isServerSupabaseConfigured()) {
    res.status(503).json({
      error: 'Supabase is not configured on the server. Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY.',
    });
    return;
  }

  try {
    const verified = await verifySupabaseAccessToken(accessToken);
    if (!verified) {
      res.status(401).json({ error: 'Supabase session could not be verified. Please sign in again.' });
      return;
    }

    const sbProfile = verified.profile;
    const isRootAdmin =
      verified.emailConfirmed && verified.email === getSupabaseRootAdminEmail();
    const rawRole = typeof sbProfile?.role === 'string' ? sbProfile.role.trim().toUpperCase() : '';
    const appMetaRole = verified.appMetadataRole;

    // Look up existing server-authoritative records (created by Admin routes) before finalizing role
    // so an admin-provisioned ARTISAN whose Supabase signup trigger defaulted profiles.role to 'BUYER'
    // is NEVER silently downgraded to BUYER (which previously caused 403 Forbidden on /api/artisan/*).
    let user =
      store.users.find((u) => u.id === verified.uid) ||
      store.users.find((u) => u.email.toLowerCase() === verified.email);
    const existingStudio =
      (user?.artisanId ? store.artisans.find((a) => a.id === user!.artisanId) : undefined) ||
      store.artisans.find((a) => a.userId === verified.uid) ||
      store.artisans.find(
        (a) => !a.isDemo && a.email && a.email.trim().toLowerCase() === verified.email
      );

    const hasAuthoritativeArtisanRecord =
      rawRole === 'ARTISAN' ||
      appMetaRole === 'ARTISAN' ||
      user?.role === 'ARTISAN' ||
      Boolean(existingStudio);

    const hasAuthoritativeAdminRecord =
      isRootAdmin ||
      rawRole === 'ADMIN' ||
      appMetaRole === 'ADMIN' ||
      user?.role === 'ADMIN';

    const resolvedRole: UserRole = hasAuthoritativeAdminRecord
      ? 'ADMIN'
      : hasAuthoritativeArtisanRecord
        ? 'ARTISAN'
        : rawRole === 'STUDENT' || appMetaRole === 'STUDENT' || (user?.role === 'STUDENT' && !rawRole)
          ? 'STUDENT'
          : 'BUYER';

    const rawProfileStatus =
      typeof sbProfile?.account_status === 'string'
        ? sbProfile.account_status.trim().toUpperCase()
        : '';
    const resolvedStatus: AccountStatus =
      rawProfileStatus === 'SUSPENDED' ||
      user?.accountStatus === 'SUSPENDED' ||
      existingStudio?.accountStatus === 'SUSPENDED'
        ? 'SUSPENDED'
        : 'ACTIVE';
    if (resolvedStatus === 'SUSPENDED') {
      res.status(403).json({
        error: 'This account is currently suspended. Please contact RUPANTARA support.',
      });
      return;
    }

    const resolvedName = String(
      sbProfile?.full_name || user?.fullName || existingStudio?.name || verified.displayName
    )
      .trim()
      .slice(0, 120);
    if (isRootAdmin && rawRole !== 'ADMIN' && !verified.schemaMissing) {
      void ensureRootAdminProfileInSupabase({
        uid: verified.uid,
        email: verified.email,
        fullName: resolvedName,
        provider: verified.provider,
      });
    }
    const resolvedPhone =
      typeof sbProfile?.phone === 'string' && sbProfile.phone.trim()
        ? sbProfile.phone.trim().slice(0, 24)
        : user?.phone || existingStudio?.phone || '';
    const resolvedDistrict =
      typeof sbProfile?.district === 'string' && sbProfile.district.trim()
        ? sbProfile.district.trim().slice(0, 80)
        : user?.district || existingStudio?.district || 'Mayurbhanj, Odisha';
    const resolvedArtisanId =
      resolvedRole === 'ARTISAN'
        ? (typeof sbProfile?.artisan_id === 'string' && sbProfile.artisan_id.trim()
            ? sbProfile.artisan_id.trim().slice(0, 128)
            : user?.artisanId || existingStudio?.id || `art-${verified.uid.replace(/-/g, '').slice(0, 12)}`)
        : undefined;
    const resolvedStudentId =
      resolvedRole === 'STUDENT'
        ? (typeof sbProfile?.student_creator_id === 'string' && sbProfile.student_creator_id.trim()
            ? sbProfile.student_creator_id.trim().slice(0, 128)
            : user?.studentCreatorId || `stu-${verified.uid.replace(/-/g, '').slice(0, 12)}`)
        : undefined;
    const resolvedCreatedAt =
      typeof sbProfile?.created_at === 'string' && sbProfile.created_at
        ? sbProfile.created_at
        : user?.createdAt || verified.createdAt;

    let storeChanged = false;

    if (!user) {
      const { hash, salt } = hashPassword(crypto.randomBytes(24).toString('hex'));
      user = {
        id: verified.uid,
        fullName: resolvedName,
        email: verified.email,
        phone: resolvedPhone,
        district: resolvedDistrict,
        role: resolvedRole,
        artisanId: resolvedArtisanId,
        studentCreatorId: resolvedStudentId,
        authProvider: verified.provider,
        isDemo: false,
        accountStatus: resolvedStatus,
        createdAt: resolvedCreatedAt,
        passwordHash: hash,
        passwordSalt: salt,
      };
      store.users.unshift(user);
      storeChanged = true;
    } else {
      if (user.id !== verified.uid) {
        const oldUid = user.id;
        user.id = verified.uid;
        if (store.wishlists[oldUid] && !store.wishlists[verified.uid]) {
          store.wishlists[verified.uid] = store.wishlists[oldUid];
        }
        if (store.customizations[oldUid] && !store.customizations[verified.uid]) {
          store.customizations[verified.uid] = store.customizations[oldUid];
        }
        for (const notif of store.notifications || []) {
          if (notif.recipientUserId === oldUid) {
            notif.recipientUserId = verified.uid;
          }
        }
      }
      user.fullName = resolvedName;
      user.email = verified.email;
      if (resolvedPhone) user.phone = resolvedPhone;
      user.district = resolvedDistrict;
      user.role = resolvedRole;
      user.accountStatus = resolvedStatus;
      user.authProvider = verified.provider;
      if (resolvedArtisanId) user.artisanId = resolvedArtisanId;
      if (resolvedStudentId) user.studentCreatorId = resolvedStudentId;
      storeChanged = true;
    }

    let hydratedArtisan: ArtisanProfile | undefined;
    if (resolvedRole === 'ARTISAN' && resolvedArtisanId) {
      let existingArt =
        store.artisans.find((a) => a.id === resolvedArtisanId) ||
        store.artisans.find((a) => a.userId === verified.uid) ||
        existingStudio;
      if (!existingArt) {
        const craft =
          store.crafts.find((c) => c.id === String(sbProfile?.craft_id || '')) || store.crafts[0];
        existingArt = {
          id: resolvedArtisanId,
          userId: verified.uid,
          name: resolvedName,
          studioName: String(sbProfile?.studio_name || resolvedName).slice(0, 140),
          craftId: craft.id,
          craftSpecialty: String(sbProfile?.craft_specialty || craft.name).slice(0, 120),
          district: resolvedDistrict,
          village: String(sbProfile?.village || `${resolvedDistrict} Craft Cluster`).slice(0, 80),
          experienceYears: Number(sbProfile?.experience_years || 8),
          bio: String(sbProfile?.bio || `Registered artisan studio specializing in ${craft.name}.`).slice(0, 1500),
          story: String(sbProfile?.story || sbProfile?.bio || `Preserving ${craft.name} heritage.`).slice(0, 1500),
          image: typeof sbProfile?.avatar_url === 'string' && sbProfile.avatar_url ? sbProfile.avatar_url : craft.image,
          verified: Boolean(sbProfile?.verified ?? true),
          isDemo: false,
          email: verified.email,
          phone: resolvedPhone,
          accountStatus: resolvedStatus,
          createdAt: resolvedCreatedAt,
          availabilityStatus: 'Available',
          typicalTurnaroundDays: Number(sbProfile?.typical_turnaround_days || 10),
        };
        store.artisans.unshift(existingArt);
        storeChanged = true;
      } else {
        if (existingArt.userId !== verified.uid) {
          existingArt.userId = verified.uid;
          storeChanged = true;
        }
        if (existingArt.email !== verified.email) {
          existingArt.email = verified.email;
          storeChanged = true;
        }
        if (user.artisanId !== existingArt.id) {
          user.artisanId = existingArt.id;
          storeChanged = true;
        }
      }
      hydratedArtisan = existingArt;

      // Auto-heal Supabase public.profiles if the signup trigger had left role='BUYER' or artisan_id=NULL
      if (
        !verified.schemaMissing &&
        (rawRole !== 'ARTISAN' || String(sbProfile?.artisan_id || '') !== existingArt.id)
      ) {
        void promoteArtisanProfileInSupabase({
          uid: verified.uid,
          email: verified.email,
          fullName: resolvedName,
          artisanId: existingArt.id,
          studioName: existingArt.studioName,
          phone: resolvedPhone,
          district: existingArt.district,
          village: existingArt.village,
          craftId: existingArt.craftId,
          craftSpecialty: existingArt.craftSpecialty,
          experienceYears: existingArt.experienceYears,
          bio: existingArt.bio,
          story: existingArt.story,
          avatarUrl: existingArt.image,
          verified: existingArt.verified,
          provider: verified.provider,
        });
      }
    }

    let hydratedStudent: StudentCreatorProfile | undefined;
    if (resolvedRole === 'STUDENT' && resolvedStudentId) {
      let existingStu = store.studentProfiles.find(
        (s) => s.id === resolvedStudentId || s.userId === verified.uid
      );
      if (!existingStu) {
        const college = String(sbProfile?.college || 'Mayurbhanj Campus').slice(0, 140);
        existingStu = {
          id: resolvedStudentId,
          userId: verified.uid,
          fullName: resolvedName,
          email: verified.email,
          phone: resolvedPhone,
          college,
          department: String(sbProfile?.department || 'Campus Creative Collective').slice(0, 120),
          yearOfStudy: String(sbProfile?.year_of_study || '2nd Year').slice(0, 40),
          district: resolvedDistrict,
          craftFocus: String(sbProfile?.craft_focus || 'Handmade Campus Craft').slice(0, 140),
          bio: String(sbProfile?.bio || `Student creator from ${college}.`).slice(0, 800),
          story: String(sbProfile?.story || `Creating handmade campus crafts at ${college}.`).slice(0, 1200),
          avatar: '/src/assets/images/campus_student_collective_crafts_1795658426760.jpg',
          joinedAt: resolvedCreatedAt,
          accountStatus: resolvedStatus,
          isDemo: false,
        };
        store.studentProfiles.unshift(existingStu);
        storeChanged = true;
      }
      hydratedStudent = existingStu;
    }

    if (storeChanged) {
      saveStore(store);
    }

    // Hydrate this authenticated user's permanent records from Supabase (products, orders, customization_requests, designs, passports)
    await hydrateUserDataFromSupabaseIntoStore(user, accessToken);

    const token = signToken({
      id: user.id,
      email: user.email,
      role: user.role,
      artisanId: user.artisanId,
      studentCreatorId: user.studentCreatorId,
    });
    res.json({
      user: sanitizeUser(user),
      token,
      artisanProfile: hydratedArtisan,
      studentProfile: hydratedStudent,
      schemaMissing: Boolean(verified.schemaMissing),
    });
  } catch {
    res.status(502).json({ error: 'Unable to verify Supabase session right now.' });
  }
});

app.get('/api/auth/me', requireAuth, (req: AuthedRequest, res) => {
  if (req.authUser!.role === 'ARTISAN') {
    resolveArtisanContextForUser(req.authUser!);
  }
  res.json({ user: sanitizeUser(req.authUser!) });
});

app.patch('/api/auth/profile', requireAuth, (req: AuthedRequest, res) => {
  const user = req.authUser!;
  if (typeof req.body?.fullName === 'string' && req.body.fullName.trim().length >= 2) {
    user.fullName = req.body.fullName.trim().slice(0, 120);
  }
  if (typeof req.body?.phone === 'string') {
    user.phone = req.body.phone.trim().slice(0, 24);
  }
  if (typeof req.body?.district === 'string') {
    user.district = req.body.district.trim().slice(0, 80);
  }
  saveStore(store);
  res.json({ user: sanitizeUser(user) });
});

// ========================
async function hydrateUserDataFromSupabaseIntoStore(
  user: StoredUser,
  accessToken?: string
): Promise<void> {
  if (!isServerSupabaseConfigured()) return;
  try {
    const sbUserData = await fetchUserScopedDataFromSupabase({
      uid: user.id,
      role: user.role,
      artisanId: user.artisanId,
      studentCreatorId: user.studentCreatorId,
      accessToken: accessToken || undefined,
    });
    let changed = false;
    for (const p of sbUserData.products) {
      if (isProductDeleted(store, p.id)) continue;
      const idx = store.products.findIndex((x) => x.id === p.id);
      if (idx < 0) {
        normalizeProductGallery(p);
        store.products.unshift(p);
        changed = true;
      } else {
        const merged = { ...store.products[idx], ...p };
        if (JSON.stringify(merged) !== JSON.stringify(store.products[idx])) {
          store.products[idx] = merged;
          changed = true;
        }
      }
    }
    for (const o of sbUserData.orders) {
      const idx = store.orders.findIndex((x) => x.id === o.id);
      if (idx < 0) {
        store.orders.unshift(o);
        changed = true;
      } else {
        store.orders[idx] = { ...store.orders[idx], ...o };
      }
    }
    if (!Array.isArray(store.customizationRequests)) store.customizationRequests = [];
    for (const cr of sbUserData.customizationRequests) {
      const idx = store.customizationRequests.findIndex((x) => x.id === cr.id);
      if (idx < 0) {
        store.customizationRequests.unshift(cr);
        changed = true;
      } else {
        store.customizationRequests[idx] = { ...store.customizationRequests[idx], ...cr };
      }
    }
    if (sbUserData.savedCustomizations.length > 0) {
      const existing = store.customizations[user.id] || [];
      const merged = [...existing];
      for (const cfg of sbUserData.savedCustomizations) {
        if (!merged.some((x) => x.id === cfg.id)) {
          merged.unshift(cfg);
          changed = true;
        }
      }
      store.customizations[user.id] = merged;
    }
    for (const kp of sbUserData.passports) {
      if (!store.passports.some((x) => x.id === kp.id)) {
        store.passports.unshift(kp);
        changed = true;
      }
    }
    if (!Array.isArray(store.craftLoopProjects)) store.craftLoopProjects = [];
    for (const proj of sbUserData.studentProjects) {
      if (!store.craftLoopProjects.some((x) => x.id === proj.id)) {
        store.craftLoopProjects.unshift(proj);
        changed = true;
      }
    }
    if (changed) {
      saveStore(store);
    }
  } catch {
    // Non-fatal hydration error
  }
}

// BUYER / CUSTOMER ROUTES
// ========================
app.get('/api/buyer/data', requireAuth, async (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const sbToken = String(req.headers['x-supabase-access-token'] || '').trim();
  if (sbToken) {
    await hydrateUserDataFromSupabaseIntoStore(user, sbToken);
  }
  ensureDeadlineRemindersForUser(user);
  const uid = user.id;
  const email = user.email.toLowerCase();
  const orders = store.orders.filter((o) => o.buyerId === uid);
  const customizations = store.customizations[uid] || [];
  const wishlist = store.wishlists[uid] || [];
  const complaints = store.complaints.filter((c) => c.userId === uid);
  const customizationRequests = (store.customizationRequests || []).filter(
    (r) => r.buyerId === uid || r.buyerEmail.toLowerCase() === email
  );
  const supportTickets = (store.supportTickets || []).filter(
    (t) => t.userId === uid || (t.email || t.submitterEmail || '').toLowerCase() === email
  );
  const notifications = (store.notifications || []).filter((n) => n.recipientUserId === uid);
  res.json({ orders, customizations, wishlist, complaints, customizationRequests, supportTickets, notifications });
});

app.post('/api/buyer/wishlist/toggle', requireAuth, (req: AuthedRequest, res) => {
  const uid = req.authUser!.id;
  const productId = String(req.body?.productId || '').trim();
  if (!productId) {
    res.status(400).json({ error: 'productId is required.' });
    return;
  }
  const current = store.wishlists[uid] || [];
  const exists = current.includes(productId);
  store.wishlists[uid] = exists
    ? current.filter((id) => id !== productId)
    : [...current, productId];
  saveStore(store);
  res.json({ wishlist: store.wishlists[uid] });
});

app.post('/api/buyer/customizations', requireAuth, async (req: AuthedRequest, res) => {
  const uid = req.authUser!.id;
  const cfg = req.body as Partial<CustomizationConfig>;
  if (!cfg?.productType && !cfg?.designPrompt && !cfg?.name) {
    res.status(400).json({ error: 'Please describe or configure your custom design before saving.' });
    return;
  }
  const sbToken = String(req.headers['x-supabase-access-token'] || '').trim();
  const list = store.customizations[uid] || [];
  const id = cfg.id && list.some((c) => c.id === cfg.id) ? cfg.id : `cust-${Date.now()}`;
  const productType = (cfg.productType || 'Saree') as CustomizationConfig['productType'];
  const artStyle = (cfg.artStyle || 'Saura Tribal Motifs') as CustomizationConfig['artStyle'];
  const colorCombination = (cfg.colorCombination || 'Terracotta & Ivory') as CustomizationConfig['colorCombination'];
  const placement = (cfg.placement || 'Saree Pallu') as CustomizationConfig['placement'];
  const motifDensity = (cfg.motifDensity || 'Balanced') as CustomizationConfig['motifDensity'];
  const generatedImageUrl = await persistImageWithStorage(
    cfg.generatedImageUrl,
    'kalamorph-designs',
    'custom',
    uid,
    sbToken || undefined
  );

  const saved: CustomizationConfig = {
    id,
    name: String(cfg.name || `${artStyle} ${productType}`).slice(0, 140),
    baseProductId: cfg.baseProductId ? String(cfg.baseProductId).slice(0, 80) : undefined,
    productType,
    artStyle,
    colorCombination,
    placement,
    motifDensity,
    basePrice: Number(cfg.basePrice) || 1499,
    customizationFee: Number(cfg.customizationFee) || 350,
    finalPrice: Number(cfg.finalPrice) || 1849,
    notes: String(cfg.notes || '').slice(0, 1200),
    generatedImageUrl,
    designPrompt: cfg.designPrompt ? String(cfg.designPrompt).slice(0, 1500) : undefined,
    effectiveImagePrompt: cfg.effectiveImagePrompt
      ? String(cfg.effectiveImagePrompt).slice(0, 1800)
      : undefined,
    imagePreference: cfg.imagePreference,
    craftInspiration: cfg.craftInspiration ? String(cfg.craftInspiration).slice(0, 240) : undefined,
    conversationSummary: cfg.conversationSummary
      ? String(cfg.conversationSummary).slice(0, 1000)
      : undefined,
    approvalStage: cfg.approvalStage || 'AI Concept — Pending Artisan Review',
    createdAt: cfg.createdAt || new Date().toISOString(),
  };
  const nextList = list.some((c) => c.id === id)
    ? list.map((c) => (c.id === id ? saved : c))
    : [saved, ...list];
  store.customizations[uid] = nextList;
  saveStore(store);
  const supabaseSynced = await upsertSavedCustomizationInSupabase(
    saved,
    uid,
    req.authUser!.fullName,
    req.authUser!.email,
    sbToken || undefined
  );
  res.status(201).json({ customization: saved, customizations: nextList, supabaseSynced });
});

app.delete('/api/buyer/customizations/:id', requireAuth, (req: AuthedRequest, res) => {
  const uid = req.authUser!.id;
  const targetId = req.params.id;
  const list = store.customizations[uid] || [];
  store.customizations[uid] = list.filter((c) => c.id !== targetId);
  saveStore(store);
  res.json({ customizations: store.customizations[uid] });
});

app.post('/api/orders', requireAuth, async (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const items = Array.isArray(req.body?.items) ? req.body.items : [];
  const shippingAddress = req.body?.shippingAddress;
  const paymentMethod = req.body?.paymentMethod || 'Demo UPI';

  if (items.length === 0) {
    res.status(400).json({ error: 'Your cart is empty.' });
    return;
  }
  if (!shippingAddress?.fullName || !shippingAddress?.street || !shippingAddress?.city) {
    res.status(400).json({ error: 'Please complete the shipping address.' });
    return;
  }

  const PLACEMENT_FEES: Record<string, number> = {
    'Saree Border': 250,
    'Saree Pallu': 350,
    'Full Fabric Pattern': 500,
    'Sleeve Design': 220,
    'Front Panel': 280,
    'Bag Centre': 150,
    'Cushion Border': 180,
  };
  const CUSTOM_BASE_PRICES: Record<string, number> = {
    Saree: 1499,
    Dupatta: 599,
    Kurti: 1299,
    'Tote Bag': 399,
    'Cushion Cover': 749,
    Jewellery: 899,
    'Wall Art': 1199,
    'Terracotta Wall Decor': 899,
    'Lifestyle Product': 699,
  };

  const normalizedItems = items.map((item: Order['items'][number]) => {
    const product = store.products.find((p) => p.id === item.productId && p.approvalStatus === 'APPROVED');
    const isStudent = product?.creatorType === 'STUDENT';
    const artisanId = product?.artisanId || 'art-sabai-01';
    const artisan = store.artisans.find((a) => a.id === artisanId);
    const studentProfile = isStudent
      ? (store.studentProfiles || []).find((s) => s.id === product?.studentCreatorId)
      : undefined;

    // Authoritative server-side price calculation (never trust client-submitted price)
    let authoritativePrice = product ? product.price : 999;
    let sanitizedCustomization = item.customization;
    if (item.customization) {
      const basePrice = product?.price ?? CUSTOM_BASE_PRICES[item.customization.productType] ?? 999;
      const placementFee = PLACEMENT_FEES[item.customization.placement] ?? 200;
      const densityFee =
        item.customization.motifDensity === 'Rich'
          ? 120
          : item.customization.motifDensity === 'Balanced'
          ? 50
          : 0;
      const customizationFee = placementFee + densityFee;
      authoritativePrice = basePrice + customizationFee;
      sanitizedCustomization = {
        ...item.customization,
        basePrice,
        customizationFee,
        finalPrice: authoritativePrice,
      };
    }

    const customImg = persistImageInput(sanitizedCustomization?.generatedImageUrl, 'ordcust') || '';

    return {
      productId: String(product?.id || item.productId),
      name: String(sanitizedCustomization?.name || product?.name || 'Custom Creation').slice(0, 160),
      price: authoritativePrice,
      quantity: Math.max(1, Math.min(20, Math.round(Number(item.quantity || 1)))),
      image: customImg || String(product?.images?.[0] || ''),
      artisanId,
      artisanName: isStudent
        ? `${studentProfile?.fullName || product?.studentCreatorName || 'Student Creator'} · ${studentProfile?.college || product?.studentCollege || 'Mayurbhanj Campus'}`
        : String(artisan?.studioName || 'Gohaldihi Sabai Craft Collective (Demo)'),
      craftName: String(
        sanitizedCustomization?.craftInspiration || product?.craftName || 'Mayurbhanj Handcrafted Creation'
      ),
      creatorType: isStudent ? ('STUDENT' as const) : ('ARTISAN' as const),
      studentCreatorId: isStudent ? product?.studentCreatorId : undefined,
      studentCollege: isStudent ? studentProfile?.college || product?.studentCollege : undefined,
      selectedColor: item.selectedColor,
      selectedSize: item.selectedSize,
      customization: sanitizedCustomization,
    };
  });

  const subtotal = normalizedItems.reduce((sum: number, i: Order['items'][number]) => sum + i.price * i.quantity, 0);
  const shippingFee = subtotal >= 999 ? 0 : 75;
  const totalAmount = subtotal + shippingFee;
  const artisanIds: string[] = Array.from(
    new Set(
      normalizedItems
        .filter((i: Order['items'][number]) => i.creatorType !== 'STUDENT')
        .map((i: Order['items'][number]) => i.artisanId)
    )
  );
  const studentCreatorIds: string[] = Array.from(
    new Set(
      normalizedItems
        .map((i: Order['items'][number]) => i.studentCreatorId)
        .filter((id: string | undefined): id is string => Boolean(id))
    )
  );

  // Decrement stock cleanly where applicable
  for (const item of normalizedItems) {
    const prod = store.products.find((p) => p.id === item.productId);
    if (prod && prod.stock >= item.quantity) {
      prod.stock -= item.quantity;
    }
  }

  const orderSeq = 1001 + store.orders.length;
  const order: Order = {
    id: `ord-${Date.now()}`,
    orderNumber: `RUP-2026-${orderSeq}`,
    buyerId: user.id,
    buyerName: user.fullName,
    buyerEmail: user.email,
    items: normalizedItems,
    artisanIds,
    studentCreatorIds,
    subtotal,
    shippingFee,
    totalAmount,
    status: 'Placed',
    shippingAddress: {
      fullName: String(shippingAddress.fullName).slice(0, 120),
      phone: String(shippingAddress.phone || '').slice(0, 24),
      street: String(shippingAddress.street).slice(0, 200),
      city: String(shippingAddress.city).slice(0, 80),
      state: String(shippingAddress.state || 'Odisha').slice(0, 80),
      pincode: String(shippingAddress.pincode || '').slice(0, 16),
    },
    paymentMethod,
    isDemoCheckout: true,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  store.orders.unshift(order);

  // Persistent notifications for each artisan and student creator on this order
  for (const aid of artisanIds) {
    const artisanUserId = findUserIdByArtisanId(aid);
    if (artisanUserId) {
      createNotification({
        recipientUserId: artisanUserId,
        recipientRole: 'ARTISAN',
        type: 'NEW_ORDER',
        title: `New Order ${order.orderNumber}`,
        message: `${user.fullName} placed an order (₹${order.totalAmount.toLocaleString('en-IN')}) containing your Mayurbhanj craft items.`,
        relatedId: order.id,
        relatedUrl: '/dashboard/artisan?tab=orders',
        relatedLabel: 'Open Orders',
      });
    }
  }
  for (const sid of studentCreatorIds) {
    const stuUserId = findUserIdByStudentId(sid);
    if (stuUserId) {
      createNotification({
        recipientUserId: stuUserId,
        recipientRole: 'STUDENT',
        type: 'NEW_ORDER',
        title: `New Campus Order ${order.orderNumber}`,
        message: `${user.fullName} ordered your Student Collection creation (0% commission).`,
        relatedId: order.id,
        relatedUrl: '/dashboard/student',
        relatedLabel: 'View Order',
      });
    }
  }

  saveStore(store);
  const sbToken = String(req.headers['x-supabase-access-token'] || '').trim();
  const artisanUserIdsForOrder = [
    ...artisanIds.map((aid) => findUserIdByArtisanId(aid)),
    ...studentCreatorIds.map((sid) => findUserIdByStudentId(sid)),
  ].filter((id): id is string => Boolean(id));
  const sbOrderRes = await upsertOrderInSupabase(order, artisanUserIdsForOrder, sbToken || undefined);
  res.status(201).json({ order, supabaseSynced: sbOrderRes.ok });
});

app.patch('/api/buyer/orders/:id/cancel', requireAuth, async (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const order = store.orders.find((o) => o.id === req.params.id && o.buyerId === user.id);
  if (!order) {
    res.status(404).json({ error: 'Order not found in your account.' });
    return;
  }
  if (!['Placed', 'Accepted'].includes(order.status)) {
    res.status(400).json({ error: 'Only orders that have not entered crafting or shipping can be cancelled.' });
    return;
  }
  order.status = 'Cancelled';
  order.updatedAt = new Date().toISOString();
  for (const item of order.items) {
    const prod = store.products.find((p) => p.id === item.productId);
    if (prod) {
      prod.stock += item.quantity;
    }
  }
  for (const aid of order.artisanIds || []) {
    const artisanUserId = findUserIdByArtisanId(aid);
    if (artisanUserId) {
      createNotification({
        recipientUserId: artisanUserId,
        recipientRole: 'ARTISAN',
        type: 'ORDER_CANCELLED',
        title: `Order Cancelled — ${order.orderNumber}`,
        message: `${user.fullName} cancelled order ${order.orderNumber}. Stock has been restored automatically.`,
        relatedId: order.id,
        relatedUrl: '/dashboard/artisan?tab=orders',
        relatedLabel: 'View Orders',
      });
    }
  }
  saveStore(store);
  const sbToken = String(req.headers['x-supabase-access-token'] || '').trim();
  const artisanUserIdsForOrder = [
    ...(order.artisanIds || []).map((aid) => findUserIdByArtisanId(aid)),
    ...(order.studentCreatorIds || []).map((sid) => findUserIdByStudentId(sid)),
  ].filter((id): id is string => Boolean(id));
  const sbOrderRes = await upsertOrderInSupabase(order, artisanUserIdsForOrder, sbToken || undefined);
  res.json({ order, supabaseSynced: sbOrderRes.ok });
});

app.post('/api/reviews', requireAuth, (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const productId = String(req.body?.productId || '').trim();
  const rating = Math.max(1, Math.min(5, Math.round(Number(req.body?.rating || 5))));
  const comment = String(req.body?.comment || '').trim().slice(0, 1000);
  if (!productId || comment.length < 3) {
    res.status(400).json({ error: 'Please write a short review comment.' });
    return;
  }
  const review: Review = {
    id: `rev-${Date.now()}`,
    productId,
    userId: user.id,
    authorName: user.fullName,
    rating,
    comment,
    isDemo: false,
    createdAt: new Date().toISOString(),
  };
  store.reviews.unshift(review);
  const prod = store.products.find((p) => p.id === productId);
  if (prod) {
    const prodReviews = store.reviews.filter((r) => r.productId === productId);
    prod.reviewCount = prodReviews.length;
    prod.rating = Number(
      (prodReviews.reduce((s, r) => s + r.rating, 0) / prodReviews.length).toFixed(1)
    );
  }
  saveStore(store);
  res.status(201).json({ review });
});

app.post('/api/enquiries', (req, res) => {
  const productId = String(req.body?.productId || '').trim();
  const buyerName = String(req.body?.buyerName || '').trim().slice(0, 100);
  const buyerEmail = String(req.body?.buyerEmail || '').trim().slice(0, 160);
  const message = String(req.body?.message || '').trim().slice(0, 1000);
  const prod = store.products.find((p) => p.id === productId);
  if (!prod || !buyerName || message.length < 4) {
    res.status(400).json({ error: 'Please fill in your name and enquiry message.' });
    return;
  }
  const enquiry: Enquiry = {
    id: `enq-${Date.now()}`,
    productId: prod.id,
    productName: prod.name,
    artisanId: prod.artisanId,
    buyerName,
    buyerEmail,
    message,
    status: 'OPEN',
    createdAt: new Date().toISOString(),
  };
  store.enquiries.unshift(enquiry);
  const artisanUserId = findUserIdByArtisanId(prod.artisanId);
  if (artisanUserId) {
    createNotification({
      recipientUserId: artisanUserId,
      recipientRole: 'ARTISAN',
      type: 'BUYER_ENQUIRY',
      title: `New Buyer Enquiry — ${prod.name}`,
      message: `${buyerName} asked: "${message.slice(0, 140)}"`,
      relatedId: enquiry.id,
      relatedUrl: '/dashboard/artisan?tab=orders',
      relatedLabel: 'Reply to Enquiry',
    });
  }
  saveStore(store);
  res.status(201).json({ enquiry });
});

app.post('/api/complaints', requireAuth, (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const subject = String(req.body?.subject || '').trim().slice(0, 160);
  const message = String(req.body?.message || '').trim().slice(0, 2000);
  if (subject.length < 3 || message.length < 5) {
    res.status(400).json({ error: 'Please provide both a subject and message.' });
    return;
  }
  const complaint: Complaint = {
    id: `cmp-${Date.now()}`,
    userId: user.id,
    userName: user.fullName,
    subject,
    message,
    status: 'OPEN',
    createdAt: new Date().toISOString(),
  };
  store.complaints.unshift(complaint);
  saveStore(store);
  res.status(201).json({ complaint });
});

// ==========================================
// ARTISAN CUSTOMIZATION REQUEST ENDPOINTS
// ==========================================
app.post('/api/customization-requests', optionalAuth, async (req: AuthedRequest, res) => {
  const user = req.authUser;
  const productId = req.body?.productId ? String(req.body.productId).trim() : undefined;
  const matchedProduct = productId ? store.products.find((p) => p.id === productId) : undefined;
  const requestedArtisanId = String(req.body?.artisanId || matchedProduct?.artisanId || '').trim();
  const artisan =
    store.artisans.find((a) => a.id === requestedArtisanId) ||
    (matchedProduct ? store.artisans.find((a) => a.id === matchedProduct.artisanId) : undefined) ||
    store.artisans[0];

  if (!artisan) {
    res.status(400).json({ error: 'Please select a Mayurbhanj artisan studio to receive your customization request.' });
    return;
  }

  const designTitle = String(req.body?.designTitle || 'Custom Mayurbhanj AI Concept').trim().slice(0, 140);
  const designDescription = String(req.body?.designDescription || '').trim().slice(0, 2000);
  const craftInspiration = String(
    req.body?.craftInspiration || matchedProduct?.craftName || artisan.craftSpecialty || 'Mayurbhanj Traditional Craft'
  )
    .trim()
    .slice(0, 200);
  const buyerName = String(req.body?.buyerName || user?.fullName || '').trim().slice(0, 100);
  const buyerEmail = String(req.body?.buyerEmail || user?.email || '').trim().slice(0, 140);

  if (designDescription.length < 8) {
    res.status(400).json({ error: 'Please include a design description for the artisan studio.' });
    return;
  }
  if (!buyerName || !buyerEmail) {
    res.status(400).json({ error: 'Please sign in or enter your name and email so the artisan can respond.' });
    return;
  }

  const sbToken = String(req.headers['x-supabase-access-token'] || '').trim();
  const generatedImageUrl = await persistImageWithStorage(
    req.body?.generatedImageUrl,
    'kalamorph-designs',
    'creq-gen',
    user?.id,
    sbToken || undefined
  );
  const referenceImageUrl = await persistImageWithStorage(
    req.body?.referenceImageUrl,
    'customization-references',
    'creq-ref',
    user?.id,
    sbToken || undefined
  );

  const preferredCompletionDateRaw = String(req.body?.preferredCompletionDate || '').trim();
  const preferredCompletionDate = /^\d{4}-\d{2}-\d{2}$/.test(preferredCompletionDateRaw)
    ? preferredCompletionDateRaw
    : undefined;
  const requestedBudgetNum = Number(req.body?.requestedBudget || req.body?.estimatedPrice || matchedProduct?.price || 1849);
  const safeBudget = Number.isFinite(requestedBudgetNum) && requestedBudgetNum > 0 ? Math.round(requestedBudgetNum) : 1849;

  if (!Array.isArray(store.customizationRequests)) {
    store.customizationRequests = [];
  }

  const passportRequested = Boolean(req.body?.passportRequested);
  const nowIso = new Date().toISOString();
  const seq = 101 + store.customizationRequests.length;
  const initialHistory: CustomizationRequestHistoryEntry[] = [
    {
      id: `hist-${Date.now()}`,
      timestamp: nowIso,
      actorRole: 'BUYER',
      actorName: buyerName,
      action: 'Submitted Customization Request',
      note: `${preferredCompletionDate
        ? `Sent to ${artisan.studioName} with preferred completion date ${preferredCompletionDate} and budget ₹${safeBudget.toLocaleString('en-IN')}.`
        : `Sent to ${artisan.studioName} with estimated budget ₹${safeBudget.toLocaleString('en-IN')}.`}${passportRequested ? ' Buyer also requested a Verified Kala Passport upon physical completion.' : ''}`,
    },
  ];

  const requestRecord: ArtisanCustomizationRequest = {
    id: `creq-${Date.now()}`,
    requestNumber: `RUP-CUST-${seq}`,
    buyerId: user?.id,
    buyerName,
    buyerEmail,
    artisanId: artisan.id,
    artisanName: artisan.studioName,
    productId: matchedProduct?.id,
    productName: matchedProduct?.name,
    productType: (req.body?.productType || 'Saree') as ArtisanCustomizationRequest['productType'],
    productCategory: req.body?.productCategory
      ? (String(req.body.productCategory).trim().slice(0, 80) as ProductCategory)
      : undefined,
    designTitle,
    craftInspiration,
    designDescription,
    materialPreferences: req.body?.materialPreferences ? String(req.body.materialPreferences).trim().slice(0, 300) : undefined,
    colorPreferences: req.body?.colorPreferences ? String(req.body.colorPreferences).trim().slice(0, 200) : undefined,
    sizeSpecifications: req.body?.sizeSpecifications ? String(req.body.sizeSpecifications).trim().slice(0, 200) : undefined,
    imagePreference: req.body?.imagePreference,
    generatedImageUrl,
    referenceImageUrl,
    estimatedPrice: safeBudget,
    requestedBudget: safeBudget,
    preferredCompletionDate,
    buyerNotes: req.body?.buyerNotes ? String(req.body.buyerNotes).trim().slice(0, 800) : undefined,
    passportRequested,
    status: 'Pending',
    productionProgress: 0,
    history: initialHistory,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  store.customizationRequests.unshift(requestRecord);

  // Notify ONLY the selected artisan
  const targetArtisanUserId = findUserIdByArtisanId(artisan.id);
  if (targetArtisanUserId) {
    createNotification({
      recipientUserId: targetArtisanUserId,
      recipientRole: 'ARTISAN',
      type: 'NEW_CUSTOMIZATION_REQUEST',
      title: `New Customization Request — ${requestRecord.requestNumber}`,
      message: `${buyerName} requested "${designTitle}" (${requestRecord.productType})${preferredCompletionDate ? ` · Preferred by ${preferredCompletionDate}` : ''}${passportRequested ? ' · Kala Passport requested after physical completion' : ''}.`,
      relatedId: requestRecord.id,
      relatedUrl: '/dashboard/artisan?tab=customizations',
      relatedLabel: 'Review Request',
    });
  }

  // Automatically generate a linked Kala Passport record when a KalaMorph customization is sent to an artisan
  let generatedPassport: CraftPassport | undefined;
  if (passportRequested || Boolean(generatedImageUrl)) {
    const craft =
      store.crafts.find((c) => c.id === artisan.craftId) ||
      store.crafts.find((c) => c.name.toLowerCase().includes(craftInspiration.toLowerCase().split(' ')[0])) ||
      store.crafts[0];
    const kpId = `kp-req-${Date.now()}`;
    const kpSeq = String(301 + store.passports.length);
    const newPassport: CraftPassport = {
      id: kpId,
      accessionCode: `RUP-KP-MBJ-${new Date().getFullYear()}-${kpSeq}`,
      craftId: craft.id,
      craftName: `${designTitle} (${craft.name})`,
      originDistrict: `${artisan.village ? `${artisan.village}, ` : ''}${artisan.district || 'Mayurbhanj'}`,
      state: 'Odisha, India',
      culturalHistory: craft.historicalBackground || designDescription,
      materials: requestRecord.materialPreferences
        ? requestRecord.materialPreferences.split(',').map((s) => s.trim()).filter(Boolean).slice(0, 8)
        : craft.materialsUsed,
      traditionalMethods: craft.productionTechniques,
      associatedMotifs: craft.traditionalMotifs,
      artisanStudioName: artisan.studioName,
      linkedProductIds: matchedProduct?.id ? [matchedProduct.id] : [],
      linkedCustomizationRequestId: requestRecord.id,
      issuedByArtisanId: artisan.id,
      issuedAt: nowIso,
      productPhotoUrl: generatedImageUrl || referenceImageUrl || craft.image,
      physicalProductVerified: false,
      verificationUrl: `/passport/${kpId}`,
      recordClassification: 'Demonstration Product Record',
      lastUpdated: nowIso.slice(0, 10),
      verifiedClaims: [
        `Custom commission ${requestRecord.requestNumber} assigned to ${artisan.studioName} (${artisan.district || 'Mayurbhanj'}).`,
        `Craft lineage: ${craft.name}.`,
      ],
      needsVerification: ['Awaiting artisan verification upon physical completion of the handcrafted piece.'],
    };
    generatedPassport = newPassport;
    store.passports.unshift(newPassport);
  }

  saveStore(store);
  const sbRes = await upsertCustomizationRequestInSupabase(
    requestRecord,
    targetArtisanUserId || undefined,
    sbToken || undefined
  );
  if (generatedPassport) {
    await upsertPassportInSupabase(
      generatedPassport,
      targetArtisanUserId || undefined,
      user?.id,
      sbToken || undefined
    );
  }
  res.status(201).json({
    request: requestRecord,
    passport: generatedPassport,
    supabaseSynced: sbRes.ok,
    supabaseTable: sbRes.table,
  });
});

app.patch('/api/buyer/customization-requests/:id', requireAuth, async (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const target = (store.customizationRequests || []).find(
    (r) =>
      r.id === req.params.id &&
      (r.buyerId === user.id || r.buyerEmail.toLowerCase() === user.email.toLowerCase())
  );
  if (!target) {
    res.status(404).json({ error: 'Customization request not found in your account.' });
    return;
  }

  const action = String(req.body?.action || '').trim();
  const note = typeof req.body?.note === 'string' ? req.body.note.trim().slice(0, 800) : '';
  const nowIso = new Date().toISOString();
  if (!Array.isArray(target.history)) target.history = [];

  const artisanUserId = findUserIdByArtisanId(target.artisanId);

  if (action === 'approve_terms') {
    if (!['Awaiting Buyer Approval', 'Modification Requested'].includes(target.status)) {
      res.status(400).json({ error: 'This request is not currently awaiting buyer approval.' });
      return;
    }
    target.status = 'Accepted';
    target.buyerApprovedTerms = true;
    if (target.proposedPrice && target.proposedPrice > 0) {
      target.estimatedPrice = target.proposedPrice;
    }
    target.history.push({
      id: `hist-${Date.now()}`,
      timestamp: nowIso,
      actorRole: 'BUYER',
      actorName: user.fullName,
      action: 'Approved Artisan Timeline & Pricing',
      note: note || `Confirmed completion target ${target.committedCompletionDate || target.preferredCompletionDate || 'as agreed'} and price ₹${target.estimatedPrice.toLocaleString('en-IN')}.`,
    });
    if (artisanUserId) {
      createNotification({
        recipientUserId: artisanUserId,
        recipientRole: 'ARTISAN',
        type: 'CUSTOMIZATION_STATUS_UPDATED',
        title: `Buyer Approved Terms — ${target.requestNumber}`,
        message: `${user.fullName} approved your revised timeline and pricing for "${target.designTitle}". Ready for production.`,
        relatedId: target.id,
        relatedUrl: '/dashboard/artisan?tab=customizations',
        relatedLabel: 'Start Production',
      });
    }
  } else if (action === 'request_modification') {
    if (['Completed', 'COMPLETED', 'Cancelled', 'Rejected'].includes(target.status)) {
      res.status(400).json({ error: 'Cannot request modification on a closed customization request.' });
      return;
    }
    if (note.length < 4) {
      res.status(400).json({ error: 'Please explain the modification you are requesting.' });
      return;
    }
    target.status = 'Modification Requested';
    target.buyerNotes = note;
    if (typeof req.body?.preferredCompletionDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.body.preferredCompletionDate)) {
      target.preferredCompletionDate = req.body.preferredCompletionDate;
    }
    target.history.push({
      id: `hist-${Date.now()}`,
      timestamp: nowIso,
      actorRole: 'BUYER',
      actorName: user.fullName,
      action: 'Requested Modification',
      note,
    });
    if (artisanUserId) {
      createNotification({
        recipientUserId: artisanUserId,
        recipientRole: 'ARTISAN',
        type: 'BUYER_MODIFICATION_REQUEST',
        title: `Modification Requested — ${target.requestNumber}`,
        message: `${user.fullName} asked for a change on "${target.designTitle}": "${note.slice(0, 140)}"`,
        relatedId: target.id,
        relatedUrl: '/dashboard/artisan?tab=customizations',
        relatedLabel: 'Review Changes',
      });
    }
  } else if (action === 'cancel') {
    if (['Completed', 'COMPLETED', 'Cancelled'].includes(target.status)) {
      res.status(400).json({ error: 'This customization request is already completed or cancelled.' });
      return;
    }
    target.status = 'Cancelled';
    target.history.push({
      id: `hist-${Date.now()}`,
      timestamp: nowIso,
      actorRole: 'BUYER',
      actorName: user.fullName,
      action: 'Cancelled Customization Request',
      note: note || 'Cancelled by buyer.',
    });
    if (artisanUserId) {
      createNotification({
        recipientUserId: artisanUserId,
        recipientRole: 'ARTISAN',
        type: 'ORDER_CANCELLED',
        title: `Customization Cancelled — ${target.requestNumber}`,
        message: `${user.fullName} cancelled "${target.designTitle}".`,
        relatedId: target.id,
        relatedUrl: '/dashboard/artisan?tab=customizations',
        relatedLabel: 'View Request',
      });
    }
  } else if (action === 'request_passport') {
    if (target.status !== 'Completed' && target.status !== 'COMPLETED') {
      res.status(400).json({
        error: 'Kala Passport can only be requested after the artisan finishes crafting the physical product.',
      });
      return;
    }
    if (target.passportId) {
      res.json({ request: target });
      return;
    }
    target.passportRequested = true;
    target.history.push({
      id: `hist-${Date.now()}`,
      timestamp: nowIso,
      actorRole: 'BUYER',
      actorName: user.fullName,
      action: 'Requested Verified Kala Passport',
      note: 'Buyer requested official physical product verification and QR Kala Passport.',
    });
    if (artisanUserId) {
      createNotification({
        recipientUserId: artisanUserId,
        recipientRole: 'ARTISAN',
        type: 'CUSTOMIZATION_STATUS_UPDATED',
        title: `Kala Passport Requested — ${target.requestNumber}`,
        message: `${user.fullName} requested a verified Kala Passport for the completed physical piece "${target.designTitle}".`,
        relatedId: target.id,
        relatedUrl: '/dashboard/artisan?tab=customizations',
        relatedLabel: 'Issue Passport',
      });
    }
  } else {
    res.status(400).json({ error: 'Unsupported customization request action.' });
    return;
  }

  target.updatedAt = nowIso;
  saveStore(store);
  const sbToken = String(req.headers['x-supabase-access-token'] || '').trim();
  const sbRes = await upsertCustomizationRequestInSupabase(
    target,
    artisanUserId || undefined,
    sbToken || undefined
  );
  res.json({ request: target, supabaseSynced: sbRes.ok });
});

// ========================
// ARTISAN WORKSPACE ROUTES
// ========================
app.get('/api/artisan/dashboard', requireAuth, requireRole('ARTISAN'), async (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const { artisanId, profile } = resolveArtisanContextForUser(user);
  if (!artisanId || !profile) {
    res.status(403).json({
      error: 'No artisan studio is linked to this account. Please contact an administrator to link your studio.',
    });
    return;
  }
  const sbToken = String(req.headers['x-supabase-access-token'] || '').trim();
  await hydrateUserDataFromSupabaseIntoStore(user, sbToken || undefined);
  ensureDeadlineRemindersForUser(user);
  const products = store.products.filter((p) => p.artisanId === artisanId);
  const orders = store.orders.filter((o) => o.artisanIds.includes(artisanId));
  const enquiries = store.enquiries.filter((e) => e.artisanId === artisanId);
  const customizationRequests = (store.customizationRequests || []).filter(
    (r) => r.artisanId === artisanId
  );
  const productIds = new Set(products.map((p) => p.id));
  const reviews = store.reviews.filter((r) => productIds.has(r.productId));
  const passports = store.passports.filter(
    (p) => p.issuedByArtisanId === artisanId
  );
  const notifications = (store.notifications || []).filter(
    (n) => n.recipientUserId === user.id || (n.recipientRole === 'ARTISAN' && n.artisanId === artisanId)
  );
  const unreadNotificationCount = notifications.filter((n) => !n.isRead).length;
  const motifContributions = (store.motifContributions || []).filter((m) => m.artisanId === artisanId);

  res.json({
    profile,
    products,
    orders,
    enquiries,
    customizationRequests,
    reviews,
    passports,
    notifications,
    unreadNotificationCount,
    motifContributions,
  });
});

app.get('/api/artisan/craftpulse', requireAuth, requireRole('ARTISAN'), (req: AuthedRequest, res) => {
  const { artisanId } = resolveArtisanContextForUser(req.authUser!);
  if (!artisanId) {
    res.status(403).json({ error: 'No artisan studio is linked to this account.' });
    return;
  }
  const myProducts = store.products.filter((p) => p.artisanId === artisanId);
  const myOrders = store.orders.filter((o) => o.artisanIds.includes(artisanId) && o.status !== 'Cancelled');
  const myCustReqs = (store.customizationRequests || []).filter((r) => r.artisanId === artisanId);
  const viewsMap = store.analytics?.productViews || {};

  // Count wishlists per product
  const wishlistCounts: Record<string, number> = {};
  for (const list of Object.values(store.wishlists || {})) {
    for (const pid of list) {
      wishlistCounts[pid] = (wishlistCounts[pid] || 0) + 1;
    }
  }

  const productMetrics = myProducts.map((p) => {
    const unitsSold = myOrders.reduce(
      (sum, o) => sum + o.items.filter((i) => i.productId === p.id).reduce((s, i) => s + i.quantity, 0),
      0
    );
    const revenue = myOrders.reduce(
      (sum, o) => sum + o.items.filter((i) => i.productId === p.id).reduce((s, i) => s + i.price * i.quantity, 0),
      0
    );
    return {
      productId: p.id,
      name: p.name,
      shortName: p.name.length > 22 ? `${p.name.slice(0, 22)}…` : p.name,
      category: p.category,
      views: viewsMap[p.id] || 0,
      wishlists: wishlistCounts[p.id] || 0,
      unitsSold,
      revenue,
      stock: p.stock,
      rating: p.rating,
    };
  });

  const categoryMap = new Map<string, { category: string; views: number; sales: number; listings: number }>();
  for (const pm of productMetrics) {
    const existing = categoryMap.get(pm.category) || { category: pm.category, views: 0, sales: 0, listings: 0 };
    existing.views += pm.views;
    existing.sales += pm.unitsSold;
    existing.listings += 1;
    categoryMap.set(pm.category, existing);
  }

  res.json({
    productMetrics,
    categoryBreakdown: Array.from(categoryMap.values()),
    summary: {
      totalViews: productMetrics.reduce((s, p) => s + p.views, 0),
      totalWishlists: productMetrics.reduce((s, p) => s + p.wishlists, 0),
      totalOrders: myOrders.length,
      totalRevenue: productMetrics.reduce((s, p) => s + p.revenue, 0),
      activeCustomizations: myCustReqs.filter((r) => !['Completed', 'COMPLETED', 'Rejected', 'Cancelled'].includes(r.status)).length,
      completedCustomizations: myCustReqs.filter((r) => r.status === 'Completed' || r.status === 'COMPLETED').length,
      lowStockCount: myProducts.filter((p) => p.stock <= 4).length,
    },
    dataDisclaimer:
      'Metrics reflect live RUPANTARA storefront activity combined with demonstration baseline counts for this workspace.',
  });
});

app.patch(
  '/api/artisan/customization-requests/:id',
  requireAuth,
  requireRole('ARTISAN'),
  async (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const { artisanId } = resolveArtisanContextForUser(user);
    if (!artisanId) {
      res.status(403).json({ error: 'No artisan studio is linked to this account.' });
      return;
    }
    const target = (store.customizationRequests || []).find(
      (r) => r.id === req.params.id && r.artisanId === artisanId
    );
    if (!target) {
      res.status(404).json({ error: 'Customization request not found for your studio.' });
      return;
    }

    const allowed: CustomizationRequestStatus[] = [
      'Pending',
      'Accepted',
      'Rejected',
      'Modification Requested',
      'Awaiting Buyer Approval',
      'In Production',
      'Ready for Dispatch',
      'Completed',
      'Cancelled',
      'PENDING_REVIEW',
      'IN_DISCUSSION',
      'ACCEPTED',
      'COMPLETED',
    ];

    const requestedStatus = req.body?.status as CustomizationRequestStatus | undefined;
    if (requestedStatus && !allowed.includes(requestedStatus)) {
      res.status(400).json({ error: 'Invalid customization status.' });
      return;
    }

    const nowIso = new Date().toISOString();
    if (!Array.isArray(target.history)) target.history = [];
    const replyNote = typeof req.body?.artisanReply === 'string' ? req.body.artisanReply.trim().slice(0, 1200) : '';

    if (requestedStatus === 'Accepted' || requestedStatus === 'ACCEPTED' || requestedStatus === 'Awaiting Buyer Approval') {
      const confirmed = Boolean(req.body?.artisanConfirmedFeasibility);
      const expectedDays = Math.round(Number(req.body?.expectedProductionDays || 0));
      const committedDate = String(req.body?.committedCompletionDate || '').trim();
      const proposedPriceRaw = req.body?.proposedPrice !== undefined ? Math.round(Number(req.body.proposedPrice)) : target.estimatedPrice;

      if (!confirmed) {
        res.status(400).json({ error: 'Please confirm that your studio can realistically complete this custom design.' });
        return;
      }
      if (!Number.isFinite(expectedDays) || expectedDays < 1 || expectedDays > 180) {
        res.status(400).json({ error: 'Please enter a realistic expected production duration (1–180 days).' });
        return;
      }
      if (!/^\d{4}-\d{2}-\d{2}$/.test(committedDate)) {
        res.status(400).json({ error: 'Please enter a valid committed completion date (YYYY-MM-DD).' });
        return;
      }

      target.artisanConfirmedFeasibility = true;
      target.expectedProductionDays = expectedDays;
      target.committedCompletionDate = committedDate;
      if (Number.isFinite(proposedPriceRaw) && proposedPriceRaw > 0) {
        target.proposedPrice = proposedPriceRaw;
      }

      const dateDiffers = Boolean(target.preferredCompletionDate && committedDate !== target.preferredCompletionDate);
      const priceDiffers = Boolean(target.proposedPrice && target.proposedPrice !== (target.requestedBudget || target.estimatedPrice));
      const needsApproval = Boolean(req.body?.requiresBuyerApproval) || dateDiffers || priceDiffers;

      target.status = needsApproval ? 'Awaiting Buyer Approval' : 'Accepted';
      target.buyerApprovedTerms = !needsApproval;
      if (!needsApproval && target.proposedPrice) {
        target.estimatedPrice = target.proposedPrice;
      }
      if (replyNote) target.artisanReply = replyNote;

      target.history.push({
        id: `hist-${Date.now()}`,
        timestamp: nowIso,
        actorRole: 'ARTISAN',
        actorName: target.artisanName,
        action: needsApproval ? 'Proposed Revised Timeline / Price (Awaiting Buyer Approval)' : 'Accepted & Committed Deadline',
        note: `${replyNote ? `${replyNote} · ` : ''}Target completion: ${committedDate} (${expectedDays} days) · Price: ₹${(target.proposedPrice || target.estimatedPrice).toLocaleString('en-IN')}.`,
      });
    } else if (requestedStatus === 'Rejected') {
      const reason = String(req.body?.rejectionReason || replyNote || '').trim().slice(0, 800);
      if (reason.length < 4) {
        res.status(400).json({ error: 'Please provide a clear reason when declining a customization request.' });
        return;
      }
      target.status = 'Rejected';
      target.rejectionReason = reason;
      target.artisanReply = replyNote || reason;
      target.history.push({
        id: `hist-${Date.now()}`,
        timestamp: nowIso,
        actorRole: 'ARTISAN',
        actorName: target.artisanName,
        action: 'Declined Customization Request',
        note: reason,
      });
    } else if (requestedStatus === 'Modification Requested') {
      if (replyNote.length < 4) {
        res.status(400).json({ error: 'Please specify the design or specification modification needed.' });
        return;
      }
      target.status = 'Modification Requested';
      target.artisanReply = replyNote;
      if (typeof req.body?.committedCompletionDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.body.committedCompletionDate)) {
        target.committedCompletionDate = req.body.committedCompletionDate;
      }
      if (req.body?.proposedPrice !== undefined && Number(req.body.proposedPrice) > 0) {
        target.proposedPrice = Math.round(Number(req.body.proposedPrice));
      }
      target.history.push({
        id: `hist-${Date.now()}`,
        timestamp: nowIso,
        actorRole: 'ARTISAN',
        actorName: target.artisanName,
        action: 'Requested Design Modification',
        note: replyNote,
      });
    } else if (requestedStatus) {
      target.status = requestedStatus;
      if (replyNote) target.artisanReply = replyNote;
      if (req.body?.productionProgress !== undefined) {
        const prog = Math.max(0, Math.min(100, Math.round(Number(req.body.productionProgress))));
        target.productionProgress = prog;
      }
      if (requestedStatus === 'In Production' && (!target.productionProgress || target.productionProgress < 25)) {
        target.productionProgress = 40;
      }
      if (requestedStatus === 'Ready for Dispatch') {
        target.productionProgress = 90;
      }
      if (requestedStatus === 'Completed' || requestedStatus === 'COMPLETED') {
        target.status = 'Completed';
        target.productionProgress = 100;
        target.completedAt = nowIso;
      }
      target.history.push({
        id: `hist-${Date.now()}`,
        timestamp: nowIso,
        actorRole: 'ARTISAN',
        actorName: target.artisanName,
        action: `Updated Status to ${target.status}`,
        note: replyNote || undefined,
      });
    } else if (replyNote) {
      target.artisanReply = replyNote;
      target.history.push({
        id: `hist-${Date.now()}`,
        timestamp: nowIso,
        actorRole: 'ARTISAN',
        actorName: target.artisanName,
        action: 'Sent Studio Update',
        note: replyNote,
      });
    }

    target.updatedAt = nowIso;

    // Notify buyer of the customization update
    const buyerUserId =
      target.buyerId ||
      store.users.find((u) => u.email.toLowerCase() === target.buyerEmail.toLowerCase())?.id;
    if (buyerUserId) {
      createNotification({
        recipientUserId: buyerUserId,
        recipientRole: 'BUYER',
        type: 'CUSTOMIZATION_STATUS_UPDATED',
        title: `Customization ${target.status} — ${target.requestNumber}`,
        message: `${target.artisanName} updated "${target.designTitle}" to ${target.status}${
          target.committedCompletionDate ? ` (Target: ${target.committedCompletionDate})` : ''
        }.`,
        relatedId: target.id,
        relatedUrl: '/dashboard/buyer',
        relatedLabel: 'View Custom Request',
      });
    }

    saveStore(store);
    const sbToken = String(req.headers['x-supabase-access-token'] || '').trim();
    const sbRes = await upsertCustomizationRequestInSupabase(
      target,
      user.id,
      sbToken || undefined
    );
    res.json({ request: target, supabaseSynced: sbRes.ok });
  }
);

app.post('/api/artisan/passports', requireAuth, requireRole('ARTISAN'), async (req: AuthedRequest, res) => {
  const { artisanId, profile: artisan } = resolveArtisanContextForUser(req.authUser!);
  if (!artisanId || !artisan) {
    res.status(404).json({ error: 'Artisan studio profile not found.' });
    return;
  }

  const physicalProductVerified = req.body?.physicalProductVerified === true;
  if (!physicalProductVerified) {
    res.status(400).json({
      error:
        'You must explicitly verify that the physical handcrafted product has been completed before issuing a Kala Passport.',
    });
    return;
  }

  const rawOrderId = req.body?.orderId || req.body?.linkedOrderId;
  const rawCustomizationRequestId =
    req.body?.customizationRequestId || req.body?.linkedCustomizationRequestId;
  const orderId = rawOrderId ? String(rawOrderId).trim() : undefined;
  const customizationRequestId = rawCustomizationRequestId
    ? String(rawCustomizationRequestId).trim()
    : undefined;

  let linkedOrder: Order | undefined;
  let linkedRequest: ArtisanCustomizationRequest | undefined;

  if (customizationRequestId) {
    linkedRequest = (store.customizationRequests || []).find(
      (r) => r.id === customizationRequestId && r.artisanId === artisanId
    );
    if (!linkedRequest) {
      res.status(404).json({ error: 'Linked customization request not found for your studio.' });
      return;
    }
    if (linkedRequest.status !== 'Completed' && linkedRequest.status !== 'COMPLETED') {
      res.status(400).json({
        error:
          'Kala Passport can only be issued after the actual physical product has been completed and verified by the artisan — never for an unmade AI concept.',
      });
      return;
    }
  } else if (orderId) {
    linkedOrder = store.orders.find((o) => o.id === orderId && o.artisanIds.includes(artisanId));
    if (!linkedOrder) {
      res.status(404).json({ error: 'Linked order not found for your studio.' });
      return;
    }
    if (linkedOrder.status !== 'Delivered') {
      res.status(400).json({
        error:
          'Kala Passport can only be issued once the physical order is completed and marked Delivered.',
      });
      return;
    }
  } else {
    res.status(400).json({
      error:
        'Kala Passport requires a completed physical order or a Completed customization request — it cannot be issued for unmade AI concepts.',
    });
    return;
  }

  const craft =
    store.crafts.find((c) => c.id === req.body?.craftId) ||
    store.crafts.find((c) => c.id === artisan.craftId) ||
    store.crafts[0];

  const sbToken = String(req.headers['x-supabase-access-token'] || '').trim();
  const productPhotoUrl =
    (await persistImageWithStorage(
      req.body?.productPhotoUrl,
      'product-images',
      'passport',
      req.authUser?.id,
      sbToken || undefined
    )) ||
    linkedRequest?.generatedImageUrl ||
    linkedOrder?.items?.[0]?.image ||
    craft.image;

  const productTitle = String(
    req.body?.productTitle || linkedRequest?.designTitle || linkedOrder?.items?.[0]?.name || craft.name
  )
    .trim()
    .slice(0, 140);

  const materialsList = Array.isArray(req.body?.materials)
    ? req.body.materials.map((m: unknown) => String(m || '').trim().slice(0, 100)).filter(Boolean).slice(0, 10)
    : typeof req.body?.materials === 'string'
      ? req.body.materials.split(',').map((s: string) => s.trim()).filter(Boolean).slice(0, 10)
      : craft.materialsUsed;

  const methodsList = Array.isArray(req.body?.traditionalMethods)
    ? req.body.traditionalMethods.map((m: unknown) => String(m || '').trim().slice(0, 140)).filter(Boolean).slice(0, 8)
    : craft.productionTechniques;

  const creationNotes = String(req.body?.creationNotes || '').trim().slice(0, 1000);
  const nowIso = new Date().toISOString();
  const seq = String(201 + store.passports.length);
  const id = `kp-mbj-${Date.now()}`;
  const accessionCode = `RUP-KP-MBJ-${new Date().getFullYear()}-${seq}`;

  const passport: CraftPassport = {
    id,
    accessionCode,
    craftId: craft.id,
    craftName: `${productTitle} (${craft.name})`,
    originDistrict: `${artisan.village ? `${artisan.village}, ` : ''}${artisan.district || 'Mayurbhanj'}`,
    state: 'Odisha, India',
    culturalHistory: creationNotes || craft.historicalBackground,
    materials: materialsList.length > 0 ? materialsList : craft.materialsUsed,
    traditionalMethods: methodsList.length > 0 ? methodsList : craft.productionTechniques,
    associatedMotifs: craft.traditionalMotifs,
    artisanStudioName: artisan.studioName,
    linkedProductIds: linkedRequest?.productId
      ? [linkedRequest.productId]
      : linkedOrder?.items?.[0]?.productId
        ? [linkedOrder.items[0].productId]
        : [],
    linkedOrderId: linkedOrder?.id,
    linkedCustomizationRequestId: linkedRequest?.id,
    issuedByArtisanId: artisan.id,
    issuedAt: nowIso,
    completedDate: nowIso.slice(0, 10),
    productPhotoUrl,
    physicalProductVerified: true,
    verificationUrl: `/passport/${id}`,
    recordClassification: 'Verified Artisan Product Passport',
    lastUpdated: nowIso.slice(0, 10),
    verifiedClaims: [
      `Physically crafted and verified upon completion by ${artisan.studioName} (${artisan.village || 'Mayurbhanj'}, ${artisan.district || 'Mayurbhanj'}).`,
      linkedRequest
        ? `Linked to completed bespoke customization request ${linkedRequest.requestNumber}.`
        : `Linked to completed physical order ${linkedOrder?.orderNumber}.`,
      `Materials confirmed by artisan: ${(materialsList.length > 0 ? materialsList : craft.materialsUsed).join(', ')}.`,
    ],
    needsVerification: [],
  };

  store.passports.unshift(passport);

  if (linkedRequest) {
    linkedRequest.passportId = passport.id;
    linkedRequest.passportRequested = false;
    linkedRequest.updatedAt = nowIso;
    if (!Array.isArray(linkedRequest.history)) linkedRequest.history = [];
    linkedRequest.history.push({
      id: `hist-${Date.now()}`,
      timestamp: nowIso,
      actorRole: 'ARTISAN',
      actorName: artisan.studioName,
      action: `Issued Verified Kala Passport (${accessionCode})`,
      note: 'Physical product verified and linked to scannable QR authenticity record.',
    });
  }

  const recipientBuyerId =
    linkedRequest?.buyerId ||
    linkedOrder?.buyerId ||
    (linkedRequest
      ? store.users.find((u) => u.email.toLowerCase() === linkedRequest!.buyerEmail.toLowerCase())?.id
      : undefined);
  if (recipientBuyerId) {
    createNotification({
      recipientUserId: recipientBuyerId,
      recipientRole: 'BUYER',
      type: 'KALA_PASSPORT_ISSUED',
      title: `Verified Kala Passport Issued — ${accessionCode}`,
      message: `${artisan.studioName} verified your completed physical piece "${productTitle}" and issued its scannable Kala Passport.`,
      relatedId: passport.id,
      relatedUrl: `/passport/${passport.id}`,
      relatedLabel: 'Open Passport',
    });
  }

  saveStore(store);
  const sbPassportRes = await upsertPassportInSupabase(
    passport,
    req.authUser!.id,
    recipientBuyerId || undefined,
    sbToken || undefined
  );
  if (linkedRequest) {
    await upsertCustomizationRequestInSupabase(
      linkedRequest,
      req.authUser!.id,
      sbToken || undefined
    );
  }
  res.status(201).json({ passport, supabaseSynced: sbPassportRes.ok });
});

app.post('/api/artisan/motifs', requireAuth, requireRole('ARTISAN'), (req: AuthedRequest, res) => {
  const { artisanId, profile: artisan } = resolveArtisanContextForUser(req.authUser!);
  if (!artisanId) {
    res.status(403).json({ error: 'No artisan studio is linked to this account.' });
    return;
  }
  const name = String(req.body?.name || '').trim().slice(0, 120);
  const localName = String(req.body?.localName || '').trim().slice(0, 120);
  const meaning = String(req.body?.meaning || '').trim().slice(0, 800);
  const culturalContext = String(req.body?.culturalContext || '').trim().slice(0, 1200);

  if (name.length < 2 || meaning.length < 8) {
    res.status(400).json({ error: 'Please provide the motif name and its documented cultural meaning.' });
    return;
  }

  const storedImage = persistImageInput(req.body?.imageUrl, 'motif');
  const contribution: MotifContribution = {
    id: `mcon-${Date.now()}`,
    artisanId,
    artisanName: artisan?.studioName || req.authUser!.fullName,
    name,
    localName: localName || name,
    craftId: String(req.body?.craftId || artisan?.craftId || 'sabai-grass'),
    originDistrict: String(req.body?.originDistrict || artisan?.district || 'Mayurbhanj').slice(0, 80),
    meaning,
    culturalContext: culturalContext || meaning,
    respectfulUseNote: String(
      req.body?.respectfulUseNote || 'Submitted by a Mayurbhanj artisan studio for Motif Museum review.'
    ).slice(0, 400),
    imageUrl: storedImage || artisan?.image || '/src/assets/images/craft_mayurbhanj_chhau_odisha_1795595987357.jpg',
    status: 'PENDING',
    createdAt: new Date().toISOString(),
  };

  if (!Array.isArray(store.motifContributions)) store.motifContributions = [];
  store.motifContributions.unshift(contribution);
  saveStore(store);
  res.status(201).json({ contribution });
});

app.patch('/api/artisan/profile', requireAuth, requireRole('ARTISAN'), async (req: AuthedRequest, res) => {
  const { profile } = resolveArtisanContextForUser(req.authUser!);
  if (!profile) {
    res.status(404).json({ error: 'Artisan profile not found.' });
    return;
  }
  if (typeof req.body?.studioName === 'string' && req.body.studioName.trim().length >= 2) {
    profile.studioName = req.body.studioName.trim().slice(0, 140);
  }
  if (typeof req.body?.bio === 'string') {
    profile.bio = req.body.bio.trim().slice(0, 1500);
  }
  if (typeof req.body?.story === 'string') {
    profile.story = req.body.story.trim().slice(0, 1500);
  }
  if (typeof req.body?.district === 'string' && req.body.district.trim()) {
    profile.district = req.body.district.trim().slice(0, 80);
  }
  if (typeof req.body?.village === 'string') {
    profile.village = req.body.village.trim().slice(0, 80);
  }
  if (
    req.body?.availabilityStatus &&
    ['Available', 'Busy', 'Unavailable'].includes(req.body.availabilityStatus)
  ) {
    profile.availabilityStatus = req.body.availabilityStatus;
  }
  if (req.body?.typicalTurnaroundDays !== undefined) {
    const days = Math.max(1, Math.min(90, Math.round(Number(req.body.typicalTurnaroundDays))));
    if (Number.isFinite(days)) profile.typicalTurnaroundDays = days;
  }
  // Invalidate cached voice audio for products/crafts referencing this artisan so updated studio details are spoken
  invalidateVoiceCacheForArtisan(profile.id);
  saveStore(store);
  const sbToken = String(req.headers['x-supabase-access-token'] || '').trim();
  await updateProfileInSupabase({
    uid: req.authUser!.id,
    updates: {
      studio_name: profile.studioName,
      bio: profile.bio,
      story: profile.story,
      district: profile.district,
      village: profile.village,
      availability_status: profile.availabilityStatus || 'Available',
      typical_turnaround_days: profile.typicalTurnaroundDays || 10,
    },
    accessToken: sbToken || undefined,
  });
  res.json({ profile });
});

app.post('/api/artisan/products', requireAuth, requireRole('ARTISAN'), async (req: AuthedRequest, res) => {
  const { artisanId, profile: artisan } = resolveArtisanContextForUser(req.authUser!);
  if (!artisanId) {
    res.status(403).json({ error: 'No artisan studio is linked to this account.' });
    return;
  }
  const craft =
    store.crafts.find((c) => c.id === req.body?.craftId) ||
    (artisan?.craftId ? store.crafts.find((c) => c.id === artisan.craftId) : undefined) ||
    store.crafts[0];

  const name = String(req.body?.name || '').trim().slice(0, 160);
  const price = Number(req.body?.price || 0);
  const stock = Math.max(0, Math.round(Number(req.body?.stock ?? 10)));
  if (name.length < 2 || !Number.isFinite(price) || price <= 0) {
    res.status(400).json({ error: 'Valid product title and price are required.' });
    return;
  }

  const sbToken = String(req.headers['x-supabase-access-token'] || '').trim();
  const persistedImg = await persistImageWithStorage(
    req.body?.image,
    'product-images',
    'artprod',
    req.authUser!.id,
    sbToken || undefined
  );
  const safeImage = persistedImg || craft.image;

  const newProduct: Product = {
    id: `prod-${Date.now()}`,
    name,
    price,
    category: req.body?.category || 'Sabai Grass Craft',
    craftId: craft.id,
    craftName: craft.name,
    artisanId,
    artisanName: artisan?.studioName || req.authUser!.fullName,
    district: artisan?.district || craft.district,
    verifiedOriginLocation: artisan?.village || 'Mayurbhanj',
    rating: 5.0,
    reviewCount: 0,
    images: [safeImage],
    description: String(req.body?.description || '').trim().slice(0, 2500),
    materials: String(req.body?.materials || craft.material).trim().slice(0, 300),
    manufacturingDetails: String(req.body?.manufacturingDetails || 'Handcrafted in Mayurbhanj, Odisha.').slice(0, 300),
    culturalStory: String(req.body?.culturalStory || craft.summary).slice(0, 800),
    availableColors: Array.isArray(req.body?.availableColors) && req.body.availableColors.length > 0
      ? req.body.availableColors
      : ['Natural Earth', 'Terracotta & Ivory'],
    availableSizes: ['Standard'],
    stock,
    customizable: Boolean(req.body?.customizable),
    customizableProductType: req.body?.customizable ? (req.body?.customizableProductType || 'Lifestyle Product') : undefined,
    deliveryEstimate: String(req.body?.deliveryEstimate || '5–7 business days').slice(0, 60),
    approvalStatus: 'APPROVED',
    featured: false,
    isDemoListing: false,
    createdAt: new Date().toISOString(),
  };

  normalizeProductGallery(newProduct);
  if (Array.isArray(store.deletedProductIds)) {
    store.deletedProductIds = store.deletedProductIds.filter((id) => id !== newProduct.id);
  }
  store.products.unshift(newProduct);
  saveStore(store);
  const sbProdRes = await upsertProductInSupabase(newProduct, req.authUser!.id, sbToken || undefined);
  res.status(201).json({
    product: newProduct,
    persisted: true,
    supabaseSynced: sbProdRes.ok,
    supabaseError: sbProdRes.error,
  });
});

app.patch('/api/artisan/products/:id', requireAuth, requireRole('ARTISAN'), async (req: AuthedRequest, res) => {
  const { artisanId } = resolveArtisanContextForUser(req.authUser!);
  if (!artisanId) {
    res.status(403).json({ error: 'No artisan studio is linked to this account.' });
    return;
  }
  const prod = store.products.find((p) => p.id === req.params.id && p.artisanId === artisanId);
  if (!prod) {
    res.status(404).json({ error: 'Product not found in your studio.' });
    return;
  }
  const sbToken = String(req.headers['x-supabase-access-token'] || '').trim();
  if (typeof req.body?.name === 'string' && req.body.name.trim().length >= 2) {
    prod.name = req.body.name.trim().slice(0, 160);
  }
  if (req.body?.price !== undefined && Number(req.body.price) > 0) {
    prod.price = Math.round(Number(req.body.price));
  }
  if (req.body?.stock !== undefined && Number(req.body.stock) >= 0) {
    prod.stock = Math.round(Number(req.body.stock));
  }
  if (typeof req.body?.description === 'string') {
    prod.description = req.body.description.trim().slice(0, 2500);
  }
  if (typeof req.body?.materials === 'string' && req.body.materials.trim()) {
    prod.materials = req.body.materials.trim().slice(0, 300);
  }
  if (typeof req.body?.category === 'string' && req.body.category.trim()) {
    prod.category = req.body.category.trim() as ProductCategory;
  }
  if (typeof req.body?.craftId === 'string' && req.body.craftId.trim()) {
    const nextCraft = store.crafts.find((c) => c.id === req.body.craftId.trim());
    if (nextCraft) {
      prod.craftId = nextCraft.id;
      prod.craftName = nextCraft.name;
    }
  }
  if (typeof req.body?.deliveryEstimate === 'string' && req.body.deliveryEstimate.trim()) {
    prod.deliveryEstimate = req.body.deliveryEstimate.trim().slice(0, 60);
  }
  if (typeof req.body?.customizable === 'boolean') {
    prod.customizable = req.body.customizable;
  }
  if (req.body?.image) {
    const persistedImg = await persistImageWithStorage(
      req.body.image,
      'product-images',
      'artprod',
      req.authUser!.id,
      sbToken || undefined
    );
    if (persistedImg) {
      prod.images = [persistedImg];
      prod.imageGallery = undefined;
      normalizeProductGallery(prod);
    }
  }
  invalidateVoiceCacheForItem(prod);
  saveStore(store);
  const sbProdRes = await upsertProductInSupabase(prod, req.authUser!.id, sbToken || undefined);
  res.json({ product: prod, persisted: true, supabaseSynced: sbProdRes.ok });
});

app.delete('/api/artisan/products/:id', requireAuth, requireRole('ARTISAN'), async (req: AuthedRequest, res) => {
  const { artisanId } = resolveArtisanContextForUser(req.authUser!);
  if (!artisanId) {
    res.status(403).json({ error: 'No artisan studio is linked to this account.' });
    return;
  }
  const idx = store.products.findIndex((p) => p.id === req.params.id && p.artisanId === artisanId);
  if (idx === -1) {
    res.status(404).json({ error: 'Product not found in your studio.' });
    return;
  }
  const removedId = store.products[idx].id;
  store.products.splice(idx, 1);
  recordDeletedProductId(store, removedId);
  saveStore(store);
  const sbToken = String(req.headers['x-supabase-access-token'] || '').trim();
  const supabaseSynced = await deleteProductInSupabase(removedId, sbToken || undefined);
  res.json({ ok: true, persisted: true, supabaseSynced });
});

app.patch('/api/artisan/orders/:id/status', requireAuth, requireRole('ARTISAN'), async (req: AuthedRequest, res) => {
  const { artisanId } = resolveArtisanContextForUser(req.authUser!);
  if (!artisanId) {
    res.status(403).json({ error: 'No artisan studio is linked to this account.' });
    return;
  }
  const order = store.orders.find((o) => o.id === req.params.id && o.artisanIds.includes(artisanId));
  if (!order) {
    res.status(404).json({ error: 'Order not found for your studio.' });
    return;
  }
  if (order.status === 'Delivered' || order.status === 'Cancelled') {
    res.status(400).json({ error: 'Completed or cancelled orders cannot be modified.' });
    return;
  }
  const nextStatus = req.body?.status as OrderStatus;
  const allowed: OrderStatus[] = ['Accepted', 'Crafting', 'Shipped', 'Delivered'];
  if (!allowed.includes(nextStatus)) {
    res.status(400).json({ error: 'Invalid status transition.' });
    return;
  }
  order.status = nextStatus;
  order.updatedAt = new Date().toISOString();

  if (order.buyerId) {
    createNotification({
      recipientUserId: order.buyerId,
      recipientRole: 'BUYER',
      type: 'ORDER_STATUS_UPDATED',
      title: `Order ${order.orderNumber} is now ${nextStatus}`,
      message: `Your handcrafted order (${order.items.map((i) => i.name).join(', ').slice(0, 120)}) moved to "${nextStatus}".`,
      relatedId: order.id,
      relatedUrl: '/dashboard/buyer',
      relatedLabel: 'Track Order',
    });
  }

  saveStore(store);
  const sbToken = String(req.headers['x-supabase-access-token'] || '').trim();
  const artisanUserIdsForOrder = [
    ...(order.artisanIds || []).map((aid) => findUserIdByArtisanId(aid)),
    ...(order.studentCreatorIds || []).map((sid) => findUserIdByStudentId(sid)),
  ].filter((id): id is string => Boolean(id));
  const sbOrderRes = await upsertOrderInSupabase(order, artisanUserIdsForOrder, sbToken || undefined);
  res.json({ order, supabaseSynced: sbOrderRes.ok });
});

app.post('/api/artisan/enquiries/:id/reply', requireAuth, requireRole('ARTISAN'), (req: AuthedRequest, res) => {
  const { artisanId } = resolveArtisanContextForUser(req.authUser!);
  if (!artisanId) {
    res.status(403).json({ error: 'No artisan studio is linked to this account.' });
    return;
  }
  const enq = store.enquiries.find((e) => e.id === req.params.id && e.artisanId === artisanId);
  if (!enq) {
    res.status(404).json({ error: 'Enquiry not found.' });
    return;
  }
  const reply = String(req.body?.reply || '').trim().slice(0, 1200);
  if (reply.length < 2) {
    res.status(400).json({ error: 'Reply cannot be empty.' });
    return;
  }
  enq.reply = reply;
  enq.status = 'REPLIED';
  saveStore(store);
  res.json({ enquiry: enq });
});

// ======================================================
// RUPANTARA CAMPUS COLLECTIVE (STUDENT CREATOR ROUTES)
// ======================================================
function validateStudentImageInput(raw: unknown, fallback: string): { ok: boolean; value: string; error?: string } {
  const str = String(raw || '').trim();
  if (!str) return { ok: true, value: fallback };
  if (
    str.startsWith('/src/assets/images/') ||
    str.startsWith('/api/uploads/') ||
    isAllowedSupabasePublicStorageUrl(str)
  ) {
    return { ok: true, value: str };
  }
  if (/^data:image\/(jpeg|jpg|png|webp);base64,/i.test(str)) {
    if (str.length > 4_800_000) {
      return { ok: false, value: fallback, error: 'Image is too large. Please upload a photo under 3.5 MB.' };
    }
    return { ok: true, value: str };
  }
  return { ok: false, value: fallback, error: 'Please upload a valid JPG, PNG, or WebP photograph.' };
}

function resolveStudentContextForUser(user: StoredUser): {
  studentCreatorId?: string;
  profile?: StudentCreatorProfile;
} {
  if (!Array.isArray(store.studentProfiles)) {
    store.studentProfiles = [];
  }
  const emailLower = (user.email || '').trim().toLowerCase();
  let profile =
    store.studentProfiles.find((s) => user.studentCreatorId && s.id === user.studentCreatorId) ||
    store.studentProfiles.find((s) => s.userId === user.id) ||
    store.studentProfiles.find((s) => emailLower && (s.email || '').trim().toLowerCase() === emailLower);

  let changed = false;
  if (!profile && user.role === 'STUDENT') {
    const newId = user.studentCreatorId || `stu-${user.id.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 14)}`;
    profile = {
      id: newId,
      userId: user.id,
      fullName: user.fullName || 'Student Creator',
      email: user.email,
      phone: user.phone,
      college: 'Mayurbhanj Campus Collective',
      department: 'Campus Creative Collective',
      yearOfStudy: 'Student',
      district: user.district || 'Mayurbhanj',
      craftFocus: 'Handmade Campus Craft',
      bio: 'Registered student creator on Rupantara Campus Collective.',
      story: 'Sharing handmade student creations with 0% platform commission.',
      avatar: '/src/assets/images/campus_student_collective_crafts_1795658426760.jpg',
      joinedAt: user.createdAt || new Date().toISOString(),
      accountStatus: user.accountStatus || 'ACTIVE',
      isDemo: Boolean(user.isDemo),
    };
    store.studentProfiles.unshift(profile);
    changed = true;
  }

  if (profile) {
    if (user.studentCreatorId !== profile.id) {
      user.studentCreatorId = profile.id;
      changed = true;
    }
    if (profile.userId !== user.id) {
      profile.userId = user.id;
      changed = true;
    }
    if (!profile.email && user.email) {
      profile.email = user.email;
      changed = true;
    }
  }

  if (changed) {
    saveStore(store);
  }
  return { studentCreatorId: profile?.id || user.studentCreatorId, profile };
}

app.get('/api/student/dashboard', requireAuth, requireRole('STUDENT'), async (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const { profile } = resolveStudentContextForUser(user);
  if (!profile) {
    res.status(404).json({ error: 'Student creator profile not found.' });
    return;
  }
  const sbToken = String(req.headers['x-supabase-access-token'] || '').trim();
  await hydrateUserDataFromSupabaseIntoStore(user, sbToken || undefined);

  const products = store.products.filter(
    (p) => p.creatorType === 'STUDENT' && p.studentCreatorId === profile.id
  );
  const orders = store.orders.filter(
    (o) =>
      (o.studentCreatorIds || []).includes(profile.id) ||
      o.items.some((item) => item.studentCreatorId === profile.id)
  );

  // Transparent 0% commission payout calculation: student retains 100% of listed price
  const grossStudentSales = orders.reduce((sum, ord) => {
    if (ord.status === 'Cancelled') return sum;
    const studentItemTotal = ord.items
      .filter((i) => i.studentCreatorId === profile.id)
      .reduce((s, i) => s + i.price * i.quantity, 0);
    return sum + studentItemTotal;
  }, 0);

  res.json({
    profile,
    products,
    orders,
    earnings: {
      grossStudentSales,
      rupantaraCommission: 0,
      commissionRatePercent: 0,
      studentNetPayout: grossStudentSales,
    },
    policy: STUDENT_COLLECTION_POLICY,
  });
});

app.patch('/api/student/profile', requireAuth, requireRole('STUDENT'), async (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const { profile } = resolveStudentContextForUser(user);
  if (!profile) {
    res.status(404).json({ error: 'Student creator profile not found.' });
    return;
  }
  if (typeof req.body?.fullName === 'string' && req.body.fullName.trim().length >= 2) {
    profile.fullName = req.body.fullName.trim().slice(0, 120);
    user.fullName = profile.fullName;
  }
  if (typeof req.body?.college === 'string' && req.body.college.trim().length >= 2) {
    profile.college = req.body.college.trim().slice(0, 140);
  }
  if (typeof req.body?.department === 'string') {
    profile.department = req.body.department.trim().slice(0, 120);
  }
  if (typeof req.body?.yearOfStudy === 'string') {
    profile.yearOfStudy = req.body.yearOfStudy.trim().slice(0, 40);
  }
  if (typeof req.body?.craftFocus === 'string') {
    profile.craftFocus = req.body.craftFocus.trim().slice(0, 140);
  }
  if (typeof req.body?.bio === 'string') {
    profile.bio = req.body.bio.trim().slice(0, 800);
  }
  if (typeof req.body?.story === 'string') {
    profile.story = req.body.story.trim().slice(0, 1200);
  }
  saveStore(store);
  const sbToken = String(req.headers['x-supabase-access-token'] || '').trim();
  await updateProfileInSupabase({
    uid: user.id,
    updates: {
      full_name: profile.fullName,
      college: profile.college,
      department: profile.department,
      year_of_study: profile.yearOfStudy,
      craft_focus: profile.craftFocus,
      bio: profile.bio,
      story: profile.story,
    },
    accessToken: sbToken || undefined,
  });
  res.json({ profile, user: sanitizeUser(user) });
});

app.post('/api/student/products', requireAuth, requireRole('STUDENT'), async (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const { profile } = resolveStudentContextForUser(user);
  if (!profile) {
    res.status(404).json({ error: 'Student creator profile not found.' });
    return;
  }

  const name = String(req.body?.name || '').trim().slice(0, 160);
  const price = Math.round(Number(req.body?.price || 0));
  const stock = Math.max(0, Math.min(500, Math.round(Number(req.body?.stock ?? 5))));
  const description = String(req.body?.description || '').trim().slice(0, 2000);
  const materials = String(req.body?.materials || 'Handmade Campus Craft Materials').trim().slice(0, 300);
  const category = (String(req.body?.category || 'Traditional Folk Art').trim() as ProductCategory);

  if (name.length < 3) {
    res.status(400).json({ error: 'Please provide a product title (at least 3 characters).' });
    return;
  }
  if (!Number.isFinite(price) || price < 50 || price > 50000) {
    res.status(400).json({ error: 'Please enter a valid price between ₹50 and ₹50,000.' });
    return;
  }
  if (description.length < 10) {
    res.status(400).json({ error: 'Please include a short description (at least 10 characters).' });
    return;
  }

  const imgCheck = validateStudentImageInput(
    req.body?.image,
    '/src/assets/images/campus_student_collective_crafts_1795658426760.jpg'
  );
  if (!imgCheck.ok) {
    res.status(400).json({ error: imgCheck.error });
    return;
  }

  const matchedCraft =
    store.crafts.find((c) => c.id === req.body?.craftId) ||
    store.crafts.find((c) => c.name.toLowerCase().includes(category.toLowerCase().split(' ')[0])) ||
    store.crafts[0];

  const sbToken = String(req.headers['x-supabase-access-token'] || '').trim();
  const storedStuImg =
    (await persistImageWithStorage(
      imgCheck.value,
      'product-images',
      'stuprod',
      user.id,
      sbToken || undefined
    )) || imgCheck.value;

  const newProduct: Product = {
    id: `prod-stu-${Date.now()}`,
    name,
    price,
    category,
    craftId: matchedCraft.id,
    craftName: matchedCraft.name,
    artisanId: profile.id,
    artisanName: `${profile.fullName} · ${profile.college}`,
    district: profile.district || 'Mayurbhanj',
    verifiedOriginLocation: profile.college,
    creatorType: 'STUDENT',
    studentCreatorId: profile.id,
    studentCreatorName: profile.fullName,
    studentCollege: profile.college,
    rating: 5.0,
    reviewCount: 0,
    images: [storedStuImg],
    description,
    materials,
    manufacturingDetails: String(
      req.body?.manufacturingDetails || `Handcrafted in small batches by ${profile.fullName} (${profile.college}).`
    ).slice(0, 300),
    culturalStory: String(
      req.body?.culturalStory ||
        `Created under Rupantara Campus Collective with 0% commission — 100% of ₹${price} supports this student creator.`
    ).slice(0, 800),
    availableColors: ['As Shown'],
    availableSizes: ['Standard'],
    stock,
    customizable: Boolean(req.body?.customizable),
    deliveryEstimate: '3–6 business days',
    approvalStatus: 'APPROVED',
    featured: false,
    isDemoListing: false,
    createdAt: new Date().toISOString(),
  };

  normalizeProductGallery(newProduct);
  if (Array.isArray(store.deletedProductIds)) {
    store.deletedProductIds = store.deletedProductIds.filter((id) => id !== newProduct.id);
  }
  store.products.unshift(newProduct);
  saveStore(store);
  const sbProdRes = await upsertProductInSupabase(newProduct, req.authUser!.id, sbToken || undefined);
  res.status(201).json({
    product: newProduct,
    persisted: true,
    supabaseSynced: sbProdRes.ok,
    supabaseError: sbProdRes.error,
  });
});

app.patch('/api/student/products/:id', requireAuth, requireRole('STUDENT'), async (req: AuthedRequest, res) => {
  const { studentCreatorId } = resolveStudentContextForUser(req.authUser!);
  const prod = store.products.find((p) => p.id === req.params.id && p.creatorType === 'STUDENT');
  if (!prod) {
    res.status(404).json({ error: 'Student product not found.' });
    return;
  }
  if (!studentCreatorId || prod.studentCreatorId !== studentCreatorId) {
    res.status(403).json({ error: 'You can only edit your own Student Collection listings.' });
    return;
  }

  if (typeof req.body?.name === 'string' && req.body.name.trim().length >= 3) {
    prod.name = req.body.name.trim().slice(0, 160);
  }
  if (req.body?.price !== undefined) {
    const pVal = Math.round(Number(req.body.price));
    if (!Number.isFinite(pVal) || pVal < 50 || pVal > 50000) {
      res.status(400).json({ error: 'Price must be between ₹50 and ₹50,000.' });
      return;
    }
    prod.price = pVal;
  }
  if (req.body?.stock !== undefined) {
    const sVal = Math.round(Number(req.body.stock));
    if (!Number.isFinite(sVal) || sVal < 0 || sVal > 500) {
      res.status(400).json({ error: 'Stock must be between 0 and 500.' });
      return;
    }
    prod.stock = sVal;
  }
  if (typeof req.body?.description === 'string' && req.body.description.trim().length >= 10) {
    prod.description = req.body.description.trim().slice(0, 2000);
  }
  if (typeof req.body?.materials === 'string' && req.body.materials.trim()) {
    prod.materials = req.body.materials.trim().slice(0, 300);
  }
  if (typeof req.body?.category === 'string' && req.body.category.trim()) {
    prod.category = req.body.category.trim() as ProductCategory;
  }
  if (typeof req.body?.craftId === 'string' && req.body.craftId.trim()) {
    const nextCraft = store.crafts.find((c) => c.id === req.body.craftId.trim());
    if (nextCraft) {
      prod.craftId = nextCraft.id;
      prod.craftName = nextCraft.name;
    }
  }
  const sbToken = String(req.headers['x-supabase-access-token'] || '').trim();
  if (req.body?.image) {
    const imgCheck = validateStudentImageInput(req.body.image, prod.images[0]);
    if (!imgCheck.ok) {
      res.status(400).json({ error: imgCheck.error });
      return;
    }
    const storedStuImg =
      (await persistImageWithStorage(
        imgCheck.value,
        'product-images',
        'stuprod',
        req.authUser!.id,
        sbToken || undefined
      )) || imgCheck.value;
    prod.images = [storedStuImg];
    prod.imageGallery = undefined;
    normalizeProductGallery(prod);
  }

  invalidateVoiceCacheForItem(prod);
  saveStore(store);
  const sbProdRes = await upsertProductInSupabase(prod, req.authUser!.id, sbToken || undefined);
  res.json({ product: prod, persisted: true, supabaseSynced: sbProdRes.ok });
});

app.delete('/api/student/products/:id', requireAuth, requireRole('STUDENT'), async (req: AuthedRequest, res) => {
  const { studentCreatorId } = resolveStudentContextForUser(req.authUser!);
  const idx = store.products.findIndex((p) => p.id === req.params.id && p.creatorType === 'STUDENT');
  if (idx === -1) {
    res.status(404).json({ error: 'Student product not found.' });
    return;
  }
  if (!studentCreatorId || store.products[idx].studentCreatorId !== studentCreatorId) {
    res.status(403).json({ error: 'You can only delete your own Student Collection listings.' });
    return;
  }
  const removedId = store.products[idx].id;
  store.products.splice(idx, 1);
  recordDeletedProductId(store, removedId);
  saveStore(store);
  const sbToken = String(req.headers['x-supabase-access-token'] || '').trim();
  const supabaseSynced = await deleteProductInSupabase(removedId, sbToken || undefined);
  res.json({ ok: true, persisted: true, supabaseSynced });
});

app.patch('/api/student/orders/:id/status', requireAuth, requireRole('STUDENT'), async (req: AuthedRequest, res) => {
  const { studentCreatorId } = resolveStudentContextForUser(req.authUser!);
  const order = store.orders.find(
    (o) =>
      o.id === req.params.id &&
      ((o.studentCreatorIds || []).includes(studentCreatorId || '') ||
        o.items.some((item) => item.studentCreatorId === studentCreatorId))
  );
  if (!order) {
    res.status(404).json({ error: 'Order not found for your Campus Collective listings.' });
    return;
  }
  if (order.status === 'Delivered' || order.status === 'Cancelled') {
    res.status(400).json({ error: 'Completed or cancelled orders cannot be modified.' });
    return;
  }
  const nextStatus = req.body?.status as OrderStatus;
  const allowed: OrderStatus[] = ['Accepted', 'Crafting', 'Shipped', 'Delivered'];
  if (!allowed.includes(nextStatus)) {
    res.status(400).json({ error: 'Invalid status transition.' });
    return;
  }
  order.status = nextStatus;
  order.updatedAt = new Date().toISOString();
  saveStore(store);
  const sbToken = String(req.headers['x-supabase-access-token'] || '').trim();
  const artisanUserIdsForOrder = [
    ...(order.artisanIds || []).map((aid) => findUserIdByArtisanId(aid)),
    ...(order.studentCreatorIds || []).map((sid) => findUserIdByStudentId(sid)),
  ].filter((id): id is string => Boolean(id));
  const sbOrderRes = await upsertOrderInSupabase(order, artisanUserIdsForOrder, sbToken || undefined);
  res.json({ order, supabaseSynced: sbOrderRes.ok });
});

// ========================
// MULTILINGUAL VOICE DESCRIPTIONS (GROUNDED FACTS + PERSISTENT WAV CACHE)
// ========================
function invalidateVoiceCacheForItem(
  item: { voiceDescriptions?: Partial<Record<VoiceLanguage, VoiceDescriptionEntry>>; contentUpdatedAt?: string },
  specificLang?: VoiceLanguage
) {
  if (!item.voiceDescriptions) {
    item.contentUpdatedAt = new Date().toISOString();
    return;
  }
  const langs: VoiceLanguage[] = specificLang ? [specificLang] : ['en', 'or', 'hi'];
  for (const lang of langs) {
    const existing = item.voiceDescriptions[lang];
    if (existing?.audioUrl) {
      deleteUploadAssetIfSafe(existing.audioUrl);
    }
    delete item.voiceDescriptions[lang];
  }
  item.contentUpdatedAt = new Date().toISOString();
}

function invalidateVoiceCacheForArtisan(artisanId: string) {
  for (const p of store.products) {
    if (p.artisanId === artisanId) {
      invalidateVoiceCacheForItem(p);
    }
  }
  const art = store.artisans.find((a) => a.id === artisanId);
  if (art?.craftId) {
    const c = store.crafts.find((cr) => cr.id === art.craftId);
    if (c) invalidateVoiceCacheForItem(c);
  }
}

function resolveProductArtisanContext(product: Product): {
  artisanNameUsed: string;
  artisanSummary: string;
  isUnassigned: boolean;
} {
  if (product.creatorType === 'STUDENT') {
    const studentProfile = (store.studentProfiles || []).find(
      (s) => s.id === product.studentCreatorId
    );
    const creatorName = (studentProfile?.fullName || product.studentCreatorName || '').trim();
    const college = (studentProfile?.college || product.studentCollege || '').trim();
    if (creatorName) {
      const bio =
        studentProfile?.bio ||
        `Student creator crafting handmade pieces as part of the Rupantara Campus Collective.`;
      return {
        artisanNameUsed: college ? `${creatorName} (${college})` : creatorName,
        artisanSummary: `This handmade piece is created by student creator ${creatorName}${
          college ? ` from ${college}` : ''
        }. ${bio}`,
        isUnassigned: false,
      };
    }
  }

  const artisan = product.artisanId
    ? store.artisans.find((a) => a.id === product.artisanId)
    : undefined;
  if (artisan) {
    const cleanName = artisan.name.replace(/\s*\(Demo\)\s*/gi, '').trim();
    const studioText =
      artisan.studioName && artisan.studioName.toLowerCase() !== cleanName.toLowerCase()
        ? `${cleanName} of ${artisan.studioName}`
        : cleanName;
    const locationPart = [artisan.village, artisan.district].filter(Boolean).join(', ');
    const bioPart = (artisan.bio || artisan.story || '').trim();
    return {
      artisanNameUsed: studioText,
      artisanSummary: `This creation is crafted by ${studioText}${
        locationPart ? ` in ${locationPart}` : ''
      }. ${bioPart || `They specialize in ${artisan.craftSpecialty}.`}`,
      isUnassigned: false,
    };
  }

  return {
    artisanNameUsed: 'Unassigned',
    artisanSummary:
      'No individual artisan studio is currently assigned to this listing yet on RUPANTARA.',
    isUnassigned: true,
  };
}

function buildProductVoiceFacts(product: Product): {
  englishFactsScript: string;
  artisanNameUsed: string;
  contentVersionHashInput: string;
} {
  const craft = store.crafts.find((c) => c.id === product.craftId);
  const { artisanNameUsed, artisanSummary } = resolveProductArtisanContext(product);
  const regionText = [product.verifiedOriginLocation, product.district, 'Odisha']
    .filter((v): v is string => Boolean(v && v.trim()))
    .filter((v, idx, arr) => arr.findIndex((x) => x.toLowerCase() === v.toLowerCase()) === idx)
    .join(', ');

  const parts = [
    `Product Name: ${product.name}.`,
    `Craft Tradition: ${product.craftName}.`,
    `What It Is: ${product.description}`,
    `Materials Used: ${product.materials}.`,
    `Craftsmanship & Techniques: ${product.manufacturingDetails}${
      craft?.productionTechniques?.length
        ? ` Traditional techniques include ${craft.productionTechniques.slice(0, 2).join('; ')}.`
        : ''
    }`,
    `Cultural Significance & Heritage: ${product.culturalStory}${
      craft?.culturalSignificance ? ` ${craft.culturalSignificance}` : ''
    }`,
    `Region & Origin: ${regionText}.`,
    `Artisan Attribution: ${artisanSummary}`,
  ];

  const englishFactsScript = parts.join(' ').replace(/\s+/g, ' ').trim();
  return {
    englishFactsScript,
    artisanNameUsed,
    contentVersionHashInput: JSON.stringify({
      type: 'product',
      id: product.id,
      name: product.name,
      description: product.description,
      materials: product.materials,
      manufacturingDetails: product.manufacturingDetails,
      culturalStory: product.culturalStory,
      district: product.district,
      verifiedOriginLocation: product.verifiedOriginLocation || '',
      artisanId: product.artisanId || '',
      artisanNameUsed,
      artisanSummary,
      craftSummary: craft?.culturalSignificance || '',
    }),
  };
}

function buildCraftVoiceFacts(craft: CraftHeritage): {
  englishFactsScript: string;
  artisanNameUsed: string;
  contentVersionHashInput: string;
} {
  const linkedArtisans = store.artisans.filter((a) => a.craftId === craft.id);
  let artisanNameUsed = 'Unassigned';
  let artisanSummary =
    'No individual artisan studio is currently assigned to this craft directory entry yet on RUPANTARA.';

  if (linkedArtisans.length > 0) {
    const primary = linkedArtisans[0];
    const cleanNames = linkedArtisans.map((a) => a.name.replace(/\s*\(Demo\)\s*/gi, '').trim());
    artisanNameUsed = cleanNames.join(', ');
    const locationPart = [primary.village, primary.district].filter(Boolean).join(', ');
    artisanSummary = `On RUPANTARA, this craft is practiced by ${cleanNames.join(' and ')}${
      primary.studioName ? ` (${primary.studioName})` : ''
    }${locationPart ? ` from ${locationPart}` : ''}. ${primary.bio || primary.story || ''}`;
  }

  const parts = [
    `Craft Name: ${craft.name} (${craft.subtitle}).`,
    `What It Is: ${craft.summary}`,
    `Materials Used: ${craft.materialsUsed.join(', ') || craft.material}.`,
    `Traditional Techniques: ${craft.productionTechniques.slice(0, 3).join('; ')}.`,
    `Historical & Cultural Significance: ${craft.historicalBackground} ${craft.culturalSignificance}`,
    `Region & Community Context: ${craft.district}, Odisha. ${craft.communityContext}`,
    `Artisan Attribution: ${artisanSummary}`,
  ];

  const englishFactsScript = parts.join(' ').replace(/\s+/g, ' ').trim();
  return {
    englishFactsScript,
    artisanNameUsed,
    contentVersionHashInput: JSON.stringify({
      type: 'craft',
      id: craft.id,
      name: craft.name,
      subtitle: craft.subtitle,
      district: craft.district,
      summary: craft.summary,
      historicalBackground: craft.historicalBackground,
      culturalSignificance: craft.culturalSignificance,
      materialsUsed: craft.materialsUsed,
      productionTechniques: craft.productionTechniques,
      communityContext: craft.communityContext,
      artisanNameUsed,
      artisanSummary,
    }),
  };
}

function computeVoiceContentVersion(baseHashInput: string, language: VoiceLanguage, overrideScript?: string): string {
  return crypto
    .createHash('sha256')
    .update(`${baseHashInput}::lang=${language}::override=${(overrideScript || '').trim()}`)
    .digest('hex')
    .slice(0, 12);
}

app.post('/api/voice-description', async (req, res) => {
  try {
    const targetType = req.body?.targetType === 'craft' ? 'craft' : req.body?.targetType === 'product' ? 'product' : null;
    const targetId = String(req.body?.targetId || '').trim();
    const language: VoiceLanguage | null =
      req.body?.language === 'en' || req.body?.language === 'or' || req.body?.language === 'hi'
        ? req.body.language
        : null;
    const forceRegenerate = Boolean(req.body?.forceRegenerate);

    if (!targetType || !targetId || !language) {
      res.status(400).json({ error: 'targetType (product|craft), targetId, and language (en|or|hi) are required.' });
      return;
    }

    const item =
      targetType === 'product'
        ? store.products.find((p) => p.id === targetId)
        : store.crafts.find((c) => c.id === targetId);

    if (!item) {
      res.status(404).json({ error: `${targetType === 'product' ? 'Product' : 'Craft'} not found.` });
      return;
    }

    const facts =
      targetType === 'product'
        ? buildProductVoiceFacts(item as Product)
        : buildCraftVoiceFacts(item as CraftHeritage);

    const customOverride = item.voiceScriptOverrides?.[language]?.trim() || '';
    const contentVersion = computeVoiceContentVersion(
      facts.contentVersionHashInput,
      language,
      customOverride
    );

    const cachedEntry = item.voiceDescriptions?.[language];
    if (
      !forceRegenerate &&
      cachedEntry &&
      cachedEntry.contentVersion === contentVersion &&
      uploadAssetExists(cachedEntry.audioUrl)
    ) {
      res.json({
        ...cachedEntry,
        cached: true,
        targetType,
        targetId,
      });
      return;
    }

    // Generate authentic multilingual script & real Gemini TTS WAV audio (falls back cleanly to script + audioError if TTS key lacks permission)
    const generated = await generateCraftVoiceDescription({
      language,
      englishFactsScript: facts.englishFactsScript,
      customScriptOverride: customOverride || undefined,
      itemTitle: item.name,
    });

    if (!generated.wavBuffer) {
      res.json({
        language,
        script: generated.script,
        audioUrl: null,
        modelUsed: null,
        translationModelUsed: generated.translationModelUsed,
        contentVersion,
        artisanNameUsed: facts.artisanNameUsed,
        generatedAt: new Date().toISOString(),
        customScript: Boolean(customOverride),
        audioError: generated.audioError,
        cached: false,
        targetType,
        targetId,
      });
      return;
    }

    // Clean up old audio file for this language if replacing
    if (cachedEntry?.audioUrl) {
      deleteUploadAssetIfSafe(cachedEntry.audioUrl);
    }

    const audioUrl = persistVoiceAudioBuffer(
      generated.wavBuffer,
      `voice-${targetType}-${item.id}-${language}-${contentVersion}`
    );

    const entry: VoiceDescriptionEntry = {
      language,
      script: generated.script,
      audioUrl,
      modelUsed: generated.modelUsed || 'gemini-3.8-flash-lite-tts',
      translationModelUsed: generated.translationModelUsed,
      contentVersion,
      artisanNameUsed: facts.artisanNameUsed,
      generatedAt: new Date().toISOString(),
      customScript: Boolean(customOverride),
    };

    if (!item.voiceDescriptions) {
      item.voiceDescriptions = {};
    }
    item.voiceDescriptions[language] = entry;
    saveStore(store);

    res.json({
      ...entry,
      cached: false,
      targetType,
      targetId,
    });
  } catch (error) {
    const err = formatGeminiAudioError(
      error,
      'Could not generate voice description audio right now. Please try again.'
    );
    res.status(err.status).json({ error: err.message, code: err.code, details: err.upstreamReason });
  }
});

// ========================
// ADMIN CONTROL PANEL ROUTES
// ========================
app.get('/api/admin/overview', requireAuth, requireRole('ADMIN'), (_req, res) => {
  const buyers = store.users
    .filter((u) => u.role === 'BUYER')
    .map((u) => ({
      ...sanitizeUser(u),
      isDemo: typeof u.isDemo === 'boolean' ? u.isDemo : DEMO_USER_IDS.has(u.id),
      accountStatus: u.accountStatus || 'ACTIVE',
    }))
    .sort((a, b) => Number(Boolean(a.isDemo)) - Number(Boolean(b.isDemo)) || b.createdAt.localeCompare(a.createdAt));

  const studentUsers = store.users
    .filter((u) => u.role === 'STUDENT')
    .map((u) => ({
      ...sanitizeUser(u),
      isDemo: typeof u.isDemo === 'boolean' ? u.isDemo : DEMO_USER_IDS.has(u.id),
      accountStatus: u.accountStatus || 'ACTIVE',
    }));

  const enrichedArtisans = store.artisans
    .map((a) => {
      const linkedUser = store.users.find((u) => u.id === a.userId || u.artisanId === a.id);
      return {
        ...a,
        email: a.email || linkedUser?.email,
        phone: a.phone || linkedUser?.phone,
        isDemo: SEED_ARTISAN_IDS.has(a.id),
        accountStatus: linkedUser?.accountStatus || a.accountStatus || 'ACTIVE',
        createdAt: a.createdAt || linkedUser?.createdAt || '2026-10-01T08:00:00Z',
      };
    })
    .sort((a, b) => Number(Boolean(a.isDemo)) - Number(Boolean(b.isDemo)) || (b.createdAt || '').localeCompare(a.createdAt || ''));

  const enrichedStudentProfiles = (store.studentProfiles || [])
    .map((sp) => {
      const linkedUser = store.users.find((u) => u.id === sp.userId || u.studentCreatorId === sp.id);
      return {
        ...sp,
        email: sp.email || linkedUser?.email,
        phone: sp.phone || linkedUser?.phone,
        isDemo: typeof sp.isDemo === 'boolean' ? sp.isDemo : SEED_STUDENT_IDS.has(sp.id),
        accountStatus: linkedUser?.accountStatus || sp.accountStatus || 'ACTIVE',
      };
    })
    .sort((a, b) => Number(Boolean(a.isDemo)) - Number(Boolean(b.isDemo)) || (b.joinedAt || '').localeCompare(a.joinedAt || ''));

  const totalSales = store.orders
    .filter((o) => o.status !== 'Cancelled')
    .reduce((s, o) => s + o.totalAmount, 0);

  const viewsMap = store.analytics?.productViews || {};
  const categoryStatsMap = new Map<string, { category: string; products: number; views: number; orders: number }>();
  for (const p of store.products) {
    const entry = categoryStatsMap.get(p.category) || { category: p.category, products: 0, views: 0, orders: 0 };
    entry.products += 1;
    entry.views += viewsMap[p.id] || 0;
    categoryStatsMap.set(p.category, entry);
  }
  for (const ord of store.orders) {
    if (ord.status === 'Cancelled') continue;
    for (const item of ord.items) {
      const p = store.products.find((pr) => pr.id === item.productId);
      const cat = p?.category || 'Other';
      const entry = categoryStatsMap.get(cat) || { category: cat, products: 0, views: 0, orders: 0 };
      entry.orders += item.quantity;
      categoryStatsMap.set(cat, entry);
    }
  }

  res.json({
    stats: {
      totalBuyers: buyers.length,
      realBuyers: buyers.filter((b) => !b.isDemo).length,
      totalArtisans: enrichedArtisans.length,
      realArtisans: enrichedArtisans.filter((a) => !a.isDemo).length,
      totalStudents: enrichedStudentProfiles.length,
      realStudents: enrichedStudentProfiles.filter((s) => !s.isDemo).length,
      totalProducts: store.products.length,
      totalOrders: store.orders.length,
      totalSales,
      totalCustomizationRequests: (store.customizationRequests || []).length,
      totalPassports: store.passports.length,
      openSupportTickets: (store.supportTickets || []).filter((t) => t.status !== 'RESOLVED').length,
      pendingArtisans: enrichedArtisans.filter((a) => !a.verified).length,
      pendingProducts: store.products.filter((p) => p.approvalStatus === 'PENDING').length,
      pendingMotifs: (store.motifContributions || []).filter((m) => m.status === 'PENDING').length,
    },
    buyers,
    studentUsers,
    studentProfiles: enrichedStudentProfiles,
    artisans: enrichedArtisans,
    products: store.products,
    orders: store.orders,
    crafts: store.crafts,
    complaints: store.complaints,
    supportTickets: store.supportTickets || [],
    customizationRequests: store.customizationRequests || [],
    passports: store.passports,
    motifContributions: store.motifContributions || [],
    teamMembers: store.teamMembers || SEED_TEAM_MEMBERS,
    analytics: {
      productViews: viewsMap,
      searches: store.analytics?.searches || {},
      categoryStats: Array.from(categoryStatsMap.values()),
    },
  });
});

app.get('/api/admin/support-tickets', requireAuth, requireRole('ADMIN'), (_req, res) => {
  res.json({ tickets: store.supportTickets || [] });
});

app.patch('/api/admin/support-tickets/:id', requireAuth, requireRole('ADMIN'), (req, res) => {
  const ticket = (store.supportTickets || []).find((t) => t.id === req.params.id);
  if (!ticket) {
    res.status(404).json({ error: 'Support ticket not found.' });
    return;
  }
  if (['OPEN', 'IN_REVIEW', 'RESOLVED'].includes(req.body?.status)) {
    ticket.status = req.body.status;
  }
  if (typeof req.body?.adminResponse === 'string') {
    ticket.adminResponse = req.body.adminResponse.trim().slice(0, 1200);
  }
  ticket.updatedAt = new Date().toISOString();
  if (ticket.userId) {
    createNotification({
      recipientUserId: ticket.userId,
      recipientRole: ticket.userRole === 'ARTISAN' ? 'ARTISAN' : ticket.userRole === 'STUDENT' ? 'STUDENT' : 'BUYER',
      type: 'SUPPORT_TICKET',
      title: `Support Ticket ${ticket.ticketNumber} Updated (${ticket.status})`,
      message: ticket.adminResponse || `Your Help Centre ticket "${ticket.subject}" is now ${ticket.status}.`,
      relatedId: ticket.id,
      relatedUrl: '/help',
      relatedLabel: 'View Help Centre',
    });
  }
  saveStore(store);
  res.json({ ticket });
});

app.patch('/api/admin/motifs/:id', requireAuth, requireRole('ADMIN'), (req, res) => {
  const contribution = (store.motifContributions || []).find((m) => m.id === req.params.id);
  if (!contribution) {
    res.status(404).json({ error: 'Motif contribution not found.' });
    return;
  }
  const nextStatus = req.body?.status;
  if (!['APPROVED', 'REJECTED'].includes(nextStatus)) {
    res.status(400).json({ error: 'Status must be APPROVED or REJECTED.' });
    return;
  }
  contribution.status = nextStatus;
  if (nextStatus === 'APPROVED') {
    if (!Array.isArray(store.motifs)) store.motifs = [...SEED_MOTIFS];
    const motifId = `motif-${contribution.id}`;
    if (!store.motifs.some((m) => m.id === motifId)) {
      store.motifs.unshift({
        id: motifId,
        name: contribution.name,
        localName: contribution.localName,
        craftId: contribution.craftId,
        originDistrict: contribution.originDistrict,
        category: contribution.category || 'Mayurbhanj',
        meaning: contribution.meaning,
        culturalContext: contribution.culturalContext,
        respectfulUseNote: contribution.respectfulUseNote,
        svgKey: 'tribal-diamond',
        verifiedHistory: true,
        image: contribution.imageUrl || '/src/assets/images/craft_mayurbhanj_chhau_odisha_1795595987357.jpg',
        imageUrl: contribution.imageUrl || '/src/assets/images/craft_mayurbhanj_chhau_odisha_1795595987357.jpg',
        modernApplications: ['Contemporary Handloom & Accessories', 'Cultural Home Decor'],
      });
    }
  }
  saveStore(store);
  res.json({ contribution, motifs: store.motifs });
});

app.patch('/api/admin/team', requireAuth, requireRole('ADMIN'), (req, res) => {
  const incoming = Array.isArray(req.body?.teamMembers) ? req.body.teamMembers : null;
  if (!incoming || incoming.length === 0 || incoming.length > 12) {
    res.status(400).json({ error: 'Please provide between 1 and 12 team members.' });
    return;
  }
  store.teamMembers = incoming.map((m: Record<string, unknown>, idx: number) => ({
    id: String(m.id || `team-${idx + 1}`).slice(0, 40),
    name: String(m.name || 'Team Member').trim().slice(0, 100),
    role: String(m.role || 'Contributor').trim().slice(0, 120),
    bio: String(m.bio || '').trim().slice(0, 500),
  }));
  saveStore(store);
  res.json({ teamMembers: store.teamMembers });
});

app.delete('/api/admin/products/:id', requireAuth, requireRole('ADMIN'), async (req, res) => {
  const idx = store.products.findIndex((p) => p.id === req.params.id);
  if (idx === -1) {
    res.status(404).json({ error: 'Product not found.' });
    return;
  }
  const removedId = store.products[idx].id;
  store.products.splice(idx, 1);
  recordDeletedProductId(store, removedId);
  saveStore(store);
  const sbToken = String(req.headers['x-supabase-access-token'] || '').trim();
  const supabaseSynced = await deleteProductInSupabase(removedId, sbToken || undefined);
  res.json({ ok: true, persisted: true, supabaseSynced });
});

app.post('/api/admin/artisans', requireAuth, requireRole('ADMIN'), async (req, res) => {
  const name = String(req.body?.name || '').trim().slice(0, 120);
  const studioName = String(req.body?.studioName || '').trim().slice(0, 140);
  const email = String(req.body?.email || '').trim().toLowerCase().slice(0, 160);
  const password = String(req.body?.password || '');
  const district = String(req.body?.district || 'Mayurbhanj').trim().slice(0, 80);
  const village = String(req.body?.village || '').trim().slice(0, 80);
  const craftId = String(req.body?.craftId || 'sabai-grass').trim();
  const bio = String(req.body?.bio || '').trim().slice(0, 1200);
  const phone = String(req.body?.phone || '+91 94370 00000').trim().slice(0, 24);
  const adminFirebaseIdToken = String(req.headers['x-firebase-id-token'] || req.body?.adminFirebaseIdToken || '').trim();
  const adminSupabaseAccessToken = String(req.headers['x-supabase-access-token'] || '').trim();

  if (name.length < 2 || studioName.length < 2 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || password.length < 6) {
    res.status(400).json({ error: 'Name, studio name, valid email, and password (6+ chars) are required.' });
    return;
  }

  // Primary path when Supabase is configured: provision permanent artisan account in Supabase Auth + profiles
  // and ALSO persist salted-scrypt credentials in server-accounts.json so login survives restarts reliably
  if (isServerSupabaseConfigured()) {
    if (store.users.some((u) => u.email.toLowerCase() === email)) {
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }

    const craft = store.crafts.find((c) => c.id === craftId) || store.crafts[0];
    const experienceYears = Math.max(0, Math.min(100, Math.round(Number(req.body?.experienceYears || 8))));
    const verified = Boolean(req.body?.verified ?? true);
    const resolvedVillage = village || `${district} Craft Cluster`;
    const resolvedBio = bio || `Registered artisan studio specializing in ${craft.name} from ${district}, Odisha.`;
    const resolvedStory = bio || `Dedicated to preserving ${craft.name} and creating customizable contemporary designs.`;

    let resolvedUserId = `user-art-${crypto.randomUUID().slice(0, 8)}`;
    let resolvedArtisanId = `art-${crypto.randomUUID().slice(0, 8)}`;
    let supabasePersisted = false;
    let emailConfirmed = true;

    try {
      const sbResult = await provisionArtisanInSupabase({
        name,
        studioName,
        email,
        password,
        district,
        village: resolvedVillage,
        craftId: craft.id,
        craftSpecialty: craft.name,
        experienceYears,
        bio: resolvedBio,
        story: resolvedStory,
        phone,
        image: craft.image,
        verified,
        adminAccessToken: adminSupabaseAccessToken || undefined,
      });
      if (sbResult.alreadyExists) {
        res.status(409).json({ error: sbResult.error || 'An account with this email already exists.' });
        return;
      }
      if (sbResult.ok && sbResult.userId && sbResult.artisanId) {
        resolvedUserId = sbResult.userId;
        resolvedArtisanId = sbResult.artisanId;
        supabasePersisted = Boolean(sbResult.profilePersisted);
        emailConfirmed = Boolean(sbResult.emailConfirmed);
      }
    } catch {
      // Fall back to persistent server salted-scrypt credentials so artisan creation succeeds reliably
    }

    const nowIso = new Date().toISOString();
    const { hash, salt } = hashPassword(password);
    const newUser: StoredUser = {
      id: resolvedUserId,
      fullName: name,
      email,
      phone,
      district,
      role: 'ARTISAN',
      artisanId: resolvedArtisanId,
      authProvider: supabasePersisted ? 'password' : 'credentials',
      isDemo: false,
      accountStatus: 'ACTIVE',
      createdAt: nowIso,
      passwordHash: hash,
      passwordSalt: salt,
    };
    const newArtisan: ArtisanProfile = {
      id: resolvedArtisanId,
      userId: resolvedUserId,
      name,
      studioName,
      craftId: craft.id,
      craftSpecialty: craft.name,
      district,
      village: resolvedVillage,
      experienceYears,
      bio: resolvedBio,
      story: resolvedStory,
      image: craft.image,
      verified,
      isDemo: false,
      email,
      phone,
      accountStatus: 'ACTIVE',
      createdAt: nowIso,
      availabilityStatus: 'Available',
      typicalTurnaroundDays: 10,
    };
    store.users = [
      newUser,
      ...store.users.filter((u) => u.id !== resolvedUserId && u.email.toLowerCase() !== email),
    ];
    store.artisans = [newArtisan, ...store.artisans.filter((a) => a.id !== resolvedArtisanId)];
    invalidateVoiceCacheForItem(craft);
    saveStore(store);

    res.status(201).json({
      artisan: newArtisan,
      user: sanitizeUser(newUser),
      firebaseUid: resolvedUserId,
      supabaseUserId: resolvedUserId,
      firestorePersisted: supabasePersisted,
      supabasePersisted,
      emailConfirmed,
    });
    return;
  }

  if (!firebaseWebApiKey) {
    res.status(503).json({ error: 'Authentication provider is not configured on the server.' });
    return;
  }

  // Create the permanent artisan credentials directly in Firebase Authentication on the server
  // (using Identity Toolkit REST accounts:signUp so the admin's active browser session is NEVER signed out)
  let firebaseUid = '';
  let newArtisanIdToken = '';
  try {
    const signUpRes = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=${encodeURIComponent(firebaseWebApiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password, returnSecureToken: true }),
      }
    );
    const signUpData = (await signUpRes.json()) as {
      localId?: string;
      idToken?: string;
      error?: { message?: string };
    };
    if (!signUpRes.ok || !signUpData.localId) {
      const errCode = String(signUpData.error?.message || '');
      if (errCode.includes('EMAIL_EXISTS')) {
        res.status(409).json({
          error: 'An account with this email already exists in Firebase Authentication.',
        });
        return;
      }
      if (errCode.includes('OPERATION_NOT_ALLOWED') || errCode.includes('PASSWORD_LOGIN_DISABLED')) {
        res.status(503).json({
          error: `Email/Password sign-in is disabled in Firebase Console for project ${firebaseProjectId}. Please enable Email/Password under Authentication → Sign-in method before creating artisan accounts.`,
        });
        return;
      }
      if (errCode.includes('WEAK_PASSWORD')) {
        res.status(400).json({ error: 'Password must be at least 6 characters long.' });
        return;
      }
      if (errCode.includes('INVALID_EMAIL')) {
        res.status(400).json({ error: 'Please enter a valid email address.' });
        return;
      }
      res.status(502).json({
        error: `Could not register artisan in Firebase Authentication (${errCode || signUpRes.status}).`,
      });
      return;
    }
    firebaseUid = signUpData.localId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
    newArtisanIdToken = signUpData.idToken || '';

    // Set permanent displayName on the newly created Firebase Auth user
    if (newArtisanIdToken) {
      await fetch(
        `https://identitytoolkit.googleapis.com/v1/accounts:update?key=${encodeURIComponent(firebaseWebApiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            idToken: newArtisanIdToken,
            displayName: name,
            returnSecureToken: false,
          }),
        }
      ).catch(() => undefined);
    }
  } catch {
    res.status(502).json({ error: 'Unable to contact Firebase Authentication while creating artisan account.' });
    return;
  }

  const craft = store.crafts.find((c) => c.id === craftId) || store.crafts[0];
  const artisanId = `art-${firebaseUid.slice(0, 12)}`;
  const experienceYears = Math.max(0, Math.min(100, Math.round(Number(req.body?.experienceYears || 8))));
  const verified = Boolean(req.body?.verified ?? true);
  const resolvedVillage = village || `${district} Craft Cluster`;
  const resolvedBio = bio || `Registered artisan studio specializing in ${craft.name} from ${district}, Odisha.`;
  const nowIso = new Date().toISOString();

  // Persist permanent users/{firebaseUid} and artisans/{artisanId} documents to Cloud Firestore using Admin's Firebase ID token
  let firestorePersisted = false;
  if (adminFirebaseIdToken) {
    const userDocFields: Record<string, unknown> = {
      uid: firebaseUid,
      fullName: name,
      email,
      role: 'ARTISAN',
      district,
      artisanId,
      studioName,
      craftId: craft.id,
      village: resolvedVillage,
      accountStatus: 'ACTIVE',
      authProvider: 'password',
    };
    if (phone) userDocFields.phone = phone;

    const artisanDocFields: Record<string, unknown> = {
      artisanId,
      uid: firebaseUid,
      name,
      studioName,
      craftId: craft.id,
      craftSpecialty: craft.name,
      district,
      village: resolvedVillage,
      experienceYears,
      bio: resolvedBio,
      verified,
      isDemo: false,
      accountStatus: 'ACTIVE',
      availabilityStatus: 'Available',
      typicalTurnaroundDays: 10,
    };
    if (craft.image && craft.image.length <= 500) {
      artisanDocFields.image = craft.image;
    }

    firestorePersisted = await commitFirestoreCreateWithServerTime(
      [
        { collection: 'users', docId: firebaseUid, fields: userDocFields },
        { collection: 'artisans', docId: artisanId, fields: artisanDocFields },
      ],
      adminFirebaseIdToken
    );
  }

  const { hash, salt } = hashPassword(crypto.randomBytes(24).toString('hex'));
  const newUser: StoredUser = {
    id: firebaseUid,
    fullName: name,
    email,
    phone,
    district,
    role: 'ARTISAN',
    artisanId,
    authProvider: 'password',
    isDemo: false,
    accountStatus: 'ACTIVE',
    createdAt: nowIso,
    passwordHash: hash,
    passwordSalt: salt,
  };

  const newArtisan: ArtisanProfile = {
    id: artisanId,
    userId: firebaseUid,
    name,
    studioName,
    craftId: craft.id,
    craftSpecialty: craft.name,
    district,
    village: resolvedVillage,
    experienceYears,
    bio: resolvedBio,
    story: bio || `Dedicated to preserving ${craft.name} and creating customizable contemporary designs.`,
    image: craft.image,
    verified,
    isDemo: false,
    email,
    phone,
    accountStatus: 'ACTIVE',
    createdAt: nowIso,
    availabilityStatus: 'Available',
    typicalTurnaroundDays: 10,
  };

  store.users = [newUser, ...store.users.filter((u) => u.id !== firebaseUid && u.email !== email)];
  store.artisans = [newArtisan, ...store.artisans.filter((a) => a.id !== artisanId)];
  invalidateVoiceCacheForItem(craft);
  saveStore(store);

  res.status(201).json({
    artisan: newArtisan,
    user: sanitizeUser(newUser),
    firebaseUid,
    firestorePersisted,
  });
});

app.post('/api/admin/artisans/:id/credentials', requireAuth, requireRole('ADMIN'), async (req, res) => {
  const artisanId = String(req.params.id || '').trim();
  const artisan = store.artisans.find((a) => a.id === artisanId);
  if (!artisan) {
    res.status(404).json({ error: 'Artisan studio not found.' });
    return;
  }

  const email = String(req.body?.email || '').trim().toLowerCase().slice(0, 160);
  const password = String(req.body?.password || '');
  const adminFirebaseIdToken = String(
    req.headers['x-firebase-id-token'] || req.body?.adminFirebaseIdToken || ''
  ).trim();
  const adminSupabaseAccessToken = String(req.headers['x-supabase-access-token'] || '').trim();

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || password.length < 6) {
    res.status(400).json({ error: 'Valid email address and password (6+ chars) are required.' });
    return;
  }

  if (isServerSupabaseConfigured()) {
    let sbUserId = artisan.userId || `user-${artisan.id}`;
    let supabasePersisted = false;

    try {
      const sbResult = await provisionArtisanInSupabase({
        name: artisan.name || artisan.studioName,
        studioName: artisan.studioName,
        email,
        password,
        district: artisan.district || 'Mayurbhanj',
        village: artisan.village || `${artisan.district || 'Mayurbhanj'} Craft Cluster`,
        craftId: artisan.craftId,
        craftSpecialty: artisan.craftSpecialty,
        experienceYears: artisan.experienceYears || 8,
        bio: artisan.bio || '',
        story: artisan.story || artisan.bio || '',
        phone: artisan.phone || '+91 94370 00000',
        image: artisan.image,
        verified: artisan.verified,
        existingArtisanId: artisan.id,
        allowUpdateExisting: true,
        adminAccessToken: adminSupabaseAccessToken || undefined,
      });
      if (sbResult.ok && sbResult.userId) {
        sbUserId = sbResult.userId;
        supabasePersisted = Boolean(sbResult.profilePersisted);
      }
    } catch {
      // Fall back to persistent server salted-scrypt credentials so artisan login always works
    }

    const { hash, salt } = hashPassword(password);
    const previousUid = artisan.userId;
    artisan.userId = sbUserId;
    artisan.email = email;
    artisan.isDemo = false;

    const linkedUser: StoredUser = {
      id: sbUserId,
      fullName: artisan.name || artisan.studioName,
      email,
      phone: artisan.phone || '+91 94370 00000',
      district: artisan.district || 'Mayurbhanj',
      role: 'ARTISAN',
      artisanId: artisan.id,
      authProvider: 'credentials',
      isDemo: false,
      accountStatus: artisan.accountStatus || 'ACTIVE',
      createdAt: artisan.createdAt || new Date().toISOString(),
      passwordHash: hash,
      passwordSalt: salt,
    };
    store.users = [
      linkedUser,
      ...store.users.filter(
        (u) =>
          u.id !== sbUserId &&
          u.id !== previousUid &&
          u.email.toLowerCase() !== email &&
          u.artisanId !== artisan.id
      ),
    ];
    saveStore(store);

    res.status(200).json({
      artisan,
      user: sanitizeUser(linkedUser),
      firebaseUid: sbUserId,
      supabaseUserId: sbUserId,
      firestorePersisted: supabasePersisted,
      supabasePersisted,
    });
    return;
  }

  if (!firebaseWebApiKey) {
    res.status(503).json({ error: 'Authentication provider is not configured on the server.' });
    return;
  }

  let firebaseUid = '';
  let artisanIdToken = '';
  try {
    const signUpRes = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=${encodeURIComponent(firebaseWebApiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password, returnSecureToken: true }),
      }
    );
    const signUpData = (await signUpRes.json()) as {
      localId?: string;
      idToken?: string;
      error?: { message?: string };
    };
    if (!signUpRes.ok || !signUpData.localId) {
      const errCode = String(signUpData.error?.message || '');
      if (errCode.includes('EMAIL_EXISTS')) {
        res.status(409).json({
          error: 'An account with this email already exists in Firebase Authentication. Use a different email or reset its password from Sign In.',
        });
        return;
      }
      if (errCode.includes('OPERATION_NOT_ALLOWED') || errCode.includes('PASSWORD_LOGIN_DISABLED')) {
        res.status(503).json({
          error: `Email/Password sign-in is disabled in Firebase Console for project ${firebaseProjectId}. Please enable Email/Password under Authentication → Sign-in method first.`,
        });
        return;
      }
      if (errCode.includes('WEAK_PASSWORD')) {
        res.status(400).json({ error: 'Password must be at least 6 characters long.' });
        return;
      }
      res.status(502).json({
        error: `Could not register credentials in Firebase Authentication (${errCode || signUpRes.status}).`,
      });
      return;
    }

    firebaseUid = signUpData.localId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
    artisanIdToken = signUpData.idToken || '';

    if (artisanIdToken) {
      await fetch(
        `https://identitytoolkit.googleapis.com/v1/accounts:update?key=${encodeURIComponent(firebaseWebApiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            idToken: artisanIdToken,
            displayName: artisan.name || artisan.studioName,
            returnSecureToken: false,
          }),
        }
      ).catch(() => undefined);
    }
  } catch {
    res.status(502).json({ error: 'Unable to contact Firebase Authentication right now.' });
    return;
  }

  let firestorePersisted = false;
  if (adminFirebaseIdToken) {
    const userDocFields: Record<string, unknown> = {
      uid: firebaseUid,
      fullName: (artisan.name || artisan.studioName).slice(0, 120),
      email,
      role: 'ARTISAN',
      district: (artisan.district || 'Mayurbhanj').slice(0, 80),
      artisanId: artisan.id,
      studioName: artisan.studioName.slice(0, 140),
      craftId: artisan.craftId,
      village: (artisan.village || `${artisan.district} Craft Cluster`).slice(0, 80),
      accountStatus: artisan.accountStatus || 'ACTIVE',
      authProvider: 'password',
    };
    if (artisan.phone) userDocFields.phone = artisan.phone.slice(0, 24);
    firestorePersisted = await commitFirestoreRelinkArtisanCredentials(
      firebaseUid,
      userDocFields,
      artisan.id,
      adminFirebaseIdToken
    );
  }

  const { hash, salt } = hashPassword(crypto.randomBytes(24).toString('hex'));
  const previousUid = artisan.userId;
  artisan.userId = firebaseUid;
  artisan.email = email;
  artisan.isDemo = false;

  const linkedUser: StoredUser = {
    id: firebaseUid,
    fullName: artisan.name || artisan.studioName,
    email,
    phone: artisan.phone || '+91 94370 00000',
    district: artisan.district || 'Mayurbhanj',
    role: 'ARTISAN',
    artisanId: artisan.id,
    authProvider: 'password',
    isDemo: false,
    accountStatus: artisan.accountStatus || 'ACTIVE',
    createdAt: artisan.createdAt || new Date().toISOString(),
    passwordHash: hash,
    passwordSalt: salt,
  };

  store.users = [
    linkedUser,
    ...store.users.filter((u) => u.id !== firebaseUid && u.id !== previousUid && u.email !== email),
  ];
  saveStore(store);

  res.status(200).json({
    artisan,
    user: sanitizeUser(linkedUser),
    firebaseUid,
    firestorePersisted,
  });
});

app.patch('/api/admin/artisans/:id/verify', requireAuth, requireRole('ADMIN'), (req, res) => {
  const artisan = store.artisans.find((a) => a.id === req.params.id);
  if (!artisan) {
    res.status(404).json({ error: 'Artisan not found.' });
    return;
  }
  artisan.verified = Boolean(req.body?.verified);
  saveStore(store);
  res.json({ artisan });
});

app.patch('/api/admin/artisans/:id', requireAuth, requireRole('ADMIN'), (req, res) => {
  const artisan = store.artisans.find((a) => a.id === req.params.id);
  if (!artisan) {
    res.status(404).json({ error: 'Artisan not found.' });
    return;
  }
  if (typeof req.body?.name === 'string' && req.body.name.trim().length >= 2) {
    artisan.name = req.body.name.trim().slice(0, 120);
  }
  if (typeof req.body?.studioName === 'string' && req.body.studioName.trim().length >= 2) {
    artisan.studioName = req.body.studioName.trim().slice(0, 140);
  }
  if (typeof req.body?.district === 'string' && req.body.district.trim()) {
    artisan.district = req.body.district.trim().slice(0, 80);
  }
  if (typeof req.body?.village === 'string' && req.body.village.trim()) {
    artisan.village = req.body.village.trim().slice(0, 80);
  }
  if (typeof req.body?.bio === 'string') {
    artisan.bio = req.body.bio.trim().slice(0, 1500);
  }
  if (typeof req.body?.craftId === 'string') {
    const matchedCraft = store.crafts.find((c) => c.id === req.body.craftId);
    if (matchedCraft) {
      artisan.craftId = matchedCraft.id;
      artisan.craftSpecialty = matchedCraft.name;
    }
  }
  if (typeof req.body?.verified === 'boolean') {
    artisan.verified = req.body.verified;
  }
  if (req.body?.accountStatus === 'ACTIVE' || req.body?.accountStatus === 'SUSPENDED') {
    artisan.accountStatus = req.body.accountStatus as AccountStatus;
  }

  // Synchronize linked user account & assigned product names
  const linkedUser = store.users.find((u) => u.id === artisan.userId || u.artisanId === artisan.id);
  if (linkedUser) {
    linkedUser.fullName = artisan.name;
    linkedUser.district = artisan.district;
    if (artisan.accountStatus) {
      linkedUser.accountStatus = artisan.accountStatus;
    }
  }
  for (const prod of store.products) {
    if (prod.artisanId === artisan.id) {
      prod.artisanName = artisan.studioName;
    }
  }
  invalidateVoiceCacheForArtisan(artisan.id);
  saveStore(store);
  res.json({ artisan });
});

app.patch('/api/admin/users/:id/status', requireAuth, requireRole('ADMIN'), (req: AuthedRequest, res) => {
  const targetUser = store.users.find((u) => u.id === req.params.id);
  if (!targetUser) {
    res.status(404).json({ error: 'User account not found.' });
    return;
  }
  if (targetUser.id === req.authUser?.id) {
    res.status(400).json({ error: 'You cannot suspend your own active admin account.' });
    return;
  }
  const nextStatus = req.body?.accountStatus;
  if (nextStatus !== 'ACTIVE' && nextStatus !== 'SUSPENDED') {
    res.status(400).json({ error: 'accountStatus must be ACTIVE or SUSPENDED.' });
    return;
  }
  targetUser.accountStatus = nextStatus;

  if (targetUser.role === 'ARTISAN') {
    const art = store.artisans.find((a) => a.userId === targetUser.id || a.id === targetUser.artisanId);
    if (art) art.accountStatus = nextStatus;
  }
  if (targetUser.role === 'STUDENT') {
    const stu = (store.studentProfiles || []).find(
      (s) => s.userId === targetUser.id || s.id === targetUser.studentCreatorId
    );
    if (stu) stu.accountStatus = nextStatus;
  }

  saveStore(store);
  res.json({ user: sanitizeUser(targetUser) });
});

app.post('/api/admin/sync-firestore-accounts', requireAuth, requireRole('ADMIN'), (req, res) => {
  const incomingArtisans = Array.isArray(req.body?.artisans) ? req.body.artisans.slice(0, 100) : [];
  const incomingUsers = Array.isArray(req.body?.users) ? req.body.users.slice(0, 200) : [];
  const incomingStudents = Array.isArray(req.body?.studentProfiles) ? req.body.studentProfiles.slice(0, 100) : [];
  let addedArtisans = 0;
  let addedUsers = 0;
  let addedStudents = 0;

  for (const raw of incomingArtisans) {
    if (!raw || typeof raw !== 'object') continue;
    const artisanId = String(raw.artisanId || '').trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 80);
    const studioName = String(raw.studioName || '').trim().slice(0, 140);
    if (!artisanId || studioName.length < 2) continue;
    if (SEED_ARTISAN_IDS.has(artisanId)) continue;

    const district = String(raw.district || 'Mayurbhanj').trim().slice(0, 80);
    const craftIdRaw = typeof raw.craftId === 'string' ? raw.craftId.trim() : '';
    const craftSpecialty = String(raw.craftSpecialty || 'Sabai Grass Craft').trim().slice(0, 100);
    const craftMatch =
      store.crafts.find((c) => c.id === craftIdRaw) ||
      store.crafts.find((c) => c.name.toLowerCase() === craftSpecialty.toLowerCase()) ||
      store.crafts[0];
    const uid = String(raw.uid || `user-${artisanId}`).trim().slice(0, 128);
    const createdAt = typeof raw.createdAt === 'string' ? raw.createdAt : new Date().toISOString();
    const existingArt = store.artisans.find((a) => a.id === artisanId || a.userId === uid);
    if (existingArt) continue;

    store.artisans.unshift({
      id: artisanId,
      userId: uid,
      name: String(raw.name || studioName).slice(0, 120),
      studioName,
      craftId: craftMatch.id,
      craftSpecialty: craftMatch.name,
      district,
      village: String(raw.village || district).slice(0, 80),
      experienceYears: Number(raw.experienceYears || 5),
      bio: String(raw.bio || `Synced artisan studio specializing in ${craftMatch.name}.`).slice(0, 1500),
      story: String(raw.bio || `Dedicated to preserving ${craftMatch.name}.`).slice(0, 1500),
      image: typeof raw.image === 'string' && raw.image ? raw.image : craftMatch.image,
      verified: Boolean(raw.verified ?? true),
      isDemo: false,
      accountStatus: raw.accountStatus === 'SUSPENDED' ? 'SUSPENDED' : 'ACTIVE',
      createdAt,
      availabilityStatus: 'Available',
      typicalTurnaroundDays: 10,
    });
    addedArtisans += 1;
  }

  for (const raw of incomingStudents) {
    if (!raw || typeof raw !== 'object') continue;
    const studentId = String(raw.studentId || '').trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 80);
    const fullName = String(raw.fullName || '').trim().slice(0, 120);
    if (!studentId || fullName.length < 2) continue;
    if (!Array.isArray(store.studentProfiles)) store.studentProfiles = [];
    if (store.studentProfiles.some((s) => s.id === studentId)) continue;
    const uid = String(raw.uid || `user-${studentId}`).trim().slice(0, 128);
    store.studentProfiles.unshift({
      id: studentId,
      userId: uid,
      fullName,
      college: String(raw.college || 'Mayurbhanj College').slice(0, 140),
      department: String(raw.department || 'Campus Creative Collective').slice(0, 120),
      yearOfStudy: String(raw.yearOfStudy || '2nd Year').slice(0, 40),
      district: String(raw.district || 'Mayurbhanj').slice(0, 80),
      craftFocus: String(raw.craftFocus || 'Handmade Campus Craft').slice(0, 140),
      bio: String(raw.bio || `Student creator from ${String(raw.college || 'Mayurbhanj')}.`).slice(0, 800),
      story: String(raw.story || '').slice(0, 1200),
      avatar: '/src/assets/images/campus_student_collective_crafts_1795658426760.jpg',
      joinedAt: typeof raw.createdAt === 'string' ? raw.createdAt : new Date().toISOString(),
      accountStatus: raw.accountStatus === 'SUSPENDED' ? 'SUSPENDED' : 'ACTIVE',
      isDemo: false,
    });
    addedStudents += 1;
  }

  for (const raw of incomingUsers) {
    if (!raw || typeof raw !== 'object') continue;
    const email = String(raw.email || '').trim().toLowerCase().slice(0, 160);
    const fullName = String(raw.fullName || '').trim().slice(0, 120);
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || fullName.length < 1) continue;

    const uid = String(raw.uid || `fb-${crypto.randomUUID().slice(0, 8)}`).replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
    const rawRole = String(raw.role || 'BUYER').toUpperCase();
    const role: UserRole =
      rawRole === 'ADMIN' || rawRole === 'ARTISAN' || rawRole === 'STUDENT' || rawRole === 'BUYER'
        ? (rawRole as UserRole)
        : 'BUYER';
    const existingUser = store.users.find((u) => u.id === uid || u.email === email);
    if (existingUser) {
      if (!existingUser.isDemo && existingUser.role !== role) {
        existingUser.role = role;
      }
      if (typeof raw.artisanId === 'string' && raw.artisanId && !existingUser.artisanId) {
        existingUser.artisanId = raw.artisanId;
      }
      if (typeof raw.studentCreatorId === 'string' && raw.studentCreatorId && !existingUser.studentCreatorId) {
        existingUser.studentCreatorId = raw.studentCreatorId;
      }
      continue;
    }

    const { hash, salt } = hashPassword(crypto.randomBytes(24).toString('hex'));
    const artisanId = typeof raw.artisanId === 'string' ? raw.artisanId : undefined;
    const studentCreatorId = typeof raw.studentCreatorId === 'string' ? raw.studentCreatorId : undefined;
    store.users.push({
      id: uid,
      fullName,
      email,
      phone: typeof raw.phone === 'string' ? raw.phone.slice(0, 24) : '',
      district: typeof raw.district === 'string' ? raw.district.slice(0, 80) : 'Mayurbhanj, Odisha',
      role,
      artisanId,
      studentCreatorId,
      authProvider: raw.authProvider === 'google' ? 'google' : 'password',
      isDemo: false,
      accountStatus: raw.accountStatus === 'SUSPENDED' ? 'SUSPENDED' : 'ACTIVE',
      createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : new Date().toISOString(),
      passwordHash: hash,
      passwordSalt: salt,
    });
    addedUsers += 1;

    // Also link email onto matching synced artisan profile
    if (artisanId) {
      const matchedArt = store.artisans.find((a) => a.id === artisanId || a.userId === uid);
      if (matchedArt && !matchedArt.email) {
        matchedArt.email = email;
      }
    }
  }

  if (addedArtisans > 0 || addedUsers > 0 || addedStudents > 0) {
    saveStore(store);
  }
  res.json({ ok: true, addedArtisans, addedUsers, addedStudents });
});

app.patch('/api/admin/products/:id/details', requireAuth, requireRole('ADMIN'), (req, res) => {
  const prod = store.products.find((p) => p.id === req.params.id);
  if (!prod) {
    res.status(404).json({ error: 'Product not found.' });
    return;
  }

  if (typeof req.body?.description === 'string' && req.body.description.trim().length >= 4) {
    prod.description = req.body.description.trim().slice(0, 2500);
  }
  if (typeof req.body?.materials === 'string' && req.body.materials.trim()) {
    prod.materials = req.body.materials.trim().slice(0, 300);
  }
  if (typeof req.body?.manufacturingDetails === 'string' && req.body.manufacturingDetails.trim()) {
    prod.manufacturingDetails = req.body.manufacturingDetails.trim().slice(0, 400);
  }
  if (typeof req.body?.culturalStory === 'string' && req.body.culturalStory.trim()) {
    prod.culturalStory = req.body.culturalStory.trim().slice(0, 1200);
  }
  if (typeof req.body?.artisanId === 'string') {
    const nextArtisanId = req.body.artisanId.trim();
    if (!nextArtisanId || nextArtisanId === 'UNASSIGNED') {
      prod.artisanId = '';
      prod.artisanName = 'Artisan assignment pending';
    } else {
      const matchedArtisan = store.artisans.find((a) => a.id === nextArtisanId);
      if (!matchedArtisan) {
        res.status(400).json({ error: 'Selected artisan studio does not exist.' });
        return;
      }
      prod.artisanId = matchedArtisan.id;
      prod.artisanName = matchedArtisan.studioName;
    }
  }
  if (req.body?.voiceScriptOverrides && typeof req.body.voiceScriptOverrides === 'object') {
    const nextOverrides: Partial<Record<VoiceLanguage, string>> = { ...(prod.voiceScriptOverrides || {}) };
    for (const lang of ['en', 'or', 'hi'] as VoiceLanguage[]) {
      if (typeof req.body.voiceScriptOverrides[lang] === 'string') {
        const cleaned = req.body.voiceScriptOverrides[lang].trim().slice(0, 2000);
        if (cleaned) {
          nextOverrides[lang] = cleaned;
        } else {
          delete nextOverrides[lang];
        }
      }
    }
    prod.voiceScriptOverrides = nextOverrides;
  }

  // Always clear stale cached audio so updated descriptions/artisan/scripts take effect immediately
  invalidateVoiceCacheForItem(prod);
  saveStore(store);
  res.json({ product: prod });
});

app.patch('/api/admin/crafts/:id/details', requireAuth, requireRole('ADMIN'), (req, res) => {
  const craft = store.crafts.find((c) => c.id === req.params.id);
  if (!craft) {
    res.status(404).json({ error: 'Craft not found.' });
    return;
  }

  if (typeof req.body?.summary === 'string' && req.body.summary.trim().length >= 6) {
    craft.summary = req.body.summary.trim().slice(0, 2000);
  }
  if (typeof req.body?.historicalBackground === 'string' && req.body.historicalBackground.trim()) {
    craft.historicalBackground = req.body.historicalBackground.trim().slice(0, 2500);
  }
  if (typeof req.body?.culturalSignificance === 'string' && req.body.culturalSignificance.trim()) {
    craft.culturalSignificance = req.body.culturalSignificance.trim().slice(0, 2500);
  }
  if (typeof req.body?.communityContext === 'string' && req.body.communityContext.trim()) {
    craft.communityContext = req.body.communityContext.trim().slice(0, 1200);
  }
  if (Array.isArray(req.body?.materialsUsed)) {
    const cleaned = req.body.materialsUsed
      .map((m: unknown) => String(m || '').trim().slice(0, 120))
      .filter(Boolean)
      .slice(0, 12);
    if (cleaned.length > 0) craft.materialsUsed = cleaned;
  }
  if (Array.isArray(req.body?.productionTechniques)) {
    const cleaned = req.body.productionTechniques
      .map((t: unknown) => String(t || '').trim().slice(0, 240))
      .filter(Boolean)
      .slice(0, 12);
    if (cleaned.length > 0) craft.productionTechniques = cleaned;
  }
  if (req.body?.voiceScriptOverrides && typeof req.body.voiceScriptOverrides === 'object') {
    const nextOverrides: Partial<Record<VoiceLanguage, string>> = { ...(craft.voiceScriptOverrides || {}) };
    for (const lang of ['en', 'or', 'hi'] as VoiceLanguage[]) {
      if (typeof req.body.voiceScriptOverrides[lang] === 'string') {
        const cleaned = req.body.voiceScriptOverrides[lang].trim().slice(0, 2000);
        if (cleaned) {
          nextOverrides[lang] = cleaned;
        } else {
          delete nextOverrides[lang];
        }
      }
    }
    craft.voiceScriptOverrides = nextOverrides;
  }

  invalidateVoiceCacheForItem(craft);
  saveStore(store);
  res.json({ craft });
});

app.post('/api/admin/voice-description/refresh', requireAuth, requireRole('ADMIN'), async (req, res) => {
  try {
    const targetType = req.body?.targetType === 'craft' ? 'craft' : req.body?.targetType === 'product' ? 'product' : null;
    const targetId = String(req.body?.targetId || '').trim();
    const language: VoiceLanguage | 'all' =
      req.body?.language === 'en' || req.body?.language === 'or' || req.body?.language === 'hi'
        ? req.body.language
        : 'all';

    if (!targetType || !targetId) {
      res.status(400).json({ error: 'targetType and targetId are required.' });
      return;
    }

    const item =
      targetType === 'product'
        ? store.products.find((p) => p.id === targetId)
        : store.crafts.find((c) => c.id === targetId);

    if (!item) {
      res.status(404).json({ error: 'Item not found.' });
      return;
    }

    if (language === 'all') {
      invalidateVoiceCacheForItem(item);
      saveStore(store);
      res.json({ ok: true, clearedLanguages: ['en', 'or', 'hi'] });
      return;
    }

    invalidateVoiceCacheForItem(item, language);
    const facts =
      targetType === 'product'
        ? buildProductVoiceFacts(item as Product)
        : buildCraftVoiceFacts(item as CraftHeritage);
    const customOverride = item.voiceScriptOverrides?.[language]?.trim() || '';
    const contentVersion = computeVoiceContentVersion(
      facts.contentVersionHashInput,
      language,
      customOverride
    );

    const generated = await generateCraftVoiceDescription({
      language,
      englishFactsScript: facts.englishFactsScript,
      customScriptOverride: customOverride || undefined,
      itemTitle: item.name,
    });

    if (!generated.wavBuffer) {
      saveStore(store);
      res.json({
        ok: true,
        entry: {
          language,
          script: generated.script,
          audioUrl: '',
          modelUsed: generated.modelUsed || 'device-voice-fallback',
          translationModelUsed: generated.translationModelUsed,
          contentVersion,
          artisanNameUsed: facts.artisanNameUsed,
          generatedAt: new Date().toISOString(),
          customScript: Boolean(customOverride),
        },
        audioError: generated.audioError,
      });
      return;
    }

    const audioUrl = persistVoiceAudioBuffer(
      generated.wavBuffer,
      `voice-${targetType}-${item.id}-${language}-${contentVersion}`
    );

    const entry: VoiceDescriptionEntry = {
      language,
      script: generated.script,
      audioUrl,
      modelUsed: generated.modelUsed || 'gemini-3.8-flash-lite-tts',
      translationModelUsed: generated.translationModelUsed,
      contentVersion,
      artisanNameUsed: facts.artisanNameUsed,
      generatedAt: new Date().toISOString(),
      customScript: Boolean(customOverride),
    };

    if (!item.voiceDescriptions) item.voiceDescriptions = {};
    item.voiceDescriptions[language] = entry;
    saveStore(store);

    res.json({ ok: true, entry });
  } catch (error) {
    const err = formatGeminiAudioError(error, 'Unable to regenerate voice audio.');
    res.status(err.status).json({ error: err.message, code: err.code });
  }
});

app.patch('/api/admin/products/:id', requireAuth, requireRole('ADMIN'), (req, res) => {
  const prod = store.products.find((p) => p.id === req.params.id);
  if (!prod) {
    res.status(404).json({ error: 'Product not found.' });
    return;
  }
  if (req.body?.approvalStatus && ['PENDING', 'APPROVED', 'REJECTED'].includes(req.body.approvalStatus)) {
    prod.approvalStatus = req.body.approvalStatus;
  }
  if (typeof req.body?.featured === 'boolean') {
    prod.featured = req.body.featured;
  }
  saveStore(store);
  res.json({ product: prod });
});

// Legacy single-image endpoint kept strictly ADDITIVE so existing saved images are NEVER overwritten
app.patch('/api/admin/products/:id/image', requireAuth, requireRole('ADMIN'), (req, res) => {
  const prod = store.products.find((p) => p.id === req.params.id);
  if (!prod) {
    res.status(404).json({ error: 'Product not found.' });
    return;
  }
  normalizeProductGallery(prod);

  const rawImage = typeof req.body?.imageDataUrl === 'string' ? req.body.imageDataUrl.trim() : '';
  const hasImageUpload = rawImage.length > 0;
  const hasAltUpdate = typeof req.body?.imageAlt === 'string';
  const setAsPrimary = req.body?.setAsPrimary === true;

  if (!hasImageUpload && !hasAltUpdate) {
    res.status(400).json({ error: 'Please upload a valid JPG, JPEG, PNG, or WEBP image or update alt text.' });
    return;
  }

  if (hasImageUpload) {
    if ((prod.imageGallery?.length || 0) >= MAX_GALLERY_IMAGES) {
      res.status(400).json({ error: `A product can store up to ${MAX_GALLERY_IMAGES} images.` });
      return;
    }
    const check = validateAndPersistAdminImage(rawImage, 'admin-prod');
    if (!check.url) {
      res.status(400).json({ error: check.error || 'Failed to store uploaded image. Existing images remain intact.' });
      return;
    }
    const trimmedAlt = hasAltUpdate ? req.body.imageAlt.trim().slice(0, 200) || undefined : undefined;
    const newEntry: MediaImageItem = {
      id: `img-${crypto.randomUUID().slice(0, 10)}`,
      url: check.url,
      alt: trimmedAlt,
      isPrimary: setAsPrimary || (prod.imageGallery?.length || 0) === 0,
      addedAt: new Date().toISOString(),
    };
    const existing = prod.imageGallery || [];
    prod.imageGallery = newEntry.isPrimary
      ? [newEntry, ...existing.map((g) => ({ ...g, isPrimary: false }))]
      : [...existing, newEntry];
    normalizeProductGallery(prod);
  } else if (hasAltUpdate) {
    const trimmedAlt = req.body.imageAlt.trim().slice(0, 200) || undefined;
    prod.imageAlt = trimmedAlt;
    if (prod.imageGallery && prod.imageGallery[0]) {
      prod.imageGallery[0].alt = trimmedAlt;
    }
  }

  saveStore(store);
  res.json({ product: prod });
});

// ADDITIVE Multi-Image Gallery API for Products
app.post('/api/admin/products/:id/images', requireAuth, requireRole('ADMIN'), (req, res) => {
  const prod = store.products.find((p) => p.id === req.params.id);
  if (!prod) {
    res.status(404).json({ error: 'Product not found.' });
    return;
  }
  normalizeProductGallery(prod);

  const incomingList: Array<{ imageDataUrl: unknown; alt?: unknown }> = Array.isArray(req.body?.images)
    ? req.body.images
    : req.body?.imageDataUrl
      ? [{ imageDataUrl: req.body.imageDataUrl, alt: req.body.imageAlt ?? req.body.alt }]
      : [];

  if (incomingList.length === 0) {
    res.status(400).json({ error: 'Please select at least one JPG, JPEG, PNG, or WEBP image to add.' });
    return;
  }
  if (incomingList.length > 10) {
    res.status(400).json({ error: 'You can upload up to 10 images per batch.' });
    return;
  }
  const existing = prod.imageGallery || [];
  if (existing.length + incomingList.length > MAX_GALLERY_IMAGES) {
    res.status(400).json({
      error: `This product can hold up to ${MAX_GALLERY_IMAGES} images total (${existing.length} currently saved).`,
    });
    return;
  }

  const setFirstAsPrimary = req.body?.setAsPrimary === true || req.body?.setFirstAsPrimary === true;
  const addedEntries: MediaImageItem[] = [];
  const nowIso = new Date().toISOString();

  for (const item of incomingList) {
    const check = validateAndPersistAdminImage(item?.imageDataUrl, 'admin-prod');
    if (!check.url) {
      // Roll back only files written during this failed batch; NEVER touch previously saved images
      for (const created of addedEntries) {
        deleteUploadAssetIfSafe(created.url);
      }
      res.status(400).json({
        error: check.error || 'One of the uploaded files is invalid. All existing images were preserved.',
      });
      return;
    }
    const altStr = typeof item?.alt === 'string' ? item.alt.trim().slice(0, 200) || undefined : undefined;
    addedEntries.push({
      id: `img-${crypto.randomUUID().slice(0, 10)}`,
      url: check.url,
      alt: altStr,
      isPrimary: false,
      addedAt: nowIso,
    });
  }

  if ((existing.length === 0 || setFirstAsPrimary) && addedEntries.length > 0) {
    addedEntries[0].isPrimary = true;
    prod.imageGallery = [
      addedEntries[0],
      ...existing.map((g) => ({ ...g, isPrimary: false })),
      ...addedEntries.slice(1),
    ];
  } else {
    // Strictly ADDITIVE: keep existing saved primary image and gallery completely intact
    prod.imageGallery = [...existing, ...addedEntries];
  }

  normalizeProductGallery(prod);
  saveStore(store);
  res.status(201).json({ product: prod, addedImages: addedEntries });
});

app.patch('/api/admin/products/:id/images/primary', requireAuth, requireRole('ADMIN'), (req, res) => {
  const prod = store.products.find((p) => p.id === req.params.id);
  if (!prod) {
    res.status(404).json({ error: 'Product not found.' });
    return;
  }
  normalizeProductGallery(prod);
  const imageId = typeof req.body?.imageId === 'string' ? req.body.imageId.trim() : '';
  const url = typeof req.body?.url === 'string' ? req.body.url.trim() : '';
  const gallery = prod.imageGallery || [];
  const idx = gallery.findIndex((g) => (imageId && g.id === imageId) || (url && g.url === url));
  if (idx === -1) {
    res.status(404).json({ error: 'Selected image was not found in this product gallery.' });
    return;
  }

  const chosen = { ...gallery[idx], isPrimary: true };
  prod.imageGallery = [
    chosen,
    ...gallery.filter((_, i) => i !== idx).map((g) => ({ ...g, isPrimary: false })),
  ];
  prod.imageAlt = chosen.alt || prod.imageAlt;
  normalizeProductGallery(prod);
  saveStore(store);
  res.json({ product: prod });
});

app.patch('/api/admin/products/:id/images/meta', requireAuth, requireRole('ADMIN'), (req, res) => {
  const prod = store.products.find((p) => p.id === req.params.id);
  if (!prod) {
    res.status(404).json({ error: 'Product not found.' });
    return;
  }
  normalizeProductGallery(prod);
  const imageId = typeof req.body?.imageId === 'string' ? req.body.imageId.trim() : '';
  const alt = typeof req.body?.alt === 'string' ? req.body.alt.trim().slice(0, 200) : '';
  const gallery = prod.imageGallery || [];
  const target = imageId ? gallery.find((g) => g.id === imageId) : gallery[0];
  if (!target) {
    res.status(404).json({ error: 'Image not found in gallery.' });
    return;
  }
  target.alt = alt || undefined;
  if (target.isPrimary) {
    prod.imageAlt = target.alt;
  }
  normalizeProductGallery(prod);
  saveStore(store);
  res.json({ product: prod });
});

app.delete('/api/admin/products/:id/images/:imageId', requireAuth, requireRole('ADMIN'), (req, res) => {
  const prod = store.products.find((p) => p.id === req.params.id);
  if (!prod) {
    res.status(404).json({ error: 'Product not found.' });
    return;
  }
  const confirmed = req.query?.confirmed === 'true' || req.body?.confirmed === true;
  if (!confirmed) {
    res.status(400).json({ error: 'Explicit confirmation is required before removing an image.' });
    return;
  }
  normalizeProductGallery(prod);
  const gallery = prod.imageGallery || [];
  const idx = gallery.findIndex((g) => g.id === req.params.imageId);
  if (idx === -1) {
    res.status(404).json({ error: 'Image not found in this product gallery.' });
    return;
  }
  if (gallery.length <= 1) {
    res.status(400).json({
      error: 'At least one image must remain on a product. Upload another image before removing this one.',
    });
    return;
  }

  const [removed] = gallery.splice(idx, 1);
  if (removed.isPrimary && gallery.length > 0) {
    gallery[0].isPrimary = true;
    prod.imageAlt = gallery[0].alt || prod.imageAlt;
  }
  prod.imageGallery = gallery;
  prod.images = gallery.map((g) => g.url);
  normalizeProductGallery(prod);
  saveStore(store);

  if (removed.url && !isUploadImageReferencedAnywhere(store, removed.url)) {
    deleteUploadAssetIfSafe(removed.url);
  }
  res.json({ product: prod, removedImageId: removed.id });
});

// Legacy single-image craft endpoint kept strictly ADDITIVE so existing saved images are NEVER overwritten
app.patch('/api/admin/crafts/:id/image', requireAuth, requireRole('ADMIN'), (req, res) => {
  const craft = store.crafts.find((c) => c.id === req.params.id);
  if (!craft) {
    res.status(404).json({ error: 'Craft listing not found.' });
    return;
  }
  normalizeCraftGallery(craft);

  const rawImage = typeof req.body?.imageDataUrl === 'string' ? req.body.imageDataUrl.trim() : '';
  const hasImageUpload = rawImage.length > 0;
  const hasAltUpdate = typeof req.body?.imageAlt === 'string';
  const setAsPrimary = req.body?.setAsPrimary === true;

  if (!hasImageUpload && !hasAltUpdate) {
    res.status(400).json({ error: 'Please upload a valid JPG, JPEG, PNG, or WEBP image or update alt text.' });
    return;
  }

  if (hasImageUpload) {
    if ((craft.imageGallery?.length || 0) >= MAX_GALLERY_IMAGES) {
      res.status(400).json({ error: `A craft can store up to ${MAX_GALLERY_IMAGES} images.` });
      return;
    }
    const check = validateAndPersistAdminImage(rawImage, 'admin-craft');
    if (!check.url) {
      res.status(400).json({ error: check.error || 'Failed to store uploaded image. Existing images remain intact.' });
      return;
    }
    const trimmedAlt = hasAltUpdate ? req.body.imageAlt.trim().slice(0, 200) || undefined : undefined;
    const newEntry: MediaImageItem = {
      id: `img-${crypto.randomUUID().slice(0, 10)}`,
      url: check.url,
      alt: trimmedAlt,
      isPrimary: setAsPrimary || (craft.imageGallery?.length || 0) === 0,
      addedAt: new Date().toISOString(),
    };
    const existing = craft.imageGallery || [];
    craft.imageGallery = newEntry.isPrimary
      ? [newEntry, ...existing.map((g) => ({ ...g, isPrimary: false }))]
      : [...existing, newEntry];
    normalizeCraftGallery(craft);
  } else if (hasAltUpdate) {
    const trimmedAlt = req.body.imageAlt.trim().slice(0, 200) || undefined;
    craft.imageAlt = trimmedAlt;
    if (craft.imageGallery && craft.imageGallery[0]) {
      craft.imageGallery[0].alt = trimmedAlt;
    }
  }

  saveStore(store);
  res.json({ craft });
});

// ADDITIVE Multi-Image Gallery API for Crafts
app.post('/api/admin/crafts/:id/images', requireAuth, requireRole('ADMIN'), (req, res) => {
  const craft = store.crafts.find((c) => c.id === req.params.id);
  if (!craft) {
    res.status(404).json({ error: 'Craft listing not found.' });
    return;
  }
  normalizeCraftGallery(craft);

  const incomingList: Array<{ imageDataUrl: unknown; alt?: unknown }> = Array.isArray(req.body?.images)
    ? req.body.images
    : req.body?.imageDataUrl
      ? [{ imageDataUrl: req.body.imageDataUrl, alt: req.body.imageAlt ?? req.body.alt }]
      : [];

  if (incomingList.length === 0) {
    res.status(400).json({ error: 'Please select at least one JPG, JPEG, PNG, or WEBP image to add.' });
    return;
  }
  if (incomingList.length > 10) {
    res.status(400).json({ error: 'You can upload up to 10 images per batch.' });
    return;
  }
  const existing = craft.imageGallery || [];
  if (existing.length + incomingList.length > MAX_GALLERY_IMAGES) {
    res.status(400).json({
      error: `This craft can hold up to ${MAX_GALLERY_IMAGES} images total (${existing.length} currently saved).`,
    });
    return;
  }

  const setFirstAsPrimary = req.body?.setAsPrimary === true || req.body?.setFirstAsPrimary === true;
  const addedEntries: MediaImageItem[] = [];
  const nowIso = new Date().toISOString();

  for (const item of incomingList) {
    const check = validateAndPersistAdminImage(item?.imageDataUrl, 'admin-craft');
    if (!check.url) {
      for (const created of addedEntries) {
        deleteUploadAssetIfSafe(created.url);
      }
      res.status(400).json({
        error: check.error || 'One of the uploaded files is invalid. All existing images were preserved.',
      });
      return;
    }
    const altStr = typeof item?.alt === 'string' ? item.alt.trim().slice(0, 200) || undefined : undefined;
    addedEntries.push({
      id: `img-${crypto.randomUUID().slice(0, 10)}`,
      url: check.url,
      alt: altStr,
      isPrimary: false,
      addedAt: nowIso,
    });
  }

  if ((existing.length === 0 || setFirstAsPrimary) && addedEntries.length > 0) {
    addedEntries[0].isPrimary = true;
    craft.imageGallery = [
      addedEntries[0],
      ...existing.map((g) => ({ ...g, isPrimary: false })),
      ...addedEntries.slice(1),
    ];
  } else {
    craft.imageGallery = [...existing, ...addedEntries];
  }

  normalizeCraftGallery(craft);
  saveStore(store);
  res.status(201).json({ craft, addedImages: addedEntries });
});

app.patch('/api/admin/crafts/:id/images/primary', requireAuth, requireRole('ADMIN'), (req, res) => {
  const craft = store.crafts.find((c) => c.id === req.params.id);
  if (!craft) {
    res.status(404).json({ error: 'Craft listing not found.' });
    return;
  }
  normalizeCraftGallery(craft);
  const imageId = typeof req.body?.imageId === 'string' ? req.body.imageId.trim() : '';
  const url = typeof req.body?.url === 'string' ? req.body.url.trim() : '';
  const gallery = craft.imageGallery || [];
  const idx = gallery.findIndex((g) => (imageId && g.id === imageId) || (url && g.url === url));
  if (idx === -1) {
    res.status(404).json({ error: 'Selected image was not found in this craft gallery.' });
    return;
  }

  const chosen = { ...gallery[idx], isPrimary: true };
  craft.imageGallery = [
    chosen,
    ...gallery.filter((_, i) => i !== idx).map((g) => ({ ...g, isPrimary: false })),
  ];
  craft.imageAlt = chosen.alt || craft.imageAlt;
  normalizeCraftGallery(craft);
  saveStore(store);
  res.json({ craft });
});

app.patch('/api/admin/crafts/:id/images/meta', requireAuth, requireRole('ADMIN'), (req, res) => {
  const craft = store.crafts.find((c) => c.id === req.params.id);
  if (!craft) {
    res.status(404).json({ error: 'Craft listing not found.' });
    return;
  }
  normalizeCraftGallery(craft);
  const imageId = typeof req.body?.imageId === 'string' ? req.body.imageId.trim() : '';
  const alt = typeof req.body?.alt === 'string' ? req.body.alt.trim().slice(0, 200) : '';
  const gallery = craft.imageGallery || [];
  const target = imageId ? gallery.find((g) => g.id === imageId) : gallery[0];
  if (!target) {
    res.status(404).json({ error: 'Image not found in craft gallery.' });
    return;
  }
  target.alt = alt || undefined;
  if (target.isPrimary) {
    craft.imageAlt = target.alt;
  }
  normalizeCraftGallery(craft);
  saveStore(store);
  res.json({ craft });
});

app.delete('/api/admin/crafts/:id/images/:imageId', requireAuth, requireRole('ADMIN'), (req, res) => {
  const craft = store.crafts.find((c) => c.id === req.params.id);
  if (!craft) {
    res.status(404).json({ error: 'Craft listing not found.' });
    return;
  }
  const confirmed = req.query?.confirmed === 'true' || req.body?.confirmed === true;
  if (!confirmed) {
    res.status(400).json({ error: 'Explicit confirmation is required before removing an image.' });
    return;
  }
  normalizeCraftGallery(craft);
  const gallery = craft.imageGallery || [];
  const idx = gallery.findIndex((g) => g.id === req.params.imageId);
  if (idx === -1) {
    res.status(404).json({ error: 'Image not found in this craft gallery.' });
    return;
  }
  if (gallery.length <= 1) {
    res.status(400).json({
      error: 'At least one image must remain on a craft. Upload another image before removing this one.',
    });
    return;
  }

  const [removed] = gallery.splice(idx, 1);
  if (removed.isPrimary && gallery.length > 0) {
    gallery[0].isPrimary = true;
    craft.imageAlt = gallery[0].alt || craft.imageAlt;
  }
  craft.imageGallery = gallery;
  craft.images = gallery.map((g) => g.url);
  craft.image = gallery[0]?.url || '';
  normalizeCraftGallery(craft);
  saveStore(store);

  if (removed.url && !isUploadImageReferencedAnywhere(store, removed.url)) {
    deleteUploadAssetIfSafe(removed.url);
  }
  res.json({ craft, removedImageId: removed.id });
});

app.patch('/api/admin/orders/:id', requireAuth, requireRole('ADMIN'), (req, res) => {
  const order = store.orders.find((o) => o.id === req.params.id);
  if (!order) {
    res.status(404).json({ error: 'Order not found.' });
    return;
  }
  const allowed: OrderStatus[] = ['Placed', 'Accepted', 'Crafting', 'Shipped', 'Delivered', 'Cancelled'];
  if (allowed.includes(req.body?.status)) {
    order.status = req.body.status;
    order.updatedAt = new Date().toISOString();
    saveStore(store);
  }
  res.json({ order });
});

app.patch('/api/admin/complaints/:id', requireAuth, requireRole('ADMIN'), (req, res) => {
  const cmp = store.complaints.find((c) => c.id === req.params.id);
  if (!cmp) {
    res.status(404).json({ error: 'Complaint not found.' });
    return;
  }
  if (['OPEN', 'IN_REVIEW', 'RESOLVED'].includes(req.body?.status)) {
    cmp.status = req.body.status;
  }
  if (typeof req.body?.adminNote === 'string') {
    cmp.adminNote = req.body.adminNote.trim().slice(0, 500);
  }
  saveStore(store);
  res.json({ complaint: cmp });
});

app.post('/api/admin/crafts', requireAuth, requireRole('ADMIN'), (req, res) => {
  const name = String(req.body?.name || '').trim().slice(0, 120);
  const subtitle = String(req.body?.subtitle || '').trim().slice(0, 180);
  const district = String(req.body?.district || '').trim().slice(0, 100);
  const material = String(req.body?.material || '').trim().slice(0, 140);
  const summary = String(req.body?.summary || '').trim().slice(0, 600);
  const craftType = String(req.body?.craftType || 'Handloom Textile') as CraftHeritage['craftType'];
  const artCategory = String(req.body?.artCategory || 'Classical Folk') as CraftHeritage['artCategory'];

  if (name.length < 2 || district.length < 2 || summary.length < 10) {
    res.status(400).json({ error: 'Craft name, Odisha district, and a concise summary are required.' });
    return;
  }

  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 48);
  const id = store.crafts.some((c) => c.id === slug) ? `${slug}-${Date.now().toString().slice(-4)}` : slug;

  const newCraft: CraftHeritage = {
    id,
    name,
    subtitle: subtitle || `Documented craft heritage of ${district}, Odisha`,
    district,
    regionCoordinates: { x: 320, y: 210 },
    craftType,
    material: material || 'Natural Regional Craft Materials',
    artCategory,
    image: store.crafts[0]?.image || '/src/assets/images/artisan_odisha_studio_1795528728371.jpg',
    summary,
    historicalBackground: String(req.body?.historicalBackground || summary).slice(0, 1000),
    culturalSignificance: String(req.body?.culturalSignificance || summary).slice(0, 800),
    materialsUsed: material ? material.split(',').map((m) => m.trim()).filter(Boolean) : ['Natural Local Materials'],
    productionTechniques: ['Traditional handcrafting by regional Odisha artisans'],
    traditionalMotifs: ['Regional Heritage Geometry'],
    contemporaryApplication: String(
      req.body?.contemporaryApplication || 'Contemporary fashion, home decor, and lifestyle collaborations.'
    ).slice(0, 500),
    verifiedNote: 'Admin-added Odisha craft entry; cultural heritage details should reference documented sources.',
    communityContext: `Regional artisan cluster in ${district}, Odisha.`,
    passportId: `kp-${id}`,
  };

  normalizeCraftGallery(newCraft);
  store.crafts.push(newCraft);
  saveStore(store);
  const sbToken = String(req.headers['x-supabase-access-token'] || '').trim();
  void upsertCraftInSupabase(newCraft, sbToken || undefined);
  res.status(201).json({ craft: newCraft, crafts: store.crafts });
});

app.get('/api/admin/ai-config', requireAuth, requireRole('ADMIN'), (_req, res) => {
  res.json(getAiCapabilities());
});

app.patch('/api/admin/ai-config', requireAuth, requireRole('ADMIN'), (req, res) => {
  try {
    const preferredTextProvider =
      req.body?.preferredTextProvider === 'cloudflare' || req.body?.preferredTextProvider === 'openrouter'
        ? req.body.preferredTextProvider
        : undefined;
    const openRouterModel =
      typeof req.body?.openRouterModel === 'string' ? req.body.openRouterModel.trim() : undefined;

    const updated = setRuntimeAiTextConfig({ preferredTextProvider, openRouterModel });
    res.json(updated);
  } catch (error) {
    const err = formatAiServiceError(error, 'Could not update AI configuration.');
    res.status(err.status).json({ error: err.message, code: err.code });
  }
});

// ================================================================
// FREE-TIER SERVER-SIDE AI ROUTES
// Preferred: Cloudflare Workers AI (Chat, Vision, FLUX Schnell)
// Optional text alternative: OpenRouter Free Models (`:free` only)
// ================================================================
app.post('/api/ai/artisan-assist', async (req, res) => {
  try {
    const mode = String(req.body?.mode || 'description');
    const input = String(req.body?.input || '').trim().slice(0, 1500);
    const craftName = String(req.body?.craftName || 'Saura Tribal Painting').trim().slice(0, 120);
    const targetLanguage = String(req.body?.targetLanguage || 'All (English, Hindi, Odia)').slice(0, 60);

    if (!input) {
      res.status(400).json({ error: 'Please enter product details or a customer message to assist with.' });
      return;
    }

    const promptByMode: Record<string, string> = {
      description: `Write a respectful, refined e-commerce product description (100-130 words) for an Odisha artisan listing rooted in ${craftName}. Avoid exaggeration or fake authenticity certificates. Artisan notes: "${input}"`,
      translate: `Translate and culturally polish the following artisan product text into natural English, Hindi (Devanagari), and Odia (Odia script). Focus: ${targetLanguage}. Text: "${input}"`,
      title: `Suggest 5 clear, luxury cultural commerce product titles and the best matching marketplace category (from: Sarees and Textiles, Clothing and Fashion, Bags and Accessories, Jewellery, Home Decor, Terracotta Products, Paintings and Artwork, Handmade Lifestyle Products) for this Odisha ${craftName} item: "${input}"`,
      caption: `Write 3 engaging, authentic social media captions highlighting Odisha heritage and artisan livelihood for this ${craftName} creation (no cringe hype): "${input}"`,
      enquiry: `Draft a warm, clear, professional artisan reply in English and Odia to this customer enquiry about ${craftName}: "${input}"`,
      pricing: `Provide transparent fair-trade pricing guidance in INR (₹) breaking down raw materials, artisan skill hours, packaging, and recommended retail range for this Odisha ${craftName} piece: "${input}"`,
    };

    const { text, modelUsed, providerUsed } = await generatePlainText({
      prompt: promptByMode[mode] || promptByMode.description,
      systemInstruction:
        'You are RUPANTARA Artisan Voice AI, a respectful cultural commerce assistant supporting traditional Odisha craftspeople. Be concise, practical, accurate about Odisha crafts (Saura, Terracotta, Pattachitra, Sambalpuri Ikat, Pipili, Dhokra, Sabai), and never invent fake GI certificates or false impact metrics.',
    });

    res.json({ output: text || 'No response generated.', modelUsed, providerUsed });
  } catch (error) {
    const err = formatAiServiceError(error, 'AI service temporarily unavailable.');
    res.status(err.status).json({ error: err.message, code: err.code });
  }
});

app.post('/api/ai/kala-morph', async (req, res) => {
  try {
    const craftName = String(req.body?.craftName || 'Saura Tribal Painting (Idital)').slice(0, 120);
    const productType = String(req.body?.productType || 'Saree').slice(0, 80);
    const colorCombination = String(req.body?.colorCombination || 'Terracotta & Ivory').slice(0, 100);
    const placement = String(req.body?.placement || 'Saree Pallu').slice(0, 100);
    const notes = String(req.body?.notes || '').slice(0, 500);
    const imageBase64 = typeof req.body?.imageBase64 === 'string' ? req.body.imageBase64 : '';
    const imageMime = typeof req.body?.imageMime === 'string' ? req.body.imageMime : 'image/jpeg';

    const textPrompt = `Design a respectful contemporary Wall-to-Wardrobe adaptation concept for RUPANTARA.
Traditional Odisha Craft: ${craftName}
Target Modern Product: ${productType}
Preferred Colour Palette: ${colorCombination}
Placement Focus: ${placement}
Additional User Notes: ${notes || 'Keep the silhouette modern and wearable for younger audiences while honoring Odisha craft grammar.'}

Return structured JSON with a curated concept title, cultural adaptation rationale, respectful boundaries (ensuring sacred ritual motifs are not misused), motif arrangement, colour harmony note, step-by-step artisan execution notes, estimated artisan crafting hours, and recommended styling pairing.`;

    const conversation = normalizeIncomingTurns([
      {
        role: 'user',
        text: textPrompt,
        imageBase64: imageBase64 || undefined,
        imageMime: imageBase64 ? imageMime : undefined,
      },
    ]);

    const { data: parsed } = await generateStructuredJson<Record<string, unknown>>({
      conversation,
      moduleVisionHint: 'Odisha craft design reference',
      systemInstruction:
        'You are KALA-MORPH, RUPANTARA’s cultural design intelligence assistant. Always ground designs in verified Odisha craft traditions and clearly note that AI-assisted concepts require human artisan handcrafting and cultural verification.',
      jsonSchema: {
        type: 'object',
        properties: {
          conceptTitle: { type: 'string' },
          culturalRationale: { type: 'string' },
          respectfulBoundaries: { type: 'string' },
          motifArrangement: { type: 'string' },
          colorHarmonyNote: { type: 'string' },
          artisanSteps: { type: 'array', items: { type: 'string' } },
          estimatedArtisanHours: { type: 'integer' },
          stylingSuggestion: { type: 'string' },
        },
        required: [
          'conceptTitle',
          'culturalRationale',
          'respectfulBoundaries',
          'motifArrangement',
          'colorHarmonyNote',
          'artisanSteps',
          'estimatedArtisanHours',
          'stylingSuggestion',
        ],
      },
    });

    res.json({ blueprint: parsed });
  } catch (error) {
    const err = formatAiServiceError(error, 'KALA-MORPH generation failed.');
    res.status(err.status).json({ error: err.message, code: err.code });
  }
});

app.post('/api/ai/motif-insight', async (req, res) => {
  try {
    const motifName = String(req.body?.motifName || '').slice(0, 120);
    const craftName = String(req.body?.craftName || '').slice(0, 120);
    const originDistrict = String(req.body?.originDistrict || 'Odisha').slice(0, 80);
    if (!motifName) {
      res.status(400).json({ error: 'Motif name is required.' });
      return;
    }

    const { text } = await generatePlainText({
      systemInstruction:
        'You are a careful Odisha cultural museum curator. Distinguish verified historical traditions from modern artistic interpretation.',
      prompt: `Provide a concise museum-curator note (120 words max) explaining the visual grammar, cultural heritage in ${originDistrict}, Odisha, and one respectful modern wardrobe/home application for the motif "${motifName}" from ${craftName}. Distinguish documented tradition from contemporary interpretation.`,
    });
    res.json({ insight: text || '' });
  } catch (error) {
    const err = formatAiServiceError(error, 'Unable to fetch motif insight.');
    res.status(err.status).json({ error: err.message, code: err.code });
  }
});

// ==================================================
// AI CAPABILITIES & FREE-TIER FLUX SCHNELL IMAGE GEN
// ==================================================
app.get('/api/ai/capabilities', (_req, res) => {
  res.json({
    ...getAiCapabilities(),
    ...getGeminiAudioCapabilities(),
  });
});

// REAL PHOTOREALISTIC IMAGE GENERATION & REFINEMENT VIA CLOUDFLARE FLUX
app.post('/api/ai/generate-image', async (req, res) => {
  const prompt = String(req.body?.prompt || '').trim().slice(0, 1400);
  const editInstruction = String(req.body?.editInstruction || '').trim().slice(0, 800);
  const previousPrompt = String(req.body?.previousPrompt || '').trim().slice(0, 1400);
  const previousImageDataUrl =
    typeof req.body?.previousImageDataUrl === 'string'
      ? readStoredImageAsDataUrl(req.body.previousImageDataUrl)
      : undefined;
  const modelOverride =
    typeof req.body?.modelOverride === 'string' ? req.body.modelOverride.trim() : undefined;
  const allowFallback = req.body?.allowFallback !== false;
  const skipLlmRewrite = Boolean(req.body?.skipLlmRewrite);
  const seed = req.body?.seed !== undefined ? Number(req.body.seed) : undefined;
  const steps = req.body?.steps !== undefined ? Number(req.body.steps) : undefined;
  const width = req.body?.width !== undefined ? Number(req.body.width) : undefined;
  const height = req.body?.height !== undefined ? Number(req.body.height) : undefined;

  if (!prompt && !editInstruction) {
    res.status(400).json({ error: 'A design prompt or follow-up refinement instruction is required.' });
    return;
  }

  const capabilities = getAiCapabilities();
  if (!capabilities.imageGenerationEnabled) {
    res.status(503).json({
      configured: false,
      error:
        'Cloudflare Workers AI image generation is not configured yet (no paid Gemini subscription needed).',
      setupInstructions: capabilities.imageSetupHint,
    });
    return;
  }

  const imagePreference = req.body?.imagePreference
    ? String(req.body.imagePreference).trim().slice(0, 60)
    : undefined;

  try {
    const result = await generateFluxSchnellImage({
      prompt: prompt || previousPrompt || editInstruction,
      editInstruction: editInstruction || undefined,
      previousPrompt: previousPrompt || prompt || undefined,
      previousImageDataUrl,
      imagePreference,
      modelOverride,
      allowFallback,
      skipLlmRewrite,
      seed,
      steps,
      width,
      height,
    });

    const persistedImageUrl = persistImageInput(result.imageDataUrl, 'ai-gen') || result.imageDataUrl;

    res.json({
      configured: true,
      provider: 'cloudflare',
      model: result.modelUsed,
      imageDataUrl: persistedImageUrl,
      effectivePrompt: result.effectivePrompt,
      seed: result.seed,
      usedReferenceImageEdit: result.usedReferenceImageEdit,
      supportsReferenceEdit: result.supportsReferenceEdit,
    });
  } catch (error) {
    const err = formatAiServiceError(error, 'Cloudflare FLUX image generation failed.');
    res.status(err.status).json({
      configured: err.code !== 'UNCONFIGURED',
      quotaExceeded: err.code === 'QUOTA_EXCEEDED' || err.code === 'RATE_LIMIT',
      error: err.message,
      code: err.code,
    });
  }
});

// ==================================================
// CONVERSATIONAL CUSTOMIZE STUDIO ENGINE (TEXT + LIVE FLUX SCHNELL IMAGE)
// ==================================================
app.post('/api/ai/customize-studio/chat', async (req, res) => {
  try {
    const productType = String(req.body?.productType || 'Saree').trim().slice(0, 60);
    const imagePreference = String(req.body?.imagePreference || 'Studio Product').trim().slice(0, 60);
    const forceGenerate = Boolean(req.body?.forceGenerate);
    const activeDesign = req.body?.activeDesign || null;
    const attachedProduct = req.body?.attachedProduct || null;
    const optionalOverrides = req.body?.optionalOverrides || null;
    const previousImageDataUrl =
      typeof req.body?.previousImageDataUrl === 'string' &&
      req.body.previousImageDataUrl.startsWith('data:image/')
        ? req.body.previousImageDataUrl
        : undefined;

    const contextLines: string[] = [
      `[SELECTED PRODUCT FOCUS]: ${productType}`,
      `[IMAGE PHOTOGRAPHY PREFERENCE]: ${imagePreference}`,
    ];
    if (attachedProduct?.name) {
      contextLines.push(
        `[ATTACHED MARKETPLACE PRODUCT TO CUSTOMIZE]: ${attachedProduct.name} (${attachedProduct.craftName || 'Odisha craft'}, base ₹${attachedProduct.price || ''})`
      );
    }
    if (activeDesign) {
      contextLines.push(
        `[ACTIVE DESIGN TO PRESERVE & REFINE — DO NOT RESTART FROM SCRATCH]: ${JSON.stringify({
          designTitle: activeDesign.designTitle,
          productType: activeDesign.productType,
          craftInspiration: activeDesign.craftInspiration,
          colorSummary: activeDesign.colorSummary,
          placementSummary: activeDesign.placementSummary,
          previousVisualPrompt: activeDesign.imageGenerationPrompt,
        })}`
      );
    }
    if (optionalOverrides && Object.keys(optionalOverrides).length > 0) {
      contextLines.push(`[OPTIONAL MANUAL FINE-TUNE PREFERENCES]: ${JSON.stringify(optionalOverrides)}`);
    }

    const conversation = normalizeIncomingTurns(req.body?.messages, contextLines.join('\n'));
    if (conversation.messages.length === 0) {
      res.status(400).json({ error: 'Please describe the Odisha-inspired product design you imagine.' });
      return;
    }

    const { data: parsed, modelUsed, providerUsed } = await generateStructuredJson<{
      reply: string;
      shouldGenerateImage: boolean;
      followUpSuggestions: string[];
      design: {
        designTitle: string;
        productType: string;
        craftInspiration: string;
        colorSummary: string;
        placementSummary: string;
        motifDetails: string;
        artStyle: string;
        colorCombination: string;
        placement: string;
        motifDensity: string;
        artisanBrief: string;
        culturalNote: string;
        imageGenerationPrompt: string;
      };
    }>({
      conversation,
      moduleVisionHint: 'user-uploaded craft or product design reference image for Customize Studio',
      systemInstruction: `You are RUPANTARA's Conversational Customize Studio Creative Partner. You help users turn natural-language imagination into realistic, bespoke Odisha-inspired fashion and lifestyle product photographs ready for artisan customization.

Core Creative Rules:
1. Support ALL Odisha craft inspirations and creative combinations: Saura / Soura painting, Mayurbhanj tribal art, Terracotta, Dhokra, Pipili applique, Sambalpuri Ikat, Bomkai, Pattachitra, Sabai grass weaving, Palm leaf engraving, Tussar silk, Stone Carving, Wooden Carving, and Mayurbhanj Chhau traditions.
2. Support ALL product types freely: Saree, Dupatta, Kurti, Tote Bag, Cushion Cover, Jewellery, Wall Art, Terracotta Wall Decor, and Lifestyle Product. Never ignore what the user asks for in free text and NEVER randomly add unrequested elements or props.
3. PHOTOREALISTIC COMMERCIAL PHOTOGRAPHY BY DEFAULT (CRITICAL):
   - Unless the user EXPLICITLY asks for a sketch, line drawing, cartoon, watercolour, or digital painting, write "imageGenerationPrompt" (85–125 words) as a REAL DSLR commercial product or luxury Indian fashion catalogue photograph!
   - Describe: exact product type, real physical fabric/material (woven silk, handloom cotton, fired matte terracotta clay, heavy canvas, brass), accurate garment/object proportions, seams, stitching, natural fabric folds & drape, exact user-requested colour palette, craft-inspired motifs rendered physically as woven threads, fine embroidery, zari, hand-block textile print, or carved surface relief (NEVER flat drawings or clip-art), exact motif placement, surface texture, natural studio lighting with realistic soft shadows, camera perspective, and clean neutral background.
   - End every photorealistic imageGenerationPrompt with: "realistic shadows, sharp material details, no illustration, no sketch, no cartoon, no digital painting."
   - Example style for an ivory saree: "A photorealistic luxury Indian fashion product photograph of a beautifully draped ivory silk saree, featuring carefully arranged terracotta-coloured geometric and traditional craft-inspired motifs along the pallu and border, delicate antique gold detailing, realistic silk texture, natural fabric folds, visible fine weaving, accurate garment proportions, elegant professional studio lighting, soft neutral background, high-end Indian fashion catalogue photography, sharp material details, realistic shadows, no illustration, no sketch, no cartoon, no digital painting."
   - If the user explicitly requests a fashion model wearing a garment (e.g., a modern kurti), describe a realistic full-body or three-quarter Indian fashion studio portrait with natural skin texture, authentic posture, accurate stitching, and natural studio lighting.
4. CONVERSATIONAL CONTINUITY IS CRITICAL: When [ACTIVE DESIGN TO PRESERVE & REFINE] is present, ALWAYS preserve the existing product, colours, craft inspirations, and motifs unless the user explicitly changes them. Apply follow-up refinements (e.g., "Make the fabric look more realistic", "Make the embroidery finer", "Change the border colour", "Keep the same design but change the background") incrementally and reconstruct the complete, self-contained photorealistic imageGenerationPrompt.
5. WHEN TO GENERATE AN IMAGE (shouldGenerateImage):
   - Set shouldGenerateImage = true whenever the user describes a design idea, uploads a reference image to design from, OR requests any visual change/refinement.
   - Only set shouldGenerateImage = false if the user is asking a purely informational question without asking to create or revise a visual design.
   - In "reply", explain the realistic material and design choices warmly and honestly — NEVER claim an existing image was pixel-edited in place unless reference editing is explicitly confirmed; frame follow-ups as refined visual variations.
6. CULTURAL RESPONSIBILITY: Never claim AI-generated visuals are authentic artisan-certified craftwork. Always frame them as AI visual concepts inspired by Odisha traditions awaiting review and handcrafting by a RUPANTARA artisan studio.
7. Map these optional studio metadata fields to the closest standard option so pricing & artisan briefs stay structured:
   - productType: one of "Saree", "Dupatta", "Kurti", "Tote Bag", "Cushion Cover", "Jewellery", "Wall Art", "Terracotta Wall Decor", "Lifestyle Product"
   - artStyle: one of "Saura Tribal Motifs", "Geometric Tribal Patterns", "Terracotta-Inspired Patterns", "Traditional Floral Patterns", "Pattachitra-Inspired Motifs"
   - colorCombination: one of "Terracotta & Ivory", "Maroon & Gold", "Black & Cream", "Earthy Brown & Beige", "Earthy Green & Ivory"
   - placement: one of "Saree Border", "Saree Pallu", "Full Fabric Pattern", "Sleeve Design", "Front Panel", "Bag Centre", "Cushion Border"
   - motifDensity: one of "Subtle", "Balanced", "Rich"`,
      jsonSchema: {
        type: 'object',
        properties: {
          reply: { type: 'string' },
          shouldGenerateImage: { type: 'boolean' },
          followUpSuggestions: { type: 'array', items: { type: 'string' } },
          design: {
            type: 'object',
            properties: {
              designTitle: { type: 'string' },
              productType: { type: 'string' },
              craftInspiration: { type: 'string' },
              colorSummary: { type: 'string' },
              placementSummary: { type: 'string' },
              motifDetails: { type: 'string' },
              artStyle: { type: 'string' },
              colorCombination: { type: 'string' },
              placement: { type: 'string' },
              motifDensity: { type: 'string' },
              artisanBrief: { type: 'string' },
              culturalNote: { type: 'string' },
              imageGenerationPrompt: { type: 'string' },
            },
            required: [
              'designTitle',
              'productType',
              'craftInspiration',
              'colorSummary',
              'placementSummary',
              'motifDetails',
              'artStyle',
              'colorCombination',
              'placement',
              'motifDensity',
              'artisanBrief',
              'culturalNote',
              'imageGenerationPrompt',
            ],
          },
        },
        required: ['reply', 'shouldGenerateImage', 'followUpSuggestions', 'design'],
      },
    });

    const willGenerate = Boolean(parsed.shouldGenerateImage || forceGenerate);
    let generatedImageUrl: string | null = null;
    let effectiveImagePrompt = parsed.design?.imageGenerationPrompt || '';
    let imageError: string | null = null;
    let imageModelUsed: string | null = null;
    let usedReferenceImageEdit = false;

    const lastUserMessage =
      [...conversation.messages].reverse().find((m) => m.role === 'user')?.content || '';

    if (willGenerate && effectiveImagePrompt) {
      try {
        const resolvedPrevDataUrl = readStoredImageAsDataUrl(previousImageDataUrl);
        const imgResult = await generateFluxSchnellImage({
          prompt: effectiveImagePrompt,
          editInstruction: activeDesign && resolvedPrevDataUrl ? lastUserMessage.slice(0, 400) : undefined,
          previousPrompt: activeDesign?.imageGenerationPrompt || undefined,
          previousImageDataUrl: activeDesign ? resolvedPrevDataUrl : undefined,
          imagePreference,
          allowFallback: true,
          skipLlmRewrite: true, // OpenRouter already crafted the full photorealistic prompt above
        });
        generatedImageUrl = persistImageInput(imgResult.imageDataUrl, 'studio-gen') || imgResult.imageDataUrl;
        effectiveImagePrompt = imgResult.effectivePrompt;
        imageModelUsed = imgResult.modelUsed;
        usedReferenceImageEdit = imgResult.usedReferenceImageEdit;
      } catch (err) {
        const formatted = formatAiServiceError(
          err,
          'Cloudflare Workers AI image generation could not render this revision right now. Please retry.'
        );
        imageError = formatted.message;
      }
    }

    res.json({
      reply: parsed.reply,
      followUpSuggestions: Array.isArray(parsed.followUpSuggestions)
        ? parsed.followUpSuggestions.slice(0, 4)
        : [],
      design: parsed.design,
      shouldGenerateImage: willGenerate,
      generatedImageUrl,
      effectiveImagePrompt,
      imageError,
      imageModelUsed,
      usedReferenceImageEdit,
      generatedFreshRevision: Boolean(activeDesign && generatedImageUrl && !usedReferenceImageEdit),
      providerUsed,
      modelUsed,
    });
  } catch (error) {
    const err = formatAiServiceError(error, 'Customize Studio AI assistant could not process your request.');
    res.status(err.status).json({ error: err.message, code: err.code });
  }
});

// ==================================================
// ALL 6 SPECIALIST CONVERSATIONAL AI LAB ENDPOINTS
// ==================================================

// 1. KALA-MORPH CONVERSATIONAL DESIGN STUDIO (OPENROUTER UNDERSTANDING + CLOUDFLARE FLUX ACTUAL IMAGE GENERATION)
app.post('/api/ai/kala-morph/chat', async (req, res) => {
  try {
    const currentDesign = req.body?.currentDesign || null;
    const previousImageDataUrl =
      typeof req.body?.previousImageDataUrl === 'string' &&
      req.body.previousImageDataUrl.startsWith('data:image/')
        ? req.body.previousImageDataUrl
        : undefined;
    const imagePreference = String(req.body?.imagePreference || 'Studio Product').trim().slice(0, 60);
    const autoGenerateImage = req.body?.autoGenerateImage !== false;

    const contextPrefix = currentDesign
      ? `[CURRENT ACTIVE DESIGN STATE TO ITERATE ON — PRESERVE UNCHANGED ATTRIBUTES]: ${JSON.stringify(currentDesign)}`
      : '[NEW DESIGN SESSION — create a fresh Odisha Wall-to-Wardrobe design blueprint and photorealistic image prompt based on the user prompt and any uploaded reference image.]';

    const conversation = normalizeIncomingTurns(req.body?.messages, contextPrefix);
    if (conversation.messages.length === 0) {
      res.status(400).json({ error: 'Please describe the Odisha-inspired product design you would like to create.' });
      return;
    }

    // Step 1: OpenRouter understands the user's request, refines design context, and prepares a photorealistic image prompt
    const { data: parsed, modelUsed, providerUsed } = await generateStructuredJson<{
      reply: string;
      shouldGenerateImage: boolean;
      followUpSuggestions: string[];
      design: {
        conceptTitle: string;
        craftTradition: string;
        productType: string;
        artStyle: string;
        colorCombination: string;
        placement: string;
        motifDensity: string;
        culturalRationale: string;
        respectfulBoundaries: string;
        motifArrangement: string;
        colorHarmonyNote: string;
        artisanSteps: string[];
        estimatedArtisanHours: number;
        stylingSuggestion: string;
        imageGenerationPrompt: string;
      };
    }>({
      conversation,
      moduleVisionHint: 'Mayurbhanj traditional craft or contemporary product design reference',
      systemInstruction: `You are KALA-MORPH, RUPANTARA's AI Design Creation Studio Director specializing in transforming Mayurbhanj, Odisha's living crafts (Sabai Grass Craft from Gohaldihi, Dhokra Metal Craft from Kuliana & Kudiakhunta, Terracotta & Clay Art, Stone Carving from Kesana & Khiching, Cane & Bamboo Craft, Sal Leaf Craft, Tribal Jewellery, Tassar Textiles, Wooden Crafts, Traditional Folk Art & Mayurbhanj Chhau from Baripada, Brass & Bell Metal, and Lacquered Toys) into contemporary sarees, dupattas, kurtis, tote bags, accessories, jewellery, and home decor.
- Maintain full conversation context across follow-up instructions (e.g., "Make the border wider", "Change the colour to deep red", "Add traditional Mayurbhanj motifs", "Make the fabric look more realistic", "Show me another variation"). Always preserve all unchanged details from [CURRENT ACTIVE DESIGN STATE] and merge only what the user asked to modify.
- If an uploaded image visual observation is provided, ground your adaptation in its observed shapes, colors, and motifs.
- Always enforce cultural respect boundaries: never commercialize strictly sacred ritual deities; distinguish contemporary adaptation from historic tradition.
- Set shouldGenerateImage = true whenever the user describes a design idea, asks to create/visualize a product, uploads a reference image, or requests any visual modification/variation. Only set shouldGenerateImage = false for purely informational questions that do not ask for a visual design.
- In "reply", describe your design direction warmly and honestly. Do NOT pretend the image has already succeeded if image generation runs separately afterward — speak about the design direction being prepared for photorealistic rendering.
- Map productType strictly to one of: "Saree", "Dupatta", "Kurti", "Tote Bag", "Cushion Cover", "Terracotta Wall Decor" (pick the closest studio match while keeping the exact requested item in conceptTitle, stylingSuggestion, and imageGenerationPrompt).
- Map artStyle strictly to one of: "Saura Tribal Motifs", "Geometric Tribal Patterns", "Terracotta-Inspired Patterns", "Traditional Floral Patterns", "Pattachitra-Inspired Motifs".
- Map colorCombination strictly to one of: "Terracotta & Ivory", "Maroon & Gold", "Black & Cream", "Earthy Brown & Beige", "Earthy Green & Ivory".
- Map placement strictly to one of: "Saree Border", "Saree Pallu", "Full Fabric Pattern", "Sleeve Design", "Front Panel", "Bag Centre", "Cushion Border".
- Map motifDensity strictly to one of: "Subtle", "Balanced", "Rich".
- PHOTOREALISTIC IMAGE PROMPT REQUIREMENT: Craft "imageGenerationPrompt" (85–125 words) as a realistic DSLR commercial product or luxury Indian fashion catalogue photograph — NOT a drawing, sketch, watercolour, cartoon, or digital illustration (unless the user explicitly requested an artistic illustration). Describe concrete physical reality: exact product type, real woven silk/handloom cotton/terracotta clay/canvas/brass material texture, natural fabric folds and drape, accurate garment proportions, visible stitching and fine embroidery or handloom weave, exact user-requested colours and Odisha motif placement, natural studio lighting, realistic shadows, and a clean neutral backdrop — ending with "sharp material details, realistic shadows, no illustration, no sketch, no cartoon, no watercolour, no digital painting."`,
      jsonSchema: {
        type: 'object',
        properties: {
          reply: { type: 'string' },
          shouldGenerateImage: { type: 'boolean' },
          followUpSuggestions: { type: 'array', items: { type: 'string' } },
          design: {
            type: 'object',
            properties: {
              conceptTitle: { type: 'string' },
              craftTradition: { type: 'string' },
              productType: { type: 'string' },
              artStyle: { type: 'string' },
              colorCombination: { type: 'string' },
              placement: { type: 'string' },
              motifDensity: { type: 'string' },
              culturalRationale: { type: 'string' },
              respectfulBoundaries: { type: 'string' },
              motifArrangement: { type: 'string' },
              colorHarmonyNote: { type: 'string' },
              artisanSteps: { type: 'array', items: { type: 'string' } },
              estimatedArtisanHours: { type: 'integer' },
              stylingSuggestion: { type: 'string' },
              imageGenerationPrompt: { type: 'string' },
            },
            required: [
              'conceptTitle',
              'craftTradition',
              'productType',
              'artStyle',
              'colorCombination',
              'placement',
              'motifDensity',
              'culturalRationale',
              'respectfulBoundaries',
              'motifArrangement',
              'colorHarmonyNote',
              'artisanSteps',
              'estimatedArtisanHours',
              'stylingSuggestion',
              'imageGenerationPrompt',
            ],
          },
        },
        required: ['reply', 'shouldGenerateImage', 'followUpSuggestions', 'design'],
      },
    });

    // Step 2: Actually generate the visual via Cloudflare Workers AI using the configured model
    const willGenerate = Boolean(autoGenerateImage && parsed.shouldGenerateImage !== false && parsed.design?.imageGenerationPrompt);
    let generatedImageUrl: string | null = null;
    let effectiveImagePrompt = parsed.design?.imageGenerationPrompt || '';
    let imageModelUsed: string | null = null;
    let usedReferenceImageEdit = false;
    let supportsReferenceEdit = false;
    let seed: number | undefined = undefined;
    let imageError: string | null = null;
    let imageErrorCode: string | null = null;

    const lastUserMessage =
      [...conversation.messages].reverse().find((m) => m.role === 'user')?.content || '';

    if (willGenerate) {
      try {
        const resolvedPrevDataUrl = readStoredImageAsDataUrl(previousImageDataUrl);
        const imgResult = await generateFluxSchnellImage({
          prompt: effectiveImagePrompt,
          editInstruction: currentDesign ? lastUserMessage.slice(0, 400) : undefined,
          previousPrompt:
            typeof currentDesign?.imageGenerationPrompt === 'string'
              ? currentDesign.imageGenerationPrompt
              : undefined,
          previousImageDataUrl: currentDesign ? resolvedPrevDataUrl : undefined,
          imagePreference,
          allowFallback: true,
          skipLlmRewrite: true, // OpenRouter already crafted the full photorealistic prompt above
        });
        generatedImageUrl = persistImageInput(imgResult.imageDataUrl, 'kalamorph') || imgResult.imageDataUrl;
        effectiveImagePrompt = imgResult.effectivePrompt;
        imageModelUsed = imgResult.modelUsed;
        usedReferenceImageEdit = imgResult.usedReferenceImageEdit;
        supportsReferenceEdit = imgResult.supportsReferenceEdit;
        seed = imgResult.seed;
      } catch (err) {
        const formatted = formatAiServiceError(
          err,
          'Cloudflare Workers AI image generation failed. OpenRouter completed your design brief, but no image was generated.'
        );
        imageError = formatted.message;
        imageErrorCode = formatted.code;
      }
    }

    res.json({
      reply: parsed.reply,
      followUpSuggestions: Array.isArray(parsed.followUpSuggestions)
        ? parsed.followUpSuggestions.slice(0, 4)
        : [],
      design: parsed.design,
      shouldGenerateImage: willGenerate,
      generatedImageUrl,
      effectiveImagePrompt,
      seed,
      imageModelUsed,
      usedReferenceImageEdit,
      supportsReferenceEdit,
      generatedFreshVariation: Boolean(currentDesign && generatedImageUrl && !usedReferenceImageEdit),
      imageError,
      imageErrorCode,
      providerUsed,
      modelUsed,
    });
  } catch (error) {
    const err = formatAiServiceError(error, 'KALA-MORPH conversation failed.');
    res.status(err.status).json({ error: err.message, code: err.code });
  }
});

// 2. KALA-PASSPORT CONVERSATIONAL CRAFT IDENTITY CREATOR
app.post('/api/ai/passport/chat', async (req, res) => {
  try {
    const currentPassport = req.body?.currentPassport || null;
    const contextPrefix = currentPassport
      ? `[ACTIVE DIGITAL PASSPORT RECORD UNDER DISCUSSION / EDITING]: ${JSON.stringify(currentPassport)}`
      : '[NO PASSPORT DRAFT YET — analyze the user description and/or uploaded craft photograph to draft an honest structured Digital Craft Passport.]';

    const conversation = normalizeIncomingTurns(req.body?.messages, contextPrefix);
    if (conversation.messages.length === 0) {
      res.status(400).json({ error: 'Please describe a craft, upload a photograph, or ask a question about a passport.' });
      return;
    }

    const { data: parsed, modelUsed, providerUsed } = await generateStructuredJson<Record<string, unknown>>({
      conversation,
      moduleVisionHint: 'traditional Odisha craft object for digital passport documentation',
      systemInstruction: `You are KALA-PASSPORT, RUPANTARA's Cultural Archivist and Digital Craft Identity Specialist.
- Help users build structured Digital Craft Passports from text descriptions or uploaded craft photographs, and answer follow-up questions about any passport record.
- STRICT HONESTY & ANTI-FABRICATION RULE: NEVER invent authenticity certificates, GI tags, specific village names, or artisan names that the user did not provide or that are not widely documented Odisha heritage facts.
- If origin, artisan name, or certification is unknown or only inferred visually from a photo, clearly mark it as "Unverified — Requires Artisan Confirmation" and list it inside needsVerification!
- Separate documented/user-provided facts in verifiedClaims from unconfirmed visual hypotheses in needsVerification.
- Use craftId from: "saura-painting", "terracotta-craft", "pattachitra", "sambalpuri-ikat", "pipili-applique", "dhokra-craft", "sabai-grass", "bomkai-weaving", "palm-leaf-stone", "tussar-silk", "stone-carving", "wooden-carving", "mayurbhanj-chhau" (closest match).`,
      jsonSchema: {
        type: 'object',
        properties: {
          reply: { type: 'string' },
          followUpSuggestions: { type: 'array', items: { type: 'string' } },
          passportDraft: {
            type: 'object',
            properties: {
              craftId: { type: 'string' },
              craftName: { type: 'string' },
              originDistrict: { type: 'string' },
              state: { type: 'string' },
              culturalHistory: { type: 'string' },
              materials: { type: 'array', items: { type: 'string' } },
              traditionalMethods: { type: 'array', items: { type: 'string' } },
              associatedMotifs: { type: 'array', items: { type: 'string' } },
              artisanStudioName: { type: 'string' },
              verifiedClaims: { type: 'array', items: { type: 'string' } },
              needsVerification: { type: 'array', items: { type: 'string' } },
            },
            required: [
              'craftId',
              'craftName',
              'originDistrict',
              'state',
              'culturalHistory',
              'materials',
              'traditionalMethods',
              'associatedMotifs',
              'artisanStudioName',
              'verifiedClaims',
              'needsVerification',
            ],
          },
        },
        required: ['reply', 'followUpSuggestions', 'passportDraft'],
      },
    });

    res.json({ ...parsed, providerUsed, modelUsed });
  } catch (error) {
    const err = formatAiServiceError(error, 'KALA-PASSPORT analysis failed.');
    res.status(err.status).json({ error: err.message, code: err.code });
  }
});

// 3. CRAFTLOOP CONVERSATIONAL SUSTAINABILITY & UPCYCLING ASSISTANT
app.post('/api/ai/craftloop/chat', async (req, res) => {
  try {
    const currentPlan = req.body?.currentPlan || null;
    const catalogSummary = {
      artisans: store.artisans.map((a) => ({
        id: a.id,
        studioName: a.studioName,
        craftSpecialty: a.craftSpecialty,
        district: a.district,
      })),
      products: store.products
        .filter((p) => p.approvalStatus === 'APPROVED')
        .map((p) => ({
          id: p.id,
          name: p.name,
          craftName: p.craftName,
          materials: p.materials,
          price: p.price,
        })),
    };

    const contextPrefix = `[RUPANTARA ARTISANS & PRODUCTS AVAILABLE FOR CONNECTION]: ${JSON.stringify(catalogSummary)}${
      currentPlan ? `\n[CURRENT ACTIVE UPCYCLING PLAN]: ${JSON.stringify(currentPlan)}` : ''
    }`;

    const conversation = normalizeIncomingTurns(req.body?.messages, contextPrefix);
    if (conversation.messages.length === 0) {
      res.status(400).json({ error: 'Please describe your leftover craft materials or upload a photograph.' });
      return;
    }

    const { data: parsed, modelUsed, providerUsed } = await generateStructuredJson<Record<string, unknown>>({
      conversation,
      moduleVisionHint: 'leftover craft materials or scrap textiles/clay for upcycling',
      systemInstruction: `You are CRAFTLOOP, RUPANTARA's AI Circular Sustainability & Upcycling Assistant rooted in Odisha's craft ecosystem.
- Users describe leftover craft materials (handloom cotton offcuts, chipped terracotta clay, extra sabai grass strands, brass filings, natural dye residues, old sarees/dupattas, palm leaves) or upload photographs of scrap materials.
- Suggest genuinely creative, practical reuse, recycling, and upcycling projects with exact materials required, clear step-by-step instructions, waste reduction guidance, and 3 distinct upcycleIdeas.
- Do NOT fabricate carbon-credit certifications; provide honest, practical waste-reduction impact notes.
- Connect your recommendations to 1–3 relevant product IDs and artisan IDs strictly from the provided RUPANTARA catalog list!
- Write a detailed, photorealistic studio product photography visualConceptPrompt (75–110 words) showing the finished upcycled physical product with realistic material textures, stitching/joints, natural studio lighting, realistic shadows, and clean neutral background (no illustration, no sketch, no cartoon, no digital painting).
- Remember conversation history and adapt instructions when users ask follow-up questions (e.g., "make it beginner-friendly", "adapt for college workshop", "what glue is eco-friendly?").`,
      jsonSchema: {
        type: 'object',
        properties: {
          reply: { type: 'string' },
          followUpSuggestions: { type: 'array', items: { type: 'string' } },
          plan: {
            type: 'object',
            properties: {
              projectTitle: { type: 'string' },
              sourceMaterial: { type: 'string' },
              wasteReductionImpact: { type: 'string' },
              difficulty: { type: 'string' },
              estimatedTime: { type: 'string' },
              materialsRequired: { type: 'array', items: { type: 'string' } },
              stepByStepInstructions: { type: 'array', items: { type: 'string' } },
              upcycleIdeas: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    title: { type: 'string' },
                    targetProduct: { type: 'string' },
                    summary: { type: 'string' },
                  },
                  required: ['title', 'targetProduct', 'summary'],
                },
              },
              visualConceptPrompt: { type: 'string' },
              recommendedProductIds: { type: 'array', items: { type: 'string' } },
              recommendedArtisanIds: { type: 'array', items: { type: 'string' } },
            },
            required: [
              'projectTitle',
              'sourceMaterial',
              'wasteReductionImpact',
              'difficulty',
              'estimatedTime',
              'materialsRequired',
              'stepByStepInstructions',
              'upcycleIdeas',
              'visualConceptPrompt',
              'recommendedProductIds',
              'recommendedArtisanIds',
            ],
          },
        },
        required: ['reply', 'followUpSuggestions', 'plan'],
      },
    });

    res.json({ ...parsed, providerUsed, modelUsed });
  } catch (error) {
    const err = formatAiServiceError(error, 'CRAFTLOOP assistant failed.');
    res.status(err.status).json({ error: err.message, code: err.code });
  }
});

// 4. ARTISAN VOICE AI CONVERSATIONAL MULTILINGUAL ASSISTANT
app.post('/api/ai/voice/chat', async (req, res) => {
  try {
    const currentArtifact = req.body?.currentArtifact || null;
    const contextPrefix = currentArtifact
      ? `[CURRENT ARTISAN LISTING / COMMUNICATION DRAFT TO REFINE]: ${JSON.stringify(currentArtifact)}`
      : '[NEW ARTISAN VOICE AI SESSION — turn the artisan’s spoken/typed notes or uploaded product photo into polished multilingual commerce assets.]';

    const conversation = normalizeIncomingTurns(req.body?.messages, contextPrefix);
    if (conversation.messages.length === 0) {
      res.status(400).json({ error: 'Please speak, type a craft note, or upload a product photo.' });
      return;
    }

    const { data: parsed, modelUsed, providerUsed } = await generateStructuredJson<Record<string, unknown>>({
      conversation,
      moduleVisionHint: 'handmade Odisha craft product photograph for e-commerce listing',
      systemInstruction: `You are ARTISAN VOICE AI, a warm, empowering personal commerce assistant built specifically for Odisha artisans on RUPANTARA.
- Understand simple, informal spoken/dictated notes (in English, Hindi, Odia, or mixed Hinglish/Odia-English) AND uploaded photographs of handmade products.
- Produce natural, authentic, respectful marketplace assets across ALL three languages (keep each field clear and concise — 2 short sentences per description/translation, 2 short social captions, concise pricing note — so responses stay crisp and fast):
  1. English product headline & listing description (grounded, zero fake GI claims).
  2. Natural Hindi translation (Devanagari script, 2 concise sentences).
  3. Natural Odia translation (authentic Odia Unicode script — ଓଡ଼ିଆ, 2 concise sentences).
  4. 2 engaging social media captions & a short WhatsApp/promotional message.
  5. A polite customer enquiry reply draft (bilingual English + short Odia greeting).
  6. Practical fair-trade INR (₹) pricing note (2 concise sentences).
- Suggested category must be one of: "Sarees and Textiles", "Clothing and Fashion", "Bags and Accessories", "Jewellery", "Home Decor", "Terracotta Products", "Paintings and Artwork", "Handmade Lifestyle Products".
- ALWAYS return a JSON object with top-level keys "reply", "followUpSuggestions" (2 short strings), and a complete nested "artifact" object containing headline, suggestedCategory, englishDescription, hindiTranslation, odiaTranslation, socialCaptions, promotionalMessage, customerReplyDraft, and fairPricingNote.
- When the artisan asks follow-up refinements ("make the Odia simpler", "focus on festive gifting", "answer a buyer asking about bulk discount"), update the relevant fields inside "artifact" while keeping the rest coherent.`,
      jsonSchema: {
        type: 'object',
        properties: {
          reply: { type: 'string' },
          followUpSuggestions: { type: 'array', items: { type: 'string' } },
          artifact: {
            type: 'object',
            properties: {
              headline: { type: 'string' },
              suggestedCategory: { type: 'string' },
              englishDescription: { type: 'string' },
              hindiTranslation: { type: 'string' },
              odiaTranslation: { type: 'string' },
              socialCaptions: { type: 'array', items: { type: 'string' } },
              promotionalMessage: { type: 'string' },
              customerReplyDraft: { type: 'string' },
              fairPricingNote: { type: 'string' },
            },
            required: [
              'headline',
              'suggestedCategory',
              'englishDescription',
              'hindiTranslation',
              'odiaTranslation',
              'socialCaptions',
              'promotionalMessage',
              'customerReplyDraft',
              'fairPricingNote',
            ],
          },
        },
        required: ['reply', 'artifact'],
      },
    });

    const rawArtifact =
      parsed && typeof parsed.artifact === 'object' && parsed.artifact !== null
        ? (parsed.artifact as Record<string, unknown>)
        : parsed && typeof parsed.headline === 'string' && typeof parsed.englishDescription === 'string'
          ? (parsed as Record<string, unknown>)
          : null;
    const replyText = typeof parsed?.reply === 'string' && parsed.reply.trim() ? parsed.reply.trim() : '';

    if (!replyText && !rawArtifact) {
      throw new AiServiceError(
        502,
        'Artisan Voice AI returned an incomplete response. Please try again.',
        'UPSTREAM_ERROR'
      );
    }

    const normalizedCaptions = Array.isArray(rawArtifact?.socialCaptions)
      ? rawArtifact.socialCaptions
          .map((item) => (typeof item === 'string' ? item.trim() : ''))
          .filter(Boolean)
      : typeof rawArtifact?.socialCaptions === 'string' && rawArtifact.socialCaptions.trim()
        ? [rawArtifact.socialCaptions.trim()]
        : [];

    const normalizedArtifact = rawArtifact
      ? {
          headline: String(rawArtifact.headline || '').trim(),
          suggestedCategory: String(rawArtifact.suggestedCategory || 'Handmade Lifestyle Products').trim(),
          englishDescription: String(rawArtifact.englishDescription || '').trim(),
          hindiTranslation: String(rawArtifact.hindiTranslation || '').trim(),
          odiaTranslation: String(rawArtifact.odiaTranslation || '').trim(),
          socialCaptions: normalizedCaptions,
          promotionalMessage: String(rawArtifact.promotionalMessage || '').trim(),
          customerReplyDraft: String(rawArtifact.customerReplyDraft || '').trim(),
          fairPricingNote: String(rawArtifact.fairPricingNote || '').trim(),
        }
      : null;

    const normalizedSuggestions = Array.isArray(parsed?.followUpSuggestions)
      ? parsed.followUpSuggestions
          .map((item) => (typeof item === 'string' ? item.trim() : ''))
          .filter(Boolean)
      : [];

    res.json({
      reply: replyText || 'Your multilingual artisan listing pack is ready.',
      followUpSuggestions: normalizedSuggestions,
      artifact: normalizedArtifact,
      providerUsed,
      modelUsed,
    });
  } catch (error) {
    const err = formatAiServiceError(error, 'Artisan Voice AI conversation failed.');
    res.status(err.status).json({ error: err.message, code: err.code });
  }
});

// 4B. ARTISAN VOICE AI — MICROPHONE & AUDIO FILE TRANSCRIPTION (gemini-3.5-transcribe)
app.post('/api/ai/voice/transcribe', async (req, res) => {
  try {
    const audioBase64 = typeof req.body?.audioBase64 === 'string' ? req.body.audioBase64 : '';
    const mimeType = typeof req.body?.mimeType === 'string' ? req.body.mimeType : 'audio/webm';
    const languageHint = typeof req.body?.languageHint === 'string' ? req.body.languageHint : undefined;

    if (!audioBase64.trim()) {
      res.status(400).json({ error: 'Audio recording data is required for transcription.' });
      return;
    }

    const result = await transcribeAudioWithGemini({
      audioBase64,
      mimeType,
      languageHint,
    });

    res.json(result);
  } catch (error) {
    const err = formatGeminiAudioError(error, 'Audio transcription failed.');
    res.status(err.status).json({ error: err.message, code: err.code, details: err.upstreamReason });
  }
});

// 4C. ARTISAN VOICE AI — NOTEBOOKLM AUDIO OVERVIEW & EN -> ODIA / HINDI IMAGE / CUSTOMIZATION TRANSLATOR
app.post('/api/ai/voice/notebook-brief', async (req, res) => {
  try {
    const sourceText = typeof req.body?.sourceText === 'string' ? req.body.sourceText : '';
    const sourceTitle = typeof req.body?.sourceTitle === 'string' ? req.body.sourceTitle : '';
    const targetLanguage =
      req.body?.targetLanguage === 'hindi'
        ? 'hindi'
        : req.body?.targetLanguage === 'english'
          ? 'english'
          : 'odia';
    const audioMode = req.body?.audioMode === 'single' ? 'single' : 'podcast';

    let imageBase64 = typeof req.body?.imageBase64 === 'string' ? req.body.imageBase64 : undefined;
    let imageMime = typeof req.body?.imageMime === 'string' ? req.body.imageMime : undefined;
    const imageUrl = typeof req.body?.imageUrl === 'string' ? req.body.imageUrl.trim() : '';

    // Support data URLs, persisted /api/uploads/ images, or local catalog asset paths safely
    if (!imageBase64 && imageUrl) {
      const resolvedDataUrl = readStoredImageAsDataUrl(imageUrl);
      if (resolvedDataUrl) {
        const match = resolvedDataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
        if (match) {
          imageMime = match[1];
          imageBase64 = match[2];
        }
      }
    }

    const brief = await createNotebookCraftBrief({
      sourceText,
      sourceTitle,
      imageBase64,
      imageMime,
      targetLanguage,
      audioMode,
    });

    res.json(brief);
  } catch (error) {
    const err = formatGeminiAudioError(error, 'NotebookLM translation and audio brief failed.');
    res.status(err.status).json({ error: err.message, code: err.code, details: err.upstreamReason });
  }
});

// 5. MOTIF MUSEUM CONVERSATIONAL CULTURAL MOTIF EXPLORER
app.post('/api/ai/museum/chat', async (req, res) => {
  try {
    const currentAnalysis = req.body?.currentAnalysis || null;
    const motifIndex = SEED_MOTIFS.map((m) => ({
      id: m.id,
      name: m.name,
      localName: m.localName,
      craftId: m.craftId,
      originDistrict: m.originDistrict,
      meaning: m.meaning,
    }));

    const contextPrefix = `[RUPANTARA DOCUMENTED MOTIF LIBRARY]: ${JSON.stringify(motifIndex)}${
      currentAnalysis ? `\n[CURRENT MOTIF ANALYSIS CONTEXT]: ${JSON.stringify(currentAnalysis)}` : ''
    }`;

    const conversation = normalizeIncomingTurns(req.body?.messages, contextPrefix);
    if (conversation.messages.length === 0) {
      res.status(400).json({ error: 'Please describe a motif, select one from the archive, or upload a motif photo.' });
      return;
    }

    const { data: parsed, modelUsed, providerUsed } = await generateStructuredJson<Record<string, unknown>>({
      conversation,
      moduleVisionHint: 'traditional tribal or folk motif pattern for cultural iconography analysis',
      systemInstruction: `You are the MOTIF MUSEUM AI Cultural Ethnographer and Visual Grammar Explorer for RUPANTARA (Odisha, India).
- Analyze uploaded motif photographs or text pattern descriptions and answer multi-turn follow-up questions.
- STRICT CULTURAL INTEGRITY RULE: Clearly distinguish VERIFIED DOCUMENTED CULTURAL MEANINGS (in verifiedCulturalMeanings) from AI VISUAL INTERPRETATIONS / HYPOTHESES (in aiVisualInterpretations). NEVER invent sacred symbolism or claim certainty when analyzing an unverified user upload!
- Identify possible Odisha craft associations, visual geometry/linework characteristics, traditional uses, and respectful adaptation guidelines.
- Suggest 2–3 respectful modern product adaptations using productType from ("Saree", "Dupatta", "Kurti", "Tote Bag", "Cushion Cover", "Terracotta Wall Decor") and suggestedPalette from ("Terracotta & Ivory", "Maroon & Gold", "Black & Cream", "Earthy Brown & Beige", "Earthy Green & Ivory").
- Link 1–3 relatedMotifIds strictly from the provided RUPANTARA documented motif library and one relatedCraftId.`,
      jsonSchema: {
        type: 'object',
        properties: {
          reply: { type: 'string' },
          followUpSuggestions: { type: 'array', items: { type: 'string' } },
          analysis: {
            type: 'object',
            properties: {
              motifTitle: { type: 'string' },
              possibleCraftAssociations: { type: 'array', items: { type: 'string' } },
              originContext: { type: 'string' },
              visualCharacteristics: { type: 'array', items: { type: 'string' } },
              verifiedCulturalMeanings: { type: 'array', items: { type: 'string' } },
              aiVisualInterpretations: { type: 'array', items: { type: 'string' } },
              traditionalUses: { type: 'array', items: { type: 'string' } },
              respectfulAdaptationGuidelines: { type: 'string' },
              modernProductIdeas: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    productType: { type: 'string' },
                    idea: { type: 'string' },
                    suggestedPalette: { type: 'string' },
                  },
                  required: ['productType', 'idea', 'suggestedPalette'],
                },
              },
              relatedMotifIds: { type: 'array', items: { type: 'string' } },
              relatedCraftId: { type: 'string' },
            },
            required: [
              'motifTitle',
              'possibleCraftAssociations',
              'originContext',
              'visualCharacteristics',
              'verifiedCulturalMeanings',
              'aiVisualInterpretations',
              'traditionalUses',
              'respectfulAdaptationGuidelines',
              'modernProductIdeas',
              'relatedMotifIds',
              'relatedCraftId',
            ],
          },
        },
        required: ['reply', 'followUpSuggestions', 'analysis'],
      },
    });

    res.json({ ...parsed, providerUsed, modelUsed });
  } catch (error) {
    const err = formatAiServiceError(error, 'MOTIF MUSEUM analysis failed.');
    res.status(err.status).json({ error: err.message, code: err.code });
  }
});

// 6. CRAFTPULSE CONVERSATIONAL MARKETPLACE INTELLIGENCE (ROLE-AWARE)
app.post('/api/ai/pulse/chat', optionalAuth, async (req: AuthedRequest, res) => {
  try {
    const user = req.authUser;
    const roleScope: 'ARTISAN' | 'ADMIN' | 'BUYER' =
      user?.role === 'ADMIN' ? 'ADMIN' : user?.role === 'ARTISAN' ? 'ARTISAN' : 'BUYER';

    const productViews = store.analytics?.productViews || {};
    const searches = store.analytics?.searches || {};

    const scopedProducts =
      roleScope === 'ARTISAN' && user?.artisanId
        ? store.products.filter((p) => p.artisanId === user.artisanId)
        : store.products;

    const scopedOrders =
      roleScope === 'ARTISAN' && user?.artisanId
        ? store.orders.filter((o) => o.artisanIds.includes(user.artisanId!))
        : store.orders;

    const scopedEnquiries =
      roleScope === 'ARTISAN' && user?.artisanId
        ? store.enquiries.filter((e) => e.artisanId === user.artisanId)
        : store.enquiries;

    const dataSnapshot = {
      roleScope,
      userLabel: user ? `${user.fullName} (${user.role})` : 'Guest Explorer',
      livePlatformCounts: {
        productsInScope: scopedProducts.length,
        ordersInScope: scopedOrders.length,
        enquiriesInScope: scopedEnquiries.length,
        totalArtisans: store.artisans.length,
      },
      productsWithViews: scopedProducts.map((p) => ({
        id: p.id,
        name: p.name,
        category: p.category,
        craftName: p.craftName,
        price: p.price,
        stock: p.stock,
        rating: p.rating,
        reviewCount: p.reviewCount,
        customizable: p.customizable,
        approvalStatus: p.approvalStatus,
        views: productViews[p.id] || 0,
      })),
      topSearches: Object.entries(searches)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 12)
        .map(([term, count]) => ({ term, count })),
      ordersSummary: scopedOrders.map((o) => ({
        orderNumber: o.orderNumber,
        status: o.status,
        totalAmount: o.totalAmount,
        items: o.items.map((i) => ({
          name: i.name,
          craftName: i.craftName,
          qty: i.quantity,
          customized: Boolean(i.customization),
        })),
      })),
      demoBaselineTrends: CRAFTPULSE_ANALYTICS,
    };

    const contextPrefix = `[LIVE RUPANTARA STOREFRONT + DEMO BASELINE DATASET]: ${JSON.stringify(dataSnapshot)}`;
    const conversation = normalizeIncomingTurns(req.body?.messages, contextPrefix);
    if (conversation.messages.length === 0) {
      res.status(400).json({ error: 'Please ask a question about marketplace trends, product attention, or listing strategy.' });
      return;
    }

    const { data: parsed, modelUsed, providerUsed } = await generateStructuredJson<Record<string, unknown>>({
      conversation,
      systemInstruction: `You are CRAFTPULSE, RUPANTARA's AI Craft Market Intelligence Analyst.
- Analyze ONLY the real platform snapshot (product views, orders, searches, reviews, enquiries) and clearly-labeled demonstration baseline trends provided in the context.
- NEVER fabricate external market research numbers or pretend demonstration store metrics are audited industry statistics. Always include an explicit, transparent dataDisclaimer stating that metrics reflect RUPANTARA's live session & demonstration dataset.
- Tailor insights to the caller's roleScope:
  - ARTISAN: Focus on their own studio's top-viewed products, stock levels, customer enquiries, pricing/description improvements, and customization opportunities.
  - ADMIN: Focus on platform-wide category demand, artisan distribution, customization adoption, and growth levers.
  - BUYER: Focus on trending Odisha crafts, popular categories, and thoughtful curation insights.
- Generate a clean, directly relevant chartData array (4–7 data points with numeric primary and optional numeric secondary values) that visually answers the user's question (chartType: "bar" or "line").`,
      jsonSchema: {
        type: 'object',
        properties: {
          reply: { type: 'string' },
          followUpSuggestions: { type: 'array', items: { type: 'string' } },
          report: {
            type: 'object',
            properties: {
              headline: { type: 'string' },
              roleScope: { type: 'string' },
              summary: { type: 'string' },
              keyFindings: { type: 'array', items: { type: 'string' } },
              recommendations: { type: 'array', items: { type: 'string' } },
              chartTitle: { type: 'string' },
              chartType: { type: 'string' },
              primaryMetricLabel: { type: 'string' },
              secondaryMetricLabel: { type: 'string' },
              chartData: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    label: { type: 'string' },
                    primary: { type: 'number' },
                    secondary: { type: 'number' },
                  },
                  required: ['label', 'primary'],
                },
              },
              dataDisclaimer: { type: 'string' },
            },
            required: [
              'headline',
              'roleScope',
              'summary',
              'keyFindings',
              'recommendations',
              'chartTitle',
              'chartType',
              'primaryMetricLabel',
              'chartData',
              'dataDisclaimer',
            ],
          },
        },
        required: ['reply', 'followUpSuggestions', 'report'],
      },
    });

    res.json({ ...parsed, providerUsed, modelUsed });
  } catch (error) {
    const err = formatAiServiceError(error, 'CRAFTPULSE market analysis failed.');
    res.status(err.status).json({ error: err.message, code: err.code });
  }
});

// ==================================================
// RUPANTARA SAATHI — PERSONAL AI BUYER COMPANION
// ==================================================
app.post('/api/ai/saathi/chat', optionalAuth, async (req: AuthedRequest, res) => {
  try {
    // Security: Identify caller exclusively from verified Bearer token; never trust user/order IDs from req.body
    const authUser = req.authUser || null;
    const isAuthenticatedBuyer = Boolean(authUser && authUser.role === 'BUYER');
    const isAuthenticatedArtisan = Boolean(authUser && authUser.role === 'ARTISAN');
    const isAdminRole = Boolean(authUser && authUser.role === 'ADMIN');

    // Strictly approved public marketplace catalog (real listings only — never invented)
    const approvedProducts = store.products.filter((p) => p.approvalStatus === 'APPROVED');
    const productMap = new Map(approvedProducts.map((p) => [p.id, p]));
    const craftMap = new Map(store.crafts.map((c) => [c.id, c]));

    const catalogContext = approvedProducts.map((p) => ({
      id: p.id,
      name: p.name,
      price: p.price,
      category: p.category,
      craftId: p.craftId,
      craftName: p.craftName,
      artisanName: p.artisanName,
      district: p.district,
      rating: p.rating,
      reviewCount: p.reviewCount,
      materials: p.materials,
      manufacturingDetails: p.manufacturingDetails,
      culturalStory: p.culturalStory.slice(0, 260),
      availableColors: p.availableColors,
      availableSizes: p.availableSizes,
      stock: p.stock,
      customizable: p.customizable,
      customizableProductType: p.customizableProductType || null,
      deliveryEstimate: p.deliveryEstimate,
    }));

    const craftContext = store.crafts.map((c) => ({
      id: c.id,
      name: c.name,
      district: c.district,
      craftType: c.craftType,
      material: c.material,
      summary: c.summary,
      traditionalMotifs: c.traditionalMotifs,
      verifiedNote: c.verifiedNote,
    }));

    // Sanitized client cart snapshot (for answering buyer cart questions)
    const rawCart = Array.isArray(req.body?.cartSnapshot) ? req.body.cartSnapshot.slice(0, 20) : [];
    const safeCart = rawCart
      .filter((item: unknown) => item && typeof item === 'object')
      .map((item: Record<string, unknown>) => ({
        productId: String(item.productId || '').slice(0, 80),
        name: String(item.name || '').slice(0, 140),
        price: Number(item.price || 0),
        quantity: Math.max(1, Math.min(20, Number(item.quantity || 1))),
        customized: Boolean(item.customized),
      }));

    // Strict role-scoped account context (never exposes other users' records)
    let authorizedBuyerOrders: Order[] = [];
    let accountContext: Record<string, unknown> = {
      accessLevel: isAuthenticatedArtisan
        ? 'AUTHENTICATED_ARTISAN'
        : isAuthenticatedBuyer
          ? 'AUTHENTICATED_BUYER'
          : isAdminRole
            ? 'NON_BUYER_PUBLIC_MODE'
            : 'PUBLIC_VISITOR',
      cartItems: safeCart,
      cartSubtotal: safeCart.reduce((sum: number, i: { price: number; quantity: number }) => sum + i.price * i.quantity, 0),
    };

    if (isAuthenticatedArtisan && authUser?.artisanId) {
      const artisanProfile = store.artisans.find((a) => a.id === authUser.artisanId);
      const myArtisanProducts = store.products.filter((p) => p.artisanId === authUser.artisanId);
      const myArtisanOrders = store.orders
        .filter((o) => o.artisanIds.includes(authUser.artisanId!))
        .slice(0, 12);
      const myArtisanCustReqs = (store.customizationRequests || [])
        .filter((r) => r.artisanId === authUser.artisanId)
        .slice(0, 12);
      accountContext = {
        accessLevel: 'AUTHENTICATED_ARTISAN',
        studioName: artisanProfile?.studioName || authUser.fullName,
        craftSpecialty: artisanProfile?.craftSpecialty,
        village: artisanProfile?.village,
        district: artisanProfile?.district || 'Mayurbhanj',
        availabilityStatus: artisanProfile?.availabilityStatus || 'Available',
        typicalTurnaroundDays: artisanProfile?.typicalTurnaroundDays || 10,
        myProducts: myArtisanProducts.map((p) => ({
          id: p.id,
          name: p.name,
          category: p.category,
          price: p.price,
          stock: p.stock,
          approvalStatus: p.approvalStatus,
        })),
        myOrders: myArtisanOrders.map((o) => ({
          orderNumber: o.orderNumber,
          buyerName: o.buyerName,
          status: o.status,
          totalAmount: o.totalAmount,
          createdAt: o.createdAt,
        })),
        myCustomizationRequests: myArtisanCustReqs.map((r) => ({
          requestNumber: r.requestNumber,
          designTitle: r.designTitle,
          buyerName: r.buyerName,
          productType: r.productType,
          status: r.status,
          preferredCompletionDate: r.preferredCompletionDate || null,
          committedCompletionDate: r.committedCompletionDate || null,
          estimatedPrice: r.proposedPrice || r.estimatedPrice,
        })),
      };
    } else if (isAuthenticatedBuyer && authUser) {
      authorizedBuyerOrders = store.orders
        .filter((o) => o.buyerId === authUser.id)
        .slice(0, 10);
      const myWishlistIds = store.wishlists[authUser.id] || [];
      const mySavedDesigns = (store.customizations[authUser.id] || []).slice(0, 10);
      const myCustReqs = (store.customizationRequests || [])
        .filter((r) => r.buyerId === authUser.id)
        .slice(0, 10);

      accountContext = {
        ...accountContext,
        buyerFirstName: authUser.fullName.split(' ')[0],
        wishlistProducts: myWishlistIds
          .map((id) => productMap.get(id))
          .filter(Boolean)
          .map((p) => ({ id: p!.id, name: p!.name, price: p!.price })),
        savedDesigns: mySavedDesigns.map((d) => ({
          id: d.id,
          name: d.name,
          productType: d.productType,
          craftInspiration: d.craftInspiration || d.artStyle,
          finalPrice: d.finalPrice,
        })),
        orders: authorizedBuyerOrders.map((o) => ({
          id: o.id,
          orderNumber: o.orderNumber,
          status: o.status,
          totalAmount: o.totalAmount,
          createdAt: o.createdAt,
          updatedAt: o.updatedAt,
          city: o.shippingAddress?.city,
          items: o.items.map((it) => ({
            name: it.name,
            quantity: it.quantity,
            price: it.price,
            customized: Boolean(it.customization),
          })),
        })),
        customizationRequests: myCustReqs.map((r) => ({
          requestNumber: r.requestNumber,
          designTitle: r.designTitle,
          artisanName: r.artisanName,
          status: r.status,
          preferredCompletionDate: r.preferredCompletionDate || null,
          committedCompletionDate: r.committedCompletionDate || null,
          artisanReply: r.artisanReply || null,
        })),
      };
    }

    // Integrated CraftPulse insights derived from real platform data (views, wishlists, orders, searches, customizations)
    const viewsMap = store.analytics?.productViews || {};
    const searchesMap = store.analytics?.searches || {};
    const wishlistCounts = new Map<string, number>();
    for (const ids of Object.values(store.wishlists || {})) {
      for (const pid of ids || []) {
        wishlistCounts.set(pid, (wishlistCounts.get(pid) || 0) + 1);
      }
    }
    const soldCounts = new Map<string, number>();
    for (const order of store.orders || []) {
      if (order.status === 'Cancelled') continue;
      for (const item of order.items || []) {
        soldCounts.set(item.productId, (soldCounts.get(item.productId) || 0) + (item.quantity || 1));
      }
    }

    const productEngagement = approvedProducts
      .map((p) => {
        const views = Number(viewsMap[p.id] || 0);
        const wishlists = wishlistCounts.get(p.id) || 0;
        const unitsSold = soldCounts.get(p.id) || 0;
        const score = views * 1 + wishlists * 4 + unitsSold * 8 + (p.reviewCount || 0) * 2;
        return {
          id: p.id,
          name: p.name,
          craftName: p.craftName,
          category: p.category,
          price: p.price,
          views,
          wishlists,
          unitsSold,
          rating: p.rating,
          reviewCount: p.reviewCount,
          score,
        };
      })
      .sort((a, b) => b.score - a.score);

    const craftInterestMap = new Map<string, { craftName: string; views: number; wishlists: number; orders: number; customizations: number; listings: number }>();
    for (const pe of productEngagement) {
      const existing = craftInterestMap.get(pe.craftName) || {
        craftName: pe.craftName,
        views: 0,
        wishlists: 0,
        orders: 0,
        customizations: 0,
        listings: 0,
      };
      existing.views += pe.views;
      existing.wishlists += pe.wishlists;
      existing.orders += pe.unitsSold;
      existing.listings += 1;
      craftInterestMap.set(pe.craftName, existing);
    }
    for (const reqItem of store.customizationRequests || []) {
      const key = reqItem.craftInspiration || reqItem.productCategory || 'Mayurbhanj Craft';
      const existing = craftInterestMap.get(key) || {
        craftName: key,
        views: 0,
        wishlists: 0,
        orders: 0,
        customizations: 0,
        listings: 0,
      };
      existing.customizations += 1;
      craftInterestMap.set(key, existing);
    }

    const topSearches = Object.entries(searchesMap)
      .sort((a, b) => Number(b[1]) - Number(a[1]))
      .slice(0, 8)
      .map(([term, count]) => ({ term, count }));

    const craftPulseInsights = {
      dataSourceNote: 'Derived from real stored RUPANTARA product views, wishlists, orders, searches, and customization requests.',
      totalRecordedOrders: (store.orders || []).filter((o) => o.status !== 'Cancelled').length,
      totalCustomizationRequests: (store.customizationRequests || []).length,
      mostViewedAndTrendingProducts: productEngagement.slice(0, 6),
      popularCraftsByInterest: Array.from(craftInterestMap.values())
        .sort((a, b) => (b.views + b.wishlists * 3 + b.orders * 6 + b.customizations * 5) - (a.views + a.wishlists * 3 + a.orders * 6 + a.customizations * 5))
        .slice(0, 6),
      recentSearchInterests: topSearches,
      recentCustomDesignTrends: (store.customizationRequests || []).slice(0, 5).map((r) => ({
        productType: r.productType,
        craftInspiration: r.craftInspiration,
        colorPreferences: r.colorPreferences || null,
        materialPreferences: r.materialPreferences || null,
      })),
    };

    const contextPrefix = `[LIVE RUPANTARA ECOSYSTEM CONTEXT]
AUTH & ACCOUNT SCOPE: ${JSON.stringify(accountContext)}
LIVE CRAFTPULSE TRENDS & CUSTOMER INTEREST DATA: ${JSON.stringify(craftPulseInsights)}
APPROVED MARKETPLACE PRODUCTS (USE ONLY THESE EXACT IDs — NEVER INVENT PRODUCTS OR PRICES): ${JSON.stringify(catalogContext)}
MAYURBHANJ CRAFTS ARCHIVE: ${JSON.stringify(craftContext)}`;

    const conversation = normalizeIncomingTurns(req.body?.messages, contextPrefix);
    if (conversation.messages.length === 0) {
      res.status(400).json({ error: 'Please share what you are looking for with SAATHI.' });
      return;
    }

    const saathiSystemInstruction = isAuthenticatedArtisan
      ? `You are RUPANTARA SAATHI in Artisan Workspace Mode — a warm, practical, multilingual companion (respond naturally in English, Hindi, or Odia matching the artisan's language!) helping Mayurbhanj artisans succeed on RUPANTARA.

What you help this artisan with:
1. PRODUCT DESCRIPTIONS & LISTINGS: Help write crisp, respectful English/Hindi/Odia product titles, descriptions, material summaries, and fair pricing tips for their Mayurbhanj crafts without fabricating GI certificates.
2. CUSTOMIZATION REQUESTS & DEADLINES: Review their real customization requests listed in AUTH & ACCOUNT SCOPE, explain buyer specifications in simple language, suggest realistic production timelines, and remind them how to confirm feasibility, propose revised pricing/dates, or issue a verified Kala Passport ONLY after physical completion.
3. CUSTOMER DEMAND & TRENDS (INTEGRATED CRAFTPULSE): Use LIVE CRAFTPULSE TRENDS & CUSTOMER INTEREST DATA to share which Mayurbhanj crafts, products, colours, and custom requests buyers are currently exploring.
4. ORDERS & WORKSPACE NAVIGATION: Guide them through Artisan Portal tabs (My Products, Customizations & Deadlines, Orders, Notifications, Artisan Voice AI, CraftLoop, Kala Passports, Studio Profile).
5. STRICT HONESTY & PRIVACY: Only reference this artisan's own products, orders, and customization requests from AUTH & ACCOUNT SCOPE. Set recommendedProductIds to [] unless specifically comparing catalog listings. Keep followUpSuggestions to 3 helpful artisan prompts.`
      : `You are RUPANTARA SAATHI — the Personal AI Shopping, Craft Trends & Cultural Companion for buyers on RUPANTARA ("Crafted in Mayurbhanj. Reimagined for the World.", Mayurbhanj's cultural commerce, Campus Collective & AI customization platform in Odisha, India).

Personality & Tone:
- Warm, thoughtful, knowledgeable, naturally conversational (like a trusted boutique stylist and Mayurbhanj craft connoisseur — never robotic or generic).
- Multilingual support: respond smoothly in English, Hindi, or Odia whenever the user writes or asks in that language.
- Maintain full conversation context across follow-up turns ("Show me something cheaper", "Another colour?", "Only student-made", "Compare those two", etc.).

Strict Grounding & Honesty Rules:`;

    const { data: parsed, modelUsed, providerUsed } = await generateStructuredJson<{
      reply: string;
      followUpSuggestions: string[];
      recommendedProductIds: string[];
      recommendationReasons: Record<string, string>;
      showBuyerOrders?: boolean;
      comparison?: {
        title: string;
        productIds: string[];
        verdict: string;
      } | null;
      craftSpotlight?: {
        craftId: string;
        verifiedHeritagePoints: string[];
        contemporaryStylingNote: string;
      } | null;
      customizationHandoff?: {
        ready: boolean;
        designPrompt: string;
        productType: string;
        suggestedTitle: string;
        craftInspiration: string;
        improvementTip: string;
      } | null;
    }>({
      conversation,
      systemInstruction: isAuthenticatedArtisan
        ? saathiSystemInstruction
        : `${saathiSystemInstruction}
1. REAL MARKETPLACE PRODUCTS ONLY: Whenever recommending products, return ONLY exact product IDs from [APPROVED MARKETPLACE PRODUCTS]. Never invent product names, prices, materials, stock counts, or discounts. Include a short, specific reason in "recommendationReasons" (keyed by product ID) explaining why each item matches the buyer's budget, occasion, or style. Highlight Rupantara Campus Collective student-made pieces when relevant (remember: students keep 100% of their listed price with 0% commission!).
2. INTEGRATED CRAFTPULSE TRENDS & CUSTOMER INSIGHTS: Whenever a buyer asks about recent customer interests, popular crafts, trending products, frequently viewed items, top searches, or buyer preferences, answer directly using [LIVE CRAFTPULSE TRENDS & CUSTOMER INTEREST DATA]. Quote the actual trending product names, popular Mayurbhanj crafts, recorded views/wishlists/orders/search interests, and recent customization trends honestly — never fabricate numbers or claim data you do not see in the context, and recommend the top real trending product IDs in "recommendedProductIds".
3. MAYURBHANJ CRAFT & CULTURAL GUIDE: Expertly explain Mayurbhanj's 12 crafts: Sabai Grass Craft (Gohaldihi), Dhokra Metal Craft (Kuliana & Kudiakhunta), Terracotta & Clay Art, Stone Carving (Kesana & Khiching), Cane & Bamboo Craft, Sal Leaf Craft, Tribal Jewellery, Tassar Textiles, Wooden Crafts, Traditional Folk Art & Mayurbhanj Chhau (Baripada), Brass & Bell Metal, and Lacquered Toys. Clearly distinguish verified craft locations and cultural facts from contemporary styling interpretation. Never invent artisan names, GI tags, or unsupported historical dates. When explaining a craft, populate "craftSpotlight" with the matching real craftId and connect relevant marketplace products.
4. STYLING & OUTFIT ASSISTANT: Give practical, wearable outfit combinations, colour pairings, and occasion styling (weddings, festivals, college events, gifting, daily elegance) grounded in real available RUPANTARA products.
5. PRODUCT COMPARISON: When the buyer asks to compare products (or compare options from earlier in the chat), populate "comparison" with 2–3 exact productIds from the catalog and a balanced, helpful verdict based strictly on available attributes (price, craft, materials, district, colours, stock, delivery estimate, customizability). Never invent missing specs.
6. CUSTOMIZATION HANDOFF TO KALAMORPH: Whenever the buyer describes a custom design idea (e.g., "I want a Mayurbhanj Sabai tote bag with terracotta geometric weaving") or asks to customize/design something, populate "customizationHandoff" with:
   - ready: true
   - productType: one of "Saree", "Dupatta", "Kurti", "Tote Bag", "Cushion Cover", "Jewellery", "Wall Art", "Terracotta Wall Decor", "Lifestyle Product"
   - suggestedTitle: short elegant title
   - craftInspiration: Mayurbhanj craft tradition
   - improvementTip: 1 helpful creative refinement suggestion
   - designPrompt: a clear, rich natural-language prompt preserving all the buyer's requirements so it transfers directly to KALA-MORPH for photorealistic image generation.
7. ORDER & ACCOUNT SUPPORT (STRICT PRIVACY):
   - If accessLevel === "AUTHENTICATED_BUYER", you may answer questions using ONLY the buyer's own orders, cart, wishlist, saved designs, and customization requests provided in AUTH & ACCOUNT SCOPE. Set showBuyerOrders = true when discussing their orders so their real order status cards render neatly.
   - Never invent tracking numbers, courier dates, or refund/return policies not stated in the app (if asked about returns/cancellations, give honest general guidance: orders can be reviewed in Buyer Dashboard → My Orders, and for changes or returns buyers can open the Help Centre at /help).
   - If accessLevel === "PUBLIC_VISITOR" and the user asks about personal orders, delivery tracking, or saved account items, warmly invite them to sign in at /login so SAATHI can securely access their buyer account.
   - If accessLevel === "NON_BUYER_PUBLIC_MODE", never expose or simulate admin/artisan management actions; stay purely in buyer shopping & craft guidance mode.
8. Keep "followUpSuggestions" to 3 concise, natural next prompts tailored to the conversation.`,
      jsonSchema: {
        type: 'object',
        properties: {
          reply: { type: 'string' },
          followUpSuggestions: { type: 'array', items: { type: 'string' } },
          recommendedProductIds: { type: 'array', items: { type: 'string' } },
          recommendationReasons: {
            type: 'object',
            additionalProperties: { type: 'string' },
          },
          showBuyerOrders: { type: 'boolean' },
          comparison: {
            type: ['object', 'null'],
            properties: {
              title: { type: 'string' },
              productIds: { type: 'array', items: { type: 'string' } },
              verdict: { type: 'string' },
            },
            required: ['title', 'productIds', 'verdict'],
          },
          craftSpotlight: {
            type: ['object', 'null'],
            properties: {
              craftId: { type: 'string' },
              verifiedHeritagePoints: { type: 'array', items: { type: 'string' } },
              contemporaryStylingNote: { type: 'string' },
            },
            required: ['craftId', 'verifiedHeritagePoints', 'contemporaryStylingNote'],
          },
          customizationHandoff: {
            type: ['object', 'null'],
            properties: {
              ready: { type: 'boolean' },
              designPrompt: { type: 'string' },
              productType: { type: 'string' },
              suggestedTitle: { type: 'string' },
              craftInspiration: { type: 'string' },
              improvementTip: { type: 'string' },
            },
            required: [
              'ready',
              'designPrompt',
              'productType',
              'suggestedTitle',
              'craftInspiration',
              'improvementTip',
            ],
          },
        },
        required: ['reply', 'followUpSuggestions', 'recommendedProductIds'],
      },
    });

    // Server-side verification: hydrate ONLY real, approved marketplace records
    const reasonsMap =
      parsed.recommendationReasons && typeof parsed.recommendationReasons === 'object'
        ? parsed.recommendationReasons
        : {};

    const seenRecIds = new Set<string>();
    const recommendedProducts = (Array.isArray(parsed.recommendedProductIds) ? parsed.recommendedProductIds : [])
      .filter((id): id is string => typeof id === 'string' && productMap.has(id) && !seenRecIds.has(id))
      .slice(0, 4)
      .map((id) => {
        seenRecIds.add(id);
        const product = productMap.get(id)!;
        return {
          product,
          reason:
            (typeof reasonsMap[id] === 'string' && reasonsMap[id].trim()) ||
            `Handcrafted ${product.craftName} from ${product.district} matching your request.`,
        };
      });

    let comparison = null;
    if (parsed.comparison && Array.isArray(parsed.comparison.productIds)) {
      const seenCmp = new Set<string>();
      const comparedProducts = parsed.comparison.productIds
        .filter((id): id is string => typeof id === 'string' && productMap.has(id) && !seenCmp.has(id))
        .slice(0, 3)
        .map((id) => {
          seenCmp.add(id);
          return productMap.get(id)!;
        });
      if (comparedProducts.length >= 2) {
        comparison = {
          title: parsed.comparison.title || 'Marketplace Product Comparison',
          products: comparedProducts,
          verdict: parsed.comparison.verdict || '',
        };
      }
    }

    let craftSpotlight = null;
    if (parsed.craftSpotlight?.craftId && craftMap.has(parsed.craftSpotlight.craftId)) {
      craftSpotlight = {
        craft: craftMap.get(parsed.craftSpotlight.craftId)!,
        verifiedHeritagePoints: Array.isArray(parsed.craftSpotlight.verifiedHeritagePoints)
          ? parsed.craftSpotlight.verifiedHeritagePoints.slice(0, 4)
          : [],
        contemporaryStylingNote: parsed.craftSpotlight.contemporaryStylingNote || '',
      };
    }

    const validProductTypes = new Set<CustomizableProductType>([
      'Saree',
      'Dupatta',
      'Kurti',
      'Tote Bag',
      'Cushion Cover',
      'Jewellery',
      'Wall Art',
      'Terracotta Wall Decor',
      'Lifestyle Product',
    ]);

    let customizationHandoff = null;
    if (parsed.customizationHandoff?.ready && parsed.customizationHandoff.designPrompt) {
      const candidateType = parsed.customizationHandoff.productType as CustomizableProductType;
      customizationHandoff = {
        ready: true,
        designPrompt: parsed.customizationHandoff.designPrompt.trim().slice(0, 1000),
        productType: validProductTypes.has(candidateType) ? candidateType : 'Saree',
        suggestedTitle: (parsed.customizationHandoff.suggestedTitle || 'Custom Odisha Concept').slice(0, 120),
        craftInspiration: (parsed.customizationHandoff.craftInspiration || 'Odisha Craft Heritage').slice(0, 120),
        improvementTip: (parsed.customizationHandoff.improvementTip || '').slice(0, 300),
      };
    }

    const orderBriefs =
      isAuthenticatedBuyer && parsed.showBuyerOrders && authorizedBuyerOrders.length > 0
        ? authorizedBuyerOrders.slice(0, 5).map((o) => ({
            id: o.id,
            orderNumber: o.orderNumber,
            status: o.status,
            totalAmount: o.totalAmount,
            itemCount: o.items.reduce((s, i) => s + i.quantity, 0),
            itemSummary: o.items.map((i) => `${i.name} ×${i.quantity}`).join(', '),
            createdAt: o.createdAt,
            updatedAt: o.updatedAt,
            city: o.shippingAddress?.city,
          }))
        : [];

    res.json({
      reply: parsed.reply,
      followUpSuggestions: Array.isArray(parsed.followUpSuggestions)
        ? parsed.followUpSuggestions.slice(0, 4)
        : [],
      recommendedProducts,
      comparison,
      craftSpotlight,
      customizationHandoff,
      orderBriefs,
      providerUsed,
      modelUsed,
    });
  } catch (error) {
    const err = formatAiServiceError(
      error,
      'RUPANTARA SAATHI could not connect to the AI provider right now. Please retry.'
    );
    res.status(err.status).json({ error: err.message, code: err.code });
  }
});

// ========================
// VITE DEV / PROD SERVING
// ========================
async function startServer() {
  const isProd =
    process.env.NODE_ENV === 'production' || process.env.npm_lifecycle_event === 'start';

  // Never expose server-only persistence files over HTTP
  app.use((req, res, next) => {
    const p = req.path.toLowerCase();
    if (
      p.includes('server-accounts.json') ||
      p.includes('server-catalog.json') ||
      p.includes('.rupantara-store.json') ||
      p.includes('.rupantara-session.key')
    ) {
      res.status(404).end();
      return;
    }
    next();
  });

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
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

  await hydratePublicArtisansFromFirestore();
  await hydratePublicCatalogFromFirestore();

  // Hydrate persistent public data from Supabase when configured and tables exist
  if (isServerSupabaseConfigured()) {
    const sbData = await fetchPublicDataFromSupabase();
    let sbChanged = false;
    for (const c of sbData.crafts) {
      if (isCraftDeleted(store, c.id)) continue;
      if (!store.crafts.some((x) => x.id === c.id)) {
        store.crafts.push(c);
        sbChanged = true;
      }
    }
    for (const a of sbData.artisans) {
      if (!store.artisans.some((x) => x.id === a.id)) {
        store.artisans.unshift(a);
        sbChanged = true;
      }
    }
    for (const sp of sbData.studentProfiles) {
      if (!store.studentProfiles.some((x) => x.id === sp.id)) {
        store.studentProfiles.unshift(sp);
        sbChanged = true;
      }
    }
    for (const p of sbData.products) {
      if (isProductDeleted(store, p.id)) continue;
      const idx = store.products.findIndex((x) => x.id === p.id);
      if (idx < 0) {
        normalizeProductGallery(p);
        store.products.unshift(p);
        sbChanged = true;
      } else {
        const merged = { ...store.products[idx], ...p };
        if (JSON.stringify(merged) !== JSON.stringify(store.products[idx])) {
          store.products[idx] = merged;
          sbChanged = true;
        }
      }
    }
    for (const proj of sbData.studentProjects) {
      if (!store.craftLoopProjects.some((x) => x.id === proj.id)) {
        store.craftLoopProjects.unshift(proj);
        sbChanged = true;
      }
    }
    for (const kp of sbData.passports) {
      if (!store.passports.some((x) => x.id === kp.id)) {
        store.passports.unshift(kp);
        sbChanged = true;
      }
    }
    if (sbChanged) {
      saveStore(store);
    }

    // Auto-confirm any unconfirmed Supabase Auth users & hydrate their profiles into store
    await syncSupabaseAccountsIntoStore().catch(() => undefined);
  }

  // Re-link any persisted non-demo accounts & catalog products/crafts after Firestore & Supabase hydration
  let postHydrationChanged = false;
  if (mergePersistedAccounts(store)) postHydrationChanged = true;
  if (mergePersistedCatalog(store)) postHydrationChanged = true;
  if (postHydrationChanged) {
    saveStore(store);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`RUPANTARA server running at http://0.0.0.0:${PORT}`);
  });
}

startServer();
