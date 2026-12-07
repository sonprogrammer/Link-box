// 시드 사용자 정보 (supabase/seed.sql 과 같아야 한다)와 테스트용 환경 변수
import { existsSync } from "node:fs";

// Vitest와 Playwright는 .env.local을 읽지 않는다. Node 내장 기능으로 읽는다. 이미 있는 값은 덮지 않는다.
if (existsSync(".env.local")) process.loadEnvFile(".env.local");

// 테스트는 로컬 Supabase에서만 돌린다 (S-18). 원격 주소면 요청을 보내기 전에 멈춘다.
if (!/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(env("NEXT_PUBLIC_SUPABASE_URL"))) {
  throw new Error("NEXT_PUBLIC_SUPABASE_URL 이 로컬 주소가 아니다. 테스트는 로컬 Supabase에서만 돌린다.");
}

export const SEED_PASSWORD = "local-test-password";

export const SEED_USERS = {
  admin: { id: "00000000-0000-0000-0000-00000000000a", email: "admin@example.com" },
  alice: { id: "00000000-0000-0000-0000-0000000000a1", email: "alice@example.com" },
  bob: { id: "00000000-0000-0000-0000-0000000000b0", email: "bob@example.com" },
  carol: { id: "00000000-0000-0000-0000-0000000000c0", email: "carol@example.com" },
  dave: { id: "00000000-0000-0000-0000-0000000000d0", email: "dave@example.com" },
} as const;

export type SeedUser = keyof typeof SEED_USERS;

export function env(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} 이 없다. .env.local 을 확인한다.`);
  return value;
}
