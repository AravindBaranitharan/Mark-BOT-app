# Pusher vs Ably vs Supabase Realtime – Comparison for Your Use Case

This document compares **Pusher**, **Ably**, and **Supabase Realtime** for replacing your SSE streams with a push-based real-time layer. **Priority: pricing**, then ease of integration. All three work with your existing stack (Next.js, Prisma, your own DB).

---

## Your use case (short)

- **What:** Push updates to the frontend when data changes (shoots, deadlines, attendance, todos, clients, pipeline, posting records, activity logs, team, notifications).
- **Backend:** Next.js API routes; you already publish to **Redis pub/sub** on create/update/delete. You’d add a call to the chosen provider (Pusher/Ably/Supabase) in the same places.
- **Frontend:** Replace `EventSource` with the provider’s client; subscribe to channels (e.g. by `teamId`, `userId`, or global); on event, update state or refetch.
- **No DB migration:** You are **not** moving to Supabase’s database; if you pick Supabase, you use **Realtime Broadcast only** (no Postgres changes), which works via REST and their JS client.

---

## 1. Free tier comparison (pricing priority)

| Provider | Free tier name | Messages | Concurrent connections | Notes |
|----------|----------------|----------|-------------------------|--------|
| **Ably** | Free | **6 million / month** | **200** | No credit card; no time limit. 500 msg/sec. |
| **Pusher** | Sandbox | **200,000 / day** (~6M/month) | **100** | Fixed daily cap. |
| **Supabase** | Free (Realtime quota) | **2 million / month** | **200** (peak) | Part of Supabase Free; 2M msgs is the tightest. |

- **Ably:** Largest free message quota (6M/month) and 200 connections. Best free tier if pricing is the main priority.
- **Pusher:** Same order of message volume (~6M/month) but only **100** concurrent connections. If you expect &gt;100 simultaneous connections (e.g. many users with multiple tabs), you’ll hit the limit on free.
- **Supabase:** Same 200 connections as Ably but only **2M messages/month**. For a team with moderate activity (many updates + multiple subscribers), 2M can be used up quickly; free tier is often **not** enough if you want headroom.

**Rough usage (for scale):**

- Assume: 20–50 active users, each with 1–3 “streams” (e.g. dashboard, calendar, team page) → **~30–100 concurrent connections**.
- Messages: each create/update/delete = 1 publish; if 10 clients subscribe to that channel → 1 + 10 = 11 messages. Hundreds of mutations per day × tens of subscribers → **tens of thousands to low hundreds of thousands of messages per month** is typical; more if you have many channels and subscribers.
- So: **Ably free (6M)** and **Pusher free (200k/day)** are usually enough for a small/medium team; **Supabase free (2M)** is tight and may not be enough.

---

## 2. Is the free tier enough for you?

| Provider | Free tier enough? | Why |
|----------|-------------------|-----|
| **Ably** | **Yes, most likely** | 6M msgs/month and 200 connections cover typical small/medium usage with room to spare. |
| **Pusher** | **Maybe** | 200k msgs/day is plenty; **100 concurrent connections** can be the limit if you have many users or many open tabs. |
| **Supabase** | **Often no** | 2M msgs/month is the lowest; with several channels and multiple subscribers per event, you can exceed it. 200 peak connections are fine. |

**Conclusion (pricing-first):** **Ably’s free tier is the most likely to be enough** without paying. Pusher is fine on messages but watch the 100-connection cap. Supabase free is the most likely to run out (messages).

---

## 3. Paid pricing (if you outgrow free)

| Provider | First paid tier | What you get | Overage / usage |
|----------|-----------------|--------------|------------------|
| **Ably** | **$29/month** (Standard) + usage | 10k connections, 10k channels, 2.5k msg/sec | $2.50/M messages; $1/M mins (connections + channels). Pay for what you use. |
| **Pusher** | **$49/month** (Startup) | 1M msgs/day, 500 connections | Fixed; no per-message overage on this plan. |
| **Supabase** | **Pro** (platform plan, ~\$25/month and up) | 5M Realtime msgs, 500 peak connections | $2.50/M msgs, $10/1k peak connections beyond quota. |

- **Ably:** Cheapest entry ($29) and consumption-based; good if usage is variable.
- **Pusher:** Fixed $49 for 1M msgs/day and 500 connections; predictable.
- **Supabase:** You pay for the whole Supabase Pro plan; if you only need Realtime, you’re still paying for the platform. Realtime overage is similar to Ably for messages.

---

## 4. Ease of integration (all three are viable)

- **Pusher:** Very easy. `pusher` (server) + `pusher-js` (client). In API routes: `pusher.trigger(channel, event, data)`. On the client: `new Pusher(key).subscribe(channel).bind(event, callback)`. Channels are string names (e.g. `team-${teamId}`, `shoots`, `attendance`).
- **Ably:** Same idea. `ably` (server) + `ably` (client). Publish in API routes; client subscribes to channel and gets real-time messages. Good docs and SDKs. Slightly more “enterprise” API but still straightforward.
- **Supabase Realtime (Broadcast):** Use **Broadcast** only (no DB). Create a Supabase project, get project URL + anon key. Client: `supabase.channel('name').on('broadcast', { event: 'eventName' }, callback).subscribe()`. Server: POST to Supabase Realtime REST API to send broadcast messages (or use a small server-side Supabase client). Works without Supabase database; you only use the Realtime product.

All three fit a “publish from Next.js API on mutation, subscribe in React” pattern. No clear “hardest” option; Ably and Pusher are often a bit simpler than Supabase if you’re not already on Supabase.

---

## 5. Recommendation (pricing as main priority)

**Preferred choice: Ably**

1. **Best free tier for your use case:** 6M messages/month and 200 concurrent connections. That’s enough for a small/medium team and gives headroom. No credit card, no time limit.
2. **If you outgrow free:** $29/month + usage is the lowest entry and scales with actual usage (messages + connection/channel minutes).
3. **Integration:** Simple server publish + client subscribe; similar effort to Pusher. Works with Next.js and your existing Redis/Prisma stack; you add Ably publish alongside (or instead of) Redis publish for the frontend path.

**Second choice: Pusher**

- Free tier: 200k messages/day (~6M/month) is generous; **100 concurrent connections** may become the limit as you grow.
- Paid: $49/month fixed for 1M msgs/day and 500 connections is predictable.
- Integration is very easy. Pick Pusher if you prefer a fixed monthly price and are sure you’ll stay under 100 connections on free.

**Third for pure pricing: Supabase Realtime**

- Free tier: Only 2M messages/month; for multi-channel, multi-subscriber updates, the free tier is often **not** enough.
- Realtime Broadcast works without Supabase DB (REST + client SDK). If you already use Supabase for something else, Realtime can make sense; if you’re only adding it for this, Ably (or Pusher) is usually better on price and quota.

---

## 6. Summary table (pricing-first)

| Criteria | Ably | Pusher | Supabase Realtime |
|----------|------|--------|-------------------|
| Free messages | **6M / month** | 200k / day (~6M/mo) | 2M / month |
| Free connections | **200** | 100 | 200 |
| Free tier enough? | **Yes, most likely** | Maybe (100 conn limit) | Often no (2M msgs) |
| First paid tier | **$29/mo** + usage | $49/mo fixed | Pro (~\$25+ platform) |
| Integration ease | Easy | Easy | Easy (Broadcast only) |
| **Recommendation** | **Best value (free + paid)** | Good if &lt;100 conn | Use if already on Supabase |

**Implementation:** See **[ABLY_INTEGRATION_PLAN.md](./ABLY_INTEGRATION_PLAN.md)** for the full integration plan (phases, channel naming, server/client changes, polling vs Ably, cost).

**Bottom line:** With **pricing as the main priority**, **Ably** is the best fit: strongest free tier (6M msgs, 200 connections), and the cheapest paid entry ($29/mo) if you need more. Pusher is a solid second; Supabase Realtime is better when you’re already using Supabase or need its ecosystem.
