import { createClient } from "@supabase/supabase-js";

// secret 키 클라이언트. RLS를 우회한다.
// src/app/auth/callback/ 과 src/app/admin/ 에서만 가져다 쓴다 (ADR-0006 §3).
// admin/ 에서는 쓰기 전에 isAdmin()으로 다시 확인한다 (S-3).
export function createAdminClient() {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
