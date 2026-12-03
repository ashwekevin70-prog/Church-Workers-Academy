"""Opens key pages at Android phone sizes and fails on horizontal overflow or page errors.
Run: python3 tests/e2e/mobile_smoke.py   (starts its own server on a temporary data folder)"""
import os, subprocess, sys, tempfile, time, urllib.request, json
from playwright.sync_api import sync_playwright
PORT = 3917; data = tempfile.mkdtemp(prefix='cwa-mob-'); shots = os.environ.get('SHOTS', '')
env = dict(os.environ, DATA_DIR=data, PORT=str(PORT), BASE_URL=f'http://127.0.0.1:{PORT}', DEV_PAY='1', SEED_SAMPLE='1', ADMIN_EMAIL='admin@example.org', ADMIN_PASSWORD='ChangeMe123!')
srv = subprocess.Popen(['node', 'server.js'], env=env, stdout=subprocess.PIPE, text=True)
base = f'http://127.0.0.1:{PORT}'
for _ in range(50):
    try: urllib.request.urlopen(base + '/api/config'); break
    except Exception: time.sleep(0.2)
bad = []
def post(p, b, cookie=None):
    h = {'x-cwa': '1', 'content-type': 'application/json'}
    if cookie: h['cookie'] = cookie
    r = urllib.request.urlopen(urllib.request.Request(base + '/api/' + p, json.dumps(b).encode(), h)); return r
try:
    r = post('register', {'name': 'Mobile Student', 'email': 'mob@example.org', 'password': 'password123', 'consent': True}); ck = r.headers['set-cookie'].split(';')[0]
    a = json.load(post('applications', {'program_id': 1, 'church': 'Gracedale', 'phone': '0800', 'pastor_name': 'Pastor Sam', 'confirm': True}, ck))
    p = json.load(post('pay/start', {'enrollment_id': a['enrollment_id']}, ck)); post('pay/dev-confirm', {'ref': p['ref']}, ck)
    with sync_playwright() as pw:
        b = pw.chromium.launch()
        for name, w, h in [('android-small', 360, 640), ('android-medium', 393, 851), ('android-large', 412, 915)]:
            ctx = b.new_context(viewport={'width': w, 'height': h}, device_scale_factor=2, is_mobile=True, has_touch=True)
            ctx.add_cookies([{'name': 'cwa', 'value': ck.split('=', 1)[1], 'url': base}])
            pg = ctx.new_page(); pg.on('pageerror', lambda e, n=name: bad.append(f'{n} js error: {e}'))
            for route in ['home', 'about', 'admissions', 'free', 'programmes', 'academics', 'policies', 'policies/academic-regulations', 'dashboard', 'learn', 'transcript', 'profile', 'login']:
                pg.goto(f'{base}/#{route}'); pg.wait_for_timeout(700)
                ov = pg.evaluate('document.documentElement.scrollWidth - document.documentElement.clientWidth')
                if ov > 1: bad.append(f'{name} #{route}: horizontal overflow {ov}px')
                if shots and route in ('dashboard', 'home'): pg.screenshot(path=f'{shots}/{name}-{route.replace("/", "_")}.png')
            ctx.close()
        b.close()
finally:
    srv.terminate()
print('\n'.join(bad) or 'mobile smoke: all pages fit Android widths, no page errors')
sys.exit(1 if bad else 0)
