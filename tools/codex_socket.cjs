// Local transport only. Codex owns authentication and all session state.
const {execFileSync}=require('node:child_process');
const {createInterface}=require('node:readline');
const {statSync}=require('node:fs');
let WebSocket;
try { WebSocket=require('ws') }
catch { console.error('Codex chat requires the Node.js ws module.');process.exit(1) }
try {
 const info=JSON.parse(execFileSync('codex',['app-server','daemon','version'],{
  encoding:'utf8',stdio:['ignore','pipe','ignore'],timeout:5000
 }));
 if(info.status!=='running'||!statSync(info.socketPath).isSocket())throw Error();
 const socket=new WebSocket('ws+unix://'+info.socketPath+':/',{handshakeTimeout:6000});
 socket.on('error',()=>process.exit(1));
 socket.on('close',()=>process.exit(0));
 socket.on('open',()=>{
  const reader=createInterface({input:process.stdin});
  reader.on('line',line=>socket.send(line));
  reader.on('close',()=>socket.close());
 });
 const events=new Set(['item/started','item/completed','item/tool/requestUserInput','serverRequest/resolved',
  'turn/started','turn/plan/updated','turn/completed','thread/closed','thread/archived']);
 socket.on('message',data=>{
  const packet=JSON.parse(data);
  // Keep other threads, raw tool activity and history out of Toda's inbox process.
  if(packet.method){
   const p=packet.params;
   if(p?.threadId!==process.argv[2] || !events.has(packet.method))return;
   if(packet.method==='turn/plan/updated'){
    const plan=Array.isArray(p.plan)&&p.plan.length<=128?p.plan:[];
    packet.params={threadId:p.threadId,turnId:p.turnId,
     plan:plan.map(row=>({step:row?.step,status:row?.status}))};
   }
   if(p.questions?.some(q=>q.isSecret))return;
   if(p.item && !['userMessage','agentMessage'].includes(p.item.type))return;
   if(p.turn)p.turn={id:p.turn.id};
  }
  if(packet.result?.thread){
   const {thread,model}=packet.result;
   packet.result={thread:{id:thread.id,status:thread.status},model};
  }
  if(packet.result?.turn)packet.result.turn={id:packet.result.turn.id};
  if(Array.isArray(packet.result?.data))packet.result.data=packet.result.data.map(({id,status})=>({id,status}));
  process.stdout.write(JSON.stringify(packet)+'\n');
 });
} catch {
 console.error('Codex App Server is unavailable.');process.exit(1);
}
