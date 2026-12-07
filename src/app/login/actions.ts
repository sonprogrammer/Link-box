"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { safeRedirectPath } from "@/app/auth/callback/safe-redirect";

// 브라우저는 Supabase에 직접 접근하지 않으므로 OAuth 시작도 서버에서 한다 (ADR-0006 §7).
// PKCE code verifier는 서버 클라이언트가 httpOnly 쿠키로 저장한다.
export async function signInWithGoogle(formData: FormData) {
  const origin = (await headers()).get("origin");
  if (!origin) redirect("/login?error=1");

  const callback = new URL("/auth/callback", origin);
  const next = safeRedirectPath(formData.get("next")?.toString());
  if (next !== "/") callback.searchParams.set("next", next);

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: callback.toString() },
  });
  if (error || !data.url) redirect("/login?error=1");

  redirect(data.url);
}
