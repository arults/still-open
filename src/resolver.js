/**
 * Forge resolver for the Still Open issue panel.
 *
 * getStillOpen reads the issue the panel is attached to and returns the
 * same leftover-work result as the preview. It does not write to Jira.
 * There is no app id until `forge register`, and this file is not deployed.
 */

import forgeResolver from "@forge/resolver";
import api, { route } from "@forge/api";
import { issueKeyFromContext, readStillOpen } from "./issue.mjs";

// @forge/resolver is CommonJS. Forge's bundler unwraps the default class.
// Node's native loader leaves it on `.default`. Accept either so a later
// `forge deploy` and the local tests construct the same resolver.
export function resolverConstructor() {
  if (typeof forgeResolver === "function") return forgeResolver;
  if (typeof forgeResolver?.default === "function") return forgeResolver.default;
  throw new Error("@forge/resolver did not provide a constructor");
}

const FIELDS = "summary,status,description,issuelinks,subtasks,comment";

export function forgeRequest(call) {
  const jira = api.asUser().requestJira;
  if (call.op === "issue") {
    return jira(route`/rest/api/3/issue/${call.issueKey}?fields=${FIELDS}`);
  }
  if (call.op === "comments") {
    return jira(
      route`/rest/api/3/issue/${call.issueKey}/comment?startAt=${call.startAt}&maxResults=${call.maxResults}`
    );
  }
  return Promise.reject(new Error("unknown request"));
}

export function createHandler(ResolverClass, request) {
  const resolver = new ResolverClass();
  resolver.define("getStillOpen", (req) =>
    readStillOpen(issueKeyFromContext(req?.context), request)
  );
  return resolver.getDefinitions();
}

export const handler = createHandler(resolverConstructor(), forgeRequest);
