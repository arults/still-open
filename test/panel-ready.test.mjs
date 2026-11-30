import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import Ajv from "ajv";
import yaml from "yaml";
import { bundlePanel } from "../scripts/build-panel.mjs";
import { handler } from "../src/resolver.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (path) => readFileSync(join(root, path), "utf8");

function hosts(text) {
  return [...text.matchAll(/https?:\/\/([^/\s)]+)/g)].map((match) => match[1].toLowerCase());
}

test("the site copy of the checker matches the library", () => {
  assert.equal(read("lib/still-open.mjs"), read("site/still-open.mjs"));
});

test("preview fixtures match the library fixtures", () => {
  for (const name of ["open-work.txt", "clear.txt", "done-too-soon.txt", "unreadable.txt"]) {
    assert.equal(read(`fixtures/${name}`), read(`site/fixtures/${name}`), name);
  }
});

test("the panel stylesheet keeps the preview's visual rules", () => {
  const site = read("site/styles.css");
  const panel = read("static/styles.css");
  assert.equal(panel.startsWith(site), true);
  assert.match(panel, /data-surface="jira"/);
});

test("the preview and the panel say they are a local preview", () => {
  const honest = "This is a local preview, not a live Forge install.";
  assert.match(read("site/index.html"), new RegExp(honest));
  assert.match(read("static/index.html"), new RegExp(honest));
  assert.match(read("static/src/main.js"), new RegExp(honest));
  assert.match(read("site/index.html"), /Try one that cannot be read/);
  assert.match(read("static/index.html"), /Try one that cannot be read/);
  assert.match(read("site/index.html"), /Watch the preview/);
  assert.doesNotMatch(read("site/index.html"), /official run/i);
});

test("docs and UI do not invent an install, an app id, or a video host", () => {
  const files = [
    "README.md",
    "manifest.yml",
    "src/resolver.js",
    "src/issue.mjs",
    "static/index.html",
    "static/src/main.js",
    "site/index.html",
    "site/app.mjs",
  ];
  const text = files.map(read).join("\n");
  const found = hosts(text);
  assert.equal(found.includes("stillopen.vercel.app"), false);
  assert.equal(found.includes("still-open.vercel.app"), false);
  assert.equal(found.some((host) => host === "youtu.be" || host.endsWith("youtube.com")), false);
  assert.equal(found.some((host) => host.endsWith("marketplace.atlassian.com")), false);
  assert.doesNotMatch(text, /ari:cloud:ecosystem::app\//);
  assert.doesNotMatch(text, /this is a live Forge install/i);
  assert.match(text, /not a live Forge install/);
  assert.match(read("README.md"), /https:\/\/stillopen-preview\.vercel\.app\//);
  assert.match(read("README.md"), /https:\/\/stillopen-swart\.vercel\.app\//);
});

test("the manifest is a Forge issue panel with no app id", () => {
  const manifest = yaml.parse(read("manifest.yml"));
  assert.equal(manifest.app.id, undefined);
  assert.equal(manifest.app.runtime.name, "nodejs22.x");
  assert.deepEqual(manifest.permissions.scopes, ["read:jira-work"]);
  const panel = manifest.modules["jira:issuePanel"][0];
  assert.equal(panel.key, "still-open-panel");
  assert.equal(panel.title, "Still Open");
  assert.equal(panel.resource, "main");
  assert.equal(panel.resolver.function, "resolver");
  assert.equal(panel.icon, "resource:main;icon.svg");
  assert.equal(manifest.modules.function[0].handler, "src/resolver.handler");
  assert.equal(manifest.resources[0].path, "static");
  assert.match(read("static/icon.svg"), /<svg/);

  const schema = JSON.parse(read("node_modules/@forge/manifest/out/schema/manifest-schema.json"));
  const ajv = new Ajv({ strict: false, allErrors: true });
  ajv.addFormat("uri", true);
  const validate = ajv.compile(schema);
  assert.equal(validate(manifest), false);
  assert.deepEqual(
    (validate.errors || []).map((error) => error.params?.missingProperty),
    ["id"]
  );

  // `forge register` is what writes app.id. The rest of the manifest is valid
  // without inventing one.
  const withoutId = structuredClone(schema);
  withoutId.definitions.AppSchema.required = withoutId.definitions.AppSchema.required.filter(
    (key) => key !== "id"
  );
  const rest = new Ajv({ strict: false, allErrors: true });
  rest.addFormat("uri", true);
  const validateRest = rest.compile(withoutId);
  assert.equal(validateRest(manifest), true, JSON.stringify(validateRest.errors, null, 2));
});

test("the resolver only reads, and refuses Clear outside Forge", async () => {
  const source = read("src/resolver.js");
  assert.match(source, /getStillOpen/);
  assert.match(source, /asUser\(\)/);
  assert.doesNotMatch(source, /asApp\(\)/);
  assert.doesNotMatch(source, /\bPOST\b/);
  assert.doesNotMatch(source, /Not installed on a Jira site yet/);

  const missing = await handler({
    call: { functionKey: "getStillOpen" },
    context: {},
  });
  assert.equal(missing.ok, false);
  assert.equal(missing.summary.hero, "—");
  assert.match(missing.summary.line, /couldn't read/i);

  const unread = await handler({
    call: { functionKey: "getStillOpen" },
    context: { extension: { issue: { key: "PAY-142" } } },
  });
  assert.equal(unread.ok, false);
  assert.equal(unread.summary.hero, "—");
  assert.notEqual(unread.summary.hero, "Clear");
});

test("the committed panel bundle matches the source and loads outside Forge", async () => {
  const built = await bundlePanel();
  const committed = read("static/panel.js");
  const hash = (value) => createHash("sha256").update(value).digest("hex");
  assert.equal(
    hash(built),
    hash(committed),
    "panel bundle is stale; run npm run build"
  );
  assert.match(committed, /couldn't read this ticket/);
  assert.match(committed, /getStillOpen/);
  assert.doesNotMatch(committed, /stillopen\.vercel\.app/);
  assert.doesNotMatch(committed, /not a live Forge install[\s\S]{0,40}https:\/\/[^ ]*atlassian\.net/i);

  const panel = await import("../static/panel.js");
  assert.equal(typeof panel.mount, "function");
  assert.equal(typeof panel.connectForge, "function");
});
