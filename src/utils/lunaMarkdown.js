const ESCAPE = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};
/** Quotes and lists inside each other: deeper levels stay plain text. */
const MAX_DEPTH = 6;

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (ch) => ESCAPE[ch]);
}

export function normalizeLunaText(raw) {
  if (typeof raw !== "string") return "";
  // Real line breaks present: a literal \n is then content (code, a Windows path), keep it.
  if (raw.includes("\n")) return raw;
  return raw.replace(/\\n/g, "\n").replace(/\\t/g, "\t");
}

/** Only web and mail addresses; `https://known.site@evil.site` style logins are refused. */
function safeHref(href) {
  const url = String(href || "").trim();
  if (!/^(https?:\/\/|mailto:)/i.test(url)) return "";
  try {
    const parsed = new URL(url);
    return parsed.username || parsed.password ? "" : url;
  } catch {
    return "";
  }
}

const linkTag = (href) =>
  `<a href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer" title="${escapeHtml(href)}">`;

/** Input is already escaped. `_` inside a word (snake_case) is not emphasis. */
function emphasisToHtml(escaped) {
  return escaped
    .replace(/\*\*(?=\S)(.+?)\*\*(?!\*)/g, "<strong>$1</strong>")
    .replace(/(^|[^\p{L}\p{N}_])__([^_]+)__(?![\p{L}\p{N}_])/gu, "$1<strong>$2</strong>")
    .replace(/(^|[^*])\*(?=[^\s*])([^*]+)\*/g, "$1<em>$2</em>")
    .replace(/(^|[^\p{L}\p{N}_])_([^_]+)_(?![\p{L}\p{N}_])/gu, "$1<em>$2</em>")
    .replace(/~~(?=\S)(.+?)~~/g, "<del>$1</del>");
}

/** Punctuation after a bare address belongs to the sentence; `)` only when it has no `(` in the address. */
function splitBareUrl(match) {
  let url = match;
  while (/[.,;:!?*_~'"\]]$/.test(url) || (url.endsWith(")") && !url.includes("("))) url = url.slice(0, -1);
  return [url, match.slice(url.length)];
}

/** Code spans and link addresses are cut out first, so emphasis never rewrites them. */
function inlineToHtml(text) {
  const held = [];
  const hold = (html) => `\u0000${held.push(html) - 1}\u0000`;
  const html = String(text)
    .replaceAll("\u0000", "")
    .replace(/(`+)(?!`)(.+?)\1(?!`)/g, (_, _ticks, code) => hold(`<code>${escapeHtml(code)}</code>`))
    .replace(/\\([\\`*_{}[\]()#+\-.!|~>])/g, (_, ch) => hold(escapeHtml(ch)))
    .replace(
      /!?\[([^\][]+)\]\(((?:[^()\s]|\([^()\s]*\))+)(?:\s+"[^"]*")?\)/g,
      (_, label, href) => {
        const safe = safeHref(href);
        if (!safe || safe.includes("\u0000")) return label;
        return `${hold(linkTag(safe))}${label.replace(/https?:\/\/\S+/gi, (url) => hold(escapeHtml(url)))}${hold("</a>")}`;
      },
    )
    // eslint-disable-next-line no-control-regex -- \u0000 is our own placeholder, stripped from input
    .replace(/https?:\/\/[^\s<>"`\u0000]+/gi, (match) => {
      const [url, rest] = splitBareUrl(match);
      const safe = safeHref(url);
      return safe ? `${hold(`${linkTag(safe)}${escapeHtml(safe)}</a>`)}${rest}` : match;
    });
  return emphasisToHtml(escapeHtml(html)).replace(
    // eslint-disable-next-line no-control-regex -- see above
    /\u0000(\d+)\u0000/g,
    (_, index) => held[Number(index)],
  );
}

const FENCE = /^\s*(`{3,}|~{3,})\s*([\w+#.-]*)[^`]*$/;
const ITEM = /^(\s*)(?:[-*+]|(\d{1,9})[.)])\s+(.+)$/;
const HEADING = /^\s{0,3}(#{1,6})\s+(.+?)\s*#*\s*$/;
const RULE = /^\s{0,3}([-*_])(?:\s*\1){2,}\s*$/;
const QUOTE = /^\s{0,3}>\s?(.*)$/;

const indentOf = (line) => line.match(/^\s*/)[0].replace(/\t/g, "    ").length;
const dedent = (line, size) => {
  let cut = 0;
  for (let width = 0; cut < line.length && width < size && /\s/.test(line[cut]); cut += 1) {
    width += line[cut] === "\t" ? 4 : 1;
  }
  return line.slice(cut);
};

/** Cells of a table row; `\|` and a `|` inside a code span do not split. */
function splitRow(line) {
  const cells = [""];
  let code = false;
  const row = line.trim().replace(/^\|/, "");
  for (let i = 0; i < row.length; i += 1) {
    const ch = row[i];
    if (ch === "\\" && row[i + 1] === "|") {
      cells[cells.length - 1] += "|";
      i += 1;
    } else if (ch === "|" && !code) {
      cells.push("");
    } else {
      if (ch === "`") code = !code;
      cells[cells.length - 1] += ch;
    }
  }
  if (cells.length > 1 && !cells.at(-1).trim()) cells.pop();
  return cells.map((cell) => cell.trim());
}

/** Alignments when `lines[at]` is a table header followed by its `|---|---|` line. */
function tableColumns(lines, at) {
  const next = lines[at + 1];
  if (!lines[at].includes("|") || !next?.includes("-") || !/^[\s|:-]+$/.test(next)) return null;
  const marks = splitRow(next);
  if (!marks.every((mark) => /^:?-+:?$/.test(mark)) || marks.length !== splitRow(lines[at]).length) return null;
  return marks.map((mark) => {
    if (!mark.endsWith(":")) return "";
    return mark.startsWith(":") ? "is-center" : "is-end";
  });
}

function tableToHtml(header, rows, columns, labels) {
  const row = (cells, tag) =>
    `<tr>${columns
      .map((align, i) => `<${tag} dir="auto"${align ? ` class="${align}"` : ""}>${inlineToHtml(cells[i] ?? "")}</${tag}>`)
      .join("")}</tr>`;
  // Focusable, so that a wide table can be scrolled from the keyboard.
  const name = labels.table ? ` role="region" aria-label="${escapeHtml(labels.table)}"` : "";
  return (
    `<div class="lunaTable" tabindex="0"${name}><table><thead>${row(header, "th")}</thead>` +
    `<tbody>${rows.map((cells) => row(cells, "td")).join("")}</tbody></table></div>`
  );
}

function codeToHtml(lines, language, labels) {
  const button = labels.copyCode
    ? `<button type="button" data-luna-copy-code>${escapeHtml(labels.copyCode)}</button>`
    : "";
  return (
    `<div class="lunaCode"><div class="lunaCode__head"><span dir="ltr">${escapeHtml(language)}</span>${button}</div>` +
    `<pre dir="ltr" tabindex="0"><code>${escapeHtml(lines.join("\n"))}</code></pre></div>`
  );
}

/** Reads the list that starts at `lines[at]`; returns its HTML and the line after it. */
function listToHtml(lines, at, depth, labels) {
  const first = lines[at].match(ITEM);
  const base = indentOf(lines[at]);
  const ordered = first[2] !== undefined;
  const items = [];
  let i = at;
  while (i < lines.length) {
    const line = lines[i];
    const item = line.match(ITEM);
    if (item && indentOf(line) <= base + 1 && !RULE.test(line)) {
      if ((item[2] !== undefined) !== ordered || indentOf(line) < base) break;
      items.push([item[3]]);
      i += 1;
      continue;
    }
    if (!line.trim()) {
      // A blank line between items does not end the list (models often write "loose" lists).
      let next = i + 1;
      while (next < lines.length && !lines[next].trim()) next += 1;
      const follows = lines[next];
      if (follows === undefined || (indentOf(follows) <= base + 1 && !ITEM.test(follows))) break;
      items.at(-1).push("");
      i = next;
      continue;
    }
    if (indentOf(line) <= base + 1) break;
    items.at(-1).push(line);
    i += 1;
  }
  const start = ordered ? Number(first[2]) : 1;
  // `start` for semantics, the counter for the numbered badges drawn in CSS.
  const attrs = ordered && start > 1 ? ` start="${start}" style="counter-reset:luna-step ${start - 1}"` : "";
  const html = items.map(([text, ...rest]) => {
    const inner = rest.filter((line) => line.trim());
    if (!inner.length) return `<li>${inlineToHtml(text)}</li>`;
    const size = Math.min(...inner.map(indentOf));
    return `<li>${inlineToHtml(text)}${blocksToHtml(rest.map((line) => dedent(line, size)), depth + 1, labels)}</li>`;
  });
  const tag = ordered ? "ol" : "ul";
  return [`<${tag}${attrs}>${html.join("")}</${tag}>`, i];
}

function blocksToHtml(lines, depth, labels) {
  const out = [];
  let paragraph = [];
  const flush = () => {
    if (paragraph.length) out.push(`<p>${paragraph.map(inlineToHtml).join("<br>")}</p>`);
    paragraph = [];
  };
  const nested = depth < MAX_DEPTH;
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    const fence = line.match(FENCE);
    if (fence) {
      flush();
      const close = new RegExp(`^\\s*\\${fence[1][0]}{${fence[1].length},}\\s*$`);
      const indent = indentOf(line);
      const code = [];
      i += 1;
      while (i < lines.length && !close.test(lines[i])) code.push(dedent(lines[i++], indent));
      i += 1;
      out.push(codeToHtml(code, fence[2], labels));
      continue;
    }
    if (!line.trim()) {
      flush();
      i += 1;
      continue;
    }
    const heading = line.match(HEADING);
    if (heading) {
      flush();
      const level = heading[1].length;
      out.push(`<h${level}>${inlineToHtml(heading[2])}</h${level}>`);
      i += 1;
      continue;
    }
    if (RULE.test(line)) {
      flush();
      out.push("<hr>");
      i += 1;
      continue;
    }
    const columns = tableColumns(lines, i);
    if (columns) {
      flush();
      const header = splitRow(line);
      const rows = [];
      i += 2;
      while (i < lines.length && lines[i].includes("|")) rows.push(splitRow(lines[i++]));
      out.push(tableToHtml(header, rows, columns, labels));
      continue;
    }
    if (nested && QUOTE.test(line)) {
      flush();
      const quote = [];
      while (i < lines.length && QUOTE.test(lines[i])) quote.push(lines[i++].match(QUOTE)[1]);
      out.push(`<blockquote>${blocksToHtml(quote, depth + 1, labels)}</blockquote>`);
      continue;
    }
    if (nested && ITEM.test(line)) {
      flush();
      const [html, next] = listToHtml(lines, i, depth, labels);
      out.push(html);
      i = next;
      continue;
    }
    paragraph.push(line.trim());
    i += 1;
  }
  flush();
  return out.join("");
}

/**
 * Safe HTML for an answer: everything from the model is escaped, only the tags written here exist.
 * @param {{copyCode?: string, table?: string}} labels localized; without `copyCode` there is no copy button
 */
export function lunaMarkdownToHtml(raw, labels = {}) {
  const source = normalizeLunaText(raw);
  return source.trim() ? blocksToHtml(source.split(/\r?\n/), 0, labels) : "";
}
