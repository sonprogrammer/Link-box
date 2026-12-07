#!/usr/bin/env bash
# 작업 완료 판정 (TEST_PLAN §6)
#   scripts/verify.sh          lint + typecheck + 추적성 + unit + db
#   scripts/verify.sh --full   위 + e2e (마일스톤 끝, 배포 전)
# db 테스트는 로컬 Supabase가 켜져 있어야 한다 (npx supabase start).
set -euo pipefail
cd "$(dirname "$0")/.."

full=false
case "${1:-}" in
  "") ;;
  --full) full=true ;;
  *) echo "알 수 없는 옵션: $1" >&2; exit 2 ;;
esac

step() { echo; echo "== $1"; }

step "lint";       npm run lint
step "typecheck";  npm run typecheck
step "trace";      node scripts/check-trace.mjs
step "unit";       npm run test:unit
step "db";         npx vitest run --config vitest.db.config.ts

if $full; then
  step "e2e";      npm run test:e2e
fi

echo; echo "verify: 통과"
