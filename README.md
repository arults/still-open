# Still Open

See what is still open on a ticket, from the words already on it.

The large result is a count of open work already written on the ticket: unchecked boxes in the description, open tickets this one is blocked by, open subtasks, and questions in comments that nobody else has answered yet. If the ticket cannot be read, it says so and does not say it is clear to close.

This does not add a new checklist. It only reads what is already on the ticket.

## Official contest

This is the first slice for Codegeist 2026 (Apps for Software Teams). Official rules require a Forge app and an installation link judges can use. That needs an Atlassian cloud site. The Atlassian account for arul.ts10@gmail.com exists, but this pass has no vault login and will not reset the password, so there is no live Forge install and no installation link.

The preview website is a local first slice of the same checker. It is not a live Forge install.

## What is live

- The checker, its tests, and the public preview: https://stillopen-preview.vercel.app/
- Sample tickets in `fixtures/`.
- The source repository: https://github.com/arults/still-open

## What is not live

- A Forge installation link
- A Jira cloud site
- A workflow rule that stops someone marking a ticket done
- Any Forge LLM

## How the rule works

1. You paste a ticket, or try one of the samples, on the preview site. Later, the same checker will read the open Jira issue from a Forge issue panel.
2. Unchecked boxes in the description (`- [ ]`) stay open. Ticked boxes (`- [x]`) do not.
3. Links of the type "is blocked by" stay open unless that linked ticket is already done. A "blocks" or "relates to" link does not count.
4. Open subtasks stay open.
5. A comment whose last line ends with `?` stays open until a later comment from someone else whose last line does not end with `?`.
6. If the ticket cannot be read, the result is a dash, not "Clear".

## Run the preview

```bash
npm test
npm run site
```

Open http://127.0.0.1:8788/ — try a sample, or paste a ticket.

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

## Later packaging as a Forge app

`manifest.yml` describes a Jira issue panel. It has no app id yet. After CoS signs in:

1. Install the official Forge CLI (no Forge LLM calls).
2. `forge register` and `forge deploy`, then share an installation link.
3. Wire `src/resolver.js` to the Jira issue API and point the panel UI at the same checker.

## Tests

```bash
npm test
```

These tests check the open-work, clear, and marked-done-too-soon tickets, the question rule, and that an unreadable ticket is not called clear.

## License

MIT
