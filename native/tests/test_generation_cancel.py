import subprocess,sys,tempfile,threading,time,unittest
from pathlib import Path
from unittest.mock import patch
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import generation_service as service

# Writes part of its output, starts a program of its own (like sd-cli) and would run for a minute.
SLOW='''import json,subprocess,sys,time
from pathlib import Path
job=Path(sys.argv[1]);data=job.parents[1];name=json.loads(job.read_text(encoding='utf-8'))['output']
child=subprocess.Popen([sys.executable,'-c','import time;time.sleep(60)'])
(data/'output'/name).write_text('partial');job.with_suffix('.h3.avi').write_text('partial')
(data/'child.txt').write_text(str(child.pid));time.sleep(60)
'''
QUICK='''import json,sys
from pathlib import Path
job=Path(sys.argv[1]);(job.parents[1]/'output'/json.loads(job.read_text(encoding='utf-8'))['output']).write_text('done')
'''

def alive(pid):
    listing=subprocess.run(['tasklist','/FI','PID eq '+str(pid),'/NH'],capture_output=True,text=True,errors='replace').stdout
    return str(pid) in listing.split()

@unittest.skipUnless(sys.platform=='win32','process handling is Windows specific')
class CancelTests(unittest.TestCase):
    def setUp(self):
        folder=tempfile.TemporaryDirectory(ignore_cleanup_errors=True);self.addCleanup(folder.cleanup);self.data=Path(folder.name)
        for name in ('input','output','jobs'):(self.data/name).mkdir()
        (self.data/'slow.py').write_text(SLOW,encoding='utf-8');(self.data/'quick.py').write_text(QUICK,encoding='utf-8')
        for target,value in (('DATA',self.data),('jobs',{}),('workers',{})):
            patcher=patch.object(service,target,value);patcher.start();self.addCleanup(patcher.stop)
        patcher=patch.object(service,'command',lambda job:(sys.executable,self.data/job['script']));patcher.start();self.addCleanup(patcher.stop)
    def job(self,ident,script):
        job={'id':ident,'status':'queued','mode':'text-image','output':ident+'.png','script':script}
        service.jobs[ident]=job;service.save(job)
        thread=threading.Thread(target=service.run,args=(job,),daemon=True);thread.start();return job,thread
    def wait(self,condition):
        for _ in range(100):
            if condition():return
            time.sleep(.1)
        self.fail('timed out')
    def test_cancel_stops_the_whole_tree_and_frees_the_queue(self):
        job,thread=self.job('slow','slow.py')
        self.wait(lambda:(self.data/'child.txt').is_file() and (self.data/'child.txt').read_text())
        child=int((self.data/'child.txt').read_text());self.assertTrue(alive(child))
        self.assertEqual(service.cancel('slow'),'cancelled');thread.join(5)
        self.assertEqual((job['status'],job['error']),('error',service.CANCELLED))
        self.assertFalse(alive(child))
        self.assertEqual(list((self.data/'output').iterdir()),[]);self.assertFalse((self.data/'jobs/slow.h3.avi').exists())
        self.assertTrue((self.data/'jobs/slow.log').is_file())
        job,thread=self.job('next','quick.py');thread.join(10)
        self.assertEqual(job['status'],'done')
    def test_cancel_before_the_worker_starts(self):
        with service.lock: # Another job is holding the queue.
            job,thread=self.job('waiting','slow.py');job['cancelled']=True
        thread.join(5);self.assertEqual(job['error'],service.CANCELLED);self.assertFalse((self.data/'child.txt').exists())
    def test_finished_or_unknown_jobs_are_left_alone(self):
        job,thread=self.job('quick','quick.py');thread.join(10)
        self.assertEqual(service.cancel('quick'),'done');self.assertEqual(job['status'],'done')
        self.assertTrue((self.data/'output/quick.png').is_file());self.assertEqual(service.cancel('nothing'),'missing')
if __name__=='__main__':unittest.main()
