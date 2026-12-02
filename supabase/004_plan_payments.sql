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
