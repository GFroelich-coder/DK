# Draft Kong

Weekly NFL league for Aaron, Adam, Brian F, Gregg F, Nate, and Pat. Open `index.html` through a local web server, or on GitHub Pages at `/draft-kong/`.

Friends get the read-only reports: standings, unsettled balances, head-to-head, and all-time records. Filter by season, week range, and player.

## Data

CSV files in `data/`:

- `leagues.csv` — `league_id`, `name`, `wager`, `active`. The wager is the league default.
- `seasons.csv` — `league_id`, `season`, `wager`. A season row overrides the league wager.
- `players.csv` — `player_id`, `league_id`, `name`, `archived`.
- `contests.csv` — `contest_id`, `league_id`, `season`, `week`, `date`, `settled`, `notes`. `notes` is the contest name. `settled` is `1` or `0`.
- `results.csv` — `contest_id`, `player_id`, `place`, `points`, `dnf`, `payout_override`. Leave `payout_override` blank to use the formula.

The wager is $5. With 5 or more players, 2nd pays nothing, middle places pay $5, and last pays $10. With 3 or 4 players, 2nd pays $5 too. With 2 players, 2nd is also last and pays $10. The winner receives whatever the others pay. A filled-in payout override replaces the formula and the report marks it with †.

## Admin

`admin.html` is not linked from the public pages. Gregg pastes a fine-grained GitHub personal access token there (Contents read and write, this repository only). The token stays in `sessionStorage` and is cleared when the browser closes. Owner, repository, and branch stay in `localStorage`. Saves commit the changed CSVs with the GitHub contents API. If GitHub has a newer copy, the page asks him to reload and try again.

Create the token at GitHub → Settings → Developer settings → Personal access tokens → Fine-grained tokens. Resource owner is the account that owns the DK repo. Repository access is only DK. Permission is Contents: Read and write.
