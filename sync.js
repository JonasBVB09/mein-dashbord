// Verschlüsselter Abgleich. Alles wird auf dem Gerät mit AES-GCM verschlüsselt, bevor es Firebase erreicht.
//
//   Passwort + E-Mail --PBKDF2--> Hauptschlüssel --HKDF--> Anmeldekennwort (geht an Firebase)
//                                                --HKDF--> Hüllschlüssel   (verlässt das Gerät nie)
//   Der Hüllschlüssel öffnet zwei zufällige Datenschlüssel, die verschlüsselt bei Firebase liegen.
//   Passwort ändern: Die Datenschlüssel bleiben gleich und werden nur neu verhüllt. Die neue Hülle liegt zuerst als
//   meta/next neben der alten, dann wechselt das Anmeldekennwort, dann ersetzt next die alte Hülle. Bricht das
//   dazwischen ab, passt zum gültigen Passwort immer noch eine der beiden Hüllen.
//   Firebase sieht: E-Mail, Zeitpunkte, Anzahl und ungefähre Größe der Einträge. Keine Inhalte, keine Namen.
import { initializeApp } from './vendor/firebase-app.js';
import { getAuth, connectAuthEmulator, createUserWithEmailAndPassword, signInWithEmailAndPassword, signOut, onAuthStateChanged, reauthenticateWithCredential, EmailAuthProvider, updatePassword } from './vendor/firebase-auth.js';
import { initializeFirestore, connectFirestoreEmulator, persistentLocalCache, persistentMultipleTabManager, collection, doc, setDoc, deleteDoc, onSnapshot, getDocFromServer, serverTimestamp, writeBatch, terminate, clearIndexedDbPersistence } from './vendor/firebase-firestore.js';
import config from './config.js';

const enc = new TextEncoder(), dec = new TextDecoder(), C = crypto.subtle;
const b64 = u => { let s = ''; for (const x of new Uint8Array(u)) s += String.fromCharCode(x); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
const un64 = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));

export const ready = !!config.projectId;
let auth, fs;
if (ready) {
  const app = initializeApp(config);
  auth = getAuth(app);
  fs = initializeFirestore(app, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) });
  if (config.emulator) { connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true }); connectFirestoreEmulator(fs, '127.0.0.1', 8080); }
}

async function derive(email, password) {
  const salt = await C.digest('SHA-256', enc.encode('dashboard-v1|' + email));
  const base = await C.importKey('raw', enc.encode(password.normalize('NFKC')), 'PBKDF2', false, ['deriveBits']);
  const main = await C.importKey('raw', await C.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 600000 }, base, 256), 'HKDF', false, ['deriveBits', 'deriveKey']);
  const hk = info => ({ name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(32), info: enc.encode(info) });
  return { login: b64(await C.deriveBits(hk('login'), main, 256)), wrap: await C.deriveKey(hk('wrap'), main, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']) };
}
async function seal(key, bytes, aad) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  return { v: 1, iv: b64(iv), c: b64(await C.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(aad) }, key, bytes)) };
}
const unseal = (key, d, aad) => C.decrypt({ name: 'AES-GCM', iv: un64(d.iv), additionalData: enc.encode(aad) }, key, un64(d.c));
const importKeys = async raw => ({ data: await C.importKey('raw', raw.slice(0, 32), 'AES-GCM', false, ['encrypt', 'decrypt']), name: await C.importKey('raw', raw.slice(32, 64), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']) });

// Die Datenschlüssel bleiben auf dem Gerät als nicht auslesbare Schlüsselobjekte liegen
const idb = (mode, f) => new Promise((ok, no) => {
  const o = indexedDB.open('dashboard-schluessel', 1);
  o.onupgradeneeded = () => o.result.createObjectStore('k');
  o.onerror = () => no(o.error);
  o.onsuccess = () => { const t = o.result.transaction('k', mode), r = f(t.objectStore('k')); t.oncomplete = () => { o.result.close(); ok(r.result); }; t.onerror = () => { o.result.close(); no(t.error); }; };
});

function store(uid, keys) {
  const col = collection(fs, 'users', uid, 'd');
  const opaque = async id => b64(await C.sign('HMAC', keys.name, enc.encode(id)));
  let onFail = () => {};
  return {
    doc(path) {
      const id = path.split('/')[1];
      return {
        // Kehrt nach dem Verschlüsseln zurück. Offline merkt sich Firestore den Eintrag und sendet ihn später.
        async set(v) {
          const o = await opaque(id); let s = JSON.stringify({ id, v });
          s += ' '.repeat((256 - enc.encode(s).length % 256) % 256); // verbirgt die genaue Länge
          setDoc(doc(col, o), { ...await seal(keys.data, enc.encode(s), uid + '/' + o), at: serverTimestamp() }).catch(e => onFail(e));
        },
        async delete() { deleteDoc(doc(col, await opaque(id))).catch(e => onFail(e)); }
      };
    },
    collection: () => ({
      onSnapshot(cb, fail) {
        onFail = fail; const M = new Map(); let chain = Promise.resolve(), n = 0;
        return onSnapshot(col, { includeMetadataChanges: true }, s => {
          const ch = s.docChanges(), my = ++n, fromCache = s.metadata.fromCache, pending = s.metadata.hasPendingWrites;
          chain = chain.then(async () => {
            for (const c of ch) {
              const o = c.doc.id; if (c.type === 'removed') { M.delete(o); continue; }
              try { M.set(o, JSON.parse(dec.decode(await unseal(keys.data, c.doc.data(), uid + '/' + o)))); } catch { M.delete(o); console.warn('Ein Eintrag ließ sich nicht entschlüsseln'); }
            }
            if (my === n) cb({ metadata: { fromCache, pending }, docs: [...M.values()].map(x => ({ id: x.id, data: () => x.v })) });
          });
        }, fail);
      }
    })
  };
}

export async function resume() {
  if (!ready) return null;
  await auth.authStateReady(); const u = auth.currentUser; if (!u) return null;
  const k = await idb('readonly', s => s.get(u.uid)).catch(() => null);
  if (!k) { await signOut(auth); return null; }
  return store(u.uid, k);
}

const meta = (uid, name) => doc(fs, 'users', uid, 'meta', name);
const fail = code => Object.assign(new Error(code), { code });

// Öffnet die Datenschlüssel. Passt nur die neue Hülle (abgebrochene Passwortänderung), rückt sie nach.
async function openKey(wrap, uid, strict) {
  const aad = uid + '/key', cur = await getDocFromServer(meta(uid, 'key'));
  if (!cur.exists()) return null;
  try { return await unseal(wrap, cur.data(), aad); } catch { /* weiter mit meta/next */ }
  const next = await getDocFromServer(meta(uid, 'next')); if (!next.exists()) throw fail('app/key');
  const raw = await unseal(wrap, next.data(), aad).catch(() => { throw fail('app/key'); });
  await promote(uid, next.data()).catch(e => { if (strict) throw e; });
  return raw;
}
const promote = (uid, sealed) => writeBatch(fs).set(meta(uid, 'key'), sealed).delete(meta(uid, 'next')).commit();

export const account = () => auth?.currentUser?.email || '';
export async function changePassword(oldPw, newPw) {
  const user = auth.currentUser; if (!user) throw fail('app/signed-out');
  const email = user.email.toLowerCase(), [a, b] = await Promise.all([derive(email, oldPw), derive(email, newPw)]);
  await reauthenticateWithCredential(user, EmailAuthProvider.credential(email, a.login));
  const raw = await openKey(a.wrap, user.uid, true); if (!raw) throw fail('app/key');
  const sealed = await seal(b.wrap, raw, user.uid + '/key');
  await setDoc(meta(user.uid, 'next'), sealed);
  await updatePassword(user, b.login).catch(e => { throw e?.code === 'auth/network-request-failed' ? fail('app/unclear') : e; });
  await promote(user.uid, sealed).catch(() => {}); // holt sonst die nächste Anmeldung nach
}

// Meldet, wenn die Anmeldung auf diesem Gerät endet, etwa nach einer Passwortänderung auf einem anderen
let leaving = false;
export const onSignedOut = cb => onAuthStateChanged(auth, u => { if (!u && !leaving) cb(); });

export async function login(email, password, create) {
  email = email.trim().toLowerCase();
  const d = await derive(email, password);
  const { user } = await (create ? createUserWithEmailAndPassword : signInWithEmailAndPassword)(auth, email, d.login);
  let raw = await openKey(d.wrap, user.uid);
  if (!raw) { // erstes Gerät: Datenschlüssel erzeugen und nur verhüllt ablegen
    await setDoc(meta(user.uid, 'key'), await seal(d.wrap, crypto.getRandomValues(new Uint8Array(64)), user.uid + '/key'));
    raw = await openKey(d.wrap, user.uid);
  }
  const keys = await importKeys(raw);
  await idb('readwrite', s => s.put(keys, user.uid));
  return store(user.uid, keys);
}

export async function logout() {
  leaving = true;
  await idb('readwrite', s => s.clear()); await signOut(auth); await terminate(fs); await clearIndexedDbPersistence(fs).catch(() => {}); location.reload();
}
export const problem = e => ({ 'app/key': 'Deine Daten lassen sich mit diesem Passwort nicht öffnen.', 'app/signed-out': 'Du bist nicht mehr angemeldet. Lade die Seite neu.', 'app/unclear': 'Die Verbindung ist abgebrochen. Es gilt entweder noch das alte oder schon das neue Passwort. Deine Daten sind mit beiden lesbar.', 'permission-denied': 'Der Speicher hat das abgelehnt. Vermutlich fehlen dort noch die neuen Regeln.', 'unavailable': 'Keine Verbindung zum Internet.', 'auth/weak-password': 'Dieses Passwort ist zu schwach.', 'auth/invalid-credential': 'E-Mail oder Passwort stimmt nicht.', 'auth/wrong-password': 'E-Mail oder Passwort stimmt nicht.', 'auth/user-not-found': 'E-Mail oder Passwort stimmt nicht.', 'auth/invalid-email': 'Diese E-Mail-Adresse ist nicht gültig.', 'auth/email-already-in-use': 'Dieses Konto gibt es schon. Melde dich einfach an.', 'auth/admin-restricted-operation': 'Neue Konten sind abgeschaltet. Melde dich mit deinem bestehenden Konto an.', 'auth/too-many-requests': 'Zu viele Versuche. Warte ein paar Minuten.', 'auth/network-request-failed': 'Keine Verbindung zum Internet.' }[e?.code] || 'Das hat nicht geklappt. Versuch es noch einmal.');
