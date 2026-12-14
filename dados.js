// Camada de dados: Firebase (uso real) ou modo demonstração (dados só neste aparelho).
// O resto do app só conversa com o objeto devolvido por criarBackend().

const V = "13.5.0";

export async function criarBackend(config) {
  const configurado = config && config.apiKey && !String(config.apiKey).includes("COLE_AQUI");
  return configurado ? firebaseBackend(config) : demoBackend();
}

/* ======================= Firebase ======================= */
async function firebaseBackend(config) {
  const base = `https://www.gstatic.com/firebasejs/${V}/`;
  const { initializeApp } = await import(base + "firebase-app.js");
  const A = await import(base + "firebase-auth.js");
  const F = await import(base + "firebase-firestore.js");

  const app = initializeApp(config);
  const auth = A.getAuth(app);
  let db;
  try {
    db = F.initializeFirestore(app, { localCache: F.persistentLocalCache({ tabManager: F.persistentMultipleTabManager() }) });
  } catch {
    db = F.getFirestore(app);
  }
  if (config._emulador) { // usado só em testes
    A.connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true });
    F.connectFirestoreEmulator(db, "127.0.0.1", 8080);
  }

  const meta = s => ({ pending: s.metadata.hasPendingWrites, fromCache: s.metadata.fromCache });
  const docs = s => s.docs.map(d => ({ id: d.id, ...d.data() }));
  const opts = { includeMetadataChanges: true };
  const u = x => x && { uid: x.uid, email: (x.email || "").toLowerCase(), emailVerified: x.emailVerified };

  return {
    modo: "firebase",
    onUser: cb => A.onAuthStateChanged(auth, x => cb(u(x))),
    entrar: (e, s) => A.signInWithEmailAndPassword(auth, e, s),
    // Entrar com Google: janela (popup); se o aparelho bloquear a janela, vai pela página do Google e volta.
    entrarGoogle: async () => {
      const prov = new A.GoogleAuthProvider();
      prov.setCustomParameters({ prompt: "select_account" });
      try { await A.signInWithPopup(auth, prov); }
      catch (e) {
        const c = (e && e.code) || "";
        if (c.includes("popup-blocked") || c.includes("operation-not-supported") || c.includes("web-storage-unsupported")) return A.signInWithRedirect(auth, prov);
        throw e;
      }
    },
    resultadoRedirect: () => A.getRedirectResult(auth),
    criarConta: async (e, s) => { const c = await A.createUserWithEmailAndPassword(auth, e, s); await A.sendEmailVerification(c.user); },
    reenviar: () => A.sendEmailVerification(auth.currentUser),
    resetSenha: e => A.sendPasswordResetEmail(auth, e),
    sair: () => A.signOut(auth),
    recarregar: async () => { await auth.currentUser.reload(); await auth.currentUser.getIdToken(true); return u(auth.currentUser); },
    agora: () => F.serverTimestamp(),

    watchRange: (col, campo, de, ate, cb, err) =>
      F.onSnapshot(F.query(F.collection(db, col), F.where(campo, ">=", de), F.where(campo, "<", ate)), opts, s => cb(docs(s), meta(s)), err),
    watchCol: (col, cb, err) => F.onSnapshot(F.collection(db, col), opts, s => cb(docs(s), meta(s)), err),
    watchDoc: (col, id, cb, err) => F.onSnapshot(F.doc(db, col, id), opts, s => cb(s.exists() ? s.data() : null, meta(s)), err),
    watchRecentes: (col, campo, n, cb, err) =>
      F.onSnapshot(F.query(F.collection(db, col), F.orderBy(campo, "desc"), F.limit(n)), opts, s => cb(docs(s), meta(s)), err),

    // Backup: lê coleções inteiras e regrava documentos (em lotes de 400).
    lerTudo: async col => (await F.getDocs(F.collection(db, col))).docs.map(d => ({ id: d.id, ...d.data() })),
    paraJSON: v => JSON.parse(JSON.stringify(v, function (k, x) { const o = this[k]; return o instanceof F.Timestamp ? { __ts: o.toMillis() } : x; })),
    deJSON: v => JSON.parse(JSON.stringify(v), (k, x) => (x && typeof x === "object" && typeof x.__ts === "number" && Object.keys(x).length === 1 ? F.Timestamp.fromMillis(x.__ts) : x)),
    gravarLote: async docs => {
      for (let i = 0; i < docs.length; i += 400) {
        const b = F.writeBatch(db);
        docs.slice(i, i + 400).forEach(([c, id, data]) => b.set(F.doc(db, c, id), data));
        await b.commit();
      }
    },
    novoId: col => F.doc(F.collection(db, col)).id,
    add: (col, data) => F.addDoc(F.collection(db, col), data),
    set: (col, id, data) => F.setDoc(F.doc(db, col, id), data),
    update: (col, id, data) => F.updateDoc(F.doc(db, col, id), data),
    del: (col, id) => F.deleteDoc(F.doc(db, col, id)),
  };
}

/* ================== Modo demonstração ================== */
function demoBackend() {
  const KEY = "caixa-demo-v2";
  let store = {};
  let mem = false;
  try { store = JSON.parse(localStorage.getItem(KEY) || "{}"); } catch { mem = true; }
  const salvar = () => { if (!mem) try { localStorage.setItem(KEY, JSON.stringify(store)); } catch { mem = true; } };
  const subs = new Set();
  const meta = { pending: false, fromCache: false };
  const col = c => (store[c] ||= {});
  const lista = c => Object.entries(col(c)).map(([id, d]) => ({ id, ...structuredClone(d) }));
  const avisar = () => { salvar(); subs.forEach(s => s()); };
  const sub = fn => { subs.add(fn); queueMicrotask(fn); return () => subs.delete(fn); };
  const id = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

  let papel = "dono";
  try { papel = sessionStorage.getItem("caixa-demo-papel") || "dono"; } catch {}
  let userCb = null;
  const usuario = () => papel === "dono"
    ? { uid: "demo-dono", email: "dono@demonstracao", emailVerified: true, demoDono: true }
    : { uid: "demo-func", email: "funcionario@demonstracao", emailVerified: true };

  return {
    modo: "demo",
    papel: () => papel,
    trocarPapel: p => { papel = p; try { sessionStorage.setItem("caixa-demo-papel", p); } catch {} userCb?.(usuario()); },
    apagarTudo: () => { store = {}; avisar(); },
    onUser: cb => { userCb = cb; queueMicrotask(() => cb(usuario())); return () => (userCb = null); },
    entrar: async () => {}, entrarGoogle: async () => {}, resultadoRedirect: async () => null, criarConta: async () => {}, reenviar: async () => {}, resetSenha: async () => {},
    sair: async () => {}, recarregar: async () => usuario(),
    agora: () => ({ seconds: Math.floor(Date.now() / 1000) }),

    watchRange: (c, campo, de, ate, cb) => sub(() => cb(lista(c).filter(d => d[campo] >= de && d[campo] < ate), meta)),
    watchCol: (c, cb) => sub(() => cb(lista(c), meta)),
    watchDoc: (c, i, cb) => sub(() => cb(col(c)[i] ? structuredClone(col(c)[i]) : null, meta)),
    watchRecentes: (c, campo, n, cb) => sub(() => cb(lista(c).sort((a, b) => String(b[campo]).localeCompare(String(a[campo]))).slice(0, n), meta)),

    lerTudo: async c => lista(c),
    paraJSON: v => structuredClone(v),
    deJSON: v => structuredClone(v),
    gravarLote: async docs => { docs.forEach(([c, i, data]) => (col(c)[i] = structuredClone(data))); avisar(); },
    novoId: () => id(),
    add: async (c, data) => { col(c)[id()] = structuredClone(data); avisar(); },
    set: async (c, i, data) => { col(c)[i] = structuredClone(data); avisar(); },
    update: async (c, i, data) => { if (!col(c)[i]) throw new Error("não existe"); Object.assign(col(c)[i], structuredClone(data)); avisar(); },
    del: async (c, i) => { delete col(c)[i]; avisar(); },
  };
}
