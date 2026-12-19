import { describe, expect, it } from "vitest";
import {
  draftAsText, draftFromIdea, isDraftTooLong, localDay, parseHashtags, planItemCount, planWeeks, sortItems,
} from "./lunaCreations";

describe("content plan", () => {
  it("counts entries like the server", () => {
    expect([[7, 7], [14, 7], [30, 4], [30, 7], [7, 1], [14, 3]].map(([d, w]) => planItemCount(d, w))).toEqual([
      7, 14, 17, 30, 1, 6,
    ]);
  });

  it("puts entries on whole weeks from Monday and keeps the calendar day in every time zone", () => {
    const items = [{ id: "b", date: "2027-01-05" }, { id: "a", date: "2026-12-31" }, { id: "c", date: "2027-01-05" }];
    const weeks = planWeeks(items);
    expect(weeks.map((w) => [w[0].day, w[6].day])).toEqual([
      ["2026-12-28", "2027-01-03"], ["2027-01-04", "2027-01-10"],
    ]);
    expect(weeks[0][3].items.map((i) => i.id)).toEqual(["a"]);
    expect(weeks[1][1].items.map((i) => i.id)).toEqual(["b", "c"]);
    expect(sortItems(items).map((i) => i.id)).toEqual(["a", "b", "c"]);
    expect(planWeeks([])).toEqual([]);
    expect(planWeeks([{ date: "2026-01-01" }, { date: "2027-01-01" }])).toHaveLength(16);
  });

  it("uses the calendar day of the user", () => {
    expect(localDay(1, new Date(2026, 11, 31, 23, 59))).toBe("2027-01-01");
  });
});

describe("drafts", () => {
  it("reads hashtags of every script and drops the rest", () => {
    expect(parseHashtags("#Львів, кава #кава  #2027 #a <b> #صباح #été_26")).toEqual([
      "#Львів", "#кава", "#صباح", "#été_26",
    ]);
  });

  it("joins text and hashtags, and counts like the post editor", () => {
    expect(draftAsText({ text: " Hi \n", hashtags: ["#a1", "#b1"] })).toBe("Hi\n\n#a1 #b1");
    expect(draftAsText({ text: "Hi", hashtags: [] })).toBe("Hi");
    expect(isDraftTooLong("😀".repeat(5000))).toBe(false);
    expect(isDraftTooLong("😀".repeat(5001))).toBe(true);
  });

  it("prepares the request from an idea, never longer than the server takes", () => {
    const preset = draftFromIdea({ format: "VIDEO", title: "Tour", idea: "😀".repeat(400) });
    expect(preset.type).toBe("VIDEO_SCRIPT");
    expect(preset.topic.length).toBeLessThanOrEqual(600);
    expect(Array.from(preset.topic)).toHaveLength(300);
  });
});
