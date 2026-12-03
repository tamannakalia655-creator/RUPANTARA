import { createClient, type Session, type SupabaseClient, type User as SupabaseUser } from '@supabase/supabase-js';
import type {
  AccountStatus,
  ArtisanCustomizationRequest,
  CraftLoopCommunityProject,
  CraftPassport,
  CustomizationConfig,
  Order,
  UserRole,
} from '../types';

export const SUPABASE_ROOT_ADMIN_EMAIL = 'tamannakalia745@gmail.com';

function normalizeSupabaseUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  try {
    return new URL(trimmed).origin;
  } catch {
    return trimmed.replace(/\/(rest|auth|storage|realtime)\/v1\/?.*$/i, '').replace(/\/+$/, '');
  }
}

const supabaseUrl = normalizeSupabaseUrl(String(import.meta.env.VITE_SUPABASE_URL || ''));
const supabasePublishableKey = String(
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || import.meta.env.VITE_SUPABASE_ANON_KEY || ''
).trim();

export const isSupabaseConfigured = Boolean(supabaseUrl && supabasePublishableKey);

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(supabaseUrl, supabasePublishableKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
        storageKey: 'rupantara-supabase-auth',
      },
    })
  : null;

export async function isSupabaseGoogleAuthEnabled(): Promise<boolean> {
  if (!supabaseUrl || !supabasePublishableKey) return false;
  try {
    const res = await fetch(`${supabaseUrl}/auth/v1/settings`, {
      headers: { apikey: supabasePublishableKey },
    });
    if (!res.ok) return false;
    const data = (await res.json().catch(() => null)) as {
      external?: { google?: boolean };
    } | null;
    return Boolean(data?.external?.google);
  } catch {
    return false;
  }
}

export interface SupabaseProfileRow {
  id: string;
  full_name: string;
  email: string;
  phone?: string | null;
  district?: string | null;
  village?: string | null;
  role: UserRole;
  account_status: AccountStatus;
  auth_provider?: 'password' | 'google' | 'credentials';
  artisan_id?: string | null;
  studio_name?: string | null;
  craft_id?: string | null;
  craft_specialty?: string | null;
  experience_years?: number | null;
  verified?: boolean | null;
  availability_status?: 'Available' | 'Limited Slots' | 'Busy' | 'Unavailable' | null;
  typical_turnaround_days?: number | null;
  student_creator_id?: string | null;
  college?: string | null;
  department?: string | null;
  year_of_study?: string | null;
  craft_focus?: string | null;
  bio?: string | null;
  story?: string | null;
  avatar_url?: string | null;
  is_demo?: boolean | null;
  created_at: string;
  updated_at?: string;
}

export function isMissingTableError(error: unknown): boolean {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code || '')
      : '';
  const msg = error instanceof Error ? error.message : String(error || '');
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    msg.includes('Could not find the table') ||
    msg.includes('does not exist')
  );
}

export function isSupabaseEmailRateLimitError(error: unknown): boolean {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code || '').toLowerCase()
      : '';
  const msg = (
    typeof error === 'object' && error !== null && 'message' in error
      ? String((error as { message?: unknown }).message || '')
      : error instanceof Error
        ? error.message
        : String(error || '')
  ).toLowerCase();
  return (
    code === 'over_email_send_rate_limit' ||
    code === 'over_request_rate_limit' ||
    msg.includes('rate limit') ||
    msg.includes('too many requests') ||
    msg.includes('too many attempts')
  );
}

export function formatSupabaseAuthError(error: unknown): string {
  const msg =
    typeof error === 'object' && error !== null && 'message' in error
      ? String((error as { message?: unknown }).message || '')
      : error instanceof Error
        ? error.message
        : String(error || '');
  const lower = msg.toLowerCase();

  if (isMissingTableError(error)) {
    return 'Supabase tables have not been created yet. Run supabase/migrations/001_rupantara_schema.sql in the Supabase SQL Editor first.';
  }
  if (lower.includes('user already registered') || lower.includes('already exists')) {
    return 'An account with this email already exists. Please sign in instead or reset your password.';
  }
  if (lower.includes('invalid login credentials')) {
    return 'Invalid email or password. Please verify your credentials and try again.';
  }
  if (lower.includes('email not confirmed')) {
    return 'Please confirm your email address via the verification link sent by Supabase before signing in.';
  }
  if (lower.includes('email address') && lower.includes('invalid')) {
    return 'This email address was rejected by Supabase Auth. Please use a real email address (for example, yourname@gmail.com).';
  }
  if (lower.includes('password should be at least')) {
    return 'Password must be at least 6 characters long.';
  }
  if (lower.includes('rate limit') || lower.includes('too many requests')) {
    return 'Supabase email rate limit reached (free tier allows 2 confirmation emails per hour). Turn off "Confirm email" in Supabase Authentication settings or try again shortly.';
  }
  if (lower.includes('network') || lower.includes('failed to fetch')) {
    return 'Unable to reach Supabase right now. Check your network and VITE_SUPABASE_URL.';
  }
  return msg || 'Authentication failed. Please try again.';
}

export function subscribeToSupabaseAuth(
  callback: (session: Session | null, event?: string) => void
): () => void {
  if (!supabase) {
    return () => undefined;
  }
  void supabase.auth.getSession().then(({ data }) => {
    callback(data.session ?? null, 'INITIAL_SESSION');
  });
  const { data } = supabase.auth.onAuthStateChange((event, session) => {
    callback(session ?? null, event);
  });
  return () => {
    data.subscription.unsubscribe();
  };
}

export async function getSupabaseAccessToken(): Promise<string | null> {
  if (!supabase) return null;
  const { data } = await supabase.auth.getSession();
  return data.session?.access_token ?? null;
}

export async function getSupabaseProfile(uid: string): Promise<SupabaseProfileRow | null> {
  if (!supabase || !uid) return null;
  const { data, error } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', uid)
    .maybeSingle();

  if (error) {
    if (isMissingTableError(error)) {
      throw new Error(formatSupabaseAuthError(error));
    }
    throw new Error(formatSupabaseAuthError(error));
  }
  if (!data) return null;
  const row = data as SupabaseProfileRow;
  const normalizedRole = String(row.role || 'BUYER').trim().toUpperCase() as UserRole;
  const normalizedStatus = String(row.account_status || 'ACTIVE').trim().toUpperCase() as AccountStatus;
  return {
    ...row,
    role:
      normalizedRole === 'ADMIN' ||
      normalizedRole === 'ARTISAN' ||
      normalizedRole === 'STUDENT' ||
      normalizedRole === 'BUYER'
        ? normalizedRole
        : 'BUYER',
    account_status: normalizedStatus === 'SUSPENDED' ? 'SUSPENDED' : 'ACTIVE',
  };
}

export async function ensureSupabaseProfile(
  sbUser: SupabaseUser,
  defaults?: {
    fullName?: string;
    phone?: string;
    district?: string;
    role?: 'BUYER' | 'STUDENT';
    college?: string;
    department?: string;
    yearOfStudy?: string;
    craftFocus?: string;
    bio?: string;
    story?: string;
  }
): Promise<{ profile: SupabaseProfileRow | null; wasRecovered: boolean }> {
  if (!supabase) return { profile: null, wasRecovered: false };

  let existing: SupabaseProfileRow | null = null;
  try {
    existing = await getSupabaseProfile(sbUser.id);
  } catch (err) {
    if (isMissingTableError(err)) {
      return { profile: null, wasRecovered: false };
    }
    // Never abort login on transient/RLS profile read failure; server /api/auth/supabase-session
    // performs authoritative verification and role resolution.
    return { profile: null, wasRecovered: false };
  }
  if (existing) {
    return { profile: existing, wasRecovered: false };
  }

  const normalizedEmail = (sbUser.email || '').trim().toLowerCase().slice(0, 160);
  const metaRole = String(
    sbUser.app_metadata?.role || sbUser.user_metadata?.role || ''
  )
    .trim()
    .toUpperCase();
  // Admin and admin-provisioned Artisan roles are resolved authoritatively on the server via /api/auth/supabase-session
  // so we never create a downgraded BUYER profile row on the client for them.
  if (
    normalizedEmail === SUPABASE_ROOT_ADMIN_EMAIL ||
    metaRole === 'ADMIN' ||
    metaRole === 'ARTISAN'
  ) {
    return { profile: null, wasRecovered: false };
  }
  const role: 'BUYER' | 'STUDENT' =
    defaults?.role === 'STUDENT' || metaRole === 'STUDENT' ? 'STUDENT' : 'BUYER';
  const fullName = (
    defaults?.fullName ||
    String(sbUser.user_metadata?.full_name || sbUser.user_metadata?.name || '') ||
    normalizedEmail.split('@')[0] ||
    'RUPANTARA Member'
  )
    .trim()
    .slice(0, 120);
  const studentCreatorId =
    role === 'STUDENT' ? `stu-${sbUser.id.replace(/-/g, '').slice(0, 12)}` : null;

  const insertRow: Record<string, unknown> = {
    id: sbUser.id,
    full_name: fullName,
    email: normalizedEmail,
    phone: (defaults?.phone || '').trim().slice(0, 24),
    district: (defaults?.district || 'Mayurbhanj, Odisha').trim().slice(0, 80),
    role,
    account_status: 'ACTIVE',
    auth_provider: sbUser.app_metadata?.provider === 'google' ? 'google' : 'password',
    verified: false,
    student_creator_id: studentCreatorId,
    college: role === 'STUDENT' ? (defaults?.college || '').trim().slice(0, 140) : null,
    department:
      role === 'STUDENT'
        ? (defaults?.department || 'Campus Creative Collective').trim().slice(0, 120)
        : null,
    year_of_study: role === 'STUDENT' ? (defaults?.yearOfStudy || '2nd Year').trim().slice(0, 40) : null,
    craft_focus:
      role === 'STUDENT'
        ? (defaults?.craftFocus || 'Handmade Campus Craft').trim().slice(0, 140)
        : null,
    bio: (defaults?.bio || '').trim().slice(0, 1500),
    story: (defaults?.story || '').trim().slice(0, 2000),
  };

  const { data, error } = await supabase
    .from('profiles')
    .upsert(insertRow, { onConflict: 'id' })
    .select('*')
    .single();

  if (error) {
    throw new Error(formatSupabaseAuthError(error));
  }

  return { profile: data as SupabaseProfileRow, wasRecovered: true };
}

export async function registerBuyerWithSupabase(payload: {
  fullName: string;
  email: string;
  phone: string;
  password: string;
}): Promise<{ session: Session | null; user: SupabaseUser; needsEmailConfirmation: boolean }> {
  if (!supabase) {
    throw new Error('Supabase is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY.');
  }
  const fullName = payload.fullName.trim().slice(0, 120);
  const email = payload.email.trim().toLowerCase().slice(0, 160);
  const phone = payload.phone.trim().slice(0, 24);
  if (fullName.length < 2) throw new Error('Please enter your full name.');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Please enter a valid email address.');
  if (payload.password.length < 6) throw new Error('Password must be at least 6 characters.');

  const { data, error } = await supabase.auth.signUp({
    email,
    password: payload.password,
    options: {
      data: {
        full_name: fullName,
        phone,
        district: 'Mayurbhanj, Odisha',
        role: 'BUYER',
      },
    },
  });

  if (error || !data.user) {
    throw new Error(formatSupabaseAuthError(error));
  }

  if (data.session) {
    await ensureSupabaseProfile(data.user, {
      fullName,
      phone,
      district: 'Mayurbhanj, Odisha',
      role: 'BUYER',
    }).catch(() => undefined);
  }

  return {
    session: data.session,
    user: data.user,
    needsEmailConfirmation: !data.session,
  };
}

export async function registerStudentWithSupabase(payload: {
  fullName: string;
  email: string;
  phone: string;
  password: string;
  college: string;
  department?: string;
  yearOfStudy?: string;
  craftFocus?: string;
  bio?: string;
  story?: string;
}): Promise<{ session: Session | null; user: SupabaseUser; needsEmailConfirmation: boolean }> {
  if (!supabase) {
    throw new Error('Supabase is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY.');
  }
  const fullName = payload.fullName.trim().slice(0, 120);
  const email = payload.email.trim().toLowerCase().slice(0, 160);
  const phone = payload.phone.trim().slice(0, 24);
  const college = payload.college.trim().slice(0, 140);
  if (fullName.length < 2) throw new Error('Please enter your full name.');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Please enter a valid email address.');
  if (payload.password.length < 6) throw new Error('Password must be at least 6 characters.');
  if (college.length < 2) throw new Error('Please enter your college or university name.');

  const { data, error } = await supabase.auth.signUp({
    email,
    password: payload.password,
    options: {
      data: {
        full_name: fullName,
        phone,
        district: 'Mayurbhanj',
        role: 'STUDENT',
        college,
        department: (payload.department || 'Campus Creative Collective').trim().slice(0, 120),
        year_of_study: (payload.yearOfStudy || '2nd Year').trim().slice(0, 40),
        craft_focus: (payload.craftFocus || 'Handmade Campus Craft').trim().slice(0, 140),
        bio: (payload.bio || `Student maker from ${college} crafting original handmade creations in Mayurbhanj.`)
          .trim()
          .slice(0, 800),
        story: (
          payload.story ||
          `Creating small-batch handmade goods while studying at ${college}, retaining 100% of every sale through Rupantara’s 0% commission Campus Collective.`
        )
          .trim()
          .slice(0, 1200),
      },
    },
  });

  if (error || !data.user) {
    throw new Error(formatSupabaseAuthError(error));
  }

  if (data.session) {
    await ensureSupabaseProfile(data.user, {
      fullName,
      phone,
      district: 'Mayurbhanj',
      role: 'STUDENT',
      college,
      department: payload.department,
      yearOfStudy: payload.yearOfStudy,
      craftFocus: payload.craftFocus,
      bio: payload.bio,
      story: payload.story,
    }).catch(() => undefined);
  }

  return {
    session: data.session,
    user: data.user,
    needsEmailConfirmation: !data.session,
  };
}

export async function signInWithEmailSupabase(
  email: string,
  password: string
): Promise<{ session: Session; user: SupabaseUser; profile: SupabaseProfileRow | null; wasRecovered: boolean }> {
  if (!supabase) {
    throw new Error('Supabase is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY.');
  }
  const normalizedEmail = email.trim().toLowerCase();
  if (!normalizedEmail || !password) {
    throw new Error('Please enter your email address and password.');
  }

  const { data, error } = await supabase.auth.signInWithPassword({
    email: normalizedEmail,
    password,
  });

  if (error || !data.session || !data.user) {
    throw new Error(formatSupabaseAuthError(error));
  }

  let profile: SupabaseProfileRow | null = null;
  let wasRecovered = false;
  try {
    const ensured = await ensureSupabaseProfile(data.user);
    profile = ensured.profile;
    wasRecovered = ensured.wasRecovered;
  } catch (profileErr) {
    if (!isMissingTableError(profileErr)) {
      throw profileErr;
    }
  }
  if (profile?.account_status === 'SUSPENDED') {
    await supabase.auth.signOut().catch(() => undefined);
    throw new Error('This account has been suspended by an administrator. Please contact support.');
  }

  return { session: data.session, user: data.user, profile, wasRecovered };
}

export async function signInWithGoogleSupabase(): Promise<void> {
  if (!supabase) {
    throw new Error('Supabase is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY.');
  }
  const { error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo: `${window.location.origin}/login`,
    },
  });
  if (error) {
    throw new Error(formatSupabaseAuthError(error));
  }
}

export async function sendSupabasePasswordReset(email: string): Promise<void> {
  if (!supabase) {
    throw new Error('Supabase is not configured.');
  }
  const normalized = email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)) {
    throw new Error('Please enter a valid registered email address.');
  }
  const { error } = await supabase.auth.resetPasswordForEmail(normalized, {
    redirectTo: `${window.location.origin}/login`,
  });
  if (error) {
    throw new Error(formatSupabaseAuthError(error));
  }
}

export async function signOutSupabase(): Promise<void> {
  if (!supabase) return;
  await supabase.auth.signOut().catch(() => undefined);
}

export async function updateSupabaseProfile(
  uid: string,
  payload: { fullName: string; phone: string; district: string }
): Promise<void> {
  if (!supabase || !uid) return;
  const { error } = await supabase
    .from('profiles')
    .update({
      full_name: payload.fullName.trim().slice(0, 120),
      phone: payload.phone.trim().slice(0, 24),
      district: payload.district.trim().slice(0, 80),
    })
    .eq('id', uid);

  if (error && !isMissingTableError(error)) {
    throw new Error(formatSupabaseAuthError(error));
  }
}

export async function updateSupabaseAccountStatus(
  userId: string,
  accountStatus: AccountStatus
): Promise<void> {
  if (!supabase || !userId) return;
  await supabase
    .from('profiles')
    .update({ account_status: accountStatus })
    .eq('id', userId)
    .then(() => undefined, () => undefined);
}

export async function syncOrderToSupabase(order: Order): Promise<void> {
  if (!supabase) return;
  const { data } = await supabase.auth.getUser();
  if (!data.user) return;
  await supabase
    .from('orders')
    .upsert(
      {
        id: order.id,
        order_number: order.orderNumber,
        buyer_id: data.user.id,
        buyer_name: order.buyerName.slice(0, 120),
        buyer_email: order.buyerEmail.slice(0, 160),
        items: order.items,
        artisan_ids: order.artisanIds || [],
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
    )
    .then(() => undefined, () => undefined);
}

export async function syncCustomizationDesignToSupabase(
  config: CustomizationConfig,
  buyerName: string,
  buyerEmail: string
): Promise<void> {
  if (!supabase) return;
  const { data } = await supabase.auth.getUser();
  if (!data.user) return;
  const id = config.id || `cust-${Date.now()}`;
  await supabase
    .from('customizations')
    .upsert(
      {
        id,
        record_type: 'DESIGN',
        buyer_id: data.user.id,
        buyer_name: buyerName.slice(0, 120),
        buyer_email: buyerEmail.slice(0, 160),
        product_id: config.baseProductId || null,
        product_type: config.productType,
        design_title: (config.name || 'Custom Heritage Design').slice(0, 180),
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
    )
    .then(() => undefined, () => undefined);
}

export async function syncCustomizationRequestToSupabase(
  req: ArtisanCustomizationRequest
): Promise<void> {
  if (!supabase) return;
  const { data } = await supabase.auth.getUser();
  if (!data.user) return;
  const dedicatedRow = {
    id: req.id,
    request_number: req.requestNumber,
    buyer_id: data.user.id,
    buyer_name: req.buyerName.slice(0, 120),
    buyer_email: req.buyerEmail.slice(0, 160),
    artisan_id: req.artisanId,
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
    preferred_completion_date: req.preferredCompletionDate || '',
    buyer_notes: (req.buyerNotes || '').slice(0, 2000),
    status: req.status === 'PENDING_REVIEW' ? 'Pending' : req.status,
    passport_requested: Boolean(req.passportRequested),
    passport_id: req.passportId || null,
    history: req.history || [],
  };
  const { error } = await supabase
    .from('customization_requests')
    .upsert(dedicatedRow, { onConflict: 'id' });
  if (error) {
    const legacyRow = {
      ...dedicatedRow,
      record_type: 'REQUEST',
      design_description: dedicatedRow.customization_description,
    };
    delete (legacyRow as Record<string, unknown>).customization_description;
    await supabase
      .from('customizations')
      .upsert(legacyRow, { onConflict: 'id' })
      .then(() => undefined, () => undefined);
  }
}

export async function syncStudentProjectToSupabase(
  project: CraftLoopCommunityProject
): Promise<void> {
  if (!supabase) return;
  const { data } = await supabase.auth.getUser();
  if (!data.user) return;
  const baseRow = {
    id: project.id,
    student_id: data.user.id,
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
  const { error } = await supabase
    .from('student_projects')
    .upsert(
      {
        ...baseRow,
        creative_reuse_directions: project.steps || [],
        reference_image_url: project.imageUrl || project.image || null,
      },
      { onConflict: 'id' }
    );
  if (error) {
    await supabase
      .from('student_projects')
      .upsert(baseRow, { onConflict: 'id' })
      .then(() => undefined, () => undefined);
  }
}

export async function syncPassportToSupabase(passport: CraftPassport): Promise<void> {
  if (!supabase) return;
  const { data } = await supabase.auth.getUser();
  if (!data.user) return;
  await supabase
    .from('craft_passports')
    .upsert(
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
        artisan_user_id: data.user.id,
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
    )
    .then(() => undefined, () => undefined);
}

export type RupantaraStorageBucket =
  | 'product-images'
  | 'customization-references'
  | 'craftloop-references'
  | 'kalamorph-designs';

export async function uploadImageToSupabaseStorageClient(
  bucket: RupantaraStorageBucket,
  dataUrl: string,
  prefix = 'img'
): Promise<string | null> {
  if (!supabase) return null;
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) return null;
  const match = dataUrl.trim().match(/^data:image\/(jpeg|jpg|png|webp);base64,([A-Za-z0-9+/=\s]+)$/i);
  if (!match) return null;
  const extRaw = match[1].toLowerCase();
  const ext = extRaw === 'jpeg' ? 'jpg' : extRaw;
  const contentType = ext === 'jpg' ? 'image/jpeg' : ext === 'png' ? 'image/png' : 'image/webp';
  const binary = atob(match[2].replace(/\s+/g, ''));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const objectPath = `${userData.user.id}/${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  const { error } = await supabase.storage.from(bucket).upload(objectPath, bytes, {
    contentType,
    cacheControl: '31536000',
    upsert: false,
  });
  if (error) return null;
  const { data } = supabase.storage.from(bucket).getPublicUrl(objectPath);
  return data?.publicUrl || null;
}
