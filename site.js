// Mounts the assistant inside the ClinicPulse page.
import { App } from "./app.js";
import { ChatFollow } from "./chat-follow.js";
import { Voice } from "./voice.js";

/**
 * Boots the official browser runtime and shows a consent dialog with the exact
 * JSON payload before either state-changing action runs.
 */
export class AssistantMount {
  static GREETING =
    "I can read simulated Ottawa clinic waits, rank clinics by travel time plus predicted wait, and prepare a wait report or local visit pass after you confirm.";

  static CONFIRM_MS = 25000;

  static DIALOGS = {
    submit_crowdsourced_wait_report: {
      title: "Submit this wait report?",
      sentence: "This updates simulated clinic wait telemetry in this browser only. Review the exact JSON payload before it is stored.",
      confirm: "Submit the wait report",
      decline: "Don't submit",
    },
    prepare_visit_handoff_pass: {
      title: "Create this visit handoff pass?",
      sentence: "The pass stays on this device. Review the exact JSON payload. Nothing is uploaded.",
      confirm: "Create the visit pass",
      decline: "Don't create",
    },
  };

  static async start() {
    const status = document.querySelector("#assistant-status");
    const siteBase = new URL("./", import.meta.url).href;
    try {
      const { boot } = await import("./runtime/index.js");
      const booted = await boot("#agent-app", {
        originUrl: siteBase,
        sandboxWorkerUrl: new URL("runtime/sandbox-worker.js", siteBase).href,
      });
      AssistantMount.engine = booted.engine;
      AssistantMount.defaultReview = booted.engine.onActionConfirm;
      booted.engine.onActionConfirm = AssistantMount.review;
      AssistantMount.defaultConsent = booted.engine.onConsent;
      booted.engine.onConsent = AssistantMount.consent;
      ChatFollow.start(document.querySelector("#agent-app"));
      Voice.mountAssistant();
      const needsKey = AssistantMount.needsKey(booted.engine);
      AssistantMount.paintModel(booted.engine, needsKey);
      status.textContent = needsKey
        ? "Assistant needs your AI provider key, or use the local demo agent above. Add a key in BYOK or AI model settings."
        : "Assistant connected to this page.";
      if (!needsKey) {
        AssistantMount.greet();
      }
      App.page.recordAudit("runtime.boot", { needsKey });
      return booted.engine;
    } catch (error) {
      status.textContent = "The assistant could not load. You can still use the page and the local demo agent.";
      console.error("Assistant startup failed", error);
      return null;
    }
  }

  static SITE_MODEL = "openai/gpt-oss-120b";

  static paintModel(engine, needsKey) {
    const line = document.querySelector("#assistant-model");
    if (!line) {
      return;
    }
    const chosen = String(engine?.modelOverride || "").trim();
    if (chosen) {
      line.textContent = `Active model: ${chosen}`;
      return;
    }
    if (!needsKey) {
      line.textContent = `Active model: ${AssistantMount.SITE_MODEL} (site default; your BYOK key can choose another).`;
      return;
    }
    line.textContent = `Active model: defaults depend on your BYOK key. Site default is ${AssistantMount.SITE_MODEL}.`;
  }

  static needsKey(engine) {
    return !engine.mockLLM
      && !engine.publisherFundedLLM
      && (!engine.byokKey || engine.byokKey === "demo");
  }

  static greet() {
    const first = document.querySelector("#ns-msgs .ns-msg.bot");
    if (first) {
      first.textContent = AssistantMount.GREETING;
    }
  }

  static async review(items) {
    let confirmed = false;
    const pageOrigin = new URL(document.URL).origin;
    if (items.length > 1) {
      for (const item of items) {
        if (item.origin === pageOrigin && Object.hasOwn(AssistantMount.DIALOGS, item.action)) {
          throw new Error(`Nothing ran. "${AssistantMount.DIALOGS[item.action].confirm}" needs its own confirmation.`);
        }
      }
    }
    const own = items.length === 1 && items[0].origin === pageOrigin;
    if (own && Object.hasOwn(AssistantMount.DIALOGS, items[0].action)) {
      const content = AssistantMount.dialogContent(items[0]);
      if (content.refusal) {
        throw new Error(content.refusal);
      }
      App.page.recordAudit("consent.prompt", { action: items[0].action, arguments: items[0].arguments });
      try {
        confirmed = await new Promise(AssistantMount.openDialog.bind(null, content));
      } catch (error) {
        App.page.recordAudit("consent.timeout", { action: items[0].action, reason: error?.message || "User did not confirm within 25s" });
        throw error;
      }
      App.page.recordAudit(confirmed ? "consent.allow" : "consent.decline", { action: items[0].action });
    } else {
      confirmed = await AssistantMount.defaultReview(items);
    }
    AssistantMount.keepFocusInChat();
    return confirmed;
  }

  static async consent(info) {
    const answer = AssistantMount.defaultConsent(info);
    const decision = await answer;
    AssistantMount.keepFocusInChat();
    return decision;
  }

  static dialogContent(item) {
    let details = {};
    try {
      details = AssistantMount.reviewDetails(item.action, item.arguments) || {};
    } catch (error) {
      console.error("Could not add details to the confirmation dialog", error);
    }
    return {
      ...AssistantMount.DIALOGS[item.action],
      details: details,
      refusal: details.refusal,
      exact: `${item.action} on ${item.origin} (${item.effect})\n${JSON.stringify(item.arguments, null, 2)}`,
    };
  }

  static reviewDetails(action, args) {
    if (action === "submit_crowdsourced_wait_report") {
      const check = App.page.checkWaitReport(args);
      if (!check.ok) {
        return { refusal: check.reason };
      }
      if (args.expectedVersion !== App.page.version) {
        return { refusal: "Clinic telemetry changed. Read the latest version and confirm again." };
      }
      return {
        Clinic: check.clinicName,
        "Wait minutes": String(check.waitMinutes),
        Note: check.note || "(none)",
        "Exact JSON": JSON.stringify(args),
      };
    }
    if (action === "prepare_visit_handoff_pass") {
      const check = App.page.checkHandoff(args);
      if (!check.ok) {
        return { refusal: check.reason };
      }
      return {
        Clinic: check.clinic.name,
        Address: check.clinic.address,
        Label: check.localLabel || "Visitor",
        "Exact JSON": JSON.stringify(args),
      };
    }
    return {};
  }

  static openDialog(content, resolve, reject) {
    const dialog = document.createElement("dialog");
    dialog.className = "assistant-review";
    dialog.setAttribute("aria-labelledby", "assistant-review-title");
    dialog.dataset.confirmMs = String(AssistantMount.CONFIRM_MS);
    AssistantMount.pinDialog(dialog);
    const cue = document.createElement("p");
    cue.className = "consent-countdown";
    cue.setAttribute("role", "status");
    const heading = document.createElement("h2");
    heading.id = "assistant-review-title";
    heading.textContent = content.title;
    heading.tabIndex = -1;
    heading.autofocus = true;
    const sentence = document.createElement("p");
    sentence.textContent = content.sentence;
    dialog.append(cue, heading, sentence);
    const exact = document.createElement("details");
    exact.open = true;
    const exactLabel = document.createElement("summary");
    exactLabel.textContent = "Exact JSON payload";
    const exactText = document.createElement("pre");
    exactText.textContent = content.exact;
    exact.append(exactLabel, exactText);
    const entries = Object.entries(content.details).filter(([label]) => label !== "Exact JSON");
    if (entries.length) {
      const list = document.createElement("dl");
      for (const [label, value] of entries) {
        const term = document.createElement("dt");
        term.textContent = label;
        const description = document.createElement("dd");
        description.textContent = String(value);
        list.append(term, description);
      }
      dialog.append(list);
    }
    const confirmButton = document.createElement("button");
    confirmButton.textContent = content.confirm;
    confirmButton.addEventListener("click", dialog.close.bind(dialog, "confirm"));
    const declineButton = document.createElement("button");
    declineButton.className = "assistant-decline";
    declineButton.textContent = content.decline;
    declineButton.addEventListener("click", dialog.close.bind(dialog, "decline"));
    dialog.addEventListener("cancel", (event) => {
      event.preventDefault();
      dialog.close("decline");
    });
    const started = Date.now();
    const paintCue = () => {
      const left = Math.max(0, Math.ceil((AssistantMount.CONFIRM_MS - (Date.now() - started)) / 1000));
      cue.textContent = left
        ? `Confirm or cancel within ${left}s. If you do not, this action is cancelled.`
        : "User did not confirm within 25s";
    };
    paintCue();
    const ticker = setInterval(paintCue, 250);
    const timeout = setTimeout(() => {
      if (dialog.isConnected && dialog.open) {
        dialog.close("timeout");
      }
    }, AssistantMount.CONFIRM_MS);
    dialog.addEventListener("close", () => {
      clearInterval(ticker);
      clearTimeout(timeout);
      const value = dialog.returnValue;
      dialog.remove();
      if (value === "timeout") {
        reject(new Error("User did not confirm within 25s"));
        return;
      }
      resolve(value === "confirm");
    });
    dialog.append(exact, confirmButton, declineButton);
    document.body.append(dialog);
    try {
      dialog.showModal();
    } catch (error) {
      clearInterval(ticker);
      clearTimeout(timeout);
      dialog.remove();
      reject(error);
    }
  }

  static pinDialog(dialog) {
    dialog.style.position = "fixed";
    dialog.style.inset = "0";
    dialog.style.margin = "auto";
    dialog.style.zIndex = "999999";
    dialog.style.height = "fit-content";
    dialog.style.width = "min(640px, calc(100vw - 32px))";
  }

  static keepFocusInChat() {
    if (document.activeElement === document.body || document.activeElement === null) {
      document.querySelector("#ns-input")?.focus();
    }
  }
}

if (typeof window !== "undefined") {
  await AssistantMount.start();
}
