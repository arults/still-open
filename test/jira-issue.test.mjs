import assert from "node:assert/strict";
import { test } from "node:test";
import { NeedsAuthenticationError } from "@forge/api";
import {
  adfToText,
  issueToTicket,
  readStillOpen,
} from "../src/issue.mjs";
import { analyzeTicketText } from "../lib/still-open.mjs";

function ok(body) {
  return { ok: true, status: 200, json: async () => body };
}

function comment(author, body, created) {
  return {
    author: { displayName: author },
    created,
    body: {
      type: "doc",
      version: 1,
      content: [{ type: "paragraph", content: [{ type: "text", text: body }] }],
    },
  };
}

function issueShell(extra) {
  return {
    key: extra.key,
    fields: {
      summary: extra.summary || "",
      status: extra.status || { name: "Open", statusCategory: { key: "new" } },
      description: extra.description ?? null,
      issuelinks: extra.issuelinks || [],
      subtasks: extra.subtasks || [],
      comment: extra.comment || { comments: [], total: 0, startAt: 0 },
    },
  };
}

const openIssue = issueShell({
  key: "PAY-142",
  summary: "Receipt emails go to the old address",
  status: { name: "In Progress", statusCategory: { key: "indeterminate", name: "In Progress" } },
  description: {
    type: "doc",
    version: 1,
    content: [
      {
        type: "paragraph",
        content: [{ type: "text", text: "A customer still gets receipts at their old email." }],
      },
      {
        type: "taskList",
        content: [
          {
            type: "taskItem",
            attrs: { state: "DONE" },
            content: [{ type: "text", text: "Find where the address is stored" }],
          },
          {
            type: "taskItem",
            attrs: { state: "TODO" },
            content: [{ type: "text", text: "Send the next receipt to the new address" }],
          },
          {
            type: "taskItem",
            attrs: { state: "TODO" },
            content: [{ type: "text", text: "Do not send a second copy to the old address" }],
          },
        ],
      },
      {
        type: "codeBlock",
        content: [{ type: "text", text: "- [ ] this example is not a box" }],
      },
    ],
  },
  issuelinks: [
    {
      type: { name: "Blocks", inward: "is blocked by", outward: "blocks" },
      inwardIssue: {
        key: "PAY-118",
        fields: {
          summary: "Update the billing email on the account",
          status: { name: "Open", statusCategory: { key: "new" } },
        },
      },
    },
    {
      type: { name: "Relates", inward: "relates to", outward: "relates to" },
      outwardIssue: {
        key: "PAY-140",
        fields: {
          summary: "Billing address form",
          status: { name: "Done", statusCategory: { key: "done" } },
        },
      },
    },
  ],
  subtasks: [
    {
      key: "PAY-201",
      fields: {
        summary: "Copy the old receipts",
        status: { name: "Done", statusCategory: { key: "done" } },
      },
    },
    {
      key: "PAY-202",
      fields: {
        summary: "Add a test for the new address",
        status: { name: "Open", statusCategory: { key: "new" } },
      },
    },
  ],
  comment: {
    total: 2,
    startAt: 0,
    comments: [
      comment("Maya", "I can do the email change. Who owns the billing account field?", "2026-01-01T00:00:00.000+0000"),
      comment("Sam", "Is the old address still on the invoice template?", "2026-01-02T00:00:00.000+0000"),
    ],
  },
});

test("a Jira issue with open work lists boxes, a blocker, a subtask, and questions", async () => {
  const calls = [];
  const result = await readStillOpen("PAY-142", async (call) => {
    calls.push(call.op);
    return ok(openIssue);
  });
  assert.deepEqual(calls, ["issue"]);
  assert.equal(result.ok, true);
  assert.equal(result.markedDone, false);
  assert.deepEqual(
    result.stillOpen.map((item) => item.kind),
    ["checkbox", "checkbox", "blocker", "subtask", "question", "question"]
  );
  assert.equal(result.stillOpen[0].text, "Send the next receipt to the new address");
  assert.equal(result.stillOpen[1].text, "Do not send a second copy to the old address");
  assert.match(result.stillOpen[2].text, /PAY-118/);
  assert.match(result.stillOpen[3].text, /PAY-202/);
  assert.match(result.stillOpen[4].text, /Maya asked:/);
  assert.match(result.stillOpen[5].text, /Sam asked:/);
  assert.equal(result.summary.hero, "6");
  assert.equal(result.summary.line, "still open");
  assert.equal(result.summary.tone, "open");
  assert.equal(result.ticket.key, "PAY-142");
  assert.equal(result.stillOpen.some((item) => /example is not a box/.test(item.text)), false);
});

test("an outward blocks link and a done blocker do not count as still open", async () => {
  const issue = issueShell({
    key: "PAY-140",
    summary: "Billing address form",
    status: { name: "In Review", statusCategory: { key: "indeterminate" } },
    description: {
      type: "doc",
      content: [
        {
          type: "taskList",
          content: [
            {
              type: "taskItem",
              attrs: { state: "DONE" },
              content: [{ type: "text", text: "Save a new email" }],
            },
          ],
        },
      ],
    },
    issuelinks: [
      {
        type: { name: "Blocks", inward: "is blocked by", outward: "blocks" },
        inwardIssue: {
          key: "PAY-118",
          fields: {
            summary: "Update the billing email on the account",
            status: { name: "Done", statusCategory: { key: "done" } },
          },
        },
      },
      {
        type: { name: "Blocks", inward: "is blocked by", outward: "blocks" },
        outwardIssue: {
          key: "PAY-142",
          fields: {
            summary: "Receipt emails go to the old address",
            status: { name: "Open", statusCategory: { key: "new" } },
          },
        },
      },
    ],
    subtasks: [
      {
        key: "PAY-140a",
        fields: {
          summary: "Review the form copy",
          status: { name: "Done", statusCategory: { key: "done" } },
        },
      },
    ],
    comment: {
      total: 2,
      startAt: 0,
      comments: [
        comment("Sam", "I will. The new email is saving correctly.", "2026-02-02T00:00:00.000+0000"),
        comment("Maya", "Who should review the form?", "2026-02-01T00:00:00.000+0000"),
      ],
    },
  });
  const result = await readStillOpen("PAY-140", async () => ok(issue));
  assert.equal(result.ok, true);
  assert.equal(result.stillOpen.length, 0);
  assert.equal(result.summary.hero, "Clear");
  assert.equal(result.summary.tone, "clear");
  assert.equal(result.stillOpen.some((item) => /PAY-142/.test(item.text)), false);
});

test("a depends-on link stays open and a relates link does not", async () => {
  const issue = issueShell({
    key: "PAY-9",
    summary: "Ship the receipt",
    issuelinks: [
      {
        type: { name: "Dependency", inward: "depends on", outward: "is depended on by" },
        inwardIssue: {
          key: "PAY-8",
          fields: { summary: "Tax table", status: { name: "Open", statusCategory: { key: "new" } } },
        },
      },
      {
        type: { name: "Relates", inward: "relates to", outward: "relates to" },
        inwardIssue: {
          key: "PAY-7",
          fields: { summary: "Old form", status: { name: "Open", statusCategory: { key: "new" } } },
        },
      },
    ],
  });
  const result = await readStillOpen("PAY-9", async () => ok(issue));
  assert.equal(result.summary.hero, "1");
  assert.match(result.stillOpen[0].text, /PAY-8/);
});

test("a ticket already marked done can still have open work from Jira", async () => {
  const issue = issueShell({
    key: "PAY-88",
    summary: "Refund button on the receipt",
    status: { name: "Done", statusCategory: { key: "done" } },
    description: "* [] Hide the button when a refund is not allowed",
    issuelinks: [
      {
        type: { name: "Blocks", inward: "is blocked by", outward: "blocks" },
        inwardIssue: {
          key: "PAY-71",
          fields: {
            summary: "Refund rules for gift cards",
            status: { name: "Open", statusCategory: { key: "new" } },
          },
        },
      },
    ],
    comment: {
      total: 1,
      startAt: 0,
      comments: [
        comment("Lin", "The button is on the page. Should it stay hidden for gift cards?", "2026-03-01T00:00:00.000+0000"),
      ],
    },
  });
  const result = await readStillOpen("PAY-88", async () => ok(issue));
  assert.equal(result.ok, true);
  assert.equal(result.markedDone, true);
  assert.equal(result.stillOpen.length, 3);
  assert.equal(result.summary.hero, "3");
  assert.equal(result.summary.line, "Marked done, 3 still open.");
  assert.equal(result.summary.tone, "done-open");
});

test("a readable issue with nothing open is Clear", async () => {
  const issue = issueShell({
    key: "PAY-1",
    summary: "Empty on purpose",
    description: "- [x] Already done",
  });
  const result = await readStillOpen("PAY-1", async () => ok(issue));
  assert.equal(result.summary.hero, "Clear");
  assert.equal(result.summary.line, "Nothing still open on this ticket.");
});

test("a missing issue key is not called Clear", async () => {
  let called = false;
  const result = await readStillOpen("", async () => {
    called = true;
    return ok(openIssue);
  });
  assert.equal(called, false);
  assert.equal(result.ok, false);
  assert.equal(result.summary.hero, "—");
  assert.equal(result.summary.tone, "unread");
  assert.match(result.summary.line, /couldn't read/i);
  assert.notEqual(result.summary.hero, "Clear");
});

test("a rejected issue key is not sent to Jira and is not Clear", async () => {
  let called = false;
  const result = await readStillOpen("PAY-1/../../secret", async () => {
    called = true;
    return ok(openIssue);
  });
  assert.equal(called, false);
  assert.equal(result.summary.hero, "—");
});

test("a failed Jira read is not called Clear", async () => {
  const result = await readStillOpen("PAY-142", async () => ({
    ok: false,
    status: 404,
    json: async () => ({ errorMessages: ["Issue does not exist"] }),
  }));
  assert.equal(result.ok, false);
  assert.equal(result.summary.hero, "—");
  assert.match(result.summary.line, /couldn't read/i);
});

test("a thrown Jira read is not called Clear", async () => {
  const result = await readStillOpen("PAY-142", async () => {
    throw new Error("network down");
  });
  assert.equal(result.summary.hero, "—");
});

test("an issue payload without fields is not called Clear", async () => {
  const result = await readStillOpen("PAY-142", async () =>
    ok({ errorMessages: ["Issue does not exist or you do not have permission to see it."] })
  );
  assert.equal(result.ok, false);
  assert.equal(result.summary.hero, "—");
});

test("broken comment JSON is not called Clear", async () => {
  const result = await readStillOpen("PAY-142", async () => ({
    ok: true,
    json: async () => {
      throw new Error("bad json");
    },
  }));
  assert.equal(result.summary.hero, "—");
});

test("an incomplete comment list that cannot be finished is not called Clear", async () => {
  const issue = issueShell({
    key: "PAY-3",
    summary: "Needs the rest of the thread",
    description: "- [x] Done",
    comment: { comments: [comment("Maya", "Ship it?", "2026-04-01T00:00:00.000+0000")], total: 2, startAt: 0 },
  });
  const result = await readStillOpen("PAY-3", async (call) => {
    if (call.op === "issue") return ok(issue);
    return { ok: false, status: 500, json: async () => ({}) };
  });
  assert.equal(result.ok, false);
  assert.equal(result.summary.hero, "—");
});

test("later comment pages are read before deciding the ticket is clear", async () => {
  const issue = issueShell({
    key: "PAY-4",
    summary: "Question on page two",
    description: "- [x] Done",
    comment: {
      comments: [comment("Maya", "Who owns this?", "2026-05-01T00:00:00.000+0000")],
      total: 2,
      startAt: 0,
    },
  });
  const result = await readStillOpen("PAY-4", async (call) => {
    if (call.op === "issue") return ok(structuredClone(issue));
    assert.equal(call.op, "comments");
    assert.equal(call.startAt, 0);
    return ok({
      total: 2,
      startAt: 0,
      comments: [
        comment("Maya", "Who owns this?", "2026-05-01T00:00:00.000+0000"),
        comment("Sam", "I do.", "2026-05-02T00:00:00.000+0000"),
      ],
    });
  });
  assert.equal(result.ok, true);
  assert.equal(result.summary.hero, "Clear");
});

test("a comment list past the cap is not called Clear", async () => {
  const issue = issueShell({
    key: "PAY-5",
    summary: "Too many comments to trust a prefix",
    comment: { comments: [], total: 600, startAt: 0 },
  });
  const result = await readStillOpen("PAY-5", async (call) => {
    if (call.op === "issue") return ok(structuredClone(issue));
    const comments = Array.from({ length: call.maxResults }, (_, index) =>
      comment("Ada", "Noted.", new Date(Date.UTC(2026, 0, 1, 0, call.startAt + index)).toISOString())
    );
    return ok({ comments, total: 600, startAt: call.startAt });
  });
  assert.equal(result.ok, false);
  assert.equal(result.summary.hero, "—");
});

test("a Forge authentication challenge is rethrown instead of saying Clear", async () => {
  const error = new NeedsAuthenticationError("Authentication Required", "atlassian-token-service-key");
  await assert.rejects(
    () => readStillOpen("PAY-142", async () => {
      throw error;
    }),
    (err) => err.name === "NEEDS_AUTHENTICATION_ERR"
  );
});

test("adf task text matches the plain-text checker", () => {
  const text = adfToText({
    type: "doc",
    content: [
      {
        type: "taskList",
        content: [
          { type: "taskItem", attrs: { state: "TODO" }, content: [{ type: "text", text: "Write the receipt test" }] },
          { type: "taskItem", attrs: { state: "DONE" }, content: [{ type: "text", text: "Find the template" }] },
        ],
      },
    ],
  });
  const fromJira = analyzeTicketText(text);
  assert.equal(fromJira.stillOpen.length, 1);
  assert.equal(fromJira.stillOpen[0].text, "Write the receipt test");
  const ticket = issueToTicket(issueShell({
    key: "PAY-2",
    summary: "Receipt test",
    description: {
      type: "doc",
      content: [
        {
          type: "taskList",
          content: [
            { type: "taskItem", attrs: { state: "TODO" }, content: [{ type: "text", text: "Write the receipt test" }] },
          ],
        },
      ],
    },
  }));
  assert.equal(ticket.description.includes("- [ ] Write the receipt test"), true);
});
