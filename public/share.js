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
  if ('IntersectionObserver' in window) { const o = new IntersectionObserver(e => { if (e[0].isIntersecting) { box.classList.add('in'); o.disconnect(); } }, {threshold: 0.4}); o.observe(box); }
})();
