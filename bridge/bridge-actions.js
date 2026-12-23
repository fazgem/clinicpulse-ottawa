// Shared reads for other agent sites. The bridge frame has no ClinicPulse page,
// so this module reads the catalog and the wait model from clinics.js.
import {
  CLINICS,
  DATA_NOTICE,
  liveBusyness,
  predictWait,
  winterSurgeFactor,
} from "../clinics.js";
import { trustedHtml } from "../runtime/trusted-types.js";

class BridgeActions {
  static EVERY_SITE = ["*"];
  static PAGE = new URL("../index.html", import.meta.url).href;

  static registerActions(actions) {
    actions.register(BridgeActions.readStateAction());
    actions.register(BridgeActions.routeAction());
  }

  static readStateAction() {
    return {
      name: "get_ottawa_clinics_state",
      description:
        "Read Ottawa clinics, predicted waits, staffing and traffic signals, and the public page notice. Changes nothing.",
      effect: "read",
      availability: "bridge",
      callerOrigins: BridgeActions.EVERY_SITE,
      inputSchema: {
        type: "object",
        properties: {},
        additionalProperties: false,
      },
      execute: BridgeActions.readState,
    };
  }

  static async readState() {
    const page = await BridgeActions.readPage(BridgeActions.PAGE);
    const now = new Date();
    return {
      notice: DATA_NOTICE,
      urgency: page.querySelector(".urgency")?.textContent.trim() || "",
      winterSurgeFactor: winterSurgeFactor(now),
      liveBusyness: liveBusyness(now),
      clinics: CLINICS.map((clinic) => ({
        id: clinic.id,
        name: clinic.name,
        address: clinic.address,
        kind: clinic.kind,
        predictedWaitMin: predictWait(clinic, [], "mild", now),
        staffing: clinic.staffing,
      })),
    };
  }

  static routeAction() {
    return {
      name: "calculate_optimal_care_route",
      description:
        "Rank Ottawa clinics by travel time plus predicted wait for a neighbourhood origin, travel mode, and visit reason. Changes nothing.",
      effect: "read",
      availability: "bridge",
      callerOrigins: BridgeActions.EVERY_SITE,
      inputSchema: {
        type: "object",
        additionalProperties: false,
        properties: {
          originId: {
            type: "string",
            enum: ["barrhaven", "rideau", "centretown", "kanata", "sandyhill"],
            description: "Neighbourhood origin.",
          },
          mode: {
            type: "string",
            enum: ["drive", "transit", "walk"],
            description: "Travel mode.",
          },
          reason: {
            type: "string",
            enum: ["refill", "mild", "injury", "other"],
            description: "Non-emergency visit reason.",
          },
        },
      },
      execute: BridgeActions.calculateRoute,
    };
  }

  static async calculateRoute() {
    return {
      ok: false,
      reason: "Open ClinicPulse Ottawa to calculate a live route on the map. This bridge read can list clinic waits with get_ottawa_clinics_state.",
    };
  }

  static async readPage(url) {
    if (typeof DOMParser === "undefined") {
      throw new Error("Reading the site's page needs a browser.");
    }
    const response = await fetch(url);
    if (!response.ok) {
      throw new Error(`The site's page answered ${response.status}.`);
    }
    const page = new DOMParser().parseFromString(trustedHtml(await response.text()), "text/html");
    const base = page.createElement("base");
    base.href = url;
    page.head.prepend(base);
    return page;
  }
}

export const registerActions = BridgeActions.registerActions;
