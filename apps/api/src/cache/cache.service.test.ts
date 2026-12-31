import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type IORedis from "ioredis";
import { CacheService } from "./cache.service";

function fakeRedis(store: Map<string, string>, opts: { failing?: boolean } = {}) {
  return {
    get: async (key: string) => {
      if (opts.failing) throw new Error("redis down");
      return store.get(key) ?? null;
    },
    set: async (key: string, value: string) => {
      if (opts.failing) throw new Error("redis down");
      store.set(key, value);
      return "OK";
    },
    del: async (key: string) => {
      store.delete(key);
      return 1;
    },
  } as unknown as IORedis;
}

describe("CacheService.wrap", () => {
  it("runs the loader on a miss and caches the result", async () => {
    const store = new Map<string, string>();
    const cache = new CacheService(fakeRedis(store));
    let calls = 0;
    const loader = async () => {
      calls += 1;
      return { n: 42 };
    };

    const first = await cache.wrap("k", 30, loader);
    assert.deepEqual(first, { n: 42 });
    assert.equal(calls, 1);
    assert.equal(store.get("k"), JSON.stringify({ n: 42 }));
  });

  it("returns the cached value on a hit without calling the loader", async () => {
    const store = new Map<string, string>([["k", JSON.stringify({ n: 7 })]]);
    const cache = new CacheService(fakeRedis(store));
    let calls = 0;
    const value = await cache.wrap("k", 30, async () => {
      calls += 1;
      return { n: 0 };
    });
    assert.deepEqual(value, { n: 7 });
    assert.equal(calls, 0);
  });

  it("falls back to the loader when Redis errors (fail-open)", async () => {
    const cache = new CacheService(fakeRedis(new Map(), { failing: true }));
    let calls = 0;
    const value = await cache.wrap("k", 30, async () => {
      calls += 1;
      return "live";
    });
    assert.equal(value, "live");
    assert.equal(calls, 1);
  });
});
