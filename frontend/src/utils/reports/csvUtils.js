/** Encode a cell for CSV consumers while preventing formula interpretation. */
export function escapeCsvCell(value) {
  let text = String(value ?? "");
  if (/^[\t\r\n ]*[=+\-@]/.test(text) || /^[\t\r\n]/.test(text)) {
    text = `'${text}`;
  }
  return `"${text.replace(/"/g, "\"\"")}"`;
}
