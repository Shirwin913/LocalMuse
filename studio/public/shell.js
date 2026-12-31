// LocalMuse v2 shell: top tabs (聊天｜創作｜作品庫｜面對面), theme and routing.
// Loaded after every legacy script. The legacy chat keeps all of its behaviour; this file
// only re-homes its controls. Creation, library and settings are separate modules (lm-*.js).
(()=>{
 'use strict';
 if(window.LM)return;
 const $=(selector,root=document)=>root.querySelector(selector);
 function el(tag,props={},...children){
  const node=document.createElement(tag);
  for(const [key,value] of Object.entries(props||{})){
   if(value==null||value===false)continue;
   if(key==='class')node.className=value;
   else if(key==='text')node.textContent=value;
   else if(key==='html')node.innerHTML=value;
   else if(key==='style'&&typeof value==='object')Object.assign(node.style,value);
   else if(key.startsWith('on')&&typeof value==='function')node.addEventListener(key.slice(2).toLowerCase(),value);
   else node.setAttribute(key,value===true?'':value);
  }
  for(const child of children.flat(Infinity))if(child!=null&&child!==false)node.append(child);
  return node;
 }
 const ICONS={
  chat:'<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
  create:'<path d="M12 3l2.4 5.6L20 11l-5.6 2.4L12 19l-2.4-5.6L4 11l5.6-2.4z"/>',
  library:'<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
  face:'<rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 10a7 7 0 0 0 14 0M12 19v3"/>',
  settings:'<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1"/>',
  image:'<rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="9" cy="9" r="2"/><path d="M21 15l-5-5L5 21"/>',
  video:'<rect x="2" y="5" width="14" height="14" rx="2"/><path d="M16 10l6-4v12l-6-4"/>',
  music:'<path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/>',
  plus:'<path d="M12 5v14M5 12h14"/>',
  menu:'<path d="M4 6h16M4 12h16M4 18h16"/>',
  attach:'<path d="M21 12.5l-8.5 8.5a5 5 0 0 1-7-7L14 5.5a3.3 3.3 0 0 1 4.7 4.7L10 19a1.7 1.7 0 0 1-2.3-2.3L16 8.5"/>',
  play:'<path d="M7 4l13 8-13 8z" fill="currentColor" stroke="none"/>',
  close:'<path d="M6 6l12 12M18 6L6 18"/>'
 };
 function icon(name,size=20){
  const wrap=document.createElement('span');wrap.className='lm-icon';wrap.setAttribute('aria-hidden','true');
  wrap.innerHTML='<svg width="'+size+'" height="'+size+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">'+(ICONS[name]||'')+'</svg>';
  return wrap;
 }
 const store={
  get(key,fallback){try{const value=localStorage.getItem(key);return value===null?fallback:JSON.parse(value);}catch{return fallback;}},
  set(key,value){try{localStorage.setItem(key,JSON.stringify(value));}catch{}}
 };

 // ---------- Theme ----------
 const THEME_KEY='ui-theme-v1';
 const ACCENTS={purple:{name:'紫',light:'#4A3FC0',dark:'#A99BFF'},teal:{name:'青',light:'#0F6E6E',dark:'#5CC8B8'},brick:{name:'磚紅',light:'#B4462B',dark:'#F28B6D'},blue:{name:'藍',light:'#1F5FBF',dark:'#7EA8FF'}};
 const FONT_SIZES=[14,15,16,17,18];const WIDTHS={1:720,2:860,3:1040};
 const LIGHT={bg:'#F6F5F2',surface:'#FFFFFF',raised:'#FAFAF8',line:'#E3E1DB',lineStrong:'#D6D3CB',text:'#1C1B1F',muted:'#5F5E66',onAccent:'#FFFFFF',okBg:'#EAF5EE',ok:'#1F6B3A',warnBg:'#FFF4E0',warn:'#8A5300',dangerBg:'#FDF1EF',danger:'#9B2C1C'};
 const DARK={bg:'#121316',surface:'#1A1B1F',raised:'#222329',line:'#2E3036',lineStrong:'#3A3C44',text:'#ECEDEF',muted:'#A3A6AE',onAccent:'#15131F',okBg:'#173323',ok:'#8BD9A6',warnBg:'#3A2A10',warn:'#F3C27A',dangerBg:'#3A1A16',danger:'#F4A497'};
 const themeDefaults={mode:'light',accent:'purple',font:2,width:2};
 function loadTheme(){const saved=store.get(THEME_KEY,{})||{};return {...themeDefaults,...saved};}
 const darkQuery=matchMedia('(prefers-color-scheme: dark)');
 function applyTheme(theme=loadTheme()){
  const dark=theme.mode==='dark'||(theme.mode==='system'&&darkQuery.matches);
  const t=dark?DARK:LIGHT;const accent=(ACCENTS[theme.accent]||ACCENTS.purple)[dark?'dark':'light'];
  const font=FONT_SIZES[Math.min(4,Math.max(0,Number(theme.font)||2))]||15;const width=WIDTHS[theme.width]||860;
  const root=document.documentElement;root.dataset.lmTheme=dark?'dark':'light';root.style.colorScheme=dark?'dark':'light';
  const vars={'--lm-bg':t.bg,'--lm-surface':t.surface,'--lm-raised':t.raised,'--lm-line':t.line,'--lm-line-strong':t.lineStrong,'--lm-text':t.text,'--lm-muted':t.muted,
   '--lm-accent':accent,'--lm-on-accent':t.onAccent,'--lm-accent-soft':'color-mix(in srgb, '+accent+' 13%, '+t.surface+')','--lm-ok-bg':t.okBg,'--lm-ok':t.ok,'--lm-warn-bg':t.warnBg,'--lm-warn':t.warn,'--lm-danger-bg':t.dangerBg,'--lm-danger':t.danger,
   '--lm-font':font+'px','--lm-chat-width':width+'px',
   // Legacy variables, so dialogs and components that predate v2 follow the same theme.
   '--text':t.text,'--muted':t.muted,'--line':t.line,'--accent':accent,'--surface':t.surface,'--raised':t.raised,'--page-bg':t.bg,'--button-text':t.onAccent,
   '--accent-text':t.onAccent,'--user-bubble':'color-mix(in srgb, '+accent+' 13%, '+t.surface+')','--chat-font':font+'px','--chat-width':width+'px'};
  for(const [key,value] of Object.entries(vars))root.style.setProperty(key,value);
  root.dataset.appearanceTone=dark?'dark':'light';
 }
 function saveTheme(patch){const next={...loadTheme(),...patch};store.set(THEME_KEY,next);applyTheme(next);return next;}
 darkQuery.addEventListener('change',()=>applyTheme());
 applyTheme();

 // ---------- Header and views ----------
 document.body.classList.add('lm-shell');
 const legacyApp=$('main.app');
 const views=el('div',{class:'lm-views'});
 legacyApp.before(views);views.append(legacyApp);
 legacyApp.classList.add('lm-view');legacyApp.dataset.view='chat';
 const viewHandlers={chat:{element:legacyApp}};
 const brand=el('a',{class:'lm-brand',href:'#/chat','aria-label':'LocalMuse 首頁'},
  el('span',{class:'lm-logo','aria-hidden':'true',html:'<svg width="30" height="30" viewBox="0 0 30 30"><rect x="1" y="1" width="28" height="28" rx="8" fill="currentColor"/><path d="M9 20V10l6 6 6-6v10" fill="none" stroke="var(--lm-on-accent)" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>'}),
  el('span',{class:'lm-brand-name',text:'LocalMuse'}),el('span',{class:'lm-brand-sub',text:'本機繆思'}));
 const tabs=[['chat','聊天'],['create','創作'],['library','作品庫']];
 const nav=el('nav',{class:'lm-tabs','aria-label':'主要分頁'});
 const tabLinks={};
 for(const [name,label] of tabs){tabLinks[name]=el('a',{href:'#/'+name,class:'lm-tab','data-view':name},icon(name,20),el('span',{text:label}));nav.append(tabLinks[name]);}
 const faceButton=el('button',{type:'button',class:'lm-tab','data-view':'face',onClick:openFace},icon('face',20),el('span',{text:'面對面'}));nav.append(faceButton);
 const statusPill=el('a',{class:'lm-status',href:'#/settings','aria-live':'polite'},el('span',{class:'lm-dot','aria-hidden':'true'}),el('span',{class:'lm-status-text',text:'檢查中…'}));
 const settingsLink=el('a',{class:'lm-icon-button',href:'#/settings','aria-label':'設定',title:'設定'},icon('settings',20));
 const header=el('header',{class:'lm-header'},brand,nav,el('div',{class:'lm-header-end'},statusPill,settingsLink));
 document.body.prepend(header);

 function openFace(){const button=document.querySelector('[aria-label="語音對話、攝影機與視線追蹤"]')||[...document.querySelectorAll('.toolbar button')].find(b=>b.textContent.trim()==='面對面');button?.click();}

 function registerView(name,element,onShow){element.classList.add('lm-view');element.dataset.view=name;element.hidden=true;views.append(element);viewHandlers[name]={element,onShow};if(booted&&routeName()===name)show(name);}
 let current=null,booted=false;
 function routeName(){const name=(location.hash.match(/^#\/([a-z]+)/)||[])[1];return name&&(viewHandlers[name]||['create','library','settings'].includes(name))?name:'chat';}
 function show(name){
  const handler=viewHandlers[name];if(!handler)return;
  const changed=current!==name;current=name;document.body.dataset.lmView=name;
  for(const [key,value] of Object.entries(viewHandlers))value.element.hidden=key!==name;
  for(const [key,link] of Object.entries(tabLinks)){if(key===name)link.setAttribute('aria-current','page');else link.removeAttribute('aria-current');}
  settingsLink.toggleAttribute('aria-current',name==='settings');
  if(changed){handler.onShow?.();if(name==='chat')chatShown();window.scrollTo(0,0);}
 }
 function go(name){if(location.hash!=='#/'+name)location.hash='#/'+name;else show(name);}
 addEventListener('hashchange',()=>show(routeName()));

 // ---------- Status pill ----------
 let gpuName='',running=0,engineOk=true;
 function renderStatus(){
  const text=statusPill.querySelector('.lm-status-text');
  const llama=$('#status');const llamaDown=llama&&/error/.test(llama.className);
  statusPill.dataset.state=llamaDown?'error':running?'busy':engineOk?'ok':'warn';
  text.textContent=llamaDown?'聊天模型未連線':running?'生成中 '+running+' 項':(gpuName||'本機')+' · 已就緒';
  statusPill.href=running?'#/library':'#/settings';
 }
 new MutationObserver(renderStatus).observe($('#status')||document.body,{attributes:true,childList:true,characterData:true,subtree:true});
 function countRunning(data){const active=(data.items||[]).filter(i=>['queued','running','submitting'].includes(i.status));running=active.length;renderStatus();renderBusy(active[0]);}
 async function pollJobs(){try{countRunning(await (await fetch('/api/studio?view=tasks&page=0')).json());}catch{renderStatus();}}
 (async()=>{
  try{const d=await (await fetch('/api/admin/resources')).json();const g=d.gpu?.devices?.[0];if(g?.name)gpuName=g.name.replace(/^NVIDIA GeForce /,'').replace(/^AMD Radeon /,'Radeon ');}catch{}
  try{const caps=await (await fetch('/api/generation-engine')).json();engineOk=!caps.gpu||caps.gpu.backend!=='none';if(!gpuName&&caps.gpu?.backend==='amd')gpuName='AMD';}catch{engineOk=false;}
  renderStatus();
 })();
 // ui-polish.js already polls the task list every 8 s (it must keep going in the background
 // to send "done" notifications); reuse its results instead of fetching the same list again.
 // pollJobs stays for the first paint and for LM.refreshStatus right after a submission.
 addEventListener('localmuse:tasks',event=>countRunning(event.detail||{}));
 pollJobs();

 // ---------- Chat view: re-home legacy controls ----------
 const panel=$('.panel',legacyApp),chatBox=$('#chat'),form=$('#chatForm');
 const threadHead=el('div',{class:'lm-thread-head'});
 const drawerToggle=el('button',{type:'button',class:'lm-icon-button lm-drawer-toggle','aria-label':'開啟對話清單',onClick:()=>{const open=!document.body.classList.contains('sidebar-open');document.body.classList.toggle('sidebar-open',open);const sidebar=$('.conversation-sidebar');if(sidebar)sidebar.inert=!open&&matchMedia('(max-width:800px)').matches;}},icon('menu',20));
 const threadTitle=el('h1',{class:'lm-thread-title',text:'新對話'});
 const modelSelect=$('#model'),refresh=$('#refreshModelsBtn');
 const modelWrap=el('label',{class:'lm-model'},el('span',{class:'lm-visually-hidden',text:'聊天模型'}));
 if(modelSelect){modelWrap.append(modelSelect);modelSelect.title='聊天模型';}
 if(refresh){refresh.classList.add('lm-icon-button');refresh.setAttribute('aria-label','重新整理模型清單');modelWrap.append(refresh);}
 threadHead.append(drawerToggle,threadTitle,modelWrap);
 panel.prepend(threadHead);
 const syncTitle=()=>{threadTitle.textContent=$('.conversation-active')?.textContent?.trim()||'新對話';};
 new MutationObserver(syncTitle).observe($('#conversationList'),{childList:true,subtree:true,characterData:true});syncTitle();
 // Picking a conversation closes the drawer on narrow screens.
 $('.conversation-sidebar')?.addEventListener('click',event=>{const b=event.target.closest('button');if(b&&(b.id==='newConversation'||b.parentElement?.firstElementChild===b))document.body.classList.remove('sidebar-open');});
 // Sidebar search (client-side over the loaded titles).
 const search=el('input',{type:'search',class:'lm-input lm-search',placeholder:'搜尋對話','aria-label':'搜尋對話'});
 search.addEventListener('input',()=>{const q=search.value.trim().toLowerCase();for(const row of document.querySelectorAll('.conversation-row'))row.hidden=!!q&&!row.textContent.toLowerCase().includes(q);});
 $('#newConversation')?.after(search);
 const sidebarNote=$('.conversation-sidebar small');if(sidebarNote)sidebarNote.textContent='對話與附件只存在這台電腦';

 // In v2 the chat composer only chats; generation lives on the 創作 page.
 const hint=el('div',{class:'lm-intent',role:'status',hidden:true});
 form.after(hint);
 // Chat and generation share one graphics card, so say so before a message is sent, not after.
 const busyNote=el('div',{class:'lm-intent lm-busy',role:'status',hidden:true}),busyText=el('span');
 busyNote.append(busyText,el('a',{class:'lm-button lm-button-soft',href:'#/library',text:'查看進度'}));
 form.before(busyNote);
 function renderBusy(item){busyNote.hidden=!item;if(item)busyText.textContent='正在生成'+(kindLabel[kinds[item.mode]]||'作品')+'，顯示卡忙碌中，要等它完成才能聊天。';}
 hint.after(el('p',{class:'lm-chat-foot',text:'Enter 送出，Shift + Enter 換行 · 對話只存在這台電腦'}));
 const kinds={'text-image':'image','image-edit':'image','text-video':'video',video:'video',music:'music'};
 const kindLabel={image:'圖片',video:'影片',music:'音樂'};
 function intentEnabled(){return store.get('chat-intent-hint-v1',true)!==false;}
 function updateHint(){
  const text=input.value.trim();hint.replaceChildren();hint.hidden=true;
  if(!text||!intentEnabled()||typeof detectCreationIntent!=='function')return;
  const image=Boolean(selectedFile?.type?.startsWith('image/'));
  let route=detectCreationIntent(text,image);if(route==='chat'&&typeof suggestCreationIntent==='function')route=suggestCreationIntent(text,image)||'chat';
  const kind=kinds[route];if(!kind||!(window.nativeGeneration?.modes||[]).includes(route))return;
  hint.hidden=false;
  hint.append(icon(kind,18),el('span',{text:'這像是要做'+kindLabel[kind]+'。'}),el('button',{type:'button',class:'lm-button lm-button-soft',onClick:()=>{const prompt=input.value.trim();const ref=image?selectedFile:null;input.value='';if(ref){selectedFile=null;fileInput.value='';renderFilePreview();}updateHint();window.LocalMuseCreate?.open({kind,prompt,ref});}},'帶到創作頁'),el('span',{class:'lm-intent-note',text:'或直接按送出，當作一般聊天'}));
 }
 input.addEventListener('input',updateHint);
 new MutationObserver(updateHint).observe($('#filePreview'),{childList:true});
 function forceChat(){if(typeof creationMode!=='undefined'&&creationMode.value!=='chat'){creationMode.value='chat';creationMode.dispatchEvent(new Event('change'));}}
 // Any legacy path that switches the composer to a generation mode (帶入生成…, recipes) is redirected.
 if(typeof creationMode!=='undefined'){
  const previous=creationMode.onchange;
  creationMode.onchange=function(...args){
   const value=creationMode.value,kind=kinds[value];
   if(kind&&window.LocalMuseCreate&&!redirecting){
    redirecting=true;
    const files=Array.isArray(editFiles)&&editFiles.length?editFiles:selectedFile?[selectedFile]:[];
    const prompt=input.value.trim();
    queueMicrotask(()=>{window.LocalMuseCreate.open({kind,prompt,ref:files[0]||null,settings:{mode:value}});input.value='';editFiles=[];selectedFile=null;fileInput.value='';renderEditFiles();renderFilePreview();creationMode.value='chat';previous?.apply(creationMode,args);redirecting=false;updateHint();});
    return;
   }
   return previous?.apply(this,args);
  };
 }
 let redirecting=false;
 try{if(typeof restoreRecipe==='function')restoreRecipe=(id,fallback)=>window.LocalMuseCreate?.openRecipe(id,fallback);}catch{}
 function chatShown(){forceChat();updateHint();setTimeout(()=>chatBox.scrollTo({top:chatBox.scrollHeight}),0);}

 // Old header, toolbars and the generation drawer are superseded by the v2 shell.
 for(const node of [$('.panel > .header'),$('.top-tools-drawer'),$('.composer-drawer'),$('.mode-bar')])node?.classList.add('lm-legacy-hidden');

 // Returns true once the job has stopped, false if the user changed their mind.
 async function stopJob(id,button){
  if(!await askConfirm('要停止這次生成嗎？\n目前的進度不會保留。'))return false;
  const label=button.textContent;button.disabled=true;button.textContent='停止中…';
  try{
   const response=await fetch('/api/video-jobs/'+encodeURIComponent(id)+'/cancel',{method:'POST'});
   if(!response.ok)throw Error((await response.json().catch(()=>({}))).error||'無法停止生成');
   pollJobs();return true;
  }finally{button.disabled=false;button.textContent=label;}
 }

 window.LM={refreshStatus:pollJobs,stopJob,el,$,icon,store,go,registerView,applyTheme,loadTheme,saveTheme,ACCENTS,FONT_SIZES,WIDTHS,kindLabel,get view(){return current;}};
 forceChat();
 const boot=()=>{booted=true;show(routeName());};
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot);else setTimeout(boot,0);
})();
