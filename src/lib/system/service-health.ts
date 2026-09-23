import { AWS_S3_BUCKET, checkS3Bucket } from "@/lib/s3";
import { getRedisClient } from "@/lib/pubsub";
import { getAblyRest } from "@/lib/realtime";

export type ServiceState = "online" | "offline" | "not_configured";

export interface ServiceHealth {
  id: "s3" | "redis" | "email" | "ably";
  label: string;
  state: ServiceState;
  detail: string;
  latencyMs?: number;
}

const CHECK_TIMEOUT_MS = 5000;

function withTimeout<T>(promise: Promise<T>, ms = CHECK_TIMEOUT_MS): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`Timed out after ${ms / 1000}s`)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

function errorMessage(err: unknown): string {
  if (err && typeof err === "object") {
    const e = err as { name?: string; message?: string };
    if (e.name === "Forbidden" || e.name === "AccessDenied") return "Access denied — check IAM permissions";
    if (e.name === "NotFound" || e.name === "NoSuchBucket") return "Bucket not found";
    if (e.name === "InvalidAccessKeyId" || e.name === "SignatureDoesNotMatch") return "Invalid AWS credentials";
    if (e.message) return e.message;
    if (e.name) return e.name;
  }
  return "Unknown error";
}

/** Runs a probe, timing it and mapping success/failure onto online/offline. */
async function probe(
  base: Pick<ServiceHealth, "id" | "label">,
  run: () => Promise<string>,
): Promise<ServiceHealth> {
  const started = Date.now();
  try {
    const detail = await withTimeout(run());
    return { ...base, state: "online", detail, latencyMs: Date.now() - started };
  } catch (err) {
    return { ...base, state: "offline", detail: errorMessage(err), latencyMs: Date.now() - started };
  }
}

function notConfigured(base: Pick<ServiceHealth, "id" | "label">, detail: string): ServiceHealth {
  return { ...base, state: "not_configured", detail };
}

function checkS3(): Promise<ServiceHealth> {
  const base = { id: "s3", label: "AWS S3" } as const;
  const region = process.env.AWS_REGION || "ap-south-1";
  if (!process.env.AWS_ACCESS_KEY_ID || !process.env.AWS_SECRET_ACCESS_KEY || !AWS_S3_BUCKET) {
    return Promise.resolve(notConfigured(base, "AWS credentials or bucket name missing"));
  }
  return probe(base, async () => {
    await checkS3Bucket();
    return `Bucket: ${AWS_S3_BUCKET} · ${region}`;
  });
}

function checkRedis(): Promise<ServiceHealth> {
  const base = { id: "redis", label: "Redis" } as const;
  if (!process.env.REDIS_URL) {
    return Promise.resolve(notConfigured(base, "REDIS_URL not set — caching and pub/sub disabled"));
  }
  return probe(base, async () => {
    const reply = await getRedisClient().ping();
    if (reply !== "PONG") throw new Error(`Unexpected reply: ${reply}`);
    return "Caching + pub/sub reachable";
  });
}

function checkEmail(): Promise<ServiceHealth> {
  const base = { id: "email", label: "Email (Resend)" } as const;
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    return Promise.resolve(notConfigured(base, "RESEND_API_KEY not set — emails are skipped"));
  }
  return probe(base, async () => {
    // Read-only call that sends nothing. A send-only key is rejected here with
    // 401 "restricted_api_key", which still proves the key itself is valid.
    const res = await fetch("https://api.resend.com/domains", {
      headers: { Authorization: `Bearer ${apiKey}` },
      cache: "no-store",
      signal: AbortSignal.timeout(CHECK_TIMEOUT_MS),
    });
    if (res.ok) return "Transactional emails via resend.com";
    const body = await res.json().catch(() => null);
    if (res.status === 401 && body?.name === "restricted_api_key") {
      return "Transactional emails via resend.com (send-only key)";
    }
    throw new Error(
      res.status === 401 || res.status === 403
        ? "API key rejected by Resend"
        : `Resend responded with HTTP ${res.status}`,
    );
  });
}

function checkAbly(): Promise<ServiceHealth> {
  const base = { id: "ably", label: "Ably" } as const;
  const rest = getAblyRest();
  if (!rest) {
    return Promise.resolve(notConfigured(base, "ABLY_API_KEY not set — real-time updates disabled"));
  }
  return probe(base, async () => {
    // Unlike rest.time(), requesting a token round-trips to Ably with the key,
    // so an invalid or revoked key shows up as offline.
    await rest.auth.requestToken({ ttl: 60_000 });
    return "Real-time notifications reachable";
  });
}

export async function checkServiceHealth(): Promise<ServiceHealth[]> {
  return Promise.all([checkS3(), checkRedis(), checkEmail(), checkAbly()]);
}
