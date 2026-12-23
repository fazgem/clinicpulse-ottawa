/**
 * BYOK drawer with Otari, OpenAI, and Gemini presets.
 * Keys stay in this browser. No API key is hardcoded.
 *
 * The official runtime does not read clinicpulse-byok-* keys. It reads:
 *   sessionStorage nsweb-byok-tab-key / nsweb-byok-router / nsweb-byok-model
 *   localStorage nsweb-byok-profiles-v1
 * and sends Authorization: Bearer <key> to `${baseUrl}/chat/completions`.
 * The base URL must be https://api.otari.ai/api/v1, not the full completions path.
 */
import {
  deleteByokProfile,
  getSelectedByokProfile,
  loadTabByokSetup,
  saveTabByokSetup,
  upsertByokProfile,
} from "./runtime/byok.js";

const PRESETS = {
  otari: {
    url: "https://api.otari.ai/api/v1",
    completions: "https://api.otari.ai/api/v1/chat/completions",
    model: "openai/gpt-oss-120b",
  },
  openai: {
    url: "https://api.openai.com/v1",
    model: "gpt-4.1-mini",
  },
  gemini: {
    url: "https://generativelanguage.googleapis.com/v1beta/openai",
    model: "gemini-3.8-flash",
  },
};

const SESSION_KEY = "clinicpulse-byok-session";
const LOCAL_KEY = "clinicpulse-byok-local";

/**
 * Describe a key without revealing it.
 *
 * :param raw: The sanitized key.
 * :return: A preview such as length, prefix, and last four characters.
 */
export function maskApiKey(raw) {
  const key = String(raw || "");
  if (!key) {
    return "No key loaded.";
  }
  const start = key.startsWith("otk_v1_") ? "otk_v1_..." : `${key.slice(0, Math.min(7, key.length))}...`;
  const end = key.length >= 4 ? key.slice(-4) : key;
  return `Key length: ${key.length} chars (starts with ${start}, ends with ...${end})`;
}

/**
 * Strip curl/export wrappers so the runtime sends the raw Otari key.
 * Otari tokens are taken with /otk_[A-Za-z0-9_-]+/ from the full paste, including
 * multiline curl blocks whose Authorization header still says $OTARI_API_KEY.
 *
 * :param raw: Text pasted into an API key field.
 * :return: The bare key.
 */
export function sanitizeApiKey(raw) {
  let value = String(raw || "")
    .replace(/[\u200B-\u200D\uFEFF]/g, "")
    .trim();
  if (!value) {
    return "";
  }
  const otariMatches = (value.match(/otk_[A-Za-z0-9_-]+/g) || []).map((token) => {
    // Password inputs strip newlines, so a key can glue to the next curl line.
    if (/chat\/completions|Authorization:|OTARI_API_KEY/i.test(value)) {
      return token.replace(/(?:curl|https?)$/i, "");
    }
    return token;
  }).filter((token) => /^otk_[A-Za-z0-9_-]+$/.test(token));
  if (otariMatches.length) {
    return otariMatches.reduce((best, item) => (item.length >= best.length ? item : best));
  }
  const exportMatch = value.match(/(?:^|[\n\r;])\s*(?:export\s+)?(?:OTARI_API_KEY|OPENAI_API_KEY|API_KEY)\s*=\s*(.+)$/im);
  if (exportMatch) {
    value = exportMatch[1].trim();
  }
  const headerMatch = value.match(/Authorization:\s*(?:Bearer\s+)?([^\s"']+)/i);
  if (headerMatch && !/^\$[A-Z0-9_]+$/.test(headerMatch[1])) {
    value = headerMatch[1].trim();
  }
  value = value.replace(/^Bearer\s+/i, "").trim();
  if (
    (value.startsWith('"') && value.endsWith('"'))
    || (value.startsWith("'") && value.endsWith("'"))
    || (value.startsWith("`") && value.endsWith("`"))
  ) {
    value = value.slice(1, -1).trim();
  }
  value = value.replace(/^Bearer\s+/i, "").trim();
  if (/\s/.test(value)) {
    const token = value.split(/\s+/).map((part) => part.replace(/^['"`]|['"`]$/g, "")).find((part) => /^(sk-|AIza|AQ\.)/.test(part));
    if (token) {
      value = token;
    }
  }
  value = value.replace(/^['"`]|['"`]$/g, "").trim();
  if (/^\$[A-Z0-9_]+$/.test(value)) {
    return "";
  }
  if (/Authorization:|OTARI_API_KEY|chat\/completions/i.test(value) && !/^(sk-|AIza|AQ\.)/.test(value)) {
    return "";
  }
  return value;
}

/**
 * Runtime appends /chat/completions, so keep the OpenAI-compatible base URL.
 *
 * :param raw: Provider URL from the drawer or settings.
 * :return: Base URL without a trailing slash or completions suffix.
 */
export function normalizeRouterUrl(raw) {
  return String(raw || "")
    .trim()
    .replace(/\/+$/, "")
    .replace(/\/chat\/completions$/i, "");
}

class GatewayDrawer {
  static start() {
    GatewayDrawer.installOtariFetchGuard();
    document.querySelector("#open-byok").addEventListener("click", () => GatewayDrawer.open());
    document.querySelector("#close-byok").addEventListener("click", () => GatewayDrawer.close());
    document.querySelector("#byok-drawer").addEventListener("click", (event) => {
      if (event.target.id === "byok-drawer") {
        GatewayDrawer.close();
      }
    });
    document.querySelectorAll("[data-preset]").forEach((button) => {
      button.addEventListener("click", () => GatewayDrawer.applyPreset(button.dataset.preset));
    });
    document.querySelector("#save-byok").addEventListener("click", () => GatewayDrawer.save());
    document.querySelector("#clear-byok").addEventListener("click", () => GatewayDrawer.clear());
    GatewayDrawer.bindKeyField(document.querySelector("#byok-key"), document.querySelector("#byok-key-preview"));
    const restored = GatewayDrawer.restore();
    if (!restored) {
      GatewayDrawer.applyPreset("otari");
    } else {
      // Write runtime storage before site.js boots, so ClinicPulse Ottawa Assistant
      // reads the same key this drawer restored.
      GatewayDrawer.writeRuntimeStorage(GatewayDrawer.readProfileFromDrawer(), Boolean(localStorage.getItem(LOCAL_KEY)));
    }
    GatewayDrawer.watchOfficialSettings();
    GatewayDrawer.whenRuntimeReady(() => GatewayDrawer.applySavedToRuntime());
    GatewayDrawer.probeOtariCors();
  }

  static bindKeyField(field, previewEl) {
    if (!field) {
      return;
    }
    const clean = (raw = field.value) => {
      field.value = sanitizeApiKey(raw);
      GatewayDrawer.showKeyPreview(previewEl, field.value);
      return field.value;
    };
    field.addEventListener("input", () => {
      GatewayDrawer.showKeyPreview(previewEl, sanitizeApiKey(field.value) || field.value);
    });
    field.addEventListener("blur", () => {
      clean();
    });
    field.addEventListener("paste", (event) => {
      const pasted = event.clipboardData ? event.clipboardData.getData("text") : "";
      if (!pasted) {
        queueMicrotask(() => clean());
        return;
      }
      event.preventDefault();
      clean(pasted);
    });
    GatewayDrawer.showKeyPreview(previewEl, field.value);
  }

  static showKeyPreview(previewEl, raw) {
    if (!previewEl) {
      return;
    }
    const key = sanitizeApiKey(raw);
    previewEl.textContent = key ? maskApiKey(key) : "Paste the full otk_v1_ key. The preview will show length and the last four characters.";
  }

  static open() {
    document.querySelector("#byok-drawer").hidden = false;
    GatewayDrawer.probeOtariCors();
  }

  static close() {
    document.querySelector("#byok-drawer").hidden = true;
  }

  static applyPreset(name) {
    const preset = PRESETS[name];
    document.querySelector("#byok-url").value = preset.url;
    document.querySelector("#byok-model").value = preset.model;
    if (name === "otari") {
      GatewayDrawer.probeOtariCors();
    }
  }

  static readProfileFromDrawer() {
    const keyField = document.querySelector("#byok-key");
    const urlField = document.querySelector("#byok-url");
    keyField.value = sanitizeApiKey(keyField.value);
    urlField.value = normalizeRouterUrl(urlField.value);
    return {
      url: urlField.value,
      model: document.querySelector("#byok-model").value.trim(),
      key: keyField.value,
    };
  }

  static async save() {
    const profile = GatewayDrawer.readProfileFromDrawer();
    if (!profile.key) {
      document.querySelector("#byok-status").textContent = "Enter a key, or keep using the local demo agent.";
      return;
    }
    const persist = document.querySelector("#byok-persist").checked;
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(profile));
    if (persist) {
      localStorage.setItem(LOCAL_KEY, JSON.stringify(profile));
    } else {
      localStorage.removeItem(LOCAL_KEY);
    }
    GatewayDrawer.writeRuntimeStorage(profile, persist);
    await GatewayDrawer.waitForRuntime();
    GatewayDrawer.fillRuntimeSettings(profile);
    const applied = GatewayDrawer.applyToLiveRuntime(profile);
    AppAudit("byok.save", { url: profile.url, model: profile.model, persisted: persist, applied });
    document.querySelector("#byok-status").textContent = "Key saved in the runtime storage ClinicPulse Ottawa Assistant reads. Reloading so the assistant starts with this key.";
    location.reload();
  }

  static clear() {
    sessionStorage.removeItem(SESSION_KEY);
    localStorage.removeItem(LOCAL_KEY);
    saveTabByokSetup(null);
    const selected = getSelectedByokProfile();
    if (selected && selected.id) {
      deleteByokProfile(selected.id);
    }
    document.querySelector("#byok-key").value = "";
    GatewayDrawer.showKeyPreview(document.querySelector("#byok-key-preview"), "");
    const keyEl = document.querySelector("#ns-key");
    if (keyEl) {
      keyEl.value = "";
    }
    GatewayDrawer.showKeyPreview(document.querySelector("#ns-key-preview"), "");
    const engine = GatewayDrawer.engine();
    if (engine) {
      engine.byokKey = "";
      if (engine.top && engine.top.llm) {
        engine.top.llm.apiKey = "";
      }
    }
    document.querySelector("#byok-status").textContent = "Saved key cleared from this browser.";
    AppAudit("byok.clear", {});
  }

  static restore() {
    const raw = sessionStorage.getItem(SESSION_KEY) || localStorage.getItem(LOCAL_KEY);
    let profile = null;
    if (raw) {
      try {
        profile = JSON.parse(raw);
      } catch {
        GatewayDrawer.clear();
        return false;
      }
    } else {
      const tab = loadTabByokSetup();
      if (tab.key) {
        profile = { url: tab.router, model: tab.model, key: tab.key };
      }
    }
    if (!profile) {
      return false;
    }
    document.querySelector("#byok-url").value = normalizeRouterUrl(profile.url || PRESETS.otari.url);
    document.querySelector("#byok-model").value = profile.model || PRESETS.otari.model;
    document.querySelector("#byok-key").value = sanitizeApiKey(profile.key || "");
    document.querySelector("#byok-persist").checked = Boolean(localStorage.getItem(LOCAL_KEY));
    GatewayDrawer.showKeyPreview(document.querySelector("#byok-key-preview"), document.querySelector("#byok-key").value);
    return Boolean(document.querySelector("#byok-key").value);
  }

  static writeRuntimeStorage(profile, persist) {
    if (!profile || !profile.key) {
      return;
    }
    saveTabByokSetup({
      key: profile.key,
      router: profile.url,
      model: profile.model,
    });
    if (persist) {
      upsertByokProfile({
        name: String(profile.url || "").includes("otari.ai") ? "Otari" : "ClinicPulse BYOK",
        key: profile.key,
        router: profile.url,
        model: profile.model,
      }, { select: true });
    }
  }

  static fillRuntimeSettings(profile) {
    const keyEl = document.querySelector("#ns-key");
    const modelEl = document.querySelector("#ns-model");
    const routerEl = document.querySelector("#ns-router");
    if (!keyEl) {
      return;
    }
    keyEl.value = profile.key;
    keyEl.dispatchEvent(new Event("input", { bubbles: true }));
    queueMicrotask(() => {
      if (routerEl) {
        routerEl.value = profile.url;
        routerEl.dispatchEvent(new Event("input", { bubbles: true }));
      }
      if (modelEl) {
        modelEl.value = profile.model;
        modelEl.dispatchEvent(new Event("input", { bubbles: true }));
      }
      const advanced = document.querySelector("#agent-app .ns-settings-advanced");
      if (advanced) {
        advanced.open = true;
      }
    });
  }

  static engine() {
    return (window.__nsweb && window.__nsweb.engine) || null;
  }

  static applyToLiveRuntime(profile) {
    const engine = GatewayDrawer.engine();
    if (!engine) {
      return false;
    }
    engine.byokKey = profile.key;
    engine.routerOverride = profile.url;
    engine.modelOverride = profile.model;
    if (engine.userRouter) {
      engine.userRouter.baseUrl = profile.url;
    }
    if (engine.top && engine.top.llm) {
      engine.top.llm.apiKey = profile.key;
      engine.top.llm.baseUrl = profile.url;
    }
    const status = document.querySelector("#assistant-status");
    if (status) {
      status.textContent = "Assistant connected to this page.";
    }
    const first = document.querySelector("#ns-msgs .ns-msg.bot");
    if (first && /add an AI provider key|connect an AI provider/i.test(first.textContent || "")) {
      first.textContent = "I can read simulated Ottawa clinic waits, rank clinics by travel time plus predicted wait, and prepare a wait report or local visit pass after you confirm.";
    }
    return true;
  }

  static applySavedToRuntime() {
    const raw = sessionStorage.getItem(SESSION_KEY) || localStorage.getItem(LOCAL_KEY);
    let profile = null;
    if (raw) {
      try {
        profile = JSON.parse(raw);
      } catch {
        return;
      }
    } else {
      const tab = loadTabByokSetup();
      if (tab.key) {
        profile = { url: tab.router, model: tab.model, key: tab.key };
      }
    }
    if (!profile) {
      return;
    }
    profile.key = sanitizeApiKey(profile.key);
    profile.url = normalizeRouterUrl(profile.url || PRESETS.otari.url);
    profile.model = String(profile.model || PRESETS.otari.model).trim();
    if (!profile.key) {
      return;
    }
    GatewayDrawer.writeRuntimeStorage(profile, Boolean(localStorage.getItem(LOCAL_KEY)));
    GatewayDrawer.fillRuntimeSettings(profile);
    GatewayDrawer.applyToLiveRuntime(profile);
  }

  static waitForRuntime() {
    if (GatewayDrawer.engine() && document.querySelector("#ns-key")) {
      return Promise.resolve();
    }
    return new Promise((resolve) => {
      GatewayDrawer.whenRuntimeReady(resolve);
    });
  }

  static whenRuntimeReady(callback) {
    if (GatewayDrawer.engine() && document.querySelector("#ns-key")) {
      callback();
      return;
    }
    const observer = new MutationObserver(() => {
      if (GatewayDrawer.engine() && document.querySelector("#ns-key")) {
        observer.disconnect();
        callback();
      }
    });
    observer.observe(document.body, { childList: true, subtree: true });
  }

  static watchOfficialSettings() {
    const attach = () => {
      const keyEl = document.querySelector("#ns-key");
      const applyBtn = document.querySelector("#ns-apply");
      if (!keyEl || keyEl.dataset.clinicpulseOtari === "1") {
        return Boolean(keyEl);
      }
      keyEl.dataset.clinicpulseOtari = "1";
      let previewEl = document.querySelector("#ns-key-preview");
      if (!previewEl) {
        previewEl = document.createElement("p");
        previewEl.id = "ns-key-preview";
        previewEl.className = "ns-hint";
        keyEl.closest("label")?.after(previewEl);
      }
      const sanitizeField = (raw = keyEl.value) => {
        const cleaned = sanitizeApiKey(raw);
        if (cleaned !== keyEl.value) {
          keyEl.value = cleaned;
        }
        GatewayDrawer.showKeyPreview(previewEl, keyEl.value);
        return cleaned;
      };
      keyEl.addEventListener("blur", () => {
        sanitizeField();
      });
      keyEl.addEventListener("paste", (event) => {
        const pasted = event.clipboardData ? event.clipboardData.getData("text") : "";
        if (!pasted) {
          queueMicrotask(() => sanitizeField());
          return;
        }
        event.preventDefault();
        sanitizeField(pasted);
        keyEl.dispatchEvent(new Event("input", { bubbles: true }));
      });
      keyEl.addEventListener("input", () => {
        const key = sanitizeField();
        if (!key.startsWith("otk_") || key.startsWith("otk_v1_eu_")) {
          return;
        }
        queueMicrotask(() => {
          const routerEl = document.querySelector("#ns-router");
          const modelEl = document.querySelector("#ns-model");
          if (routerEl) {
            routerEl.value = PRESETS.otari.url;
            routerEl.dispatchEvent(new Event("input", { bubbles: true }));
          }
          if (modelEl) {
            modelEl.value = PRESETS.otari.model;
            modelEl.dispatchEvent(new Event("input", { bubbles: true }));
          }
        });
      });
      if (applyBtn) {
        applyBtn.addEventListener("click", () => {
          sanitizeField();
          const routerEl = document.querySelector("#ns-router");
          if (routerEl) {
            routerEl.value = normalizeRouterUrl(routerEl.value);
          }
        }, true);
      }
      return true;
    };
    if (attach()) {
      return;
    }
    const observer = new MutationObserver(() => {
      if (attach()) {
        observer.disconnect();
      }
    });
    observer.observe(document.body, { childList: true, subtree: true });
  }

  static installOtariFetchGuard() {
    if (window.__clinicpulseOtariProbe) {
      return;
    }
    window.__clinicpulseOtariProbe = true;
    const originalFetch = window.fetch.bind(window);
    window.fetch = async (input, init) => {
      const next = GatewayDrawer.sanitizeOtariRequest(input, init);
      const response = await originalFetch(next.input, next.init);
      const url = next.url;
      if (url.includes("api.otari.ai") && url.includes("/chat/completions") && response.status === 401) {
        response.clone().text().then((body) => {
          GatewayDrawer.showOtari401(body);
        }).catch(() => {
          GatewayDrawer.showOtari401("");
        });
      }
      return response;
    };
  }

  static sanitizeOtariRequest(input, init) {
    const url = GatewayDrawer.requestUrl(input);
    if (!url.includes("api.otari.ai")) {
      return { input, init, url };
    }
    const headers = new Headers((init && init.headers) || (input && input.headers) || undefined);
    const auth = headers.get("Authorization") || "";
    if (auth) {
      const cleaned = sanitizeApiKey(auth);
      if (cleaned) {
        headers.set("Authorization", `Bearer ${cleaned}`);
      }
    }
    const sent = headers.get("Authorization") || "";
    const sentKey = sanitizeApiKey(sent);
    window.__clinicpulseLastOtariAuth = {
      url,
      schemeBearer: /^Bearer\s+\S/.test(sent),
      doubleBearer: /^Bearer\s+Bearer\s+/i.test(sent),
      trailingQuote: /['"]$/.test(sent),
      preview: maskApiKey(sentKey),
    };
    if (init) {
      return { input, init: { ...init, headers }, url };
    }
    if (typeof Request !== "undefined" && input instanceof Request) {
      return { input: new Request(input, { headers }), init, url };
    }
    return { input, init: { headers }, url };
  }

  static requestUrl(input) {
    if (typeof input === "string") {
      return input;
    }
    if (input && typeof input.url === "string") {
      return input.url;
    }
    return String(input || "");
  }

  static showOtari401(body) {
    let parsed = String(body || "").trim();
    try {
      parsed = JSON.stringify(JSON.parse(parsed));
    } catch {
      parsed = parsed || "(empty body)";
    }
    const engine = GatewayDrawer.engine();
    const key = engine && engine.byokKey ? engine.byokKey : "";
    if (key) {
      parsed = parsed.split(key).join("[key removed]");
    }
    const sent = window.__clinicpulseLastOtariAuth || {};
    const message = `Otari HTTP 401 JSON: ${parsed}. ${sent.preview || maskApiKey(key)}. Header check: Bearer scheme ${sent.schemeBearer ? "yes" : "no"}, double Bearer ${sent.doubleBearer ? "yes" : "no"}, trailing quote ${sent.trailingQuote ? "yes" : "no"}. Runtime posts to ${PRESETS.otari.completions}.`;
    const byok = document.querySelector("#byok-status");
    const assistant = document.querySelector("#assistant-status");
    if (byok) {
      byok.textContent = message;
    }
    if (assistant) {
      assistant.textContent = message;
    }
    const msgs = document.querySelector("#ns-msgs");
    if (msgs) {
      const bubble = document.createElement("div");
      bubble.className = "ns-msg bot";
      bubble.textContent = message;
      msgs.appendChild(bubble);
      msgs.scrollTop = msgs.scrollHeight;
    }
    AppAudit("otari.401", { body: parsed });
  }

  static async probeOtariCors(routerUrl = PRESETS.otari.url) {
    const status = document.querySelector("#byok-status");
    if (!String(routerUrl).includes("api.otari.ai")) {
      return "";
    }
    try {
      const response = await fetch(`${PRESETS.otari.url}/models`, {
        method: "GET",
        headers: { Accept: "application/json" },
      });
      const message = `Otari CORS check: this browser reached ${PRESETS.otari.completions} (HTTP ${response.status} without a key is expected). Direct static-host calls are allowed.`;
      if (status && !document.querySelector("#byok-key").value) {
        status.textContent = message;
      }
      return message;
    } catch (error) {
      const message = `Otari CORS diagnostic: this browser could not read ${PRESETS.otari.completions} (${error.message}). A static host needs the provider to allow browser preflight. Chat will fail until CORS succeeds; the local demo agent still works.`;
      if (status) {
        status.textContent = message;
      }
      return message;
    }
  }
}

function AppAudit(event, detail) {
  if (window.ClinicPulse && window.ClinicPulse.page) {
    window.ClinicPulse.page.recordAudit(event, detail);
  }
}

if (typeof window !== "undefined") {
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => GatewayDrawer.start());
  } else {
    GatewayDrawer.start();
  }
}
