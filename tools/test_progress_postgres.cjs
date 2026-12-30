// Local PostgreSQL regression. Uses PGlite with mock Supabase roles. Never connects to a hosted database.
const {PGlite}=require(process.env.TODA_PGLITE||'@electric-sql/pglite');
const {execFileSync}=require('node:child_process');
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const schema=fs.readFileSync(path.join(__dirname,'../supabase/migrations/20261225142456_toda_progress_memory.sql'),'utf8');
const users=['00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000002'];
// Generate payloads with the shipped serializer. Test the same JSON and transaction as the app.
const fixture=String.raw`
import json
from notch_retrieval import Ledger
from notch_workflow import initial,digest
class Calls:
    def rpc(self,op,**payload):
        print(json.dumps(payload))
        return True
db=Ledger(Calls())
s=initial()
s.update(goal="验证金额",original="验证金额",node=dict(at="a",label="检查",detail="检查金额"),status="active")
s["facts"]=[dict(at="a",event="e",kind="focus",label="核对金额",text="按行舍入")]
s["facts"] += [dict(at="n",event=str(i),kind="context",label="后续进展",text=str(i)) for i in range(160)]
key=digest("mock")
db.commit(key,"grant","turn",0,"zh-Hans",s,[],"codex")
s["facts"]=[]
s["node"]=dict(at="b",label="联调",detail="等待复核。")
s["branch"]=dict(id="d",anchor="a",return_to="b",phase="rework",pending=["c"],steps=[dict(at="d",label="补查",detail="再算金额。")])
db.commit(key,"grant","turn",1,"zh-Hans",s,[],"codex",
    dict(model="test",topic=s["topic"],event="x",query="金额",candidates=128,latency=50,matched=[]))
db.commit(key,"grant","turn2",2,"zh-Hans",initial(),[s],"codex")
`;
const [start,next,switchTask]=execFileSync('python3',['-B','-c',fixture],{cwd:__dirname,encoding:'utf8'}).trim().split('\n').map(x=>JSON.parse(x));
const session=start.session,topic=start.state.topic;
const db=new PGlite();
async function call(op,payload){
 const result=await db.query('select public.toda_progress_memory($1,$2::jsonb) result',[op,JSON.stringify(payload)]);
 return result.rows[0].result;
}
async function role(i){
 await db.exec('reset role; set role authenticated;');
 await db.query("select set_config('request.jwt.claim.sub',$1,false)",[users[i]]);
}
async function run(){
 await db.exec(`
   create role authenticated; create role anon; create role service_role;
   create schema auth; create table auth.users(id uuid primary key);
   insert into auth.users values ('${users[0]}'),('${users[1]}');
   create function auth.uid() returns uuid language sql as $$select current_setting('request.jwt.claim.sub',true)::uuid$$;
   grant usage on schema auth to authenticated;
 `);
 await db.exec(schema);
 const policies=(await db.query("select tablename from pg_policies where schemaname='toda_memory'")).rows;
 assert.equal(policies.length,7);
 await db.exec('set role anon');
 await assert.rejects(call('load',{session}),e=>e.code==='42501');
 await role(0);
 assert.deepEqual(await call('load',{session}),{});
 assert.equal(await call('commit',start),true);
 assert.equal(await call('commit',start),false);
 const rows=await call('catalogue',{session,topic});
 assert.equal(rows.length,128);
 assert.equal(rows.at(-1).title,'核对金额');
 assert.equal(new Set(rows.map(r=>r.id)).size,128);
 const ids=[rows.at(-1).id,rows[0].id];
 const hits=await call('fetch',{session,topic,ids});
 assert.deepEqual(hits.map(f=>f.text),['按行舍入','159']);
 await role(1);
 assert.deepEqual(await call('load',{session}),{});
 assert.deepEqual(await call('catalogue',{session,topic}),[]);
 await assert.rejects(call('fetch',{session,topic,ids}),e=>e.code==='P0001');
 await assert.rejects(call('commit',{...start,owner_id:users[0]}),e=>e.code==='42501');
 assert.equal(await call('commit',start),true);
 next.search.matched=ids;
 await assert.rejects(call('commit',next),e=>e.code==='23503');
 assert.equal((await call('load',{session})).version,1);
 assert.equal((await db.query('select count(*)::int n from toda_memory.memory_searches')).rows[0].n,0);
 await role(0);
 assert.equal(await call('commit',next),true);
 assert.equal(await call('commit',next),false);
 const live=(await db.query('select current_node,branch_phase,return_node,pending_json from toda_memory.topics')).rows;
 assert.deepEqual(live,[{current_node:'d',branch_phase:'rework',return_node:'b',pending_json:['c']}]);
 assert.deepEqual((await db.query('select fact_id::int f from toda_memory.memory_hits order by rank')).rows.map(r=>r.f),ids);
 assert.equal(await call('commit',switchTask),true);
 assert.deepEqual(await call('catalogue',{session,topic:switchTask.state.topic}),[]);
 assert.equal((await db.query('select count(*)::int n from toda_memory.history')).rows[0].n,1);
 assert.equal(await call('forget',{grant:start.grant}),true);
 await assert.rejects(call('commit',start),e=>e.code==='42501');
 for(const t of ['progress','topics','history','memory_facts','memory_searches','memory_hits']){
  assert.equal((await db.query('select count(*)::int n from toda_memory.'+t)).rows[0].n,0);
 }
 await role(1);
 assert.equal((await call('load',{session})).version,1);
 assert.equal((await call('catalogue',{session,topic})).length,128);
 console.log('PASS PostgreSQL schema, production RPC payloads, RLS, ranked retrieval, CAS, rollback, archive, purge and late-write rejection');
}
run().catch(e=>{console.error(e.message,e.where||'',e.stack?.split('\n').slice(1,3));process.exitCode=1}).finally(()=>db.close());
