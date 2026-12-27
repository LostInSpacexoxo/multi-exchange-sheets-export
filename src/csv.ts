export type Cell = string | { readonly decimal: string };

// Keep SDK decimal strings intact, including digits beyond JS number precision.
export function decimal(value: unknown): Cell {
  if (
    (typeof value !== "string" && typeof value !== "number") ||
    !/^-?\d+(?:\.\d+)?(?:e[+-]?\d+)?$/i.test(String(value)) ||
    !Number.isFinite(Number(value))
  ) {
    throw new Error("Expected a finite decimal");
  }
  return { decimal: String(value) };
}

function escapeCell(cell: Cell): string {
  if (typeof cell !== "string") return cell.decimal;
  const text = /^[\s\p{Cc}\p{Cf}]*[=+@-]/u.test(cell) ? `'${cell}` : cell;
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

export function csv(rows: Cell[][]): string {
  return `${rows.map((row) => row.map(escapeCell).join(",")).join("\r\n")}\r\n`;
}
