import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { io } from "next/cache";
import { isAdmin, type ProfileStatus } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { UserList, type AdminUser } from "./user-list";

// 사용자 관리 화면 (UI_DESIGN §4.5, FR-8, FR-9). proxy는 approved 사용자를 통과시키므로
// 관리자 여부는 이 페이지 안에서 다시 확인한다 (S-3). 쿠키를 읽는 부분은 Suspense 안에 둔다 (cacheComponents).
export default function AdminPage({ searchParams }: PageProps<"/admin">) {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-col gap-4 p-4">
      <header className="flex items-center justify-between gap-2">
        <h1 className="text-xl font-semibold">사용자 관리</h1>
        <Link href="/" className="rounded px-2 py-1 text-blue-600 hover:bg-gray-100">
          ← 북마크
        </Link>
      </header>
      <Suspense>
        <Users searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

const TABS: { status: ProfileStatus; label: string; empty: string }[] = [
  { status: "pending", label: "대기", empty: "대기 중인 사용자가 없습니다." },
  { status: "approved", label: "승인", empty: "승인된 사용자가 없습니다." },
  { status: "rejected", label: "거절", empty: "거절된 사용자가 없습니다." },
  { status: "revoked", label: "회수", empty: "회수된 사용자가 없습니다." },
];

async function Users({ searchParams }: { searchParams: PageProps<"/admin">["searchParams"] }) {
  const raw = (await searchParams).tab;
  const tab = TABS.find((t) => t.status === raw) ?? TABS[0];

  // supabase-js가 세션 확인에 Date.now()를 쓰므로 그 전에 io()로 요청 시점 렌더링임을 알린다.
  await io();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user || !isAdmin(user)) redirect("/");

  // 관리자 확인을 마친 뒤에만 secret 키 클라이언트로 전체 목록을 읽는다. 관리자 본인은 빼고 보여 준다 (ADR-0006 §2).
  const { data, error } = await createAdminClient()
    .from("profiles")
    .select("id, email, status, created_at")
    .neq("id", user.id)
    .order("created_at", { ascending: true });

  if (error) {
    console.error("admin profile list failed", error.code);
    return (
      <p role="alert" className="text-red-600">
        문제가 생겼습니다. 잠시 후 다시 시도해 주세요.
      </p>
    );
  }

  const profiles = (data ?? []) as (AdminUser & { status: ProfileStatus })[];
  const count = (status: ProfileStatus) => profiles.filter((p) => p.status === status).length;
  const users = profiles.filter((p) => p.status === tab.status).map(({ id, email, created_at }) => ({ id, email, created_at }));

  return (
    <>
      <nav className="flex flex-wrap gap-2 border-b border-gray-200 pb-2">
        {TABS.map((t) => (
          <Link
            key={t.status}
            href={{ pathname: "/admin", query: { tab: t.status } }}
            aria-current={t.status === tab.status ? "page" : undefined}
            className={
              t.status === tab.status ? "rounded bg-blue-600 px-2 py-1 text-white" : "rounded px-2 py-1 text-blue-600 hover:bg-gray-100"
            }
          >
            {t.label} {count(t.status)}
          </Link>
        ))}
      </nav>
      <UserList key={tab.status} status={tab.status} users={users} empty={tab.empty} />
    </>
  );
}
