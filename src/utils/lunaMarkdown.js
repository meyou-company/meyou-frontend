const ESCAPE = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (ch) => ESCAPE[ch]);
}

export function normalizeLunaText(raw) {
  if (typeof raw !== "string") return "";
  // Real line breaks present: a literal \n is then content (code, a Windows path), keep it.
  if (raw.includes("\n")) return raw;
  return raw.replace(/\\n/g, "\n").replace(/\\t/g, "\t");
}

function safeHref(href) {
  const url = String(href || "").trim();
  if (/^https?:\/\//i.test(url) || url.startsWith("mailto:")) return url;
  return "";
}

/** Input is already escaped. `_` inside a word (snake_case) is not emphasis. */
function emphasisToHtml(escaped) {
  return escaped
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/(^|[^\p{L}\p{N}_])__([^_]+)__(?![\p{L}\p{N}_])/gu, "$1<strong>$2</strong>")
    .replace(/(^|[^*])\*([^*]+)\*/g, "$1<em>$2</em>")
    .replace(/(^|[^\p{L}\p{N}_])_([^_]+)_(?![\p{L}\p{N}_])/gu, "$1<em>$2</em>");
}

/** Code spans and link addresses are cut out first, so emphasis never rewrites them. */
function inlineToHtml(text) {
  const held = [];
  const hold = (html) => `\u0000${held.push(html) - 1}\u0000`;
  const html = String(text)
    .replaceAll("\u0000", "")
    .replace(/`([^`]+)`/g, (_, code) => hold(`<code>${escapeHtml(code)}</code>`))
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, label, href) => {
      const safe = safeHref(href);
      if (!safe || safe.includes("\u0000")) return label;
      const open = `<a href="${escapeHtml(safe)}" target="_blank" rel="noopener noreferrer">`;
      return `${hold(open)}${label}${hold("</a>")}`;
    });
  return emphasisToHtml(escapeHtml(html)).replace(
    // eslint-disable-next-line no-control-regex -- \u0000 is our own placeholder, stripped from input
    /\u0000(\d+)\u0000/g,
    (_, index) => held[Number(index)],
  );
}

function flushList(list, out) {
  if (!list.length) return;
  const tag = list[0].ordered ? "ol" : "ul";
  const start = list[0].start ?? 1;
  // `start` for semantics, the counter for the numbered badges drawn in CSS.
  const attrs = start > 1 ? ` start="${start}" style="counter-reset:luna-step ${start - 1}"` : "";
  out.push(
    `<${tag}${attrs}>${list.map((item) => `<li>${inlineToHtml(item.text)}</li>`).join("")}</${tag}>`,
  );
  list.length = 0;
}

export function lunaMarkdownToHtml(raw) {
  const source = normalizeLunaText(raw);
  if (!source.trim()) return "";
  const lines = source.split("\n");
  const out = [];
  const list = [];
  let fence = null;
  let fenceLines = [];

  const closeFence = () => {
    if (fence == null) return;
    out.push(`<pre><code>${escapeHtml(fenceLines.join("\n"))}</code></pre>`);
    fence = null;
    fenceLines = [];
  };

  for (const line of lines) {
    const fenceMatch = line.match(/^\s*```(.*)$/);
    if (fenceMatch) {
      if (fence != null) closeFence();
      else {
        flushList(list, out);
        fence = fenceMatch[1] || "";
        fenceLines = [];
      }
      continue;
    }
    if (fence != null) {
      fenceLines.push(line);
      continue;
    }

    const ul = line.match(/^\s*[-*]\s+(.+)$/);
    const ol = line.match(/^\s*(\d{1,9})\.\s+(.+)$/);
    if (ul || ol) {
      const ordered = Boolean(ol);
      if (list.length && list[0].ordered !== ordered) flushList(list, out);
      list.push({
        ordered,
        text: ordered ? ol[2] : ul[1],
        start: ordered ? Number(ol[1]) : undefined,
      });
      continue;
    }
    // A blank line between items does not end the list (models often write "loose" lists).
    if (list.length && !line.trim()) continue;
    flushList(list, out);

    const heading = line.match(/^(#{1,3})\s+(.+)$/);
    if (heading) {
      const level = heading[1].length;
      out.push(`<h${level}>${inlineToHtml(heading[2])}</h${level}>`);
      continue;
    }
    if (!line.trim()) {
      out.push("");
      continue;
    }
    out.push(`<p>${inlineToHtml(line)}</p>`);
  }
  closeFence();
  flushList(list, out);
  return out.join("\n");
}
