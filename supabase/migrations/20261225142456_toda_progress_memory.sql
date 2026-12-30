-- Application-private data. The only Data API entry point is the invoker RPC below.
-- Preserve the language and release tables, the exposed schema list and Auth settings.
begin;
create schema toda_memory;
revoke all on schema toda_memory from public, anon;
grant usage on schema toda_memory to authenticated;

create table toda_memory.progress (
  owner_id uuid not null references auth.users(id) on delete cascade,
  session_key text not null check (session_key ~ '^[a-f0-9]{64}$'),
  grant_id text not null check (grant_id ~ '^[a-f0-9]{64}$'),
  turn_id text not null, version bigint not null check (version > 0),
  locale text not null, state jsonb not null check (jsonb_typeof(state) = 'object'),
  primary key (owner_id, session_key)
);
create index progress_by_grant on toda_memory.progress(owner_id,grant_id);

create table toda_memory.topics (
  owner_id uuid not null, session_key text not null, topic uuid not null,
  source text not null, original_goal text not null, current_goal text not null,
  current_node text, status text not null, branch_id text, branch_origin text,
  return_node text, branch_phase text, pending_json jsonb not null,
  archived boolean not null, updated_at timestamptz not null default now(),
  primary key (owner_id,session_key,topic),
  foreign key (owner_id,session_key) references toda_memory.progress on delete cascade
);
create table toda_memory.history (
  owner_id uuid not null, session_key text not null, topic uuid not null,
  state jsonb not null, primary key (owner_id,session_key,topic),
  foreign key (owner_id,session_key,topic) references toda_memory.topics on delete cascade
);
create table toda_memory.memory_facts (
  owner_id uuid not null, session_key text not null, topic uuid not null,
  id bigint generated always as identity, node_id text not null, event_id text not null,
  kind text not null, title text not null, body text not null,
  created_at timestamptz not null default now(),
  primary key (owner_id,session_key,topic,id),
  foreign key (owner_id,session_key,topic) references toda_memory.topics on delete cascade
);
create index facts_by_node on toda_memory.memory_facts(owner_id,session_key,topic,node_id);
create index facts_early on toda_memory.memory_facts(owner_id,session_key,topic,id)
  where kind in ('start','revise','new','focus','advance','milestone','branch_open','branch_rework');
create table toda_memory.memory_searches (
  owner_id uuid not null, session_key text not null, topic uuid not null,
  id bigint generated always as identity, version bigint not null,
  event_id text not null, model text not null, query text not null,
  candidate_count integer not null check (candidate_count between 0 and 128),
  latency_ms integer not null check (latency_ms >= 0),
  created_at timestamptz not null default now(),
  primary key (owner_id,session_key,topic,id),
  foreign key (owner_id,session_key,topic) references toda_memory.topics on delete cascade
);
create table toda_memory.memory_hits (
  owner_id uuid not null, session_key text not null, topic uuid not null,
  search_id bigint not null, rank smallint not null check (rank between 1 and 4),
  fact_id bigint not null, primary key(owner_id,session_key,topic,search_id,rank),
  unique (owner_id,session_key,topic,search_id,fact_id),
  foreign key (owner_id,session_key,topic,search_id)
    references toda_memory.memory_searches on delete cascade,
  foreign key (owner_id,session_key,topic,fact_id)
    references toda_memory.memory_facts on delete cascade
);
create index hits_by_fact on toda_memory.memory_hits(owner_id,session_key,topic,fact_id);

-- A delayed first write must not recreate data after a user opts out.
create table toda_memory.revoked_grants (
  owner_id uuid not null references auth.users(id) on delete cascade,
  grant_id text not null check (grant_id ~ '^[a-f0-9]{64}$'),
  primary key (owner_id,grant_id)
);

do $security$
declare t text;
begin
  foreach t in array array['progress','topics','history','memory_facts','memory_searches','memory_hits','revoked_grants']
  loop
    execute format('alter table toda_memory.%I enable row level security',t);
    execute format('revoke all on toda_memory.%I from public,anon,authenticated',t);
    execute format('grant select,insert on toda_memory.%I to authenticated',t);
    execute format('create policy own_memory on toda_memory.%I to authenticated
        using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()))',t);
  end loop;
end
$security$;
grant update,delete on toda_memory.progress to authenticated;
grant update on toda_memory.topics to authenticated;
grant usage on all sequences in schema toda_memory to authenticated;

create function public.toda_progress_memory(op text, payload jsonb)
returns jsonb language plpgsql security invoker set search_path = ''
as $fn$
declare
  who uuid := auth.uid();
  sk text := payload->>'session';
  g text := payload->>'grant';
  topic_id uuid := (payload->>'topic')::uuid;
  expected bigint;
  item jsonb;
  b jsonb;
  report jsonb := payload->'search';
  sid bigint;
  answer jsonb;
  n integer;
begin
  if who is null or jsonb_typeof(payload) is distinct from 'object'
     or octet_length(payload::text)>1048576 or payload ? 'owner_id' then
    raise exception 'invalid memory request' using errcode='42501';
  end if;
  if op in ('commit','forget') then
    if g is null or g !~ '^[a-f0-9]{64}$' then raise exception 'invalid grant'; end if;
    perform pg_advisory_xact_lock(hashtextextended(who::text || g,0));
    if op='forget' then
      insert into toda_memory.revoked_grants values (who,g) on conflict do nothing;
      delete from toda_memory.progress where owner_id=who and grant_id=g;
      return 'true'::jsonb;
    end if;
    if exists (select from toda_memory.revoked_grants where owner_id=who and grant_id=g) then
      raise exception 'revoked' using errcode='42501';
    end if;
  end if;
  if sk is null or sk !~ '^[a-f0-9]{64}$' then raise exception 'invalid session'; end if;
  if op='load' then
    select jsonb_build_object('version',version,'turn',turn_id,'locale',locale,'state',state)
      into answer from toda_memory.progress where owner_id=who and session_key=sk;
    return coalesce(answer,'{}'::jsonb);
  elsif op='catalogue' then
    -- Keep up to 32 early milestones for long conversations and fill with recent facts.
    with recent as materialized (
      select id,kind,title,left(body,64) hint from toda_memory.memory_facts
       where owner_id=who and session_key=sk and topic=topic_id order by id desc limit 129
    ), early as (
      select id,kind,title,left(body,64) hint from toda_memory.memory_facts
       where owner_id=who and session_key=sk and topic=topic_id
         and (select count(*) from recent)>128
         and id < (select id from recent order by id desc offset 95 limit 1)
         and kind in ('start','revise','new','focus','advance','milestone','branch_open','branch_rework')
       order by id limit 32
    ), chosen as (
      select * from early union all
      (select r.* from recent r where not exists (select from early e where e.id=r.id)
       order by r.id desc limit (128-(select count(*) from early)))
    )
    select jsonb_agg(c order by c.id desc) into answer from chosen c;
    return coalesce(answer,'[]'::jsonb);
  elsif op='fetch' then
    n := jsonb_array_length(payload->'ids');
    if n is null or n not between 1 and 4 then raise exception 'invalid result count'; end if;
    select jsonb_agg(jsonb_build_object('at',f.node_id,'label',f.title,'text',f.body) order by v.ord)
      into answer from jsonb_array_elements_text(payload->'ids') with ordinality v(val,ord)
      join toda_memory.memory_facts f on f.id=v.val::bigint and f.owner_id=who
        and f.session_key=sk and f.topic=topic_id;
    if jsonb_array_length(answer) is distinct from n then raise exception 'unknown result'; end if;
    return answer;
  elsif op is distinct from 'commit' then
    raise exception 'unknown operation';
  end if;

  expected := (payload->>'version')::bigint;
  if expected=0 then
    insert into toda_memory.progress values
      (who,sk,g,payload->>'turn',1,payload->>'locale',payload->'state')
      on conflict do nothing;
  else
    update toda_memory.progress set turn_id=payload->>'turn',version=expected+1,
      locale=payload->>'locale',state=payload->'state'
     where owner_id=who and session_key=sk and grant_id=g and version=expected;
  end if;
  if not found then return 'false'::jsonb; end if;

  for item in select value from jsonb_array_elements(payload->'topics') loop
    topic_id := (item->>'topic')::uuid;
    b := item->'branch';
    insert into toda_memory.topics(owner_id,session_key,topic,source,original_goal,current_goal,
      current_node,status,branch_id,branch_origin,return_node,branch_phase,pending_json,archived)
    values (who,sk,topic_id,payload->>'source',item->>'original',item->>'goal',
      item#>>'{node,at}',item->>'status',b->>'id',b->>'anchor',b->>'return_to',b->>'phase',
      coalesce(b->'pending','[]'::jsonb),item ? 'history')
    on conflict(owner_id,session_key,topic) do update set
      current_goal=excluded.current_goal,current_node=excluded.current_node,status=excluded.status,
      branch_id=excluded.branch_id,branch_origin=excluded.branch_origin,return_node=excluded.return_node,
      branch_phase=excluded.branch_phase,pending_json=excluded.pending_json,
      archived=excluded.archived,updated_at=now();
    if item ? 'history' then
      insert into toda_memory.history values(who,sk,topic_id,item->'history');
    end if;
    insert into toda_memory.memory_facts(owner_id,session_key,topic,node_id,event_id,kind,title,body)
      select who,sk,topic_id,x.at,x.event,x.kind,x.label,x.text
        from jsonb_to_recordset(item->'facts') as x(at text,event text,kind text,label text,text text);
  end loop;
  if report is not null then
    topic_id := (report->>'topic')::uuid;
    insert into toda_memory.memory_searches(owner_id,session_key,topic,version,event_id,model,query,candidate_count,latency_ms)
      values (who,sk,topic_id,expected+1,report->>'event',report->>'model',report->>'query',
              (report->>'candidates')::integer,(report->>'latency')::integer)
      returning id into sid;
    insert into toda_memory.memory_hits(owner_id,session_key,topic,search_id,rank,fact_id)
      select who,sk,topic_id,sid,ord,val::bigint
        from jsonb_array_elements_text(report->'matched') with ordinality as hits(val,ord);
  end if;
  return 'true'::jsonb;
end
$fn$;
revoke all on function public.toda_progress_memory(text,jsonb) from public,anon,service_role;
grant execute on function public.toda_progress_memory(text,jsonb) to authenticated;
commit;
