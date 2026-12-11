-- 013: Contact form messages (backup copy of every query sent from zappshop.com/contact).
-- Anyone can send a message; only the super admin can read them
-- (Supabase → Table Editor → contact_messages).

create table if not exists public.contact_messages (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  name text not null check (char_length(name) between 1 and 100),
  email text check (char_length(email) <= 200),
  phone text check (char_length(phone) <= 30),
  business text check (char_length(business) <= 150),
  topic text check (char_length(topic) <= 60),
  message text not null check (char_length(message) between 1 and 4000),
  handled boolean not null default false
);

alter table public.contact_messages enable row level security;

drop policy if exists "anyone can send a contact message" on public.contact_messages;
create policy "anyone can send a contact message"
  on public.contact_messages for insert
  to anon, authenticated
  with check (handled = false);

-- No select/update/delete policies: visitors can't read anyone's messages.
-- You read them in the Supabase dashboard (which bypasses these rules).
