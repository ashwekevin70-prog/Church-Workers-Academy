# The whole student journey through the real screens on the real catalogue (mobile size):
# sign up, apply with a credential, use a 20% discount code, pay in full, read, take the exam, submit an assignment,
# have it graded online, finish the course and open the certificate.
# Run: python3 tests/e2e/journey.py
import subprocess, os, tempfile, time, sys, base64, json
from playwright.sync_api import sync_playwright
root = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
port = 3094; B = f'http://localhost:{port}'; H = {'x-cwa': '1'}
tmp = tempfile.mkdtemp(); png = os.path.join(tmp, 'letter.png')
open(png, 'wb').write(base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='))
env = dict(os.environ, DATA_DIR=tempfile.mkdtemp(), PORT=str(port), ADMIN_PATH='journey-door', DEV_PAY='1')
srv = subprocess.Popen(['node', 'server.js'], cwd=root, env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(2.5)
errors = []
def step(n): print('  ok', n)
EXAM = [{'q': f'Question {i + 1}: which choice is right?', 'options': ['the right one', 'a wrong one', 'another wrong one', 'one more wrong one'], 'answer': 'the right one'} for i in range(10)]
try:
  with sync_playwright() as p:
    b = p.chromium.launch()
    ac = b.new_context(); ad = ac.new_page(); ad.goto(B + '/journey-door'); ad.fill('#e', 'admin@example.org'); ad.fill('#p', 'ChangeMe123!'); ad.click('#f button'); ad.wait_for_selector('text=Dashboard')
    assert ac.request.post(B + '/api/admin/vouchers', headers=H, data={'program_id': 1, 'count': 1, 'percent': 20, 'label': 'Easter offer'}).ok
    code = [v for v in ac.request.get(B + '/api/admin/vouchers', headers=H).json() if v['label'] == 'Easter offer'][0]['code']; step('admin creates a 20% code')
    ex = ac.request.get(B + '/api/exams', headers=H).json(); mods = [m['id'] for m in ex['modules'] if m['program_id'] == 1]; assert len(mods) == 3
    for m in mods: assert ac.request.put(B + f'/api/exams/{m}', headers=H, data={'questions': EXAM}).ok
    step('admin gives each course an exam (the system writes these from handouts; here they are typed in)')
    sc = b.new_context(viewport={'width': 390, 'height': 844}); pg = sc.new_page(); pg.set_default_timeout(15000)
    pg.on('pageerror', lambda e: errors.append(f'pageerror: {e}'))
    pg.on('console', lambda m: errors.append(f'console: {m.text}') if m.type == 'error' and 'Failed to load resource' not in m.text else None)
    pg.goto(B + '/#register'); pg.wait_for_selector('form[data-form=register]')
    pg.fill('#f_name', 'Journey Student'); pg.fill('#f_email', 'journey@example.org'); pg.fill('#f_password', 'password123'); pg.check('input[name=consent]'); pg.click('form[data-form=register] button')
    pg.wait_for_selector('#toast:has-text("Welcome")'); step('create account')
    pg.goto(B + '/#apply/1'); pg.wait_for_selector('form[data-form=apply]')
    pg.fill('#f_phone', '08012345678'); pg.fill('#f_church', 'Gracedale Church'); pg.fill('#f_pastor_name', 'Pastor Sam')
    pg.set_input_files('#up', png); pg.wait_for_selector('#docs >> text=letter.png'); pg.check('input[name=confirm]'); pg.click('form[data-form=apply] button')
    pg.wait_for_selector('h1:has-text("Pay tuition")'); assert pg.locator('#payamt').count() == 0
    pg.fill('#f_code', code); pg.click('form[data-form=redeem] button'); pg.wait_for_function("() => document.body.innerText.includes('12,000')"); step('a 20% code lowers the fee to 12,000')
    pg.click('button[data-act=pay]'); pg.click('button[data-act=devpay]'); pg.wait_for_selector('h1:has-text("Certificate in Ministry Operations")'); step('pay in full and the course opens')
    t = pg.inner_text('#app'); assert 'Balance to clear' not in t and 'Exam and assignments' in t and 'Written assignment' in t; step('each course shows its exam and assignment')
    assert pg.locator('a[download]').count() == 0, 'no download links on the course page'
    d = pg.locator('details.mod').first; d.evaluate('el => { el.open = true; }')
    # exam, in the real screen
    d.locator('button[data-act=quiz]').click(); pg.wait_for_selector('form[data-form=quiz]')
    for i in range(10): pg.locator('form[data-form=quiz] fieldset').nth(i).locator('label:has-text("the right one")').first.click()
    pg.click('form[data-form=quiz] button'); pg.wait_for_selector('#toast:has-text("You scored 100%")'); step('take the exam and see the marks at once')
    # assignment, in the real screen
    pg.locator('details.mod').first.evaluate('el => { el.open = true; }')
    pg.locator('details.mod').first.locator('details.small summary').first.click(); pg.locator('details.mod').first.locator('button[data-act=work]').click(); pg.wait_for_selector('form[data-form=work]')
    pg.fill('#f_body', 'The main teaching of this course is faithful service. I will apply it by arriving early and serving with joy. See 1 Corinthians 4:2 and Luke 16:10.'); pg.click('form[data-form=work] button'); pg.wait_for_selector('#toast:has-text("Submitted")'); step('submit the written assignment')
    pg.wait_for_selector('text=Waiting to be graded'); mark = pg.inner_text('#app'); assert 'Course score: 60 out of 100' in mark, mark[:400]; step('the exam already counts: 60 out of 100')
    # the lecturer grades online
    subs = ac.request.get(B + '/api/staff/submissions', headers=H).json(); assert subs and subs[0]['name'] == 'Journey Student'
    assert ac.request.post(B + '/api/staff/grade', headers=H, data={'id': subs[0]['id'], 'score': 38, 'feedback': 'Well done.'}).ok; step('lecturer grades it online (38 of 40)')
    pg.reload(); pg.wait_for_selector('details.mod'); pg.locator('details.mod').first.evaluate('el => { el.open = true; }')
    assert 'Course score: 98 out of 100' in pg.inner_text('#app'); step('course score is now 98 out of 100')
    pg.locator('details.mod').first.locator('button[data-act=done]').click(); pg.wait_for_function("() => document.querySelectorAll('details.mod .tag.green').length >= 1"); step('mark the first course complete')
    # the other two courses are finished quickly through the same server rules
    rq = sc.request; cs = rq.get(B + '/api/learn/courses', headers=H).json()[0]
    for m in cs['modules'][1:]:
      assert rq.post(B + '/api/learn/quiz', headers=H, data={'module_id': m['id'], 'answers': ['the right one'] * 10}).ok
      assert rq.post(B + '/api/learn/submit', headers=H, data={'module_id': m['id'], 'assignment_no': 1, 'body': 'My assignment answer for this course.'}).ok
    for s_ in ac.request.get(B + '/api/staff/submissions', headers=H).json():
      if s_['score'] is None: assert ac.request.post(B + '/api/staff/grade', headers=H, data={'id': s_['id'], 'score': 40}).ok
    pg.goto(B + '/#course/' + str(cs['id'])); pg.wait_for_selector('details.mod')
    for i in (1, 2):
      d = pg.locator('details.mod').nth(i); d.evaluate('el => { el.open = true; }'); d.locator('button[data-act=done]').click()
      if i == 1: pg.wait_for_function("() => document.querySelectorAll('details.mod .tag.green').length >= 2")
    pg.wait_for_selector('text=Certificate of Completion'); step('finishing the last course graduates the student and opens the certificate')
    pg.wait_for_selector('text=Share your achievement'); pg.wait_for_selector('a:has-text("Share on WhatsApp")'); step('certificate share buttons')
    pg.goto(B + '/#learn'); pg.wait_for_selector('text=Share your testimony'); step('learning page after graduation')
    b.close()
finally:
  srv.terminate()
if errors: print('\n'.join(errors)); sys.exit(1)
print('PASS: whole journey, no page errors')
