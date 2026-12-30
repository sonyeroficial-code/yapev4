#!/usr/bin/env python3
"""Servidor HTTP local para SPA Angular. No realiza llamadas remotas."""
from http.server import SimpleHTTPRequestHandler,ThreadingHTTPServer
from pathlib import Path
import os
os.chdir(Path(__file__).resolve().parent)
class SPAHandler(SimpleHTTPRequestHandler):
    def end_headers(self):
        # La vista de Acode puede guardar archivos JS de una version anterior.
        self.send_header('Cache-Control', 'no-store, no-cache, must-revalidate')
        self.send_header('Pragma', 'no-cache')
        self.send_header('Expires', '0')
        super().end_headers()
    def do_GET(self):
        path=self.path.split('?',1)[0].split('#',1)[0]
        if not (Path(os.getcwd()) / path.lstrip('/')).exists() and '.' not in path.rsplit('/',1)[-1]:
            self.path='/index.html'
        return super().do_GET()
if __name__=='__main__':
    port=int(os.environ.get('PORT','8765'))
    print(f'App local: http://localhost:{port} (Ctrl+C para cerrar)', flush=True)
    ThreadingHTTPServer(('127.0.0.1',port), SPAHandler).serve_forever()
