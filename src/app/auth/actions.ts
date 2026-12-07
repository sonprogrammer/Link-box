"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

// 로그아웃 (FR-1). 이 기기의 세션만 끝낸다(scope: local). 서버 클라이언트가 세션 쿠키를 지운다.
export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut({ scope: "local" });
  redirect("/login");
}
