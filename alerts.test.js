import assert from "node:assert/strict";
import { test } from "node:test";
import { buildMessage, checkPlayers, isGoodMatch, parseMatch } from "./alerts.js";

const NOW = Date.UTC(2026, 11, 22, 12);
const HOUR = 60 * 60 * 1000;

const stats = (id, kills, deaths, extra = {}) => ({
  "Match Id": id,
  "Match Round": "1",
  "Game Mode": "5v5",
  Map: "de_mirage",
  Score: "13 / 7",
  Result: "1",
  ADR: "112.4",
  Kills: String(kills),
  Deaths: String(deaths),
  "Match Finished At": NOW - HOUR,
  ...extra,
});

async function run({ matches, state = { donk666: { id: "p1", seen: [] } }, notify, players }) {
  const alerts = [];
  const result = await checkPlayers({
    players: players ?? [{ name: "donk", faceit: "donk666" }],
    state,
    now: NOW,
    faceit: {
      findPlayerId: async () => "p1",
      recentMatches: async (id) => {
        if (id === "broken") throw new Error("FACEIT match stats returned 503");
        return matches;
      },
    },
    notify: notify ?? (async (player, match) => alerts.push(`${player.name} ${match.matchId}`)),
  });
  return { ...result, alerts };
}

test("a good match is 30 kills, or 25 with a K/D of 2.0", () => {
  assert.equal(isGoodMatch({ kills: 30, deaths: 28 }), true);
  assert.equal(isGoodMatch({ kills: 29, deaths: 15 }), false);
  assert.equal(isGoodMatch({ kills: 26, deaths: 13 }), true);
  assert.equal(isGoodMatch({ kills: 24, deaths: 5 }), false);
  assert.equal(isGoodMatch({ kills: 25, deaths: 0 }), true);
});

test("alerts once for a new good match", async () => {
  const matches = [stats("m1", 34, 15), stats("m2", 12, 18)];
  const first = await run({ matches });
  assert.deepEqual(first.alerts, ["donk m1"]);
  const second = await run({ matches, state: first.state });
  assert.deepEqual(second.alerts, []);
});

test("a newly listed player gets no alerts for old matches", async () => {
  const { alerts, state } = await run({ matches: [stats("m1", 34, 15)], state: {} });
  assert.deepEqual(alerts, []);
  assert.deepEqual(state, { donk666: { id: "p1", seen: ["m1:1"] } });
});

test("skips wingman and matches older than a day", async () => {
  const { alerts } = await run({
    matches: [
      stats("wingman", 34, 15, { "Game Mode": "2v2" }),
      stats("old", 34, 15, { "Match Finished At": NOW - 25 * HOUR }),
    ],
  });
  assert.deepEqual(alerts, []);
});

test("each map of a best-of-3 counts on its own", async () => {
  const { alerts } = await run({
    matches: [stats("m1", 31, 15), stats("m1", 32, 15, { "Match Round": "2" })],
  });
  assert.equal(alerts.length, 2);
});

test("a match whose alert failed is tried again, and sent ones are not repeated", async () => {
  const matches = [
    stats("m2", 35, 15),
    stats("m1", 34, 15, { "Match Finished At": NOW - 2 * HOUR }),
  ];
  const failed = await run({
    matches,
    notify: async (_, match) => {
      if (match.matchId === "m2") throw new Error("Discord returned 500");
    },
  });
  assert.equal(failed.errors.length, 1);
  const retried = await run({ matches, state: failed.state });
  assert.deepEqual(retried.alerts, ["donk m2"]);
});

test("one player failing keeps their state and still checks the rest", async () => {
  const { alerts, errors, state } = await run({
    matches: [stats("m1", 34, 15)],
    players: [
      { name: "NiKo", faceit: "niko" },
      { name: "donk", faceit: "donk666" },
    ],
    state: { niko: { id: "broken", seen: ["x:1"] }, donk666: { id: "p1", seen: [] } },
  });
  assert.deepEqual(alerts, ["donk m1"]);
  assert.equal(errors[0].message, "NiKo: FACEIT match stats returned 503");
  assert.deepEqual(state.niko, { id: "broken", seen: ["x:1"] });
});

test("the score starts with the player's own side", () => {
  const score = (Score, Result) => parseMatch(stats("m1", 34, 15, { Score, Result })).score;
  assert.equal(score("5 / 13", "1"), "13-5");
  assert.equal(score("13 / 5", "1"), "13-5");
  assert.equal(score("13 / 9", "0"), "9-13");
});

test("a missing kill count is an error, not a zero", () => {
  assert.throws(() => parseMatch(stats("m1", 34, 15, { Kills: undefined })), /no usable "Kills"/);
});

test("the message pings only the user and links the match", () => {
  const message = buildMessage({ name: "donk", faceit: "donk666" }, parseMatch(stats("m1", 34, 15)), "42");
  assert.equal(message.content, "<@42> donk went 34-15 on Mirage");
  assert.deepEqual(message.allowed_mentions, { users: ["42"] });
  assert.equal(message.embeds[0].url, "https://www.faceit.com/en/cs2/room/m1#map=1&player=donk666&name=donk");
});
