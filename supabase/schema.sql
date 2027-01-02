-- Apply this in the adult account owner's Supabase SQL Editor.
create table if not exists public.workspaces (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  created_at timestamptz not null default now()
);

create index if not exists workspaces_owner_created_idx
  on public.workspaces (owner_id, created_at);

create table if not exists public.workspace_messages (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null check (role in ('user', 'assistant')),
  content text not null check (char_length(content) between 1 and 24000),
  created_at timestamptz not null default now()
);

create index if not exists workspace_messages_workspace_created_idx
  on public.workspace_messages (workspace_id, created_at);

create table if not exists public.billing_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  stripe_customer_id text not null,
  stripe_subscription_id text not null unique,
  status text not null,
  price_id text not null,
  plan_key text not null check (plan_key in ('monthly', 'yearly', 'unknown')),
  current_period_end timestamptz,
  cancel_at_period_end boolean not null default false,
  updated_at timestamptz not null default now()
);

create index if not exists billing_subscriptions_user_updated_idx
  on public.billing_subscriptions (user_id, updated_at desc);

alter table public.workspaces enable row level security;
alter table public.workspace_messages enable row level security;
alter table public.billing_subscriptions enable row level security;

drop policy if exists "workspace owners can read their workspaces" on public.workspaces;
create policy "workspace owners can read their workspaces"
  on public.workspaces for select to authenticated
  using (owner_id = auth.uid());

drop policy if exists "users can read messages in their workspaces" on public.workspace_messages;
create policy "users can read messages in their workspaces"
  on public.workspace_messages for select to authenticated
  using (
    user_id = auth.uid()
    and exists (
      select 1 from public.workspaces
      where workspaces.id = workspace_messages.workspace_id
        and workspaces.owner_id = auth.uid()
    )
  );

drop policy if exists "users can read their subscription status" on public.billing_subscriptions;
create policy "users can read their subscription status"
  on public.billing_subscriptions for select to authenticated
  using (user_id = auth.uid());

revoke all on public.workspaces from anon;
revoke all on public.workspace_messages from anon;
revoke all on public.billing_subscriptions from anon;
revoke all on public.workspaces from authenticated;
revoke all on public.workspace_messages from authenticated;
revoke all on public.billing_subscriptions from authenticated;
grant select on public.workspaces to authenticated;
grant select on public.workspace_messages to authenticated;
grant select on public.billing_subscriptions to authenticated;

-- The server calls this function to enforce the free workspace limit atomically.
create or replace function public.create_workspace_for_user(p_user_id uuid, p_name text)
returns table (id uuid, name text, created_at timestamptz)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(p_user_id::text, 0));
  if not exists (
    select 1 from public.billing_subscriptions
    where user_id = p_user_id and status in ('active', 'trialing') and plan_key in ('monthly', 'yearly')
  ) and exists (
    select 1 from public.workspaces where owner_id = p_user_id
  ) then
    return;
  end if;

  return query
    insert into public.workspaces as w (owner_id, name)
    values (p_user_id, p_name)
    returning w.id, w.name, w.created_at;
end;
$$;

revoke all on function public.create_workspace_for_user(uuid, text) from public, anon, authenticated;
grant execute on function public.create_workspace_for_user(uuid, text) to service_role;
