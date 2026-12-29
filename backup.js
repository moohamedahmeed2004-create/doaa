/* Daftar Desk - Backup, Daily Auto-Snapshot, Crash Guard & Restore */
(() => {
  'use strict';

  const STORAGE_KEY = 'daftarDeskData';
  const DAILY_BACKUPS_KEY = 'daftarDeskDailyBackups';
  const EMERGENCY_BACKUP_KEY = 'daftarDeskEmergencyBackup';
  const MAX_FILE_SIZE = 20 * 1024 * 1024;
  const MAX_DAILY_SNAPSHOTS = 10;

  function todayKey() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  function formatDisplayDateTime(isoString) {
    if (!isoString) return '-';
    const d = new Date(isoString);
    if (Number.isNaN(d.getTime())) return isoString;
    return d.toLocaleString('ar-EG', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit'
    });
  }

  function readCurrentDataObject() {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    return parsed;
  }

  function getDailySnapshots() {
    try {
      const raw = localStorage.getItem(DAILY_BACKUPS_KEY);
      if (!raw) return [];
      const arr = JSON.parse(raw);
      return Array.isArray(arr) ? arr : [];
    } catch {
      return [];
    }
  }

  function saveDailySnapshots(list) {
    try {
      localStorage.setItem(DAILY_BACKUPS_KEY, JSON.stringify(list.slice(0, MAX_DAILY_SNAPSHOTS)));
    } catch (error) {
      console.warn('تعذر حفظ قائمة النسخ اليومية:', error);
    }
  }

  function touchDailyBackup(forceNewTime = false) {
    try {
      const data = readCurrentDataObject();
      if (!data) return false;

      const day = todayKey();
      const snapshots = getDailySnapshots();
      const existingIndex = snapshots.findIndex(item => item && item.day === day);

      const snapshotEntry = {
        id: existingIndex !== -1 ? snapshots[existingIndex].id : `daily-${day}`,
        day,
        savedAt: new Date().toISOString(),
        data
      };

      if (existingIndex !== -1) {
        if (forceNewTime) {
          snapshots[existingIndex] = snapshotEntry;
        } else {
          snapshots[existingIndex] = {
            ...snapshots[existingIndex],
            savedAt: new Date().toISOString(),
            data
          };
        }
      } else {
        snapshots.unshift(snapshotEntry);
      }

      snapshots.sort((a, b) => String(b.day).localeCompare(String(a.day)));
      saveDailySnapshots(snapshots);
      updateBackupStatusLabel(snapshots);
      return true;
    } catch (error) {
      console.warn('تعذر تحديث النسخة اليومية التلقائية:', error);
      return false;
    }
  }

  function triggerEmergencyBackup(reason = 'system-event') {
    try {
      const data = readCurrentDataObject();
      if (!data) return;

      const emergencyPayload = {
        reason,
        savedAt: new Date().toISOString(),
        day: todayKey(),
        data
      };
      localStorage.setItem(EMERGENCY_BACKUP_KEY, JSON.stringify(emergencyPayload));
      touchDailyBackup(true);
    } catch (error) {
      console.warn('تعذر حفظ نسخة الطوارئ:', error);
    }
  }

  function getEmergencySnapshot() {
    try {
      const raw = localStorage.getItem(EMERGENCY_BACKUP_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return parsed && parsed.data ? parsed : null;
    } catch {
      return null;
    }
  }

  function restoreDataPayload(dataObj, confirmMessage) {
    if (!dataObj || typeof dataObj !== 'object') {
      throw new Error('بيانات النسخة الاحتياطية غير صالحة.');
    }
    const confirmed = confirm(
      confirmMessage || 'تحذير: استرجاع النسخة سيستبدل بيانات البرنامج الحالية.\n\nهل تريد الاستمرار؟'
    );
    if (!confirmed) return false;

    try {
      const current = readCurrentDataObject();
      if (current) {
        localStorage.setItem(EMERGENCY_BACKUP_KEY, JSON.stringify({
          reason: 'before-restore',
          savedAt: new Date().toISOString(),
          day: todayKey(),
          data: current
        }));
      }
    } catch {}

    localStorage.setItem(STORAGE_KEY, JSON.stringify(dataObj));
    touchDailyBackup(true);
    alert('تم استرجاع النسخة الاحتياطية بنجاح. سيتم تحديث البرنامج الآن.');
    window.location.reload();
    return true;
  }

  function updateBackupStatusLabel(snapshots = getDailySnapshots()) {
    const label = document.getElementById('auto-backup-status');
    if (!label) return;

    const latest = snapshots[0];
    if (!latest) {
      label.textContent = 'النسخ التلقائي مفعل (بانتظار أول عملية)';
      return;
    }
    label.textContent = `آخر نسخة تلقائية: ${latest.day} (${formatDisplayDateTime(latest.savedAt)})`;
  }

  function renderDailyBackupsList() {
    const listBox = document.getElementById('daily-backups-list');
    if (!listBox) return;

    const snapshots = getDailySnapshots();
    const emergency = getEmergencySnapshot();

    const itemsHtml = [];

    if (emergency && emergency.data) {
      const txCount = Array.isArray(emergency.data.transactions) ? emergency.data.transactions.length : 0;
      const mCount = Array.isArray(emergency.data.merchants) ? emergency.data.merchants.length : 0;
      itemsHtml.push(`
        <div class="backup-snapshot-item emergency-snapshot">
          <div class="backup-snapshot-info">
            <strong>⚡ نسخة طوارئ تلقائية (${emergency.day || todayKey()})</strong>
            <small class="muted">آخر حفظ: ${formatDisplayDateTime(emergency.savedAt)} • ${mCount} تاجر • ${txCount} معاملة</small>
          </div>
          <button type="button" class="restore-snapshot-btn" data-restore-source="emergency">استرجاع</button>
        </div>
      `);
    }

    if (snapshots.length) {
      snapshots.forEach(snap => {
        const txCount = Array.isArray(snap.data?.transactions) ? snap.data.transactions.length : 0;
        const mCount = Array.isArray(snap.data?.merchants) ? snap.data.merchants.length : 0;
        itemsHtml.push(`
          <div class="backup-snapshot-item">
            <div class="backup-snapshot-info">
              <strong>📅 نسخة يوم: ${snap.day}</strong>
              <small class="muted">آخر تحديث: ${formatDisplayDateTime(snap.savedAt)} • ${mCount} تاجر • ${txCount} معاملة</small>
            </div>
            <button type="button" class="restore-snapshot-btn" data-restore-day="${snap.day}">استرجاع</button>
          </div>
        `);
      });
    }

    if (!itemsHtml.length) {
      listBox.innerHTML = '<p class="hint">لا توجد نسخ تلقائية محفوظة بعد. سيتم إنشاؤها تلقائياً عند تسجيل أو تعديل البيانات.</p>';
    } else {
      listBox.innerHTML = itemsHtml.join('');
    }

    updateBackupStatusLabel(snapshots);
  }

  function bindCrashAndLifecycleGuards() {
    if (window.__daftarBackupGuardsBound) return;
    window.__daftarBackupGuardsBound = true;

    window.addEventListener('error', () => {
      triggerEmergencyBackup('runtime-error');
    });

    window.addEventListener('unhandledrejection', () => {
      triggerEmergencyBackup('promise-rejection');
    });

    window.addEventListener('beforeunload', () => {
      triggerEmergencyBackup('page-unload');
    });

    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') {
        triggerEmergencyBackup('visibility-hidden');
      }
    });
  }

  function initBackup() {
    const exportButton = document.getElementById('exportBackupBtn');
    const importButton = document.getElementById('importBackupBtn');
    const autoNowButton = document.getElementById('runAutoBackupNowBtn');
    const fileInput = document.getElementById('backupFileInput');
    const dailyListBox = document.getElementById('daily-backups-list');

    bindCrashAndLifecycleGuards();
    touchDailyBackup(false);
    renderDailyBackupsList();

    if (exportButton && exportButton.dataset.backupBound !== 'true') {
      exportButton.dataset.backupBound = 'true';
      exportButton.addEventListener('click', () => {
        try {
          const data = readCurrentDataObject();
          if (!data) {
            alert('لا توجد بيانات محفوظة لتصديرها.');
            return;
          }
          touchDailyBackup(true);
          const backup = {
            app: 'Daftar Desk',
            formatVersion: 2,
            exportedAt: new Date().toISOString(),
            data
          };
          const blob = new Blob([JSON.stringify(backup, null, 2)], {
            type: 'application/json;charset=utf-8'
          });
          const url = URL.createObjectURL(blob);
          const link = document.createElement('a');
          link.href = url;
          link.download = `Daftar-Desk-Backup-${todayKey()}.json`;
          document.body.appendChild(link);
          link.click();
          link.remove();
          setTimeout(() => URL.revokeObjectURL(url), 1500);
        } catch (error) {
          console.error('Backup export error:', error);
          alert('تعذر تصدير النسخة الاحتياطية.');
        }
      });
    }

    if (importButton && fileInput && importButton.dataset.backupBound !== 'true') {
      importButton.dataset.backupBound = 'true';
      importButton.addEventListener('click', () => {
        fileInput.value = '';
        fileInput.click();
      });

      fileInput.addEventListener('change', async () => {
        const file = fileInput.files && fileInput.files[0];
        if (!file) return;

        if (file.size > MAX_FILE_SIZE) {
          alert('حجم الملف أكبر من الحد المسموح (20 ميجابايت).');
          fileInput.value = '';
          return;
        }

        try {
          const textContent = await file.text();
          const backup = JSON.parse(textContent);

          if (!backup || !backup.data) {
            throw new Error('صيغة النسخة الاحتياطية غير صحيحة.');
          }

          restoreDataPayload(
            backup.data,
            'تحذير: استرجاع النسخة سيستبدل بيانات البرنامج الحالية.\n\nهل تريد الاستمرار؟'
          );
        } catch (error) {
          console.error('Backup import error:', error);
          alert('تعذر استرجاع النسخة الاحتياطية. تأكد من أن الملف صحيح.');
        } finally {
          fileInput.value = '';
        }
      });
    }

    if (autoNowButton && autoNowButton.dataset.backupBound !== 'true') {
      autoNowButton.dataset.backupBound = 'true';
      autoNowButton.addEventListener('click', () => {
        const ok = touchDailyBackup(true);
        triggerEmergencyBackup('manual-snapshot');
        renderDailyBackupsList();
        if (ok) {
          alert('تم تحديث النسخة الاحتياطية التلقائية اليومية بنجاح.');
        } else {
          alert('لا توجد بيانات حالية لحفظ نسخة احتياطية منها.');
        }
      });
    }

    if (dailyListBox && dailyListBox.dataset.restoreBound !== 'true') {
      dailyListBox.dataset.restoreBound = 'true';
      dailyListBox.addEventListener('click', event => {
        const btn = event.target instanceof Element ? event.target.closest('.restore-snapshot-btn') : null;
        if (!btn) return;

        const source = btn.dataset.restoreSource;
        const day = btn.dataset.restoreDay;

        if (source === 'emergency') {
          const em = getEmergencySnapshot();
          if (!em || !em.data) {
            alert('تعذر العثور على نسخة الطوارئ.');
            return;
          }
          restoreDataPayload(
            em.data,
            `هل تريد استرجاع نسخة الطوارئ المحفوظة بتاريخ (${formatDisplayDateTime(em.savedAt)}) واستبدال البيانات الحالية؟`
          );
          return;
        }

        if (day) {
          const snapshots = getDailySnapshots();
          const found = snapshots.find(item => item.day === day);
          if (!found || !found.data) {
            alert('تعذر العثور على النسخة اليومية المطلوبة.');
            return;
          }
          restoreDataPayload(
            found.data,
            `هل تريد استرجاع النسخة اليومية ليوم (${found.day}) واستبدال البيانات الحالية؟`
          );
        }
      });
    }
  }

  window.DaftarBackup = {
    touchDailyBackup,
    triggerEmergencyBackup,
    renderDailyBackupsList
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initBackup, { once: true });
  } else {
    initBackup();
  }
})();