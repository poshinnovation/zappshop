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
