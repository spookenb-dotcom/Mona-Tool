import http.server, os, re, sys, mimetypes
SITE = sys.argv[1]; PK = 'os.environ.get("PKGS", "/tmp/srv/pkgs")'
MAP = {'tesseract.js':'tesseract.js-7.0.0','tesseract.js-core':'tesseract.js-core-7.0.0','jszip':'jszip-3.10.1',
       '@tesseract.js-data/dan':'tesseract.js-data-dan-1.0.0','@tesseract.js-data/eng':'tesseract.js-data-eng-1.0.0'}
mimetypes.add_type('application/wasm','.wasm'); mimetypes.add_type('text/javascript','.js')
class H(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        p = self.path.split('?')[0]; f = None
        m = re.match(r'^/spookenb-dotcom\.github\.io/Mona-Tool(/.*)$', p)
        if m: f = os.path.join(SITE, (m.group(1).lstrip('/') or 'index.html'))
        m = re.match(r'^/cdn\.jsdelivr\.net/npm/((?:@[^/]+/)?[^@/]+)(?:@[^/]+)?/(.*)$', p)
        if m and m.group(1) in MAP: f = os.path.join(PK, MAP[m.group(1)], m.group(2))
        if f and os.path.isdir(f): f = os.path.join(f, 'index.html')
        if not f or not os.path.isfile(f):
            sys.stderr.write('MISS %s\n' % p); self.send_response(404); self.end_headers(); return
        d = open(f,'rb').read(); self.send_response(200)
        self.send_header('Content-Type', mimetypes.guess_type(f)[0] or 'application/octet-stream')
        self.send_header('Content-Length', str(len(d))); self.end_headers(); self.wfile.write(d)
http.server.ThreadingHTTPServer(('0.0.0.0', 8000), H).serve_forever()
