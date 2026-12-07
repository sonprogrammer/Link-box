// 로그인 뒤 보낼 경로는 이 앱 안의 경로만 허용한다. 아니면 "/" (S-6, 오픈 리다이렉트 방지).
// 브라우저는 "\"를 "/"로 보고 탭·줄바꿈을 지우므로, 문자열 비교 대신 URL로 해석해서 출처를 확인한다.
const BASE = "http://internal.invalid";

export function safeRedirectPath(next: string | null | undefined): string {
  if (!next || !next.startsWith("/")) return "/";
  let url: URL;
  try {
    url = new URL(next, BASE);
  } catch {
    return "/";
  }
  if (url.origin !== BASE) return "/";
  // "/.//evil.com"은 URL 해석 중 "."이 지워져 경로가 "//evil.com"이 된다. 그대로 돌려주면 외부 주소가 된다.
  const path = url.pathname + url.search + url.hash;
  return path.startsWith("//") ? "/" : path;
}
