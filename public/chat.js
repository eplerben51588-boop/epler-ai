/** EPLER AI chat client. All message content is rendered as text, never HTML. */
const chatMessages = document.getElementById("chat-messages");
const userInput = document.getElementById("user-input");
const sendButton = document.getElementById("send-button");
const typingIndicator = document.getElementById("typing-indicator");

let chatHistory = [];
let isProcessing = false;

userInput.addEventListener("input", function () {
  this.style.height = "auto";
  this.style.height = this.scrollHeight + "px";
});

userInput.addEventListener("keydown", (event) => {
  if (event.key === "Enter" && !event.shiftKey) {
    event.preventDefault();
    sendMessage();
  }
});
sendButton.addEventListener("click", sendMessage);

function addMessageToChat(role, content) {
  const messageEl = document.createElement("div");
  messageEl.className = `message ${role}-message`;
  const paragraph = document.createElement("p");
  paragraph.textContent = content;
  messageEl.appendChild(paragraph);
  chatMessages.appendChild(messageEl);
  chatMessages.scrollTop = chatMessages.scrollHeight;
  return paragraph;
}

function consumeSseEvents(buffer) {
  let normalized = buffer.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const events = [];
  let eventEndIndex;
  while ((eventEndIndex = normalized.indexOf("\n\n")) !== -1) {
    const rawEvent = normalized.slice(0, eventEndIndex);
    normalized = normalized.slice(eventEndIndex + 2);
    const dataLines = rawEvent.split("\n")
      .filter((line) => line.startsWith("data:"))
      .map((line) => line.slice(5).replace(/^ /, ""));
    if (dataLines.length) events.push(dataLines.join("\n"));
  }
  return { events, buffer: normalized };
}

function extractContent(data) {
  if (typeof data.response === "string") return data.response;
  const content = data.choices?.[0]?.delta?.content;
  return typeof content === "string" ? content : "";
}

async function sendMessage() {
  const message = userInput.value.trim();
  if (!message || isProcessing) return;

  isProcessing = true;
  userInput.disabled = true;
  sendButton.disabled = true;
  addMessageToChat("user", message);
  userInput.value = "";
  userInput.style.height = "auto";
  typingIndicator.classList.add("visible");
  chatHistory.push({ role: "user", content: message });

  let assistantText = "";
  let assistantParagraph = null;

  try {
    assistantParagraph = addMessageToChat("assistant", "");
    const response = await fetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messages: chatHistory }),
    });

    if (!response.ok) {
      let detail = "The service returned an error. Please try again.";
      try {
        const payload = await response.json();
        if (typeof payload.error === "string") detail = payload.error;
      } catch (_) {}
      throw new Error(detail);
    }
    if (!response.body) throw new Error("The response stream was unavailable.");

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    let finished = false;

    const processEvents = (events) => {
      for (const data of events) {
        if (data === "[DONE]") {
          finished = true;
          break;
        }
        try {
          assistantText += extractContent(JSON.parse(data));
          assistantParagraph.textContent = assistantText;
          chatMessages.scrollTop = chatMessages.scrollHeight;
        } catch (error) {
          console.warn("Skipped an invalid stream event.", error);
        }
      }
    };

    while (!finished) {
      const { done, value } = await reader.read();
      if (done) {
        buffer += decoder.decode();
        const finalBatch = consumeSseEvents(buffer + "\n\n");
        processEvents(finalBatch.events);
        break;
      }
      buffer += decoder.decode(value, { stream: true });
      const parsed = consumeSseEvents(buffer);
      buffer = parsed.buffer;
      processEvents(parsed.events);
    }

    if (assistantText) chatHistory.push({ role: "assistant", content: assistantText });
    else assistantParagraph.textContent = "I couldn't generate a response. Please try again.";
  } catch (error) {
    console.error("EPLER AI request error:", error);
    if (assistantParagraph && !assistantText) {
      assistantParagraph.textContent = error instanceof Error
        ? error.message
        : "Sorry, something went wrong. Please try again.";
    } else if (!assistantParagraph) {
      addMessageToChat("assistant", "Sorry, something went wrong. Please try again.");
    }
  } finally {
    typingIndicator.classList.remove("visible");
    isProcessing = false;
    userInput.disabled = false;
    sendButton.disabled = false;
    userInput.focus();
  }
}
