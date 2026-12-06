import { readFileSync } from "fs";
import { parseCsv } from "../draft-kong/js/csv.js";
import { scheduleCents } from "../draft-kong/js/money.js";
import { moneyOf, scoreAll, standings } from "../draft-kong/js/reports.js";

const tables = {};
for (const name of ["leagues", "players", "seasons", "contests", "results"]) {
  tables[name] = parseCsv(readFileSync(new URL(`../draft-kong/data/${name}.csv`, import.meta.url), "utf8"));
}

const failures = [];
const check = (label, actual, expected) => {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) failures.push(`${label}: expected ${JSON.stringify(expected)} got ${JSON.stringify(actual)}`);
};

check("contests", tables.contests.length, 204);
check("results", tables.results.length, 877);
check("players", tables.players.length, 6);
check("league wager", tables.leagues[0].wager, "5.00");
check("every season wager", tables.seasons.every((season) => season.wager === "5.00"), true);
check("6 player", scheduleCents(6, 500).slice(1), [2500, 0, -500, -500, -500, -1000]);
check("4 player", scheduleCents(4, 500).slice(1), [2000, -500, -500, -1000]);
check("3 player", scheduleCents(3, 500).slice(1), [1500, -500, -1000]);
check("2 player", scheduleCents(2, 500).slice(1), [1000, -1000]);

const scored = scoreAll(tables);
const expected = {
  2016: { Aaron: 35, "Gregg F": 5, Pat: -40 },
  2017: { Pat: 20, Aaron: 15, "Gregg F": -35 },
  2018: { Pat: 10, "Gregg F": 0, Aaron: -10 },
  2019: { Aaron: 15, Pat: 0, "Gregg F": -15 },
  2020: { Aaron: 100, Pat: 20, "Gregg F": -120 },
  2021: { Aaron: 125, Pat: -10, Adam: -15, "Gregg F": -100 },
  2022: { Nate: 55, Aaron: 0, Pat: 0, "Gregg F": -10, Adam: -45 },
  2023: { Nate: 55, "Brian F": 40, "Gregg F": 20, Pat: 0, Aaron: 0, Adam: -115 },
  2024: { Nate: 55, Adam: 20, Pat: 5, "Brian F": 5, Aaron: -15, "Gregg F": -70 },
  2025: { "Brian F": 65, Adam: 50, Pat: 30, Aaron: 30, "Gregg F": -60, Nate: -115 },
  2026: { Aaron: 35, Adam: 30, Nate: 5, "Gregg F": -5, Pat: -10, "Brian F": -55 },
};

for (const [year, want] of Object.entries(expected)) {
  const rows = scored.filter((row) => row.season === Number(year));
  const got = {};
  for (const row of standings(rows)) got[row.name] = (moneyOf(row) ?? 0) / 100;
  const sum = Object.values(got).reduce((total, value) => total + value, 0);
  check(`${year} sum`, sum, 0);
  check(year, got, want);
}

const overrides = tables.results.filter((row) => row.payout_override !== "").length;
check("overrides", overrides, 0);
const unsettled = tables.contests.filter((row) => row.season === "2026" && row.settled !== "1").map((row) => Number(row.week));
check("2026 unsettled weeks", unsettled, [11, 12]);

if (failures.length) {
  console.error(failures.join("\n"));
  process.exit(1);
}
console.log("verify ok");
for (const year of Object.keys(expected)) {
  const rows = standings(scored.filter((row) => row.season === Number(year)));
  console.log(`${year}: ${rows.map((row) => `${row.name} ${(moneyOf(row) ?? 0) / 100}`).join(", ")}`);
}
