# Logged-in screens: student pace, certificate sharing, admin settings, pace, testimonies, module preview.
# Run: python3 tests/e2e/growth_smoke2.py
import subprocess, os, tempfile, time, sys
from playwright.sync_api import sync_playwright
root = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
port = 3095; B = f'http://localhost:{port}'
env = dict(os.environ, DATA_DIR=tempfile.mkdtemp(), PORT=str(port), ADMIN_PATH='smoke-door', SEED_SAMPLE='1', DEV_PAY='1')
srv = subprocess.Popen(['node', 'server.js'], cwd=root, env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(2.5)
errors = []; H = {'x-cwa': '1'}
def step(n): print('  ok', n)
def watch(pg, tag):
  pg.on('pageerror', lambda e: errors.append(f'[{tag}] pageerror: {e}'))
  pg.on('console', lambda m: errors.append(f'[{tag}] console: {m.text}') if m.type == 'error' and 'Failed to load resource' not in m.text else None)
try:
  with sync_playwright() as p:
    b = p.chromium.launch()
    # simple mode for this check: it looks at screens, not at the exam rules (tests/e2e/journey.py covers those)
    boot = b.new_context(); bp = boot.new_page(); bp.goto(B + '/smoke-door'); bp.fill('#e', 'admin@example.org'); bp.fill('#p', 'ChangeMe123!'); bp.click('#f button'); bp.wait_for_selector('text=Dashboard')
    assert boot.request.put(B + '/api/admin/settings', headers=H, data={'intake_open': '1', 'repeat_percent': 75, 'quiz_attempts': 3, 'whatsapp': '', 'whatsapp_group': '', 'contact_email': '', 'cert_signer_name': '', 'cert_signer_title': '', 'next_intake_date': '', 'next_intake_label': '', 'pace_days': 14, 'require_tests': '0', 'assignment_attempts': 3}).ok
    # ---- student (set up through the API, then look at the screens) ----
    sc = b.new_context(viewport={'width': 390, 'height': 800}); st = sc.new_page(); watch(st, 'student'); rq = sc.request
    assert rq.post(B + '/api/register', headers=H, data={'name': 'Test Student', 'email': 'ts@example.org', 'password': 'password123', 'consent': True}).ok
    a = rq.post(B + '/api/applications', headers=H, data={'program_id': 1, 'church': 'Gracedale', 'phone': '0800', 'pastor_name': 'Pastor Sam', 'confirm': True}).json(); assert a.get('status') == 'approved', a
    pay = rq.post(B + '/api/pay/start', headers=H, data={'enrollment_id': a['enrollment_id']}).json(); assert rq.post(B + '/api/pay/dev-confirm', headers=H, data={'ref': pay['ref']}).ok
    st.goto(B + '/#learn'); st.wait_for_selector('text=On track'); step('student sees the pace tag')
    st.goto(B + '/#course/%d' % a['enrollment_id']); st.wait_for_selector('.prog + p'); st.wait_for_selector('span.tag:has-text("On track")'); step('course page shows pace')
    mods = rq.get(B + '/api/learn/courses', headers=H).json()[0]['modules']
    for m in mods: assert rq.post(B + '/api/learn/progress', headers=H, data={'module_id': m['id']}).ok
    st.goto(B + '/#learn'); st.wait_for_selector('text=Share your testimony'); step('graduate sees the testimony prompt')
    st.goto(B + '/#certificate/%d' % a['enrollment_id']); st.wait_for_selector('text=Share your achievement'); st.wait_for_selector('a:has-text("Share on WhatsApp")')
    st.wait_for_function("() => { const i = document.querySelector('img[src^=\"/api/badge/\"]'); return i && i.complete && i.naturalWidth > 0; }"); step('certificate page shows a working badge and share buttons')
    st.goto(B + '/#testimonies'); st.wait_for_selector('form[data-form=testimony]'); st.fill('#f_quote', 'This training changed how I serve in church every week.'); st.check('input[name=consent]'); st.click('form[data-form=testimony] button'); st.wait_for_selector('#toast:has-text("review")'); step('graduate submits a testimony')
    # ---- admin ----
    ac = b.new_context(viewport={'width': 1100, 'height': 800}); ad = ac.new_page(); watch(ad, 'admin')
    ad.goto(B + '/smoke-door'); ad.fill('#e', 'admin@example.org'); ad.fill('#p', 'ChangeMe123!'); ad.click('#f button'); ad.wait_for_selector('text=Dashboard'); step('admin signs in')
    ad.goto(B + '/#settings'); ad.wait_for_selector('#f_next_intake_date'); ad.fill('#f_next_intake_date', '2099-01-20'); ad.fill('#f_next_intake_label', 'January intake'); ad.click('form[data-form=settings] button'); ad.wait_for_selector('#toast:has-text("Saved")'); step('admin sets the next intake')
    ad.goto(B + '/#tmadmin'); ad.wait_for_selector('button:has-text("Approve")'); ad.click('button:has-text("Approve")'); ad.wait_for_selector('span.tag.green:has-text("approved")'); step('admin approves the testimony')
    ad.goto(B + '/#behind'); ad.wait_for_selector('h1:has-text("Pace")'); step('pace page opens')
    ad.goto(B + '/#students'); ad.wait_for_selector('a:has-text("Test Student")'); ad.click('a:has-text("Test Student")'); ad.wait_for_selector('h1:has-text("Test Student")'); step('student page opens')
    ad.goto(B + '/#manage'); ad.wait_for_selector('details.mod summary'); ad.click('details.mod summary'); ad.wait_for_selector('button[data-act=editmod]'); ad.click('button[data-act=editmod]'); ad.wait_for_selector('input[name=preview]'); step('module editor has the preview checkbox')
    ad.keyboard.press('Escape')
    pg = sc.new_page(); watch(pg, 'public'); pg.goto(B + '/'); pg.wait_for_selector('text=January intake'); pg.wait_for_selector('text=What students say'); pg.wait_for_selector('text=Test Student'); step('home shows the intake countdown and the approved testimony')
    b.close()
finally:
  srv.terminate()
if errors: print('\n'.join(errors)); sys.exit(1)
print('PASS: no page errors')
