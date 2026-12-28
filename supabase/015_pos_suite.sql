-- =====================================================================
-- 015: Full POS
--   * GST bills: per-item GST %, HSN, CGST/SGST/IGST, GST-inclusive prices,
--     service / packaging / delivery charges, round-off, B2B GSTIN
--   * Bills: split payments, credit (due / khata), void with reason, hide or
--     delete (only shops not registered for GST, on 0% GST bills), offline sync
--   * Staff logins with roles and permissions, audit log, attendance
--   * Inventory: item stock, raw materials + recipes, purchases, vendors
--   * Customers (CRM), loyalty points, coupons, feedback
--   * Takeaway / delivery orders, add-ons, kitchen stations, waiter calls,
--     table reservations, token screen
--   * Public API (API key) and webhooks
-- Run once in Supabase → SQL Editor → New query. Safe to run again.
-- Needs the earlier files (002 … 014) first.
-- =====================================================================

create extension if not exists pg_net;

-- ---------------------------------------------------------------------
-- 1. New columns
-- ---------------------------------------------------------------------
alter table public.stores add column if not exists settings jsonb not null default '{}'::jsonb;

alter table public.items
  add column if not exists tax_rate numeric,
  add column if not exists hsn text not null default '',
  add column if not exists code text not null default '',
  add column if not exists barcode text not null default '',
  add column if not exists unit text not null default 'pcs',
  add column if not exists mrp numeric,
  add column if not exists cost numeric,
  add column if not exists track_stock boolean not null default false,
  add column if not exists stock numeric not null default 0,
  add column if not exists low_stock numeric not null default 0,
  add column if not exists addons jsonb not null default '[]'::jsonb,
  add column if not exists recipe jsonb not null default '[]'::jsonb,
  add column if not exists station text not null default '',
  add column if not exists batch text not null default '',
  add column if not exists expiry date;
alter table public.items drop constraint if exists items_tax_rate_check;
alter table public.items add constraint items_tax_rate_check check (tax_rate is null or (tax_rate >= 0 and tax_rate <= 100));
create index if not exists items_barcode_idx on public.items(store_id, barcode) where barcode <> '';

alter table public.orders
  add column if not exists order_type text not null default 'dine_in',
  add column if not exists address text not null default '',
  add column if not exists source text not null default '',
  add column if not exists staff_name text not null default '';
alter table public.orders drop constraint if exists orders_order_type_check;
alter table public.orders add constraint orders_order_type_check check (order_type in ('dine_in','takeaway','delivery'));

alter table public.invoices
  add column if not exists order_type text not null default 'dine_in',
  add column if not exists table_label text,
  add column if not exists source text not null default '',
  add column if not exists service_charge numeric not null default 0,
  add column if not exists packaging numeric not null default 0,
  add column if not exists delivery_charge numeric not null default 0,
  add column if not exists round_off numeric not null default 0,
  add column if not exists cgst numeric not null default 0,
  add column if not exists sgst numeric not null default 0,
  add column if not exists igst numeric not null default 0,
  add column if not exists tax_breakup jsonb not null default '[]'::jsonb,
  add column if not exists tax_inclusive boolean not null default false,
  add column if not exists payments jsonb not null default '[]'::jsonb,
  add column if not exists status text not null default 'paid',
  add column if not exists void_reason text not null default '',
  add column if not exists voided_at timestamptz,
  add column if not exists hidden boolean not null default false,
  add column if not exists discount_reason text not null default '',
  add column if not exists coupon_code text not null default '',
  add column if not exists points_redeemed numeric not null default 0,
  add column if not exists points_earned numeric not null default 0,
  add column if not exists customer_gstin text not null default '',
  add column if not exists staff_name text not null default '',
  add column if not exists created_by uuid,
  add column if not exists note text not null default '',
  add column if not exists order_ids uuid[] not null default '{}',
  add column if not exists commission numeric not null default 0,
  add column if not exists local_id text;
alter table public.invoices drop constraint if exists invoices_status_check;
alter table public.invoices add constraint invoices_status_check check (status in ('paid','due','void'));
create unique index if not exists invoices_local_id_idx on public.invoices(store_id, local_id) where local_id is not null;

-- Payment modes: cash, upi, card, mixed (several), due (credit), online (paid to an aggregator).
do $$ declare c text; begin
  for c in select conname from pg_constraint
           where conrelid in ('public.invoices'::regclass, 'public.orders'::regclass) and contype = 'c'
             and pg_get_constraintdef(oid) ilike '%payment_mode%' loop
    if exists (select 1 from pg_constraint where conname = c and conrelid = 'public.invoices'::regclass) then
      execute format('alter table public.invoices drop constraint %I', c);
    else
      execute format('alter table public.orders drop constraint %I', c);
    end if;
  end loop;
end $$;
alter table public.invoices add constraint invoices_payment_mode_check check (payment_mode in ('cash','upi','card','mixed','due','online'));
alter table public.orders add constraint orders_payment_mode_check check (payment_mode is null or payment_mode in ('cash','upi','card','mixed','due','online'));

-- ---------------------------------------------------------------------
-- 2. Staff and permissions
-- Staff sign up with their own email (no store is created for them).
-- The owner adds that email in Staff. Permissions decide what they can do.
-- ---------------------------------------------------------------------
create table if not exists public.store_staff (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  email text not null,
  name text not null default '',
  role text not null default 'cashier' check (role in ('manager','cashier','captain','kitchen')),
  perms jsonb not null default '[]'::jsonb,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create unique index if not exists store_staff_email_idx on public.store_staff(store_id, lower(email));

create or replace function public.my_email()
returns text language sql stable as $$
  select lower(coalesce(auth.jwt()->>'email', ''));
$$;

create or replace function public.staff_perms(sid uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select perms from public.store_staff
  where store_id = sid and active and public.my_email() <> '' and lower(email) = public.my_email()
  limit 1;
$$;

create or replace function public.is_member(sid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.owns_store(sid) or public.staff_perms(sid) is not null;
$$;

create or replace function public.has_perm(sid uuid, p text)
returns boolean language sql stable security definer set search_path = public as $$
  select public.owns_store(sid) or coalesce(public.staff_perms(sid) ? p, false);
$$;

-- Name shown in the audit log and on bills ("Made by").
create or replace function public.actor_name(sid uuid)
returns text language plpgsql stable security definer set search_path = public as $$
declare v text;
begin
  if auth.uid() is null then return 'Kitchen / customer'; end if;
  select coalesce(nullif(name, ''), email) into v from public.store_staff
   where store_id = sid and active and lower(email) = public.my_email() limit 1;
  if v is not null then return v; end if;
  select coalesce(nullif(full_name, ''), 'Owner') into v from public.profiles where id = auth.uid();
  return coalesce(v, 'Owner');
end $$;

alter table public.store_staff enable row level security;
drop policy if exists "staff read" on public.store_staff;
create policy "staff read" on public.store_staff for select using (public.owns_store(store_id) or lower(email) = public.my_email());
drop policy if exists "staff owner write" on public.store_staff;
create policy "staff owner write" on public.store_staff for all using (public.owns_store(store_id)) with check (public.owns_store(store_id));

-- Stores this signed-in person works at (as staff), with their role and permissions.
create or replace function public.my_memberships()
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('store', to_jsonb(s), 'role', t.role, 'perms', t.perms, 'name', t.name) order by s.created_at), '[]'::jsonb)
  from public.store_staff t join public.stores s on s.id = t.store_id
  where t.active and public.my_email() <> '' and lower(t.email) = public.my_email();
$$;
grant execute on function public.my_memberships() to authenticated;

-- Existing tables: staff get access by permission.
drop policy if exists "orders owner all" on public.orders;
drop policy if exists "orders member read" on public.orders;
drop policy if exists "orders member insert" on public.orders;
drop policy if exists "orders member update" on public.orders;
drop policy if exists "orders member delete" on public.orders;
create policy "orders member read" on public.orders for select using (public.is_member(store_id));
create policy "orders member insert" on public.orders for insert with check (public.has_perm(store_id, 'orders') or public.has_perm(store_id, 'bill'));
create policy "orders member update" on public.orders for update using (public.is_member(store_id)) with check (public.is_member(store_id));
create policy "orders member delete" on public.orders for delete using (public.has_perm(store_id, 'delete'));

drop policy if exists "invoices owner all" on public.invoices;
drop policy if exists "invoices member read" on public.invoices;
drop policy if exists "invoices member insert" on public.invoices;
drop policy if exists "invoices member update" on public.invoices;
drop policy if exists "invoices member delete" on public.invoices;
create policy "invoices member read" on public.invoices for select using (public.is_member(store_id));
create policy "invoices member insert" on public.invoices for insert with check (public.has_perm(store_id, 'bill'));
create policy "invoices member update" on public.invoices for update using (public.is_member(store_id)) with check (public.is_member(store_id));
create policy "invoices member delete" on public.invoices for delete using (public.has_perm(store_id, 'delete'));

drop policy if exists "tables owner all" on public.tables;
drop policy if exists "tables member read" on public.tables;
drop policy if exists "tables menu write" on public.tables;
create policy "tables member read" on public.tables for select using (public.is_member(store_id));
create policy "tables menu write" on public.tables for all using (public.has_perm(store_id, 'menu')) with check (public.has_perm(store_id, 'menu'));

do $$
declare t text;
begin
  foreach t in array array['categories','items'] loop
    execute format('drop policy if exists "%1$s owner write" on public.%1$s', t);
    execute format('create policy "%1$s owner write" on public.%1$s for all using (public.has_perm(store_id, ''menu'')) with check (public.has_perm(store_id, ''menu''))', t);
  end loop;
end $$;

-- Staff can turn on order alerts too.
create or replace function public.push_subscribe(p_store uuid, p_endpoint text, p_p256dh text, p_auth text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_member(p_store) then raise exception 'Not allowed'; end if;
  insert into public.push_subscriptions (store_id, endpoint, p256dh, auth, kind)
  values (p_store, p_endpoint, p_p256dh, p_auth, 'owner')
  on conflict (endpoint) do update set store_id = excluded.store_id, p256dh = excluded.p256dh, auth = excluded.auth, kind = 'owner';
end $$;

-- ---------------------------------------------------------------------
-- 3. Customers, coupons, inventory, reservations, requests, feedback, audit
-- ---------------------------------------------------------------------
create table if not exists public.customers (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  phone text not null,
  name text not null default '',
  email text not null default '',
  birthday date,
  gstin text not null default '',
  notes text not null default '',
  visits int not null default 0,
  spent numeric not null default 0,
  points numeric not null default 0,
  due numeric not null default 0,
  last_visit timestamptz,
  created_at timestamptz not null default now(),
  unique (store_id, phone)
);

create table if not exists public.coupons (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  code text not null,
  kind text not null default 'percent' check (kind in ('percent','flat')),
  value numeric not null default 0 check (value >= 0),
  min_bill numeric not null default 0,
  max_discount numeric not null default 0,
  expires_at timestamptz,
  max_uses int not null default 0,
  used int not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create unique index if not exists coupons_code_idx on public.coupons(store_id, upper(code));

create table if not exists public.ingredients (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  name text not null,
  unit text not null default 'kg',
  stock numeric not null default 0,
  low_stock numeric not null default 0,
  cost numeric not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.vendors (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  name text not null,
  phone text not null default '',
  gstin text not null default '',
  address text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists public.purchases (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  vendor_id uuid references public.vendors(id) on delete set null,
  vendor_name text not null default '',
  bill_no text not null default '',
  lines jsonb not null default '[]'::jsonb,
  total numeric not null default 0,
  paid boolean not null default true,
  note text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists public.stock_moves (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  item_id uuid references public.items(id) on delete cascade,
  ingredient_id uuid references public.ingredients(id) on delete cascade,
  qty numeric not null,
  reason text not null default '',
  ref text not null default '',
  created_at timestamptz not null default now(),
  check (item_id is not null or ingredient_id is not null)
);
create index if not exists stock_moves_store_idx on public.stock_moves(store_id, created_at desc);

create table if not exists public.reservations (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  name text not null default '',
  phone text not null default '',
  party int not null default 2 check (party between 1 and 100),
  at timestamptz not null,
  note text not null default '',
  status text not null default 'requested' check (status in ('requested','confirmed','seated','cancelled','no_show')),
  table_label text not null default '',
  source text not null default 'walk-in',
  created_at timestamptz not null default now()
);
create index if not exists reservations_store_idx on public.reservations(store_id, at);

create table if not exists public.service_requests (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  table_label text not null,
  kind text not null default 'waiter' check (kind in ('waiter','water','bill')),
  done boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists service_requests_store_idx on public.service_requests(store_id, created_at desc);

create table if not exists public.feedback (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  rating int not null check (rating between 1 and 5),
  comment text not null default '',
  name text not null default '',
  phone text not null default '',
  order_number int,
  created_at timestamptz not null default now()
);

create table if not exists public.audit_log (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  actor text not null default '',
  actor_id uuid,
  action text not null,
  detail jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists audit_log_store_idx on public.audit_log(store_id, created_at desc);

create table if not exists public.attendance (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  user_id uuid not null,
  name text not null default '',
  clock_in timestamptz not null default now(),
  clock_out timestamptz
);
create index if not exists attendance_store_idx on public.attendance(store_id, clock_in desc);

-- Owner-only secrets (API key, webhook).
create table if not exists public.store_secrets (
  store_id uuid primary key references public.stores(id) on delete cascade,
  api_key_hash text,
  api_key_hint text not null default '',
  webhook_url text not null default '',
  webhook_secret text not null default '',
  updated_at timestamptz not null default now()
);

do $$
declare t text;
begin
  foreach t in array array['customers','coupons','ingredients','vendors','purchases','stock_moves','reservations','service_requests','feedback','audit_log','attendance','store_secrets'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "%1$s read" on public.%1$s', t);
    execute format('drop policy if exists "%1$s write" on public.%1$s', t);
    execute format('drop policy if exists "%1$s update" on public.%1$s', t);
    execute format('drop policy if exists "%1$s delete" on public.%1$s', t);
  end loop;
end $$;

create policy "customers read" on public.customers for select using (public.is_member(store_id));
create policy "customers write" on public.customers for insert with check (public.has_perm(store_id, 'customers') or public.has_perm(store_id, 'bill'));
create policy "customers update" on public.customers for update using (public.has_perm(store_id, 'customers') or public.has_perm(store_id, 'bill'));
create policy "customers delete" on public.customers for delete using (public.has_perm(store_id, 'customers'));

create policy "coupons read" on public.coupons for select using (public.is_member(store_id));
create policy "coupons write" on public.coupons for all using (public.has_perm(store_id, 'customers')) with check (public.has_perm(store_id, 'customers'));

do $$
declare t text;
begin
  foreach t in array array['ingredients','vendors','purchases'] loop
    execute format('create policy "%1$s read" on public.%1$s for select using (public.is_member(store_id))', t);
    execute format('create policy "%1$s write" on public.%1$s for all using (public.has_perm(store_id, ''inventory'')) with check (public.has_perm(store_id, ''inventory''))', t);
  end loop;
end $$;
create policy "stock_moves read" on public.stock_moves for select using (public.is_member(store_id));
create policy "stock_moves write" on public.stock_moves for insert with check (public.has_perm(store_id, 'inventory'));

create policy "reservations read" on public.reservations for select using (public.is_member(store_id));
create policy "reservations write" on public.reservations for all using (public.is_member(store_id)) with check (public.is_member(store_id));

create policy "service_requests read" on public.service_requests for select using (public.is_member(store_id));
create policy "service_requests update" on public.service_requests for update using (public.is_member(store_id));
create policy "service_requests delete" on public.service_requests for delete using (public.is_member(store_id));

create policy "feedback read" on public.feedback for select using (public.is_member(store_id));
create policy "feedback delete" on public.feedback for delete using (public.owns_store(store_id));

create policy "audit_log read" on public.audit_log for select using (public.has_perm(store_id, 'reports'));

create policy "attendance read" on public.attendance for select using (public.owns_store(store_id) or public.has_perm(store_id, 'reports') or user_id = auth.uid());

create policy "store_secrets read" on public.store_secrets for select using (public.owns_store(store_id));
create policy "store_secrets write" on public.store_secrets for all using (public.owns_store(store_id)) with check (public.owns_store(store_id));

-- Live updates for the new screens.
do $$ begin alter publication supabase_realtime add table public.service_requests; exception when duplicate_object then null; end $$;
do $$ begin alter publication supabase_realtime add table public.reservations; exception when duplicate_object then null; end $$;
do $$ begin alter publication supabase_realtime add table public.invoices; exception when duplicate_object then null; end $$;

-- ---------------------------------------------------------------------
-- 4. Helpers
-- ---------------------------------------------------------------------
create or replace function public._gst_registered(sid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(btrim(settings->>'gstin'), '') <> '' from public.stores where id = sid;
$$;

create or replace function public._norm_phone(p text)
returns text language sql immutable as $$
  select right(regexp_replace(coalesce(p, ''), '\D', '', 'g'), 10);
$$;

create or replace function public._due_of(p jsonb)
returns numeric language sql immutable as $$
  select coalesce(sum((x->>'amount')::numeric), 0) from jsonb_array_elements(coalesce(p, '[]'::jsonb)) x where x->>'mode' = 'due';
$$;

-- GST of bill lines, grouped by rate (same maths as the app: src/lib/gst.ts).
create or replace function public._tax_of(p_lines jsonb, p_rate numeric, p_incl boolean)
returns jsonb language sql immutable as $$
  with t as (
    select coalesce((l->>'tax_rate')::numeric, p_rate, 0) as rate, sum((l->>'price')::numeric * (l->>'qty')::numeric) as amt
    from jsonb_array_elements(coalesce(p_lines, '[]'::jsonb)) l group by 1
  ), x as (
    select rate, amt, case when p_incl then round(amt - amt / (1 + rate / 100), 2) else round(amt * rate / 100, 2) end as tax from t
  )
  select jsonb_build_object(
    'tax', coalesce(sum(tax), 0),
    'taxable', coalesce(sum(case when p_incl then amt - tax else amt end), 0),
    'breakup', coalesce(jsonb_agg(jsonb_build_object('rate', rate, 'taxable', round(case when p_incl then amt - tax else amt end, 2), 'tax', tax) order by rate), '[]'::jsonb))
  from x;
$$;

create or replace function public._audit(sid uuid, act text, det jsonb)
returns void language sql security definer set search_path = public as $$
  insert into public.audit_log (store_id, actor, actor_id, action, detail)
  values (sid, public.actor_name(sid), auth.uid(), act, coalesce(det, '{}'::jsonb));
$$;
revoke all on function public._audit(uuid, text, jsonb) from public, anon, authenticated;

-- The app logs a few things itself (bill reprinted, drawer opened…).
create or replace function public.log_action(p_store uuid, p_action text, p_detail jsonb default '{}'::jsonb)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_member(p_store) then raise exception 'Not allowed'; end if;
  perform public._audit(p_store, left(p_action, 40), coalesce(p_detail, '{}'::jsonb));
end $$;
grant execute on function public.log_action(uuid, text, jsonb) to authenticated;

-- ---------------------------------------------------------------------
-- 5. Stock: every change is a row in stock_moves; this applies it.
-- Items that track stock turn "Sold out" at 0 and back on when restocked.
-- ---------------------------------------------------------------------
create or replace function public._stock_apply()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.item_id is not null then
    update public.items set
      stock = stock + new.qty,
      available = case
        when track_stock and stock + new.qty <= 0 then false
        when track_stock and stock <= 0 and stock + new.qty > 0 then true
        else available end
    where id = new.item_id;
  elsif new.ingredient_id is not null then
    update public.ingredients set stock = stock + new.qty where id = new.ingredient_id;
  end if;
  return new;
end $$;
revoke all on function public._stock_apply() from public, anon, authenticated;
drop trigger if exists stock_moves_apply on public.stock_moves;
create trigger stock_moves_apply after insert on public.stock_moves for each row execute function public._stock_apply();

-- Purchases add stock (and update the latest cost); deleting one takes it back.
create or replace function public._purchase_stock()
returns trigger language plpgsql security definer set search_path = public as $$
declare l jsonb; r public.purchases; s int;
begin
  if tg_op = 'INSERT' then r := new; s := 1; else r := old; s := -1; end if;
  for l in select * from jsonb_array_elements(coalesce(r.lines, '[]'::jsonb)) loop
    continue when coalesce(l->>'ref_id', '') = '' or coalesce((l->>'qty')::numeric, 0) = 0;
    if l->>'kind' = 'ingredient' then
      if exists (select 1 from public.ingredients where id = (l->>'ref_id')::uuid and store_id = r.store_id) then
        insert into public.stock_moves (store_id, ingredient_id, qty, reason, ref)
        values (r.store_id, (l->>'ref_id')::uuid, s * (l->>'qty')::numeric, case when s > 0 then 'purchase' else 'purchase deleted' end, left('Purchase ' || coalesce(r.bill_no, ''), 60));
        if s > 0 and coalesce((l->>'cost')::numeric, 0) > 0 then
          update public.ingredients set cost = (l->>'cost')::numeric where id = (l->>'ref_id')::uuid;
        end if;
      end if;
    else
      if exists (select 1 from public.items where id = (l->>'ref_id')::uuid and store_id = r.store_id) then
        insert into public.stock_moves (store_id, item_id, qty, reason, ref)
        values (r.store_id, (l->>'ref_id')::uuid, s * (l->>'qty')::numeric, case when s > 0 then 'purchase' else 'purchase deleted' end, left('Purchase ' || coalesce(r.bill_no, ''), 60));
        if s > 0 and coalesce((l->>'cost')::numeric, 0) > 0 then
          update public.items set cost = (l->>'cost')::numeric where id = (l->>'ref_id')::uuid;
        end if;
      end if;
    end if;
  end loop;
  return null;
end $$;
revoke all on function public._purchase_stock() from public, anon, authenticated;
drop trigger if exists purchases_stock on public.purchases;
create trigger purchases_stock after insert or delete on public.purchases for each row execute function public._purchase_stock();

-- ---------------------------------------------------------------------
-- 6. Bills: rules and effects
-- ---------------------------------------------------------------------
-- What a bill does to stock, the customer's account and coupon use (sign -1 undoes it).
create or replace function public._invoice_effects(inv public.invoices, sign int)
returns void language plpgsql security definer set search_path = public as $$
declare l jsonb; it public.items; r jsonb; v_phone text; v_due numeric; v_q numeric;
begin
  if current_setting('zappshop.purging', true) = '1' then return; end if;
  for l in select * from jsonb_array_elements(coalesce(inv.lines, '[]'::jsonb)) loop
    continue when coalesce(l->>'item_id', '') = '';
    select * into it from public.items where id = (l->>'item_id')::uuid and store_id = inv.store_id;
    continue when it.id is null;
    v_q := coalesce((l->>'qty')::numeric, 0);
    if it.track_stock then
      insert into public.stock_moves (store_id, item_id, qty, reason, ref)
      values (inv.store_id, it.id, -sign * v_q, case when sign > 0 then 'sale' else 'sale undone' end, 'Bill #' || inv.number);
    end if;
    for r in select * from jsonb_array_elements(coalesce(it.recipe, '[]'::jsonb)) loop
      continue when coalesce(r->>'ingredient_id', '') = '';
      insert into public.stock_moves (store_id, ingredient_id, qty, reason, ref)
      select inv.store_id, g.id, -sign * v_q * coalesce((r->>'qty')::numeric, 0), case when sign > 0 then 'used in ' || it.name else 'returned: ' || it.name end, 'Bill #' || inv.number
      from public.ingredients g where g.id = (r->>'ingredient_id')::uuid and g.store_id = inv.store_id;
    end loop;
  end loop;

  v_phone := public._norm_phone(inv.customer_phone);
  if length(v_phone) = 10 then
    v_due := public._due_of(inv.payments);
    insert into public.customers as c (store_id, phone, name, gstin, visits, spent, points, due, last_visit)
    values (inv.store_id, v_phone, left(coalesce(inv.customer_name, ''), 80), coalesce(inv.customer_gstin, ''),
            greatest(sign, 0), greatest(sign, 0) * inv.total, greatest(0, sign * (inv.points_earned - inv.points_redeemed)),
            greatest(0, sign * v_due), case when sign > 0 then inv.created_at end)
    on conflict (store_id, phone) do update set
      name = case when c.name = '' then excluded.name else c.name end,
      gstin = case when c.gstin = '' then excluded.gstin else c.gstin end,
      visits = greatest(0, c.visits + sign),
      spent = greatest(0, c.spent + sign * inv.total),
      points = greatest(0, c.points + sign * (inv.points_earned - inv.points_redeemed)),
      due = greatest(0, c.due + sign * v_due),
      last_visit = case when sign > 0 then greatest(coalesce(c.last_visit, inv.created_at), inv.created_at) else c.last_visit end;
  end if;

  if coalesce(inv.coupon_code, '') <> '' then
    update public.coupons set used = greatest(0, used + sign) where store_id = inv.store_id and upper(code) = upper(inv.coupon_code);
  end if;
end $$;
revoke all on function public._invoice_effects(public.invoices, int) from public, anon, authenticated;

create or replace function public._invoice_before()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_store public.stores; v_due numeric; v_paid numeric; v_pts numeric; v_mode text;
begin
  if tg_op = 'DELETE' then
    if current_setting('zappshop.purging', true) = '1' then return old; end if;
    if public._gst_registered(old.store_id) or old.tax > 0 then
      raise exception 'GST bills can''t be deleted. Void the bill instead.';
    end if;
    return old;
  end if;

  select * into v_store from public.stores where id = new.store_id;

  if tg_op = 'INSERT' then
    new.created_by := coalesce(new.created_by, auth.uid());
    if coalesce(new.staff_name, '') = '' then new.staff_name := public.actor_name(new.store_id); end if;
    new.hidden := false;
    new.voided_at := null;
    new.void_reason := '';
    if jsonb_typeof(coalesce(new.payments, '[]'::jsonb)) <> 'array' or jsonb_array_length(coalesce(new.payments, '[]'::jsonb)) = 0 then
      v_mode := case when new.payment_mode in ('cash','upi','card','due','online') then new.payment_mode else 'cash' end;
      new.payments := jsonb_build_array(jsonb_build_object('mode', v_mode, 'amount', new.total));
    end if;
    select coalesce(sum((p->>'amount')::numeric), 0) into v_paid from jsonb_array_elements(new.payments) p;
    if abs(v_paid - new.total) > 0.05 then raise exception 'Payments (%) don''t add up to the bill total (%).', v_paid, new.total; end if;
    v_due := public._due_of(new.payments);
    new.status := case when v_due > 0 then 'due' else 'paid' end;
    if v_due > 0 and length(public._norm_phone(new.customer_phone)) <> 10 then
      raise exception 'Add the customer''s mobile number to put a bill on credit (due).';
    end if;
    if coalesce((v_store.settings->'loyalty'->>'enabled')::boolean, false) then
      new.points_earned := floor(greatest(0, new.total - v_due) / 100 * coalesce((v_store.settings->'loyalty'->>'earnPer100')::numeric, 0));
    else
      new.points_earned := 0;
    end if;
    if coalesce(new.points_redeemed, 0) > 0 then
      select points into v_pts from public.customers where store_id = new.store_id and phone = public._norm_phone(new.customer_phone);
      if coalesce(v_pts, 0) < new.points_redeemed then raise exception 'The customer doesn''t have enough loyalty points.'; end if;
    end if;
    if new.discount > 0 and auth.uid() is not null and not public.has_perm(new.store_id, 'discount') then
      raise exception 'You are not allowed to give discounts.';
    end if;
    return new;
  end if;

  -- UPDATE: the bill itself never changes once made.
  if new.lines is distinct from old.lines or new.total <> old.total or new.subtotal <> old.subtotal or new.tax <> old.tax
     or new.discount <> old.discount or new.number <> old.number or new.created_at <> old.created_at or new.store_id <> old.store_id
     or new.customer_gstin is distinct from old.customer_gstin then
    raise exception 'Bills can''t be changed. Void it and make a new bill.';
  end if;
  if old.status = 'void' and new.status <> 'void' then raise exception 'A void bill can''t be brought back.'; end if;
  if new.status = 'void' and old.status <> 'void' then
    if not public.has_perm(new.store_id, 'void') then raise exception 'You are not allowed to void bills.'; end if;
    if btrim(coalesce(new.void_reason, '')) = '' then raise exception 'Give a reason to void the bill.'; end if;
    new.voided_at := now();
    return new;
  end if;
  if new.hidden and not old.hidden then
    if public._gst_registered(new.store_id) or old.tax > 0 then raise exception 'GST bills can''t be hidden. Void the bill instead.'; end if;
    if not public.has_perm(new.store_id, 'delete') then raise exception 'You are not allowed to hide bills.'; end if;
  end if;
  if new.payments is distinct from old.payments then
    -- Collecting money owed: the payments may change, the total may not.
    select coalesce(sum((p->>'amount')::numeric), 0) into v_paid from jsonb_array_elements(new.payments) p;
    if abs(v_paid - new.total) > 0.05 then raise exception 'Payments don''t add up to the bill total.'; end if;
    if public._due_of(new.payments) > public._due_of(old.payments) then raise exception 'You can only collect money owed, not add more.'; end if;
    new.status := case when public._due_of(new.payments) > 0 then 'due' else 'paid' end;
    select case when count(*) filter (where (p->>'amount')::numeric > 0) > 1 then 'mixed' else max(p->>'mode') filter (where (p->>'amount')::numeric > 0) end
      into v_mode from jsonb_array_elements(new.payments) p;
    new.payment_mode := coalesce(v_mode, new.payment_mode);
  end if;
  return new;
end $$;
revoke all on function public._invoice_before() from public, anon, authenticated;
drop trigger if exists invoices_before on public.invoices;
create trigger invoices_before before insert or update or delete on public.invoices for each row execute function public._invoice_before();

create or replace function public._invoice_after()
returns trigger language plpgsql security definer set search_path = public as $$
declare od numeric; nd numeric;
begin
  if tg_op = 'INSERT' then
    perform public._invoice_effects(new, 1);
    if new.discount > 0 then
      perform public._audit(new.store_id, 'discount', jsonb_build_object('bill', new.number, 'amount', new.discount, 'reason', new.discount_reason, 'total', new.total));
    end if;
    return null;
  elsif tg_op = 'UPDATE' then
    if new.status = 'void' and old.status <> 'void' then
      perform public._invoice_effects(old, -1);
      perform public._audit(new.store_id, 'bill_void', jsonb_build_object('bill', new.number, 'total', new.total, 'reason', new.void_reason));
    elsif new.payments is distinct from old.payments then
      od := public._due_of(old.payments);
      nd := public._due_of(new.payments);
      if od <> nd then
        update public.customers set due = greatest(0, due + (nd - od))
         where store_id = new.store_id and phone = public._norm_phone(new.customer_phone);
        perform public._audit(new.store_id, 'due_collected', jsonb_build_object('bill', new.number, 'amount', od - nd));
      end if;
    end if;
    if new.hidden and not old.hidden then
      perform public._audit(new.store_id, 'bill_hidden', jsonb_build_object('bill', new.number, 'total', new.total));
    end if;
    return null;
  else
    if old.status <> 'void' then perform public._invoice_effects(old, -1); end if;
    if current_setting('zappshop.purging', true) is distinct from '1' then
      perform public._audit(old.store_id, 'bill_deleted', jsonb_build_object('bill', old.number, 'total', old.total));
    end if;
    return null;
  end if;
end $$;
revoke all on function public._invoice_after() from public, anon, authenticated;
drop trigger if exists invoices_after on public.invoices;
create trigger invoices_after after insert or update or delete on public.invoices for each row execute function public._invoice_after();

-- Audit: cancelled orders and price changes.
create or replace function public._order_audit()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'cancelled' and old.status <> 'cancelled' then
    perform public._audit(new.store_id, 'order_cancelled', jsonb_build_object('order', new.number, 'total', new.total, 'table', new.table_label));
  end if;
  return null;
end $$;
revoke all on function public._order_audit() from public, anon, authenticated;
drop trigger if exists orders_audit on public.orders;
create trigger orders_audit after update of status on public.orders for each row execute function public._order_audit();

create or replace function public._item_audit()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.price <> old.price or new.variants is distinct from old.variants then
    perform public._audit(new.store_id, 'price_change', jsonb_build_object('item', new.name, 'from', old.price, 'to', new.price));
  end if;
  return null;
end $$;
revoke all on function public._item_audit() from public, anon, authenticated;
drop trigger if exists items_audit on public.items;
create trigger items_audit after update on public.items for each row execute function public._item_audit();

-- Save one or more bills (Quick Bill, table bills, split bills, offline bills)
-- and mark the orders they pay for as paid, all at once.
create or replace function public.save_invoices(p_store uuid, p_bills jsonb, p_order_ids uuid[] default '{}')
returns jsonb language plpgsql security definer set search_path = public as $$
declare b jsonb; v_inv public.invoices; v_out jsonb := '[]'::jsonb; v_mode text; v_at timestamptz;
begin
  if not public.has_perm(p_store, 'bill') then raise exception 'You are not allowed to make bills.'; end if;
  if jsonb_typeof(p_bills) <> 'array' or jsonb_array_length(p_bills) = 0 or jsonb_array_length(p_bills) > 20 then raise exception 'Invalid bill'; end if;
  perform pg_advisory_xact_lock(hashtext('inv' || p_store::text));
  for b in select * from jsonb_array_elements(p_bills) loop
    if coalesce(b->>'local_id', '') <> '' then
      select * into v_inv from public.invoices where store_id = p_store and local_id = b->>'local_id';
      if found then v_out := v_out || jsonb_build_array(to_jsonb(v_inv)); continue; end if;
    end if;
    v_at := now();
    if coalesce(b->>'created_at', '') <> '' and (b->>'created_at')::timestamptz between now() - interval '30 days' and now() + interval '5 minutes' then
      v_at := (b->>'created_at')::timestamptz;
    end if;
    insert into public.invoices (store_id, customer_name, customer_phone, lines, subtotal, discount, tax, total, payment_mode,
      order_type, table_label, source, service_charge, packaging, delivery_charge, round_off, cgst, sgst, igst, tax_breakup, tax_inclusive,
      payments, discount_reason, coupon_code, points_redeemed, customer_gstin, note, order_ids, commission, local_id, created_at)
    values (p_store, left(coalesce(b->>'customer_name', ''), 80), left(coalesce(b->>'customer_phone', ''), 20), coalesce(b->'lines', '[]'::jsonb),
      coalesce((b->>'subtotal')::numeric, 0), coalesce((b->>'discount')::numeric, 0), coalesce((b->>'tax')::numeric, 0), coalesce((b->>'total')::numeric, 0),
      coalesce(nullif(b->>'payment_mode', ''), 'cash'),
      coalesce(nullif(b->>'order_type', ''), 'dine_in'), left(b->>'table_label', 20), left(coalesce(b->>'source', ''), 30),
      coalesce((b->>'service_charge')::numeric, 0), coalesce((b->>'packaging')::numeric, 0), coalesce((b->>'delivery_charge')::numeric, 0),
      coalesce((b->>'round_off')::numeric, 0), coalesce((b->>'cgst')::numeric, 0), coalesce((b->>'sgst')::numeric, 0), coalesce((b->>'igst')::numeric, 0),
      coalesce(b->'tax_breakup', '[]'::jsonb), coalesce((b->>'tax_inclusive')::boolean, false),
      coalesce(b->'payments', '[]'::jsonb), left(coalesce(b->>'discount_reason', ''), 120), upper(left(coalesce(b->>'coupon_code', ''), 30)),
      coalesce((b->>'points_redeemed')::numeric, 0), upper(left(coalesce(b->>'customer_gstin', ''), 15)), left(coalesce(b->>'note', ''), 300),
      coalesce(p_order_ids, '{}'), coalesce((b->>'commission')::numeric, 0), nullif(b->>'local_id', ''), v_at)
    returning * into v_inv;
    v_out := v_out || jsonb_build_array(to_jsonb(v_inv));
    v_mode := coalesce(v_mode, v_inv.payment_mode);
  end loop;
  if coalesce(array_length(p_order_ids, 1), 0) > 0 then
    update public.orders set payment_status = 'paid', payment_mode = coalesce(v_mode, 'cash'), paid_at = now()
     where store_id = p_store and id = any(p_order_ids) and payment_status <> 'paid' and status <> 'cancelled';
  end if;
  return v_out;
end $$;
revoke all on function public.save_invoices(uuid, jsonb, uuid[]) from public;
grant execute on function public.save_invoices(uuid, jsonb, uuid[]) to authenticated;

-- Table bill from the kitchen screen (or a quick "Paid cash"): keeps GST details of each dish.
create or replace function public.settle_orders(p_store uuid, p_ids uuid[], p_mode text, p_code text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_store public.stores;
  v_lines jsonb; v_t jsonb;
  v_sub numeric; v_tax numeric; v_total numeric;
  v_label text; v_name text; v_phone text; v_type text;
  v_inv public.invoices;
  v_incl boolean;
begin
  if not (public.has_perm(p_store, 'bill') or (p_code is not null and public.kitchen_ok(p_store, p_code))) then
    raise exception 'Not allowed';
  end if;
  if p_mode not in ('cash','upi','card') then raise exception 'Invalid payment mode'; end if;
  select * into v_store from public.stores where id = p_store;
  v_incl := coalesce((v_store.settings->>'taxInclusive')::boolean, false);

  select min(table_label), max(nullif(customer_name, '')), max(nullif(customer_phone, '')), min(order_type)
    into v_label, v_name, v_phone, v_type
  from public.orders where store_id = p_store and id = any(p_ids) and status <> 'cancelled' and payment_status <> 'paid';

  select jsonb_agg(t.l || jsonb_build_object('qty', t.qty)) into v_lines from (
    select (l - 'qty') as l, sum((l->>'qty')::numeric) as qty
    from public.orders o, jsonb_array_elements(o.lines) l
    where o.store_id = p_store and o.id = any(p_ids) and o.status <> 'cancelled' and o.payment_status <> 'paid'
    group by 1
  ) t;
  if v_lines is null then raise exception 'Nothing to pay'; end if;

  v_t := public._tax_of(v_lines, v_store.tax_rate, v_incl);
  select coalesce(sum((l->>'price')::numeric * (l->>'qty')::numeric), 0) into v_sub from jsonb_array_elements(v_lines) l;
  v_tax := (v_t->>'tax')::numeric;
  v_total := case when v_incl then v_sub else v_sub + v_tax end;

  perform pg_advisory_xact_lock(hashtext('inv' || p_store::text));
  insert into public.invoices (store_id, customer_name, customer_phone, lines, subtotal, discount, tax, total, payment_mode,
    order_type, table_label, cgst, sgst, igst, tax_breakup, tax_inclusive, order_ids)
  values (p_store, coalesce(v_name, case when v_label is not null then 'Table ' || v_label else '' end), coalesce(v_phone, ''),
          v_lines, v_sub, 0, v_tax, v_total, p_mode, coalesce(v_type, 'dine_in'), v_label,
          round(v_tax / 2, 2), v_tax - round(v_tax / 2, 2), 0, v_t->'breakup', v_incl, p_ids)
  returning * into v_inv;

  update public.orders set payment_status = 'paid', payment_mode = p_mode, paid_at = now()
  where store_id = p_store and id = any(p_ids) and status <> 'cancelled' and payment_status <> 'paid';

  return jsonb_build_object('invoice_id', v_inv.id, 'number', v_inv.number, 'total', v_total);
end $$;
grant execute on function public.settle_orders(uuid, uuid[], text, text) to anon, authenticated;

-- ---------------------------------------------------------------------
-- 7. Customer orders v3: add-ons, per-dish GST, takeaway / delivery, stock check
-- ---------------------------------------------------------------------
create or replace function public.place_order_v3(
  p_store_id uuid, p_table text, p_name text, p_phone text, p_note text, p_lines jsonb,
  p_visit text default null, p_type text default 'dine_in', p_address text default '', p_source text default ''
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_store public.stores;
  v_lines jsonb := '[]'::jsonb;
  v_sub numeric := 0;
  v_line jsonb; v_add jsonb; v_grp jsonb; v_opt jsonb;
  v_item public.items;
  v_qty numeric; v_number int; v_id uuid;
  v_variant text; v_price numeric; v_name text; v_extra numeric; v_chosen jsonb; v_counts jsonb;
  v_t jsonb; v_tax numeric; v_incl boolean; v_member boolean; v_type text;
  v_need numeric;
begin
  select * into v_store from public.stores where id = p_store_id;
  if v_store is null or v_store.status <> 'active' or v_store.plan = 'free'
     or (v_store.plan_expires_at is not null and v_store.plan_expires_at + interval '2 days' < now()) then
    raise exception 'This store is not taking orders right now.';
  end if;
  v_member := auth.uid() is not null and public.is_member(p_store_id);
  v_type := coalesce(nullif(p_type, ''), 'dine_in');
  if v_type not in ('dine_in','takeaway','delivery') then raise exception 'Invalid order type'; end if;
  if not v_member then
    if v_type = 'takeaway' and not coalesce((v_store.settings->>'takeaway')::boolean, false) and p_table is null then
      null; -- counter orders without a table were always allowed
    end if;
    if v_type = 'delivery' and not coalesce((v_store.settings->>'delivery')::boolean, false) then
      raise exception 'This store doesn''t deliver right now.';
    end if;
  end if;
  if v_type = 'delivery' and btrim(coalesce(p_address, '')) = '' then raise exception 'Please add your delivery address.'; end if;
  if v_type = 'delivery' and length(public._norm_phone(p_phone)) <> 10 then raise exception 'Please add your mobile number for delivery.'; end if;

  if p_visit is not null
     and exists (select 1 from public.orders where store_id = p_store_id and visit_id = p_visit
                  and payment_status = 'paid' and (status = 'served' or bill_requested_at is not null))
     and not exists (select 1 from public.orders where store_id = p_store_id and visit_id = p_visit
                      and payment_status <> 'paid' and status <> 'cancelled') then
    raise exception 'This visit has ended. Please scan the QR code on your table to order again.';
  end if;
  if jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) = 0 or jsonb_array_length(p_lines) > 60 then
    raise exception 'Invalid order';
  end if;

  for v_line in select * from jsonb_array_elements(p_lines) loop
    select * into v_item from public.items where id = (v_line->>'item_id')::uuid and store_id = p_store_id and available;
    if v_item is null then raise exception 'An item in your cart is no longer available.'; end if;
    if lower(v_item.unit) in ('kg','g','l','ml','m') then
      v_qty := round(greatest(0.01, least(100, coalesce((v_line->>'qty')::numeric, 1))), 3);
    else
      v_qty := greatest(1, least(50, floor(coalesce((v_line->>'qty')::numeric, 1))));
    end if;

    v_variant := nullif(btrim(coalesce(v_line->>'variant', '')), '');
    if jsonb_array_length(coalesce(v_item.variants, '[]'::jsonb)) > 0 then
      if v_variant is null then raise exception 'Please choose a size for %.', v_item.name; end if;
      v_price := null;
      select (v->>'price')::numeric into v_price from jsonb_array_elements(v_item.variants) v where v->>'name' = v_variant limit 1;
      if v_price is null then raise exception '% (%) is no longer available.', v_item.name, v_variant; end if;
      v_name := v_item.name || ' (' || v_variant || ')';
    else
      v_variant := null;
      v_price := v_item.price;
      v_name := v_item.name;
    end if;

    -- Add-ons: prices come from the menu, and each group's min / max is checked.
    v_extra := 0; v_chosen := '[]'::jsonb; v_counts := '{}'::jsonb;
    for v_add in select * from jsonb_array_elements(coalesce(v_line->'addons', '[]'::jsonb)) loop
      select g into v_grp from jsonb_array_elements(coalesce(v_item.addons, '[]'::jsonb)) g where g->>'name' = v_add->>'group' limit 1;
      if v_grp is null then raise exception 'An option for % is no longer available.', v_item.name; end if;
      select o into v_opt from jsonb_array_elements(coalesce(v_grp->'options', '[]'::jsonb)) o where o->>'name' = v_add->>'name' limit 1;
      if v_opt is null then raise exception '% is no longer available for %.', v_add->>'name', v_item.name; end if;
      v_counts := jsonb_set(v_counts, array[v_grp->>'name'], to_jsonb(coalesce((v_counts->>(v_grp->>'name'))::int, 0) + 1));
      v_extra := v_extra + coalesce((v_opt->>'price')::numeric, 0);
      v_chosen := v_chosen || jsonb_build_array(jsonb_build_object('group', v_grp->>'name', 'name', v_opt->>'name', 'price', coalesce((v_opt->>'price')::numeric, 0)));
    end loop;
    for v_grp in select * from jsonb_array_elements(coalesce(v_item.addons, '[]'::jsonb)) loop
      if coalesce((v_counts->>(v_grp->>'name'))::int, 0) < coalesce((v_grp->>'min')::int, 0) then
        raise exception 'Please choose % for %.', v_grp->>'name', v_item.name;
      end if;
      if coalesce((v_grp->>'max')::int, 0) > 0 and coalesce((v_counts->>(v_grp->>'name'))::int, 0) > (v_grp->>'max')::int then
        raise exception 'Too many choices in % for %.', v_grp->>'name', v_item.name;
      end if;
    end loop;

    if v_item.track_stock then
      select coalesce(sum((l->>'qty')::numeric), 0) + v_qty into v_need from jsonb_array_elements(v_lines) l where l->>'item_id' = v_item.id::text;
      if v_item.stock < v_need then raise exception 'Only % left of %.', greatest(0, v_item.stock), v_item.name; end if;
    end if;

    v_price := v_price + v_extra;
    v_lines := v_lines || jsonb_build_array(
      jsonb_build_object('item_id', v_item.id, 'name', v_name, 'price', v_price, 'qty', v_qty,
                         'tax_rate', coalesce(v_item.tax_rate, v_store.tax_rate))
      || case when v_variant is null then '{}'::jsonb else jsonb_build_object('variant', v_variant) end
      || case when jsonb_array_length(v_chosen) = 0 then '{}'::jsonb else jsonb_build_object('addons', v_chosen) end
      || case when v_item.hsn = '' then '{}'::jsonb else jsonb_build_object('hsn', v_item.hsn) end
      || case when v_item.unit in ('', 'pcs') then '{}'::jsonb else jsonb_build_object('unit', v_item.unit) end
      || case when v_item.station = '' then '{}'::jsonb else jsonb_build_object('station', v_item.station) end
      || case when btrim(coalesce(v_line->>'note', '')) = '' then '{}'::jsonb else jsonb_build_object('note', left(btrim(v_line->>'note'), 100)) end
    );
    v_sub := v_sub + v_price * v_qty;
  end loop;

  v_incl := coalesce((v_store.settings->>'taxInclusive')::boolean, false);
  v_t := public._tax_of(v_lines, v_store.tax_rate, v_incl);
  v_tax := (v_t->>'tax')::numeric;

  perform pg_advisory_xact_lock(hashtext(p_store_id::text));
  select coalesce(max(number), 100) + 1 into v_number from public.orders where store_id = p_store_id;
  insert into public.orders (store_id, number, table_label, customer_name, customer_phone, note, lines, subtotal, tax, total, visit_id,
                             order_type, address, source, staff_name)
  values (p_store_id, v_number, left(p_table, 20), left(coalesce(p_name, ''), 80), left(coalesce(p_phone, ''), 20), left(coalesce(p_note, ''), 300),
          v_lines, round(v_sub, 2), v_tax, round(case when v_incl then v_sub else v_sub + v_tax end, 2), left(p_visit, 64),
          v_type, left(coalesce(p_address, ''), 300),
          case when v_member then left(coalesce(p_source, ''), 30) else '' end,
          case when v_member then public.actor_name(p_store_id) else '' end)
  returning id into v_id;
  return jsonb_build_object('id', v_id, 'number', v_number);
end $$;
grant execute on function public.place_order_v3(uuid, text, text, text, text, jsonb, text, text, text, text) to anon, authenticated;

-- ---------------------------------------------------------------------
-- 8. Customer extras: call waiter, book a table, feedback, token screen
-- ---------------------------------------------------------------------
create or replace function public.call_waiter(p_store uuid, p_table text, p_kind text default 'waiter')
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_kind not in ('waiter','water','bill') then raise exception 'Invalid request'; end if;
  if btrim(coalesce(p_table, '')) = '' then raise exception 'Scan the QR code on your table first.'; end if;
  if not exists (select 1 from public.stores where id = p_store and status = 'active' and coalesce((settings->>'callWaiter')::boolean, false)) then
    raise exception 'This store doesn''t take requests from the menu.';
  end if;
  if exists (select 1 from public.service_requests where store_id = p_store and table_label = left(p_table, 20) and kind = p_kind and not done and created_at > now() - interval '15 minutes') then
    return;
  end if;
  insert into public.service_requests (store_id, table_label, kind) values (p_store, left(p_table, 20), p_kind);
end $$;
grant execute on function public.call_waiter(uuid, text, text) to anon, authenticated;

create or replace function public.book_table(p_store uuid, p_name text, p_phone text, p_party int, p_at timestamptz, p_note text default '')
returns void language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.stores where id = p_store and status = 'active' and coalesce((settings->>'reservations')::boolean, false)) then
    raise exception 'This store doesn''t take bookings online.';
  end if;
  if btrim(coalesce(p_name, '')) = '' or length(public._norm_phone(p_phone)) <> 10 then raise exception 'Please add your name and a 10-digit mobile number.'; end if;
  if p_at < now() - interval '10 minutes' or p_at > now() + interval '60 days' then raise exception 'Pick a time in the next 60 days.'; end if;
  if (select count(*) from public.reservations where store_id = p_store and phone = public._norm_phone(p_phone) and created_at > now() - interval '1 day') >= 3 then
    raise exception 'You already have bookings today. Please call the store.';
  end if;
  insert into public.reservations (store_id, name, phone, party, at, note, source)
  values (p_store, left(p_name, 80), public._norm_phone(p_phone), greatest(1, least(100, coalesce(p_party, 2))), p_at, left(coalesce(p_note, ''), 300), 'website');
end $$;
grant execute on function public.book_table(uuid, text, text, int, timestamptz, text) to anon, authenticated;

create or replace function public.give_feedback(p_store uuid, p_rating int, p_comment text, p_name text default '', p_phone text default '', p_order uuid default null)
returns void language plpgsql security definer set search_path = public as $$
declare v_num int;
begin
  if p_rating < 1 or p_rating > 5 then raise exception 'Pick 1 to 5 stars'; end if;
  if not exists (select 1 from public.stores where id = p_store and status = 'active') then raise exception 'Store not found'; end if;
  if p_order is not null then
    select number into v_num from public.orders where id = p_order and store_id = p_store;
    if exists (select 1 from public.feedback where store_id = p_store and order_number = v_num and v_num is not null) then return; end if;
  end if;
  insert into public.feedback (store_id, rating, comment, name, phone, order_number)
  values (p_store, p_rating, left(coalesce(p_comment, ''), 500), left(coalesce(p_name, ''), 80), left(coalesce(p_phone, ''), 20), v_num);
end $$;
grant execute on function public.give_feedback(uuid, int, text, text, text, uuid) to anon, authenticated;

-- TV screen outside the counter: order numbers being prepared / ready (no names).
create or replace function public.token_board(p_slug text)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'name', s.name,
    'preparing', coalesce((select jsonb_agg(o.number order by o.number) from public.orders o where o.store_id = s.id and o.status in ('new','preparing') and o.created_at > now() - interval '8 hours'), '[]'::jsonb),
    'ready', coalesce((select jsonb_agg(o.number order by o.number) from public.orders o where o.store_id = s.id and o.status = 'ready' and o.created_at > now() - interval '8 hours'), '[]'::jsonb))
  from public.stores s where s.slug = p_slug;
$$;
grant execute on function public.token_board(text) to anon, authenticated;

-- ---------------------------------------------------------------------
-- 9. Attendance: staff clock in / out
-- ---------------------------------------------------------------------
create or replace function public.clock(p_store uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v public.attendance;
begin
  if not public.is_member(p_store) then raise exception 'Not allowed'; end if;
  select * into v from public.attendance where store_id = p_store and user_id = auth.uid() and clock_out is null order by clock_in desc limit 1;
  if v.id is not null then
    update public.attendance set clock_out = now() where id = v.id returning * into v;
  else
    insert into public.attendance (store_id, user_id, name) values (p_store, auth.uid(), public.actor_name(p_store)) returning * into v;
  end if;
  return to_jsonb(v);
end $$;
grant execute on function public.clock(uuid) to authenticated;

-- ---------------------------------------------------------------------
-- 10. Keep-records switch: only shops NOT registered for GST, only 0% GST bills.
-- ---------------------------------------------------------------------
create or replace function public._purge_day(p_store uuid)
returns int language plpgsql security definer set search_path = public as $$
declare
  v_cut timestamptz := (date_trunc('day', now() at time zone 'Asia/Kolkata')) at time zone 'Asia/Kolkata';
  n int := 0;
  m int := 0;
begin
  if not exists (select 1 from public.stores where id = p_store and design->>'keepRecords' = 'false') or public._gst_registered(p_store) then
    return 0;
  end if;
  perform set_config('zappshop.purging', '1', true);
  delete from public.orders
   where store_id = p_store and created_at < v_cut
     and (payment_status = 'paid' or status = 'cancelled' or created_at < v_cut - interval '1 day');
  get diagnostics n = row_count;
  delete from public.invoices where store_id = p_store and created_at < v_cut and tax = 0 and status <> 'due';
  get diagnostics m = row_count;
  perform set_config('zappshop.purging', '0', true);
  return n + m;
end $$;
revoke all on function public._purge_day(uuid) from public, anon, authenticated;

create or replace function public._purge_on_insert()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  begin
    perform public._purge_day(new.store_id);
  exception when others then null; -- never block an order or a bill
  end;
  return new;
end $$;
revoke all on function public._purge_on_insert() from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 11. Public API (API key) and webhooks
-- ---------------------------------------------------------------------
create or replace function public.set_api_key(p_store uuid, p_key text)
returns void language plpgsql security definer set search_path = public, extensions as $$
begin
  if not public.owns_store(p_store) then raise exception 'Not allowed'; end if;
  if p_key is not null and length(p_key) < 24 then raise exception 'Key too short'; end if;
  insert into public.store_secrets (store_id, api_key_hash, api_key_hint, updated_at)
  values (p_store, case when p_key is null then null else encode(extensions.digest(p_key, 'sha256'), 'hex') end, coalesce(right(p_key, 4), ''), now())
  on conflict (store_id) do update set api_key_hash = excluded.api_key_hash, api_key_hint = excluded.api_key_hint, updated_at = now();
end $$;
grant execute on function public.set_api_key(uuid, text) to authenticated;

create or replace function public.api_call(p_key text, p_action text, p_args jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare v_store uuid; v jsonb; v_from timestamptz; v_to timestamptz;
begin
  select store_id into v_store from public.store_secrets where api_key_hash is not null and api_key_hash = encode(extensions.digest(coalesce(p_key, ''), 'sha256'), 'hex');
  if v_store is null then raise exception 'Invalid API key'; end if;
  p_args := coalesce(p_args, '{}'::jsonb);
  v_from := coalesce((p_args->>'from')::timestamptz, now() - interval '1 day');
  v_to := coalesce((p_args->>'to')::timestamptz, now());
  if p_action = 'store' then
    select jsonb_build_object('id', id, 'name', name, 'slug', slug, 'phone', phone, 'address', address, 'tax_rate', tax_rate, 'gstin', settings->>'gstin') into v from public.stores where id = v_store;
  elsif p_action = 'menu' then
    select jsonb_build_object(
      'categories', coalesce((select jsonb_agg(to_jsonb(c) order by c.sort) from public.categories c where c.store_id = v_store), '[]'::jsonb),
      'items', coalesce((select jsonb_agg(to_jsonb(i) - 'recipe' order by i.sort) from public.items i where i.store_id = v_store), '[]'::jsonb)) into v;
  elsif p_action = 'orders' then
    select coalesce(jsonb_agg(to_jsonb(o) - 'visit_id' order by o.created_at desc), '[]'::jsonb) into v
    from (select * from public.orders where store_id = v_store and created_at between v_from and v_to order by created_at desc limit 500) o;
  elsif p_action = 'invoices' then
    select coalesce(jsonb_agg(to_jsonb(i) order by i.created_at), '[]'::jsonb) into v
    from (select * from public.invoices where store_id = v_store and created_at between v_from and v_to and not hidden order by created_at limit 2000) i;
  elsif p_action = 'customers' then
    select coalesce(jsonb_agg(to_jsonb(c) order by c.last_visit desc nulls last), '[]'::jsonb) into v
    from (select * from public.customers where store_id = v_store order by last_visit desc nulls last limit 2000) c;
  elsif p_action = 'set_order_status' then
    if p_args->>'status' not in ('new','preparing','ready','served','cancelled') then raise exception 'Invalid status'; end if;
    update public.orders set status = p_args->>'status' where store_id = v_store and id = (p_args->>'id')::uuid returning to_jsonb(orders.*) into v;
    if v is null then raise exception 'Order not found'; end if;
  elsif p_action = 'set_item' then
    update public.items set
      available = coalesce((p_args->>'available')::boolean, available),
      price = coalesce((p_args->>'price')::numeric, price)
    where store_id = v_store and id = (p_args->>'id')::uuid returning to_jsonb(items.*) - 'recipe' into v;
    if v is null then raise exception 'Item not found'; end if;
  else
    raise exception 'Unknown action. Use: store, menu, orders, invoices, customers, set_order_status, set_item';
  end if;
  return coalesce(v, 'null'::jsonb);
end $$;
grant execute on function public.api_call(text, text, jsonb) to anon, authenticated;

-- Webhook: POST new orders, order status changes and new bills to the shop's URL.
-- Header X-ZappShop-Signature = hex HMAC-SHA256 of "event|id|ts" with the webhook secret.
create or replace function public._webhook()
returns trigger language plpgsql security definer set search_path = public, extensions as $$
declare v_url text; v_secret text; v_event text; v_ts bigint := extract(epoch from now())::bigint;
begin
  select webhook_url, webhook_secret into v_url, v_secret from public.store_secrets where store_id = new.store_id;
  if coalesce(v_url, '') = '' or v_url not like 'https://%' then return null; end if;
  v_event := case when tg_table_name = 'orders' and tg_op = 'INSERT' then 'order.created'
                  when tg_table_name = 'orders' then 'order.status'
                  else 'bill.created' end;
  perform net.http_post(
    url := v_url,
    body := jsonb_build_object('event', v_event, 'ts', v_ts, 'store_id', new.store_id, 'data', to_jsonb(new) - 'visit_id'),
    headers := jsonb_build_object('Content-Type', 'application/json',
      'X-ZappShop-Event', v_event,
      'X-ZappShop-Signature', encode(extensions.hmac(v_event || '|' || new.id || '|' || v_ts, coalesce(v_secret, ''), 'sha256'), 'hex'),
      'X-ZappShop-Timestamp', v_ts::text));
  return null;
exception when others then
  return null;
end $$;
revoke all on function public._webhook() from public, anon, authenticated;
drop trigger if exists orders_webhook on public.orders;
create trigger orders_webhook after insert on public.orders for each row execute function public._webhook();
drop trigger if exists orders_webhook_status on public.orders;
create trigger orders_webhook_status after update of status on public.orders for each row when (old.status is distinct from new.status) execute function public._webhook();
drop trigger if exists invoices_webhook on public.invoices;
create trigger invoices_webhook after insert on public.invoices for each row execute function public._webhook();

-- Reload the API so the app sees the new functions right away.
notify pgrst, 'reload schema';
