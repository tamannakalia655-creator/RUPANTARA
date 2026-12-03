import crypto from 'crypto';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type {
  AccountStatus,
  ArtisanCustomizationRequest,
  ArtisanProfile,
  CraftHeritage,
  CraftLoopCommunityProject,
  CraftPassport,
  CustomizationConfig,
  Order,
  Product,
  StudentCreatorProfile,
  UserRole,
} from '../types';

export const SUPABASE_REQUIRED_TABLES = [
  'profiles',
  'crafts',
  'products',
  'orders',
  'customizations',
  'customization_requests',
  'student_projects',
  'craft_passports',
] as const;

export const SUPABASE_STORAGE_BUCKETS = [
  'product-images',
  'customization-references',
  'craftloop-references',
  'kalamorph-designs',
] as const;

export type SupabaseTableName = (typeof SUPABASE_REQUIRED_TABLES)[number];
export type SupabaseStorageBucket = (typeof SUPABASE_STORAGE_BUCKETS)[number];

export interface SupabaseSchemaHealth {
  configured: boolean;
  serviceRoleConfigured: boolean;
  serviceRoleValid: boolean;
  mailerAutoconfirm: boolean | null;
  urlHost: string | null;
  allTablesReady: boolean;
  allBucketsReady: boolean;
  tables: Record<SupabaseTableName, { exists: boolean; error?: string }>;
  buckets: Record<SupabaseStorageBucket, { exists: boolean; error?: string }>;
  migrationFile: string;
}

export interface VerifiedSupabaseSession {
  uid: string;
  email: string;
  emailConfirmed: boolean;
  displayName: string;
  provider: 'password' | 'google';
  appMetadataRole?: UserRole;
  createdAt: string;
  profile: Record<string, unknown> | null;
  profileError?: string;
  schemaMissing?: boolean;
}

function normalizeSupabaseUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  try {
    return new URL(trimmed).origin;
  } catch {
    return trimmed.replace(/\/(rest|auth|storage|realtime)\/v1\/?.*$/i, '').replace(/\/+$/, '');
  }
}

function getSupabaseUrl(): string {
  return normalizeSupabaseUrl(String(process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || ''));
}

function getSupabasePublishableKey(): string {
  return String(
    process.env.SUPABASE_PUBLISHABLE_KEY ||
      process.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
      process.env.SUPABASE_ANON_KEY ||
      process.env.VITE_SUPABASE_ANON_KEY ||
      ''
  ).trim();
}

function getSupabaseServiceRoleKey(): string {
  return String(process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
}

export function getSupabaseRootAdminEmail(): string {
  return String(process.env.SUPABASE_ROOT_ADMIN_EMAIL || 'tamannakalia745@gmail.com')
    .trim()
    .toLowerCase();
}

export function isServerSupabaseConfigured(): boolean {
  return Boolean(getSupabaseUrl() && getSupabasePublishableKey());
}

export function hasServerSupabaseServiceRole(): boolean {
  return Boolean(getSupabaseUrl() && getSupabaseServiceRoleKey());
}

function isUuid(val?: string | null): boolean {
  return Boolean(val && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val));
}

function isMissingTableCode(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  const code = String(error.code || '');
  const msg = String(error.message || '');
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    msg.includes('Could not find the table') ||
    msg.includes('does not exist')
  );
}

function isInvalidApiKeyError(error: { message?: string } | null): boolean {
  if (!error) return false;
  const msg = String(error.message || '').toLowerCase();
  return (
    msg.includes('invalid api key') ||
    msg.includes('invalid jwt') ||
    msg.includes('jwt malformed') ||
    msg.includes('not allowed')
  );
}

export function getServerSupabaseClient(): SupabaseClient | null {
  const url = getSupabaseUrl();
  const key = getSupabasePublishableKey();
  if (!url || !key) return null;
  return createClient(url, key, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}

export function getUserScopedSupabaseClient(accessToken: string): SupabaseClient | null {
  const url = getSupabaseUrl();
  const key = getSupabasePublishableKey();
  if (!url || !key || !accessToken) return null;
  return createClient(url, key, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
    global: {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    },
  });
}

export function getServerSupabaseAdminClient(): SupabaseClient | null {
  const url = getSupabaseUrl();
  const serviceRoleKey = getSupabaseServiceRoleKey();
  if (!url || !serviceRoleKey) return null;
  return createClient(url, serviceRoleKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}

// Cache service-role validation so an invalid SUPABASE_SERVICE_ROLE_KEY never blocks
// valid user-scoped JWT writes or public publishable-key reads!
let serviceRoleCheckCache: { keySig: string; valid: boolean; checkedAt: number } | null = null;

export async function isVerifiedServiceRoleAvailable(): Promise<boolean> {
  const key = getSupabaseServiceRoleKey();
  const url = getSupabaseUrl();
  if (!url || !key) return false;

  const keySig = crypto.createHash('sha256').update(`${url}:${key}`).digest('hex').slice(0, 16);
  if (
    serviceRoleCheckCache &&
    serviceRoleCheckCache.keySig === keySig &&
    Date.now() - serviceRoleCheckCache.checkedAt < 5 * 60 * 1000
  ) {
    return serviceRoleCheckCache.valid;
  }

  const admin = getServerSupabaseAdminClient();
  if (!admin) return false;
  try {
    const { error } = await admin.auth.admin.listUsers({ page: 1, perPage: 1 });
    const valid = !error;
    serviceRoleCheckCache = { keySig, valid, checkedAt: Date.now() };
    return valid;
  } catch {
    serviceRoleCheckCache = { keySig, valid: false, checkedAt: Date.now() };
    return false;
  }
}

async function getVerifiedSupabaseAdminClient(): Promise<SupabaseClient | null> {
  if (!(await isVerifiedServiceRoleAvailable())) return null;
  return getServerSupabaseAdminClient();
}

async function getWorkingWriteClient(accessToken?: string): Promise<SupabaseClient | null> {
  if (accessToken) {
    return getUserScopedSupabaseClient(accessToken);
  }
  return getVerifiedSupabaseAdminClient();
}

async function getWorkingPublicClient(): Promise<SupabaseClient | null> {
  const verifiedAdmin = await getVerifiedSupabaseAdminClient();
  if (verifiedAdmin) return verifiedAdmin;
  return getServerSupabaseClient();
}

export async function verifySupabaseAccessToken(
  accessToken: string
): Promise<VerifiedSupabaseSession | null> {
  const client = getServerSupabaseClient();
  if (!client || !accessToken) return null;

  const { data, error } = await client.auth.getUser(accessToken);
  if (error || !data.user || !data.user.email) {
    return null;
  }

  const user = data.user;
  const rawEmail = user.email;
  if (!rawEmail) return null;
  const uid = user.id;
  const email = rawEmail.trim().toLowerCase().slice(0, 160);
  const emailConfirmed = Boolean(user.email_confirmed_at);
  const displayName = String(
    user.user_metadata?.full_name ||
      user.user_metadata?.name ||
      email.split('@')[0] ||
      'RUPANTARA Member'
  )
    .trim()
    .slice(0, 120);
  const provider: 'password' | 'google' =
    user.app_metadata?.provider === 'google' ? 'google' : 'password';
  const rawAppRole = String(user.app_metadata?.role || '').trim().toUpperCase();
  const appMetadataRole: UserRole | undefined =
    rawAppRole === 'ADMIN' || rawAppRole === 'ARTISAN' || rawAppRole === 'STUDENT' || rawAppRole === 'BUYER'
      ? (rawAppRole as UserRole)
      : undefined;

  // Read authoritative profile using caller's JWT (obeys PostgreSQL RLS) first;
  // fall back to verified server admin client if RLS/profile row wasn't readable via JWT.
  const userReader = getUserScopedSupabaseClient(accessToken);
  const adminReader = await getVerifiedSupabaseAdminClient();
  let profile: Record<string, unknown> | null = null;
  let profileError: string | undefined;
  let schemaMissing = false;

  if (userReader) {
    const { data: row, error: profileErr } = await userReader
      .from('profiles')
      .select('*')
      .eq('id', uid)
      .maybeSingle();

    if (profileErr) {
      if (isMissingTableCode(profileErr)) {
        schemaMissing = true;
      } else {
        profileError = profileErr.message || String(profileErr.code || 'PROFILE_READ_FAILED');
      }
    } else if (row) {
      profile = row as Record<string, unknown>;
    }
  }

  if (!profile && !schemaMissing && adminReader) {
    const { data: adminRow, error: adminErr } = await adminReader
      .from('profiles')
      .select('*')
      .eq('id', uid)
      .maybeSingle();
    if (adminErr) {
      if (isMissingTableCode(adminErr)) {
        schemaMissing = true;
      }
    } else if (adminRow) {
      profile = adminRow as Record<string, unknown>;
      profileError = undefined;
    }
  }

  return {
    uid,
    email,
    emailConfirmed,
    displayName,
    provider,
    appMetadataRole,
    createdAt: user.created_at || new Date().toISOString(),
    profile,
    profileError,
    schemaMissing,
  };
}

export async function checkSupabaseSchemaHealth(): Promise<SupabaseSchemaHealth> {
  const url = getSupabaseUrl();
  const pubKey = getSupabasePublishableKey();
  const configured = isServerSupabaseConfigured();
  const serviceRoleConfigured = hasServerSupabaseServiceRole();
  const serviceRoleValid = configured ? await isVerifiedServiceRoleAvailable() : false;

  let urlHost: string | null = null;
  if (url) {
    try {
      urlHost = new URL(url).host;
    } catch {
      urlHost = null;
    }
  }

  const tables = Object.fromEntries(
    SUPABASE_REQUIRED_TABLES.map((t) => [
      t,
      { exists: false as boolean, error: undefined as string | undefined },
    ])
  ) as Record<SupabaseTableName, { exists: boolean; error?: string }>;

  const buckets = Object.fromEntries(
    SUPABASE_STORAGE_BUCKETS.map((b) => [
      b,
      { exists: false as boolean, error: undefined as string | undefined },
    ])
  ) as Record<SupabaseStorageBucket, { exists: boolean; error?: string }>;

  if (!configured) {
    return {
      configured: false,
      serviceRoleConfigured,
      serviceRoleValid: false,
      mailerAutoconfirm: null,
      urlHost,
      allTablesReady: false,
      allBucketsReady: false,
      tables,
      buckets,
      migrationFile: 'supabase/migrations/002_rupantara_persistence_and_storage.sql',
    };
  }

  let mailerAutoconfirm: boolean | null = null;
  try {
    const settingsRes = await fetch(`${url}/auth/v1/settings`, {
      headers: { apikey: pubKey },
    });
    if (settingsRes.ok) {
      const settings = (await settingsRes.json()) as { mailer_autoconfirm?: boolean };
      if (typeof settings.mailer_autoconfirm === 'boolean') {
        mailerAutoconfirm = settings.mailer_autoconfirm;
      }
    }
  } catch {
    mailerAutoconfirm = null;
  }

  const activeClient = await getWorkingPublicClient();

  if (activeClient) {
    await Promise.all(
      SUPABASE_REQUIRED_TABLES.map(async (tableName) => {
        const { error } = await activeClient.from(tableName).select('id').limit(1);
        if (!error) {
          tables[tableName] = { exists: true };
        } else if (isMissingTableCode(error)) {
          tables[tableName] = { exists: false, error: 'Table not created yet' };
        } else {
          const code = String(error.code || '');
          if (code === '42501') {
            tables[tableName] = { exists: true };
          } else {
            tables[tableName] = { exists: false, error: error.message || code || 'Unavailable' };
          }
        }
      })
    );

    await Promise.all(
      SUPABASE_STORAGE_BUCKETS.map(async (bucketName) => {
        try {
          const probeRes = await fetch(
            `${url}/storage/v1/object/public/${encodeURIComponent(bucketName)}/__health_probe__`
          );
          const probeText = (await probeRes.text()).toLowerCase();
          if (probeText.includes('bucket not found') || probeText.includes('nosuchbucket')) {
            buckets[bucketName] = { exists: false, error: 'Bucket not created yet' };
          } else {
            buckets[bucketName] = { exists: true };
          }
        } catch {
          buckets[bucketName] = { exists: false, error: 'Storage check unavailable' };
        }
      })
    );
  }

  const allTablesReady = SUPABASE_REQUIRED_TABLES.every((t) => tables[t].exists);
  const allBucketsReady = SUPABASE_STORAGE_BUCKETS.every((b) => buckets[b].exists);
  return {
    configured,
    serviceRoleConfigured,
    serviceRoleValid,
    mailerAutoconfirm,
    urlHost,
    allTablesReady,
    allBucketsReady,
    tables,
    buckets,
    migrationFile: 'supabase/migrations/002_rupantara_persistence_and_storage.sql',
  };
}

export async function uploadImageToSupabaseStorage(params: {
  bucket: SupabaseStorageBucket;
  dataUrl: string;
  userId?: string;
  prefix: string;
  accessToken?: string;
}): Promise<string | null> {
  if (!isServerSupabaseConfigured()) return null;
  const trimmed = String(params.dataUrl || '').trim();
  const match = trimmed.match(/^data:image\/(jpeg|jpg|png|webp);base64,([A-Za-z0-9+/=\s]+)$/i);
  if (!match) return null;

  const extRaw = match[1].toLowerCase();
  const ext = extRaw === 'jpeg' ? 'jpg' : extRaw;
  const contentType = ext === 'jpg' ? 'image/jpeg' : ext === 'png' ? 'image/png' : 'image/webp';
  const buf = Buffer.from(match[2].replace(/\s+/g, ''), 'base64');
  if (buf.length < 32 || buf.length > 6 * 1024 * 1024) return null;

  const client = await getWorkingWriteClient(params.accessToken);
  if (!client) return null;

  const folder = (params.userId || 'shared').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64) || 'shared';
  const safePrefix = params.prefix.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24) || 'img';
  const objectPath = `${folder}/${safePrefix}-${Date.now()}-${crypto.randomBytes(4).toString('hex')}.${ext}`;

  try {
    const { error } = await client.storage.from(params.bucket).upload(objectPath, buf, {
      contentType,
      cacheControl: '31536000',
      upsert: false,
    });
    if (error) {
      return null;
    }
    const { data } = client.storage.from(params.bucket).getPublicUrl(objectPath);
    return data?.publicUrl || null;
  } catch {
    return null;
  }
}

export async function ensureRootAdminProfileInSupabase(params: {
  uid: string;
  email: string;
  fullName: string;
  provider?: 'password' | 'google';
}): Promise<boolean> {
  const adminClient = await getVerifiedSupabaseAdminClient();
  if (!adminClient || !params.uid || !params.email) return false;
  const { error } = await adminClient.from('profiles').upsert(
    {
      id: params.uid,
      full_name: params.fullName.slice(0, 120),
      email: params.email.trim().toLowerCase().slice(0, 160),
      district: 'Baripada, Mayurbhanj',
      role: 'ADMIN',
      account_status: 'ACTIVE',
      auth_provider: params.provider || 'password',
      verified: true,
      is_demo: false,
    },
    { onConflict: 'id' }
  );
  return !error;
}

export async function promoteArtisanProfileInSupabase(params: {
  uid: string;
  email: string;
  fullName: string;
  artisanId: string;
  studioName: string;
  phone?: string;
  district?: string;
  village?: string;
  craftId?: string;
  craftSpecialty?: string;
  experienceYears?: number;
  bio?: string;
  story?: string;
  avatarUrl?: string;
  verified?: boolean;
  provider?: 'password' | 'google';
  adminAccessToken?: string;
}): Promise<boolean> {
  if (!isUuid(params.uid) || !params.email || !params.artisanId) return false;
  const adminClient = await getVerifiedSupabaseAdminClient();
  const writer =
    adminClient ||
    (params.adminAccessToken ? getUserScopedSupabaseClient(params.adminAccessToken) : null);
  if (!writer) return false;

  const { error } = await writer.from('profiles').upsert(
    {
      id: params.uid,
      full_name: params.fullName.slice(0, 120),
      email: params.email.trim().toLowerCase().slice(0, 160),
      phone: (params.phone || '').slice(0, 24),
      district: (params.district || 'Mayurbhanj').slice(0, 80),
      village: (params.village || '').slice(0, 80),
      role: 'ARTISAN',
      account_status: 'ACTIVE',
      auth_provider: params.provider || 'password',
      artisan_id: params.artisanId.slice(0, 128),
      studio_name: params.studioName.slice(0, 140),
      craft_id: (params.craftId || 'sabai-grass').slice(0, 128),
      craft_specialty: (params.craftSpecialty || 'Sabai Grass Craft').slice(0, 120),
      experience_years: Math.max(0, Math.min(100, Math.round(params.experienceYears || 8))),
      verified: Boolean(params.verified ?? true),
      availability_status: 'Available',
      typical_turnaround_days: 10,
      bio: (params.bio || '').slice(0, 1500),
      story: (params.story || '').slice(0, 2000),
      avatar_url: params.avatarUrl && params.avatarUrl.length <= 500 ? params.avatarUrl : null,
      is_demo: false,
    },
    { onConflict: 'id' }
  );

  if (!error && adminClient) {
    await adminClient.auth.admin
      .updateUserById(params.uid, {
        app_metadata: { role: 'ARTISAN' },
      })
      .catch(() => undefined);
  }
  return !error;
}

export async function updateProfileInSupabase(params: {
  uid: string;
  updates: Record<string, unknown>;
  accessToken?: string;
}): Promise<boolean> {
  if (!isUuid(params.uid)) return false;
  const client = await getWorkingWriteClient(params.accessToken);
  if (!client) return false;
  const { error } = await client.from('profiles').update(params.updates).eq('id', params.uid);
  return !error;
}

export async function upsertAdminAuthCredentialsInSupabase(params: {
  email: string;
  password: string;
  fullName?: string;
}): Promise<{
  ok: boolean;
  status: number;
  error?: string;
  userId?: string;
  created?: boolean;
  profilePersisted?: boolean;
}> {
  const adminClient = await getVerifiedSupabaseAdminClient();
  if (!adminClient) {
    return {
      ok: false,
      status: 503,
      error: 'A valid SUPABASE_SERVICE_ROLE_KEY is required on the server to manage admin credentials.',
    };
  }

  const normalizedEmail = params.email.trim().toLowerCase().slice(0, 160);
  const fullName = (params.fullName || 'RUPANTARA Platform Admin').trim().slice(0, 120);

  let existingUserId: string | null = null;
  const { data: listData, error: listErr } = await adminClient.auth.admin.listUsers({
    page: 1,
    perPage: 200,
  });
  if (listErr) {
    return { ok: false, status: 500, error: listErr.message || 'Unable to query Supabase Auth users.' };
  }
  const found = (listData?.users || []).find(
    (u) => (u.email || '').trim().toLowerCase() === normalizedEmail
  );
  if (found) {
    existingUserId = found.id;
  }

  let userId = '';
  let created = false;
  if (existingUserId) {
    const { data: updated, error: updateErr } = await adminClient.auth.admin.updateUserById(
      existingUserId,
      {
        password: params.password,
        email_confirm: true,
        user_metadata: {
          full_name: fullName,
          district: 'Baripada, Mayurbhanj',
        },
        app_metadata: {
          role: 'ADMIN',
        },
      }
    );
    if (updateErr || !updated.user) {
      return {
        ok: false,
        status: 400,
        error: updateErr?.message || 'Could not update admin credentials in Supabase Auth.',
      };
    }
    userId = updated.user.id;
  } else {
    const { data: createdData, error: createErr } = await adminClient.auth.admin.createUser({
      email: normalizedEmail,
      password: params.password,
      email_confirm: true,
      user_metadata: {
        full_name: fullName,
        district: 'Baripada, Mayurbhanj',
      },
      app_metadata: {
        role: 'ADMIN',
      },
    });
    if (createErr || !createdData.user) {
      return {
        ok: false,
        status: 400,
        error: createErr?.message || 'Could not create admin credentials in Supabase Auth.',
      };
    }
    userId = createdData.user.id;
    created = true;
  }

  const profilePersisted = await ensureRootAdminProfileInSupabase({
    uid: userId,
    email: normalizedEmail,
    fullName,
    provider: 'password',
  });

  return {
    ok: true,
    status: created ? 201 : 200,
    userId,
    created,
    profilePersisted,
  };
}

export async function provisionArtisanInSupabase(params: {
  name: string;
  studioName: string;
  email: string;
  password: string;
  district: string;
  village: string;
  craftId: string;
  craftSpecialty: string;
  experienceYears: number;
  bio: string;
  story: string;
  phone: string;
  image?: string;
  verified: boolean;
  existingArtisanId?: string;
  allowUpdateExisting?: boolean;
  adminAccessToken?: string;
}): Promise<{
  ok: boolean;
  status: number;
  error?: string;
  alreadyExists?: boolean;
  fallbackAllowed?: boolean;
  userId?: string;
  artisanId?: string;
  profilePersisted?: boolean;
  emailConfirmed?: boolean;
}> {
  if (!isServerSupabaseConfigured()) {
    return {
      ok: false,
      status: 503,
      fallbackAllowed: true,
      error: 'Supabase is not configured on the server.',
    };
  }

  const normalizedEmail = params.email.trim().toLowerCase().slice(0, 160);
  const adminClient = await getVerifiedSupabaseAdminClient();
  let newUserId = '';
  let emailConfirmed = false;

  if (adminClient) {
    const { data, error } = await adminClient.auth.admin.createUser({
      email: normalizedEmail,
      password: params.password,
      email_confirm: true,
      user_metadata: {
        full_name: params.name,
        phone: params.phone,
        district: params.district,
        role: 'ARTISAN',
      },
      app_metadata: {
        role: 'ARTISAN',
      },
    });
    if (error || !data.user) {
      const msg = String(error?.message || 'Could not create Supabase Auth artisan user.');
      const lower = msg.toLowerCase();
      if (lower.includes('already') || lower.includes('exists') || lower.includes('registered')) {
        if (params.allowUpdateExisting) {
          const { data: listData } = await adminClient.auth.admin.listUsers({ page: 1, perPage: 200 });
          const existing = (listData?.users || []).find(
            (u) => (u.email || '').trim().toLowerCase() === normalizedEmail
          );
          if (existing) {
            const { data: updated, error: updErr } = await adminClient.auth.admin.updateUserById(
              existing.id,
              {
                password: params.password,
                email_confirm: true,
                user_metadata: {
                  ...existing.user_metadata,
                  full_name: params.name,
                  phone: params.phone,
                  district: params.district,
                  role: 'ARTISAN',
                },
                app_metadata: {
                  ...existing.app_metadata,
                  role: 'ARTISAN',
                },
              }
            );
            if (!updErr && updated.user) {
              newUserId = updated.user.id;
              emailConfirmed = true;
            } else {
              return {
                ok: false,
                status: 400,
                fallbackAllowed: true,
                error: updErr?.message || 'Could not update existing artisan credentials in Supabase Auth.',
              };
            }
          }
        }
        if (!newUserId) {
          return {
            ok: false,
            status: 409,
            alreadyExists: true,
            error: 'An account with this email already exists in Supabase Auth.',
          };
        }
      } else {
        return { ok: false, status: 400, fallbackAllowed: true, error: msg };
      }
    } else {
      newUserId = data.user.id;
      emailConfirmed = true;
    }
  } else {
    // Fallback path using ONLY URL + publishable key on an isolated non-persisting server client
    // Admin browser session is NEVER touched or signed out!
    const ephemeralClient = getServerSupabaseClient();
    if (!ephemeralClient) {
      return {
        ok: false,
        status: 503,
        fallbackAllowed: true,
        error: 'Supabase client could not be initialized.',
      };
    }
    const { data, error } = await ephemeralClient.auth.signUp({
      email: normalizedEmail,
      password: params.password,
      options: {
        data: {
          full_name: params.name,
          phone: params.phone,
          district: params.district,
          role: 'ARTISAN',
        },
      },
    });
    if (error || !data.user) {
      const msg = String(error?.message || 'Could not register artisan in Supabase Auth.');
      const lower = msg.toLowerCase();
      if (lower.includes('already') || lower.includes('exists') || lower.includes('registered')) {
        return {
          ok: false,
          status: 409,
          alreadyExists: true,
          fallbackAllowed: Boolean(params.allowUpdateExisting),
          error: 'An account with this email already exists in Supabase Auth.',
        };
      }
      return { ok: false, status: 400, fallbackAllowed: true, error: msg };
    }
    newUserId = data.user.id;
    emailConfirmed = Boolean(data.session);
  }

  const artisanId = params.existingArtisanId || `art-${newUserId.replace(/-/g, '').slice(0, 12)}`;
  const profileWriter =
    adminClient ||
    (params.adminAccessToken ? getUserScopedSupabaseClient(params.adminAccessToken) : null);

  let profilePersisted = false;
  if (profileWriter && newUserId) {
    const { error: upsertErr } = await profileWriter.from('profiles').upsert(
      {
        id: newUserId,
        full_name: params.name.slice(0, 120),
        email: normalizedEmail,
        phone: params.phone.slice(0, 24),
        district: params.district.slice(0, 80),
        village: params.village.slice(0, 80),
        role: 'ARTISAN',
        account_status: 'ACTIVE',
        auth_provider: 'password',
        artisan_id: artisanId,
        studio_name: params.studioName.slice(0, 140),
        craft_id: params.craftId.slice(0, 128),
        craft_specialty: params.craftSpecialty.slice(0, 120),
        experience_years: Math.max(0, Math.min(100, Math.round(params.experienceYears || 8))),
        verified: Boolean(params.verified),
        availability_status: 'Available',
        typical_turnaround_days: 10,
        bio: params.bio.slice(0, 1500),
        story: params.story.slice(0, 2000),
        avatar_url: params.image && params.image.length <= 500 ? params.image : null,
        is_demo: false,
      },
      { onConflict: 'id' }
    );
    profilePersisted = !upsertErr;
  }

  return {
    ok: true,
    status: 201,
    userId: newUserId,
    artisanId,
    profilePersisted,
    emailConfirmed,
  };
}

export async function provisionPublicUserInSupabase(params: {
  role: 'BUYER' | 'STUDENT';
  fullName: string;
  email: string;
  phone: string;
  password: string;
  district: string;
  studentCreatorId?: string;
  college?: string;
  department?: string;
  yearOfStudy?: string;
  craftFocus?: string;
  bio?: string;
  story?: string;
}): Promise<{
  ok: boolean;
  status: number;
  alreadyExists?: boolean;
  fallbackAllowed?: boolean;
  userId?: string;
  profilePersisted?: boolean;
  emailConfirmed?: boolean;
  error?: string;
}> {
  const adminClient = await getVerifiedSupabaseAdminClient();
  if (!adminClient) {
    return {
      ok: false,
      status: 503,
      fallbackAllowed: true,
      error: 'Valid Supabase service role is not configured.',
    };
  }

  const normalizedEmail = params.email.trim().toLowerCase().slice(0, 160);
  const metadata: Record<string, unknown> = {
    full_name: params.fullName.slice(0, 120),
    phone: params.phone.slice(0, 24),
    district: params.district.slice(0, 80),
    role: params.role,
  };
  if (params.role === 'STUDENT') {
    metadata.college = (params.college || 'Mayurbhanj Campus').slice(0, 140);
    metadata.department = (params.department || 'Campus Creative Collective').slice(0, 120);
    metadata.year_of_study = (params.yearOfStudy || '2nd Year').slice(0, 40);
    metadata.craft_focus = (params.craftFocus || 'Handmade Campus Craft').slice(0, 140);
    metadata.bio = (params.bio || '').slice(0, 800);
    metadata.story = (params.story || '').slice(0, 1200);
  }

  const { data, error } = await adminClient.auth.admin.createUser({
    email: normalizedEmail,
    password: params.password,
    email_confirm: true,
    user_metadata: metadata,
    app_metadata: {
      role: params.role,
    },
  });

  if (error || !data.user) {
    const msg = String(error?.message || 'Could not create Supabase account.');
    const lower = msg.toLowerCase();
    if (lower.includes('already') || lower.includes('exists') || lower.includes('registered')) {
      return {
        ok: false,
        status: 409,
        alreadyExists: true,
        error: 'An account with this email already exists. Please sign in instead.',
      };
    }
    return {
      ok: false,
      status: 502,
      fallbackAllowed: true,
      error: msg,
    };
  }

  const uid = data.user.id;
  const studentCreatorId =
    params.role === 'STUDENT'
      ? params.studentCreatorId || `stu-${uid.replace(/-/g, '').slice(0, 12)}`
      : null;

  const { error: profileErr } = await adminClient.from('profiles').upsert(
    {
      id: uid,
      full_name: params.fullName.slice(0, 120),
      email: normalizedEmail,
      phone: params.phone.slice(0, 24),
      district: params.district.slice(0, 80),
      role: params.role,
      account_status: 'ACTIVE',
      auth_provider: 'password',
      student_creator_id: studentCreatorId,
      college: params.role === 'STUDENT' ? (params.college || 'Mayurbhanj Campus').slice(0, 140) : null,
      department:
        params.role === 'STUDENT'
          ? (params.department || 'Campus Creative Collective').slice(0, 120)
          : null,
      year_of_study: params.role === 'STUDENT' ? (params.yearOfStudy || '2nd Year').slice(0, 40) : null,
      craft_focus:
        params.role === 'STUDENT'
          ? (params.craftFocus || 'Handmade Campus Craft').slice(0, 140)
          : null,
      bio: (params.bio || '').slice(0, 1500),
      story: (params.story || '').slice(0, 2000),
      is_demo: false,
    },
    { onConflict: 'id' }
  );

  return {
    ok: true,
    status: 201,
    userId: uid,
    profilePersisted: !profileErr,
    emailConfirmed: true,
  };
}

export interface SyncedSupabaseAccountSummary {
  id: string;
  email: string;
  fullName: string;
  phone: string;
  district: string;
  role: UserRole;
  artisanId?: string;
  studentCreatorId?: string;
  accountStatus: AccountStatus;
  createdAt: string;
  wasUnconfirmed: boolean;
  nowConfirmed: boolean;
  provider: 'password' | 'google';
}

export async function syncAndConfirmSupabaseAuthUsers(): Promise<{
  ok: boolean;
  serviceRoleValid: boolean;
  error?: string;
  totalAuthUsers: number;
  confirmedCount: number;
  profilesCreatedCount: number;
  accounts: SyncedSupabaseAccountSummary[];
  artisans: ArtisanProfile[];
  studentProfiles: StudentCreatorProfile[];
}> {
  const empty = {
    ok: false,
    serviceRoleValid: false,
    totalAuthUsers: 0,
    confirmedCount: 0,
    profilesCreatedCount: 0,
    accounts: [] as SyncedSupabaseAccountSummary[],
    artisans: [] as ArtisanProfile[],
    studentProfiles: [] as StudentCreatorProfile[],
  };

  const adminClient = await getVerifiedSupabaseAdminClient();
  if (!adminClient) {
    return {
      ...empty,
      error: hasServerSupabaseServiceRole()
        ? 'SUPABASE_SERVICE_ROLE_KEY is invalid (rejected by Supabase).'
        : 'SUPABASE_SERVICE_ROLE_KEY is not configured.',
    };
  }

  try {
    const { data: listData, error: listErr } = await adminClient.auth.admin.listUsers({
      page: 1,
      perPage: 200,
    });
    if (listErr) {
      return {
        ...empty,
        error: listErr.message || 'Unable to list Supabase Auth users.',
      };
    }

    const authUsers = listData?.users || [];
    const { data: profileRows } = await adminClient.from('profiles').select('*');
    const profilesById = new Map<string, Record<string, unknown>>();
    for (const row of (profileRows || []) as Array<Record<string, unknown>>) {
      if (row.id) profilesById.set(String(row.id), row);
    }

    const rootAdminEmail = getSupabaseRootAdminEmail();
    let confirmedCount = 0;
    let profilesCreatedCount = 0;
    const accounts: SyncedSupabaseAccountSummary[] = [];
    const artisans: ArtisanProfile[] = [];
    const studentProfiles: StudentCreatorProfile[] = [];

    for (const u of authUsers) {
      const email = String(u.email || '').trim().toLowerCase();
      if (!email) continue;

      const wasUnconfirmed = !u.email_confirmed_at;
      let nowConfirmed = Boolean(u.email_confirmed_at);
      if (wasUnconfirmed) {
        const { error: confirmErr } = await adminClient.auth.admin.updateUserById(u.id, {
          email_confirm: true,
        });
        if (!confirmErr) {
          confirmedCount += 1;
          nowConfirmed = true;
        }
      }

      let profile = profilesById.get(u.id);
      const meta = (u.user_metadata || {}) as Record<string, unknown>;
      const appMeta = (u.app_metadata || {}) as Record<string, unknown>;
      const rawRole = String(profile?.role || appMeta.role || meta.role || '').toUpperCase();
      const role: UserRole =
        email === rootAdminEmail
          ? 'ADMIN'
          : rawRole === 'ADMIN' || rawRole === 'ARTISAN' || rawRole === 'STUDENT' || rawRole === 'BUYER'
            ? (rawRole as UserRole)
            : 'BUYER';
      const fullName = String(
        profile?.full_name || meta.full_name || meta.name || email.split('@')[0] || 'RUPANTARA Member'
      )
        .trim()
        .slice(0, 120);
      const phone = String(profile?.phone || meta.phone || '').trim().slice(0, 24);
      const district = String(profile?.district || meta.district || 'Mayurbhanj, Odisha')
        .trim()
        .slice(0, 80);
      const provider: 'password' | 'google' = appMeta.provider === 'google' ? 'google' : 'password';
      const artisanId =
        typeof profile?.artisan_id === 'string' && profile.artisan_id
          ? profile.artisan_id
          : role === 'ARTISAN'
            ? `art-${u.id.replace(/-/g, '').slice(0, 12)}`
            : undefined;
      const studentCreatorId =
        typeof profile?.student_creator_id === 'string' && profile.student_creator_id
          ? profile.student_creator_id
          : role === 'STUDENT'
            ? `stu-${u.id.replace(/-/g, '').slice(0, 12)}`
            : undefined;

      if (!profile) {
        const insertPayload: Record<string, unknown> = {
          id: u.id,
          full_name: fullName,
          email,
          phone,
          district,
          role,
          account_status: 'ACTIVE',
          auth_provider: provider,
          artisan_id: artisanId || null,
          student_creator_id: studentCreatorId || null,
          college: role === 'STUDENT' ? String(meta.college || 'Mayurbhanj Campus').slice(0, 140) : null,
          department:
            role === 'STUDENT'
              ? String(meta.department || 'Campus Creative Collective').slice(0, 120)
              : null,
          year_of_study: role === 'STUDENT' ? String(meta.year_of_study || '2nd Year').slice(0, 40) : null,
          craft_focus:
            role === 'STUDENT'
              ? String(meta.craft_focus || 'Handmade Campus Craft').slice(0, 140)
              : null,
          bio: String(meta.bio || '').slice(0, 1500),
          story: String(meta.story || '').slice(0, 2000),
          is_demo: false,
        };
        const { data: createdProfile, error: insErr } = await adminClient
          .from('profiles')
          .upsert(insertPayload, { onConflict: 'id' })
          .select('*')
          .maybeSingle();
        if (!insErr && createdProfile) {
          profile = createdProfile as Record<string, unknown>;
          profilesCreatedCount += 1;
        }
      }

      const accountStatus: AccountStatus =
        profile?.account_status === 'SUSPENDED' ? 'SUSPENDED' : 'ACTIVE';
      const createdAt = String(profile?.created_at || u.created_at || new Date().toISOString());

      accounts.push({
        id: u.id,
        email,
        fullName,
        phone,
        district,
        role,
        artisanId,
        studentCreatorId,
        accountStatus,
        createdAt,
        wasUnconfirmed,
        nowConfirmed,
        provider,
      });

      if (role === 'ARTISAN' && artisanId) {
        artisans.push({
          id: artisanId,
          userId: u.id,
          name: fullName,
          studioName: String(profile?.studio_name || fullName).slice(0, 140),
          craftId: String(profile?.craft_id || 'sabai-grass'),
          craftSpecialty: String(profile?.craft_specialty || 'Sabai Grass Craft'),
          district,
          village: String(profile?.village || `${district} Craft Cluster`),
          experienceYears: Number(profile?.experience_years || 8),
          bio: String(profile?.bio || ''),
          story: String(profile?.story || profile?.bio || ''),
          image: String(profile?.avatar_url || '/src/assets/images/sabai_grass_craft_mayurbhanj.jpg'),
          verified: Boolean(profile?.verified ?? true),
          isDemo: Boolean(profile?.is_demo ?? false),
          email,
          phone,
          accountStatus,
          createdAt,
          availabilityStatus:
            (profile?.availability_status as ArtisanProfile['availabilityStatus']) || 'Available',
          typicalTurnaroundDays: Number(profile?.typical_turnaround_days || 10),
        });
      } else if (role === 'STUDENT' && studentCreatorId) {
        const college = String(profile?.college || meta.college || 'Mayurbhanj Campus').slice(0, 140);
        studentProfiles.push({
          id: studentCreatorId,
          userId: u.id,
          fullName,
          email,
          phone,
          college,
          department: String(profile?.department || meta.department || 'Campus Creative Collective').slice(0, 120),
          yearOfStudy: String(profile?.year_of_study || meta.year_of_study || '2nd Year').slice(0, 40),
          district,
          craftFocus: String(profile?.craft_focus || meta.craft_focus || 'Handmade Campus Craft').slice(0, 140),
          bio: String(profile?.bio || meta.bio || `Student creator from ${college}.`).slice(0, 800),
          story: String(profile?.story || meta.story || `Creating handmade campus crafts at ${college}.`).slice(0, 1200),
          avatar: String(
            profile?.avatar_url || '/src/assets/images/campus_student_collective_crafts_1795658426760.jpg'
          ),
          joinedAt: createdAt,
          accountStatus,
          isDemo: Boolean(profile?.is_demo ?? false),
        });
      }
    }

    return {
      ok: true,
      serviceRoleValid: true,
      totalAuthUsers: authUsers.length,
      confirmedCount,
      profilesCreatedCount,
      accounts,
      artisans,
      studentProfiles,
    };
  } catch (err) {
    return {
      ...empty,
      error: err instanceof Error ? err.message : 'Failed to sync Supabase Auth users.',
    };
  }
}

export async function upsertCraftInSupabase(
  craft: CraftHeritage,
  accessToken?: string
): Promise<boolean> {
  const client = await getWorkingWriteClient(accessToken);
  if (!client) return false;
  const { error } = await client.from('crafts').upsert(
    {
      id: craft.id,
      name: craft.name.slice(0, 120),
      subtitle: (craft.subtitle || '').slice(0, 200),
      district: (craft.district || 'Mayurbhanj').slice(0, 80),
      region_coordinates: craft.regionCoordinates || { x: 50, y: 50 },
      craft_type: craft.craftType,
      material: (craft.material || '').slice(0, 200),
      art_category: craft.artCategory,
      primary_image: (craft.image || '').slice(0, 500),
      images: (craft.images || (craft.image ? [craft.image] : [])).slice(0, 24),
      image_gallery: craft.imageGallery || [],
      image_alt: (craft.imageAlt || '').slice(0, 240),
      summary: (craft.summary || '').slice(0, 2500),
      historical_background: (craft.historicalBackground || '').slice(0, 4000),
      cultural_significance: (craft.culturalSignificance || '').slice(0, 4000),
      materials_used: craft.materialsUsed || [],
      production_techniques: craft.productionTechniques || [],
      traditional_motifs: craft.traditionalMotifs || [],
      contemporary_application: (craft.contemporaryApplication || '').slice(0, 2000),
      verified_note: (craft.verifiedNote || '').slice(0, 1000),
      community_context: (craft.communityContext || '').slice(0, 2000),
      passport_id: (craft.passportId || '').slice(0, 128),
      voice_descriptions: craft.voiceDescriptions || {},
      voice_script_overrides: craft.voiceScriptOverrides || {},
      verified_heritage: true,
    },
    { onConflict: 'id' }
  );
  return !error;
}

export async function upsertProductInSupabase(
  product: Product,
  creatorUserId?: string,
  accessToken?: string
): Promise<{ ok: boolean; error?: string }> {
  const client = await getWorkingWriteClient(accessToken);
  if (!client) return { ok: false, error: 'Supabase write client unavailable' };

  const baseRow = {
    id: product.id,
    name: product.name.slice(0, 160),
    price: product.price,
    category: product.category,
    craft_id: product.craftId,
    craft_name: (product.craftName || '').slice(0, 120),
    creator_user_id: isUuid(creatorUserId) ? creatorUserId : null,
    creator_type: product.creatorType || 'ARTISAN',
    artisan_id: (product.artisanId || '').slice(0, 128),
    artisan_name: (product.artisanName || '').slice(0, 140),
    student_creator_id: product.studentCreatorId || null,
    student_creator_name: product.studentCreatorName || null,
    student_college: product.studentCollege || null,
    district: (product.district || 'Mayurbhanj').slice(0, 80),
    verified_origin_location: (product.verifiedOriginLocation || '').slice(0, 160),
    rating: product.rating || 4.8,
    review_count: product.reviewCount || 0,
    images: (product.images || []).slice(0, 24),
    image_gallery: product.imageGallery || [],
    image_alt: (product.imageAlt || '').slice(0, 240),
    description: (product.description || '').slice(0, 3000),
    materials: (product.materials || '').slice(0, 1000),
    manufacturing_details: (product.manufacturingDetails || '').slice(0, 2000),
    cultural_story: (product.culturalStory || '').slice(0, 2500),
    available_colors: product.availableColors || [],
    available_sizes: product.availableSizes || [],
    stock: Math.max(0, Math.min(10000, Math.round(product.stock || 0))),
    customizable: Boolean(product.customizable),
    customizable_product_type: product.customizableProductType || null,
    delivery_estimate: (product.deliveryEstimate || '5–7 business days').slice(0, 80),
    approval_status: product.approvalStatus || 'APPROVED',
    featured: Boolean(product.featured),
    is_demo_listing: Boolean(product.isDemoListing),
    voice_descriptions: product.voiceDescriptions || {},
    voice_script_overrides: product.voiceScriptOverrides || {},
  };

  let { error } = await client.from('products').upsert(baseRow, { onConflict: 'id' });
  // If 001 RLS requires approval_status = 'PENDING' on insert (before 002 migration runs), retry with PENDING
  if (error && (String(error.code) === '42501' || String(error.message || '').includes('row-level security'))) {
    const retry = await client
      .from('products')
      .upsert({ ...baseRow, approval_status: 'PENDING', featured: false }, { onConflict: 'id' });
    error = retry.error;
  }
  return error ? { ok: false, error: error.message } : { ok: true };
}

export async function deleteProductInSupabase(
  productId: string,
  accessToken?: string
): Promise<boolean> {
  const client = await getWorkingWriteClient(accessToken);
  if (!client) return false;
  const { error } = await client.from('products').delete().eq('id', productId);
  return !error;
}

export async function upsertOrderInSupabase(
  order: Order,
  artisanUserIds: string[],
  accessToken?: string
): Promise<{ ok: boolean; error?: string }> {
  const client = await getWorkingWriteClient(accessToken);
  if (!client) return { ok: false, error: 'Supabase write client unavailable' };
  if (!isUuid(order.buyerId)) return { ok: false, error: 'Buyer ID is not a Supabase UUID' };

  const validArtisanUuids = artisanUserIds.filter((id) => isUuid(id));
  const { error } = await client.from('orders').upsert(
    {
      id: order.id,
      order_number: order.orderNumber,
      buyer_id: order.buyerId,
      buyer_name: order.buyerName.slice(0, 120),
      buyer_email: order.buyerEmail.slice(0, 160),
      items: order.items,
      artisan_ids: order.artisanIds || [],
      artisan_user_ids: validArtisanUuids,
      student_creator_ids: order.studentCreatorIds || [],
      subtotal: order.subtotal,
      shipping_fee: order.shippingFee,
      total_amount: order.totalAmount,
      status: order.status,
      shipping_address: order.shippingAddress,
      payment_method: order.paymentMethod,
      is_demo_checkout: Boolean(order.isDemoCheckout),
    },
    { onConflict: 'id' }
  );
  return error ? { ok: false, error: error.message } : { ok: true };
}

export async function upsertCustomizationRequestInSupabase(
  req: ArtisanCustomizationRequest,
  artisanUserId?: string,
  accessToken?: string
): Promise<{ ok: boolean; table?: string; error?: string }> {
  const client = await getWorkingWriteClient(accessToken);
  if (!client) return { ok: false, error: 'Supabase write client unavailable' };
  if (!isUuid(req.buyerId)) return { ok: false, error: 'Buyer ID is not a Supabase UUID' };

  const normalizedStatus =
    req.status === 'PENDING_REVIEW'
      ? 'Pending'
      : req.status === 'ACCEPTED'
        ? 'Accepted'
        : req.status === 'COMPLETED'
          ? 'Completed'
          : req.status === 'IN_DISCUSSION'
            ? 'Modification Requested'
            : req.status;

  const dedicatedRow = {
    id: req.id,
    request_number: req.requestNumber,
    buyer_id: req.buyerId,
    buyer_name: req.buyerName.slice(0, 120),
    buyer_email: req.buyerEmail.slice(0, 160),
    artisan_id: req.artisanId,
    artisan_user_id: isUuid(artisanUserId) ? artisanUserId : null,
    artisan_name: req.artisanName.slice(0, 140),
    product_id: req.productId || null,
    product_name: (req.productName || '').slice(0, 160),
    product_category: (req.productCategory || '').slice(0, 80),
    product_type: req.productType,
    design_title: req.designTitle.slice(0, 180),
    craft_inspiration: req.craftInspiration.slice(0, 160),
    customization_description: req.designDescription.slice(0, 3000),
    material_preferences: (req.materialPreferences || '').slice(0, 500),
    color_preferences: (req.colorPreferences || '').slice(0, 500),
    size_specifications: (req.sizeSpecifications || '').slice(0, 500),
    reference_image_url: req.referenceImageUrl || null,
    generated_image_url: req.generatedImageUrl || null,
    image_preference: req.imagePreference || 'Studio Product',
    estimated_price: req.estimatedPrice || 0,
    requested_budget: req.requestedBudget ?? null,
    proposed_price: req.proposedPrice ?? null,
    agreed_price: req.agreedPrice ?? null,
    preferred_completion_date: req.preferredCompletionDate || '',
    proposed_completion_date: req.proposedCompletionDate || '',
    committed_completion_date: req.committedCompletionDate || '',
    expected_production_days: req.expectedProductionDays ?? null,
    production_progress: req.productionProgress ?? 0,
    artisan_confirmed_feasibility: Boolean(req.artisanConfirmedFeasibility),
    buyer_approved_terms: Boolean(req.buyerApprovedTerms),
    buyer_notes: (req.buyerNotes || '').slice(0, 2000),
    artisan_reply: (req.artisanReply || '').slice(0, 2000),
    rejection_reason: (req.rejectionReason || '').slice(0, 1000),
    status: normalizedStatus,
    passport_requested: Boolean(req.passportRequested),
    passport_id: req.passportId || null,
    history: req.history || [],
    completed_at: req.completedAt || null,
  };

  // Write to dedicated customization_requests table first (Migration 002)
  const { error: reqTableErr } = await client
    .from('customization_requests')
    .upsert(dedicatedRow, { onConflict: 'id' });
  if (!reqTableErr) {
    return { ok: true, table: 'customization_requests' };
  }

  // Fallback seamlessly to public.customizations (Migration 001) if 002 hasn't been executed yet
  const legacyRow = {
    ...dedicatedRow,
    record_type: 'REQUEST',
    design_description: dedicatedRow.customization_description,
  };
  delete (legacyRow as Record<string, unknown>).customization_description;

  const { error: legacyErr } = await client
    .from('customizations')
    .upsert(legacyRow, { onConflict: 'id' });
  if (!legacyErr) {
    return { ok: true, table: 'customizations' };
  }
  return { ok: false, error: legacyErr.message || reqTableErr.message };
}

export async function upsertSavedCustomizationInSupabase(
  config: CustomizationConfig,
  buyerId: string,
  buyerName: string,
  buyerEmail: string,
  accessToken?: string
): Promise<boolean> {
  const client = await getWorkingWriteClient(accessToken);
  if (!client || !isUuid(buyerId)) return false;

  const id = config.id || `cust-${Date.now()}`;
  const { error } = await client.from('customizations').upsert(
    {
      id,
      record_type: 'DESIGN',
      buyer_id: buyerId,
      buyer_name: buyerName.slice(0, 120),
      buyer_email: buyerEmail.slice(0, 160),
      product_id: config.baseProductId || null,
      product_type: config.productType,
      design_title: (config.name || 'Custom Craft Design').slice(0, 180),
      craft_inspiration: (config.craftInspiration || config.artStyle || '').slice(0, 160),
      design_description: (config.notes || config.designPrompt || '').slice(0, 3000),
      art_style: config.artStyle,
      color_combination: config.colorCombination,
      placement: config.placement,
      motif_density: config.motifDensity,
      generated_image_url: config.generatedImageUrl || null,
      image_preference: config.imagePreference || 'Studio Product',
      design_prompt: (config.designPrompt || '').slice(0, 2000),
      estimated_price: config.finalPrice || config.basePrice || 0,
      status: 'Saved',
    },
    { onConflict: 'id' }
  );
  return !error;
}

export async function upsertStudentProjectInSupabase(
  project: CraftLoopCommunityProject,
  studentUid?: string,
  accessToken?: string
): Promise<{ ok: boolean; error?: string }> {
  const client = await getWorkingWriteClient(accessToken);
  if (!client) return { ok: false, error: 'Supabase write client unavailable' };
  const uid = studentUid || project.authorUserId || project.authorId;
  if (!isUuid(uid)) return { ok: false, error: 'Author ID is not a Supabase UUID' };

  const baseRow = {
    id: project.id,
    student_id: uid,
    author_name: project.authorName.slice(0, 120),
    author_role: project.authorRole === 'GUEST' ? 'STUDENT' : project.authorRole,
    district: (project.district || 'Mayurbhanj').slice(0, 80),
    title: project.title.slice(0, 160),
    source_material: project.sourceMaterial.slice(0, 200),
    output_product: (project.outputProduct || '').slice(0, 160),
    description: project.description.slice(0, 3000),
    steps: project.steps || [],
    image_url: project.imageUrl || project.image || null,
    is_public: true,
  };

  const extendedRow = {
    ...baseRow,
    creative_reuse_directions: project.steps || [],
    reference_image_url: project.imageUrl || project.image || null,
  };

  let { error } = await client.from('student_projects').upsert(extendedRow, { onConflict: 'id' });
  if (error && String(error.message || '').includes('column')) {
    const retry = await client.from('student_projects').upsert(baseRow, { onConflict: 'id' });
    error = retry.error;
  }
  return error ? { ok: false, error: error.message } : { ok: true };
}

export async function upsertPassportInSupabase(
  passport: CraftPassport,
  artisanUserId?: string,
  buyerId?: string,
  accessToken?: string
): Promise<{ ok: boolean; error?: string }> {
  const client = await getWorkingWriteClient(accessToken);
  if (!client) return { ok: false, error: 'Supabase write client unavailable' };

  const { error } = await client.from('craft_passports').upsert(
    {
      id: passport.id,
      accession_code: passport.accessionCode.slice(0, 80),
      craft_id: passport.craftId.slice(0, 128),
      craft_name: passport.craftName.slice(0, 200),
      origin_district: (passport.originDistrict || 'Mayurbhanj').slice(0, 160),
      state: (passport.state || 'Odisha, India').slice(0, 80),
      cultural_history: (passport.culturalHistory || '').slice(0, 4000),
      materials: passport.materials || [],
      traditional_methods: passport.traditionalMethods || [],
      associated_motifs: passport.associatedMotifs || [],
      artisan_studio_name: (passport.artisanStudioName || '').slice(0, 160),
      issued_by_artisan_id: passport.issuedByArtisanId || null,
      artisan_user_id: isUuid(artisanUserId) ? artisanUserId : null,
      buyer_id: isUuid(buyerId) ? buyerId : null,
      linked_product_ids: passport.linkedProductIds || [],
      linked_order_id: passport.linkedOrderId || null,
      linked_customization_request_id: passport.linkedCustomizationRequestId || null,
      product_photo_url: passport.productPhotoUrl || null,
      physical_product_verified: Boolean(passport.physicalProductVerified ?? true),
      verification_url: (passport.verificationUrl || `/passport/${passport.id}`).slice(0, 240),
      record_classification: (
        passport.recordClassification || 'Verified Artisan Product Passport'
      ).slice(0, 120),
      verified_claims: passport.verifiedClaims || [],
      needs_verification: passport.needsVerification || [],
      issued_at: passport.issuedAt || new Date().toISOString(),
      completed_date: passport.completedDate || '',
      last_updated: passport.lastUpdated || '',
    },
    { onConflict: 'id' }
  );
  return error ? { ok: false, error: error.message } : { ok: true };
}

function mapProductRow(r: Record<string, unknown>): Product {
  const imgs = Array.isArray(r.images) ? (r.images as string[]).filter(Boolean) : [];
  const imageUrl = typeof r.image_url === 'string' && r.image_url ? r.image_url : '';
  const mergedImages = imgs.length > 0 ? imgs : imageUrl ? [imageUrl] : [];
  return {
    id: String(r.id),
    name: String(r.name || r.product_name || ''),
    price: Number(r.price || 0),
    category: String(r.category || 'Sabai Grass Craft') as Product['category'],
    craftId: String(r.craft_id || 'sabai-grass'),
    craftName: String(r.craft_name || ''),
    artisanId: String(r.artisan_id || ''),
    artisanName: String(r.artisan_name || ''),
    district: String(r.district || 'Mayurbhanj'),
    verifiedOriginLocation: r.verified_origin_location ? String(r.verified_origin_location) : undefined,
    creatorType: (r.creator_type === 'STUDENT' ? 'STUDENT' : 'ARTISAN') as 'ARTISAN' | 'STUDENT',
    studentCreatorId: r.student_creator_id ? String(r.student_creator_id) : undefined,
    studentCreatorName: r.student_creator_name ? String(r.student_creator_name) : undefined,
    studentCollege: r.student_college ? String(r.student_college) : undefined,
    rating: Number(r.rating || 4.8),
    reviewCount: Number(r.review_count || 0),
    images: mergedImages,
    imageGallery: Array.isArray(r.image_gallery) ? (r.image_gallery as Product['imageGallery']) : undefined,
    imageAlt: r.image_alt ? String(r.image_alt) : undefined,
    description: String(r.description || ''),
    materials: String(r.materials || ''),
    manufacturingDetails: String(r.manufacturing_details || ''),
    culturalStory: String(r.cultural_story || ''),
    availableColors: Array.isArray(r.available_colors) ? (r.available_colors as string[]) : [],
    availableSizes: Array.isArray(r.available_sizes) ? (r.available_sizes as string[]) : [],
    stock: Number(r.stock || 0),
    customizable: Boolean(r.customizable),
    customizableProductType: r.customizable_product_type
      ? (String(r.customizable_product_type) as Product['customizableProductType'])
      : undefined,
    deliveryEstimate: String(r.delivery_estimate || '5–7 business days'),
    approvalStatus: (r.approval_status as Product['approvalStatus']) || 'APPROVED',
    featured: Boolean(r.featured),
    isDemoListing: Boolean(r.is_demo_listing),
    createdAt: String(r.created_at || new Date().toISOString()),
    voiceDescriptions: (r.voice_descriptions as Product['voiceDescriptions']) || undefined,
    voiceScriptOverrides: (r.voice_script_overrides as Product['voiceScriptOverrides']) || undefined,
    contentUpdatedAt: r.updated_at ? String(r.updated_at) : undefined,
  };
}

function mapOrderRow(r: Record<string, unknown>): Order {
  return {
    id: String(r.id),
    orderNumber: String(r.order_number || r.id),
    buyerId: String(r.buyer_id || ''),
    buyerName: String(r.buyer_name || ''),
    buyerEmail: String(r.buyer_email || ''),
    items: Array.isArray(r.items) ? (r.items as Order['items']) : [],
    artisanIds: Array.isArray(r.artisan_ids) ? (r.artisan_ids as string[]) : [],
    studentCreatorIds: Array.isArray(r.student_creator_ids) ? (r.student_creator_ids as string[]) : [],
    subtotal: Number(r.subtotal || 0),
    shippingFee: Number(r.shipping_fee || 0),
    totalAmount: Number(r.total_amount || 0),
    status: (r.status as Order['status']) || 'Placed',
    shippingAddress: (r.shipping_address as Order['shippingAddress']) || {
      fullName: String(r.buyer_name || ''),
      phone: '',
      addressLine: '',
      city: 'Baripada',
      state: 'Odisha',
      pincode: '757001',
    },
    paymentMethod: (r.payment_method as Order['paymentMethod']) || 'Demo UPI',
    isDemoCheckout: Boolean(r.is_demo_checkout),
    createdAt: String(r.created_at || new Date().toISOString()),
    updatedAt: String(r.updated_at || r.created_at || new Date().toISOString()),
  };
}

function mapCustomizationRequestRow(r: Record<string, unknown>): ArtisanCustomizationRequest {
  return {
    id: String(r.id),
    requestNumber: String(r.request_number || r.id),
    buyerId: r.buyer_id ? String(r.buyer_id) : undefined,
    buyerName: String(r.buyer_name || ''),
    buyerEmail: String(r.buyer_email || ''),
    artisanId: String(r.artisan_id || ''),
    artisanName: String(r.artisan_name || ''),
    productId: r.product_id ? String(r.product_id) : undefined,
    productName: r.product_name ? String(r.product_name) : undefined,
    productCategory: r.product_category
      ? (String(r.product_category) as ArtisanCustomizationRequest['productCategory'])
      : undefined,
    productType: (String(r.product_type || 'Saree') as ArtisanCustomizationRequest['productType']),
    designTitle: String(r.design_title || 'Custom Heritage Concept'),
    craftInspiration: String(r.craft_inspiration || ''),
    designDescription: String(r.customization_description ?? r.design_description ?? ''),
    materialPreferences: r.material_preferences ? String(r.material_preferences) : undefined,
    colorPreferences: r.color_preferences ? String(r.color_preferences) : undefined,
    sizeSpecifications: r.size_specifications ? String(r.size_specifications) : undefined,
    referenceImageUrl: r.reference_image_url ? String(r.reference_image_url) : undefined,
    generatedImageUrl: r.generated_image_url ? String(r.generated_image_url) : undefined,
    imagePreference: r.image_preference
      ? (String(r.image_preference) as ArtisanCustomizationRequest['imagePreference'])
      : undefined,
    estimatedPrice: Number(r.estimated_price || 0),
    requestedBudget: r.requested_budget != null ? Number(r.requested_budget) : undefined,
    proposedPrice: r.proposed_price != null ? Number(r.proposed_price) : undefined,
    agreedPrice: r.agreed_price != null ? Number(r.agreed_price) : undefined,
    preferredCompletionDate: r.preferred_completion_date ? String(r.preferred_completion_date) : undefined,
    proposedCompletionDate: r.proposed_completion_date ? String(r.proposed_completion_date) : undefined,
    committedCompletionDate: r.committed_completion_date ? String(r.committed_completion_date) : undefined,
    expectedProductionDays:
      r.expected_production_days != null ? Number(r.expected_production_days) : undefined,
    productionProgress: r.production_progress != null ? Number(r.production_progress) : 0,
    artisanConfirmedFeasibility: Boolean(r.artisan_confirmed_feasibility),
    buyerApprovedTerms: Boolean(r.buyer_approved_terms),
    buyerNotes: r.buyer_notes ? String(r.buyer_notes) : undefined,
    artisanReply: r.artisan_reply ? String(r.artisan_reply) : undefined,
    rejectionReason: r.rejection_reason ? String(r.rejection_reason) : undefined,
    status: (String(r.status || 'Pending') as ArtisanCustomizationRequest['status']),
    passportRequested: Boolean(r.passport_requested),
    passportId: r.passport_id ? String(r.passport_id) : undefined,
    history: Array.isArray(r.history)
      ? (r.history as ArtisanCustomizationRequest['history'])
      : [],
    completedAt: r.completed_at ? String(r.completed_at) : undefined,
    createdAt: String(r.created_at || new Date().toISOString()),
    updatedAt: String(r.updated_at || r.created_at || new Date().toISOString()),
  };
}

function mapSavedCustomizationRow(r: Record<string, unknown>): CustomizationConfig {
  const finalPrice = Number(r.estimated_price || 1849);
  return {
    id: String(r.id),
    name: String(r.design_title || 'Saved Heritage Design'),
    baseProductId: r.product_id ? String(r.product_id) : undefined,
    productType: (String(r.product_type || 'Saree') as CustomizationConfig['productType']),
    artStyle: (String(r.art_style || 'Saura Tribal Motifs') as CustomizationConfig['artStyle']),
    colorCombination: (String(
      r.color_combination || 'Terracotta & Ivory'
    ) as CustomizationConfig['colorCombination']),
    placement: (String(r.placement || 'Saree Pallu') as CustomizationConfig['placement']),
    motifDensity: (String(r.motif_density || 'Balanced') as CustomizationConfig['motifDensity']),
    basePrice: Math.max(499, finalPrice - 350),
    customizationFee: 350,
    finalPrice,
    notes: String(r.design_description || ''),
    generatedImageUrl: r.generated_image_url ? String(r.generated_image_url) : undefined,
    designPrompt: r.design_prompt ? String(r.design_prompt) : undefined,
    imagePreference: r.image_preference
      ? (String(r.image_preference) as CustomizationConfig['imagePreference'])
      : undefined,
    craftInspiration: r.craft_inspiration ? String(r.craft_inspiration) : undefined,
    approvalStage: 'AI Concept — Pending Artisan Review',
    createdAt: String(r.created_at || new Date().toISOString()),
  };
}

function mapPassportRow(r: Record<string, unknown>): CraftPassport {
  return {
    id: String(r.id),
    accessionCode: String(r.accession_code || r.id),
    craftId: String(r.craft_id || 'sabai-grass'),
    craftName: String(r.craft_name || ''),
    originDistrict: String(r.origin_district || 'Mayurbhanj'),
    state: String(r.state || 'Odisha, India'),
    culturalHistory: String(r.cultural_history || ''),
    materials: Array.isArray(r.materials) ? (r.materials as string[]) : [],
    traditionalMethods: Array.isArray(r.traditional_methods) ? (r.traditional_methods as string[]) : [],
    associatedMotifs: Array.isArray(r.associated_motifs) ? (r.associated_motifs as string[]) : [],
    artisanStudioName: String(r.artisan_studio_name || ''),
    linkedProductIds: Array.isArray(r.linked_product_ids) ? (r.linked_product_ids as string[]) : [],
    linkedOrderId: r.linked_order_id ? String(r.linked_order_id) : undefined,
    linkedCustomizationRequestId: r.linked_customization_request_id
      ? String(r.linked_customization_request_id)
      : undefined,
    issuedByArtisanId: r.issued_by_artisan_id ? String(r.issued_by_artisan_id) : undefined,
    issuedAt: r.issued_at ? String(r.issued_at) : undefined,
    completedDate: r.completed_date ? String(r.completed_date) : undefined,
    productPhotoUrl: r.product_photo_url ? String(r.product_photo_url) : undefined,
    physicalProductVerified: Boolean(r.physical_product_verified ?? true),
    verificationUrl: String(r.verification_url || `/passport/${String(r.id)}`),
    recordClassification: ((): CraftPassport['recordClassification'] => {
      const raw = String(r.record_classification || 'Verified Artisan Product Passport');
      if (
        raw === 'Verified Cultural Heritage' ||
        raw === 'Demonstration Product Record' ||
        raw === 'Verified Artisan Product Passport' ||
        raw === 'Artisan-Verified Physical Craft'
      ) {
        return raw;
      }
      return 'Verified Artisan Product Passport';
    })(),
    lastUpdated: String(r.last_updated || String(r.updated_at || '').slice(0, 10)),
    verifiedClaims: Array.isArray(r.verified_claims) ? (r.verified_claims as string[]) : [],
    needsVerification: Array.isArray(r.needs_verification) ? (r.needs_verification as string[]) : [],
  };
}

export async function fetchPublicDataFromSupabase(): Promise<{
  crafts: CraftHeritage[];
  products: Product[];
  artisans: ArtisanProfile[];
  studentProfiles: StudentCreatorProfile[];
  studentProjects: CraftLoopCommunityProject[];
  passports: CraftPassport[];
}> {
  const empty = {
    crafts: [],
    products: [],
    artisans: [],
    studentProfiles: [],
    studentProjects: [],
    passports: [],
  };
  if (!isServerSupabaseConfigured()) return empty;
  const client = await getWorkingPublicClient();
  if (!client) return empty;

  try {
    const [craftsRes, productsRes, directoryRes, projectsRes, passportsRes] = await Promise.all([
      client.from('crafts').select('*').order('created_at', { ascending: false }),
      client.from('products').select('*').eq('approval_status', 'APPROVED').order('created_at', { ascending: false }),
      client.from('public_creator_directory').select('*').order('created_at', { ascending: false }),
      client.from('student_projects').select('*').eq('is_public', true).order('created_at', { ascending: false }),
      client.from('craft_passports').select('*').order('created_at', { ascending: false }),
    ]);

    const crafts: CraftHeritage[] = (craftsRes.data || []).map((r: Record<string, unknown>) => ({
      id: String(r.id),
      name: String(r.name || ''),
      subtitle: String(r.subtitle || ''),
      district: String(r.district || 'Mayurbhanj'),
      regionCoordinates: (r.region_coordinates as { x: number; y: number }) || { x: 50, y: 50 },
      craftType: (r.craft_type as CraftHeritage['craftType']) || 'Natural Fibre',
      material: String(r.material || ''),
      artCategory: (r.art_category as CraftHeritage['artCategory']) || 'Tribal Art',
      image: String(r.primary_image || (Array.isArray(r.images) ? r.images[0] : '') || ''),
      images: Array.isArray(r.images) ? (r.images as string[]) : [],
      imageGallery: Array.isArray(r.image_gallery) ? (r.image_gallery as CraftHeritage['imageGallery']) : undefined,
      imageAlt: r.image_alt ? String(r.image_alt) : undefined,
      summary: String(r.summary || ''),
      historicalBackground: String(r.historical_background || ''),
      culturalSignificance: String(r.cultural_significance || ''),
      materialsUsed: Array.isArray(r.materials_used) ? (r.materials_used as string[]) : [],
      productionTechniques: Array.isArray(r.production_techniques) ? (r.production_techniques as string[]) : [],
      traditionalMotifs: Array.isArray(r.traditional_motifs) ? (r.traditional_motifs as string[]) : [],
      contemporaryApplication: String(r.contemporary_application || ''),
      verifiedNote: String(r.verified_note || ''),
      communityContext: String(r.community_context || ''),
      passportId: String(r.passport_id || ''),
      voiceDescriptions: (r.voice_descriptions as CraftHeritage['voiceDescriptions']) || undefined,
      voiceScriptOverrides: (r.voice_script_overrides as CraftHeritage['voiceScriptOverrides']) || undefined,
      contentUpdatedAt: r.updated_at ? String(r.updated_at) : undefined,
    }));

    const products: Product[] = (productsRes.data || []).map((r: Record<string, unknown>) =>
      mapProductRow(r)
    );

    const artisans: ArtisanProfile[] = [];
    const studentProfiles: StudentCreatorProfile[] = [];
    for (const r of (directoryRes.data || []) as Array<Record<string, unknown>>) {
      const role = String(r.role || '').toUpperCase() as UserRole;
      if (role === 'ARTISAN') {
        artisans.push({
          id: String(r.artisan_id || `art-${String(r.id).replace(/-/g, '').slice(0, 12)}`),
          userId: String(r.id),
          name: String(r.full_name || r.studio_name || 'Artisan Studio'),
          studioName: String(r.studio_name || r.full_name || 'Artisan Studio'),
          craftId: String(r.craft_id || 'sabai-grass'),
          craftSpecialty: String(r.craft_specialty || 'Sabai Grass Craft'),
          district: String(r.district || 'Mayurbhanj'),
          village: String(r.village || `${String(r.district || 'Mayurbhanj')} Craft Cluster`),
          experienceYears: Number(r.experience_years || 8),
          bio: String(r.bio || ''),
          story: String(r.story || r.bio || ''),
          image: String(r.avatar_url || '/src/assets/images/sabai_grass_craft_mayurbhanj.jpg'),
          verified: Boolean(r.verified ?? true),
          isDemo: Boolean(r.is_demo ?? false),
          accountStatus: (r.account_status === 'SUSPENDED' ? 'SUSPENDED' : 'ACTIVE') as AccountStatus,
          createdAt: String(r.created_at || new Date().toISOString()),
          availabilityStatus:
            (r.availability_status as ArtisanProfile['availabilityStatus']) || 'Available',
          typicalTurnaroundDays: Number(r.typical_turnaround_days || 10),
        });
      } else if (role === 'STUDENT') {
        studentProfiles.push({
          id: String(r.student_creator_id || `stu-${String(r.id).replace(/-/g, '').slice(0, 12)}`),
          userId: String(r.id),
          fullName: String(r.full_name || 'Student Creator'),
          college: String(r.college || 'Mayurbhanj Campus'),
          department: String(r.department || 'Campus Creative Collective'),
          yearOfStudy: String(r.year_of_study || '2nd Year'),
          district: String(r.district || 'Mayurbhanj'),
          craftFocus: String(r.craft_focus || 'Handmade Campus Craft'),
          bio: String(r.bio || ''),
          story: String(r.story || ''),
          avatar: String(r.avatar_url || '/src/assets/images/campus_student_collective_crafts_1795658426760.jpg'),
          joinedAt: String(r.created_at || new Date().toISOString()),
          accountStatus: (r.account_status === 'SUSPENDED' ? 'SUSPENDED' : 'ACTIVE') as AccountStatus,
          isDemo: Boolean(r.is_demo ?? false),
        });
      }
    }

    const studentProjects: CraftLoopCommunityProject[] = (projectsRes.data || []).map(
      (r: Record<string, unknown>) => ({
        id: String(r.id),
        authorId: String(r.student_id || ''),
        authorUserId: String(r.student_id || ''),
        authorName: String(r.author_name || 'Student Creator'),
        authorRole: String(r.author_role || 'STUDENT') as UserRole,
        district: String(r.district || 'Mayurbhanj'),
        title: String(r.title || ''),
        sourceMaterial: String(r.source_material || ''),
        outputProduct: r.output_product ? String(r.output_product) : undefined,
        description: String(r.description || ''),
        steps: Array.isArray(r.steps) ? (r.steps as string[]) : [],
        imageUrl: r.reference_image_url
          ? String(r.reference_image_url)
          : r.image_url
            ? String(r.image_url)
            : undefined,
        image: r.image_url ? String(r.image_url) : undefined,
        createdAt: String(r.created_at || new Date().toISOString()),
      })
    );

    const passports: CraftPassport[] = (passportsRes.data || []).map((r: Record<string, unknown>) =>
      mapPassportRow(r)
    );

    return { crafts, products, artisans, studentProfiles, studentProjects, passports };
  } catch {
    return empty;
  }
}

export async function fetchUserScopedDataFromSupabase(params: {
  uid: string;
  role: UserRole;
  artisanId?: string;
  studentCreatorId?: string;
  accessToken?: string;
}): Promise<{
  products: Product[];
  orders: Order[];
  customizationRequests: ArtisanCustomizationRequest[];
  savedCustomizations: CustomizationConfig[];
  passports: CraftPassport[];
  studentProjects: CraftLoopCommunityProject[];
}> {
  const empty = {
    products: [] as Product[],
    orders: [] as Order[],
    customizationRequests: [] as ArtisanCustomizationRequest[],
    savedCustomizations: [] as CustomizationConfig[],
    passports: [] as CraftPassport[],
    studentProjects: [] as CraftLoopCommunityProject[],
  };
  if (!isServerSupabaseConfigured()) return empty;
  const client = await getWorkingWriteClient(params.accessToken);
  if (!client) return empty;

  const sanitizeFilterVal = (val: string) => val.replace(/[^a-zA-Z0-9_-]/g, '');
  const uidValid = isUuid(params.uid);
  const safeUid = uidValid ? params.uid : '';
  const safeArtisanId = params.artisanId ? sanitizeFilterVal(params.artisanId) : '';
  const safeStudentId = params.studentCreatorId ? sanitizeFilterVal(params.studentCreatorId) : '';

  const buildProductsQuery = () => {
    const q = client.from('products').select('*').order('created_at', { ascending: false });
    if (params.role === 'ADMIN') return q;
    if (params.role === 'ARTISAN') {
      const clauses: string[] = [];
      if (safeUid) clauses.push(`creator_user_id.eq.${safeUid}`);
      if (safeArtisanId) clauses.push(`artisan_id.eq.${safeArtisanId}`);
      return clauses.length > 0 ? q.or(clauses.join(',')) : Promise.resolve({ data: [] });
    }
    if (params.role === 'STUDENT') {
      const clauses: string[] = [];
      if (safeUid) clauses.push(`creator_user_id.eq.${safeUid}`);
      if (safeStudentId) clauses.push(`student_creator_id.eq.${safeStudentId}`);
      return clauses.length > 0 ? q.or(clauses.join(',')) : Promise.resolve({ data: [] });
    }
    return Promise.resolve({ data: [] });
  };

  const buildOrdersQuery = () => {
    const q = client.from('orders').select('*').order('created_at', { ascending: false });
    if (params.role === 'ADMIN') return q;
    if (params.role === 'ARTISAN') {
      const clauses: string[] = [];
      if (safeUid) clauses.push(`artisan_user_ids.cs.{${safeUid}}`);
      if (safeArtisanId) clauses.push(`artisan_ids.cs.{${safeArtisanId}}`);
      return clauses.length > 0 ? q.or(clauses.join(',')) : Promise.resolve({ data: [] });
    }
    if (params.role === 'STUDENT') {
      return safeStudentId ? q.contains('student_creator_ids', [safeStudentId]) : Promise.resolve({ data: [] });
    }
    return safeUid ? q.eq('buyer_id', safeUid) : Promise.resolve({ data: [] });
  };

  const buildCustomReqQuery = (table: 'customization_requests' | 'customizations') => {
    const q = client.from(table).select('*').order('created_at', { ascending: false });
    if (params.role === 'ADMIN') return q;
    if (params.role === 'ARTISAN') {
      const clauses: string[] = [];
      if (safeUid) clauses.push(`artisan_user_id.eq.${safeUid}`);
      if (safeArtisanId) clauses.push(`artisan_id.eq.${safeArtisanId}`);
      return clauses.length > 0 ? q.or(clauses.join(',')) : Promise.resolve({ data: [] });
    }
    return safeUid ? q.eq('buyer_id', safeUid) : Promise.resolve({ data: [] });
  };

  const buildPassportsQuery = () => {
    const q = client.from('craft_passports').select('*').order('created_at', { ascending: false });
    if (params.role === 'ADMIN') return q;
    if (params.role === 'ARTISAN') {
      const clauses: string[] = [];
      if (safeUid) clauses.push(`artisan_user_id.eq.${safeUid}`);
      if (safeArtisanId) clauses.push(`issued_by_artisan_id.eq.${safeArtisanId}`);
      return clauses.length > 0 ? q.or(clauses.join(',')) : Promise.resolve({ data: [] });
    }
    return safeUid ? q.eq('buyer_id', safeUid) : Promise.resolve({ data: [] });
  };

  const buildProjectsQuery = () => {
    const q = client.from('student_projects').select('*').order('created_at', { ascending: false });
    if (params.role === 'ADMIN') return q;
    return safeUid ? q.eq('student_id', safeUid) : Promise.resolve({ data: [] });
  };

  try {
    const [productsRes, ordersRes, newCreqRes, legacyCustRes, passportsRes, projectsRes] =
      await Promise.all([
        buildProductsQuery(),
        buildOrdersQuery(),
        buildCustomReqQuery('customization_requests'),
        buildCustomReqQuery('customizations'),
        buildPassportsQuery(),
        buildProjectsQuery(),
      ]);

    const products = (productsRes.data || []).map((r: Record<string, unknown>) => mapProductRow(r));
    const orders = (ordersRes.data || []).map((r: Record<string, unknown>) => mapOrderRow(r));

    const reqMap = new Map<string, ArtisanCustomizationRequest>();
    for (const r of (newCreqRes.data || []) as Array<Record<string, unknown>>) {
      const mapped = mapCustomizationRequestRow(r);
      reqMap.set(mapped.id, mapped);
    }

    const savedCustomizations: CustomizationConfig[] = [];
    for (const r of (legacyCustRes.data || []) as Array<Record<string, unknown>>) {
      const type = String(r.record_type || '').toUpperCase();
      if (type === 'DESIGN') {
        savedCustomizations.push(mapSavedCustomizationRow(r));
      } else if (type === 'REQUEST') {
        const mapped = mapCustomizationRequestRow(r);
        if (!reqMap.has(mapped.id)) {
          reqMap.set(mapped.id, mapped);
        }
      }
    }

    const passports = (passportsRes.data || []).map((r: Record<string, unknown>) =>
      mapPassportRow(r)
    );

    const studentProjects: CraftLoopCommunityProject[] = (projectsRes.data || []).map(
      (r: Record<string, unknown>) => ({
        id: String(r.id),
        authorId: String(r.student_id || ''),
        authorUserId: String(r.student_id || ''),
        authorName: String(r.author_name || 'Student Creator'),
        authorRole: String(r.author_role || 'STUDENT') as UserRole,
        district: String(r.district || 'Mayurbhanj'),
        title: String(r.title || ''),
        sourceMaterial: String(r.source_material || ''),
        outputProduct: r.output_product ? String(r.output_product) : undefined,
        description: String(r.description || ''),
        steps: Array.isArray(r.steps) ? (r.steps as string[]) : [],
        imageUrl: r.reference_image_url
          ? String(r.reference_image_url)
          : r.image_url
            ? String(r.image_url)
            : undefined,
        image: r.image_url ? String(r.image_url) : undefined,
        createdAt: String(r.created_at || new Date().toISOString()),
      })
    );

    return {
      products,
      orders,
      customizationRequests: Array.from(reqMap.values()),
      savedCustomizations,
      passports,
      studentProjects,
    };
  } catch {
    return empty;
  }
}

export { isInvalidApiKeyError };
