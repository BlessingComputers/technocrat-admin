import { describe, expect, it } from "vitest";
import {
  findPartMatches,
  matchReason,
  nameSimilarity,
  normalizePartNumber,
  searchablePartNumber,
} from "./part-duplicates";

const part = (id: string, name: string, partNumber: string | null = null) => ({
  id,
  name,
  partNumber,
});

describe("normalizePartNumber", () => {
  it("drops case, spaces and punctuation", () => {
    expect(normalizePartNumber(" st500-lm030 ")).toBe("ST500LM030");
    expect(normalizePartNumber(null)).toBe("");
  });
});

describe("searchablePartNumber", () => {
  it("returns the trimmed number when it has 4 letters or digits", () => {
    expect(searchablePartNumber({ name: "x", partNumber: " L09910-001 " })).toBe("L09910-001");
  });
  it("returns null for short or empty numbers", () => {
    expect(searchablePartNumber({ name: "x", partNumber: "A-1" })).toBeNull();
    expect(searchablePartNumber({ name: "x", partNumber: "" })).toBeNull();
  });
});

describe("matchReason", () => {
  it("matches part numbers that differ only in format", () => {
    const c = { name: "Seagate 500GB HDD", partNumber: "st500 lm030" };
    expect(matchReason(c, part("1", "Laptop hard drive", "ST500LM030"))).toBe("partNumber");
  });

  it("matches a part number written in the existing part's name", () => {
    const c = { name: "Battery", partNumber: "HT03XL" };
    expect(matchReason(c, part("1", "HP HT03XL Laptop Battery"))).toBe("partNumber");
  });

  it("matches near-identical names", () => {
    const c = { name: "Dell Latitude 5490 Keyboard", partNumber: "" };
    expect(matchReason(c, part("1", "Dell Latitude 5490 Laptop Keyboard"))).toBe("name");
  });

  it("does not match names that only share a brand and a type", () => {
    const c = { name: "HP 15-da Keyboard", partNumber: "" };
    expect(matchReason(c, part("1", "HP EliteBook 840 G5 Keyboard"))).toBeNull();
  });

  it("does not match one-word names", () => {
    expect(matchReason({ name: "Keyboard", partNumber: "" }, part("1", "Keyboard"))).toBeNull();
  });

  it("ignores short part numbers", () => {
    const c = { name: "Screw", partNumber: "M2" };
    expect(matchReason(c, part("1", "Hinge", "M2"))).toBeNull();
  });
});

describe("nameSimilarity", () => {
  it("is shared words over the longer name", () => {
    expect(nameSimilarity("a b c", "a b c d")).toBe(0.75);
    expect(nameSimilarity("", "")).toBe(0);
  });
});

describe("findPartMatches", () => {
  const candidate = { name: "HP HT03XL Laptop Battery", partNumber: "HT03XL" };

  it("puts part-number matches first and lists each part once", () => {
    const existing = [
      part("a", "HP HT03XL Laptop Battery Black"),
      part("b", "Battery", "ht03-xl"),
      part("b", "Battery", "ht03-xl"),
      part("c", "Lenovo Charger"),
    ];
    const matches = findPartMatches({ name: "HP Laptop Battery 3 Cell", partNumber: "HT03XL" }, existing);
    expect(matches.map((m) => [m.part.id, m.reason])).toEqual([
      ["a", "partNumber"],
      ["b", "partNumber"],
    ]);
  });

  it("returns at most 5 matches", () => {
    const existing = Array.from({ length: 8 }, (_, i) => part(String(i), "x", "HT03XL"));
    expect(findPartMatches(candidate, existing)).toHaveLength(5);
  });

  it("returns nothing when no part is alike", () => {
    expect(findPartMatches(candidate, [part("c", "Lenovo Charger 65W")])).toEqual([]);
  });
});
