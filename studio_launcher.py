"""Launch the full original UI with a llama.cpp protocol adapter; no Ollama process."""
import sys
# Checked before anything else is imported: on an older interpreter the model catalog
# crashes inside the bridge and the page only reports "聊天模型未連線".
if sys.version_info<(3,12):
    raise SystemExit('LocalMuse 需要 Python 3.12，目前執行的是 Python '+sys.version.split()[0]+'：\n  '+sys.executable+'\n請讓 python 指向已安裝 CUDA PyTorch 的 Python 3.12（例如 anaconda3），或直接用它執行 studio_launcher.py。')
import argparse, http.client, json, os, select, socket, subprocess, threading, time, urllib.parse, urllib.request, webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from app import Engine, ROOT, catalog, ENGINE_URL

class Adapter(BaseHTTPRequestHandler):
    streaming=False
    def send_line(self, value):
        """One line of a reply that is sent while the model is still writing it."""
        if not self.streaming:
            self.send_response(200)
            self.send_header('Content-Type','application/x-ndjson; charset=utf-8')
            self.end_headers()
            self.streaming=True
        self.wfile.write(json.dumps(value,ensure_ascii=False).encode()+b'\n')
    def gone(self):
        """True once the studio has closed this request, which is how a reply is stopped."""
        try:
            return bool(select.select([self.connection],[],[],0)[0]) and not self.connection.recv(1,socket.MSG_PEEK)
        except OSError:
            return True
    def ask_model(self, payload, on_text):
        """Send one chat request to llama.cpp. Returns None if the studio stopped it: closing
        the connection makes llama.cpp stop writing."""
        connection=http.client.HTTPConnection(urllib.parse.urlsplit(ENGINE_URL).netloc,timeout=600)
        try:
            connection.request('POST','/v1/chat/completions',json.dumps({**payload,'stream':True,'stream_options':{'include_usage':True}}).encode(),{'Content-Type':'application/json'})
            # Nothing arrives until the prompt has been read, so watch both sides meanwhile.
            ready=select.select([connection.sock,self.connection],[],[],600)[0]
            if not ready:raise TimeoutError('模型太久沒有回應')
            if self.connection in ready:return None
            response=connection.getresponse()
            if response.status!=200:raise RuntimeError('llama.cpp: '+response.read().decode(errors='replace')[:700])
            text='';reason='stop';usage={}
            for line in response:
                if self.gone():return None
                if not line.startswith(b'data:'):continue
                line=line[5:].strip()
                if line==b'[DONE]':break
                part=json.loads(line)
                if part.get('error'):raise RuntimeError('llama.cpp: '+json.dumps(part['error'],ensure_ascii=False)[:700])
                usage=part.get('usage') or usage
                for choice in part.get('choices',[]):
                    reason=choice.get('finish_reason') or reason
                    piece=choice.get('delta',{}).get('content')
                    if piece:
                        text+=piece
                        on_text(piece)
            else:
                raise RuntimeError('模型回覆到一半中斷了，請再試一次。')
            return {'text':text,'reason':reason,'usage':usage}
        finally:
            connection.close()
    def reply(self, code, value):
        data=json.dumps(value,ensure_ascii=False).encode()
        self.send_response(code)
        self.send_header('Content-Type','application/json; charset=utf-8')
        self.send_header('Content-Length',str(len(data)))
        self.end_headers()
        self.wfile.write(data)
    def identify(self,name):
        name=str(name or 'qwen2.5:7b')
        if name.startswith('hf.co/empero-ai/'):
            name=name.removeprefix('hf.co/empero-ai/')
        if name not in catalog(): raise ValueError('找不到專案內模型：'+name)
        return name
    def model_info(self,key,item):
        f=ROOT/'models'/item['model']
        return {'name':key,'model':key,'label':item.get('label',key),'file':item['model'],'vision':bool(item.get('projector')),'discovered':bool(item.get('discovered')),'size':f.stat().st_size,'details':{'format':'gguf','family':key.split(':')[0]}}
    def do_GET(self):
        if self.path=='/api/tags':
            return self.reply(200,{'models':[self.model_info(k,v) for k,v in catalog().items()]})
        if self.path=='/api/ps':
            engine=self.server.engine
            items=[]
            if engine.name and engine.process and engine.process.poll() is None:
                items=[self.model_info(engine.name,catalog()[engine.name])]
            return self.reply(200,{'models':items})
        if self.path=='/health':return self.reply(200,{'ok':True,'engine':'llama.cpp'})
        self.reply(404,{'error':'Not found'})
    def do_POST(self):
        if self.headers.get('Origin'):
            return self.reply(403,{'error':'此端點僅供本機後端呼叫'})
        try:
            length=int(self.headers.get('Content-Length',0))
            if not 0<length<=40*1024*1024: return self.reply(413,{'error':'資料過大'})
            body=json.loads(self.rfile.read(length));name=self.identify(body.get('model'))
            item=catalog()[name]
            if self.path=='/api/show':
                return self.reply(200,{'capabilities':['completion']+(['vision'] if item.get('projector') else []),'details':{'format':'gguf'},'model_info':{}})
            if self.path not in ('/api/chat','/api/generate'):return self.reply(404,{'error':'Not found'})
            engine=self.server.engine
            # Serialize load + completion so concurrent users cannot evict an active model.
            with engine.lock:
                if self.gone():return # Stopped while waiting for its turn.
                if self.path=='/api/generate' and not body.get('prompt') and body.get('keep_alive')==0:
                    engine.stop()
                    return self.reply(200,{'model':name,'done':True,'response':''})
                # Avoid competing with an active 專案生成引擎 generation on the same GPU.
                try:
                    with urllib.request.urlopen(os.environ.get('COMFY_URL','http://127.0.0.1:8789')+'/queue',timeout=2) as response:
                        queue=json.load(response)
                except (OSError, ValueError):
                    queue={}
                if queue.get('queue_running') or queue.get('queue_pending'):
                    return self.reply(503,{'error':'正在生成作品，顯示卡忙碌中，要等它完成才能聊天。可以到「作品庫」看進度或停止生成。'})
                messages=body.get('messages') or [{'role':'user','content':body.get('prompt','')}]
                vision=any(m.get('images') for m in messages)
                if engine.name!=name or getattr(engine,'vision',False)!=vision or not engine.status()['ready']:
                    try:
                        release=urllib.request.Request(os.environ.get('COMFY_URL','http://127.0.0.1:8789')+'/free',json.dumps({'unload_models':True,'free_memory':True}).encode(),{'Content-Type':'application/json'})
                        with urllib.request.urlopen(release,timeout=20): pass
                    except OSError:
                        pass
                    engine.load(name,vision=vision)
                converted=[]
                for message in messages:
                    content=message.get('content','')
                    if message.get('images'):
                        content=[{'type':'text','text':content}]+[{'type':'image_url','image_url':{'url':'data:image/jpeg;base64,'+img}} for img in message['images']]
                    converted.append({'role':message['role'],'content':content})
                options=body.get('options',{})
                payload={'messages':converted,'max_tokens':min(2048,max(1,int(options.get('num_predict',1024)))),'temperature':float(options.get('temperature',0.7)), 'chat_template_kwargs': {'enable_thinking': False}}
                stream=body.get('stream') is True
                started=time.perf_counter_ns()
                try:
                    answer=None if self.gone() else self.ask_model(payload,(lambda piece:self.send_line({'message':{'role':'assistant','content':piece},'done':False})) if stream else (lambda piece:None))
                finally:
                    if body.get('keep_alive') == 0:
                        engine.stop()
                if answer is None:return
                if not answer['text']:
                    raise RuntimeError('模型未產生正式答案，請增加輸出上限或換用其他模型。')
                usage=answer['usage']
                result={'model':name,'done':True,'done_reason':answer['reason'],'eval_count':usage.get('completion_tokens',0),'prompt_eval_count':usage.get('prompt_tokens',0),'total_duration':time.perf_counter_ns()-started}
                if stream:self.send_line(result)
                else:self.reply(200,{**result,'message':{'role':'assistant','content':answer['text']},'response':answer['text']})
        except ConnectionError as exc:
            if self.gone():return # The studio stopped the reply; nobody is listening.
            self.fail(exc)
        except Exception as exc:
            self.fail(exc)
    def fail(self,exc):
        if self.streaming:self.send_line({'error':str(exc),'done':True})
        else:self.reply(502,{'error':str(exc)})

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('--port',type=int,default=8787)
    parser.add_argument('--bridge-port',type=int,default=8788)
    parser.add_argument('--gpu-layers',type=int,default=99)
    parser.add_argument('--no-browser',action='store_true')
    args=parser.parse_args()
    for port in (args.port,args.bridge_port,8091,8789):
        with socket.socket() as probe:
            try:probe.bind(('127.0.0.1',port))
            except OSError:raise SystemExit(f'連接埠 {port} 已使用，請先關閉舊版服務再啟動。')
    engine=Engine(args.gpu_layers)
    engine.context=8192
    bridge=ThreadingHTTPServer(('127.0.0.1',args.bridge_port),Adapter);bridge.engine=engine
    thread=threading.Thread(target=bridge.serve_forever,daemon=True);thread.start()
    env={**os.environ,'PORT':str(args.port),'OLLAMA_URL':f'http://127.0.0.1:{args.bridge_port}','OLLAMA_MODEL':'qwen2.5:7b','PYTHONUTF8':'1'}
    process=None
    native=None
    os.environ['COMFY_URL']='http://127.0.0.1:8789'
    env['COMFY_URL']=os.environ['COMFY_URL']
    env['COMFY_RETENTION_OUTPUT_ROOT']=str(ROOT/'generated/output')
    env['COMFY_OUTPUT_DIR']=str(ROOT/'generated/output')
    env['GENERATION_BACKEND']='native'
    try:
        native=subprocess.Popen([sys.executable,str(ROOT/'native/generation_service.py')],cwd=ROOT,env=env)
        for _ in range(30):
            if native.poll() is not None:raise RuntimeError('獨立生成服務啟動失敗')
            try:
                with urllib.request.urlopen('http://127.0.0.1:8789/capabilities',timeout=1):break
            except OSError:time.sleep(.3)
        else:raise RuntimeError('獨立生成服務啟動逾時')
        process=subprocess.Popen([str(ROOT/'runtime/node/node.exe'),str(ROOT/'studio/server.js')],cwd=ROOT/'studio',env=env)
        url=f'http://127.0.0.1:{args.port}'
        for _ in range(40):
            if process.poll() is not None:raise RuntimeError('完整介面啟動失敗，請查看上方錯誤。')
            try:
                with urllib.request.urlopen(url,timeout=1):break
            except OSError:time.sleep(.5)
        else:raise RuntimeError('網站啟動逾時')
        print('完整工作台：'+url+' | 模型使用時才載入 | Ctrl+C 關閉',flush=True)
        if not args.no_browser:webbrowser.open(url)
        process.wait()
    except KeyboardInterrupt:pass
    finally:
        if process and process.poll() is None:
            process.terminate()
            try:process.wait(timeout=10)
            except subprocess.TimeoutExpired:process.kill();process.wait()
        if native and native.poll() is None:
            try:
                request=urllib.request.Request('http://127.0.0.1:8789/shutdown',b'{}',{'Content-Type':'application/json'})
                with urllib.request.urlopen(request,timeout=15):pass
                native.wait(timeout=10)
            except Exception:
                native.terminate();native.wait(timeout=10)
        bridge.shutdown();bridge.server_close()
        with engine.lock:engine.stop()

if __name__=='__main__':main()
