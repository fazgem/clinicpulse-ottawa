/**
 * ClinicPulse Ottawa page object. Buttons, forms, the local demo agent, and
 * the Open Agentic Web actions all call App.page so they share one set of rules.
 */
import {
  CLINICS,
  DATA_NOTICE,
  ORIGINS,
  TRAVEL_MODES,
  VISIT_REASONS,
  clinicIds,
  haversineKm,
  liveBusyness,
  predictWait,
  trafficFactor,
  winterSurgeFactor,
} from "./clinics.js";
import { nearestOpenPharmacy } from "./pharmacies.js";

const REPORTS_KEY = "clinicpulse-wait-reports-v1";
const HANDOFF_KEY = "clinicpulse-last-handoff-v1";

/**
 * Shared page state and operations for ClinicPulse Ottawa.
 */
export class App {
  static page = null;

  /**
   * Build the page object once.
   *
   * :return: The shared page object.
   */
  static boot() {
    if (!App.page) {
      App.page = new ClinicPulsePage();
    }
    return App.page;
  }

  /**
   * Catalog ids for action schemas.
   *
   * :return: Clinic ids.
   */
  static catalogIds() {
    return clinicIds();
  }
}

/**
 * Live page state, routing, map, and human-in-the-loop consent.
 */
class ClinicPulsePage {
  constructor() {
    this.version = 1;
    this.originId = "barrhaven";
    this.origin = { ...ORIGINS.barrhaven, source: "preset" };
    this.mode = "transit";
    this.reason = "mild";
    this.reports = this.loadReports();
    this.lastRoute = null;
    this.lastHandoff = this.loadHandoff();
    this.map = null;
    this.markers = [];
    this.routeLine = null;
    this.originMarker = null;
    this.audit = [];
  }

  /**
   * Start the UI when the document is ready.
   */
  start() {
    this.bindUi();
    this.initMap();
    this.render();
    this.recordAudit("page.start", { origin: this.origin.label, mode: this.mode });
  }

  /**
   * Plain JSON snapshot for the read action and the inspector.
   *
   * :return: Current clinics, waits, signals, and last results.
   */
  getState() {
    const now = new Date();
    const live = liveBusyness(now);
    return {
      ok: true,
      site: "ClinicPulse Ottawa",
      publisher: "Fazabil Labs",
      diagnostic: false,
      notice: DATA_NOTICE,
      urgency:
        "Chest pain, severe breathing trouble, or stroke symptoms: call 911 or go to the nearest ER. This site is not a diagnosis.",
      today: this.formatDay(now),
      localTime: now.toLocaleTimeString("en-CA", { hour: "2-digit", minute: "2-digit" }),
      winterSurgeFactor: winterSurgeFactor(now),
      liveBusyness: live,
      version: this.version,
      origin: { ...this.origin },
      travelMode: this.mode,
      visitReason: this.reason,
      clinics: this.clinicSnapshots(now),
      lastRoute: this.lastRoute ? structuredClone(this.lastRoute) : null,
      lastHandoff: this.lastHandoff
        ? {
            clinicId: this.lastHandoff.clinicId,
            clinicName: this.lastHandoff.clinicName,
            hash: this.lastHandoff.hash,
            createdAt: this.lastHandoff.createdAt,
          }
        : null,
      reportCount: this.reports.length,
    };
  }

  /**
   * Rank clinics by Total Time to Care = travel + predicted wait.
   *
   * :param args: origin, mode, reason, optional origin coordinates.
   * :return: Ranked plan, or a refusal.
   */
  calculateRoute(args = {}) {
    const origin = this.resolveOrigin(args);
    if (!origin.ok) {
      return origin;
    }
    const mode = args.mode || this.mode;
    const reason = args.reason || this.reason;
    if (!TRAVEL_MODES[mode]) {
      return { ok: false, reason: "Travel mode must be drive, transit, or walk.", field: "mode" };
    }
    if (!VISIT_REASONS[reason]) {
      return { ok: false, reason: "Visit reason must be refill, mild, injury, or other.", field: "reason" };
    }
    const now = new Date();
    const ranked = CLINICS.map((clinic) => {
      const travel = this.estimateTravel(origin, clinic, mode, now);
      const wait = predictWait(clinic, this.reports, reason, now);
      return {
        clinicId: clinic.id,
        name: clinic.name,
        address: clinic.address,
        kind: clinic.kind,
        travelMin: travel.minutes,
        distanceKm: travel.distanceKm,
        predictedWaitMin: wait,
        totalMin: travel.minutes + wait,
        staffing: clinic.staffing,
        hours: clinic.hours,
        nearbyPharmacy: nearestOpenPharmacy(clinic.id, now),
      };
    }).sort((a, b) => a.totalMin - b.totalMin);

    const walkIns = ranked.filter((row) => row.kind !== "er");
    const best = walkIns[0] || ranked[0];
    return {
      ok: true,
      formula: "Travel Time + Predicted Clinic Wait Time = Total Time to Care",
      origin,
      mode,
      reason,
      recommended: best,
      ranked,
      erBenchmarks: ranked.filter((row) => row.kind === "er"),
      notice: DATA_NOTICE,
      version: this.version,
    };
  }

  /**
   * Apply a calculated route to page controls, list, and map.
   *
   * :param args: Same arguments as calculateRoute.
   * :return: The ranking result.
   */
  async applyRoute(args = {}) {
    const result = this.calculateRoute(args);
    if (!result.ok) {
      this.showStatus(result.reason, true);
      return result;
    }
    this.origin = { ...result.origin };
    this.originId = result.origin.id || this.originId;
    this.mode = result.mode;
    this.reason = result.reason;
    this.lastRoute = result;
    this.syncControls();
    this.render();
    await this.drawRoute(result);
    this.showStatus(
      `Best total time: ${result.recommended.name} · ${result.recommended.totalMin} min`,
    );
    this.recordAudit("calculate_optimal_care_route", {
      origin: result.origin.label,
      mode: result.mode,
      recommended: result.recommended.clinicId,
    });
    return result;
  }

  /**
   * Read-only check before a crowdsourced wait report is stored.
   *
   * :param args: clinicId, waitMinutes, optional note.
   * :return: Check result.
   */
  checkWaitReport(args = {}) {
    const clinic = CLINICS.find((row) => row.id === args.clinicId);
    if (!clinic) {
      return { ok: false, reason: "Choose a clinic from the Ottawa list.", field: "clinicId" };
    }
    const wait = Number(args.waitMinutes);
    if (!Number.isInteger(wait) || wait < 0 || wait > 600) {
      return { ok: false, reason: "Wait minutes must be a whole number from 0 to 600.", field: "waitMinutes" };
    }
    const note = String(args.note || "").trim();
    if (note.length > 180) {
      return { ok: false, reason: "Keep the note under 180 characters.", field: "note" };
    }
    return {
      ok: true,
      clinicId: clinic.id,
      clinicName: clinic.name,
      waitMinutes: wait,
      note,
      expectedVersion: args.expectedVersion,
    };
  }

  /**
   * Store a crowdsourced wait after the visitor confirmed the JSON payload.
   *
   * :param args: Confirmed report fields plus expectedVersion.
   * :return: Receipt or refusal.
   */
  submitWaitReport(args = {}) {
    const check = this.checkWaitReport(args);
    if (!check.ok) {
      return check;
    }
    if (args.expectedVersion !== this.version) {
      return {
        ok: false,
        reason: "Clinic telemetry changed. Read the latest version and confirm again.",
        field: "expectedVersion",
      };
    }
    const report = {
      id: `rpt-${Date.now()}`,
      clinicId: check.clinicId,
      waitMinutes: check.waitMinutes,
      note: check.note,
      createdAt: new Date().toISOString(),
    };
    this.reports = [report, ...this.reports].slice(0, 40);
    this.saveReports();
    this.version += 1;
    this.render();
    this.recordAudit("submit_crowdsourced_wait_report", {
      clinicId: report.clinicId,
      waitMinutes: report.waitMinutes,
      version: this.version,
    });
    return {
      ok: true,
      report,
      version: this.version,
      clinics: this.clinicSnapshots(),
    };
  }

  /**
   * Read-only check before a local visit handoff pass is created.
   *
   * :param args: clinicId and optional local label.
   * :return: Check result.
   */
  checkHandoff(args = {}) {
    const clinic = CLINICS.find((row) => row.id === args.clinicId);
    if (!clinic) {
      return { ok: false, reason: "Choose a clinic from the Ottawa list.", field: "clinicId" };
    }
    const localLabel = String(args.localLabel || "").trim();
    if (localLabel.length > 40) {
      return { ok: false, reason: "Keep the local label under 40 characters.", field: "localLabel" };
    }
    return {
      ok: true,
      clinic,
      localLabel,
      reason: args.reason || this.reason,
      mode: args.mode || this.mode,
    };
  }

  /**
   * Build a local visit summary with a WebCrypto SHA-256 hash. Nothing is uploaded.
   *
   * :param args: Confirmed handoff fields.
   * :return: Promise of the pass, or a refusal.
   */
  async prepareHandoff(args = {}) {
    const check = this.checkHandoff(args);
    if (!check.ok) {
      return check;
    }
    if (args.expectedVersion != null && args.expectedVersion !== this.version) {
      return {
        ok: false,
        reason: "Clinic telemetry changed. Read the latest version and confirm again.",
        field: "expectedVersion",
      };
    }
    const now = new Date();
    const route = this.lastRoute && this.lastRoute.recommended
      ? this.lastRoute
      : this.calculateRoute({ originId: this.originId, mode: this.mode, reason: this.reason });
    const match = (route.ranked || []).find((row) => row.clinicId === check.clinic.id);
    const payload = {
      product: "ClinicPulse Ottawa",
      publisher: "Fazabil Labs",
      createdAt: now.toISOString(),
      localLabel: check.localLabel || "Visitor",
      clinicId: check.clinic.id,
      clinicName: check.clinic.name,
      address: check.clinic.address,
      visitReason: check.reason,
      travelMode: check.mode,
      predictedWaitMin: match ? match.predictedWaitMin : predictWait(check.clinic, this.reports, check.reason, now),
      travelMin: match ? match.travelMin : null,
      totalMin: match ? match.totalMin : null,
      origin: this.origin.label,
      notice: DATA_NOTICE,
      privacy: "Generated locally. No personal health information was sent to a server.",
      nearbyPharmacy: nearestOpenPharmacy(check.clinic.id, now),
    };
    const hash = await this.sha256(JSON.stringify(payload));
    const pass = { ...payload, hash, algorithm: "SHA-256" };
    this.lastHandoff = pass;
    this.saveHandoff();
    this.renderHandoff();
    this.recordAudit("prepare_visit_handoff_pass", { clinicId: pass.clinicId, hash: pass.hash });
    return { ok: true, pass };
  }

  /**
   * Ask the visitor to confirm a state-changing payload. Shows the exact JSON.
   *
   * :param title: Dialog heading.
   * :param sentence: Plain-language effect.
   * :param payload: Exact object that will be applied.
   * :return: Promise of true when confirmed.
   */
  confirmPayload(title, sentence, payload) {
    this.recordAudit("consent.prompt", { title, payload });
    return new Promise((resolve, reject) => {
      const dialog = document.querySelector("#consent-dialog");
      dialog.querySelector("#consent-title").textContent = title;
      dialog.querySelector("#consent-sentence").textContent = sentence;
      dialog.querySelector("#consent-json").textContent = JSON.stringify(payload, null, 2);
      dialog.style.position = "fixed";
      dialog.style.inset = "0";
      dialog.style.margin = "auto";
      dialog.style.zIndex = "999999";
      dialog.style.height = "fit-content";
      dialog.style.width = "min(640px, calc(100vw - 32px))";
      let cue = dialog.querySelector(".consent-countdown");
      if (!cue) {
        cue = document.createElement("p");
        cue.className = "consent-countdown";
        cue.setAttribute("role", "status");
        dialog.prepend(cue);
      }
      const limit = 25000;
      const started = Date.now();
      const paintCue = () => {
        const left = Math.max(0, Math.ceil((limit - (Date.now() - started)) / 1000));
        cue.textContent = left
          ? `Confirm or cancel within ${left}s. If you do not, this action is cancelled.`
          : "User did not confirm within 25s";
      };
      paintCue();
      const ticker = setInterval(paintCue, 250);
      let settled = false;
      const finish = (value) => {
        if (settled) {
          return;
        }
        settled = true;
        clearInterval(ticker);
        clearTimeout(timeout);
        if (dialog.open) {
          dialog.close();
        }
        this.recordAudit(value === true ? "consent.allow" : "consent.decline", { title, timedOut: value === "timeout" });
        if (value === "timeout") {
          reject(new Error("User did not confirm within 25s"));
          return;
        }
        resolve(value === true);
      };
      const timeout = setTimeout(() => finish("timeout"), limit);
      dialog.querySelector("#consent-confirm").onclick = () => finish(true);
      dialog.querySelector("#consent-decline").onclick = () => finish(false);
      dialog.oncancel = (event) => {
        event.preventDefault();
        finish(false);
      };
      dialog.showModal();
    });
  }

  /**
   * UI path: confirm, then store a wait report.
   *
   * :param args: Report fields.
   * :return: Promise of the receipt.
   */
  async submitWaitReportWithConsent(args = {}) {
    const payload = {
      action: "submit_crowdsourced_wait_report",
      clinicId: args.clinicId,
      waitMinutes: Number(args.waitMinutes),
      note: String(args.note || "").trim(),
      expectedVersion: this.version,
    };
    const check = this.checkWaitReport(payload);
    if (!check.ok) {
      this.showStatus(check.reason, true);
      return check;
    }
    let allowed = false;
    try {
      allowed = await this.confirmPayload(
        "Submit this wait report?",
        "This updates simulated clinic wait telemetry in this browser only. Review the exact JSON payload before it is stored.",
        payload,
      );
    } catch (error) {
      const reason = error?.message || "User did not confirm within 25s";
      this.showStatus(reason, true);
      return { ok: false, reason, cancelled: true };
    }
    if (!allowed) {
      return { ok: false, reason: "The visitor declined the wait report.", cancelled: true };
    }
    return this.submitWaitReport(payload);
  }

  /**
   * UI path: confirm, then create a local handoff pass.
   *
   * :param args: Handoff fields.
   * :return: Promise of the pass.
   */
  async prepareHandoffWithConsent(args = {}) {
    const payload = {
      action: "prepare_visit_handoff_pass",
      clinicId: args.clinicId,
      localLabel: String(args.localLabel || "").trim(),
      reason: args.reason || this.reason,
      mode: args.mode || this.mode,
      expectedVersion: this.version,
    };
    const check = this.checkHandoff(payload);
    if (!check.ok) {
      this.showStatus(check.reason, true);
      return check;
    }
    let allowed = false;
    try {
      allowed = await this.confirmPayload(
        "Create this visit handoff pass?",
        "The pass stays on this device. Review the exact JSON payload. No name, health card, or note is uploaded.",
        payload,
      );
    } catch (error) {
      const reason = error?.message || "User did not confirm within 25s";
      this.showStatus(reason, true);
      return { ok: false, reason, cancelled: true };
    }
    if (!allowed) {
      return { ok: false, reason: "The visitor declined the handoff pass.", cancelled: true };
    }
    return this.prepareHandoff(payload);
  }

  clinicSnapshots(now = new Date()) {
    const live = liveBusyness(now);
    return CLINICS.map((clinic) => ({
      id: clinic.id,
      name: clinic.name,
      address: clinic.address,
      neighbourhood: clinic.neighbourhood,
      kind: clinic.kind,
      lat: clinic.lat,
      lng: clinic.lng,
      hours: clinic.hours,
      phone: clinic.phone,
      staffing: clinic.staffing,
      baselineWaitMin: clinic.baselineWaitMin,
      predictedWaitMin: predictWait(clinic, this.reports, this.reason, now),
      crowdAverageMin: this.reports.filter((row) => row.clinicId === clinic.id).length
        ? Math.round(
            this.reports
              .filter((row) => row.clinicId === clinic.id)
              .reduce((sum, row) => sum + row.waitMinutes, 0) /
              this.reports.filter((row) => row.clinicId === clinic.id).length,
          )
        : null,
      liveBusyness: live.label,
      traffic: trafficFactor(this.mode, now),
      nearbyPharmacy: nearestOpenPharmacy(clinic.id, now),
    }));
  }

  resolveOrigin(args) {
    if (args.originLat != null && args.originLng != null) {
      const lat = Number(args.originLat);
      const lng = Number(args.originLng);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
        return { ok: false, reason: "Origin coordinates must be numbers.", field: "originLat" };
      }
      return { ok: true, id: "geo", label: "Browser location", lat, lng, source: "geolocation" };
    }
    const originId = args.originId || this.originId;
    if (originId === "geo" && this.origin.source === "geolocation") {
      return { ok: true, ...this.origin };
    }
    const preset = ORIGINS[originId];
    if (!preset) {
      return { ok: false, reason: "Choose Barrhaven, Rideau/ByWard, Centretown, Kanata, Sandy Hill, or geolocation.", field: "originId" };
    }
    return { ok: true, ...preset, source: "preset" };
  }

  estimateTravel(origin, clinic, mode, now) {
    const distanceKm = Math.round(haversineKm(origin, clinic) * 10) / 10;
    const speed = TRAVEL_MODES[mode].kmh;
    const minutes = Math.max(4, Math.round((distanceKm / speed) * 60 * trafficFactor(mode, now)));
    return { distanceKm, minutes };
  }

  bindUi() {
    document.querySelector("#origin-select").addEventListener("change", (event) => {
      this.originId = event.target.value;
      if (ORIGINS[this.originId]) {
        this.origin = { ...ORIGINS[this.originId], source: "preset" };
      }
      this.render();
    });
    document.querySelector("#mode-select").addEventListener("change", (event) => {
      this.mode = event.target.value;
    });
    document.querySelector("#reason-select").addEventListener("change", (event) => {
      this.reason = event.target.value;
      this.render();
    });
    document.querySelector("#locate-btn").addEventListener("click", () => this.useGeolocation());
    document.querySelector("#route-btn").addEventListener("click", () => {
      this.applyRoute({
        originId: this.originId,
        mode: this.mode,
        reason: this.reason,
        originLat: this.origin.source === "geolocation" ? this.origin.lat : undefined,
        originLng: this.origin.source === "geolocation" ? this.origin.lng : undefined,
      });
    });
    document.querySelector("#report-form").addEventListener("submit", async (event) => {
      event.preventDefault();
      const form = event.currentTarget;
      await this.submitWaitReportWithConsent({
        clinicId: form.clinicId.value,
        waitMinutes: Number(form.waitMinutes.value),
        note: form.note.value,
      });
    });
    document.querySelector("#handoff-form").addEventListener("submit", async (event) => {
      event.preventDefault();
      const form = event.currentTarget;
      await this.prepareHandoffWithConsent({
        clinicId: form.clinicId.value,
        localLabel: form.localLabel.value,
      });
    });
    document.querySelector("#print-pass").addEventListener("click", () => window.print());
    document.querySelector("#download-pass").addEventListener("click", () => this.downloadHandoff());
    document.querySelectorAll("[data-chip]").forEach((button) => {
      button.addEventListener("click", () => {
        const input = document.querySelector("#demo-input");
        input.value = button.getAttribute("data-chip");
        input.focus();
      });
    });
  }

  useGeolocation() {
    if (!navigator.geolocation) {
      this.showStatus("This browser cannot share a location. Pick a neighbourhood instead.", true);
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (position) => {
        this.originId = "geo";
        this.origin = {
          id: "geo",
          label: "Browser location",
          lat: position.coords.latitude,
          lng: position.coords.longitude,
          source: "geolocation",
        };
        this.render();
        this.showStatus("Using your browser location as the trip origin.");
      },
      () => this.showStatus("Location permission was declined. Pick a neighbourhood instead.", true),
      { enableHighAccuracy: true, timeout: 8000 },
    );
  }

  initMap() {
    if (typeof L === "undefined") {
      this.showStatus("The map library did not load. Clinic ranking still works.", true);
      return;
    }
    this.map = L.map("map", { scrollWheelZoom: false }).setView([45.38, -75.72], 11);
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution: "&copy; OpenStreetMap contributors",
    }).addTo(this.map);
    this.drawMarkers();
  }

  drawMarkers() {
    if (!this.map) {
      return;
    }
    this.markers.forEach((marker) => marker.remove());
    this.markers = CLINICS.map((clinic) => {
      const marker = L.marker([clinic.lat, clinic.lng]).addTo(this.map);
      marker.bindPopup(`<strong>${clinic.name}</strong><br>${clinic.address}`);
      return marker;
    });
    if (this.originMarker) {
      this.originMarker.remove();
    }
    this.originMarker = L.circleMarker([this.origin.lat, this.origin.lng], {
      radius: 9,
      color: "#0f766e",
      fillColor: "#5eead4",
      fillOpacity: 0.95,
    }).addTo(this.map);
    this.originMarker.bindPopup(`Origin: ${this.origin.label}`);
  }

  async drawRoute(result) {
    this.drawMarkers();
    if (!this.map || !result.recommended) {
      return;
    }
    const clinic = CLINICS.find((row) => row.id === result.recommended.clinicId);
    const fallback = [
      [this.origin.lat, this.origin.lng],
      [clinic.lat, clinic.lng],
    ];
    let latlngs = fallback;
    try {
      const profile = TRAVEL_MODES[result.mode].osrm;
      const url = `https://router.project-osrm.org/route/v1/${profile}/${this.origin.lng},${this.origin.lat};${clinic.lng},${clinic.lat}?overview=full&geometries=geojson`;
      const response = await fetch(url);
      if (response.ok) {
        const body = await response.json();
        const coords = body.routes && body.routes[0] && body.routes[0].geometry.coordinates;
        if (coords && coords.length) {
          latlngs = coords.map((pair) => [pair[1], pair[0]]);
        }
      }
    } catch (error) {
      console.warn("OSRM route unavailable, drawing a direct line", error);
    }
    if (this.routeLine) {
      this.routeLine.remove();
    }
    this.routeLine = L.polyline(latlngs, { color: "#0f766e", weight: 5, opacity: 0.9 }).addTo(this.map);
    this.map.fitBounds(this.routeLine.getBounds(), { padding: [28, 28] });
  }

  render() {
    this.syncControls();
    this.fillClinicSelects();
    this.renderClinics();
    this.renderHandoff();
    this.drawMarkers();
    const notice = document.querySelector("#data-notice");
    if (notice) {
      notice.textContent = DATA_NOTICE;
    }
  }

  syncControls() {
    const originSelect = document.querySelector("#origin-select");
    if (this.origin.source === "geolocation") {
      if (![...originSelect.options].some((option) => option.value === "geo")) {
        const option = document.createElement("option");
        option.value = "geo";
        option.textContent = "Browser location";
        originSelect.append(option);
      }
      originSelect.value = "geo";
    } else {
      originSelect.value = this.originId;
    }
    document.querySelector("#mode-select").value = this.mode;
    document.querySelector("#reason-select").value = this.reason;
  }

  fillClinicSelects() {
    for (const id of ["#report-clinic", "#handoff-clinic"]) {
      const select = document.querySelector(id);
      if (!select || select.options.length) {
        continue;
      }
      CLINICS.forEach((clinic) => {
        const option = document.createElement("option");
        option.value = clinic.id;
        option.textContent = clinic.name;
        select.append(option);
      });
    }
  }

  renderClinics() {
    const list = document.querySelector("#clinic-list");
    const snapshots = this.clinicSnapshots();
    const ranked = this.lastRoute ? this.lastRoute.ranked : snapshots.map((clinic) => ({
      clinicId: clinic.id,
      name: clinic.name,
      address: clinic.address,
      kind: clinic.kind,
      predictedWaitMin: clinic.predictedWaitMin,
      travelMin: null,
      totalMin: clinic.predictedWaitMin,
    }));
    list.replaceChildren();
    ranked.forEach((row, index) => {
      const clinic = snapshots.find((item) => item.id === row.clinicId);
      const card = document.createElement("article");
      card.className = `clinic-card${row.kind === "er" ? " er" : ""}${index === 0 && this.lastRoute ? " best" : ""}`;
      card.innerHTML = `
        <p class="eyebrow">${row.kind === "er" ? "ER benchmark" : "Walk-in / CHC"} · ${clinic.neighbourhood}</p>
        <h3>${clinic.name}</h3>
        <p>${clinic.address}</p>
        <dl>
          <div><dt>Predicted wait</dt><dd>${clinic.predictedWaitMin} min</dd></div>
          <div><dt>Travel</dt><dd>${row.travelMin == null ? "—" : `${row.travelMin} min`}</dd></div>
          <div><dt>Total time to care</dt><dd>${row.travelMin == null ? "—" : `${row.totalMin} min`}</dd></div>
        </dl>
        <p class="muted">${clinic.staffing} · ${clinic.liveBusyness}</p>
      `;
      card.append(this.pharmacyBlock(clinic.nearbyPharmacy));
      list.append(card);
    });
  }

  renderHandoff() {
    const panel = document.querySelector("#handoff-result");
    if (!this.lastHandoff) {
      panel.hidden = true;
      return;
    }
    panel.hidden = false;
    panel.querySelector("#pass-clinic").textContent = this.lastHandoff.clinicName;
    panel.querySelector("#pass-address").textContent = this.lastHandoff.address;
    panel.querySelector("#pass-meta").textContent =
      `${this.lastHandoff.localLabel} · ${this.lastHandoff.visitReason} · ${this.lastHandoff.travelMode} · wait ${this.lastHandoff.predictedWaitMin} min`;
    panel.querySelector("#pass-hash").textContent = this.lastHandoff.hash;
    const pharmacyHost = panel.querySelector("#pass-pharmacy");
    const pharmacy = this.lastHandoff.nearbyPharmacy || nearestOpenPharmacy(this.lastHandoff.clinicId);
    pharmacyHost.replaceChildren();
    if (pharmacy) {
      pharmacyHost.hidden = false;
      pharmacyHost.append(this.pharmacyBlock(pharmacy));
    } else {
      pharmacyHost.hidden = true;
    }
  }

  /**
   * Local pharmacy block for a clinic card or visit pass.
   *
   * :param pharmacy: Directory summary.
   * :return: Element with the zero-tracking badge.
   */
  pharmacyBlock(pharmacy) {
    const block = document.createElement("div");
    block.className = "pharmacy-card";
    if (!pharmacy) {
      block.hidden = true;
      return block;
    }
    const badge = document.createElement("p");
    badge.className = "pharmacy-badge";
    badge.textContent = pharmacy.badge;
    const title = document.createElement("p");
    title.innerHTML = `<strong>Nearby pharmacy${pharmacy.openNow ? " · open now" : ""}</strong>`;
    const name = document.createElement("p");
    name.textContent = pharmacy.name;
    const address = document.createElement("p");
    address.textContent = pharmacy.address;
    const meta = document.createElement("p");
    meta.className = "muted";
    meta.textContent = `${pharmacy.phone} · ${pharmacy.hoursLabel}`;
    const note = document.createElement("p");
    note.className = "muted";
    note.textContent = pharmacy.note;
    block.append(badge, title, name, address, meta, note);
    return block;
  }

  downloadHandoff() {
    if (!this.lastHandoff) {
      return;
    }
    const blob = new Blob([JSON.stringify(this.lastHandoff, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "clinicpulse-visit-pass.json";
    link.click();
    URL.revokeObjectURL(url);
  }

  showStatus(message, isError = false) {
    const line = document.querySelector("#page-status");
    line.textContent = message;
    line.classList.toggle("error", Boolean(isError));
  }

  recordAudit(event, detail) {
    const entry = { at: new Date().toISOString(), event, detail };
    this.audit.unshift(entry);
    this.audit = this.audit.slice(0, 80);
    window.dispatchEvent(new CustomEvent("clinicpulse-audit", { detail: entry }));
  }

  loadReports() {
    try {
      return JSON.parse(localStorage.getItem(REPORTS_KEY) || "[]");
    } catch {
      return [];
    }
  }

  saveReports() {
    localStorage.setItem(REPORTS_KEY, JSON.stringify(this.reports));
  }

  loadHandoff() {
    try {
      return JSON.parse(localStorage.getItem(HANDOFF_KEY) || "null");
    } catch {
      return null;
    }
  }

  saveHandoff() {
    localStorage.setItem(HANDOFF_KEY, JSON.stringify(this.lastHandoff));
  }

  formatDay(date) {
    return date.toLocaleDateString("en-CA", {
      weekday: "short",
      year: "numeric",
      month: "short",
      day: "numeric",
    });
  }

  async sha256(text) {
    const bytes = new TextEncoder().encode(text);
    const digest = await crypto.subtle.digest("SHA-256", bytes);
    return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  }
}

App.boot();

if (typeof window !== "undefined") {
  window.ClinicPulse = App;
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => App.page.start());
  } else if (document.querySelector("#map")) {
    App.page.start();
  }
}
