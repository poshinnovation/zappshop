-- =====================================================================
-- 012: 6-month and yearly plans (monthly, every 6 months, yearly).
-- Run once in Supabase → SQL Editor. Safe to run again. Needs 004 + 005.
-- Nothing is deleted. Old monthly payments keep working.
-- =====================================================================

-- How long each payment / autopay is for.
alter table public.plan_payments add column if not exists period text not null default 'monthly';
alter table public.plan_subscriptions add column if not exists period text not null default 'monthly';

-- Monthly price of each plan (used to carry over unused days fairly when switching plans).
create or replace function public._plan_monthly_price(p text) returns numeric
language sql immutable as $$ select case p when 'pro' then 1499 when 'starter' then 999 else 0 end::numeric $$;

-- Switch a plan on for one verified payment, for 30 days / 6 months / 1 year.
-- Called only by the ZappShop server (p_tag = HMAC with the private payment secret).
-- Same plan still running → time is added on top.
-- Different plan with time left → the unused time is converted at the two plans'
-- monthly prices and added on (e.g. 60 Starter days ≈ 40 Pro days).
create or replace function public.activate_plan(
  p_store uuid, p_plan text, p_period text, p_order text, p_payment text, p_amount_paise bigint, p_tag text
) returns json
language plpgsql security definer set search_path = public as $$
declare
  v_secret text;
  v_store public.stores;
  v_len interval;
  v_expires timestamptz;
  v_credit interval := interval '0';
begin
  select value into v_secret from private.app_config where key = 'payment_secret';
  if v_secret is null or p_tag is null or p_tag <> encode(extensions.hmac(
       concat_ws('|', p_order, p_payment, p_store::text, p_plan, p_period, p_amount_paise::text), v_secret, 'sha256'), 'hex') then
    perform pg_sleep(1);
    raise exception 'Not allowed';
  end if;
  if p_plan not in ('starter','pro') then raise exception 'Unknown plan'; end if;
  v_len := case p_period when 'monthly' then interval '30 days' when 'half' then interval '6 months' when 'yearly' then interval '1 year' end;
  if v_len is null then raise exception 'Unknown period'; end if;

  select * into v_store from public.stores where id = p_store for update;
  if not found then raise exception 'Store not found'; end if;

  if exists (select 1 from public.plan_payments where razorpay_order_id = p_order) then
    return json_build_object('plan', v_store.plan, 'expires_at', v_store.plan_expires_at, 'repeat', true);
  end if;

  if v_store.plan = p_plan and v_store.plan_expires_at > now() then
    v_expires := v_store.plan_expires_at + v_len;
  else
    if v_store.plan in ('starter','pro') and v_store.plan_expires_at > now() then
      v_credit := (v_store.plan_expires_at - now())
                  * (public._plan_monthly_price(v_store.plan) / public._plan_monthly_price(p_plan))::float8;
    end if;
    v_expires := now() + v_len + v_credit;
  end if;

  update public.stores set plan = p_plan, plan_expires_at = v_expires where id = p_store;
  insert into public.plan_payments (store_id, plan, period, amount, razorpay_order_id, razorpay_payment_id, period_end)
  values (p_store, p_plan, p_period, p_amount_paise / 100.0, p_order, p_payment, v_expires);

  return json_build_object('plan', p_plan, 'expires_at', v_expires, 'repeat', false);
end $$;
revoke all on function public.activate_plan(uuid, text, text, text, text, bigint, text) from public;
grant execute on function public.activate_plan(uuid, text, text, text, text, bigint, text) to anon, authenticated;

-- Autopay mandate, now with its period.
create or replace function public.record_subscription(
  p_store uuid, p_sub text, p_plan text, p_period text, p_amount_paise bigint, p_status text, p_tag text
) returns void
language plpgsql security definer set search_path = public as $$
declare v_secret text;
begin
  select value into v_secret from private.app_config where key = 'payment_secret';
  if v_secret is null or p_tag is null or p_tag <> encode(extensions.hmac(
       concat_ws('|', 'sub', p_store::text, p_sub, p_plan, p_period, p_amount_paise::text, p_status), v_secret, 'sha256'), 'hex') then
    perform pg_sleep(1);
    raise exception 'Not allowed';
  end if;
  if p_period not in ('monthly','half','yearly') then raise exception 'Unknown period'; end if;
  insert into public.plan_subscriptions as ps (store_id, subscription_id, plan, period, amount, status, updated_at)
  values (p_store, p_sub, p_plan, p_period, p_amount_paise / 100.0, p_status, now())
  on conflict (store_id) do update
    set subscription_id = excluded.subscription_id, plan = excluded.plan, period = excluded.period,
        amount = excluded.amount, status = excluded.status, updated_at = now()
    where ps.subscription_id = excluded.subscription_id
       or excluded.status in ('created','authenticated','active')
       or ps.status not in ('authenticated','active');
end $$;
revoke all on function public.record_subscription(uuid, text, text, text, bigint, text, text) from public;
grant execute on function public.record_subscription(uuid, text, text, text, bigint, text, text) to anon, authenticated;
