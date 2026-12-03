-- ============================================================================
-- RUPANTARA — Migration 002: Complete Persistence, Dedicated Tables & Storage
-- Migration: 002_rupantara_persistence_and_storage.sql
--
-- Builds cleanly on 001_rupantara_schema.sql (safe & idempotent; never drops data).
-- Adds:
--   1. Official Mayurbhanj & Odisha heritage crafts seed in public.crafts
--   2. Synced product_name & image_url columns + creator-friendly RLS on public.products
--   3. Dedicated public.customization_requests table with buyer/artisan/admin RLS
--   4. Dedicated public.craft_passports (Kala Passport) table with QR-public read + RLS
--   5. CraftLoop creative_reuse_directions & reference_image_url on public.student_projects
--   6. 4 Supabase Storage buckets + RLS policies:
--        - product-images
--        - customization-references
--        - craftloop-references
--        - kalamorph-designs
--
-- Run this script once in: Supabase Dashboard -> SQL Editor -> New Query -> Run
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. ADDITIONAL SECURITY HELPER FUNCTIONS (SECURITY DEFINER + pinned search_path)
-- ----------------------------------------------------------------------------
create or replace function public.current_user_artisan_id()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select artisan_id from public.profiles where id = auth.uid() limit 1;
$$;

create or replace function public.current_user_student_id()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select student_creator_id from public.profiles where id = auth.uid() limit 1;
$$;

-- ----------------------------------------------------------------------------
-- 2. SEED OFFICIAL MAYURBHANJ & ODISHA HERITAGE CRAFTS (prevents FK errors on products)
-- ----------------------------------------------------------------------------
insert into public.crafts (id, name, subtitle, district, craft_type, material, art_category, summary, verified_heritage)
values
  ('sabai-grass', 'Sabai Grass Craft', 'Hand-braided natural fibre homeware from Mayurbhanj', 'Mayurbhanj', 'Natural Fibre', 'Wild Sabai Grass & Natural Dyes', 'Natural Fibre Craft', 'Traditional Mayurbhanj Sabai grass weaving practiced by rural women collectives in Gohaldihi and Baripada.', true),
  ('dhokra-craft', 'Dhokra Metal Craft', 'Ancient lost-wax non-ferrous metal casting', 'Mayurbhanj', 'Metalwork', 'Bell Metal, Brass & Beeswax', 'Tribal Metal Art', 'Centuries-old lost-wax brass casting practiced by artisans in Kuliana and Kudiakhunta, Mayurbhanj.', true),
  ('terracotta-craft', 'Terracotta and Clay Art', 'Hand-thrown earth clay pottery & ritual figurines', 'Mayurbhanj', 'Pottery & Clay', 'Local Riverbank Clay & Natural Slip', 'Ceramic & Clay Heritage', 'Handcrafted earthenware, lamps, and terracotta sculptures fired in traditional village kilns.', true),
  ('stone-carving', 'Stone Carving', 'Chlorite & soapstone temple sculpture tradition', 'Mayurbhanj', 'Stone Sculpture', 'Khiching Black Chlorite Stone', 'Sculptural Heritage', 'Fine stone carving rooted in Khiching and Kesana artisan guilds of Mayurbhanj.', true),
  ('cane-bamboo', 'Cane and Bamboo Craft', 'Sustainable handwoven bamboo utility & decor', 'Mayurbhanj', 'Bamboo & Cane', 'Seasoned Forest Bamboo & Cane', 'Natural Fibre Craft', 'Lightweight baskets, lamps, and furniture woven by forest-edge communities.', true),
  ('sal-leaf-craft', 'Sal Leaf Craft', 'Biodegradable stitched Sal leaf tableware', 'Mayurbhanj', 'Forest Craft', 'Sun-dried Similipal Sal Leaves', 'Eco-Tableware Craft', 'Hand-stitched eco-friendly plates and bowls made by tribal SHGs around Similipal.', true),
  ('tribal-jewellery', 'Tribal Jewellery', 'Handcrafted brass, bead & silver-tone ornaments', 'Mayurbhanj', 'Jewellery', 'Brass, Glass Beads & Cotton Cord', 'Tribal Adornment', 'Distinctive Santali and Ho tribal ornaments blending brass casting and natural beadwork.', true),
  ('tassar-textiles', 'Tassar Textiles', 'Hand-spun wild Tassar silk weaving & folk painting', 'Mayurbhanj', 'Handloom Textile', 'Wild Similipal Tassar Silk', 'Handloom Heritage', 'Lustrous wild Tassar silk sarees, stoles, and yardage woven on pit looms in Mayurbhanj.', true),
  ('wooden-crafts', 'Wooden Crafts', 'Hand-carved sal & gambhari wood decor', 'Mayurbhanj', 'Woodcraft', 'Seasoned Sal & Gambhari Wood', 'Carved Wood Heritage', 'Traditional wooden bowls, masks, and relief panels carved by local woodcraft families.', true),
  ('traditional-folk-art', 'Traditional Folk Art & Mayurbhanj Chhau', 'Saura, Sohrai & Mayurbhanj Chhau heritage visuals', 'Mayurbhanj', 'Folk Painting & Mask', 'Natural Mineral Pigments & Handmade Paper', 'Tribal & Folk Art', 'Iconic Saura wall motifs, Sohrai harvest paintings, and Chhau ceremonial artistry.', true),
  ('brass-bell-metal', 'Brass and Bell Metal', 'Hand-beaten Kansa & brass vessels', 'Mayurbhanj', 'Metalwork', 'Kansa Bell Metal & Brass', 'Metalcraft Heritage', 'Resonant hand-forged Kansa bowls, diyas, and ceremonial utensils.', true),
  ('lacquered-toys', 'Lacquered Toys & Local Crafts', 'Natural lac-coated turned wood toys', 'Mayurbhanj', 'Lac Craft', 'Turned Softwood & Natural Lac', 'Folk Toy Heritage', 'Vibrant hand-turned wooden figurines finished with organic lac polish.', true)
on conflict (id) do nothing;

-- ----------------------------------------------------------------------------
-- 3. PRODUCTS ENHANCEMENTS (product_name & image_url aliases + creator RLS)
-- ----------------------------------------------------------------------------
alter table public.products
  add column if not exists product_name text,
  add column if not exists image_url text;

update public.products
set
  product_name = coalesce(nullif(trim(product_name), ''), name),
  image_url = coalesce(nullif(trim(image_url), ''), images[1], '')
where product_name is null or image_url is null;

create or replace function public.sync_product_alias_columns()
returns trigger
language plpgsql
as $$
begin
  if new.name is null or trim(new.name) = '' then
    new.name := coalesce(nullif(trim(new.product_name), ''), 'Handcrafted Piece');
  end if;
  new.product_name := new.name;

  if (new.images is null or cardinality(new.images) = 0) and new.image_url is not null and trim(new.image_url) <> '' then
    new.images := array[trim(new.image_url)];
  end if;
  if new.image_url is null or trim(new.image_url) = '' then
    new.image_url := coalesce(new.images[1], '');
  end if;
  return new;
end;
$$;

drop trigger if exists trg_sync_product_alias_columns on public.products;
create trigger trg_sync_product_alias_columns
  before insert or update on public.products
  for each row execute function public.sync_product_alias_columns();

-- Allow verified/active artisans & students to publish listings directly while keeping `featured` admin-only
create or replace function public.protect_product_moderation_columns()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    if tg_op = 'INSERT' then
      if new.approval_status not in ('PENDING', 'APPROVED') then
        new.approval_status := 'APPROVED';
      end if;
      new.featured := false;
    elsif tg_op = 'UPDATE' then
      new.featured := old.featured;
      new.creator_user_id := old.creator_user_id;
    end if;
  end if;
  return new;
end;
$$;

drop policy if exists "products_select_approved_owner_or_admin" on public.products;
create policy "products_select_approved_owner_or_admin"
  on public.products for select
  using (
    approval_status = 'APPROVED'
    or creator_user_id = auth.uid()
    or (artisan_id <> '' and artisan_id = public.current_user_artisan_id())
    or (student_creator_id is not null and student_creator_id = public.current_user_student_id())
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
      and approval_status in ('PENDING', 'APPROVED')
      and featured = false
    )
  );

drop policy if exists "products_update_owner_or_admin" on public.products;
create policy "products_update_owner_or_admin"
  on public.products for update
  using (
    creator_user_id = auth.uid()
    or (artisan_id <> '' and artisan_id = public.current_user_artisan_id())
    or (student_creator_id is not null and student_creator_id = public.current_user_student_id())
    or public.is_admin()
  )
  with check (
    creator_user_id = auth.uid()
    or (artisan_id <> '' and artisan_id = public.current_user_artisan_id())
    or (student_creator_id is not null and student_creator_id = public.current_user_student_id())
    or public.is_admin()
  );

drop policy if exists "products_delete_owner_or_admin" on public.products;
create policy "products_delete_owner_or_admin"
  on public.products for delete
  using (
    creator_user_id = auth.uid()
    or (artisan_id <> '' and artisan_id = public.current_user_artisan_id())
    or (student_creator_id is not null and student_creator_id = public.current_user_student_id())
    or public.is_admin()
  );

-- ----------------------------------------------------------------------------
-- 4. DEDICATED CUSTOMIZATION_REQUESTS TABLE (Req 4)
-- ----------------------------------------------------------------------------
create table if not exists public.customization_requests (
  id text primary key check (char_length(id) between 1 and 128),
  request_number text unique,
  buyer_id uuid not null references auth.users(id) on delete cascade,
  buyer_name text not null default '' check (char_length(buyer_name) <= 120),
  buyer_email text not null default '' check (char_length(buyer_email) <= 160),
  artisan_id text not null check (char_length(artisan_id) between 1 and 128),
  artisan_user_id uuid references auth.users(id) on delete set null,
  artisan_name text default '' check (char_length(artisan_name) <= 140),
  product_id text check (product_id is null or char_length(product_id) <= 128),
  product_name text default '' check (char_length(product_name) <= 160),
  product_category text default '' check (char_length(product_category) <= 80),
  product_type text not null default 'Saree' check (char_length(product_type) <= 80),
  design_title text not null check (char_length(trim(design_title)) between 1 and 180),
  craft_inspiration text default '' check (char_length(craft_inspiration) <= 160),
  customization_description text not null default '' check (char_length(customization_description) <= 3000),
  material_preferences text default '' check (char_length(material_preferences) <= 500),
  color_preferences text default '' check (char_length(color_preferences) <= 500),
  size_specifications text default '' check (char_length(size_specifications) <= 500),
  reference_image_url text check (reference_image_url is null or char_length(reference_image_url) <= 500000),
  generated_image_url text check (generated_image_url is null or char_length(generated_image_url) <= 500000),
  image_preference text default 'Studio Product' check (char_length(image_preference) <= 80),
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
      'Completed', 'Cancelled'
    )
  ),
  passport_requested boolean not null default false,
  passport_id text check (passport_id is null or char_length(passport_id) <= 128),
  history jsonb not null default '[]'::jsonb,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_customization_requests_buyer_id on public.customization_requests (buyer_id);
create index if not exists idx_customization_requests_artisan_id on public.customization_requests (artisan_id);
create index if not exists idx_customization_requests_artisan_user_id on public.customization_requests (artisan_user_id);
create index if not exists idx_customization_requests_status on public.customization_requests (status);
create index if not exists idx_customization_requests_created_at on public.customization_requests (created_at desc);

drop trigger if exists trg_customization_requests_updated_at on public.customization_requests;
create trigger trg_customization_requests_updated_at before update on public.customization_requests
  for each row execute function public.set_updated_at();

alter table public.customization_requests enable row level security;

drop policy if exists "customization_requests_select_participants_or_admin" on public.customization_requests;
create policy "customization_requests_select_participants_or_admin"
  on public.customization_requests for select
  using (
    buyer_id = auth.uid()
    or artisan_user_id = auth.uid()
    or artisan_id = public.current_user_artisan_id()
    or public.is_admin()
  );

drop policy if exists "customization_requests_insert_buyer_or_admin" on public.customization_requests;
create policy "customization_requests_insert_buyer_or_admin"
  on public.customization_requests for insert
  with check (
    buyer_id = auth.uid()
    or public.is_admin()
  );

drop policy if exists "customization_requests_update_participants_or_admin" on public.customization_requests;
create policy "customization_requests_update_participants_or_admin"
  on public.customization_requests for update
  using (
    buyer_id = auth.uid()
    or artisan_user_id = auth.uid()
    or artisan_id = public.current_user_artisan_id()
    or public.is_admin()
  )
  with check (
    buyer_id = auth.uid()
    or artisan_user_id = auth.uid()
    or artisan_id = public.current_user_artisan_id()
    or public.is_admin()
  );

drop policy if exists "customization_requests_delete_owner_or_admin" on public.customization_requests;
create policy "customization_requests_delete_owner_or_admin"
  on public.customization_requests for delete
  using (buyer_id = auth.uid() or public.is_admin());

-- Backfill any existing REQUEST rows from public.customizations
insert into public.customization_requests (
  id, request_number, buyer_id, buyer_name, buyer_email, artisan_id, artisan_user_id,
  artisan_name, product_id, product_name, product_category, product_type, design_title,
  craft_inspiration, customization_description, material_preferences, color_preferences,
  size_specifications, reference_image_url, generated_image_url, image_preference,
  estimated_price, requested_budget, proposed_price, agreed_price,
  preferred_completion_date, proposed_completion_date, committed_completion_date,
  expected_production_days, production_progress, artisan_confirmed_feasibility,
  buyer_approved_terms, buyer_notes, artisan_reply, rejection_reason, status,
  passport_requested, passport_id, history, completed_at, created_at, updated_at
)
select
  id, request_number, buyer_id, buyer_name, buyer_email, coalesce(artisan_id, 'art-sabai-01'),
  artisan_user_id, artisan_name, product_id, product_name, product_category, product_type,
  design_title, craft_inspiration, coalesce(design_description, ''), material_preferences,
  color_preferences, size_specifications, reference_image_url, generated_image_url,
  image_preference, estimated_price, requested_budget, proposed_price, agreed_price,
  preferred_completion_date, proposed_completion_date, committed_completion_date,
  expected_production_days, production_progress, artisan_confirmed_feasibility,
  buyer_approved_terms, buyer_notes, artisan_reply, rejection_reason,
  case when status = 'Saved' then 'Pending' else status end,
  passport_requested, passport_id, history, completed_at, created_at, updated_at
from public.customizations
where record_type = 'REQUEST'
on conflict (id) do nothing;

-- Also allow artisans to read legacy customizations requests by artisan_id
drop policy if exists "customizations_select_owner_artisan_or_admin" on public.customizations;
create policy "customizations_select_owner_artisan_or_admin"
  on public.customizations for select
  using (
    buyer_id = auth.uid()
    or artisan_user_id = auth.uid()
    or (artisan_id is not null and artisan_id = public.current_user_artisan_id())
    or public.is_admin()
  );

drop policy if exists "customizations_update_buyer_artisan_or_admin" on public.customizations;
create policy "customizations_update_buyer_artisan_or_admin"
  on public.customizations for update
  using (
    buyer_id = auth.uid()
    or artisan_user_id = auth.uid()
    or (artisan_id is not null and artisan_id = public.current_user_artisan_id())
    or public.is_admin()
  )
  with check (
    buyer_id = auth.uid()
    or artisan_user_id = auth.uid()
    or (artisan_id is not null and artisan_id = public.current_user_artisan_id())
    or public.is_admin()
  );

-- ----------------------------------------------------------------------------
-- 5. KALA PASSPORTS TABLE (public.craft_passports — Req 5)
-- ----------------------------------------------------------------------------
create table if not exists public.craft_passports (
  id text primary key check (char_length(id) between 1 and 128),
  accession_code text not null unique check (char_length(accession_code) between 3 and 80),
  craft_id text not null check (char_length(craft_id) between 1 and 128),
  craft_name text not null check (char_length(craft_name) between 2 and 200),
  origin_district text not null default 'Mayurbhanj' check (char_length(origin_district) <= 160),
  state text not null default 'Odisha, India' check (char_length(state) <= 80),
  cultural_history text not null default '' check (char_length(cultural_history) <= 4000),
  materials text[] not null default '{}',
  traditional_methods text[] not null default '{}',
  associated_motifs text[] not null default '{}',
  artisan_studio_name text not null default '' check (char_length(artisan_studio_name) <= 160),
  issued_by_artisan_id text check (issued_by_artisan_id is null or char_length(issued_by_artisan_id) <= 128),
  artisan_user_id uuid references auth.users(id) on delete set null,
  buyer_id uuid references auth.users(id) on delete set null,
  linked_product_ids text[] not null default '{}',
  linked_order_id text check (linked_order_id is null or char_length(linked_order_id) <= 128),
  linked_customization_request_id text check (linked_customization_request_id is null or char_length(linked_customization_request_id) <= 128),
  product_photo_url text check (product_photo_url is null or char_length(product_photo_url) <= 500000),
  physical_product_verified boolean not null default true,
  verification_url text not null default '' check (char_length(verification_url) <= 240),
  record_classification text not null default 'Verified Artisan Product Passport' check (char_length(record_classification) <= 120),
  verified_claims text[] not null default '{}',
  needs_verification text[] not null default '{}',
  issued_at timestamptz not null default now(),
  completed_date text default '',
  last_updated text default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_craft_passports_artisan_id on public.craft_passports (issued_by_artisan_id);
create index if not exists idx_craft_passports_artisan_user_id on public.craft_passports (artisan_user_id);
create index if not exists idx_craft_passports_buyer_id on public.craft_passports (buyer_id);
create index if not exists idx_craft_passports_creq_id on public.craft_passports (linked_customization_request_id);

drop trigger if exists trg_craft_passports_updated_at on public.craft_passports;
create trigger trg_craft_passports_updated_at before update on public.craft_passports
  for each row execute function public.set_updated_at();

alter table public.craft_passports enable row level security;

-- Public read enables QR authenticity verification without exposing private PII
drop policy if exists "craft_passports_select_public" on public.craft_passports;
create policy "craft_passports_select_public"
  on public.craft_passports for select
  using (true);

drop policy if exists "craft_passports_insert_artisan_buyer_or_admin" on public.craft_passports;
create policy "craft_passports_insert_artisan_buyer_or_admin"
  on public.craft_passports for insert
  with check (
    public.is_admin()
    or (public.is_artisan() and artisan_user_id = auth.uid())
    or buyer_id = auth.uid()
  );

drop policy if exists "craft_passports_update_artisan_or_admin" on public.craft_passports;
create policy "craft_passports_update_artisan_or_admin"
  on public.craft_passports for update
  using (public.is_admin() or artisan_user_id = auth.uid())
  with check (public.is_admin() or artisan_user_id = auth.uid());

drop policy if exists "craft_passports_delete_admin_only" on public.craft_passports;
create policy "craft_passports_delete_admin_only"
  on public.craft_passports for delete
  using (public.is_admin());

-- ----------------------------------------------------------------------------
-- 6. CRAFTLOOP / STUDENT_PROJECTS ENHANCEMENTS (Req 5)
-- ----------------------------------------------------------------------------
alter table public.student_projects
  add column if not exists creative_reuse_directions jsonb not null default '[]'::jsonb,
  add column if not exists reference_image_url text;

drop policy if exists "student_projects_insert_student_own" on public.student_projects;
create policy "student_projects_insert_student_own"
  on public.student_projects for insert
  with check (
    student_id = auth.uid()
  );

-- Also ensure orders RLS lets artisans/students match by their profile artisan_id / student_creator_id
drop policy if exists "orders_select_buyer_creator_or_admin" on public.orders;
create policy "orders_select_buyer_creator_or_admin"
  on public.orders for select
  using (
    buyer_id = auth.uid()
    or auth.uid() = any(artisan_user_ids)
    or (public.current_user_artisan_id() is not null and public.current_user_artisan_id() = any(artisan_ids))
    or (public.current_user_student_id() is not null and public.current_user_student_id() = any(student_creator_ids))
    or public.is_admin()
  );

drop policy if exists "orders_update_buyer_cancel_creator_or_admin" on public.orders;
create policy "orders_update_buyer_cancel_creator_or_admin"
  on public.orders for update
  using (
    public.is_admin()
    or (
      (
        auth.uid() = any(artisan_user_ids)
        or (public.current_user_artisan_id() is not null and public.current_user_artisan_id() = any(artisan_ids))
        or (public.current_user_student_id() is not null and public.current_user_student_id() = any(student_creator_ids))
      )
      and status not in ('Delivered', 'Cancelled')
    )
    or (buyer_id = auth.uid() and status = 'Placed')
  )
  with check (
    public.is_admin()
    or (
      (
        auth.uid() = any(artisan_user_ids)
        or (public.current_user_artisan_id() is not null and public.current_user_artisan_id() = any(artisan_ids))
        or (public.current_user_student_id() is not null and public.current_user_student_id() = any(student_creator_ids))
      )
      and status in ('Accepted', 'Crafting', 'Shipped', 'Delivered')
    )
    or (buyer_id = auth.uid() and status = 'Cancelled')
  );

-- ----------------------------------------------------------------------------
-- 7. SUPABASE STORAGE BUCKETS & RLS POLICIES (Req 6)
-- ----------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('product-images', 'product-images', true, 6291456, array['image/jpeg', 'image/png', 'image/webp']),
  ('customization-references', 'customization-references', true, 6291456, array['image/jpeg', 'image/png', 'image/webp']),
  ('craftloop-references', 'craftloop-references', true, 6291456, array['image/jpeg', 'image/png', 'image/webp']),
  ('kalamorph-designs', 'kalamorph-designs', true, 6291456, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "rupantara_storage_public_read" on storage.objects;
create policy "rupantara_storage_public_read"
  on storage.objects for select
  using (
    bucket_id in (
      'product-images',
      'customization-references',
      'craftloop-references',
      'kalamorph-designs'
    )
  );

drop policy if exists "rupantara_storage_authenticated_upload" on storage.objects;
create policy "rupantara_storage_authenticated_upload"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id in (
      'product-images',
      'customization-references',
      'craftloop-references',
      'kalamorph-designs'
    )
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or public.is_admin()
    )
  );

drop policy if exists "rupantara_storage_owner_update" on storage.objects;
create policy "rupantara_storage_owner_update"
  on storage.objects for update
  to authenticated
  using (
    bucket_id in (
      'product-images',
      'customization-references',
      'craftloop-references',
      'kalamorph-designs'
    )
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or public.is_admin()
    )
  );

drop policy if exists "rupantara_storage_owner_delete" on storage.objects;
create policy "rupantara_storage_owner_delete"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id in (
      'product-images',
      'customization-references',
      'craftloop-references',
      'kalamorph-designs'
    )
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or public.is_admin()
    )
  );
