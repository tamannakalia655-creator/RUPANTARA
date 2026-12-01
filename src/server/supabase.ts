import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type {
  AccountStatus,
  ArtisanCustomizationRequest,
  ArtisanProfile,
  CraftHeritage,
  CraftLoopCommunityProject,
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
  'student_projects',
] as const;

export type SupabaseTableName = (typeof SUPABASE_REQUIRED_TABLES)[number];

export interface SupabaseSchemaHealth {
  configured: boolean;
  serviceRoleConfigured: boolean;
  urlHost: string | null;
  allTablesReady: boolean;
  tables: Record<SupabaseTableName, { exists: boolean; error?: string }>;
  migrationFile: string;
}

export interface VerifiedSupabaseSession {
  uid: string;
  email: string;
  emailConfirmed: boolean;
  displayName: string;
  provider: 'password' | 'google';
  createdAt: string;
  profile: Record<string, unknown> | null;
  schemaMissing?: boolean;
}

function getSupabaseUrl(): string {
  return String(process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim();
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

  // Read authoritative profile using caller's JWT (obeys PostgreSQL RLS) or admin client if available
  const reader = getUserScopedSupabaseClient(accessToken) || getServerSupabaseAdminClient();
  let profile: Record<string, unknown> | null = null;
  let schemaMissing = false;

  if (reader) {
    const { data: row, error: profileErr } = await reader
      .from('profiles')
      .select('*')
      .eq('id', uid)
      .maybeSingle();

    if (profileErr) {
      if (isMissingTableCode(profileErr)) {
        schemaMissing = true;
      }
    } else if (row) {
      profile = row as Record<string, unknown>;
    }
  }

  return {
    uid,
    email,
    emailConfirmed,
    displayName,
    provider,
    createdAt: user.created_at || new Date().toISOString(),
    profile,
    schemaMissing,
  };
}

export async function checkSupabaseSchemaHealth(): Promise<SupabaseSchemaHealth> {
  const url = getSupabaseUrl();
  const configured = isServerSupabaseConfigured();
  const serviceRoleConfigured = hasServerSupabaseServiceRole();

  let urlHost: string | null = null;
  if (url) {
    try {
      urlHost = new URL(url).host;
    } catch {
      urlHost = null;
    }
  }

  const tables = Object.fromEntries(
    SUPABASE_REQUIRED_TABLES.map((t) => [t, { exists: false as boolean, error: undefined as string | undefined }])
  ) as Record<SupabaseTableName, { exists: boolean; error?: string }>;

  if (!configured) {
    return {
      configured: false,
      serviceRoleConfigured,
      urlHost,
      allTablesReady: false,
      tables,
      migrationFile: 'supabase/migrations/001_rupantara_schema.sql',
    };
  }

  const client = getServerSupabaseAdminClient() || getServerSupabaseClient();
  if (client) {
    await Promise.all(
      SUPABASE_REQUIRED_TABLES.map(async (tableName) => {
        const { error } = await client.from(tableName).select('id', { head: true, count: 'exact' }).limit(1);
        if (!error) {
          tables[tableName] = { exists: true };
        } else if (isMissingTableCode(error)) {
          tables[tableName] = { exists: false, error: 'Table not created yet' };
        } else {
          // RLS denial on head check still proves the table exists in Postgres!
          const code = String(error.code || '');
          if (code === '42501') {
            tables[tableName] = { exists: true };
          } else {
            tables[tableName] = { exists: false, error: error.message };
          }
        }
      })
    );
  }

  const allTablesReady = SUPABASE_REQUIRED_TABLES.every((t) => tables[t].exists);
  return {
    configured,
    serviceRoleConfigured,
    urlHost,
    allTablesReady,
    tables,
    migrationFile: 'supabase/migrations/001_rupantara_schema.sql',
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
  adminAccessToken?: string;
}): Promise<{
  ok: boolean;
  status: number;
  error?: string;
  userId?: string;
  artisanId?: string;
  profilePersisted?: boolean;
  emailConfirmed?: boolean;
}> {
  if (!isServerSupabaseConfigured()) {
    return { ok: false, status: 503, error: 'Supabase is not configured on the server.' };
  }

  const adminClient = getServerSupabaseAdminClient();
  let newUserId = '';
  let emailConfirmed = false;

  if (adminClient) {
    // Preferred path when SUPABASE_SERVICE_ROLE_KEY is configured: instant confirmed user without affecting admin session
    const { data, error } = await adminClient.auth.admin.createUser({
      email: params.email,
      password: params.password,
      email_confirm: true,
      user_metadata: {
        full_name: params.name,
        phone: params.phone,
        district: params.district,
      },
    });
    if (error || !data.user) {
      const msg = String(error?.message || 'Could not create Supabase Auth artisan user.');
      const lower = msg.toLowerCase();
      if (lower.includes('already') || lower.includes('exists')) {
        return {
          ok: false,
          status: 409,
          error: 'An account with this email already exists in Supabase Auth.',
        };
      }
      return { ok: false, status: 400, error: msg };
    }
    newUserId = data.user.id;
    emailConfirmed = true;
  } else {
    // Fallback path using ONLY URL + publishable key on an isolated non-persisting server client
    // Admin browser session is NEVER touched or signed out!
    const ephemeralClient = getServerSupabaseClient();
    if (!ephemeralClient) {
      return { ok: false, status: 503, error: 'Supabase client could not be initialized.' };
    }
    const { data, error } = await ephemeralClient.auth.signUp({
      email: params.email,
      password: params.password,
      options: {
        data: {
          full_name: params.name,
          phone: params.phone,
          district: params.district,
        },
      },
    });
    if (error || !data.user) {
      const msg = String(error?.message || 'Could not register artisan in Supabase Auth.');
      const lower = msg.toLowerCase();
      if (lower.includes('already') || lower.includes('exists')) {
        return {
          ok: false,
          status: 409,
          error: 'An account with this email already exists in Supabase Auth.',
        };
      }
      return { ok: false, status: 400, error: msg };
    }
    newUserId = data.user.id;
    emailConfirmed = Boolean(data.session);
  }

  const artisanId = params.existingArtisanId || `art-${newUserId.replace(/-/g, '').slice(0, 12)}`;
  const profileWriter =
    adminClient || (params.adminAccessToken ? getUserScopedSupabaseClient(params.adminAccessToken) : null);

  let profilePersisted = false;
  if (profileWriter) {
    const { error: upsertErr } = await profileWriter.from('profiles').upsert(
      {
        id: newUserId,
        full_name: params.name.slice(0, 120),
        email: params.email.slice(0, 160),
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

export async function upsertCraftInSupabase(
  craft: CraftHeritage,
  accessToken?: string
): Promise<boolean> {
  const client =
    getServerSupabaseAdminClient() ||
    (accessToken ? getUserScopedSupabaseClient(accessToken) : null);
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
): Promise<boolean> {
  const client =
    getServerSupabaseAdminClient() ||
    (accessToken ? getUserScopedSupabaseClient(accessToken) : null);
  if (!client) return false;

  const isUuid = (val?: string) =>
    Boolean(val && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val));

  const { error } = await client.from('products').upsert(
    {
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
      approval_status: product.approvalStatus || 'PENDING',
      featured: Boolean(product.featured),
      is_demo_listing: Boolean(product.isDemoListing),
      voice_descriptions: product.voiceDescriptions || {},
      voice_script_overrides: product.voiceScriptOverrides || {},
    },
    { onConflict: 'id' }
  );
  return !error;
}

export async function deleteProductInSupabase(
  productId: string,
  accessToken?: string
): Promise<boolean> {
  const client =
    getServerSupabaseAdminClient() ||
    (accessToken ? getUserScopedSupabaseClient(accessToken) : null);
  if (!client) return false;
  const { error } = await client.from('products').delete().eq('id', productId);
  return !error;
}

export async function upsertOrderInSupabase(
  order: Order,
  artisanUserIds: string[],
  accessToken?: string
): Promise<boolean> {
  const client =
    getServerSupabaseAdminClient() ||
    (accessToken ? getUserScopedSupabaseClient(accessToken) : null);
  if (!client) return false;

  const isUuid = (val?: string) =>
    Boolean(val && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val));
  if (!isUuid(order.buyerId)) return false;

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
  return !error;
}

export async function upsertCustomizationRequestInSupabase(
  req: ArtisanCustomizationRequest,
  artisanUserId?: string,
  accessToken?: string
): Promise<boolean> {
  const client =
    getServerSupabaseAdminClient() ||
    (accessToken ? getUserScopedSupabaseClient(accessToken) : null);
  if (!client) return false;
  const isUuid = (val?: string) =>
    Boolean(val && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val));
  if (!isUuid(req.buyerId)) return false;

  const { error } = await client.from('customizations').upsert(
    {
      id: req.id,
      record_type: 'REQUEST',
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
      design_description: req.designDescription.slice(0, 3000),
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
      status: req.status === 'PENDING_REVIEW' ? 'Pending' : req.status,
      passport_requested: Boolean(req.passportRequested),
      passport_id: req.passportId || null,
      history: req.history || [],
    },
    { onConflict: 'id' }
  );
  return !error;
}

export async function upsertSavedCustomizationInSupabase(
  config: CustomizationConfig,
  buyerId: string,
  buyerName: string,
  buyerEmail: string,
  accessToken?: string
): Promise<boolean> {
  const client =
    getServerSupabaseAdminClient() ||
    (accessToken ? getUserScopedSupabaseClient(accessToken) : null);
  if (!client) return false;
  const isUuid = (val?: string) =>
    Boolean(val && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val));
  if (!isUuid(buyerId)) return false;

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
): Promise<boolean> {
  const client =
    getServerSupabaseAdminClient() ||
    (accessToken ? getUserScopedSupabaseClient(accessToken) : null);
  if (!client) return false;
  const isUuid = (val?: string) =>
    Boolean(val && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val));
  const uid = studentUid || project.authorUserId;
  if (!isUuid(uid)) return false;

  const { error } = await client.from('student_projects').upsert(
    {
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
    },
    { onConflict: 'id' }
  );
  return !error;
}

export async function fetchPublicDataFromSupabase(): Promise<{
  crafts: CraftHeritage[];
  products: Product[];
  artisans: ArtisanProfile[];
  studentProfiles: StudentCreatorProfile[];
  studentProjects: CraftLoopCommunityProject[];
}> {
  const empty = {
    crafts: [],
    products: [],
    artisans: [],
    studentProfiles: [],
    studentProjects: [],
  };
  if (!isServerSupabaseConfigured()) return empty;
  const client = getServerSupabaseAdminClient() || getServerSupabaseClient();
  if (!client) return empty;

  try {
    const [craftsRes, productsRes, directoryRes, projectsRes] = await Promise.all([
      client.from('crafts').select('*').order('created_at', { ascending: false }),
      client.from('products').select('*').eq('approval_status', 'APPROVED').order('created_at', { ascending: false }),
      client.from('public_creator_directory').select('*').order('created_at', { ascending: false }),
      client.from('student_projects').select('*').eq('is_public', true).order('created_at', { ascending: false }),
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

    const products: Product[] = (productsRes.data || []).map((r: Record<string, unknown>) => ({
      id: String(r.id),
      name: String(r.name || ''),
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
      images: Array.isArray(r.images) ? (r.images as string[]) : [],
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
    }));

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
        title: String(r.title || ''),
        authorUserId: String(r.student_id || ''),
        authorName: String(r.author_name || 'Student Creator'),
        authorRole: (String(r.author_role || 'STUDENT') as UserRole),
        district: String(r.district || 'Mayurbhanj'),
        sourceMaterial: String(r.source_material || ''),
        outputProduct: r.output_product ? String(r.output_product) : undefined,
        description: String(r.description || ''),
        steps: Array.isArray(r.steps) ? (r.steps as string[]) : [],
        imageUrl: r.image_url ? String(r.image_url) : undefined,
        image: r.image_url ? String(r.image_url) : undefined,
        createdAt: String(r.created_at || new Date().toISOString()),
      })
    );

    return { crafts, products, artisans, studentProfiles, studentProjects };
  } catch {
    return empty;
  }
}
