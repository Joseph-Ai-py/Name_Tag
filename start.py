"""NAME TAG Studio optional desktop bridge. Run python start.py."""
import argparse
import importlib.util
import json
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import threading
import webbrowser
from studio import assist, sources, publish

ROOT=Path(__file__).resolve().parent
SLOTS=threading.BoundedSemaphore(2)
MIMES={'pdf':'application/pdf','bundle':'application/zip','pptx':'application/vnd.openxmlformats-officedocument.presentationml.presentation'}


class Handler(BaseHTTPRequestHandler):
    def log_message(self,*args):
        pass

    def reply(self,status,data,mime='application/json; charset=utf-8'):
        body=data if isinstance(data,bytes) else json.dumps(data,ensure_ascii=False).encode()
        self.send_response(status)
        self.send_header('Content-Type',mime)
        self.send_header('Content-Length',str(len(body)))
        self.send_header('Cache-Control','no-store')
        self.send_header('X-Content-Type-Options','nosniff')
        self.send_header('Cross-Origin-Resource-Policy','same-origin')
        self.send_header('Content-Security-Policy',"default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'")
        self.end_headers()
        self.wfile.write(body)

    def trusted(self):
        return self.headers.get('Host') in ('127.0.0.1:'+str(self.server.server_port),'localhost:'+str(self.server.server_port))

    def do_GET(self):
        if not self.trusted():
            return self.reply(403,{})
        if self.path in ('/','/NAME_TAG.html'):
            return self.reply(200,(ROOT/'NAME_TAG.html').read_bytes(),'text/html; charset=utf-8')
        if self.path=='/api/status':
            provider,model=assist.config()
            available=publish.enabled()
            return self.reply(200,{'read':True,'pdf':available,'pptx':available and bool(importlib.util.find_spec('pptx')),
                                   'model':(provider+' · '+model) if provider else ''})
        if self.path=='/favicon.ico':
            return self.reply(204,b'')
        return self.reply(404,{})

    def do_POST(self):
        if (not self.trusted() or self.headers.get('Origin')!='http://'+self.headers.get('Host','')
            or self.headers.get('X-Name-Tag')!='1' or self.headers.get_content_type()!='application/json'):
            return self.reply(403,{'error':'Studio와 같은 주소에서 실행하세요.'})
        if not SLOTS.acquire(blocking=False):
            return self.reply(429,{'error':'다른 작업을 마치고 다시 시도하세요.'})
        try:
            self.connection.settimeout(12)
            n=int(self.headers.get('Content-Length',0))
            if not 1<=n<=2_600_000:
                return self.reply(413,{'error':'전송 크기를 확인하세요.'})
            body=self.rfile.read(n).decode('utf-8')
            v=json.loads(body)
            if not isinstance(v,dict):
                raise ValueError('입력 형식을 확인하세요.')
            if self.path=='/api/read':
                return self.reply(200,sources.check_quote(v.get('url'),v.get('quote')))
            if self.path=='/api/suggest':
                return self.reply(200,assist.suggest(v))
            if self.path[5:] in MIMES and self.path.startswith('/api/'):
                kind=self.path[5:]
                return self.reply(200,publish.render(body,kind),MIMES[kind])
            return self.reply(404,{})
        except (ValueError,TypeError,RecursionError) as e:
            return self.reply(422,{'error':str(e)[:220]})
        except ImportError:
            return self.reply(503,{'error':'선택 패키지 설치를 확인하거나 브라우저 인쇄를 사용하세요.'})
        except Exception:
            return self.reply(500,{'error':'작업을 마치지 못했습니다. 기존 정보는 유지됩니다.'})
        finally:
            SLOTS.release()


def run():
    parser=argparse.ArgumentParser()
    parser.add_argument('--port',type=int,default=8742)
    parser.add_argument('--no-browser',action='store_true')
    args=parser.parse_args()
    with ThreadingHTTPServer(('127.0.0.1',args.port),Handler) as server:
        url='http://127.0.0.1:'+str(server.server_port)+'/'
        print('NAME TAG Studio  '+url,flush=True)
        if not args.no_browser:
            webbrowser.open(url)
        try:server.serve_forever()
        except KeyboardInterrupt:pass

if __name__=='__main__':
    run()
