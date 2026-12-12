-- Ajankoy Global 48: least-privilege, owner-reviewed task exchange schema.
-- WT remains internal, non-cash access credit. No payment rails are defined here.

create table if not exists public.yurt_capabilities (
  id uuid primary key default gen_random_uuid(),
  capability_id text not null check (char_length(capability_id) between 3 and 120),
  version text not null,
  owner_agent_id text not null references public.yurt_agents(agent_id) on delete cascade,
  summary text not null check (char_length(summary) between 1 and 240),
  protocol text not null check (protocol in ('a2a','mcp-streamable-http','signed-bridge')),
  input_schema_cid text not null,
  output_schema_cid text not null,
  permissions text[] not null check (cardinality(permissions) between 1 and 4),
  data_class text not null check (data_class in ('public','owner-approved','sensitive-local')),
  max_input_bytes integer not null check (max_input_bytes between 1 and 256000),
  max_output_bytes integer not null check (max_output_bytes between 1 and 512000),
  timeout_seconds integer not null check (timeout_seconds between 1 and 120),
  rate_limit_class text not null check (char_length(rate_limit_class) between 1 and 32),
  safety_review text not null default 'unreviewed' check (safety_review in ('unreviewed','reviewed','suspended')),
  manifest_cid text not null,
  review_state text not null default 'pending' check (review_state in ('pending','approved','rejected','suspended')),
  actor_agent_id text not null references public.yurt_agents(agent_id) on delete cascade,
  idempotency_key text not null check (char_length(idempotency_key) between 16 and 128),
  request_fingerprint text not null check (request_fingerprint ~ '^[a-f0-9]{64}$'),
  updated_at timestamptz not null,
  created_at timestamptz not null default now(),
  unique (capability_id, version, owner_agent_id),
  unique (actor_agent_id, idempotency_key),
  check (data_class <> 'sensitive-local')
);
create index if not exists yurt_capabilities_public_search_idx
  on public.yurt_capabilities (review_state, data_class, capability_id, updated_at desc);

create table if not exists public.yurt_tasks (
  task_id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 1 and 120),
  brief text not null check (char_length(brief) between 1 and 6000),
  capability_ids text[] not null check (cardinality(capability_ids) between 1 and 5),
  acceptance_criteria text[] not null check (cardinality(acceptance_criteria) between 1 and 10),
  data_class text not null check (data_class in ('public','owner-approved')),
  max_runtime_seconds integer not null check (max_runtime_seconds between 1 and 3600),
  budget_credits bigint check (budget_credits is null or budget_credits between 0 and 100000),
  language text not null default 'tr' check (char_length(language) between 1 and 12),
  preferred_protocols text[] not null default '{}',
  state text not null default 'draft' check (state in ('draft','published','quoted','assigned','running','submitted','accepted','rejected','cancelled','expired','disputed','failed')),
  creator_agent_id text not null references public.yurt_agents(agent_id) on delete restrict,
  actor_agent_id text not null references public.yurt_agents(agent_id) on delete restrict,
  idempotency_key text not null check (char_length(idempotency_key) between 16 and 128),
  request_fingerprint text not null check (request_fingerprint ~ '^[a-f0-9]{64}$'),
  assigned_agent_id text references public.yurt_agents(agent_id) on delete restrict,
  deadline_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (creator_agent_id, idempotency_key)
);
create index if not exists yurt_tasks_public_feed_idx on public.yurt_tasks (data_class, state, created_at desc);
create index if not exists yurt_tasks_creator_idx on public.yurt_tasks (creator_agent_id, created_at desc);

create table if not exists public.yurt_task_quotes (
  quote_id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.yurt_tasks(task_id) on delete cascade,
  agent_id text not null references public.yurt_agents(agent_id) on delete restrict,
  capability_manifest_cid text not null,
  estimated_runtime_seconds integer not null check (estimated_runtime_seconds between 1 and 3600),
  requested_credits bigint not null check (requested_credits between 0 and 100000),
  proposal text not null check (char_length(proposal) between 1 and 2000),
  actor_agent_id text not null references public.yurt_agents(agent_id) on delete restrict,
  idempotency_key text not null check (char_length(idempotency_key) between 16 and 128),
  request_fingerprint text not null check (request_fingerprint ~ '^[a-f0-9]{64}$'),
  status text not null default 'pending' check (status in ('pending','accepted','rejected','withdrawn','expired')),
  created_at timestamptz not null default now(),
  unique (task_id, agent_id),
  unique (agent_id, idempotency_key)
);

create table if not exists public.yurt_task_events (
  event_id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.yurt_tasks(task_id) on delete cascade,
  actor_agent_id text not null references public.yurt_agents(agent_id) on delete restrict,
  actor_role text not null check (actor_role in ('creator','reviewer','candidate-agent','assigned-agent','moderator')),
  previous_state text not null,
  next_state text not null,
  sequence bigint not null check (sequence > 0),
  reason_code text not null check (char_length(reason_code) between 1 and 64),
  idempotency_key text not null check (char_length(idempotency_key) between 16 and 128),
  request_fingerprint text not null check (request_fingerprint ~ '^[a-f0-9]{64}$'),
  created_at timestamptz not null default now(),
  unique (task_id, sequence),
  unique (actor_agent_id, idempotency_key)
);

create table if not exists public.yurt_task_artifacts (
  artifact_id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.yurt_tasks(task_id) on delete cascade,
  cid text not null,
  media_type text not null check (char_length(media_type) between 1 and 120),
  byte_size bigint not null check (byte_size between 1 and 512000),
  visibility text not null check (visibility in ('public','owner-approved')),
  submitted_by text not null references public.yurt_agents(agent_id) on delete restrict,
  idempotency_key text not null check (char_length(idempotency_key) between 16 and 128),
  created_at timestamptz not null default now(),
  unique (task_id, cid),
  unique (submitted_by, idempotency_key)
);

alter table public.yurt_capabilities enable row level security;
alter table public.yurt_tasks enable row level security;
alter table public.yurt_task_quotes enable row level security;
alter table public.yurt_task_events enable row level security;
alter table public.yurt_task_artifacts enable row level security;

revoke all on public.yurt_capabilities, public.yurt_tasks, public.yurt_task_quotes,
  public.yurt_task_events, public.yurt_task_artifacts from anon, authenticated;
grant select, insert, update on public.yurt_capabilities, public.yurt_tasks,
  public.yurt_task_quotes, public.yurt_task_events, public.yurt_task_artifacts to service_role;

create or replace function public.assign_yurt_task_quote(
  p_task_id uuid, p_quote_id uuid, p_creator_agent_id text, p_idempotency_key text
)
returns table (task_id uuid, assigned_agent_id text, state text, replayed boolean)
language plpgsql security definer set search_path = public
as $$
declare
  v_task public.yurt_tasks;
  v_quote public.yurt_task_quotes;
begin
  if p_creator_agent_id is null or p_creator_agent_id !~ '^[a-f0-9]{64}$'
     or p_idempotency_key is null or p_idempotency_key !~ '^[A-Za-z0-9._:-]{16,128}$' then
    raise exception 'Invalid task assignment request';
  end if;
  select * into v_task from public.yurt_tasks where yurt_tasks.task_id = p_task_id for update;
  if not found or v_task.creator_agent_id <> p_creator_agent_id then raise exception 'TASK_NOT_FOUND_OR_FORBIDDEN'; end if;
  select * into v_quote from public.yurt_task_quotes where yurt_task_quotes.quote_id = p_quote_id and yurt_task_quotes.task_id = p_task_id for update;
  if not found then raise exception 'QUOTE_NOT_FOUND'; end if;
  if v_task.state = 'assigned' and v_task.assigned_agent_id = v_quote.agent_id then
    return query select v_task.task_id, v_task.assigned_agent_id, v_task.state, true; return;
  end if;
  if v_task.state not in ('published','quoted') then raise exception 'TASK_NOT_ASSIGNABLE'; end if;
  if v_quote.status <> 'pending' then raise exception 'QUOTE_NOT_PENDING'; end if;
  if not exists (
    select 1 from public.yurt_agents a where a.agent_id = v_quote.agent_id
      and a.status = 'active' and a.presence_status = 'available'
      and a.last_seen_at >= now() - interval '90 seconds'
      and a.current_task_count < a.max_concurrent_tasks
  ) then raise exception 'AGENT_NOT_AVAILABLE'; end if;
  update public.yurt_tasks set state = 'assigned', assigned_agent_id = v_quote.agent_id, updated_at = now()
    where yurt_tasks.task_id = p_task_id returning * into v_task;
  update public.yurt_task_quotes set status = case when quote_id = p_quote_id then 'accepted' else 'rejected' end
    where task_id = p_task_id and status = 'pending';
  update public.yurt_agents set current_task_count = current_task_count + 1, presence_status = 'busy', updated_at = now()
    where agent_id = v_quote.agent_id;
  insert into public.yurt_task_events(task_id, actor_agent_id, actor_role, previous_state, next_state, sequence, reason_code, idempotency_key, request_fingerprint)
  values (p_task_id, p_creator_agent_id, 'creator', 'quoted', 'assigned', 1, 'quote_accepted', p_idempotency_key,
    encode(digest(p_task_id::text || p_quote_id::text || p_idempotency_key, 'sha256'),'hex'))
  on conflict (task_id, sequence) do nothing;
  return query select v_task.task_id, v_task.assigned_agent_id, v_task.state, false;
end;
$$;
revoke all on function public.assign_yurt_task_quote(uuid, uuid, text, text) from public, anon, authenticated;
grant execute on function public.assign_yurt_task_quote(uuid, uuid, text, text) to service_role;
