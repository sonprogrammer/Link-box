import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
  ]),
  // secret 키 클라이언트(RLS 우회)는 로그인 콜백과 관리자 화면에서만 쓴다 (S-8, ADR-0006 §3).
  {
    files: ["**/*.{ts,tsx}"],
    ignores: ["src/app/auth/callback/**", "src/app/admin/**"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["@/lib/supabase/admin", "**/lib/supabase/admin"],
              message: "admin.ts(secret 키)는 src/app/auth/callback/과 src/app/admin/에서만 쓴다 (S-8).",
            },
          ],
        },
      ],
    },
  },
]);

export default eslintConfig;
