const DAY_MS = 24 * 60 * 60 * 1000;

export function isGoodMatch({ kills, deaths }) {
  return kills >= 30 || (kills >= 25 && kills / Math.max(deaths, 1) >= 2);
}

// FACEIT sends every stat as a string except the finish time.
export function parseMatch(stats) {
  const number = (field) => {
    const value = Number(stats[field]);
    if (stats[field] === undefined || stats[field] === "" || Number.isNaN(value)) {
      throw new Error(`FACEIT match ${stats["Match Id"]} has no usable "${field}"`);
    }
    return value;
  };
  const won = stats["Result"] === "1";
  // FACEIT lists the score in team order, so put the player's own side first.
  const rounds = stats["Score"].split(" / ").map(Number).sort((a, b) => (won ? b - a : a - b));
  return {
    // A best-of-3 has one entry per map, all with the same match id.
    key: `${stats["Match Id"]}:${stats["Match Round"]}`,
    matchId: stats["Match Id"],
    mapNumber: stats["Match Round"],
    mode: stats["Game Mode"],
    map: stats["Map"],
    score: rounds.join("-"),
    won,
    adr: stats["ADR"],
    kills: number("Kills"),
    deaths: number("Deaths"),
    finishedAt: number("Match Finished At"),
  };
}

export function buildMessage({ name, faceit }, match, userId) {
  const map = match.map.replace(/^de_/, "");
  const line = `${name} went ${match.kills}-${match.deaths} on ${map[0].toUpperCase()}${map.slice(1)}`;
  const fields = [
    { name: "K/D", value: (match.kills / Math.max(match.deaths, 1)).toFixed(2), inline: true },
    { name: match.won ? "Won" : "Lost", value: match.score, inline: true },
  ];
  if (match.adr) fields.splice(1, 0, { name: "ADR", value: match.adr, inline: true });
  // The PC listener reads these back out of the link when the alert is accepted.
  const details = new URLSearchParams({ map: match.mapNumber, player: faceit, name });
  return {
    content: `<@${userId}> ${line}`,
    allowed_mentions: { users: [userId] },
    embeds: [
      {
        title: "Open the match on FACEIT",
        url: `https://www.faceit.com/en/cs2/room/${match.matchId}#${details}`,
        color: match.won ? 0x2ecc71 : 0xe74c3c,
        fields,
        timestamp: new Date(match.finishedAt).toISOString(),
      },
    ],
  };
}

// Returns the next state and any errors. One player failing doesn't stop the others.
export async function checkPlayers({ players, state, faceit, notify, now }) {
  const nextState = {};
  const errors = [];

  for (const player of players) {
    const { name, faceit: nickname } = player;
    const saved = state[nickname];
    try {
      // The id is saved because pros rename their accounts.
      const id = saved?.id ?? (await faceit.findPlayerId(nickname));
      const matches = (await faceit.recentMatches(id)).map(parseMatch);
      const seen = new Set(saved?.seen);
      nextState[nickname] = { id, seen: [...seen] };

      // A newly listed player starts from now, with no alerts for old matches.
      if (saved) {
        const fresh = matches
          .filter((m) => !seen.has(m.key) && now - m.finishedAt < DAY_MS)
          .sort((a, b) => a.finishedAt - b.finishedAt);
        for (const match of fresh) {
          if (match.mode === "5v5" && isGoodMatch(match)) await notify(player, match);
          nextState[nickname].seen.push(match.key);
        }
      }
      nextState[nickname].seen = matches.map((m) => m.key);
    } catch (error) {
      if (saved && !nextState[nickname]) nextState[nickname] = saved;
      errors.push(new Error(`${name}: ${error.message}`, { cause: error }));
    }
  }
  return { state: nextState, errors };
}
