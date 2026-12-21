import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { describe, it } from "node:test";
import {
  lunaAvatarSrc,
  lunaBlinkSrc,
  lunaFabAvatarSrc,
  lunaGreetingSrc,
  lunaRunnerSpriteSrc,
  lunaStickerSrc,
  lunaThinkSrc,
  normalizeLunaAppearance,
} from "./lunaAssets.js";

describe("luna assets", () => {
  it("maps looks to avatar files", () => {
    assert.equal(lunaAvatarSrc("MOON"), "/luna/moon/avatar.png");
    assert.equal(lunaAvatarSrc("ROBOT"), "/luna/robot/avatar.webp");
    assert.equal(lunaFabAvatarSrc("MOON"), "/luna/moon/avatar-widget.webp");
    assert.equal(lunaFabAvatarSrc("ROBOT"), "/luna/robot/avatar-widget.webp");
    assert.equal(normalizeLunaAppearance("FOX"), null);
  });

  it("points only to pictures that exist; only the Robot blinks", () => {
    assert.equal(lunaBlinkSrc("MOON"), null);
    for (const look of ["MOON", "ROBOT"]) {
      const files = [lunaAvatarSrc, lunaFabAvatarSrc, lunaRunnerSpriteSrc, lunaBlinkSrc].map((src) => src(look));
      for (const file of [...files, lunaStickerSrc(look, "hello"), lunaStickerSrc(look, "joy")].filter(Boolean)) {
        assert.ok(existsSync(new URL(`../../public${file}`, import.meta.url)), file);
      }
    }
  });

  it("never uses arbitrary image URLs from the model", () => {
    assert.equal(lunaStickerSrc("MOON", "https://evil.example/x.gif"), null);
    assert.equal(lunaStickerSrc("MOON", "hello"), "/luna/moon/hello.png");
    assert.equal(lunaStickerSrc("ROBOT", "hello"), "/luna/robot/avatar.webp");
    assert.equal(lunaStickerSrc("MOON", "laugh"), null);
    assert.equal(lunaStickerSrc("ROBOT", "laugh"), null);
  });

  it("does not fall back to the other character when a sticker is unknown", () => {
    assert.equal(lunaStickerSrc("MOON", "unknown-dance"), null);
    assert.equal(lunaStickerSrc(null, "laugh"), null);
  });

  it("does not invent greeting or thinking GIFs that are not in the repo", () => {
    assert.equal(lunaGreetingSrc("MOON"), null);
    assert.equal(lunaThinkSrc("ROBOT"), null);
  });
});
