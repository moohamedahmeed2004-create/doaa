/* Daftar Desk - قايمة الإعدادات + إخفاء الأرصدة بعد نص ساعة من عدم الاستخدام */
(() => {
  'use strict';
  const LAST = 'daftarDeskLastActivity';
  const IDLE = 30 * 60 * 1000;

  function checkIdle() {
    const last = Number(localStorage.getItem(LAST) || 0);
    const eye = document.getElementById('dd-eye');
    if (last && Date.now() - last >= IDLE && eye && !document.body.classList.contains('dd-hide')) eye.click();
  }
  function active() {
    checkIdle(); // لو رجعت بعد غياب، اخفي الأول
    try { localStorage.setItem(LAST, Date.now()); } catch {}
  }

  function buildMenu() {
    const bar = document.querySelector('.topbar-actions');
    const main = ['open-transaction', 'open-merchant-payment', 'pending-alert-btn'];
    const wrap = document.createElement('div');
    wrap.style.position = 'relative';
    wrap.innerHTML = `
      <button type="button" aria-label="الإعدادات" title="الإعدادات" aria-expanded="false" style="font-size:20px">⚙️</button>
      <div hidden style="position:absolute;top:calc(100% + 8px);inset-inline-end:0;z-index:100;min-width:210px;padding:8px;background:#0f172a;border:1px solid #334155;border-radius:12px;box-shadow:0 12px 28px rgba(0,0,0,.45)">
        <div style="display:grid;gap:6px"></div>
      </div>`;
    const [gear, panel] = wrap.children;
    const list = panel.firstElementChild;
    let review;
    [...bar.children].forEach(c => {
      if (c.textContent.includes('مراجعة اليوم')) review = c;
      else if (!main.includes(c.id)) list.appendChild(c);
    });
    if (review) bar.appendChild(review);
    bar.appendChild(wrap);

    const show = on => { panel.hidden = !on; gear.setAttribute('aria-expanded', String(on)); };
    gear.addEventListener('click', () => show(panel.hidden));
    document.addEventListener('click', e => {
      if (!wrap.contains(e.target) || (e.target.closest('button') && panel.contains(e.target))) show(false);
    });
    document.addEventListener('keydown', e => { if (e.key === 'Escape') show(false); });
  }

  document.addEventListener('DOMContentLoaded', () => {
    buildMenu();
    active();
    ['click', 'keydown', 'mousemove', 'wheel', 'touchstart'].forEach(ev =>
      document.addEventListener(ev, active, { capture: true, passive: true }));
    setInterval(checkIdle, 15000);
  });
})();
