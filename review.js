/* Daftar Desk - مراجعة آخر اليوم (بيعتمد على دوال script.js) */
(() => {
  'use strict';
  const KEY = 'daftarDeskReviewed';
  const read = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
  const sign = t => [t.merchantId, t.provider, t.amount, t.rate, t.action, t.direction, t.status, t.date].join('|');

  // عمليات بتاريخ النهارده، أو اتسجلت النهارده بتاريخ تاني
  function enteredToday(t) {
    const d = new Date(Number(t.id));
    return t.date === today() || d.toDateString() === new Date().toDateString();
  }

  // أكتر نسبة اتسجلت قبل كده لنفس التاجر والجهة والحركة
  function usualRate(t) {
    const count = new Map();
    transactions.forEach(o => {
      if (enteredToday(o) || String(o.merchantId) !== String(t.merchantId) ||
          o.provider !== t.provider || o.action !== t.action) return;
      const r = effectiveRate(o.action, o.rate);
      count.set(r, (count.get(r) || 0) + 1);
    });
    return [...count].sort((a, b) => b[1] - a[1])[0]?.[0];
  }

  function warning(t) {
    if (isCashAction(t.action)) return '';
    const rate = effectiveRate(t.action, t.rate);
    const usual = usualRate(t);
    if (usual !== undefined && usual !== rate) return `المعتاد ${usual}%`;
    return rate === 0 ? 'النسبة صفر' : '';
  }

  const modal = document.createElement('div');
  modal.id = 'review-modal';
  modal.className = 'modal-backdrop';
  modal.setAttribute('aria-hidden', 'true');
  modal.innerHTML = `
    <div class="modal wide">
      <div class="modal-head">
        <h2>مراجعة اليوم</h2>
        <button type="button" class="icon-btn" data-close="review-modal" aria-label="إغلاق">&times;</button>
      </div>
      <p id="review-summary" class="hint"></p>
      <div class="table-wrap">
        <table>
          <thead><tr>
            <th>تمام</th><th>الوقت</th><th>التاجر</th><th>الجهة / العميل</th><th>الحركة</th><th>الاتجاه</th>
            <th>المبلغ</th><th>النسبة</th><th>الصافي</th><th>الحالة</th><th>ملاحظات</th><th>تعديل</th>
          </tr></thead>
          <tbody id="review-body"></tbody>
        </table>
      </div>
    </div>`;

  function render() {
    const done = read();
    const list = transactions.filter(enteredToday).sort((a, b) => Number(a.id) - Number(b.id));
    let ours = 0, theirs = 0, flagged = 0, checked = 0;

    const rows = list.map(t => {
      const warn = warning(t);
      const ok = done[t.id] === sign(t);
      if (warn && !ok) flagged++;
      if (ok) checked++;
      if (completed(t)) receivable(t) ? (ours = roundMoney(ours + net(t))) : (theirs = roundMoney(theirs + net(t)));
      const time = new Date(Number(t.id)).toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' });
      return `
        <tr style="${warn && !ok ? 'background:rgba(255,66,79,.18)' : ok ? 'opacity:.55' : ''}">
          <td><input type="checkbox" data-review="${esc(t.id)}" ${ok ? 'checked' : ''} aria-label="تمت المراجعة"></td>
          <td>${time}${t.date !== today() ? `<br><small>بتاريخ ${dateText(t.date)}</small>` : ''}</td>
          <td>${esc(merchantName(t.merchantId))}</td>
          <td>${esc(t.provider || '-')}${t.client ? `<br><small>${esc(t.client)}</small>` : ''}</td>
          <td>${esc(t.action || '-')}</td>
          <td>${receivable(t) ? 'لينا' : 'علينا'}</td>
          <td>${money(t.amount)}</td>
          <td><strong>${effectiveRate(t.action, t.rate)}%</strong>${warn ? `<br><small>⚠️ ${warn}</small>` : ''}</td>
          <td>${money(net(t))}</td>
          <td>${completed(t) ? 'مكتملة' : 'معلقة'}</td>
          <td>${esc(t.notes || '')}</td>
          <td><button type="button" class="icon-action" data-review-edit="${esc(t.id)}" aria-label="تعديل">✏️</button></td>
        </tr>`;
    }).join('');

    document.getElementById('review-body').innerHTML =
      rows || '<tr><td colspan="12" class="empty">مفيش عمليات النهارده.</td></tr>';
    document.getElementById('review-summary').innerHTML =
      `العمليات: ${list.length} | اتراجع: ${checked} | محتاج تبص عليه: ${flagged} | ` +
      `<span>لينا: ${money(ours)}</span> | <span>علينا: ${money(theirs)}</span>`;
  }

  modal.addEventListener('change', e => {
    const box = e.target.closest('[data-review]');
    if (!box) return;
    const done = read();
    const t = transactions.find(x => String(x.id) === box.dataset.review);
    if (box.checked && t) done[t.id] = sign(t); else delete done[box.dataset.review];
    try { localStorage.setItem(KEY, JSON.stringify(done)); } catch {}
    render();
  });

  modal.addEventListener('click', e => {
    const btn = e.target.closest('[data-review-edit]');
    if (!btn) return;
    const t = transactions.find(x => String(x.id) === btn.dataset.reviewEdit);
    if (t) { closeModal('review-modal'); openTransaction(t); }
  });

  document.body.appendChild(modal);
  const open = document.createElement('button');
  open.type = 'button';
  open.textContent = '✅ مراجعة اليوم';
  open.addEventListener('click', () => { render(); openModal('review-modal'); });
  (document.querySelector('.topbar-actions') || document.body).prepend(open);
})();
