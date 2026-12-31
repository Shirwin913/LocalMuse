// LocalMuse v2 創作頁: one form for image / video / music, a result card, and recent works.
// Jobs go to a dedicated "創作紀錄" conversation so chatting is never blocked by a running job.
(()=>{
 'use strict';
 const LM=window.LM;if(!LM)return;
 const {el,icon,store}=LM;
 const CONV_KEY='create-conversation-v1',DRAFT_KEY='create-draft-v1';
 const RATIOS={'1:1':'1:1 (Square)','3:2':'3:2 (Photo)','2:3':'2:3 (Portrait Photo)','4:3':'4:3 (Standard)','3:4':'3:4 (Portrait Standard)','16:9':'16:9 (Widescreen)','9:16':'9:16 (Portrait Widescreen)','21:9':'21:9 (Ultrawide)'};
 const RATIO_TILES=[['1:1','方形'],['3:2','照片'],['16:9','寬螢幕'],['9:16','直式']];
 const STYLES={image:['水彩','水墨','寫實照片','日系動畫','油畫','3D 卡通'],video:['電影感','慢動作','空拍鏡頭','手持鏡頭'],music:['Lo-fi','鋼琴','流行','電子','管弦樂','爵士']};
 const LABEL={image:'圖片',video:'影片',music:'音樂'};
 const errorText=raw=>{if(typeof describeGenerationError!=='function')return String(raw||'未知錯誤');const d=describeGenerationError(raw);return d.title+(d.hint?'：'+d.hint:'');};
 const PROMPT_LABEL={image:'描述你想要的畫面',video:'描述畫面、動作與鏡頭',music:'描述曲風、樂器與氣氛'};
 const PLACEHOLDER={image:'例：一隻穿著黃色雨衣的橘貓，坐在下雨的窗邊，溫暖的燈光，插畫風格',video:'例：紙船漂在平靜的池塘上，微風吹起漣漪，鏡頭慢慢推近',music:'例：輕柔的 lo-fi 鋼琴，雨天窗邊，適合讀書'};
 const MODE_KIND={'text-image':'image','image-edit':'image','text-video':'video',video:'video',music:'music'};
 const RATIO_FROM_VALUE=Object.fromEntries(Object.entries(RATIOS).map(([k,v])=>[v,k]));

 let caps=window.nativeGeneration||null;
 const state={kind:'image',imageQuality:'fine',videoQuality:'fast',ratio:{image:'1:1',video:'16:9'},seconds:3,output:'source',wan:false,imageMethod:'transform',
  musicModel:'heartmula',duration:60,ending:'none',lyrics:'',seed:'',ref:null,refUrl:null,job:null,last:null,lastForm:null};
 Object.assign(state,pick(store.get(DRAFT_KEY,{}),['kind','imageQuality','videoQuality','ratio','seconds','output','musicModel','duration','ending']));
 function pick(source,keys){const out={};for(const key of keys)if(source&&source[key]!=null)out[key]=source[key];return out;}
 function saveDraft(){store.set(DRAFT_KEY,pick(state,['kind','imageQuality','videoQuality','ratio','seconds','output','musicModel','duration','ending']));}

 // ---------- Layout ----------
 const page=el('div',{class:'lm-page lm-create'});
 const form=el('form',{class:'lm-card lm-create-form','aria-labelledby':'lmCreateTitle',novalidate:true});
 const side=el('section',{class:'lm-create-side','aria-label':'作品'});
 page.append(form,side);

 const kindGroup=el('div',{class:'lm-kind',role:'group','aria-label':'作品類型'});
 const kindButtons={};
 for(const kind of ['image','video','music']){kindButtons[kind]=el('button',{type:'button',class:'lm-option','aria-pressed':'false',onClick:()=>setKind(kind)},icon(kind,20),el('span',{text:LABEL[kind]}));kindGroup.append(kindButtons[kind]);}
 const promptLabel=el('label',{class:'lm-label',for:'lmPrompt'});
 const prompt=el('textarea',{id:'lmPrompt',class:'lm-textarea',rows:'4',maxlength:'12000'});
 const styleRow=el('div',{class:'lm-style-row'});
 const refBlock=el('div',{class:'lm-field'});
 const refFile=el('input',{type:'file',accept:'image/png,image/jpeg,image/webp',hidden:true});
 const refDrop=el('button',{type:'button',class:'lm-drop'});
 const refPreview=el('div',{class:'lm-ref',hidden:true});
 const refMethod=el('div',{class:'lm-segment lm-ref-method',role:'group','aria-label':'參考方式',hidden:true});
 const refNote=el('p',{class:'lm-help',hidden:true});
 refBlock.append(el('span',{class:'lm-label'},'參考圖',el('span',{class:'lm-optional',text:'選填'})),refDrop,refPreview,refMethod,refNote,refFile);
 const ratioBlock=el('div',{class:'lm-field'},el('span',{class:'lm-label',text:'比例'}));
 const ratioGroup=el('div',{class:'lm-ratios',role:'group','aria-label':'比例'});ratioBlock.append(ratioGroup);
 const qualityBlock=el('div',{class:'lm-field'},el('span',{class:'lm-label',text:'品質'}));
 const qualityGroup=el('div',{class:'lm-qualities',role:'group','aria-label':'品質'});qualityBlock.append(qualityGroup);
 const outputBlock=el('div',{class:'lm-field',hidden:true});
 const lengthBlock=el('div',{class:'lm-field'});
 const lyricsBlock=el('div',{class:'lm-field'});
 const advanced=el('details',{class:'lm-advanced'});
 const submit=el('button',{type:'submit',class:'lm-button lm-button-primary lm-button-big'});
 const submitNote=el('span',{class:'lm-help'});
 const formNotice=el('div',{class:'lm-notice',role:'alert',hidden:true});
 form.append(
  el('div',{class:'lm-create-head'},el('h1',{id:'lmCreateTitle',class:'lm-h1',text:'要做什麼？'}),kindGroup),
  el('div',{class:'lm-field'},promptLabel,prompt,styleRow),
  refBlock,ratioBlock,qualityBlock,outputBlock,lengthBlock,lyricsBlock,advanced,formNotice,
  el('div',{class:'lm-submit-row'},submit,submitNote));

 // Result + recent
 const result=el('article',{class:'lm-result lm-card','aria-live':'polite'});
 const recentGrid=el('div',{class:'lm-recent-grid'});
 const recent=el('div',{class:'lm-recent'},el('div',{class:'lm-row-between'},el('h2',{class:'lm-h2',text:'最近的作品'}),el('a',{class:'lm-link',href:'#/library',text:'打開作品庫'})),recentGrid);
 side.append(result,recent);

 // ---------- Helpers ----------
 const has=(list,value)=>!caps||(caps[list]||[]).includes(value);
 const modeAvailable=mode=>!caps||(caps.modes||[]).includes(mode);
 function currentMode(){if(state.kind==='image')return state.ref?'image-edit':'text-image';if(state.kind==='video')return state.ref?'video':'text-video';return 'music';}
 function videoOptions(){
  const h3=has('videoModels','minimax-h3');
  const list=[];
  if(h3&&has('h3Profiles','turbo'))list.push({id:'fast',title:'快速',sub:'約 4 分鐘 · H3 Turbo',model:'minimax-h3',profile:'turbo',quality:'standard'});
  if(h3)list.push({id:'standard',title:'標準',sub:'約 6 分鐘 · H3 原始流程',model:'minimax-h3',profile:'original',quality:'standard'});
  if(h3&&(caps?.h3QualityOptions||[]).includes('480p'))list.push({id:'high',title:'高畫質',sub:'約 10 分鐘 · 480p，可放大到 1080p',model:'minimax-h3',profile:'original',quality:'480p',textOnly:true});
  if(!h3||state.wan)list.push({id:'wan',title:'Wan',sub:'約 5 分鐘 · 無音訊',model:'wan',profile:'original',quality:'standard'});
  return list;
 }
 function imageOptions(){
  const list=[{id:'fast',title:'快速',sub:'約 40 秒 · SDXL Turbo',model:'sdxl-turbo'}];
  if(has('imageModels','qwen-image-2.1'))list.push({id:'fine',title:'細緻',sub:'約 45 秒 · Qwen Image 2.1',model:'qwen-image-2.1'});
  return list;
 }
 function chosen(list,id){return list.find(o=>o.id===id&&!o.disabled)||list.find(o=>!o.disabled)||list[0];}
 function musicLimits(){return state.musicModel==='minimax'?[5,300]:[10,180];}
 function formatSeconds(s){s=Math.round(s);return s<60?s+' 秒':Math.floor(s/60)+' 分'+(s%60?' '+(s%60)+' 秒':'鐘');}
 function estimate(){
  if(state.kind==='image')return chosen(imageOptions(),state.imageQuality).model==='sdxl-turbo'?40:45;
  if(state.kind==='video'){const id=chosen(videoOptions(),state.videoQuality).id;return {fast:240,standard:360,high:600,wan:300}[id]||300;}
  return state.musicModel==='heartmula'?45+1.8*state.duration:60+1.2*state.duration;
 }
 function note(text,tone){formNotice.hidden=!text;formNotice.textContent=text||'';if(tone)formNotice.dataset.tone=tone;else delete formNotice.dataset.tone;}

 // ---------- Render ----------
 function setKind(kind){if(!LABEL[kind])return;if(state.kind!==kind)state.seed='';state.kind=kind;if(kind==='music')clearRef();saveDraft();render();}
 function render(){
  const kind=state.kind,mode=currentMode();
  for(const [key,button] of Object.entries(kindButtons)){button.setAttribute('aria-pressed',String(key===kind));const ok=key==='music'?modeAvailable('music'):key==='video'?modeAvailable('text-video')||modeAvailable('video'):modeAvailable('text-image');button.disabled=!ok;button.title=ok?'':'這台電腦尚未安裝'+LABEL[key]+'模型';}
  promptLabel.textContent=PROMPT_LABEL[kind];prompt.placeholder=PLACEHOLDER[kind];
  styleRow.replaceChildren(el('span',{class:'lm-help',text:'加入風格：'}),...STYLES[kind].map(word=>el('button',{type:'button',class:'lm-chip',onClick:()=>addStyle(word)},word)));
  // Reference image
  refBlock.hidden=kind==='music'||(kind==='video'&&!modeAvailable('video'))||(kind==='image'&&!modeAvailable('image-edit'));
  refDrop.replaceChildren(icon('plus',18),el('span',{text:kind==='video'?'加入一張圖，讓它動起來':'拖入圖片，或從作品庫挑一張'}));
  refDrop.hidden=!!state.ref;refPreview.hidden=!state.ref;
  const methods=kind==='image'&&state.ref&&has('imageMethods','reference');
  refMethod.hidden=!methods;
  if(methods)refMethod.replaceChildren(...[['transform','以這張圖修改'],['reference','參考風格重畫']].map(([id,label])=>el('button',{type:'button','aria-pressed':String(state.imageMethod===id),onClick:()=>{state.imageMethod=id;render();}},label)));
  refNote.hidden=!(kind==='video'&&state.ref);refNote.textContent='用圖片做影片時，長度固定為 1 秒，比例會跟著原圖。';
  // Ratio
  ratioBlock.hidden=kind==='music'||(kind==='video'&&!!state.ref);
  const vOpt=kind==='video'?chosen(videoOptions(),state.videoQuality):null;
  const lock16=vOpt?.quality==='480p';
  ratioGroup.replaceChildren(...RATIO_TILES.map(([value,name])=>{
   const current=(state.ratio[kind]||'1:1')===value,[w,h]=value.split(':').map(Number),scale=22/Math.max(w,h);
   const button=el('button',{type:'button',class:'lm-option lm-ratio','aria-pressed':String(current),disabled:lock16&&value!=='16:9',title:lock16&&value!=='16:9'?'高畫質目前只支援 16:9':null,onClick:()=>{state.ratio[kind]=value;saveDraft();render();}},
    el('span',{class:'lm-ratio-shape',style:{width:Math.round(w*scale)+'px',height:Math.round(h*scale)+'px'}}),el('span',{text:name+' '+value}));
   return button;
  }));
  if(lock16)state.ratio.video='16:9';
  // Quality
  qualityBlock.hidden=kind==='music';
  if(kind!=='music'){
   let list=kind==='image'?imageOptions():videoOptions();
   if(kind==='video')list=list.map(o=>({...o,disabled:o.textOnly&&!!state.ref}));
   const pickId=chosen(list,kind==='image'?state.imageQuality:state.videoQuality).id;
   qualityGroup.style.setProperty('--cols',String(Math.min(list.length,3)));
   qualityGroup.replaceChildren(...list.map(o=>el('button',{type:'button',class:'lm-option lm-quality','aria-pressed':String(o.id===pickId),disabled:o.disabled,title:o.disabled?'高畫質只支援文字生成影片':null,onClick:()=>{if(kind==='image')state.imageQuality=o.id;else state.videoQuality=o.id;saveDraft();render();}},el('span',{class:'lm-quality-title',text:o.title}),el('span',{class:'lm-help',text:o.sub}))));
  }
  // High quality output size
  outputBlock.hidden=!lock16;
  if(lock16){
   outputBlock.replaceChildren(el('span',{class:'lm-label',text:'輸出尺寸'}),el('div',{class:'lm-segment',role:'group','aria-label':'輸出尺寸'},...[['source','原生 480p'],['720p','放大到 720p'],['1080p','放大到 1080p']].map(([id,label])=>el('button',{type:'button','aria-pressed':String(state.output===id),onClick:()=>{state.output=id;saveDraft();render();}},label))),el('p',{class:'lm-help',text:'放大由電腦處理器完成，會多花幾分鐘；原始 480p 檔案也會保留。'}));
  }
  // Length
  lengthBlock.hidden=kind==='image';
  if(kind==='video'){
   const max=state.ref?1:3;state.seconds=Math.min(max,Math.max(1,Number(state.seconds)||3));
   lengthBlock.replaceChildren(el('span',{class:'lm-label',text:'長度'}),el('div',{class:'lm-segment',role:'group','aria-label':'影片長度'},...[1,2,3].map(s=>el('button',{type:'button','aria-pressed':String(state.seconds===s),disabled:s>max,onClick:()=>{state.seconds=s;saveDraft();render();}},s+' 秒'))));
  }else if(kind==='music'){
   const models=[['heartmula','HeartMuLa','歌聲與伴奏，10 秒–3 分鐘'],['minimax','MiniMax','較長的曲子，5 秒–5 分鐘']].filter(([id])=>has('musicModels',id));
   if(!models.some(([id])=>id===state.musicModel)&&models[0])state.musicModel=models[0][0];
   const [min,max]=musicLimits();state.duration=Math.min(max,Math.max(min,Number(state.duration)||60));
   const value=el('span',{class:'lm-help',text:formatSeconds(state.duration)});
   const range=el('input',{type:'range',id:'lmDuration',min:String(min),max:String(max),step:'5',value:String(state.duration),'aria-describedby':'lmDurationValue'});
   value.id='lmDurationValue';
   range.addEventListener('input',()=>{state.duration=Number(range.value);value.textContent=formatSeconds(state.duration);updateSubmit();});
   range.addEventListener('change',saveDraft);
   lengthBlock.replaceChildren(
    models.length>1?el('div',{class:'lm-field'},el('span',{class:'lm-label',text:'音樂模型'}),el('div',{class:'lm-qualities',style:{'--cols':'2'},role:'group','aria-label':'音樂模型'},...models.map(([id,title,sub])=>el('button',{type:'button',class:'lm-option lm-quality','aria-pressed':String(state.musicModel===id),onClick:()=>{state.musicModel=id;saveDraft();render();}},el('span',{class:'lm-quality-title',text:title}),el('span',{class:'lm-help',text:sub}))))):null,
    el('div',{class:'lm-row-between'},el('label',{class:'lm-label',for:'lmDuration',text:'長度'}),value),range);
  }
  // Lyrics
  lyricsBlock.hidden=kind!=='music';
  if(kind==='music'&&!lyricsBlock.firstChild){
   const lyrics=el('textarea',{id:'lmLyrics',class:'lm-textarea',rows:'4',maxlength:'12000',placeholder:'留空就是純音樂。可用 [verse]、[chorus] 標記段落'});
   lyrics.value=state.lyrics;lyrics.addEventListener('input',()=>state.lyrics=lyrics.value);
   lyricsBlock.append(el('label',{class:'lm-label',for:'lmLyrics'},'歌詞',el('span',{class:'lm-optional',text:'選填'})),lyrics);
  }
  renderAdvanced();updateSubmit();
 }
 function renderAdvanced(){
  const kind=state.kind,open=advanced.open;
  const seed=el('input',{id:'lmSeed',class:'lm-input',inputmode:'numeric',placeholder:'留空＝每次隨機',value:state.seed});
  seed.addEventListener('input',()=>state.seed=seed.value.replace(/\D/g,''));
  const rows=[el('div',{class:'lm-field'},el('label',{class:'lm-label',for:'lmSeed',text:'種子'}),seed,el('span',{class:'lm-help',text:'相同的種子和設定，會得到接近的結果。'}))];
  if(kind==='image'||kind==='video'&&!state.ref){
   const select=el('select',{id:'lmRatioMore',class:'lm-select'},...Object.keys(RATIOS).map(r=>el('option',{value:r,text:r})));
   select.value=state.ratio[kind]||'1:1';select.addEventListener('change',()=>{state.ratio[kind]=select.value;saveDraft();render();});
   if(!(kind==='video'&&chosen(videoOptions(),state.videoQuality).quality==='480p'))rows.push(el('div',{class:'lm-field'},el('label',{class:'lm-label',for:'lmRatioMore',text:'其他比例'}),select));
  }
  if(kind==='video'&&has('videoModels','minimax-h3')&&has('videoModels','wan')){
   rows.push(el('label',{class:'lm-switch'},el('span',{},el('span',{class:'lm-label',text:'顯示 Wan 模型'}),el('span',{class:'lm-help',text:'舊的影片模型，不含音訊'})),(()=>{const c=el('input',{type:'checkbox'});c.checked=state.wan;c.onchange=()=>{state.wan=c.checked;if(!c.checked&&state.videoQuality==='wan')state.videoQuality='fast';render();};return c;})()));
  }
  if(kind==='music'){
   rows.push(el('div',{class:'lm-field'},el('span',{class:'lm-label',text:'結尾'}),el('div',{class:'lm-segment',role:'group','aria-label':'音樂結尾'},...[['none','自然結束'],['fade8','淡出 8 秒'],['fade12','淡出 12 秒']].map(([id,label])=>el('button',{type:'button','aria-pressed':String(state.ending===id),onClick:()=>{state.ending=id;saveDraft();renderAdvanced();}},label)))));
  }
  advanced.replaceChildren(el('summary',{text:kind==='music'?'進階設定：種子、結尾':kind==='video'?'進階設定：種子、比例、模型':'進階設定：種子、其他比例'}),el('div',{class:'lm-advanced-body'},...rows));
  advanced.open=open;
 }
 function updateSubmit(){
  const running=state.job&&!['done','error'].includes(state.job.status);
  submit.textContent=running?'生成中…':'生成'+LABEL[state.kind];submit.disabled=!!running;
  submitNote.textContent=running?'完成後會顯示在作品區，這段時間不能聊天':'按下後約 '+formatSeconds(estimate())+'完成，這段時間不能聊天';
 }
 function addStyle(word){const value=prompt.value.trim();if(value.includes(word))return;prompt.value=value?value.replace(/[，,。\s]+$/,'')+'，'+word:word;prompt.focus();}

 // ---------- Reference image ----------
 function setRef(file){
  if(!file)return clearRef();
  if(!['image/png','image/jpeg','image/webp'].includes(file.type)){note('參考圖只支援 JPG、PNG 或 WebP','error');return;}
  if(file.size>10*1024*1024){note('參考圖請小於 10 MB','error');return;}
  if(state.refUrl)URL.revokeObjectURL(state.refUrl);
  state.ref=file;state.refUrl=URL.createObjectURL(file);note('');
  if(state.kind==='video'){state.seconds=1;if(state.videoQuality==='high')state.videoQuality='standard';}
  refPreview.replaceChildren(el('img',{src:state.refUrl,alt:'參考圖：'+file.name}),el('div',{class:'lm-ref-meta'},el('span',{class:'lm-ref-name',text:file.name}),el('span',{class:'lm-help',text:Math.max(1,Math.round(file.size/1024))+' KB'})),el('button',{type:'button',class:'lm-button',onClick:()=>{clearRef();render();}},'移除'));
  render();
 }
 function clearRef(){if(state.refUrl)URL.revokeObjectURL(state.refUrl);state.ref=null;state.refUrl=null;refFile.value='';refPreview.replaceChildren();}
 refDrop.addEventListener('click',()=>refFile.click());
 refFile.addEventListener('change',()=>setRef(refFile.files[0]));
 for(const target of [refDrop,form]){
  target.addEventListener('dragover',event=>{if([...event.dataTransfer.types].includes('Files')){event.preventDefault();refDrop.classList.add('lm-drop-over');}});
  target.addEventListener('dragleave',()=>refDrop.classList.remove('lm-drop-over'));
  target.addEventListener('drop',event=>{const file=event.dataTransfer.files?.[0];refDrop.classList.remove('lm-drop-over');if(!file)return;event.preventDefault();if(state.kind==='music')setKind('image');setRef(file);});
 }
 prompt.addEventListener('paste',event=>{const file=[...event.clipboardData.files].find(f=>f.type.startsWith('image/'));if(file&&state.kind!=='music'){event.preventDefault();setRef(file);}});
 async function fileFromMessage(id,name){const response=await fetch('/api/attachments/'+id+'?preview=1');if(!response.ok)throw Error('讀取圖片失敗，可能已被刪除');const blob=await response.blob();const ext={'image/png':'png','image/jpeg':'jpg','image/webp':'webp'}[blob.type]||'png';return new File([blob],name||('localmuse-'+id+'.'+ext),{type:blob.type});}

 // ---------- Conversation for creations ----------
 async function conversationId(){
  let id=store.get(CONV_KEY,null);
  if(id){const ok=await fetch('/api/conversations/'+id).then(r=>r.ok).catch(()=>false);if(ok)return id;}
  const created=await (await fetch('/api/conversations',{method:'POST'})).json();
  id=created.id;store.set(CONV_KEY,id);
  await fetch('/api/conversations/'+id,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({title:'創作紀錄'})}).catch(()=>{});
  try{typeof refreshConversations==='function'&&refreshConversations();}catch{}
  return id;
 }

 // ---------- Submit ----------
 function buildForm(conv){
  const kind=state.kind,mode=currentMode(),text=prompt.value.trim();
  if(!text)throw Error(kind==='music'?'請先描述想要的曲風或氣氛':'請先描述想要的內容');
  if(!modeAvailable(mode))throw Error('這台電腦還不能做這種生成，請到「設定 › 模型與系統」確認模型');
  const body=new FormData();
  body.append('conversationId',conv);body.append('text',text);body.append('mode',mode);
  if(state.seed)body.append('seed',state.seed);
  if(kind==='image'){
   const option=chosen(imageOptions(),state.imageQuality);
   body.append('imageModel',option.model);body.append('ratio',RATIOS[state.ratio.image]||RATIOS['1:1']);body.append('megapixels','1');body.append('seconds','1');
   if(state.ref){body.append('file',state.ref);body.append('imageMethod',has('imageMethods','reference')?state.imageMethod:'transform');}
   return {body,meta:option.title+' · '+option.sub.split(' · ')[1]+' · '+(state.ref?'參考圖':(state.ratio.image||'1:1'))};
  }
  if(kind==='video'){
   const option=chosen(videoOptions().map(o=>({...o,disabled:o.textOnly&&!!state.ref})),state.videoQuality);
   body.append('videoModel',option.model);body.append('h3Profile',option.profile);body.append('h3Quality',option.quality);
   body.append('h3OutputResolution',option.quality==='480p'?state.output:'source');
   body.append('seconds',String(state.ref?1:state.seconds));body.append('megapixels','0.5');
   body.append('ratio',option.quality==='480p'?RATIOS['16:9']:state.ref?RATIOS['3:2']:(RATIOS[state.ratio.video]||RATIOS['16:9']));
   if(state.ref)body.append('file',state.ref);
   return {body,meta:option.sub.split(' · ')[1]+' · '+(state.ref?1:state.seconds)+' 秒'};
  }
  body.append('musicModel',state.musicModel);body.append('musicProfile','global-euler');body.append('duration',String(state.duration));body.append('lyrics',state.lyrics||'');body.append('musicEnding',state.ending);body.append('seconds','3');
  return {body,meta:(state.musicModel==='heartmula'?'HeartMuLa':'MiniMax')+' · '+formatSeconds(state.duration)};
 }
 async function send(built){
  note('');
  const response=await fetch('/api/video-jobs',{method:'POST',body:built.body});
  const data=await response.json().catch(()=>({}));
  if(!response.ok)throw Error(response.status===409?'已經有一項作品在生成中，完成後再試；可到作品庫查看進度':data.error||'送出失敗');
  state.lastForm=built;
  state.job={id:data.id,status:'queued',kind:state.kind,mode:built.body.get('mode'),prompt:built.body.get('text'),meta:built.meta,started:Date.now(),conversation:built.body.get('conversationId')};
  renderRunning();updateSubmit();poll();LM.refreshStatus?.();
 }
 form.addEventListener('submit',async event=>{
  event.preventDefault();if(submit.disabled)return;
  submit.disabled=true;
  try{const conv=await conversationId();await send(buildForm(conv));}
  catch(error){note(error.message||String(error),'error');updateSubmit();}
 });
 async function regenerate(){
  if(!state.lastForm){
   // After a page reload only the recipe saved on the server is left.
   const job=state.job;if(!job||!await openRecipe(job.id,{mode:job.mode,prompt:job.prompt}))return;
   state.seed='';renderAdvanced();note('');form.requestSubmit();return;
  }
  const body=new FormData();
  for(const [key,value] of state.lastForm.body.entries())if(key!=='seed')body.append(key,value);
  try{await send({body,meta:state.lastForm.meta});}catch(error){showResultError(error.message);}
 }

 // ---------- Polling ----------
 let pollTimer=null;
 async function poll(){
  clearTimeout(pollTimer);const job=state.job;if(!job||['done','error'].includes(job.status))return;
  try{
   const jobs=await (await fetch('/api/video-jobs?conversation='+encodeURIComponent(job.conversation))).json();
   const fresh=jobs.find(j=>j.id===job.id);
   if(fresh){Object.assign(job,{status:fresh.status,error:fresh.error,progress:fresh.progress,message_id:fresh.message_id});}
  }catch{}
  if(job.status==='done'){finished(job);return;}
  if(job.status==='error'){failed(job);return;}
  renderRunning();pollTimer=setTimeout(poll,2000);
 }
 function notify(title,body){
  try{if((()=>{try{return localStorage.getItem('generation-notify-v1')==='on';}catch{return false;}})()&&document.hidden&&'Notification' in window&&Notification.permission==='granted')new Notification(title,{body});}catch{}
 }
 function finished(job){
  LM.refreshStatus?.();
  updateSubmit();showWork({kind:job.kind,message_id:job.message_id,prompt:job.prompt,meta:job.meta,id:job.id,fresh:true});
  notify('LocalMuse：'+LABEL[job.kind]+'完成了',job.prompt.slice(0,60));loadRecent();
 }
 function failed(job){
  LM.refreshStatus?.();
  updateSubmit();
  if(job.error==='已停止生成'){
   result.replaceChildren(el('div',{class:'lm-result-body'},el('h2',{class:'lm-h2',text:'已停止生成'}),el('p',{class:'lm-help',text:'這次的進度沒有保留。'}),
    el('div',{class:'lm-actions'},el('button',{type:'button',class:'lm-button lm-button-primary',onClick:regenerate},'重新生成'))));
   return;
  }
  result.replaceChildren(el('div',{class:'lm-result-body'},el('h2',{class:'lm-h2',text:'這次沒有完成'}),el('p',{class:'lm-notice',text:errorText(job.error)}),
   el('div',{class:'lm-actions'},el('button',{type:'button',class:'lm-button lm-button-primary',onClick:regenerate},'再試一次'),el('a',{class:'lm-button',href:'#/settings',text:'查看系統狀態'}))));
  result.querySelector('.lm-notice').dataset.tone='error';
  notify('LocalMuse：生成沒有完成',job.prompt.slice(0,60));
 }
 function showResultError(text){note(text,'error');}
 // The card is built once per job and then only updated, so the stop button stays clickable
 // while the progress refreshes every two seconds.
 let runningCard=null;
 function buildRunning(job){
  const bar=el('progress',{max:'100'}),status=el('span',{class:'lm-help'});
  const stop=el('button',{type:'button',class:'lm-button'},'停止生成');
  stop.onclick=async()=>{try{if(await LM.stopJob(job.id,stop))poll();}catch(error){note(error.message,'error');poll();}};
  const card=el('div',{class:'lm-running'},
   el('div',{class:'lm-running-art'},icon(job.kind,40)),
   el('div',{class:'lm-result-body'},el('h2',{class:'lm-h2',text:'正在生成'+LABEL[job.kind]}),el('p',{class:'lm-prompt-text',text:job.prompt}),bar,status,
    el('span',{class:'lm-help',text:'可以先去看作品庫或關掉這頁，完成後會收進作品庫。顯示卡忙碌中，要等它完成才能聊天。'}),
    el('div',{class:'lm-actions'},stop)));
  runningCard={id:job.id,card,bar,status};result.replaceChildren(card);
 }
 function renderRunning(){
  const job=state.job,p=job.progress,percent=p&&p.max?Math.min(100,Math.round(p.value/p.max*100)):null;
  const elapsed=(Date.now()-job.started)/1000,total=estimate();
  const remain=percent!=null&&percent>3?elapsed*(100-percent)/percent:Math.max(5,total-elapsed);
  const stage=p?.stage?String(p.stage):job.status==='queued'||job.status==='submitting'?'準備模型中':'生成中';
  if(runningCard?.id!==job.id||!runningCard.card.isConnected)buildRunning(job);
  if(percent!=null)runningCard.bar.value=percent;else runningCard.bar.removeAttribute('value');
  runningCard.status.textContent=stage+(p&&p.max?' · 第 '+p.value+' / '+p.max+' 步':'')+' · 約剩 '+formatSeconds(remain);
 }

 // ---------- Result card ----------
 function mediaFor(kind,id,alt){
  if(kind==='image')return el('img',{src:'/api/attachments/'+id+'?preview=1',alt:alt||'生成的圖片',class:'lm-result-media'});
  if(kind==='video')return el('video',{src:'/api/videos/'+id,controls:true,playsinline:true,class:'lm-result-media',preload:'metadata','aria-label':alt||'生成的影片'});
  return el('div',{class:'lm-audio-card'},icon('music',40),el('audio',{src:'/api/audio/'+id,controls:true,preload:'metadata','aria-label':alt||'生成的音樂'}));
 }
 function downloadUrl(kind,id){return kind==='image'?'/api/attachments/'+id:kind==='video'?'/api/videos/'+id:'/api/audio/'+id;}
 function showWork(work){
  const {kind,message_id:id}=work;if(!id){result.replaceChildren(emptyResult());return;}
  state.last=work;
  const actions=el('div',{class:'lm-actions'});
  if(kind==='image'){
   if(modeAvailable('video'))actions.append(el('button',{type:'button',class:'lm-button lm-button-primary',onClick:()=>useImage(id,'video')},'讓這張圖動起來'));
   actions.append(upscaleButton(id));
   if(modeAvailable('image-edit'))actions.append(el('button',{type:'button',class:'lm-button',onClick:()=>useImage(id,'image')},'修改這張圖'));
  }
  if(work.fresh&&state.lastForm)actions.append(el('button',{type:'button',class:'lm-button',onClick:regenerate},'同樣設定再生成一次'));
  else if(work.id)actions.append(el('button',{type:'button',class:'lm-button',onClick:()=>openRecipe(work.id,{mode:work.mode,prompt:work.prompt})},'帶入這次的設定'));
  result.replaceChildren(el('div',{class:'lm-result-inner lm-result-'+kind},mediaFor(kind,id,work.prompt),
   el('div',{class:'lm-result-body'},
    el('div',{class:'lm-row-between'},el('h2',{class:'lm-h2',text:work.fresh?'剛完成的作品':'作品'}),el('span',{class:'lm-help',text:work.meta||''})),
    el('p',{class:'lm-prompt-text',text:work.prompt||''}),actions,
    el('a',{class:'lm-link',href:downloadUrl(kind,id),download:'',text:'下載原始檔'}))));
 }
 function upscaleButton(id){
  const button=el('button',{type:'button',class:'lm-button'},'放大到 4K');
  button.onclick=async()=>{
   button.disabled=true;button.textContent='放大中，約 1–3 分鐘…';
   try{const response=await fetch('/api/image-upscale/'+id,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({mode:'4k'})});const data=await response.json().catch(()=>({}));if(!response.ok)throw Error(data.error||'放大失敗');
    const link=el('a',{class:'lm-button',href:'/api/image-upscale/'+id+'/4k?download=1',text:'下載 4K 圖片'+(data.width?'（'+data.width+'×'+data.height+'）':'')});button.replaceWith(link);}
   catch(error){button.disabled=false;button.textContent='放大到 4K';note(error.message,'error');}
  };
  return button;
 }
 async function useImage(id,kind){
  try{const file=await fileFromMessage(id);state.kind=kind;if(kind==='video'){state.seconds=1;if(state.videoQuality==='high')state.videoQuality='standard';}else state.imageMethod='transform';
   prompt.value=kind==='video'?'':'';setRef(file);saveDraft();prompt.placeholder=kind==='video'?'描述畫面要怎麼動，例如：貓轉頭看向窗外，雨滴滑落':'說明要怎麼修改，例如：把雨衣換成紅色';prompt.focus();form.scrollIntoView({behavior:'smooth',block:'start'});}
  catch(error){note(error.message,'error');}
 }
 function emptyResult(){return el('div',{class:'lm-empty'},icon('create',36),el('h2',{class:'lm-h2',text:'作品會出現在這裡'}),el('p',{class:'lm-help',text:'在左邊描述想要的內容，按下生成就好。不知道寫什麼？可以先點一個風格試試看。'}));}

 // ---------- Recent works ----------
 async function loadRecent(){
  try{
   const data=await (await fetch('/api/studio?view=library&page=0')).json();
   const items=(data.items||[]).filter(i=>i.message_id&&!i.expired_at).slice(0,8);
   if(!items.length){recentGrid.replaceChildren(el('p',{class:'lm-help',text:'還沒有作品。完成的作品會自動收進作品庫。'}));return;}
   recentGrid.replaceChildren(...items.map(item=>{
    const kind=MODE_KIND[item.mode]||'image';
    const thumb=kind==='image'?el('img',{src:'/api/attachments/'+item.message_id+'?preview=1',alt:'',loading:'lazy'}):kind==='video'?el('video',{src:'/api/videos/'+item.message_id+'#t=0.5',muted:true,preload:'metadata',playsinline:true}):el('span',{class:'lm-recent-icon'},icon('music',28));
    return el('button',{type:'button',class:'lm-recent-item','aria-label':LABEL[kind]+'：'+(item.prompt||item.title||''),title:item.prompt||'',onClick:()=>{showWork({kind,message_id:item.message_id,prompt:item.prompt,meta:LABEL[kind]+' · '+new Date(item.finished||item.created).toLocaleString('zh-TW',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'}),id:item.id,mode:item.mode});result.scrollIntoView({behavior:'smooth',block:'nearest'});}},thumb,el('span',{class:'lm-recent-cap',text:LABEL[kind]+(item.prompt?' · '+item.prompt:'')}));
   }));
  }catch{recentGrid.replaceChildren(el('p',{class:'lm-help',text:'讀取作品失敗'}));}
 }

 // ---------- Resume a running job ----------
 async function resume(){
  try{
   const data=await (await fetch('/api/studio?view=tasks&page=0')).json();
   const running=(data.items||[]).find(i=>['queued','running','submitting'].includes(i.status));
   if(running&&!state.job){
    const kind=MODE_KIND[running.mode]||'image';
    state.job={id:running.id,status:running.status,kind,mode:running.mode,prompt:running.prompt||running.title||'',meta:LABEL[kind],started:running.created||Date.now(),conversation:running.conversation};
    renderRunning();updateSubmit();poll();return;
   }
  }catch{}
  if(!state.job&&!state.last)result.replaceChildren(emptyResult());
 }

 // ---------- Public API ----------
 async function open({kind,prompt:text,ref,settings}={}){
  state.seed='';
  if(kind&&LABEL[kind])state.kind=kind;
  if(settings?.mode&&MODE_KIND[settings.mode])state.kind=MODE_KIND[settings.mode];
  if(text!=null&&text!=='')prompt.value=text;
  clearRef();
  if(ref instanceof File&&state.kind!=='music')setRef(ref);
  saveDraft();render();LM.go('create');
  setTimeout(()=>{prompt.focus();prompt.setSelectionRange(prompt.value.length,prompt.value.length);},50);
 }
 // Resolves to true only when the complete original settings were restored.
 async function openRecipe(id,fallback){
  let data=null;
  try{const response=await fetch('/api/generation-recipes/'+encodeURIComponent(id));if(response.ok)data=await response.json();}catch{}
  if(!data){if(fallback){await open({settings:{mode:fallback.mode},prompt:fallback.prompt});note('找不到完整的原始設定，已帶入提示詞與類型；請確認其他設定。');}return false;}
  const kind=MODE_KIND[data.mode]||'image';state.kind=kind;clearRef();
  prompt.value=data.prompt||'';state.seed=data.seed!=null?String(data.seed):'';
  const ratio=RATIO_FROM_VALUE[data.ratio];if(ratio&&kind!=='music')state.ratio[kind]=ratio;
  if(kind==='image'){state.imageQuality=data.imageModel==='qwen-image-2.1'?'fine':'fast';state.imageMethod=data.imageMethod||'transform';}
  if(kind==='video'){
   if(data.videoModel==='wan'){state.wan=true;state.videoQuality='wan';}
   else state.videoQuality=data.h3Quality==='480p'?'high':data.h3Profile==='turbo'?'fast':'standard';
   state.seconds=Number(data.seconds)||3;state.output=data.h3OutputResolution||'source';
  }
  if(kind==='music'){state.musicModel=data.musicModel||'heartmula';state.duration=Number(data.duration)||60;state.ending=data.musicEnding||'none';state.lyrics=data.lyrics||'';lyricsBlock.replaceChildren();}
  const refInfo=(data.references||[])[0];
  LM.go('create');render();
  if(refInfo&&kind!=='music'){try{setRef(await fileFromMessage(refInfo.id,refInfo.name));}catch(error){note('原本的參考圖讀取失敗：'+error.message,'error');return false;}}
  if(state.seed){advanced.open=true;renderAdvanced();}
  note('已帶入原本的設定與種子。按「生成」就能用同樣設定再做一次。','ok');
  prompt.focus();return true;
 }
 window.LocalMuseCreate={open,openRecipe,setKind};
 addEventListener('localmuse:work-deleted',event=>{
  const id=event.detail;if(state.job?.id===id)state.job=null;
  if(state.last?.id===id)state.last=null;else if(state.last||state.job)return;
  result.replaceChildren(emptyResult());
 });

 LM.registerView('create',page,()=>{loadRecent();if(!state.job||['done','error'].includes(state.job.status))resume();});
 async function boot(){
  if(!caps){try{caps=await (await fetch('/api/generation-engine')).json();}catch{}}
  render();
 }
 render();boot();
})();
