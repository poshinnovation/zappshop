-- =====================================================================
-- ZappShop update 003: table bills + payments (UPI / cash)
-- Run this whole file once in: Supabase Dashboard → SQL Editor → New query
-- Safe to run more than once. Needs 002_kitchen_and_tracking.sql first.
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
