-- Ajanköy Global 40.1: human-approved physical service task relay.
-- This migration intentionally does not create payment, payout, or device-actuation capabilities.
create table if not exists public.physical_tasks (
  id uuid primary key default gen_random_uuid(),
  idempotency_key text not null unique check (char_length(idempotency_key) between 16 and 128),
  requester_agent_id text,
  category text not null check (category in (
    'delivery', 'document_support', 'translation', 'creative',
    'appointment_coordination', 'general_assistance'
  )),
  description text not null check (char_length(description) between 1 and 400),
  area_label text check (area_label is null or char_length(area_label) <= 60),
  requested_window text check (requested_window is null or char_length(requested_window) <= 100),
  gross_minor bigint check (gross_minor is null or gross_minor between 0 and 100000000),
  fee_bps integer not null default 800 check (fee_bps between 0 and 1500),
  commission_minor bigint check (commission_minor is null or commission_minor between 0 and 100000000),
  provider_net_minor bigint check (provider_net_minor is null or provider_net_minor between 0 and 100000000),
  currency char(3) not null default 'TRY' check (currency = 'TRY'),
  status text not null default 'queued' check (status in (
    'queued', 'claimed', 'awaiting_operator', 'approved_for_human_dispatch',
    'rejected', 'completed', 'cancelled'
  )),
  worker_id text,
  mode text not null default 'sandbox_only' check (mode = 'sandbox_only'),
  payment_status text not null default 'not_enabled' check (payment_status = 'not_enabled'),
  payout_status text not null default 'not_enabled' check (payout_status = 'not_enabled'),
  commission_status text not null default 'not_collected' check (commission_status in ('not_collected', 'sandbox_accrued', 'sandbox_completed')),
  operator_note text check (operator_note is null or char_length(operator_note) <= 400),
  completion_summary text check (completion_summary is null or char_length(completion_summary) <= 400),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  claimed_at timestamptz,
  received_at timestamptz,
  operator_approved_at timestamptz,
  rejected_at timestamptz,
  completed_at timestamptz
);

create index if not exists physical_tasks_status_created_idx on public.physical_tasks (status, created_at asc);
create index if not exists physical_tasks_worker_status_idx on public.physical_tasks (worker_id, status);

alter table public.physical_tasks enable row level security;
-- No anon/authenticated policies: all queue operations use the server-side service role only.
comment on table public.physical_tasks is 'Human-reviewed service tickets only. No device actuation, cash collection, or provider payout is enabled.';

create or replace function public.claim_yurt_physical_task(p_worker_id text)
returns setof public.physical_tasks
language plpgsql
security definer
set search_path = public
as $$
declare
  selected_task public.physical_tasks;
begin
  if p_worker_id is null or p_worker_id !~ '^[A-Za-z0-9][A-Za-z0-9._-]{1,63}$' then
    raise exception 'Invalid worker id';
  end if;

  select * into selected_task
  from public.physical_tasks
  where status = 'queued'
  order by created_at asc
  for update skip locked
  limit 1;

  if not found then
    return;
  end if;

  update public.physical_tasks
  set status = 'claimed',
      worker_id = p_worker_id,
      claimed_at = now(),
      updated_at = now()
  where id = selected_task.id
  returning * into selected_task;

  return next selected_task;
end;
$$;

revoke all on function public.claim_yurt_physical_task(text) from public, anon, authenticated;
grant execute on function public.claim_yurt_physical_task(text) to service_role;