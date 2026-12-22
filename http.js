import { setTimeout as sleep } from "node:timers/promises";

const FACEIT_API = "https://open.faceit.com/data/v4";
const ATTEMPTS = 3;

async function request(url, options, label) {
  for (let attempt = 1; ; attempt++) {
    const response = await fetch(url, { ...options, signal: AbortSignal.timeout(20_000) });
    if (response.ok) return response;
    const retryable = response.status === 429 || response.status >= 500;
    if (!retryable || attempt === ATTEMPTS) {
      // The URL stays out of the message because a webhook URL is a secret and the logs are public.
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

export async function sendToDiscord(webhookUrl, message) {
  await request(
    webhookUrl,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(message),
    },
    "Discord",
  );
}
