import { analyzeTicketText, summarize } from "../../lib/still-open.mjs";
import openWork from "../../fixtures/open-work.txt";
import doneTooSoon from "../../fixtures/done-too-soon.txt";
import clearTicket from "../../fixtures/clear.txt";
import unreadable from "../../fixtures/unreadable.txt";

const SAMPLES = {
  "open-work.txt": openWork,
  "done-too-soon.txt": doneTooSoon,
  "clear.txt": clearTicket,
  "unreadable.txt": unreadable,
};

const KIND_LABEL = {
  checkbox: "Unchecked",
  blocker: "Blocked by",
  subtask: "Subtask",
  question: "Question",
};

const PREVIEW_LINE =
  "Only what is already written on the ticket. This is a local preview, not a live Forge install.";
const PANEL_LINE = "Only what is already written on the ticket.";

function unread() {
  return {
    ok: false,
    reason: "couldn't read this ticket",
    stillOpen: [],
    markedDone: false,
    ticket: {},
  };
}

function bridgeReady() {
  return typeof globalThis.__bridge?.callBridge === "function";
}

export async function connectForge() {
  if (window.parent === window && !bridgeReady()) return null;
  const started = Date.now();
  while (!bridgeReady() && Date.now() - started < 2000) {
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  if (!bridgeReady()) return { unavailable: true };
  try {
    return await import("./forge-bridge.js");
  } catch {
    return { unavailable: true };
  }
}

export function mount(doc = document) {
  const form = doc.getElementById("lookup");
  const ticketEl = doc.getElementById("ticket");
  const hero = doc.getElementById("hero");
  const line = doc.getElementById("line");
  const kicker = doc.getElementById("kicker");
  const items = doc.getElementById("items");
  const stage = doc.querySelector(".stage");
  const honest = doc.getElementById("honest");
  const chips = [...doc.querySelectorAll(".chip")];

  function setPressed(name) {
    for (const chip of chips) {
      chip.setAttribute("aria-pressed", chip.dataset.fixture === name ? "true" : "false");
    }
  }

  function show(result) {
    const summary = result?.summary || summarize(result || unread());
    stage.dataset.tone = summary.tone || "unread";
    hero.textContent = summary.hero || "—";
    line.textContent = summary.line || "";
    items.replaceChildren();

    const ticket = result?.ticket || {};
    const bits = [ticket.key, ticket.title].filter(Boolean);
    const status = ticket.status ? ` · ${ticket.status}` : "";
    kicker.textContent = bits.length ? `${bits.join(" — ")}${status}` : "";

    if (!result?.ok) return;
    for (const item of result.stillOpen || []) {
      const li = doc.createElement("li");
      const kind = doc.createElement("span");
      kind.className = "kind";
      kind.textContent = KIND_LABEL[item.kind] || item.kind;
      li.append(kind, doc.createTextNode(item.text));
      items.append(li);
    }
  }

  function look() {
    show(analyzeTicketText(ticketEl.value));
  }

  function showSample(name) {
    if (!Object.prototype.hasOwnProperty.call(SAMPLES, name)) {
      show(unread());
      return;
    }
    ticketEl.value = SAMPLES[name];
    setPressed(name);
    look();
  }

  for (const chip of chips) {
    chip.addEventListener("click", () => {
      showSample(chip.dataset.fixture);
    });
  }

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    setPressed("");
    look();
  });

  ticketEl.addEventListener("input", () => setPressed(""));

  return { show, showSample, look };
}

async function start() {
  const view = mount(document);
  const forge = await connectForge();
  if (!forge) {
    document.body.dataset.surface = "preview";
    const honest = document.getElementById("honest");
    if (honest) honest.textContent = PREVIEW_LINE;
    return;
  }

  document.body.dataset.surface = "jira";
  const honest = document.getElementById("honest");
  if (honest) honest.textContent = PANEL_LINE;

  async function load() {
    if (forge.unavailable || typeof forge.invoke !== "function") {
      view.show(unread());
      return;
    }
    try {
      const result = await forge.invoke("getStillOpen");
      if (!result || typeof result !== "object" || !result.summary) {
        view.show(unread());
        return;
      }
      view.show(result);
    } catch {
      view.show(unread());
    }
  }

  if (forge.events && typeof forge.events.on === "function") {
    try {
      forge.events.on("JIRA_ISSUE_CHANGED", () => {
        load();
      });
    } catch {
      // The first read still stands if the product event is unavailable.
    }
  }
  await load();
}

if (typeof document !== "undefined") {
  start();
}
