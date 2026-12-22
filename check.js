import { readFile, writeFile } from "node:fs/promises";
import { buildMessage, checkPlayers } from "./alerts.js";
import { faceitClient, sendToDiscord } from "./http.js";

function required(name) {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`${name} is not set`);
  return value;
}

const readJson = async (file) => JSON.parse(await readFile(new URL(file, import.meta.url), "utf8"));

const apiKey = required("FACEIT_API_KEY");
const botToken = required("DISCORD_BOT_TOKEN");
const channelId = required("DISCORD_CHANNEL_ID");
const userId = required("DISCORD_USER_ID");

const players = await readJson("players.json");
// The file is missing on the first run, and after GitHub drops an unused cache.
const savedState = await readJson("state.json").catch((error) => {
  if (error.code === "ENOENT") return {};
  throw error;
});
const { state, errors } = await checkPlayers({
  players,
  state: savedState,
  faceit: faceitClient(apiKey),
  now: Date.now(),
  notify: async (player, match) => {
    await sendToDiscord(botToken, channelId, buildMessage(player, match, userId));
    console.log(`Alerted: ${player.name} ${match.kills}-${match.deaths} on ${match.map}`);
  },
});

await writeFile(new URL("state.json", import.meta.url), JSON.stringify(state, null, 2) + "\n");
console.log(`Checked ${players.length - errors.length} of ${players.length} players`);

for (const error of errors) console.error(error.message);
if (errors.length > 0) process.exitCode = 1;
