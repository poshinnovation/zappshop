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
