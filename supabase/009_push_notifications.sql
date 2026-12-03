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
