import { analyzeTicketText, decodeShareHash, encodeShareHash, summarize } from "./still-open.mjs";

const form = document.getElementById("lookup");
const ticketEl = document.getElementById("ticket");
const hero = document.getElementById("hero");
const line = document.getElementById("line");
const kicker = document.getElementById("kicker");
const items = document.getElementById("items");
const stage = document.querySelector(".stage");
const chips = [...document.querySelectorAll(".chip")];
const copy = document.getElementById("copy");

const KIND_LABEL = {
  checkbox: "Unchecked",
  blocker: "Blocked by",
  subtask: "Subtask",
  question: "Question",
};

function setPressed(name) {
  for (const chip of chips) {
    chip.setAttribute("aria-pressed", chip.dataset.fixture === name ? "true" : "false");
  }
}

function show(result) {
  const summary = summarize(result);
  stage.dataset.tone = summary.tone;
  hero.textContent = summary.hero;
  line.textContent = summary.line;
  items.replaceChildren();

  const ticket = result.ticket || {};
  const bits = [ticket.key, ticket.title].filter(Boolean);
  const status = ticket.status ? ` · ${ticket.status}` : "";
  kicker.textContent = bits.length ? bits.join(" — ") + status : "";

  if (!result.ok) return;

  for (const item of result.stillOpen) {
    const li = document.createElement("li");
    li.dataset.kind = item.kind || "";
    const kind = document.createElement("span");
    kind.className = "kind";
    kind.textContent = KIND_LABEL[item.kind] || item.kind;
    li.append(kind, document.createTextNode(item.text));
    items.append(li);
  }
}

function remember(text) {
  const next = "#" + encodeShareHash(text);
  if (location.hash !== next) history.replaceState(null, "", next);
}

function look() {
  remember(ticketEl.value);
  show(analyzeTicketText(ticketEl.value));
}

async function loadFixture(name) {
  const response = await fetch(`./fixtures/${name}`);
  if (!response.ok) {
    show({
      ok: false,
      reason: "couldn't read this ticket",
      stillOpen: [],
      markedDone: false,
      ticket: {},
    });
    return;
  }
  ticketEl.value = await response.text();
  setPressed(name);
  look();
}

for (const chip of chips) {
  chip.addEventListener("click", () => {
    loadFixture(chip.dataset.fixture);
  });
}

form.addEventListener("submit", (event) => {
  event.preventDefault();
  setPressed("");
  look();
});

ticketEl.addEventListener("input", () => setPressed(""));

copy.addEventListener("click", async () => {
  remember(ticketEl.value);
  const url = location.href;
  try {
    await navigator.clipboard.writeText(url);
    copy.textContent = "Copied";
  } catch {
    copy.textContent = "Copy the address";
  }
  setTimeout(() => {
    copy.textContent = "Copy link";
  }, 1600);
});

if (location.hash) {
  ticketEl.value = decodeShareHash(location.hash);
  setPressed("");
  look();
} else {
  loadFixture("open-work.txt");
}
