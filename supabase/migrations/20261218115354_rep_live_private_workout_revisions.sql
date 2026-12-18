-- Private, append-only workout snapshots. Only existing REP server routes have access.
create table public.rep_live_revisions (
  user_id text not null,
  session_key text not null check (session_key ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}_(back|biceps|chest|legs|shoulders|triceps)$'),
  revision integer not null check (revision > 0),
  snapshot jsonb not null check (jsonb_typeof(snapshot)='object' and octet_length(snapshot::text) <= 65536),
  workout_id text,
  updated_at timestamptz not null default clock_timestamp(),
  primary key(user_id,session_key,revision)
);
alter table public.rep_live_revisions enable row level security;
revoke all on table public.rep_live_revisions from public, anon, authenticated, service_role;
grant select,insert on table public.rep_live_revisions to service_role;
create index rep_live_latest on public.rep_live_revisions(user_id,updated_at desc);

-- Serialize concurrent edits. A stale or replayed writer cannot roll a session back.
-- Only a confirmed finish can copy checked sets to workout history.
create function public.rep_live_commit(p_owner text, p_key text, p_base integer, p_state jsonb, p_finish boolean)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  prev public.rep_live_revisions%rowtype;
  saved public.rep_live_revisions%rowtype;
  moves jsonb;
  already jsonb;
  wid text;
  day_text text := to_char(left(p_key,10)::date,'FMMM/FMDD/YYYY');
  lift text := split_part(p_key,'_',2);
begin
  if p_state->>'key' is distinct from p_key or p_base is null or p_finish is null then
    raise exception 'Invalid live session';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(p_owner || '/' || p_key,0));
  select * into prev from public.rep_live_revisions
    where user_id=p_owner and session_key=p_key order by revision desc limit 1;
  if prev.workout_id is not null or coalesce(prev.revision,0) <> p_base then
    if prev.snapshot=p_state and (prev.workout_id is not null)=p_finish then
      return to_jsonb(prev) - 'user_id';
    end if;
    return jsonb_build_object('conflict',true,'latest',to_jsonb(prev) - 'user_id');
  end if;
  if p_finish then
    if prev.revision is null or p_state is distinct from prev.snapshot then
      raise exception 'Save all changes before finishing';
    end if;
    select jsonb_agg(jsonb_build_object('name',e->>'n','sets',checked) order by j)
      into moves from jsonb_array_elements(p_state->'ex') with ordinality as exercises(e,j)
      cross join lateral (
        select jsonb_agg(jsonb_build_object('weight',s->>0,'reps',s->>1) order by pos) as checked
        from jsonb_array_elements(e->'s') with ordinality as sets(s,pos)
        where s->>2='1'
      ) q where checked is not null;
    if moves is null then raise exception 'No checked sets'; end if;
    select data into already from public.workouts where user_id=p_owner
      and data->>'date' in (day_text,left(p_key,10)) and data->>'type'=lift
      order by (data->'exercises'=moves) desc nulls last, id desc limit 1;
    if already is not null then
      if already->'exercises' is distinct from moves or already->>'id' is null then
        return jsonb_build_object('alreadyRecorded',true);
      end if;
      wid := already->>'id';
    else
      wid := 'live-'||p_key;
      insert into public.workouts(user_id,data) values(p_owner,jsonb_build_object(
        'id',wid,'source','rep-live','date',day_text,'type',lift,'exercises',moves,'notes',p_state->>'note'));
    end if;
    if not exists(select 1 from public.workouts where user_id=p_owner and data->>'id'=wid
       and data->>'date' in (day_text,left(p_key,10)) and data->>'type'=lift and data->'exercises'=moves)
    then raise exception 'Workout verification failed'; end if;
  end if;
  insert into public.rep_live_revisions(user_id,session_key,revision,snapshot,workout_id)
    values (p_owner,p_key,p_base+1,p_state,wid) returning * into saved;
  return to_jsonb(saved) - 'user_id';
end;
$$;
revoke all on function public.rep_live_commit(text,text,integer,jsonb,boolean) from public,anon,authenticated;
grant execute on function public.rep_live_commit(text,text,integer,jsonb,boolean) to service_role;
notify pgrst,'reload schema';
