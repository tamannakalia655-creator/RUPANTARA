-- ============================================================================
-- RUPANTARA — Migration 003: Artisan Portal Authorization & RLS Hardening
-- Migration: 003_artisan_portal_rls_and_auth_fix.sql
--
-- Fixes persistent 403 Forbidden (PostgreSQL 42501) errors for authenticated
-- Artisans while preserving strict row-level isolation (no public private data,
-- no cross-artisan access, no client self-escalation).
--
-- Safe & idempotent: can be run on top of 001 alone OR 001 + 002.
-- Run in: Supabase Dashboard -> SQL Editor -> New Query -> Run
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. SCHEMA GRANTS (ensure authenticated role has explicit privileges under RLS)
-- ----------------------------------------------------------------------------
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on table public.profiles to authenticated;
grant select, insert, update, delete on table public.products to authenticated;
grant select, insert, update, delete on table public.orders to authenticated;
grant select, insert, update, delete on table public.customizations to authenticated;
grant select, insert, update, delete on table public.student_projects to authenticated;
grant select on table public.crafts to anon, authenticated;
grant select on table public.products to anon;
grant select on table public.student_projects to anon;

do $$
begin
  if to_regclass('public.customization_requests') is not null then
    execute 'grant select, insert, update, delete on table public.customization_requests to authenticated';
  end if;
  if to_regclass('public.craft_passports') is not null then
    execute 'grant select on table public.craft_passports to anon, authenticated';
    execute 'grant insert, update, delete on table public.craft_passports to authenticated';
  end if;
  if to_regclass('public.public_creator_directory') is not null then
    execute 'grant select on table public.public_creator_directory to anon, authenticated';
  end if;
end
$$;

-- ----------------------------------------------------------------------------
-- 2. CASE-INSENSITIVE, ACTIVE-STATUS SECURITY DEFINER ROLE HELPERS
-- ----------------------------------------------------------------------------
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles
    where id = auth.uid()
      and upper(trim(role)) = 'ADMIN'
      and upper(trim(account_status)) = 'ACTIVE'
  );
$$;

create or replace function public.is_artisan()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles
    where id = auth.uid()
      and upper(trim(role)) = 'ARTISAN'
      and upper(trim(account_status)) = 'ACTIVE'
  );
$$;

create or replace function public.is_student()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles
    where id = auth.uid()
      and upper(trim(role)) = 'STUDENT'
      and upper(trim(account_status)) = 'ACTIVE'
  );
$$;

create or replace function public.current_user_artisan_id()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select nullif(trim(artisan_id), '')
  from public.profiles
  where id = auth.uid()
    and upper(trim(account_status)) = 'ACTIVE'
  limit 1;
$$;

create or replace function public.current_user_student_id()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select nullif(trim(student_creator_id), '')
  from public.profiles
  where id = auth.uid()
    and upper(trim(account_status)) = 'ACTIVE'
  limit 1;
$$;

-- Normalize any mixed-case role or status values already stored in public.profiles
update public.profiles
set
  role = upper(trim(role)),
  account_status = upper(trim(account_status))
where role <> upper(trim(role))
   or account_status <> upper(trim(account_status));

-- Ensure every ARTISAN profile has a stable artisan_id so RLS joins never evaluate NULL
update public.profiles
set artisan_id = 'art-' || left(replace(id::text, '-', ''), 12)
where upper(trim(role)) = 'ARTISAN'
  and (artisan_id is null or trim(artisan_id) = '');

-- ----------------------------------------------------------------------------
-- 3. PROFILES RLS: STRICTLY OWN PROFILE OR ADMIN (NEVER PUBLIC)
-- ----------------------------------------------------------------------------
alter table public.profiles enable row level security;

drop policy if exists "profiles_select_own_or_admin" on public.profiles;
create policy "profiles_select_own_or_admin"
  on public.profiles for select
  to authenticated
  using (id = auth.uid() or public.is_admin());

drop policy if exists "profiles_insert_self_non_privileged" on public.profiles;
create policy "profiles_insert_self_non_privileged"
  on public.profiles for insert
  to authenticated
  with check (
    public.is_admin()
    or (
      id = auth.uid()
      and upper(trim(role)) in ('BUYER', 'STUDENT')
      and upper(trim(account_status)) = 'ACTIVE'
    )
  );

drop policy if exists "profiles_update_own_or_admin" on public.profiles;
create policy "profiles_update_own_or_admin"
  on public.profiles for update
  to authenticated
  using (id = auth.uid() or public.is_admin())
  with check (id = auth.uid() or public.is_admin());

-- ----------------------------------------------------------------------------
-- 4. PRODUCTS RLS: ARTISANS MANAGE STRICTLY THEIR OWN LISTINGS ONLY
-- ----------------------------------------------------------------------------
alter table public.products enable row level security;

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
      if new.creator_user_id is null then
        new.creator_user_id := auth.uid();
      end if;
      if public.is_artisan() and (new.artisan_id is null or trim(new.artisan_id) = '') then
        new.artisan_id := coalesce(public.current_user_artisan_id(), '');
      end if;
    elsif tg_op = 'UPDATE' then
      new.featured := old.featured;
      new.creator_user_id := coalesce(old.creator_user_id, auth.uid());
      new.artisan_id := old.artisan_id;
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
    or (
      public.is_artisan()
      and artisan_id <> ''
      and artisan_id = public.current_user_artisan_id()
    )
    or (
      public.is_student()
      and student_creator_id is not null
      and student_creator_id = public.current_user_student_id()
    )
    or public.is_admin()
  );

drop policy if exists "products_insert_creator_or_admin" on public.products;
create policy "products_insert_creator_or_admin"
  on public.products for insert
  to authenticated
  with check (
    public.is_admin()
    or (
      creator_user_id = auth.uid()
      and (
        (
          public.is_artisan()
          and creator_type = 'ARTISAN'
          and (
            public.current_user_artisan_id() is null
            or artisan_id = public.current_user_artisan_id()
          )
        )
        or (
          public.is_student()
          and creator_type = 'STUDENT'
          and (
            public.current_user_student_id() is null
            or student_creator_id = public.current_user_student_id()
          )
        )
      )
      and approval_status in ('PENDING', 'APPROVED')
      and featured = false
    )
  );

drop policy if exists "products_update_owner_or_admin" on public.products;
create policy "products_update_owner_or_admin"
  on public.products for update
  to authenticated
  using (
    public.is_admin()
    or creator_user_id = auth.uid()
    or (
      public.is_artisan()
      and artisan_id <> ''
      and artisan_id = public.current_user_artisan_id()
    )
    or (
      public.is_student()
      and student_creator_id is not null
      and student_creator_id = public.current_user_student_id()
    )
  )
  with check (
    public.is_admin()
    or creator_user_id = auth.uid()
    or (
      public.is_artisan()
      and artisan_id <> ''
      and artisan_id = public.current_user_artisan_id()
    )
    or (
      public.is_student()
      and student_creator_id is not null
      and student_creator_id = public.current_user_student_id()
    )
  );

drop policy if exists "products_delete_owner_or_admin" on public.products;
create policy "products_delete_owner_or_admin"
  on public.products for delete
  to authenticated
  using (
    public.is_admin()
    or creator_user_id = auth.uid()
    or (
      public.is_artisan()
      and artisan_id <> ''
      and artisan_id = public.current_user_artisan_id()
    )
    or (
      public.is_student()
      and student_creator_id is not null
      and student_creator_id = public.current_user_student_id()
    )
  );

-- ----------------------------------------------------------------------------
-- 5. ORDERS RLS: BUYERS OWN ORDERS, ARTISANS ONLY ASSIGNED ORDERS, ADMIN ALL
-- ----------------------------------------------------------------------------
alter table public.orders enable row level security;

drop policy if exists "orders_select_buyer_creator_or_admin" on public.orders;
create policy "orders_select_buyer_creator_or_admin"
  on public.orders for select
  to authenticated
  using (
    buyer_id = auth.uid()
    or (
      public.is_artisan()
      and (
        auth.uid() = any(artisan_user_ids)
        or (
          public.current_user_artisan_id() is not null
          and public.current_user_artisan_id() = any(artisan_ids)
        )
      )
    )
    or (
      public.is_student()
      and public.current_user_student_id() is not null
      and public.current_user_student_id() = any(student_creator_ids)
    )
    or public.is_admin()
  );

drop policy if exists "orders_update_buyer_cancel_creator_or_admin" on public.orders;
create policy "orders_update_buyer_cancel_creator_or_admin"
  on public.orders for update
  to authenticated
  using (
    public.is_admin()
    or (
      public.is_artisan()
      and (
        auth.uid() = any(artisan_user_ids)
        or (
          public.current_user_artisan_id() is not null
          and public.current_user_artisan_id() = any(artisan_ids)
        )
      )
      and status not in ('Delivered', 'Cancelled')
    )
    or (
      public.is_student()
      and public.current_user_student_id() is not null
      and public.current_user_student_id() = any(student_creator_ids)
      and status not in ('Delivered', 'Cancelled')
    )
    or (buyer_id = auth.uid() and status = 'Placed')
  )
  with check (
    public.is_admin()
    or (
      public.is_artisan()
      and (
        auth.uid() = any(artisan_user_ids)
        or (
          public.current_user_artisan_id() is not null
          and public.current_user_artisan_id() = any(artisan_ids)
        )
      )
      and status in ('Accepted', 'Crafting', 'Shipped', 'Delivered')
    )
    or (
      public.is_student()
      and public.current_user_student_id() is not null
      and public.current_user_student_id() = any(student_creator_ids)
      and status in ('Accepted', 'Crafting', 'Shipped', 'Delivered')
    )
    or (buyer_id = auth.uid() and status = 'Cancelled')
  );

-- ----------------------------------------------------------------------------
-- 6. CUSTOMIZATIONS & CUSTOMIZATION_REQUESTS RLS (ASSIGNED ARTISAN ONLY)
-- ----------------------------------------------------------------------------
alter table public.customizations enable row level security;

drop policy if exists "customizations_select_owner_artisan_or_admin" on public.customizations;
create policy "customizations_select_owner_artisan_or_admin"
  on public.customizations for select
  to authenticated
  using (
    buyer_id = auth.uid()
    or (
      public.is_artisan()
      and (
        artisan_user_id = auth.uid()
        or (
          artisan_id is not null
          and artisan_id = public.current_user_artisan_id()
        )
      )
    )
    or public.is_admin()
  );

drop policy if exists "customizations_update_buyer_artisan_or_admin" on public.customizations;
create policy "customizations_update_buyer_artisan_or_admin"
  on public.customizations for update
  to authenticated
  using (
    buyer_id = auth.uid()
    or (
      public.is_artisan()
      and (
        artisan_user_id = auth.uid()
        or (
          artisan_id is not null
          and artisan_id = public.current_user_artisan_id()
        )
      )
    )
    or public.is_admin()
  )
  with check (
    buyer_id = auth.uid()
    or (
      public.is_artisan()
      and (
        artisan_user_id = auth.uid()
        or (
          artisan_id is not null
          and artisan_id = public.current_user_artisan_id()
        )
      )
    )
    or public.is_admin()
  );

do $$
begin
  if to_regclass('public.customization_requests') is not null then
    execute 'alter table public.customization_requests enable row level security';

    execute 'drop policy if exists "customization_requests_select_participants_or_admin" on public.customization_requests';
    execute $p$
      create policy "customization_requests_select_participants_or_admin"
        on public.customization_requests for select
        to authenticated
        using (
          buyer_id = auth.uid()
          or (
            public.is_artisan()
            and (
              artisan_user_id = auth.uid()
              or (artisan_id <> '' and artisan_id = public.current_user_artisan_id())
            )
          )
          or public.is_admin()
        )
    $p$;

    execute 'drop policy if exists "customization_requests_update_participants_or_admin" on public.customization_requests';
    execute $p$
      create policy "customization_requests_update_participants_or_admin"
        on public.customization_requests for update
        to authenticated
        using (
          buyer_id = auth.uid()
          or (
            public.is_artisan()
            and (
              artisan_user_id = auth.uid()
              or (artisan_id <> '' and artisan_id = public.current_user_artisan_id())
            )
          )
          or public.is_admin()
        )
        with check (
          buyer_id = auth.uid()
          or (
            public.is_artisan()
            and (
              artisan_user_id = auth.uid()
              or (artisan_id <> '' and artisan_id = public.current_user_artisan_id())
            )
          )
          or public.is_admin()
        )
    $p$;
  end if;

  if to_regclass('public.craft_passports') is not null then
    execute 'alter table public.craft_passports enable row level security';

    execute 'drop policy if exists "craft_passports_insert_artisan_buyer_or_admin" on public.craft_passports';
    execute $p$
      create policy "craft_passports_insert_artisan_buyer_or_admin"
        on public.craft_passports for insert
        to authenticated
        with check (
          public.is_admin()
          or (
            public.is_artisan()
            and (
              artisan_user_id = auth.uid()
              or (issued_by_artisan_id is not null and issued_by_artisan_id = public.current_user_artisan_id())
            )
          )
          or buyer_id = auth.uid()
        )
    $p$;

    execute 'drop policy if exists "craft_passports_update_artisan_or_admin" on public.craft_passports';
    execute $p$
      create policy "craft_passports_update_artisan_or_admin"
        on public.craft_passports for update
        to authenticated
        using (
          public.is_admin()
          or (
            public.is_artisan()
            and (
              artisan_user_id = auth.uid()
              or (issued_by_artisan_id is not null and issued_by_artisan_id = public.current_user_artisan_id())
            )
          )
        )
        with check (
          public.is_admin()
          or (
            public.is_artisan()
            and (
              artisan_user_id = auth.uid()
              or (issued_by_artisan_id is not null and issued_by_artisan_id = public.current_user_artisan_id())
            )
          )
        )
    $p$;
  end if;
end
$$;

-- ----------------------------------------------------------------------------
-- 7. OPTIONAL HELPER FOR EXISTING ADMIN-CREATED ARTISANS WHOSE SIGNUP TRIGGER
--    LEFT profiles.role = 'BUYER' WHILE SUPABASE_SERVICE_ROLE_KEY WAS INVALID
-- ----------------------------------------------------------------------------
-- Example (run only for verified admin-approved artisan emails):
--   update public.profiles
--   set role = 'ARTISAN',
--       artisan_id = coalesce(nullif(trim(artisan_id), ''), 'art-2039e0ee'),
--       studio_name = coalesce(nullif(trim(studio_name), ''), 'clay world'),
--       account_status = 'ACTIVE'
--   where lower(email) = 'dibya@gmail.com';
