import { defineConfig } from "vitest/config";

// db 테스트 (TEST_PLAN §1): 로컬 Supabase가 켜져 있어야 한다 (npx supabase start)
export default defineConfig({
  test: {
    include: ["tests/db/**/*.test.ts"],
    // 로컬 Auth 서버의 첫 응답이 5초를 넘길 때가 있다 (T-005에서 관찰)
    testTimeout: 15_000,
  },
});
