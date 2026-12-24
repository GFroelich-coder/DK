import { loadTables, stringifyCsv } from "./csv.js?v=20261206b";
import { clearGithubToken, commitFile, githubConfig, saveGithubConfig } from "./github.js?v=20261224a";
import { centsToInput, describeSchedule, toCents } from "./money.js?v=20261206b";
import { wagerFor } from "./reports.js?v=20261206b";

const HEADERS = {
  leagues: ["league_id", "name", "wager", "active"],
  players: ["player_id", "league_id", "name", "archived"],
  seasons: ["league_id", "season", "wager"],
  contests: ["contest_id", "league_id", "season", "week", "date", "settled", "notes"],
  results: ["contest_id", "player_id", "place", "points", "dnf", "payout_override"],
};

const state = { tables: null, leagueId: "1", editing: null, saving: false };

const configForm = document.querySelector("#github-config");
const tokenInput = document.querySelector("#token");
const status = document.querySelector("#status");

fillConfig();
configForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const data = new FormData(configForm);
  saveGithubConfig({
    token: String(data.get("token") || ""),
    owner: String(data.get("owner") || ""),
    repo: String(data.get("repo") || ""),
    branch: String(data.get("branch") || ""),
  });
  tokenInput.value = "";
  setMessage("Token saved in this browser. It is not written to the repository.");
  fillConfig();
});
document.querySelector("#clear-token").addEventListener("click", () => {
  clearGithubToken();
  setMessage("Token removed from this browser.");
  fillConfig();
});

loadTables("data")
  .then((tables) => {
    state.tables = tables;
    state.leagueId = tables.leagues[0]?.league_id || "1";
    render();
  })
  .catch((error) => setMessage(error.message, true));

document.body.addEventListener("click", (event) => {
  const button = event.target.closest("[data-action]");
  if (!button || !state.tables || state.saving) return;
  const action = button.dataset.action;
  if (action === "league") {
    state.leagueId = button.dataset.id;
    state.editing = null;
    render();
  } else if (action === "edit") {
    state.editing = button.dataset.id;
    render();
    document.querySelector("#contest-form")?.scrollIntoView({ behavior: "smooth", block: "start" });
  } else if (action === "new") {
    state.editing = "new";
    render();
    document.querySelector("#contest-form")?.scrollIntoView({ behavior: "smooth", block: "start" });
  } else if (action === "cancel") {
    state.editing = null;
    render();
  } else if (action === "settled") toggleSettled(button.dataset.id);
  else if (action === "archive") toggleArchive(button.dataset.id);
  else if (action === "add-player") addPlayer();
  else if (action === "save-wager") saveWager(button.dataset.season);
  else if (action === "add-league") addLeague();
  else if (action === "league-active") toggleLeague(button.dataset.id);
  else if (action === "more") toggleMore(button);
  else if (action === "sort-scores") sortScores(button);
});

document.body.addEventListener("submit", (event) => {
  if (event.target.id !== "contest-form") return;
  event.preventDefault();
  saveContest(event.target).catch((error) => {
    showFormError(event.target, error?.message || "Something went wrong saving this week.");
  });
});

document.body.addEventListener("input", onWeekEdit);
document.body.addEventListener("change", onWeekEdit);
document.body.addEventListener("focusin", (event) => {
  if (String(event.target?.name || "").startsWith("player-")) event.target.dataset.prev = event.target.value;
});

function onWeekEdit(event) {
  const form = event.target.closest?.("#contest-form");
  if (!form || state.saving) return;
  if (event.target?.value === "__add__" && String(event.target.name || "").startsWith("player-")) {
    const rows = readWeekRows(form);
    const index = Number(String(event.target.name).replace("player-", ""));
    const previous = event.target.dataset.prev || "";
    if (rows[index]) rows[index].playerId = previous && previous !== "__add__" ? previous : "";
    rows.push(blankRow(String(rows.length + 1), true));
    paintWeekRows(form, rows);
    updatePreview(form);
    return;
  }
  const note = form.querySelector("#form-status");
  if (note && !note.hidden && note.classList.contains("bad")) {
    note.hidden = true;
    note.textContent = "";
  }
  updatePreview(form);
}

function render() {
  const root = document.querySelector("#editor");
  const league = currentLeague();
  const contests = state.tables.contests.filter((contest) => contest.league_id === state.leagueId).sort((a, b) => Number(b.season) - Number(a.season) || Number(b.week) - Number(a.week));
  const players = leaguePlayers();
  const seasons = state.tables.seasons.filter((season) => season.league_id === state.leagueId).sort((a, b) => Number(b.season) - Number(a.season));
  root.innerHTML = `
    <div class="chips">${state.tables.leagues.map((item) => `<button class="chip ${item.league_id === state.leagueId ? "on" : ""}" type="button" data-action="league" data-id="${esc(item.league_id)}">${esc(item.name)}</button>`).join("")}</div>
    <section class="panel"><h2>Leagues</h2><div class="body">
      <ul class="plain">${state.tables.leagues.map((item) => `<li><strong>${esc(item.name)}</strong> · wager ${esc(item.wager)} · ${item.active === "1" ? "active" : "archived"} <button class="btn" type="button" data-action="league-active" data-id="${esc(item.league_id)}">${item.active === "1" ? "Archive league" : "Reactivate league"}</button></li>`).join("")}</ul>
      <form class="row" onsubmit="return false">
        <label>New league <input class="field" id="new-league-name" required></label>
        <button class="btn" type="button" data-action="add-league">Create</button>
      </form>
    </div></section>
    <section class="panel"><h2>Wager for ${esc(league?.name || "league")}</h2><div class="body">
      <p class="note">With 5 or more players, 2nd pays nothing and last pays double. With 3 or 4 players, 2nd pays the wager too. The winner receives the sum. ${league ? `At ${formatWager(league.wager)}: 6 players ${esc(describeSchedule(6, toCents(league.wager)))}. 3 players ${esc(describeSchedule(3, toCents(league.wager)))}.` : ""}</p>
      ${seasons.map((season) => `<form class="row" data-season-form="${esc(season.season)}"><label>${esc(season.season)} <input class="field" name="wager" value="${esc(season.wager)}"></label><button class="btn" type="button" data-action="save-wager" data-season="${esc(season.season)}">Save</button></form>`).join("")}
    </div></section>
    <section class="panel"><h2>Players</h2><div class="body">
      <ul class="plain">${players.map((player) => `<li><strong>${esc(player.name)}</strong> · ${player.archived === "1" ? "Archived" : "Active"} <button class="btn" type="button" data-action="archive" data-id="${esc(player.player_id)}">${player.archived === "1" ? "Reactivate" : "Archive"}</button></li>`).join("")}</ul>
      <div class="row"><label>Add player <input class="field" id="new-player"></label><button class="btn gold" type="button" data-action="add-player">Add</button></div>
    </div></section>
    <p><button class="btn gold" type="button" data-action="new">Add a week</button></p>
    ${state.editing ? contestForm(contests) : ""}
    ${contestList(contests)}
  `;
  const form = document.querySelector("#contest-form");
  if (form) updatePreview(form);
}

function contestForm(contests) {
  const existing = state.editing === "new" ? null : contests.find((contest) => contest.contest_id === state.editing);
  const rows = initialWeekRows(existing);
  const latest = contests[0];
  const season = existing?.season || latest?.season || String(new Date().getFullYear());
  const week = existing?.week || (latest && latest.season === season ? String(Number(latest.week) + 1) : "1");
  const date = existing?.date || (latest?.date ? addDays(latest.date, 7) : "");
  return `<form id="contest-form" class="panel" novalidate><h2>${existing ? "Edit week" : "New week"}</h2><div class="body stack">
    <div class="row">
      <label>Season <input class="field" name="season" value="${esc(season)}" inputmode="numeric" autocomplete="off"></label>
      <label>Week <input class="field" name="week" value="${esc(week)}" inputmode="numeric" autocomplete="off"></label>
      <label>Date <input class="field" name="date" type="date" value="${esc(date)}"></label>
      <label class="check"><input type="checkbox" name="settled" ${existing?.settled === "1" ? "checked" : ""}> Settled</label>
    </div>
    <label>Contest name <input class="field" name="notes" value="${esc(existing?.notes || "")}" autocomplete="off"></label>
    <p class="note">One row per active player, in place order. Leave the score blank if that player did not play. With 3 or 4 scores, 2nd pays the wager. With 5 or more, 2nd is free.</p>
    <div class="week-rows" id="week-rows">${weekRowsHtml(rows)}</div>
    <div class="row"><button class="btn" type="button" data-action="sort-scores">Sort by score</button></div>
    <p class="note" id="preview"></p>
    <div class="row">
      <button class="btn gold" id="save-week" type="submit">Save week</button>
      <button class="btn" type="button" data-action="cancel">Cancel</button>
    </div>
    <p id="form-status" class="form-status" role="alert" hidden></p>
  </div></form>`;
}

function initialWeekRows(existing) {
  const players = leaguePlayers();
  const active = players.filter((player) => player.archived !== "1");
  if (!existing) {
    return active.map((player, index) => ({
      place: String(index + 1),
      playerId: player.player_id,
      score: "",
      tie: false,
      dnf: false,
      payout: "",
      more: false,
      includeArchived: false,
    }));
  }
  const results = state.tables.results
    .filter((result) => result.contest_id === existing.contest_id)
    .sort((a, b) => Number(a.place) - Number(b.place) || Number(a.player_id) - Number(b.player_id));
  const placeCounts = new Map();
  for (const result of results) placeCounts.set(result.place, (placeCounts.get(result.place) || 0) + 1);
  const rows = results.map((result) => {
    const player = players.find((item) => item.player_id === result.player_id);
    return {
      place: result.place,
      playerId: result.player_id,
      score: result.points,
      tie: (placeCounts.get(result.place) || 0) > 1,
      dnf: result.dnf === "1",
      payout: result.payout_override || "",
      more: result.dnf === "1" || Boolean(result.payout_override),
      includeArchived: player?.archived === "1",
    };
  });
  const present = new Set(rows.map((row) => row.playerId));
  for (const player of active) {
    if (present.has(player.player_id)) continue;
    rows.push({
      place: String(rows.length + 1),
      playerId: player.player_id,
      score: "",
      tie: false,
      dnf: false,
      payout: "",
      more: false,
      includeArchived: false,
    });
  }
  if (!rows.length) return active.map((player, index) => blankRow(String(index + 1), false, player.player_id));
  return rows;
}

function blankRow(place, includeArchived, playerId = "") {
  return { place, playerId, score: "", tie: false, dnf: false, payout: "", more: false, includeArchived };
}

function weekRowsHtml(rows) {
  const players = leaguePlayers();
  const count = Math.max(rows.length, 1);
  return rows.map((row, index) => {
    const choices = [];
    const maxPlace = Math.max(count, Number(row.place) || 0);
    for (let place = 1; place <= maxPlace; place++) choices.push(String(place));
    const roster = rosterForRow(row, players);
    return `<div class="week-row" data-row="${index}" data-archived="${row.includeArchived ? "1" : "0"}">
      <label>Place <select class="field" name="place-${index}">${choices.map((place) => `<option value="${place}" ${place === String(row.place) ? "selected" : ""}>${place}</option>`).join("")}</select></label>
      <label class="player-field">Player <select class="field" name="player-${index}">
        <option value="">—</option>
        ${roster.map((player) => `<option value="${esc(player.player_id)}" ${player.player_id === row.playerId ? "selected" : ""}>${esc(player.name)}${player.archived === "1" ? " (archived)" : ""}</option>`).join("")}
        <option value="__add__">Add another player</option>
      </select></label>
      <label>Score <input class="field" name="score-${index}" value="${esc(row.score)}" inputmode="decimal" autocomplete="off"></label>
      <label class="check"><input type="checkbox" name="tie-${index}" ${row.tie ? "checked" : ""}> Tie</label>
      <button class="btn tiny" type="button" data-action="more" aria-expanded="${row.more ? "true" : "false"}">${row.more ? "Less" : "More"}</button>
      <div class="more" ${row.more ? "" : "hidden"}>
        <label class="check"><input type="checkbox" name="dnf-${index}" ${row.dnf ? "checked" : ""}> DNF</label>
        <label>Payout override <input class="field" name="pay-${index}" value="${esc(row.payout)}" placeholder="Blank uses the formula" autocomplete="off"></label>
      </div>
    </div>`;
  }).join("");
}

function rosterForRow(row, players) {
  const active = players.filter((player) => player.archived !== "1");
  const archived = players.filter((player) => player.archived === "1");
  const list = [...active];
  if (row.includeArchived) list.push(...archived);
  else {
    const selected = players.find((player) => player.player_id === row.playerId);
    if (selected && selected.archived === "1") list.push(selected);
  }
  return list;
}

function readWeekRows(form) {
  return [...form.querySelectorAll(".week-row")].map((row, index) => ({
    place: valueOf(row, `place-${index}`),
    playerId: valueOf(row, `player-${index}`) === "__add__" ? "" : valueOf(row, `player-${index}`),
    score: valueOf(row, `score-${index}`).trim(),
    tie: checked(row, `tie-${index}`),
    dnf: checked(row, `dnf-${index}`),
    payout: valueOf(row, `pay-${index}`).trim(),
    more: !row.querySelector(".more").hidden,
    includeArchived: row.dataset.archived === "1",
  }));
}

function paintWeekRows(form, rows) {
  form.querySelector("#week-rows").innerHTML = weekRowsHtml(rows);
}

function valueOf(row, name) {
  return row.querySelector(`[name="${name}"]`)?.value ?? "";
}

function checked(row, name) {
  return Boolean(row.querySelector(`[name="${name}"]`)?.checked);
}

function toggleMore(button) {
  const more = button.closest(".week-row")?.querySelector(".more");
  if (!more) return;
  const open = more.hidden;
  more.hidden = !open;
  button.textContent = open ? "Less" : "More";
  button.setAttribute("aria-expanded", String(open));
}

function sortScores(button) {
  const form = button.closest("#contest-form");
  const rows = readWeekRows(form);
  if (rows.some((row) => row.score && toCents(row.score) == null)) {
    showFormError(form, "Validation: scores must be numbers before sorting.");
    return;
  }
  const scored = [];
  const rest = [];
  for (const row of rows) {
    if (row.playerId && toCents(row.score) != null) scored.push(row);
    else rest.push(row);
  }
  scored.sort((a, b) => toCents(b.score) - toCents(a.score) || playerName(a.playerId).localeCompare(playerName(b.playerId)));
  let index = 0;
  while (index < scored.length) {
    let end = index;
    const cents = toCents(scored[index].score);
    while (end < scored.length && toCents(scored[end].score) === cents) end++;
    const tied = end - index > 1;
    for (let cursor = index; cursor < end; cursor++) {
      scored[cursor].place = String(index + 1);
      scored[cursor].tie = tied;
    }
    index = end;
  }
  paintWeekRows(form, [...scored, ...rest]);
  updatePreview(form);
}

function updatePreview(form) {
  const preview = form.querySelector("#preview");
  if (!preview) return;
  const played = playedRows(readWeekRows(form));
  const season = form.elements.season.value.trim();
  const wager = wagerFor(state.tables, state.leagueId, season);
  if (!played.length) {
    preview.textContent = "Enter scores to preview the payout. Blank scores stay out of the week.";
    return;
  }
  if (played.length === 1 || wager == null) {
    preview.textContent = `${played.length} player${played.length === 1 ? "" : "s"} with a score. Payout needs at least two scores.`;
    return;
  }
  const second = played.length >= 5 ? "2nd is free" : played.length === 2 ? "2nd pays double" : "2nd pays the wager";
  preview.textContent = `${played.length} players with scores. ${second}. ${describeSchedule(played.length, wager)}.`;
}

function playedRows(rows) {
  return rows.filter((row) => row.playerId && toCents(row.score) != null && scoreTextOk(row.score) && (!row.payout || toCents(row.payout) != null));
}

async function saveContest(form) {
  if (state.saving) return;
  let message = "";
  try {
    message = validateContest(form);
  } catch (error) {
    showFormError(form, error?.message || "Validation: this week could not be read.");
    return;
  }
  if (message) {
    showFormError(form, message);
    return;
  }
  if (!githubConfig().token) {
    showFormError(form, "No GitHub token saved: paste it in Settings above");
    return;
  }

  state.saving = true;
  setSaving(form, true);
  const snapshot = structuredClone(state.tables);
  try {
    const addedSeason = applyContest(form);
    const names = ["contests", "results"];
    if (addedSeason) names.push("seasons");
    const season = form.elements.season.value.trim();
    const week = form.elements.week.value.trim();
    const notes = form.elements.notes.value.trim();
    const commits = await publish(names, `Save ${season} week ${week}: ${notes}`);
    state.editing = null;
    state.saving = false;
    render();
    setMessage(
      "Saved to GitHub. Reports update in about 1 minute while Pages redeploys.",
      false,
      [
        { url: "./", label: "Open the reports" },
        ...commits.filter((commit) => commit.url).map((commit) => ({ url: commit.url, label: `View ${commit.name}.csv commit` })),
      ],
    );
  } catch (error) {
    state.tables = snapshot;
    state.saving = false;
    if (form.isConnected) setSaving(form, false);
    showFormError(form, error?.message || "Something went wrong saving this week.");
  }
}

function validateContest(form) {
  const season = form.elements.season.value.trim();
  const week = form.elements.week.value.trim();
  const date = form.elements.date.value.trim();
  const notes = form.elements.notes.value.trim();
  if (!/^\d{4}$/.test(season)) return "Validation: season must be a 4-digit year.";
  if (!/^[1-9]\d*$/.test(week)) return "Validation: week must be a whole number.";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return "Validation: date is required.";
  if (!notes) return "Validation: contest name is required.";
  const clash = state.tables.contests.find((contest) => contest.league_id === state.leagueId && contest.season === season && contest.week === week && contest.contest_id !== state.editing);
  if (clash) return `Validation: ${season} week ${week} already exists.`;

  const rows = readWeekRows(form);
  const seenPlayers = new Set();
  for (const row of rows) {
    const named = playerName(row.playerId);
    const touched = Boolean(row.playerId || row.score || row.payout || row.dnf);
    if (!touched) continue;
    if (!row.playerId) return "Validation: choose a player for each score.";
    if (seenPlayers.has(row.playerId)) return `Validation: ${named} is selected twice.`;
    seenPlayers.add(row.playerId);
    if (!row.score) {
      if (row.payout || row.dnf) return `Validation: score for ${named} must be a number.`;
      continue;
    }
    if (!scoreTextOk(row.score) || toCents(row.score) == null) return `Validation: score for ${named} must be a number.`;
    if (row.payout && toCents(row.payout) == null) return `Validation: payout override for ${named} must be a dollar amount.`;
    if (!/^[1-9]\d*$/.test(row.place)) return `Validation: choose a place for ${named}.`;
  }

  const played = rows.filter((row) => row.playerId && row.score && scoreTextOk(row.score));
  if (played.length < 2) return "Validation: enter scores for at least two players.";
  const byPlace = new Map();
  for (const row of played) {
    const group = byPlace.get(row.place) ?? [];
    group.push(row);
    byPlace.set(row.place, group);
  }
  for (const [place, group] of byPlace) {
    if (group.length > 1 && !group.every((row) => row.tie)) {
      return group.length === 2 ? `Validation: place ${place} is used twice` : `Validation: place ${place} is used ${group.length} times`;
    }
  }
  const slots = [];
  for (const [place, group] of [...byPlace.entries()].sort((a, b) => Number(a[0]) - Number(b[0]))) {
    for (let offset = 0; offset < group.length; offset++) slots.push(Number(place) + offset);
  }
  slots.sort((a, b) => a - b);
  const expected = played.map((_, index) => index + 1);
  if (slots.length !== expected.length || slots.some((slot, index) => slot !== expected[index])) {
    return `Validation: places must run from 1 through ${played.length} for the ${played.length} players with scores.`;
  }
  return "";
}

function scoreTextOk(value) {
  return /^-?\d+(\.\d{1,2})?$/.test(String(value).trim().replace(/[$,]/g, ""));
}

function applyContest(form) {
  const season = form.elements.season.value.trim();
  const week = form.elements.week.value.trim();
  const date = form.elements.date.value.trim();
  const notes = form.elements.notes.value.trim();
  let contest = state.editing && state.editing !== "new" ? state.tables.contests.find((item) => item.contest_id === state.editing) : null;
  if (!contest) {
    contest = { contest_id: nextId(state.tables.contests, "contest_id"), league_id: state.leagueId, season, week, date, settled: "0", notes };
    state.tables.contests.push(contest);
  }
  contest.season = season;
  contest.week = week;
  contest.date = date;
  contest.notes = notes;
  contest.settled = form.elements.settled.checked ? "1" : "0";
  let addedSeason = false;
  if (!state.tables.seasons.some((item) => item.league_id === state.leagueId && item.season === season)) {
    const league = currentLeague();
    state.tables.seasons.push({ league_id: state.leagueId, season, wager: league?.wager || "5.00" });
    addedSeason = true;
  }
  state.tables.results = state.tables.results.filter((result) => result.contest_id !== contest.contest_id);
  for (const row of readWeekRows(form)) {
    if (!row.playerId || !row.score || toCents(row.score) == null) continue;
    state.tables.results.push({
      contest_id: contest.contest_id,
      player_id: row.playerId,
      place: row.place,
      points: centsToInput(toCents(row.score)),
      dnf: row.dnf ? "1" : "0",
      payout_override: row.payout ? centsToInput(toCents(row.payout)) : "",
    });
  }
  return addedSeason;
}

function setSaving(form, saving) {
  const button = form.querySelector("#save-week");
  if (!button) return;
  button.disabled = saving;
  button.textContent = saving ? "Saving…" : "Save week";
  const note = form.querySelector("#form-status");
  if (!note) return;
  if (saving) {
    note.hidden = false;
    note.className = "form-status";
    note.textContent = "Saving…";
  }
}

function showFormError(form, text) {
  const note = form?.querySelector?.("#form-status");
  if (!note) {
    setMessage(text, true);
    return;
  }
  note.hidden = false;
  note.className = "form-status bad";
  note.textContent = text;
  note.scrollIntoView({ block: "center" });
}

function contestList(contests) {
  const seasons = [...new Set(contests.map((contest) => contest.season))];
  return seasons.map((season) => `<section class="panel"><h2>${esc(season)}</h2><ul class="body plain">${contests.filter((contest) => contest.season === season).map((contest) => `<li>
    <strong>Week ${esc(contest.week)}</strong> <span>${esc(contest.date)}</span> <span>${esc(contest.notes)}</span>
    <button class="btn" type="button" data-action="settled" data-id="${esc(contest.contest_id)}">${contest.settled === "1" ? "Settled" : "Unsettled"}</button>
    <button class="btn" type="button" data-action="edit" data-id="${esc(contest.contest_id)}">Edit</button>
  </li>`).join("")}</ul></section>`).join("");
}

async function toggleSettled(id) {
  const contest = state.tables.contests.find((item) => item.contest_id === id);
  contest.settled = contest.settled === "1" ? "0" : "1";
  try {
    await publish(["contests"], `${contest.settled === "1" ? "Settle" : "Unsettle"} ${contest.season} week ${contest.week}`);
    setMessage(`${contest.season} week ${contest.week} is ${contest.settled === "1" ? "settled" : "unsettled"}.`);
    render();
  } catch (error) {
    contest.settled = contest.settled === "1" ? "0" : "1";
    setMessage(error.message, true);
  }
}

async function toggleArchive(id) {
  const player = state.tables.players.find((item) => item.player_id === id);
  player.archived = player.archived === "1" ? "0" : "1";
  try {
    await publish(["players"], `${player.archived === "1" ? "Archive" : "Reactivate"} ${player.name}`);
    setMessage(`${player.name} is ${player.archived === "1" ? "archived" : "active"}.`);
    render();
  } catch (error) {
    player.archived = player.archived === "1" ? "0" : "1";
    setMessage(error.message, true);
  }
}

async function addPlayer() {
  const input = document.querySelector("#new-player");
  const name = input.value.trim().replace(/\s+/g, " ");
  if (!name) return;
  if (leaguePlayers().some((player) => player.name.toLowerCase() === name.toLowerCase())) {
    setMessage(`${name} is already in this league.`, true);
    return;
  }
  state.tables.players.push({ player_id: nextId(state.tables.players, "player_id"), league_id: state.leagueId, name, archived: "0" });
  try {
    await publish(["players"], `Add ${name}`);
    setMessage(`${name} added.`);
    render();
  } catch (error) {
    state.tables.players.pop();
    setMessage(error.message, true);
  }
}

async function saveWager(season) {
  const form = document.querySelector(`[data-season-form="${season}"]`);
  const wager = toCents(form.querySelector("[name=wager]").value);
  if (wager == null || wager < 0) {
    setMessage("Enter a wager like 5 or 5.00.", true);
    return;
  }
  const row = state.tables.seasons.find((item) => item.league_id === state.leagueId && item.season === season);
  const previous = row.wager;
  row.wager = centsToInput(wager);
  try {
    await publish(["seasons"], `Set ${season} wager to ${row.wager}`);
    setMessage(`${season} wager saved. Reports use it the next time the page loads the new CSV.`);
    render();
  } catch (error) {
    row.wager = previous;
    setMessage(error.message, true);
  }
}

async function addLeague() {
  const name = document.querySelector("#new-league-name").value.trim();
  if (!name) return;
  const league = { league_id: nextId(state.tables.leagues, "league_id"), name, wager: "5.00", active: "1" };
  state.tables.leagues.push(league);
  try {
    await publish(["leagues"], `Add league ${name}`);
    state.leagueId = league.league_id;
    setMessage(`${name} created. Add its players next.`);
    render();
  } catch (error) {
    state.tables.leagues.pop();
    setMessage(error.message, true);
  }
}

async function toggleLeague(id) {
  const league = state.tables.leagues.find((item) => item.league_id === id);
  league.active = league.active === "1" ? "0" : "1";
  try {
    await publish(["leagues"], `${league.active === "1" ? "Reactivate" : "Archive"} ${league.name}`);
    setMessage(`${league.name} is ${league.active === "1" ? "active" : "archived"}.`);
    render();
  } catch (error) {
    league.active = league.active === "1" ? "0" : "1";
    setMessage(error.message, true);
  }
}

async function publish(names, message) {
  const commits = [];
  for (const name of names) {
    const text = stringifyCsv(HEADERS[name], sorted(name));
    const result = await commitFile(`draft-kong/data/${name}.csv`, text, message);
    commits.push({ name, url: result?.commit?.html_url || "", sha: result?.commit?.sha || "" });
  }
  return commits;
}

function sorted(name) {
  const rows = state.tables[name];
  if (name === "contests") return [...rows].sort((a, b) => a.league_id.localeCompare(b.league_id) || Number(a.season) - Number(b.season) || Number(a.week) - Number(b.week));
  if (name === "results") return [...rows].sort((a, b) => Number(a.contest_id) - Number(b.contest_id) || Number(a.player_id) - Number(b.player_id));
  if (name === "players") return [...rows].sort((a, b) => Number(a.league_id) - Number(b.league_id) || Number(a.player_id) - Number(b.player_id));
  if (name === "seasons") return [...rows].sort((a, b) => Number(a.league_id) - Number(b.league_id) || Number(a.season) - Number(b.season));
  return rows;
}

function leaguePlayers() {
  return state.tables.players.filter((player) => player.league_id === state.leagueId).sort((a, b) => Number(a.player_id) - Number(b.player_id));
}

function playerName(id) {
  return leaguePlayers().find((player) => player.player_id === id)?.name || "that player";
}

function currentLeague() {
  return state.tables.leagues.find((league) => league.league_id === state.leagueId);
}

function nextId(rows, key) {
  return String(rows.reduce((max, row) => Math.max(max, Number(row[key]) || 0), 0) + 1);
}

function addDays(iso, days) {
  const [year, month, day] = iso.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function formatWager(value) {
  const cents = toCents(value);
  if (cents == null) return value;
  const negative = cents < 0;
  const abs = Math.abs(cents);
  const text = `$${Math.trunc(abs / 100)}.${String(abs % 100).padStart(2, "0")}`;
  return negative ? `(${text})` : text;
}

function fillConfig() {
  const config = githubConfig();
  configForm.elements.owner.value = config.owner;
  configForm.elements.repo.value = config.repo;
  configForm.elements.branch.value = config.branch;
  document.querySelector("#token-state").textContent = config.token ? "A token is saved in this browser." : "No token saved.";
}

function setMessage(text, isError = false, links = []) {
  status.hidden = false;
  status.className = isError ? "banner bad" : "banner";
  status.replaceChildren(document.createTextNode(text));
  for (const link of links) {
    status.append(" ");
    const anchor = document.createElement("a");
    anchor.href = link.url;
    anchor.target = "_blank";
    anchor.rel = "noreferrer";
    anchor.textContent = link.label;
    status.append(anchor);
  }
  status.scrollIntoView({ block: "center" });
}

function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
}
