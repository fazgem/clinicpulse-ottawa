/**
 * Browser voice input and optional spoken replies.
 *
 * Uses only the Web Speech APIs already in the browser. No audio is uploaded
 * by this site, and spoken words never confirm a write action.
 */

const LANGS = {
  en: { id: "en", pill: "EN", speech: "en-CA", label: "English (Canada)" },
  fr: { id: "fr", pill: "FR", speech: "fr-CA", label: "Français (Canada)" },
  ht: { id: "ht", pill: "HT", speech: "ht-HT", label: "Kreyòl Ayisyen" },
};

const STORE_KEY = "clinicpulse-voice-lang";

/**
 * Shared microphone, language pill, and read-aloud controls.
 */
export class Voice {
  static recognition = null;
  static listeningTarget = null;
  static replyOn = false;
  static speaking = false;

  /**
   * Current language id: en, fr, or ht.
   *
   * :return: Language id.
   */
  static langId() {
    const saved = sessionStorage.getItem(STORE_KEY);
    return LANGS[saved] ? saved : "en";
  }

  /**
   * SpeechRecognition constructor, including the WebKit prefix.
   *
   * :return: Constructor or null.
   */
  static recognitionCtor() {
    return window.SpeechRecognition || window.webkitSpeechRecognition || null;
  }

  /**
   * Bind the demo agent controls after the page is ready.
   */
  static mountDemo() {
    const host = document.querySelector("#demo-voice");
    if (!host || host.dataset.ready === "true") {
      return;
    }
    host.dataset.ready = "true";
    Voice.paintBar(host, "demo");
    Voice.watchDemoOutput();
  }

  /**
   * Insert a voice bar above the official assistant input after boot.
   */
  static mountAssistant() {
    const inputBar = document.querySelector("#agent-app .ns-inputbar");
    if (!inputBar || document.querySelector("#assistant-voice")) {
      return;
    }
    const host = document.createElement("div");
    host.id = "assistant-voice";
    host.className = "voice-bar";
    inputBar.parentNode.insertBefore(host, inputBar);
    Voice.paintBar(host, "assistant");
    Voice.watchAssistantReplies();
  }

  /**
   * Draw the microphone, language pills, and reply toggle into a host.
   *
   * :param host: Empty voice bar.
   * :param target: demo or assistant.
   */
  static paintBar(host, target) {
    host.classList.add("voice-bar");
    host.replaceChildren();

    const speak = document.createElement("button");
    speak.type = "button";
    speak.className = "voice-speak";
    speak.dataset.voiceTarget = target;
    speak.textContent = "🎙️ Speak";
    speak.setAttribute("aria-pressed", "false");

    const langs = document.createElement("div");
    langs.className = "voice-langs";
    langs.setAttribute("role", "group");
    langs.setAttribute("aria-label", "Voice language");
    for (const lang of Object.values(LANGS)) {
      const pill = document.createElement("button");
      pill.type = "button";
      pill.className = "voice-lang";
      pill.dataset.lang = lang.id;
      pill.textContent = lang.pill;
      pill.title = lang.label;
      pill.setAttribute("aria-pressed", lang.id === Voice.langId() ? "true" : "false");
      pill.addEventListener("click", () => Voice.setLang(lang.id));
      langs.append(pill);
    }

    const reply = document.createElement("button");
    reply.type = "button";
    reply.className = "voice-reply ghost";
    reply.dataset.voiceTarget = target;
    reply.textContent = "🔊 Voice reply";
    reply.setAttribute("aria-pressed", "false");

    const stop = document.createElement("button");
    stop.type = "button";
    stop.className = "voice-stop ghost";
    stop.textContent = "Stop";
    stop.hidden = true;

    const status = document.createElement("p");
    status.className = "voice-status";
    status.setAttribute("role", "status");
    status.textContent = Voice.recognitionCtor()
      ? "Voice stays in this browser. Writes still need the on-screen consent dialog."
      : "This browser cannot listen. Type your request instead.";

    speak.addEventListener("click", () => Voice.toggleListen(target, speak, status));
    reply.addEventListener("click", () => Voice.toggleReply(reply, stop, status, target));
    stop.addEventListener("click", () => Voice.stopSpeaking(stop));

    if (!Voice.recognitionCtor()) {
      speak.disabled = true;
    }

    host.append(speak, langs, reply, stop, status);
  }

  /**
   * Save the language and refresh every pill.
   *
   * :param langId: en, fr, or ht.
   */
  static setLang(langId) {
    if (!LANGS[langId]) {
      return;
    }
    sessionStorage.setItem(STORE_KEY, langId);
    document.querySelectorAll(".voice-lang").forEach((pill) => {
      pill.setAttribute("aria-pressed", pill.dataset.lang === langId ? "true" : "false");
    });
  }

  /**
   * Start or stop listening for one input.
   *
   * :param target: demo or assistant.
   * :param button: Speak button.
   * :param status: Status line.
   */
  static toggleListen(target, button, status) {
    if (Voice.listeningTarget === target && Voice.recognition) {
      Voice.recognition.stop();
      return;
    }
    Voice.startListen(target, button, status, LANGS[Voice.langId()].speech, false);
  }

  /**
   * Start SpeechRecognition and send the transcript to the active input.
   *
   * :param target: demo or assistant.
   * :param button: Speak button.
   * :param status: Status line.
   * :param speechLang: BCP 47 tag.
   * :param fellBack: True when Haitian Creole already failed.
   */
  static startListen(target, button, status, speechLang, fellBack) {
    const Ctor = Voice.recognitionCtor();
    if (!Ctor) {
      status.textContent = "This browser cannot listen. Type your request instead.";
      return;
    }
    Voice.stopSpeaking();
    const recognition = new Ctor();
    recognition.lang = speechLang;
    recognition.interimResults = true;
    recognition.continuous = false;
    Voice.recognition = recognition;
    Voice.listeningTarget = target;
    button.classList.add("listening");
    button.setAttribute("aria-pressed", "true");
    button.textContent = "Listening...";
    status.textContent = fellBack
      ? "Listening... Haitian Creole speech is not available here, so this try uses a fallback language."
      : "Listening...";

    recognition.onresult = (event) => {
      let finalText = "";
      let interim = "";
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const piece = event.results[i][0].transcript;
        if (event.results[i].isFinal) {
          finalText += piece;
        } else {
          interim += piece;
        }
      }
      if (interim) {
        status.textContent = `Listening... ${interim}`;
      }
      if (finalText.trim()) {
        Voice.applyTranscript(target, finalText.trim());
        status.textContent = `Heard: ${finalText.trim()}`;
      }
    };

    recognition.onerror = (event) => {
      const code = event.error || "error";
      if (!fellBack && Voice.langId() === "ht" && (code === "language-not-supported" || code === "bad-grammar")) {
        Voice.startListen(target, button, status, "fr-CA", true);
        return;
      }
      if (code === "not-allowed" || code === "service-not-allowed") {
        status.textContent = "Microphone permission was declined. Type your request instead.";
        return;
      }
      if (code === "no-speech") {
        status.textContent = "No speech was heard. Tap Speak and try again.";
        return;
      }
      status.textContent = "Voice input stopped. Type your request, or tap Speak again.";
    };

    recognition.onend = () => {
      if (Voice.recognition !== recognition) {
        return;
      }
      Voice.recognition = null;
      Voice.listeningTarget = null;
      button.classList.remove("listening");
      button.setAttribute("aria-pressed", "false");
      button.textContent = "🎙️ Speak";
      if (status.textContent === "Listening...") {
        status.textContent = "Voice stays in this browser. Writes still need the on-screen consent dialog.";
      }
    };

    try {
      recognition.start();
    } catch (error) {
      status.textContent = "Voice input could not start. Type your request instead.";
      button.classList.remove("listening");
      button.textContent = "🎙️ Speak";
    }
  }

  /**
   * Put the transcript in the active input and send it.
   *
   * :param target: demo or assistant.
   * :param text: Final transcript.
   */
  static applyTranscript(target, text) {
    if (target === "demo") {
      const input = document.querySelector("#demo-input");
      const form = document.querySelector("#demo-form");
      if (!input || !form) {
        return;
      }
      input.value = text.slice(0, 240);
      form.requestSubmit();
      return;
    }
    const input = document.querySelector("#ns-input");
    const send = document.querySelector("#ns-send");
    if (!input || !send) {
      return;
    }
    input.value = text;
    input.dispatchEvent(new Event("input", { bubbles: true }));
    send.click();
  }

  /**
   * Turn spoken replies on or off. Off is the default.
   *
   * :param button: Voice reply toggle.
   * :param stop: Stop button.
   * :param status: Status line.
   * :param target: demo or assistant.
   */
  static toggleReply(button, stop, status, target) {
    Voice.replyOn = !Voice.replyOn;
    document.querySelectorAll(".voice-reply").forEach((toggle) => {
      toggle.setAttribute("aria-pressed", Voice.replyOn ? "true" : "false");
      toggle.classList.toggle("on", Voice.replyOn);
    });
    if (!Voice.replyOn) {
      Voice.stopSpeaking(stop);
      status.textContent = "Voice reply is off.";
      return;
    }
    status.textContent = "Voice reply is on. The latest recommendation can be read aloud.";
    Voice.speakLatest(target, stop);
  }

  /**
   * Speak the latest demo or assistant summary.
   *
   * :param target: demo or assistant.
   * :param stop: Stop button, optional.
   */
  static speakLatest(target, stop) {
    const text = target === "demo" ? Voice.demoSummary() : Voice.assistantSummary();
    Voice.speak(text, stop);
  }

  /**
   * Short spoken summary of the demo output.
   *
   * :return: Sentence or excerpt.
   */
  static demoSummary() {
    const raw = document.querySelector("#demo-output")?.textContent || "";
    return Voice.summarize(raw);
  }

  /**
   * Latest assistant reply text.
   *
   * :return: Sentence or excerpt.
   */
  static assistantSummary() {
    const bots = [...document.querySelectorAll("#ns-msgs .ns-msg.bot, #ns-msgs .ns-msg")];
    const last = bots.filter((node) => node.classList.contains("bot") || node.dataset.role === "assistant").at(-1)
      || bots.at(-1);
    return Voice.summarize(last?.textContent || "");
  }

  /**
   * Turn a JSON dump or chat reply into a short spoken summary.
   *
   * :param raw: Source text.
   * :return: Spoken text.
   */
  static summarize(raw) {
    const text = String(raw || "").trim();
    if (!text) {
      return "";
    }
    try {
      const data = JSON.parse(text);
      if (data.recommended?.name) {
        const pharmacy = data.recommended.nearbyPharmacy?.name;
        return `Recommended clinic: ${data.recommended.name}. Total time to care ${data.recommended.totalMin} minutes.${pharmacy ? ` Nearby pharmacy: ${pharmacy}.` : ""}`;
      }
      if (data.pass?.clinicName) {
        const pharmacy = data.pass.nearbyPharmacy?.name;
        return `Visit pass for ${data.pass.clinicName}.${pharmacy ? ` Nearby pharmacy: ${pharmacy}.` : ""}`;
      }
      if (data.ok === false && data.reason) {
        return data.reason;
      }
    } catch {
      /* plain chat text */
    }
    return text.replace(/\s+/g, " ").slice(0, 420);
  }

  /**
   * Speak text with speechSynthesis when the reply toggle is on.
   *
   * :param text: Words to speak.
   * :param stop: Stop button, optional.
   */
  static speak(text, stop) {
    if (!Voice.replyOn || !text || !window.speechSynthesis) {
      return;
    }
    if (document.querySelector("dialog[open]")) {
      return;
    }
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    const lang = LANGS[Voice.langId()];
    utterance.lang = lang.speech;
    const voices = window.speechSynthesis.getVoices();
    const match = voices.find((voice) => voice.lang === lang.speech)
      || voices.find((voice) => voice.lang.toLowerCase().startsWith(lang.speech.slice(0, 2)))
      || (lang.id === "ht" ? voices.find((voice) => voice.lang.toLowerCase().startsWith("fr")) : null);
    if (match) {
      utterance.voice = match;
    }
    const stopButtons = stop ? [stop] : [...document.querySelectorAll(".voice-stop")];
    Voice.speaking = true;
    stopButtons.forEach((button) => {
      button.hidden = false;
    });
    utterance.onstart = () => {
      Voice.speaking = true;
      stopButtons.forEach((button) => {
        button.hidden = false;
      });
    };
    utterance.onend = () => {
      Voice.speaking = false;
      stopButtons.forEach((button) => {
        button.hidden = true;
      });
    };
    utterance.onerror = utterance.onend;
    window.speechSynthesis.speak(utterance);
  }

  /**
   * Stop any spoken reply.
   *
   * :param stop: Stop button, optional.
   */
  static stopSpeaking(stop) {
    if (window.speechSynthesis) {
      window.speechSynthesis.cancel();
    }
    Voice.speaking = false;
    const buttons = stop ? [stop] : [...document.querySelectorAll(".voice-stop")];
    buttons.forEach((button) => {
      button.hidden = true;
    });
  }

  /**
   * Read a new demo result aloud when the toggle is on.
   */
  static watchDemoOutput() {
    const output = document.querySelector("#demo-output");
    if (!output) {
      return;
    }
    const observer = new MutationObserver(() => {
      if (Voice.replyOn) {
        Voice.speakLatest("demo");
      }
    });
    observer.observe(output, { childList: true, characterData: true, subtree: true });
  }

  /**
   * Read a new assistant reply aloud when the toggle is on.
   */
  static watchAssistantReplies() {
    const messages = document.querySelector("#ns-msgs");
    if (!messages) {
      return;
    }
    let last = Voice.assistantSummary();
    const observer = new MutationObserver(() => {
      if (document.querySelector("dialog[open]")) {
        Voice.stopSpeaking();
        return;
      }
      const next = Voice.assistantSummary();
      if (Voice.replyOn && next && next !== last) {
        last = next;
        Voice.speak(next);
      }
    });
    observer.observe(messages, { childList: true, subtree: true, characterData: true });
  }
}

if (typeof window !== "undefined") {
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => Voice.mountDemo());
  } else {
    Voice.mountDemo();
  }
}
