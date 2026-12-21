const FENCE = /^\s*(`{3,}|~{3,})/;
/** A mark whose content has not arrived yet: `-`, `1.`, `##`, `>`, the first backticks of a code block. */
const BARE_MARK = /^\s*(?:[-*+]+|\d{1,9}[.)]|#{1,6}|>+|[`~]{1,2}|\*\*|__)\s*$/;

/** Closes `**`, `*` and a code span that are still open at the end of the line. */
function closeInline(line) {
  const ticks = line.match(/`/g)?.length ?? 0;
  if (ticks % 2) return line.endsWith("`") ? line.slice(0, -1) : `${line}\``;
  let out = line
    .replace(/!?\[([^\][]+)\]\([^()\s]*$/, "$1") // the address of a link is still arriving
    .replace(/!?\[([^\][]*)$/, "$1");
  const plain = (text) => text.replace(/`[^`]*`/g, "");
  if ((plain(out).match(/\*\*/g)?.length ?? 0) % 2) {
    if (out.endsWith("**")) return out.slice(0, -2);
    return `${out.replace(/([^*])\*$/, "$1")}**`;
  }
  if (/(^|[^*\p{L}\p{N}])\*(?=[^\s*])[^*]*$/u.test(plain(out))) out += "*";
  return out;
}

/**
 * An answer that is still being written, as Markdown that looks finished: marks that were opened do not flash as
 * plain characters. The final text of the answer never goes through this.
 */
export function liveMarkdown(text) {
  const lines = text.split("\n");
  const last = lines.length - 1;
  let fence = null;
  for (const line of lines.slice(0, last)) {
    const mark = line.match(FENCE)?.[1];
    if (!fence) fence = mark ?? null;
    else if (mark && mark[0] === fence[0] && mark.length >= fence.length && !line.trim().slice(mark.length)) fence = null;
  }
  if (fence) {
    if (/^\s*[`~]{1,2}$/.test(lines[last])) lines.pop();
    return lines.join("\n");
  }
  if (FENCE.test(lines[last])) return text;
  const above = lines[last - 1] ?? "";
  const row = lines[last].trimStart().startsWith("|");
  if (row && !above.includes("|")) {
    lines.pop(); // the first line of a table: shown together with the line under it
  } else if (
    above.includes("|") &&
    !lines[last - 2]?.includes("|") &&
    (above.trimStart().startsWith("|") ? /^[\s|:-]*$/ : /^[\s|:]*-[\s|:-]*$/).test(lines[last])
  ) {
    // Not `| --- | --- |` in full yet.
    const cells = (line) => line.trim().replace(/^\||\|$/g, "").split("|").length;
    if (!/-\s*:?\s*\|?\s*$/.test(lines[last]) || cells(lines[last]) < cells(above)) lines.splice(last - 1, 2);
  } else if (BARE_MARK.test(lines[last])) {
    lines.pop();
  } else {
    lines[last] = closeInline(lines[last]);
  }
  return lines.join("\n");
}
