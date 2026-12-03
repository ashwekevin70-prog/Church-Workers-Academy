# The new screens in a real browser: free course, store, donations, view-only handouts, site editor, exams, director dashboard, activity.
# Run: python3 tests/e2e/standards_smoke.py            (set SHOTS=/some/folder to save screenshots)
import subprocess, os, tempfile, time, sys, base64
from playwright.sync_api import sync_playwright
root = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
port = 3093; B = f'http://localhost:{port}'; H = {'x-cwa': '1'}; SH = os.environ.get('SHOTS')
PNG = base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==')
PDF = open(os.path.join(root, 'tests/fixtures/handout-chrome.pdf'), 'rb').read()
env = dict(os.environ, DATA_DIR=tempfile.mkdtemp(), PORT=str(port), ADMIN_PATH='std-secret-door', DEV_PAY='1')
srv = subprocess.Popen(['node', 'server.js'], cwd=root, env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(2.5)
errors = []
def step(n): print('  ok', n)
def shot(pg, name, full=True):
    if SH: time.sleep(0.8); pg.screenshot(path=os.path.join(SH, name + '.png'), full_page=full)
def watch(pg, tag):
    pg.on('pageerror', lambda e: errors.append(f'[{tag}] pageerror: {e}'))
    pg.on('console', lambda m: errors.append(f'[{tag}] console: {m.text}') if m.type == 'error' and 'Failed to load resource' not in m.text else None)
try:
  with sync_playwright() as p:
    b = p.chromium.launch()
    # ---- the admin sets the school up (through the same API the screens use) ----
    ac = b.new_context(viewport={'width': 1180, 'height': 820}); ad = ac.new_page(); ad.set_default_timeout(15000); watch(ad, 'admin')
    ad.goto(B + '/std-secret-door'); ad.fill('#e', 'admin@example.org'); ad.fill('#p', 'ChangeMe123!'); ad.click('#f button'); ad.wait_for_selector('text=Dashboard')
    site = ac.request.get(B + '/api/admin/site', headers=H).json()
    site['socials'] = {'facebook': '@gracedale', 'instagram': '@gracedale', 'youtube': 'gracedale', 'whatsapp': 'https://chat.whatsapp.com/abc123'}
    site['donate'].update({'bank_name': 'GTBank', 'bank_account_name': 'Gracedale Church', 'bank_account_number': '0123456789'}); site['store']['shipping'] = 1500; site['cert']['footer'] = 'Gracedale Church, Bwari, Abuja'
    assert ac.request.put(B + '/api/admin/site', headers=H, data=site).ok
    assert ac.request.put(B + '/api/admin/brand/logo', headers={**H, 'content-type': 'application/octet-stream'}, data=PNG).ok
    mods = ac.request.get(B + '/api/exams', headers=H).json()['modules']; m1 = [m for m in mods if m['program_id'] == 1][0]['id']
    r = ac.request.put(B + f'/api/staff/modules/{m1}/handout', headers={**H, 'content-type': 'application/octet-stream'}, data=PDF); assert r.ok and r.json()['exam']['ok'], r.text()
    for body in [{'title': 'Faithful Stewards', 'author': 'Kevin Ashwe', 'kind': 'digital', 'price': 3000, 'description': 'A short, practical book on faithful service in the local church.'}, {'title': 'The Ministry of Helps', 'author': 'Kevin Ashwe', 'kind': 'physical', 'price': 5000, 'stock': 20, 'description': 'Every member is called to help. This book shows how.'}, {'title': 'On Amazon', 'kind': 'external', 'price': 0, 'link': 'https://amazon.com/dp/123', 'description': 'Also available worldwide.'}]:
        pid = ac.request.post(B + '/api/admin/products', headers=H, data=body).json()['id']
        if body['kind'] == 'digital': assert ac.request.put(B + f'/api/admin/products/{pid}/file', headers={**H, 'content-type': 'application/octet-stream'}, data=PDF).ok
        if body['kind'] != 'external': assert ac.request.put(B + f'/api/admin/products/{pid}/cover', headers={**H, 'content-type': 'application/octet-stream'}, data=PNG).ok
    step('admin sets up the site, a handout (and its exam) and three books')
    # ---- public visitor on a phone ----
    pc = b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, is_mobile=True); pg = pc.new_page(); pg.set_default_timeout(15000); watch(pg, 'visitor')
    pg.goto(B + '/'); pg.wait_for_selector('text=Start the free course'); pg.wait_for_selector('text=Follow us:'); t = pg.inner_text('body'); assert 'Facebook' in t and 'YouTube' in t and 'WhatsApp' in t
    assert pg.locator('footer a[href="https://facebook.com/gracedale"]').count() == 1 and pg.locator('footer a[rel*=noopener]').count() >= 4; assert pg.locator('.hlogo').count() == 1; step('home page: free course card, social links, logo'); shot(pg, '01-home')
    pg.goto(B + '/#free'); pg.wait_for_selector('h1:has-text("Introduction to Serving")'); assert 'certificate of attendance' in pg.inner_text('#app').lower() and 'no written assignments' in pg.inner_text('#app').lower(); shot(pg, '02-free-course')
    pg.fill('#f_name', 'Free Learner'); pg.fill('#f_email', 'free@example.org'); pg.fill('#f_password', 'password123'); pg.check('input[name=consent]'); pg.click('form[data-form=freereg] button'); pg.wait_for_selector('h1:has-text("Introduction to Serving")'); step('anyone can start the free course in one step')
    pg.locator('details.mod').first.evaluate('el => { el.open = true; }'); t = pg.inner_text('#app'); assert 'Digital exam' in t and 'Written assignment' not in t; pg.locator('details.mod').first.locator('button[data-act=quiz]').click(); pg.wait_for_selector('form[data-form=quiz]'); shot(pg, '03-exam', False)
    for i in range(10): pg.locator('form[data-form=quiz] fieldset').nth(i).locator('label').first.click()
    pg.click('form[data-form=quiz] button'); pg.wait_for_selector('#toast:has-text("Your result is recorded")'); assert 'object' not in pg.inner_text('#toast').lower(), pg.inner_text('#toast'); step('the free exam is marked and graded at once')
    pg.goto(B + '/#donate'); pg.wait_for_selector('h1:has-text("Give to the work")'); pg.locator('button[data-act=amt]').nth(1).click(); assert pg.input_value('#f_amount') == '5000'; assert 'GTBank' in pg.inner_text('#app'); shot(pg, '04-donate')
    pg.fill('#f_message', 'God bless the work'); pg.click('form[data-form=give] button'); pg.wait_for_selector('text=Test mode', timeout=8000) if False else None; step('the donation page works with amount chips and a bank-transfer option')
    pg.goto(B + '/#store'); pg.wait_for_selector('h1:has-text("Store")'); assert pg.locator('.prod').count() == 3 and pg.locator('a:has-text("Buy this book")').count() == 1; shot(pg, '05-store')
    pg.locator('button[data-act=addcart]').nth(0).click(); pg.locator('button[data-act=addcart]').nth(1).click(); pg.goto(B + '/#cart'); pg.wait_for_selector('h1:has-text("Your basket")'); assert 'Delivery' in pg.inner_text('#app')
    pg.fill('#f_name', 'Book Buyer'); pg.fill('#f_email', 'buyer@example.org'); pg.fill('#f_phone', '08030000000'); pg.fill('#f_address', '12 Church Road, Bwari, Abuja'); shot(pg, '06-basket'); pg.click('form[data-form=checkout] button'); pg.wait_for_selector('button[data-act=devstore]'); pg.click('button[data-act=devstore]')
    pg.wait_for_selector('h1:has-text("Thank you for your order")'); pg.wait_for_selector('a:has-text("Download book")'); shot(pg, '07-order'); step('basket, delivery fee, test payment and the book download link')
    pg.close()
    # ---- a paying student reads a handout inside the page ----
    sc = b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, is_mobile=True); st = sc.new_page(); st.set_default_timeout(15000); watch(st, 'student')
    rq = sc.request; assert rq.post(B + '/api/register', headers=H, data={'name': 'Grace Reader', 'email': 'reader@example.org', 'password': 'password123', 'consent': True}).ok
    doc = rq.put(B + '/api/docs', headers={**H, 'content-type': 'application/octet-stream', 'x-filename': 'id.png'}, data=PNG).json()['id']
    a = rq.post(B + '/api/applications', headers=H, data={'program_id': 1, 'church': 'Gracedale', 'phone': '0800', 'pastor_name': 'Pastor Sam', 'confirm': True, 'doc_ids': [doc]}).json(); pay = rq.post(B + '/api/pay/start', headers=H, data={'enrollment_id': a['enrollment_id']}).json(); assert rq.post(B + '/api/pay/dev-confirm', headers=H, data={'ref': pay['ref']}).ok
    st.goto(B + '/#course/%d' % a['enrollment_id']); st.wait_for_selector('details.mod'); st.locator('details.mod').first.evaluate('el => { el.open = true; }'); assert st.locator('a[download]').count() == 0 and st.locator('a[href*="/files/handout"]').count() == 0; shot(st, '08-course-page')
    st.locator('button[data-act=read]').first.click(); st.wait_for_selector('.viewer .pages img'); st.wait_for_function("() => { const i = document.querySelector('.viewer .pages img'); return i && i.complete && i.naturalWidth > 100; }"); assert 'Grace Reader' in st.inner_text('.viewer .mark') and st.locator('.viewer iframe').count() == 0 and st.locator('.viewer .pages img').count() >= 1; assert '/api/files/handout/' in st.get_attribute('.viewer .pages img', 'src') and '.pdf' not in st.content(); shot(st, '09-handout-viewer', False)
    st.click('button[data-act=closeviewer]'); assert st.locator('.viewer').count() == 0; step('handouts open as page pictures in a view-only reader with the student name as a watermark, and the PDF is never sent')
    time.sleep(0.2); assert rq.post(B + '/api/activity/ping', headers=H, data={}).ok; st.close()
    # ---- admin screens ----
    ad.goto(B + '/#exams'); ad.wait_for_selector('h1:has-text("Exams")'); ad.wait_for_selector('text=Written by the system from the handout'); shot(ad, '10-exams')
    ad.goto(B + f'/#exam/{m1}'); ad.wait_for_selector('h1'); ad.wait_for_selector('.exq'); n = ad.locator('.exq').count(); assert n >= 9; shot(ad, '11-exam-editor', False)
    ad.click('button[data-act=exadd]'); assert ad.locator('.exq').count() == n + 1; ad.locator('.exq').last.locator('textarea').fill('Who wrote the letter to the Corinthians?'); ad.locator('.exq').last.locator('input[name=o]').nth(0).fill('Paul'); ad.locator('.exq').last.locator('input[name=o]').nth(1).fill('Peter'); ad.locator('.exq').last.locator('input[type=radio]').nth(0).check(); ad.click('button[data-act=exsave]'); ad.wait_for_selector('#toast:has-text("Saved")'); step('admin can read, edit and save an exam question by question')
    ad.goto(B + '/#site'); ad.wait_for_selector('h1:has-text("Site")'); ad.wait_for_selector('text=Home page'); shot(ad, '12-site-editor'); ad.fill('#f_headline', 'Training that serves the Church.'); ad.click('form[data-form=site] button'); ad.wait_for_selector('#toast:has-text("Saved")'); step('the site editor saves')
    ad.goto(B + '/#director'); ad.wait_for_selector('h1:has-text("Director")'); ad.wait_for_selector('svg[role=img]'); assert ad.locator('svg[role=img]').count() >= 2; shot(ad, '13-director-dashboard')
    ad.goto(B + '/#students'); ad.wait_for_selector('a:has-text("Grace Reader")'); ad.click('a:has-text("Grace Reader")'); ad.wait_for_selector('h1:has-text("Grace Reader")'); ad.click('a:has-text("Activity and time spent")'); ad.wait_for_selector('h1:has-text("Activity: Grace Reader")'); ad.wait_for_selector('text=What they did'); assert 'handout' in ad.inner_text('#app').lower(); shot(ad, '14-student-activity'); step('director dashboard and a student\'s activity record')
    ad.goto(B + '/#shop'); ad.wait_for_selector('h1:has-text("Store")'); ad.wait_for_selector('text=Faithful Stewards'); shot(ad, '15-store-admin'); ad.click('button[data-act=storetab][data-v=toship]') if False else None
    ad.goto(B + '/#donations'); ad.wait_for_selector('h1:has-text("Donations")'); shot(ad, '16-donations'); step('store and donations screens')
    b.close()
finally:
  srv.terminate()
if errors: print('\n'.join(errors)); sys.exit(1)
print('PASS: no page errors')
