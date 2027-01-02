// How one reply looks in the chat: formatted text (markdown.js) and buttons to copy it.
(()=>{
 'use strict';
 async function copy(text,html){
  try{
   if(html&&window.ClipboardItem)await navigator.clipboard.write([new ClipboardItem({'text/plain':new Blob([text],{type:'text/plain'}),'text/html':new Blob([html],{type:'text/html'})})]);
   else await navigator.clipboard.writeText(text);
  }catch{
   // Some in-app browsers block the clipboard API; the older way still works after a click.
   const area=document.createElement('textarea');area.value=text;area.style.cssText='position:fixed;opacity:0';
   document.body.append(area);area.select();const ok=document.execCommand('copy');area.remove();if(!ok)throw Error('無法複製');
  }
 }
 function copyButton(label,name,content){
  const button=document.createElement('button');button.type='button';button.className='copy-button';button.textContent=label;button.setAttribute('aria-label',name);
  let timer;
  button.onclick=async()=>{
   try{const {text,html}=content();await copy(text,html);button.textContent='已複製';}catch{button.textContent='無法複製';}
   clearTimeout(timer);timer=setTimeout(()=>{button.textContent=label;},1600);
  };
  return button;
 }
 const codeButton=text=>copyButton('複製','複製這段程式碼',()=>({text}));
 // Clean text for LINE or Notepad, and the same formatting for Word or an e-mail.
 function forClipboard(text){
  const box=document.createElement('div');Markdown.render(box,text);
  box.querySelectorAll('.md-code-head').forEach(head=>head.remove());
  return {text:Markdown.toText(text),html:box.innerHTML};
 }
 window.ChatView={
  // Can be called again and again with a longer text while the reply is being written.
  write(message,text){
   let body=message.querySelector(':scope > .md');
   if(!body){body=document.createElement('div');body.className='md';message.replaceChildren(body);}
   Markdown.render(body,text,{codeButton});
  },
  actions(message,text){
   const row=document.createElement('div');row.className='message-actions';row.append(copyButton('複製','複製這則回覆',()=>forClipboard(text)));
   message.append(row);return row;
  }
 };
})();
