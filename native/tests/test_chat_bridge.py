"""The chat bridge passes text on while the model writes, and stops the model when asked to."""
import http.client, json, sys, threading, time, unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
import studio_launcher


class FakeModel(BaseHTTPRequestHandler):
    """Speaks like llama-server: one 'data:' line per piece of text."""
    def do_GET(self):
        self.send_response(200); self.end_headers(); self.wfile.write(b'{"queue_running":[],"queue_pending":[]}')
    def do_POST(self):
        state = self.server.state
        state['asked'] = json.loads(self.rfile.read(int(self.headers['Content-Length'])))
        if state.get('refuse'):
            body = state['refuse'].encode()
            self.send_response(400); self.send_header('Content-Length', str(len(body))); self.end_headers(); self.wfile.write(body)
            return
        if state.get('reading_seconds'):
            time.sleep(state['reading_seconds'])
        self.send_response(200); self.end_headers()
        def send(value): self.wfile.write(b'data: ' + (value if isinstance(value, bytes) else json.dumps(value).encode()) + b'\n\n')
        try:
            send({'choices': [{'finish_reason': None, 'delta': {'role': 'assistant', 'content': None}}]})
            for piece in state['pieces']:
                send({'choices': [{'finish_reason': None, 'delta': {'content': piece}}]})
                state['written'] += 1
                time.sleep(state.get('pause', 0))
            if state.get('crash'):
                return
            send({'choices': [{'finish_reason': 'length', 'delta': {}}]})
            send({'choices': [], 'usage': {'completion_tokens': 3, 'prompt_tokens': 7}})
            send(b'[DONE]')
        except ConnectionError:
            state['cut'] = True
    def log_message(self, *args): pass


class FakeEngine:
    name = 'test-model'; vision = False
    def __init__(self): self.lock = threading.Lock(); self.stopped = 0
    def status(self): return {'ready': True}
    def stop(self): self.stopped += 1


class ChatBridge(unittest.TestCase):
    def setUp(self):
        self.model = ThreadingHTTPServer(('127.0.0.1', 0), FakeModel)
        self.state = self.model.state = {'pieces': ['你', '好', '！'], 'written': 0}
        self.bridge = ThreadingHTTPServer(('127.0.0.1', 0), studio_launcher.Adapter)
        self.engine = self.bridge.engine = FakeEngine()
        url = f'http://127.0.0.1:{self.model.server_port}'
        for patch in (mock.patch.object(studio_launcher, 'ENGINE_URL', url), mock.patch.object(studio_launcher, 'catalog', lambda: {'test-model': {}}),
                      mock.patch.dict('os.environ', {'COMFY_URL': url}), mock.patch.object(studio_launcher.Adapter, 'log_message', lambda *a: None)):
            patch.start(); self.addCleanup(patch.stop)
        for server in (self.model, self.bridge):
            threading.Thread(target=server.serve_forever, daemon=True).start()
            self.addCleanup(server.server_close); self.addCleanup(server.shutdown)

    def ask(self, **extra):
        connection = http.client.HTTPConnection('127.0.0.1', self.bridge.server_port, timeout=10)
        self.addCleanup(connection.close)
        connection.request('POST', '/api/chat', json.dumps({'model': 'test-model', 'messages': [{'role': 'user', 'content': '嗨'}], **extra}).encode())
        return connection

    def wait_until(self, condition, seconds=5):
        end = time.monotonic() + seconds
        while time.monotonic() < end:
            if condition(): return True
            time.sleep(.02)
        return False

    def test_text_arrives_piece_by_piece(self):
        lines = [json.loads(line) for line in self.ask(stream=True).getresponse()]
        self.assertEqual([line['message']['content'] for line in lines[:-1]], ['你', '好', '！'])
        self.assertEqual((lines[-1]['done'], lines[-1]['done_reason'], lines[-1]['eval_count'], lines[-1]['prompt_eval_count']), (True, 'length', 3, 7))

    def test_other_callers_still_get_one_answer(self):
        response = self.ask(stream=False, keep_alive=0).getresponse()
        answer = json.load(response)
        self.assertEqual((response.status, answer['message']['content'], answer['done_reason']), (200, '你好！', 'length'))
        self.assertEqual(self.engine.stopped, 1)

    def test_closing_the_request_stops_the_model(self):
        self.state.update(pieces=['字'] * 500, pause=.02)
        connection = self.ask(stream=True)
        response = connection.getresponse(); response.readline(); response.close(); connection.close()
        self.assertTrue(self.wait_until(lambda: self.state.get('cut')), 'the model kept writing')
        self.assertLess(self.state['written'], 100)
        self.assertTrue(self.engine.lock.acquire(timeout=2), 'the next question would have to wait')

    def test_stopping_works_before_the_first_word(self):
        self.state['reading_seconds'] = 3
        started = time.monotonic(); connection = self.ask(stream=True)
        self.assertTrue(self.wait_until(lambda: 'asked' in self.state)); connection.close()
        self.assertTrue(self.engine.lock.acquire(timeout=2)); self.assertLess(time.monotonic() - started, 2.5)

    def test_a_request_stopped_in_the_queue_is_never_sent(self):
        with self.engine.lock:
            self.ask(stream=True).close(); time.sleep(.2)
        time.sleep(.3); self.assertNotIn('asked', self.state)

    def test_errors_are_readable(self):
        self.state['refuse'] = '{"error":{"type":"exceed_context_size_error","n_prompt_tokens":9030}}'
        response = self.ask(stream=True).getresponse()
        self.assertEqual(response.status, 502); self.assertIn('n_prompt_tokens', json.load(response)['error'])
        self.state.update(refuse=None, crash=True)
        lines = [json.loads(line) for line in self.ask(stream=True).getresponse()]
        self.assertIn('中斷', lines[-1]['error'])
        self.state.update(crash=False, pieces=[])
        response = self.ask(stream=True).getresponse(); self.assertEqual(response.status, 502)


if __name__ == '__main__':
    unittest.main()
