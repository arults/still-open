/**
 * Forge resolver for the Still Open issue panel.
 *
 * This file is the later wiring, not a live install. Once CoS can sign in
 * to the Atlassian account and deploy, this function should load the open
 * Jira issue (description, issuelinks, subtasks, comments) and pass that
 * through analyzeTicket from lib/still-open.mjs. No Forge LLM is used.
 *
 * Until then, the preview site at site/ is the honest first slice.
 */

export const handler = async function handler() {
  return {
    ok: false,
    connected: false,
    reason: "Not installed on a Jira site yet.",
  };
};
