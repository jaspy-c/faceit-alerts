import { setTimeout as sleep } from "node:timers/promises";

const FACEIT_API = "https://open.faceit.com/data/v4";
const ATTEMPTS = 3;

async function request(url, options, label) {
  for (let attempt = 1; ; attempt++) {
    const response = await fetch(url, { ...options, signal: AbortSignal.timeout(20_000) });
    if (response.ok) return response;
    const retryable = response.status === 429 || response.status >= 500;
    if (!retryable || attempt === ATTEMPTS) {
      throw new Error(`${label} returned ${response.status}`);
    }
    const wait = Number(response.headers.get("retry-after")) || attempt * 2;
    await sleep(Math.min(wait, 30) * 1000);
  }
}

export function faceitClient(apiKey) {
  const get = async (path, label) => {
    const headers = { Authorization: `Bearer ${apiKey}` };
    return (await request(`${FACEIT_API}${path}`, { headers }, label)).json();
  };
  return {
    async findPlayerId(nickname) {
      const query = new URLSearchParams({ nickname, game: "cs2" });
      return (await get(`/players?${query}`, `FACEIT lookup of ${nickname}`)).player_id;
    },
    async recentMatches(playerId) {
      const { items } = await get(`/players/${playerId}/games/cs2/stats?limit=20`, "FACEIT match stats");
      return items.map((item) => item.stats);
    },
  };
}

// Posts the alert with a tick and a cross under it for the user to tap.
export async function sendToDiscord(botToken, channelId, message) {
  const messages = `https://discord.com/api/v10/channels/${channelId}/messages`;
  const headers = { Authorization: `Bot ${botToken}`, "Content-Type": "application/json" };
  const response = await request(messages, { method: "POST", headers, body: JSON.stringify(message) }, "Discord");
  const { id } = await response.json();
  for (const emoji of ["✅", "❌"]) {
    const url = `${messages}/${id}/reactions/${encodeURIComponent(emoji)}/@me`;
    await request(url, { method: "PUT", headers }, "Discord reaction");
  }
}
