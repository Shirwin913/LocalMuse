"""Project-owned generation queue with a legacy transport adapter for the existing UI."""
import json,os,sys,threading,subprocess,time,uuid,math,argparse,mimetypes
from pathlib import Path
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
from urllib.parse import urlparse,parse_qs
from email.parser import BytesParser
from email.policy import default
from audio_ending import validate_ending
from video_backend import ready as video_ready, image_ready as image_video_ready, parse_workflow as parse_video
from minimax_backend import ready as minimax_ready, parse_workflow as parse_minimax
from qwen_backend import ready as qwen_ready, parse_workflow as parse_qwen
from h3_backend import ready as h3_ready, parse_workflow as parse_h3, high_quality_ready as h3_high_quality_ready
import gpu_backend
ROOT=Path(__file__).resolve().parents[1]
DATA=ROOT/'generated'
for name in ['input','output','jobs']: (DATA/name).mkdir(parents=True,exist_ok=True)
jobs={};workers={};lock=threading.Lock();stopping=threading.Event()
for f in (DATA/'jobs').glob('*.json'):
    if f.name.endswith('.progress.json'):continue
    try:
        j=json.loads(f.read_text(encoding='utf-8'))
        if j['status'] in ('queued','running'):j.update(status='error',error='上次生成中斷，請重新送出')
        jobs[j['id']]=j
    except (ValueError,KeyError):pass

CANCELLED='已停止生成'
def save(job): (DATA/'jobs'/(job['id']+'.json')).write_text(json.dumps(job,ensure_ascii=False,indent=2),encoding='utf-8')
def stop_tree(child):
    """Stop a worker together with the programs it started (sd-cli, ffmpeg)."""
    if os.name=='nt':
        subprocess.run(['taskkill','/PID',str(child.pid),'/T','/F'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,creationflags=subprocess.CREATE_NO_WINDOW)
    try:child.wait(timeout=5)
    except subprocess.TimeoutExpired:child.kill();child.wait()

def remove_partial_files(ident):
    """Drop what a cancelled job had written so far; its record and log stay."""
    leftovers=list((DATA/'output').glob(ident+'*'))+[f for f in (DATA/'jobs').glob(ident+'*') if f.suffix not in ('.json','.log')]
    for f in leftovers:
        for _ in range(5):
            try:f.unlink(missing_ok=True);break
            except OSError:time.sleep(.2) # The stopped program may still be letting go of the file.

def cancel(ident):
    """Returns 'cancelled', or 'missing'/'done'/'error' when there was nothing left to stop."""
    job=jobs.get(ident)
    if not job:return 'missing'
    if job['status'] not in ('queued','running'):return job['status']
    # The flag is set before looking for the worker, and run() registers the worker before
    # reading the flag, so a job that is just starting is stopped by one side or the other.
    job['cancelled']=True
    child=workers.get(ident)
    if child:stop_tree(child)
    for _ in range(200):
        if job['status'] not in ('queued','running'):return 'cancelled' if job.get('error')==CANCELLED else job['status']
        time.sleep(.1)
    raise RuntimeError('生成程式沒有停下來，請稍後再試')

def run(job):
    with lock:
        if stopping.is_set():
            job.update(status='error',error='服務已關閉');save(job);return
        job['status']='running';save(job)
        try:
            if job.get('cancelled'):raise RuntimeError(CANCELLED)
            env={**os.environ,'PYTHONUTF8':'1','HF_HUB_OFFLINE':'1','TRANSFORMERS_OFFLINE':'1','LOCALMUSE_GPU':gpu_backend.backend()}
            with (DATA/'jobs'/(job['id']+'.log')).open('w',encoding='utf-8') as log:
                minimax=job.get('model')=='minimax-music3'
                python,worker=command(job)
                child=subprocess.Popen([str(python),str(ROOT/worker),str(DATA/'jobs'/(job['id']+'.json'))],cwd=ROOT,env=env,stdout=log,stderr=subprocess.STDOUT)
                workers[job['id']]=child
                try:
                    if job.get('cancelled'):stop_tree(child)
                    child.wait(timeout=7200 if minimax or job.get('model') in ('qwen-image-2.1','minimax-h3') or (job.get('model')=='heartmula-3b' and job.get('duration',10)>60) else 1800 if job['mode'] in ('music','text-video','video') else 600)
                except subprocess.TimeoutExpired:
                    child.kill();child.wait();raise RuntimeError('生成逾時，請查看任務記錄')
                finally:workers.pop(job['id'],None)
                result=child
            if job.get('cancelled'):raise RuntimeError(CANCELLED)
            if result.returncode!=0:
                tail=(DATA/'jobs'/(job['id']+'.log')).read_text(encoding='utf-8',errors='replace')[-1800:]
                raise RuntimeError(tail)
            if not (DATA/'output'/job['output']).is_file():raise RuntimeError('生成程式沒有輸出檔案')
            job['status']='done'
        except Exception as exc:
            if job.get('cancelled'):remove_partial_files(job['id'])
            job.update(status='error',error=CANCELLED if job.get('cancelled') else str(exc))
        finally:save(job)

def command(job):
    """Python runtime and worker script for a job; NVIDIA paths are unchanged, AMD uses its own runtimes."""
    minimax=job.get('model')=='minimax-music3'
    python=gpu_backend.minimax_python() if minimax else gpu_backend.generation_python()
    worker='native/h3_worker.py' if job.get('model')=='minimax-h3' else 'native/qwen_worker.py' if job.get('model')=='qwen-image-2.1' else 'native/minimax_worker.py' if minimax else 'native/video_worker.py' if job['mode'] in ('text-video','video') else 'native/music_worker.py' if job['mode']=='music' else 'native/image_worker.py'
    return python,worker

def sdxl_ready():
    if gpu_backend.backend()=='nvidia':return True
    return gpu_backend.torch_ready() and gpu_backend.marker(ROOT/'models/generation/sdxl-turbo').is_file()

def heartmula_ready():
    if gpu_backend.backend()=='nvidia':return True
    return gpu_backend.torch_ready() and gpu_backend.marker(ROOT/'models/generation/heartmula').is_file()

def adjust_capabilities(caps):
    """NVIDIA capabilities stay as before; other backends only list what passed validation here."""
    caps['gpu']=gpu_backend.status()
    if gpu_backend.backend()=='nvidia':return caps
    if gpu_backend.backend()=='none':
        caps.update(modes=[],imageModels=[],musicModels=[],videoModels=[],imageMethods=[]);return caps
    sdxl,heart,qwen,h3,wan,wan_i2v=sdxl_ready(),heartmula_ready(),qwen_ready(),h3_ready(),video_ready(),image_video_ready()
    caps['imageModels']=(['sdxl-turbo'] if sdxl else [])+(['qwen-image-2.1'] if qwen else [])
    caps['musicModels']=(['heartmula'] if heart else [])+(['minimax'] if minimax_ready() else [])
    caps['videoModels']=(['wan'] if wan else [])+(['minimax-h3'] if h3 else [])
    caps['imageMethods']=(['transform'] if sdxl else [])+(['reference'] if sdxl and reference_ready() else [])
    modes=[]
    if sdxl or qwen:modes+=['text-image','image-edit']
    if caps['musicModels']:modes.append('music')
    if wan or h3:modes.append('text-video')
    if wan_i2v or h3:modes.append('video')
    caps['modes']=modes
    return caps

def reference_ready():return gpu_backend.marker(ROOT/'models/generation/ip-adapter').is_file() and (ROOT/'models/generation/ip-adapter/adapter.safetensors').is_file() and (ROOT/'models/generation/ip-adapter/image_encoder/model.safetensors').is_file()

def catalog():return json.loads((ROOT/'models/generation/catalog.json').read_text(encoding='utf-8'))
def enqueue(job):
    jobs[job['id']]=job;save(job);threading.Thread(target=run,args=(job,),daemon=True).start();return job['id']

def create(flow):
    if gpu_backend.backend()=='none':raise ValueError(gpu_backend.status()['reason'])
    kinds={node.get('class_type') for node in flow.values()}
    if 'ProjectMiniMaxH3' in kinds:
        job=parse_h3(flow)
        if not h3_ready(job['profile']):raise ValueError('MiniMax H3此流程尚未完成生成驗證')
        if job['quality']=='480p' and not h3_high_quality_ready():raise ValueError('480p尚未完成實機驗證')
        ident=str(uuid.uuid4());job.update(id=ident,status='queued',output=ident+'.mp4',created=time.time())
        return enqueue(job)
    if 'ProjectQwenImage' in kinds:
        if not qwen_ready():raise ValueError('Qwen Image 2.1尚未完成生成驗證')
        job=parse_qwen(flow);ident=str(uuid.uuid4());job.update(id=ident,status='queued',output=ident+'.png',created=time.time())
        return enqueue(job)
    if 'ProjectWanVideo' in kinds or 'ProjectWanImageVideo' in kinds:
        if 'ProjectWanImageVideo' in kinds and not image_video_ready():raise ValueError('圖片生影片模型尚未完成驗證')
        if not video_ready():raise ValueError('Wan 影片模型尚未安裝及驗證')
        job=parse_video(flow);ident=str(uuid.uuid4());job.update(id=ident,status='queued',output=ident+'.mp4',created=time.time())
        return enqueue(job)
    if 'MiniMaxMusic3TextEncode' in kinds:
        if not minimax_ready():raise ValueError('MiniMax 尚未完成模型安裝與驗證，請執行 tools/setup-minimax.bat')
        job=parse_minimax(flow);ident=str(uuid.uuid4());job.update(id=ident,status='queued',output=ident+'.wav',created=time.time())
        return enqueue(job)
    if 'HeartMuLaVerified' in kinds:
        inputs=next(node['inputs'] for node in flow.values() if node.get('class_type')=='HeartMuLaVerified')
        prompt=inputs.get('tags','');lyrics=inputs.get('lyrics','');duration=inputs.get('seconds',10);seed=inputs.get('seed',42);ending=validate_ending(inputs.get('ending','none'))
        if not isinstance(prompt,str) or not 1<=len(prompt)<=12000 or not isinstance(lyrics,str) or len(lyrics)>12000:raise ValueError('音樂風格或歌詞長度不正確')
        if type(duration) is not int or not 10<=duration<=180:raise ValueError('HeartMuLa 長度需為 10–180 秒')
        if type(seed) is not int or not 0<=seed<=2147483647:raise ValueError('HeartMuLa 種子不正確')
        if not heartmula_ready():raise ValueError('HeartMuLa 尚未在這台電腦的顯示卡上完成驗證')
        ident=str(uuid.uuid4())
        return enqueue({'id':ident,'status':'queued','mode':'music','prompt':prompt,'lyrics':lyrics,'duration':duration,'seed':seed,'output':ident+'.wav','created':time.time(),'model':'heartmula-3b','ending':ending})
    if '459:452' in flow and '459:474' not in flow:
        image_method='transform';mode='text-image';prompt=flow['459:452']['inputs']['prompt'];ratio=flow['13']['inputs']['aspect_ratio'];mp=float(flow['13']['inputs']['megapixels']);image=None
    elif '459:474' in flow:
        mode='image-edit';encoder=flow['459:474']['inputs'];image_method=encoder.get('project_method','transform');prompt=encoder['prompt'];refs=[v for k,v in encoder.items() if k.startswith('images.image_')]
        if image_method not in ('transform','reference'):raise ValueError('不支援的圖片生成方式')
        if image_method=='reference' and not reference_ready():raise ValueError('參考圖模型尚未安裝及驗證')
        if len(refs)!=1:raise ValueError('獨立圖片轉換目前只接受一張參考圖；尚未支援多圖與 Qwen 指令式編輯。')
        image=flow[refs[0][0]]['inputs']['image'];ratio='1:1';mp=.25
        if Path(image).name!=image or not (DATA/'input'/image).is_file():raise ValueError('找不到參考圖片')
    else:raise ValueError('此生成類型尚未完成獨立化。目前支援 SDXL Turbo 文生圖及單圖轉換，不會轉送 ComfyUI。')
    if not isinstance(prompt,str) or not 1<=len(prompt)<=12000:raise ValueError('提示詞長度不正確')
    if not sdxl_ready():raise ValueError('SDXL Turbo 尚未在這台電腦的顯示卡上完成驗證')
    a,b=map(int,ratio.split(' ')[0].split(':'));w=math.sqrt(max(.2,min(mp,1))*1000000*a/b);h=w*b/a;scale=min(1,768/max(w,h));w=max(256,int(w*scale)//64*64);h=max(256,int(h*scale)//64*64)
    ident=str(uuid.uuid4());job={'id':ident,'status':'queued','mode':mode,'prompt':prompt,'seed':int(flow['459:458']['inputs']['seed']),'width':w,'height':h,'image':image,'output':ident+'.png','created':time.time(),'model':'sdxl-turbo-ipadapter' if image_method=='reference' else 'sdxl-turbo','image_method':image_method}
    return enqueue(job)

class Handler(BaseHTTPRequestHandler):
    def reply(self,code,data,mime='application/json'):
        body=json.dumps(data,ensure_ascii=False).encode() if mime=='application/json' else data
        self.send_response(code);self.send_header('Content-Type',mime);self.send_header('Content-Length',str(len(body)));self.end_headers();self.wfile.write(body)
    def do_GET(self):
        url=urlparse(self.path);route=url.path
        if route=='/capabilities':return self.reply(200,adjust_capabilities({'engine':'project-native','label':'專案獨立生成引擎','models':catalog()['models'],'modes':['text-image','image-edit','music']+(['text-video'] if video_ready() else [])+(['video'] if image_video_ready() else []),'videoModels':['wan']+(['minimax-h3'] if h3_ready() else []),'h3OutputResolutions':['source','720p','1080p'],'h3QualityOptions':['standard']+(['480p'] if h3_high_quality_ready() else []),'h3Profiles':([p for p in ('original','turbo') if h3_ready(p)]),'h3Limits':{'maxSeconds':3,'imageMaxSeconds':1,'fps':24,'maxPixels':147456},'videoLimits':{'maxSeconds':3,'imageMaxSeconds':1,'maxPixels':399360,'fps':16},'imageModels':['sdxl-turbo']+(['qwen-image-2.1'] if qwen_ready() else []),'imageMethods':['transform']+(['reference'] if reference_ready() else []),'musicLimits':{'heartmula':{'minSeconds':10,'maxSeconds':180},'minimax':{'minSeconds':5,'maxSeconds':300}},'musicModels':['heartmula']+(['minimax'] if minimax_ready() else []),'limitations':'圖片模型可選SDXL Turbo或已驗證的Qwen Image 2.1；編輯目前限單張參考圖。影片與音樂長度依各模型限制，首次載入可能較慢。','offline':True}))
        if route=='/progress':
            state={}
            for ident,j in jobs.items():
                f=DATA/'jobs'/(ident+'.progress.json')
                try:
                    p=json.loads(f.read_text(encoding='utf-8'));state[ident]={'stage':p['stage'],'value':p['current'],'max':p['total']}
                except (OSError,ValueError,KeyError):pass
            return self.reply(200,state)
        if route=='/queue':
            return self.reply(200,{'queue_running':[[0,j['id']] for j in jobs.values() if j['status']=='running'],'queue_pending':[[0,j['id']] for j in jobs.values() if j['status']=='queued']})
        if route.startswith('/history/'):
            ident=route.split('/')[-1];j=jobs.get(ident)
            if not j or j['status'] in ('running','queued'):return self.reply(200,{})
            kind='audio' if j['mode']=='music' else 'videos' if j['mode'] in ('text-video','video') else 'images'
            outputs={'result':{kind:[{'filename':j['output'],'type':'output','subfolder':''}]}} if j['status']=='done' else {}
            return self.reply(200,{ident:{'status':{'completed':j['status']=='done','status_str':'success' if j['status']=='done' else 'error','messages':[j.get('error','')]},'outputs':outputs}})
        if route=='/view':
            name=parse_qs(url.query).get('filename',[''])[0]
            if Path(name).name!=name or Path(name).suffix not in ('.png','.wav','.mp4'):return self.reply(400,{'error':'Invalid filename'})
            f=DATA/'output'/name
            if not f.is_file():return self.reply(404,{'error':'Not found'})
            return self.reply(200,f.read_bytes(),'audio/wav' if f.suffix=='.wav' else 'video/mp4' if f.suffix=='.mp4' else 'image/png')
        if route=='/system_stats':return self.reply(200,{'system':{'engine':'project-native'}})
        self.reply(404,{'error':'Not found'})
    def do_POST(self):
        if self.headers.get('Origin'):return self.reply(403,{'error':'僅供專案後端呼叫'})
        try:
            length=int(self.headers.get('Content-Length',0))
            if not 0<length<=40*1024*1024:return self.reply(413,{'error':'Request too large'})
            raw=self.rfile.read(length)
            if self.path=='/upload/image':
                mime=self.headers.get('Content-Type','')
                parts=BytesParser(policy=default).parsebytes(('Content-Type: '+mime+'\r\nMIME-Version: 1.0\r\n\r\n').encode()+raw)
                for part in parts.iter_parts():
                    if part.get_param('name',header='content-disposition')=='image':
                        suffix=Path(part.get_filename() or '').suffix.lower()
                        if suffix not in ('.png','.jpg','.jpeg','.webp'):raise ValueError('不支援的圖片格式')
                        name=str(uuid.uuid4())+suffix;(DATA/'input'/name).write_bytes(part.get_payload(decode=True));return self.reply(200,{'name':name,'subfolder':'','type':'input'})
                raise ValueError('沒有圖片')
            data=json.loads(raw)
            if self.path=='/shutdown':
                stopping.set()
                for child in list(workers.values()):
                    child.terminate()
                    try:child.wait(timeout=10)
                    except subprocess.TimeoutExpired:child.kill();child.wait()
                self.reply(200,{'ok':True})
                threading.Thread(target=self.server.shutdown,daemon=True).start()
                return
            if self.path=='/cancel':return self.reply(200,{'result':cancel(str(data.get('id','')))})
            if self.path=='/free':return self.reply(200,{'ok':True})
            if self.path=='/prompt':
                if any(j['status'] in ('queued','running') for j in jobs.values()):return self.reply(409,{'error':'獨立生成引擎忙碌中'})
                return self.reply(200,{'prompt_id':create(data['prompt'])})
            self.reply(404,{'error':'Not found'})
        except Exception as exc:self.reply(400,{'error':str(exc)})

if __name__=='__main__':
    parser=argparse.ArgumentParser();parser.add_argument('--port',type=int,default=8789);args=parser.parse_args()
    server=ThreadingHTTPServer(('127.0.0.1',args.port),Handler)
    try:server.serve_forever()
    except KeyboardInterrupt:pass
    finally:server.server_close()
