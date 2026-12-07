// 북마크 입력 검증 (PRD §3.1, S-11). DB의 CHECK(DATA_MODEL §3)와 같은 규칙을 앱에서 먼저 확인한다.
// 같은 입력 케이스로 둘 다 검증한다: tests/unit/validation-cases.ts
// 길이는 Postgres char_length처럼 코드 포인트로 센다 (JS의 length는 UTF-16 단위).
// 공백 판정: 앱은 trim(), DB는 정규식 \s로 본다. 둘 다 스페이스, 탭, 줄바꿈 등을 공백으로 본다.

const length = (s: string) => [...s].length;

// NFR-1: http/https만. DB는 스킴만 보지만 앱은 URL로 해석되는지도 확인한다 (출력할 때 isSafeHref를 통과하도록).
export function isValidUrl(url: string): boolean {
  return /^https?:\/\//i.test(url) && length(url) <= 2048 && URL.canParse(url);
}

// 원래 길이로 200자 이하, 앞뒤 공백을 지우면 1자 이상. 저장할 때는 앞뒤 공백을 지운 값을 쓴다.
export function isValidTitle(title: string): boolean {
  return length(title) <= 200 && title.trim() !== "";
}

// 정규화된 태그 배열인지 확인한다: 최대 10개, 각 1~30자, 앞뒤 공백 없음, 소문자, 중복 없음
export function areValidTags(tags: string[]): boolean {
  return (
    tags.length <= 10 &&
    new Set(tags).size === tags.length &&
    tags.every((t) => length(t) >= 1 && length(t) <= 30 && t === t.trim().toLowerCase())
  );
}

// 앞뒤 공백 제거, 소문자, 빈 태그 제거, 중복 제거(처음 나온 순서 유지). 개수·길이 검사는 areValidTags가 한다.
export function normalizeTags(tags: string[]): string[] {
  return [...new Set(tags.map((t) => t.trim().toLowerCase()).filter((t) => t !== ""))];
}

// S-13: 링크를 href에 출력하기 전에 다시 확인한다. 브라우저와 같은 URL 해석기로 스킴을 본다.
export function isSafeHref(url: string): boolean {
  const parsed = URL.parse(url);
  return parsed !== null && (parsed.protocol === "http:" || parsed.protocol === "https:");
}
