// activeTab is granted by the user for each page. No background scripts, site permissions or transcript scan.
const sites={
 qwen:['www.qianwen.com','qianwen.com','tongyi.aliyun.com','chat.qwen.ai','www.tongyi.com'],
 kimi:['www.kimi.com','kimi.com','kimi.moonshot.cn'],
 deepseek:['chat.deepseek.com'],grok:['grok.com','www.grok.com']
};
const actions=document.getElementById('actions'),feedback=document.getElementById('feedback');
const tell=text=>feedback.textContent=text;
function sourceForm(binding,reply){
 const form=document.querySelector('#chatForm[data-handoff]');
 if(!form||form.closest('#chatPanel')?.hidden)return;
 const input=form.querySelector('#handoffText');
 const info={binding:form.dataset.binding,site:form.dataset.handoff};
 if(!binding)return info;
 if(binding!==info.binding||input.readOnly||form.querySelector('.file-chip')||!form.querySelector('#replyContext').hidden)return;
 if(reply===null)return input.value.trim()?input.value:null;
 if(input.value||!reply?.trim()||[...reply].length>8000)return;
 input.value=reply;
 input.dispatchEvent(new Event('input',{bubbles:true}));
 return true;
}
function transfer(url,text){
 if(location.href!==url)return;
 if(text===null){
  const selection=window.getSelection()?.toString();
  return selection?.trim()&&[...selection].length<=8000?selection:null;
 }
 const inputs=[...document.querySelectorAll('textarea:not([readonly]):not([disabled]),[contenteditable="true"],[contenteditable="plaintext-only"]')]
  .filter(el=>el.getClientRects().length&&el.checkVisibility?.({opacityProperty:true,visibilityProperty:true})&&
    !el.closest('[inert],[aria-hidden="true"],[role=search]')&&!el.matches('[aria-disabled=true]'));
 if(inputs.length!==1||!text?.trim()||[...text].length>8000)return;
 const el=inputs[0],plain=el instanceof HTMLTextAreaElement;
 if((plain?el.value:el.textContent).trim()||el.querySelector('img,video')||location.href!==url)return;
 el.focus();
 if(location.href!==url||document.activeElement!==el||(plain?el.value:el.textContent).trim())return;
 if(plain)Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(el,text);
 else el.textContent=text;
 el.dispatchEvent(new InputEvent('input',{bubbles:true,inputType:'insertText',data:text}));
 return (plain?el.value:el.textContent)===text;
}
async function run(tabId,func,...args){
 const [result]=await chrome.scripting.executeScript({target:{tabId},func,args});
 return result?.result;
}
function action(label,handler){
 const b=document.createElement('button');b.textContent=label;
 if(!actions.childElementCount)b.className='primary';
 b.onclick=async()=>{
  for(const el of actions.children)el.disabled=true;
  try{await handler()}catch{tell('未传送。请检查两个标签页和草稿，再重新绑定。')}
  finally{for(const el of actions.children)el.disabled=false}
 };
 actions.append(b);
}
async function main(){
 actions.replaceChildren();
 const [tab]=await chrome.tabs.query({active:true,currentWindow:true});
 const url=new URL(tab.url);
 if(url.protocol==='http:'&&['127.0.0.1','localhost'].includes(url.hostname)&&url.pathname==='/notch-preview.html'){
  const src=await run(tab.id,sourceForm,null,null);
  if(!sites[src?.site])return tell('请在 Toda 的手动转接模式下展开对应的小队长私聊。');
  tell('将此 Toda 私聊绑定到 '+src.site+'。绑定后在原会话再次点击扩展。');
  action('绑定此小队长',async()=>{
   await chrome.storage.session.set({pair:{...src,tab:tab.id}});
   actions.replaceChildren();tell('已绑定小队长。请打开对应的原会话。');
  });
  return;
 }
 const {pair}=await chrome.storage.session.get('pair');
 if(!pair)return tell('先在 Toda 的手动转接页面中绑定一个小队长。');
 if(url.protocol!=='https:'||url.port||!sites[pair.site]?.includes(url.hostname))return tell('请选择 '+pair.site+' 的官方对话页面。');
 if(!url.pathname.slice(1).includes('/')||url.pathname.endsWith('/'))return tell('请打开已有会话，确认网址包含具体会话。');
 // Never persist the URL, query parameters, clipboard or message contents.
 const marker=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(url.href)))).join('.');
 if(!pair.marker){
  tell('确认当前标签页是要继续的对话。仅传送你主动选择的文字。');
  action('绑定当前会话',async()=>{
   await chrome.storage.session.set({pair:{...pair,marker,destination:tab.id}});
   await main();
  });
  return;
 }
 if(pair.marker!==marker||pair.destination!==tab.id)return tell('会话或标签页已变更，传送已暂停。请重新绑定。');
 tell('在原页面检查并发送。扩展不会点击发送或读取历史。');
 action('将 Toda 草稿填入当前页面',async()=>{
  const text=await run(pair.tab,sourceForm,pair.binding,null);
  if(!text||!await run(tab.id,transfer,url.href,text))return tell('未能填入。请展开 Toda，检查草稿和网页输入框，或手动复制。');
  tell('已填入，尚未发送。发送后请在 Toda 确认记录。');
 });
 action('将选中的回复带回 Toda',async()=>{
  const reply=await run(tab.id,transfer,url.href,null);
  if(!reply||!await run(pair.tab,sourceForm,pair.binding,reply))return tell('请先选中回复，并确保 Toda 的输入框为空。');
  tell('已带回草稿，请在 Toda 点击「记录对方回复」。');
 });
}
document.getElementById('clear').onclick=async()=>{
 await chrome.storage.session.remove('pair');actions.replaceChildren();tell('已解除绑定。');
};
main().catch(()=>tell('请在 Toda 或受支持的原会话中打开扩展。'));
