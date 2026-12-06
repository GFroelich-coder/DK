export function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = "";
  let quoted = false;
  const source = String(text).replace(/^\uFEFF/, "");
  for (let i = 0; i < source.length; i++) {
    const char = source[i];
    if (quoted) {
      if (char === '"') {
        if (source[i + 1] === '"') {
          field += '"';
          i++;
        } else quoted = false;
      } else field += char;
    } else if (char === '"') quoted = true;
    else if (char === ",") {
      row.push(field);
      field = "";
    } else if (char === "\n") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else if (char !== "\r") field += char;
  }
  if (field.length || row.length) {
    row.push(field);
    rows.push(row);
  }
  const headers = rows.shift() ?? [];
  return rows
    .filter((cells) => cells.some((cell) => cell !== ""))
    .map((cells) => {
      const record = {};
      headers.forEach((header, index) => {
        record[header] = cells[index] ?? "";
      });
      return record;
    });
}

export function stringifyCsv(headers, records) {
  const lines = [headers.join(",")];
  for (const record of records) {
    lines.push(headers.map((header) => escapeCell(record[header] ?? "")).join(","));
  }
  return `${lines.join("\n")}\n`;
}

export async function loadTables(base = "data") {
  const names = ["leagues", "players", "seasons", "contests", "results"];
  const tables = {};
  for (const name of names) {
    const response = await fetch(`${base}/${name}.csv?v=${Date.now()}`, { cache: "no-store" });
    if (!response.ok) throw new Error(`Could not load ${name}.csv`);
    tables[name] = parseCsv(await response.text());
  }
  return tables;
}

function escapeCell(value) {
  const text = String(value);
  if (/[",\n\r]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
  return text;
}
