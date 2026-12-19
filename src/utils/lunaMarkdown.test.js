import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { lunaMarkdownToHtml, normalizeLunaText } from "./lunaMarkdown.js";

describe("luna markdown", () => {
  it("turns escaped newlines into real breaks", () => {
    assert.equal(normalizeLunaText("a\\nb"), "a\nb");
  });

  it("renders bold lists and code without raw HTML", () => {
    const html = lunaMarkdownToHtml("**Hi**\n- one\n- two\n<script>x</script>\n`code`");
    assert.match(html, /<strong>Hi<\/strong>/);
    assert.match(html, /<ul>/);
    assert.match(html, /&lt;script&gt;/);
    assert.doesNotMatch(html, /<script>/);
    assert.match(html, /<code>code<\/code>/);
  });

  it("only allows http(s) links", () => {
    const html = lunaMarkdownToHtml("[x](javascript:alert(1)) [ok](https://lunmeyo.com)");
    assert.doesNotMatch(html, /javascript:/);
    assert.match(html, /href="https:\/\/lunmeyo.com"/);
  });

  it("keeps link addresses intact: underscores, query params, two links in a line", () => {
    const html = lunaMarkdownToHtml(
      "[a](https://example.com/x_y_z?a=1&b=2) and [b](https://example.org/d_e)",
    );
    assert.match(html, /href="https:\/\/example\.com\/x_y_z\?a=1&amp;b=2" target="_blank"/);
    assert.match(html, /href="https:\/\/example\.org\/d_e" target="_blank"/);
    assert.doesNotMatch(html, /<em>/);
  });

  it("does not format inside code or inside snake_case words", () => {
    assert.equal(
      lunaMarkdownToHtml("`a_b_c **x**` my_var_name _em_"),
      "<p><code>a_b_c **x**</code> my_var_name <em>em</em></p>",
    );
  });

  it("numbers loose, nested and interrupted lists continuously", () => {
    assert.equal(lunaMarkdownToHtml("1. a\n\n2. b"), "<ol><li>a</li><li>b</li></ol>");
    assert.equal(
      lunaMarkdownToHtml("1. a\n  - x\n  - y\n2. b"),
      "<ol><li>a<ul><li>x</li><li>y</li></ul></li><li>b</li></ol>",
    );
    assert.match(
      lunaMarkdownToHtml("1. a\n- x\n2. b"),
      /<ol start="2" style="counter-reset:luna-step 1"><li>b/,
    );
  });

  it("keeps code and paragraphs inside their list item", () => {
    const html = lunaMarkdownToHtml("1. run\n\n   ```bash\n   npm i\n     x\n   ```\n2. done\n\nafter");
    assert.match(html, /^<ol><li>run<div class="lunaCode">.*<code>npm i\n {2}x<\/code><\/pre><\/div><\/li><li>done/s);
    assert.match(html, /<\/ol><p>after<\/p>$/);
  });

  it("renders tables with alignment, escaped pipes and missing cells", () => {
    const html = lunaMarkdownToHtml(
      "before\n| A | B |\n|:--|--:|\n| `x|y` | **1** |\n| p \\| q |\nafter",
      { table: 'T"' },
    );
    assert.match(html, /^<p>before<\/p><div class="lunaTable" tabindex="0" role="region" aria-label="T&quot;">/);
    assert.match(html, /<th dir="auto">A<\/th><th dir="auto" class="is-end">B<\/th>/);
    assert.match(html, /<td dir="auto"><code>x\|y<\/code><\/td><td dir="auto" class="is-end"><strong>1<\/strong>/);
    assert.match(html, /<td dir="auto">p \| q<\/td><td dir="auto" class="is-end"><\/td>/);
    assert.match(html, /<\/div><p>after<\/p>$/);
  });

  it("does not take ordinary text with a pipe or dashes for a table", () => {
    assert.doesNotMatch(lunaMarkdownToHtml("a | b\nc | d"), /<table/);
    assert.equal(lunaMarkdownToHtml("text\n---\nmore"), "<p>text</p><hr><p>more</p>");
  });

  it("renders quotes, all heading levels, strikethrough and line breaks", () => {
    assert.equal(
      lunaMarkdownToHtml("> one\n> - two\n\n#### Four ##\na\nb ~~c~~"),
      "<blockquote><p>one</p><ul><li>two</li></ul></blockquote><h4>Four</h4><p>a<br>b <del>c</del></p>",
    );
  });

  it("links bare addresses without the punctuation around them", () => {
    const html = lunaMarkdownToHtml("See https://e.com/a_b_c?x=1&y=2. (https://e.org/w_(z)) `https://code.dev`");
    assert.match(html, />https:\/\/e\.com\/a_b_c\?x=1&amp;y=2<\/a>\./);
    assert.match(html, /<code>https:\/\/code\.dev<\/code>/);
    assert.equal(html.match(/<a /g).length, 2);
    assert.doesNotMatch(html, /<em>/);
  });

  it("refuses disguised and dangerous addresses everywhere", () => {
    const html = lunaMarkdownToHtml(
      [
        "[bank](https://lunmeyo.com@evil.example/x) https://a:b@evil.example",
        "[a](data:text/html,x) [b](JaVaScRiPt:alert(1)) [c](//evil.example) [d](vbscript:x)",
        "| [t](javascript:alert(1)) | <img src=x onerror=alert(1)> |",
        "|---|---|",
        "> <svg onload=alert(1)>",
        '```js" onclick="x',
        "</code></pre><script>alert(1)</script>",
      ].join("\n"),
      { copyCode: "<b>Copy</b>" },
    );
    assert.doesNotMatch(html, /<a |<img|<svg|<script|<b>/);
    assert.doesNotMatch(html, /<[^>]*\son\w+=/);
  });

  it("offers copying only for code blocks and only when a label is given", () => {
    assert.match(
      lunaMarkdownToHtml("```py\nprint(1)", { copyCode: "Copy" }),
      /<span dir="ltr">py<\/span><button type="button" data-luna-copy-code>Copy<\/button>.*<code>print\(1\)<\/code>/s,
    );
    assert.doesNotMatch(lunaMarkdownToHtml("```\nx\n```"), /<button/);
  });

  it("shows arithmetic and escaped marks as written", () => {
    assert.equal(lunaMarkdownToHtml("5 * 3 * 2 \\*no\\* **a *b* c**"), "<p>5 * 3 * 2 *no* <strong>a <em>b</em> c</strong></p>");
  });

  it("stays fast and flat on hostile nesting", () => {
    const started = Date.now();
    lunaMarkdownToHtml(">".repeat(5000));
    lunaMarkdownToHtml("[".repeat(5000));
    lunaMarkdownToHtml("*a".repeat(3000));
    lunaMarkdownToHtml("`".repeat(3000) + "a");
    lunaMarkdownToHtml(`- ${"- ".repeat(3000)}x`);
    lunaMarkdownToHtml("|".repeat(5000) + "\n" + "|-".repeat(2500));
    assert.ok(Date.now() - started < 1500);
  });

  it("escapes markup in labels, addresses and code", () => {
    const html = lunaMarkdownToHtml(
      '[<img src=x>](https://e.com/"onmouseover="x) `<b>` \u00000\u0000',
    );
    assert.doesNotMatch(html, /<img|<b>|"onmouseover/);
    assert.doesNotMatch(html, /undefined/);
  });

  it("keeps a literal \\n when the text already has line breaks", () => {
    assert.equal(normalizeLunaText("a\nprint('x\\ny')"), "a\nprint('x\\ny')");
  });
});
