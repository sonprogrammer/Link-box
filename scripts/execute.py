#!/usr/bin/env python3
"""TASKS.md의 자동 작업을 하나씩 새 Claude 세션으로 처리한다.

  python3 scripts/execute.py          다음 작업 하나
  python3 scripts/execute.py --loop   멈출 때까지 계속

작업 하나의 흐름:
  1. 상태 todo, 실행 자동, 의존이 모두 done인 첫 작업을 고른다
  2. 그 작업 블록을 새 claude 세션(구현)에 넘긴다
  3. 스크립트가 직접 scripts/verify.sh 와 바뀐 e2e 파일로 판정한다. 실패하면 로그를 붙여 재시도 (최대 MAX_ATTEMPTS)
  4. 바뀐 파일이 작업의 "범위" 밖이면 멈춘다
  5. "보안 리뷰: 필요"면 읽기 전용 세션(리뷰)이 logs/ 에 보고서를 쓰고, 커밋하지 않고 멈춘다 (사람 확인)
  6. 아니면 TASKS.md 상태를 done으로 바꾸고 커밋한다
완료 판정과 상태 변경은 에이전트가 아니라 이 스크립트가 한다.
"""
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
TASKS = ROOT / "docs/TASKS.md"
LOGS = ROOT / "logs"
MAX_ATTEMPTS = 3


def run(cmd, **kw):
    return subprocess.run(cmd, cwd=ROOT, text=True, capture_output=True, **kw)


def stop(msg):
    print(f"\n[execute] 멈춤: {msg}")
    sys.exit(1)


def parse_tasks():
    text = TASKS.read_text()
    tasks = []
    for m in re.finditer(r"^### (T-\d+) (.*)\n((?:- .*\n|  .*\n)*)", text, re.M):
        body = m.group(3)
        field = lambda name: (re.search(rf"^- {name}: (.*)$", body, re.M) or [None, ""])[1].strip()
        tasks.append({
            "id": m.group(1),
            "title": m.group(2),
            "block": m.group(0),
            "status": field("상태"),
            "mode": field("실행"),
            "deps": re.findall(r"T-\d+", field("의존")),
            "review": field("보안 리뷰") == "필요",
            "scope": re.findall(r"`([^`]+)`", field("범위")),
        })
    return tasks


def next_task(tasks):
    done = {t["id"] for t in tasks if t["status"] == "done"}
    for t in tasks:
        if t["status"] == "todo" and t["mode"] == "자동" and all(d in done for d in t["deps"]):
            return t
    return None


def handoff_notes(tid):
    """PROGRESS.md의 "다음 작업에 넘기는 메모" 중 이 작업 ID가 들어간 줄."""
    text = (ROOT / "docs/PROGRESS.md").read_text()
    section = text.split("### 다음 작업에 넘기는 메모", 1)[-1].split("\n### ", 1)[0]
    return [line for line in section.splitlines() if re.search(rf"\b{tid}\b", line)]


def changed_files():
    out = run(["git", "status", "--porcelain", "--untracked-files=all"]).stdout
    return [line[3:] for line in out.splitlines() if line]


def claude(prompt, log, read_only=False):
    mode = "plan" if read_only else "bypassPermissions"  # deny 규칙과 hooks(S-17, S-18)는 이 모드에서도 적용된다
    r = run(["claude", "-p", prompt, "--permission-mode", mode])
    log.write_text(r.stdout + r.stderr)
    # 세션 자체가 실패하면(사용 한도 등) 결과를 판정하지 않고 멈춘다. T-023에서 한도에 걸린 세션이 "통과"로 넘어간 적이 있다.
    if r.returncode != 0 or not r.stdout.strip() or re.search(r"hit your .*limit|usage limit", r.stdout, re.I):
        stop(f"claude 세션이 실패했다 (exit {r.returncode}). {log.relative_to(ROOT)} 를 본다. 변경은 작업 트리에 남겨 둔다.")
    return r.stdout


def judge():
    """verify.sh + 이번에 바뀐 e2e 파일. 기본 verify.sh는 e2e를 돌리지 않아서 화면 작업을 판정하지 못한다."""
    verify = run(["scripts/verify.sh"])
    log = verify.stdout + verify.stderr
    if verify.returncode != 0:
        return False, log
    specs = [f for f in changed_files() if f.startswith("tests/e2e/") and f.endswith(".spec.ts")]
    if specs:
        e2e = run(["npx", "playwright", "test", *specs])
        log += f"\n== e2e (바뀐 파일): {' '.join(specs)}\n" + e2e.stdout + e2e.stderr
        if e2e.returncode != 0:
            return False, log
    return True, log


IMPLEMENT = """docs/TASKS.md의 작업 {id} 하나만 수행한다. 작업 정의:

{block}
규칙:
- CLAUDE.md와 docs/를 따른다. "범위"에 적힌 파일만 만들거나 고친다. 범위 밖이 꼭 필요하면 고치지 말고 그 이유를 마지막에 적는다.
- 테스트를 먼저 쓰고 실패를 확인한 뒤 구현한다. 테스트 이름은 ID로 시작한다 (TEST_PLAN §2, §7).
- docs/TASKS.md의 상태는 바꾸지 않는다. 커밋하지 않는다. 완료 판정은 바깥 스크립트가 scripts/verify.sh로 한다.
- 로컬 Supabase는 켜져 있다. db reset 직후에는 서비스가 뜰 때까지 잠시 기다린 뒤 테스트한다.
- 끝나면 무엇을 했는지 짧게 요약한다.
"""

RETRY = """

이전 시도 뒤 scripts/verify.sh 또는 바뀐 e2e 테스트가 실패했다. 이어서 고친다. 테스트를 느슨하게 고쳐 통과시키지 않는다. 출력 끝부분:

{log}
"""

REVIEW = """작업 {id}의 보안 리뷰를 한다. 파일을 고치지 않는다. 바뀐 내용은 `git status`와 `git diff`로 본다 (새 파일 포함).
작업 정의:

{block}
기준: docs/SECURITY.md, 관련 docs/adr/, docs/DATA_MODEL.md, docs/TEST_PLAN.md §2 §7.
확인: 공개 키로 앱을 거치지 않고 막혀야 할 요청이 막히는가, 테스트 이름이 주장하는 것을 테스트가 실제로 증명하는가, 범위를 지켰는가.
한국어로, 심각한 것부터: 심각도(높음/중간/낮음/참고), 파일:줄, 문제, 실패 시나리오, 최소 수정. 끝에 "확인했고 문제 없음"을 짧게.
"""


def execute_one():
    if changed_files():
        stop("작업 트리가 깨끗하지 않다. 커밋하거나 정리한 뒤 실행한다.")
    if run(["npx", "supabase", "status"]).returncode != 0:
        stop("로컬 Supabase가 꺼져 있다: npx supabase start")

    task = next_task(parse_tasks())
    if not task:
        print("[execute] 실행할 자동 작업이 없다 (수동 작업이나 의존을 확인한다).")
        return False

    tid = task["id"]
    print(f"[execute] {tid} {task['title']}")
    LOGS.mkdir(exist_ok=True)
    notes = handoff_notes(tid)
    base = IMPLEMENT.format(id=tid, block=task["block"])
    if notes:
        base += "\n앞선 작업의 리뷰에서 이 작업으로 넘긴 메모 (docs/PROGRESS.md). 반드시 반영한다:\n" + "\n".join(notes) + "\n"
    prompt = base

    for attempt in range(1, MAX_ATTEMPTS + 1):
        print(f"[execute] 구현 세션 {attempt}/{MAX_ATTEMPTS}")
        claude(prompt, LOGS / f"{tid}-attempt{attempt}.log")
        ok, log = judge()
        (LOGS / f"{tid}-verify{attempt}.log").write_text(log)
        if ok:
            break
        tail = "\n".join(log.splitlines()[-80:])
        prompt = base + RETRY.format(log=tail)
    else:
        stop(f"{tid}: verify.sh가 {MAX_ATTEMPTS}번 실패했다. 변경은 작업 트리에 남겨 둔다. logs/{tid}-* 를 본다.")

    outside = [f for f in changed_files() if not any(f == s or (s.endswith("/") and f.startswith(s)) for s in task["scope"])]
    if outside:
        stop(f"{tid}: 범위 밖 파일이 바뀌었다: {', '.join(outside)}. 사람이 판단한다.")

    if task["review"]:
        report = LOGS / f"{tid}-review.md"
        print("[execute] 리뷰 세션 (읽기 전용)")
        report.write_text(claude(REVIEW.format(id=tid, block=task["block"]), LOGS / f"{tid}-review.log", read_only=True))
        stop(f"{tid}: verify 통과. 보안 리뷰가 필요한 작업이라 커밋하지 않았다. {report.relative_to(ROOT)} 를 보고 반영·커밋한다.")

    TASKS.write_text(TASKS.read_text().replace(task["block"], task["block"].replace("- 상태: todo", "- 상태: done", 1), 1))
    run(["git", "add", "-A"])
    commit = run(["git", "commit", "-m", f"{tid}: {task['title']} (execute.py)\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"])
    if commit.returncode != 0:
        stop(f"{tid}: 커밋 실패\n{commit.stdout}{commit.stderr}")
    print(f"[execute] {tid} 완료, 커밋함")
    return True


if __name__ == "__main__":
    while execute_one() and "--loop" in sys.argv:
        pass
