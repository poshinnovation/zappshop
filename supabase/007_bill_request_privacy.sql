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
