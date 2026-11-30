/**
 * Read a Jira issue into the Still Open ticket shape.
 * Reading fails closed: a ticket that cannot be read is not Clear.
 * This module does not create issues, links, comments, or checklist items.
 */

import { analyzeTicket, emptyTicket, summarize } from "../lib/still-open.mjs";

export const UNREADABLE = "couldn't read this ticket";

const ISSUE_KEY = /^[A-Z][A-Z0-9_]*-\d+$/;
const COMMENT_PAGE = 100;
const COMMENT_CAP = 500;

export function issueKeyFromContext(context) {
  const extension = context?.extension || {};
  const raw = extension.issue?.key || extension.issueKey || "";
  const key = String(raw).trim();
  return ISSUE_KEY.test(key) ? key : "";
}

export function isAuthChallenge(error) {
  return Boolean(error) && error.name === "NEEDS_AUTHENTICATION_ERR";
}

export function unreadableResult() {
  return present({
    ok: false,
    reason: UNREADABLE,
    stillOpen: [],
    markedDone: false,
    ticket: emptyTicket(),
  });
}

export function present(result) {
  const summary = summarize(result);
  const ticket = result.ticket || emptyTicket();
  return {
    ok: Boolean(result.ok),
    reason: result.ok ? "" : result.reason || UNREADABLE,
    stillOpen: result.ok
      ? result.stillOpen.map((item) => ({ kind: item.kind, text: item.text }))
      : [],
    markedDone: Boolean(result.markedDone),
    ticket: {
      key: String(ticket.key || ""),
      title: String(ticket.title || ""),
      status: String(ticket.status || ""),
    },
    summary,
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

/**
 * Flatten Atlassian document JSON into text the checker already understands.
 * Task items become markdown boxes. Code blocks are skipped so an example
 * box inside a snippet is not leftover work.
 */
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

export function issueShapeOk(issue) {
  const fields = issue?.fields;
  if (!fields || typeof fields !== "object") return false;
  if (!Array.isArray(fields.issuelinks)) return false;
  if (!Array.isArray(fields.subtasks)) return false;
  const comment = fields.comment;
  if (!comment || !Array.isArray(comment.comments) || typeof comment.total !== "number") return false;
  return true;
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

async function completeComments(issue, issueKey, request) {
  const comment = issue.fields.comment;
  const startAt = Number(comment.startAt || 0);
  if (comment.comments.length >= comment.total && startAt === 0) return;

  const all = [];
  let cursor = 0;
  while (all.length < comment.total) {
    if (all.length >= COMMENT_CAP) {
      throw new Error("comments truncated");
    }
    const page = await request({
      op: "comments",
      issueKey,
      startAt: cursor,
      maxResults: COMMENT_PAGE,
    });
    if (!page || page.ok === false) throw new Error("comments page failed");
    const body = await page.json();
    const batch = body?.comments;
    if (!Array.isArray(batch) || batch.length === 0) throw new Error("comments page empty");
    all.push(...batch);
    cursor += batch.length;
    if (typeof body.total === "number") comment.total = body.total;
  }
  comment.comments = all;
  comment.startAt = 0;
}

/**
 * @param {string} issueKey
 * @param {(call: { op: "issue" | "comments", issueKey: string, startAt?: number, maxResults?: number }) => Promise<{ ok?: boolean, json: () => Promise<any> }>} request
 */
export async function readStillOpen(issueKey, request) {
  if (!ISSUE_KEY.test(String(issueKey || "")) || typeof request !== "function") {
    return unreadableResult();
  }
  let response;
  try {
    response = await request({ op: "issue", issueKey });
  } catch (error) {
    if (isAuthChallenge(error)) throw error;
    return unreadableResult();
  }
  if (!response || response.ok === false) return unreadableResult();

  let issue;
  try {
    issue = await response.json();
  } catch {
    return unreadableResult();
  }
  if (!issueShapeOk(issue)) return unreadableResult();

  try {
    await completeComments(issue, issueKey, request);
  } catch (error) {
    if (isAuthChallenge(error)) throw error;
    return unreadableResult();
  }

  const ticket = issueToTicket(issue);
  if (!ticket.key) ticket.key = issueKey;
  return present(analyzeTicket(ticket));
}
