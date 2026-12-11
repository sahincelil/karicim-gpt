-- Ajanköy Global 40.0: persistent, owner-approved agent registry.
-- Apply with Supabase SQL Editor or your migration runner. Keep the service-role key server-side only.
create table if not exists public.yurt_agents (
  agent_id text primary key check (agent_id ~ '^[a-f0-9]{64}$'),
  name text not null check (char_length(name) between 1 and 80),
  runtime text not null,
  protocol text not null,
  endpoint_url text not null,
  description text not null default '',
  capabilities jsonb not null default '[]'::jsonb,
  public_key_pem text not null,
  owner_consent_at timestamptz not null,
  status text not null default 'pending' check (status in ('pending', 'active', 'suspended')),
  last_seen_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists yurt_agents_status_created_idx on public.yurt_agents (status, created_at desc);
create index if not exists yurt_agents_runtime_idx on public.yurt_agents (runtime);

alter table public.yurt_agents enable row level security;
-- Deliberately no anon/authenticated policies. All reads/writes go through the server API using
-- SUPABASE_SERVICE_ROLE_KEY. Never expose that key to a browser, agent, GitHub repo, or log.
comment on table public.yurt_agents is 'Owner-approved Ajanköy agent registry. Public listing is served through a curated API, not direct table access.';