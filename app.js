// ==========================
// Turnero PWA + Google Sheets + WhatsApp (Nivel 1)
// Compatible con TU index.html + TU styles.css
// ==========================

// CONFIG
const API_URL =
    "https://script.google.com/macros/s/AKfycbxrCsLk_XmgE2oVlv_59Jy4RPypdC1OfU7idiHyrk_QylC7MBOovoCO6q5u-2pyhroh/exec";
const WHATSAPP_PHONE = "5493834042015";

// Horarios (editables)
const START_HOUR = 9;     // 09:00
const END_HOUR = 18;      // 18:00
const INTERVAL_MIN = 30;  // 30 min

// DOM
const bookingDateEl = document.getElementById("booking-date");
const slotsContainerEl = document.getElementById("slots-container");
const refreshBtnEl = document.getElementById("refresh-btn");

const modalEl = document.getElementById("booking-modal");
const closeModalEl = document.querySelector(".close-modal");
const modalTimeDisplayEl = document.getElementById("modal-time-display");

const bookingFormEl = document.getElementById("booking-form");
const clientNameEl = document.getElementById("client-name");
const clientPhoneEl = document.getElementById("client-phone");
const submitBtnEl = document.getElementById("submit-btn");

const toastEl = document.getElementById("toast");
const loaderEl = document.getElementById("loader");

// Estado
let selectedTime = null; // HH:MM
let currentDate = null;  // YYYY-MM-DD
let isLoading = false;

// Helpers
function hoyISO() {
    const d = new Date();
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, "0");
    const dd = String(d.getDate()).padStart(2, "0");
    return `${yyyy}-${mm}-${dd}`;
}

function showLoader(show) {
    if (!loaderEl) return;
    loaderEl.classList.toggle("hidden", !show);
}

function toast(msg, type = "info") {
    if (!toastEl) return;
    toastEl.textContent = msg;
    toastEl.dataset.type = type;
    toastEl.classList.remove("hidden");

    clearTimeout(toastEl._t);
    toastEl._t = setTimeout(() => toastEl.classList.add("hidden"), 2800);
}

function escapeHtml(str) {
    return String(str ?? "")
        .replaceAll("&", "&amp;")
        .replaceAll("<", "&lt;")
        .replaceAll(">", "&gt;")
        .replaceAll('"', "&quot;")
        .replaceAll("'", "&#039;");
}

function buildTimeSlots() {
    const slots = [];
    for (let h = START_HOUR; h < END_HOUR; h++) {
        for (let m = 0; m < 60; m += INTERVAL_MIN) {
            const hh = String(h).padStart(2, "0");
            const mm = String(m).padStart(2, "0");
            slots.push(`${hh}:${mm}`);
        }
    }
    return slots;
}

// Modal (usa tu CSS: .modal.visible)
function openModal(time) {
    selectedTime = time;
    modalTimeDisplayEl.textContent = `🕒 Horario seleccionado: ${time}`;

    modalEl.classList.remove("hidden");
    modalEl.classList.add("visible");

    clientNameEl.focus();
}

function closeModal() {
    modalEl.classList.remove("visible");
    modalEl.classList.add("hidden");

    selectedTime = null;
    bookingFormEl.reset();
}

// ==========================
// API (Sheets)
// ==========================

// Guardar turno (POST) con no-cors (para evitar CORS)
async function crearTurnoEnSheets(turno) {
    await fetch(API_URL, {
        method: "POST",
        mode: "no-cors",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(turno),
    });
    return true;
}

// Listar turnos por día (GET) via JSONP (evita CORS)
function listarTurnosJSONP(fecha) {
    return new Promise((resolve, reject) => {
        const cb = `cb_${Date.now()}_${Math.floor(Math.random() * 9999)}`;

        window[cb] = (res) => {
            try {
                delete window[cb];
                script.remove();
                if (!res || !res.ok) return reject(new Error(res?.error || "Error al listar"));
                resolve(res.data || []);
            } catch (e) {
                reject(e);
            }
        };

        const script = document.createElement("script");
        script.src = `${API_URL}?date=${encodeURIComponent(fecha)}&callback=${cb}`;
        script.onerror = () => {
            delete window[cb];
            script.remove();
            reject(new Error("No se pudo cargar turnos"));
        };

        document.body.appendChild(script);
    });
}

// ==========================
// WhatsApp (Nivel 1)
// ==========================
function abrirWhatsApp(turno) {
    const msg = `Hola! Quiero reservar un turno:
📅 Fecha: ${turno.fecha}
🕒 Hora: ${turno.hora}
👤 Nombre: ${turno.nombre}
📞 Tel: ${turno.telefono}`;

    const url = `https://wa.me/${WHATSAPP_PHONE}?text=${encodeURIComponent(msg)}`;
    window.open(url, "_blank");
}

// ==========================
// Render (usa tu CSS: .slot-card, .slot-time, .slot-status, .btn-book, etc.)
// ==========================
function renderSlots({ slots, reservedMap }) {
    // reservedMap: Map("HH:MM" -> {nombre, telefono})
    slotsContainerEl.innerHTML = "";

    slots.forEach((time) => {
        const reserved = reservedMap.get(time);
        const isReserved = Boolean(reserved);

        const card = document.createElement("div");
        card.className = "slot-card";

        card.innerHTML = `
      <div class="slot-time">${escapeHtml(time)}</div>

      <div class="slot-info">
        <div class="slot-status ${isReserved ? "status-booked" : "status-available"}">
          ${isReserved ? "Ocupado" : "Disponible"}
        </div>
        ${isReserved
                ? `<div class="client-details">${escapeHtml(reserved.nombre || "")}${reserved.telefono ? " • " + escapeHtml(reserved.telefono) : ""}</div>`
                : ``
            }
      </div>

      ${isReserved
                ? `<button class="btn-delete" type="button" disabled>Reservado</button>`
                : `<button class="btn-book" type="button">Reservar</button>`
            }
    `;

        if (!isReserved) {
            card.querySelector(".btn-book").addEventListener("click", () => openModal(time));
        }

        slotsContainerEl.appendChild(card);
    });
}

// ==========================
// Main Flow
// ==========================
async function refreshDay() {
    if (isLoading) return;
    isLoading = true;
    showLoader(true);

    try {
        const date = bookingDateEl.value || hoyISO();
        currentDate = date;

        const slots = buildTimeSlots();
        const turnos = await listarTurnosJSONP(date);

        // Map hora -> {nombre, telefono}
        const reservedMap = new Map();
        for (const t of turnos) {
            const hora = String(t.hora || "").trim();
            if (!hora) continue;
            reservedMap.set(hora, {
                nombre: String(t.nombre || "").trim(),
                telefono: String(t.telefono || "").trim(),
            });
        }

        renderSlots({ slots, reservedMap });
    } catch (e) {
        console.error(e);
        toast("Error cargando turnos. Revisá Apps Script / hoja.", "error");
    } finally {
        showLoader(false);
        isLoading = false;
    }
}

// ==========================
// Eventos
// ==========================
bookingDateEl.addEventListener("change", refreshDay);
refreshBtnEl.addEventListener("click", refreshDay);

closeModalEl.addEventListener("click", closeModal);
modalEl.addEventListener("click", (e) => {
    if (e.target === modalEl) closeModal();
});

// Submit del modal (reservar)
bookingFormEl.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!selectedTime) return;

    const nombre = clientNameEl.value.trim();
    const telefono = clientPhoneEl.value.trim();

    if (!nombre || !telefono) {
        toast("Completá nombre y teléfono.", "error");
        return;
    }

    const turno = {
        fecha: currentDate || bookingDateEl.value || hoyISO(),
        hora: selectedTime,
        nombre,
        telefono,
        servicio: "",
        nota: "",
    };

    try {
        submitBtnEl.disabled = true;
        toast("Reservando turno...", "info");

        // Chequeo para evitar doble reserva (muy importante)
        const turnosHoy = await listarTurnosJSONP(turno.fecha);
        const existe = turnosHoy.some((t) => String(t.hora) === String(turno.hora));
        if (existe) {
            toast("Ese horario ya fue reservado. Elegí otro.", "error");
            submitBtnEl.disabled = false;
            closeModal();
            await refreshDay();
            return;
        }

        // Guardar en Sheets
        await crearTurnoEnSheets(turno);

        // Abrir WhatsApp con mensaje listo
        abrirWhatsApp(turno);

        toast("Turno guardado. Enviá el WhatsApp para confirmar ✅", "ok");
        closeModal();

        // Refrescar (puede tardar un poco en reflejarse en la Sheet)
        setTimeout(refreshDay, 1200);
    } catch (err) {
        console.error(err);
        toast("No se pudo reservar. Intentá de nuevo.", "error");
    } finally {
        submitBtnEl.disabled = false;
    }
});

// Init
document.addEventListener("DOMContentLoaded", async () => {
    if (!bookingDateEl.value) bookingDateEl.value = hoyISO();
    await refreshDay();

    // Auto refresh cada 30s (para el peluquero)
    setInterval(refreshDay, 30000);

    // Registrar service worker
    if ("serviceWorker" in navigator) {
        try {
            await navigator.serviceWorker.register("./service-worker.js");
        } catch (_) { }
    }
});
