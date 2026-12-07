// 저장소에 비밀 값이 없다 (NFR-3, S-14). TEST_PLAN은 gitleaks를 정했지만, MVP에서는 도구 설치 없이 이 스캔으로 대신한다.
// 커밋 대상 파일(git ls-files)만 본다. .env.local처럼 무시되는 파일은 원래 비밀 값을 담는 곳이라 제외된다.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { expect, test } from "vitest";

const PATTERNS: [string, RegExp][] = [
  ["Supabase secret 키", /sb_secret_[A-Za-z0-9_-]{10,}/],
  ["JWT (옛 anon/service_role 키 등)", /eyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\./],
  ["개인 키", /-{5}BEGIN [A-Z ]*PRIVATE KEY-{5}/],
  ["구글 OAuth 클라이언트 시크릿", /GOCSPX-[A-Za-z0-9_-]{10,}/],
  ["값이 채워진 비밀 환경 변수", /^[ \t]*(SUPABASE_SECRET_KEY|SUPABASE_SERVICE_ROLE_KEY|GOOGLE_CLIENT_SECRET)[ \t]*=[ \t]*\S+/m], // 줄바꿈을 넘지 않는다
];

test("[NFR-3] 커밋 대상 파일에 비밀 값이 없다", () => {
  const files = execFileSync("git", ["ls-files", "-co", "--exclude-standard"], { encoding: "utf8" }).split("\n").filter(Boolean);
  const found: string[] = [];
  for (const file of files) {
    let text: string;
    try {
      text = readFileSync(file, "utf8");
    } catch {
      continue; // 지워진 파일
    }
    if (text.includes("\0")) continue; // 바이너리
    for (const [name, pattern] of PATTERNS) if (pattern.test(text)) found.push(`${file}: ${name}`);
  }
  expect(found).toEqual([]);
});
