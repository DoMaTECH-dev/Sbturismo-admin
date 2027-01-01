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
    id: b.id, code: b.code, tripId: b.tripId, accountId: b.accountId || null, seat: b.seat,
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

/* Excluir TODOS os viajantes de UMA viagem (depois que ela acaba):
   apaga só as reservas (bookings) ligadas a esta viagem — inclusive
   registros cancelados dela — e libera os assentos no documento da
   viagem (takenSeats/busTakenSeats/seatNames/confirmedCount zerados,
   passengerUids vazio: ninguém mantém acesso ao rastreio/grupo por
   esta viagem) e apaga o rastreio ao vivo dela. NÃO apaga a viagem,
   NÃO apaga outras viagens/reservas e NÃO apaga as contas/cadastros
   dos viajantes (travelers), que podem viajar de novo. */
async function fbAdminDeleteTripTravelers({ tripId }) {
  fbAdminOrThrow();
  const ref = fbDb.collection("trips").doc(tripId);
  const snap = await ref.get();
  if (!snap.exists) throw new Error("Viagem não encontrada.");
  const bs = await fbDb.collection("bookings").where("tripId", "==", tripId).get();
  const docs = bs.docs;
  /* Lotes de até 400 exclusões (limite do Firestore é 500 por lote);
     o documento da viagem é atualizado no último lote, junto com o
     rastreio, para os assentos só liberarem com as reservas apagadas. */
  for (let i = 0; i < docs.length; i += 400) {
    const batch = fbDb.batch();
    docs.slice(i, i + 400).forEach((d) => batch.delete(d.ref));
    if (i + 400 >= docs.length) {
      batch.update(ref, {
        takenSeats: [], busTakenSeats: { "1": [], "2": [] }, seatNames: {},
        confirmedCount: 0, passengerUids: [],
      });
      batch.delete(ref.collection("tracking").doc("live"));
    }
    await batch.commit();
  }
  if (!docs.length) {
    const batch = fbDb.batch();
    batch.update(ref, {
      takenSeats: [], busTakenSeats: { "1": [], "2": [] }, seatNames: {},
      confirmedCount: 0, passengerUids: [],
    });
    batch.delete(ref.collection("tracking").doc("live"));
    await batch.commit();
  }
  return { ok: true, deletedBookings: docs.length };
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
  async adminDeleteTripTravelers({ token: tok, tripId }) {
    if (FB) return fbAdminDeleteTripTravelers({ tripId });
    const db = requireAdmin(dbOrThrow(tok));
    const trip = db.trips.find((t) => t.id === tripId);
    if (!trip) throw new Error("Viagem não encontrada.");
    const before = db.bookings.length;
    db.bookings = db.bookings.filter((b) => b.tripId !== tripId);
    trip.takenSeats = []; trip.busTakenSeats = { "1": [], "2": [] };
    trip.seatNames = {}; trip.confirmedCount = 0; trip.passengerUids = [];
    saveDb(db);
    return { ok: true, deletedBookings: before - db.bookings.length };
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


/* Viajantes organizados por viagem: usa as reservas (bookings) para saber
   quem vai em cada viagem. Cadastro duplicado da mesma pessoa não vira
   linha repetida na mesma viagem; se ela tiver mais de um assento, os
   assentos aparecem juntos na mesma linha. Quem só tem cadastro e ainda
   não reservou fica numa seção separada, sem sumir da tela. */
let viajantesSelectedTrip = null;
let viajantesDeleteInfo = null; // viagem aberta no detalhe (para o botão de excluir)
let viajantesNotice = ""; // aviso de sucesso após excluir os viajantes de uma viagem
function closeDeleteTravelersModal() {
  const modal = document.querySelector(".confirm-overlay");
  if (modal) modal.remove();
  document.removeEventListener("keydown", deleteTravelersEsc);
}
function deleteTravelersEsc(event) { if (event.key === "Escape") closeDeleteTravelersModal(); }
function openDeleteTravelersModal(info) {
  closeDeleteTravelersModal();
  const route = `${info.origin || "Santa Cecília (SC)"} → ${info.destination || "Viagem"}`;
  const when = `${info.date ? fmtDate(info.date) : "Data não informada"}${info.departTime ? " · " + info.departTime : ""}`;
  const overlay = document.createElement("div");
  overlay.className = "confirm-overlay";
  overlay.innerHTML = `<div class="confirm-modal" role="alertdialog" aria-modal="true" aria-labelledby="deleteTravelersTitle">
    <h2 id="deleteTravelersTitle">Excluir todos os viajantes desta viagem?</h2>
    <p><strong>${esc(route)}</strong><br>${esc(when)}</p>
    <p>Serão excluídas <strong>${info.people} ${info.people === 1 ? "pessoa" : "pessoas"}</strong> (${info.bookings} ${info.bookings === 1 ? "reserva/assento" : "reservas/assentos"}) <strong>só desta viagem</strong>, e os assentos ficam livres. A viagem continua existindo, as outras viagens não mudam e o cadastro das pessoas não é apagado.</p>
    <p><strong>Isso não pode ser desfeito.</strong> Para confirmar, digite <strong>EXCLUIR</strong> abaixo:</p>
    <input id="deleteTravelersConfirmInput" type="text" autocomplete="off" autocapitalize="characters" placeholder="EXCLUIR" aria-label="Digite EXCLUIR para confirmar">
    <div id="deleteTravelersMsg"></div>
    <div class="confirm-actions">
      <button type="button" class="btn secondary" data-delete-travelers-cancel>Cancelar</button>
      <button type="button" class="btn danger" data-delete-travelers-confirm disabled>Excluir todos os viajantes</button>
    </div>
  </div>`;
  document.body.appendChild(overlay);
  document.addEventListener("keydown", deleteTravelersEsc);
  const input = overlay.querySelector("#deleteTravelersConfirmInput");
  const confirmBtn = overlay.querySelector("[data-delete-travelers-confirm]");
  const cancelBtn = overlay.querySelector("[data-delete-travelers-cancel]");
  input.addEventListener("input", () => { confirmBtn.disabled = input.value.trim().toUpperCase() !== "EXCLUIR"; });
  cancelBtn.addEventListener("click", closeDeleteTravelersModal);
  overlay.addEventListener("click", (event) => { if (event.target === overlay) closeDeleteTravelersModal(); });
  confirmBtn.addEventListener("click", async () => {
    confirmBtn.disabled = true; cancelBtn.disabled = true; input.disabled = true;
    confirmBtn.textContent = "Excluindo…";
    try {
      const s = getSession();
      const r = await Api.adminDeleteTripTravelers({ token: s.adminToken, tripId: info.tripId });
      closeDeleteTravelersModal();
      viajantesNotice = `Viajantes de ${route} (${when}) excluídos: ${r.deletedBookings} ${r.deletedBookings === 1 ? "reserva apagada" : "reservas apagadas"} e assentos liberados. A viagem continua existindo.`;
      render();
    } catch (err) {
      overlay.querySelector("#deleteTravelersMsg").innerHTML = alertHtml(err.message || "Não foi possível excluir. Tente de novo.");
      confirmBtn.disabled = false; cancelBtn.disabled = false; input.disabled = false;
      confirmBtn.textContent = "Excluir todos os viajantes";
    }
  });
  input.focus();
}
function normKey(v) { return String(v || "").trim().toLowerCase().replace(/\D/g, ""); }
function travelerIdentityKey(t, accountId) {
  if (accountId) return "conta:" + accountId;
  const cpf = normKey(t && t.cpf); if (cpf) return "cpf:" + cpf;
  const email = String((t && t.email) || "").trim().toLowerCase(); if (email) return "email:" + email;
  const phone = normKey(t && t.phone); const name = String((t && t.name) || "").trim().toLowerCase();
  return "pessoa:" + name + "|" + phone;
}
function mergeTravelerData(base, extra) {
  const out = { ...(base || {}) };
  ["name","email","phone","cpf","birthDate"].forEach((k) => { if (!out[k] && extra && extra[k]) out[k] = extra[k]; });
  return out;
}
function travelersByTrip(trips, bookings, travelers) {
  const accountsById = {}, accountsByEmail = {};
  (travelers || []).forEach((a) => {
    if (a.id) accountsById[a.id] = a;
    const email = String(a.email || "").trim().toLowerCase();
    if (email && !accountsByEmail[email]) accountsByEmail[email] = a;
  });
  const groups = new Map();
  (trips || []).slice().sort((a,b) => String(a.date||"").localeCompare(String(b.date||"")) || String(a.departTime||"").localeCompare(String(b.departTime||"")))
    .forEach((t) => groups.set(t.id, { trip: t, people: new Map(), bookings: 0 }));
  const bookedAccountIds = new Set(), bookedEmails = new Set();
  (bookings || []).filter((b) => !b.cancelled).forEach((b) => {
    let group = groups.get(b.tripId);
    if (!group) {
      const fallbackTrip = b.trip ? { id: b.tripId, origin: "Santa Cecília (SC)", destination: b.trip.destination, date: b.trip.date, departTime: b.trip.departTime } : { id: b.tripId || "sem-viagem", origin: "", destination: "Viagem não encontrada", date: "", departTime: "" };
      group = { trip: fallbackTrip, people: new Map(), bookings: 0 };
      groups.set(group.trip.id, group);
    }
    const account = (b.accountId && accountsById[b.accountId]) || accountsByEmail[String((b.traveler||{}).email||"").trim().toLowerCase()] || null;
    if (b.accountId) bookedAccountIds.add(b.accountId);
    if (account && account.id) bookedAccountIds.add(account.id);
    const email = String(((b.traveler||{}).email || (account||{}).email || "")).trim().toLowerCase();
    if (email) bookedEmails.add(email);
    const personData = mergeTravelerData(b.traveler || {}, account || {});
    const key = travelerIdentityKey(personData, b.accountId || (account && account.id));
    let person = group.people.get(key);
    if (!person) { person = { ...personData, seats: [], paid: 0, pending: 0, bookings: 0 }; group.people.set(key, person); }
    else Object.assign(person, mergeTravelerData(person, personData));
    if (b.seat !== undefined && b.seat !== null && b.seat !== "") person.seats.push(b.seat);
    person.bookings += 1;
    if (b.paymentStatus === "pago") person.paid += 1; else person.pending += 1;
    group.bookings += 1;
  });
  const semReservaMap = new Map();
  (travelers || []).forEach((a) => {
    const email = String(a.email || "").trim().toLowerCase();
    if ((a.id && bookedAccountIds.has(a.id)) || (email && bookedEmails.has(email))) return;
    const key = travelerIdentityKey(a, null);
    const current = semReservaMap.get(key);
    semReservaMap.set(key, current ? mergeTravelerData(current, a) : { ...a });
  });
  return { groups: [...groups.values()], semReserva: [...semReservaMap.values()].sort((a,b)=>String(a.name||"").localeCompare(String(b.name||""),"pt-BR")) };
}
function travelerRows(people, withTripInfo) {
  const list = people.slice().sort((a,b)=>String(a.name||"").localeCompare(String(b.name||""),"pt-BR"));
  if (!list.length) return `<p class="muted">Nenhuma pessoa nesta viagem ainda.</p>`;
  return `<div class="table-scroll"><table><thead><tr><th>Nome</th>${withTripInfo ? "<th>Assento</th>" : ""}<th>E-mail</th><th>Telefone</th><th>CPF</th>${withTripInfo ? "<th>Pagamento</th>" : ""}</tr></thead><tbody>
    ${list.map((a) => `<tr><td data-label="Nome"><strong>${esc(a.name || "—")}</strong>${a.bookings > 1 ? `<br><span class="small muted">${a.bookings} reservas nesta viagem</span>` : ""}</td>${withTripInfo ? `<td data-label="Assento">${a.seats && a.seats.length ? esc(a.seats.slice().sort((x,y)=>(Number(x)||0)-(Number(y)||0)).join(", ")) : "—"}</td>` : ""}<td data-label="E-mail">${esc(a.email || "—")}</td><td data-label="Telefone">${esc(a.phone || "—")}</td><td data-label="CPF">${esc(a.cpf || "—")}</td>${withTripInfo ? `<td data-label="Pagamento"><div class="pill-row">${a.paid ? `<span class="badge pago">Pago${a.paid > 1 ? " ×" + a.paid : ""}</span>` : ""}${a.pending ? `<span class="badge pendente">Pendente${a.pending > 1 ? " ×" + a.pending : ""}</span>` : ""}</div></td>` : ""}</tr>`).join("")}
    </tbody></table></div>`;
}
function renderTravelersByTrip(trips, bookings, travelers) {
  const { groups, semReserva } = travelersByTrip(trips, bookings, travelers);
  if (!groups.length && !semReserva.length) return `<div class="card"><p>Nenhum viajante cadastrado ainda.</p></div>`;
  if (viajantesSelectedTrip === "sem-reserva") {
    return `<button type="button" class="btn small secondary" data-viajantes-back>← Voltar para as viagens</button>
      <section class="card"><h2>Cadastrados sem reserva</h2>
      <p class="muted">${semReserva.length} ${semReserva.length === 1 ? "pessoa cadastrada" : "pessoas cadastradas"} ainda sem viagem reservada.</p>
      ${travelerRows(semReserva, false)}</section>`;
  }
  const selected = groups.find((g) => g.trip.id === viajantesSelectedTrip);
  if (selected) {
    const people = [...selected.people.values()];
    const paid = people.reduce((n,a)=>n+(a.paid||0),0), pending = people.reduce((n,a)=>n+(a.pending||0),0);
    viajantesDeleteInfo = { tripId: selected.trip.id, origin: selected.trip.origin, destination: selected.trip.destination, date: selected.trip.date, departTime: selected.trip.departTime, people: people.length, bookings: selected.bookings };
    return `<button type="button" class="btn small secondary" data-viajantes-back>← Voltar para as viagens</button>
      ${viajantesNotice ? alertHtml(viajantesNotice, "ok") : ""}
      <section class="card">
        <h2>${esc(selected.trip.origin || "Santa Cecília (SC)")} → ${esc(selected.trip.destination || "Viagem")}</h2>
        <p class="muted">${selected.trip.date ? fmtDate(selected.trip.date) : "Data não informada"}${selected.trip.departTime ? " · " + esc(selected.trip.departTime) : ""} · <strong>${people.length} ${people.length === 1 ? "pessoa" : "pessoas"}</strong> · ${selected.bookings} ${selected.bookings === 1 ? "reserva/assento" : "reservas/assentos"} · ${paid} pago(s) · ${pending} pendente(s)</p>
        ${travelerRows(people, true)}
        ${selected.bookings ? `<div class="delete-travelers-zone">
          <p class="small muted">Quando a viagem acabar, exclua os viajantes dela aqui. Só as reservas desta viagem são apagadas e os assentos liberam; a viagem e o cadastro das pessoas continuam.</p>
          <button type="button" class="btn danger" data-delete-trip-travelers>Excluir todos os viajantes desta viagem</button>
        </div>` : ""}
      </section>`;
  }
  viajantesDeleteInfo = null;
  viajantesSelectedTrip = null;
  return (viajantesNotice ? alertHtml(viajantesNotice, "ok") : "") + `<p class="muted" style="text-align:center"><strong>Toque numa viagem/cidade para ver todos os nomes de quem vai nela.</strong></p>` +
    groups.map((g) => {
      const people = [...g.people.values()];
      const paid = people.reduce((n,a)=>n+(a.paid||0),0), pending = people.reduce((n,a)=>n+(a.pending||0),0);
      return `<article class="card clickable" data-viajantes-trip="${esc(g.trip.id)}" role="button" tabindex="0" aria-label="Ver viajantes de ${esc(g.trip.destination || "viagem")}">
        ${g.trip.imageUrl ? `<img class="trip-photo" src="${esc(g.trip.imageUrl)}" alt="Foto de ${esc(g.trip.destination || "viagem")}">` : ""}
        <div class="route">${esc(g.trip.origin || "Santa Cecília (SC)")} → ${esc(g.trip.destination || "Viagem")}</div>
        <p class="muted">${g.trip.date ? fmtDate(g.trip.date) : "Data não informada"}${g.trip.departTime ? " · " + esc(g.trip.departTime) : ""}</p>
        <p><strong>${people.length} ${people.length === 1 ? "pessoa" : "pessoas"}</strong> · ${g.bookings} ${g.bookings === 1 ? "reserva/assento" : "reservas/assentos"} · ${paid} pago(s) · ${pending} pendente(s)</p>
        <button type="button" class="btn small" data-viajantes-trip="${esc(g.trip.id)}">Ver nomes desta viagem</button>
      </article>`;
    }).join("") +
    (semReserva.length ? `<article class="card clickable" data-viajantes-trip="sem-reserva" role="button" tabindex="0">
        <div class="route">Cadastrados sem reserva</div>
        <p><strong>${semReserva.length} ${semReserva.length === 1 ? "pessoa" : "pessoas"}</strong> ainda sem viagem reservada</p>
        <button type="button" class="btn small secondary" data-viajantes-trip="sem-reserva">Ver nomes</button>
      </article>` : "");
}
function bindTravelersByTrip() {
  app.querySelectorAll("[data-viajantes-trip]").forEach((el) => {
    const open = (event) => { event.stopPropagation(); viajantesSelectedTrip = el.dataset.viajantesTrip; render(); };
    el.addEventListener("click", open);
    el.addEventListener("keydown", (event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); open(event); } });
  });
  app.querySelectorAll("[data-viajantes-back]").forEach((el) => el.addEventListener("click", () => { viajantesSelectedTrip = null; viajantesNotice = ""; render(); }));
  app.querySelectorAll("[data-delete-trip-travelers]").forEach((el) => el.addEventListener("click", () => { if (viajantesDeleteInfo) openDeleteTravelersModal(viajantesDeleteInfo); }));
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
    body = renderTravelersByTrip(trips, bookings, travelers);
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
  app.querySelectorAll("[data-tab]").forEach((b) => b.addEventListener("click", () => { adminTab = b.dataset.tab; adminDetail = null; viajantesSelectedTrip = null; render(); }));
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
  bindTravelersByTrip();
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
    return `<h2>Viajantes por viagem</h2>` + renderTravelersByTrip(trips, bookings, travelers);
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


/* Quando o acesso do login passa: fumaça atrás do ônibus, ele arranca
   para a frente e só então o painel abre. */
   
function busDepart(next) {
  const entrada = document.querySelector("#busVideo");
  const saida = document.querySelector("#busVideoSaida");
  const form = document.querySelector("#adminLoginForm");
  if (form) form.classList.add("leaving");
  if (!saida) return next();
  let done = false;
  const finish = () => { if (!done) { done = true; next(); } };
  saida.loop = false;
  saida.onended = finish;
  saida.onerror = finish;
  const tocar = () => {
    saida.classList.add("bus-video-on");
    if (entrada) entrada.classList.add("bus-video-off");
    saida.play().catch(finish);
  };
  if (saida.readyState >= 3) tocar();
  else { saida.addEventListener("canplay", tocar, { once: true }); saida.load(); }
  setTimeout(finish, 5600);
}

function renderAdminLogin() {
  app.classList.add("login-screen");
  document.body.classList.add("login-page");
  // O login é a conta da dona — no modo Firebase, a conta do Firebase Auth;
  // no modo local, o acesso criado no primeiro acesso. Não há login de teste.
  app.innerHTML = `
    <div id="adminLoginMsg"></div>
    <div class="cartoon-bus" aria-hidden="true"><video id="busVideo" src="onibus-entrada.webm?v=20270101a" autoplay muted playsinline preload="auto"></video><video id="busVideoSaida" class="bus-video-saida" src="onibus-saida.webm?v=20270101a" muted playsinline preload="auto"></video></div>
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
      <p class="login-foot">SB Turismo — painel administrativo<br>Copyright 2026 Todos os direitos reservados<br><strong>Desenvolvido por <a class="wa-link" href="https://wa.me/5549991001798" target="_blank" rel="noopener">MaDo-Tech</a></strong></p>
    </form>`;
  const busVideo = $("#busVideo");
  if (busVideo) {
    busVideo.loop = false;
    busVideo.addEventListener("ended", () => { busVideo.loop = false; busVideo.pause(); });
  }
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
