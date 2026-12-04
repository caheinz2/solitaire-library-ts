import {
  MAX_DEAL_DIGITS,
  MAX_FIELD_DIGITS,
  parseDealNumber,
  sanitizeDealInput,
} from "../src/deal-number";

describe("deal number input", () => {
  it("keeps only digits, converting full-width ones", () => {
    expect(sanitizeDealInput("12a3 4-5")).toBe("12345");
    expect(sanitizeDealInput("  #42 ")).toBe("42");
    expect(sanitizeDealInput("\uFF11\uFF12\uFF13")).toBe("123");
    expect(sanitizeDealInput("abc")).toBe("");
  });

  it("rejects a pasted number that is too long instead of cutting it to a valid one", () => {
    const pasted = sanitizeDealInput("1234567890123456");
    expect(pasted).toHaveLength(MAX_FIELD_DIGITS);
    expect(parseDealNumber(pasted)).toBeNull();
    expect(parseDealNumber(sanitizeDealInput("1234567890"))).toBeNull();
  });

  it("parses whole numbers from 1 to the maximum", () => {
    expect(parseDealNumber("1")).toBe(1);
    expect(parseDealNumber("40213")).toBe(40213);
    expect(parseDealNumber("007")).toBe(7);
    expect(parseDealNumber("9".repeat(MAX_DEAL_DIGITS))).toBe(999_999_999);
  });

  it("rejects empty, zero, non-digit and too-long input", () => {
    expect(parseDealNumber("")).toBeNull();
    expect(parseDealNumber("0")).toBeNull();
    expect(parseDealNumber("000")).toBeNull();
    expect(parseDealNumber("12a")).toBeNull();
    expect(parseDealNumber("-5")).toBeNull();
    expect(parseDealNumber("1.5")).toBeNull();
    expect(parseDealNumber(" 12")).toBeNull();
    expect(parseDealNumber("1".repeat(MAX_DEAL_DIGITS + 1))).toBeNull();
  });

});
