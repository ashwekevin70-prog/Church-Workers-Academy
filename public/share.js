// The share panel on a public article: the phone's own share sheet, Copy link, and a small pop when the panel comes into view.
(() => {
  const box = document.querySelector('.sharebox'); if (!box) return;
  const n = box.querySelector('[data-share]');
  if (n && navigator.share) { n.hidden = false; n.addEventListener('click', () => navigator.share({title: n.dataset.title, url: n.dataset.url}).catch(() => {})); }
  const c = box.querySelector('[data-copy]');
  if (c) {
    c.hidden = false;
    c.addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(c.dataset.copy); c.textContent = 'Link copied'; } catch { prompt('Copy this link', c.dataset.copy); }
      setTimeout(() => { c.textContent = 'Copy link'; }, 2500);
    });
  }
  // Print or save as PDF: the print window offers both. Either way the reference to the Academy goes with it.
  for (const b of box.querySelectorAll('[data-print],[data-print-tip]')) b.hidden = false;
  for (const b of box.querySelectorAll('[data-print]')) b.addEventListener('click', () => window.print());
  if ('IntersectionObserver' in window) { const o = new IntersectionObserver(e => { if (e[0].isIntersecting) { box.classList.add('in'); o.disconnect(); } }, {threshold: 0.4}); o.observe(box); }
})();
// The sign-up for new articles by email. The time on the page and the hidden field keep robots out.
(() => {
  for (const f of document.querySelectorAll('form[data-subscribe]')) {
    const t0 = Date.now(), msg = f.querySelector('[data-sub-msg]'), btn = f.querySelector('button');
    f.addEventListener('submit', async e => {
      e.preventDefault(); const email = f.email.value.trim();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) { msg.className = 'small err'; msg.textContent = 'Enter a valid email address.'; f.email.focus(); return; }
      btn.disabled = true; msg.className = 'small'; msg.textContent = 'Sending...';
      try {
        const h = {'Content-Type': 'application/json', 'x-cwa': '1', 'x-form-ms': String(Date.now() - t0)}; if (f.cwa_trap.value) h['x-form-hp'] = '1';
        const r = await fetch('/api/subscribe', {method: 'POST', headers: h, body: JSON.stringify({email})}), j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(j.error || 'We could not sign you up just now. Please try again.');
        if (window.CWASEE) window.CWASEE.done('subscribe'); msg.className = 'small ok'; msg.textContent = j.message; f.email.value = '';
      } catch (x) { msg.className = 'small err'; msg.textContent = x.message; } finally { btn.disabled = false; }
    });
  }
})();
