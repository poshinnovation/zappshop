-- =====================================================================
-- 014: Promo codes for the sales team.
-- Run once in Supabase → SQL Editor. Safe to run again. Needs 004 + 005 + 012.
--
-- • Super admin makes a code per salesperson (Admin → Promo codes) with a
--   discount (% or ₹) and a commission (% or ₹).
-- • A shop can use ONE code, on its FIRST paid plan. The discount is on the
--   first payment only; renewals are full price.
-- • Every shop that pays with a code is recorded here, so you can see which
--   salesperson brought it and how much commission you owe them.
-- =====================================================================

create table if not exists public.promo_codes (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[A-Z0-9]{3,20}$'),
  salesperson text not null check (char_length(salesperson) between 1 and 100),
  salesperson_phone text check (char_length(salesperson_phone) <= 30),
  discount_type text not null check (discount_type in ('percent','flat')),
  discount_value numeric not null check (discount_value > 0),
  commission_type text not null default 'percent' check (commission_type in ('percent','flat')),
  commission_value numeric not null default 0 check (commission_value >= 0),
  max_uses int check (max_uses is null or max_uses > 0),
  expires_at timestamptz,
  active boolean not null default true,
  note text check (char_length(note) <= 300),
  created_at timestamptz not null default now(),
  constraint promo_percent_max check (discount_type <> 'percent' or discount_value <= 95)
);

create table if not exists public.promo_redemptions (
  id uuid primary key default gen_random_uuid(),
  promo_id uuid not null references public.promo_codes(id) on delete restrict,
  code text not null,
  salesperson text not null,
  store_id uuid unique references public.stores(id) on delete set null,
  store_name text,
  subscription_id text,
  payment_id text,
  plan text not null,
  period text not null,
  full_amount numeric not null,   -- first payment before the code (₹)
  discount numeric not null,      -- ₹ taken off
  paid numeric not null,          -- first payment actually charged (₹)
  commission numeric not null,    -- ₹ owed to the salesperson for this shop
  commission_paid boolean not null default false,
  commission_paid_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists promo_redemptions_promo_idx on public.promo_redemptions(promo_id);

alter table public.promo_codes enable row level security;
alter table public.promo_redemptions enable row level security;

-- Only the super admin sees or changes codes and redemptions.
drop policy if exists promo_codes_admin on public.promo_codes;
create policy promo_codes_admin on public.promo_codes for all
  using (public.is_super_admin()) with check (public.is_super_admin());
drop policy if exists promo_redemptions_admin_read on public.promo_redemptions;
create policy promo_redemptions_admin_read on public.promo_redemptions for select using (public.is_super_admin());
drop policy if exists promo_redemptions_admin_update on public.promo_redemptions;
create policy promo_redemptions_admin_update on public.promo_redemptions for update
  using (public.is_super_admin()) with check (public.is_super_admin());

-- Store owners check a code before paying (they can't read the codes table itself).
create or replace function public.check_promo(p_code text, p_store uuid) returns json
language plpgsql stable security definer set search_path = public as $$
declare
  v public.promo_codes;
  v_used int;
begin
  if not public.owns_store(p_store) then raise exception 'Not allowed'; end if;
  select * into v from public.promo_codes where code = upper(trim(p_code));
  if not found or not v.active then
    return json_build_object('ok', false, 'reason', 'This promo code isn’t valid.');
  end if;
  if v.expires_at is not null and v.expires_at < now() then
    return json_build_object('ok', false, 'reason', 'This promo code has expired.');
  end if;
  if v.max_uses is not null then
    select count(*) into v_used from public.promo_redemptions where promo_id = v.id;
    if v_used >= v.max_uses then
      return json_build_object('ok', false, 'reason', 'This promo code has been fully used.');
    end if;
  end if;
  if exists (select 1 from public.promo_redemptions where store_id = p_store) then
    return json_build_object('ok', false, 'reason', 'Your store has already used a promo code.');
  end if;
  if exists (select 1 from public.plan_payments where store_id = p_store) then
    return json_build_object('ok', false, 'reason', 'Promo codes are for your first plan only.');
  end if;
  return json_build_object('ok', true, 'id', v.id, 'code', v.code,
    'discount_type', v.discount_type, 'discount_value', v.discount_value);
end $$;
revoke all on function public.check_promo(text, uuid) from public;
grant execute on function public.check_promo(text, uuid) to authenticated;

-- Record that a shop paid with a code. Called only by the ZappShop server
-- (p_tag = HMAC with the private payment secret). Once per store.
create or replace function public.record_promo(
  p_store uuid, p_promo uuid, p_sub text, p_payment text, p_plan text, p_period text,
  p_full_paise bigint, p_paid_paise bigint, p_tag text
) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_secret text;
  v public.promo_codes;
  v_paid numeric := p_paid_paise / 100.0;
begin
  select value into v_secret from private.app_config where key = 'payment_secret';
  if v_secret is null or p_tag is null or p_tag <> encode(extensions.hmac(
       concat_ws('|', 'promo', p_store::text, p_promo::text, p_sub, p_payment, p_plan, p_period,
                 p_full_paise::text, p_paid_paise::text), v_secret, 'sha256'), 'hex') then
    perform pg_sleep(1);
    raise exception 'Not allowed';
  end if;
  select * into v from public.promo_codes where id = p_promo;
  if not found then return; end if;
  insert into public.promo_redemptions
    (promo_id, code, salesperson, store_id, store_name, subscription_id, payment_id, plan, period,
     full_amount, discount, paid, commission)
  values
    (v.id, v.code, v.salesperson, p_store, (select name from public.stores where id = p_store), p_sub, p_payment,
     p_plan, p_period, p_full_paise / 100.0, greatest(p_full_paise - p_paid_paise, 0) / 100.0, v_paid,
     round(case v.commission_type when 'percent' then v_paid * v.commission_value / 100 else v.commission_value end, 2))
  on conflict (store_id) do nothing;
end $$;
revoke all on function public.record_promo(uuid, uuid, text, text, text, text, bigint, bigint, text) from public;
grant execute on function public.record_promo(uuid, uuid, text, text, text, text, bigint, bigint, text) to anon, authenticated;
