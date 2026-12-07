#!/usr/bin/env node
// PreToolUse hook. 규칙에 걸리면 exit 2로 도구 실행을 막고, stderr 메시지가 Claude에게 전달된다.
// S-17: .env* 읽기·출력 금지 (.env.example 제외)
// S-18: 원격 Supabase를 바꾸는 명령 금지
// S-15: 비밀 값 이름에 NEXT_PUBLIC_ 금지
// 키 출력: supabase start/status 출력은 파일로 보낸다 (T-002 사례)

import { readFileSync } from "node:fs";

const { tool_name: tool, tool_input: input = {} } = JSON.parse(readFileSync(0, "utf8"));

function block(message) {
  process.stderr.write(`[guard] ${message}\n`);
  process.exit(2);
}

// 경로 구분자, 공백, 따옴표, = 뒤에 오는 .env 로 시작하는 이름. process.env, next-env.d.ts 는 해당 없음.
const ENV_FILE = /(^|[\s'"=/<])\.env(?!\.example\b)(\.[\w.-]+)?(?![\w-])/;
const PUBLIC_SECRET = /NEXT_PUBLIC_\w*(SECRET|SERVICE_ROLE|ADMIN)/;

const path = input.file_path ?? input.path ?? input.notebook_path ?? "";
if (ENV_FILE.test(path)) {
  block(`S-17: ${path} 는 열 수 없다. 필요한 변수 이름은 .env.example 을 본다.`);
}

if (["Write", "Edit", "MultiEdit"].includes(tool) && PUBLIC_SECRET.test(JSON.stringify(input))) {
  block("S-15: 비밀 값(SUPABASE_SECRET_KEY, ADMIN_EMAIL)에 NEXT_PUBLIC_ 을 붙이지 않는다.");
}

if (tool === "Bash") {
  const cmd = input.command ?? "";

  if (ENV_FILE.test(cmd)) {
    block("S-17: .env* 파일을 다루는 명령은 실행하지 않는다 (.env.example 제외). 값이 필요하면 사람에게 요청한다.");
  }
  if (PUBLIC_SECRET.test(cmd)) {
    block("S-15: 비밀 값에 NEXT_PUBLIC_ 을 붙이지 않는다.");
  }
  if (/supabase\s+(link|db\s+push|functions\s+deploy|secrets\s+set)\b|--linked\b|--remote\b|--project-ref\b|--db-url\b/.test(cmd)) {
    block("S-18: 원격 Supabase를 바꾸는 명령은 실행하지 않는다. 로컬(npx supabase start)에서만 작업한다.");
  }
  if (/supabase\s+(start|status)\b/.test(cmd) && !/>/.test(cmd)) {
    block("supabase start/status 는 키를 화면에 출력한다. 출력을 파일로 보낸다: > <파일> 2>&1");
  }
}
