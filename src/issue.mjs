/**
 * Read a Jira issue into the Still Open ticket shape.
 * Reading fails closed: a ticket that cannot be read is not Clear.
 * This module does not create issues, links, comments, or checklist items.
 */

import {
  adfToText,
  analyzeTicket,
  descriptionToText,
  emptyTicket,
  issueToTicket,
  summarize,
} from "../lib/still-open.mjs";

export { adfToText, descriptionToText, issueToTicket };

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

export function issueShapeOk(issue) {
  const fields = issue?.fields;
  if (!fields || typeof fields !== "object") return false;
  if (!Array.isArray(fields.issuelinks)) return false;
  if (!Array.isArray(fields.subtasks)) return false;
  const comment = fields.comment;
  if (!comment || !Array.isArray(comment.comments) || typeof comment.total !== "number") return false;
  return true;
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
