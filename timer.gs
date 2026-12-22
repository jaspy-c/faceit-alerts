// Runs in Google Apps Script (script.google.com) and starts the check every 15 minutes,
// because GitHub starts its own scheduled runs hours late.
//
// Script property GITHUB_TOKEN: a fine-grained token for this repo with Actions read and write.
// Run install once by hand. Google emails you when a run fails.
function startCheck() {
  const token = PropertiesService.getScriptProperties().getProperty("GITHUB_TOKEN");
  UrlFetchApp.fetch("https://api.github.com/repos/jaspy-c/faceit-alerts/actions/workflows/check.yml/dispatches", {
    method: "post",
    contentType: "application/json",
    headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json" },
    payload: JSON.stringify({ ref: "main" }),
  });
}

function install() {
  startCheck();
  ScriptApp.getProjectTriggers().forEach((trigger) => ScriptApp.deleteTrigger(trigger));
  ScriptApp.newTrigger("startCheck").timeBased().everyMinutes(15).create();
}
