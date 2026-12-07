// bookmarks 테이블과 search_bookmarks (DATA_MODEL §3, §4, §6). 앱을 거치지 않고 Supabase API를 직접 부른다.
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { normalizeTags } from "../../src/lib/validation"; // vitest.db.config.ts 에는 @ 별칭이 없다
import { signedInClient } from "../helpers/db";
import { env, SEED_USERS } from "../helpers/seed";
import {
  INVALID_TAGS,
  INVALID_TITLES,
  INVALID_URLS,
  TAG_NORMALIZATION,
  VALID_TAGS,
  VALID_TITLES,
  VALID_URLS,
} from "../unit/validation-cases";

const PERMISSION_DENIED = "42501"; // 권한 없음, RLS with check 위반
const CHECK_VIOLATION = "23514";

const noSession = { auth: { persistSession: false, autoRefreshToken: false } };
const url = env("NEXT_PUBLIC_SUPABASE_URL");
const anonClient = () => createClient(url, env("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"), noSession);
// 테스트 준비와 확인용 (RLS 우회). 공격자 경로가 아니다.
const service = createClient(url, env("SUPABASE_SECRET_KEY"), noSession);

// 이 실행에서 만든 행만 구분하고 끝나면 지운다
const RUN = crypto.randomUUID().slice(0, 8);
const created: string[] = [];

type Row = { id: string; user_id: string; url: string; title: string; tags: string[] };

async function seedBookmark(userId: string, fields: Partial<Row> = {}): Promise<Row> {
  const { data, error } = await service
    .from("bookmarks")
    .insert({ user_id: userId, url: "https://example.com", title: `${RUN} seed`, tags: [], ...fields })
    .select()
    .single();
  if (error) throw error;
  created.push(data.id);
  return data;
}

async function exists(id: string): Promise<boolean> {
  const { data, error } = await service.from("bookmarks").select("id").eq("id", id);
  if (error) throw error;
  return data.length === 1;
}

async function insertAs(client: SupabaseClient, fields: Partial<Row>) {
  const result = await client
    .from("bookmarks")
    .insert({ url: "https://example.com", title: `${RUN} insert`, tags: [], ...fields })
    .select()
    .maybeSingle();
  if (result.data) created.push(result.data.id);
  return result;
}

afterAll(async () => {
  if (created.length) await service.from("bookmarks").delete().in("id", created);
});

describe("[FR-2] 승인된 사용자는 북마크를 추가하고 읽는다", () => {
  test("[FR-2][NFR-7] alice가 추가한 북마크는 alice 소유로 저장되고 alice가 읽을 수 있다", async () => {
    const alice = await signedInClient("alice");
    const { data, error } = await insertAs(alice, { title: `${RUN} 내 북마크`, tags: ["react"] });
    expect(error).toBeNull();
    expect(data?.user_id).toBe(SEED_USERS.alice.id);

    const { data: read } = await alice.from("bookmarks").select("id").eq("id", data!.id);
    expect(read).toEqual([{ id: data!.id }]);
  });
});

describe("[S-11] DB CHECK는 앱 검증과 같은 케이스로 거부한다", () => {
  let alice: SupabaseClient;
  beforeAll(async () => {
    alice = await signedInClient("alice");
  });

  test.each(Object.entries(VALID_URLS))("[NFR-1][S-11] URL 허용: %s", async (_, value) => {
    expect((await insertAs(alice, { url: value })).error).toBeNull();
  });

  test.each(Object.entries(INVALID_URLS))("[NFR-1][S-11] URL 거부: %s", async (_, value) => {
    expect((await insertAs(alice, { url: value })).error?.code).toBe(CHECK_VIOLATION);
  });

  test.each(Object.entries(VALID_TITLES))("[FR-2][S-11] 제목 허용: %s", async (_, value) => {
    expect((await insertAs(alice, { title: value })).error).toBeNull();
  });

  test.each(Object.entries(INVALID_TITLES))("[FR-2][S-11] 제목 거부: %s", async (_, value) => {
    expect((await insertAs(alice, { title: value })).error?.code).toBe(CHECK_VIOLATION);
  });

  test.each(Object.entries(VALID_TAGS))("[FR-3][S-11] 태그 허용: %s", async (_, value) => {
    expect((await insertAs(alice, { tags: value })).error).toBeNull();
  });

  test.each(Object.entries(INVALID_TAGS))("[FR-3][S-11] 태그 거부: %s", async (_, value) => {
    expect((await insertAs(alice, { tags: value })).error?.code).toBe(CHECK_VIOLATION);
  });

  test("[FR-3][S-11] 태그에 null 원소가 있으면 거부된다", async () => {
    expect((await insertAs(alice, { tags: [null as unknown as string] })).error?.code).toBe(CHECK_VIOLATION);
  });

  test.each(Object.entries(TAG_NORMALIZATION))("[FR-3] 정규화한 태그는 저장된다: %s", async (_, { input }) => {
    const { data, error } = await insertAs(alice, { tags: normalizeTags(input) });
    expect(error).toBeNull();
    expect(data?.tags).toEqual(normalizeTags(input));
  });
});

describe("[NFR-4] 승인되지 않은 사용자는 자기 북마크도 다룰 수 없다", () => {
  // pending(carol), revoked(dave) 는 시드 사용자, rejected 는 새로 가입시킨 뒤 상태를 바꾼다
  const cases: [string, () => Promise<{ client: SupabaseClient; id: string }>][] = [
    ["pending", async () => ({ client: await signedInClient("carol"), id: SEED_USERS.carol.id })],
    ["revoked", async () => ({ client: await signedInClient("dave"), id: SEED_USERS.dave.id })],
    [
      "rejected",
      async () => {
        const client = anonClient();
        const { data, error } = await client.auth.signUp({
          email: `t020-${crypto.randomUUID()}@example.com`,
          password: "local-test-password",
        });
        if (error) throw error;
        const id = data.user!.id;
        const { error: updateError } = await service.from("profiles").update({ status: "rejected" }).eq("id", id);
        if (updateError) throw updateError;
        return { client, id };
      },
    ],
  ];

  test.each(cases)("[NFR-4] %s 사용자는 자기 북마크를 읽기·추가·삭제할 수 없다", async (_, setup) => {
    const { client, id } = await setup();
    const own = await seedBookmark(id, { title: `${RUN} 미승인 사용자의 북마크` });

    const read = await client.from("bookmarks").select("id");
    expect(read.data).toEqual([]);

    const search = await client.rpc("search_bookmarks", { q: RUN });
    expect(search.data).toEqual([]);

    const insert = await insertAs(client, {});
    expect(insert.error?.code).toBe(PERMISSION_DENIED);

    await client.from("bookmarks").delete().eq("id", own.id);
    expect(await exists(own.id)).toBe(true);
  });

  test("[NFR-4] 로그인하지 않은 요청은 bookmarks를 읽기·추가하거나 검색할 수 없다", async () => {
    const anon = anonClient();
    expect((await anon.from("bookmarks").select("id")).error?.code).toBe(PERMISSION_DENIED);
    expect((await insertAs(anon, { user_id: SEED_USERS.alice.id })).error?.code).toBe(PERMISSION_DENIED);
    expect((await anon.rpc("search_bookmarks", { q: RUN })).error?.code).toBe(PERMISSION_DENIED);
  });

  test("[NFR-4] 로그인하지 않은 요청은 is_approved, tags_are_valid 함수를 실행할 수 없다", async () => {
    const anon = anonClient();
    expect((await anon.rpc("is_approved")).error?.code).toBe(PERMISSION_DENIED);
    expect((await anon.rpc("tags_are_valid", { tags: ["react"] })).error?.code).toBe(PERMISSION_DENIED);
  });
});

describe("[NFR-7] 승인된 사용자도 남의 북마크에는 접근할 수 없다", () => {
  test("[NFR-7] alice는 bob의 북마크를 읽을 수 없다", async () => {
    const bobs = await seedBookmark(SEED_USERS.bob.id);
    const alice = await signedInClient("alice");
    const { data, error } = await alice.from("bookmarks").select("id").eq("id", bobs.id);
    expect(error).toBeNull();
    expect(data).toEqual([]);
  });

  test("[NFR-7] alice는 bob의 북마크를 삭제할 수 없다", async () => {
    const bobs = await seedBookmark(SEED_USERS.bob.id);
    const alice = await signedInClient("alice");
    await alice.from("bookmarks").delete().eq("id", bobs.id);
    expect(await exists(bobs.id)).toBe(true);
  });

  test("[NFR-7] alice는 user_id를 bob으로 지정해 추가할 수 없다", async () => {
    const alice = await signedInClient("alice");
    const { error } = await insertAs(alice, { user_id: SEED_USERS.bob.id });
    expect(error?.code).toBe(PERMISSION_DENIED);
  });

  test("[NFR-7] alice는 user_id를 자기 것으로 지정해도 추가할 수 없다 (url, title, tags만 넣을 수 있다)", async () => {
    const alice = await signedInClient("alice");
    const { error } = await insertAs(alice, { user_id: SEED_USERS.alice.id });
    expect(error?.code).toBe(PERMISSION_DENIED);
  });

  test("[S-7] alice는 created_at을 지정해 추가할 수 없다", async () => {
    const alice = await signedInClient("alice");
    const { error } = await insertAs(alice, { created_at: "2999-01-01T00:00:00Z" } as Partial<Row>);
    expect(error?.code).toBe(PERMISSION_DENIED);
  });

  test("[NFR-7] alice는 자기 북마크를 삭제할 수 있다", async () => {
    const own = await seedBookmark(SEED_USERS.alice.id);
    const alice = await signedInClient("alice");
    const { error } = await alice.from("bookmarks").delete().eq("id", own.id);
    expect(error).toBeNull();
    expect(await exists(own.id)).toBe(false);
  });

  test("[NFR-7] 북마크 수정(update)은 자기 것이라도 막힌다", async () => {
    const own = await seedBookmark(SEED_USERS.alice.id);
    const alice = await signedInClient("alice");
    const { error } = await alice.from("bookmarks").update({ user_id: SEED_USERS.bob.id }).eq("id", own.id);
    expect(error?.code).toBe(PERMISSION_DENIED);
  });

  test("[NFR-7] search_bookmarks는 본인 북마크만 돌려준다", async () => {
    const own = await seedBookmark(SEED_USERS.alice.id, { title: `${RUN} 격리 검색`, tags: [`iso-${RUN}`] });
    const bobs = await seedBookmark(SEED_USERS.bob.id, { title: `${RUN} 격리 검색`, tags: [`iso-${RUN}`] });
    const alice = await signedInClient("alice");

    for (const q of [`${RUN} 격리`, `iso-${RUN}`]) {
      const { data, error } = await alice.rpc("search_bookmarks", { q });
      expect(error).toBeNull();
      const ids = (data as Row[]).map((r) => r.id);
      expect(ids, q).toContain(own.id);
      expect(ids, q).not.toContain(bobs.id);
    }
  });
});

describe("[FR-5] search_bookmarks", () => {
  async function search(q: string): Promise<string[]> {
    const alice = await signedInClient("alice");
    const { data, error } = await alice.rpc("search_bookmarks", { q });
    if (error) throw error;
    return (data as Row[]).map((r) => r.id);
  }
  const alice = SEED_USERS.alice.id;

  test("[FR-5] 제목은 대소문자 구분 없이 부분 일치로 찾는다", async () => {
    const hit = await seedBookmark(alice, { title: `${RUN} Learning REACT Hooks` });
    const miss = await seedBookmark(alice, { title: `${RUN} Vue 입문` });
    const ids = await search(`${RUN} learning react`);
    expect(ids).toContain(hit.id);
    expect(ids).not.toContain(miss.id);
  });

  test("[FR-5] 태그는 정규화한 검색어와 정확히 일치할 때만 찾는다", async () => {
    const tag = `tag-${RUN}`;
    const hit = await seedBookmark(alice, { title: "태그만 맞는 북마크", tags: [tag] });
    const partial = await seedBookmark(alice, { title: "태그 일부만 맞는 북마크", tags: [`${tag}-extra`] });

    const ids = await search(`  ${tag.toUpperCase()} `);
    expect(ids).toContain(hit.id);
    expect(ids).not.toContain(partial.id);
  });

  test("[FR-5] 검색 결과는 최신순이다", async () => {
    const older = await seedBookmark(alice, { title: `${RUN} 순서`, created_at: "2020-01-01T00:00:00Z" } as Partial<Row>);
    const newer = await seedBookmark(alice, { title: `${RUN} 순서`, created_at: "2021-01-01T00:00:00Z" } as Partial<Row>);
    const ids = (await search(`${RUN} 순서`)).filter((id) => id === older.id || id === newer.id);
    expect(ids).toEqual([newer.id, older.id]);
  });

  test("[FR-5] 검색어 %는 모든 제목이 아니라 %가 들어간 제목만 찾는다", async () => {
    const hit = await seedBookmark(alice, { title: `${RUN} 100% 완료` });
    const miss = await seedBookmark(alice, { title: `${RUN} 퍼센트 없음` });
    const ids = await search("%");
    expect(ids).toContain(hit.id);
    expect(ids).not.toContain(miss.id);
  });

  test("[FR-5] 검색어 _는 아무 한 글자가 아니라 _ 자체만 찾는다", async () => {
    const hit = await seedBookmark(alice, { title: `${RUN} snake_case` });
    const miss = await seedBookmark(alice, { title: `${RUN} snakeXcase` });
    const ids = await search("snake_case");
    expect(ids).toContain(hit.id);
    expect(ids).not.toContain(miss.id);
  });

  test("[FR-5] 검색어의 \\도 일반 문자로 찾는다", async () => {
    const hit = await seedBookmark(alice, { title: `${RUN} C:\\temp` });
    const miss = await seedBookmark(alice, { title: `${RUN} C:temp` });
    const ids = await search(":\\t");
    expect(ids).toContain(hit.id);
    expect(ids).not.toContain(miss.id);
  });
});
