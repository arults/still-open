/**
 * Still Open — read what is already written on a ticket.
 * No model. If the ticket cannot be read, do not say it is clear to close.
 */

export const DONE_STATUSES = new Set([
  "done",
  "closed",
  "resolved",
  "cancelled",
  "canceled",
  "complete",
  "completed",
  "shipped",
  "won't do",
  "wont do",
  "won't fix",
  "wont fix",
  "duplicate",
  "declined",
]);

const BLOCKED_BY_TYPES = new Set([
  "is blocked by",
  "blocked by",
  "depends on",
]);

export function isDoneStatus(status, statusCategory) {
  const cat = String(statusCategory || "").trim().toLowerCase();
  if (cat === "done") return true;
  const s = String(status || "").trim().toLowerCase();
  return DONE_STATUSES.has(s);
}

export function emptyTicket() {
  return {
    key: "",
    title: "",
    status: "",
    statusCategory: "",
    description: "",
    links: [],
    subtasks: [],
    comments: [],
  };
}

/**
 * Parse a plain-text ticket. Missing KEY/TITLE is allowed if a description,
 * links, or comments section is present. A blank string is unreadable.
 */
export function parseTicketText(text) {
  const raw = String(text ?? "").replace(/\r\n/g, "\n");
  if (!raw.trim()) {
    return { ok: false, reason: "couldn't read this ticket", ticket: emptyTicket() };
  }

  const ticket = emptyTicket();
  const lines = raw.split("\n");

  function readHeaderValue(prefix) {
    const re = new RegExp("^" + prefix + "\\s*:\\s*(.*)$", "i");
    for (const line of lines) {
      const m = line.match(re);
      if (m) return m[1].trim();
    }
    return "";
  }

  ticket.key = readHeaderValue("KEY");
  ticket.title = readHeaderValue("TITLE");
  ticket.status = readHeaderValue("STATUS");
  ticket.statusCategory = readHeaderValue("STATUS_CATEGORY");

  const sectionAt = (name) => {
    const re = new RegExp("^" + name + "\\s*:\\s*$", "i");
    return lines.findIndex((line) => re.test(line.trim()));
  };

  const sectionNames = ["DESCRIPTION", "LINKS", "SUBTASKS", "COMMENTS"];
  const starts = sectionNames.map((name) => ({ name, index: sectionAt(name) }));

  function bodyOf(name) {
    const start = starts.find((s) => s.name === name);
    if (!start || start.index < 0) return null;
    const later = starts
      .filter((s) => s.index > start.index)
      .sort((a, b) => a.index - b.index);
    const end = later.length ? later[0].index : lines.length;
    return lines.slice(start.index + 1, end).join("\n");
  }

  const descriptionBody = bodyOf("DESCRIPTION");
  if (descriptionBody != null) {
    ticket.description = descriptionBody.replace(/^\n+|\n+$/g, "");
  } else {
    // Freeform paste: treat the whole text as a description if no sections exist.
    const hasAnySection = starts.some((s) => s.index >= 0);
    if (!hasAnySection) {
      ticket.description = raw.trim();
    }
  }

  const linksBody = bodyOf("LINKS");
  if (linksBody) {
    ticket.links = parseLinks(linksBody);
  }

  const subtasksBody = bodyOf("SUBTASKS");
  if (subtasksBody) {
    ticket.subtasks = parseSubtasks(subtasksBody);
  }

  const commentsBody = bodyOf("COMMENTS");
  if (commentsBody) {
    ticket.comments = parseComments(commentsBody);
  }

  const readable =
    ticket.key ||
    ticket.title ||
    ticket.description.trim() ||
    ticket.links.length ||
    ticket.subtasks.length ||
    ticket.comments.length;

  if (!readable) {
    return { ok: false, reason: "couldn't read this ticket", ticket };
  }

  return { ok: true, ticket };
}

function parseLinks(body) {
  const links = [];
  for (const rawLine of body.split("\n")) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    // is blocked by PAY-118 (Open) Update the billing email
    const m = line.match(
      /^(is blocked by|blocked by|depends on|is depended on by|blocks|relates to|related to|clones|is cloned by)\s+([A-Z][A-Z0-9]+-\d+)\s*(?:\(([^)]+)\))?\s*(.*)$/i
    );
    if (!m) continue;
    links.push({
      type: m[1].trim().toLowerCase(),
      key: m[2],
      status: (m[3] || "").trim(),
      title: (m[4] || "").trim(),
    });
  }
  return links;
}

function parseSubtasks(body) {
  const subtasks = [];
  for (const rawLine of body.split("\n")) {
    const line = rawLine.trim().replace(/^[-*]\s+/, "");
    if (!line || line.startsWith("#")) continue;
    const m = line.match(/^([A-Z][A-Z0-9]+-\d+[A-Za-z0-9-]*)\s*(?:\(([^)]+)\))?\s*(.*)$/);
    if (!m) continue;
    subtasks.push({
      key: m[1],
      status: (m[2] || "").trim(),
      title: (m[3] || "").trim(),
    });
  }
  return subtasks;
}

function parseComments(body) {
  const comments = [];
  let current = null;
  for (const rawLine of body.split("\n")) {
    const header = rawLine.match(/^([A-Za-z][A-Za-z0-9 ._-]{0,40}):\s*(.*)$/);
    const looksLikeHeader =
      header &&
      !/^(https?|http|ftp)$/i.test(header[1]) &&
      header[1].length <= 40;
    if (looksLikeHeader) {
      if (current) comments.push(current);
      current = { author: header[1].trim(), body: header[2] };
      continue;
    }
    if (current) {
      current.body = (current.body ? current.body + "\n" : "") + rawLine;
    }
  }
  if (current) comments.push(current);
  return comments.map((c) => ({ author: c.author, body: c.body.replace(/\s+$/g, "") }));
}

export function extractCheckboxes(description) {
  const items = [];
  const lines = String(description || "").split("\n");
  for (const raw of lines) {
    // A space or an empty pair ("[ ]", "[]") is unchecked. "x" is checked.
    // Jira wiki markup writes an open box as "[]".
    const m = raw.match(/^\s*(?:[-*]|\d+[.)])\s+\[([ xX]?)\]\s+(.*)$/);
    if (!m) continue;
    const checked = m[1] === "x" || m[1] === "X";
    const text = m[2].trim();
    if (!text) continue;
    items.push({ checked, text });
  }
  return items;
}

function lastNonEmptyLine(text) {
  const lines = String(text || "").split("\n");
  for (let i = lines.length - 1; i >= 0; i--) {
    const t = lines[i].trim();
    if (t) return t;
  }
  return "";
}

export function questionSentence(body) {
  const last = lastNonEmptyLine(body);
  const parts = last.split(/(?<=[.!])\s+/);
  for (let i = parts.length - 1; i >= 0; i--) {
    const part = parts[i].trim();
    if (part.endsWith("?")) return part;
  }
  return last;
}

export function isQuestionComment(body) {
  const last = lastNonEmptyLine(body);
  return last.endsWith("?");
}

/**
 * A question stays open until a later comment, from someone else,
 * whose last line does not end with a question mark.
 */
export function unansweredQuestions(comments) {
  const list = Array.isArray(comments) ? comments : [];
  const open = [];
  for (let i = 0; i < list.length; i++) {
    const comment = list[i];
    if (!isQuestionComment(comment.body)) continue;
    const answered = list.slice(i + 1).some((later) => {
      if (!later.author || !comment.author) return false;
      if (later.author.trim().toLowerCase() === comment.author.trim().toLowerCase()) {
        return false;
      }
      return !isQuestionComment(later.body);
    });
    if (!answered) {
      const last = lastNonEmptyLine(comment.body);
      open.push({
        kind: "question",
        text: `${comment.author} asked: ${questionSentence(comment.body)}`,
        author: comment.author,
        body: comment.body,
      });
    }
  }
  return open;
}

export function analyzeTicket(ticket) {
  if (!ticket || typeof ticket !== "object") {
    return {
      ok: false,
      reason: "couldn't read this ticket",
      stillOpen: [],
      markedDone: false,
      ticket: emptyTicket(),
    };
  }

  const description = String(ticket.description || "");
  const hasAnyContent =
    String(ticket.key || "").trim() ||
    String(ticket.title || "").trim() ||
    description.trim() ||
    (ticket.links && ticket.links.length) ||
    (ticket.subtasks && ticket.subtasks.length) ||
    (ticket.comments && ticket.comments.length);

  if (!hasAnyContent) {
    return {
      ok: false,
      reason: "couldn't read this ticket",
      stillOpen: [],
      markedDone: false,
      ticket,
    };
  }

  const stillOpen = [];

  for (const box of extractCheckboxes(description)) {
    if (!box.checked) {
      stillOpen.push({ kind: "checkbox", text: box.text });
    }
  }

  for (const link of ticket.links || []) {
    const type = String(link.type || "").trim().toLowerCase();
    if (!BLOCKED_BY_TYPES.has(type)) continue;
    if (isDoneStatus(link.status, link.statusCategory)) continue;
    const title = String(link.title || "").trim();
    const key = String(link.key || "").trim();
    stillOpen.push({
      kind: "blocker",
      text: title ? `Blocked by ${key}: ${title}` : `Blocked by ${key || "an open ticket"}`,
      key,
      status: link.status || "",
    });
  }

  for (const sub of ticket.subtasks || []) {
    if (isDoneStatus(sub.status, sub.statusCategory)) continue;
    const title = String(sub.title || "").trim();
    const key = String(sub.key || "").trim();
    stillOpen.push({
      kind: "subtask",
      text: title ? `${key}: ${title}` : `${key || "A subtask"} is still open`,
      key,
      status: sub.status || "",
    });
  }

  stillOpen.push(...unansweredQuestions(ticket.comments || []));

  return {
    ok: true,
    reason: "",
    stillOpen,
    markedDone: isDoneStatus(ticket.status, ticket.statusCategory),
    ticket,
  };
}

export function analyzeTicketText(text) {
  const parsed = parseTicketText(text);
  if (!parsed.ok) {
    return {
      ok: false,
      reason: parsed.reason,
      stillOpen: [],
      markedDone: false,
      ticket: parsed.ticket,
    };
  }
  return analyzeTicket(parsed.ticket);
}

export function summarize(result) {
  if (!result.ok) {
    return {
      hero: "—",
      line: result.reason || "couldn't read this ticket",
      tone: "unread",
    };
  }
  const n = result.stillOpen.length;
  if (n === 0) {
    return {
      hero: "Clear",
      line: result.markedDone
        ? "Nothing still open on this ticket."
        : "Nothing still open on this ticket.",
      tone: "clear",
    };
  }
  return {
    hero: String(n),
    line: result.markedDone
      ? n === 1
        ? "Marked done, 1 still open."
        : `Marked done, ${n} still open.`
      : n === 1
        ? "still open"
        : "still open",
    tone: result.markedDone ? "done-open" : "open",
  };
}
