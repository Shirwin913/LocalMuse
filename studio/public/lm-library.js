// LocalMuse v2 作品庫: every generation (running, done, failed) as cards, with type filter and search.
(()=>{
 'use strict';
 const LM=window.LM;if(!LM)return;
 const {el,icon}=LM;
 const MODE_KIND={'text-image':'image','image-edit':'image','text-video':'video',video:'video',music:'music'};
 const LABEL={image:'圖片',video:'影片',music:'音樂'};
 const errorText=raw=>{if(typeof describeGenerationError!=='function')return String(raw||'未知錯誤');const d=describeGenerationError(raw);return d.title+(d.hint?'：'+d.hint:'');};
 const RUNNING=['queued','running','submitting'];
 const PAGE=20; // Items per page of /api/studio.
 const state={kind:'',query:'',total:0,items:[]};

 const page=el('div',{class:'lm-page lm-library'});
 const filter=el('div',{class:'lm-segment lm-library-filter',role:'group','aria-label':'類型'});
 const search=el('input',{type:'search',id:'lmLibrarySearch',class:'lm-input lm-library-search',placeholder:'用提示詞搜尋'});
 const count=el('p',{class:'lm-help','aria-live':'polite'});
 const notice=el('div',{class:'lm-notice',role:'alert',hidden:true,'data-tone':'error'});
 const grid=el('div',{class:'lm-library-grid'});
 const more=el('button',{type:'button',class:'lm-button',hidden:true,onClick:()=>load(Math.floor(state.items.length/PAGE))},'載入更多');
 page.append(
  el('div',{class:'lm-library-head'},el('h1',{class:'lm-h1',text:'作品庫'}),filter,el('label',{class:'lm-visually-hidden',for:'lmLibrarySearch',text:'搜尋提示詞'}),search),
  notice,count,grid,el('div',{class:'lm-center'},more));
 const kinds=[['','全部'],['image','圖片'],['video','影片'],['music','音樂']];
 function renderFilter(){filter.replaceChildren(...kinds.map(([id,label])=>el('button',{type:'button','aria-pressed':String(state.kind===id),onClick:()=>{state.kind=id;renderFilter();load(0);}},label)));}
 let typing=null;
 search.addEventListener('input',()=>{clearTimeout(typing);typing=setTimeout(()=>{state.query=search.value.trim();load(0);},250);});
 function fail(text){notice.hidden=!text;notice.textContent=text||'';}

 let latest=0;
 async function load(pageNumber=0){
  const ticket=++latest;
  try{
   const response=await fetch('/api/studio?'+new URLSearchParams({view:'tasks',page:pageNumber,kind:state.kind,q:state.query}));
   if(!response.ok)throw Error('HTTP '+response.status);
   const data=await response.json();if(ticket!==latest)return; // A newer search or filter is on its way.
   // Pages shift when works are added or deleted, so skip the ones already shown.
   const known=new Set(pageNumber?state.items.map(i=>i.id):[]);
   state.total=data.total||0;
   state.items=(pageNumber?state.items:[]).concat((data.items||[]).filter(i=>!known.has(i.id)));
   renderGrid();
   if(state.items.some(i=>RUNNING.includes(i.status)))schedule();
  }catch{if(ticket===latest)grid.replaceChildren(el('p',{class:'lm-notice',text:'讀取作品失敗，請確認 LocalMuse 服務仍在執行。'}));}
 }
 let timer=null;
 function schedule(){clearTimeout(timer);timer=setTimeout(()=>{if(LM.view==='library')refreshRunning();},3000);}
 async function refreshRunning(){
  const running=state.items.filter(i=>RUNNING.includes(i.status));if(!running.length)return;
  const byConversation=[...new Set(running.map(i=>i.conversation))];
  let changed=false;
  for(const conv of byConversation){
   try{const jobs=await (await fetch('/api/video-jobs?conversation='+encodeURIComponent(conv))).json();
    for(const job of jobs){const item=state.items.find(i=>i.id===job.id);if(item&&RUNNING.includes(item.status)){if(job.status!==item.status)changed=true;Object.assign(item,{status:job.status,error:job.error,progress:job.progress,message_id:job.message_id});}}}catch{}
  }
  if(changed)return load(0);
  // Only the progress changes; rebuilding the grid would stop playing media and swallow clicks.
  for(const item of running)progressOf.get(item.id)?.(item.progress);
  schedule();
 }

 function when(item){const t=item.finished||item.created;return t?new Date(t).toLocaleString('zh-TW',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'}):'';}
 function size(bytes){if(!bytes)return '';return bytes>1048576?(bytes/1048576).toFixed(1)+' MB':Math.max(1,Math.round(bytes/1024))+' KB';}
 function modelName(item){
  const kind=MODE_KIND[item.mode];
  if(kind==='music')return item.musicModel==='minimax'?'MiniMax':'HeartMuLa';
  if(kind==='video')return /wan/i.test(item.generationModel||'')?'Wan':item.h3Quality==='480p'?'H3 480p'+(item.h3OutputResolution&&item.h3OutputResolution!=='source'?' → '+item.h3OutputResolution:''):item.h3Profile==='turbo'?'H3 Turbo':'MiniMax H3';
  return /qwen/i.test(item.generationModel||'')?'Qwen Image':/sdxl/i.test(item.generationModel||'')?'SDXL Turbo':item.mode==='image-edit'?'改圖':'';
 }
 function mediaUrl(kind,id){return kind==='image'?'/api/attachments/'+id:kind==='video'?'/api/videos/'+id:'/api/audio/'+id;}
 const progressOf=new Map();
 function runningMedia(item,kind){
  const bar=el('progress',{max:'100'}),step=el('span',{class:'lm-help'});
  const update=p=>{if(p&&p.max)bar.value=Math.round(p.value/p.max*100);else bar.removeAttribute('value');step.textContent=p&&p.max?'第 '+p.value+' / '+p.max+' 步':'準備中…';};
  update(item.progress);progressOf.set(item.id,update);
  return el('div',{class:'lm-card-media lm-card-running'},el('span',{class:'lm-label',text:'生成'+LABEL[kind]+'中'}),bar,step);
 }
 async function stop(item,button){
  fail('');try{if(await LM.stopJob(item.id,button))load(0);}catch(error){fail(error.message);load(0);}
 }
 async function remove(item,button){
  const name=(item.prompt||item.title||'').slice(0,60);
  const what=item.status==='error'?'要刪除這筆沒有完成的紀錄嗎？':'要刪除這件作品嗎？';
  const effect=item.status==='error'?'提示詞和設定會一起刪除，無法復原。':'作品、設定，還有這台電腦上的原始檔都會刪除，無法復原。';
  if(!await askConfirm(what+'\n'+(name?'「'+name+'」\n':'')+'\n'+effect))return;
  fail('');button.disabled=true;
  try{
   const response=await fetch('/api/video-jobs/'+encodeURIComponent(item.id),{method:'DELETE'});
   if(!response.ok)throw Error((await response.json().catch(()=>({}))).error||'刪除失敗');
  }catch(error){button.disabled=false;fail(error.message);return;}
  state.items=state.items.filter(i=>i.id!==item.id);state.total=Math.max(0,state.total-1);
  button.closest('.lm-work')?.remove();renderCount();
  if(!state.items.length)load(0);
  dispatchEvent(new CustomEvent('localmuse:work-deleted',{detail:item.id}));
  // The chat may still be showing the deleted messages; keep whatever is typed there.
  try{if(activeId===item.conversation&&!busyUI&&!selectedFile){const draft=input.value;await openConversation(activeId);input.value=draft;}}catch{}
 }
 function card(item){
  const kind=MODE_KIND[item.mode]||'image',title=item.prompt||item.title||'（沒有提示詞）';
  const meta=[LABEL[kind],modelName(item),when(item),item.status==='done'?size(item.bytes):''].filter(Boolean).join(' · ');
  let media;
  if(RUNNING.includes(item.status)){
   media=runningMedia(item,kind);
  }else if(item.error==='已停止生成'){
   media=el('div',{class:'lm-card-media lm-card-failed lm-card-stopped'},el('span',{class:'lm-label',text:'已停止生成'}));
  }else if(item.status==='error'){
   media=el('div',{class:'lm-card-media lm-card-failed'},el('span',{class:'lm-label',text:'沒有完成'}),el('span',{class:'lm-help',text:errorText(item.error)}));
  }else if(!item.message_id||item.expired_at){
   media=el('div',{class:'lm-card-media lm-card-failed'},el('span',{class:'lm-label',text:'檔案已清除'}),el('span',{class:'lm-help',text:'原始檔案已到期刪除，設定仍可帶入重做。'}));
  }else if(kind==='image'){
   media=el('a',{class:'lm-card-media',href:'/api/attachments/'+item.message_id+'?preview=1',target:'_blank',rel:'noopener'},el('img',{src:'/api/attachments/'+item.message_id+'?preview=1',alt:title,loading:'lazy'}));
  }else if(kind==='video'){
   media=el('div',{class:'lm-card-media'},el('video',{src:'/api/videos/'+item.message_id,controls:true,preload:'metadata',playsinline:true,'aria-label':title}));
  }else{
   media=el('div',{class:'lm-card-media lm-card-audio'},icon('music',36),el('audio',{src:'/api/audio/'+item.message_id,controls:true,preload:'none','aria-label':title}));
  }
  const actions=el('div',{class:'lm-card-actions'});
  if(item.status==='done'&&item.message_id&&!item.expired_at)actions.append(el('a',{class:'lm-button lm-button-small',href:mediaUrl(kind,item.message_id),download:'',text:'下載'}));
  if(!RUNNING.includes(item.status))actions.append(el('button',{type:'button',class:'lm-button lm-button-small',onClick:()=>window.LocalMuseCreate?.openRecipe(item.id,{mode:item.mode,prompt:item.prompt})},item.status==='error'?'重試':'帶入創作'));
  else actions.append(el('button',{type:'button',class:'lm-button lm-button-small',onClick:event=>stop(item,event.currentTarget)},'停止生成'));
  actions.append(el('button',{type:'button',class:'lm-link lm-small',onClick:()=>openConversationView(item.conversation)},'開啟對話'));
  if(!RUNNING.includes(item.status))actions.append(el('button',{type:'button',class:'lm-link lm-small lm-link-danger','aria-label':'刪除：'+title,onClick:event=>remove(item,event.currentTarget)},'刪除'));
  return el('article',{class:'lm-work'+(item.status==='error'&&item.error!=='已停止生成'?' lm-work-failed':'')},media,el('div',{class:'lm-work-body'},el('span',{class:'lm-work-title',title,text:title}),el('span',{class:'lm-help',text:meta}),actions));
 }
 async function openConversationView(id){try{if(typeof openConversation==='function')await openConversation(id);}catch{}LM.go('chat');}
 function renderCount(){count.textContent=(state.query?'找到 ':'共 ')+state.total+' 件';more.hidden=state.items.length>=state.total;}
 function renderGrid(){
  const q=state.query,list=state.items;progressOf.clear();renderCount();
  if(!list.length){grid.replaceChildren(el('div',{class:'lm-empty'},icon('library',36),el('h2',{class:'lm-h2',text:q?'沒有符合的作品':'還沒有作品'}),el('p',{class:'lm-help',text:q?'換個關鍵字試試看。':'到「創作」頁做第一件作品吧。'}),q?null:el('a',{class:'lm-button lm-button-primary',href:'#/create',text:'開始創作'})));}
  else grid.replaceChildren(...list.map(card));
 }
 renderFilter();
 LM.registerView('library',page,()=>load(0));
})();
