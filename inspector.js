/**
 * Collapsible Open Agentic Web Inspector: artifact links plus a live audit trace.
 */
class Inspector {
  static start() {
    Inspector.render();
    window.addEventListener("clinicpulse-audit", () => Inspector.render());
  }

  static render() {
    const trace = document.querySelector("#audit-trace");
    const page = window.ClinicPulse && window.ClinicPulse.page;
    if (!page || !page.audit.length) {
      trace.textContent = "No tool calls yet.";
      return;
    }
    trace.textContent = page.audit
      .map((entry) => `${entry.at}  ${entry.event}\n${JSON.stringify(entry.detail, null, 2)}`)
      .join("\n\n");
  }
}

if (typeof window !== "undefined") {
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => Inspector.start());
  } else {
    Inspector.start();
  }
}
