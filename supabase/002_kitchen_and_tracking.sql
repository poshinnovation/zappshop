-- =====================================================================
-- ZappShop update 002: kitchen screen login + live order tracking
-- Run this whole file once in: Supabase Dashboard → SQL Editor → New query
-- Safe to run more than once.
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
