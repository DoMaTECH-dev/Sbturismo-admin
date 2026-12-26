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
/* Fotos das viagens: no Firestore elas estão como caminho relativo ("images/...").
   No site do cliente isso resolve para Sbviagens/images/... (onde as fotos estão),
   mas no painel admin resolveria para Sbturismo-admin/images/... (que não tem
   quase nenhuma foto) — por isso as fotos não apareciam no painel. Resolve o
   caminho relativo para o endereço absoluto do site do cliente, onde estão
   todas as fotos. URLs absolutas (Storage, http) passam como estão. */
const CLIENT_PHOTOS_BASE = "https://domatech-dev.github.io/Sbviagens/";
function resolvePhotoUrl(u) {
  if (typeof u !== "string" || !u.trim()) return u;
  const s = u.trim();
  if (/^(https?:|data:|blob:|\/)/i.test(s)) return s;
  return CLIENT_PHOTOS_BASE + s.replace(/^\.?\//, "");
}
function tripPhotos(t) {
  const list = Array.isArray(t.photos) ? t.photos.filter((p) => typeof p === "string" && p.trim()) : [];
  if (list.length) return list.map(resolvePhotoUrl);
  return t.imageUrl ? [resolvePhotoUrl(t.imageUrl)] : [];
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
/* Link do grupo de WhatsApp: mora no documento PRIVADO da viagem
   (trips/{tripId}/private/whatsapp), fora do documento público que
   qualquer visitante lê. Só a dona escreve; só a dona e quem tem
   reserva na viagem leem (ver firestore.rules). No formulário a Sandra
   cola o link no mesmo campo de sempre. */
function fbWhatsappDocRef(tripId) {
  return fbDb.collection("trips").doc(tripId).collection("private").doc("whatsapp");
}
async function fbReadWhatsappGroupUrl(tripId, fallback) {
  try {
    const doc = await fbWhatsappDocRef(tripId).get();
    const url = doc.exists ? String((doc.data() || {}).whatsappGroupUrl || "") : "";
    if (/^https:\/\/(chat\.whatsapp\.com|wa\.me)\//.test(url)) return url;
  } catch (e) { console.warn("Não foi possível ler o link do grupo da viagem:", e); }
  /* Transição da migração: link antigo ainda no documento público. */
  return fallback || null;
}
async function fbWriteWhatsappGroupUrl(tripId, url) {
  if (url) await fbWhatsappDocRef(tripId).set({ whatsappGroupUrl: url });
  else await fbWhatsappDocRef(tripId).delete();
}
async function fbLoadAll() {
  const [tripsSnap, bookingsSnap, travelersSnap] = await Promise.all([
    fbDb.collection("trips").get(),
    fbDb.collection("bookings").get(),
    fbDb.collection("travelers").get(),
  ]);
  const trips = tripsSnap.docs.map(fbTripFromDoc);
  /* O formulário de edição mostra o link atual: busca no privado, com
     fallback pro link antigo do documento público (migração). */
  await Promise.all(trips.map(async (t) => {
    t.whatsappGroupUrl = await fbReadWhatsappGroupUrl(t.id, t.whatsappGroupUrl);
  }));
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
  /* O documento PÚBLICO da viagem nunca guarda o link do grupo: ele vai
     pro documento privado (fbWriteWhatsappGroupUrl). Como a gravação é
     set() do documento inteiro, tirar o campo aqui também remove um
     link antigo que ainda estivesse no público. */
  const { whatsappGroupUrl, ...rest } = t;
  return { ...rest, price: t.priceCents / 100 };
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
  /* Privado primeiro: se gravar o link falhar, nada foi publicado e o
     erro aparece na tela, sem perder o link. */
  await fbWriteWhatsappGroupUrl(t.id, t.whatsappGroupUrl);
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
  /* Privado primeiro, público depois: salvar a viagem migra o link pro
     documento privado e o set() sem o campo apaga o link antigo do
     documento público. Se o privado falhar, o público fica como estava
     e nenhum link se perde. */
  await fbWriteWhatsappGroupUrl(t.id, t.whatsappGroupUrl);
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
  batch.delete(fbWhatsappDocRef(tripId));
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
  t.whatsappGroupUrl = String(t.whatsappGroupUrl || "").trim() || null;
  if (t.whatsappGroupUrl && !/^https:\/\/(chat\.whatsapp\.com|wa\.me)\//.test(t.whatsappGroupUrl)) {
    throw new Error("O link do grupo precisa ser o convite do WhatsApp (https://chat.whatsapp.com/...).");
  }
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
  // à esquerda, ao lado do logo — sem o e-mail e sem o botão Sair aqui em cima.
  // Sair do painel continua lá embaixo, junto com "Ver site do cliente".
  const label = adminAuthed ? "Painel de administração" : "Área administrativa";
  nav.innerHTML = `<div class="glass-tabs"><span class="glass-lens" aria-hidden="true"></span><span class="glass-tab on" aria-label="${label}"><span class="glass-tab-icon"><svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 3.6-6.5 8-6.5s8 2.5 8 6.5z"/></svg></span><span class="glass-tab-label">${label}</span></span></div>`;
  const lens = nav.querySelector(".glass-lens");
  const on = nav.querySelector(".glass-tab.on");
  if (lens && on) { lens.style.left = (on.offsetLeft - 8) + "px"; lens.style.width = (on.offsetWidth + 16) + "px"; }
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
          ${t.imageUrl ? `<img class="trip-photo" src="${esc(t.imageUrl)}" alt="Foto de ${esc(t.destination)}">` : ""}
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
        ${t.imageUrl ? `<img class="trip-photo" src="${esc(t.imageUrl)}" alt="Foto de ${esc(t.destination)}">` : ""}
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
  return `<div class="table-scroll"><table><thead><tr><th>Cliente</th><th>Viagem</th><th>Assento</th><th>Valor</th><th>Pagamento / WhatsApp</th></tr></thead><tbody>
    ${list.map((b) => `<tr>
      <td data-label="Cliente">${esc(b.traveler.name)}<br><span class="small muted">${esc(b.traveler.phone)} · ${esc(b.traveler.email)}</span></td>
      <td data-label="Viagem">${b.trip ? esc(b.trip.destination) + " — " + fmtDate(b.trip.date) : "—"}</td>
      <td data-label="Assento">${esc(b.seat)}</td><td data-label="Valor">${money(b.amountCents)}</td>
      <td data-label="Pagamento / WhatsApp"><div class="pill-row"><span class="badge ${b.paymentStatus === "pago" ? "pago" : "pendente"}">${b.paymentStatus === "pago" ? "Pago" : "Pendente"}</span>${b.traveler.phone ? `<a class="badge wpp" href="${waLink(b.traveler.phone)}" target="_blank" rel="noopener">${WPP_ICON}WhatsApp</a>` : ""}</div></td>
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
          <p>Assento ${esc(b.seat)} · ${money(b.amountCents)}</p>
          <p><span class="badge ${b.paymentStatus === "pago" ? "pago" : "pendente"}">${b.paymentStatus === "pago" ? "Pago" : "Pendente"}</span></p>
          <div class="row-actions">
            <button type="button" class="btn small ${b.paymentStatus === "pago" ? "secondary" : "green"}" data-pay="${esc(b.id)}" data-status="${b.paymentStatus === "pago" ? "pendente" : "pago"}">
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


/* Quando o acesso do login passa: o formulário some, o ônibus fecha a
   porta e sai sem áudio e só então o painel abre. Erro de login não
   chama isto; se o vídeo falhar ou demorar, o tempo limite libera. */
function busDepart(next) {
  const form = document.querySelector("#adminLoginForm");
  if (form) form.classList.add("leaving");
  let done = false;
  const finish = () => { if (!done) { done = true; overlay.remove(); next(); } };
  const overlay = document.createElement("div");
  overlay.className = "bus-depart-overlay";
  overlay.innerHTML = '<video src="onibus-saida.mp4?v=20261226g" muted playsinline preload="auto" aria-label="Ônibus azul SB Turismo fechando a porta e saindo"></video>';
  document.body.appendChild(overlay);
  const video = overlay.querySelector("video");
  video.muted = true; video.volume = 0;
  try { video.currentTime = 1.2; } catch (e) {}
  video.playbackRate = 1.45;
  video.addEventListener("ended", finish, { once: true });
  video.addEventListener("error", finish, { once: true });
  const playPromise = video.play && video.play();
  if (playPromise && playPromise.catch) playPromise.catch(finish);
  setTimeout(finish, 7500);
}

function renderAdminLogin() {
  app.classList.add("login-screen");
  document.body.classList.add("login-page");
  // O login é a conta da dona — no modo Firebase, a conta do Firebase Auth;
  // no modo local, o acesso criado no primeiro acesso. Não há login de teste.
  app.innerHTML = `
    <div id="adminLoginMsg"></div>
    <div class="cartoon-bus" aria-hidden="true">
      <svg viewBox="0 -14 672 212" role="img" aria-label="Ônibus de turismo SB Turismo com passageiros em movimento">
      <defs>
        <linearGradient id="bodyG" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffa45e"/><stop offset=".22" stop-color="#f26d12"/><stop offset=".7" stop-color="#d9540a"/><stop offset="1" stop-color="#9c3a06"/></linearGradient>
        <linearGradient id="roofG" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffdcb8"/><stop offset="1" stop-color="#ff9a52" stop-opacity="0"/></linearGradient>
        <linearGradient id="sheen" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#000" stop-opacity=".3"/><stop offset=".12" stop-color="#fff" stop-opacity="0"/><stop offset=".45" stop-color="#fff" stop-opacity=".17"/><stop offset=".8" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".32"/></linearGradient>
        <linearGradient id="ao" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".4"/></linearGradient>
        <linearGradient id="tint" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#9bd8f5" stop-opacity=".45"/><stop offset=".55" stop-color="#1c3b52" stop-opacity=".2"/><stop offset="1" stop-color="#0a1a26" stop-opacity=".42"/></linearGradient>
        <linearGradient id="cabin" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#46606f"/><stop offset="1" stop-color="#16232d"/></linearGradient>
        <linearGradient id="ws" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#b4e0f7"/><stop offset=".5" stop-color="#4f87a8"/><stop offset="1" stop-color="#1d3a4e"/></linearGradient>
        <linearGradient id="curt" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#5c1f2c"/><stop offset=".5" stop-color="#8f3345"/><stop offset="1" stop-color="#5c1f2c"/></linearGradient>
        <radialGradient id="tire"><stop offset=".7" stop-color="#262f35"/><stop offset="1" stop-color="#05080a"/></radialGradient>
        <radialGradient id="alloy"><stop offset="0" stop-color="#fff"/><stop offset=".6" stop-color="#b9c4cb"/><stop offset="1" stop-color="#6d7a83"/></radialGradient>
        <radialGradient id="lens" cx=".4" cy=".4"><stop offset="0" stop-color="#fff"/><stop offset=".5" stop-color="#fff2b0"/><stop offset="1" stop-color="#c9a227"/></radialGradient>
        <!-- iluminação dos rostos e corpos -->
        <radialGradient id="faceL" cx=".35" cy=".3" r=".7"><stop offset="0" stop-color="#fff" stop-opacity=".32"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>
        <linearGradient id="faceD" x1="0" y1="0" x2="1" y2="0"><stop offset=".45" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".3"/></linearGradient>
        <linearGradient id="chinD" x1="0" y1="0" x2="0" y2="1"><stop offset=".6" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".22"/></linearGradient>
        <linearGradient id="shade" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#fff" stop-opacity=".14"/><stop offset=".55" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".35"/></linearGradient>
        <linearGradient id="seatG" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#46698a"/><stop offset="1" stop-color="#1f3850"/></linearGradient>
        <clipPath id="w1"><rect x="44" y="46" width="88" height="86" rx="8"/></clipPath>
        <clipPath id="w2"><rect x="140" y="46" width="88" height="86" rx="8"/></clipPath>
        <clipPath id="w3"><rect x="236" y="46" width="88" height="86" rx="8"/></clipPath>
        <clipPath id="w4"><rect x="332" y="46" width="88" height="86" rx="8"/></clipPath>
        <clipPath id="ws-clip"><path d="M480 32 H532 Q556 38 562 70 L568 126 H480 Z"/></clipPath>
        <clipPath id="archclip"><rect x="0" y="0" width="620" height="170"/></clipPath>
      
        <!-- PASSAGEIRO REALISTA -->
        <g id="p"><g class="body">
          <path style="display:var(--lh,none);fill:var(--hair)" d="M-12 -40 C-15 -58 15 -58 12 -40 L15 -4 Q0 0 -15 -4Z"/>
          <path d="M-23 3 C-23 -12 -14 -19 -5 -21 L5 -21 C14 -19 23 -12 23 3Z" style="fill:var(--shirt)"/>
          <path d="M-23 3 C-23 -12 -14 -19 -5 -21 L5 -21 C14 -19 23 -12 23 3Z" fill="url(#shade)"/>
          <path d="M-13 -3 Q-9 -10 -11 -17 M11 -2 Q8 -9 12 -15 M-3 2 Q-1 -6 -4 -12" stroke="#000" stroke-opacity=".16" stroke-width="1.2" fill="none" stroke-linecap="round"/>
          <path d="M-5 -29 L5 -29 L5.4 -19.5 Q0 -14 -5.4 -19.5Z" style="fill:var(--skin)"/>
          <path d="M-5 -29 L5 -29 L5 -24 Q0 -21 -5 -24Z" fill="#000" opacity=".25"/>
          <path d="M-6.5 -20.5 L0 -13 L6.5 -20.5" stroke="#000" stroke-opacity=".25" stroke-width="1.2" fill="none"/>
          <path d="M-15 -18 L12 3" stroke="#1d242a" stroke-width="3.6" opacity=".88"/><rect x="-1" y="-8" width="5" height="4" rx="1" fill="#b8c2c9" transform="rotate(32 1 -6)"/>
          <g class="head">
            <ellipse cx="-9.4" cy="-37" rx="2" ry="3.3" style="fill:var(--skin)"/><ellipse cx="9.4" cy="-37" rx="2" ry="3.3" style="fill:var(--skin)"/>
            <path d="M-9.2 -39 C-9.6 -51 9.6 -51 9.2 -39 C9 -33 6.2 -27.5 0 -26.6 C-6.2 -27.5 -9 -33 -9.2 -39Z" style="fill:var(--skin)"/>
            <path d="M-9.2 -39 C-9.6 -51 9.6 -51 9.2 -39 C9 -33 6.2 -27.5 0 -26.6 C-6.2 -27.5 -9 -33 -9.2 -39Z" fill="url(#faceD)"/>
            <path d="M-9.2 -39 C-9.6 -51 9.6 -51 9.2 -39 C9 -33 6.2 -27.5 0 -26.6 C-6.2 -27.5 -9 -33 -9.2 -39Z" fill="url(#chinD)"/>
            <ellipse cx="-3" cy="-40" rx="7" ry="8" fill="url(#faceL)"/>
            <g style="transform:translateX(var(--fx,0px)) scaleX(var(--fs,1))"><circle cx="-5.6" cy="-33" r="2.6" fill="#ff7b7b" opacity=".16"/><circle cx="5.6" cy="-33" r="2.6" fill="#ff7b7b" opacity=".16"/>
            <ellipse cx="-3.9" cy="-38" rx="2.5" ry="1.6" fill="#f3efe8"/><ellipse cx="3.9" cy="-38" rx="2.5" ry="1.6" fill="#f3efe8"/>
            <g class="pupil"><circle cx="-3.9" cy="-38" r="1.25" fill="#3a2415"/><circle cx="3.9" cy="-38" r="1.25" fill="#3a2415"/><circle cx="-3.9" cy="-38" r=".55" fill="#000"/><circle cx="3.9" cy="-38" r=".55" fill="#000"/><circle cx="-3.4" cy="-38.5" r=".35" fill="#fff"/><circle cx="4.4" cy="-38.5" r=".35" fill="#fff"/></g>
            <g class="lid" stroke="#1b100a" stroke-width=".8" fill="none" stroke-linecap="round"><path d="M-6.5 -38.6 Q-3.9 -40.4 -1.4 -38.6"/><path d="M1.4 -38.6 Q3.9 -40.4 6.5 -38.6"/></g>
            <path d="M-7 -41.6 q3 -1.6 5.6 -.2 M1.4 -41.8 q3 -1.4 5.6 .2" stroke-width="1.1" fill="none" stroke-linecap="round" style="stroke:var(--hair)"/>
            <path d="M.2 -38 q-1.8 4 -.8 5 q1.2 1 2.2 0" stroke="#000" stroke-opacity=".3" fill="none" stroke-width=".9" stroke-linecap="round"/>
            <path d="M-3.2 -30.4 Q0 -31.6 3.2 -30.4 Q0 -29.4 -3.2 -30.4Z" fill="#9c4137"/><path d="M-3 -30.2 Q0 -27.4 3 -30.2 Q0 -29.8 -3 -30.2Z" fill="#b95749"/></g>
            <path d="M-10.2 -40 C-12.6 -57 12.6 -57 10.2 -40 C9.6 -45 6.5 -48.5 0 -48.6 C-6.5 -48.5 -9.6 -45 -10.2 -40Z" style="fill:var(--hair)"/>
            <path d="M-10.2 -40 C-12.6 -57 12.6 -57 10.2 -40 C9.6 -45 6.5 -48.5 0 -48.6 C-6.5 -48.5 -9.6 -45 -10.2 -40Z" fill="url(#faceD)"/>
            <path d="M-6 -51 Q0 -54.4 6 -50.4 M-8 -47 Q-3 -51 2 -50" stroke="#fff" stroke-opacity=".26" fill="none" stroke-width="1.2" stroke-linecap="round"/>
            <g style="display:var(--gl,none);transform:translateX(var(--fx,0px)) scaleX(var(--fs,1))" fill="#bfe6ff" fill-opacity=".14" stroke="#111" stroke-width=".9"><circle cx="-3.9" cy="-38" r="3.7"/><circle cx="3.9" cy="-38" r="3.7"/><path d="M-0.2 -38.4 H0.2 M-7.6 -38 L-10 -39 M7.6 -38 L10 -39" fill="none"/></g>
            <g style="display:var(--cap,none)"><path d="M-10.8 -44 C-10 -58 10 -58 10.8 -44Z" style="fill:var(--capc)"/><path d="M-10.8 -44 C-10 -58 10 -58 10.8 -44Z" fill="url(#faceD)"/><path d="M-11.5 -44 H13 Q17 -43 13 -41.2 H-11.5Z" fill="#000" opacity=".5"/></g>
          </g>
        </g></g>
        <!-- passageiro acenando -->
        <g id="pw"><use href="#p"/>
          <g class="body"><g>
            <g class="fore">
              <path d="M20.4 -3 L19.6 -30 Q22 -32.4 24.6 -30 L27.6 -3 Q24 1.5 20.4 -3Z" style="fill:var(--skin)"/>
              <path d="M20.4 -3 L19.6 -30 Q22 -32.4 24.6 -30 L27.6 -3 Q24 1.5 20.4 -3Z" fill="url(#faceD)"/>
              <path d="M22 -9 L22.2 -24" stroke="#000" stroke-opacity=".1" stroke-width="1.2" stroke-linecap="round"/>
              <g class="hand">
                <path d="M18.2 -34 Q18 -40.6 22 -41 Q26 -40.6 25.8 -34 Q25.2 -31 22 -30.6 Q18.8 -31 18.2 -34Z" style="fill:var(--skin)"/>
                <path d="M18.2 -34 Q18 -40.6 22 -41 Q26 -40.6 25.8 -34 Q25.2 -31 22 -30.6 Q18.8 -31 18.2 -34Z" fill="url(#faceD)"/>
                <g class="fing" stroke-linecap="round" fill="none" style="stroke:var(--skin)">
                  <path d="M19.4 -39.6 L18.2 -47" stroke-width="1.9"/><path d="M21.2 -40.6 L21 -48.6" stroke-width="2"/><path d="M23 -40.6 L23.7 -47.8" stroke-width="1.9"/><path d="M24.8 -39.4 L26.5 -45.4" stroke-width="1.6"/><path d="M18.6 -35 L15.2 -39.8" stroke-width="2.3"/>
                </g>
                <path d="M19 -38 H25 M19.6 -36 H24.8" stroke="#000" stroke-opacity=".1" stroke-width=".7"/>
              </g>
            </g>
            <path d="M17 -15 L24 -3" stroke-width="8.4" stroke-linecap="round" style="stroke:var(--shirt)"/>
            <path d="M17 -15 L24 -3" stroke-width="8.4" stroke-linecap="round" stroke="#000" stroke-opacity=".16"/>
            <path d="M15.5 -17 L22.6 -4.6" stroke="#fff" stroke-opacity=".12" stroke-width="2" stroke-linecap="round"/>
          </g></g>
        </g>
        <!-- PASSAGEIROS DE PERFIL (sentados virados pra frente) -->
        <g id="ptorso">
          <path d="M-12 3 C-13 -8 -11 -17 -5 -21 L4 -21.5 C9.6 -19 11.6 -10 10.6 3Z" style="fill:var(--shirt)"/>
          <path d="M-12 3 C-13 -8 -11 -17 -5 -21 L4 -21.5 C9.6 -19 11.6 -10 10.6 3Z" fill="url(#shade)"/>
          <path d="M-6 -19 C0 -23 6.4 -20 7.4 -12 L7 3 H-6.6 C-8 -6 -8 -14 -6 -19Z" fill="#000" opacity=".12"/>
          <path d="M-3 -2 Q-1 -8 -4 -14 M4 -4 Q3 -9 5 -13" stroke="#000" stroke-opacity=".16" stroke-width="1.1" fill="none" stroke-linecap="round"/>
          <path d="M-5.4 -29 L2.6 -29 L5 -19.5 L-4.4 -19.5Z" style="fill:var(--skin)"/><path d="M-5.4 -29 L2.6 -29 L3 -24 L-5 -24Z" fill="#000" opacity=".22"/>
          <path d="M-5 -21 Q0 -17 5.4 -20.6" stroke="#000" stroke-opacity=".25" fill="none" stroke-width="1.1"/>
          <path d="M-6 -20 L9 1" stroke="#1d242a" stroke-width="3.4" opacity=".88"/>
          <path style="display:var(--lh,none);fill:var(--hair)" d="M-10 -42 C-13.4 -33 -12 -15 -7 -6 L1 -9 C-2 -17 -2.6 -30 -3 -39Z"/>
        </g>
        <g id="pp"><g class="body"><use href="#ptorso"/>
          <g class="headp">
            <path d="M-8 -40 C-9 -50 4 -52.5 8 -46.5 C9.4 -44.4 9.4 -42.4 9.6 -40.6 L10.2 -38.8 L12.8 -34.6 L10.6 -33.4 L10.9 -32.2 L10.1 -31 L10.5 -29.6 L9.2 -28 Q9.6 -25.4 6.4 -24.8 Q0.6 -24 -3.4 -26.4 Q-8.2 -30.4 -8.6 -36 Z" style="fill:var(--skin)"/>
            <path d="M-8 -40 C-9 -50 4 -52.5 8 -46.5 C9.4 -44.4 9.4 -42.4 9.6 -40.6 L10.2 -38.8 L12.8 -34.6 L10.6 -33.4 L10.9 -32.2 L10.1 -31 L10.5 -29.6 L9.2 -28 Q9.6 -25.4 6.4 -24.8 Q0.6 -24 -3.4 -26.4 Q-8.2 -30.4 -8.6 -36 Z" fill="url(#chinD)"/>
            <ellipse cx="-8" cy="-38" rx="7" ry="9" fill="url(#faceL)"/>
            <ellipse cx="-1.6" cy="-35.6" rx="2.2" ry="3.4" style="fill:var(--skin)"/><path d="M-2.4 -37.4 Q-.6 -36.4 -1.8 -33.6" stroke="#000" stroke-opacity=".3" fill="none" stroke-width=".8"/>
            <circle cx="5" cy="-32.6" r="2.4" fill="#ff7b7b" opacity=".16"/>
            <g class="lid"><ellipse cx="5.8" cy="-39.4" rx="1.9" ry="1.15" fill="#f3efe8"/><circle cx="6.6" cy="-39.4" r="1" fill="#3a2415"/><circle cx="6.8" cy="-39.4" r=".45" fill="#000"/><path d="M3.6 -40.3 Q5.8 -41.5 8 -40" stroke="#1b100a" stroke-width=".8" fill="none" stroke-linecap="round"/></g>
            <path d="M3.2 -42.2 Q6.2 -43.6 9 -42.2" stroke-width="1.1" fill="none" stroke-linecap="round" style="stroke:var(--hair)"/>
            <path d="M10 -38 L12 -34.8 L10.4 -34" stroke="#000" stroke-opacity=".22" fill="none" stroke-width=".7"/>
            <path d="M10.6 -31.4 L8.4 -30.4 L10.3 -29.7Z" fill="#a84a3f"/><path d="M9.8 -30.4 L7.6 -30.2" stroke="#7a2f27" stroke-width=".8" stroke-linecap="round"/>
            <path d="M9.4 -46.2 C6 -53.6 -9 -53 -9.4 -40 C-9.6 -36 -8.8 -33.6 -7.6 -32.6 L-5.6 -36 C-4.8 -41 -1 -44.4 3.2 -45.6 C5.6 -46 7.6 -46.2 9.4 -46.2Z" style="fill:var(--hair)"/>
            <path d="M-5 -50.4 Q1 -53.4 6.6 -50.4" stroke="#fff" stroke-opacity=".26" fill="none" stroke-width="1.2" stroke-linecap="round"/>
            <g style="display:var(--gl,none)" fill="#bfe6ff" fill-opacity=".14" stroke="#111" stroke-width=".9"><ellipse cx="6" cy="-39.2" rx="3" ry="3.2"/><path d="M3 -39.4 L-1.8 -38.6" fill="none"/></g>
            <g style="display:var(--cap,none)"><path d="M-9.8 -45 C-9.4 -58 7 -59.6 9.8 -47.6 L9.8 -44.8Z" style="fill:var(--capc)"/><path d="M8 -48 L17 -45.6 Q18.4 -44.4 16.6 -43.8 L8.6 -44.4Z" style="fill:var(--capc)"/><path d="M8 -48 L17 -45.6 Q18.4 -44.4 16.6 -43.8 L8.6 -44.4Z" fill="#000" opacity=".28"/></g>
          </g>
        </g></g>
        <g id="pwv"><g class="body"><use href="#ptorso"/>
          <g transform="translate(1 0)"><g class="head">
            <ellipse cx="-9.4" cy="-37" rx="2" ry="3.3" style="fill:var(--skin)"/><ellipse cx="9.4" cy="-37" rx="2" ry="3.3" style="fill:var(--skin)"/>
            <path d="M-9.2 -39 C-9.6 -51 9.6 -51 9.2 -39 C9 -33 6.2 -27.5 0 -26.6 C-6.2 -27.5 -9 -33 -9.2 -39Z" style="fill:var(--skin)"/>
            <path d="M-9.2 -39 C-9.6 -51 9.6 -51 9.2 -39 C9 -33 6.2 -27.5 0 -26.6 C-6.2 -27.5 -9 -33 -9.2 -39Z" fill="url(#faceD)"/>
            <path d="M-9.2 -39 C-9.6 -51 9.6 -51 9.2 -39 C9 -33 6.2 -27.5 0 -26.6 C-6.2 -27.5 -9 -33 -9.2 -39Z" fill="url(#chinD)"/>
            <ellipse cx="-3" cy="-40" rx="7" ry="8" fill="url(#faceL)"/>
            <g style="transform:translateX(var(--fx,0px)) scaleX(var(--fs,1))"><circle cx="-5.6" cy="-33" r="2.6" fill="#ff7b7b" opacity=".16"/><circle cx="5.6" cy="-33" r="2.6" fill="#ff7b7b" opacity=".16"/>
            <ellipse cx="-3.9" cy="-38" rx="2.5" ry="1.6" fill="#f3efe8"/><ellipse cx="3.9" cy="-38" rx="2.5" ry="1.6" fill="#f3efe8"/>
            <g class="pupil"><circle cx="-3.9" cy="-38" r="1.25" fill="#3a2415"/><circle cx="3.9" cy="-38" r="1.25" fill="#3a2415"/><circle cx="-3.9" cy="-38" r=".55" fill="#000"/><circle cx="3.9" cy="-38" r=".55" fill="#000"/><circle cx="-3.4" cy="-38.5" r=".35" fill="#fff"/><circle cx="4.4" cy="-38.5" r=".35" fill="#fff"/></g>
            <g class="lid" stroke="#1b100a" stroke-width=".8" fill="none" stroke-linecap="round"><path d="M-6.5 -38.6 Q-3.9 -40.4 -1.4 -38.6"/><path d="M1.4 -38.6 Q3.9 -40.4 6.5 -38.6"/></g>
            <path d="M-7 -41.6 q3 -1.6 5.6 -.2 M1.4 -41.8 q3 -1.4 5.6 .2" stroke-width="1.1" fill="none" stroke-linecap="round" style="stroke:var(--hair)"/>
            <path d="M.2 -38 q-1.8 4 -.8 5 q1.2 1 2.2 0" stroke="#000" stroke-opacity=".3" fill="none" stroke-width=".9" stroke-linecap="round"/>
            <path d="M-3.2 -30.4 Q0 -31.6 3.2 -30.4 Q0 -29.4 -3.2 -30.4Z" fill="#9c4137"/><path d="M-3 -30.2 Q0 -27.4 3 -30.2 Q0 -29.8 -3 -30.2Z" fill="#b95749"/></g>
            <path d="M-10.2 -40 C-12.6 -57 12.6 -57 10.2 -40 C9.6 -45 6.5 -48.5 0 -48.6 C-6.5 -48.5 -9.6 -45 -10.2 -40Z" style="fill:var(--hair)"/>
            <path d="M-10.2 -40 C-12.6 -57 12.6 -57 10.2 -40 C9.6 -45 6.5 -48.5 0 -48.6 C-6.5 -48.5 -9.6 -45 -10.2 -40Z" fill="url(#faceD)"/>
            <path d="M-6 -51 Q0 -54.4 6 -50.4 M-8 -47 Q-3 -51 2 -50" stroke="#fff" stroke-opacity=".26" fill="none" stroke-width="1.2" stroke-linecap="round"/>
            <g style="display:var(--gl,none);transform:translateX(var(--fx,0px)) scaleX(var(--fs,1))" fill="#bfe6ff" fill-opacity=".14" stroke="#111" stroke-width=".9"><circle cx="-3.9" cy="-38" r="3.7"/><circle cx="3.9" cy="-38" r="3.7"/><path d="M-0.2 -38.4 H0.2 M-7.6 -38 L-10 -39 M7.6 -38 L10 -39" fill="none"/></g>
            <g style="display:var(--cap,none)"><path d="M-10.8 -44 C-10 -58 10 -58 10.8 -44Z" style="fill:var(--capc)"/><path d="M-10.8 -44 C-10 -58 10 -58 10.8 -44Z" fill="url(#faceD)"/><path d="M-11.5 -44 H13 Q17 -43 13 -41.2 H-11.5Z" fill="#000" opacity=".5"/></g>
          </g></g>
          <g transform="translate(-6 0)"><g class="fore">
              <path d="M20.4 -3 L19.6 -30 Q22 -32.4 24.6 -30 L27.6 -3 Q24 1.5 20.4 -3Z" style="fill:var(--skin)"/>
              <path d="M20.4 -3 L19.6 -30 Q22 -32.4 24.6 -30 L27.6 -3 Q24 1.5 20.4 -3Z" fill="url(#faceD)"/>
              <path d="M22 -9 L22.2 -24" stroke="#000" stroke-opacity=".1" stroke-width="1.2" stroke-linecap="round"/>
              <g class="hand">
                <path d="M18.2 -34 Q18 -40.6 22 -41 Q26 -40.6 25.8 -34 Q25.2 -31 22 -30.6 Q18.8 -31 18.2 -34Z" style="fill:var(--skin)"/>
                <path d="M18.2 -34 Q18 -40.6 22 -41 Q26 -40.6 25.8 -34 Q25.2 -31 22 -30.6 Q18.8 -31 18.2 -34Z" fill="url(#faceD)"/>
                <g class="fing" stroke-linecap="round" fill="none" style="stroke:var(--skin)">
                  <path d="M19.4 -39.6 L18.2 -47" stroke-width="1.9"/><path d="M21.2 -40.6 L21 -48.6" stroke-width="2"/><path d="M23 -40.6 L23.7 -47.8" stroke-width="1.9"/><path d="M24.8 -39.4 L26.5 -45.4" stroke-width="1.6"/><path d="M18.6 -35 L15.2 -39.8" stroke-width="2.3"/>
                </g>
                <path d="M19 -38 H25 M19.6 -36 H24.8" stroke="#000" stroke-opacity=".1" stroke-width=".7"/>
              </g>
            </g>
            <path d="M8 -16 L24 -3" stroke-width="8.4" stroke-linecap="round" style="stroke:var(--shirt)"/>
            <path d="M8 -16 L24 -3" stroke-width="8.4" stroke-linecap="round" stroke="#000" stroke-opacity=".16"/>
            <path d="M6.5 -18 L22 -5" stroke="#fff" stroke-opacity=".12" stroke-width="2" stroke-linecap="round"/></g>
        </g></g>
        <g id="seatb">
          <rect x="-21" y="-20" width="10" height="40" rx="5" fill="url(#seatG)"/>
          <rect x="-22" y="-36" width="11" height="17" rx="5.5" fill="url(#seatG)"/>
          <rect x="-21.2" y="-34.5" width="3" height="13" rx="1.5" fill="#fff" opacity=".2"/>
        </g>
        <g id="seatf">
          <rect x="-20" y="-1" width="38" height="22" rx="4" fill="#1b3147"/>
          <rect x="17" y="-16" width="14" height="42" rx="6" fill="url(#seatG)"/>
          <rect x="17.8" y="-15" width="5" height="12" rx="2.5" fill="#f2f4f6" opacity=".92"/>
          <rect x="26" y="-14" width="3" height="36" rx="1.5" fill="#000" opacity=".22"/>
        </g>
        <g id="seat">
          <rect x="-16" y="-14" width="32" height="32" rx="9" fill="url(#seatG)"/>
          <rect x="-16" y="-14" width="32" height="7" rx="3.5" fill="#6d93b5" opacity=".7"/>
          <rect x="-13" y="-13" width="26" height="12" rx="3" fill="#f2f4f6" opacity=".92"/>
          <path d="M-13 -1 H13" stroke="#000" stroke-opacity=".2"/>
          <path d="M-10 8 H10" stroke="#0e1d2b" stroke-width=".9" stroke-dasharray="2 2" opacity=".7"/>
        </g>
        <g id="shine"><g class="shine" fill="#fff"><path d="M18 0 L38 0 L8 86 L-12 86Z" opacity=".35"/><path d="M48 0 L56 0 L24 86 L16 86Z" opacity=".25"/></g></g>
        <g id="win">
          <rect width="88" height="86" fill="url(#cabin)"/>
          <rect width="88" height="6" fill="#0d1a22"/><rect x="8" y="2" width="72" height="1.6" rx=".8" fill="#fff8d6" opacity=".7"/>
          <rect x="6" y="6" width="76" height="3" fill="#d6dde2" opacity=".18"/><g fill="#27384a"><rect x="9" y="10" width="24" height="11" rx="4"/><rect x="40" y="11" width="15" height="10" rx="3.5"/><rect x="62" y="10" width="19" height="11" rx="4"/></g><rect y="22" width="88" height="2.5" fill="#d6dde2" opacity=".22"/>
          <g fill="#1a2c3a"><rect x="12" y="62" width="14" height="24" rx="6"/><rect x="62" y="62" width="14" height="24" rx="6"/></g>
          <path d="M0 6 H15 Q19 46 13 86 H0Z" fill="url(#curt)" opacity=".92"/><path d="M88 6 H78 Q75 46 80 86 H88Z" fill="url(#curt)" opacity=".92"/>
        </g>
      
        <linearGradient id="tint2" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8fd0f0" stop-opacity=".42"/><stop offset=".5" stop-color="#14283a" stop-opacity=".42"/><stop offset="1" stop-color="#02080d" stop-opacity=".62"/></linearGradient>
        <linearGradient id="wedge" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#6c9cba"/><stop offset=".5" stop-color="#1e3646"/><stop offset="1" stop-color="#0a141b"/></linearGradient>
        <clipPath id="c1"><rect x="40" y="36" width="76" height="68" rx="7"/></clipPath><clipPath id="c2"><rect x="122" y="36" width="76" height="68" rx="7"/></clipPath><clipPath id="c3"><rect x="204" y="36" width="76" height="68" rx="7"/></clipPath><clipPath id="c4"><rect x="286" y="36" width="76" height="68" rx="7"/></clipPath><clipPath id="c5"><rect x="368" y="36" width="76" height="68" rx="7"/></clipPath>
        <clipPath id="dr"><path d="M526 36 H588 Q606 38 612 64 L626 114 H526Z"/></clipPath>
        <clipPath id="arch2"><rect x="0" y="0" width="700" height="172"/></clipPath>
        <g id="win2"><rect width="76" height="68" fill="url(#cabin)"/><rect width="76" height="5" fill="#0d1a22"/><rect x="8" y="1.5" width="60" height="1.4" rx=".7" fill="#fff8d6" opacity=".7"/>
          <g fill="#27384a"><rect x="6" y="7" width="20" height="9" rx="3.5"/><rect x="33" y="8" width="13" height="8" rx="3"/><rect x="52" y="7" width="17" height="9" rx="3.5"/></g><rect y="17" width="76" height="2" fill="#d6dde2" opacity=".22"/>
          <path d="M0 5 H11 Q15 34 10 68 H0Z" fill="url(#curt)" opacity=".92"/><path d="M76 5 H66 Q63 34 68 68 H76Z" fill="url(#curt)" opacity=".92"/></g>
        <g id="shine2"><g class="shine" fill="#fff"><path d="M16 0 L34 0 L8 68 L-10 68Z" opacity=".32"/><path d="M44 0 L50 0 L24 68 L18 68Z" opacity=".22"/></g></g>
      </defs>
      <ellipse cx="334" cy="191" rx="330" ry="6" fill="#000" opacity=".42"/>
      <g fill="#d8dde0"><circle class="puff" cx="14" cy="172" r="6" style="--d:0s"/><circle class="puff" cx="14" cy="172" r="5" style="--d:.8s"/><circle class="puff" cx="14" cy="172" r="7" style="--d:1.6s"/></g>
      <g class="sway"><g class="chassis">
        <path d="M14 172 L14 30 Q14 12 38 12 H596 Q626 12 634 46 L646 118 Q652 150 640 172 Z" fill="url(#bodyG)" stroke="#8a3406" stroke-width="2"/>
        <path d="M38 13 H596 Q624 13 632 46 L636 70 Q320 38 16 44 L16 30 Q16 13 38 13Z" fill="url(#roofG)" opacity=".7"/>
        <path d="M14 172 L14 30 Q14 12 38 12 H596 Q626 12 634 46 L646 118 Q652 150 640 172 Z" fill="url(#sheen)"/><rect x="14" y="146" width="630" height="26" fill="url(#ao)"/>
        <!-- teto -->
        <rect x="210" y="2" width="190" height="11" rx="5" fill="#e9eef1" stroke="#9aa6ad"/><rect x="222" y="5" width="166" height="2" fill="#b8c3c9"/><rect x="420" y="4" width="34" height="9" rx="3" fill="#dfe5e8" stroke="#9aa6ad"/>
        <path d="M100 12 L92 -8" stroke="#333" stroke-width="1.6"/><circle cx="92" cy="-8" r="1.8" fill="#333"/>
        <g fill="#ffb347" stroke="#8a3406" stroke-width=".6"><circle cx="60" cy="20" r="2"/><circle cx="150" cy="20" r="2"/><circle cx="250" cy="20" r="2"/><circle cx="350" cy="20" r="2"/><circle cx="450" cy="20" r="2"/><circle cx="560" cy="20" r="2"/></g>
        <rect x="540" y="17" width="52" height="11" rx="2" fill="#0c1319" stroke="#444"/><text x="566" y="25.4" text-anchor="middle" font-family="system-ui,Arial,sans-serif" font-weight="800" font-size="6.4" letter-spacing=".8" fill="#ffb347">SB TURISMO</text>
      
        <!-- faixa do nome -->
        <rect x="14" y="109" width="630" height="2" fill="#fff" opacity=".85"/>
        <path d="M14 112 H644 L648 134 H14Z" fill="#0b3a45"/><rect x="14" y="134" width="634" height="2" fill="#fff" opacity=".7"/>
        <g stroke="#fff" stroke-width="2" stroke-linecap="round" opacity=".9"><path d="M168 118 H232"/><path d="M156 123 H232"/><path d="M168 128 H232"/></g>
        <text x="340" y="129.5" text-anchor="middle" font-family="system-ui,Arial,sans-serif" font-style="italic" font-weight="900" font-size="18" letter-spacing="3" fill="#fff">SB TURISMO</text>
      
        <!-- janelas contínuas -->
        <rect x="36" y="32" width="414" height="76" rx="9" fill="#0b1318"/>
        <g clip-path="url(#c1)"><g transform="translate(40 36)"><use href="#win2"/></g><g transform="translate(60 98) scale(.9)" style="--skin:#e9b48b;--shirt:#4f8bd6;--hair:#3b2314;--d:0s;--t:1.9s;--lt:4.2s"><use href="#seatb"/><use href="#pwv"/><use href="#seatf"/></g><g transform="translate(98 98) scale(.9)" style="--skin:#b9784f;--shirt:#c0392b;--hair:#1a0f08;--lh:inline;--d:0.5s;--t:2.2s;--lt:3.6s"><use href="#seatb"/><use href="#pp"/><use href="#seatf"/></g><rect x="40" y="36" width="76" height="68" fill="url(#tint2)"/><use href="#shine2" transform="translate(40 36)"/></g>
        <g clip-path="url(#c2)"><g transform="translate(122 36)"><use href="#win2"/></g><g transform="translate(144 98) scale(.9)" style="--skin:#f1c6a0;--shirt:#e0b000;--hair:#7a4a22;--gl:inline;--d:0.9s;--t:2s;--lt:3.9s"><use href="#seatb"/><use href="#pp"/><use href="#seatf"/></g><g transform="translate(182 98) scale(.9)" style="--skin:#8d5a3b;--shirt:#2f9e44;--hair:#0e0805;--d:0.3s;--t:1.8s;--lt:4.6s"><use href="#seatb"/><use href="#pp"/><use href="#seatf"/></g><rect x="122" y="36" width="76" height="68" fill="url(#tint2)"/><use href="#shine2" transform="translate(122 36)"/></g>
        <g clip-path="url(#c3)"><g transform="translate(204 36)"><use href="#win2"/></g><g transform="translate(222 98) scale(.9)" style="--skin:#d39a72;--shirt:#e67e22;--hair:#2a1a10;--cap:inline;--capc:#1f4e8c;--d:0.2s;--t:2s;--lt:3.8s"><use href="#seatb"/><use href="#pp"/><use href="#seatf"/></g><g transform="translate(250 98) scale(.9)" style="--skin:#e6ad84;--shirt:#8e44ad;--hair:#5a3820;--lh:inline;--d:0.7s;--t:2.1s;--lt:3.3s"><use href="#seatb"/><use href="#pwv"/><use href="#seatf"/></g><rect x="204" y="36" width="76" height="68" fill="url(#tint2)"/><use href="#shine2" transform="translate(204 36)"/></g>
        <g clip-path="url(#c4)"><g transform="translate(286 36)"><use href="#win2"/></g><g transform="translate(308 98) scale(.9)" style="--skin:#c98a5e;--shirt:#16a085;--hair:#111;--d:1.1s;--t:2.1s;--lt:4.1s"><use href="#seatb"/><use href="#pp"/><use href="#seatf"/></g><rect x="286" y="36" width="76" height="68" fill="url(#tint2)"/><use href="#shine2" transform="translate(286 36)"/></g>
        <g clip-path="url(#c5)"><g transform="translate(368 36)"><use href="#win2"/></g><g transform="translate(392 98) scale(.9)" style="--skin:#f0c9a4;--shirt:#34495e;--hair:#8a5a2b;--lh:inline;--d:0.6s;--t:1.9s;--lt:3.7s"><use href="#seatb"/><use href="#pp"/><use href="#seatf"/></g><g transform="translate(430 98) scale(.9)" style="--skin:#9c6a48;--shirt:#d35400;--hair:#0d0d0d;--gl:inline;--d:0.4s;--t:2.2s;--lt:4.4s"><use href="#seatb"/><use href="#pp"/><use href="#seatf"/></g><rect x="368" y="36" width="76" height="68" fill="url(#tint2)"/><use href="#shine2" transform="translate(368 36)"/></g>
        <rect x="36" y="32" width="414" height="76" rx="9" fill="none" stroke="#c9d2d8" stroke-width="2"/>
      
        <!-- porta -->
        <rect x="452" y="30" width="62" height="98" rx="5" fill="#e0600e" stroke="#8a3406" stroke-width="1.5"/>
        <rect x="458" y="36" width="24" height="84" rx="3" fill="#0f1b23"/><rect x="484" y="36" width="24" height="84" rx="3" fill="#0f1b23"/>
        <rect x="458" y="36" width="24" height="84" rx="3" fill="url(#tint2)"/><rect x="484" y="36" width="24" height="84" rx="3" fill="url(#tint2)"/>
        <path d="M468 36 L476 36 L460 120 L458 120 L458 100Z" fill="#fff" opacity=".26"/><path d="M494 36 L502 36 L486 120 L484 120 L484 100Z" fill="#fff" opacity=".2"/>
        <rect x="480" y="76" width="2.4" height="16" rx="1" fill="#c9d2d8"/><rect x="484" y="76" width="2.4" height="16" rx="1" fill="#c9d2d8"/><rect x="458" y="122" width="50" height="4" fill="#222"/>
      
        <!-- para-brisa e motorista -->
        <path d="M526 36 H588 Q606 38 612 64 L626 114 H526Z" fill="url(#wedge)"/>
        <g clip-path="url(#dr)"><rect x="526" y="30" width="110" height="90" fill="#0a141b" opacity=".4"/>
          <g transform="translate(568 110) scale(.95)" style="--skin:#e0a67a;--shirt:#14323f;--hair:#222;--d:.4s;--t:2.4s;--lt:5s"><use href="#pp"/></g>
          <ellipse cx="594" cy="100" rx="10" ry="3.2" fill="#0a0a0a" opacity=".9" transform="rotate(-28 594 100)"/>
          <path d="M540 36 L560 36 L536 114 L526 114Z" fill="#fff" opacity=".26"/></g>
        <path d="M526 36 H588 Q606 38 612 64 L626 114 H526Z" fill="none" stroke="#1d2226" stroke-width="3"/>
        <rect x="516" y="56" width="3" height="16" fill="#333"/><rect x="518" y="50" width="10" height="28" rx="4" fill="#1b1f22"/><rect x="519.5" y="52" width="7" height="24" rx="3" fill="#6d8fa6" opacity=".55"/>
      
        <!-- frente -->
        <path d="M644 118 L668 108 L668 152 L644 144Z" fill="#fff3b0" class="beam" opacity=".4"/>
        <rect x="626" y="122" width="22" height="26" rx="8" fill="#15191c" stroke="#9aa6ad" stroke-width="1.2"/>
        <circle cx="637" cy="132" r="7" fill="url(#lens)"/><circle cx="637" cy="132" r="4.2" fill="none" stroke="#a07a00" stroke-width=".8"/><circle cx="635" cy="130" r="1.4" fill="#fff"/>
        <rect x="629" y="142" width="16" height="2.6" rx="1.3" fill="#fff"/><circle cx="634" cy="156" r="3" fill="#ffe9a0" stroke="#7a5a00" stroke-width=".8"/>
        <g stroke="#222" stroke-width="1.1"><path d="M612 150 H624 M612 154 H624 M612 158 H624"/></g>
        <rect x="590" y="162" width="56" height="10" rx="4" fill="#2b3237"/><rect x="14" y="162" width="40" height="10" rx="4" fill="#2b3237"/>
        <rect x="14" y="98" width="6" height="30" rx="2" fill="#c1121f"/><rect x="14" y="112" width="6" height="6" rx="2" fill="#ffd1d1" opacity=".7"/>
      
        <!-- traseira: venezianas do motor + bagageiros -->
        <rect x="26" y="126" width="58" height="42" rx="4" fill="#150e0a"/><g stroke="#e8590c" stroke-opacity=".85" stroke-width="1.6"><path d="M30 128 V166"/><path d="M34 128 V166"/><path d="M38 128 V166"/><path d="M42 128 V166"/><path d="M46 128 V166"/><path d="M50 128 V166"/><path d="M54 128 V166"/><path d="M58 128 V166"/><path d="M62 128 V166"/><path d="M66 128 V166"/><path d="M70 128 V166"/><path d="M74 128 V166"/><path d="M78 128 V166"/><path d="M82 128 V166"/></g>
        <g fill="none" stroke="#7a2c05" stroke-width="1.4"><rect x="246" y="140" width="94" height="28" rx="3"/><rect x="346" y="140" width="94" height="28" rx="3"/></g>
        <g fill="#c9d2d8" stroke="#6e7a82" stroke-width=".6"><rect x="256" y="152" width="12" height="3" rx="1.4"/><rect x="418" y="152" width="12" height="3" rx="1.4"/></g>
        <path d="M14 170 H640" stroke="#6e2905" stroke-width="3"/>
      </g>
      
      <!-- rodas: eixo dianteiro e dois eixos traseiros -->
      <g clip-path="url(#arch2)"><circle cx="138" cy="166" r="30" fill="#0a0e11"/><circle cx="200" cy="166" r="30" fill="#0a0e11"/><circle cx="530" cy="166" r="30" fill="#0a0e11"/></g>
      <g fill="none" stroke="#1a1d20" stroke-width="3"><path d="M108 169 A30 30 0 0 1 168 169"/><path d="M170 169 A30 30 0 0 1 230 169"/><path d="M500 169 A30 30 0 0 1 560 169"/></g>
      <g fill="none" stroke="#e4eaee" stroke-opacity=".45" stroke-width="1"><path d="M106 167 A32 32 0 0 1 170 167"/><path d="M168 167 A32 32 0 0 1 232 167"/><path d="M498 167 A32 32 0 0 1 562 167"/></g>
      <g transform="translate(138 166) scale(.78)"><g class="wheel"><circle r="31" fill="url(#tire)"/><circle r="30" fill="none" stroke="#000" stroke-width="2.4" stroke-dasharray="3 4" opacity=".5"/><circle r="22.5" fill="#11181d"/><circle r="22" fill="none" stroke="#fff" stroke-opacity=".1"/><circle r="17" fill="url(#alloy)"/>
        <g stroke="#6d7a83" stroke-width="2.6"><line x1="-16" y1="0" x2="16" y2="0"/><line x1="0" y1="-16" x2="0" y2="16"/><line x1="-11" y1="-11" x2="11" y2="11"/><line x1="-11" y1="11" x2="11" y2="-11"/></g>
        <circle r="7" fill="#303940"/><g fill="#cfd8de"><circle cx="0" cy="-4.8" r="1.1"/><circle cx="4.2" cy="-2.4" r="1.1"/><circle cx="4.2" cy="2.4" r="1.1"/><circle cx="0" cy="4.8" r="1.1"/><circle cx="-4.2" cy="2.4" r="1.1"/><circle cx="-4.2" cy="-2.4" r="1.1"/></g></g></g>
      <g transform="translate(200 166) scale(.78)"><g class="wheel"><circle r="31" fill="url(#tire)"/><circle r="30" fill="none" stroke="#000" stroke-width="2.4" stroke-dasharray="3 4" opacity=".5"/><circle r="22.5" fill="#11181d"/><circle r="22" fill="none" stroke="#fff" stroke-opacity=".1"/><circle r="17" fill="url(#alloy)"/>
        <g stroke="#6d7a83" stroke-width="2.6"><line x1="-16" y1="0" x2="16" y2="0"/><line x1="0" y1="-16" x2="0" y2="16"/><line x1="-11" y1="-11" x2="11" y2="11"/><line x1="-11" y1="11" x2="11" y2="-11"/></g>
        <circle r="7" fill="#303940"/><g fill="#cfd8de"><circle cx="0" cy="-4.8" r="1.1"/><circle cx="4.2" cy="-2.4" r="1.1"/><circle cx="4.2" cy="2.4" r="1.1"/><circle cx="0" cy="4.8" r="1.1"/><circle cx="-4.2" cy="2.4" r="1.1"/><circle cx="-4.2" cy="-2.4" r="1.1"/></g></g></g>
      <g transform="translate(530 166) scale(.78)"><g class="wheel"><circle r="31" fill="url(#tire)"/><circle r="30" fill="none" stroke="#000" stroke-width="2.4" stroke-dasharray="3 4" opacity=".5"/><circle r="22.5" fill="#11181d"/><circle r="22" fill="none" stroke="#fff" stroke-opacity=".1"/><circle r="17" fill="url(#alloy)"/>
        <g stroke="#6d7a83" stroke-width="2.6"><line x1="-16" y1="0" x2="16" y2="0"/><line x1="0" y1="-16" x2="0" y2="16"/><line x1="-11" y1="-11" x2="11" y2="11"/><line x1="-11" y1="11" x2="11" y2="-11"/></g>
        <circle r="7" fill="#303940"/><g fill="#cfd8de"><circle cx="0" cy="-4.8" r="1.1"/><circle cx="4.2" cy="-2.4" r="1.1"/><circle cx="4.2" cy="2.4" r="1.1"/><circle cx="0" cy="4.8" r="1.1"/><circle cx="-4.2" cy="2.4" r="1.1"/><circle cx="-4.2" cy="-2.4" r="1.1"/></g></g></g>
      </g>
      <g fill="#c4bba9"><circle class="puff" cx="108" cy="188" r="8" style="--d:.2s"/><circle class="puff" cx="108" cy="188" r="6" style="--d:1.1s"/><circle class="puff" cx="496" cy="188" r="8" style="--d:.6s"/></g>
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
      <label for="tGroup">Link do grupo do WhatsApp da viagem (opcional)</label>
      <input id="tGroup" type="url" placeholder="https://chat.whatsapp.com/..." value="${esc(t ? t.whatsappGroupUrl || "" : "")}">
      <p class="small muted">Cole aqui o link de convite do grupo do WhatsApp desta viagem. Os viajantes com reserva veem o botão "Grupo do WhatsApp" em "Minhas viagens" e entram direto no grupo.</p>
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
    list.innerHTML = tripFormPhotos.map((p, i) => `<div class="photo-item"><img src="${esc(p)}" alt="Foto ${i + 1} da viagem">${i === 0 ? `<span class="cover-tag">Capa</span>` : ""}<button type="button" class="btn small secondary" data-remove-photo="${i}">Remover</button></div>`).join("");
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
      description: $("#tDesc").value, whatsappGroupUrl: ($("#tGroup").value || "").trim() || null, photos: tripFormPhotos, imageUrl: tripFormPhotos[0] || null,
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
