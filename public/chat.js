/**
 * EPLER AI chat client.
 * All conversation text is inserted with textContent to prevent HTML injection.
 */
const chatMessages = document.getElementById("chat-messages");
const userInput = document.getElementById("user-input");
const sendButton = document.getElementById("send-button");
const typingIndicator = document.getElementById("typing-indicator");
const statusIndicator = document.getElementById("connection-status");
const clearButton = document.getElementById("clear-button");
const voiceButton = document.getElementById("voice-button");
const speakButton = document.getElementById("speak-button");const companion = document.getElementById("epler-companion");
const companionCaption = document.getElementById("companion-caption");
const companionStateLabel = document.getElementById("companion-state-label");

function setCompanionState(state, caption) {
  if (!companion) return;
  const allowed = ["idle", "listening", "thinking", "speaking"];
  const next = allowed.includes(state) ? state : "idle";
  companion.dataset.state = next;
  if (companionStateLabel) companionStateLabel.textContent = next.toUpperCase();
  if (caption && companionCaption) companionCaption.textContent = caption;
}
window.eplerNativeSpeechState = (state) => {
  if (state === "speaking") {
    setCompanionState("speaking", "I\u0027m speaking with you.");
  } else if (state === "idle") {
    setCompanionState("idle", "I\u0027m here. What shall we do next?");
    companion?.style.removeProperty("--speech-open");
  }
};

function updateCompanionLipSync(start, end, text = lastAssistantReply) {
  if (!companion || companion.dataset.state !== "speaking") return;
  const segment = text.slice(Math.max(0, start), Math.max(start, end)).toLowerCase();
  const vowelCount = (segment.match(/[aeiouy]/g) || []).length;
  const opening = Math.min(13, 3 + vowelCount * 1.7 + Math.min(segment.length, 5) * 0.45);
  companion.style.setProperty("--speech-open", opening.toFixed(1) + "px");
}
window.eplerNativeSpeechProgress = (start, end) => updateCompanionLipSync(start, end);
const SpeechRecognitionAPI = window.SpeechRecognition || window.webkitSpeechRecognition;
let speechRecognition = null;
let lastAssistantReply = "";

const welcomeMessage = "Hello. I'm EPLER AI. What would you like to work on?";
let chatHistory = [];
const MAX_CHAT_HISTORY_MESSAGES = 20;
let isProcessing = false;

function trimChatHistory() {
  while (chatHistory.length > MAX_CHAT_HISTORY_MESSAGES) chatHistory.shift();
  // Keep the retained context aligned to a complete user turn.
  if (chatHistory[0]?.role === "assistant") chatHistory.shift();
}

userInput.addEventListener("input", () => {
  userInput.style.height = "auto";
  userInput.style.height = Math.min(userInput.scrollHeight, 180) + "px";
});

userInput.addEventListener("keydown", (event) => {
  if (event.key === "Enter" && !event.shiftKey) {
    event.preventDefault();
    sendMessage();
  }
});

document.getElementById("chat-form").addEventListener("submit", (event) => {
  event.preventDefault();
  sendMessage();
});
clearButton?.addEventListener("click", clearConversation);

window.eplerNativeVoiceResult = (transcript) => {
  if (typeof transcript !== "string") return;
  userInput.value = transcript;
  userInput.dispatchEvent(new Event("input"));
  userInput.focus();
};

if (!SpeechRecognitionAPI) {
  if (voiceButton && window.EplerNative && typeof window.EplerNative.startVoiceInput === "function") {
    voiceButton.addEventListener("click", () => {
      if (!window.EplerNative.startVoiceInput()) renderMessage("assistant", "Android voice recognition could not be started."); else setCompanionState("listening", "I\u0027m listening. Take your time.");
    });
  } else if (voiceButton) {
    voiceButton.disabled = true;
    voiceButton.title = "Voice input is not supported by this browser.";
  }
} else {
  speechRecognition = new SpeechRecognitionAPI();
  speechRecognition.lang = navigator.language || "en-US";
  speechRecognition.interimResults = true;
  speechRecognition.continuous = false;
  speechRecognition.onstart = () => { voiceButton.textContent = "Stop"; voiceButton.setAttribute("aria-label", "Stop voice input"); setCompanionState("listening", "I\u0027m listening. Take your time."); };
  speechRecognition.onend = () => { voiceButton.textContent = "Mic"; voiceButton.setAttribute("aria-label", "Start voice input"); setCompanionState("idle", "I\u0027m here. What shall we do next?"); };
  speechRecognition.onerror = (event) => { setCompanionState("idle", "I couldn\u0027t hear that clearly. Try again or type."); renderMessage("assistant", "Voice input stopped: " + (event.error || "microphone unavailable") + ". You can type instead."); };
  speechRecognition.onresult = (event) => {
    let transcript = "";
    for (let i = event.resultIndex; i < event.results.length; i++) transcript += event.results[i][0].transcript;
    userInput.value = transcript.trim();
    userInput.dispatchEvent(new Event("input"));
  };
  voiceButton?.addEventListener("click", () => {
    if (isProcessing) return;
    try {
      if (voiceButton.textContent === "Stop") speechRecognition.stop();
      else speechRecognition.start();
    } catch { renderMessage("assistant", "Voice input is already starting or unavailable. Please try again."); }
  });
}

speakButton?.addEventListener("click", () => {
  if (!lastAssistantReply) {
    renderMessage("assistant", "There is no reply to speak yet.");
    return;
  }
  // Use Android's configured device voice in the native app; browser speech is the fallback.
  if (window.EplerNative && typeof window.EplerNative.speak === "function") {
    if (!window.EplerNative.speak(lastAssistantReply)) renderMessage("assistant", "Android text-to-speech is not ready."); else setCompanionState("speaking", "I\u0027m speaking with you.");
  } else if ("speechSynthesis" in window) {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(lastAssistantReply);
    utterance.lang = navigator.language || "en-US";
    utterance.onstart = () => setCompanionState("speaking", "I\u0027m speaking with you.");
    utterance.onboundary = (event) => {
      const start = event.charIndex || 0;
      updateCompanionLipSync(start, start + (event.charLength || 2), lastAssistantReply);
    };
    const resetMouth = () => {
      setCompanionState("idle", "I\u0027m here. What shall we do next?");
      companion?.style.removeProperty("--speech-open");
    };
    utterance.onend = resetMouth;
    utterance.onerror = resetMouth;
    window.speechSynthesis.speak(utterance);
  } else {
    renderMessage("assistant", "Spoken replies are not available in this browser yet.");
  }
});

document.querySelectorAll("[data-open-app]").forEach((button) => {
  button.addEventListener("click", () => openPhoneApp(button.dataset.openApp));
});

document.getElementById("floating-assistant-button")?.addEventListener("click", () => {
  if (!window.EplerNative || typeof window.EplerNative.enableFloatingAssistant !== "function") {
    renderMessage("assistant", "The floating assistant requires the native EPLER AI Android app.");
    return;
  }
  const started = window.EplerNative.enableFloatingAssistant();
  renderMessage("assistant", started
    ? "Floating assistant enabled. Use its close control to stop it."
    : "Android opened the overlay permission screen if permission was missing. Grant Display over other apps, return to EPLER AI, then tap Floating assistant again.");
});

function openPhoneApp(appId) {
  if (!window.EplerNative || typeof window.EplerNative.openApp !== "function") {
    renderMessage("assistant", "Opening installed apps is available in the EPLER AI Android app. In a browser, use the service website instead.");
    return false;
  }
  const opened = window.EplerNative.openApp(appId);
  renderMessage("assistant", opened ? "Opening " + appId + " on your phone." : "I could not open " + appId + ". It may not be installed.");
  return opened;
}

function handleExplicitAppCommand(message) {
  const match = message.trim().match(/^(?:please\s+)?(?:open|go\s+to|launch)\s+(?:my\s+)?(email|gmail|facebook|instagram|tiktok|threads|whatsapp|telegram)(?:\s+app)?[.!]?$/i);
  if (!match) return false;
  const appId = match[1].toLowerCase() === "email" ? "gmail" : match[1].toLowerCase();
  openPhoneApp(appId);
  return true;
}

function renderMessage(role, content) {
  const message = document.createElement("article");
  message.className = `message ${role}-message`;
  const label = document.createElement("span");
  label.className = "message-label";
  label.textContent = role === "user" ? "YOU" : "EPLER AI";
  const paragraph = document.createElement("p");
  paragraph.textContent = content;
  message.append(label, paragraph);
  chatMessages.appendChild(message);
  chatMessages.scrollTop = chatMessages.scrollHeight;
  return paragraph;
}

function clearConversation() {
  if (speechRecognition) { try { speechRecognition.stop(); } catch {} }
  if (window.EplerNative && typeof window.EplerNative.stopSpeech === "function") window.EplerNative.stopSpeech();
  setCompanionState("idle", "A fresh conversation. I\u0027m ready.");
  if ("speechSynthesis" in window) window.speechSynthesis.cancel();
  lastAssistantReply = "";
  if (isProcessing) return;
  chatHistory = [];
  chatMessages.replaceChildren();
  renderMessage("assistant", welcomeMessage);
  userInput.focus();
}

async function checkConnection() {
  if (!statusIndicator) return;
  try {
    const health = await fetch("/api/health", { cache: "no-store" });
    if (!health.ok) throw new Error("API unavailable");

    // The chat API is owner-only. Check the session before enabling the composer
    // so signed-out users get a clear sign-in path instead of a failed chat turn.
    const sessionResponse = await fetch("/api/auth/session", {
      credentials: "same-origin",
      cache: "no-store"
    });
    if (!sessionResponse.ok) throw new Error("Session check unavailable");
    const session = await sessionResponse.json();
    if (session.authenticated !== true) {
      statusIndicator.textContent = "SIGN IN REQUIRED";
      statusIndicator.dataset.state = "error";
      window.location.replace("/auth.html");
      return;
    }

    statusIndicator.textContent = "SYSTEM READY";
    statusIndicator.dataset.state = "ready";
  } catch {
    statusIndicator.textContent = "CONNECTION CHECK FAILED";
    statusIndicator.dataset.state = "error";
  }
}

async function sendMessage() {
  const message = userInput.value.trim();
  if (!message || isProcessing) return;
  if (handleExplicitAppCommand(message)) {
    renderMessage("user", message);
    userInput.value = "";
    userInput.style.height = "auto";
    return;
  }

  isProcessing = true;
  setCompanionState("thinking", "I\u0027m thinking through that with you.");
  userInput.disabled = true;
  sendButton.disabled = true;
  renderMessage("user", message);
  userInput.value = "";
  userInput.style.height = "auto";
  typingIndicator?.classList.add("visible");
  chatHistory.push({ role: "user", content: message });
  trimChatHistory();

  let assistantParagraph;
  let responseText = "";

  try {
    assistantParagraph = renderMessage("assistant", "");
    const response = await fetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messages: chatHistory })
    });

    if (!response.ok) {
      let detail = "EPLER AI couldn't process that request.";
      try {
        const errorBody = await response.json();
        if (typeof errorBody.error === "string") detail = errorBody.error;
      } catch { /* Keep the safe fallback message. */ }
      throw new Error(detail);
    }
    if (!response.body) throw new Error("The response stream was unavailable.");

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    let finished = false;

    while (!finished) {
      const { value, done } = await reader.read();
      buffer += decoder.decode(value || new Uint8Array(), { stream: !done });
      const parsed = consumeSseEvents(buffer, done);
      buffer = parsed.buffer;

      for (const data of parsed.events) {
        if (data === "[DONE]") {
          finished = true;
          break;
        }
        try {
          const chunk = JSON.parse(data);
          const text = typeof chunk.response === "string"
            ? chunk.response
            : typeof chunk.choices?.[0]?.delta?.content === "string"
              ? chunk.choices[0].delta.content
              : "";
          if (text) {
            responseText += text;
            assistantParagraph.textContent = responseText;
            chatMessages.scrollTop = chatMessages.scrollHeight;
          }
          if (chunk.error) throw new Error("The AI provider returned an error.");
        } catch (error) {
          if (error instanceof SyntaxError) {
            console.warn("Skipping an unrecognized stream event.");
          } else {
            throw error;
          }
        }
      }
      if (done) finished = true;
    }

    if (!responseText) {
      assistantParagraph.textContent = "I didn't receive a response. Please try again.";
      chatHistory.pop();
    } else {
      chatHistory.push({ role: "assistant", content: responseText });
      trimChatHistory();
      lastAssistantReply = responseText;
    }
  } catch (error) {
    console.error("EPLER AI request error:", error);
    if (assistantParagraph) assistantParagraph.textContent = error.message || "Something went wrong. Please try again.";
    else renderMessage("assistant", error.message || "Something went wrong. Please try again.");
    // Remove the failed user turn so the next request does not send a broken history.
    chatHistory.pop();
  } finally {
    typingIndicator?.classList.remove("visible");
    setCompanionState("idle", responseText ? "I\u0027ve got a response ready. Tap Speak to hear me." : "I\u0027m here. You can try again.");
    isProcessing = false;
    userInput.disabled = false;
    sendButton.disabled = false;
    userInput.focus();
  }
}

function consumeSseEvents(input, flush = false) {
  const normalized = input.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const chunks = normalized.split("\n\n");
  const remainder = flush ? "" : (chunks.pop() ?? "");
  if (flush && chunks.length === 0 && normalized.trim()) chunks.push(normalized);
  else if (flush && chunks.length > 0 && chunks[chunks.length - 1].trim()) chunks.push(chunks.pop());
  const events = [];

  for (const rawEvent of chunks) {
    const data = rawEvent
      .split("\n")
      .filter((line) => line.startsWith("data:"))
      .map((line) => line.slice(5).replace(/^ /, ""));
    if (data.length) events.push(data.join("\n"));
  }
  return { events, buffer: remainder };
}

renderMessage("assistant", welcomeMessage);
checkConnection();

if ("serviceWorker" in navigator && window.isSecureContext) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch((error) => {
      console.warn("EPLER AI offline shell could not be enabled:", error);
    });
  }, { once: true });
}
