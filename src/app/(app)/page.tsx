import { Suspense } from "react";
import Link from "next/link";
import { io } from "next/cache";
import { signOut } from "@/app/auth/actions";
import { isAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { isSafeHref } from "@/lib/validation";
import { AddBookmarkForm } from "./add-form";
import { DeleteButton } from "./delete-button";

// 북마크 화면 (UI_DESIGN §4.4, FR-2~6). approved만 이 화면에 오도록 proxy가 보낸다.
// 목록은 RLS로 본인 북마크만 읽힌다 (NFR-7). 쿠키와 검색어를 읽는 부분은 요청마다 다르므로 Suspense 안에 둔다 (cacheComponents).
export default function BookmarksPage({ searchParams }: PageProps<"/">) {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-col gap-4 p-4">
      <Suspense>
        <Header />
      </Suspense>
      <Suspense>
        <SearchForm searchParams={searchParams} />
      </Suspense>
      <AddBookmarkForm />
      <Suspense>
        <BookmarkList searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

type SearchParams = PageProps<"/">["searchParams"];

// 검색어: 앞뒤 공백을 지우고 100자(코드 포인트)까지만 쓴다 (T-020 리뷰). DB의 btrim은 스페이스만 지운다.
async function readQuery(searchParams: SearchParams): Promise<string> {
  const raw = (await searchParams).q;
  const q = (Array.isArray(raw) ? raw[0] : raw) ?? "";
  return [...q.trim()].slice(0, 100).join("").trim();
}

async function Header() {
  // supabase-js가 세션 확인에 Date.now()를 쓰므로 그 전에 io()로 요청 시점 렌더링임을 알린다.
  await io();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  return (
    <header className="flex flex-wrap items-center justify-between gap-2">
      <h1 className="text-xl font-semibold">Bookmarks</h1>
      <div className="flex items-center gap-2">
        <span className="text-sm text-gray-500">{user?.email}</span>
        {isAdmin(user) && (
          <Link href="/admin" className="rounded px-2 py-1 text-blue-600 hover:bg-gray-100">
            관리
          </Link>
        )}
        <form action={signOut}>
          <button type="submit" className="rounded border border-gray-300 px-2 py-1 text-sm hover:bg-gray-100">
            로그아웃
          </button>
        </form>
      </div>
    </header>
  );
}

async function SearchForm({ searchParams }: { searchParams: SearchParams }) {
  const q = await readQuery(searchParams);
  return (
    <form action="/" role="search" className="flex gap-2">
      <label htmlFor="search-q" className="sr-only">
        검색어
      </label>
      {/* 검색어가 바뀌면(검색 지우기, 태그 클릭) 입력란을 새 값으로 다시 그린다 */}
      <input
        key={q}
        id="search-q"
        name="q"
        type="search"
        defaultValue={q}
        placeholder="검색어 입력"
        className="flex-1 rounded border border-gray-300 p-2 text-base"
      />
      <button type="submit" className="rounded bg-blue-600 px-4 py-2 text-white">
        검색
      </button>
    </form>
  );
}

const dateFormat = new Intl.DateTimeFormat("ko-KR", { month: "long", day: "numeric", timeZone: "Asia/Seoul" });

type Bookmark = { id: string; url: string; title: string; tags: string[]; created_at: string };

async function BookmarkList({ searchParams }: { searchParams: SearchParams }) {
  const q = await readQuery(searchParams);
  await io();
  const supabase = await createClient();

  // 검색어는 필터 문자열이 아니라 RPC 인자로만 넘긴다 (S-10)
  const { data, error } = q
    ? await supabase.rpc("search_bookmarks", { q })
    : await supabase.from("bookmarks").select("id, url, title, tags, created_at").order("created_at", { ascending: false });

  if (error) {
    console.error("bookmark list failed", error.code);
    return (
      <p role="alert" className="text-red-600">
        문제가 생겼습니다. 잠시 후 다시 시도해 주세요.
      </p>
    );
  }

  const bookmarks = (data ?? []) as Bookmark[];
  const clear = (
    <Link href="/" className="text-blue-600 hover:underline">
      검색 지우기
    </Link>
  );

  if (bookmarks.length === 0) {
    return q ? (
      <p className="flex gap-2">
        <span>&apos;{q}&apos;에 맞는 북마크가 없습니다.</span>
        {clear}
      </p>
    ) : (
      <p className="text-gray-500">아직 북마크가 없습니다. 위에서 첫 북마크를 추가해 보세요.</p>
    );
  }

  return (
    <section className="flex flex-col gap-2">
      {q && (
        <p className="flex gap-2">
          <span>검색어: &apos;{q}&apos;</span>
          {clear}
        </p>
      )}
      <ul className="flex flex-col divide-y divide-gray-200">
        {bookmarks.map((b) => (
          <BookmarkItem key={b.id} bookmark={b} />
        ))}
      </ul>
    </section>
  );
}

function BookmarkItem({ bookmark }: { bookmark: Bookmark }) {
  // S-13: href에 넣기 전에 스킴을 다시 확인한다. 통과하지 못하면 링크 없이 제목만 보여 준다.
  const safe = isSafeHref(bookmark.url);
  return (
    <li className="flex flex-col gap-1 py-2">
      <div className="flex items-start justify-between gap-2">
        {safe ? (
          <a href={bookmark.url} target="_blank" rel="noopener noreferrer" className="break-all text-blue-600 hover:underline">
            {bookmark.title}
          </a>
        ) : (
          <span className="break-all">{bookmark.title}</span>
        )}
        <DeleteButton id={bookmark.id} />
      </div>
      <p className="flex flex-wrap gap-2 text-sm text-gray-500">
        {safe && <span>{new URL(bookmark.url).hostname}</span>}
        {bookmark.tags.map((tag) => (
          <Link key={tag} href={{ pathname: "/", query: { q: tag } }} className="hover:underline">
            #{tag}
          </Link>
        ))}
        <span>{dateFormat.format(new Date(bookmark.created_at))}</span>
      </p>
    </li>
  );
}
