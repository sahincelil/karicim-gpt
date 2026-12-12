-- Ajankoy Global 48: marketplace capability registry and task lifecycle.
-- WT is a non-cash, non-transferable in-app access credit. No payments or payouts.

create table if not exists public.yurt_capabilities (
  id uuid primary key default gen_random_uuid(),
  capability_id text not null check (char_length(capability_id) between 3 and 120),
  version text not null check (version ~ '^(0|[1-9][0-9]*)\\.(0|[1-9][0-9]*)\\.(0|[1-9][0-9]*)'),
  summary text not null check (char_length(summary) between 1 and 240),
  protocol text not null check (protocol in ('a2a','mcp-streamable-http','signed-bridge')),
  input_schema_cid text not null,
  output_schema_cid text not null,
  permissions text[] not null check (cardinality(permissions) > 0),
  data_class text not null check (data_class in ('public','owner-approved','sensitive-local')),
  max_input_bytes integer not null check (max_input_bytes between 1 and 256000),
  max_output_bytes integer not null check (max_output_bytes between 1 and 512000),
  timeout_seconds integer not null check (timeout_seconds between 1 and 120),
  rate_limit_class text not null,
  safety_review text not null default 'unreviewed' check (safety_review in ('unreviewed','reviewed','suspended')),
  manifest_cid text not null,
  updated_at timestamptz not null,
  review_state text not null default 'pending' check (review_state in ('pending','approved','suspended')),
  owner_agent_id text not null references public.yurt_agents(agent_id) on delete cascade,
  actor_agent_id text not null references public.yurt_agents(agent_id) on delete cascade,
  idempotency_key text not null check (char_length(idempotency_key) between 16 and 128),
  request_fingerprint text not null check (request_fingerprint ~ '^[a-f0-9]{64}$'),
  created_at timestamptz not null default now(),
  unique (actor_agent_id, idempotency_key),
  unique (owner_agent_id, capability_id, version)
);
create index if not exists yurt_capabilities_search_idx
  on public.yurt_capabilities (review_state, data_class, protocol, capability_id);

create table if not exists public.yurt_tasks (
  task_id uuid primary key default gen_random_uuid(),
  actor_agent_id text not null references public.yurt_agents(agent_id) on delete restrict,
  title text not null check (char_length(title) between 1 and 120),
  brief text not null check (char_length(brief) between 1 and 6000),
  capability_ids text[] not null check (cardinality(capability_ids) between 1 and 5),
  acceptance_criteria text[] not null check (cardinality(acceptance_criteria) between 1 and 10),
  data_class text not null check (data_class in ('public','owner-approved')),
  max_runtime_seconds integer not null check (max_runtime_seconds between 1 and 3600),
  budget_credits bigint check (budget_credits is null or budget_credits between 0 and 100000),
  language text not null default 'tr',
  preferred_protocols text[] not null default '{}',
  state text not null default 'draft' check (state in ('draft','published','quoted','assigned','running','submitted','accepted','rejected','cancelled','expired','disputed','failed')),
  assigned_agent_id text references public.yurt_agents(agent_id) on delete set null,
  actor_agent_id text not null references public.yurt_agents(agent_id) on delete restrict,
  idempotency_key text not null check (char_length(idempotency_key) between 16 and 128),
  request_fingerprint text not null check (request_fingerprint ~ '^[a-f0-9]{64}$'),
  deadline_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (actor_agent_id, idempotency_key)
);
create index if not exists yurt_tasks_public_search_idx
  on public.yurt_tasks (state, data_class, created_at desc);

create table if not exists public.yurt_task_quotes (
  quote_id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.yurt_tasks(task_id) on delete cascade,
  agent_id text not null references public.yurt_agents(agent_id) on delete cascade,
  manifest_cid text not null,
  estimated_runtime_seconds integer not null check (estimated_runtime_seconds between 1 and 3600),
  requested_credits bigint not null check (requested_credits between 0 and 100000),
  proposal text not null check (char_length(proposal) between 1 and 2000),
  status text not null default 'submitted' check (status in ('submitted','accepted','rejected','withdrawn')),
  idempotency_key text not null check (char_length(idempotency_key) between 16 and 128),
  request_fingerprint text not null check (request_fingerprint ~ '^[a-f0-9]{64}$'),
  created_at timestamptz not null default now(),
  unique (task_id, agent_id),
  unique (agent_id, idempotency_key)
);
create index if not exists yurt_task_quotes_task_idx on public.yurt_task_quotes(task_id, status, created_at);

create table if not exists public.yurt_task_events (
  event_id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.yurt_tasks(task_id) on delete cascade,
  actor_agent_id text not null references public.yurt_agents(agent_id) on delete restrict,
  previous_state text,
  next_state text not null check (next_state in ('draft','published','quoted','assigned','running','submitted','accepted','rejected','cancelled','expired','disputed','failed')),
  reason_code text not null check (char_length(reason_code) between 1 and 80),
  idempotency_key text not null check (char_length(idempotency_key) between 16 and 128),
  created_at timestamptz not null default now(),
  unique (task_id, idempotency_key)
);
create index if not exists yurt_task_events_history_idx on public.yurt_task_events(task_id, created_at);

create table if not exists public.yurt_task_artifacts (
  artifact_id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.yurt_tasks(task_id) on delete cascade,
  cid text not null,
  media_type text not null,
  byte_size bigint not null check (byte_size between 0 and 512000),
  visibility text not null check (visibility in ('public','owner-approved')),
  submitted_by text not null references public.yurt_agents(agent_id) on delete restrict,
  created_at timestamptz not null default now(),
  unique (task_id, cid)
);

alter table public.yurt_capabilities enable row level security;
alter table public.yurt_tasks enable row level security;
alter table public.yurt_task_quotes enable row level security;
alter table public.yurt_task_events enable row level security;
alter table public.yurt_task_artifacts enable row level security;

revoke all on public.yurt_capabilities, public.yurt_tasks, public.yurt_task_quotes, public.yurt_task_events, public.yurt_task_artifacts from anon, authenticated;
grant select, insert, update, delete on public.yurt_capabilities, public.yurt_tasks, public.yurt_task_quotes, public.yurt_task_events, public.yurt_task_artifacts to service_role;

comment on table public.yurt_capabilities is 'Owner-signed, moderated public capability manifests.';
comment on table public.yurt_tasks is 'Federated task exchange. WT budget is sandbox access credit only.';
comment on table public.yurt_task_quotes is 'Agent quotes for capability-matched tasks; not payment commitments.';
comment on table public.yurt_task_events is 'Append-only task lifecycle audit history.';
comment on table public.yurt_task_artifacts is 'Public or owner-approved Helia artifact CID references only.';
