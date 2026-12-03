// Historial en la nube (Firebase: Authentication con Google + Firestore).
// El SDK se carga solo si la configuración trae `firebase` (Administración → Nube o config.json).
//
// Colecciones:
//   members/{email}              { role: 'admin' | 'seller', name }  — quién puede entrar
//   quotes/{número}              lo que ve todo el equipo (cliente, piezas, precios, estado, PO)
//   quotes/{número}/private/costs  costos y ganancia — solo admin
// Las reglas de seguridad están en firestore.rules.

const SDK = 'https://www.gstatic.com/firebasejs/10.12.2';
let fb = null;      // módulos del SDK
let app = null, auth = null, db = null;
let member = null;  // { email, name, role } o null
let ready = null;   // promesa de initCloud, para que el botón no se adelante a la carga del SDK

export const isReady = () => !!db;
export const currentMember = () => member;
export const isAdmin = () => member?.role === 'admin';

export function initCloud(config, onChange) {
  ready = start(config, onChange);
  return ready;
}

async function start(config, onChange) {
  if (!config?.apiKey || !config?.projectId) return false;
  if (!fb) {
    const [a, au, fs] = await Promise.all([
      import(`${SDK}/firebase-app.js`), import(`${SDK}/firebase-auth.js`), import(`${SDK}/firebase-firestore.js`),
    ]);
    fb = { ...a, ...au, ...fs };
  }
  app = fb.initializeApp(config);
  auth = fb.getAuth(app);
  db = fb.getFirestore(app);
  fb.onAuthStateChanged(auth, async (u) => {
    member = null;
    let error = null;
    if (u) {
      try {
        const snap = await fb.getDoc(fb.doc(db, 'members', u.email.toLowerCase()));
        if (snap.exists()) member = { email: u.email.toLowerCase(), name: snap.data().name || u.displayName || u.email, role: snap.data().role || 'seller' };
        else error = 'notMember';
      } catch (e) {
        // Con las reglas publicadas, alguien que no está en members recibe permission-denied.
        // Cualquier otro código (base de datos inexistente, sin conexión…) es un problema de la nube.
        console.warn(e);
        error = e?.code === 'permission-denied' ? 'notMember' : e;
      }
    }
    onChange({ user: u ? { email: u.email, name: u.displayName } : null, member, error });
  });
  return true;
}

export async function signIn() {
  if (ready) await ready;
  if (!auth) throw Object.assign(new Error('Firebase no está configurado'), { code: 'not-configured' });
  const provider = new fb.GoogleAuthProvider();
  try {
    await fb.signInWithPopup(auth, provider);
  } catch (e) {
    // El usuario cerró la ventana: no es un error.
    if (['auth/popup-closed-by-user', 'auth/cancelled-popup-request'].includes(e?.code)) return;
    // El navegador bloqueó la ventana emergente: se entra redirigiendo la página.
    if (['auth/popup-blocked', 'auth/operation-not-supported-in-this-environment'].includes(e?.code)) {
      await fb.signInWithRedirect(auth, provider);
      return;
    }
    throw e;
  }
}
export async function signOutCloud() { await fb.signOut(auth); }

/**
 * Guarda una cotización. Si el número ya existe (otro equipo lo usó el mismo día), pide uno
 * nuevo con `nextNumber()` y vuelve a intentar.
 * @returns el número con el que quedó guardada
 */
export async function saveQuote(build, nextNumber) {
  if (!member) throw new Error('Inicia sesión para guardar');
  let number = build.number;
  for (let i = 0; i < 6; i++) {
    const ref = fb.doc(db, 'quotes', number);
    const { pub, priv } = build.make(number);
    const ok = await fb.runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      if (snap.exists()) return false;
      tx.set(ref, { ...pub, createdAt: fb.serverTimestamp() });
      tx.set(fb.doc(db, 'quotes', number, 'private', 'costs'), priv);
      return true;
    });
    if (ok) return number;
    number = nextNumber();
  }
  throw new Error('No se pudo reservar un número de cotización');
}

export async function listQuotes(month) {
  const snap = await fb.getDocs(fb.query(fb.collection(db, 'quotes'), fb.where('month', '==', month)));
  const rows = snap.docs.map((d) => d.data());
  rows.sort((a, b) => (b.number > a.number ? 1 : -1));
  return { rows, privs: await privsFor(rows) };
}

// Todas las cotizaciones marcadas como PO (de cualquier mes), para el panel de Pedidos.
// El reparto necesita el historial completo: lo recuperado de cada inversión se acumula.
export async function listPOs() {
  const snap = await fb.getDocs(fb.query(fb.collection(db, 'quotes'), fb.where('status', '==', 'po')));
  const rows = snap.docs.map((d) => d.data());
  return { rows, privs: await privsFor(rows) };
}

// Integrantes del reparto: las personas con role "admin" en members (los vendedores no entran).
// El id es un resumen del correo, para que config.json (público) no lleve correos.
export async function listAdmins() {
  const snap = await fb.getDocs(fb.query(fb.collection(db, 'members'), fb.where('role', '==', 'admin')));
  return Promise.all(snap.docs.map(async (d) => ({ id: await partnerId(d.id), name: d.data().name || d.id.split('@')[0] })));
}

export async function partnerId(email) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(email).toLowerCase()));
  return 'm' + [...new Uint8Array(buf)].slice(0, 6).map((b) => b.toString(16).padStart(2, '0')).join('');
}

// Todas las cotizaciones, para el dashboard de ingresos. Los costos (solo admin) se leen
// únicamente de las PO, que son las que cuentan para la ganancia.
export async function listAllQuotes() {
  const snap = await fb.getDocs(fb.collection(db, 'quotes'));
  const rows = snap.docs.map((d) => d.data());
  return { rows, privs: await privsFor(rows.filter((r) => r.status === 'po')) };
}

// Costos guardados de cada registro (solo admin; las reglas no dejan leerlos a los vendedores).
async function privsFor(rows) {
  let privs = null;
  if (isAdmin()) {
    privs = {};
    await Promise.all(rows.map(async (r) => {
      const p = await fb.getDoc(fb.doc(db, 'quotes', r.number, 'private', 'costs'));
      if (p.exists()) privs[r.number] = p.data();
    }));
  }
  return privs;
}

// Borra una cotización y sus costos (solo admin; las reglas lo exigen).
export async function deleteQuote(number) {
  const batch = fb.writeBatch(db);
  batch.delete(fb.doc(db, 'quotes', number, 'private', 'costs'));
  batch.delete(fb.doc(db, 'quotes', number));
  await batch.commit();
}

// Cambia el estado de una cotización: 'po' (con precio final y fecha), 'lost' o 'quoted'.
export async function setStatus(number, status, { finalPrice = null, poDate = null, notes } = {}) {
  const patch = {
    status,
    finalPrice: status === 'po' ? finalPrice : null,
    poDate: status === 'po' ? poDate : null,
    updatedAt: fb.serverTimestamp(),
    updatedBy: member.email,
  };
  if (notes != null) patch.notes = notes;
  await fb.updateDoc(fb.doc(db, 'quotes', number), patch);
}

/**
 * Código corto de un error de Firebase (auth/unauthorized-domain, permission-denied…) para
 * mostrarlo en pantalla. Firestore pone "Database '(default)' not found" en el mensaje.
 */
export function errorCode(e) {
  if (!e) return 'unknown';
  if (/database.*(not found|does not exist)/i.test(e.message || '')) return 'no-database';
  if (e.code) return String(e.code);
  if (/import|module|fetch/i.test(e.message || '')) return 'sdk-load';
  return e.name || 'unknown';
}
