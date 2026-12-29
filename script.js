'use strict';

const $ = id => document.getElementById(id);
const STORAGE_KEY = 'daftarDeskData';
const MANAGER_PHONE_KEY = 'daftarDeskManagerPhone';
const MAX_ACTIVITY_LOGS = 500;

let merchants = [];
let transactions = [];
let expenses = [];
let activityLog = [];
let editingTransactionId = null;

let appProviders = [];
let fundingProviders = ['الجو', 'جلوبال', 'فاليو'];

const OTHER_VALUE = '__other__';

const DIRECTION_LABELS = {
  receivable: 'عند التاجر / Our Transaction',
  payable: 'التاجر عندنا / Merchant Transaction'
};

const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const offsetDateStr = daysDelta => {
  const d = new Date();
  d.setDate(d.getDate() + Number(daysDelta || 0));
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const nowStamp = () => {
  const d = new Date();
  return d.toLocaleString('ar-EG', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit'
  });
};

const money = value =>
  Number(value || 0).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  }) + ' EGP';

const num = value => {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
};

const roundMoney = value => Math.round((num(value) + Number.EPSILON) * 100) / 100;

const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;'
})[c]);

const dateText = value => {
  if (!value) return '-';
  const p = String(value).split('-');
  return p.length === 3 ? `${p[2]}/${p[1]}/${p[0]}` : esc(value);
};

function parseLocalDate(dateStr) {
  if (!dateStr) return null;
  const parts = String(dateStr).split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return null;
  return new Date(parts[0], parts[1] - 1, parts[2]);
}

function compareTransactionsAsc(a, b) {
  const dateCmp = String(a.date || '').localeCompare(String(b.date || ''));
  if (dateCmp !== 0) return dateCmp;
  return num(a.id) - num(b.id);
}

function compareTransactionsDesc(a, b) {
  return -compareTransactionsAsc(a, b);
}

function validMerchants() {
  return merchants.filter(m => m && m.id !== undefined && String(m.name || '').trim() !== '');
}

function logActivity(category, actionLabel, details, targetId = '') {
  activityLog.unshift({
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    timestamp: nowStamp(),
    isoTime: new Date().toISOString(),
    category,
    actionLabel,
    details,
    targetId: String(targetId || '')
  });
  if (activityLog.length > MAX_ACTIVITY_LOGS) {
    activityLog = activityLog.slice(0, MAX_ACTIVITY_LOGS);
  }
}

function loadData() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) {
      const data = JSON.parse(saved);
      merchants = Array.isArray(data.merchants) ? data.merchants : [];
      transactions = Array.isArray(data.transactions) ? data.transactions : [];
      expenses = Array.isArray(data.expenses) ? data.expenses : [];
      activityLog = Array.isArray(data.activityLog) ? data.activityLog : [];
      appProviders = Array.isArray(data.appProviders)
        ? data.appProviders.filter(p => p && String(p).trim() !== '')
        : [];
      fundingProviders = Array.isArray(data.fundingProviders)
        ? data.fundingProviders.filter(p => p && String(p).trim() !== '')
        : ['الجو', 'جلوبال', 'فاليو'];
      return;
    }
  } catch (error) {
    console.error('تعذر تحميل البيانات:', error);
    if (window.DaftarBackup && typeof window.DaftarBackup.triggerEmergencyBackup === 'function') {
      window.DaftarBackup.triggerEmergencyBackup('load-error');
    }
    return;
  }
  merchants = [];
  transactions = [];
  expenses = [];
  activityLog = [];
}

function saveData() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({
      merchants,
      transactions,
      expenses,
      activityLog,
      appProviders,
      fundingProviders,
      updatedAt: new Date().toISOString()
    }));
    if (window.DaftarBackup && typeof window.DaftarBackup.touchDailyBackup === 'function') {
      window.DaftarBackup.touchDailyBackup();
    }
  } catch (error) {
    console.error('تعذر حفظ البيانات:', error);
  }
}

function saveAndRender() {
  saveData();
  renderAll();
}

function getMerchant(id) {
  return merchants.find(m => String(m.id) === String(id));
}

function merchantName(id) {
  const name = getMerchant(id)?.name;
  return String(name || '').trim() || 'غير محدد';
}

function providerName(tx) {
  return tx.provider || tx.client || '-';
}

function isCashAction(action) {
  return action === 'إرسال كاش' || action === 'استلام كاش';
}

function isLiquidationAction(action) {
  return String(action || '').includes('تسييل');
}

function effectiveRate(action, rawRate) {
  if (isCashAction(action)) return 0;
  const r = num(rawRate);
  if (r === 0) return 0;
  if (isLiquidationAction(action)) {
    return r > 0 ? -r : r;
  }
  return r;
}

function calculateNet(amount, action, rawRate) {
  const amt = num(amount);
  const rate = effectiveRate(action, rawRate);
  return roundMoney(amt * (1 + rate / 100));
}

function net(tx) {
  return calculateNet(tx.amount, tx.action, tx.rate);
}

function completed(tx) {
  return tx.status === 'completed';
}

function receivable(tx) {
  return tx.direction === 'receivable';
}

function balanceOf(id, asOfDateStr = '') {
  let balance = num(getMerchant(id)?.openingBalance);
  const list = transactions
    .filter(tx => {
      if (String(tx.merchantId) !== String(id) || !completed(tx)) return false;
      if (asOfDateStr && String(tx.date || '') > asOfDateStr) return false;
      return true;
    })
    .sort(compareTransactionsAsc);

  list.forEach(tx => {
    const amount = net(tx);
    balance = roundMoney(balance + (receivable(tx) ? amount : -amount));
  });
  return balance;
}

function pendingImpactOf(id) {
  let pendingReceivable = 0;
  let pendingPayable = 0;
  transactions
    .filter(tx => String(tx.merchantId) === String(id) && !completed(tx))
    .forEach(tx => {
      const amount = net(tx);
      if (receivable(tx)) pendingReceivable = roundMoney(pendingReceivable + amount);
      else pendingPayable = roundMoney(pendingPayable + amount);
    });
  return {
    pendingReceivable,
    pendingPayable,
    netPending: roundMoney(pendingReceivable - pendingPayable)
  };
}

function findPotentialDuplicateTransactions(candidate) {
  const candAmount = roundMoney(candidate.amount);
  return transactions.filter(tx => {
    if (editingTransactionId !== null && String(tx.id) === String(editingTransactionId)) {
      return false;
    }
    const sameMerchant = String(tx.merchantId) === String(candidate.merchantId);
    const sameDate = String(tx.date || '') === String(candidate.date || '');
    const sameAmount = roundMoney(tx.amount) === candAmount;
    const sameDirection = String(tx.direction || '') === String(candidate.direction || '');
    return sameMerchant && sameDate && sameAmount && sameDirection;
  });
}

function normalizeWhatsAppPhone(raw) {
  let digits = String(raw || '').replace(/\D+/g, '');
  if (!digits) return '';
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (/^01\d{9}$/.test(digits)) digits = '2' + digits;
  return digits;
}

function openWhatsAppWithText(text, rawPhone = '') {
  const cleanPhone = normalizeWhatsAppPhone(rawPhone);
  const encodedText = encodeURIComponent(text);
  const url = cleanPhone
    ? `https://wa.me/${cleanPhone}?text=${encodedText}`
    : `https://wa.me/?text=${encodedText}`;
  window.open(url, '_blank', 'noopener,noreferrer');
}

function buildDailyTransactionsReportText(targetDateStr, groupMode = 'chronological') {
  const dayStr = targetDateStr || today();
  const dayTx = transactions
    .filter(tx => String(tx.date || '') === dayStr)
    .sort(compareTransactionsAsc);

  let dayReceivable = 0;
  let dayPayable = 0;

  dayTx.forEach(tx => {
    if (!completed(tx)) return;
    const netVal = net(tx);
    if (receivable(tx)) dayReceivable = roundMoney(dayReceivable + netVal);
    else dayPayable = roundMoney(dayPayable + netVal);
  });

  const summaryBox = $('daily-report-summary-stats');
  if (summaryBox) {
    summaryBox.innerHTML = `
      <div class="stat"><div class="stat-label">عمليات اليوم</div><div class="stat-value" style="color:#16baff">${dayTx.length}</div></div>
      <div class="stat"><div class="stat-label">لينا (مكتملة)</div><div class="stat-value" style="color:#ffdf00">${money(dayReceivable)}</div></div>
      <div class="stat"><div class="stat-label">علينا (مكتملة)</div><div class="stat-value" style="color:#ff424f">${money(dayPayable)}</div></div>
    `;
  }

  const lines = [
    `📌 *تقفيلة عمليات اليوم* (${dateText(dayStr)})`,
    `━━━━━━━━━━━━━━━━━━━━`,
    `🔢 *عدد العمليات:* ${dayTx.length}`,
    `🟡 *إجمالي لينا:* ${money(dayReceivable)}`,
    `🔴 *إجمالي علينا:* ${money(dayPayable)}`,
    `━━━━━━━━━━━━━━━━━━━━`
  ];

  if (!dayTx.length) {
    lines.push('', 'لا توجد معاملات مسجلة في هذا التاريخ.');
    return lines.join('\n');
  }

  if (groupMode === 'by-provider') {
    const groups = new Map();
    dayTx.forEach(tx => {
      const key = String(providerName(tx) || 'غير محدد').trim() || 'غير محدد';
      if (!groups.has(key)) {
        groups.set(key, { name: key, items: [], rec: 0, pay: 0 });
      }
      const g = groups.get(key);
      g.items.push(tx);
      if (completed(tx)) {
        const netVal = net(tx);
        if (receivable(tx)) g.rec = roundMoney(g.rec + netVal);
        else g.pay = roundMoney(g.pay + netVal);
      }
    });

    groups.forEach(g => {
      lines.push(
        '',
        `🏷️ *الجهة: ${g.name}* (${g.items.length} عملية)`,
        `   🟡 لينا: ${money(g.rec)} | 🔴 علينا: ${money(g.pay)}`
      );
      g.items.forEach((tx, i) => {
        const dirShort = receivable(tx) ? 'لينا' : 'علينا';
        const stTxt = completed(tx) ? 'مكتملة' : 'معلقة';
        const clientPart = tx.client ? ` (${tx.client})` : '';
        lines.push(
          `   ${i + 1}- ${merchantName(tx.merchantId)}${clientPart} | ${dirShort} | ${tx.action || tx.type || '-'} | صافي: *${money(net(tx))}* (${stTxt})`
        );
      });
    });

    return lines.join('\n');
  }

  dayTx.forEach((tx, idx) => {
    const dirTxt = receivable(tx) ? 'عند التاجر (لينا)' : 'التاجر عندنا (علينا)';
    const stTxt = completed(tx) ? 'مكتملة' : 'قيد الانتظار';
    const clientPart = tx.client ? ` | العميل: ${tx.client}` : '';
    lines.push(
      '',
      `${idx + 1}) *${merchantName(tx.merchantId)}* — ${providerName(tx)}${clientPart}`,
      `   • الاتجاه: ${dirTxt} | الحركة: ${tx.action || tx.type || '-'}`,
      `   • المبلغ: ${money(tx.amount)} | الصافي: *${money(net(tx))}* (${stTxt})`
    );
  });

  return lines.join('\n');
}

function renderDailyTransactionsReportModal() {
  const dateInput = $('daily-report-date');
  const groupSelect = $('daily-report-group-mode');
  const phoneInput = $('manager-whatsapp-phone');
  const area = $('daily-tx-report-text');

  if (dateInput && !dateInput.value) dateInput.value = today();
  if (phoneInput && !phoneInput.value) {
    try { phoneInput.value = localStorage.getItem(MANAGER_PHONE_KEY) || ''; } catch {}
  }

  const chosenDate = dateInput?.value || today();
  const groupMode = groupSelect?.value || 'chronological';
  if (area) area.value = buildDailyTransactionsReportText(chosenDate, groupMode);
}

function sendDailyReportToWhatsApp() {
  const area = $('daily-tx-report-text');
  const phoneInput = $('manager-whatsapp-phone');
  const text = (area?.value || '').trim();
  if (!text) {
    alert('لا يوجد نص تقرير لإرساله.');
    return;
  }
  const rawPhone = phoneInput?.value || '';
  try { localStorage.setItem(MANAGER_PHONE_KEY, rawPhone.trim()); } catch {}
  openWhatsAppWithText(text, rawPhone);
}

function getFilteredAccountRows(merchantId) {
  const searchQ = ($('account-search')?.value || '').trim().toLowerCase();
  const fromDate = $('account-date-from')?.value || '';
  const toDate = $('account-date-to')?.value || '';
  const asOfDate = $('account-as-of-date')?.value || '';

  const allMerchantTx = transactions
    .filter(tx => String(tx.merchantId) === String(merchantId))
    .sort(compareTransactionsAsc);

  let running = num(getMerchant(merchantId)?.openingBalance);
  const rowsWithRunning = allMerchantTx.map(tx => {
    if (completed(tx)) running = roundMoney(running + (receivable(tx) ? net(tx) : -net(tx)));
    return { tx, balance: running };
  });

  const visibleRows = rowsWithRunning.filter(({ tx }) => {
    const txDate = String(tx.date || '');
    if (asOfDate && txDate && txDate > asOfDate) return false;
    if (fromDate && (!txDate || txDate < fromDate)) return false;
    if (toDate && (!txDate || txDate > toDate)) return false;

    if (!searchQ) return true;
    return (
      String(providerName(tx)).toLowerCase().includes(searchQ) ||
      String(tx.type || '').toLowerCase().includes(searchQ) ||
      String(tx.action || '').toLowerCase().includes(searchQ) ||
      String(tx.notes || '').toLowerCase().includes(searchQ) ||
      (completed(tx) ? 'مكتملة' : 'معلقة قيد الانتظار').includes(searchQ)
    );
  });

  return { allMerchantTx, visibleRows, fromDate, toDate, asOfDate };
}

function updateAsOfQuickButtons(asOfDate) {
  const yesterdayStr = offsetDateStr(-1);
  const dayBeforeStr = offsetDateStr(-2);

  $('as-of-yesterday')?.classList.toggle('active-as-of', asOfDate === yesterdayStr);
  $('as-of-day-before')?.classList.toggle('active-as-of', asOfDate === dayBeforeStr);
  $('as-of-now')?.classList.toggle('active-as-of', !asOfDate);

  const desc = $('as-of-description');
  if (!desc) return;

  if (!asOfDate) {
    desc.textContent = 'الرصيد الحالي الكلي (شامل كل المعاملات المعتمدة)';
  } else if (asOfDate === yesterdayStr) {
    desc.textContent = `رصيد نهاية أمس (${dateText(yesterdayStr)}) — بدون معاملات اليوم أو ما بعدها`;
  } else if (asOfDate === dayBeforeStr) {
    desc.textContent = `رصيد نهاية أول أمس (${dateText(dayBeforeStr)}) — بدون معاملات أمس واليوم`;
  } else {
    desc.textContent = `رصيد نهاية يوم (${dateText(asOfDate)}) — بدون المعاملات بعد هذا التاريخ`;
  }
}

function buildAccountWhatsAppReport(merchantId) {
  const name = merchantName(merchantId);
  const { visibleRows, fromDate, toDate, asOfDate } = getFilteredAccountRows(merchantId);

  let periodReceivable = 0;
  let periodPayable = 0;

  visibleRows.forEach(({ tx }) => {
    if (!completed(tx)) return;
    const n = net(tx);
    if (receivable(tx)) periodReceivable = roundMoney(periodReceivable + n);
    else periodPayable = roundMoney(periodPayable + n);
  });

  const currentBalance = balanceOf(merchantId);
  const effectiveBalance = asOfDate ? balanceOf(merchantId, asOfDate) : currentBalance;
  const afterDiff = roundMoney(currentBalance - effectiveBalance);

  const formatSignedBalanceText = val => {
    if (val > 0) return `لينا عنده ${money(val)}`;
    if (val < 0) return `علينا ليه ${money(Math.abs(val))}`;
    return 'الحساب متصفي (0.00 EGP)';
  };

  const periodRangeLabel = fromDate || toDate
    ? `من ${fromDate ? dateText(fromDate) : 'البداية'} إلى ${toDate ? dateText(toDate) : 'اليوم'}`
    : asOfDate
      ? `حتى نهاية ${dateText(asOfDate)}`
      : 'كل الفترات';

  const statsBox = $('account-whatsapp-stats');
  if (statsBox) {
    statsBox.innerHTML = `
      <div class="stat"><div class="stat-label">${asOfDate ? `رصيد حتى ${dateText(asOfDate)}` : 'الرصيد الحالي'}</div><div class="stat-value" style="color:#ffdf00">${money(Math.abs(effectiveBalance))}</div></div>
      <div class="stat"><div class="stat-label">فرق ما بعد التاريخ</div><div class="stat-value" style="color:#16baff">${money(Math.abs(afterDiff))}</div></div>
      <div class="stat"><div class="stat-label">الرصيد الكلي الآن</div><div class="stat-value" style="color:#20df88">${money(Math.abs(currentBalance))}</div></div>
    `;
  }

  const lines = [
    `📄 *كشف حساب التاجر:* ${name}`,
    `📅 *الفترة:* ${periodRangeLabel}`,
    `━━━━━━━━━━━━━━━━━━━━`,
    asOfDate
      ? `📌 *الرصيد حتى ${dateText(asOfDate)}:* ${formatSignedBalanceText(effectiveBalance)}`
      : `💰 *الرصيد الحالي:* ${formatSignedBalanceText(currentBalance)}`,
    ...(asOfDate ? [`🔄 *فرق ما بعد التاريخ:* ${formatSignedBalanceText(afterDiff)}`, `💰 *الرصيد الكلي الآن:* ${formatSignedBalanceText(currentBalance)}`] : []),
    `🟡 *إجمالي لينا (المعروض):* ${money(periodReceivable)}`,
    `🔴 *إجمالي علينا (المعروض):* ${money(periodPayable)}`,
    `━━━━━━━━━━━━━━━━━━━━`
  ];

  if (!visibleRows.length) {
    lines.push('', 'لا توجد معاملات مسجلة في هذه الفترة.');
    return lines.join('\n');
  }

  visibleRows.forEach(({ tx }, idx) => {
    const dirTxt = receivable(tx) ? 'لينا' : 'علينا';
    const stTxt = completed(tx) ? 'مكتملة' : 'معلقة';
    lines.push(
      '',
      `${idx + 1}) ${dateText(tx.date)} | ${providerName(tx)} (${tx.action || tx.type || '-'})`,
      `   • ${dirTxt} | المبلغ: ${money(tx.amount)} | الصافي: *${money(net(tx))}* (${stTxt})`
    );
  });

  return lines.join('\n');
}

function renderAccountWhatsAppModal() {
  const id = $('account-merchant')?.value;
  if (!id || !getMerchant(id)) {
    alert('اختر التاجر أولًا لعرض ملخص حسابه.');
    return false;
  }

  const phoneInput = $('merchant-whatsapp-phone');
  if (phoneInput && !phoneInput.value) {
    try { phoneInput.value = localStorage.getItem(MANAGER_PHONE_KEY) || ''; } catch {}
  }

  const area = $('account-whatsapp-text');
  if (area) area.value = buildAccountWhatsAppReport(id);
  return true;
}

function buildMerchantsReportText(filterMode = 'all') {
  const list = validMerchants();
  let totalReceivable = 0;
  let totalPayable = 0;

  const linesReceivable = [];
  const linesPayable = [];
  const linesSettled = [];

  list.forEach(m => {
    const bal = balanceOf(m.id);
    const name = String(m.name).trim();
    if (bal > 0) {
      totalReceivable = roundMoney(totalReceivable + bal);
      linesReceivable.push(`• ${name}: لينا عنده ${money(bal)}`);
    } else if (bal < 0) {
      const absBal = Math.abs(bal);
      totalPayable = roundMoney(totalPayable + absBal);
      linesPayable.push(`• ${name}: علينا ليه ${money(absBal)}`);
    } else {
      linesSettled.push(`• ${name}: متصفي (0.00 EGP)`);
    }
  });

  const summaryBox = $('report-summary-stats');
  if (summaryBox) {
    summaryBox.innerHTML = `
      <div class="stat"><div class="stat-label">إجمالي اللي لينا</div><div class="stat-value" style="color:#ffdf00">${money(totalReceivable)}</div></div>
      <div class="stat"><div class="stat-label">إجمالي اللي علينا</div><div class="stat-value" style="color:#ff424f">${money(totalPayable)}</div></div>
      <div class="stat"><div class="stat-label">عدد التجار</div><div class="stat-value" style="color:#22d3ee">${list.length}</div></div>
    `;
  }

  const out = [
    `📊 *ملخص أرصدة التجار* (${dateText(today())})`,
    `━━━━━━━━━━━━━━━━━━━━`,
    `🟡 *إجمالي اللي لينا:* ${money(totalReceivable)}`,
    `🔴 *إجمالي اللي علينا:* ${money(totalPayable)}`,
    `━━━━━━━━━━━━━━━━━━━━`
  ];

  if (filterMode === 'all' || filterMode === 'receivable') {
    out.push('', `🟡 *لينا عندهم (${linesReceivable.length}):*`, '');
    out.push(...(linesReceivable.length ? linesReceivable.flatMap(line => [line, '']) : ['لا يوجد', '']));
  }

  if (filterMode === 'all' || filterMode === 'payable') {
    out.push(`🔴 *علينا ليهم (${linesPayable.length}):*`, '');
    out.push(...(linesPayable.length ? linesPayable.flatMap(line => [line, '']) : ['لا يوجد', '']));
  }

  if (filterMode === 'all' || filterMode === 'settled') {
    out.push(`⚪ *الحساب متصفي (${linesSettled.length}):*`, '');
    out.push(...(linesSettled.length ? linesSettled.flatMap(line => [line, '']) : ['لا يوجد', '']));
  }

  while (out.length && out[out.length - 1] === '') out.pop();
  return out.join('\n');
}

function renderMerchantsReportModal() {
  const mode = $('report-balance-filter')?.value || 'all';
  const area = $('merchants-report-text');
  if (area) area.value = buildMerchantsReportText(mode);
}

function renderActivityLog() {
  const body = $('activity-log-body');
  const countEl = $('activity-log-count');
  if (!body) return;

  const catFilter = $('activity-category-filter')?.value || 'all';
  const query = ($('activity-search')?.value || '').trim().toLowerCase();

  const filtered = activityLog.filter(item => {
    if (catFilter !== 'all' && item.category !== catFilter) return false;
    if (!query) return true;
    return (
      String(item.actionLabel || '').toLowerCase().includes(query) ||
      String(item.details || '').toLowerCase().includes(query) ||
      String(item.timestamp || '').toLowerCase().includes(query)
    );
  });

  if (countEl) countEl.textContent = `${filtered.length} سجل`;

  const badgeMap = {
    transaction: '<span class="log-badge log-tx">معاملة</span>',
    merchant: '<span class="log-badge log-merchant">تاجر</span>',
    system: '<span class="log-badge log-system">نظام</span>'
  };

  body.innerHTML = filtered.length
    ? filtered.map(item => `
        <tr>
          <td>${esc(item.timestamp)}</td>
          <td>${badgeMap[item.category] || esc(item.category)}</td>
          <td><strong>${esc(item.actionLabel)}</strong></td>
          <td class="log-details-cell">${esc(item.details)}</td>
        </tr>
      `).join('')
    : '<tr><td colspan="4" class="empty">لا توجد سجلات مطابقة حتى الآن.</td></tr>';
}

function renderPendingModal(pendingList = null) {
  const body = $('pending-modal-body');
  const summary = $('pending-modal-summary');
  if (!body || !summary) return;

  const list = pendingList || transactions.filter(tx => !completed(tx)).sort(compareTransactionsDesc);
  const totalPending = list.reduce((sum, tx) => roundMoney(sum + net(tx)), 0);

  summary.innerHTML = list.length
    ? `يوجد <strong>(${list.length})</strong> معاملة قيد الانتظار بإجمالي صافي <strong>${money(totalPending)}</strong>. لا تدخل في الرصيد النهائي حتى يتم اعتمادها.`
    : 'لا توجد معاملات معلقة حالياً.';

  body.innerHTML = list.length ? list.map(tx => `
    <tr class="row-pending">
      <td>${dateText(tx.date)}</td>
      <td>${esc(merchantName(tx.merchantId))}</td>
      <td>${esc(providerName(tx))}</td>
      <td>${money(tx.amount)}</td>
      <td>${money(net(tx))}</td>
      <td class="actions">
        <button type="button" class="approve-pending-btn" data-action="approve-pending" data-id="${esc(tx.id)}" title="اعتماد المعاملة">✓ اعتماد</button>
        <button type="button" class="icon-action edit-btn" data-action="edit-transaction" data-id="${esc(tx.id)}" title="تعديل">✏️</button>
        <button type="button" class="icon-action delete-btn" data-action="delete-transaction" data-id="${esc(tx.id)}" title="حذف">🗑️</button>
      </td>
    </tr>
  `).join('') : '<tr><td colspan="6" class="empty">لا توجد معاملات معلقة.</td></tr>';
}

function renderPendingAlert() {
  const btn = $('pending-alert-btn');
  const countEl = $('pending-alert-count');
  const pendingList = transactions.filter(tx => !completed(tx)).sort(compareTransactionsDesc);

  if (btn && countEl) {
    if (pendingList.length > 0) {
      countEl.textContent = String(pendingList.length);
      btn.style.display = 'inline-flex';
    } else {
      countEl.textContent = '0';
      btn.style.display = 'none';
      closeModal('pending-modal');
    }
  }
  renderPendingModal(pendingList);
}

function approvePendingTransaction(id) {
  const index = transactions.findIndex(t => String(t.id) === String(id));
  if (index === -1) return;
  const tx = transactions[index];
  transactions[index] = { ...tx, status: 'completed' };
  logActivity(
    'transaction',
    'اعتماد معاملة معلقة',
    `التاجر: ${merchantName(tx.merchantId)} | الجهة: ${providerName(tx)} | المبلغ: ${money(tx.amount)} | الصافي: ${money(net(tx))} | التاريخ: ${dateText(tx.date)}`,
    tx.id
  );
  saveAndRender();
}

function showPage(pageId) {
  document.querySelectorAll('.page').forEach(page => {
    if (page.id === pageId) {
      page.classList.add('active');
      page.style.display = 'block';
    } else {
      page.classList.remove('active');
      page.style.display = 'none';
    }
  });

  document.querySelectorAll('.navbtn').forEach(button => {
    button.classList.toggle('active', button.dataset.page === pageId);
  });

  renderAll();
}

function openModal(id) {
  const modal = $(id);
  if (!modal) return;
  modal.classList.add('open', 'show');
  modal.style.display = 'flex';
  modal.setAttribute('aria-hidden', 'false');
}

function closeModal(id) {
  const modal = $(id);
  if (!modal) return;
  modal.classList.remove('open', 'show');
  modal.style.display = 'none';
  modal.setAttribute('aria-hidden', 'true');
}

function isFundingType(type) {
  const t = String(type || '').trim().toLowerCase();
  return t.includes('تمويل') || t.includes('funding');
}

function getProviderList(type) {
  return isFundingType(type) ? fundingProviders : appProviders;
}

function renderProviderSelect(selectedValue = '') {
  const select = $('tx-provider');
  if (!select) return;

  const type = $('tx-type')?.value || 'أبليكشن';
  const names = getProviderList(type).filter(name => name && String(name).trim() !== '');

  select.innerHTML =
    '<option value="">اختر الجهة</option>' +
    names.map(name => `<option value="${esc(name)}">${esc(name)}</option>`).join('') +
    `<option value="${OTHER_VALUE}">أخرى</option>`;

  if (selectedValue && names.includes(selectedValue)) select.value = selectedValue;
  else if (selectedValue === OTHER_VALUE) select.value = OTHER_VALUE;
  else select.value = '';

  toggleNewProviderField();
}

function toggleNewProviderField() {
  const select = $('tx-provider');
  const container = $('new-provider-container');
  const input = $('new-provider');
  const saveButton = $('save-provider');

  if (!select) return;
  const show = select.value === OTHER_VALUE;

  if (container) container.style.display = show ? 'block' : 'none';
  if (input) {
    input.required = show;
    if (!show) input.value = '';
  }
  if (saveButton) saveButton.style.display = show ? 'inline-block' : 'none';
}

function renderSelects() {
  const list = validMerchants();
  const merchantOptions = list.map(m =>
    `<option value="${esc(m.id)}">${esc(String(m.name).trim())}</option>`
  ).join('');

  ['tx-merchant', 'account-merchant', 'mp-merchant'].forEach(id => {
    const select = $(id);
    if (!select) return;
    const previous = select.value;
    select.innerHTML = '<option value="">اختر التاجر</option>' + merchantOptions;
    if (list.some(m => String(m.id) === previous)) select.value = previous;
  });

  renderProviderSelect($('tx-provider')?.value || '');
}

function renderStats() {
  const box = $('dashboard-stats');
  if (!box) return;

  let totalReceivable = 0;
  let totalPayable = 0;

  validMerchants().forEach(merchant => {
    const balance = balanceOf(merchant.id);
    if (balance > 0) totalReceivable = roundMoney(totalReceivable + balance);
    else if (balance < 0) totalPayable = roundMoney(totalPayable + Math.abs(balance));
  });

  const month = today().slice(0, 7);
  const monthCount = transactions.filter(tx => String(tx.date || '').startsWith(month)).length;
  const todayCount = transactions.filter(tx => tx.date === today()).length;

  box.innerHTML = `
    <div class="stat"><div class="stat-label">اللي لينا</div><div class="stat-value" style="color:#ffdf00">${money(totalReceivable)}</div></div>
    <div class="stat"><div class="stat-label">اللي علينا</div><div class="stat-value" style="color:#ff424f">${money(totalPayable)}</div></div>
    <div class="stat"><div class="stat-label">عمليات اليوم</div><div class="stat-value" style="color:#16baff">${todayCount}</div></div>
    <div class="stat"><div class="stat-label">عمليات الشهر</div><div class="stat-value" style="color:#20df88">${monthCount}</div></div>
  `;
}

function renderMerchants() {
  const box = $('merchant-list');
  if (!box) return;

  const query = ($('merchant-search')?.value || '').trim().toLowerCase();
  const list = validMerchants();
  const filtered = list.filter(m => String(m.name).trim().toLowerCase().includes(query));

  box.innerHTML = filtered.length ? filtered.map(m => {
    const balance = balanceOf(m.id);
    const pendingCount = transactions.filter(tx => String(tx.merchantId) === String(m.id) && !completed(tx)).length;
    const balanceColor = balance > 0 ? '#ffdf00' : balance < 0 ? '#ff424f' : '#ffffff';
    const balanceLabel = balance > 0 ? 'لينا عنده' : balance < 0 ? 'علينا ليه' : 'الحساب متصفي';
    const pendingBadge = pendingCount > 0
      ? `<span class="merchant-pending-badge" title="يوجد معاملات قيد الانتظار">⚠️ ${pendingCount} معلقة</span>`
      : '';

    return `
      <div class="merchant-item">
        <div>
          <strong>${esc(String(m.name).trim())} ${pendingBadge}</strong>
          <div class="muted">${balanceLabel}: <b style="color:${balanceColor}">${money(Math.abs(balance))}</b></div>
        </div>
        <div style="display:flex;gap:8px">
          <button type="button" data-action="merchant-account" data-id="${esc(m.id)}">كشف الحساب</button>
          <button type="button" class="delete-merchant-btn" data-action="delete-merchant" data-id="${esc(m.id)}">حذف</button>
        </div>
      </div>
    `;
  }).join('') : '<p class="hint">لا يوجد تجار مطابقون للبحث.</p>';
}

function deleteMerchant(id) {
  const mObj = getMerchant(id);
  const mName = merchantName(id);
  const merchantTxList = transactions.filter(tx => String(tx.merchantId) === String(id));
  const merchantTxCount = merchantTxList.length;

  if (merchantTxCount > 0) {
    const confirmDeleteWithTx = confirm(
      `هذا التاجر مرتبط بـ (${merchantTxCount}) معاملة.\n\nهل تريد حذف التاجر مع جميع معاملاته المسجلة نهائياً؟`
    );
    if (!confirmDeleteWithTx) return;
    transactions = transactions.filter(tx => String(tx.merchantId) !== String(id));
  } else {
    if (!confirm('هل أنت متأكد من حذف هذا التاجر؟')) return;
  }

  merchants = merchants.filter(m => String(m.id) !== String(id));
  logActivity(
    'merchant',
    'حذف تاجر',
    `تم حذف التاجر "${mName}" (${mObj ? `رصيد افتتاحي: ${money(mObj.openingBalance)}` : ''}) وحذف (${merchantTxCount}) معاملة مرتبطة به.`,
    id
  );
  saveAndRender();
}

function renderTransactions() {
  const body = $('transactions-body');
  if (!body) return;

  const periodFilter = $('period-filter')?.value || 'all';
  const searchQuery = ($('tx-search')?.value || '').trim().toLowerCase();
  const todayStr = today();
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());

  const filtered = transactions.filter(tx => {
    const statusLabel = completed(tx) ? 'مكتملة' : 'معلقة قيد الانتظار';
    const matchSearch = !searchQuery ||
      String(merchantName(tx.merchantId)).toLowerCase().includes(searchQuery) ||
      String(providerName(tx)).toLowerCase().includes(searchQuery) ||
      String(tx.client || '').toLowerCase().includes(searchQuery) ||
      String(tx.notes || '').toLowerCase().includes(searchQuery) ||
      statusLabel.toLowerCase().includes(searchQuery);

    if (!matchSearch) return false;
    if (periodFilter === 'all') return true;

    const txDateStr = tx.date || '';
    if (!txDateStr) return false;
    if (periodFilter === 'today') return txDateStr === todayStr;

    const txDate = parseLocalDate(txDateStr);
    if (!txDate) return false;

    if (periodFilter === 'week') {
      const diffDays = (startOfToday - txDate) / (1000 * 60 * 60 * 24);
      return diffDays >= 0 && diffDays <= 7;
    }
    if (periodFilter === 'month') {
      return txDate.getFullYear() === now.getFullYear() && txDate.getMonth() === now.getMonth();
    }
    if (periodFilter === 'year') {
      return txDate.getFullYear() === now.getFullYear();
    }
    return true;
  }).sort(compareTransactionsDesc);

  const count = $('tx-count');
  if (count) count.textContent = `${filtered.length} عملية`;

  body.innerHTML = filtered.length ? filtered.map(tx => {
    const isDone = completed(tx);
    const rowClass = isDone ? '' : 'row-pending';
    const statusHtml = isDone
      ? '<span class="status-completed">مكتملة</span>'
      : '<span class="status-pending">⚠️ قيد الانتظار</span>';

    return `
      <tr class="${rowClass}">
        <td>${dateText(tx.date)}</td>
        <td>${esc(merchantName(tx.merchantId))}</td>
        <td>${esc(providerName(tx))}</td>
        <td>${receivable(tx) ? 'عند التاجر' : 'التاجر عندنا'}</td>
        <td>${money(tx.amount)}</td>
        <td>${effectiveRate(tx.action, tx.rate)}%</td>
        <td>${money(net(tx))}</td>
        <td>${statusHtml}</td>
        <td>${esc(tx.action || tx.type || '-')}</td>
        <td class="actions">
          <button type="button" class="icon-action edit-btn" data-action="edit-transaction" data-id="${esc(tx.id)}" title="تعديل">✏️</button>
          <button type="button" class="icon-action delete-btn" data-action="delete-transaction" data-id="${esc(tx.id)}" title="حذف">🗑️</button>
        </td>
      </tr>
    `;
  }).join('') : '<tr><td colspan="10" class="empty">لا توجد معاملات مطابقة للبحث أو الفترة المحددة.</td></tr>';
}

function renderAccount() {
  const id = $('account-merchant')?.value;
  const body = $('account-body');
  const stats = $('account-stats');
  const pendingWarning = $('account-pending-warning');
  const asOfDate = $('account-as-of-date')?.value || '';

  updateAsOfQuickButtons(asOfDate);

  if (!body) return;

  if (!id || !getMerchant(id)) {
    if (stats) stats.innerHTML = '';
    if (pendingWarning) {
      pendingWarning.style.display = 'none';
      pendingWarning.innerHTML = '';
    }
    body.innerHTML = '<tr><td colspan="9" class="empty">اختر التاجر لعرض كشف الحساب.</td></tr>';
    return;
  }

  const { allMerchantTx, visibleRows } = getFilteredAccountRows(id);
  const currentBalance = balanceOf(id);
  const effectiveBalance = asOfDate ? balanceOf(id, asOfDate) : currentBalance;
  const afterDiff = roundMoney(currentBalance - effectiveBalance);
  const pendingInfo = pendingImpactOf(id);
  const pendingCount = allMerchantTx.filter(tx => !completed(tx)).length;

  if (pendingWarning) {
    if (pendingCount > 0) {
      pendingWarning.style.display = 'block';
      pendingWarning.innerHTML = `⚠️ يوجد لهذا التاجر <strong>(${pendingCount})</strong> معاملة قيد الانتظار (صافي أثرها المعلق: <b>${money(pendingInfo.netPending)}</b>) ولن تدخل في الرصيد النهائي حتى يتم اعتمادها.`;
    } else {
      pendingWarning.style.display = 'none';
      pendingWarning.innerHTML = '';
    }
  }

  if (stats) {
    const firstLabel = asOfDate
      ? `رصيد حتى ${dateText(asOfDate)} (${effectiveBalance >= 0 ? 'لينا' : 'علينا'})`
      : `الرصيد الحالي (${currentBalance >= 0 ? 'لينا' : 'علينا'})`;
    const secondLabel = asOfDate
      ? `فرق ما بعد ${dateText(asOfDate)} (${afterDiff >= 0 ? '+لينا' : '-علينا'})`
      : 'الرصيد الكلي الآن';
    const secondValue = asOfDate ? afterDiff : currentBalance;
    const secondColor = secondValue > 0 ? '#16baff' : secondValue < 0 ? '#ff424f' : '#ffffff';

    stats.innerHTML = `
      <div class="stat"><div class="stat-label">${firstLabel}</div><div class="stat-value" style="color:${effectiveBalance > 0 ? '#ffdf00' : effectiveBalance < 0 ? '#ff424f' : '#ffffff'}">${money(Math.abs(effectiveBalance))}</div></div>
      <div class="stat"><div class="stat-label">${secondLabel}</div><div class="stat-value" style="color:${secondColor}">${money(Math.abs(secondValue))}</div></div>
      <div class="stat"><div class="stat-label">اسم التاجر / المعروض</div><div class="stat-value">${esc(merchantName(id))} (${visibleRows.length})</div></div>
    `;
  }

  body.innerHTML = visibleRows.length ? visibleRows.map(({ tx, balance }) => {
    const isDone = completed(tx);
    return `
      <tr class="${isDone ? '' : 'row-pending'}">
        <td>${dateText(tx.date)}</td>
        <td>${esc(providerName(tx))}</td>
        <td>${esc(tx.type || '-')}</td>
        <td>${receivable(tx) ? 'لينا' : 'علينا'}</td>
        <td>${money(tx.amount)}</td>
        <td>${effectiveRate(tx.action, tx.rate)}%</td>
        <td>${money(net(tx))}</td>
        <td>${isDone ? money(Math.abs(balance)) : '—'}</td>
        <td>${isDone ? '<span class="status-completed">مكتملة</span>' : '<span class="status-pending">⚠️ قيد الانتظار</span>'}</td>
      </tr>
    `;
  }).join('') : '<tr><td colspan="9" class="empty">لا توجد معاملات مطابقة لهذا التاجر في الفترة المحددة.</td></tr>';
}

function getSelectedRateValue() {
  const rateInput = $('tx-rate-input');
  if (rateInput && String(rateInput.value ?? '').trim() !== '') {
    return num(rateInput.value);
  }
  const hiddenRate = $('tx-rate');
  if (hiddenRate && String(hiddenRate.value ?? '').trim() !== '') {
    return num(hiddenRate.value);
  }
  const select = $('tx-rate-select');
  if (!select) return 0;
  if (select.value === OTHER_VALUE) return num($('tx-rate-custom')?.value);
  return num(select.value);
}

function setRateInputValue(rawRate) {
  const r = num(rawRate);
  const rateInput = $('tx-rate-input');
  if (rateInput) {
    rateInput.value = r !== 0 ? String(r) : '';
  }
  const hiddenRate = $('tx-rate');
  if (hiddenRate) {
    hiddenRate.value = String(r);
  }
  const select = $('tx-rate-select');
  const customWrap = $('tx-rate-custom-wrap');
  const customInput = $('tx-rate-custom');
  if (!select) return;

  const isPreset = Number.isInteger(r) && r >= 0 && r <= 15;
  if (isPreset) {
    select.value = String(r);
    if (customWrap) customWrap.style.display = 'none';
    if (customInput) customInput.value = '';
  } else {
    select.value = OTHER_VALUE;
    if (customWrap) customWrap.style.display = 'block';
    if (customInput) customInput.value = r !== 0 ? String(r) : '';
  }
}

function toggleRateCustomField() {
  const select = $('tx-rate-select');
  const customWrap = $('tx-rate-custom-wrap');
  const customInput = $('tx-rate-custom');
  if (!select || !customWrap) return;

  const isOther = select.value === OTHER_VALUE;
  customWrap.style.display = isOther ? 'block' : 'none';
  if (!isOther && customInput) customInput.value = '';
  if (isOther && customInput) customInput.focus();
  updateNetPreview();
}

function updateNetPreview() {
  const amount = num($('tx-amount')?.value);
  const action = $('tx-action')?.value;
  const rawRate = getSelectedRateValue();
  const preview = $('net-preview');
  if (preview) preview.textContent = money(calculateNet(amount, action, rawRate));
}

function updatePendingFormWarning() {
  const warn = $('pending-form-warning');
  const statusVal = $('tx-status')?.value;
  if (!warn) return;
  warn.style.display = statusVal === 'pending' ? 'block' : 'none';
}

function toggleActionFields() {
  const action = $('tx-action')?.value;
  const rateContainer = $('tx-rate-container');
  if (isCashAction(action)) {
    if (rateContainer) rateContainer.style.display = 'none';
    setRateInputValue(0);
  } else {
    if (rateContainer) rateContainer.style.display = 'block';
  }
  updateNetPreview();
}

function toggleClientField() {
  const type = $('tx-type')?.value || '';
  const field = $('client-field');
  if (field) field.hidden = !isFundingType(type);
}

function setDirectionValue(val) {
  const normalized = val === 'payable' ? 'payable' : 'receivable';
  const input = $('tx-direction');
  const trigger = $('tx-direction-trigger');
  const label = $('tx-direction-label');

  if (input) input.value = normalized;
  if (label) label.textContent = DIRECTION_LABELS[normalized];

  if (trigger) {
    trigger.classList.toggle('is-receivable', normalized === 'receivable');
    trigger.classList.toggle('is-payable', normalized === 'payable');
  }

  document.querySelectorAll('#tx-direction-menu .dir-option').forEach(opt => {
    opt.classList.toggle('active', opt.dataset.value === normalized);
  });
}

function closeDirectionMenu() {
  const picker = $('tx-direction-picker');
  const trigger = $('tx-direction-trigger');
  if (picker) picker.classList.remove('open');
  if (trigger) trigger.setAttribute('aria-expanded', 'false');
}

function openTransaction(tx = null) {
  const form = $('transaction-form');
  if (!form) return;
  editingTransactionId = tx ? tx.id : null;
  form.reset();
  closeDirectionMenu();
  if ($('tx-type')) $('tx-type').value = tx?.type || 'أبليكشن';
  renderSelects();

  if (tx) {
    if ($('tx-merchant')) $('tx-merchant').value = tx.merchantId ?? '';
    if ($('tx-provider')) renderProviderSelect(tx.provider || '');
    if ($('tx-client')) $('tx-client').value = tx.client || '';
    if ($('tx-amount')) $('tx-amount').value = tx.amount ?? '';
    setRateInputValue(tx.rate ?? 0);
    if ($('tx-action')) $('tx-action').value = tx.action || 'تسييل';
    if ($('tx-status')) $('tx-status').value = tx.status || 'completed';
    setDirectionValue(tx.direction || 'receivable');
    if ($('tx-date')) $('tx-date').value = tx.date || today();
    if ($('tx-notes')) $('tx-notes').value = tx.notes || '';
  } else {
    if ($('tx-date')) $('tx-date').value = today();
    if ($('tx-amount')) $('tx-amount').value = '';
    setRateInputValue(0);
    if ($('tx-action')) $('tx-action').value = 'تسييل';
    if ($('tx-status')) $('tx-status').value = 'completed';
    setDirectionValue('receivable');
  }

  toggleClientField();
  toggleActionFields();
  updateNetPreview();
  updatePendingFormWarning();
  openModal('transaction-modal');
}

function resolveProviderOnSave(typeVal) {
  const select = $('tx-provider');
  let selectedProvider = select?.value || '';

  if (selectedProvider === OTHER_VALUE) {
    const customName = ($('new-provider')?.value || '').trim();
    if (!customName) {
      alert('اكتب اسم الجهة الجديدة أولًا.');
      return null;
    }
    const list = getProviderList(typeVal);
    if (!list.includes(customName)) list.push(customName);
    renderProviderSelect(customName);
    selectedProvider = customName;
  }

  if (!selectedProvider) {
    alert('اختر الجهة أولًا.');
    return null;
  }
  return selectedProvider;
}

function describeTxSummary(data) {
  const dirLabel = data.direction === 'receivable' ? 'عند التاجر' : 'التاجر عندنا';
  const statusLabel = data.status === 'completed' ? 'مكتملة' : 'قيد الانتظار';
  const netVal = calculateNet(data.amount, data.action, data.rate);
  return `التاجر: ${merchantName(data.merchantId)} | الجهة: ${data.provider || '-'} | ${dirLabel} | المبلغ: ${money(data.amount)} | الصافي: ${money(netVal)} | الحركة: ${data.action || '-'} | الحالة: ${statusLabel} | التاريخ: ${dateText(data.date)}`;
}

function saveTransaction(event) {
  event.preventDefault();
  const merchantId = $('tx-merchant')?.value;
  const typeVal = $('tx-type')?.value || 'أبليكشن';
  const amount = num($('tx-amount')?.value);
  const action = $('tx-action')?.value || '';

  if (!merchantId) { alert('اختر التاجر أولًا.'); return; }
  if (amount <= 0) { alert('المبلغ يجب أن يكون أكبر من صفر.'); return; }

  const resolvedProvider = resolveProviderOnSave(typeVal);
  if (!resolvedProvider) return;

  const isCash = isCashAction(action);
  const statusVal = $('tx-status')?.value || 'completed';

  const data = {
    merchantId,
    type: typeVal,
    provider: resolvedProvider,
    client: $('tx-client')?.value.trim() || '',
    status: statusVal,
    direction: $('tx-direction')?.value || 'receivable',
    action,
    amount,
    rate: isCash ? 0 : getSelectedRateValue(),
    date: $('tx-date')?.value || today(),
    notes: $('tx-notes')?.value.trim() || ''
  };

  const duplicates = findPotentialDuplicateTransactions(data);
  if (duplicates.length > 0) {
    const sample = duplicates[0];
    const proceed = confirm(
      `⚠️ تنبيه: يوجد (${duplicates.length}) معاملة مشابهة بنفس التاجر (${merchantName(data.merchantId)}) ونفس المبلغ (${money(data.amount)}) في نفس التاريخ (${dateText(data.date)}).\n\nمثال: جهة "${providerName(sample)}" - صافي ${money(net(sample))}.\n\nهل تريد حفظ المعاملة الجديدة رغم التشابه؟`
    );
    if (!proceed) return;
  }

  let savedId = editingTransactionId;

  if (editingTransactionId !== null) {
    const index = transactions.findIndex(t => String(t.id) === String(editingTransactionId));
    if (index !== -1) {
      const oldTx = transactions[index];
      transactions[index] = { ...oldTx, ...data };
      logActivity(
        'transaction',
        'تعديل معاملة',
        `قبل: [${describeTxSummary(oldTx)}] → بعد: [${describeTxSummary(transactions[index])}]`,
        oldTx.id
      );
    }
  } else {
    savedId = Date.now();
    transactions.push({ id: savedId, ...data });
    logActivity('transaction', 'إضافة معاملة جديدة', describeTxSummary(data), savedId);
  }

  const list = getProviderList(typeVal);
  if (!list.includes(resolvedProvider)) list.push(resolvedProvider);

  editingTransactionId = null;
  closeDirectionMenu();
  closeModal('transaction-modal');
  saveAndRender();

  if (statusVal === 'pending') {
    setTimeout(() => {
      alert(
        `⚠️ تم تسجيل المعاملة للتاجر (${merchantName(merchantId)}) بحالة "قيد الانتظار".\nلن تُحتسب في الرصيد النهائي حتى يتم تغيير حالتها إلى "تمت الموافقة".`
      );
    }, 60);
  }
}

function syncMerchantPaymentDirection() {
  const action = $('mp-action')?.value;
  const dirSelect = $('mp-direction');
  if (!dirSelect) return;
  dirSelect.value = action === 'استلام كاش' ? 'payable' : 'receivable';
}

function openMerchantPayment() {
  const form = $('merchant-payment-form');
  if (!form) return;
  form.reset();
  renderSelects();
  if ($('mp-date')) $('mp-date').value = today();
  if ($('mp-action')) $('mp-action').value = 'استلام كاش';
  syncMerchantPaymentDirection();
  openModal('merchant-payment-modal');
}

function saveMerchantPayment(event) {
  event.preventDefault();
  const merchantId = $('mp-merchant')?.value;
  const action = $('mp-action')?.value || 'استلام كاش';
  const amount = num($('mp-amount')?.value);
  const direction = $('mp-direction')?.value || (action === 'استلام كاش' ? 'payable' : 'receivable');
  const date = $('mp-date')?.value || today();
  const notes = $('mp-notes')?.value.trim() || '';

  if (!merchantId) { alert('اختر التاجر أولًا.'); return; }
  if (amount <= 0) { alert('المبلغ يجب أن يكون أكبر من صفر.'); return; }

  const data = {
    merchantId,
    type: 'دفعة تجار',
    provider: 'دفعة تجار',
    client: '',
    status: 'completed',
    direction,
    action,
    amount,
    rate: 0,
    date,
    notes
  };

  const savedId = Date.now();
  transactions.push({ id: savedId, ...data });
  logActivity('transaction', `تسجيل ${action} (دفعة تجار)`, describeTxSummary(data), savedId);

  closeModal('merchant-payment-modal');
  saveAndRender();
}

function addMerchant() {
  const name = prompt('اكتب اسم التاجر الجديد:');
  if (!name || !name.trim()) return;
  const trimmed = name.trim();
  const newId = Date.now();
  merchants.push({ id: newId, name: trimmed, openingBalance: 0 });
  logActivity('merchant', 'إضافة تاجر جديد', `تمت إضافة التاجر "${trimmed}" برصيد افتتاحي 0.00 EGP.`, newId);
  saveAndRender();
}

function addProvider() {
  const input = $('new-provider');
  const name = input?.value.trim();
  const type = $('tx-type')?.value || 'أبليكشن';
  const list = getProviderList(type);

  if (!name) return;
  if (!list.includes(name)) list.push(name);
  saveData();
  renderProviderSelect(name);
}

function exportCSV(filename, rows) {
  if (!rows.length) {
    alert('لا توجد بيانات للتصدير.');
    return;
  }
  const csv = '\uFEFF' + rows.map(row => row.map(v => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\r\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function exportTransactions() {
  exportCSV('transactions.csv', [
    ['التاريخ', 'التاجر', 'الجهة', 'الاتجاه', 'المبلغ', 'النسبة', 'الصافي', 'الحالة', 'نوع الحركة'],
    ...transactions.slice().sort(compareTransactionsDesc).map(tx => [
      tx.date,
      merchantName(tx.merchantId),
      providerName(tx),
      receivable(tx) ? 'عند التاجر' : 'التاجر عندنا',
      tx.amount,
      effectiveRate(tx.action, tx.rate),
      net(tx),
      completed(tx) ? 'مكتملة' : 'قيد الانتظار',
      tx.action
    ])
  ]);
}

function exportAccount() {
  const id = $('account-merchant')?.value;
  if (!id) {
    alert('اختر التاجر أولًا.');
    return;
  }

  const name = merchantName(id);
  const { visibleRows } = getFilteredAccountRows(id);
  const list = visibleRows.map(item => item.tx);

  if (typeof XLSX === 'undefined') {
    alert('مكتبة Excel غير متوفرة. جارٍ التصدير كملف CSV بديل...');
    exportCSV(`كشف-حساب-${name}.csv`, [
      ['التاريخ', 'الجهة والعميل', 'النوع', 'الحركة', 'المبلغ', 'النسبة', 'الصافي', 'الحالة'],
      ...list.map(tx => [
        dateText(tx.date),
        providerName(tx),
        tx.type || '',
        receivable(tx) ? 'عند التاجر' : 'التاجر عندنا',
        tx.amount,
        effectiveRate(tx.action, tx.rate),
        net(tx),
        completed(tx) ? 'مكتملة' : 'قيد الانتظار'
      ])
    ]);
    return;
  }

  let totalReceivable = 0;
  let totalPayable = 0;

  list.forEach(tx => {
    if (completed(tx)) {
      const amountNet = net(tx);
      if (receivable(tx)) totalReceivable = roundMoney(totalReceivable + amountNet);
      else totalPayable = roundMoney(totalPayable + amountNet);
    }
  });

  const netBalance = roundMoney(totalReceivable - totalPayable);
  const summaryLabel = netBalance >= 0 ? 'إجمالي اللي لينا' : 'إجمالي اللي علينا';
  const summaryValue = Math.abs(netBalance);

  const headers = [
    'تاريخ المعاملة',
    'اسم التطبيق',
    'نوع المعاملة',
    'اتجاه المعاملة',
    'المبلغ',
    'النسبة',
    'طريقة الدفع',
    'المبلغ الصافي بعد النسبة',
    'الحالة'
  ];

  const rows = list.map(tx => [
    dateText(tx.date),
    providerName(tx),
    tx.type || '',
    receivable(tx) ? 'عند التاجر' : 'التاجر عندنا',
    num(tx.amount),
    effectiveRate(tx.action, tx.rate) / 100,
    tx.action || '',
    net(tx),
    completed(tx) ? 'مكتملة' : 'قيد الانتظار'
  ]);

  const data = [
    ['كشف حساب التاجر', '', '', '', '', '', '', '', ''],
    [summaryLabel, summaryValue, '', '', '', '', '', '', ''],
    ['اسم التاجر', name, '', '', '', '', '', '', ''],
    ['', '', '', '', '', '', '', '', ''],
    headers,
    ...rows
  ];

  try {
    const ws = XLSX.utils.aoa_to_sheet(data);
    ws['!sheetViews'] = [{ rightToLeft: true }];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'كشف الحساب');
    XLSX.writeFile(wb, `كشف-حساب-${name}.xlsx`);
  } catch (error) {
    console.error('Excel export error:', error);
    alert('حدث خطأ أثناء تصدير ملف الإكسيل.');
  }
}

function renderAll() {
  renderPendingAlert();
  renderSelects();
  renderStats();
  renderMerchants();
  renderTransactions();
  renderAccount();
  renderActivityLog();
  if (window.DaftarBackup && typeof window.DaftarBackup.renderDailyBackupsList === 'function') {
    window.DaftarBackup.renderDailyBackupsList();
  }
}

window.renderAll = renderAll;

document.addEventListener('DOMContentLoaded', () => {
  loadData();
  setDirectionValue('receivable');

  document.querySelectorAll('.navbtn').forEach(btn => {
    btn.addEventListener('click', () => showPage(btn.dataset.page));
  });

  showPage('dashboard');

  $('open-daily-tx-report')?.addEventListener('click', () => {
    const dateInput = $('daily-report-date');
    if (dateInput) dateInput.value = today();
    renderDailyTransactionsReportModal();
    openModal('daily-tx-report-modal');
  });

  $('daily-report-date')?.addEventListener('change', renderDailyTransactionsReportModal);
  $('daily-report-group-mode')?.addEventListener('change', renderDailyTransactionsReportModal);
  $('send-daily-tx-whatsapp')?.addEventListener('click', sendDailyReportToWhatsApp);

  $('copy-daily-tx-report')?.addEventListener('click', async () => {
    const area = $('daily-tx-report-text');
    if (!area || !area.value.trim()) return;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) await navigator.clipboard.writeText(area.value);
      else { area.select(); document.execCommand('copy'); }
      alert('تم نسخ تقرير عمليات اليوم بنجاح.');
    } catch {
      area.select();
      document.execCommand('copy');
      alert('تم تحديد ونسخ التقرير.');
    }
  });

  $('open-account-whatsapp')?.addEventListener('click', () => {
    if (renderAccountWhatsAppModal()) openModal('account-whatsapp-modal');
  });

  $('send-account-whatsapp')?.addEventListener('click', () => {
    const text = ($('account-whatsapp-text')?.value || '').trim();
    if (!text) return;
    openWhatsAppWithText(text, $('merchant-whatsapp-phone')?.value || '');
  });

  $('copy-account-whatsapp')?.addEventListener('click', async () => {
    const area = $('account-whatsapp-text');
    if (!area || !area.value.trim()) return;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) await navigator.clipboard.writeText(area.value);
      else { area.select(); document.execCommand('copy'); }
      alert('تم نسخ ملخص كشف الحساب بنجاح.');
    } catch {
      area.select();
      document.execCommand('copy');
      alert('تم تحديد ونسخ الملخص.');
    }
  });

  $('open-merchants-report')?.addEventListener('click', () => {
    renderMerchantsReportModal();
    openModal('merchants-report-modal');
  });

  $('report-balance-filter')?.addEventListener('change', renderMerchantsReportModal);

  $('copy-merchants-report')?.addEventListener('click', async () => {
    const area = $('merchants-report-text');
    if (!area || !area.value.trim()) return;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) await navigator.clipboard.writeText(area.value);
      else { area.select(); document.execCommand('copy'); }
      alert('تم نسخ تقرير التجار بنجاح! يمكنك لصقه مباشرة للمدير.');
    } catch {
      area.select();
      document.execCommand('copy');
      alert('تم تحديد ونسخ التقرير.');
    }
  });

  $('download-merchants-report')?.addEventListener('click', () => {
    const text = ($('merchants-report-text')?.value || '').trim();
    if (!text) return;
    const blob = new Blob(['\uFEFF' + text], { type: 'text/plain;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `تقرير-التجار-${today()}.txt`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });

  $('pending-alert-btn')?.addEventListener('click', () => {
    renderPendingModal();
    openModal('pending-modal');
  });

  $('open-activity-log')?.addEventListener('click', () => {
    renderActivityLog();
    openModal('activity-log-modal');
  });

  $('activity-category-filter')?.addEventListener('change', renderActivityLog);
  $('activity-search')?.addEventListener('input', renderActivityLog);

  $('clear-activity-log')?.addEventListener('click', () => {
    if (!activityLog.length) return;
    if (!confirm('هل تريد مسح سجل النشاط والتعديلات بالكامل؟')) return;
    activityLog = [];
    saveAndRender();
  });

  $('tx-direction-trigger')?.addEventListener('click', e => {
    e.stopPropagation();
    const picker = $('tx-direction-picker');
    const trigger = $('tx-direction-trigger');
    if (!picker || !trigger) return;
    const isOpen = picker.classList.toggle('open');
    trigger.setAttribute('aria-expanded', String(isOpen));
  });

  document.querySelectorAll('#tx-direction-menu .dir-option').forEach(opt => {
    opt.addEventListener('click', e => {
      e.stopPropagation();
      setDirectionValue(opt.dataset.value);
      closeDirectionMenu();
    });
  });

  $('open-merchant-payment')?.addEventListener('click', openMerchantPayment);
  $('mp-action')?.addEventListener('change', syncMerchantPaymentDirection);
  $('merchant-payment-form')?.addEventListener('submit', saveMerchantPayment);

  $('open-transaction')?.addEventListener('click', () => openTransaction());
  $('add-merchant')?.addEventListener('click', addMerchant);
  $('add-merchant-2')?.addEventListener('click', addMerchant);
  $('save-provider')?.addEventListener('click', addProvider);
  $('transaction-form')?.addEventListener('submit', saveTransaction);

  $('tx-type')?.addEventListener('change', () => { renderProviderSelect(); toggleClientField(); });
  $('tx-provider')?.addEventListener('change', toggleNewProviderField);
  $('tx-action')?.addEventListener('change', toggleActionFields);
  $('tx-status')?.addEventListener('change', updatePendingFormWarning);

  $('tx-amount')?.addEventListener('input', updateNetPreview);
  $('tx-rate-select')?.addEventListener('change', toggleRateCustomField);
  $('tx-rate-custom')?.addEventListener('input', updateNetPreview);
  $('tx-rate-input')?.addEventListener('input', updateNetPreview);
  $('tx-rate-input')?.addEventListener('change', updateNetPreview);

  $('export-transactions')?.addEventListener('click', exportTransactions);
  $('export-account')?.addEventListener('click', exportAccount);

  $('period-filter')?.addEventListener('change', renderTransactions);
  $('tx-search')?.addEventListener('input', renderTransactions);
  $('account-merchant')?.addEventListener('change', renderAccount);
  $('account-search')?.addEventListener('input', renderAccount);
  $('account-date-from')?.addEventListener('change', renderAccount);
  $('account-date-to')?.addEventListener('change', renderAccount);
  $('clear-account-dates')?.addEventListener('click', () => {
    if ($('account-date-from')) $('account-date-from').value = '';
    if ($('account-date-to')) $('account-date-to').value = '';
    renderAccount();
  });

  $('account-as-of-date')?.addEventListener('change', renderAccount);
  $('as-of-yesterday')?.addEventListener('click', () => {
    if ($('account-as-of-date')) $('account-as-of-date').value = offsetDateStr(-1);
    renderAccount();
  });
  $('as-of-day-before')?.addEventListener('click', () => {
    if ($('account-as-of-date')) $('account-as-of-date').value = offsetDateStr(-2);
    renderAccount();
  });
  $('as-of-now')?.addEventListener('click', () => {
    if ($('account-as-of-date')) $('account-as-of-date').value = '';
    renderAccount();
  });

  $('merchant-search')?.addEventListener('input', renderMerchants);

  document.addEventListener('click', e => {
    const target = e.target;
    if (!(target instanceof Element)) return;

    if (!target.closest('#tx-direction-picker')) closeDirectionMenu();

    const closeBtn = target.closest('[data-close]');
    if (closeBtn) { closeModal(closeBtn.dataset.close); return; }

    const btn = target.closest('[data-action]');
    if (!btn) return;
    const id = btn.dataset.id;

    if (btn.dataset.action === 'approve-pending') {
      approvePendingTransaction(id);
    } else if (btn.dataset.action === 'edit-transaction') {
      const tx = transactions.find(t => String(t.id) === String(id));
      if (tx) { closeModal('pending-modal'); openTransaction(tx); }
    } else if (btn.dataset.action === 'delete-transaction') {
      if (!confirm('هل أنت متأكد من حذف هذه المعاملة؟')) return;
      const tx = transactions.find(t => String(t.id) === String(id));
      transactions = transactions.filter(t => String(t.id) !== String(id));
      if (tx) logActivity('transaction', 'حذف معاملة', describeTxSummary(tx), id);
      saveAndRender();
    } else if (btn.dataset.action === 'delete-merchant') {
      deleteMerchant(id);
    } else if (btn.dataset.action === 'merchant-account') {
      showPage('accounts');
      if ($('account-merchant')) $('account-merchant').value = id;
      renderAccount();
    }
  });

  try {
    renderAll();
  } catch (err) {
    console.error('Render error:', err);
  }
});