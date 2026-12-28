-- =====================================================================
-- ZappShop 016: payroll & daily tasks, salon appointments, customer
-- address (e-invoice), API orders from Swiggy / Zomato middleware,
-- online payments through the shop's own Razorpay (auto-confirmed),
-- WhatsApp bill messages (shop's own WhatsApp Business account),
-- customer display on a second device.
-- Run once in Supabase → SQL Editor, after 015_pos_suite.sql. Safe to run again.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. New columns
-- ---------------------------------------------------------------------
alter table public.store_staff add column if not exists salary numeric not null default 0;
alter table public.store_staff add column if not exists pay_type text not null default 'month';
do $$ begin
  alter table public.store_staff add constraint store_staff_pay_type check (pay_type in ('month','day','hour'));
exception when duplicate_object then null; end $$;

alter table public.reservations add column if not exists service text not null default '';
alter table public.reservations add column if not exists staff_name text not null default '';
alter table public.reservations add column if not exists duration int not null default 0;

alter table public.customers add column if not exists address text not null default '';
alter table public.customers add column if not exists pin text not null default '';

alter table public.orders add column if not exists external_id text;
create unique index if not exists orders_external_idx on public.orders(store_id, external_id) where external_id is not null;

alter table public.store_secrets add column if not exists rzp_key_id text not null default '';
alter table public.store_secrets add column if not exists rzp_key_secret text not null default '';
alter table public.store_secrets add column if not exists rzp_webhook_secret text not null default '';
alter table public.store_secrets add column if not exists wa_phone_id text not null default '';
alter table public.store_secrets add column if not exists wa_token text not null default '';
alter table public.store_secrets add column if not exists wa_template text not null default '';
alter table public.store_secrets add column if not exists wa_lang text not null default 'en';

-- Online payments (Razorpay) are recorded with their payment id.
alter table public.invoices add column if not exists payment_ref text not null default '';

-- ---------------------------------------------------------------------
-- 2. Daily tasks (opening / closing checklists)
-- ---------------------------------------------------------------------
create table if not exists public.tasks (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  title text not null,
  shift text not null default 'any' check (shift in ('opening','closing','any')),
  active boolean not null default true,
  sort int not null default 0,
  created_at timestamptz not null default now()
);
create table if not exists public.task_logs (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  task_id uuid not null references public.tasks(id) on delete cascade,
  day date not null default current_date,
  done_by text not null default '',
  created_at timestamptz not null default now()
);
create unique index if not exists task_logs_once on public.task_logs(task_id, day);

alter table public.tasks enable row level security;
alter table public.task_logs enable row level security;
drop policy if exists "tasks read" on public.tasks;
drop policy if exists "tasks write" on public.tasks;
drop policy if exists "task_logs read" on public.task_logs;
drop policy if exists "task_logs write" on public.task_logs;
drop policy if exists "task_logs delete" on public.task_logs;
create policy "tasks read" on public.tasks for select using (public.is_member(store_id));
create policy "tasks write" on public.tasks for all using (public.owns_store(store_id)) with check (public.owns_store(store_id));
create policy "task_logs read" on public.task_logs for select using (public.is_member(store_id));
create policy "task_logs write" on public.task_logs for insert with check (public.is_member(store_id));
create policy "task_logs delete" on public.task_logs for delete using (public.is_member(store_id));

create or replace function public._task_log_name()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.done_by := public.actor_name(new.store_id);
  return new;
end $$;
drop trigger if exists task_logs_name on public.task_logs;
create trigger task_logs_name before insert on public.task_logs for each row execute function public._task_log_name();

-- ---------------------------------------------------------------------
-- 3. Online booking with a service (salons) — replaces book_table for the website
-- ---------------------------------------------------------------------
create or replace function public.book_table_v2(p_store uuid, p_name text, p_phone text, p_party int, p_at timestamptz, p_note text default '',
                                                p_service text default '', p_staff text default '', p_duration int default 0)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform public.book_table(p_store, p_name, p_phone, p_party, p_at, p_note);
  update public.reservations set service = left(coalesce(p_service, ''), 120), staff_name = left(coalesce(p_staff, ''), 80),
         duration = greatest(0, least(600, coalesce(p_duration, 0)))
  where id = (select id from public.reservations where store_id = p_store and phone = public._norm_phone(p_phone) order by created_at desc limit 1);
end $$;
grant execute on function public.book_table_v2(uuid, text, text, int, timestamptz, text, text, text, int) to anon, authenticated;

-- ---------------------------------------------------------------------
-- 4. Server calls (payments, WhatsApp): signed with the private payment secret
-- ---------------------------------------------------------------------
create or replace function public._server_ok(p_store uuid, p_tag text)
returns boolean language plpgsql stable security definer set search_path = public, extensions as $$
declare v_secret text;
begin
  select value into v_secret from private.app_config where key = 'payment_secret';
  return v_secret is not null and p_tag is not null
     and p_tag = encode(extensions.hmac('server|' || p_store::text, v_secret, 'sha256'), 'hex');
end $$;
revoke all on function public._server_ok(uuid, text) from public, anon, authenticated;

-- The shop's Razorpay and WhatsApp settings, for the server only.
create or replace function public.shop_secrets_server(p_store uuid, p_tag text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v jsonb;
begin
  if not public._server_ok(p_store, p_tag) then perform pg_sleep(1); raise exception 'Not allowed'; end if;
  select jsonb_build_object('rzp_key_id', rzp_key_id, 'rzp_key_secret', rzp_key_secret, 'rzp_webhook_secret', rzp_webhook_secret,
                            'wa_phone_id', wa_phone_id, 'wa_token', wa_token, 'wa_template', wa_template, 'wa_lang', wa_lang)
    into v from public.store_secrets where store_id = p_store;
  return coalesce(v, '{}'::jsonb) || jsonb_build_object('store_name', (select name from public.stores where id = p_store));
end $$;
grant execute on function public.shop_secrets_server(uuid, text) to anon, authenticated;

-- What is still to pay on these open orders (same sum the bill will have).
create or replace function public._orders_due(p_store uuid, p_ids uuid[])
returns numeric language plpgsql stable security definer set search_path = public as $$
declare v_store public.stores; v_lines jsonb; v_t jsonb; v_sub numeric; v_incl boolean;
begin
  select * into v_store from public.stores where id = p_store;
  v_incl := coalesce((v_store.settings->>'taxInclusive')::boolean, false);
  select jsonb_agg(l) into v_lines from public.orders o, jsonb_array_elements(o.lines) l
  where o.store_id = p_store and o.id = any(p_ids) and o.status <> 'cancelled' and o.payment_status <> 'paid';
  if v_lines is null then return 0; end if;
  v_t := public._tax_of(v_lines, v_store.tax_rate, v_incl);
  select coalesce(sum((l->>'price')::numeric * (l->>'qty')::numeric), 0) into v_sub from jsonb_array_elements(v_lines) l;
  return round(case when v_incl then v_sub else v_sub + (v_t->>'tax')::numeric end, 2);
end $$;
revoke all on function public._orders_due(uuid, uuid[]) from public, anon, authenticated;

create or replace function public.orders_due_server(p_store uuid, p_ids uuid[], p_tag text)
returns numeric language plpgsql security definer set search_path = public as $$
begin
  if not public._server_ok(p_store, p_tag) then perform pg_sleep(1); raise exception 'Not allowed'; end if;
  return public._orders_due(p_store, p_ids);
end $$;
grant execute on function public.orders_due_server(uuid, uuid[], text) to anon, authenticated;

-- Razorpay said "paid": make the bill and clear the orders. Safe to repeat.
create or replace function public.settle_online(p_store uuid, p_ids uuid[], p_payment text, p_amount_paise bigint, p_tag text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_store public.stores; v_lines jsonb; v_t jsonb; v_sub numeric; v_tax numeric; v_total numeric;
  v_label text; v_name text; v_phone text; v_type text; v_inv public.invoices; v_incl boolean;
begin
  if not public._server_ok(p_store, p_tag) then perform pg_sleep(1); raise exception 'Not allowed'; end if;
  select * into v_inv from public.invoices where store_id = p_store and payment_ref = p_payment and p_payment <> '' limit 1;
  if v_inv.id is not null then return jsonb_build_object('invoice_id', v_inv.id, 'number', v_inv.number, 'repeat', true); end if;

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
  if v_lines is null then return jsonb_build_object('nothing', true); end if;
  v_t := public._tax_of(v_lines, v_store.tax_rate, v_incl);
  select coalesce(sum((l->>'price')::numeric * (l->>'qty')::numeric), 0) into v_sub from jsonb_array_elements(v_lines) l;
  v_tax := (v_t->>'tax')::numeric;
  v_total := round(case when v_incl then v_sub else v_sub + v_tax end, 2);
  if p_amount_paise < round(v_total * 100) - 100 then raise exception 'Paid amount is less than the bill'; end if;

  perform pg_advisory_xact_lock(hashtext('inv' || p_store::text));
  insert into public.invoices (store_id, customer_name, customer_phone, lines, subtotal, discount, tax, total, payment_mode, payments,
    order_type, table_label, cgst, sgst, igst, tax_breakup, tax_inclusive, order_ids, payment_ref, note)
  values (p_store, coalesce(v_name, case when v_label is not null then 'Table ' || v_label else '' end), coalesce(v_phone, ''),
          v_lines, v_sub, 0, v_tax, v_total, 'online', jsonb_build_array(jsonb_build_object('mode', 'online', 'amount', v_total)),
          coalesce(v_type, 'dine_in'), v_label,
          round(v_tax / 2, 2), v_tax - round(v_tax / 2, 2), 0, v_t->'breakup', v_incl, p_ids, left(p_payment, 60), 'Paid online (Razorpay ' || left(p_payment, 40) || ')')
  returning * into v_inv;
  update public.orders set payment_status = 'paid', payment_mode = 'online', paid_at = now()
  where store_id = p_store and id = any(p_ids) and status <> 'cancelled' and payment_status <> 'paid';
  return jsonb_build_object('invoice_id', v_inv.id, 'number', v_inv.number, 'total', v_total);
end $$;
grant execute on function public.settle_online(uuid, uuid[], text, bigint, text) to anon, authenticated;

-- ---------------------------------------------------------------------
-- 5. API: everything from 015 plus create_order (Swiggy / Zomato via middleware)
-- ---------------------------------------------------------------------
create or replace function public._api_order(v_store uuid, a jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  s public.stores; l jsonb; it public.items; v_lines jsonb := '[]'::jsonb; v_qty numeric; v_price numeric;
  v_sub numeric := 0; v_t jsonb; v_tax numeric; v_incl boolean; v_number int; v_id uuid; v_type text; v_ext text; v_ex public.orders;
begin
  select * into s from public.stores where id = v_store;
  if s.status <> 'active' then raise exception 'Store is not active'; end if;
  v_ext := nullif(left(coalesce(a->>'external_id', ''), 80), '');
  if v_ext is not null then
    select * into v_ex from public.orders where store_id = v_store and external_id = v_ext;
    if v_ex.id is not null then return jsonb_build_object('id', v_ex.id, 'number', v_ex.number, 'repeat', true); end if;
  end if;
  v_type := coalesce(nullif(a->>'type', ''), 'delivery');
  if v_type not in ('dine_in','takeaway','delivery') then raise exception 'type must be dine_in, takeaway or delivery'; end if;
  if jsonb_typeof(a->'lines') <> 'array' or jsonb_array_length(a->'lines') = 0 then raise exception 'lines must be a non-empty array'; end if;
  v_incl := coalesce((s.settings->>'taxInclusive')::boolean, false);
  for l in select * from jsonb_array_elements(a->'lines') loop
    it := null;
    if coalesce(l->>'item_id', '') ~ '^[0-9a-fA-F-]{36}$' then
      select * into it from public.items where id = (l->>'item_id')::uuid and store_id = v_store;
    elsif coalesce(l->>'code', '') <> '' then
      select * into it from public.items where store_id = v_store and lower(code) = lower(l->>'code') limit 1;
    end if;
    v_qty := coalesce((l->>'qty')::numeric, 1);
    if v_qty <= 0 or v_qty > 999 then raise exception 'Bad qty'; end if;
    -- The app's price (what the customer paid there) wins; else the menu price.
    v_price := coalesce((l->>'price')::numeric, it.price);
    if v_price is null or v_price < 0 then raise exception 'Line % has no price and no matching item', coalesce(l->>'name', '?'); end if;
    v_lines := v_lines || jsonb_strip_nulls(jsonb_build_object(
      'item_id', it.id, 'name', left(coalesce(nullif(l->>'name', ''), it.name, 'Item'), 120), 'price', v_price, 'qty', v_qty,
      'tax_rate', coalesce(it.tax_rate, s.tax_rate), 'hsn', nullif(it.hsn, ''), 'station', nullif(it.station, ''), 'note', nullif(left(coalesce(l->>'note', ''), 140), '')));
    v_sub := v_sub + v_price * v_qty;
  end loop;
  v_t := public._tax_of(v_lines, s.tax_rate, v_incl);
  v_tax := (v_t->>'tax')::numeric;
  perform pg_advisory_xact_lock(hashtext(v_store::text));
  select coalesce(max(number), 100) + 1 into v_number from public.orders where store_id = v_store;
  insert into public.orders (store_id, number, table_label, customer_name, customer_phone, note, lines, subtotal, tax, total,
                             order_type, address, source, staff_name, external_id)
  values (v_store, v_number, nullif(left(coalesce(a->>'table', ''), 20), ''), left(coalesce(a->>'customer_name', ''), 80), left(coalesce(a->>'customer_phone', ''), 20),
          left(coalesce(a->>'note', ''), 300), v_lines, round(v_sub, 2), v_tax, round(case when v_incl then v_sub else v_sub + v_tax end, 2),
          v_type, left(coalesce(a->>'address', ''), 300), left(coalesce(nullif(a->>'source', ''), 'API'), 30), 'API', v_ext)
  returning id into v_id;
  return jsonb_build_object('id', v_id, 'number', v_number);
end $$;
revoke all on function public._api_order(uuid, jsonb) from public, anon, authenticated;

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
  elsif p_action = 'create_order' then
    v := public._api_order(v_store, p_args);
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
    raise exception 'Unknown action. Use: store, menu, orders, invoices, customers, create_order, set_order_status, set_item';
  end if;
  return coalesce(v, 'null'::jsonb);
end $$;
grant execute on function public.api_call(text, text, jsonb) to anon, authenticated;

-- ---------------------------------------------------------------------
-- 6. Customer display on another device: private realtime channel "display:<store id>"
-- ---------------------------------------------------------------------
create or replace function public._topic_store(t text)
returns uuid language plpgsql immutable as $$
begin
  return split_part(t, ':', 2)::uuid;
exception when others then
  return null;
end $$;

do $$
begin
  if to_regclass('realtime.messages') is not null then
    execute 'drop policy if exists "zappshop display read" on realtime.messages';
    execute 'drop policy if exists "zappshop display send" on realtime.messages';
    execute $p$create policy "zappshop display read" on realtime.messages for select to authenticated
      using (realtime.topic() like 'display:%' and public.is_member(public._topic_store(realtime.topic())))$p$;
    execute $p$create policy "zappshop display send" on realtime.messages for insert to authenticated
      with check (realtime.topic() like 'display:%' and public.is_member(public._topic_store(realtime.topic())))$p$;
  end if;
end $$;

notify pgrst, 'reload schema';
