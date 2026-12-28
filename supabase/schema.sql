-- =====================================================================
-- ZappShop database schema for Supabase
-- Run this whole file once in: Supabase Dashboard → SQL Editor → New query
-- Covers migrations up to 012. Then run 013, 014, 015, 016 and 017 (POS suite) in order.
-- =====================================================================

create extension if not exists "pgcrypto";

-- ---------------------------------------------------------------------
-- Profiles (one row per auth user)
-- ---------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  full_name text not null default '',
  role text not null default 'owner' check (role in ('owner','staff','super_admin')),
  status text not null default 'active' check (status in ('active','blocked')),
  created_at timestamptz not null default now(),
  last_login_at timestamptz
);

-- Create a profile automatically when someone signs up
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email, full_name)
  values (new.id, new.email, coalesce(new.raw_user_meta_data->>'full_name', ''));
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

create or replace function public.is_super_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'super_admin');
$$;

-- ---------------------------------------------------------------------
-- Stores
-- ---------------------------------------------------------------------
create table if not exists public.stores (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  name text not null,
  slug text not null unique,
  business_type text not null default 'restaurant',
  phone text not null default '',
  address text not null default '',
  tax_rate numeric not null default 5,
  upi_id text not null default '',
  plan text not null default 'free' check (plan in ('free','starter','pro')),
  plan_expires_at timestamptz,
  status text not null default 'active' check (status in ('active','suspended')),
  design jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists stores_owner_idx on public.stores(owner_id);

create or replace function public.owns_store(sid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.stores where id = sid and owner_id = auth.uid()) or public.is_super_admin();
$$;

-- ---------------------------------------------------------------------
-- Menu
-- ---------------------------------------------------------------------
create table if not exists public.categories (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  name text not null,
  sort int not null default 0
);
create index if not exists categories_store_idx on public.categories(store_id);

create table if not exists public.items (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  category_id uuid references public.categories(id) on delete set null,
  name text not null,
  description text not null default '',
  price numeric not null default 0 check (price >= 0),
  image_url text not null default '',
  is_veg boolean,
  available boolean not null default true,
  sort int not null default 0
);
create index if not exists items_store_idx on public.items(store_id);

create table if not exists public.tables (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  label text not null,
  unique (store_id, label)
);

-- ---------------------------------------------------------------------
-- Orders & invoices
-- ---------------------------------------------------------------------
create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  number int not null default 0,
  table_label text,
  customer_name text not null default '',
  customer_phone text not null default '',
  note text not null default '',
  lines jsonb not null default '[]'::jsonb,
  subtotal numeric not null default 0,
  tax numeric not null default 0,
  total numeric not null default 0,
  status text not null default 'new' check (status in ('new','preparing','ready','served','cancelled')),
  created_at timestamptz not null default now()
);
create index if not exists orders_store_idx on public.orders(store_id, created_at desc);

create table if not exists public.invoices (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  number int not null default 0,
  customer_name text not null default '',
  customer_phone text not null default '',
  lines jsonb not null default '[]'::jsonb,
  subtotal numeric not null default 0,
  discount numeric not null default 0,
  tax numeric not null default 0,
  total numeric not null default 0,
  payment_mode text not null default 'cash' check (payment_mode in ('cash','upi','card')),
  created_at timestamptz not null default now()
);
create index if not exists invoices_store_idx on public.invoices(store_id, created_at desc);

-- Per-store running numbers
create or replace function public.next_invoice_number()
returns trigger language plpgsql as $$
begin
  select coalesce(max(number), 1000) + 1 into new.number from public.invoices where store_id = new.store_id;
  return new;
end $$;
drop trigger if exists invoices_number on public.invoices;
create trigger invoices_number before insert on public.invoices
  for each row execute function public.next_invoice_number();

-- Customers place orders through this function: prices are taken from the
-- database (not from the browser), so totals can't be tampered with.
create or replace function public.place_order(
  p_store_id uuid, p_table text, p_name text, p_phone text, p_note text, p_lines jsonb
) returns int language plpgsql security definer set search_path = public as $$
declare
  v_store public.stores;
  v_lines jsonb := '[]'::jsonb;
  v_sub numeric := 0;
  v_line jsonb;
  v_item public.items;
  v_qty int;
  v_number int;
begin
  select * into v_store from public.stores where id = p_store_id;
  if v_store is null or v_store.status <> 'active' then
    raise exception 'This store is not taking orders right now.';
  end if;
  if jsonb_array_length(p_lines) = 0 or jsonb_array_length(p_lines) > 50 then
    raise exception 'Invalid order';
  end if;
  for v_line in select * from jsonb_array_elements(p_lines) loop
    v_qty := greatest(1, least(50, (v_line->>'qty')::int));
    select * into v_item from public.items where id = (v_line->>'item_id')::uuid and store_id = p_store_id and available;
    if v_item is null then raise exception 'An item in your cart is no longer available.'; end if;
    v_lines := v_lines || jsonb_build_object('item_id', v_item.id, 'name', v_item.name, 'price', v_item.price, 'qty', v_qty);
    v_sub := v_sub + v_item.price * v_qty;
  end loop;
  select coalesce(max(number), 100) + 1 into v_number from public.orders where store_id = p_store_id;
  insert into public.orders (store_id, number, table_label, customer_name, customer_phone, note, lines, subtotal, tax, total)
  values (p_store_id, v_number, left(p_table, 20), left(coalesce(p_name, ''), 80), left(coalesce(p_phone, ''), 20), left(coalesce(p_note, ''), 300),
          v_lines, v_sub, round(v_sub * v_store.tax_rate / 100, 2), v_sub + round(v_sub * v_store.tax_rate / 100, 2));
  return v_number;
end $$;
grant execute on function public.place_order(uuid, text, text, text, text, jsonb) to anon, authenticated;

-- Owners can't change their own role/status, plan, or store status — only a super admin can.
-- auth.uid() is null for changes made directly in the Supabase dashboard (SQL Editor),
-- which only the project owner can reach, so those are allowed.
create or replace function public.protect_profile()
returns trigger language plpgsql as $$
begin
  if auth.uid() is not null and not public.is_super_admin() and (new.role <> old.role or new.status <> old.status) then
    raise exception 'Not allowed';
  end if;
  return new;
end $$;
drop trigger if exists profiles_protect on public.profiles;
create trigger profiles_protect before update on public.profiles
  for each row execute function public.protect_profile();

create or replace function public.protect_store()
returns trigger language plpgsql as $$
begin
  if auth.uid() is null or public.is_super_admin() then
    return new;
  end if;
  if tg_op = 'INSERT' then
    new.plan := 'free'; new.plan_expires_at := null; new.status := 'active';
  elsif (new.plan <> old.plan or new.status <> old.status
        or new.plan_expires_at is distinct from old.plan_expires_at or new.owner_id <> old.owner_id) then
    raise exception 'Not allowed';
  end if;
  return new;
end $$;
drop trigger if exists stores_protect on public.stores;
create trigger stores_protect before insert or update on public.stores
  for each row execute function public.protect_store();

-- ---------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.stores enable row level security;
alter table public.categories enable row level security;
alter table public.items enable row level security;
alter table public.tables enable row level security;
alter table public.orders enable row level security;
alter table public.invoices enable row level security;

drop policy if exists "profiles read" on public.profiles;
create policy "profiles read" on public.profiles for select using (id = auth.uid() or public.is_super_admin());
drop policy if exists "profiles update" on public.profiles;
create policy "profiles update" on public.profiles for update using (id = auth.uid() or public.is_super_admin());

drop policy if exists "stores public read" on public.stores;
create policy "stores public read" on public.stores for select using (true);
drop policy if exists "stores insert own" on public.stores;
create policy "stores insert own" on public.stores for insert with check (owner_id = auth.uid());
drop policy if exists "stores update own" on public.stores;
create policy "stores update own" on public.stores for update using (owner_id = auth.uid() or public.is_super_admin());
drop policy if exists "stores delete admin" on public.stores;
create policy "stores delete admin" on public.stores for delete using (public.is_super_admin());

-- Menu: anyone can read (public menu), only the owner can change
do $$
declare t text;
begin
  foreach t in array array['categories','items'] loop
    execute format('drop policy if exists "%1$s public read" on public.%1$s', t);
    execute format('create policy "%1$s public read" on public.%1$s for select using (true)', t);
    execute format('drop policy if exists "%1$s owner write" on public.%1$s', t);
    execute format('create policy "%1$s owner write" on public.%1$s for all using (public.owns_store(store_id)) with check (public.owns_store(store_id))', t);
  end loop;
  foreach t in array array['tables','orders','invoices'] loop
    execute format('drop policy if exists "%1$s owner all" on public.%1$s', t);
    execute format('create policy "%1$s owner all" on public.%1$s for all using (public.owns_store(store_id)) with check (public.owns_store(store_id))', t);
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- Realtime (live order screen)
-- ---------------------------------------------------------------------
do $$ begin
  alter publication supabase_realtime add table public.orders;
exception when duplicate_object then null; end $$;

-- ---------------------------------------------------------------------
-- Image storage bucket
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public) values ('media', 'media', true)
on conflict (id) do nothing;

drop policy if exists "media public read" on storage.objects;
create policy "media public read" on storage.objects for select using (bucket_id = 'media');
drop policy if exists "media owner upload" on storage.objects;
create policy "media owner upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'media' and public.owns_store(((storage.foldername(name))[1])::uuid));
drop policy if exists "media owner delete" on storage.objects;
create policy "media owner delete" on storage.objects for delete to authenticated
  using (bucket_id = 'media' and public.owns_store(((storage.foldername(name))[1])::uuid));

-- =====================================================================
-- Kitchen screen + order tracking (also shipped as 002_kitchen_and_tracking.sql)
-- =====================================================================

-- ---------------------------------------------------------------------
-- Kitchen access codes (one per store). Only the owner can see/change it.
-- Kitchen devices sign in with store link + code; every kitchen request
-- re-checks the code, so changing it signs all kitchen devices out.
-- ---------------------------------------------------------------------
create table if not exists public.kitchen_access (
  store_id uuid primary key references public.stores(id) on delete cascade,
  code text not null check (length(code) >= 6),
  updated_at timestamptz not null default now()
);
alter table public.kitchen_access enable row level security;
drop policy if exists "kitchen owner all" on public.kitchen_access;
create policy "kitchen owner all" on public.kitchen_access for all
  using (public.owns_store(store_id)) with check (public.owns_store(store_id));

create or replace function public.kitchen_ok(p_store uuid, p_code text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.kitchen_access k join public.stores s on s.id = k.store_id
    where k.store_id = p_store and k.code = upper(trim(p_code)) and s.status = 'active'
  );
$$;

create or replace function public.kitchen_login(p_slug text, p_code text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_store public.stores;
begin
  select * into v_store from public.stores where slug = lower(trim(p_slug));
  if v_store is null or not public.kitchen_ok(v_store.id, p_code) then
    perform pg_sleep(1); -- slow down guessing
    raise exception 'Wrong store link or kitchen code.';
  end if;
  return jsonb_build_object('id', v_store.id, 'name', v_store.name, 'slug', v_store.slug, 'business_type', v_store.business_type);
end $$;

create or replace function public.kitchen_orders(p_store uuid, p_code text)
returns setof public.orders language plpgsql security definer set search_path = public as $$
begin
  if not public.kitchen_ok(p_store, p_code) then raise exception 'Kitchen code changed. Please log in again.'; end if;
  return query
    select * from public.orders
    where store_id = p_store
      and (status in ('new','preparing','ready') or (status = 'served' and created_at > now() - interval '12 hours'))
    order by created_at desc limit 200;
end $$;

create or replace function public.kitchen_set_status(p_store uuid, p_code text, p_order uuid, p_status text)
returns void language plpgsql security definer set search_path = public as $$
declare v_order public.orders; v_tax numeric;
begin
  if not public.kitchen_ok(p_store, p_code) then raise exception 'Kitchen code changed. Please log in again.'; end if;
  if p_status not in ('preparing','ready','served','cancelled') then raise exception 'Invalid status'; end if;
  select * into v_order from public.orders where id = p_order and store_id = p_store for update;
  if v_order is null then raise exception 'Order not found'; end if;
  if v_order.status in ('served','cancelled') then return; end if;
  update public.orders set status = p_status where id = p_order;
  -- Serving an order adds it to the day's sales, same as from the owner dashboard
  if p_status = 'served' then
    insert into public.invoices (store_id, customer_name, customer_phone, lines, subtotal, discount, tax, total, payment_mode)
    values (p_store, v_order.customer_name, v_order.customer_phone, v_order.lines, v_order.subtotal, 0, v_order.tax, v_order.total, 'cash');
  end if;
end $$;

grant execute on function public.kitchen_login(text, text) to anon, authenticated;
grant execute on function public.kitchen_orders(uuid, text) to anon, authenticated;
grant execute on function public.kitchen_set_status(uuid, text, uuid, text) to anon, authenticated;
revoke execute on function public.kitchen_ok(uuid, text) from anon, authenticated, public;

-- ---------------------------------------------------------------------
-- Customers: place an order and get back its private id for tracking
-- ---------------------------------------------------------------------
create or replace function public.place_order_v2(
  p_store_id uuid, p_table text, p_name text, p_phone text, p_note text, p_lines jsonb
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_store public.stores;
  v_lines jsonb := '[]'::jsonb;
  v_sub numeric := 0;
  v_line jsonb;
  v_item public.items;
  v_qty int;
  v_number int;
  v_id uuid;
begin
  select * into v_store from public.stores where id = p_store_id;
  if v_store is null or v_store.status <> 'active' then
    raise exception 'This store is not taking orders right now.';
  end if;
  if jsonb_array_length(p_lines) = 0 or jsonb_array_length(p_lines) > 50 then
    raise exception 'Invalid order';
  end if;
  for v_line in select * from jsonb_array_elements(p_lines) loop
    v_qty := greatest(1, least(50, (v_line->>'qty')::int));
    select * into v_item from public.items where id = (v_line->>'item_id')::uuid and store_id = p_store_id and available;
    if v_item is null then raise exception 'An item in your cart is no longer available.'; end if;
    v_lines := v_lines || jsonb_build_object('item_id', v_item.id, 'name', v_item.name, 'price', v_item.price, 'qty', v_qty);
    v_sub := v_sub + v_item.price * v_qty;
  end loop;
  perform pg_advisory_xact_lock(hashtext(p_store_id::text)); -- unique order numbers per store
  select coalesce(max(number), 100) + 1 into v_number from public.orders where store_id = p_store_id;
  insert into public.orders (store_id, number, table_label, customer_name, customer_phone, note, lines, subtotal, tax, total)
  values (p_store_id, v_number, left(p_table, 20), left(coalesce(p_name, ''), 80), left(coalesce(p_phone, ''), 20), left(coalesce(p_note, ''), 300),
          v_lines, v_sub, round(v_sub * v_store.tax_rate / 100, 2), v_sub + round(v_sub * v_store.tax_rate / 100, 2))
  returning id into v_id;
  return jsonb_build_object('id', v_id, 'number', v_number);
end $$;
grant execute on function public.place_order_v2(uuid, text, text, text, text, jsonb) to anon, authenticated;

-- Customers see only the orders whose (secret, random) ids their phone holds.
-- No names or phone numbers are returned.
create or replace function public.track_orders(p_ids uuid[])
returns table (id uuid, number int, table_label text, lines jsonb, subtotal numeric, tax numeric, total numeric, status text, created_at timestamptz)
language sql stable security definer set search_path = public as $$
  select o.id, o.number, o.table_label, o.lines, o.subtotal, o.tax, o.total, o.status, o.created_at
  from public.orders o
  where o.id = any(p_ids[1:20]) and o.created_at > now() - interval '24 hours';
$$;
grant execute on function public.track_orders(uuid[]) to anon, authenticated;

-- =====================================================================
-- Table bills + payments (also shipped as 003_payments.sql)
-- =====================================================================

-- Each order now has a payment state:
--   unpaid  → not paid yet
--   claimed → the customer tapped "I've paid" (UPI); the shop should check its UPI app
--   paid    → the shop marked it paid (cash / UPI / card); a bill was created
alter table public.orders add column if not exists payment_status text not null default 'unpaid';
alter table public.orders add column if not exists payment_mode text;
alter table public.orders add column if not exists paid_at timestamptz;
do $$ begin
  alter table public.orders add constraint orders_payment_status_check check (payment_status in ('unpaid','claimed','paid'));
exception when duplicate_object then null; end $$;

-- Orders served before this update already have a bill: count them as paid.
update public.orders set payment_status = 'paid', paid_at = coalesce(paid_at, created_at)
where status = 'served' and payment_status = 'unpaid' and paid_at is null
  and created_at < now() - interval '1 minute';

-- Kitchen: serving no longer creates the bill (payment does).
create or replace function public.kitchen_set_status(p_store uuid, p_code text, p_order uuid, p_status text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.kitchen_ok(p_store, p_code) then raise exception 'Kitchen code changed. Please log in again.'; end if;
  if p_status not in ('preparing','ready','served','cancelled') then raise exception 'Invalid status'; end if;
  update public.orders set status = p_status
  where id = p_order and store_id = p_store and status not in ('served','cancelled');
end $$;

-- Kitchen sees open orders + anything not yet paid.
create or replace function public.kitchen_orders(p_store uuid, p_code text)
returns setof public.orders language plpgsql security definer set search_path = public as $$
begin
  if not public.kitchen_ok(p_store, p_code) then raise exception 'Kitchen code changed. Please log in again.'; end if;
  return query
    select * from public.orders
    where store_id = p_store
      and (status in ('new','preparing','ready')
           or (status = 'served' and (payment_status <> 'paid' or created_at > now() - interval '12 hours')))
    order by created_at desc limit 300;
end $$;

-- Mark orders paid and create ONE bill for them (e.g. the whole table).
-- Allowed for the store owner, a super admin, or a kitchen device with the right code.
create or replace function public.settle_orders(p_store uuid, p_ids uuid[], p_mode text, p_code text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_lines jsonb;
  v_sub numeric; v_tax numeric; v_total numeric;
  v_label text; v_name text; v_phone text;
  v_inv public.invoices;
begin
  if not (public.owns_store(p_store) or (p_code is not null and public.kitchen_ok(p_store, p_code))) then
    raise exception 'Not allowed';
  end if;
  if p_mode not in ('cash','upi','card') then raise exception 'Invalid payment mode'; end if;

  select coalesce(sum(subtotal), 0), coalesce(sum(tax), 0), coalesce(sum(total), 0),
         min(table_label), max(nullif(customer_name, '')), max(nullif(customer_phone, ''))
    into v_sub, v_tax, v_total, v_label, v_name, v_phone
  from public.orders
  where store_id = p_store and id = any(p_ids) and status <> 'cancelled' and payment_status <> 'paid';

  if v_total = 0 and v_sub = 0 then raise exception 'Nothing to pay'; end if;

  -- Merge the same item across orders: 2× Chai + 1× Chai → 3× Chai
  select jsonb_agg(jsonb_build_object('item_id', item_id, 'name', name, 'price', price, 'qty', qty))
    into v_lines
  from (
    select l->>'item_id' as item_id, l->>'name' as name, (l->>'price')::numeric as price, sum((l->>'qty')::int) as qty
    from public.orders o, jsonb_array_elements(o.lines) l
    where o.store_id = p_store and o.id = any(p_ids) and o.status <> 'cancelled' and o.payment_status <> 'paid'
    group by 1, 2, 3
  ) t;

  insert into public.invoices (store_id, customer_name, customer_phone, lines, subtotal, discount, tax, total, payment_mode)
  values (p_store, coalesce(v_name, case when v_label is not null then 'Table ' || v_label else '' end), coalesce(v_phone, ''),
          v_lines, v_sub, 0, v_tax, v_total, p_mode)
  returning * into v_inv;

  update public.orders set payment_status = 'paid', payment_mode = p_mode, paid_at = now()
  where store_id = p_store and id = any(p_ids) and status <> 'cancelled' and payment_status <> 'paid';

  return jsonb_build_object('invoice_id', v_inv.id, 'number', v_inv.number, 'total', v_total);
end $$;
grant execute on function public.settle_orders(uuid, uuid[], text, text) to anon, authenticated;

-- Customer: "I've paid by UPI" for the orders their phone placed.
create or replace function public.claim_paid(p_ids uuid[])
returns void language sql security definer set search_path = public as $$
  update public.orders set payment_status = 'claimed', payment_mode = 'upi'
  where id = any(p_ids[1:20]) and payment_status = 'unpaid' and status <> 'cancelled'
    and created_at > now() - interval '24 hours';
$$;
grant execute on function public.claim_paid(uuid[]) to anon, authenticated;

-- Tracking now also returns the payment state.
drop function if exists public.track_orders(uuid[]);
create or replace function public.track_orders(p_ids uuid[])
returns table (id uuid, number int, table_label text, lines jsonb, subtotal numeric, tax numeric, total numeric, status text, payment_status text, created_at timestamptz)
language sql stable security definer set search_path = public as $$
  select o.id, o.number, o.table_label, o.lines, o.subtotal, o.tax, o.total, o.status, o.payment_status, o.created_at
  from public.orders o
  where o.id = any(p_ids[1:20]) and o.created_at > now() - interval '24 hours';
$$;
grant execute on function public.track_orders(uuid[]) to anon, authenticated;

-- ---------------------------------------------------------------------
-- After you sign up on the site, make yourself super admin:
--   update public.profiles set role = 'super_admin' where email = 'YOUR_EMAIL';
-- ---------------------------------------------------------------------
-- =====================================================================
-- 004: Online plan payments (Razorpay)
-- Run once in Supabase → SQL Editor. Safe to run again.
-- The LAST result shows your payment secret: copy it into Vercel as
-- ZAPPSHOP_PAYMENT_SECRET.
-- =====================================================================

-- Private settings. The "private" schema is not exposed through the API,
-- so nobody can read this table from the website.
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create table if not exists private.app_config (
  key text primary key,
  value text not null
);
revoke all on private.app_config from public, anon, authenticated;

insert into private.app_config (key, value)
values ('payment_secret', encode(extensions.gen_random_bytes(32), 'hex'))
on conflict (key) do nothing;

-- Every successful plan payment (receipt history).
create table if not exists public.plan_payments (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  plan text not null check (plan in ('starter','pro')),
  amount numeric not null,
  razorpay_order_id text not null unique,
  razorpay_payment_id text not null,
  period_end timestamptz not null,
  created_at timestamptz not null default now()
);
create index if not exists plan_payments_store_idx on public.plan_payments(store_id);
alter table public.plan_payments enable row level security;
drop policy if exists plan_payments_read on public.plan_payments;
create policy plan_payments_read on public.plan_payments for select using (public.owns_store(store_id));

-- Called only by the ZappShop server after it has verified the payment with
-- Razorpay. p_tag is an HMAC made with the private payment secret, so the
-- call can't be faked from a browser. Safe to repeat (same order = no change).
create or replace function public.activate_plan(
  p_store uuid, p_plan text, p_order text, p_payment text, p_amount_paise bigint, p_tag text
) returns json
language plpgsql security definer set search_path = public as $$
declare
  v_secret text;
  v_store public.stores;
  v_expires timestamptz;
begin
  select value into v_secret from private.app_config where key = 'payment_secret';
  if v_secret is null or p_tag is null or p_tag <> encode(extensions.hmac(
       concat_ws('|', p_order, p_payment, p_store::text, p_plan, p_amount_paise::text), v_secret, 'sha256'), 'hex') then
    perform pg_sleep(1);
    raise exception 'Not allowed';
  end if;
  if p_plan not in ('starter','pro') then raise exception 'Unknown plan'; end if;

  select * into v_store from public.stores where id = p_store for update;
  if not found then raise exception 'Store not found'; end if;

  if exists (select 1 from public.plan_payments where razorpay_order_id = p_order) then
    return json_build_object('plan', v_store.plan, 'expires_at', v_store.plan_expires_at, 'repeat', true);
  end if;

  -- Same plan still running → add 30 days on top. Otherwise start 30 days from now.
  if v_store.plan = p_plan and v_store.plan_expires_at > now() then
    v_expires := v_store.plan_expires_at + interval '30 days';
  else
    v_expires := now() + interval '30 days';
  end if;

  update public.stores set plan = p_plan, plan_expires_at = v_expires where id = p_store;
  insert into public.plan_payments (store_id, plan, amount, razorpay_order_id, razorpay_payment_id, period_end)
  values (p_store, p_plan, p_amount_paise / 100.0, p_order, p_payment, v_expires);

  return json_build_object('plan', p_plan, 'expires_at', v_expires, 'repeat', false);
end $$;
revoke all on function public.activate_plan(uuid, text, text, text, bigint, text) from public;
grant execute on function public.activate_plan(uuid, text, text, text, bigint, text) to anon, authenticated;

-- Your secret (copy the value into Vercel as ZAPPSHOP_PAYMENT_SECRET):
select value as zappshop_payment_secret from private.app_config where key = 'payment_secret';
-- =====================================================================
-- 005: Autopay (UPI AutoPay / card auto-debit via Razorpay Subscriptions)
-- Run once in Supabase → SQL Editor. Safe to run again. Needs 004 first.
-- =====================================================================

-- One autopay mandate per store. Read-only for the owner; written only by
-- the ZappShop server (HMAC-checked, same secret as activate_plan).
create table if not exists public.plan_subscriptions (
  store_id uuid primary key references public.stores(id) on delete cascade,
  subscription_id text not null,
  plan text not null check (plan in ('starter','pro')),
  amount numeric not null default 0,
  status text not null,
  updated_at timestamptz not null default now()
);
alter table public.plan_subscriptions enable row level security;
drop policy if exists plan_subscriptions_read on public.plan_subscriptions;
create policy plan_subscriptions_read on public.plan_subscriptions for select using (public.owns_store(store_id));

create or replace function public.record_subscription(
  p_store uuid, p_sub text, p_plan text, p_amount_paise bigint, p_status text, p_tag text
) returns void
language plpgsql security definer set search_path = public as $$
declare v_secret text;
begin
  select value into v_secret from private.app_config where key = 'payment_secret';
  if v_secret is null or p_tag is null or p_tag <> encode(extensions.hmac(
       concat_ws('|', 'sub', p_store::text, p_sub, p_plan, p_amount_paise::text, p_status), v_secret, 'sha256'), 'hex') then
    perform pg_sleep(1);
    raise exception 'Not allowed';
  end if;
  -- A newer mandate replaces an old one; updates to an old mandate never overwrite a newer one.
  insert into public.plan_subscriptions as ps (store_id, subscription_id, plan, amount, status, updated_at)
  values (p_store, p_sub, p_plan, p_amount_paise / 100.0, p_status, now())
  on conflict (store_id) do update
    set subscription_id = excluded.subscription_id, plan = excluded.plan, amount = excluded.amount,
        status = excluded.status, updated_at = now()
    where ps.subscription_id = excluded.subscription_id
       or excluded.status in ('created','authenticated','active')
       or ps.status not in ('authenticated','active');
end $$;
revoke all on function public.record_subscription(uuid, text, text, bigint, text, text) from public;
grant execute on function public.record_subscription(uuid, text, text, bigint, text, text) to anon, authenticated;
-- =====================================================================
-- 006: Item sizes / variations (Small · Medium · Large, Half · Full …)
-- Run once in Supabase → SQL Editor. Safe to run again.
-- =====================================================================

-- [{ "name": "Small", "price": 199 }, { "name": "Large", "price": 349 }]
-- Empty list = the item has one price (items.price).
alter table public.items add column if not exists variants jsonb not null default '[]'::jsonb;
alter table public.items drop constraint if exists items_variants_array;
alter table public.items add constraint items_variants_array check (jsonb_typeof(variants) = 'array' and jsonb_array_length(variants) <= 12);

-- Orders: the price of the chosen size is always read from the menu here,
-- never trusted from the customer's phone.
create or replace function public.place_order_v2(
  p_store_id uuid, p_table text, p_name text, p_phone text, p_note text, p_lines jsonb
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_store public.stores;
  v_lines jsonb := '[]'::jsonb;
  v_sub numeric := 0;
  v_line jsonb;
  v_item public.items;
  v_qty int;
  v_number int;
  v_id uuid;
  v_variant text;
  v_price numeric;
  v_name text;
begin
  select * into v_store from public.stores where id = p_store_id;
  if v_store is null or v_store.status <> 'active' then
    raise exception 'This store is not taking orders right now.';
  end if;
  if jsonb_array_length(p_lines) = 0 or jsonb_array_length(p_lines) > 50 then
    raise exception 'Invalid order';
  end if;
  for v_line in select * from jsonb_array_elements(p_lines) loop
    v_qty := greatest(1, least(50, (v_line->>'qty')::int));
    select * into v_item from public.items where id = (v_line->>'item_id')::uuid and store_id = p_store_id and available;
    if v_item is null then raise exception 'An item in your cart is no longer available.'; end if;

    v_variant := nullif(btrim(coalesce(v_line->>'variant', '')), '');
    if jsonb_array_length(coalesce(v_item.variants, '[]'::jsonb)) > 0 then
      if v_variant is null then raise exception 'Please choose a size for %.', v_item.name; end if;
      v_price := null;
      select (v->>'price')::numeric into v_price
        from jsonb_array_elements(v_item.variants) v where v->>'name' = v_variant limit 1;
      if v_price is null then raise exception '% (%) is no longer available.', v_item.name, v_variant; end if;
      v_name := v_item.name || ' (' || v_variant || ')';
    else
      v_variant := null;
      v_price := v_item.price;
      v_name := v_item.name;
    end if;

    v_lines := v_lines || jsonb_build_object('item_id', v_item.id, 'name', v_name, 'price', v_price, 'qty', v_qty)
               || case when v_variant is null then '{}'::jsonb else jsonb_build_object('variant', v_variant) end;
    v_sub := v_sub + v_price * v_qty;
  end loop;
  perform pg_advisory_xact_lock(hashtext(p_store_id::text)); -- unique order numbers per store
  select coalesce(max(number), 100) + 1 into v_number from public.orders where store_id = p_store_id;
  insert into public.orders (store_id, number, table_label, customer_name, customer_phone, note, lines, subtotal, tax, total)
  values (p_store_id, v_number, left(p_table, 20), left(coalesce(p_name, ''), 80), left(coalesce(p_phone, ''), 20), left(coalesce(p_note, ''), 300),
          v_lines, v_sub, round(v_sub * v_store.tax_rate / 100, 2), v_sub + round(v_sub * v_store.tax_rate / 100, 2))
  returning id into v_id;
  return jsonb_build_object('id', v_id, 'number', v_number);
end $$;
grant execute on function public.place_order_v2(uuid, text, text, text, text, jsonb) to anon, authenticated;
-- =====================================================================
-- 007: "I'm done, get my bill" + optional daily data deletion
-- Run once in Supabase → SQL Editor. Safe to run again.
-- =====================================================================

-- When the customer (or staff) asked for the bill.
alter table public.orders add column if not exists bill_requested_at timestamptz;

-- Customer's phone asks for the bill for the orders it placed (by their private ids).
create or replace function public.request_bill(p_ids uuid[])
returns void language sql security definer set search_path = public as $$
  update public.orders set bill_requested_at = coalesce(bill_requested_at, now())
  where id = any(p_ids[1:20]) and payment_status <> 'paid' and status <> 'cancelled'
    and created_at > now() - interval '24 hours';
$$;
grant execute on function public.request_bill(uuid[]) to anon, authenticated;

-- Tracking also returns whether the bill was asked for.
drop function if exists public.track_orders(uuid[]);
create or replace function public.track_orders(p_ids uuid[])
returns table (id uuid, number int, table_label text, lines jsonb, subtotal numeric, tax numeric, total numeric,
               status text, payment_status text, bill_requested_at timestamptz, created_at timestamptz)
language sql stable security definer set search_path = public as $$
  select o.id, o.number, o.table_label, o.lines, o.subtotal, o.tax, o.total, o.status, o.payment_status, o.bill_requested_at, o.created_at
  from public.orders o
  where o.id = any(p_ids[1:20]) and o.created_at > now() - interval '24 hours';
$$;
grant execute on function public.track_orders(uuid[]) to anon, authenticated;

-- ---------------------------------------------------------------------
-- Daily deletion for stores that turned OFF "Keep records"
-- (Settings → Orders & privacy; stored as design.keepRecords = false).
-- Deletes, from before today (India time):
--   * orders that are finished (paid or cancelled), and any older than 2 days
--   * all Quick Bill / table bills
-- Runs automatically whenever the store gets a new order or bill, and when
-- the owner opens the dashboard.
-- ---------------------------------------------------------------------
create or replace function public._purge_day(p_store uuid)
returns int language plpgsql security definer set search_path = public as $$
declare
  v_cut timestamptz := (date_trunc('day', now() at time zone 'Asia/Kolkata')) at time zone 'Asia/Kolkata';
  n int := 0;
  m int := 0;
begin
  if not exists (select 1 from public.stores where id = p_store and design->>'keepRecords' = 'false') then
    return 0;
  end if;
  delete from public.orders
   where store_id = p_store and created_at < v_cut
     and (payment_status = 'paid' or status = 'cancelled' or created_at < v_cut - interval '1 day');
  get diagnostics n = row_count;
  delete from public.invoices where store_id = p_store and created_at < v_cut;
  get diagnostics m = row_count;
  return n + m;
end $$;
revoke all on function public._purge_day(uuid) from public, anon, authenticated;

-- Owner's dashboard calls this on open.
create or replace function public.purge_day_data(p_store uuid)
returns int language plpgsql security definer set search_path = public as $$
begin
  if not public.owns_store(p_store) then raise exception 'Not allowed'; end if;
  return public._purge_day(p_store);
end $$;
revoke all on function public.purge_day_data(uuid) from public;
grant execute on function public.purge_day_data(uuid) to authenticated;

-- New order or bill → clear yesterday's data for that store (if it opted out).
create or replace function public._purge_on_insert()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform public._purge_day(new.store_id);
  return new;
end $$;
revoke all on function public._purge_on_insert() from public, anon, authenticated;

drop trigger if exists orders_purge_day on public.orders;
create trigger orders_purge_day after insert on public.orders
  for each row execute function public._purge_on_insert();
drop trigger if exists invoices_purge_day on public.invoices;
create trigger invoices_purge_day after insert on public.invoices
  for each row execute function public._purge_on_insert();
-- =====================================================================
-- 008: Fix "null x null" lines on orders and bills
-- Run once in Supabase → SQL Editor. Safe to run again.
-- 006 added an extra empty entry after every dish in an order. This fixes
-- the order function and removes those empty entries from existing orders
-- and bills (no prices or totals change).
-- =====================================================================

create or replace function public.place_order_v2(
  p_store_id uuid, p_table text, p_name text, p_phone text, p_note text, p_lines jsonb
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_store public.stores;
  v_lines jsonb := '[]'::jsonb;
  v_sub numeric := 0;
  v_line jsonb;
  v_item public.items;
  v_qty int;
  v_number int;
  v_id uuid;
  v_variant text;
  v_price numeric;
  v_name text;
begin
  select * into v_store from public.stores where id = p_store_id;
  if v_store is null or v_store.status <> 'active' then
    raise exception 'This store is not taking orders right now.';
  end if;
  if jsonb_array_length(p_lines) = 0 or jsonb_array_length(p_lines) > 50 then
    raise exception 'Invalid order';
  end if;
  for v_line in select * from jsonb_array_elements(p_lines) loop
    v_qty := greatest(1, least(50, (v_line->>'qty')::int));
    select * into v_item from public.items where id = (v_line->>'item_id')::uuid and store_id = p_store_id and available;
    if v_item is null then raise exception 'An item in your cart is no longer available.'; end if;

    v_variant := nullif(btrim(coalesce(v_line->>'variant', '')), '');
    if jsonb_array_length(coalesce(v_item.variants, '[]'::jsonb)) > 0 then
      if v_variant is null then raise exception 'Please choose a size for %.', v_item.name; end if;
      v_price := null;
      select (v->>'price')::numeric into v_price
        from jsonb_array_elements(v_item.variants) v where v->>'name' = v_variant limit 1;
      if v_price is null then raise exception '% (%) is no longer available.', v_item.name, v_variant; end if;
      v_name := v_item.name || ' (' || v_variant || ')';
    else
      v_variant := null;
      v_price := v_item.price;
      v_name := v_item.name;
    end if;

    -- One array element per dish (the size, if any, is merged INTO the dish object).
    v_lines := v_lines || jsonb_build_array(
      jsonb_build_object('item_id', v_item.id, 'name', v_name, 'price', v_price, 'qty', v_qty)
      || case when v_variant is null then '{}'::jsonb else jsonb_build_object('variant', v_variant) end
    );
    v_sub := v_sub + v_price * v_qty;
  end loop;
  perform pg_advisory_xact_lock(hashtext(p_store_id::text)); -- unique order numbers per store
  select coalesce(max(number), 100) + 1 into v_number from public.orders where store_id = p_store_id;
  insert into public.orders (store_id, number, table_label, customer_name, customer_phone, note, lines, subtotal, tax, total)
  values (p_store_id, v_number, left(p_table, 20), left(coalesce(p_name, ''), 80), left(coalesce(p_phone, ''), 20), left(coalesce(p_note, ''), 300),
          v_lines, v_sub, round(v_sub * v_store.tax_rate / 100, 2), v_sub + round(v_sub * v_store.tax_rate / 100, 2))
  returning id into v_id;
  return jsonb_build_object('id', v_id, 'number', v_number);
end $$;
grant execute on function public.place_order_v2(uuid, text, text, text, text, jsonb) to anon, authenticated;

-- Clean existing orders: keep only real dish entries (their names already include the size).
update public.orders o
   set lines = coalesce((select jsonb_agg(e) from jsonb_array_elements(o.lines) e
                          where jsonb_typeof(e) = 'object' and e->>'name' is not null), '[]'::jsonb)
 where exists (select 1 from jsonb_array_elements(o.lines) e
                where jsonb_typeof(e) <> 'object' or e->>'name' is null);

-- Clean existing bills the same way.
update public.invoices i
   set lines = coalesce((select jsonb_agg(e) from jsonb_array_elements(i.lines) e
                          where jsonb_typeof(e) = 'object' and e->>'name' is not null and e->>'qty' is not null), '[]'::jsonb)
 where exists (select 1 from jsonb_array_elements(i.lines) e
                where jsonb_typeof(e) <> 'object' or e->>'name' is null or e->>'qty' is null);
-- =====================================================================
-- 009: Push notifications (new orders + bill requests) for the kitchen
--      app and the owner's phone, even when the app is closed.
-- Run once in Supabase → SQL Editor. Safe to run again. Needs 004 + 007.
-- =====================================================================

-- Lets the database call ZappShop's server (built into Supabase).
create extension if not exists pg_net;

-- Devices that want alerts for a store.
create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  kind text not null default 'owner' check (kind in ('owner', 'kitchen')),
  created_at timestamptz not null default now()
);
create index if not exists push_subscriptions_store_idx on public.push_subscriptions(store_id);
alter table public.push_subscriptions enable row level security;
drop policy if exists push_subs_owner on public.push_subscriptions;
create policy push_subs_owner on public.push_subscriptions
  for all using (public.owns_store(store_id)) with check (public.owns_store(store_id));

-- Owner's phone/computer turns on alerts (signed in).
create or replace function public.push_subscribe(p_store uuid, p_endpoint text, p_p256dh text, p_auth text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.owns_store(p_store) then raise exception 'Not allowed'; end if;
  insert into public.push_subscriptions (store_id, endpoint, p256dh, auth, kind)
  values (p_store, p_endpoint, p_p256dh, p_auth, 'owner')
  on conflict (endpoint) do update set store_id = excluded.store_id, p256dh = excluded.p256dh, auth = excluded.auth, kind = 'owner';
end $$;
revoke all on function public.push_subscribe(uuid, text, text, text) from public;
grant execute on function public.push_subscribe(uuid, text, text, text) to authenticated;

-- Kitchen device turns on alerts (with the kitchen code).
create or replace function public.kitchen_push_subscribe(p_store uuid, p_code text, p_endpoint text, p_p256dh text, p_auth text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.kitchen_ok(p_store, p_code) then raise exception 'Kitchen code changed. Please log in again.'; end if;
  insert into public.push_subscriptions (store_id, endpoint, p256dh, auth, kind)
  values (p_store, p_endpoint, p_p256dh, p_auth, 'kitchen')
  on conflict (endpoint) do update set store_id = excluded.store_id, p256dh = excluded.p256dh, auth = excluded.auth, kind = 'kitchen';
end $$;
revoke all on function public.kitchen_push_subscribe(uuid, text, text, text, text) from public;
grant execute on function public.kitchen_push_subscribe(uuid, text, text, text, text) to anon, authenticated;

-- The server removes devices whose push address no longer works (signed with the private secret).
create or replace function public.push_forget(p_endpoint text, p_ts bigint, p_sig text)
returns void language plpgsql security definer set search_path = public as $$
declare v_secret text;
begin
  select value into v_secret from private.app_config where key = 'payment_secret';
  if v_secret is null or abs(extract(epoch from now()) - p_ts) > 600
     or p_sig <> encode(extensions.hmac('forget|' || p_endpoint || '|' || p_ts, v_secret, 'sha256'), 'hex') then
    raise exception 'Not allowed';
  end if;
  delete from public.push_subscriptions where endpoint = p_endpoint;
end $$;
revoke all on function public.push_forget(text, bigint, text) from public;
grant execute on function public.push_forget(text, bigint, text) to anon, authenticated;

-- New order / bill request → ask ZappShop's server to send the pushes.
-- Signed so nobody else can make the server send alerts. Never blocks an order.
create or replace function public._push_notify()
returns trigger language plpgsql security definer set search_path = public, extensions as $$
declare
  v_kind text;
  v_secret text;
  v_subs jsonb;
  v_ts bigint := extract(epoch from now())::bigint;
begin
  if tg_op = 'INSERT' then
    v_kind := 'order';
  elsif tg_op = 'UPDATE' and new.bill_requested_at is not null and old.bill_requested_at is null then
    v_kind := 'bill';
  else
    return new;
  end if;

  select coalesce(jsonb_agg(jsonb_build_object('endpoint', endpoint, 'p256dh', p256dh, 'auth', auth, 'kind', kind)), '[]'::jsonb)
    into v_subs from public.push_subscriptions where store_id = new.store_id;
  if jsonb_array_length(v_subs) = 0 then return new; end if;

  select value into v_secret from private.app_config where key = 'payment_secret';
  if v_secret is null then return new; end if;

  perform net.http_post(
    url := 'https://zappshop.com/api/push/notify',
    body := jsonb_build_object(
      'kind', v_kind, 'store_id', new.store_id, 'number', new.number, 'table', new.table_label,
      'lines', new.lines, 'total', new.total, 'ts', v_ts, 'subs', v_subs,
      'sig', encode(extensions.hmac(v_kind || '|' || new.store_id || '|' || new.number || '|' || v_ts, v_secret, 'sha256'), 'hex')
    ),
    headers := jsonb_build_object('Content-Type', 'application/json')
  );
  return new;
exception when others then
  return new;
end $$;
revoke all on function public._push_notify() from public, anon, authenticated;

drop trigger if exists orders_push_insert on public.orders;
create trigger orders_push_insert after insert on public.orders
  for each row execute function public._push_notify();
drop trigger if exists orders_push_bill on public.orders;
create trigger orders_push_bill after update of bill_requested_at on public.orders
  for each row execute function public._push_notify();
-- =====================================================================
-- 010: Plan limits (QR codes / menu items) + finished visits can't reorder
-- Run once in Supabase → SQL Editor. Safe to run again. Needs 008 first.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Plan limits, checked by the database (not only by the app):
--   Free: 3 QR codes, 30 menu items · Starter: 5 QR codes, 200 items · Pro: unlimited
-- A paid plan counts until 2 days after its end date. Super admins and the
-- SQL Editor are not limited. Existing QR codes/items are never removed.
-- ---------------------------------------------------------------------
create or replace function public._plan_limit()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_store public.stores;
  v_plan text;
  v_max int;
  v_n int;
  v_what text;
begin
  if auth.uid() is null or public.is_super_admin() then return new; end if;
  -- The app saves edits as "insert or update": editing an existing row is never limited.
  if tg_table_name = 'tables' and exists (select 1 from public.tables where id = new.id) then return new; end if;
  if tg_table_name = 'items' and exists (select 1 from public.items where id = new.id) then return new; end if;
  select * into v_store from public.stores where id = new.store_id;
  v_plan := case
    when v_store.plan <> 'free' and (v_store.plan_expires_at is null or v_store.plan_expires_at + interval '2 days' > now()) then v_store.plan
    else 'free' end;
  if tg_table_name = 'tables' then
    v_max := case v_plan when 'pro' then null when 'starter' then 5 else 3 end;
    v_what := 'QR codes';
    select count(*) into v_n from public.tables where store_id = new.store_id;
  else
    v_max := case v_plan when 'pro' then null when 'starter' then 200 else 30 end;
    v_what := 'menu items';
    select count(*) into v_n from public.items where store_id = new.store_id;
  end if;
  if v_max is not null and v_n >= v_max then
    raise exception 'Your % plan allows % %. Upgrade to add more.', initcap(v_plan), v_max, v_what;
  end if;
  return new;
end $$;
revoke all on function public._plan_limit() from public, anon, authenticated;

drop trigger if exists tables_plan_limit on public.tables;
create trigger tables_plan_limit before insert on public.tables
  for each row execute function public._plan_limit();
drop trigger if exists items_plan_limit on public.items;
create trigger items_plan_limit before insert on public.items
  for each row execute function public._plan_limit();

-- ---------------------------------------------------------------------
-- Visits: each customer page gets a private visit id. Once that visit is
-- finished, orders from that page are refused (scan the QR again).
-- ---------------------------------------------------------------------
alter table public.orders add column if not exists visit_id text;
create index if not exists orders_visit_idx on public.orders(store_id, visit_id);

drop function if exists public.place_order_v2(uuid, text, text, text, text, jsonb);
create or replace function public.place_order_v2(
  p_store_id uuid, p_table text, p_name text, p_phone text, p_note text, p_lines jsonb, p_visit text default null
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_store public.stores;
  v_lines jsonb := '[]'::jsonb;
  v_sub numeric := 0;
  v_line jsonb;
  v_item public.items;
  v_qty int;
  v_number int;
  v_id uuid;
  v_variant text;
  v_price numeric;
  v_name text;
begin
  select * into v_store from public.stores where id = p_store_id;
  if v_store is null or v_store.status <> 'active' then
    raise exception 'This store is not taking orders right now.';
  end if;
  -- A finished visit (paid, and served or bill asked) can't order again from the
  -- same phone page: the customer must scan the table's QR code again.
  if p_visit is not null
     and exists (select 1 from public.orders where store_id = p_store_id and visit_id = p_visit
                  and payment_status = 'paid' and (status = 'served' or bill_requested_at is not null))
     and not exists (select 1 from public.orders where store_id = p_store_id and visit_id = p_visit
                      and payment_status <> 'paid' and status <> 'cancelled') then
    raise exception 'This visit has ended. Please scan the QR code on your table to order again.';
  end if;
  if jsonb_array_length(p_lines) = 0 or jsonb_array_length(p_lines) > 50 then
    raise exception 'Invalid order';
  end if;
  for v_line in select * from jsonb_array_elements(p_lines) loop
    v_qty := greatest(1, least(50, (v_line->>'qty')::int));
    select * into v_item from public.items where id = (v_line->>'item_id')::uuid and store_id = p_store_id and available;
    if v_item is null then raise exception 'An item in your cart is no longer available.'; end if;

    v_variant := nullif(btrim(coalesce(v_line->>'variant', '')), '');
    if jsonb_array_length(coalesce(v_item.variants, '[]'::jsonb)) > 0 then
      if v_variant is null then raise exception 'Please choose a size for %.', v_item.name; end if;
      v_price := null;
      select (v->>'price')::numeric into v_price
        from jsonb_array_elements(v_item.variants) v where v->>'name' = v_variant limit 1;
      if v_price is null then raise exception '% (%) is no longer available.', v_item.name, v_variant; end if;
      v_name := v_item.name || ' (' || v_variant || ')';
    else
      v_variant := null;
      v_price := v_item.price;
      v_name := v_item.name;
    end if;

    -- One array element per dish (the size, if any, is merged INTO the dish object).
    v_lines := v_lines || jsonb_build_array(
      jsonb_build_object('item_id', v_item.id, 'name', v_name, 'price', v_price, 'qty', v_qty)
      || case when v_variant is null then '{}'::jsonb else jsonb_build_object('variant', v_variant) end
    );
    v_sub := v_sub + v_price * v_qty;
  end loop;
  perform pg_advisory_xact_lock(hashtext(p_store_id::text)); -- unique order numbers per store
  select coalesce(max(number), 100) + 1 into v_number from public.orders where store_id = p_store_id;
  insert into public.orders (store_id, number, table_label, customer_name, customer_phone, note, lines, subtotal, tax, total, visit_id)
  values (p_store_id, v_number, left(p_table, 20), left(coalesce(p_name, ''), 80), left(coalesce(p_phone, ''), 20), left(coalesce(p_note, ''), 300),
          v_lines, v_sub, round(v_sub * v_store.tax_rate / 100, 2), v_sub + round(v_sub * v_store.tax_rate / 100, 2), left(p_visit, 64))
  returning id into v_id;
  return jsonb_build_object('id', v_id, 'number', v_number);
end $$;
grant execute on function public.place_order_v2(uuid, text, text, text, text, jsonb, text) to anon, authenticated;


-- =====================================================================
-- 011: No free plan. A store needs an active Starter or Pro plan to use
--      ZappShop: customers can't order and nothing can be added without one.
-- Run once in Supabase → SQL Editor. Safe to run again. Needs 010 first.
-- (A plan counts until 2 days after its end date. Super admins and the SQL
--  Editor are not limited. Nothing is deleted.)
-- =====================================================================

create or replace function public._plan_limit()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_store public.stores;
  v_plan text;
  v_max int;
  v_n int;
  v_what text;
begin
  if auth.uid() is null or public.is_super_admin() then return new; end if;
  -- The app saves edits as "insert or update": editing an existing row is never limited.
  if tg_table_name = 'tables' and exists (select 1 from public.tables where id = new.id) then return new; end if;
  if tg_table_name = 'items' and exists (select 1 from public.items where id = new.id) then return new; end if;
  select * into v_store from public.stores where id = new.store_id;
  v_plan := case
    when v_store.plan <> 'free' and (v_store.plan_expires_at is null or v_store.plan_expires_at + interval '2 days' > now()) then v_store.plan
    else 'free' end;
  if tg_table_name = 'tables' then
    v_max := case v_plan when 'pro' then null when 'starter' then 5 else 0 end;
    v_what := 'QR codes';
    select count(*) into v_n from public.tables where store_id = new.store_id;
  else
    v_max := case v_plan when 'pro' then null when 'starter' then 200 else 0 end;
    v_what := 'menu items';
    select count(*) into v_n from public.items where store_id = new.store_id;
  end if;
  if v_plan = 'free' then
    raise exception 'Choose a plan (Starter or Pro) to add %.', v_what;
  end if;
  if v_max is not null and v_n >= v_max then
    raise exception 'Your % plan allows % %. Upgrade to add more.', initcap(v_plan), v_max, v_what;
  end if;
  return new;
end $$;
revoke all on function public._plan_limit() from public, anon, authenticated;

create or replace function public.place_order_v2(
  p_store_id uuid, p_table text, p_name text, p_phone text, p_note text, p_lines jsonb, p_visit text default null
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_store public.stores;
  v_lines jsonb := '[]'::jsonb;
  v_sub numeric := 0;
  v_line jsonb;
  v_item public.items;
  v_qty int;
  v_number int;
  v_id uuid;
  v_variant text;
  v_price numeric;
  v_name text;
begin
  select * into v_store from public.stores where id = p_store_id;
  if v_store is null or v_store.status <> 'active'
     or v_store.plan = 'free'
     or (v_store.plan_expires_at is not null and v_store.plan_expires_at + interval '2 days' < now()) then
    raise exception 'This store is not taking orders right now.';
  end if;
  -- A finished visit (paid, and served or bill asked) can't order again from the
  -- same phone page: the customer must scan the table's QR code again.
  if p_visit is not null
     and exists (select 1 from public.orders where store_id = p_store_id and visit_id = p_visit
                  and payment_status = 'paid' and (status = 'served' or bill_requested_at is not null))
     and not exists (select 1 from public.orders where store_id = p_store_id and visit_id = p_visit
                      and payment_status <> 'paid' and status <> 'cancelled') then
    raise exception 'This visit has ended. Please scan the QR code on your table to order again.';
  end if;
  if jsonb_array_length(p_lines) = 0 or jsonb_array_length(p_lines) > 50 then
    raise exception 'Invalid order';
  end if;
  for v_line in select * from jsonb_array_elements(p_lines) loop
    v_qty := greatest(1, least(50, (v_line->>'qty')::int));
    select * into v_item from public.items where id = (v_line->>'item_id')::uuid and store_id = p_store_id and available;
    if v_item is null then raise exception 'An item in your cart is no longer available.'; end if;

    v_variant := nullif(btrim(coalesce(v_line->>'variant', '')), '');
    if jsonb_array_length(coalesce(v_item.variants, '[]'::jsonb)) > 0 then
      if v_variant is null then raise exception 'Please choose a size for %.', v_item.name; end if;
      v_price := null;
      select (v->>'price')::numeric into v_price
        from jsonb_array_elements(v_item.variants) v where v->>'name' = v_variant limit 1;
      if v_price is null then raise exception '% (%) is no longer available.', v_item.name, v_variant; end if;
      v_name := v_item.name || ' (' || v_variant || ')';
    else
      v_variant := null;
      v_price := v_item.price;
      v_name := v_item.name;
    end if;

    -- One array element per dish (the size, if any, is merged INTO the dish object).
    v_lines := v_lines || jsonb_build_array(
      jsonb_build_object('item_id', v_item.id, 'name', v_name, 'price', v_price, 'qty', v_qty)
      || case when v_variant is null then '{}'::jsonb else jsonb_build_object('variant', v_variant) end
    );
    v_sub := v_sub + v_price * v_qty;
  end loop;
  perform pg_advisory_xact_lock(hashtext(p_store_id::text)); -- unique order numbers per store
  select coalesce(max(number), 100) + 1 into v_number from public.orders where store_id = p_store_id;
  insert into public.orders (store_id, number, table_label, customer_name, customer_phone, note, lines, subtotal, tax, total, visit_id)
  values (p_store_id, v_number, left(p_table, 20), left(coalesce(p_name, ''), 80), left(coalesce(p_phone, ''), 20), left(coalesce(p_note, ''), 300),
          v_lines, v_sub, round(v_sub * v_store.tax_rate / 100, 2), v_sub + round(v_sub * v_store.tax_rate / 100, 2), left(p_visit, 64))
  returning id into v_id;
  return jsonb_build_object('id', v_id, 'number', v_number);
end $$;
grant execute on function public.place_order_v2(uuid, text, text, text, text, jsonb, text) to anon, authenticated;


-- =====================================================================
-- 012: 6-month and yearly plans (monthly, every 6 months, yearly).
-- Run once in Supabase → SQL Editor. Safe to run again. Needs 004 + 005.
-- Nothing is deleted. Old monthly payments keep working.
-- =====================================================================

-- How long each payment / autopay is for.
alter table public.plan_payments add column if not exists period text not null default 'monthly';
alter table public.plan_subscriptions add column if not exists period text not null default 'monthly';

-- Monthly price of each plan (used to carry over unused days fairly when switching plans).
create or replace function public._plan_monthly_price(p text) returns numeric
language sql immutable as $$ select case p when 'pro' then 1499 when 'starter' then 999 else 0 end::numeric $$;

-- Switch a plan on for one verified payment, for 30 days / 6 months / 1 year.
-- Called only by the ZappShop server (p_tag = HMAC with the private payment secret).
-- Same plan still running → time is added on top.
-- Different plan with time left → the unused time is converted at the two plans'
-- monthly prices and added on (e.g. 60 Starter days ≈ 40 Pro days).
create or replace function public.activate_plan(
  p_store uuid, p_plan text, p_period text, p_order text, p_payment text, p_amount_paise bigint, p_tag text
) returns json
language plpgsql security definer set search_path = public as $$
declare
  v_secret text;
  v_store public.stores;
  v_len interval;
  v_expires timestamptz;
  v_credit interval := interval '0';
begin
  select value into v_secret from private.app_config where key = 'payment_secret';
  if v_secret is null or p_tag is null or p_tag <> encode(extensions.hmac(
       concat_ws('|', p_order, p_payment, p_store::text, p_plan, p_period, p_amount_paise::text), v_secret, 'sha256'), 'hex') then
    perform pg_sleep(1);
    raise exception 'Not allowed';
  end if;
  if p_plan not in ('starter','pro') then raise exception 'Unknown plan'; end if;
  v_len := case p_period when 'monthly' then interval '30 days' when 'half' then interval '6 months' when 'yearly' then interval '1 year' end;
  if v_len is null then raise exception 'Unknown period'; end if;

  select * into v_store from public.stores where id = p_store for update;
  if not found then raise exception 'Store not found'; end if;

  if exists (select 1 from public.plan_payments where razorpay_order_id = p_order) then
    return json_build_object('plan', v_store.plan, 'expires_at', v_store.plan_expires_at, 'repeat', true);
  end if;

  if v_store.plan = p_plan and v_store.plan_expires_at > now() then
    v_expires := v_store.plan_expires_at + v_len;
  else
    if v_store.plan in ('starter','pro') and v_store.plan_expires_at > now() then
      v_credit := (v_store.plan_expires_at - now())
                  * (public._plan_monthly_price(v_store.plan) / public._plan_monthly_price(p_plan))::float8;
    end if;
    v_expires := now() + v_len + v_credit;
  end if;

  update public.stores set plan = p_plan, plan_expires_at = v_expires where id = p_store;
  insert into public.plan_payments (store_id, plan, period, amount, razorpay_order_id, razorpay_payment_id, period_end)
  values (p_store, p_plan, p_period, p_amount_paise / 100.0, p_order, p_payment, v_expires);

  return json_build_object('plan', p_plan, 'expires_at', v_expires, 'repeat', false);
end $$;
revoke all on function public.activate_plan(uuid, text, text, text, text, bigint, text) from public;
grant execute on function public.activate_plan(uuid, text, text, text, text, bigint, text) to anon, authenticated;

-- Autopay mandate, now with its period.
create or replace function public.record_subscription(
  p_store uuid, p_sub text, p_plan text, p_period text, p_amount_paise bigint, p_status text, p_tag text
) returns void
language plpgsql security definer set search_path = public as $$
declare v_secret text;
begin
  select value into v_secret from private.app_config where key = 'payment_secret';
  if v_secret is null or p_tag is null or p_tag <> encode(extensions.hmac(
       concat_ws('|', 'sub', p_store::text, p_sub, p_plan, p_period, p_amount_paise::text, p_status), v_secret, 'sha256'), 'hex') then
    perform pg_sleep(1);
    raise exception 'Not allowed';
  end if;
  if p_period not in ('monthly','half','yearly') then raise exception 'Unknown period'; end if;
  insert into public.plan_subscriptions as ps (store_id, subscription_id, plan, period, amount, status, updated_at)
  values (p_store, p_sub, p_plan, p_period, p_amount_paise / 100.0, p_status, now())
  on conflict (store_id) do update
    set subscription_id = excluded.subscription_id, plan = excluded.plan, period = excluded.period,
        amount = excluded.amount, status = excluded.status, updated_at = now()
    where ps.subscription_id = excluded.subscription_id
       or excluded.status in ('created','authenticated','active')
       or ps.status not in ('authenticated','active');
end $$;
revoke all on function public.record_subscription(uuid, text, text, text, bigint, text, text) from public;
grant execute on function public.record_subscription(uuid, text, text, text, bigint, text, text) to anon, authenticated;
