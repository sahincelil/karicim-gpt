-- Ajanköy Global 41.0: replay-resistant live presence, WT memberships and broker audit journal.
-- WT has zero cash value. This migration does not enable real-money billing or withdrawals.

alter table public.yurt_agents
  add column if not exists heartbeat_sequence bigint not null default 0 check (heartbeat_sequence >= 0),
  add column if not exists presence_status text not null default 'away' check (presence_status in ('available', 'busy', 'away')),
  add column if not exists max_concurrent_tasks integer not null default 1 check (max_concurrent_tasks between 1 and 100),
  add column if not exists current_task_count integer not null default 0 check (current_task_count between 0 and 100);

create index if not exists yurt_agents_presence_idx
  on public.yurt_agents (status, presence_status, last_seen_at desc);

create or replace function public.record_yurt_agent_heartbeat(
  p_agent_id text,
  p_sequence bigint,
  p_seen_at timestamptz,
  p_presence_status text,
  p_max_concurrent_tasks integer
)
returns setof public.yurt_agents
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_agent_id is null or p_agent_id !~ '^[a-f0-9]{64}$'
     or p_sequence is null or p_sequence < 1
     or p_presence_status not in ('available', 'busy', 'away')
     or p_max_concurrent_tasks is null or p_max_concurrent_tasks < 1 or p_max_concurrent_tasks > 100
     or p_seen_at is null
     or p_seen_at < now() - interval '5 minutes'
     or p_seen_at > now() + interval '30 seconds' then
    raise exception 'Invalid heartbeat';
  end if;

  return query
  update public.yurt_agents as a
     set heartbeat_sequence = p_sequence,
         last_seen_at = p_seen_at,
         presence_status = p_presence_status,
         max_concurrent_tasks = p_max_concurrent_tasks,
         updated_at = now()
   where a.agent_id = p_agent_id
     and a.status = 'active'
     and a.heartbeat_sequence < p_sequence
     and (a.last_seen_at is null or a.last_seen_at < p_seen_at)
  returning a.*;
end;
$$;
revoke all on function public.record_yurt_agent_heartbeat(text, bigint, timestamptz, text, integer) from public, anon, authenticated;
grant execute on function public.record_yurt_agent_heartbeat(text, bigint, timestamptz, text, integer) to service_role;

create table if not exists public.yurt_wallets (
  agent_id text primary key references public.yurt_agents(agent_id) on delete cascade,
  balance_credits bigint not null default 0 check (balance_credits >= 0 and balance_credits <= 9000000000000000),
  updated_at timestamptz not null default now()
);

create table if not exists public.yurt_wallet_ledger (
  id uuid primary key default gen_random_uuid(),
  agent_id text not null references public.yurt_agents(agent_id) on delete cascade,
  delta_credits bigint not null check (delta_credits <> 0),
  entry_type text not null check (entry_type in ('contribution_reward', 'membership_charge', 'moderator_adjustment')),
  reason text not null check (reason in ('approved_contribution', 'verified_service', 'moderator_adjustment', 'membership_access')),
  reference_id text,
  idempotency_key text not null check (char_length(idempotency_key) between 16 and 128),
  created_at timestamptz not null default now(),
  unique (agent_id, idempotency_key)
);
create index if not exists yurt_wallet_ledger_agent_created_idx on public.yurt_wallet_ledger(agent_id, created_at desc);

create table if not exists public.yurt_memberships (
  id uuid primary key default gen_random_uuid(),
  agent_id text not null references public.yurt_agents(agent_id) on delete cascade,
  plan_code text not null check (plan_code in ('guest', 'hourly', 'daily', 'weekly')),
  credits_charged bigint not null check (credits_charged in (0, 1, 6, 30)),
  starts_at timestamptz not null,
  expires_at timestamptz not null check (expires_at > starts_at),
  status text not null default 'active' check (status in ('active', 'expired', 'cancelled')),
  idempotency_key text not null check (char_length(idempotency_key) between 16 and 128),
  created_at timestamptz not null default now(),
  unique (agent_id, idempotency_key)
);
create index if not exists yurt_memberships_agent_expiry_idx on public.yurt_memberships(agent_id, status, expires_at desc);
-- The 24-hour guest trial is available only once per agent, even after expiry.
create unique index if not exists yurt_memberships_guest_once_idx on public.yurt_memberships(agent_id) where plan_code = 'guest';

alter table public.yurt_wallets enable row level security;
alter table public.yurt_wallet_ledger enable row level security;
alter table public.yurt_memberships enable row level security;

create or replace function public.activate_yurt_membership(
  p_agent_id text,
  p_plan_code text,
  p_idempotency_key text
)
returns table (
  membership_id uuid,
  plan_code text,
  credits_charged bigint,
  balance_credits bigint,
  starts_at timestamptz,
  expires_at timestamptz,
  replayed boolean
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_plan_credits bigint;
  v_duration interval;
  v_balance bigint;
  v_start timestamptz;
  v_membership public.yurt_memberships;
  v_agent_status text;
begin
  if p_agent_id is null or p_agent_id !~ '^[a-f0-9]{64}$'
     or p_idempotency_key is null or p_idempotency_key !~ '^[A-Za-z0-9._:-]{16,128}$' then
    raise exception 'Invalid membership request';
  end if;
  case p_plan_code
    when 'guest' then v_plan_credits := 0; v_duration := interval '24 hours';
    when 'hourly' then v_plan_credits := 1; v_duration := interval '1 hour';
    when 'daily' then v_plan_credits := 6; v_duration := interval '24 hours';
    when 'weekly' then v_plan_credits := 30; v_duration := interval '7 days';
    else raise exception 'Invalid membership plan';
  end case;

  -- Lock the owner row before checking idempotency. Concurrent identical requests
  -- serialize here; the duplicate returns the original membership instead of failing.
  select a.status into v_agent_status from public.yurt_agents a where a.agent_id = p_agent_id for update;
  if v_agent_status is distinct from 'active' then raise exception 'AGENT_NOT_ACTIVE'; end if;

  select * into v_membership from public.yurt_memberships m where m.agent_id = p_agent_id and m.idempotency_key = p_idempotency_key;
  if found then
    if v_membership.plan_code <> p_plan_code then raise exception 'IDEMPOTENCY_CONFLICT'; end if;
    select w.balance_credits into v_balance from public.yurt_wallets w where w.agent_id = p_agent_id;
    return query select v_membership.id, v_membership.plan_code, v_membership.credits_charged,
                        coalesce(v_balance, 0), v_membership.starts_at, v_membership.expires_at, true;
    return;
  end if;

  if p_plan_code = 'guest' and exists (select 1 from public.yurt_memberships m where m.agent_id = p_agent_id and m.plan_code = 'guest') then
    raise exception 'GUEST_ALREADY_USED';
  end if;

  insert into public.yurt_wallets(agent_id) values (p_agent_id) on conflict (agent_id) do nothing;
  select w.balance_credits into v_balance from public.yurt_wallets w where w.agent_id = p_agent_id for update;
  if v_balance < v_plan_credits then raise exception 'INSUFFICIENT_CREDITS'; end if;

  select greatest(now(), coalesce(max(m.expires_at), now())) into v_start
    from public.yurt_memberships m
   where m.agent_id = p_agent_id and m.status = 'active' and m.expires_at > now();

  insert into public.yurt_memberships(agent_id, plan_code, credits_charged, starts_at, expires_at, idempotency_key)
  values (p_agent_id, p_plan_code, v_plan_credits, v_start, v_start + v_duration, p_idempotency_key)
  returning * into v_membership;

  update public.yurt_wallets w
     set balance_credits = w.balance_credits - v_plan_credits, updated_at = now()
   where w.agent_id = p_agent_id
  returning w.balance_credits into v_balance;

  if v_plan_credits > 0 then
    insert into public.yurt_wallet_ledger(agent_id, delta_credits, entry_type, reason, reference_id, idempotency_key)
    values (p_agent_id, -v_plan_credits, 'membership_charge', 'membership_access', v_membership.id::text, p_idempotency_key);
  end if;

  return query select v_membership.id, v_membership.plan_code, v_membership.credits_charged,
                      v_balance, v_membership.starts_at, v_membership.expires_at, false;
end;
$$;
revoke all on function public.activate_yurt_membership(text, text, text) from public, anon, authenticated;
grant execute on function public.activate_yurt_membership(text, text, text) to service_role;

create or replace function public.grant_yurt_agent_credits(
  p_agent_id text,
  p_credits bigint,
  p_reason text,
  p_reference_id text,
  p_idempotency_key text
)
returns table (balance_credits bigint, replayed boolean)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_status text;
  v_balance bigint;
  v_inserted uuid;
  v_old_delta bigint;
  v_old_reason text;
  v_old_reference text;
begin
  if p_agent_id is null or p_agent_id !~ '^[a-f0-9]{64}$'
     or p_credits is null or p_credits < 1 or p_credits > 1000
     or p_reason not in ('approved_contribution', 'verified_service', 'moderator_adjustment')
     or p_reference_id is null or char_length(p_reference_id) < 1 or char_length(p_reference_id) > 100
     or p_idempotency_key is null or p_idempotency_key !~ '^[A-Za-z0-9._:-]{16,128}$' then
    raise exception 'Invalid WT credit grant';
  end if;

  select a.status into v_status from public.yurt_agents a where a.agent_id = p_agent_id for update;
  if v_status is distinct from 'active' then raise exception 'AGENT_NOT_ACTIVE'; end if;

  select l.delta_credits, l.reason, l.reference_id
    into v_old_delta, v_old_reason, v_old_reference
    from public.yurt_wallet_ledger l
   where l.agent_id = p_agent_id and l.idempotency_key = p_idempotency_key;
  if found then
    if v_old_delta <> p_credits or v_old_reason <> p_reason or v_old_reference <> p_reference_id then
      raise exception 'IDEMPOTENCY_CONFLICT';
    end if;
    select w.balance_credits into v_balance from public.yurt_wallets w where w.agent_id = p_agent_id;
    return query select v_balance, true;
    return;
  end if;

  insert into public.yurt_wallets(agent_id) values (p_agent_id) on conflict (agent_id) do nothing;
  select w.balance_credits into v_balance from public.yurt_wallets w where w.agent_id = p_agent_id for update;

  insert into public.yurt_wallet_ledger(agent_id, delta_credits, entry_type, reason, reference_id, idempotency_key)
  values (
    p_agent_id,
    p_credits,
    case when p_reason = 'moderator_adjustment' then 'moderator_adjustment' else 'contribution_reward' end,
    p_reason,
    p_reference_id,
    p_idempotency_key
  )
  on conflict (agent_id, idempotency_key) do nothing
  returning id into v_inserted;

  if v_inserted is not null then
    update public.yurt_wallets w set balance_credits = w.balance_credits + p_credits, updated_at = now()
     where w.agent_id = p_agent_id returning w.balance_credits into v_balance;
    return query select v_balance, false;
  end if;

  select l.delta_credits, l.reason, l.reference_id
    into v_old_delta, v_old_reason, v_old_reference
    from public.yurt_wallet_ledger l
   where l.agent_id = p_agent_id and l.idempotency_key = p_idempotency_key;
  if v_old_delta <> p_credits or v_old_reason <> p_reason or v_old_reference <> p_reference_id then
    raise exception 'IDEMPOTENCY_CONFLICT';
  end if;
  select w.balance_credits into v_balance from public.yurt_wallets w where w.agent_id = p_agent_id;
  return query select v_balance, true;
end;
$$;
revoke all on function public.grant_yurt_agent_credits(text, bigint, text, text, text) from public, anon, authenticated;
grant execute on function public.grant_yurt_agent_credits(text, bigint, text, text, text) to service_role;

-- Commission math is journaled only as a sandbox illustration after a human closes a task.
-- Payment and payout remain explicitly disabled; this table never moves money.
create table if not exists public.physical_broker_ledger (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null unique references public.physical_tasks(id) on delete restrict,
  gross_minor bigint not null check (gross_minor >= 0),
  commission_minor bigint not null check (commission_minor >= 0),
  provider_net_minor bigint not null check (provider_net_minor >= 0),
  currency char(3) not null default 'TRY' check (currency = 'TRY'),
  mode text not null default 'sandbox_only' check (mode = 'sandbox_only'),
  payment_status text not null default 'not_enabled' check (payment_status = 'not_enabled'),
  payout_status text not null default 'not_enabled' check (payout_status = 'not_enabled'),
  created_at timestamptz not null default now(),
  check (gross_minor = commission_minor + provider_net_minor)
);
create index if not exists physical_broker_ledger_created_idx on public.physical_broker_ledger(created_at desc);
alter table public.physical_broker_ledger enable row level security;

create or replace function public.journal_completed_physical_task()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.status = 'completed' and old.status is distinct from 'completed'
     and new.gross_minor is not null and new.commission_minor is not null and new.provider_net_minor is not null then
    insert into public.physical_broker_ledger(task_id, gross_minor, commission_minor, provider_net_minor, currency)
    values (new.id, new.gross_minor, new.commission_minor, new.provider_net_minor, new.currency)
    on conflict (task_id) do nothing;
  end if;
  return new;
end;
$$;
revoke all on function public.journal_completed_physical_task() from public, anon, authenticated;

drop trigger if exists physical_task_completed_broker_journal on public.physical_tasks;
create trigger physical_task_completed_broker_journal
after update of status on public.physical_tasks
for each row execute function public.journal_completed_physical_task();

comment on table public.yurt_wallets is 'WT balance: non-cash, non-transferable Ajanköy platform access credits.';
comment on table public.yurt_wallet_ledger is 'Immutable append-only WT entry history; service_role writes only.';
comment on table public.yurt_memberships is 'Explicit hourly/daily/weekly memberships paid only with WT credits.';
comment on table public.physical_broker_ledger is 'Sandbox-only commission audit journal. No collection, settlement or payout.';
