/** Payouts from the season wager and how many players entered. */

export function toCents(value) {
  const text = String(value ?? "").trim().replace(/[$,]/g, "");
  if (!text) return null;
  if (!/^-?\d+(\.\d+)?$/.test(text)) return null;
  const negative = text.startsWith("-");
  const [whole, frac = ""] = text.replace("-", "").split(".");
  const cents = Number(whole) * 100 + Number((frac + "00").slice(0, 2));
  return negative ? -cents : cents;
}

export function scheduleCents(playerCount, wagerCents) {
  const amounts = new Array(playerCount + 1).fill(0);
  if (playerCount <= 1 || wagerCents == null || wagerCents < 0) return amounts;
  if (playerCount === 2) {
    amounts[2] = -2 * wagerCents;
    amounts[1] = 2 * wagerCents;
    return amounts;
  }
  amounts[2] = playerCount >= 5 ? 0 : -wagerCents;
  for (let place = 3; place <= playerCount - 1; place++) amounts[place] = -wagerCents;
  amounts[playerCount] = -2 * wagerCents;
  let paid = 0;
  for (let place = 2; place <= playerCount; place++) paid += amounts[place];
  amounts[1] = -paid;
  return amounts;
}

export function splitCents(total, count) {
  if (count <= 0) return [];
  const base = Math.trunc(total / count);
  const remainder = total - base * count;
  const shares = new Array(count).fill(base);
  const step = remainder > 0 ? 1 : -1;
  for (let i = 0; i < Math.abs(remainder); i++) shares[i] += step;
  return shares;
}

export function assignPayouts(entries, wagerCents) {
  const count = entries.length;
  const everyOverride = entries.every((entry) => entry.overrideCents != null);
  if (wagerCents == null && !everyOverride) {
    return entries.map((entry) => ({
      id: entry.id,
      payoutCents: null,
      overridden: entry.overrideCents != null,
      anomaly: false,
    }));
  }
  const schedule = scheduleCents(count, wagerCents ?? 0);
  const groups = new Map();
  for (const entry of entries) {
    const group = groups.get(entry.place) ?? [];
    group.push(entry);
    groups.set(entry.place, group);
  }
  const places = new Set(groups.keys());
  const out = new Map();
  let anomaly = false;
  for (const [place, group] of groups) {
    const ordered = [...group].sort((a, b) => String(a.id).localeCompare(String(b.id)));
    let clean = wagerCents != null;
    const slots = [];
    for (let i = 0; i < ordered.length; i++) {
      const slot = place + i;
      if (slot < 1 || slot > count || (i > 0 && places.has(slot))) {
        clean = false;
        break;
      }
      slots.push(slot);
    }
    if (!clean) anomaly = true;
    if (clean && wagerCents != null) {
      const total = slots.reduce((sum, slot) => sum + schedule[slot], 0);
      const shares = splitCents(total, ordered.length);
      ordered.forEach((entry, index) => {
        const overridden = entry.overrideCents != null;
        out.set(entry.id, {
          id: entry.id,
          payoutCents: overridden ? entry.overrideCents : shares[index],
          overridden,
          anomaly: false,
        });
      });
    } else {
      for (const entry of ordered) {
        const slot = Math.min(Math.max(place, 1), Math.max(count, 1));
        const overridden = entry.overrideCents != null;
        out.set(entry.id, {
          id: entry.id,
          payoutCents: overridden ? entry.overrideCents : wagerCents == null ? null : schedule[slot] ?? 0,
          overridden,
          anomaly: !clean,
        });
      }
    }
  }
  const results = entries.map((entry) => out.get(entry.id));
  const complete = results.every((result) => result.payoutCents != null);
  if (complete) {
    const sum = results.reduce((total, result) => total + result.payoutCents, 0);
    if (sum !== 0 && !results.some((result) => result.overridden)) anomaly = true;
  }
  if (anomaly) for (const result of results) result.anomaly = true;
  return results;
}

export function autoPlaces(entries) {
  const sorted = [...entries].sort(
    (a, b) => b.pointsCents - a.pointsCents || String(a.id).localeCompare(String(b.id)),
  );
  const places = new Map();
  let index = 0;
  while (index < sorted.length) {
    let end = index;
    while (end < sorted.length && sorted[end].pointsCents === sorted[index].pointsCents) end++;
    const place = index + 1;
    for (let cursor = index; cursor < end; cursor++) places.set(sorted[cursor].id, place);
    index = end;
  }
  return places;
}

export function formatMoney(cents) {
  if (cents == null) return "—";
  const negative = cents < 0;
  const abs = Math.abs(cents);
  const whole = Math.trunc(abs / 100);
  const frac = abs % 100;
  const text = frac === 0 ? `$${whole.toLocaleString("en-US")}` : `$${whole.toLocaleString("en-US")}.${String(frac).padStart(2, "0")}`;
  return negative ? `(${text})` : text;
}

export function formatPoints(cents) {
  const negative = cents < 0;
  const abs = Math.abs(cents);
  return `${negative ? "-" : ""}${Math.trunc(abs / 100).toLocaleString("en-US")}.${String(abs % 100).padStart(2, "0")}`;
}

export function centsToInput(cents) {
  const negative = cents < 0;
  const abs = Math.abs(cents);
  return `${negative ? "-" : ""}${Math.trunc(abs / 100)}.${String(abs % 100).padStart(2, "0")}`;
}

export function describeSchedule(count, wagerCents) {
  const schedule = scheduleCents(count, wagerCents);
  return Array.from({ length: count }, (_, index) => {
    const place = index + 1;
    const label = place === count && count > 2 ? "Last" : place === 1 ? "1st" : place === 2 ? "2nd" : place === 3 ? "3rd" : `${place}th`;
    return `${label} ${formatMoney(schedule[place])}`;
  }).join(", ");
}
