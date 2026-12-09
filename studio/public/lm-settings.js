// LocalMuse v2 設定: 外觀, 聊天, 語音, 生成, 模型與系統 on one page with a section index.
(()=>{
 'use strict';
 const LM=window.LM;if(!LM)return;
 const {el,store}=LM;
 const page=el('div',{class:'lm-page lm-settings'});
 const index=el('nav',{class:'lm-settings-nav','aria-label':'設定分類'},el('h1',{class:'lm-h1',text:'設定'}));
 const body=el('div',{class:'lm-settings-body'});
 page.append(index,body);
 const sections=[];
 function section(id,title,...children){
  const node=el('section',{class:'lm-card lm-settings-section',id:'lm-set-'+id,'aria-labelledby':'lm-set-'+id+'-h'},el('h2',{class:'lm-h2',id:'lm-set-'+id+'-h',text:title}),...children);
  const link=el('a',{href:'#/settings',class:'lm-settings-link',onClick:event=>{event.preventDefault();node.scrollIntoView({behavior:'smooth',block:'start'});mark(id);}},title);
  sections.push({id,node,link});index.append(link);body.append(node);return node;
 }
 function mark(id){for(const s of sections)s.link.toggleAttribute('aria-current',s.id===id);}

 // 外觀
 const modeGroup=el('div',{class:'lm-theme-modes',role:'group','aria-label':'明暗'});
 const accentGroup=el('div',{class:'lm-swatches',role:'group','aria-label':'主色'});
 const fontValue=el('span',{class:'lm-help'}),widthValue=el('span',{class:'lm-help'});
 const font=el('input',{type:'range',id:'lmFont',min:'0',max:'4',step:'1'}),width=el('input',{type:'range',id:'lmWidth',min:'1',max:'3',step:'1'});
 const FONT_NAMES=['較小','小','標準','大','特大'],WIDTH_NAMES={1:'窄',2:'適中',3:'寬'};
 function renderTheme(){
  const theme=LM.loadTheme();
  modeGroup.replaceChildren(...[['light','淺色','lm-preview-light'],['dark','深色','lm-preview-dark'],['system','跟隨系統','lm-preview-system']].map(([id,label,cls])=>el('button',{type:'button',class:'lm-option lm-theme-mode','aria-pressed':String(theme.mode===id),onClick:()=>{LM.saveTheme({mode:id});renderTheme();}},el('span',{class:'lm-theme-preview '+cls}),label)));
  accentGroup.replaceChildren(...Object.entries(LM.ACCENTS).map(([id,a])=>el('button',{type:'button',class:'lm-option lm-swatch','aria-pressed':String(theme.accent===id),onClick:()=>{LM.saveTheme({accent:id});renderTheme();}},el('span',{class:'lm-swatch-dot',style:{background:document.documentElement.dataset.lmTheme==='dark'?a.dark:a.light}}),a.name)));
  font.value=String(theme.font);fontValue.textContent=FONT_NAMES[theme.font]||'標準';
  width.value=String(theme.width);widthValue.textContent=WIDTH_NAMES[theme.width]||'適中';
 }
 font.addEventListener('input',()=>{LM.saveTheme({font:Number(font.value)});renderTheme();});
 width.addEventListener('input',()=>{LM.saveTheme({width:Number(width.value)});renderTheme();});
 section('look','外觀',
  el('fieldset',{class:'lm-fieldset'},el('legend',{class:'lm-label',text:'明暗'}),modeGroup),
  el('fieldset',{class:'lm-fieldset'},el('legend',{class:'lm-label',text:'主色'}),accentGroup),
  el('div',{class:'lm-two'},
   el('div',{class:'lm-field'},el('div',{class:'lm-row-between'},el('label',{class:'lm-label',for:'lmFont',text:'文字大小'}),fontValue),font),
   el('div',{class:'lm-field'},el('div',{class:'lm-row-between'},el('label',{class:'lm-label',for:'lmWidth',text:'對話寬度'}),widthValue),width)));
 renderTheme();

 // 聊天 / 語音: re-home the legacy dialogs so their logic keeps working.
 function adopt(titleId){
  const dialog=document.getElementById(titleId)?.closest('dialog');if(!dialog)return el('p',{class:'lm-help',text:'無法載入這組設定'});
  dialog.classList.add('settings-embedded','lm-embedded');dialog.setAttribute('open','');dialog.removeAttribute('role');
  dialog.querySelector('h2')?.classList.add('lm-visually-hidden');
  dialog.querySelectorAll('[data-close],[data-cancel],.appearance-heading button').forEach(b=>b.hidden=true);
  return dialog;
 }
 section('chat','聊天',adopt('languageTitle'));
 section('speech','語音',el('p',{class:'lm-help',text:'朗讀 AI 回覆時使用的聲音與速度。'}),adopt('speechTitle'));

 // 生成
 function toggle(key,fallback,title,help,onEnable){
  const box=el('input',{type:'checkbox'});const raw=(()=>{try{return localStorage.getItem(key);}catch{return null;}})();box.checked=raw===null?!!fallback:raw==='on'||raw==='true';
  box.addEventListener('change',async()=>{if(box.checked&&onEnable&&!(await onEnable())){box.checked=false;return;}try{localStorage.setItem(key,key==='generation-notify-v1'?(box.checked?'on':'off'):String(box.checked));}catch{}});
  return el('label',{class:'lm-switch'},el('span',{},el('span',{class:'lm-label',text:title}),el('span',{class:'lm-help',text:help})),box);
 }
 section('gen','生成',
  toggle('generation-notify-v1',false,'完成時通知我','切到其他視窗時，生成完成會跳出系統通知',async()=>{
   if(!('Notification' in window))return false;
   if(Notification.permission==='granted')return true;
   return (await Notification.requestPermission())==='granted';
  }),
  toggle('chat-intent-hint-v1',true,'在聊天裡偵測畫圖、做音樂的需求','偵測到時提供「帶到創作頁」，不會自動開始生成'));

 // 模型與系統
 const gpuCard=el('div',{class:'lm-sys-card'},el('span',{class:'lm-help',text:'顯示卡'}),el('span',{class:'lm-label',text:'讀取中…'}));
 const modelCard=el('div',{class:'lm-sys-card'},el('span',{class:'lm-help',text:'本機模型'}),el('span',{class:'lm-label',text:'讀取中…'}));
 section('sys','模型與系統',el('div',{class:'lm-two'},gpuCard,modelCard));
 function legacyButton(text){return [...document.querySelectorAll('button')].find(b=>b.textContent.trim()===text);}
 async function loadSystem(){
  try{
   const data=await (await fetch('/api/admin/resources')).json();
   const gpu=data.gpu?.devices?.[0];
   const children=[el('span',{class:'lm-help',text:'顯示卡'})];
   if(gpu){const bar=el('progress',{max:String(gpu.total),value:String(gpu.used)});children.push(el('span',{class:'lm-label',text:gpu.name}),bar,el('span',{class:'lm-help',text:'顯存 '+(gpu.used/1024).toFixed(1)+' / '+(gpu.total/1024).toFixed(0)+' GB · 使用率 '+gpu.util+'%'+(gpu.temperature!=null?' · '+gpu.temperature+'°C':'')}));}
   else children.push(el('span',{class:'lm-label',text:'沒有偵測到獨立顯示卡'}),el('span',{class:'lm-help',text:'聊天仍可使用；圖片、影片、音樂生成需要 NVIDIA 或 AMD 顯示卡。'}));
   if(data.memory)children.push(el('span',{class:'lm-help',text:'系統記憶體可用 '+(data.memory.free/1073741824).toFixed(1)+' / '+(data.memory.total/1073741824).toFixed(0)+' GB'}));
   const release=el('button',{type:'button',class:'lm-button',disabled:data.releasing},'釋放聊天模型');
   release.onclick=async()=>{release.disabled=true;release.textContent='釋放中…';try{const r=await fetch('/api/admin/resources/release',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({target:'ollama'})});if(!r.ok)throw Error();release.textContent='已釋放';setTimeout(loadSystem,1500);}catch{release.disabled=false;release.textContent='釋放失敗，再試一次';}};
   children.push(el('div',{class:'lm-actions'},release,el('a',{class:'lm-button',href:'/resources.html',target:'_blank',rel:'noopener',text:'資源監控'})));
   gpuCard.replaceChildren(...children);
  }catch{gpuCard.replaceChildren(el('span',{class:'lm-help',text:'顯示卡'}),el('span',{class:'lm-label',text:'讀取失敗'}));}
  try{
   const data=await (await fetch('/api/local-models')).json();const models=(data.models||[]).filter(m=>m.ready);
   const bytes=models.reduce((n,m)=>n+(m.bytes||0),0);
   const groups={};for(const m of models){const k=/文字/.test(m.kind)?'聊天':/圖片/.test(m.kind)?'圖片':/影片/.test(m.kind)?'影片':/音樂/.test(m.kind)?'音樂':'其他';groups[k]=(groups[k]||0)+1;}
   const open=legacyButton('本機模型');
   modelCard.replaceChildren(el('span',{class:'lm-help',text:'本機模型'}),el('span',{class:'lm-label',text:models.length+' 個 · 已安裝約 '+(bytes/1e9).toFixed(1)+' GB'}),
    el('span',{class:'lm-help',text:Object.entries(groups).map(([k,n])=>k+' '+n+' 個').join('，')}),
    open?el('button',{type:'button',class:'lm-link',onClick:()=>open.click()},'查看與管理模型'):null);
  }catch{modelCard.replaceChildren(el('span',{class:'lm-help',text:'本機模型'}),el('span',{class:'lm-label',text:'讀取失敗'}));}
 }
 mark('look');
 const spy=new IntersectionObserver(entries=>{const visible=entries.filter(e=>e.isIntersecting).sort((x,y)=>x.boundingClientRect.top-y.boundingClientRect.top)[0];if(visible)mark(visible.target.id.replace('lm-set-',''));},{rootMargin:'-80px 0px -60% 0px'});
 for(const s of sections)spy.observe(s.node);
 LM.registerView('settings',page,()=>{renderTheme();loadSystem();});
})();
