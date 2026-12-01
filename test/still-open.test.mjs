import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import {
  analyzeTicket,
  analyzeTicketText,
  decodeShareHash,
  encodeShareHash,
  extractCheckboxes,
  parseTicketText,
  summarize,
  unansweredQuestions,
  questionSentence,
} from "../lib/still-open.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const fixture = (name) => readFileSync(join(root, "fixtures", name), "utf8");

test("the site copy of the checker matches the library", () => {
  const a = readFileSync(join(root, "lib", "still-open.mjs"), "utf8");
  const b = readFileSync(join(root, "site", "still-open.mjs"), "utf8");
  assert.equal(a, b);
});

test("a ticket with open work lists boxes, a blocker, a subtask, and a question", () => {
  const result = analyzeTicketText(fixture("open-work.txt"));
  assert.equal(result.ok, true);
  assert.equal(result.markedDone, false);
  const kinds = result.stillOpen.map((item) => item.kind);
  assert.deepEqual(kinds, [
    "checkbox",
    "checkbox",
    "blocker",
    "subtask",
    "question",
    "question",
  ]);
  assert.equal(
    result.stillOpen[0].text,
    "Send the next receipt to the new address"
  );
  assert.equal(
    result.stillOpen[1].text,
    "Do not send a second copy to the old address"
  );
  assert.match(result.stillOpen[2].text, /PAY-118/);
  assert.match(result.stillOpen[3].text, /PAY-202/);
  assert.match(result.stillOpen[4].text, /Maya asked:/);
  assert.match(result.stillOpen[5].text, /Sam asked:/);
  const summary = summarize(result);
  assert.equal(summary.hero, "6");
  assert.equal(summary.line, "still open");
  assert.equal(summary.tone, "open");
});

test("a ticked list, a done blocker, and a later answer are clear to close", () => {
  const result = analyzeTicketText(fixture("clear.txt"));
  assert.equal(result.ok, true);
  assert.equal(result.stillOpen.length, 0);
  assert.equal(summarize(result).hero, "Clear");
  assert.equal(summarize(result).tone, "clear");
});

test("an outbound blocks link does not count as still open", () => {
  const result = analyzeTicketText(fixture("clear.txt"));
  assert.equal(result.stillOpen.some((item) => /PAY-142/.test(item.text)), false);
});

test("a ticket already marked done can still have open work", () => {
  const result = analyzeTicketText(fixture("done-too-soon.txt"));
  assert.equal(result.ok, true);
  assert.equal(result.markedDone, true);
  assert.equal(result.stillOpen.length, 3);
  const summary = summarize(result);
  assert.equal(summary.hero, "3");
  assert.equal(summary.line, "Marked done, 3 still open.");
  assert.equal(summary.tone, "done-open");
});

test("a blank paste is not called clear to close", () => {
  const result = analyzeTicketText(fixture("unreadable.txt"));
  assert.equal(result.ok, false);
  assert.equal(result.stillOpen.length, 0);
  const summary = summarize(result);
  assert.equal(summary.hero, "—");
  assert.match(summary.line, /couldn't read/i);
  assert.equal(summary.tone, "unread");
});

test("analyzeTicket fails closed on an empty object", () => {
  const result = analyzeTicket({});
  assert.equal(result.ok, false);
  assert.equal(summarize(result).hero, "—");
});

test("a later non-question from someone else closes a question", () => {
  const open = unansweredQuestions([
    { author: "Maya", body: "Who owns the billing account field?" },
    { author: "Sam", body: "I do. I will change it today." },
  ]);
  assert.equal(open.length, 0);
});

test("a later question does not close an earlier question", () => {
  const open = unansweredQuestions([
    { author: "Maya", body: "Who owns the billing account field?" },
    { author: "Sam", body: "Is the old address still on the invoice template?" },
  ]);
  assert.equal(open.length, 2);
});

test("an author cannot close their own question", () => {
  const open = unansweredQuestions([
    { author: "Maya", body: "Who owns the billing account field?" },
    { author: "Maya", body: "I will look tomorrow." },
  ]);
  assert.equal(open.length, 1);
});

test("a wiki-style empty box counts as unchecked", () => {
  const items = extractCheckboxes("* [] Send the receipt\n* [x] Find the address\n1. [] Note the exception");
  assert.deepEqual(items, [
    { checked: false, text: "Send the receipt" },
    { checked: true, text: "Find the address" },
    { checked: false, text: "Note the exception" },
  ]);
});

test("checked and unchecked boxes are read from the description only", () => {
  const items = extractCheckboxes(
    "Notes:\n- [x] Done already\n- [ ] Still to do\n- not a box\n* [ ] Another"
  );
  assert.deepEqual(items, [
    { checked: true, text: "Done already" },
    { checked: false, text: "Still to do" },
    { checked: false, text: "Another" },
  ]);
});

test("a freeform description with one open box still works", () => {
  const result = analyzeTicketText("- [ ] Write the receipt test\n- [x] Find the template");
  assert.equal(result.ok, true);
  assert.equal(result.stillOpen.length, 1);
  assert.equal(result.stillOpen[0].text, "Write the receipt test");
});

test("parseTicketText keeps key, title, and status", () => {
  const parsed = parseTicketText(fixture("open-work.txt"));
  assert.equal(parsed.ok, true);
  assert.equal(parsed.ticket.key, "PAY-142");
  assert.equal(parsed.ticket.title, "Receipt emails go to the old address");
  assert.equal(parsed.ticket.status, "In Progress");
});

test("a pasted markdown list and a bare box are read", () => {
  const result = analyzeTicketText("* [ ] Send the receipt\n[x] Find the template\n- [ ] Keep the old copy");
  assert.equal(result.ok, true);
  assert.deepEqual(
    result.stillOpen.map((item) => item.text),
    ["Send the receipt", "Keep the old copy"]
  );
});

test("a wiki checkbox and a page paste keep the blocker, subtask, and question", () => {
  const result = analyzeTicketText(
    [
      "* [] Send the receipt",
      "is blocked by PAY-118 (Open) Update the billing email",
      "depends on PAY-90 (Open) Tax table",
      "PAY-202 (Open) Add a test for the new address",
      "Maya: Who owns the billing account field?",
      "Sam Chen",
      "Is the old address still on the invoice template?",
    ].join("\n")
  );
  assert.equal(result.ok, true);
  const kinds = result.stillOpen.map((item) => item.kind);
  assert.deepEqual(kinds, ["checkbox", "blocker", "blocker", "subtask", "question", "question"]);
  assert.match(result.stillOpen[2].text, /PAY-90/);
});

test("pasted Jira issue JSON uses the same leftover rules", () => {
  const result = analyzeTicketText(
    JSON.stringify({
      key: "PAY-142",
      fields: {
        summary: "Receipt emails go to the old address",
        status: { name: "In Progress", statusCategory: { key: "indeterminate" } },
        description: {
          type: "doc",
          content: [
            {
              type: "taskList",
              content: [
                {
                  type: "taskItem",
                  attrs: { state: "TODO" },
                  content: [{ type: "text", text: "Send the next receipt" }],
                },
              ],
            },
          ],
        },
        issuelinks: [
          {
            type: { inward: "is blocked by", outward: "blocks" },
            inwardIssue: {
              key: "PAY-118",
              fields: {
                summary: "Update the billing email",
                status: { name: "Open", statusCategory: { key: "new" } },
              },
            },
          },
        ],
        subtasks: [],
        comment: {
          total: 1,
          comments: [
            {
              author: { displayName: "Maya" },
              created: "2026-01-01T00:00:00.000Z",
              body: "Who owns the billing account field?",
            },
          ],
        },
      },
    })
  );
  assert.equal(result.ok, true);
  assert.deepEqual(
    result.stillOpen.map((item) => item.kind),
    ["checkbox", "blocker", "question"]
  );
  assert.equal(result.ticket.key, "PAY-142");
});

test("JSON that is not an issue is not called Clear", () => {
  const result = analyzeTicketText('{ "hello": "there" }');
  assert.equal(result.ok, false);
  assert.equal(summarize(result).hero, "—");
  assert.match(summarize(result).line, /couldn't read/i);
});

test("a share hash round-trips the pasted ticket", () => {
  const text = "Maya: Who owns the field?\n- [ ] Send it";
  const again = decodeShareHash("#" + encodeShareHash(text));
  assert.equal(again, text);
  assert.equal(decodeShareHash("#nope"), "");
  assert.equal(summarize(analyzeTicketText("")).hero, "—");
});

test("a question is shown as the question sentence, not the lead-in", () => {
  assert.equal(
    questionSentence("The button is on the page. Should it stay hidden for gift cards?"),
    "Should it stay hidden for gift cards?"
  );
});
