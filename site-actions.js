// Registers ClinicPulse Ottawa operations with the agent runtime.
// agent-manifest.json loads this module through "actions.module". Only the names in
// "actions.agentTools" become model tools, called website_<name>.
import { App } from "./app.js";

/**
 * Four shared typed actions used by the page controls and the in-browser agent.
 *
 * Reads return data. The two state-changing actions are marked irreversible so the
 * runtime asks the visitor first and the confirmation dialog can show the exact JSON.
 */
class SiteActions {
  static registerActions(actions) {
    actions.register(SiteActions.readStateAction());
    actions.register(SiteActions.routeAction());
    actions.register(SiteActions.waitReportAction());
    actions.register(SiteActions.handoffAction());
  }

  static readStateAction() {
    return {
      name: "get_ottawa_clinics_state",
      description:
        "Read Ottawa clinics, predicted waits, staffing and traffic signals, the current origin, travel mode, visit reason, last route, and the telemetry version. Call it before answering about waits or clinics, and again in each turn that needs it.",
      effect: "read",
      inputSchema: {
        type: "object",
        properties: {},
        additionalProperties: false,
      },
      execute: SiteActions.readState,
    };
  }

  static readState() {
    return App.page.getState();
  }

  static routeAction() {
    return {
      name: "calculate_optimal_care_route",
      description:
        "Rank Ottawa clinics by Total Time to Care = travel time + predicted wait. Pass originId (barrhaven, rideau, centretown, kanata, sandyhill), mode (drive, transit, walk), and reason (refill, mild, injury, other). Changes nothing. Call it when the visitor asks where to go.",
      effect: "read",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        properties: {
          originId: {
            type: "string",
            enum: ["barrhaven", "rideau", "centretown", "kanata", "sandyhill"],
            description: "Neighbourhood origin from the page presets.",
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
      execute: SiteActions.calculateRoute,
    };
  }

  static async calculateRoute(args) {
    const result = App.page.calculateRoute(args);
    if (result.ok) {
      await App.page.applyRoute(args);
    }
    return result;
  }

  static waitReportAction() {
    return {
      name: "submit_crowdsourced_wait_report",
      description:
        "Store a crowdsourced wait report for one clinic. First ask for clinicId and waitMinutes. In the turn you call it, first call website_get_ottawa_clinics_state and pass its version as expectedVersion. The browser asks the visitor to confirm the exact JSON payload. Does not send data to a server.",
      effect: "irreversible",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["clinicId", "waitMinutes", "expectedVersion"],
        properties: {
          clinicId: {
            type: "string",
            enum: App.catalogIds(),
            description: "Clinic id from website_get_ottawa_clinics_state.",
          },
          waitMinutes: {
            type: "integer",
            minimum: 0,
            maximum: 600,
            description: "Wait the visitor observed, in minutes.",
          },
          note: {
            type: "string",
            maxLength: 180,
            description: "Optional short note. No health-card numbers.",
          },
          expectedVersion: {
            type: "integer",
            minimum: 0,
            description: "Latest telemetry version from website_get_ottawa_clinics_state in this turn.",
          },
        },
      },
      execute: SiteActions.submitWaitReport,
    };
  }

  static submitWaitReport(args) {
    return App.page.submitWaitReport(args);
  }

  static handoffAction() {
    return {
      name: "prepare_visit_handoff_pass",
      description:
        "Create a local visit summary card with a SHA-256 hash. First ask which clinicId to use. In the turn you call it, first call website_get_ottawa_clinics_state and pass its version as expectedVersion. The browser asks the visitor to confirm. Nothing is uploaded.",
      effect: "irreversible",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["clinicId", "expectedVersion"],
        properties: {
          clinicId: {
            type: "string",
            enum: App.catalogIds(),
            description: "Clinic id from website_get_ottawa_clinics_state.",
          },
          localLabel: {
            type: "string",
            maxLength: 40,
            description: "Optional local nickname stored only on this device.",
          },
          expectedVersion: {
            type: "integer",
            minimum: 0,
            description: "Latest telemetry version from website_get_ottawa_clinics_state in this turn.",
          },
        },
      },
      execute: SiteActions.prepareHandoff,
    };
  }

  static prepareHandoff(args) {
    return App.page.prepareHandoff(args);
  }
}

export const registerActions = SiteActions.registerActions;
