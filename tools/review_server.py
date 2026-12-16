# 选图审核页的小服务器：静态发 审核/ 目录 + 把 /assets 映射到 hd2d-mvp/assets，POST /save 落盘 selection.json
# 用法：python tools/review_server.py [端口]（默认 8678），地址 http://<本机IP>:8678/
import json, os, sys
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import unquote

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))   # E:\project\threekindoms
REVIEW = os.path.join(ROOT, '审核')
ASSETS = os.path.join(ROOT, 'hd2d-mvp', 'assets')
PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8678


class H(SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=REVIEW, **kw)

    def translate_path(self, path):
        p = unquote(path.split('?', 1)[0].split('#', 1)[0])
        if p.startswith('/assets/'):
            rel = p[len('/assets/'):]
            return os.path.join(ASSETS, *[x for x in rel.split('/') if x not in ('', '.', '..')])
        return super().translate_path(path)

    def do_POST(self):
        if self.path.split('?')[0] != '/save':
            self.send_error(404)
            return
        n = int(self.headers.get('content-length', 0))
        body = self.rfile.read(n)
        try:
            data = json.loads(body.decode('utf-8'))
        except Exception as e:
            self.send_error(400, f'bad json: {e}')
            return
        out = os.path.join(REVIEW, 'selection.json')
        with open(out, 'w', encoding='utf-8') as f:
            json.dump(data, f, ensure_ascii=False, indent=1)
        self.send_response(200)
        self.send_header('content-type', 'application/json; charset=utf-8')
        self.end_headers()
        self.wfile.write(json.dumps({'ok': True, 'path': out}, ensure_ascii=False).encode('utf-8'))

    def do_GET(self):
        if self.path.split('?')[0] == '/selection.json' and not os.path.exists(os.path.join(REVIEW, 'selection.json')):
            self.send_response(200)
            self.send_header('content-type', 'application/json; charset=utf-8')
            self.end_headers()
            self.wfile.write(b'null')
            return
        super().do_GET()

    def log_message(self, fmt, *args):
        pass


if __name__ == '__main__':
    os.makedirs(REVIEW, exist_ok=True)
    print(f'review: http://0.0.0.0:{PORT}/  dir={REVIEW}')
    ThreadingHTTPServer(('0.0.0.0', PORT), H).serve_forever()
