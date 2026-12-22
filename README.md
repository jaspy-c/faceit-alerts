# FACEIT alerts

Pings you on Discord when a listed pro finishes a good FACEIT match.
A good match is 30 kills, or 25 kills with a K/D of 2.0.

React ✅ to make a video of the match or ❌ to skip it. A listener on the PC reads the reactions.

GitHub Actions runs `check.js`. A Google Apps Script project starts it every 15 minutes, with the code in `timer.gs`.
The list of matches it has checked is kept in the Actions cache, because FACEIT's terms restrict publishing their data.

The timer uses a GitHub token. When it expires, make a new one and replace `GITHUB_TOKEN` in the project's script properties.

## Change the player list

Edit `players.json`. `faceit` is the nickname in the player's FACEIT profile link, with the same capitals.

```json
[{ "name": "donk", "faceit": "donk666" }]
```

A new player's first check only records their past matches. Alerts start with their next one.

## Run it on your PC

Copy `.env.example` to `.env`, fill it in, then run `npm run check`.
`npm test` runs the tests.
