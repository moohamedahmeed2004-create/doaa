/* Daftar Desk - شكل شاشة تسجيل المعاملة */
(() => {
  'use strict';
  const ACTIONS = [['تسييل', 'تسييل / Liquidation Discount'], ['بلس', 'بلس / Offer Plus']];

  function build() {
    const q = s => document.querySelector(s);
    const form = q('#transaction-form');
    const modal = form.closest('.modal');
    const grid = form.querySelector('.form-grid');
    const box = id => q('#' + id).closest('.form-grid > div');
    const label = (id, text) => { box(id).querySelector('label').textContent = text; };

    q('#tx-status option[value="completed"]').textContent = 'تمت الموافقة';
    q('#tx-status option[value="pending"]').textContent = 'قيد الانتظار';
    modal.dir = 'ltr';
    modal.querySelector('h2').textContent = 'تسجيل معاملة';
    label('tx-type', 'نوع المعاملة');
    label('tx-provider', 'APP');
    label('tx-direction', 'اتجاه الحساب / Account Direction');
    label('tx-amount', 'المبلغ / Amount');
    q('#tx-amount').placeholder = '0';
    q('#net-preview').previousElementSibling.textContent = 'المبلغ بعد النسبة';
    form.querySelector('[type="submit"]').textContent = '✓ حفظ المعاملة';
    q('#tx-action').replaceChildren(...ACTIONS.map(([v, t]) => new Option(t, v)));

    box('tx-merchant').classList.add('full');
    q('#tx-rate-container').classList.remove('full');
    q('#client-field').classList.add('full');
    grid.append(
      box('tx-merchant'), box('tx-type'), box('tx-provider'),
      box('tx-status'), box('tx-direction'),
      box('tx-action'), box('tx-amount'),
      q('#tx-rate-container'), box('tx-date'),
      q('#client-field'), q('#new-provider-container'), box('tx-notes')
    );
  }

  // شاشة دفعة التجار بنفس شكل شاشة المعاملة
  function buildPayment() {
    const q = s => document.querySelector(s);
    const form = q('#merchant-payment-form');
    const modal = form.closest('.modal');
    modal.classList.remove('compact');
    modal.dir = 'ltr';
    modal.querySelector('h2').textContent = 'دفعة تجار';

    const grid = document.createElement('div');
    grid.className = 'form-grid';
    const fields = [
      ['mp-merchant', 'التاجر', true], ['mp-action', 'نوع الدفعة'],
      ['mp-direction', 'اتجاه الحساب / Account Direction'],
      ['mp-amount', 'المبلغ / Amount'], ['mp-date', 'التاريخ'], ['mp-notes', 'ملاحظات', true]
    ];
    fields.forEach(([id, text, full]) => {
      const cell = document.createElement('div');
      if (full) cell.className = 'full';
      const label = form.querySelector(`label[for="${id}"]`);
      label.textContent = text;
      cell.append(label, q('#' + id));
      grid.append(cell);
    });

    const total = document.createElement('div');
    total.className = 'net-box';
    total.innerHTML = '<span>مبلغ الدفعة</span><strong>0.00 EGP</strong>';
    const actions = form.querySelector('.modal-actions');
    form.prepend(grid);
    form.insertBefore(total, actions);
    actions.querySelector('[type="submit"]').textContent = '✓ حفظ الدفعة';

    const set = (value, text) => { q(`#mp-action option[value="${value}"]`).textContent = text; };
    set('استلام كاش', 'استلام كاش / Cash Received');
    set('إرسال كاش', 'إرسال كاش / Cash Sent');
    q('#mp-direction option[value="receivable"]').textContent = 'عند التاجر / Our Transaction';
    q('#mp-direction option[value="payable"]').textContent = 'التاجر عندنا / Merchant Transaction';
    q('#mp-amount').placeholder = '0';

    const refresh = () => {
      const dir = q('#mp-direction');
      const color = dir.value === 'receivable' ? '#ffdf00' : '#ff424f';
      dir.style.cssText = `border-color:${color} !important;color:${color} !important;box-shadow:0 0 10px ${color}55;font-weight:700;font-size:12px;padding-inline:6px`;
      [...dir.options].forEach(o => { o.style.color = '#fff'; o.style.background = '#0f172a'; });
      total.querySelector('strong').textContent = money(q('#mp-amount').value);
    };
    ['mp-action', 'mp-direction'].forEach(id => q('#' + id).addEventListener('change', refresh));
    q('#mp-amount').addEventListener('input', refresh);
    q('#open-merchant-payment').addEventListener('click', () => {
      q('#mp-merchant option[value=""]').textContent = 'التاجر';
      refresh();
    });
  }

  document.addEventListener('DOMContentLoaded', () => {
    buildPayment();
    build();
    const original = window.openTransaction;
    window.openTransaction = (tx = null) => {
      const select = document.getElementById('tx-action');
      select.querySelectorAll('[data-old]').forEach(o => o.remove());
      // عملية قديمة بنوع تاني: نعرضه عشان التعديل ما يغيّرهاش
      if (tx?.action && !ACTIONS.some(([v]) => v === tx.action)) {
        const option = new Option(tx.action, tx.action);
        option.dataset.old = '1';
        select.add(option);
      }
      original(tx);
      document.querySelector('#tx-merchant option[value=""]').textContent = 'التاجر';
    };
  });
})();
