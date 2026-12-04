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
