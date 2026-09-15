import type Redis from "ioredis";
import type { Ratelimit } from "@upstash/ratelimit";

/**
 * @upstash/ratelimit talks to Redis exclusively through Lua scripts, calling
 * `redis.eval(script, keys, args)` / `redis.evalsha(hash, keys, args)` (and falling
 * back from evalsha to eval on a NOSCRIPT miss — see @upstash/ratelimit's src/hash.ts).
 * `get`/`set` are part of its client type but are not on the hot path for the
 * sliding-window limiter we use.
 *
 * @upstash/redis (the official client) exposes those same method names but with an
 * HTTP/REST transport. ioredis exposes `eval`/`evalsha` too, just with the raw RESP
 * calling convention (`numkeys` + flattened key/arg list) instead of separate
 * `keys`/`args` arrays. This adapter bridges the two so the existing ioredis
 * connection (see `@/lib/pubsub`) can back a Ratelimit instance without needing a
 * separate Upstash REST endpoint.
 */
type RatelimitRedis = ConstructorParameters<typeof Ratelimit>[0]["redis"];

export function createIoredisRatelimitAdapter(client: Redis): RatelimitRedis {
  const adapter = {
    get: (key: string) => client.get(key),
    set: (key: string, value: unknown) => client.set(key, String(value)),
    eval: (script: string, keys: string[], args: unknown[]) =>
      client.eval(script, keys.length, ...keys, ...(args as (string | number)[])),
    evalsha: (sha1: string, keys: string[], args: unknown[]) =>
      client.evalsha(sha1, keys.length, ...keys, ...(args as (string | number)[])),
  };

  // Cast through unknown: @upstash/ratelimit's declared `redis` type is generated
  // from @upstash/redis's generic, overloaded `get`/`set` signatures, which a plain
  // ioredis-backed object can't match structurally. The methods above implement the
  // subset of behavior @upstash/ratelimit actually calls at runtime.
  return adapter as unknown as RatelimitRedis;
}
