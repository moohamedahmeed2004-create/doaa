/* Daftar Desk - حماية البيانات + سلة المحذوفات + تسجيل الدخول */
(() => {
  'use strict';
  const DATA = 'daftarDeskData', EXP = 'daftarDeskExpenses', BACKUPS = 'daftarDeskDailyBackups',
    TRASH = 'daftarDeskTrash', LAST = 'daftarDeskLastDownload', AUTH = 'daftarDeskAuth', SESSION = 'daftarDeskSession';
  const get = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
  const put = (k, v) => localStorage.setItem(k, JSON.stringify(v));
  const el = id => document.getElementById(id);
  const h = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
  const day = () => new Date().toLocaleDateString('en-CA');

  // فحص ملف البيانات قبل ما السيستم يقرأه
  let broken = false;
  const raw = localStorage.getItem(DATA);
  if (raw) {
    try {
      const d = JSON.parse(raw);
      broken = !d || !Array.isArray(d.merchants) || !Array.isArray(d.transactions);
    } catch { broken = true; }
  }
  const goodBackups = broken ? localStorage.getItem(BACKUPS) : null;

  function backup() {
    if (broken) return;
    const data = get(DATA, null);
    if (!data) return;
    const snap = {
      date: day(),
      savedAt: new Date().toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' }),
      payload: { app: 'Daftar Desk', exportedAt: new Date().toISOString(), daftarDeskData: data, daftarDeskExpenses: get(EXP, []) }
    };
    const list = [snap, ...get(BACKUPS, []).filter(b => b.date !== snap.date)].slice(0, 14);
    // لو المساحة اتملت نقلل عدد النسخ
    while (list.length) {
      try { put(BACKUPS, list); return; } catch { list.pop(); }
    }
    alert('⚠️ مساحة المتصفح اتملت والنسخة الاحتياطية ما اتحفظتش. نزّل نسخة على الجهاز دلوقتي.');
  }

  function toTrash(items) {
    if (!items.length) return;
    const at = new Date().toLocaleString('ar-EG');
    try { put(TRASH, [...items.map(i => ({ ...i, at })), ...get(TRASH, [])].slice(0, 200)); } catch {}
  }

  // حفظ بتنبيه عند الفشل، ومن غير ما يكتب فوق ملف بايظ
  window.saveData = function () {
    if (broken) { alert('الحفظ متوقف لأن ملف البيانات فيه مشكلة. استرجع نسخة الأول.'); return; }
    const old = get(DATA, null);
    try {
      put(DATA, { merchants, transactions, expenses, activityLog, appProviders, fundingProviders, updatedAt: new Date().toISOString() });
    } catch {
      alert('⚠️ الحفظ فشل! آخر تعديل ما اتحفظش. نزّل نسخة احتياطية وما تقفلش الصفحة.');
      return;
    }
    if (old) {
      const gone = (before, now, type) => (before || [])
        .filter(x => !now.some(y => String(y.id) === String(x.id))).map(item => ({ type, item }));
      toTrash([...gone(old.merchants, merchants, 'merchant'), ...gone(old.transactions, transactions, 'tx')]);
    }
    backup();
  };

  let expBefore = [];
  document.addEventListener('click', () => { expBefore = get(EXP, []); }, true);
  document.addEventListener('click', e => {
    if (!e.target.closest('[data-exp-del]')) return;
    const now = get(EXP, []);
    toTrash(expBefore.filter(x => !now.some(y => y.id === x.id)).map(item => ({ type: 'expense', item })));
    backup();
  });
  document.addEventListener('submit', e => { if (e.target.id === 'expense-form') setTimeout(backup); });

  function modal(id, title, body) {
    const m = document.createElement('div');
    m.id = id;
    m.className = 'modal-backdrop';
    m.innerHTML = `<div class="modal compact"><div class="modal-head"><h2>${title}</h2>
      <button type="button" class="icon-btn" data-close="${id}" aria-label="إغلاق">&times;</button></div>${body}</div>`;
    document.body.appendChild(m);
    return m;
  }

  function topButton(text, fn) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = text;
    b.addEventListener('click', fn);
    document.querySelector('.topbar-actions').appendChild(b);
  }

  function renderTrash() {
    const list = get(TRASH, []);
    el('trash-body').innerHTML = list.map((t, i) => {
      const x = t.item;
      const label = t.type === 'merchant' ? `تاجر: ${x.name}`
        : t.type === 'tx' ? `معاملة: ${merchantName(x.merchantId)} - ${money(x.amount)} (${x.date})`
        : `مصروف: ${x.title} - ${money(x.amount)}`;
      return `<div style="display:flex;justify-content:space-between;gap:8px;padding:8px 0">
        <span>${h(label)}<br><small class="muted">اتحذف ${h(t.at)}</small></span>
        <button type="button" data-untrash="${i}">استرجاع</button></div>`;
    }).join('') || '<p class="hint">السلة فاضية.</p>';
  }

  function untrash(i) {
    const list = get(TRASH, []);
    const t = list[i];
    if (!t) return;
    const has = (arr, id) => arr.some(x => String(x.id) === String(id));
    const used = new Set([i]);
    if (t.type === 'expense') {
      put(EXP, [t.item, ...get(EXP, [])]);
      backup();
      document.querySelector('.navbtn[data-page="expenses"]').click();
    } else {
      if (t.type === 'merchant') {
        if (!has(merchants, t.item.id)) merchants.push(t.item);
        list.forEach((o, j) => {
          if (o.type === 'tx' && String(o.item.merchantId) === String(t.item.id)) {
            if (!has(transactions, o.item.id)) transactions.push(o.item);
            used.add(j);
          }
        });
      } else {
        if (!has(merchants, t.item.merchantId)) { alert('استرجع التاجر بتاع المعاملة دي الأول.'); return; }
        if (!has(transactions, t.item.id)) transactions.push(t.item);
      }
      saveAndRender();
    }
    put(TRASH, list.filter((_, j) => !used.has(j)));
    renderTrash();
  }

  const hash = s => { let n = 2166136261; for (const c of 'dd:' + s) n = Math.imul(n ^ c.codePointAt(0), 16777619) >>> 0; return String(n); };
  const passHash = () => get(AUTH, null) || hash('123456');

  function lockScreen(inner) {
    const s = document.createElement('div');
    s.style.cssText = 'position:fixed;inset:0;z-index:99999;background:#0f172a;color:#fff;display:flex;align-items:center;justify-content:center;padding:16px;overflow:auto';
    s.innerHTML = `<div style="width:100%;max-width:340px;display:grid;gap:10px">${inner}</div>`;
    const others = [...document.body.children];
    others.forEach(c => { c.inert = true; });
    document.body.appendChild(s);
    s.unlock = () => { others.forEach(c => { c.inert = false; }); s.remove(); };
    return s;
  }

  function login() {
    if (sessionStorage.getItem(SESSION) === '1') return;
    const s = lockScreen(`<h2>Daftar Desk</h2>
      <form id="lg1" style="display:grid;gap:10px">
        <input id="lg-user" class="field" placeholder="اسم المستخدم" autocomplete="username" required>
        <input id="lg-pass" class="field" type="password" placeholder="كلمة السر" autocomplete="current-password" required>
        <button class="primary">دخول</button>
      </form>
      <form id="lg2" style="display:none;gap:10px">
        <p>كود الدخول: <strong id="lg-code" style="font-size:28px;letter-spacing:6px;direction:ltr;display:inline-block"></strong></p>
        <input id="lg-input" class="field" inputmode="numeric" placeholder="اكتب الكود" autocomplete="off" required>
        <button class="primary">فتح السيستم</button>
      </form>
      <p id="lg-err" role="alert" style="color:#ff8088"></p>`);
    let code = '';
    const newCode = () => { code = String(Math.floor(1000 + Math.random() * 9000)); el('lg-code').textContent = code; };
    el('lg1').addEventListener('submit', e => {
      e.preventDefault();
      if (el('lg-user').value.trim().toLowerCase() !== 'doaa' || hash(el('lg-pass').value) !== passHash()) {
        el('lg-err').textContent = 'اسم المستخدم أو كلمة السر غلط.';
        return;
      }
      el('lg-err').textContent = '';
      el('lg1').style.display = 'none';
      el('lg2').style.display = 'grid';
      newCode();
      el('lg-input').focus();
    });
    el('lg2').addEventListener('submit', e => {
      e.preventDefault();
      if (el('lg-input').value.trim() !== code) {
        el('lg-err').textContent = 'الكود غلط، جرّب الكود الجديد.';
        el('lg-input').value = '';
        newCode();
        return;
      }
      sessionStorage.setItem(SESSION, '1');
      s.unlock();
    });
  }

  function init() {
    if (goodBackups) localStorage.setItem(BACKUPS, goodBackups);

    modal('trash-modal', 'سلة المحذوفات', '<div id="trash-body" style="max-height:60vh;overflow:auto"></div>');
    el('trash-body').addEventListener('click', e => {
      const b = e.target.closest('[data-untrash]');
      if (b) untrash(Number(b.dataset.untrash));
    });
    topButton('🗑️ المحذوفات', () => { renderTrash(); openModal('trash-modal'); });

    modal('pass-modal', 'تغيير كلمة السر', `<form id="pass-form" style="display:grid;gap:10px">
      <input id="p-old" class="field" type="password" placeholder="كلمة السر القديمة" required>
      <input id="p-new" class="field" type="password" placeholder="الجديدة (6 حروف أو أرقام على الأقل)" minlength="6" required>
      <input id="p-again" class="field" type="password" placeholder="اكتب الجديدة تاني" required>
      <button class="primary">حفظ كلمة السر</button></form>`);
    el('pass-form').addEventListener('submit', e => {
      e.preventDefault();
      if (hash(el('p-old').value) !== passHash()) return alert('كلمة السر القديمة غلط.');
      if (el('p-new').value !== el('p-again').value) return alert('الكلمتين مش زي بعض.');
      put(AUTH, hash(el('p-new').value));
      e.target.reset();
      closeModal('pass-modal');
      alert('تم تغيير كلمة السر.');
    });
    topButton('🔑 كلمة السر', () => { el('pass-form').reset(); openModal('pass-modal'); });
    topButton('خروج', () => { sessionStorage.removeItem(SESSION); location.reload(); });

    const api = window.DaftarBackup || (window.DaftarBackup = {});
    api.touchDailyBackup = backup;
    const exportOld = api.exportBackup;
    let bar;
    api.exportBackup = () => { exportOld?.(); put(LAST, Date.now()); bar?.remove(); };

    if (!broken && raw && Date.now() - get(LAST, 0) > 864e5) {
      bar = document.createElement('div');
      bar.className = 'pending-inline-note';
      bar.innerHTML = '⚠️ بقالك أكتر من يوم ما نزّلتش نسخة احتياطية. <button type="button">نزّل دلوقتي</button>';
      bar.querySelector('button').addEventListener('click', () => api.exportBackup());
      document.querySelector('main').prepend(bar);
    }

    login();

    if (broken) {
      try { localStorage.setItem(DATA + 'Broken', raw); } catch {}
      const list = get(BACKUPS, []);
      const m = modal('broken-modal', '⚠️ ملف البيانات فيه مشكلة',
        '<p>الحفظ متوقف. استرجع نسخة من دول، أو استورد ملف من صفحة النسخ الاحتياطي.</p>' +
        list.map((b, i) => `<button type="button" data-fix="${i}">استرجاع ${h(b.date)} ${h(b.savedAt)}</button>`).join(' '));
      m.addEventListener('click', e => {
        const b = e.target.closest('[data-fix]');
        if (!b) return;
        const p = list[b.dataset.fix].payload;
        put(DATA, p.daftarDeskData);
        put(EXP, p.daftarDeskExpenses || []);
        location.reload();
      });
      openModal('broken-modal');
    }
  }

  document.addEventListener('DOMContentLoaded', init);
})();
