import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

// Codes of the backend (docs/LUNA_PERSONAL_ASSISTANT.md) that the screens translate with a key made at run time.
const CODES = {
  scopes: ["PROFILE", "POSTS", "STORIES", "VIDEOS", "AUDIENCE", "RESTRICTED_CONTENT"],
  "consent.data": ["PROFILE", "POSTS", "STORIES", "VIDEOS", "AUDIENCE", "RESTRICTED_CONTENT"],
  "intro.points": ["PROFILE", "POSTS", "STORIES", "VIDEOS", "AUDIENCE", "ADVICE", "PLAN", "DRAFT"],
  never: [
    "MESSENGER", "GROUP_CHATS", "MESSAGE_ATTACHMENTS", "VOICE_MESSAGES", "CALLS", "WALLET", "PAYMENTS", "BANK_DETAILS",
    "BALANCE_AND_INCOME", "PASSWORDS", "SESSIONS_AND_TOKENS", "API_KEYS", "CONTACT_DETAILS", "OTHER_USERS_PRIVATE_DATA",
    "ONLY_ME_CONTENT",
  ],
  metrics: [
    "filled", "missing", "total", "published", "publishedPerWeek", "previousPublished", "textsRead", "interactions",
    "activity", "averagePerItem", "changePercent", "bestFormat", "likes", "comments", "saves", "reposts", "views",
    "reactions", "followers", "following", "newFollowers", "followerChange",
  ],
  fields: ["avatar", "cover", "bio", "about", "profession", "interests", "hobbies", "languages"],
  formats: ["IMAGE", "VIDEO", "MIXED", "TEXT"],
  notMeasured: ["POST_VIEWS", "PROFILE_VIEWS", "UNFOLLOWS", "STORY_REPLIES"],
  limitations: [
    "CATEGORY_NOT_ALLOWED", "NO_DATA", "TOO_LITTLE_DATA", "FOLLOWER_HISTORY_TOO_SHORT", "RESTRICTED_CONTENT_NOT_INCLUDED",
    "HIDDEN_PROFILE_FIELDS_SKIPPED", "ONLY_SOME_TEXTS_READ", "PHOTOS_AND_VIDEO_FILES_NOT_ANALYSED", "NOT_MEASURED",
  ],
  failures: ["AI_UNAVAILABLE", "AI_TIMEOUT", "AI_INVALID_RESPONSE", "CONSENT_CHANGED", "INTERRUPTED"],
  priorities: ["HIGH", "MEDIUM", "LOW"],
  statuses: ["PENDING", "READY", "FAILED"],
  nav: ["home", "stats", "reports", "plan", "ideas", "drafts", "credits", "permissions"],
  "credits.operations": ["REPORT", "STRATEGY", "PLAN", "IDEAS", "DRAFT", "VIDEO_SCRIPT"],
  "credits.failedIn": ["day", "month"],
  "credits.entries": ["SPEND", "REFUND", "MONTHLY_GRANT", "MONTHLY_EXPIRY", "PURCHASE"],
  "credits.historyTypes": ["USAGE", "ACCRUALS"],
  "credits.historyEmpty": ["USAGE", "ACCRUALS"],
  "reports.quota": ["day", "month"],
  withdraw: ["scopeTitle", "scopeDeleted", "restrictedTitle", "restrictedDeleted", "allTitle", "allDeleted"],
  errors: [
    "RATE_LIMITED", "LUNA_BUSY", "LIMIT_DAY", "LIMIT_MONTH", "LIMIT_FAILED_ATTEMPTS", "LIMIT_FAILED_ATTEMPTS_MONTH",
    "LUNA_REPORTS_UNAVAILABLE", "LUNA_FREE_BUDGET_REACHED",
    "LUNA_REPORTS_BUDGET_REACHED", "LUNA_REPORT_DATA_INSUFFICIENT", "LUNA_REPORT_NOT_FOUND", "LUNA_CLIENT_NONCE_CONFLICT",
    "LUNA_ASSISTANT_DISABLED", "LUNA_ASSISTANT_CONSENT_REQUIRED", "LUNA_ASSISTANT_CONSENT_OUTDATED",
    "CONSENT_CHANGED_ELSEWHERE",
  ],
  "creations.draft": ["conflict", "useSaved", "toEditor"],
  credits: ["plans", "perMonth", "currentPlan", "upTo", "budget", "budgetHint"],
  "creations.goals": [
    "PROFILE_GROWTH", "AUDIENCE_ACTIVITY", "PROFESSIONAL_PROFILE", "BUSINESS", "INTERESTING_CONTENT", "PERSONAL_BRAND",
    "CUSTOM",
  ],
  "creations.formats": ["POST", "PHOTO", "STORY", "VIDEO", "LIVE"],
  "creations.styles": [
    "FRIENDLY", "PROFESSIONAL", "EMOTIONAL", "INFORMATIVE", "CREATIVE", "HUMOROUS", "PROMOTIONAL", "CUSTOM",
  ],
  "creations.types": [
    "POST_TEXT", "TITLES", "PHOTO_CAPTION", "VIDEO_DESCRIPTION", "STORY_TEXT", "VIDEO_SCRIPT", "LIVE_IDEAS", "HASHTAGS",
    "CALLS_TO_ACTION",
  ],
  "creations.purposes": ["ENGAGE", "INFORM", "INSPIRE", "ENTERTAIN", "CONNECT", "PROMOTE"],
  "creations.personal": ["NONE", "LITTLE"],
  "creations.titles": ["STRATEGY", "PLAN", "IDEAS", "DRAFT"],
  "creations.new": ["STRATEGY", "PLAN", "IDEAS", "DRAFT"],
  "creations.saved": ["STRATEGY", "PLAN", "IDEAS", "DRAFT"],
  "creations.deleteOne": ["STRATEGY", "PLAN", "IDEAS", "DRAFT"],
  "creations.deleteAll": ["PLAN", "IDEAS", "DRAFT"],
  "creations.empty": ["PLAN", "IDEAS", "DRAFT"],
  "creations.failures": ["AI_UNAVAILABLE", "AI_TIMEOUT", "AI_INVALID_RESPONSE", "CONSENT_CHANGED", "INTERRUPTED"],
  "creations.item": [
    "date", "topic", "idea", "title", "description", "purpose", "designTip", "callToAction", "hashtags",
  ],
  "creations.errors": [
    "plans_day", "plans_month", "texts_day", "texts_month", "LUNA_CREATIONS_UNAVAILABLE", "LUNA_CREATION_IN_PROGRESS",
    "LUNA_CREATION_NOT_FOUND", "LUNA_CREATION_CHANGED", "LUNA_PLAN_TOO_LARGE", "LUNA_REPORTS_BUDGET_REACHED", "LUNA_BUSY",
  ],
};
const dir = join(dirname(fileURLToPath(import.meta.url)), "../i18n/locales");

describe("luna assistant i18n", () => {
  for (const locale of ["en", "uk", "ru", "fr", "es", "tr", "cs", "ar"]) {
    it(`translates every code of the server: ${locale}`, () => {
      const { lunaAssistant } = JSON.parse(readFileSync(join(dir, `${locale}.json`), "utf8"));
      for (const [group, codes] of Object.entries(CODES)) {
        const texts = group.split(".").reduce((node, part) => node?.[part], lunaAssistant);
        for (const code of codes) assert.ok(texts?.[code], `${locale}.lunaAssistant.${group}.${code}`);
      }
    });
  }
});
