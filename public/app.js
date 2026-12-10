/* ============================================================================
   SB Turismo — Painel de administração (site SEPARADO do site do cliente)
   ----------------------------------------------------------------------------
   Site só de administração: abre na tela de login, sem nenhuma parte do
   site do cliente. O cliente nunca vê este site: não há link para cá no
   site de viagens, e este painel não mostra viagens para reservar.

   MODO LOCAL (padrão): os dados ficam no navegador (localStorage), na
   MESMA chave do site do cliente (sbviagens_db_v1). Na mesma origem
   (mesmo site) os dois apps enxergam o mesmo banco. Mas ATENÇÃO: como
   este painel é um site SEPARADO (outra origem no GitHub Pages), o
   localStorage NÃO é compartilhado entre os dois sites — cada um vê
   só o seu próprio banco. Para os cadastros do cliente chegarem aqui
   de verdade, configure o MODO FIREBASE (ver README.md).
   MODO FIREBASE: preencha `public/firebase-config.js` com a configuração
   do app Web (console do Firebase → Configurações do projeto → Seus
   apps). Aí cada ação abaixo fala DIRETO com o Firebase pelo SDK Web
   (Auth + Firestore + Storage) — SEM Cloud Functions e sem plano Blaze.
   Coleções: "trips", "bookings" e "travelers", os mesmos nomes e o
   MESMO formato de documento do site do cliente. O acesso de
   administração é SÓ o e-mail sbturismo.bus@gmail.com (conta criada no
   Firebase Authentication); qualquer outro usuário logado é recusado.
   Nenhuma senha está no código. No modo Firebase NÃO há viagens de
   teste semeadas aqui: se "trips" estiver vazia o painel mostra
   "nenhuma viagem" — é o site do cliente que semeia as 3 viagens de
   teste quando a coleção está vazia.
   Não há login de teste: o login de teste foi removido do código.
   No modo local, crie o acesso da dona no primeiro acesso; no modo
   Firebase o acesso é a conta da dona no Authentication.
   ============================================================================ */
"use strict";

/* ------------------------------ utilidades ------------------------------ */
const $ = (sel) => document.querySelector(sel);
const app = $("#app");
const nav = $("#topNav");

const DB_KEY = "sbviagens_db_v1";
const SESSION_KEY = "sbviagens_session_v1";
const ORIGIN = "Santa Cecília";
const ORIGIN_STATE = "SC";
/* Site do cliente (só para o botão "Ver site do cliente" no fim do painel). */
const CLIENT_SITE_URL = "https://domatech-dev.github.io/Sbviagens/";

function uid() {
  return "id_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
}
function token() {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}
function money(cents) {
  return (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}
function fmtDate(iso) {
  if (!iso) return "—";
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y}`;
}
function fmtDuration(min) {
  const n = Number(min) || 0;
  const h = Math.floor(n / 60), m = n % 60;
  return m ? `${h}h${String(m).padStart(2, "0")}` : `${h}h`;
}
function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
function digits(s) { return String(s || "").replace(/\D/g, ""); }
function isEmail(s) { return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(s || "").trim()); }
function waLink(phone) {
  let d = digits(phone);
  if (d.length >= 10 && d.length <= 11 && !d.startsWith("55")) d = "55" + d;
  return "https://wa.me/" + d;
}
const WPP_ICON = `<svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor" aria-hidden="true"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z"/></svg>`;
async function sha256(text) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
}
function bookingCode() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let out = "";
  for (let i = 0; i < 8; i++) out += chars[Math.floor(Math.random() * chars.length)];
  return out;
}
function tripIdFor(t) {
  const slug = (s) => String(s).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return `${slug(t.origin)}-${slug(t.destination)}|${t.date}|${t.departTime}`;
}

/* ------------------------------ banco local ------------------------------
   Mesmo esquema do site do cliente (mesma chave sbviagens_db_v1): viagens,
   contas de viajante, reservas e o acesso do painel. No modo local, na
   primeira abertura, são semeadas as mesmas 3 viagens de teste do site do
   cliente, só para testar o painel sem o Firebase. */
function emptyDb() {
  return { trips: [], accounts: [], bookings: [], admin: null, seededTestTrips: false };
}
const TEST_TRIPS = [
  {
    destination: "Beto Carrero", destinationState: "SC", date: "2026-12-19", departTime: "06:00",
    durationMinutes: 180, priceCents: 12990, busClass: "Executivo", totalSeats: 46, minPeople: 20,
    description: "Saída de Santa Cecília (SC) com destino ao Beto Carrero, em Penha (SC). Dia de parque com ônibus executivo, embarque no ponto combinado e paradas programadas no caminho. A viagem só acontece quando o grupo fecha o número mínimo de pessoas.",
    amenities: ["Ar-condicionado", "Poltronas reclináveis", "Wi-Fi", "Banheiro a bordo"],
    photos: ["images/beto-carrero.jpg"],
  },
  {
    destination: "Gramado", destinationState: "RS", date: "2026-12-20", departTime: "07:00",
    durationMinutes: 360, priceCents: 18990, busClass: "Executivo", totalSeats: 46, minPeople: 20,
    description: "Saída de Santa Cecília (SC) com destino a Gramado (RS). Viagem de ônibus executivo, com paradas programadas, para curtir a cidade, a gastronomia e os pontos turísticos. A viagem só acontece quando o grupo fecha o número mínimo de pessoas.",
    amenities: ["Ar-condicionado", "Poltronas reclináveis", "Wi-Fi", "Banheiro a bordo"],
    photos: ["images/gramado.jpg"],
  },
  {
    destination: "Rio de Janeiro", destinationState: "RJ", date: "2026-12-18", departTime: "00:58",
    durationMinutes: 840, priceCents: 27000, busClass: "Executivo", totalSeats: 46, minPeople: 20,
    description: "Saída de Santa Cecília (SC) com destino ao Rio de Janeiro. Viagem de ônibus executivo, com paradas programadas no caminho. O embarque é no ponto combinado e o grupo só viaja quando fecha o número mínimo de pessoas.",
    amenities: ["Ar-condicionado", "Poltronas reclináveis", "Wi-Fi", "Banheiro a bordo"],
    photos: ["images/rio-de-janeiro.jpg"],
  },
];
function seedTestTrips(db) {
  if (db.trips.length) return;
  const now = new Date().toISOString();
  db.trips = TEST_TRIPS.map((t) => {
    const trip = validateTripInput({ origin: ORIGIN, originState: ORIGIN_STATE, ...t }, true);
    trip.id = tripIdFor(trip);
    trip.cancelled = false;
    trip.createdAt = now;
    return trip;
  });
  db.seededTestTrips = true;
}
function needsSeed(db) {
  if (db.trips.length) return false;
  if (!db.seededTestTrips) return true;
  return !db.admin && !db.accounts.length && !db.bookings.length;
}
function loadDb() {
  try {
    const raw = localStorage.getItem(DB_KEY);
    if (!raw) {
      const db = emptyDb();
      seedTestTrips(db);
      saveDb(db);
      return db;
    }
    const db = JSON.parse(raw);
    const out = { trips: db.trips || [], accounts: db.accounts || [], bookings: db.bookings || [], admin: db.admin || null, seededTestTrips: !!db.seededTestTrips };
    if (out.trips.length && !out.seededTestTrips) out.seededTestTrips = true;
    if (needsSeed(out)) seedTestTrips(out);
    saveDb(out);
    return out;
  } catch {
    const db = emptyDb();
    seedTestTrips(db);
    try { saveDb(db); } catch {}
    return db;
  }
}
function saveDb(db) { localStorage.setItem(DB_KEY, JSON.stringify(db)); }
function getSession() {
  try { return JSON.parse(localStorage.getItem(SESSION_KEY) || "{}"); } catch { return {}; }
}
function setSession(s) { localStorage.setItem(SESSION_KEY, JSON.stringify(s)); }

function tripStats(db, trip) {
  const confirmed = db.bookings.filter((b) => b.tripId === trip.id && !b.cancelled);
  const confirmedPeople = confirmed.length;
  const peopleNeeded = Math.max(0, trip.minPeople - confirmedPeople);
  const seatsLeft = Math.max(0, trip.totalSeats - confirmed.length);
  const groupStatus = confirmedPeople >= trip.minPeople ? "confirmada" : "formando";
  const progress = trip.minPeople > 0 ? Math.min(100, Math.round((confirmedPeople / trip.minPeople) * 100)) : 100;
  return { confirmedPeople, peopleNeeded, seatsLeft, groupStatus, progress };
}
function tripWithStats(db, trip) {
  return { ...trip, ...tripStats(db, trip) };
}
function tripPhotos(t) {
  const list = Array.isArray(t.photos) ? t.photos.filter((p) => typeof p === "string" && p.trim()) : [];
  if (list.length) return list;
  return t.imageUrl ? [t.imageUrl] : [];
}
function publicTrip(db, trip) {
  const t = tripWithStats(db, trip);
  const photos = tripPhotos(t);
  return { ...t, photos, imageUrl: photos[0] || null };
}
function publicAccount(a) {
  return { id: a.id, name: a.name, email: a.email, cpf: a.cpf, phone: a.phone, birthDate: a.birthDate };
}
function publicBooking(db, b) {
  const trip = db.trips.find((t) => t.id === b.tripId);
  return {
    id: b.id, code: b.code, tripId: b.tripId, seat: b.seat,
    paymentMethod: b.paymentMethod, paymentStatus: b.paymentStatus,
    traveler: { ...b.traveler }, amountCents: b.amountCents,
    cancelled: b.cancelled, createdAt: b.createdAt,
    trip: trip ? { destination: trip.destination, destinationState: trip.destinationState, date: trip.date, departTime: trip.departTime, ...tripStats(db, trip) } : null,
  };
}

/* ------------------------------ MODO FIREBASE (sem Functions) --------------
   Sem Cloud Functions (plano Spark): o painel fala DIRETO com o Firebase
   pelo SDK Web (Auth + Firestore + Storage), o mesmo banco do site do
   cliente. Ativo quando `public/firebase-config.js` tem apiKey.
   Coleções: "trips", "bookings" e "travelers" — os mesmos nomes do site
   do cliente, com o MESMO formato de documento do modo local.
   Acesso de administração: SÓ o e-mail sbturismo.bus@gmail.com (conta
   criada no Firebase Authentication). Qualquer outro usuário logado é
   recusado. Nenhuma senha está no código.
   No modo Firebase NÃO há viagens de teste semeadas aqui: se "trips"
   estiver vazia o painel mostra "nenhuma viagem" — é o site do cliente
   que semeia as 3 viagens de teste quando a coleção está vazia. */
const FB = !!(window.SB_FIREBASE && window.SB_FIREBASE.apiKey);
const ADMIN_EMAIL = "sbturismo.bus@gmail.com";
let fbAuth = null, fbDb = null, fbStorage = null;
if (FB) {
  if (typeof firebase === "undefined") {
    console.error("SB Turismo: SDK do Firebase não carregou (verifique a conexão). O painel fica sem acesso ao Firebase.");
  } else {
    try {
      if (!firebase.apps.length) firebase.initializeApp(window.SB_FIREBASE);
      fbAuth = firebase.auth();
      fbDb = firebase.firestore();
      fbStorage = firebase.storage();
    } catch (err) {
      console.error("SB Turismo: não consegui iniciar o Firebase.", err);
    }
  }
}
function fbReady() {
  if (!fbAuth || !fbDb) throw new Error("O Firebase não carregou neste navegador. Verifique a conexão com a internet e recarregue a página.");
}
function fbAdminOrThrow() {
  fbReady();
  const u = fbAuth.currentUser;
  if (!u || String(u.email || "").toLowerCase() !== ADMIN_EMAIL) throw new Error("Acesso de administração necessário. Entre com o e-mail da dona.");
  return u;
}
function fbTripFromDoc(doc) {
  const d = doc.data() || {};
  const t = { ...d, id: doc.id };
  if (!t.priceCents && typeof t.price === "number") t.priceCents = Math.round(t.price * 100);
  if (typeof t.priceCents === "number") t.price = t.priceCents / 100;
  if (!Array.isArray(t.photos)) t.photos = t.imageUrl ? [t.imageUrl] : [];
  if (!t.imageUrl && t.photos.length) t.imageUrl = t.photos[0];
  return t;
}
function fbBookingFromDoc(doc) {
  const d = doc.data() || {};
  return { ...d, id: doc.id, traveler: { ...(d.traveler || {}) } };
}
function fbTravelerFromDoc(doc) {
  const d = doc.data() || {};
  return { id: doc.id, ...d };
}
async function fbLoadAll() {
  const [tripsSnap, bookingsSnap, travelersSnap] = await Promise.all([
    fbDb.collection("trips").get(),
    fbDb.collection("bookings").get(),
    fbDb.collection("travelers").get(),
  ]);
  const trips = tripsSnap.docs.map(fbTripFromDoc);
  const bookings = bookingsSnap.docs.map(fbBookingFromDoc);
  const travelers = travelersSnap.docs.map(fbTravelerFromDoc);
  return { trips, bookings, travelers, db: { trips, bookings, accounts: travelers } };
}
/* Fotos da viagem no modo Firebase: cada foto em data URL (a saída de
   processPhoto) é enviada ao Firebase Storage e vira URL de download no
   documento da viagem. Links http(s) e caminhos já guardados são mantidos
   como estão. Se o envio falhar (ex.: regras do Storage ainda não
   publicadas), a foto só fica guardada como data URL no documento quando
   for pequena (até ~300 KB); foto grande demais é descartada e o aviso
   volta para a tela (ver README.md). */
async function uploadTripPhotos(photos, tripId) {
  const out = [], warnings = [];
  let keptDataUrlChars = 0;
  for (let i = 0; i < photos.length; i++) {
    const p = photos[i];
    if (typeof p !== "string" || !p.startsWith("data:")) { out.push(p); continue; }
    try {
      fbReady();
      const blob = await fetch(p).then((r) => r.blob());
      const ref = fbStorage.ref("trip-photos/" + tripId + "/" + Date.now() + "-" + i + ".jpg");
      await ref.put(blob, { contentType: "image/jpeg" });
      out.push(await ref.getDownloadURL());
    } catch (err) {
      const msg = err && err.message ? err.message : String(err);
      if (p.length <= 400000 && keptDataUrlChars + p.length <= 600000) {
        keptDataUrlChars += p.length;
        out.push(p);
        warnings.push("A foto " + (i + 1) + " ficou guardada na viagem (não foi enviada ao Storage: " + msg + ").");
      } else {
        warnings.push("A foto " + (i + 1) + " NÃO foi guardada (não foi enviada ao Storage e é grande demais para guardar na viagem: " + msg + ").");
      }
    }
  }
  return { photos: out.slice(0, 10), warnings };
}
function fbTripForWrite(t) {
  return { ...t, price: t.priceCents / 100 };
}

async function fbAdminStatus() {
  if (!fbAuth || !fbDb) return { ok: true, configured: true, email: null, isAdmin: false, firebaseError: true };
  const u = fbAuth.currentUser;
  if (u && String(u.email || "").toLowerCase() === ADMIN_EMAIL) return { ok: true, configured: true, email: u.email, isAdmin: true };
  if (u) return { ok: true, configured: true, email: u.email, isAdmin: false };
  return { ok: true, configured: true, email: null, isAdmin: false };
}
async function fbAdminSetup() {
  throw new Error("O acesso do painel é a conta criada no Firebase Authentication (console do Firebase → Authentication). Crie lá o e-mail e a senha da dona.");
}
async function fbAdminLogin({ email, password }) {
  fbReady();
  email = String(email || "").trim().toLowerCase();
  const cred = await fbAuth.signInWithEmailAndPassword(email, password);
  if (String((cred.user && cred.user.email) || "").toLowerCase() !== ADMIN_EMAIL) {
    await fbAuth.signOut();
    throw new Error("Este e-mail não tem acesso ao painel de administração.");
  }
  const s = getSession(); s.adminToken = "firebase"; setSession(s);
  return { ok: true, token: "firebase", email: cred.user.email };
}
async function fbLogout() {
  if (fbAuth) await fbAuth.signOut().catch(() => {});
  const s = getSession(); delete s.adminToken; setSession(s);
  return { ok: true };
}
async function fbAdminOverview() {
  fbAdminOrThrow();
  const { trips, bookings, travelers, db } = await fbLoadAll();
  const active = trips.filter((t) => !t.cancelled).map((t) => publicTrip(db, t));
  const all = bookings.slice().sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || ""))).map((b) => publicBooking(db, b));
  const confirmed = all.filter((b) => !b.cancelled);
  const paidCents = confirmed.filter((b) => b.paymentStatus === "pago").reduce((n, b) => n + (b.amountCents || 0), 0);
  const pendingCents = confirmed.filter((b) => b.paymentStatus === "pendente").reduce((n, b) => n + (b.amountCents || 0), 0);
  return {
    ok: true,
    stats: {
      activeTrips: active.length,
      confirmedBookings: confirmed.length,
      confirmedPeople: confirmed.length,
      travelers: travelers.length,
      revenueCents: paidCents, paidCents, pendingCents,
      totalCents: paidCents + pendingCents,
    },
    trips: active, bookings: all, travelers: travelers.map((a) => publicAccount(a)),
  };
}
async function fbAdminCreateTrip({ trip }) {
  fbAdminOrThrow();
  const t = validateTripInput(trip, true);
  t.id = tripIdFor(t);
  const ref = fbDb.collection("trips").doc(t.id);
  const existing = await ref.get();
  if (existing.exists && !existing.data().cancelled) throw new Error("Já existe uma viagem nessa data e horário para esse destino.");
  t.cancelled = false; t.createdAt = new Date().toISOString();
  const up = await uploadTripPhotos(t.photos || [], t.id);
  t.photos = up.photos; t.imageUrl = up.photos[0] || null;
  await ref.set(fbTripForWrite(t));
  return { ok: true, trip: publicTrip({ trips: [t], bookings: [], accounts: [] }, t), photoWarnings: up.warnings };
}
async function fbAdminUpdateTrip({ tripId, trip }) {
  fbAdminOrThrow();
  const ref = fbDb.collection("trips").doc(tripId);
  const snap = await ref.get();
  if (!snap.exists) throw new Error("Viagem não encontrada.");
  const existing = fbTripFromDoc(snap);
  const t = validateTripInput({ ...existing, ...trip }, false);
  t.id = existing.id; t.cancelled = existing.cancelled; t.createdAt = existing.createdAt;
  const up = await uploadTripPhotos(t.photos || [], t.id);
  t.photos = up.photos; t.imageUrl = up.photos[0] || null;
  await ref.set(fbTripForWrite(t));
  return { ok: true, trip: publicTrip({ trips: [t], bookings: [], accounts: [] }, t), photoWarnings: up.warnings };
}
async function fbAdminDeleteTrip({ tripId }) {
  fbAdminOrThrow();
  const ref = fbDb.collection("trips").doc(tripId);
  const snap = await ref.get();
  if (!snap.exists) throw new Error("Viagem não encontrada.");
  const bs = await fbDb.collection("bookings").where("tripId", "==", tripId).get();
  if (bs.docs.some((d) => { const b = d.data() || {}; return b.accountId && !b.cancelled; })) throw new Error("Essa viagem tem reserva de viajante com conta. Cancele a viagem em vez de excluir, para não apagar o registro do viajante.");
  const batch = fbDb.batch();
  bs.docs.forEach((d) => batch.delete(d.ref));
  batch.delete(ref);
  await batch.commit();
  return { ok: true };
}
async function fbAdminCancelTrip({ tripId }) {
  fbAdminOrThrow();
  const ref = fbDb.collection("trips").doc(tripId);
  const snap = await ref.get();
  if (!snap.exists) throw new Error("Viagem não encontrada.");
  await ref.update({ cancelled: true });
  return { ok: true };
}
async function fbAdminTripPassengers({ tripId }) {
  fbAdminOrThrow();
  const snap = await fbDb.collection("trips").doc(tripId).get();
  if (!snap.exists) throw new Error("Viagem não encontrada.");
  const trip = fbTripFromDoc(snap);
  const [bs, ts] = await Promise.all([
    fbDb.collection("bookings").where("tripId", "==", tripId).get(),
    fbDb.collection("travelers").get(),
  ]);
  const byId = {}, byEmail = {};
  ts.docs.forEach((d) => { const a = fbTravelerFromDoc(d); byId[a.id] = a; if (a.email) byEmail[String(a.email).toLowerCase()] = a; });
  const bookings = bs.docs.map(fbBookingFromDoc).sort((a, b) => (a.seat || 0) - (b.seat || 0));
  bookings.forEach((b) => {
    const acc = (b.accountId && byId[b.accountId]) || (b.traveler.email && byEmail[String(b.traveler.email).toLowerCase()]);
    if (acc) b.traveler = { name: b.traveler.name || acc.name || "", cpf: b.traveler.cpf || acc.cpf || "", email: b.traveler.email || acc.email || "", phone: b.traveler.phone || acc.phone || "", birthDate: b.traveler.birthDate || acc.birthDate || "" };
  });
  const db = { trips: [trip], bookings, accounts: [] };
  return { ok: true, trip: publicTrip(db, trip), passengers: bookings.map((b) => publicBooking(db, b)) };
}
async function fbAdminSetPaymentStatus({ bookingId, paymentStatus }) {
  fbAdminOrThrow();
  if (!["pago", "pendente"].includes(paymentStatus)) throw new Error("Status inválido.");
  const ref = fbDb.collection("bookings").doc(bookingId);
  const snap = await ref.get();
  if (!snap.exists) throw new Error("Reserva não encontrada.");
  await ref.update({ paymentStatus });
  return { ok: true };
}

/* ------------------------------ API (só administração) ------------------------------
   No modo Firebase cada ação usa o SDK do Firebase direto (acima); no modo
   local a mesma lógica roda sobre o localStorage. */


const Api = {
  async adminStatus({ token: tok }) {
    if (FB) return fbAdminStatus();
    const db = loadDb();
    const s = getSession();
    const email = db.admin ? db.admin.email : null;
    return { ok: true, configured: !!db.admin, email, isAdmin: !!(tok && s.adminToken === tok) };
  },
  async adminSetup({ email, password }) {
    if (FB) return fbAdminSetup();
    email = String(email || "").trim().toLowerCase();
    if (!isEmail(email)) throw new Error("Informe um e-mail válido para o painel.");
    if (!password || password.length < 6) throw new Error("A senha do painel precisa ter pelo menos 6 caracteres.");
    const db = loadDb();
    if (db.admin) throw new Error("O acesso do painel já foi criado. Faça login.");
    db.admin = { email, passHash: await sha256(password) };
    saveDb(db);
    const tok = token();
    const s = getSession(); s.adminToken = tok; setSession(s);
    return { ok: true, token: tok, email };
  },
  async adminLogin({ email, password }) {
    if (FB) return fbAdminLogin({ email, password });
    email = String(email || "").trim().toLowerCase();
    const db = loadDb();
    if (!db.admin) throw new Error("O acesso do painel ainda não foi criado. Crie-o no primeiro acesso.");
    if (db.admin.email !== email || db.admin.passHash !== (await sha256(password || ""))) throw new Error("E-mail ou senha do painel incorretos.");
    const tok = token();
    const s = getSession(); s.adminToken = tok; setSession(s);
    return { ok: true, token: tok, email };
  },
  async logout({ token: tok }) {
    if (FB) return fbLogout();
    const s = getSession();
    if (s.adminToken === tok) { delete s.adminToken; }
    setSession(s);
    return { ok: true };
  },
  async adminOverview({ token: tok }) {
    if (FB) return fbAdminOverview();
    const db = requireAdmin(dbOrThrow(tok));
    const trips = db.trips.filter((t) => !t.cancelled).map((t) => publicTrip(db, t));
    const bookings = db.bookings.slice().sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map((b) => publicBooking(db, b));
    const confirmed = bookings.filter((b) => !b.cancelled);
    const paidCents = confirmed.filter((b) => b.paymentStatus === "pago").reduce((n, b) => n + b.amountCents, 0);
    const pendingCents = confirmed.filter((b) => b.paymentStatus === "pendente").reduce((n, b) => n + b.amountCents, 0);
    const travelers = db.accounts.map((a) => publicAccount(a));
    return {
      ok: true,
      stats: {
        activeTrips: trips.length,
        confirmedBookings: confirmed.length,
        confirmedPeople: confirmed.length,
        travelers: travelers.length,
        revenueCents: paidCents, paidCents, pendingCents,
        totalCents: paidCents + pendingCents,
      },
      trips, bookings, travelers,
    };
  },
  async adminCreateTrip({ token: tok, trip }) {
    if (FB) return fbAdminCreateTrip({ trip });
    const db = requireAdmin(dbOrThrow(tok));
    const t = validateTripInput(trip, true);
    t.id = tripIdFor(t);
    if (db.trips.some((x) => x.id === t.id && !x.cancelled)) throw new Error("Já existe uma viagem nessa data e horário para esse destino.");
    t.cancelled = false; t.createdAt = new Date().toISOString();
    db.trips.push(t);
    saveDb(db);
    return { ok: true, trip: publicTrip(db, t) };
  },
  async adminUpdateTrip({ token: tok, tripId, trip }) {
    if (FB) return fbAdminUpdateTrip({ tripId, trip });
    const db = requireAdmin(dbOrThrow(tok));
    const existing = db.trips.find((t) => t.id === tripId);
    if (!existing) throw new Error("Viagem não encontrada.");
    const t = validateTripInput({ ...existing, ...trip }, false);
    t.id = existing.id; t.cancelled = existing.cancelled; t.createdAt = existing.createdAt;
    Object.assign(existing, t);
    saveDb(db);
    return { ok: true, trip: publicTrip(db, existing) };
  },
  async adminDeleteTrip({ token: tok, tripId }) {
    if (FB) return fbAdminDeleteTrip({ tripId });
    const db = requireAdmin(dbOrThrow(tok));
    const trip = db.trips.find((t) => t.id === tripId);
    if (!trip) throw new Error("Viagem não encontrada.");
    const hasAccountBooking = db.bookings.some((b) => b.tripId === tripId && b.accountId && !b.cancelled);
    if (hasAccountBooking) throw new Error("Essa viagem tem reserva de viajante com conta. Cancele a viagem em vez de excluir, para não apagar o registro do viajante.");
    db.bookings = db.bookings.filter((b) => b.tripId !== tripId);
    db.trips = db.trips.filter((t) => t.id !== tripId);
    saveDb(db);
    return { ok: true };
  },
  async adminCancelTrip({ token: tok, tripId }) {
    if (FB) return fbAdminCancelTrip({ tripId });
    const db = requireAdmin(dbOrThrow(tok));
    const trip = db.trips.find((t) => t.id === tripId);
    if (!trip) throw new Error("Viagem não encontrada.");
    trip.cancelled = true;
    saveDb(db);
    return { ok: true };
  },
  async adminTripPassengers({ token: tok, tripId }) {
    if (FB) return fbAdminTripPassengers({ tripId });
    const db = requireAdmin(dbOrThrow(tok));
    const trip = db.trips.find((t) => t.id === tripId);
    if (!trip) throw new Error("Viagem não encontrada.");
    const passengers = db.bookings.filter((b) => b.tripId === tripId).sort((a, b) => a.seat - b.seat).map((b) => publicBooking(db, b));
    return { ok: true, trip: publicTrip(db, trip), passengers };
  },
  async adminSetPaymentStatus({ token: tok, bookingId, paymentStatus }) {
    if (FB) return fbAdminSetPaymentStatus({ bookingId, paymentStatus });
    const db = requireAdmin(dbOrThrow(tok));
    if (!["pago", "pendente"].includes(paymentStatus)) throw new Error("Status inválido.");
    const booking = db.bookings.find((b) => b.id === bookingId);
    if (!booking) throw new Error("Reserva não encontrada.");
    booking.paymentStatus = paymentStatus;
    saveDb(db);
    return { ok: true, booking: publicBooking(db, booking) };
  },
};

function dbOrThrow(tok) {
  const s = getSession();
  if (!tok || s.adminToken !== tok) throw new Error("Acesso de administração necessário.");
  return loadDb();
}
function requireAdmin(db) {
  const s = getSession();
  if (!s.adminToken) throw new Error("Acesso de administração necessário.");
  return db;
}

function validateTripInput(input, isNew) {
  const t = { ...input };
  t.origin = ORIGIN; t.originState = ORIGIN_STATE;
  t.destination = String(t.destination || "").trim();
  t.destinationState = String(t.destinationState || "").trim() || "SC";
  if (t.destination.length < 2 || t.destination.length > 60) throw new Error("Informe o destino da viagem.");
  if (!t.date || !/^\d{4}-\d{2}-\d{2}$/.test(t.date)) throw new Error("Informe a data da viagem.");
  if (!t.departTime || !/^\d{2}:\d{2}$/.test(t.departTime)) throw new Error("Informe o horário de saída.");
  t.durationMinutes = Number(t.durationMinutes);
  if (!t.durationMinutes || t.durationMinutes < 30 || t.durationMinutes > 2400) throw new Error("A duração precisa ser de 30 a 2400 minutos.");
  t.priceCents = Math.round(Number(t.priceCents));
  if (!t.priceCents || t.priceCents < 100) throw new Error("O preço precisa ser de pelo menos R$ 1,00.");
  t.busClass = String(t.busClass || "Executivo").trim().slice(0, 30) || "Executivo";
  t.totalSeats = Number(t.totalSeats);
  if (!t.totalSeats || t.totalSeats < 10 || t.totalSeats > 60) throw new Error("O ônibus precisa ter de 10 a 60 assentos.");
  t.minPeople = Number(t.minPeople);
  if (!t.minPeople || t.minPeople < 1 || t.minPeople > 60) throw new Error("O mínimo de pessoas precisa ser de 1 a 60.");
  t.description = String(t.description || "").slice(0, 2000);
  t.amenities = Array.isArray(t.amenities) ? t.amenities.filter(Boolean).slice(0, 8).map((a) => String(a).slice(0, 40)) : [];
  t.arriveTime = String(t.arriveTime || "").trim();
  t.arriveNextDay = !!t.arriveNextDay;
  /* Portfólio de fotos: no máximo 10 fotos por viagem. */
  t.photos = Array.isArray(t.photos) ? t.photos.filter((p) => typeof p === "string" && p.trim()).slice(0, 10) : [];
  t.imageUrl = t.photos[0] || t.imageUrl || null;
  if (t.photos.length === 0 && t.imageUrl) t.photos = [t.imageUrl];
  /* A chegada é sempre recalculada a partir da saída + duração, para a
     edição (mudar a saída ou a duração) nunca deixar uma chegada velha. */
  {
    const [h, m] = t.departTime.split(":").map(Number);
    const total = h * 60 + m + t.durationMinutes;
    t.arriveTime = String(Math.floor((total / 60) % 24)).padStart(2, "0") + ":" + String(total % 60).padStart(2, "0");
    t.arriveNextDay = total >= 24 * 60;
  }
  return t;
}

/* Foto da viagem: compacta no navegador (máx. 1200px, JPEG 0,8) para caber no banco.
   No modo Firebase a foto compactada (data URL) é enviada ao Storage na
   hora de salvar a viagem (ver uploadTripPhotos); no modo local ela fica
   guardada no documento, no localStorage. */
function processPhoto(file) {
  return new Promise((resolve, reject) => {
    if (!file) return resolve(null);
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) return reject(new Error("A foto precisa ser JPG, PNG ou WebP."));
    if (file.size > 6 * 1024 * 1024) return reject(new Error("A foto precisa ter no máximo 6 MB."));
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Não consegui ler essa foto."));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("Não consegui abrir essa foto."));
      img.onload = () => {
        const max = 1200;
        const scale = Math.min(1, max / Math.max(img.width, img.height));
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL("image/jpeg", 0.8));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

/* ------------------------------ rastreio ao vivo do ônibus ------------------------------
   "Ônibus ao vivo": a dona abre a tela de clientes da viagem neste painel,
   toca em "Iniciar rastreio" e o celular dela envia a posição do ônibus
   para o Firestore (trips/{tripId}/tracking/live) a cada ~15 segundos
   (ou quando o ônibus anda 50 m). Os viajantes com reserva nessa viagem
   veem o ônibus se movendo no mapa do site do cliente (em Minhas viagens,
   dentro da área logada). A localização NUNCA aparece para quem não tem
   reserva (ver firestore.rules). Este painel NÃO mostra o mapa: só os
   botões Iniciar/Parar rastreio e o status do envio. O envio continua
   mesmo trocando de aba no painel; só para com "Parar rastreio", ao sair
   do painel ou ao fechar a página. */
/* Distância em linha reta (km) entre dois pontos — fórmula de Haversine. */
function haversineKm(lat1, lng1, lat2, lng2) {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a = Math.sin(dLat / 2) * Math.sin(dLat / 2)
    + Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180)
    * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return 2 * R * Math.asin(Math.sqrt(a));
}

/* Estado do compartilhamento de localização DESTE celular (a dona no ônibus).
   Fica fora da tela: trocar de aba ou atualizar a lista de clientes não
   para o envio — só "Parar rastreio", sair do painel ou fechar a página. */
let busTracking = {
  tripId: null, trip: null, watchId: null, wakeLock: null,
  lastWriteMs: 0, lastLat: null, lastLng: null, lastPos: null, startedAt: null,
};
function trackingDocRef(tripId) {
  return fbDb.collection("trips").doc(tripId).collection("tracking").doc("live");
}
/* Se a tela apagar e acender de novo no meio do rastreio, tenta manter a
   tela acesa outra vez (o envio do GPS continua mesmo com a tela apagada,
   mas o Chrome pode pausar o GPS com a tela desligada). */
document.addEventListener("visibilitychange", () => {
  if (!document.hidden && busTracking.watchId != null && !busTracking.wakeLock) {
    try {
      if (navigator.wakeLock && navigator.wakeLock.request) {
        navigator.wakeLock.request("screen").then((wl) => { busTracking.wakeLock = wl; }).catch(() => {});
      }
    } catch {}
  }
});
/* Linha de status do cartão de rastreio, conforme o estado atual. */
function refreshTrackUI(tripId) {
  const startBtn = $("#trackStartBtn"), stopBtn = $("#trackStopBtn");
  const statusEl = $("#trackStatus");
  if (!startBtn || !stopBtn || !statusEl) return;
  const sharingThis = busTracking.watchId != null && busTracking.tripId === tripId;
  const sharingOther = busTracking.watchId != null && busTracking.tripId !== tripId;
  if (sharingThis) {
    startBtn.disabled = true; stopBtn.disabled = false;
    updateTrackStatusUI();
  } else if (sharingOther) {
    startBtn.disabled = true; stopBtn.disabled = true;
    statusEl.innerHTML = alertHtml("Já há um rastreio ativo em outra viagem" + (busTracking.trip && busTracking.trip.destination ? " (" + esc(busTracking.trip.destination) + ")" : "") + ". Pare o rastreio dela antes de iniciar aqui.", "error");
  } else {
    startBtn.disabled = false; stopBtn.disabled = true;
    statusEl.innerHTML = alertHtml("Rastreio parado. Toque em Iniciar rastreio quando o ônibus sair — a localização deste celular será enviada aos viajantes com reserva.", "info");
  }
}
function updateTrackStatusUI() {
  const statusEl = $("#trackStatus");
  if (!statusEl || busTracking.watchId == null) return;
  const p = busTracking.lastPos;
  const when = p ? new Date(p.at).toLocaleTimeString("pt-BR") : null;
  statusEl.innerHTML = `<div class="alert ok" role="status"><strong>Rastreando…</strong> sua localização está sendo enviada aos viajantes desta viagem.${when ? ` Última posição às ${esc(when)}.` : " Aguardando a primeira posição do GPS…"}</div>`;
}
async function startBusTracking(trip) {
  const statusEl = $("#trackStatus");
  const setStatus = (msg, kind) => { if (statusEl) statusEl.innerHTML = alertHtml(msg, kind || "info"); };
  if (!FB || !fbDb) { setStatus("O rastreio ao vivo precisa do Firebase configurado neste painel.", "error"); return; }
  if (busTracking.watchId != null && busTracking.tripId !== trip.id) {
    setStatus("Já há um rastreio ativo em outra viagem. Pare o rastreio dela antes de iniciar aqui.", "error");
    return;
  }
  if (!("geolocation" in navigator)) { setStatus("Este navegador não permite compartilhar a localização.", "error"); return; }
  // Tenta manter a tela acesa enquanto compartilha (celular no ônibus).
  try {
    if (navigator.wakeLock && navigator.wakeLock.request) {
      busTracking.wakeLock = await navigator.wakeLock.request("screen");
    }
  } catch {}
  busTracking.tripId = trip.id; busTracking.trip = trip;
  busTracking.lastWriteMs = 0; busTracking.lastLat = null; busTracking.lastLng = null;
  busTracking.lastPos = null; busTracking.startedAt = Date.now();
  refreshTrackUI(trip.id);
  setStatus("Pedindo a localização…", "info");
  const onPos = (pos) => {
    const c = pos.coords || {};
    const lat = c.latitude, lng = c.longitude;
    if (typeof lat !== "number" || typeof lng !== "number") return;
    busTracking.lastPos = { lat, lng, speed: c.speed, heading: c.heading, at: Date.now() };
    updateTrackStatusUI();
    const movedM = (busTracking.lastLat == null) ? Infinity : haversineKm(busTracking.lastLat, busTracking.lastLng, lat, lng) * 1000;
    const now = Date.now();
    if (now - busTracking.lastWriteMs >= 15000 || movedM >= 50) {
      busTracking.lastWriteMs = now; busTracking.lastLat = lat; busTracking.lastLng = lng;
      trackingDocRef(trip.id).set({
        lat, lng,
        speed: (typeof c.speed === "number" ? c.speed : null),
        heading: (typeof c.heading === "number" ? c.heading : null),
        updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
        active: true,
      }, { merge: true }).catch((err) => {
        setStatus("Não consegui enviar a localização: " + (err && err.message ? err.message : "erro de conexão") + " — verifique a internet e se as regras do Firestore já foram publicadas.", "error");
      });
    }
  };
  const onErr = (err) => {
    if (err && err.code === 1) {
      setStatus("A localização está bloqueada neste celular. Toque no cadeado ao lado do endereço, permita a localização e toque em Iniciar rastreio de novo.", "error");
    } else if (err && err.code === 2) {
      setStatus("Não consegui obter a localização. Verifique se o GPS está ligado e tente de novo.", "error");
    } else {
      setStatus("O GPS demorou a responder. Continuo tentando…", "info");
    }
  };
  busTracking.watchId = navigator.geolocation.watchPosition(onPos, onErr, { enableHighAccuracy: true, timeout: 15000, maximumAge: 5000 });
  setStatus("Rastreando… sua localização está sendo enviada", "ok");
}
async function stopBusTracking() {
  if (busTracking.watchId != null) { try { navigator.geolocation.clearWatch(busTracking.watchId); } catch {} busTracking.watchId = null; }
  if (busTracking.wakeLock) { try { await busTracking.wakeLock.release(); } catch {} busTracking.wakeLock = null; }
  const tripId = busTracking.tripId;
  busTracking.tripId = null; busTracking.trip = null; busTracking.lastPos = null;
  if (tripId && FB && fbDb) {
    try { await trackingDocRef(tripId).set({ active: false, updatedAt: firebase.firestore.FieldValue.serverTimestamp() }, { merge: true }); } catch {}
  }
  if (tripId) refreshTrackUI(tripId);
  const statusEl = $("#trackStatus");
  if (statusEl) statusEl.innerHTML = alertHtml("Rastreio parado. Os viajantes não veem mais a posição do ônibus.", "info");
}
/* ------------------------------ telas (UI) ------------------------------ */
let adminAuthed = false;
let adminEmail = null;
let adminTab = "resumo";
let adminDetail = null; // {kind:'trips'|'bookings'|'people'|'revenue'|'passengers', tripId?}
let pendingPhotoWarnings = []; // avisos de foto do Storage (modo Firebase) para mostrar após salvar a viagem
let tripFormPhotos = []; // portfólio de fotos do formulário (a 1ª é a capa)

function alertHtml(msg, kind) {
  return msg ? `<div class="alert ${kind || "error"}" role="alert">${esc(msg)}</div>` : "";
}
function renderNav() {
  // Logada, o cabeçalho mostra só o título "Painel de administração",
  // centralizado — sem o e-mail e sem o botão Sair aqui em cima.
  // Sair do painel continua lá embaixo, junto com "Ver site do cliente".
  nav.innerHTML = adminAuthed
    ? `<span class="nav-name">Painel de administração</span>`
    : `<span class="nav-name">Área administrativa</span>`;
}

async function render() {
  renderNav();
  const s = getSession();
  if (!adminAuthed) {
    const st = await Api.adminStatus({ token: s.adminToken || null }).catch(() => ({ configured: false, isAdmin: false }));
    if (FB) {
      // No modo Firebase a sessão do Auth persiste: se a dona já está
      // logada, entra direto no painel; senão, tela de login (sem
      // primeiro acesso e sem login de teste — a conta é do Firebase).
      if (st.isAdmin) { adminAuthed = true; adminEmail = st.email; return renderAdmin(); }
      return renderAdminLogin();
    }
    if (!st.configured) return renderAdminSetup();
    return renderAdminLogin();
  }
  return renderAdmin();
}

async function renderAdmin() {
  app.classList.remove("login-screen");
  document.body.classList.remove("login-page");
  const s = getSession();
  const ov = await Api.adminOverview({ token: s.adminToken });
  const stats = ov.stats;
  const trips = ov.trips, bookings = ov.bookings, travelers = ov.travelers;

  let body = "";
  if (adminDetail) {
    body = renderAdminDetail(adminDetail, { trips, bookings, travelers, stats });
  } else if (adminTab === "resumo") {
    body = `
      <div class="stat-grid">
        <button type="button" class="stat" data-detail="trips"><span class="num">${stats.activeTrips}</span><br><span class="lbl">Viagens ativas</span></button>
        <button type="button" class="stat" data-detail="bookings"><span class="num">${stats.confirmedBookings}</span><br><span class="lbl">Reservas confirmadas</span></button>
        <button type="button" class="stat" data-detail="people"><span class="num">${stats.confirmedPeople}</span><br><span class="lbl">Pessoas confirmadas</span></button>
        <button type="button" class="stat" data-detail="travelers"><span class="num">${stats.travelers}</span><br><span class="lbl">Viajantes cadastrados</span></button>
      </div>
      <button type="button" class="stat revenue-stat" data-detail="revenue"><span class="lbl">Receita</span><span class="num">${money(stats.revenueCents)}</span></button>`;
  } else if (adminTab === "viagens") {
    body = `
      <button type="button" class="btn" id="newTripBtn">+ Nova viagem única</button>
      <div id="tripFormSlot"></div>
      <div id="adminMsg"></div>
      ${trips.length === 0 ? `<div class="card"><p>Nenhuma viagem cadastrada. Crie a primeira viagem única — ela aparece no site do cliente para os viajantes.</p></div>` : trips.map((t) => `
        <article class="card">
          ${t.imageUrl ? `<img class="trip-photo" src="${t.imageUrl}" alt="Foto de ${esc(t.destination)}">` : ""}
          <div class="route">${esc(t.origin)} → ${esc(t.destination)}</div>
          <p class="muted">${fmtDate(t.date)} · ${esc(t.departTime)} · ${money(t.priceCents)} · ${t.confirmedPeople}/${t.minPeople} confirmados · ${t.seatsLeft} vagas</p>
          <div class="progress"><div style="width:${t.progress}%"></div></div>
          ${t.description ? "" : `<p class="small" style="color:var(--amber)">Sem descrição — escreva como vai ser a viagem.</p>`}
          <div class="row-actions">
            <button type="button" class="btn small" data-passengers="${t.id}">Ver clientes da viagem</button>
            <button type="button" class="btn small secondary" data-edit="${t.id}">Editar viagem</button>
            <button type="button" class="btn small danger" data-delete="${t.id}">Excluir viagem</button>
            <button type="button" class="btn small secondary" data-cancel-trip="${t.id}">Cancelar viagem</button>
          </div>
        </article>`).join("")}`;
  } else if (adminTab === "viajantes") {
    body = travelers.length === 0 ? `<div class="card"><p>Nenhum viajante cadastrado ainda.</p></div>` : `
      <div class="table-scroll"><table><thead><tr><th>Nome</th><th>E-mail</th><th>Telefone</th><th>CPF</th></tr></thead><tbody>
      ${travelers.map((a) => `<tr><td data-label="Nome">${esc(a.name)}</td><td data-label="E-mail">${esc(a.email)}</td><td data-label="Telefone">${esc(a.phone)}</td><td data-label="CPF">${esc(a.cpf)}</td></tr>`).join("")}
      </tbody></table></div>`;
  }

  app.innerHTML = `
    <div class="tabs">
      <button type="button" class="tab ${adminTab === "resumo" && !adminDetail ? "active" : ""}" data-tab="resumo">Resumo</button>
      <button type="button" class="tab ${adminTab === "viagens" && !adminDetail ? "active" : ""}" data-tab="viagens">Viagens</button>
      <button type="button" class="tab ${adminTab === "viajantes" && !adminDetail ? "active" : ""}" data-tab="viajantes">Viajantes</button>
    </div>
    <div id="adminBody">${body}</div>
    <div class="admin-exit"><button type="button" class="btn secondary small" id="adminLogoutBtn">Sair do painel</button></div>`;

  $("#adminLogoutBtn").addEventListener("click", async () => {
    try { await stopBusTracking(); } catch {}
    await Api.logout({ token: s.adminToken }).catch(() => {});
    adminAuthed = false; adminEmail = null; adminTab = "resumo"; adminDetail = null;
    render();
  });
  app.querySelectorAll("[data-open-trip]").forEach((b) => b.addEventListener("click", () => { adminDetail = { kind: "passengers", tripId: b.dataset.openTrip }; render(); }));
  app.querySelectorAll("[data-tab]").forEach((b) => b.addEventListener("click", () => { adminTab = b.dataset.tab; adminDetail = null; render(); }));
  app.querySelectorAll("[data-detail]").forEach((b) => b.addEventListener("click", () => { adminDetail = { kind: b.dataset.detail }; render(); }));

  if (adminTab === "viagens" && !adminDetail) {
    if (pendingPhotoWarnings.length) {
      const m = $("#adminMsg");
      if (m) m.innerHTML = alertHtml(pendingPhotoWarnings.join(" "), "error");
      pendingPhotoWarnings = [];
    }
    const openTripForm = (editTripId) => renderTripForm(editTripId).catch((err) => {
      const m = $("#adminMsg");
      if (m) m.innerHTML = alertHtml(err.message);
    });
    $("#newTripBtn").addEventListener("click", () => openTripForm(null));
    app.querySelectorAll("[data-passengers]").forEach((b) => b.addEventListener("click", () => { adminDetail = { kind: "passengers", tripId: b.dataset.passengers }; render(); }));
    app.querySelectorAll("[data-edit]").forEach((b) => b.addEventListener("click", () => openTripForm(b.dataset.edit)));
    app.querySelectorAll("[data-delete]").forEach((b) => b.addEventListener("click", async () => {
      if (!confirm("Excluir esta viagem de vez? Essa ação não pode ser desfeita.")) return;
      if (!confirm("Confirmar a exclusão da viagem?")) return;
      try { await Api.adminDeleteTrip({ token: s.adminToken, tripId: b.dataset.delete }); render(); }
      catch (err) { $("#adminMsg").innerHTML = alertHtml(err.message); }
    }));
    app.querySelectorAll("[data-cancel-trip]").forEach((b) => b.addEventListener("click", async () => {
      if (!confirm("Cancelar esta viagem? Ela sai do catálogo dos viajantes, mas as reservas são preservadas.")) return;
      try { await Api.adminCancelTrip({ token: s.adminToken, tripId: b.dataset.cancelTrip }); render(); }
      catch (err) { $("#adminMsg").innerHTML = alertHtml(err.message); }
    }));
  }
  if (adminDetail && adminDetail.kind === "passengers") bindPassengers(adminDetail.tripId);
}

function renderAdminDetail(detail, data) {
  const { trips, bookings, travelers } = data;
  if (detail.kind === "trips") {
    return `<h2>Viagens ativas (${trips.length})</h2>` + (trips.length ? trips.map((t) => `
      <article class="card clickable" data-open-trip="${t.id}">
        <div class="route">${esc(t.origin)} → ${esc(t.destination)}</div>
        <p class="muted">${fmtDate(t.date)} · ${esc(t.departTime)} · ${money(t.priceCents)} · ${t.confirmedPeople}/${t.minPeople} confirmados</p>
      </article>`).join("") : `<p class="muted">Nenhuma viagem ativa.</p>`);
  }
  if (detail.kind === "bookings") {
    const list = bookings.filter((b) => !b.cancelled);
    return `<h2 class="center">Reservas confirmadas (${list.length})</h2>` + bookingTable(list, true);
  }
  if (detail.kind === "people") {
    const byTrip = {};
    bookings.filter((b) => !b.cancelled).forEach((b) => { (byTrip[b.tripId] = byTrip[b.tripId] || []).push(b); });
    const keys = Object.keys(byTrip);
    if (!keys.length) return `<h2>Pessoas confirmadas por viagem</h2><p class="muted">Nenhuma pessoa confirmada.</p>`;
    return `<h2>Pessoas confirmadas por viagem</h2>` + keys.map((tripId) => {
      const t = trips.find((x) => x.id === tripId);
      return `<h3>${t ? esc(t.origin) + " → " + esc(t.destination) + " — " + fmtDate(t.date) : esc(tripId)} (${byTrip[tripId].length})</h3>` + bookingTable(byTrip[tripId], true);
    }).join("");
  }
  if (detail.kind === "travelers") {
    return `<h2>Viajantes cadastrados (${travelers.length})</h2>` + (travelers.length ? `
      <div class="table-scroll"><table><thead><tr><th>Nome</th><th>E-mail</th><th>Telefone</th><th>CPF</th></tr></thead><tbody>
      ${travelers.map((a) => `<tr><td data-label="Nome">${esc(a.name)}</td><td data-label="E-mail">${esc(a.email)}</td><td data-label="Telefone">${esc(a.phone)}</td><td data-label="CPF">${esc(a.cpf)}</td></tr>`).join("")}
      </tbody></table></div>` : `<p class="muted">Nenhum viajante cadastrado.</p>`);
  }
  if (detail.kind === "revenue") {
    const paid = bookings.filter((b) => !b.cancelled && b.paymentStatus === "pago");
    const pend = bookings.filter((b) => !b.cancelled && b.paymentStatus === "pendente");
    const sum = (l) => l.reduce((n, b) => n + b.amountCents, 0);
    return `<h2>Receita</h2>
      <p>Pago: <strong>${money(sum(paid))}</strong> (${paid.length} reservas)</p>
      <p>Pendente: <strong>${money(sum(pend))}</strong> (${pend.length} reservas)</p>
      <p>Total: <strong>${money(sum(paid) + sum(pend))}</strong></p>
` + bookingTable(bookings.filter((b) => !b.cancelled), true);
  }
  if (detail.kind === "passengers") {
    return `<div id="passengerSlot"><p class="muted">Carregando clientes da viagem...</p></div>`;
  }
  return "";
}

function bookingTable(list, withTrip) {
  if (!list.length) return `<p class="muted">Nenhuma reserva.</p>`;
  return `<div class="table-scroll"><table><thead><tr><th>Cliente</th><th>Viagem</th><th>Assento</th><th>Código</th><th>Valor</th><th>Pagamento / WhatsApp</th></tr></thead><tbody>
    ${list.map((b) => `<tr>
      <td data-label="Cliente">${esc(b.traveler.name)}<br><span class="small muted">${esc(b.traveler.phone)} · ${esc(b.traveler.email)}</span></td>
      <td data-label="Viagem">${b.trip ? esc(b.trip.destination) + " — " + fmtDate(b.trip.date) : "—"}</td>
      <td data-label="Assento">${b.seat}</td><td data-label="Código">${esc(b.code)}</td><td data-label="Valor">${money(b.amountCents)}</td>
      <td data-label="Pagamento / WhatsApp"><div class="pill-row"><span class="badge ${b.paymentStatus}">${b.paymentStatus === "pago" ? "Pago" : "Pendente"}</span>${b.traveler.phone ? `<a class="badge wpp" href="${waLink(b.traveler.phone)}" target="_blank" rel="noopener">${WPP_ICON}WhatsApp</a>` : ""}</div></td>
    </tr>`).join("")}</tbody></table></div>`;
}

async function bindPassengers(tripId) {
  const slot = $("#passengerSlot");
  if (!slot) return;
  const s = getSession();
  try {
    const { trip, passengers } = await Api.adminTripPassengers({ token: s.adminToken, tripId });
    slot.innerHTML = `
      <h2>Clientes — ${esc(trip.origin)} → ${esc(trip.destination)}</h2>
      <p class="muted">${fmtDate(trip.date)} · ${esc(trip.departTime)} · ${trip.confirmedPeople}/${trip.minPeople} confirmados · Duração ${fmtDuration(trip.durationMinutes)}</p>
      ${trip.description ? `<p>${esc(trip.description)}</p>` : ""}
      <div id="passMsg"></div>
      ${passengers.length === 0 ? `<p class="muted">Nenhum cliente nesta viagem ainda.</p>` : passengers.map((b) => `
        <article class="card">
          <p><strong>${esc(b.traveler.name)}</strong> ${b.cancelled ? `<span class="badge cancelada">Cancelada</span>` : ""}<br>
          <span class="small muted">${esc(b.traveler.phone)} · ${esc(b.traveler.email)}</span></p>
          <p>Assento ${b.seat} · Código ${esc(b.code)} · ${money(b.amountCents)}</p>
          <p><span class="badge ${b.paymentStatus}">${b.paymentStatus === "pago" ? "Pago" : "Pendente"}</span></p>
          <div class="row-actions">
            <button type="button" class="btn small ${b.paymentStatus === "pago" ? "secondary" : "green"}" data-pay="${b.id}" data-status="${b.paymentStatus === "pago" ? "pendente" : "pago"}">
              Marcar como ${b.paymentStatus === "pago" ? "pendente" : "pago"}</button>
            ${b.traveler.phone ? `<a class="btn small green" href="${waLink(b.traveler.phone)}" target="_blank" rel="noopener">${WPP_ICON}Chamar no WhatsApp</a>` : ""}
          </div>
        </article>`).join("")}
      <div class="card" id="trackCard">
        <h2>Rastreio do ônibus</h2>
        <p class="muted">Compartilhe a localização deste celular enquanto estiver no ônibus: os viajantes com reserva nesta viagem veem o ônibus ao vivo no mapa deles.</p>
        <div id="trackStatus"></div>
        <div class="row-actions">
          <button type="button" class="btn green" id="trackStartBtn">Iniciar rastreio</button>
          <button type="button" class="btn danger" id="trackStopBtn" disabled>Parar rastreio</button>
        </div>
        <p class="small muted">Mantenha esta tela aberta enquanto o ônibus estiver a caminho. A posição é enviada a cada ~15 segundos.</p>
      </div>`;
    slot.querySelectorAll("[data-pay]").forEach((btn) => btn.addEventListener("click", async () => {
      try {
        await Api.adminSetPaymentStatus({ token: s.adminToken, bookingId: btn.dataset.pay, paymentStatus: btn.dataset.status });
        bindPassengers(tripId);
      } catch (err) { const m = $("#passMsg"); if (m) m.innerHTML = alertHtml(err.message); }
    }));
    $("#trackStartBtn").addEventListener("click", () => startBusTracking(trip));
    $("#trackStopBtn").addEventListener("click", () => stopBusTracking());
    refreshTrackUI(trip.id);
  } catch (err) { slot.innerHTML = alertHtml(err.message); }
}

function renderAdminSetup() {
  if (FB) {
    // No modo Firebase não há primeiro acesso aqui: a conta do painel é
    // criada no console do Firebase → Authentication. Esta tela só
    // aparece se o Firebase não carregou.
    app.innerHTML = `
    <h1>Administração</h1>
    <p class="lead">O acesso do painel é a conta <strong>${esc(ADMIN_EMAIL)}</strong>, criada no Firebase Authentication.</p>
    <div class="card"><p>Se você está vendo esta tela, o Firebase não carregou neste navegador. Verifique a conexão com a internet e recarregue a página. A conta da dona é criada no console do Firebase → Authentication → Adicionar usuário.</p></div>
    <p><button type="button" class="btn" id="goLoginBtn">Ir para o login</button></p>`;
    $("#goLoginBtn").addEventListener("click", () => renderAdminLogin());
    return;
  }
  app.innerHTML = `
    <h1>Administração — primeiro acesso</h1>
    <p class="lead">Crie o e-mail e a senha do painel de administração. Guarde bem esses dados: só a dona entra no painel.</p>
    <div id="setupMsg"></div>
    <form id="setupForm" class="card">
      <label for="aEmail">E-mail do painel</label>
      <input id="aEmail" type="text" required autocomplete="username" placeholder="ex.: dono@sbturismo.com">
      <label for="aPass">Senha do painel</label>
      <input id="aPass" type="password" required minlength="6" autocomplete="new-password">
      <button type="submit" class="btn">Criar acesso do painel</button>
    </form>
    <p class="small muted">O acesso da dona precisa de um e-mail válido. Guarde bem a senha: só a dona entra no painel.</p>`;
  $("#setupForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    try {
      const r = await Api.adminSetup({ email: $("#aEmail").value, password: $("#aPass").value });
      adminAuthed = true; adminEmail = r.email; render();
    } catch (err) { $("#setupMsg").innerHTML = alertHtml(err.message); }
  });
}


/* Quando o acesso do login passa: fumaça atrás do ônibus, ele arranca
   para a frente e só então o painel abre. */
function busDepart(next) {
  const bus = document.querySelector(".cartoon-bus");
  const form = document.querySelector("#adminLoginForm");
  if (!bus) return next();
  bus.classList.add("departing");
  if (form) form.classList.add("leaving");
  setTimeout(next, 1250);
}

function renderAdminLogin() {
  app.classList.add("login-screen");
  document.body.classList.add("login-page");
  // O login é a conta da dona — no modo Firebase, a conta do Firebase Auth;
  // no modo local, o acesso criado no primeiro acesso. Não há login de teste.
  app.innerHTML = `
    <div id="adminLoginMsg"></div>
    <div class="cartoon-bus" aria-hidden="true">
      <svg viewBox="0 0 620 232" role="img" aria-label="Ônibus de turismo SB Turismo com passageiros em movimento">
      <defs>
        <linearGradient id="bodyG" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="#ff9a52"/><stop offset=".25" stop-color="#f06a12"/><stop offset=".7" stop-color="#d9540a"/><stop offset="1" stop-color="#a63e07"/>
        </linearGradient>
        <linearGradient id="roofG" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffd2a8"/><stop offset="1" stop-color="#ff9a52" stop-opacity="0"/></linearGradient>
        <linearGradient id="tint" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="#8fd0f0" stop-opacity=".42"/><stop offset=".6" stop-color="#1c3b52" stop-opacity=".22"/><stop offset="1" stop-color="#0a1a26" stop-opacity=".4"/>
        </linearGradient>
        <linearGradient id="cabin" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3d5566"/><stop offset="1" stop-color="#16232d"/></linearGradient>
        <linearGradient id="ws" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#a9dcf5"/><stop offset=".5" stop-color="#4f87a8"/><stop offset="1" stop-color="#1d3a4e"/></linearGradient>
        <radialGradient id="tire"><stop offset=".7" stop-color="#232d33"/><stop offset="1" stop-color="#05080a"/></radialGradient>
        <radialGradient id="alloy"><stop offset="0" stop-color="#ffffff"/><stop offset=".6" stop-color="#b9c4cb"/><stop offset="1" stop-color="#6d7a83"/></radialGradient>
        <linearGradient id="skinS" x1="0" y1="0" x2="1" y2="0"><stop offset=".5" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".22"/></linearGradient>
        <clipPath id="w1"><rect x="44" y="74" width="88" height="58" rx="8"/></clipPath>
        <clipPath id="w2"><rect x="140" y="74" width="88" height="58" rx="8"/></clipPath>
        <clipPath id="w3"><rect x="236" y="74" width="88" height="58" rx="8"/></clipPath>
        <clipPath id="w4"><rect x="332" y="74" width="88" height="58" rx="8"/></clipPath>
        <clipPath id="ws-clip"><path d="M480 60 H532 Q552 64 560 88 L568 126 H480 Z"/></clipPath>
        <clipPath id="archclip"><rect x="0" y="0" width="620" height="170"/></clipPath>
        <linearGradient id="sheen" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stop-color="#000" stop-opacity=".28"/><stop offset=".12" stop-color="#fff" stop-opacity=".0"/><stop offset=".45" stop-color="#fff" stop-opacity=".16"/><stop offset=".8" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".3"/>
        </linearGradient>
        <linearGradient id="ao" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".38"/></linearGradient>
        <linearGradient id="curt" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#5c1f2c"/><stop offset=".5" stop-color="#8f3345"/><stop offset="1" stop-color="#5c1f2c"/></linearGradient>
      
        <g id="p">
          <g class="body">
            <path d="M-20 0 C-20 -14 -11 -20 0 -20 C11 -20 20 -14 20 0Z" style="fill:var(--shirt)"/>
            <path d="M-20 0 C-20 -14 -11 -20 0 -20 C11 -20 20 -14 20 0Z" fill="url(#skinS)"/>
            <rect x="-4" y="-26" width="8" height="8" rx="2" style="fill:var(--skin)"/>
            <rect x="-4" y="-26" width="8" height="4" rx="2" fill="#000" opacity=".16"/>
            <path d="M-6 -19 L0 -12 L6 -19Z" style="fill:var(--skin)"/>
            <g class="head">
              <ellipse cx="0" cy="-37" rx="9.5" ry="11" style="fill:var(--skin)"/>
              <ellipse cx="0" cy="-37" rx="9.5" ry="11" fill="url(#skinS)"/>
              <ellipse cx="-9.3" cy="-36" rx="1.8" ry="3" style="fill:var(--skin)"/>
              <path d="M-10.5 -38 C-12 -54 12 -54 10.5 -38 C7 -45 -5 -45 -10.5 -38Z" style="fill:var(--hair)"/>
              <path d="M-6 -48.5 Q0 -52 6 -48.5" stroke="#fff" stroke-opacity=".28" fill="none" stroke-width="1.4" stroke-linecap="round"/>
              <ellipse class="eye" cx="-3.6" cy="-36" rx="1.1" ry="1.5" fill="#1b100a"/>
              <ellipse class="eye" cx="3.6" cy="-36" rx="1.1" ry="1.5" fill="#1b100a"/>
              <path d="M-6 -39.6 q2.4 -1.6 4.8 0 M1.2 -39.6 q2.4 -1.6 4.8 0" stroke="#2a1a10" stroke-opacity=".7" stroke-width=".9" fill="none" stroke-linecap="round"/>
              <path d="M.4 -36 q1.8 3.2 -.4 4.4" stroke="#000" stroke-opacity=".25" fill="none" stroke-width=".9" stroke-linecap="round"/>
              <path d="M-2.5 -31 Q0 -29.5 2.5 -31" stroke="#6b2d20" stroke-width="1" fill="none" stroke-linecap="round"/>
            </g>
          </g>
        </g>
        <g id="pw">
          <use href="#p"/>
          <g class="body"><g class="arm">
            <rect x="15" y="-40" width="6.5" height="30" rx="3" style="fill:var(--skin)"/>
            <rect x="14.5" y="-14" width="7.5" height="16" rx="3" style="fill:var(--shirt)"/>
            <circle cx="18.2" cy="-43" r="4.4" style="fill:var(--skin)"/>
          </g></g>
        </g>
        <g id="seat">
          <rect x="-16" y="-14" width="32" height="30" rx="9" fill="#25405a"/>
          <rect x="-16" y="-14" width="32" height="8" rx="4" fill="#3b5d7c"/>
        </g>
        <g id="shine"><g class="shine" fill="#fff">
          <path d="M18 0 L38 0 L14 58 L-6 58Z" opacity=".35"/><path d="M48 0 L56 0 L32 58 L24 58Z" opacity=".25"/>
        </g></g>
        <g id="win">
          <rect width="88" height="58" fill="url(#cabin)"/>
          <rect y="0" width="88" height="6" fill="#0d1a22"/>
          <rect x="8" y="2" width="72" height="1.6" rx=".8" fill="#fff8d6" opacity=".6"/>
          <g fill="#1a2c3a"><rect x="12" y="34" width="14" height="24" rx="6"/><rect x="62" y="34" width="14" height="24" rx="6"/></g>
          <path d="M0 6 H15 Q19 32 13 58 H0Z" fill="url(#curt)" opacity=".9"/>
          <path d="M88 6 H78 Q75 30 80 58 H88Z" fill="url(#curt)" opacity=".9"/>
        </g>
      </defs>
      
      <!-- sombra no chão -->
      <ellipse cx="310" cy="203" rx="285" ry="7" fill="#000" opacity=".4"/>
      
      <!-- fumaça -->
      <g fill="#d8dde0">
        <circle class="puff" cx="22" cy="190" r="6" style="--d:0s"/><circle class="puff" cx="22" cy="190" r="5" style="--d:.8s"/><circle class="puff" cx="22" cy="190" r="7" style="--d:1.6s"/>
      </g>
      
      <g class="sway"><g class="chassis">
        <!-- carroceria -->
        <path d="M34 170 L34 70 Q34 46 62 46 H520 Q560 46 574 86 L588 130 Q592 152 578 170 Z" fill="url(#bodyG)" stroke="#8a3406" stroke-width="2"/>
        <path d="M62 47 H520 Q556 47 570 84 L574 96 Q320 66 36 76 L36 70 Q36 47 62 47Z" fill="url(#roofG)" opacity=".7"/>
        <path d="M34 170 L34 70 Q34 46 62 46 H520 Q560 46 574 86 L588 130 Q592 152 578 170 Z" fill="url(#sheen)"/>
        <rect x="34" y="150" width="550" height="20" fill="url(#ao)"/>
        <path d="M40 112 H428 M486 112 H572" stroke="#fff" stroke-opacity=".22" stroke-width="1.2"/>
        <g stroke="#7a2c05" stroke-opacity=".7" stroke-width="1.2"><path d="M150 157 V169 M260 157 V169 M370 157 V169"/></g>
        <g fill="#c9d2d8" stroke="#6e7a82" stroke-width=".6"><rect x="100" y="161" width="9" height="2.6" rx="1.2"/><rect x="204" y="161" width="9" height="2.6" rx="1.2"/><rect x="314" y="161" width="9" height="2.6" rx="1.2"/></g>
        <circle cx="400" cy="149" r="4.2" fill="#fff"/><text x="400" y="151.3" text-anchor="middle" font-family="system-ui,Arial,sans-serif" font-weight="900" font-size="5.2" fill="#e8590c">SB</text>
        <!-- ar-condicionado teto -->
        <rect x="190" y="38" width="170" height="11" rx="5" fill="#e9eef1" stroke="#9aa6ad"/>
        <rect x="200" y="41" width="150" height="2" fill="#b8c3c9"/>
        <!-- faixa lateral -->
        <path d="M34 142 H586 L588 156 H34Z" fill="#0b3a45"/>
        <rect x="34" y="140" width="552" height="2.5" fill="#fff" opacity=".85"/>
        <text x="300" y="153.5" text-anchor="middle" font-family="system-ui,Arial,sans-serif" font-weight="800" font-size="11.5" letter-spacing="2.5" fill="#fff">SB TURISMO</text>
      
        <!-- janelas -->
        <rect x="38" y="68" width="388" height="70" rx="10" fill="#101a21"/>
        <g clip-path="url(#w1)"><g transform="translate(44 74)"><use href="#win"/></g>
          <g transform="translate(68 130)" style="--skin:#e9b48b;--shirt:#4f8bd6;--hair:#3b2314;--d:0s;--t:1.9s;--lt:4.2s"><use href="#pw"/></g><use href="#seat" transform="translate(68 132)"/>
          <g transform="translate(110 130)" style="--skin:#b9784f;--shirt:#c0392b;--hair:#1a0f08;--d:.5s;--t:2.2s;--lt:3.6s"><use href="#p"/></g><use href="#seat" transform="translate(110 132)"/>
          <rect x="44" y="74" width="88" height="58" fill="url(#tint)"/><use href="#shine" transform="translate(44 74)"/></g>
        <g clip-path="url(#w2)"><g transform="translate(140 74)"><use href="#win"/></g>
          <g transform="translate(192 130)" style="--skin:#f1c6a0;--shirt:#e0b000;--hair:#7a4a22;--d:.9s;--t:2s;--lt:3.9s"><use href="#p"/></g><use href="#seat" transform="translate(192 132)"/>
          <rect x="140" y="74" width="88" height="58" fill="url(#tint)"/><use href="#shine" transform="translate(140 74)"/></g>
        <g clip-path="url(#w3)"><g transform="translate(236 74)"><use href="#win"/></g>
          <g transform="translate(260 130)" style="--skin:#8d5a3b;--shirt:#2f9e44;--hair:#0e0805;--d:.3s;--t:1.8s;--lt:4.6s"><use href="#p"/></g><use href="#seat" transform="translate(260 132)"/>
          <g transform="translate(302 130)" style="--skin:#e6ad84;--shirt:#8e44ad;--hair:#5a3820;--d:.7s;--t:2.1s;--lt:3.3s"><use href="#pw"/></g><use href="#seat" transform="translate(302 132)"/>
          <rect x="236" y="74" width="88" height="58" fill="url(#tint)"/><use href="#shine" transform="translate(236 74)"/></g>
        <g clip-path="url(#w4)"><g transform="translate(332 74)"><use href="#win"/></g>
          <g transform="translate(376 130)" style="--skin:#d39a72;--shirt:#e67e22;--hair:#2a1a10;--d:.2s;--t:2s;--lt:3.8s"><use href="#p"/></g><use href="#seat" transform="translate(376 132)"/>
          <rect x="332" y="74" width="88" height="58" fill="url(#tint)"/><use href="#shine" transform="translate(332 74)"/></g>
        <!-- colunas e moldura cromada -->
        <g fill="#d9540a" stroke="#8a3406" stroke-width="1"><rect x="132" y="68" width="8" height="70"/><rect x="228" y="68" width="8" height="70"/><rect x="324" y="68" width="8" height="70"/></g>
        <rect x="38" y="68" width="388" height="70" rx="10" fill="none" stroke="#c9d2d8" stroke-width="2.2"/>
      
        <!-- porta -->
        <rect x="430" y="66" width="44" height="90" rx="5" fill="#e0600e" stroke="#8a3406" stroke-width="1.5"/>
        <rect x="436" y="73" width="32" height="64" rx="4" fill="#0f1b23"/>
        <rect x="436" y="73" width="32" height="64" rx="4" fill="url(#tint)"/>
        <path d="M446 73 L456 73 L440 137 L436 137 L436 120Z" fill="#fff" opacity=".28"/>
        <rect x="438" y="142" width="14" height="3" rx="1.5" fill="#c9d2d8"/>
        <rect x="466" y="100" width="3" height="16" rx="1.5" fill="#c9d2d8"/>
      
        <!-- para-brisa + motorista -->
        <path d="M480 60 H532 Q552 64 560 88 L568 126 H480 Z" fill="url(#ws)"/>
        <g clip-path="url(#ws-clip)">
          <rect x="480" y="60" width="90" height="70" fill="#101c25" opacity=".35"/>
          <g transform="translate(512 124) scale(1.02)" style="--skin:#e0a67a;--shirt:#14323f;--hair:#222;--d:.4s;--t:2.4s;--lt:5s"><use href="#p"/></g>
          <ellipse cx="540" cy="118" rx="9" ry="3" fill="#0a0a0a" opacity=".85" transform="rotate(-25 540 118)"/>
          <path d="M495 60 L515 60 L492 126 L480 126Z" fill="#fff" opacity=".3"/>
        </g>
        <path d="M480 60 H532 Q552 64 560 88 L568 126 H480 Z" fill="none" stroke="#2a2f33" stroke-width="3"/>
        <!-- retrovisor -->
        <rect x="472" y="94" width="3" height="14" fill="#333"/><rect x="466" y="96" width="9" height="16" rx="3" fill="#222"/>
      
        <!-- frente: farol, grade, para-choque -->
        <path d="M578 112 L618 104 L618 146 L578 138Z" fill="#fff3b0" class="beam" opacity=".4"/>
        <path d="M570 126 H586 Q590 132 586 140 H572Z" fill="#fff7cf" stroke="#9aa6ad" stroke-width="1.5"/>
        <path d="M572 144 H586 L580 150 H572Z" fill="#e8590c" stroke="#8a3406"/>
        <rect x="540" y="160" width="46" height="9" rx="4" fill="#2b3237"/>
        <rect x="34" y="160" width="40" height="9" rx="4" fill="#2b3237"/>
        <!-- lanterna traseira e faixa -->
        <rect x="34" y="104" width="6" height="26" rx="2" fill="#c1121f"/>
        <!-- friso inferior -->
        <path d="M34 168 H578" stroke="#6e2905" stroke-width="3"/>
      </g>
      
      <!-- caixas de roda + rodas -->
      <g clip-path="url(#archclip)">
        <circle cx="130" cy="172" r="37" fill="#0a0e11"/>
        <circle cx="500" cy="172" r="37" fill="#0a0e11"/>
      </g>
      <g transform="translate(130 172)"><g class="wheel"><circle r="31" fill="url(#tire)"/><circle r="30" fill="none" stroke="#000" stroke-width="2.4" stroke-dasharray="3 4" opacity=".5"/><circle r="22" fill="#11181d"/><circle r="17" fill="url(#alloy)"/>
        <g stroke="#6d7a83" stroke-width="2.6"><line x1="-16" y1="0" x2="16" y2="0"/><line x1="0" y1="-16" x2="0" y2="16"/><line x1="-11" y1="-11" x2="11" y2="11"/><line x1="-11" y1="11" x2="11" y2="-11"/></g><circle r="5" fill="#2a3238"/><circle r="1.8" fill="#aab6bd"/></g></g>
      <g transform="translate(500 172)"><g class="wheel"><circle r="31" fill="url(#tire)"/><circle r="30" fill="none" stroke="#000" stroke-width="2.4" stroke-dasharray="3 4" opacity=".5"/><circle r="22" fill="#11181d"/><circle r="17" fill="url(#alloy)"/>
        <g stroke="#6d7a83" stroke-width="2.6"><line x1="-16" y1="0" x2="16" y2="0"/><line x1="0" y1="-16" x2="0" y2="16"/><line x1="-11" y1="-11" x2="11" y2="11"/><line x1="-11" y1="11" x2="11" y2="-11"/></g><circle r="5" fill="#2a3238"/><circle r="1.8" fill="#aab6bd"/></g></g>
      </g>
      <g fill="#c4bba9">
        <circle class="puff" cx="104" cy="200" r="5" style="--d:.2s"/><circle class="puff" cx="104" cy="200" r="4" style="--d:1.1s"/>
        <circle class="puff" cx="474" cy="200" r="5" style="--d:.6s"/><circle class="puff" cx="474" cy="200" r="4" style="--d:1.5s"/>
      </g>
      </svg>
    </div>
    <form id="adminLoginForm" class="card login-anim">
      <div class="login-brand"><span class="logo">SB <span>Turismo</span></span><span class="tagline">Painel de administração</span></div>
      <label for="aEmail">E-mail do painel</label>
      <input id="aEmail" type="text" required autocomplete="username">
      <label for="aPass">Senha do painel</label>
      <input id="aPass" type="password" required autocomplete="current-password">
      <div class="login-actions">
        <button type="submit" class="btn">Entrar no painel</button>
        <a class="btn secondary" href="${CLIENT_SITE_URL}">Voltar ao site</a>
      </div>
      <p class="login-foot">SB Turismo — painel administrativo<br>Copyright 2026 Todos os direitos reservados<br><strong>Desenvolvido por <a class="wa-link" href="https://wa.me/5549991001798" target="_blank" rel="noopener">DoMa TECH</a></strong></p>
    </form>`;
  $("#adminLoginForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    try {
      const r = await Api.adminLogin({ email: $("#aEmail").value, password: $("#aPass").value });
      adminAuthed = true; adminEmail = r.email; busDepart(render);
    } catch (err) { $("#adminLoginMsg").innerHTML = alertHtml(err.message); }
  });
}

async function renderTripForm(editTripId) {
  const s = getSession();
  const ov = await Api.adminOverview({ token: s.adminToken });
  const t = editTripId ? ov.trips.find((x) => x.id === editTripId) : null;
  tripFormPhotos = t ? tripPhotos(t) : [];
  const slot = $("#tripFormSlot");
  if (!slot) return;
  slot.innerHTML = `
    <form id="tripForm" class="card">
      <h2>${t ? "Editar viagem" : "Nova viagem única"}</h2>
      <p class="muted">Origem fixa: <strong>Santa Cecília (SC)</strong>. A viagem só aparece para os viajantes depois de salva.</p>
      <div id="tripFormMsg"></div>
      <div class="form-row">
        <div><label for="tDest">Destino</label><input id="tDest" required value="${esc(t ? t.destination : "")}" placeholder="Ex.: Beto Carrero"></div>
        <div><label for="tDestState">Estado do destino</label><input id="tDestState" value="${esc(t ? t.destinationState : "SC")}" maxlength="2"></div>
      </div>
      <div class="form-row">
        <div><label for="tDate">Data da viagem</label><input id="tDate" type="date" required value="${esc(t ? t.date : "")}"></div>
        <div><label for="tDepart">Horário de saída</label><input id="tDepart" type="time" required value="${esc(t ? t.departTime : "")}"></div>
      </div>
      <div class="form-row">
        <div><label for="tDuration">Duração (minutos)</label><input id="tDuration" type="number" min="30" max="2400" required value="${t ? t.durationMinutes : 180}"></div>
        <div><label for="tPrice">Preço (R$)</label><input id="tPrice" type="number" min="1" step="0.01" required value="${t ? (t.priceCents / 100).toFixed(2) : "270.00"}"></div>
      </div>
      <div class="form-row">
        <div><label for="tClass">Classe do ônibus</label><input id="tClass" value="${esc(t ? t.busClass : "Executivo")}" maxlength="30"></div>
        <div><label for="tSeats">Total de assentos</label><input id="tSeats" type="number" min="10" max="60" required value="${t ? t.totalSeats : 46}"></div>
      </div>
      <label for="tMin">Mínimo de pessoas para a viagem acontecer</label>
      <input id="tMin" type="number" min="1" max="60" required value="${t ? t.minPeople : 20}">
      <label for="tAmenities">O que o ônibus oferece (uma por linha, até 8)</label>
      <textarea id="tAmenities" rows="3" placeholder="Ar-condicionado&#10;Poltronas reclináveis&#10;Wi-Fi">${esc(t && t.amenities ? t.amenities.join("\n") : "")}</textarea>
      <label for="tDesc">Descrição e observações da viagem — como vai ser</label>
      <textarea id="tDesc" rows="4" maxlength="2000" placeholder="Conte como vai ser a viagem: embarque, paradas, o que está incluído...">${esc(t ? t.description || "" : "")}</textarea>
      <label for="tPhoto">Fotos da viagem (portfólio) — adicione várias fotos (máx. 10)</label>
      <input id="tPhoto" type="file" accept="image/jpeg,image/png,image/webp" multiple>
      <p class="small muted">Fotos JPG, PNG ou WebP, até 6 MB cada. A primeira foto é a capa da viagem (a que aparece no cartão). Toque em “Remover” para tirar uma foto do portfólio.</p>
      <div id="photoList" class="photo-list"></div>
      <label for="tPhotoUrl">Ou adicione uma foto por link (URL)</label>
      <div style="display:flex;gap:8px"><input id="tPhotoUrl" type="url" placeholder="https://..."><button type="button" class="btn small secondary" id="addPhotoUrlBtn" style="margin:0;white-space:nowrap">Adicionar</button></div>
      <br><button type="submit" class="btn">${t ? "Salvar alterações" : "Criar viagem"}</button>
      <button type="button" class="btn secondary" id="cancelTripForm">Cancelar</button>
    </form>`;
  if (typeof slot.scrollIntoView === "function") {
    try { slot.scrollIntoView({ behavior: "smooth", block: "start" }); } catch {}
  }
  $("#cancelTripForm").addEventListener("click", () => render());
  function updatePhotoList() {
    const list = $("#photoList");
    if (!list) return;
    list.innerHTML = tripFormPhotos.map((p, i) => `<div class="photo-item"><img src="${p}" alt="Foto ${i + 1} da viagem">${i === 0 ? `<span class="cover-tag">Capa</span>` : ""}<button type="button" class="btn small secondary" data-remove-photo="${i}">Remover</button></div>`).join("");
    list.querySelectorAll("[data-remove-photo]").forEach((b) => b.addEventListener("click", () => { tripFormPhotos.splice(Number(b.dataset.removePhoto), 1); updatePhotoList(); }));
  }
  updatePhotoList();
  $("#tPhoto").addEventListener("change", async (e) => {
    const files = Array.from(e.target.files || []);
    for (const file of files) {
      if (tripFormPhotos.length >= 10) { $("#tripFormMsg").innerHTML = alertHtml("O portfólio tem no máximo 10 fotos por viagem."); break; }
      try { const data = await processPhoto(file); if (data) tripFormPhotos.push(data); }
      catch (err) { $("#tripFormMsg").innerHTML = alertHtml(err.message); }
    }
    e.target.value = "";
    updatePhotoList();
  });
  $("#addPhotoUrlBtn").addEventListener("click", () => {
    const url = $("#tPhotoUrl").value.trim();
    if (!/^https?:\/\/.+/.test(url)) { $("#tripFormMsg").innerHTML = alertHtml("Informe um link de imagem válido (https://...)."); return; }
    if (tripFormPhotos.length >= 10) { $("#tripFormMsg").innerHTML = alertHtml("O portfólio tem no máximo 10 fotos por viagem."); return; }
    tripFormPhotos.push(url);
    $("#tPhotoUrl").value = "";
    updatePhotoList();
  });
  $("#tripForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const trip = {
      origin: ORIGIN, originState: ORIGIN_STATE,
      destination: $("#tDest").value, destinationState: $("#tDestState").value,
      date: $("#tDate").value, departTime: $("#tDepart").value,
      durationMinutes: $("#tDuration").value,
      priceCents: Math.round(Number($("#tPrice").value) * 100),
      busClass: $("#tClass").value, totalSeats: $("#tSeats").value, minPeople: $("#tMin").value,
      amenities: $("#tAmenities").value.split("\n").map((x) => x.trim()).filter(Boolean),
      description: $("#tDesc").value, photos: tripFormPhotos, imageUrl: tripFormPhotos[0] || null,
    };
    try {
      let r;
      if (t) r = await Api.adminUpdateTrip({ token: s.adminToken, tripId: t.id, trip });
      else r = await Api.adminCreateTrip({ token: s.adminToken, trip });
      if (r && r.photoWarnings && r.photoWarnings.length) pendingPhotoWarnings = r.photoWarnings;
      adminTab = "viagens";
      render();
    } catch (err) { $("#tripFormMsg").innerHTML = alertHtml(err.message); }
  });
}

/* ------------------------------ início ------------------------------ */
document.addEventListener("DOMContentLoaded", () => {
  render();
});
