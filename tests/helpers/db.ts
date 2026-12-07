// db 테스트용: 앱을 거치지 않고 공격자처럼 publishable 키로 Supabase API를 직접 부르는 클라이언트 (TEST_PLAN §1)
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { env, SEED_PASSWORD, SEED_USERS, type SeedUser } from "./seed";

export async function signedInClient(user: SeedUser): Promise<SupabaseClient> {
  const client = createClient(env("NEXT_PUBLIC_SUPABASE_URL"), env("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { error } = await client.auth.signInWithPassword({ email: SEED_USERS[user].email, password: SEED_PASSWORD });
  if (error) throw error;
  return client;
}
