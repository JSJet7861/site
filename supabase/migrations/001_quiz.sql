create table public.quiz_batches (
  id uuid primary key default gen_random_uuid(),
  class_name text not null,
  started_at timestamptz not null default now(),
  due_at timestamptz not null default (now() + interval '10 minutes'),
  queued_at timestamptz,
  snapshot jsonb,
  snapshot_at timestamptz,
  sent_at timestamptz,
  email_id text
);
create index on public.quiz_batches(class_name, due_at desc);
create table public.quiz_attempts (
  id uuid primary key,
  batch_id uuid not null references public.quiz_batches(id),
  token_hash text not null,
  name text not null check(length(name) between 1 and 80),
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  answers jsonb,
  score integer check(score between 0 and 4)
);
create index on public.quiz_attempts(batch_id);
alter table public.quiz_batches enable row level security;
alter table public.quiz_attempts enable row level security;
revoke all on public.quiz_batches, public.quiz_attempts from anon, authenticated;
grant all on public.quiz_batches, public.quiz_attempts to service_role;

create or replace function public.quiz_start(p_id uuid,p_token_hash text,p_name text,p_class text)
returns jsonb language plpgsql set search_path = public as $$
declare b quiz_batches; a quiz_attempts;
begin
  perform pg_advisory_xact_lock(hashtext(p_class));
  select * into a from quiz_attempts where id=p_id;
  if found then
    if a.token_hash<>p_token_hash then raise exception 'Invalid credentials'; end if;
    select * into b from quiz_batches where id=a.batch_id;
    return to_jsonb(b)-'snapshot';
  end if;
  select * into b from quiz_batches where class_name=p_class and due_at>now() order by started_at desc limit 1;
  if not found then insert into quiz_batches(class_name) values(p_class) returning * into b; end if;
  insert into quiz_attempts(id,batch_id,token_hash,name) values(p_id,b.id,p_token_hash,p_name);
  return to_jsonb(b)-'snapshot';
end $$;

create or replace function public.quiz_finish(p_id uuid,p_token_hash text,p_answers jsonb,p_score integer)
returns jsonb language plpgsql set search_path = public as $$
declare a quiz_attempts; due timestamptz;
begin
  select * into a from quiz_attempts where id=p_id for update;
  if not found or a.token_hash<>p_token_hash then raise exception 'Invalid credentials'; end if;
  -- Serialize completion and report capture, so the snapshot sees committed results.
  perform 1 from quiz_batches where id=a.batch_id for update;
  if a.finished_at is null then
    update quiz_attempts set finished_at=clock_timestamp(),answers=p_answers,score=p_score where id=p_id returning * into a;
  end if;
  select due_at into due from quiz_batches where id=a.batch_id;
  return jsonb_build_object('score',a.score,'finishedAt',a.finished_at,'includedInReport',a.finished_at<=due);
end $$;

create or replace function public.quiz_snapshot(p_batch uuid)
returns jsonb language plpgsql set search_path = public as $$
declare b quiz_batches; items jsonb;
begin
  select * into b from quiz_batches where id=p_batch for update;
  if not found then raise exception 'Unknown batch'; end if;
  if now()<b.due_at then raise exception 'Report is not due'; end if;
  if b.snapshot is null then
    select coalesce(jsonb_agg(jsonb_build_object('id',id,'name',name,'finished_at',finished_at,'score',score,'answers',answers) order by started_at,id),'[]'::jsonb) into items from quiz_attempts where batch_id=p_batch;
    update quiz_batches set snapshot=jsonb_build_object('class_name',b.class_name,'started_at',b.started_at,'due_at',b.due_at,'attempts',items),snapshot_at=now() where id=p_batch returning * into b;
  end if;
  return to_jsonb(b);
end $$;

revoke all on function public.quiz_start(uuid,text,text,text) from public,anon,authenticated;
revoke all on function public.quiz_finish(uuid,text,jsonb,integer) from public,anon,authenticated;
revoke all on function public.quiz_snapshot(uuid) from public,anon,authenticated;
grant execute on function public.quiz_start(uuid,text,text,text) to service_role;
grant execute on function public.quiz_finish(uuid,text,jsonb,integer) to service_role;
grant execute on function public.quiz_snapshot(uuid) to service_role;
