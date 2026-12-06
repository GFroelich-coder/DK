import { loadTables, stringifyCsv } from "./csv.js";
import { clearGithubToken, commitFile, githubConfig, saveGithubConfig } from "./github.js";
import { autoPlaces, centsToInput, describeSchedule, formatMoney, toCents } from "./money.js";

const HEADERS = {
  leagues: ["league_id", "name", "wager", "active"],
  players: ["player_id", "league_id", "name", "archived"],
  seasons: ["league_id", "season", "wager"],
  contests: ["contest_id", "league_id", "season", "week", "date", "settled", "notes"],
  results: ["contest_id", "player_id", "place", "points", "dnf", "payout_override"],
};

const state = { tables: null, leagueId: "1", editing: null, message: "", error: "" };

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
  if (!button || !state.tables) return;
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
  } else if (action === "cancel") {
    state.editing = null;
    render();
  } else if (action === "settled") toggleSettled(button.dataset.id);
  else if (action === "archive") toggleArchive(button.dataset.id);
  else if (action === "add-player") addPlayer();
  else if (action === "save-wager") saveWager(button.dataset.season);
  else if (action === "add-league") addLeague();
  else if (action === "league-active") toggleLeague(button.dataset.id);
});

document.body.addEventListener("submit", (event) => {
  if (event.target.id !== "contest-form") return;
  event.preventDefault();
  saveContest(new FormData(event.target));
});

function render() {
  const root = document.querySelector("#editor");
  const league = currentLeague();
  const contests = state.tables.contests.filter((contest) => contest.league_id === state.leagueId).sort((a, b) => Number(b.season) - Number(a.season) || Number(b.week) - Number(a.week));
  const players = leaguePlayers();
  const seasons = state.tables.seasons.filter((season) => season.league_id === state.leagueId).sort((a, b) => Number(b.season) - Number(a.season));
  root.innerHTML = `
    <div class="chips">${state.tables.leagues.map((item) => `<button class="chip ${item.league_id === state.leagueId ? "on" : ""}" type="button" data-action="league" data-id="${item.league_id}">${esc(item.name)}</button>`).join("")}</div>
    <section class="panel"><h2>Leagues</h2><div class="body">
      <ul class="plain">${state.tables.leagues.map((item) => `<li><strong>${esc(item.name)}</strong> · wager ${esc(item.wager)} · ${item.active === "1" ? "active" : "archived"} <button class="btn" type="button" data-action="league-active" data-id="${item.league_id}">${item.active === "1" ? "Archive league" : "Reactivate league"}</button></li>`).join("")}</ul>
      <form class="row" onsubmit="return false">
        <label>New league <input class="field" id="new-league-name" required></label>
        <button class="btn" type="button" data-action="add-league">Create</button>
      </form>
    </div></section>
    <section class="panel"><h2>Wager for ${esc(league?.name || "league")}</h2><div class="body">
      <p class="note">With 5 or more players, 2nd pays nothing and last pays double. With 3 or 4 players, 2nd pays the wager too. The winner receives the sum. ${league ? `At ${formatMoney(toCents(league.wager))}: 6 players ${esc(describeSchedule(6, toCents(league.wager)))}. 3 players ${esc(describeSchedule(3, toCents(league.wager)))}.` : ""}</p>
      ${seasons.map((season) => `<form class="row" data-season-form="${season.season}"><label>${season.season} <input class="field" name="wager" value="${esc(season.wager)}"></label><button class="btn" type="button" data-action="save-wager" data-season="${season.season}">Save</button></form>`).join("")}
    </div></section>
    <section class="panel"><h2>Players</h2><div class="body">
      <ul class="plain">${players.map((player) => `<li><strong>${esc(player.name)}</strong> · ${player.archived === "1" ? "Archived" : "Active"} <button class="btn" type="button" data-action="archive" data-id="${player.player_id}">${player.archived === "1" ? "Reactivate" : "Archive"}</button></li>`).join("")}</ul>
      <div class="row"><label>Add player <input class="field" id="new-player"></label><button class="btn gold" type="button" data-action="add-player">Add</button></div>
    </div></section>
    <p><button class="btn gold" type="button" data-action="new">Add a week</button></p>
    ${state.editing ? contestForm(contests) : ""}
    ${contestList(contests)}
  `;
}

function contestForm(contests) {
  const existing = state.editing === "new" ? null : contests.find((contest) => contest.contest_id === state.editing);
  const results = existing ? state.tables.results.filter((result) => result.contest_id === existing.contest_id) : [];
  const roster = existing
    ? leaguePlayers().filter((player) => player.archived !== "1" || results.some((result) => result.player_id === player.player_id))
    : leaguePlayers().filter((player) => player.archived !== "1");
  const autos = autoPlaces(results.filter((result) => toCents(result.points) != null).map((result) => ({ id: result.player_id, pointsCents: toCents(result.points) })));
  const latest = contests[0];
  const season = existing?.season || latest?.season || String(new Date().getFullYear());
  const week = existing?.week || (latest && latest.season === season ? String(Number(latest.week) + 1) : "1");
  const date = existing?.date || (latest?.date ? addDays(latest.date, 7) : "");
  return `<form id="contest-form" class="panel"><h2>${existing ? "Edit week" : "New week"}</h2><div class="body stack">
    <div class="row">
      <label>Season <input class="field" name="season" value="${esc(season)}" required></label>
      <label>Week <input class="field" name="week" value="${esc(week)}" required></label>
      <label>Date <input class="field" name="date" type="date" value="${esc(date)}" required></label>
      <label class="check"><input type="checkbox" name="settled" ${existing?.settled === "1" ? "checked" : ""}> Settled</label>
    </div>
    <label>Contest name <input class="field" name="notes" value="${esc(existing?.notes || "")}" required></label>
    ${roster.map((player) => {
      const result = results.find((item) => item.player_id === player.player_id);
      const placeOverride = result && autos.get(result.player_id) !== Number(result.place);
      return `<fieldset><legend>${esc(player.name)}</legend>
        <label>Points <input class="field points" name="points-${player.player_id}" value="${result ? esc(result.points) : ""}" inputmode="decimal"></label>
        <label>Place <input class="field" name="place-${player.player_id}" value="${result ? esc(result.place) : ""}" inputmode="numeric"></label>
        <label class="check"><input type="checkbox" name="override-${player.player_id}" ${placeOverride ? "checked" : ""}> Override place</label>
        <label class="check"><input type="checkbox" name="dnf-${player.player_id}" ${result?.dnf === "1" ? "checked" : ""}> DNF</label>
        <label>Payout override <input class="field" name="pay-${player.player_id}" value="${result?.payout_override || ""}" placeholder="Blank uses the formula"></label>
      </fieldset>`;
    }).join("")}
    <div class="row"><button class="btn gold" type="submit">Save week</button><button class="btn" type="button" data-action="cancel">Cancel</button></div>
    <p class="note" id="preview"></p>
  </div></form>`;
}

document.body.addEventListener("input", (event) => {
  if (!event.target.closest("#contest-form")) return;
  const form = document.querySelector("#contest-form");
  const entries = [];
  for (const input of form.querySelectorAll(".points")) {
    const id = input.name.replace("points-", "");
    const points = toCents(input.value);
    if (points == null) continue;
    const override = form.querySelector(`[name="override-${id}"]`).checked;
    const manual = form.querySelector(`[name="place-${id}"]`);
    entries.push({ id, pointsCents: points, override, manual });
  }
  const places = autoPlaces(entries.map((entry) => ({ id: entry.id, pointsCents: entry.pointsCents })));
  for (const entry of entries) {
    const field = form.querySelector(`[name="place-${entry.id}"]`);
    if (!entry.override) field.value = String(places.get(entry.id));
  }
});

function contestList(contests) {
  const seasons = [...new Set(contests.map((contest) => contest.season))];
  return seasons.map((season) => `<section class="panel"><h2>${season}</h2><ul class="body plain">${contests.filter((contest) => contest.season === season).map((contest) => `<li>
    <strong>Week ${contest.week}</strong> <span>${esc(contest.date)}</span> <span>${esc(contest.notes)}</span>
    <button class="btn" type="button" data-action="settled" data-id="${contest.contest_id}">${contest.settled === "1" ? "Settled" : "Unsettled"}</button>
    <button class="btn" type="button" data-action="edit" data-id="${contest.contest_id}">Edit</button>
  </li>`).join("")}</ul></section>`).join("");
}

async function saveContest(data) {
  const season = String(data.get("season")).trim();
  const week = String(data.get("week")).trim();
  const date = String(data.get("date")).trim();
  const notes = String(data.get("notes")).trim();
  if (!/^\d{4}$/.test(season) || !/^\d+$/.test(week) || !date || !notes) {
    setMessage("Season, week, date, and contest name are required.", true);
    return;
  }
  const clash = state.tables.contests.find((contest) => contest.league_id === state.leagueId && contest.season === season && contest.week === week && contest.contest_id !== state.editing);
  if (clash) {
    setMessage(`${season} week ${week} already exists.`, true);
    return;
  }
  const rows = [];
  for (const player of leaguePlayers()) {
    const points = String(data.get(`points-${player.player_id}`) || "").trim();
    if (!points) continue;
    if (toCents(points) == null) {
      setMessage(`Points for ${player.name} need up to two decimals.`, true);
      return;
    }
    const overridePlace = data.get(`override-${player.player_id}`) === "on";
    const placeText = String(data.get(`place-${player.player_id}`) || "");
    rows.push({
      player,
      points,
      dnf: data.get(`dnf-${player.player_id}`) === "on" ? "1" : "0",
      overridePlace,
      place: placeText,
      payout: String(data.get(`pay-${player.player_id}`) || "").trim(),
    });
  }
  if (rows.length < 2) {
    setMessage("Enter points for at least two players.", true);
    return;
  }
  const auto = autoPlaces(rows.map((row) => ({ id: row.player.player_id, pointsCents: toCents(row.points) })));
  for (const row of rows) {
    row.place = row.overridePlace ? row.place : String(auto.get(row.player.player_id));
    if (!/^\d+$/.test(row.place)) {
      setMessage("Override places have to be whole numbers.", true);
      return;
    }
    if (row.payout && toCents(row.payout) == null) {
      setMessage("A payout override has to be a dollar amount.", true);
      return;
    }
  }
  let contest = state.editing && state.editing !== "new" ? state.tables.contests.find((item) => item.contest_id === state.editing) : null;
  if (!contest) {
    contest = { contest_id: nextId(state.tables.contests, "contest_id"), league_id: state.leagueId, season, week, date, settled: "0", notes };
    state.tables.contests.push(contest);
  }
  contest.season = season;
  contest.week = week;
  contest.date = date;
  contest.notes = notes;
  contest.settled = data.get("settled") === "on" ? "1" : "0";
  if (!state.tables.seasons.some((item) => item.league_id === state.leagueId && item.season === season)) {
    const league = currentLeague();
    state.tables.seasons.push({ league_id: state.leagueId, season, wager: league?.wager || "5.00" });
  }
  state.tables.results = state.tables.results.filter((result) => result.contest_id !== contest.contest_id);
  for (const row of rows) {
    state.tables.results.push({
      contest_id: contest.contest_id,
      player_id: row.player.player_id,
      place: row.place,
      points: centsToInput(toCents(row.points)),
      dnf: row.dnf,
      payout_override: row.payout ? centsToInput(toCents(row.payout)) : "",
    });
  }
  try {
    await publish(["contests", "results", "seasons"], `Save ${season} week ${week}: ${notes}`);
    state.editing = null;
    setMessage("Saved to GitHub. The public site updates when Pages finishes rebuilding, usually within a minute.");
    render();
  } catch (error) {
    setMessage(error.message, true);
  }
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
  for (const name of names) {
    const text = stringifyCsv(HEADERS[name], sorted(name));
    await commitFile(`draft-kong/data/${name}.csv`, text, message);
  }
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

function fillConfig() {
  const config = githubConfig();
  configForm.elements.owner.value = config.owner;
  configForm.elements.repo.value = config.repo;
  configForm.elements.branch.value = config.branch;
  document.querySelector("#token-state").textContent = config.token ? "A token is saved in this browser." : "No token saved.";
}

function setMessage(text, isError = false) {
  status.hidden = false;
  status.textContent = text;
  status.className = isError ? "banner bad" : "banner";
}

function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
}
