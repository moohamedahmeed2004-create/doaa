import { initializeApp } from 'https://www.gstatic.com/firebasejs/11.0.0/firebase-app.js';
import {
  getFirestore,
  doc,
  getDoc,
  setDoc
} from 'https://www.gstatic.com/firebasejs/11.0.0/firebase-firestore.js';

const STORAGE_KEY = 'daftarDeskData';

const firebaseConfig = {
  apiKey: 'AIzaSyBEioG6Flyhi672FmY1S-5xlSQgzSFyrE0',
  authDomain: 'daftar-deskm.firebaseapp.com',
  projectId: 'daftar-deskm',
  storageBucket: 'daftar-deskm.firebasestorage.app',
  messagingSenderId: '1091588555632',
  appId: '1:1091588555632:web:23291a105e0ecdb55445b5'
};

const app = initializeApp(firebaseConfig);
const db = getFirestore(app);
const stateDocRef = doc(db, 'daftarDesk', 'mainState');

let isSyncing = false;

export async function pushLocalToFirebase() {
  if (isSyncing) return;
  const raw = localStorage.getItem(STORAGE_KEY);
  if (!raw) return;

  try {
    isSyncing = true;
    const payload = JSON.parse(raw);
    await setDoc(
      stateDocRef,
      {
        payload,
        updatedAt: new Date().toISOString()
      },
      { merge: true }
    );
  } catch (err) {
    console.error('Firebase push error:', err);
  } finally {
    isSyncing = false;
  }
}

export async function pullFirebaseToLocal() {
  try {
    const snap = await getDoc(stateDocRef);
    if (!snap.exists()) return false;

    const remotePayload = snap.data()?.payload;
    if (!remotePayload || typeof remotePayload !== 'object') return false;

    localStorage.setItem(STORAGE_KEY, JSON.stringify(remotePayload));
    if (typeof window.renderAll === 'function') {
      window.renderAll();
    }
    return true;
  } catch (err) {
    console.error('Firebase pull error:', err);
    return false;
  }
}

// مزامنة تلقائية عند التحميل وعند أي حفظ في localStorage
window.addEventListener('DOMContentLoaded', () => {
  pullFirebaseToLocal();
});

const originalSetItem = localStorage.setItem.bind(localStorage);
localStorage.setItem = function (key, value) {
  originalSetItem(key, value);
  if (key === STORAGE_KEY) {
    pushLocalToFirebase();
  }
};