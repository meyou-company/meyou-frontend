import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const localesDir = join(dirname(fileURLToPath(import.meta.url)), "../i18n/locales");
const files = ["en", "uk", "ru", "fr", "es", "tr", "cs", "ar"];
const lunaKeys = [
  "menu",
  "credits",
  "permissions",
  "chatLimit",
  "limitDay",
  "limitMonth",
  "writing",
  "textLimit",
  "fabLabel",
  "fabAria",
  "name",
  "subtitle",
  "demoBanner",
  "pickerTitle",
  "pickerStart",
  "moonTitle",
  "robotTitle",
  "changeLook",
  "emptyHello",
  "placeholder",
  "thinking",
  "pauseAnimation",
  "resumeAnimation",
  "error",
  "retry",
  "moreActions",
  "attachPhoto",
  "removePhoto",
  "recordVoice",
  "stopRecording",
  "cancelRecording",
  "recording",
  "transcribing",
  "newChat",
  "history",
  "search",
  "searchPlaceholder",
  "searchEmpty",
  "untitled",
  "clearChat",
  "clearChatTitle",
  "clearChatBody",
  "clearChatConfirm",
  "deleteChat",
  "deleteChatTitle",
  "deleteChatBody",
  "deleteChatConfirm",
  "newChatDraftTitle",
  "newChatDraftBody",
  "newChatConfirm",
  "cancel",
  "historyEmpty",
  "confirming",
  "copy",
  "copyShort",
  "copied",
  "copyFailed",
  "copyCode",
  "tableLabel",
  "photoUnavailable",
  "historyFilter",
  "lastWeek",
  "earlier",
  "you",
  "renameChat",
  "renameChatTitle",
  "renameChatLabel",
  "chatActions",
  "searchAll",
  "searchAllPlaceholder",
  "searchAllHint",
  "clearSearch",
  "showMore",
  "olderPart",
  "toLatest",
  "stopGeneration",
  "stopping",
  "recovering",
  "stopUnconfirmed",
  "stopFailed",
  "stoppedNote",
  "interruptedNote",
];
const errorKeys = [
  "LUNA_STOPPED",
  "LUNA_WITHDRAWN",
  "LUNA_MESSAGE_EMPTY",
  "LUNA_MESSAGE_TOO_LONG",
  "LUNA_APPEARANCE_REQUIRED",
  "LUNA_DAILY_LIMIT",
  "LUNA_MONTHLY_LIMIT",
  "LUNA_BUDGET_EXCEEDED",
  "LUNA_BUSY",
  "LUNA_MEDIA_UNAVAILABLE",
  "LUNA_IMAGE_INVALID",
  "LUNA_IMAGE_TOO_LARGE",
  "LUNA_AUDIO_INVALID",
  "LUNA_AUDIO_TOO_LONG",
  "LUNA_CONVERSATION_NOT_FOUND",
];

describe("luna i18n", () => {
  it("has assistant copy and error codes in all locales", () => {
    for (const name of files) {
      const json = JSON.parse(readFileSync(join(localesDir, `${name}.json`), "utf8"));
      for (const key of lunaKeys) {
        assert.ok(json.luna?.[key], `${name}.luna.${key}`);
      }
      for (const key of ["title", "lead", "chat", "texts", "profile", "audience", "content", "privacy"]) {
        assert.ok(json.luna.welcome[key], `${name}.luna.welcome.${key}`);
      }
      assert.ok(json.luna.prompts.site, `${name}.luna.prompts.site`);
      assert.ok(json.luna.promptMessages.chat, `${name}.luna.promptMessages.chat`);
      for (const key of errorKeys) {
        assert.ok(json.errors[key], `${name}.errors.${key}`);
      }
    }
  });
});
