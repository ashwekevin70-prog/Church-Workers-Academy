"""Takes the portal pictures shown on the home page, from a throw-away demo student (no real data).
Run: python3 tests/e2e/make_screenshots.py   -> writes public/img/portal-*.webp (small files: these load on every visitor's phone)"""
import os, subprocess, tempfile, time, urllib.request, json, sys
from playwright.sync_api import sync_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
PORT = 3921; data = tempfile.mkdtemp(prefix='cwa-shots-'); base = f'http://127.0.0.1:{PORT}'
env = dict(os.environ, DATA_DIR=data, PORT=str(PORT), BASE_URL=base, DEV_PAY='1', ADMIN_EMAIL='admin@example.org', ADMIN_PASSWORD='ChangeMe123!')
srv = subprocess.Popen(['node', 'server.js'], env=env, cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
for _ in range(60):
    try: urllib.request.urlopen(base + '/api/config'); break
    except Exception: time.sleep(0.25)
def post(p, b, ck=None):
    h = {'x-cwa': '1', 'content-type': 'application/json'}
    if ck: h['cookie'] = ck
    try: return urllib.request.urlopen(urllib.request.Request(base + '/api/' + p, json.dumps(b).encode(), h))
    except urllib.error.HTTPError as e: sys.exit(f'{p}: {e.code} {e.read().decode()[:200]}')
try:
    r = post('register', {'name': 'Demo Student', 'email': 'demo@example.org', 'password': 'password123', 'consent': True}); ck = r.headers['set-cookie'].split(';')[0]
    progs = json.load(urllib.request.urlopen(urllib.request.Request(base + '/api/programs', headers={'x-cwa': '1'})))
    pid = progs[0]['id']   # the first programme, the Certificate in Ministry Operations
    subprocess.run(['node', '--input-type=module', '-e', f"import {{run}} from '{ROOT}/lib/db.js'; run(\"INSERT INTO user_docs(user_id,file,orig,mime,size) VALUES(2,'demo','demo.pdf','application/pdf',1)\")"], env=env, cwd=ROOT, check=True, stderr=subprocess.DEVNULL)
    a = json.load(post('applications', {'doc_ids': [1], 'program_id': pid, 'church': 'Demo Church', 'phone': '0800', 'pastor_name': 'Pastor Demo', 'confirm': True}, ck))
    p = json.load(post('pay/start', {'enrollment_id': a['enrollment_id']}, ck)); post('pay/dev-confirm', {'ref': p['ref']}, ck)
    # three finished courses and one in progress, written straight to the demo database
    script = f"""
import {{get, all, run}} from '{ROOT}/lib/db.js'; import {{assignmentsOf}} from '{ROOT}/lib/domain.js';
const e = get('SELECT * FROM enrollments WHERE id=?', {a['enrollment_id']}), prog = get('SELECT * FROM programs WHERE id=?', e.program_id), mods = all('SELECT * FROM modules WHERE program_id=? ORDER BY pos', e.program_id);
mods.slice(0, 3).forEach((m, i) => {{
  const done = i < 2, pts = [0.96, 0.92][i] ?? 0;
  if (done) {{ for (const x of assignmentsOf(m, prog)) run('INSERT INTO submissions(enrollment_id,module_id,body,score,assignment_no,graded_at) VALUES(?,?,?,?,?,CURRENT_TIMESTAMP)', e.id, m.id, 'Demo answer', Math.round(x.marks * pts), x.no); run('INSERT INTO quiz_attempts(enrollment_id,module_id,pct) VALUES(?,?,?)', e.id, m.id, Math.round(pts * 100)); run("INSERT INTO progress(enrollment_id,module_id,done_at) VALUES(?,?,datetime('now'))", e.id, m.id); }}
  else {{ const asg = assignmentsOf(m, prog)[0]; if (asg) run('INSERT INTO submissions(enrollment_id,module_id,body,assignment_no) VALUES(?,?,?,?)', e.id, m.id, 'Demo answer', asg.no); }}
}});
"""
    subprocess.run(['node', '--input-type=module', '-e', script], env=env, cwd=ROOT, check=True, stderr=subprocess.DEVNULL)
    with sync_playwright() as pw:
        b = pw.chromium.launch(); ctx = b.new_context(viewport={'width': 1180, 'height': 820}, device_scale_factor=1.5)
        ctx.add_cookies([{'name': 'cwa', 'value': ck.split('=', 1)[1], 'url': base}]); pg = ctx.new_page()
        for route, name, h in [('dashboard', 'portal-dashboard', 900), ('course/%d' % a['enrollment_id'], 'portal-course', 820), ('transcript', 'portal-transcript', 760)]:
            pg.goto(f'{base}/#{route}'); pg.wait_for_timeout(1200)
            if name == 'portal-course':
                d = pg.query_selector('details.mod'); d and d.evaluate('e => e.open = true'); pg.wait_for_timeout(400)
            tmp = os.path.join(tempfile.gettempdir(), name + '.png'); pg.screenshot(path=tmp, clip={'x': 0, 'y': 0, 'width': 1180, 'height': h})
            from PIL import Image  # pip install pillow
            im = Image.open(tmp).convert('RGB'); im = im.resize((1100, round(im.height * 1100 / im.width)), Image.LANCZOS); im.save(f'{ROOT}/public/img/{name}.webp', 'WEBP', quality=78, method=6)
        b.close()
finally:
    srv.terminate()
print('screenshots written')
