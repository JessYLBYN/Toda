// Synthetic offline replay. Two complete Furfur rounds and one more task.
(()=>{
 const cast=FurfurCast,rows=desk.list,base=rows.slice(),now=Date.now();
 const work=[
  ['桌面工时助手','running',3,['访谈开发者 核实漏记原因','对比存储方案 确定技术路线','开发桌面端 计时与补记','跨设备实测 工时准确性','发布桌面版 验证首次安装']],
  ['用量统计','waiting',2,['核对各端 输出量来源','确定跨日 统计规则','比对两端 聚合结果','联调首页 用量卡片']],
  ['安装包测试','running',3,['核对发布版 版本信息','构建双端 测试安装包','在新设备 验证首次启动','复测升级后 设置迁移','整理双端 测试结果']]
 ];
 const others=['优化首页动效','调整暗色图标','验证离线存储','适配窄屏布局','对齐中英文案','整理接入说明',
  '检查构建日志','优化唤醒速度','同步消息状态','适配多显示器','校对时区设置','检查键盘操作'];
 rows.length=0;
 for(let i=0;i<=cast.length*2;i++){
  const slot=i%cast.length,round=Math.floor(i/cast.length);
  const task={...base[(i+round)%base.length],id:'multi-'+i,captainId:cast[slot].id,
   startedAt:now-(40-i)*60000,title:others[slot-1]+(round?' · 复测':''),description:'',progress:null,status:'running'};
  if(!slot){
   const [title,status,step,labels]=work[round];
   Object.assign(task,{title,status,modifiedFileCount:[2,0,3][round],
    progress:{step,main:{step,count:labels.length},stages:labels.map(label=>({label}))}});
  }
  rows.push(task);
 }
 const tag='Captain-'+parseInt(cast[0].id);
 const msg=(round,text,own=false,extra={})=>({taskId:rows[round*cast.length].id,threadId:tag,author:own?'You':tag,text,...extra});
 const question='顶部数字用过去 24 小时的输出量，还是只统计今天的输出量？';
 desk.messages.splice(0,desk.messages.length,
  msg(0,'做一款桌面工时助手，切换项目时自动计时，漏记的时间也能手动补上。',true),
  msg(0,'自动计时已经跑通。手动补记和已有记录重叠时，你希望怎么处理？'),
  msg(0,'合并重叠的时间，别算两遍。',true),
  msg(0,'我会保留原记录，只把漏掉的时间补进去。现在正在验证跨午夜的情况。'),
  msg(1,'帮我核对一下，为什么首页和顶部显示的数字不一致？',true),
  msg(1,question,false,{requiresConfirmation:true,choice:{key:'multi-usage',questions:[{question,options:[{label:'过去 24 小时'},{label:'今天'}]}]}}),
  msg(2,'请在全新环境里测试 Mac 和 Windows 的安装包。',true),
  msg(2,'两端安装包都已生成。Mac 首次启动正常，正在验证 Windows 的首次启动和权限提示。',false,{kind:'message'}));
})();
