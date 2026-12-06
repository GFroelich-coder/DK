import { assignPayouts, toCents } from "./money.js";

export function wagerFor(tables, leagueId, season) {
  const seasonRow = tables.seasons.find((row) => row.league_id === String(leagueId) && row.season === String(season));
  if (seasonRow && seasonRow.wager !== "") return toCents(seasonRow.wager);
  const league = tables.leagues.find((row) => row.league_id === String(leagueId));
  if (league && league.wager !== "") return toCents(league.wager);
  return null;
}

export function scoreAll(tables) {
  const players = new Map(tables.players.map((player) => [player.player_id, player]));
  const byContest = new Map();
  for (const result of tables.results) {
    const list = byContest.get(result.contest_id) ?? [];
    list.push(result);
    byContest.set(result.contest_id, list);
  }
  const scored = [];
  for (const contest of tables.contests) {
    const list = byContest.get(contest.contest_id) ?? [];
    if (!list.length) continue;
    const wager = wagerFor(tables, contest.league_id, contest.season);
    const payouts = assignPayouts(
      list.map((result) => ({
        id: result.player_id,
        place: Number(result.place),
        overrideCents: result.payout_override === "" ? null : toCents(result.payout_override),
      })),
      wager,
    );
    const byId = new Map(payouts.map((payout) => [payout.id, payout]));
    const maxPlace = Math.max(...list.map((result) => Number(result.place)));
    const complete = payouts.every((payout) => payout.payoutCents != null);
    for (const result of list) {
      const place = Number(result.place);
      const payout = byId.get(result.player_id);
      const player = players.get(result.player_id);
      scored.push({
        contestId: contest.contest_id,
        leagueId: contest.league_id,
        season: Number(contest.season),
        week: Number(contest.week),
        date: contest.date,
        notes: contest.notes,
        settled: contest.settled === "1",
        playerId: result.player_id,
        playerName: player ? player.name : result.player_id,
        pointsCents: toCents(result.points),
        place,
        dnf: result.dnf === "1",
        payoutCents: payout.payoutCents,
        overridden: payout.overridden,
        fieldSize: list.length,
        isWin: place === 1,
        isSecond: place === 2 && place !== maxPlace,
        isLast: place === maxPlace && maxPlace > 1,
        valued: complete,
      });
    }
  }
  return scored;
}

export function standings(rows) {
  const map = new Map();
  for (const row of rows) {
    let standing = map.get(row.playerId);
    if (!standing) {
      standing = {
        playerId: row.playerId,
        name: row.playerName,
        weeks: 0,
        wins: 0,
        seconds: 0,
        lasts: 0,
        placeSum: 0,
        pointsCents: 0,
        bestCents: row.pointsCents,
        worstCents: row.pointsCents,
        settledCents: 0,
        unsettledCents: 0,
        valuedWeeks: 0,
        unvaluedWeeks: 0,
        hasOverride: false,
      };
      map.set(row.playerId, standing);
    }
    standing.weeks += 1;
    if (row.isWin) standing.wins += 1;
    if (row.isSecond) standing.seconds += 1;
    if (row.isLast) standing.lasts += 1;
    standing.placeSum += row.place;
    standing.pointsCents += row.pointsCents;
    standing.bestCents = Math.max(standing.bestCents, row.pointsCents);
    standing.worstCents = Math.min(standing.worstCents, row.pointsCents);
    if (row.valued && row.payoutCents != null) {
      standing.valuedWeeks += 1;
      if (row.settled) standing.settledCents += row.payoutCents;
      else standing.unsettledCents += row.payoutCents;
    } else standing.unvaluedWeeks += 1;
    if (row.overridden) standing.hasOverride = true;
  }
  return [...map.values()].sort((a, b) => {
    const aMoney = a.valuedWeeks ? a.settledCents + a.unsettledCents : Number.NEGATIVE_INFINITY;
    const bMoney = b.valuedWeeks ? b.settledCents + b.unsettledCents : Number.NEGATIVE_INFINITY;
    if (bMoney !== aMoney) return bMoney - aMoney;
    if (b.wins !== a.wins) return b.wins - a.wins;
    return b.pointsCents / b.weeks - a.pointsCents / a.weeks;
  });
}

export function moneyOf(row) {
  if (!row || row.valuedWeeks === 0) return null;
  return row.settledCents + row.unsettledCents;
}

export function suggestSettle(balances) {
  const creditors = balances.filter((row) => row.cents > 0).map((row) => ({ ...row })).sort((a, b) => b.cents - a.cents);
  const debtors = balances.filter((row) => row.cents < 0).map((row) => ({ name: row.name, cents: -row.cents })).sort((a, b) => b.cents - a.cents);
  const payments = [];
  let i = 0;
  let j = 0;
  while (i < creditors.length && j < debtors.length) {
    const cents = Math.min(creditors[i].cents, debtors[j].cents);
    if (cents > 0) payments.push({ from: debtors[j].name, to: creditors[i].name, cents });
    creditors[i].cents -= cents;
    debtors[j].cents -= cents;
    if (creditors[i].cents === 0) i++;
    if (debtors[j].cents === 0) j++;
  }
  return payments;
}
