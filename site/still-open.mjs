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
  const hasAnySection = starts.some((s) => s.index >= 0);
  if (descriptionBody != null) {
    ticket.description = descriptionBody.replace(/^\n+|\n+$/g, "");
  } else if (!hasAnySection) {
    ticket.description = raw.trim();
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

  if (!hasAnySection) {
    ticket.links = parseLinks(raw);
    const linked = new Set(ticket.links.map((link) => link.key));
    ticket.subtasks = parseSubtasks(raw).filter((sub) => !linked.has(sub.key));
    ticket.comments = explicitComments(raw);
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

const NOT_A_PERSON = /^(key|title|status|status_category|description|links|subtasks|comments|acceptance|summary)$/i;

function explicitComments(text) {
  const comments = [];
  const lines = String(text || "").split("\n");
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    const labeled = line.match(/^([A-Z][A-Za-z]+(?: [A-Z][A-Za-z]+){0,2}):\s+(\S.*)$/);
    if (labeled && !NOT_A_PERSON.test(labeled[1])) {
      comments.push({ author: labeled[1], body: labeled[2] });
      continue;
    }
    if (/^[A-Z][a-z]+(?: [A-Z][a-z]+){0,2}$/.test(line)) {
      const next = (lines[i + 1] || "").trim();
      if (next.endsWith("?")) {
        comments.push({ author: line, body: next });
        i += 1;
      }
    }
  }
  return comments;
}

export function extractCheckboxes(description) {
  const items = [];
  const lines = String(description || "").split("\n");
  for (const raw of lines) {
    // "- [ ]", "* [ ]", "1. []", wiki "[]", and a bare "[x]".
    const m = raw.match(/^\s*(?:(?:[-*]|\d+[.)])\s+)?\[([ xX]?)\]\s*(.*)$/);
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
  const fromJson = analyzeJsonPaste(text);
  if (fromJson) return fromJson;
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

function statusParts(status) {
  if (!status || typeof status !== "object") {
    return { status: String(status || ""), statusCategory: "" };
  }
  const category = status.statusCategory || {};
  return {
    status: String(status.name || ""),
    statusCategory: String(category.key || category.name || ""),
  };
}

function childrenText(node) {
  if (node == null) return "";
  if (typeof node === "string") return node;
  if (node.type === "text") return node.text || "";
  if (node.type === "hardBreak") return "\n";
  if (node.type === "emoji") return node.attrs?.text || node.attrs?.shortName || "";
  if (node.type === "mention") return node.attrs?.text || "";
  if (node.type === "inlineCard" || node.type === "blockCard") return node.attrs?.url || "";
  if (node.type === "status") return node.attrs?.text || "";
  if (Array.isArray(node.content)) return node.content.map(childrenText).join("");
  return "";
}

export function adfToText(node) {
  if (node == null) return "";
  if (typeof node === "string") return node;
  if (typeof node !== "object") return "";
  if (node.type === "code" || node.type === "codeBlock") return "";
  if (node.type === "taskItem") {
    const state = String(node.attrs?.state || "").toUpperCase();
    const checked = state === "DONE" || node.attrs?.checked === true;
    const text = childrenText(node).replace(/\s+/g, " ").trim();
    if (!text) return "";
    return `${checked ? "- [x] " : "- [ ] "}${text}\n`;
  }
  if (node.type === "text" || node.type === "hardBreak" || node.type === "emoji" || node.type === "mention") {
    return childrenText(node);
  }
  const inner = Array.isArray(node.content) ? node.content.map(adfToText).join("") : "";
  const flow = new Set([
    "doc",
    "bulletList",
    "orderedList",
    "taskList",
    "table",
    "tableRow",
    "mediaGroup",
    "mediaSingle",
    "expand",
    "nestedExpand",
    "layout",
    "layoutColumn",
    "blockCard",
    "inlineCard",
  ]);
  if (!node.type || flow.has(node.type)) return inner;
  const body = inner.replace(/\s+$/g, "");
  return body ? `${body}\n` : "";
}

export function descriptionToText(description) {
  if (description == null) return "";
  if (typeof description === "string") return description.replace(/\r\n/g, "\n");
  if (typeof description === "object") return adfToText(description).replace(/\n{3,}/g, "\n\n").trim();
  return "";
}

function linksFrom(issuelinks) {
  const links = [];
  for (const link of issuelinks) {
    const pairs = [];
    if (link?.inwardIssue) pairs.push([link.type?.inward, link.inwardIssue]);
    if (link?.outwardIssue) pairs.push([link.type?.outward, link.outwardIssue]);
    for (const [type, issue] of pairs) {
      const parts = statusParts(issue?.fields?.status);
      links.push({
        type: String(type || "").trim().toLowerCase(),
        key: String(issue?.key || ""),
        status: parts.status,
        statusCategory: parts.statusCategory,
        title: String(issue?.fields?.summary || ""),
      });
    }
  }
  return links;
}

function subtasksFrom(subtasks) {
  return subtasks.map((sub) => {
    const parts = statusParts(sub?.fields?.status);
    return {
      key: String(sub?.key || ""),
      status: parts.status,
      statusCategory: parts.statusCategory,
      title: String(sub?.fields?.summary || ""),
    };
  });
}

function commentsFrom(comments) {
  return comments
    .map((comment, index) => ({
      author: String(comment?.author?.displayName || comment?.author?.accountId || "").trim(),
      body: descriptionToText(comment?.body),
      created: String(comment?.created || ""),
      index,
    }))
    .sort((a, b) => a.created.localeCompare(b.created) || a.index - b.index)
    .map(({ author, body }) => ({ author, body }));
}

export function issueToTicket(issue) {
  const fields = issue?.fields || {};
  const parts = statusParts(fields.status);
  return {
    key: String(issue?.key || ""),
    title: String(fields.summary || ""),
    status: parts.status,
    statusCategory: parts.statusCategory,
    description: descriptionToText(fields.description),
    links: Array.isArray(fields.issuelinks) ? linksFrom(fields.issuelinks) : [],
    subtasks: Array.isArray(fields.subtasks) ? subtasksFrom(fields.subtasks) : [],
    comments: Array.isArray(fields.comment?.comments) ? commentsFrom(fields.comment.comments) : [],
  };
}

function looksLikeJiraIssue(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const fields = value.fields;
  if (!fields || typeof fields !== "object" || Array.isArray(fields)) return false;
  return (
    "summary" in fields ||
    "description" in fields ||
    "comment" in fields ||
    "issuelinks" in fields ||
    "subtasks" in fields ||
    "status" in fields
  );
}

function analyzeJsonPaste(text) {
  const raw = String(text ?? "").trim();
  if (!raw.startsWith("{")) return null;
  let value;
  try {
    value = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!looksLikeJiraIssue(value)) {
    return {
      ok: false,
      reason: "couldn't read this ticket",
      stillOpen: [],
      markedDone: false,
      ticket: emptyTicket(),
    };
  }
  return analyzeTicket(issueToTicket(value));
}

export function encodeShareHash(text) {
  const bytes = new TextEncoder().encode(String(text ?? ""));
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return "t." + btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/g, "");
}

export function decodeShareHash(hash) {
  const token = String(hash ?? "").replace(/^#/, "");
  if (!token.startsWith("t.")) return "";
  const body = token.slice(2).replaceAll("-", "+").replaceAll("_", "/");
  const padded = body + "=".repeat((4 - (body.length % 4)) % 4);
  try {
    const binary = atob(padded);
    const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
    return new TextDecoder().decode(bytes);
  } catch {
    return "";
  }
}
