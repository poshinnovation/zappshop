-- =====================================================================
-- ZappShop 017: combos, happy hours & menu timings, expenses (profit &
-- loss), customer wallet, gift cards, memberships, daily WhatsApp summary.
-- Run after 016_pos_more.sql in the Supabase SQL Editor. Safe to run again.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. New columns
-- ---------------------------------------------------------------------
-- A combo / meal deal: the items it contains ([{item_id, name, qty}]). Stock of each is used when sold.
alter table public.items add column if not exists combo jsonb not null default '[]'::jsonb;
-- Prepaid money the customer keeps with the shop, and their membership.
alter table public.customers add column if not exists wallet numeric not null default 0;
alter table public.customers add column if not exists member_plan text not null default '';
alter table public.customers add column if not exists member_until timestamptz;
-- Owner's WhatsApp number for the daily summary (private: settings are public).
alter table public.store_secrets add column if not exists summary_phone text not null default '';

-- Bills can be paid from the customer's wallet or with a gift card.
alter table public.invoices drop constraint if exists invoices_payment_mode_check;
alter table public.invoices add constraint invoices_payment_mode_check check (payment_mode in ('cash','upi','card','mixed','due','online','wallet','gift'));
alter table public.orders drop constraint if exists orders_payment_mode_check;
alter table public.orders add constraint orders_payment_mode_check check (payment_mode is null or payment_mode in ('cash','upi','card','mixed','due','online','wallet','gift'));

-- ---------------------------------------------------------------------
-- 2. Expenses (rent, gas, salaries, petty cash) for profit & loss
-- ---------------------------------------------------------------------
create table if not exists public.expenses (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  day date not null default ((now() at time zone 'Asia/Kolkata')::date),
  category text not null default 'Other',
  amount numeric not null default 0 check (amount >= 0),
  mode text not null default 'cash',
  note text not null default '',
  staff_name text not null default '',
  created_at timestamptz not null default now()
);
create index if not exists expenses_store_day on public.expenses (store_id, day);
alter table public.expenses enable row level security;
drop policy if exists "expenses read" on public.expenses;
drop policy if exists "expenses insert" on public.expenses;
drop policy if exists "expenses update" on public.expenses;
drop policy if exists "expenses delete" on public.expenses;
create policy "expenses read" on public.expenses for select using (public.has_perm(store_id, 'reports') or public.has_perm(store_id, 'bill'));
create policy "expenses insert" on public.expenses for insert with check (public.has_perm(store_id, 'reports') or public.has_perm(store_id, 'bill'));
create policy "expenses update" on public.expenses for update using (public.has_perm(store_id, 'reports')) with check (public.has_perm(store_id, 'reports'));
create policy "expenses delete" on public.expenses for delete using (public.has_perm(store_id, 'reports'));

create or replace function public._expense_name()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if coalesce(new.staff_name, '') = '' then new.staff_name := coalesce(public.actor_name(new.store_id), ''); end if;
  return new;
end $$;
drop trigger if exists expenses_name on public.expenses;
create trigger expenses_name before insert on public.expenses for each row execute function public._expense_name();

-- ---------------------------------------------------------------------
-- 3. Gift cards and money received outside bills
-- ---------------------------------------------------------------------
create table if not exists public.gift_cards (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  code text not null,
  initial numeric not null default 0,
  balance numeric not null default 0 check (balance >= 0),
  name text not null default '',
  phone text not null default '',
  expires_at timestamptz,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create unique index if not exists gift_cards_code on public.gift_cards (store_id, upper(code));
alter table public.gift_cards enable row level security;
drop policy if exists "gift_cards read" on public.gift_cards;
create policy "gift_cards read" on public.gift_cards for select using (public.is_member(store_id));
-- No write policies: gift cards change only through the functions below and bills.

-- Wallet top-ups, gift card sales and memberships (money in that is not a bill).
create table if not exists public.money_in (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  kind text not null check (kind in ('wallet_topup','wallet_refund','gift_card','membership')),
  amount numeric not null default 0,
  mode text not null default 'cash',
  customer_phone text not null default '',
  customer_name text not null default '',
  ref text not null default '',
  note text not null default '',
  staff_name text not null default '',
  created_at timestamptz not null default now()
);
create index if not exists money_in_store_at on public.money_in (store_id, created_at);
alter table public.money_in enable row level security;
drop policy if exists "money_in read" on public.money_in;
create policy "money_in read" on public.money_in for select using (public.has_perm(store_id, 'reports') or public.has_perm(store_id, 'customers'));

create or replace function public._can_sell(p_store uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.has_perm(p_store, 'bill') or public.has_perm(p_store, 'customers');
$$;

-- Add money to (or, owner only, refund from) a customer's wallet.
create or replace function public.wallet_topup(p_store uuid, p_phone text, p_name text, p_amount numeric, p_mode text, p_note text default '')
returns numeric language plpgsql security definer set search_path = public as $$
declare v_phone text := public._norm_phone(p_phone); v_bal numeric;
begin
  if not public._can_sell(p_store) then raise exception 'Not allowed'; end if;
  if length(v_phone) <> 10 then raise exception 'Enter the customer''s 10-digit mobile number.'; end if;
  if coalesce(p_amount, 0) = 0 or abs(p_amount) > 500000 then raise exception 'Enter an amount.'; end if;
  if p_mode not in ('cash','upi','card') then raise exception 'Invalid payment mode'; end if;
  if p_amount < 0 and not public.owns_store(p_store) then raise exception 'Only the owner can refund wallet money.'; end if;
  insert into public.customers as c (store_id, phone, name) values (p_store, v_phone, left(coalesce(p_name, ''), 80))
  on conflict (store_id, phone) do update set name = case when c.name = '' then excluded.name else c.name end;
  select wallet into v_bal from public.customers where store_id = p_store and phone = v_phone for update;
  if v_bal + p_amount < 0 then raise exception 'The wallet has only ₹%.', v_bal; end if;
  update public.customers set wallet = wallet + p_amount where store_id = p_store and phone = v_phone returning wallet into v_bal;
  insert into public.money_in (store_id, kind, amount, mode, customer_phone, customer_name, note, staff_name)
  values (p_store, case when p_amount > 0 then 'wallet_topup' else 'wallet_refund' end, p_amount, p_mode, v_phone, left(coalesce(p_name, ''), 80), left(coalesce(p_note, ''), 200), coalesce(public.actor_name(p_store), ''));
  perform public._audit(p_store, 'wallet', jsonb_build_object('phone', v_phone, 'amount', p_amount, 'balance', v_bal));
  return v_bal;
end $$;
grant execute on function public.wallet_topup(uuid, text, text, numeric, text, text) to authenticated;

-- Sell a gift card: returns its code.
create or replace function public.gift_card_issue(p_store uuid, p_amount numeric, p_mode text, p_name text default '', p_phone text default '', p_days int default 365)
returns text language plpgsql security definer set search_path = public as $$
declare v_code text;
begin
  if not public._can_sell(p_store) then raise exception 'Not allowed'; end if;
  if coalesce(p_amount, 0) <= 0 or p_amount > 100000 then raise exception 'Enter the gift card amount.'; end if;
  if p_mode not in ('cash','upi','card') then raise exception 'Invalid payment mode'; end if;
  loop
    v_code := 'GC' || upper(substr(translate(encode(extensions.gen_random_bytes(8), 'base64'), '+/=0O1Il', ''), 1, 8));
    exit when length(v_code) = 10 and not exists (select 1 from public.gift_cards where store_id = p_store and upper(code) = v_code);
  end loop;
  insert into public.gift_cards (store_id, code, initial, balance, name, phone, expires_at)
  values (p_store, v_code, p_amount, p_amount, left(coalesce(p_name, ''), 80), public._norm_phone(p_phone),
          case when coalesce(p_days, 0) > 0 then now() + make_interval(days => p_days) end);
  insert into public.money_in (store_id, kind, amount, mode, customer_phone, customer_name, ref, staff_name)
  values (p_store, 'gift_card', p_amount, p_mode, public._norm_phone(p_phone), left(coalesce(p_name, ''), 80), v_code, coalesce(public.actor_name(p_store), ''));
  return v_code;
end $$;
grant execute on function public.gift_card_issue(uuid, numeric, text, text, text, int) to authenticated;

create or replace function public.gift_card_set_active(p_store uuid, p_id uuid, p_active boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.has_perm(p_store, 'customers') then raise exception 'Not allowed'; end if;
  update public.gift_cards set active = p_active where id = p_id and store_id = p_store;
end $$;
grant execute on function public.gift_card_set_active(uuid, uuid, boolean) to authenticated;

-- Sell (or renew) a membership plan from Settings → Offers. Renewing adds the days.
create or replace function public.membership_sell(p_store uuid, p_phone text, p_name text, p_plan text, p_mode text)
returns timestamptz language plpgsql security definer set search_path = public as $$
declare v_phone text := public._norm_phone(p_phone); v_plan jsonb; v_until timestamptz;
begin
  if not public._can_sell(p_store) then raise exception 'Not allowed'; end if;
  if length(v_phone) <> 10 then raise exception 'Enter the customer''s 10-digit mobile number.'; end if;
  if p_mode not in ('cash','upi','card') then raise exception 'Invalid payment mode'; end if;
  select x into v_plan from public.stores s, jsonb_array_elements(coalesce(s.settings->'memberships', '[]'::jsonb)) x where s.id = p_store and x->>'id' = p_plan;
  if v_plan is null then raise exception 'That membership plan no longer exists.'; end if;
  insert into public.customers as c (store_id, phone, name) values (p_store, v_phone, left(coalesce(p_name, ''), 80))
  on conflict (store_id, phone) do update set name = case when c.name = '' then excluded.name else c.name end;
  update public.customers
     set member_plan = v_plan->>'id',
         member_until = case when member_plan = v_plan->>'id' and member_until > now() then member_until else now() end
                        + make_interval(days => greatest(1, coalesce((v_plan->>'days')::int, 30)))
   where store_id = p_store and phone = v_phone
  returning member_until into v_until;
  insert into public.money_in (store_id, kind, amount, mode, customer_phone, customer_name, ref, staff_name)
  values (p_store, 'membership', coalesce((v_plan->>'price')::numeric, 0), p_mode, v_phone, left(coalesce(p_name, ''), 80), left(v_plan->>'name', 60), coalesce(public.actor_name(p_store), ''));
  return v_until;
end $$;
grant execute on function public.membership_sell(uuid, text, text, text, text) to authenticated;

-- Membership discount % of a customer right now (0 = not a member).
create or replace function public._member_pct(p_store uuid, p_phone text)
returns numeric language sql stable security definer set search_path = public as $$
  select coalesce((
    select (x->>'discount')::numeric
    from public.customers c join public.stores s on s.id = c.store_id, jsonb_array_elements(coalesce(s.settings->'memberships', '[]'::jsonb)) x
    where c.store_id = p_store and c.phone = public._norm_phone(p_phone) and c.member_until > now() and x->>'id' = c.member_plan
    limit 1), 0);
$$;

-- ---------------------------------------------------------------------
-- 4. Happy hours and menu timings (settings.happyHours, settings.catHours)
-- ---------------------------------------------------------------------
-- "HH:MM" window; to < from means it runs past midnight.
create or replace function public._in_window(p_from text, p_to text, p_now text)
returns boolean language sql immutable as $$
  select case when coalesce(p_from, '') = '' or coalesce(p_to, '') = '' or p_from = p_to then true
              when p_from < p_to then p_now >= p_from and p_now < p_to
              else p_now >= p_from or p_now < p_to end;
$$;

create or replace function public._happy_pct(s jsonb, p_cat uuid)
returns numeric language sql stable as $$
  select least(90, coalesce(max((h->>'pct')::numeric), 0))
  from jsonb_array_elements(coalesce(s->'happyHours', '[]'::jsonb)) h, (select now() at time zone 'Asia/Kolkata' as t) n
  where coalesce((h->>'active')::boolean, true)
    and (jsonb_array_length(coalesce(h->'days', '[]'::jsonb)) = 0 or (h->'days') @> to_jsonb(extract(dow from n.t)::int))
    and public._in_window(h->>'from', h->>'to', to_char(n.t, 'HH24:MI'))
    and (jsonb_array_length(coalesce(h->'cats', '[]'::jsonb)) = 0 or (h->'cats') @> to_jsonb(coalesce(p_cat::text, '')));
$$;

create or replace function public._cat_open(s jsonb, p_cat uuid)
returns boolean language sql stable as $$
  select p_cat is null or s->'catHours'->(p_cat::text) is null
      or public._in_window(s->'catHours'->(p_cat::text)->>'from', s->'catHours'->(p_cat::text)->>'to', to_char(now() at time zone 'Asia/Kolkata', 'HH24:MI'));
$$;

-- Stock used by selling qty of an item: the item itself, its recipe, and (combos) each item inside.
create or replace function public._stock_for(p_store uuid, p_item uuid, p_qty numeric, p_sign int, p_ref text, p_depth int default 0)
returns void language plpgsql security definer set search_path = public as $$
declare it public.items; r jsonb;
begin
  select * into it from public.items where id = p_item and store_id = p_store;
  if it.id is null then return; end if;
  if it.track_stock then
    insert into public.stock_moves (store_id, item_id, qty, reason, ref)
    values (p_store, it.id, -p_sign * p_qty, case when p_sign > 0 then 'sale' else 'sale undone' end, p_ref);
  end if;
  for r in select * from jsonb_array_elements(coalesce(it.recipe, '[]'::jsonb)) loop
    continue when coalesce(r->>'ingredient_id', '') = '';
    insert into public.stock_moves (store_id, ingredient_id, qty, reason, ref)
    select p_store, g.id, -p_sign * p_qty * coalesce((r->>'qty')::numeric, 0), case when p_sign > 0 then 'used in ' || it.name else 'returned: ' || it.name end, p_ref
    from public.ingredients g where g.id = (r->>'ingredient_id')::uuid and g.store_id = p_store;
  end loop;
  if p_depth = 0 then
    for r in select * from jsonb_array_elements(coalesce(it.combo, '[]'::jsonb)) loop
      continue when coalesce(r->>'item_id', '') = '';
      perform public._stock_for(p_store, (r->>'item_id')::uuid, p_qty * greatest(0, coalesce((r->>'qty')::numeric, 1)), p_sign, p_ref, 1);
    end loop;
  end if;
end $$;
revoke all on function public._stock_for(uuid, uuid, numeric, int, text, int) from public, anon, authenticated;

create or replace function public._pay_sum(p jsonb, p_mode text)
returns numeric language sql immutable as $$
  select coalesce(sum((x->>'amount')::numeric), 0) from jsonb_array_elements(coalesce(p, '[]'::jsonb)) x where x->>'mode' = p_mode;
$$;

-- What a bill does when made (sign 1) or voided / deleted (sign -1): stock,
-- customer visits / points / credit / wallet, gift card balance, coupon uses.
create or replace function public._invoice_effects(inv public.invoices, sign int)
returns void language plpgsql security definer set search_path = public as $$
declare l jsonb; v_phone text; v_due numeric; v_wallet numeric; g jsonb;
begin
  if current_setting('zappshop.purging', true) = '1' then return; end if;
  for l in select * from jsonb_array_elements(coalesce(inv.lines, '[]'::jsonb)) loop
    continue when coalesce(l->>'item_id', '') = '';
    perform public._stock_for(inv.store_id, (l->>'item_id')::uuid, coalesce((l->>'qty')::numeric, 0), sign, 'Bill #' || inv.number);
  end loop;

  v_phone := public._norm_phone(inv.customer_phone);
  v_wallet := public._pay_sum(inv.payments, 'wallet');
  if length(v_phone) = 10 then
    v_due := public._due_of(inv.payments);
    insert into public.customers as c (store_id, phone, name, gstin, visits, spent, points, due, last_visit)
    values (inv.store_id, v_phone, left(coalesce(inv.customer_name, ''), 80), coalesce(inv.customer_gstin, ''),
            greatest(sign, 0), greatest(sign, 0) * inv.total, greatest(0, sign * (inv.points_earned - inv.points_redeemed)),
            greatest(0, sign * v_due), case when sign > 0 then inv.created_at end)
    on conflict (store_id, phone) do update set
      name = case when c.name = '' then excluded.name else c.name end,
      gstin = case when c.gstin = '' then excluded.gstin else c.gstin end,
      visits = greatest(0, c.visits + sign),
      spent = greatest(0, c.spent + sign * inv.total),
      points = greatest(0, c.points + sign * (inv.points_earned - inv.points_redeemed)),
      due = greatest(0, c.due + sign * v_due),
      wallet = greatest(0, c.wallet - sign * v_wallet),
      last_visit = case when sign > 0 then greatest(coalesce(c.last_visit, inv.created_at), inv.created_at) else c.last_visit end;
  end if;

  for g in select * from jsonb_array_elements(coalesce(inv.payments, '[]'::jsonb)) x where x->>'mode' = 'gift' loop
    update public.gift_cards set balance = greatest(0, balance - sign * coalesce((g->>'amount')::numeric, 0))
     where store_id = inv.store_id and upper(code) = upper(coalesce(g->>'ref', ''));
  end loop;

  if coalesce(inv.coupon_code, '') <> '' then
    update public.coupons set used = greatest(0, used + sign) where store_id = inv.store_id and upper(code) = upper(inv.coupon_code);
  end if;
end $$;
revoke all on function public._invoice_effects(public.invoices, int) from public, anon, authenticated;

-- Wallet and gift card payments must be covered when the bill is made.
create or replace function public._check_prepaid(p_store uuid, p_phone text, p_payments jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare v_w numeric := public._pay_sum(p_payments, 'wallet'); v_bal numeric; g jsonb; v_card public.gift_cards;
begin
  if v_w > 0 then
    if length(public._norm_phone(p_phone)) <> 10 then raise exception 'Add the customer''s mobile number to pay from their wallet.'; end if;
    select wallet into v_bal from public.customers where store_id = p_store and phone = public._norm_phone(p_phone) for update;
    if coalesce(v_bal, 0) + 0.005 < v_w then raise exception 'The wallet has only ₹%.', coalesce(v_bal, 0); end if;
  end if;
  for g in select * from jsonb_array_elements(coalesce(p_payments, '[]'::jsonb)) x where x->>'mode' = 'gift' loop
    select * into v_card from public.gift_cards where store_id = p_store and upper(code) = upper(coalesce(g->>'ref', '')) for update;
    if v_card.id is null or not v_card.active then raise exception 'Gift card % is not valid.', coalesce(g->>'ref', ''); end if;
    if v_card.expires_at is not null and v_card.expires_at < now() then raise exception 'Gift card % has expired.', v_card.code; end if;
    if v_card.balance + 0.005 < coalesce((g->>'amount')::numeric, 0) then raise exception 'Gift card % has only ₹%.', v_card.code, v_card.balance; end if;
  end loop;
end $$;
revoke all on function public._check_prepaid(uuid, text, jsonb) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 5. Bills: wallet / gift card payments and member discounts (replaces 015's version)
-- ---------------------------------------------------------------------
create or replace function public._invoice_before()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_store public.stores; v_due numeric; v_paid numeric; v_pts numeric; v_mode text;
begin
  if tg_op = 'DELETE' then
    if current_setting('zappshop.purging', true) = '1' then return old; end if;
    if public._gst_registered(old.store_id) or old.tax > 0 then
      raise exception 'GST bills can''t be deleted. Void the bill instead.';
    end if;
    return old;
  end if;

  select * into v_store from public.stores where id = new.store_id;

  if tg_op = 'INSERT' then
    new.created_by := coalesce(new.created_by, auth.uid());
    if coalesce(new.staff_name, '') = '' then new.staff_name := public.actor_name(new.store_id); end if;
    new.hidden := false;
    new.voided_at := null;
    new.void_reason := '';
    if jsonb_typeof(coalesce(new.payments, '[]'::jsonb)) <> 'array' or jsonb_array_length(coalesce(new.payments, '[]'::jsonb)) = 0 then
      v_mode := case when new.payment_mode in ('cash','upi','card','due','online','wallet','gift') then new.payment_mode else 'cash' end;
      new.payments := jsonb_build_array(jsonb_build_object('mode', v_mode, 'amount', new.total));
    end if;
    select coalesce(sum((p->>'amount')::numeric), 0) into v_paid from jsonb_array_elements(new.payments) p;
    if abs(v_paid - new.total) > 0.05 then raise exception 'Payments (%) don''t add up to the bill total (%).', v_paid, new.total; end if;
    v_due := public._due_of(new.payments);
    new.status := case when v_due > 0 then 'due' else 'paid' end;
    if v_due > 0 and length(public._norm_phone(new.customer_phone)) <> 10 then
      raise exception 'Add the customer''s mobile number to put a bill on credit (due).';
    end if;
    if coalesce((v_store.settings->'loyalty'->>'enabled')::boolean, false) then
      new.points_earned := floor(greatest(0, new.total - v_due) / 100 * coalesce((v_store.settings->'loyalty'->>'earnPer100')::numeric, 0));
    else
      new.points_earned := 0;
    end if;
    if coalesce(new.points_redeemed, 0) > 0 then
      select points into v_pts from public.customers where store_id = new.store_id and phone = public._norm_phone(new.customer_phone);
      if coalesce(v_pts, 0) < new.points_redeemed then raise exception 'The customer doesn''t have enough loyalty points.'; end if;
    end if;
    perform public._check_prepaid(new.store_id, new.customer_phone, new.payments);
    -- Members get their plan's discount even from staff who can't give discounts.
    if new.discount > 0 and auth.uid() is not null and not public.has_perm(new.store_id, 'discount')
       and not (coalesce(new.discount_reason, '') like 'Member%' and public._member_pct(new.store_id, new.customer_phone) > 0
                and new.discount <= round((select coalesce(sum((l->>'price')::numeric * (l->>'qty')::numeric), 0) from jsonb_array_elements(new.lines) l)
                                          * public._member_pct(new.store_id, new.customer_phone) / 100, 2)
                                    + coalesce(new.points_redeemed, 0) * coalesce((v_store.settings->'loyalty'->>'pointValue')::numeric, 0) + 0.05) then
      raise exception 'You are not allowed to give discounts.';
    end if;
    return new;
  end if;

  -- UPDATE: the bill itself never changes once made.
  if new.lines is distinct from old.lines or new.total <> old.total or new.subtotal <> old.subtotal or new.tax <> old.tax
     or new.discount <> old.discount or new.number <> old.number or new.created_at <> old.created_at or new.store_id <> old.store_id
     or new.customer_gstin is distinct from old.customer_gstin then
    raise exception 'Bills can''t be changed. Void it and make a new bill.';
  end if;
  if old.status = 'void' and new.status <> 'void' then raise exception 'A void bill can''t be brought back.'; end if;
  if new.status = 'void' and old.status <> 'void' then
    if not public.has_perm(new.store_id, 'void') then raise exception 'You are not allowed to void bills.'; end if;
    if btrim(coalesce(new.void_reason, '')) = '' then raise exception 'Give a reason to void the bill.'; end if;
    new.voided_at := now();
    return new;
  end if;
  if new.hidden and not old.hidden then
    if public._gst_registered(new.store_id) or old.tax > 0 then raise exception 'GST bills can''t be hidden. Void the bill instead.'; end if;
    if not public.has_perm(new.store_id, 'delete') then raise exception 'You are not allowed to hide bills.'; end if;
  end if;
  if new.payments is distinct from old.payments then
    -- Collecting money owed: the payments may change, the total may not.
    select coalesce(sum((p->>'amount')::numeric), 0) into v_paid from jsonb_array_elements(new.payments) p;
    if abs(v_paid - new.total) > 0.05 then raise exception 'Payments don''t add up to the bill total.'; end if;
    if public._due_of(new.payments) > public._due_of(old.payments) then raise exception 'You can only collect money owed, not add more.'; end if;
    if public._pay_sum(new.payments, 'wallet') <> public._pay_sum(old.payments, 'wallet') or public._pay_sum(new.payments, 'gift') <> public._pay_sum(old.payments, 'gift') then
      raise exception 'Collect money owed by cash, UPI or card.';
    end if;
    new.status := case when public._due_of(new.payments) > 0 then 'due' else 'paid' end;
    select case when count(*) filter (where (p->>'amount')::numeric > 0) > 1 then 'mixed' else max(p->>'mode') filter (where (p->>'amount')::numeric > 0) end
      into v_mode from jsonb_array_elements(new.payments) p;
    new.payment_mode := coalesce(v_mode, new.payment_mode);
  end if;
  return new;
end $$;
revoke all on function public._invoice_before() from public, anon, authenticated;
drop trigger if exists invoices_before on public.invoices;
create trigger invoices_before before insert or update or delete on public.invoices for each row execute function public._invoice_before();

-- ---------------------------------------------------------------------
-- 6. Customer orders: menu timings, happy-hour prices, combo contents (replaces 015's version)
-- ---------------------------------------------------------------------
create or replace function public.place_order_v3(
  p_store_id uuid, p_table text, p_name text, p_phone text, p_note text, p_lines jsonb,
  p_visit text default null, p_type text default 'dine_in', p_address text default '', p_source text default ''
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_store public.stores;
  v_lines jsonb := '[]'::jsonb;
  v_sub numeric := 0;
  v_line jsonb; v_add jsonb; v_grp jsonb; v_opt jsonb;
  v_item public.items;
  v_qty numeric; v_number int; v_id uuid;
  v_variant text; v_price numeric; v_name text; v_extra numeric; v_chosen jsonb; v_counts jsonb;
  v_t jsonb; v_tax numeric; v_incl boolean; v_member boolean; v_type text;
  v_need numeric;
begin
  select * into v_store from public.stores where id = p_store_id;
  if v_store is null or v_store.status <> 'active' or v_store.plan = 'free'
     or (v_store.plan_expires_at is not null and v_store.plan_expires_at + interval '2 days' < now()) then
    raise exception 'This store is not taking orders right now.';
  end if;
  v_member := auth.uid() is not null and public.is_member(p_store_id);
  v_type := coalesce(nullif(p_type, ''), 'dine_in');
  if v_type not in ('dine_in','takeaway','delivery') then raise exception 'Invalid order type'; end if;
  if not v_member then
    if v_type = 'takeaway' and not coalesce((v_store.settings->>'takeaway')::boolean, false) and p_table is null then
      null; -- counter orders without a table were always allowed
    end if;
    if v_type = 'delivery' and not coalesce((v_store.settings->>'delivery')::boolean, false) then
      raise exception 'This store doesn''t deliver right now.';
    end if;
  end if;
  if v_type = 'delivery' and btrim(coalesce(p_address, '')) = '' then raise exception 'Please add your delivery address.'; end if;
  if v_type = 'delivery' and length(public._norm_phone(p_phone)) <> 10 then raise exception 'Please add your mobile number for delivery.'; end if;

  if p_visit is not null
     and exists (select 1 from public.orders where store_id = p_store_id and visit_id = p_visit
                  and payment_status = 'paid' and (status = 'served' or bill_requested_at is not null))
     and not exists (select 1 from public.orders where store_id = p_store_id and visit_id = p_visit
                      and payment_status <> 'paid' and status <> 'cancelled') then
    raise exception 'This visit has ended. Please scan the QR code on your table to order again.';
  end if;
  if jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) = 0 or jsonb_array_length(p_lines) > 60 then
    raise exception 'Invalid order';
  end if;

  for v_line in select * from jsonb_array_elements(p_lines) loop
    select * into v_item from public.items where id = (v_line->>'item_id')::uuid and store_id = p_store_id and available;
    if v_item is null then raise exception 'An item in your cart is no longer available.'; end if;
    if lower(v_item.unit) in ('kg','g','l','ml','m') then
      v_qty := round(greatest(0.01, least(100, coalesce((v_line->>'qty')::numeric, 1))), 3);
    else
      v_qty := greatest(1, least(50, floor(coalesce((v_line->>'qty')::numeric, 1))));
    end if;

    v_variant := nullif(btrim(coalesce(v_line->>'variant', '')), '');
    if jsonb_array_length(coalesce(v_item.variants, '[]'::jsonb)) > 0 then
      if v_variant is null then raise exception 'Please choose a size for %.', v_item.name; end if;
      v_price := null;
      select (v->>'price')::numeric into v_price from jsonb_array_elements(v_item.variants) v where v->>'name' = v_variant limit 1;
      if v_price is null then raise exception '% (%) is no longer available.', v_item.name, v_variant; end if;
      v_name := v_item.name || ' (' || v_variant || ')';
    else
      v_variant := null;
      v_price := v_item.price;
      v_name := v_item.name;
    end if;
    -- Menu timings (e.g. breakfast only till 11) and happy-hour prices.
    if not v_member and not public._cat_open(v_store.settings, v_item.category_id) then
      raise exception '% is not being served right now.', v_item.name;
    end if;
    v_price := round(v_price * (1 - public._happy_pct(v_store.settings, v_item.category_id) / 100), 2);

    -- Add-ons: prices come from the menu, and each group's min / max is checked.
    v_extra := 0; v_chosen := '[]'::jsonb; v_counts := '{}'::jsonb;
    for v_add in select * from jsonb_array_elements(coalesce(v_line->'addons', '[]'::jsonb)) loop
      select g into v_grp from jsonb_array_elements(coalesce(v_item.addons, '[]'::jsonb)) g where g->>'name' = v_add->>'group' limit 1;
      if v_grp is null then raise exception 'An option for % is no longer available.', v_item.name; end if;
      select o into v_opt from jsonb_array_elements(coalesce(v_grp->'options', '[]'::jsonb)) o where o->>'name' = v_add->>'name' limit 1;
      if v_opt is null then raise exception '% is no longer available for %.', v_add->>'name', v_item.name; end if;
      v_counts := jsonb_set(v_counts, array[v_grp->>'name'], to_jsonb(coalesce((v_counts->>(v_grp->>'name'))::int, 0) + 1));
      v_extra := v_extra + coalesce((v_opt->>'price')::numeric, 0);
      v_chosen := v_chosen || jsonb_build_array(jsonb_build_object('group', v_grp->>'name', 'name', v_opt->>'name', 'price', coalesce((v_opt->>'price')::numeric, 0)));
    end loop;
    for v_grp in select * from jsonb_array_elements(coalesce(v_item.addons, '[]'::jsonb)) loop
      if coalesce((v_counts->>(v_grp->>'name'))::int, 0) < coalesce((v_grp->>'min')::int, 0) then
        raise exception 'Please choose % for %.', v_grp->>'name', v_item.name;
      end if;
      if coalesce((v_grp->>'max')::int, 0) > 0 and coalesce((v_counts->>(v_grp->>'name'))::int, 0) > (v_grp->>'max')::int then
        raise exception 'Too many choices in % for %.', v_grp->>'name', v_item.name;
      end if;
    end loop;

    if v_item.track_stock then
      select coalesce(sum((l->>'qty')::numeric), 0) + v_qty into v_need from jsonb_array_elements(v_lines) l where l->>'item_id' = v_item.id::text;
      if v_item.stock < v_need then raise exception 'Only % left of %.', greatest(0, v_item.stock), v_item.name; end if;
    end if;

    v_price := v_price + v_extra;
    v_lines := v_lines || jsonb_build_array(
      jsonb_build_object('item_id', v_item.id, 'name', v_name, 'price', v_price, 'qty', v_qty,
                         'tax_rate', coalesce(v_item.tax_rate, v_store.tax_rate))
      || case when v_variant is null then '{}'::jsonb else jsonb_build_object('variant', v_variant) end
      || case when jsonb_array_length(v_chosen) = 0 then '{}'::jsonb else jsonb_build_object('addons', v_chosen) end
      || case when jsonb_array_length(coalesce(v_item.combo, '[]'::jsonb)) = 0 then '{}'::jsonb
              else jsonb_build_object('combo', (select jsonb_agg(jsonb_build_object('name', c->>'name', 'qty', coalesce((c->>'qty')::numeric, 1))) from jsonb_array_elements(v_item.combo) c)) end
      || case when v_item.hsn = '' then '{}'::jsonb else jsonb_build_object('hsn', v_item.hsn) end
      || case when v_item.unit in ('', 'pcs') then '{}'::jsonb else jsonb_build_object('unit', v_item.unit) end
      || case when v_item.station = '' then '{}'::jsonb else jsonb_build_object('station', v_item.station) end
      || case when btrim(coalesce(v_line->>'note', '')) = '' then '{}'::jsonb else jsonb_build_object('note', left(btrim(v_line->>'note'), 100)) end
    );
    v_sub := v_sub + v_price * v_qty;
  end loop;

  v_incl := coalesce((v_store.settings->>'taxInclusive')::boolean, false);
  v_t := public._tax_of(v_lines, v_store.tax_rate, v_incl);
  v_tax := (v_t->>'tax')::numeric;

  perform pg_advisory_xact_lock(hashtext(p_store_id::text));
  select coalesce(max(number), 100) + 1 into v_number from public.orders where store_id = p_store_id;
  insert into public.orders (store_id, number, table_label, customer_name, customer_phone, note, lines, subtotal, tax, total, visit_id,
                             order_type, address, source, staff_name)
  values (p_store_id, v_number, left(p_table, 20), left(coalesce(p_name, ''), 80), left(coalesce(p_phone, ''), 20), left(coalesce(p_note, ''), 300),
          v_lines, round(v_sub, 2), v_tax, round(case when v_incl then v_sub else v_sub + v_tax end, 2), left(p_visit, 64),
          v_type, left(coalesce(p_address, ''), 300),
          case when v_member then left(coalesce(p_source, ''), 30) else '' end,
          case when v_member then public.actor_name(p_store_id) else '' end)
  returning id into v_id;
  return jsonb_build_object('id', v_id, 'number', v_number);
end $$;
grant execute on function public.place_order_v3(uuid, text, text, text, text, jsonb, text, text, text, text) to anon, authenticated;

-- ---------------------------------------------------------------------
-- 7. Daily sales summary on WhatsApp (sent by the server's daily job)
-- ---------------------------------------------------------------------
-- Signed with the private payment secret over "server|all" (see src/lib/shop-server.ts).
create or replace function public.daily_summaries_server(p_day date, p_tag text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare v_secret text; v_from timestamptz; v_to timestamptz; v_out jsonb;
begin
  select value into v_secret from private.app_config where key = 'payment_secret';
  if v_secret is null or p_tag is null or p_tag <> encode(extensions.hmac('server|all', v_secret, 'sha256'), 'hex') then
    perform pg_sleep(1); raise exception 'Not allowed';
  end if;
  v_from := (p_day::timestamp at time zone 'Asia/Kolkata');
  v_to := v_from + interval '1 day';
  select coalesce(jsonb_agg(x), '[]'::jsonb) into v_out from (
    select s.id as store_id, s.name, s.settings->'dailySummary' as cfg,
           k.wa_phone_id, k.wa_token, coalesce(nullif(k.wa_lang, ''), 'en') as wa_lang, k.summary_phone,
           (select count(*) from public.invoices i where i.store_id = s.id and i.created_at >= v_from and i.created_at < v_to and i.status <> 'void' and not i.hidden) as bills,
           (select coalesce(sum(i.total), 0) from public.invoices i where i.store_id = s.id and i.created_at >= v_from and i.created_at < v_to and i.status <> 'void' and not i.hidden) as sales,
           (select coalesce(jsonb_object_agg(m, amt), '{}'::jsonb) from (
              select p->>'mode' as m, sum((p->>'amount')::numeric) as amt
              from public.invoices i, jsonb_array_elements(i.payments) p
              where i.store_id = s.id and i.created_at >= v_from and i.created_at < v_to and i.status <> 'void' and not i.hidden
              group by 1) q) as modes,
           (select coalesce(sum(e.amount), 0) from public.expenses e where e.store_id = s.id and e.day = p_day) as expenses,
           (select count(*) from public.orders o where o.store_id = s.id and o.created_at >= v_from and o.created_at < v_to and o.status = 'cancelled') as cancelled
    from public.stores s join public.store_secrets k on k.store_id = s.id
    where s.status = 'active' and coalesce((s.settings->'dailySummary'->>'on')::boolean, false)
      and coalesce(k.wa_phone_id, '') <> '' and coalesce(k.wa_token, '') <> '' and coalesce(k.summary_phone, '') <> ''
  ) x;
  return v_out;
end $$;
grant execute on function public.daily_summaries_server(date, text) to anon, authenticated;

notify pgrst, 'reload schema';
