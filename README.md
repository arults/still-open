# Still Open

See what is still open on a ticket, from the words already on it.

The large result is a count of open work already written on the ticket: unchecked boxes in the description, open tickets this one is blocked by, open subtasks, and questions in comments that nobody else has answered yet. If the ticket cannot be read, the result is a dash and it does not say Clear.

This does not add a new checklist. It only reads what is already on the ticket.

## Official contest

This is the checker for Codegeist 2026 (Apps for Software Teams). A judge-ready install needs an Atlassian cloud site and a Sharing installation link. The Atlassian account for arul.ts10@gmail.com exists. This pass has no vault login and does not reset the password, so there is no app id, no live Forge install, and no installation link.

The public preview runs the same checker in the browser. It is a local preview, not a live Forge install.

## What is live

- The checker, its tests, and the public preview: https://stillopen-preview.vercel.app/
- The same preview is also at https://stillopen-swart.vercel.app/
- Sample tickets in `fixtures/`.
- The source repository: https://github.com/arults/still-open

## What is not live

- A Forge app id. `forge register` is what writes it into `manifest.yml`.
- A Forge installation link. Sharing in the developer console is what creates one, after a deploy and a site install.
- A Jira cloud site
- A workflow rule that stops someone marking a ticket done
- Any Forge LLM

## Try it

```bash
npm install
npm test
npm run site
```

Open http://127.0.0.1:8788/ — try a sample, or paste a ticket.

The Forge issue panel is the same checker. Without a Jira site it opens as a local preview:

```bash
npm run build
npm run panel
```

Open http://127.0.0.1:8789/ . That page is the panel scaffold, not a live Forge install.

A ticket can be plain text in this form:

```
KEY: PAY-142
TITLE: Receipt emails go to the old address
STATUS: In Progress

DESCRIPTION:
- [x] Find where the address is stored
- [ ] Send the next receipt to the new address

LINKS:
is blocked by PAY-118 (Open) Update the billing email on the account

SUBTASKS:
PAY-202 (Open) Add a test for the new address

COMMENTS:
Maya: Who owns the billing account field?
```

A freeform paste that already contains unchecked boxes also works.

## How the rule works

1. On the preview, paste a ticket or try a sample. In Jira, after a later install, the issue panel reads the open issue and runs this same checker.
2. Unchecked boxes in the description (`- [ ]`, and Jira's `[]` / task items) stay open. Ticked boxes (`- [x]`) do not.
3. Links of the type "is blocked by" stay open unless that linked ticket is already done. A "blocks" or "relates to" link does not count. "depends on" counts as blocked by.
4. Open subtasks stay open.
5. A comment whose last line ends with `?` stays open until a later comment from someone else whose last line does not end with `?`.
6. If the ticket cannot be read, the result is a dash, not "Clear".

## Forge panel

`manifest.yml` declares a `jira:issuePanel` named Still Open. The panel UI is `static/index.html`. `npm run build` writes `static/panel.js` from `static/src/main.js`.

`src/resolver.js` defines `getStillOpen`. It loads the current issue with `api.asUser().requestJira` (`read:jira-work` only): summary, status, description, issue links, subtasks, and comments. Descriptions stored as Atlassian document JSON are flattened, including task lists. The result goes through `analyzeTicket` in `lib/still-open.mjs`. The resolver does not create work. If the issue key is missing, the read fails, or the comment list is incomplete, the response is the dash, not Clear. A Forge authentication challenge is rethrown so the product can ask the person for access.

Inside Jira the panel shows the name, one line, and the large result for that issue. Opened on its own, the same page is the local preview and says so.

### Later, after signing in

These steps are not done in this repository:

1. Install the Forge CLI.
2. From this directory, run `forge register`. That writes the app id. Do not invent one.
3. `npm install` and `npm run build`.
4. `forge deploy`.
5. Install the app on a Jira cloud site. Then turn on Sharing in the developer console and copy the installation link from there.

There is no installation link in this repository.

## Tests

```bash
npm test
```

These tests check the open-work, clear, and marked-done-too-soon tickets, the question rule, that an unreadable ticket is not called Clear, and that the Forge reader does the same when the Jira issue cannot be fetched.

## License

MIT
