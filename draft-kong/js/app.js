import { loadTables } from "./csv.js?v=20261206b";
import { formatMoney, formatPoints } from "./money.js?v=20261206b";
import { moneyOf, scoreAll, standings, suggestSettle } from "./reports.js?v=20261206b";

const COLORS = {
  Aaron: "#2f6fed",
  Adam: "#e07b2a",
  "Brian F": "#8d6e9f",
  "Gregg F": "#1f9d4a",
  Nate: "#14919a",
  Pat: "#e25588",
};
const FALLBACK = ["#c43b3b", "#6b4f2a", "#355c7d", "#5c4d7a"];

const state = {
  tables: null,
  scored: [],
  leagueId: "1",
  season: null,
  from: null,
  to: null,
  players: null,
  h2hA: "",
  h2hB: "",
};

const charts = [];

init().catch((error) => {
  document.querySelector("#app").innerHTML = `<p class="banner">${esc(error.message)}. Open this folder through a local web server so the CSV files can load.</p>`;
});

async function init() {
  state.tables = await loadTables("data");
  state.scored = scoreAll(state.tables);
  const params = new URLSearchParams(location.search);
  const leagues = activeLeagues();
  state.leagueId = leagues.some((league) => league.league_id === params.get("league")) ? params.get("league") : leagues[0]?.league_id || "1";
  const hash = location.hash.replace("#", "");
  const defaultSeason = hash === "all-time" || hash === "head-to-head" ? "all" : latestSeason();
  state.season = params.get("season") === "all" ? "all" : params.get("season") ? Number(params.get("season")) : defaultSeason;
  state.from = numberOrNull(params.get("from"));
  state.to = numberOrNull(params.get("to"));
  state.players = params.get("players") ? new Set(params.get("players").split(",").filter(Boolean)) : null;
  state.h2hA = params.get("a") || "";
  state.h2hB = params.get("b") || "";
  window.addEventListener("hashchange", render);
  document.body.addEventListener("click", onClick);
  document.body.addEventListener("submit", onSubmit);
  render();
}

function onClick(event) {
  const season = event.target.closest("[data-season]");
  if (season) {
    state.season = season.dataset.season === "all" ? "all" : Number(season.dataset.season);
    state.from = null;
    state.to = null;
    remember();
    render();
    return;
  }
  const player = event.target.closest("[data-player]");
  if (player) {
    const ids = new Set(chipPlayers().map((item) => item.playerId));
    const selected = new Set(state.players ?? ids);
    if (selected.has(player.dataset.player)) selected.delete(player.dataset.player);
    else selected.add(player.dataset.player);
    state.players = selected.size === ids.size ? null : selected;
    remember();
    render();
    return;
  }
  if (event.target.closest("[data-all-weeks]")) {
    state.from = null;
    state.to = null;
    remember();
    render();
  }
}

function onSubmit(event) {
  const form = event.target;
  if (form.id === "weeks") {
    event.preventDefault();
    state.from = Number(new FormData(form).get("from"));
    state.to = Number(new FormData(form).get("to"));
    if (state.from > state.to) [state.from, state.to] = [state.to, state.from];
    remember();
    render();
  }
  if (form.id === "h2h") {
    event.preventDefault();
    const data = new FormData(form);
    state.h2hA = String(data.get("a"));
    state.h2hB = String(data.get("b"));
    remember();
    render();
  }
  if (form.id === "league-switch") {
    event.preventDefault();
    state.leagueId = String(new FormData(form).get("league"));
    state.season = latestSeason();
    state.players = null;
    remember();
    render();
  }
}

function remember() {
  const params = new URLSearchParams();
  if (activeLeagues().length > 1) params.set("league", state.leagueId);
  params.set("season", state.season === "all" ? "all" : String(state.season));
  if (state.from != null) params.set("from", String(state.from));
  if (state.to != null) params.set("to", String(state.to));
  if (state.players) params.set("players", [...state.players].join(","));
  if (state.h2hA) params.set("a", state.h2hA);
  if (state.h2hB) params.set("b", state.h2hB);
  history.replaceState(null, "", `${location.pathname}?${params}${location.hash}`);
}

function render() {
  charts.splice(0).forEach((chart) => chart.destroy());
  const view = currentView();
  document.querySelectorAll("[data-view]").forEach((link) => {
    link.setAttribute("aria-current", link.dataset.view === view ? "page" : "false");
  });
  document.querySelector("#filters").innerHTML = filtersHtml();
  const rows = visibleRows();
  const root = document.querySelector("#app");
  if (view === "unsettled") root.innerHTML = unsettledHtml(rows);
  else if (view === "head-to-head") root.innerHTML = h2hHtml(rows);
  else if (view === "all-time") root.innerHTML = allTimeHtml(rows);
  else root.innerHTML = standingsHtml(rows);
  if (view === "standings") drawCharts(rows);
}

function currentView() {
  const hash = location.hash.replace("#", "");
  return ["unsettled", "head-to-head", "all-time"].includes(hash) ? hash : "standings";
}

function filtersHtml() {
  const years = seasons();
  const weeks = weekNumbers();
  const players = chipPlayers();
  const selected = state.players ?? new Set(players.map((player) => player.playerId));
  const min = weeks[0];
  const max = weeks[weeks.length - 1];
  const leagues = activeLeagues();
  return `
    ${leagues.length > 1 ? `<form id="league-switch" class="row"><label>League <select class="field" name="league">${leagues.map((league) => `<option value="${league.league_id}" ${league.league_id === state.leagueId ? "selected" : ""}>${esc(league.name)}</option>`).join("")}</select></label><button class="btn" type="submit">Switch</button></form>` : ""}
    <div class="tabs">
      ${currentView() === "all-time" ? `<button class="tab ${state.season === "all" ? "on" : ""}" type="button" data-season="all">All</button>` : ""}
      ${years.map((year) => `<button class="tab ${state.season === year ? "on" : ""}" type="button" data-season="${year}">${year}</button>`).join("")}
    </div>
    <div class="chips">
      ${players.map((player) => `<button class="chip ${selected.has(player.playerId) ? "on" : ""}" type="button" data-player="${player.playerId}" aria-pressed="${selected.has(player.playerId)}">${esc(player.name)}</button>`).join("")}
    </div>
    ${weeks.length ? `<form id="weeks" class="row">
      <label>From week <select class="field" name="from">${weeks.map((week) => `<option ${week === (state.from ?? min) ? "selected" : ""}>${week}</option>`).join("")}</select></label>
      <label>Through week <select class="field" name="to">${weeks.map((week) => `<option ${week === (state.to ?? max) ? "selected" : ""}>${week}</option>`).join("")}</select></label>
      <button class="btn gold" type="submit">Apply</button>
      ${state.from != null || state.to != null ? `<button class="btn" type="button" data-all-weeks>All weeks</button>` : ""}
    </form>` : ""}
  `;
}

function standingsHtml(rows) {
  if (!rows.length) return `<p class="banner">No scores in this view.</p>`;
  const table = standings(rows);
  const total = totalRow(table);
  const players = shownPlayers(rows);
  const unknown = [...new Set(rows.filter((row) => !row.valued).map((row) => row.season))];
  return `
    ${unknown.length ? `<p class="banner">${unknown.join(", ")} ${unknown.length === 1 ? "has" : "have"} no wager, so money for ${unknown.length === 1 ? "that season is" : "those seasons is"} blank.</p>` : ""}
    <section class="panel"><h2>Season standings</h2><div class="body">${standingsTable(table, total)}</div></section>
    <div class="split">
      <section class="panel"><h2>Weekly scores</h2><div class="body">${scoreGrid(rows, players)}</div></section>
      <div class="stack">
        <section class="panel"><h2>${state.from && weekNumbers()[0] !== state.from ? "Winnings over selected weeks" : "YTD winnings"}</h2><div class="body chart">${rows.every((row) => row.valued) ? `<canvas id="ytd"></canvas>` : `<p>Set a wager for this season to chart winnings.</p>`}</div></section>
        <section class="panel"><h2>Weekly scores</h2><div class="body chart"><canvas id="weekly"></canvas></div></section>
        <section class="panel"><h2>Winner, 2nd place and big loser</h2><div class="body chart"><canvas id="counts"></canvas></div></section>
      </div>
    </div>
  `;
}

function standingsTable(table, total) {
  const body = table.map((row) => `<tr><td>${esc(row.name)}</td>${moneyCells(row)}<td>${row.wins}</td><td>${row.seconds}</td><td>${row.lasts}</td><td>${avg(row.placeSum / row.weeks)}</td><td>${formatPoints(Math.round(row.pointsCents / row.weeks))}</td><td>${formatPoints(row.bestCents)}</td><td>${formatPoints(row.worstCents)}</td></tr>`).join("");
  const foot = total ? `<tfoot><tr><td>Total</td>${moneyCells(total)}<td>${total.wins}</td><td>${total.seconds}</td><td>${total.lasts}</td><td>${avg(total.placeSum / total.weeks)}</td><td>${formatPoints(Math.round(total.pointsCents / total.weeks))}</td><td>${formatPoints(total.bestCents)}</td><td>${formatPoints(total.worstCents)}</td></tr></tfoot>` : "";
  return `<div class="table-wrap"><table class="report"><thead><tr><th>Player</th><th>Win / Loss $</th><th>Settled</th><th>Unsettled</th><th>Wins</th><th>2nd</th><th>Last</th><th>Avg Place</th><th>Avg</th><th>Best</th><th>Worst</th></tr></thead><tbody>${body}</tbody>${foot}</table></div>${table.some((row) => row.hasOverride) ? `<p class="note">† includes a manual payout override.</p>` : ""}`;
}

function moneyCells(row) {
  const money = moneyOf(row);
  if (money == null) return "<td>—</td><td>—</td><td>—</td>";
  return `<td>${formatMoney(money)}${row.hasOverride ? "†" : ""}</td><td>${formatMoney(row.settledCents)}</td><td>${formatMoney(row.unsettledCents)}</td>`;
}

function scoreGrid(rows, players) {
  const groups = groupContests(rows).sort((a, b) => b[0].season - a[0].season || b[0].week - a[0].week);
  const body = groups.map((list) => {
    const max = Math.max(...list.map((row) => row.pointsCents));
    const min = Math.min(...list.map((row) => row.pointsCents));
    const highlight = list.length > 1 && max !== min;
    const cells = players.map((player) => {
      const row = list.find((item) => item.playerId === player.playerId);
      if (!row) return "<td>—</td>";
      const klass = highlight && row.pointsCents === max ? "best" : highlight && row.pointsCents === min ? "worst" : "";
      return `<td class="${klass}">${formatPoints(row.pointsCents)}${row.dnf ? `<span class="dnf">DNF</span>` : ""}</td>`;
    }).join("");
    const sample = list[0];
    return `<tr><td>${dateLabel(sample.date)} <span class="wk">W${sample.week}</span></td>${cells}<td>${formatPoints(list.reduce((sum, row) => sum + row.pointsCents, 0))}</td></tr>`;
  }).join("");
  const foot = `<tfoot><tr><td>Total</td>${players.map((player) => `<td>${formatPoints(groups.reduce((sum, list) => sum + (list.find((row) => row.playerId === player.playerId)?.pointsCents ?? 0), 0))}</td>`).join("")}<td>${formatPoints(groups.reduce((sum, list) => sum + list.reduce((total, row) => total + row.pointsCents, 0), 0))}</td></tr></tfoot>`;
  return `<div class="table-wrap"><table class="report"><thead><tr><th>Date</th>${players.map((player) => `<th>${esc(player.name)}</th>`).join("")}<th>Total</th></tr></thead><tbody>${body}</tbody>${foot}</table></div>`;
}

function unsettledHtml(rows) {
  const open = rows.filter((row) => !row.settled);
  if (!open.length) return `<section class="panel"><h2>Unsettled balances</h2><div class="body"><p class="note">Every contest in this view is settled.</p></div></section>`;
  const players = uniquePlayers(open);
  const weeks = groupContests(open).map((list) => list[0]).sort((a, b) => a.season - b.season || a.week - b.week);
  const valued = open.every((row) => row.valued);
  const balances = players.map((player) => ({
    ...player,
    cents: open.filter((row) => row.playerId === player.playerId).reduce((sum, row) => sum + (row.payoutCents ?? 0), 0),
  }));
  const payments = valued ? suggestSettle(balances.map((player) => ({ name: player.name, cents: player.cents }))) : [];
  const ranked = [...balances].sort((a, b) => b.cents - a.cents || a.name.localeCompare(b.name));
  const body = ranked.map((player) => `<tr><td>${esc(player.name)}</td>${weeks.map((week) => {
    const cell = open.find((row) => row.contestId === week.contestId && row.playerId === player.playerId);
    return `<td>${cell && cell.valued ? formatMoney(cell.payoutCents) : cell ? "—" : "—"}</td>`;
  }).join("")}<td>${valued ? formatMoney(player.cents) : "—"}</td></tr>`).join("");
  return `
    <section class="panel"><h2>Unsettled balances</h2><div class="body"><div class="table-wrap"><table class="report"><thead><tr><th>Player</th>${weeks.map((week) => `<th>W${week.week}<span class="wk">${dateLabel(week.date)}</span></th>`).join("")}<th>Total</th></tr></thead><tbody>${body}</tbody></table></div></div></section>
    <section class="panel"><h2>Suggested settle-up</h2><div class="body"><div class="note">${valued ? payments.length ? payments.map((payment) => `<p>${esc(payment.from)} pays ${esc(payment.to)} ${formatMoney(payment.cents)}</p>`).join("") : "<p>Nobody owes anything for these unsettled weeks.</p>" : "<p>Set the season wager before a settle-up can be suggested.</p>"}</div></div></section>
  `;
}

function h2hHtml() {
  const players = chipPlayers().filter((player) => !state.players || state.players.has(player.playerId));
  if (players.length < 2) return `<p class="banner">Pick two players who have scores in this view.</p>`;
  const a = players.find((player) => player.playerId === state.h2hA) || players[0];
  const b = players.find((player) => player.playerId === state.h2hB && player.playerId !== a.playerId) || players.find((player) => player.playerId !== a.playerId);
  const weeks = [];
  for (const list of groupContests(visibleRows())) {
    const left = list.find((row) => row.playerId === a.playerId);
    const right = list.find((row) => row.playerId === b.playerId);
    if (!left || !right) continue;
    const ahead = left.place < right.place ? a.name : right.place < left.place ? b.name : "Tie";
    weeks.push({ left, right, ahead, margin: Math.abs(left.pointsCents - right.pointsCents) });
  }
  weeks.sort((one, two) => two.left.season - one.left.season || two.left.week - one.left.week);
  const aheadA = weeks.filter((week) => week.ahead === a.name).length;
  const aheadB = weeks.filter((week) => week.ahead === b.name).length;
  return `
    <form id="h2h" class="row">
      <label>Player <select class="field" name="a">${players.map((player) => `<option value="${player.playerId}" ${player.playerId === a.playerId ? "selected" : ""}>${esc(player.name)}</option>`).join("")}</select></label>
      <label>against <select class="field" name="b">${players.map((player) => `<option value="${player.playerId}" ${player.playerId === b.playerId ? "selected" : ""}>${esc(player.name)}</option>`).join("")}</select></label>
      <button class="btn gold" type="submit">Compare</button>
    </form>
    <div class="cards">
      <article class="stat"><h3>${esc(a.name)} ahead</h3><p>${aheadA}</p></article>
      <article class="stat"><h3>${esc(b.name)} ahead</h3><p>${aheadB}</p></article>
      <article class="stat"><h3>Ties</h3><p>${weeks.length - aheadA - aheadB}</p></article>
    </div>
    <section class="panel"><h2>${esc(a.name)} vs ${esc(b.name)}</h2><div class="body"><div class="table-wrap"><table class="report"><thead><tr><th>Week</th><th>${esc(a.name)}</th><th>${esc(b.name)}</th><th>Ahead</th><th>Margin</th></tr></thead><tbody>
      ${weeks.map((week) => `<tr><td>${week.left.season} W${week.left.week} <span class="wk">${dateLabel(week.left.date)}</span></td><td>${formatPoints(week.left.pointsCents)} <span class="wk">P${week.left.place}</span></td><td>${formatPoints(week.right.pointsCents)} <span class="wk">P${week.right.place}</span></td><td>${esc(week.ahead)}</td><td>${formatPoints(week.margin)}</td></tr>`).join("")}
    </tbody></table></div></div></section>
  `;
}

function allTimeHtml(rows) {
  const table = standings(rows);
  let high = null;
  let low = null;
  for (const row of rows) {
    if (!high || row.pointsCents > high.pointsCents) high = row;
    if (!low || row.pointsCents < low.pointsCents) low = row;
  }
  const most = table.reduce((best, row) => (!best || row.wins > best.wins ? row : best), null);
  const bySeason = new Map();
  for (const row of rows) {
    const key = `${row.playerId}:${row.season}`;
    const list = bySeason.get(key) ?? [];
    list.push(row);
    bySeason.set(key, list);
  }
  const bestSeason = new Map();
  for (const list of bySeason.values()) {
    const standing = standings(list)[0];
    const candidate = { year: list[0].season, name: standing.name, playerId: standing.playerId, wins: standing.wins, money: moneyOf(standing) };
    const current = bestSeason.get(candidate.playerId);
    if (!current || betterSeason(candidate, current)) bestSeason.set(candidate.playerId, candidate);
  }
  let overall = null;
  for (const candidate of bestSeason.values()) {
    if (!overall || betterSeason(candidate, overall)) overall = candidate;
  }
  return `
    <h1 class="view-title">${state.season === "all" ? "All-time records" : `${state.season} records`}</h1>
    <div class="cards">
      <article class="stat"><h3>Highest score</h3><p>${high ? formatPoints(high.pointsCents) : "—"}</p><span>${high ? `${esc(high.playerName)} · ${high.season} week ${high.week}` : ""}</span></article>
      <article class="stat"><h3>Lowest score</h3><p>${low ? formatPoints(low.pointsCents) : "—"}</p><span>${low ? `${esc(low.playerName)} · ${low.season} week ${low.week}` : ""}</span></article>
      <article class="stat"><h3>Most wins</h3><p>${most ? most.wins : "—"}</p><span>${most ? esc(most.name) : ""}</span></article>
      <article class="stat"><h3>Best season</h3><p>${overall ? (overall.money != null ? formatMoney(overall.money) : `${overall.wins} wins`) : "—"}</p><span>${overall ? `${esc(overall.name)} · ${overall.year}` : ""}</span></article>
    </div>
    <section class="panel"><h2>Career</h2><div class="body"><div class="table-wrap"><table class="report"><thead><tr><th>Player</th><th>Net</th><th>Wins</th><th>2nd</th><th>Last</th><th>Best</th><th>Worst</th><th>Best season</th></tr></thead><tbody>
      ${table.map((row) => {
        const best = bestSeason.get(row.playerId);
        return `<tr><td>${esc(row.name)}</td><td>${formatMoney(moneyOf(row))}</td><td>${row.wins}</td><td>${row.seconds}</td><td>${row.lasts}</td><td>${formatPoints(row.bestCents)}</td><td>${formatPoints(row.worstCents)}</td><td>${best ? `${best.year} · ${best.money != null ? formatMoney(best.money) : `${best.wins} wins`}` : "—"}</td></tr>`;
      }).join("")}
    </tbody></table></div><p class="note">Net uses each season's wager. A blank wager leaves that season out of the money.</p></div></section>
  `;
}

function betterSeason(candidate, current) {
  const a = candidate.money ?? Number.NEGATIVE_INFINITY;
  const b = current.money ?? Number.NEGATIVE_INFINITY;
  if (a !== b) return a > b;
  if (candidate.wins !== current.wins) return candidate.wins > current.wins;
  return candidate.year > current.year;
}

function drawCharts(rows) {
  if (!window.Chart || !rows.length) return;
  const players = shownPlayers(rows);
  const contests = groupContests(rows).sort((a, b) => a[0].season - b[0].season || a[0].week - b[0].week);
  const labels = contests.map((list) => shortDate(list[0].date));
  const colors = players.map((player, index) => COLORS[player.name] || FALLBACK[index % FALLBACK.length]);
  const ink = "#1c1408";
  const axis = { ticks: { color: ink }, grid: { color: "rgba(28,20,8,.15)" } };
  if (rows.every((row) => row.valued)) {
    const running = new Map(players.map((player) => [player.playerId, 0]));
    const data = contests.map((list) => {
      for (const row of list) running.set(row.playerId, (running.get(row.playerId) ?? 0) + row.payoutCents);
      return players.map((player) => (running.get(player.playerId) ?? 0) / 100);
    });
    charts.push(new window.Chart(document.querySelector("#ytd"), lineChart(labels, players, data, colors, axis)));
  }
  const weekly = players.map((player, index) => ({
    label: player.name,
    backgroundColor: colors[index],
    data: contests.map((list) => {
      const row = list.find((item) => item.playerId === player.playerId);
      return row ? row.pointsCents / 100 : null;
    }),
  }));
  charts.push(new window.Chart(document.querySelector("#weekly"), {
    type: "bar",
    data: { labels, datasets: weekly },
    options: { responsive: true, maintainAspectRatio: false, scales: { x: axis, y: axis }, plugins: { legend: { labels: { color: ink } } } },
  }));
  const table = standings(rows);
  charts.push(new window.Chart(document.querySelector("#counts"), {
    type: "bar",
    data: {
      labels: players.map((player) => player.name),
      datasets: [
        { label: "Winner", backgroundColor: "#2ec4b6", data: players.map((player) => table.find((row) => row.playerId === player.playerId)?.wins ?? 0) },
        { label: "2nd place", backgroundColor: "#7c6bc4", data: players.map((player) => table.find((row) => row.playerId === player.playerId)?.seconds ?? 0) },
        { label: "Big loser", backgroundColor: "#e25588", data: players.map((player) => table.find((row) => row.playerId === player.playerId)?.lasts ?? 0) },
      ],
    },
    options: { responsive: true, maintainAspectRatio: false, scales: { x: axis, y: { ...axis, ticks: { ...axis.ticks, precision: 0 } } }, plugins: { legend: { labels: { color: ink } } } },
  }));
}

function lineChart(labels, players, series, colors, axis) {
  return {
    type: "line",
    data: {
      labels,
      datasets: players.map((player, index) => ({
        label: player.name,
        borderColor: colors[index],
        backgroundColor: colors[index],
        data: series.map((point) => point[index]),
        tension: 0.25,
        pointRadius: 3,
      })),
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      scales: { x: axis, y: { ...axis, ticks: { ...axis.ticks, callback: (value) => formatMoney(Math.round(value * 100)) } } },
      plugins: { legend: { labels: { color: "#1c1408" } } },
    },
  };
}

function totalRow(table) {
  if (!table.length) return null;
  const weeks = table.reduce((sum, row) => sum + row.weeks, 0);
  const valued = table.some((row) => row.valuedWeeks > 0);
  return {
    name: "Total",
    weeks,
    wins: table.reduce((sum, row) => sum + row.wins, 0),
    seconds: table.reduce((sum, row) => sum + row.seconds, 0),
    lasts: table.reduce((sum, row) => sum + row.lasts, 0),
    placeSum: table.reduce((sum, row) => sum + row.placeSum, 0),
    pointsCents: table.reduce((sum, row) => sum + row.pointsCents, 0),
    bestCents: Math.max(...table.map((row) => row.bestCents)),
    worstCents: Math.min(...table.map((row) => row.worstCents)),
    settledCents: valued ? table.reduce((sum, row) => sum + row.settledCents, 0) : 0,
    unsettledCents: valued ? table.reduce((sum, row) => sum + row.unsettledCents, 0) : 0,
    valuedWeeks: valued ? 1 : 0,
    hasOverride: table.some((row) => row.hasOverride),
  };
}

function groupContests(rows) {
  const map = new Map();
  for (const row of rows) {
    const list = map.get(row.contestId) ?? [];
    list.push(row);
    map.set(row.contestId, list);
  }
  return [...map.values()];
}

function uniquePlayers(rows) {
  const map = new Map();
  for (const row of rows) if (!map.has(row.playerId)) map.set(row.playerId, { playerId: row.playerId, name: row.playerName });
  return [...map.values()].sort((a, b) => Number(a.playerId) - Number(b.playerId));
}

function shownPlayers(rows) {
  return uniquePlayers(rows);
}

function leagueRows() {
  return state.scored.filter((row) => row.leagueId === state.leagueId);
}

function seasonScope() {
  return leagueRows().filter((row) => state.season === "all" || row.season === state.season);
}

function visibleRows() {
  const rows = seasonScope().filter((row) => (state.from == null || row.week >= state.from) && (state.to == null || row.week <= state.to));
  if (!state.players) return rows;
  return rows.filter((row) => state.players.has(row.playerId));
}

function chipPlayers() {
  return uniquePlayers(seasonScope());
}

function weekNumbers() {
  return [...new Set(seasonScope().map((row) => row.week))].sort((a, b) => a - b);
}

function seasons() {
  return [...new Set(leagueRows().map((row) => row.season))].sort((a, b) => b - a);
}

function latestSeason() {
  const years = seasons();
  return years[0] ?? new Date().getFullYear();
}

function activeLeagues() {
  return state.tables.leagues.filter((league) => league.active === "1");
}

function numberOrNull(value) {
  return value && /^\d+$/.test(value) ? Number(value) : null;
}

function dateLabel(iso) {
  if (!iso) return "";
  const [year, month, day] = iso.split("-");
  return `${Number(month)}/${Number(day)}/${year}`;
}

function shortDate(iso) {
  if (!iso) return "";
  const [, month, day] = iso.split("-");
  return `${Number(month)}/${Number(day)}`;
}

function avg(value) {
  return value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
}
