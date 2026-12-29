/* Daftar Desk - إخفاء الأرصدة + تثبيت التجار المهمين */
(() => {
  'use strict';
  const HIDE_KEY = 'daftarDeskHideBalances';
  const PIN_KEY = 'daftarDeskPinned';

  const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
  const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };

  let hidden = read(HIDE_KEY, false) === true;
  let pinned = new Set([].concat(read(PIN_KEY, [])).map(String));

  const style = document.createElement('style');
  style.textContent = `
    body.dd-hide .dd-money { font-size: 0 !important; }
    body.dd-hide .dd-money::after { content: '****'; font-size: 16px; letter-spacing: 2px; }
    body.dd-hide .report-textarea { filter: blur(7px); }
    .dd-pin { margin-inline-end: 6px; opacity: .45; }
    .dd-pin[aria-pressed="true"] { opacity: 1; background: #ffdf00; color: #111827; }
    .dd-pinned { box-shadow: inset 0 0 0 1px #ffdf00; }
  `;
  document.head.appendChild(style);

  const eye = document.createElement('button');
  eye.type = 'button';
  eye.id = 'dd-eye';

  function applyHidden() {
    document.body.classList.toggle('dd-hide', hidden);
    eye.textContent = hidden ? '👁️ إظهار الأرصدة' : '🙈 إخفاء الأرصدة';
    eye.setAttribute('aria-pressed', String(hidden));
  }

  eye.addEventListener('click', () => {
    hidden = !hidden;
    write(HIDE_KEY, hidden);
    applyHidden();
  });

  // أي عنصر فيه مبلغ بالجنيه يتعلّم عشان يتخفي
  function markMoney() {
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walker.nextNode())) {
      const el = node.parentElement;
      if (!el || !/EGP/.test(node.nodeValue)) continue;
      if (el.closest('script, style, textarea, select, #net-preview')) continue;
      el.classList.add('dd-money');
    }
  }

  function decorateList(containerId, rowSelector) {
    const box = document.getElementById(containerId);
    if (!box) return;
    const rows = [...box.querySelectorAll(rowSelector)];

    rows.forEach((row, i) => {
      if (row.dataset.ddIndex === undefined) row.dataset.ddIndex = i;
      const open = row.querySelector('[data-action="merchant-account"]');
      if (!open) return;
      const id = String(open.dataset.id);
      row.dataset.ddId = id;

      let btn = row.querySelector('.dd-pin');
      if (!btn) {
        btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'dd-pin';
        btn.textContent = '📌';
        btn.dataset.ddPin = id;
        open.before(btn);
      }
      const on = pinned.has(id);
      btn.setAttribute('aria-pressed', String(on));
      btn.title = on ? 'إلغاء التثبيت' : 'تثبيت التاجر';
      btn.setAttribute('aria-label', btn.title);
      row.classList.toggle('dd-pinned', on);
    });

    const rank = r => (pinned.has(r.dataset.ddId) ? 0 : 1);
    const sorted = [...rows].sort((a, b) => rank(a) - rank(b) || a.dataset.ddIndex - b.dataset.ddIndex);
    if (sorted.some((r, i) => r !== rows[i])) sorted.forEach(r => r.parentElement.appendChild(r));
  }

  let observer;
  function refresh() {
    decorateList('merchant-list', '.merchant-item');
    decorateList('merchants-table-body', 'tr');
    markMoney();
    observer?.takeRecords(); // تجاهل التغييرات اللي عملناها بنفسنا
  }

  document.addEventListener('click', e => {
    const btn = e.target.closest('[data-dd-pin]');
    if (!btn) return;
    const id = btn.dataset.ddPin;
    pinned.has(id) ? pinned.delete(id) : pinned.add(id);
    write(PIN_KEY, [...pinned]);
    refresh();
  });

  function init() {
    (document.querySelector('.topbar-actions') || document.body).prepend(eye);
    applyHidden();
    observer = new MutationObserver(refresh);
    observer.observe(document.body, { childList: true, subtree: true, characterData: true });
    refresh();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
  else init();
})();
