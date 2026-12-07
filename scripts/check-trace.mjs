#!/usr/bin/env node
// 추적성 검사 (TEST_PLAN §2)
// 끝난 마일스톤에 속한 ID가 테스트 이름에 하나도 없으면 실패한다.
// - FR/NFR의 마일스톤: PRD §6 표
// - 검사할 S 규칙: TEST_PLAN §2에 나열된 것. 마일스톤은 TASKS.md에서 처음 나오는 작업의 마일스톤
// - 끝난 마일스톤: TASKS.md에서 그 마일스톤의 모든 작업이 "상태: done"

import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const read = (p) => readFileSync(p, "utf8");
const ids = (s) => s.match(/\b(?:FR|NFR|S)-\d+\b/g) ?? [];

// TASKS.md를 마일스톤(## M<n>.) 단위로 나눈다
const milestones = new Map(); // "M1" -> { done, ids:Set }
for (const section of read("docs/TASKS.md").split(/^(?=## M\d+\.)/m).slice(1)) {
  const name = section.match(/^## (M\d+)\./)[1];
  const statuses = [...section.matchAll(/^- 상태: (\S+)/gm)].map((m) => m[1]);
  const taskIds = [...section.matchAll(/^- ID: (.*)$/gm)].flatMap((m) => ids(m[1]));
  milestones.set(name, { done: statuses.length > 0 && statuses.every((s) => s === "done"), ids: new Set(taskIds) });
}
const done = [...milestones].filter(([, m]) => m.done).map(([name]) => name);

const required = new Set();
// FR, NFR: PRD §6 표의 행 "| M1. ... | FR-1, FR-7, ... |"
for (const [, name, cell] of read("docs/PRD.md").matchAll(/^\| (M\d+)\. [^|]*\| ([^|]*)\|/gm)) {
  if (done.includes(name)) ids(cell).forEach((id) => required.add(id));
}
// S: TEST_PLAN §2의 "검증 방법이 "테스트"인 S 규칙 (...)" 줄
const sLine = read("docs/TEST_PLAN.md").split("\n").find((l) => l.includes("검증 방법이") && l.includes("S 규칙"));
for (const id of ids(sLine ?? "")) {
  const first = [...milestones].find(([, m]) => m.ids.has(id));
  if (first && done.includes(first[0])) required.add(id);
}

// 테스트 이름 앞의 [ID] 묶음만 센다. skip/todo/fixme 는 세지 않는다.
const covered = new Set();
const NAME = /\b(?:test|it|describe)(?!\.(?:skip|todo|fixme)\b)(?:\.\w+)?\(\s*["'`]((?:\[[A-Z]+-\d+\])+)/g;
for (const file of readdirSync("tests", { recursive: true })) {
  if (!/\.tsx?$/.test(file)) continue;
  for (const [, prefix] of read(join("tests", file)).matchAll(NAME)) ids(prefix).forEach((id) => covered.add(id));
}

const missing = [...required].filter((id) => !covered.has(id));
console.log(`끝난 마일스톤: ${done.join(", ") || "없음"} / 검사 대상 ID ${required.size}개`);
if (missing.length) {
  console.error(`테스트 이름에 없는 ID: ${missing.join(", ")}`);
  process.exit(1);
}
