/**
 * Deterministic local agent so judges can exercise every site action and
 * consent flow before entering an API key.
 */
import { App } from "./app.js";

const CLINIC_HINTS = [
  ["rideau", "rideau-walkin"],
  ["barrhaven", "barrhaven-walkin"],
  ["sandy", "sandyhill-chc"],
  ["bank", "bank-centretown"],
  ["centretown", "bank-centretown"],
  ["kanata", "kanata-walkin"],
  ["general", "toh-general-er"],
  ["civic", "toh-civic-er"],
];

class DemoAgent {
  static start() {
    const form = document.querySelector("#demo-form");
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      const text = document.querySelector("#demo-input").value.trim();
      await DemoAgent.run(text);
    });
  }

  static async run(text) {
    const output = document.querySelector("#demo-output");
    if (!text) {
      output.textContent = "Type a request or tap a chip.";
      return;
    }
    App.page.recordAudit("demo.request", { text });
    const lower = text.toLowerCase();
    if (/(911|chest pain|stroke|cannot breathe|can't breathe|douleur thoracique|souf)/i.test(text)) {
      output.textContent = "If this is chest pain, severe breathing trouble, or stroke symptoms, call 911 or go to the nearest ER. ClinicPulse cannot triage emergencies.";
      return;
    }
    try {
      if (/(report|wait report|soumis|rapò|minutes wait|minute wait)/i.test(lower) && /\d+/.test(lower)) {
        const minutes = Number((lower.match(/(\d{1,3})/) || [])[1]);
        const clinicId = DemoAgent.clinicFrom(lower) || "rideau-walkin";
        const result = await App.page.submitWaitReportWithConsent({
          clinicId,
          waitMinutes: minutes,
          note: "Local demo agent report",
        });
        output.textContent = JSON.stringify(result, null, 2);
        return;
      }
      if (/(handoff|visit pass|pass|fiche|kat vizit)/i.test(lower)) {
        const clinicId = DemoAgent.clinicFrom(lower) || (App.page.lastRoute && App.page.lastRoute.recommended.clinicId) || "kanata-walkin";
        const result = await App.page.prepareHandoffWithConsent({ clinicId, localLabel: "Demo visitor" });
        output.textContent = JSON.stringify(result, null, 2);
        return;
      }
      if (/(route|itinéraire|itineraire|wout|fastest|pi rapid|plus rapide|barrhaven|kanata|centretown|centre-ville|rideau|byward)/i.test(lower)) {
        const args = {
          originId: DemoAgent.originFrom(lower),
          mode: DemoAgent.modeFrom(lower),
          reason: DemoAgent.reasonFrom(lower),
        };
        const result = await App.page.applyRoute(args);
        output.textContent = JSON.stringify(result, null, 2);
        return;
      }
      const state = App.page.getState();
      App.page.recordAudit("get_ottawa_clinics_state", { via: "demo" });
      output.textContent = JSON.stringify(state, null, 2);
    } catch (error) {
      output.textContent = `Demo agent error: ${error.message}`;
    }
  }

  static originFrom(text) {
    if (text.includes("kanata")) return "kanata";
    if (text.includes("sandy")) return "sandyhill";
    if (text.includes("rideau") || text.includes("byward")) return "rideau";
    if (text.includes("centre-ville") || text.includes("centretown") || text.includes("downtown")) return "centretown";
    return "barrhaven";
  }

  static modeFrom(text) {
    if (text.includes("walk") || text.includes("marche") || text.includes("mache")) return "walk";
    if (text.includes("drive") || text.includes("voiture") || text.includes("machin")) return "drive";
    return "transit";
  }

  static reasonFrom(text) {
    if (text.includes("refill") || text.includes("renouvel")) return "refill";
    if (text.includes("injury") || text.includes("blessure")) return "injury";
    return "mild";
  }

  static clinicFrom(text) {
    const hit = CLINIC_HINTS.find(([hint]) => text.includes(hint));
    return hit ? hit[1] : null;
  }
}

if (typeof window !== "undefined") {
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => DemoAgent.start());
  } else {
    DemoAgent.start();
  }
}
