# ClinicPulse Ottawa

Fazabil Labs · Cognizant Open Agentic Web Challenge

ClinicPulse Ottawa is a zero-backend, mobile-first static site that ranks Ottawa walk-in care by **Travel Time + Predicted Clinic Wait Time = Total Time to Care**. Clinic addresses are real. Waits, staffing, traffic, and “live” busyness are **simulated**: a winter respiratory surge baseline plus optional crowdsourced logs stored only in the visitor’s browser.

This is not a diagnostic tool. Chest pain, severe breathing trouble, or stroke symptoms: call 911 or go to the nearest ER.

## Run locally

Needs Node.js 22 or newer.

```shell
node ../oaw-spec-ref/skills/agentify-website/scripts/serve_site.mjs . --port 8765
```

Open http://127.0.0.1:8765/

The local demo agent runs every site action and consent flow with no API key. To chat with the published network on a model, open **BYOK** or **⚙ AI model settings** and paste a key for Otari, OpenAI, or Gemini. Keys stay in this browser.

Voice uses the browser’s own `SpeechRecognition` and `speechSynthesis`. **Speak** fills and sends the demo or assistant request in EN-CA, FR-CA, or Haitian Creole when the browser supports it. **Voice reply** is off until you turn it on. Spoken words never confirm a wait report or visit pass: the on-screen JSON consent dialog is still required.

Clinic cards and the visit handoff pass show a nearby pharmacy from a local directory. That list stays on the page. No patient data is shared and no ad tracker is loaded.

Otari defaults: Provider URL `https://api.otari.ai/api/v1` (completions at `https://api.otari.ai/api/v1/chat/completions`), model `openai/gpt-oss-120b`. The official runtime appends `/chat/completions` and sends `Authorization: Bearer <key>`. Paste the raw `otk_v1_` key; the BYOK drawer strips `export OTARI_API_KEY=`, quotes, and a `Bearer ` prefix. Saving in BYOK writes the runtime keys `nsweb-byok-tab-key`, `nsweb-byok-router`, and `nsweb-byok-model`, then reloads so ClinicPulse Ottawa Assistant boots with that key. Hosted Otari currently allows browser CORS (`Access-Control-Allow-Origin: *`). A 401 response body is shown in the BYOK and assistant status lines.

## Build and check the agent network

```shell
node ../oaw-spec-ref/skills/agentify-website/scripts/build_network.mjs clinicpulse_ottawa.hocon --manifest agent-manifest.json
node ../oaw-spec-ref/skills/agentify-website/scripts/build_network.mjs clinicpulse_ottawa.hocon --manifest agent-manifest.json --check
```

## Site actions

| Action | Effect | Role |
| --- | --- | --- |
| `get_ottawa_clinics_state` | read | Clinics, predicted waits, staffing/traffic signals |
| `calculate_optimal_care_route` | read | Rank by total time to care |
| `submit_crowdsourced_wait_report` | irreversible | Human-in-the-loop consent with the exact JSON payload |
| `prepare_visit_handoff_pass` | irreversible | Local SHA-256 visit card, no PII egress |

The two state-changing actions are marked `irreversible` so the official runtime asks the visitor before they run.

## Hosting

Production base URL for GitHub Pages: `https://fazgem.github.io/clinicpulse-ottawa/`

The network URL is that folder, then the network name: `https://fazgem.github.io/clinicpulse-ottawa/clinicpulse_ottawa`. Other agent sites that call it get no site tools, so their assistant points to this site's page.

`agent-manifest.json` keeps relative paths. The assistant boots from the folder that holds that file, so the same bundle works on this GitHub Pages path and on the local preview. `llm_router.base_url` stays the Otari router `https://api.otari.ai/api/v1`.

GitHub Pages or Cloudflare Pages can serve this folder as a static site. Send `Access-Control-Allow-Origin: *` on `agent-manifest.json`, `clinicpulse_ottawa.network.json`, `links.json`, `agent-mcp.json`, and the `.well-known/` files. `_headers` lists those paths for Netlify-compatible hosts. GitHub Pages does not apply `_headers`, and it serves `.well-known/` under the project path rather than at the domain root. `.nojekyll` keeps GitHub Pages from skipping those files.

## License

MIT. See [LICENSE](LICENSE). Map tiles © OpenStreetMap contributors. Leaflet is BSD-2-Clause.
