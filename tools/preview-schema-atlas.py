#!/usr/bin/env python3
"""Row-free local preview. Explicit resource allowlist; never serves repo files."""
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit
import argparse

ROOT = Path(__file__).resolve().parents[1]
ATLAS = '/research/database-atlas'
FONT = '/fonts/v16-Dxxo8j6PP2D_kU2muijlGMWWMmk.woff2'
RESOURCES = {
    ATLAS: ('src/research/atlas.html','text/html; charset=utf-8'),
    ATLAS+'/': ('src/research/atlas.html','text/html; charset=utf-8'),
    ATLAS+'/atlas.css': ('src/research/atlas.css','text/css; charset=utf-8'),
    ATLAS+'/atlas.js': ('src/research/atlas-client.js','text/javascript; charset=utf-8'),
    ATLAS+'/schema.json': ('src/research/schema-snapshot.json','application/json; charset=utf-8'),
    FONT: ('public'+FONT,'font/woff2'),
}


class Preview(BaseHTTPRequestHandler):
    def do_GET(self):
        path = urlsplit(self.path).path
        if path == '/':
            self.send_response(302);self.send_header('Location',ATLAS);self.end_headers();return
        resource = RESOURCES.get(path)
        if not resource:
            self.send_error(404);return
        body = (ROOT/resource[0]).read_bytes()
        self.send_response(200)
        self.send_header('Content-Type',resource[1]);self.send_header('Content-Length',str(len(body)))
        self.send_header('Cache-Control','no-store');self.send_header('X-Robots-Tag','noindex, nofollow, noarchive')
        self.send_header('Referrer-Policy','no-referrer');self.send_header('X-Content-Type-Options','nosniff')
        # No frame-ancestors here: Arena embeds this PREVIEW. The production
        # Worker keeps its normal anti-framing security headers.
        self.send_header('Content-Security-Policy',"default-src 'none'; style-src 'self'; font-src 'self'; script-src 'self'; connect-src 'self'; img-src 'self' data:; object-src 'none'; base-uri 'self'")
        self.end_headers()
        if self.command != 'HEAD':self.wfile.write(body)

    do_HEAD = do_GET

    def do_POST(self):
        self.send_response(405);self.send_header('Allow','GET, HEAD');self.end_headers()


if __name__ == '__main__':
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('--port',type=int,default=4173);args=parser.parse_args()
    print('Row-free atlas preview: 0.0.0.0:'+str(args.port),flush=True)
    ThreadingHTTPServer(('0.0.0.0',args.port),Preview).serve_forever()
