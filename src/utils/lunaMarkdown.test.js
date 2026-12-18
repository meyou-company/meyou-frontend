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

  it("numbers loose lists and lists split by nested bullets continuously", () => {
    assert.match(lunaMarkdownToHtml("1. a\n\n2. b"), /^<ol><li>a<\/li><li>b<\/li><\/ol>$/);
    assert.match(
      lunaMarkdownToHtml("1. a\n  - x\n2. b"),
      /<ol start="2" style="counter-reset:luna-step 1"><li>b/,
    );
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
