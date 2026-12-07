import { describe, expect, test } from "vitest";
import { areValidTags, isSafeHref, isValidTitle, isValidUrl, normalizeTags } from "@/lib/validation";
import {
  INVALID_TAGS,
  INVALID_TITLES,
  INVALID_URLS,
  TAG_NORMALIZATION,
  VALID_TAGS,
  VALID_TITLES,
  VALID_URLS,
} from "./validation-cases";

describe("isValidUrl", () => {
  test.each(Object.entries(VALID_URLS))("[NFR-1][S-11] 허용: %s", (_, url) => {
    expect(isValidUrl(url)).toBe(true);
  });

  test.each(Object.entries(INVALID_URLS))("[NFR-1][S-11] 거부: %s", (_, url) => {
    expect(isValidUrl(url)).toBe(false);
  });
});

describe("isValidTitle", () => {
  test.each(Object.entries(VALID_TITLES))("[FR-2][S-11] 허용: %s", (_, title) => {
    expect(isValidTitle(title)).toBe(true);
  });

  test.each(Object.entries(INVALID_TITLES))("[FR-2][S-11] 거부: %s", (_, title) => {
    expect(isValidTitle(title)).toBe(false);
  });
});

describe("areValidTags", () => {
  test.each(Object.entries(VALID_TAGS))("[FR-3][S-11] 허용: %s", (_, tags) => {
    expect(areValidTags(tags)).toBe(true);
  });

  test.each(Object.entries(INVALID_TAGS))("[FR-3][S-11] 거부: %s", (_, tags) => {
    expect(areValidTags(tags)).toBe(false);
  });
});

describe("normalizeTags", () => {
  test.each(Object.entries(TAG_NORMALIZATION))("[FR-3] %s", (_, { input, expected }) => {
    expect(normalizeTags(input)).toEqual(expected);
    expect(areValidTags(expected)).toBe(true);
  });
});

describe("isSafeHref", () => {
  test("[S-13] http, https 링크는 출력해도 된다", () => {
    for (const url of ["http://example.com", "https://example.com/a?b=1", "HTTPS://EXAMPLE.COM"]) {
      expect(isSafeHref(url), url).toBe(true);
    }
  });

  test("[S-13][NFR-2] javascript:, data: 같은 다른 스킴과 해석할 수 없는 값은 출력하지 않는다", () => {
    for (const url of [
      "javascript:alert(1)",
      " javascript:alert(1)",
      "java\tscript:alert(1)",
      "JaVaScRiPt:alert(1)",
      "data:text/html,<script>alert(1)</script>",
      "vbscript:msgbox(1)",
      "example.com",
      "//evil.com",
      "",
    ]) {
      expect(isSafeHref(url), url).toBe(false);
    }
  });
});
