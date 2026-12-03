import {
  EXTENSION_MESSAGE_SOURCE,
  PAGE_MESSAGE_SOURCE,
  type ExtensionCommand,
  type PageMessage,
  type RequestDelayChangedPayload,
} from "../shared/protocol";
import { MAX_REQUEST_DELAY, REQUEST_DELAY_PRESETS } from "../shared/constants";
import { formatRequestDelay } from "../shared/request-delay";

function sendCommand(tabId: number, command: Omit<ExtensionCommand, "source">) {
  chrome.tabs
    .sendMessage(tabId, { source: EXTENSION_MESSAGE_SOURCE, ...command })
    .catch(() => {});
}

function setupRequestDelay(tabId: number) {
  const sectionEl = document.getElementById("delay");
  const valueEl = document.getElementById("delay-value");
  const presetsEl = document.getElementById("delay-presets");
  const customFormEl = document.getElementById("delay-custom");
  const customInputEl = document.getElementById(
    "delay-custom-input"
  ) as HTMLInputElement | null;

  if (!sectionEl || !valueEl || !presetsEl || !customFormEl || !customInputEl) {
    return;
  }

  customInputEl.max = String(MAX_REQUEST_DELAY);

  const setDelay = (delay: number) => {
    sendCommand(tabId, { type: "SET_REQUEST_DELAY", payload: { delay } });
  };

  const presetButtons = REQUEST_DELAY_PRESETS.map((ms) => {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = formatRequestDelay(ms);
    button.addEventListener("click", () => setDelay(ms));
    presetsEl.appendChild(button);

    return { ms, button };
  });

  const render = (delay: number) => {
    sectionEl.hidden = false;
    valueEl.textContent = formatRequestDelay(delay);
    valueEl.classList.toggle("active", delay > 0);

    for (const { ms, button } of presetButtons) {
      button.classList.toggle("selected", ms === delay);
    }
  };

  customFormEl.addEventListener("submit", (e) => {
    e.preventDefault();

    const ms = Math.round(Number(customInputEl.value));

    if (!Number.isFinite(ms) || ms < 0) return;

    setDelay(Math.min(ms, MAX_REQUEST_DELAY));
    customInputEl.value = "";
  });

  chrome.runtime.onMessage.addListener((message: PageMessage, sender) => {
    if (sender.tab?.id !== tabId) return;

    if (message?.source !== PAGE_MESSAGE_SOURCE) return;

    if (message.type !== "REQUEST_DELAY_CHANGED") return;

    render((message.payload as RequestDelayChangedPayload).delay);
  });

  sendCommand(tabId, { type: "REQUEST_DELAY_STATUS" });
}

async function init() {
  const statusEl = document.getElementById("status");
  const statusTextEl = document.getElementById("status-text");

  if (!statusEl || !statusTextEl) return;

  try {
    const [tab] = await chrome.tabs.query({
      active: true,
      currentWindow: true,
    });

    if (!tab?.id) {
      statusTextEl.textContent = "No active tab";
      return;
    }

    setupRequestDelay(tab.id);

    const response = await chrome.runtime.sendMessage({
      type: "GET_DETECTION_STATUS",
      tabId: tab.id,
    });

    if (response?.detected) {
      statusEl.classList.remove("not-detected");
      statusEl.classList.add("detected");
      statusTextEl.textContent = "Spoosh detected on this page";
    } else {
      statusTextEl.textContent = "Spoosh not detected";
    }
  } catch {
    statusTextEl.textContent = "Unable to check status";
  }
}

init();
