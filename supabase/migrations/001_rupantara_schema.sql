-- ============================================================================
-- RUPANTARA — Complete Supabase PostgreSQL Schema & Row Level Security (RLS)
-- Migration: 001_rupantara_schema.sql
--
-- Tables created:
--   1. public.profiles          (linked 1:1 to auth.users.id; buyer/artisan/student/admin)
--   2. public.crafts            (Mayurbhanj & Odisha heritage crafts + additive galleries)
--   3. public.products          (artisan & student marketplace listings + additive galleries)
--   4. public.orders            (buyer orders + artisan/student fulfillment tracking)
--   5. public.customizations    (KalaMorph saved designs + artisan custom craft requests)
--   6. public.student_projects  (CraftLoop / Campus Collective student upcycling projects)
--
-- Safe & Idempotent: Uses IF NOT EXISTS and CREATE OR REPLACE so existing data
-- is never dropped or overwritten.
-- Run this entire script once in: Supabase Dashboard -> SQL Editor -> New Query -> Run
-- ============================================================================

-- 0. Extensions
create extension if not exists pgcrypto;

-- ----------------------------------------------------------------------------
-- 1. PROFILES (Linked 1:1 to auth.users; authoritative role & account status)
-- ----------------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null check (char_length(trim(full_name)) between 1 and 120),
  email text not null unique check (char_length(trim(email)) between 3 and 160),
  phone text default '' check (char_length(phone) <= 24),
  district text not null default 'Mayurbhanj, Odisha' check (char_length(district) <= 80),
  village text default '' check (char_length(village) <= 80),
  role text not null default 'BUYER' check (role in ('BUYER', 'ARTISAN', 'STUDENT', 'ADMIN')),
  account_status text not null default 'ACTIVE' check (account_status in ('ACTIVE', 'SUSPENDED')),
  auth_provider text not null default 'password' check (auth_provider in ('password', 'google', 'credentials')),

  -- Artisan-specific profile fields (populated when role = 'ARTISAN')
  artisan_id text unique,
  studio_name text check (studio_name is null or char_length(studio_name) <= 140),
  craft_id text check (craft_id is null or char_length(craft_id) <= 128),
  craft_specialty text check (craft_specialty is null or char_length(craft_specialty) <= 120),
  experience_years integer default 8 check (experience_years between 0 and 100),
  verified boolean not null default false,
  availability_status text default 'Available'
    check (availability_status in ('Available', 'Limited Slots', 'Busy', 'Unavailable')),
  typical_turnaround_days integer default 10 check (typical_turnaround_days between 1 and 180),

  -- Student-specific profile fields (populated when role = 'STUDENT')
  student_creator_id text unique,
  college text check (college is null or char_length(college) <= 140),
  department text check (department is null or char_length(department) <= 120),
  year_of_study text check (year_of_study is null or char_length(year_of_study) <= 40),
  craft_focus text check (craft_focus is null or char_length(craft_focus) <= 140),

  -- Shared creator biography & media
  bio text default '' check (char_length(bio) <= 1500),
  story text default '' check (char_length(story) <= 2000),
  avatar_url text check (avatar_url is null or char_length(avatar_url) <= 500),
  is_demo boolean not null default false,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_profiles_role on public.profiles (role);
create index if not exists idx_profiles_artisan_id on public.profiles (artisan_id) where artisan_id is not null;
create index if not exists idx_profiles_student_id on public.profiles (student_creator_id) where student_creator_id is not null;
create index if not exists idx_profiles_email_lower on public.profiles (lower(email));

-- ----------------------------------------------------------------------------
-- 2. CRAFTS (Mayurbhanj & Odisha Heritage Craft Directory)
-- ----------------------------------------------------------------------------
create table if not exists public.crafts (
  id text primary key check (char_length(id) between 1 and 128),
  name text not null check (char_length(trim(name)) between 2 and 120),
  subtitle text default '' check (char_length(subtitle) <= 200),
  district text not null default 'Mayurbhanj' check (char_length(district) between 2 and 80),
  region_coordinates jsonb not null default '{"x": 50, "y": 50}'::jsonb,
  craft_type text not null default 'Natural Fibre' check (char_length(craft_type) <= 80),
  material text default '' check (char_length(material) <= 200),
  art_category text not null default 'Tribal Art' check (char_length(art_category) <= 80),
  primary_image text not null default '' check (char_length(primary_image) <= 500),
  images text[] not null default '{}',
  image_gallery jsonb not null default '[]'::jsonb,
  image_alt text default '' check (char_length(image_alt) <= 240),
  summary text not null default '' check (char_length(summary) <= 2500),
  historical_background text default '' check (char_length(historical_background) <= 4000),
  cultural_significance text default '' check (char_length(cultural_significance) <= 4000),
  materials_used text[] not null default '{}',
  production_techniques text[] not null default '{}',
  traditional_motifs text[] not null default '{}',
  contemporary_application text default '' check (char_length(contemporary_application) <= 2000),
  verified_note text default '' check (char_length(verified_note) <= 1000),
  community_context text default '' check (char_length(community_context) <= 2000),
  passport_id text default '' check (char_length(passport_id) <= 128),
  voice_descriptions jsonb not null default '{}'::jsonb,
  voice_script_overrides jsonb not null default '{}'::jsonb,
  verified_heritage boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_crafts_district on public.crafts (district);

-- ----------------------------------------------------------------------------
-- 3. PRODUCTS (Marketplace Listings — Artisan & Student Creators)
-- ----------------------------------------------------------------------------
create table if not exists public.products (
  id text primary key check (char_length(id) between 1 and 128),
  name text not null check (char_length(trim(name)) between 2 and 160),
  price numeric(10, 2) not null check (price > 0 and price <= 500000),
  category text not null check (char_length(category) between 2 and 80),
  craft_id text not null references public.crafts(id) on update cascade,
  craft_name text not null default '' check (char_length(craft_name) <= 120),
  creator_user_id uuid references auth.users(id) on delete set null,
  creator_type text not null default 'ARTISAN' check (creator_type in ('ARTISAN', 'STUDENT')),
  artisan_id text not null default '' check (char_length(artisan_id) <= 128),
  artisan_name text not null default '' check (char_length(artisan_name) <= 140),
  student_creator_id text check (student_creator_id is null or char_length(student_creator_id) <= 128),
  student_creator_name text check (student_creator_name is null or char_length(student_creator_name) <= 120),
  student_college text check (student_college is null or char_length(student_college) <= 140),
  district text not null default 'Mayurbhanj' check (char_length(district) <= 80),
  verified_origin_location text default '' check (char_length(verified_origin_location) <= 160),
  rating numeric(3, 2) not null default 4.8 check (rating >= 0 and rating <= 5),
  review_count integer not null default 0 check (review_count >= 0),
  images text[] not null default '{}',
  image_gallery jsonb not null default '[]'::jsonb,
  image_alt text default '' check (char_length(image_alt) <= 240),
  description text not null default '' check (char_length(description) <= 3000),
  materials text default '' check (char_length(materials) <= 1000),
  manufacturing_details text default '' check (char_length(manufacturing_details) <= 2000),
  cultural_story text default '' check (char_length(cultural_story) <= 2500),
  available_colors text[] not null default '{}',
  available_sizes text[] not null default '{}',
  stock integer not null default 1 check (stock >= 0 and stock <= 10000),
  customizable boolean not null default false,
  customizable_product_type text check (customizable_product_type is null or char_length(customizable_product_type) <= 80),
  delivery_estimate text not null default '5–7 business days' check (char_length(delivery_estimate) <= 80),
  approval_status text not null default 'PENDING' check (approval_status in ('PENDING', 'APPROVED', 'REJECTED')),
  featured boolean not null default false,
  is_demo_listing boolean not null default false,
  voice_descriptions jsonb not null default '{}'::jsonb,
  voice_script_overrides jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_products_approval_status on public.products (approval_status);
create index if not exists idx_products_creator_user_id on public.products (creator_user_id);
create index if not exists idx_products_craft_id on public.products (craft_id);
create index if not exists idx_products_artisan_id on public.products (artisan_id);

-- ----------------------------------------------------------------------------
-- 4. ORDERS (Buyer Checkout & Artisan/Student Fulfillment)
-- ----------------------------------------------------------------------------
create table if not exists public.orders (
  id text primary key check (char_length(id) between 1 and 128),
  order_number text not null unique check (char_length(order_number) between 3 and 64),
  buyer_id uuid not null references auth.users(id) on delete cascade,
  buyer_name text not null check (char_length(buyer_name) <= 120),
  buyer_email text not null check (char_length(buyer_email) <= 160),
  items jsonb not null default '[]'::jsonb,
  artisan_ids text[] not null default '{}',
  artisan_user_ids uuid[] not null default '{}',
  student_creator_ids text[] not null default '{}',
  subtotal numeric(10, 2) not null check (subtotal >= 0),
  shipping_fee numeric(10, 2) not null default 0 check (shipping_fee >= 0),
  total_amount numeric(10, 2) not null check (total_amount > 0 and total_amount <= 1000000),
  status text not null default 'Placed'
    check (status in ('Placed', 'Accepted', 'Crafting', 'Shipped', 'Delivered', 'Cancelled')),
  shipping_address jsonb not null default '{}'::jsonb,
  payment_method text not null default 'Demo UPI'
    check (payment_method in ('Demo UPI', 'Demo Card', 'Demo Cash on Delivery')),
  is_demo_checkout boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_orders_buyer_id on public.orders (buyer_id);
create index if not exists idx_orders_artisan_user_ids on public.orders using gin (artisan_user_ids);
create index if not exists idx_orders_status on public.orders (status);

-- ----------------------------------------------------------------------------
-- 5. CUSTOMIZATIONS (KalaMorph Saved Designs & Artisan Custom Requests)
-- ----------------------------------------------------------------------------
create table if not exists public.customizations (
  id text primary key check (char_length(id) between 1 and 128),
  record_type text not null default 'REQUEST' check (record_type in ('DESIGN', 'REQUEST')),
  request_number text unique,
  buyer_id uuid not null references auth.users(id) on delete cascade,
  buyer_name text not null default '' check (char_length(buyer_name) <= 120),
  buyer_email text not null default '' check (char_length(buyer_email) <= 160),
  artisan_id text check (artisan_id is null or char_length(artisan_id) <= 128),
  artisan_user_id uuid references auth.users(id) on delete set null,
  artisan_name text default '' check (char_length(artisan_name) <= 140),
  product_id text check (product_id is null or char_length(product_id) <= 128),
  product_name text default '' check (char_length(product_name) <= 160),
  product_category text default '' check (char_length(product_category) <= 80),
  product_type text not null default 'Saree' check (char_length(product_type) <= 80),
  design_title text not null check (char_length(trim(design_title)) between 1 and 180),
  craft_inspiration text default '' check (char_length(craft_inspiration) <= 160),
  design_description text default '' check (char_length(design_description) <= 3000),
  art_style text default '' check (char_length(art_style) <= 120),
  color_combination text default '' check (char_length(color_combination) <= 120),
  placement text default '' check (char_length(placement) <= 120),
  motif_density text default 'Balanced' check (char_length(motif_density) <= 40),
  material_preferences text default '' check (char_length(material_preferences) <= 500),
  color_preferences text default '' check (char_length(color_preferences) <= 500),
  size_specifications text default '' check (char_length(size_specifications) <= 500),
  reference_image_url text check (reference_image_url is null or char_length(reference_image_url) <= 500000),
  generated_image_url text check (generated_image_url is null or char_length(generated_image_url) <= 500000),
  image_preference text default 'Studio Product' check (char_length(image_preference) <= 80),
  design_prompt text default '' check (char_length(design_prompt) <= 2000),
  estimated_price numeric(10, 2) not null default 0 check (estimated_price >= 0 and estimated_price <= 500000),
  requested_budget numeric(10, 2) check (requested_budget is null or (requested_budget >= 0 and requested_budget <= 500000)),
  proposed_price numeric(10, 2) check (proposed_price is null or (proposed_price >= 0 and proposed_price <= 500000)),
  agreed_price numeric(10, 2) check (agreed_price is null or (agreed_price >= 0 and agreed_price <= 500000)),
  preferred_completion_date text default '',
  proposed_completion_date text default '',
  committed_completion_date text default '',
  expected_production_days integer check (expected_production_days is null or (expected_production_days between 1 and 365)),
  production_progress integer default 0 check (production_progress between 0 and 100),
  artisan_confirmed_feasibility boolean not null default false,
  buyer_approved_terms boolean not null default false,
  buyer_notes text default '' check (char_length(buyer_notes) <= 2000),
  artisan_reply text default '' check (char_length(artisan_reply) <= 2000),
  rejection_reason text default '' check (char_length(rejection_reason) <= 1000),
  status text not null default 'Pending' check (
    status in (
      'Pending', 'Accepted', 'Rejected', 'Modification Requested',
      'Awaiting Buyer Approval', 'In Production', 'Ready for Dispatch',
      'Completed', 'Cancelled', 'Saved'
    )
  ),
  passport_requested boolean not null default false,
  passport_id text check (passport_id is null or char_length(passport_id) <= 128),
  history jsonb not null default '[]'::jsonb,
  metadata jsonb not null default '{}'::jsonb,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_customizations_buyer_id on public.customizations (buyer_id);
create index if not exists idx_customizations_artisan_user_id on public.customizations (artisan_user_id);
create index if not exists idx_customizations_record_type on public.customizations (record_type);

-- ----------------------------------------------------------------------------
-- 6. STUDENT_PROJECTS (CraftLoop & Student Upcycling Projects)
-- ----------------------------------------------------------------------------
create table if not exists public.student_projects (
  id text primary key check (char_length(id) between 1 and 128),
  student_id uuid not null references auth.users(id) on delete cascade,
  author_name text not null check (char_length(trim(author_name)) between 1 and 120),
  author_role text not null default 'STUDENT' check (author_role in ('BUYER', 'ARTISAN', 'STUDENT', 'ADMIN')),
  college text default '' check (char_length(college) <= 140),
  district text not null default 'Mayurbhanj' check (char_length(district) <= 80),
  title text not null check (char_length(trim(title)) between 2 and 160),
  source_material text not null check (char_length(trim(source_material)) between 2 and 200),
  output_product text default '' check (char_length(output_product) <= 160),
  description text not null check (char_length(trim(description)) between 5 and 3000),
  steps text[] not null default '{}',
  image_url text check (image_url is null or char_length(image_url) <= 500000),
  is_public boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_student_projects_student_id on public.student_projects (student_id);
create index if not exists idx_student_projects_is_public on public.student_projects (is_public);

-- ----------------------------------------------------------------------------
-- 7. SAFE PUBLIC CREATOR DIRECTORY VIEW (Zero PII — omits email & phone)
-- ----------------------------------------------------------------------------
create or replace view public.public_creator_directory
with (security_invoker = false) as
select
  id,
  role,
  full_name,
  district,
  village,
  artisan_id,
  studio_name,
  craft_id,
  craft_specialty,
  experience_years,
  verified,
  availability_status,
  typical_turnaround_days,
  student_creator_id,
  college,
  department,
  year_of_study,
  craft_focus,
  bio,
  story,
  avatar_url,
  account_status,
  is_demo,
  created_at
from public.profiles
where role in ('ARTISAN', 'STUDENT')
  and account_status = 'ACTIVE';

grant select on public.public_creator_directory to anon, authenticated;

-- ----------------------------------------------------------------------------
-- 8. SECURITY HELPER FUNCTIONS (SECURITY DEFINER + pinned search_path)
-- ----------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create or replace function public.current_user_role()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select role from public.profiles where id = auth.uid() limit 1;
$$;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (select role = 'ADMIN' and account_status = 'ACTIVE' from public.profiles where id = auth.uid()),
    false
  );
$$;

create or replace function public.is_artisan()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (select role = 'ARTISAN' and account_status = 'ACTIVE' from public.profiles where id = auth.uid()),
    false
  );
$$;

create or replace function public.is_student()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (select role = 'STUDENT' and account_status = 'ACTIVE' from public.profiles where id = auth.uid()),
    false
  );
$$;

-- Automatically create a safe profile row on Supabase Auth user signup.
-- SECURITY: Never allows self-escalation to ARTISAN or ADMIN via signup metadata.
-- Only verified root admin email (tamannakalia745@gmail.com) or an existing Admin can grant ADMIN/ARTISAN roles.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  normalized_email text := lower(coalesce(new.email, ''));
  requested_role text := upper(coalesce(new.raw_user_meta_data ->> 'role', 'BUYER'));
  assigned_role text := 'BUYER';
  derived_name text := coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''),
    nullif(trim(new.raw_user_meta_data ->> 'name'), ''),
    split_part(normalized_email, '@', 1),
    'RUPANTARA Member'
  );
  provider_name text := case
    when coalesce(new.raw_app_meta_data ->> 'provider', 'email') = 'google' then 'google'
    else 'password'
  end;
  generated_student_id text := null;
begin
  if normalized_email = 'tamannakalia745@gmail.com' and new.email_confirmed_at is not null then
    assigned_role := 'ADMIN';
  elsif requested_role = 'STUDENT' then
    assigned_role := 'STUDENT';
    generated_student_id := 'stu-' || substr(replace(new.id::text, '-', ''), 1, 12);
  else
    assigned_role := 'BUYER';
  end if;

  insert into public.profiles (
    id,
    full_name,
    email,
    phone,
    district,
    role,
    account_status,
    auth_provider,
    student_creator_id,
    college,
    department,
    year_of_study,
    craft_focus,
    bio,
    story
  )
  values (
    new.id,
    left(derived_name, 120),
    left(normalized_email, 160),
    left(coalesce(new.raw_user_meta_data ->> 'phone', ''), 24),
    left(coalesce(nullif(trim(new.raw_user_meta_data ->> 'district'), ''), 'Mayurbhanj, Odisha'), 80),
    assigned_role,
    'ACTIVE',
    provider_name,
    generated_student_id,
    case when assigned_role = 'STUDENT' then left(coalesce(new.raw_user_meta_data ->> 'college', ''), 140) else null end,
    case when assigned_role = 'STUDENT' then left(coalesce(new.raw_user_meta_data ->> 'department', 'Campus Creative Collective'), 120) else null end,
    case when assigned_role = 'STUDENT' then left(coalesce(new.raw_user_meta_data ->> 'year_of_study', '2nd Year'), 40) else null end,
    case when assigned_role = 'STUDENT' then left(coalesce(new.raw_user_meta_data ->> 'craft_focus', 'Handmade Campus Craft'), 140) else null end,
    left(coalesce(new.raw_user_meta_data ->> 'bio', ''), 1500),
    left(coalesce(new.raw_user_meta_data ->> 'story', ''), 2000)
  )
  on conflict (id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Prevent non-admins from mutating privileged columns on profiles
create or replace function public.protect_profile_privileged_columns()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    if new.role is distinct from old.role then
      raise exception 'Only administrators may change account roles.';
    end if;
    if new.account_status is distinct from old.account_status then
      raise exception 'Only administrators may change account status.';
    end if;
    if new.verified is distinct from old.verified then
      raise exception 'Only administrators may change verification status.';
    end if;
    if new.artisan_id is distinct from old.artisan_id then
      raise exception 'Only administrators may assign artisan studio IDs.';
    end if;
    if new.student_creator_id is distinct from old.student_creator_id then
      raise exception 'Only administrators may change student creator IDs.';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_protect_profile_privileged_columns on public.profiles;
create trigger trg_protect_profile_privileged_columns
  before update on public.profiles
  for each row execute function public.protect_profile_privileged_columns();

-- Prevent non-admins from self-approving or featuring products
create or replace function public.protect_product_moderation_columns()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    if tg_op = 'INSERT' then
      new.approval_status := 'PENDING';
      new.featured := false;
    elsif tg_op = 'UPDATE' then
      new.approval_status := old.approval_status;
      new.featured := old.featured;
      new.creator_user_id := old.creator_user_id;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_protect_product_moderation on public.products;
create trigger trg_protect_product_moderation
  before insert or update on public.products
  for each row execute function public.protect_product_moderation_columns();

-- updated_at triggers on all 6 tables
drop trigger if exists trg_profiles_updated_at on public.profiles;
create trigger trg_profiles_updated_at before update on public.profiles
  for each row execute function public.set_updated_at();

drop trigger if exists trg_crafts_updated_at on public.crafts;
create trigger trg_crafts_updated_at before update on public.crafts
  for each row execute function public.set_updated_at();

drop trigger if exists trg_products_updated_at on public.products;
create trigger trg_products_updated_at before update on public.products
  for each row execute function public.set_updated_at();

drop trigger if exists trg_orders_updated_at on public.orders;
create trigger trg_orders_updated_at before update on public.orders
  for each row execute function public.set_updated_at();

drop trigger if exists trg_customizations_updated_at on public.customizations;
create trigger trg_customizations_updated_at before update on public.customizations
  for each row execute function public.set_updated_at();

drop trigger if exists trg_student_projects_updated_at on public.student_projects;
create trigger trg_student_projects_updated_at before update on public.student_projects
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 9. ROW LEVEL SECURITY (RLS) POLICIES FOR EVERY TABLE
-- ----------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.crafts enable row level security;
alter table public.products enable row level security;
alter table public.orders enable row level security;
alter table public.customizations enable row level security;
alter table public.student_projects enable row level security;

-- === PROFILES ===
drop policy if exists "profiles_select_own_or_admin" on public.profiles;
create policy "profiles_select_own_or_admin"
  on public.profiles for select
  using (auth.uid() = id or public.is_admin());

drop policy if exists "profiles_insert_self_buyer_student_or_admin" on public.profiles;
create policy "profiles_insert_self_buyer_student_or_admin"
  on public.profiles for insert
  with check (
    public.is_admin()
    or (
      auth.uid() = id
      and role in ('BUYER', 'STUDENT')
      and account_status = 'ACTIVE'
      and verified = false
    )
  );

drop policy if exists "profiles_update_own_or_admin" on public.profiles;
create policy "profiles_update_own_or_admin"
  on public.profiles for update
  using (auth.uid() = id or public.is_admin())
  with check (auth.uid() = id or public.is_admin());

drop policy if exists "profiles_delete_admin_only" on public.profiles;
create policy "profiles_delete_admin_only"
  on public.profiles for delete
  using (public.is_admin());

-- === CRAFTS ===
drop policy if exists "crafts_select_public" on public.crafts;
create policy "crafts_select_public"
  on public.crafts for select
  using (true);

drop policy if exists "crafts_insert_admin_only" on public.crafts;
create policy "crafts_insert_admin_only"
  on public.crafts for insert
  with check (public.is_admin());

drop policy if exists "crafts_update_admin_only" on public.crafts;
create policy "crafts_update_admin_only"
  on public.crafts for update
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists "crafts_delete_admin_only" on public.crafts;
create policy "crafts_delete_admin_only"
  on public.crafts for delete
  using (public.is_admin());

-- === PRODUCTS ===
drop policy if exists "products_select_approved_owner_or_admin" on public.products;
create policy "products_select_approved_owner_or_admin"
  on public.products for select
  using (
    approval_status = 'APPROVED'
    or creator_user_id = auth.uid()
    or public.is_admin()
  );

drop policy if exists "products_insert_creator_or_admin" on public.products;
create policy "products_insert_creator_or_admin"
  on public.products for insert
  with check (
    public.is_admin()
    or (
      creator_user_id = auth.uid()
      and (
        (public.is_artisan() and creator_type = 'ARTISAN')
        or (public.is_student() and creator_type = 'STUDENT')
      )
      and approval_status = 'PENDING'
      and featured = false
    )
  );

drop policy if exists "products_update_owner_or_admin" on public.products;
create policy "products_update_owner_or_admin"
  on public.products for update
  using (creator_user_id = auth.uid() or public.is_admin())
  with check (creator_user_id = auth.uid() or public.is_admin());

drop policy if exists "products_delete_owner_or_admin" on public.products;
create policy "products_delete_owner_or_admin"
  on public.products for delete
  using (creator_user_id = auth.uid() or public.is_admin());

-- === ORDERS ===
drop policy if exists "orders_select_buyer_creator_or_admin" on public.orders;
create policy "orders_select_buyer_creator_or_admin"
  on public.orders for select
  using (
    buyer_id = auth.uid()
    or auth.uid() = any(artisan_user_ids)
    or public.is_admin()
  );

drop policy if exists "orders_insert_buyer_own" on public.orders;
create policy "orders_insert_buyer_own"
  on public.orders for insert
  with check (
    buyer_id = auth.uid()
    and status = 'Placed'
  );

drop policy if exists "orders_update_buyer_cancel_creator_or_admin" on public.orders;
create policy "orders_update_buyer_cancel_creator_or_admin"
  on public.orders for update
  using (
    public.is_admin()
    or (auth.uid() = any(artisan_user_ids) and status not in ('Delivered', 'Cancelled'))
    or (buyer_id = auth.uid() and status = 'Placed')
  )
  with check (
    public.is_admin()
    or (auth.uid() = any(artisan_user_ids) and status in ('Accepted', 'Crafting', 'Shipped', 'Delivered'))
    or (buyer_id = auth.uid() and status = 'Cancelled')
  );

drop policy if exists "orders_delete_admin_only" on public.orders;
create policy "orders_delete_admin_only"
  on public.orders for delete
  using (public.is_admin());

-- === CUSTOMIZATIONS ===
drop policy if exists "customizations_select_owner_artisan_or_admin" on public.customizations;
create policy "customizations_select_owner_artisan_or_admin"
  on public.customizations for select
  using (
    buyer_id = auth.uid()
    or artisan_user_id = auth.uid()
    or public.is_admin()
  );

drop policy if exists "customizations_insert_buyer_own" on public.customizations;
create policy "customizations_insert_buyer_own"
  on public.customizations for insert
  with check (buyer_id = auth.uid());

drop policy if exists "customizations_update_buyer_artisan_or_admin" on public.customizations;
create policy "customizations_update_buyer_artisan_or_admin"
  on public.customizations for update
  using (
    buyer_id = auth.uid()
    or artisan_user_id = auth.uid()
    or public.is_admin()
  )
  with check (
    buyer_id = auth.uid()
    or artisan_user_id = auth.uid()
    or public.is_admin()
  );

drop policy if exists "customizations_delete_owner_or_admin" on public.customizations;
create policy "customizations_delete_owner_or_admin"
  on public.customizations for delete
  using (buyer_id = auth.uid() or public.is_admin());

-- === STUDENT_PROJECTS ===
drop policy if exists "student_projects_select_public_owner_or_admin" on public.student_projects;
create policy "student_projects_select_public_owner_or_admin"
  on public.student_projects for select
  using (
    is_public = true
    or student_id = auth.uid()
    or public.is_admin()
  );

drop policy if exists "student_projects_insert_student_own" on public.student_projects;
create policy "student_projects_insert_student_own"
  on public.student_projects for insert
  with check (
    student_id = auth.uid()
    and (public.is_student() or public.is_admin() or public.is_artisan())
  );

drop policy if exists "student_projects_update_owner_or_admin" on public.student_projects;
create policy "student_projects_update_owner_or_admin"
  on public.student_projects for update
  using (student_id = auth.uid() or public.is_admin())
  with check (student_id = auth.uid() or public.is_admin());

drop policy if exists "student_projects_delete_owner_or_admin" on public.student_projects;
create policy "student_projects_delete_owner_or_admin"
  on public.student_projects for delete
  using (student_id = auth.uid() or public.is_admin());
