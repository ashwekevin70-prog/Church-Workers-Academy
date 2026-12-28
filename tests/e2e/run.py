import subprocess, time, os, tempfile, sys, re
from playwright.sync_api import sync_playwright, expect
data = tempfile.mkdtemp(); port = 3081
env = dict(os.environ, DATA_DIR=data, PORT=str(port), ADMIN_PATH='e2e-secret-door')
srv = subprocess.Popen(['node','server.js'], cwd=os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))), env=env, stdout=open(os.path.join(tempfile.gettempdir(),'cwa-e2e-server.log'),'w'), stderr=subprocess.STDOUT)
time.sleep(2.5)
B = f'http://localhost:{port}'
pdf = os.path.join(data,'lecture.pdf'); open(pdf,'wb').write(b'%PDF-1.4\n1 0 obj<<>>endobj\n%%EOF')
errors=[]; ok=[]
def watch(page, tag):
    page.on('pageerror', lambda e: errors.append(f'[{tag}] pageerror: {e}'))
    page.on('console', lambda m: errors.append(f'[{tag}] console.{m.type}: {m.text}') if m.type=='error' and 'vimeo' not in m.text and 'Failed to load resource' not in m.text else None)
def step(name): ok.append(name); print('  ok', name)
try:
  with sync_playwright() as p:
    br = p.chromium.launch()
    # ---------- admin ----------
    ac = br.new_context(viewport={'width':1100,'height':800}); adm = ac.new_page(); watch(adm,'admin')
    # the public site must not reveal an admin door
    pub = ac.new_page(); pub.goto(B+'/'); pub.wait_for_selector('.h-hero'); html=pub.content()
    assert 'e2e-secret-door' not in html and 'Administrator sign in' not in html; pub.goto(B+'/admin'); pub.wait_for_selector('.h-hero'); assert pub.locator('#f').count()==0; step('no admin link or page on the public site')
    pub.goto(B+'/#login'); pub.fill('#f_email','admin@example.org'); pub.fill('#f_password','ChangeMe123!'); pub.click('form[data-form=login] button'); pub.wait_for_selector('#toast.bad'); assert 'email and password do not match' in pub.inner_text('#toast'); step('student portal refuses admin credentials')
    pub.goto(B+'/#lecturer-login'); pub.wait_for_selector('h1:has-text("Lecturer portal")'); step('lecturer portal page')
    adm.goto(B+'/e2e-secret-door'); adm.wait_for_selector('h1:has-text("Administrator sign in")'); adm.fill('#e','admin@example.org'); adm.fill('#p','ChangeMe123!'); adm.click('#f button')
    adm.wait_for_selector('text=Dashboard'); step('admin signs in through the secret address')
    adm.goto(B+'/#manage'); adm.wait_for_selector('details.mod summary'); adm.locator('details.mod summary').first.click()
    adm.locator('button[data-act=editmod]').first.click(); adm.wait_for_selector('dialog form[data-form=mod]')
    adm.fill('dialog #f_title','The Heart of Service'); adm.fill('dialog #f_video_url','https://vimeo.com/123456789')
    adm.fill('dialog #f_quiz','Who built the ark? | Noah | Moses; Noah; Abraham\nCapital of Nigeria? | Abuja')
    adm.set_input_files('dialog input[data-modup]', pdf); adm.wait_for_selector('dialog #upst .ok')
    adm.click('dialog form[data-form=mod] button:has-text("Save module")'); adm.wait_for_selector('#toast.show'); step('admin edits module: PDF, video, quiz')
    # ---------- student ----------
    sc = br.new_context(viewport={'width':390,'height':800}, accept_downloads=True); st = sc.new_page(); watch(st,'student')
    st.goto(B+'/'); st.wait_for_selector('.h-hero'); st.screenshot(path=os.path.join(tempfile.gettempdir(),'cwa-e2e-home.png')); step('home renders (mobile)')
    st.goto(B+'/#programmes'); st.wait_for_selector('.card h3'); st.screenshot(path=os.path.join(tempfile.gettempdir(),'cwa-e2e-programmes.png')); step('programmes list')
    st.goto(B+'/#apply/1'); st.wait_for_selector('#f_email')  # redirected to login/register
    st.goto(B+'/#register'); st.fill('#f_name','Grace Student'); st.fill('#f_email','grace@t.org'); st.fill('#f_password','password123'); st.check('input[name=consent]'); st.click('form[data-form=register] button')
    st.wait_for_selector('text=My learning'); step('student registers')
    st.goto(B+'/#apply/1'); st.wait_for_selector('form[data-form=apply]'); st.fill('#f_church','Gracedale'); st.fill('#f_phone','08012345678'); st.fill('#f_pastor_name','Pastor Sam'); st.select_option('#f_education','Diploma or OND'); st.check('input[name=confirm]'); st.click('form[data-form=apply] button')
    st.wait_for_selector('text=Pay tuition'); step('instant approval -> pay page')
    st.click('button[data-act=pay]'); st.wait_for_selector('button[data-act=devpay]'); st.click('button[data-act=devpay]')
    st.wait_for_selector('details.mod'); step('payment confirmed -> classes open')
    st.evaluate("document.querySelector('details.mod').open=true")
    assert st.locator('a:has-text("Download PDF")').count()>=1; step('PDF download link shown')
    with st.expect_download() as d: st.click('a:has-text("Download PDF")')
    assert open(d.value.path(),'rb').read(4)==b'%PDF'; step('PDF actually downloads')
    st.click('button[data-act=watch]'); src=st.locator('.video iframe').get_attribute('src'); assert 'player.vimeo.com/video/123456789' in src; step('video embeds (no file link)')
    html=st.content(); assert 'Abuja' not in html, 'quiz answer leaked into page'; step('quiz answers not in page')
    st.click('button[data-act=quiz]'); st.wait_for_selector('dialog form[data-form=quiz]'); st.check('dialog input[value=Noah]'); st.fill('dialog input[name=q1]','abuja'); st.click('dialog button:has-text("Submit answers")')
    st.wait_for_selector('text=best score 100%'); step('quiz taken and marked')
    st.screenshot(path=os.path.join(tempfile.gettempdir(),'cwa-e2e-course.png'), full_page=True)
    st.click('button[data-act=done]'); st.wait_for_selector('text=Mark as not done', state='attached'); step('module marked complete')
    # ---------- announcement -> student ----------
    adm.goto(B+'/#announce'); adm.wait_for_selector('form[data-form=announce]'); adm.fill('#f_title','Exam week'); adm.fill('#f_body','Exams hold next week. Be ready.'); adm.select_option('#f_audience','all'); adm.click('form[data-form=announce] button')
    adm.wait_for_selector('#toast.show'); step('admin posts announcement')
    st.goto(B+'/#profile'); st.reload(); st.wait_for_selector('nav a:has-text("Board") .dot'); step('student sees unread badge')
    st.goto(B+'/#board'); st.wait_for_selector('text=Exam week'); step('announcement on board')
    st.goto(B+'/#profile'); st.wait_for_selector('form[data-form=profile]'); step('profile page')
    st.goto(B+'/#transcript'); st.wait_for_selector('text=Transcript'); step('transcript page')
    st.goto(B+'/#give'); st.wait_for_selector('form[data-form=give]'); step('give page')
    st.goto(B+'/#page/faq'); st.wait_for_selector('h2'); st.goto(B+'/#page/privacy'); st.wait_for_selector('h2'); step('FAQ + privacy pages')

    # ---------- v2.1 features ----------
    for path_, text in [('/p/1','Apply for this programme'),('/programmes','Diploma in Church Leadership'),('/info/faq','Who can enrol'),('/sitemap.xml','/p/1'),('/robots.txt','Sitemap')]:
        assert text in st.request.get(B+path_).text(), path_
    step('search-engine pages, sitemap, robots')
    st.goto(B+'/#page/calendar'); st.wait_for_selector('h1:has-text("Academic calendar")'); st.goto(B+'/#scholarship'); st.wait_for_selector('form[data-form=scholar]'); step('calendar + scholarship pages')
    st.fill('#f_reason','I serve as a children teacher and cannot afford the fee this year. Please help.'); st.click('form[data-form=scholar] button'); st.wait_for_selector('text=Your requests'); step('student asks for scholarship')
    adm.goto(B+'/#scholarships'); adm.wait_for_selector('button[data-act=schdec]'); adm.click('button[data-act=schdec][data-status=approved]'); adm.click('dialog button:has-text("Approve and email the code")'); adm.wait_for_selector('#toast.show'); step('admin approves scholarship')
    st.goto(B+'/#sponsor'); st.wait_for_selector('form[data-form=sponsor]'); st.select_option('#f_program_id','3'); st.fill('#f_seats','2'); st.click('form[data-form=sponsor] button'); st.wait_for_selector('button[data-act=devsponsor]'); st.click('button[data-act=devsponsor]')
    st.wait_for_selector('text=My sponsorship codes'); code=st.locator('b').first.inner_text(); assert code.startswith('SP-'); step('sponsor pays and gets codes')
    st.goto(B+'/#apply/3'); st.wait_for_selector('form[data-form=apply]'); st.fill('#f_pastor_name','Pastor Sam'); st.check('input[name=confirm]'); st.click('form[data-form=apply] button'); st.wait_for_selector('form[data-form=redeem]')
    st.fill('form[data-form=redeem] input[name=code]', code); st.click('form[data-form=redeem] button'); st.wait_for_selector('details.mod'); step('worker redeems code and classes open')
    st.goto(B+'/#learn'); st.click('a:has-text("Open materials"), a:has-text("Continue") >> nth=0'); st.wait_for_selector('details.mod')
    st.evaluate("document.querySelector('details.mod').open=true"); st.click('button[data-act=qa] >> nth=0'); st.wait_for_selector('form[data-form=qa]'); st.fill('form[data-form=qa] textarea','What is the main idea of this module?'); st.click('form[data-form=qa] button'); st.wait_for_selector('text=What is the main idea'); step('student asks a question in a module')
    st.goto(B+'/#qna'); st.wait_for_selector('h1:has-text("Questions and answers")'); st.click('button[data-act=qtab][data-v=mine]'); st.wait_for_selector('text=What is the main idea'); st.click('button[data-act=qtab][data-v=all]'); st.wait_for_selector('input[name=q]'); step('student Q&A page: my questions and everyone\'s')
    st.click('button[data-act=qtab][data-v=ask]'); st.wait_for_selector('form[data-form=qask]'); st.fill('form[data-form=qask] textarea','Can I repeat a quiz?'); st.click('form[data-form=qask] button'); st.wait_for_selector('text=Can I repeat a quiz'); step('ask from the Q&A page')
    adm.goto(B+'/#questions'); adm.wait_for_selector('text=What is the main idea'); adm.locator('textarea[name=body]').first.fill('It is about serving with joy.'); adm.locator('form[data-form=qareply] button').first.click(); adm.wait_for_selector('#toast.show'); step('lecturer answers it')
    st.goto(B+'/#transcript'); st.wait_for_selector('text=Student number'); step('transcript shows student number')
    adm.goto(B+'/#settings'); adm.wait_for_selector('form[data-form=settings]'); adm.fill('#f_cert_signer_name','Pastor Kevin Ashwe'); adm.fill('#f_cert_signer_title','Director'); adm.click('form[data-form=settings] button'); adm.wait_for_selector('#toast.show'); step('certificate signer saved')
    adm.goto(B+'/#codes'); adm.wait_for_selector('form[data-form=codegen]'); step('admin codes screen')
    adm.goto(B+'/#settings'); adm.wait_for_selector('text=Admin sign-in address'); assert 'e2e-secret-door' in adm.content(); step('admin sees the secret address in Settings')
    # ---------- admin screens ----------
    for h,t in [('staff','Dashboard'),('applications','Applications'),('students','Students'),('grading','Grading'),('lecturers','Lecturers'),('content','Site content'),('payments','Payments'),('settings','Settings'),('audit','Activity log'),('inbox','Messages')]:
        adm.goto(B+'/#'+h); adm.wait_for_selector(f'h1:has-text("{t}")')
    step('all admin screens render')
    adm.goto(B+'/#students'); adm.click('a:has-text("Grace Student")'); adm.wait_for_selector('h1:has-text("Grace Student")'); adm.screenshot(path=os.path.join(tempfile.gettempdir(),'cwa-e2e-student.png')); step('admin opens student record')
    br.close()
finally:
    srv.terminate()
print('\nERRORS:' if errors else '\nNo browser errors.'); [print(' ',e) for e in errors]
print(len(ok),'steps passed')
