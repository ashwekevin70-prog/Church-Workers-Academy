# Opens the new public pages in a real browser and fails on any page error. Run: python3 tests/e2e/growth_smoke.py
import subprocess, os, tempfile, time, sys
from playwright.sync_api import sync_playwright
root = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
port = 3097; B = f'http://localhost:{port}'
env = dict(os.environ, DATA_DIR=tempfile.mkdtemp(), PORT=str(port), ADMIN_PATH='smoke-door')
srv = subprocess.Popen(['node', 'server.js'], cwd=root, env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(2.5)
errors = []
def step(n): print('  ok', n)
try:
  with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_context(viewport={'width': 390, 'height': 800}).new_page()
    pg.on('pageerror', lambda e: errors.append(f'pageerror: {e}'))
    pg.on('console', lambda m: errors.append(f'console: {m.text}') if m.type == 'error' and 'Failed to load resource' not in m.text else None)
    pg.goto(B + '/'); pg.wait_for_selector('.hero'); pg.wait_for_selector('text=Not sure where to start?'); step('home shows the finder prompt')
    pg.goto(B + '/#finder'); pg.wait_for_selector('h1:has-text("Find my course")'); pg.select_option('#f_who', 'leader'); pg.select_option('#f_exp', 'new'); pg.click('form[data-form=finder] button')
    pg.wait_for_selector('h1:has-text("Your recommendation")'); t = pg.inner_text('#app'); tl = t.lower(); assert 'leadership' in tl and 'best fit' in tl and 'start here' in tl, t[:300]  # tags are shown in capitals; step('finder recommends a leadership programme')
    pg.click('button[data-act=finderagain]'); pg.wait_for_selector('#f_who'); pg.select_option('#f_who', 'pastor'); pg.click('form[data-form=finder] button'); pg.wait_for_selector('h1:has-text("Your recommendation")'); assert 'pastoral' in pg.inner_text('#app').lower(); step('finder recommends the pastors programme')
    pg.goto(B + '/#programmes'); pg.wait_for_selector('.card a:has-text("Details")'); pg.click('.card a:has-text("Details")')
    pg.wait_for_selector('h2:has-text("What it costs")'); pg.wait_for_selector('h2:has-text("Free preview")'); t = pg.inner_text('#app'); assert 'paid in full to start' in t and 'repeat' in t; step('programme page shows cost guide and free preview')
    pg.goto(B + '/#help'); pg.wait_for_selector('#faqq'); n0 = pg.locator('#faqs details').count(); assert n0 > 0
    pg.fill('#faqq', 'zzzzqqqq'); pg.wait_for_selector('text=No match'); pg.fill('#faqq', ''); assert pg.locator('#faqs details').count() == n0; step('help search filters and resets')
    pg.goto(B + '/#info'); pg.wait_for_selector('form[data-form=info]'); pg.fill('#f_name', 'Test Person'); pg.fill('#f_email', 'tp@example.org'); pg.fill('#f_question', 'Hello'); pg.check('input[name=consent]'); pg.click('form[data-form=info] button'); pg.wait_for_selector('#toast:has-text("Thank you")'); step('request-info form sends')
    for h, sel in [('#faculty', 'h1:has-text("Faculty")'), ('#testimonies', 'h1:has-text("What students say")'), ('#free', 'h1')]:
      pg.goto(B + '/' + h); pg.wait_for_selector(sel); step(h + ' opens')
    pg.goto(B + '/#post/1'); pg.wait_for_selector('h1'); step('article page opens')
    b.close()
finally:
  srv.terminate()
if errors: print('\n'.join(errors)); sys.exit(1)
print('PASS: no page errors')
