// 입력 검증 케이스 (S-11). 앱(src/lib/validation.ts, unit 테스트)과 DB(CHECK, tests/db)가 같은 케이스로 검증한다.
// 키는 테스트 출력에 보이는 설명이다.

const tags = (n: number) => Array.from({ length: n }, (_, i) => `t${i}`);

export const VALID_URLS: Record<string, string> = {
  http: "http://example.com",
  https: "https://example.com/path?q=1#top",
  "대문자 스킴": "HTTPS://EXAMPLE.COM",
  "2048자": "https://example.com/" + "a".repeat(2048 - "https://example.com/".length),
};

export const INVALID_URLS: Record<string, string> = {
  "javascript: 스킴": "javascript:alert(1)",
  "대문자 JAVASCRIPT: 스킴": "JAVASCRIPT:alert(1)",
  "data: 스킴": "data:text/html,<script>alert(1)</script>",
  "스킴 없음": "example.com",
  "ftp 스킴": "ftp://example.com",
  "앞에 공백": " https://example.com",
  "빈 문자열": "",
  "2049자": "https://example.com/" + "a".repeat(2049 - "https://example.com/".length),
};

export const VALID_TITLES: Record<string, string> = {
  "1자": "a",
  "200자": "가".repeat(200),
  "앞뒤 공백 포함 200자": " " + "a".repeat(198) + " ",
};

export const INVALID_TITLES: Record<string, string> = {
  "빈 문자열": "",
  "공백만": "   ",
  "탭만": "\t",
  "줄바꿈만": "\n",
  "탭과 줄바꿈만": "\n\t",
  "201자": "가".repeat(201),
  "앞뒤 공백을 빼면 200자지만 원래 길이는 202자": " " + "a".repeat(200) + " ",
};

// 정규화된(저장 직전) 태그 배열
export const VALID_TAGS: Record<string, string[]> = {
  "0개": [],
  "10개": tags(10),
  "30자 태그": ["a".repeat(30)],
  "한글 태그": ["리액트"],
};

export const INVALID_TAGS: Record<string, string[]> = {
  "11개": tags(11),
  "31자 태그": ["a".repeat(31)],
  "빈 태그": [""],
  "대문자 태그": ["React"],
  "앞뒤 공백 태그": [" react "],
  "앞에 탭이 있는 태그": ["\treact"],
  "뒤에 줄바꿈이 있는 태그": ["react\n"],
  "중복 태그": ["react", "react"],
};

// 사용자 입력 → 정규화 결과. 정규화 결과는 DB도 받아들여야 한다.
export const TAG_NORMALIZATION: Record<string, { input: string[]; expected: string[] }> = {
  "공백 제거, 소문자": { input: ["  React ", "TypeScript"], expected: ["react", "typescript"] },
  "정규화 후 중복 제거 (처음 순서 유지)": { input: ["react", " React", "next", "REACT"], expected: ["react", "next"] },
  "빈 태그 제거": { input: ["", "  ", "a"], expected: ["a"] },
};
