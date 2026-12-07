# Third-Party Service Integration Guide (`wa-sender` WhatsApp Messaging API)

> **Self-Contained AI / Developer Handoff Spec (`spec_version: "1.0"`).**  
> Give this entire document to your backend developer or AI coding agent to implement outbound WhatsApp messaging (`POST /v1/send`), status polling (`GET /v1/status/{job_id}`), and verified webhook ingestion (`POST <YOUR_WEBHOOK_URL>`).

---

## 1. Base Configuration & Credentials Required

Ask the `wa-sender` server administrator for these **4 values**:

| Value | Description | Where Used |
| --- | --- | --- |
| **`WA_SENDER_BASE_URL`** | HTTPS base URL (for example `https://wa-send.example.com`) | Prefix for all API calls |
| **`WA_SENDER_API_KEY`** | High-entropy secret Bearer token (`>= 32` chars) | `Authorization: Bearer <token>` on every API request |
| **`WA_SENDER_WEBHOOK_SECRET`** | High-entropy HMAC-SHA256 secret (`>= 32` chars) | Verifying `X-WA-Sender-Signature` on incoming webhooks |
| **Webhook URL registration** | Your public HTTPS `POST` URL (given by you to the `wa-sender` admin) | Where `wa-sender` delivers status & session webhooks |

### Security Rules
- Always use `https://` (`TLS >= 1.2`). Plain `http://` is redirected or rejected.
- Never log `WA_SENDER_API_KEY`, `WA_SENDER_WEBHOOK_SECRET`, recipient phone numbers (`to`), or OTP/message `text` in application logs.
- Never parse and re-stringify JSON before verifying the webhook HMAC signature — always verify against the **exact raw UTF-8 request body bytes**.

---

## 2. Complete Endpoint Inventory

| Method & Path | Auth | Purpose | Publicly Accessible? |
| --- | --- | --- | --- |
| `POST /v1/send` | Bearer token | Queue a WhatsApp message (`otp` or `service`) | **Yes** |
| `GET /v1/status/{job_id}` | Bearer token | Fetch current delivery status for a job | **Yes** |
| `GET /healthz` | None | Basic process liveness check (`200 OK`) | **Yes** |
| `GET /readyz` | — | Internal readiness check | **No (`403 Forbidden` via proxy)** |
| `GET /metrics` | — | Internal Prometheus telemetry | **No (`403 Forbidden` via proxy)** |

> Only `/v1/send`, `/v1/status/{job_id}`, and `/healthz` are exposed externally. Rely on incoming `session.*` webhooks and `503` responses on `/v1/send` to detect WhatsApp disconnects.

---

## 3. Send a WhatsApp Message — `POST /v1/send`

Enqueues a WhatsApp OTP or transactional service message. Sending happens asynchronously with humanized pacing (messages do **not** block waiting for WhatsApp network receipts).

### Request Headers

| Header | Required | Value / Format | Explanation |
| --- | --- | --- | --- |
| `Authorization` | **Yes** | `Bearer <WA_SENDER_API_KEY>` | Constant-time verified API key |
| `Content-Type` | **Yes** | `application/json` | JSON payload |
| `Idempotency-Key` | **Recommended** | Unique per logical message (e.g. `order-1042-otp-1`) | Prevents duplicate WhatsApp sends when retrying after timeouts/5xx. Reusing the same key with the **exact same payload** returns the existing `job_id`; reusing it with a **different payload** returns `409 Conflict`. (Stored up to 1 hour by default.) |

### Request Body Keys (Strict JSON — unknown fields are rejected with `400`)

| Key | Type | Required | Rules & Validation | Purpose |
| --- | --- | --- | --- | --- |
| `to` | `string` | **Yes** | Full international phone number with country code (**8 to 15 digits** after normalization; formatting characters like `+` or spaces are stripped cleanly; leading `0` or `00` is rejected; bare 10-digit national numbers are rejected unless server configured `DEFAULT_COUNTRY_CODE`). Example: `"919876543210"`. | Recipient WhatsApp phone number. |
| `kind` | `string` | **Yes** | Must be `"otp"` or `"service"`. | Selects lane priority, TTL, policy rules, and humanized pacing:<br>- `"otp"`: highest priority, short humanized pauses, expires if older than `OTP_TTL` (default `2m`) before send, exempt from active hours & daily cap, routes to SMS fallback if configured and WhatsApp is unavailable.<br>- `"service"`: transactional notifications, subject to active hours (default `08:00`–`21:00 Asia/Kolkata`), daily cap (default `20/day`, raised via warm-up), opt-out list (`STOP`/`UNSUBSCRIBE`), and full humanized pauses. |
| `text` | `string` | **Yes** | `1` to `1024` Unicode characters (`MAX_TEXT_CHARS`). Must not be whitespace-only. Control characters (except `\t`, `\n`, `\r`) and Unicode bidirectional override/isolate characters are rejected. | Exact WhatsApp message body sent to the recipient. Never stored in status responses or webhooks, and wiped from OTP rows upon reaching a terminal state. |
| `client_ref` | `string` | **No** | `1` to `64` visible ASCII characters (`0x21`–`0x7e`; **no spaces, tabs, newlines, or control chars**). | Caller correlation ID (such as your order ID, request UUID, or user-event token). Echoed in `GET /v1/status/{job_id}` and every `message.*` webhook payload, and included in `Idempotency-Key` fingerprinting. Do **not** put phone numbers or sensitive PII in `client_ref`. |

### Success Response (`202 Accepted`)

```json
{
  "job_id": "job_01j...",
  "session_id": "default",
  "status": "queued"
}
```

| Response Key | Type | Explanation |
| --- | --- | --- |
| `job_id` | `string` | Unique identifier (`job_` + 26 lowercase base32 chars). Store this paired with your `client_ref`. |
| `session_id` | `string` | Public WhatsApp session identifier (`WA_PUBLIC_SESSION_ID`, currently `"default"`). Always store this too if you want seamless forward compatibility with future multi-tenant setups. |
| `status` | `string` | `"queued"` for a newly accepted job, or the existing job's current status if `Idempotency-Key` matched an earlier request. |

### Error Responses (`POST /v1/send`)

All errors return JSON: `{"error": "<fixed safe message>"}`.

| HTTP Status | Meaning | Should Your Client Retry? |
| --- | --- | --- |
| **`400 Bad Request`** | Malformed JSON, unknown field, invalid `to`, bad `kind`, empty/invalid `text`, or invalid `client_ref`. | **No** — fix payload bug before retrying. |
| **`401 Unauthorized`** | Missing or invalid `Authorization: Bearer ...` token (`WWW-Authenticate` header set). | **No** — check `WA_SENDER_API_KEY`. |
| **`409 Conflict`** | `Idempotency-Key` was already used with a **different** request body (`to`, `kind`, `text`, or `client_ref`), OR an identical first request is still being committed right now. | If in-progress conflict: brief retry after 200ms–500ms. If payload mismatch: **No** (use a new `Idempotency-Key`). |
| **`413 Payload Too Large`** | Request body exceeds `16 KiB` (app) / `32 KiB` (proxy). | **No**. |
| **`422 Unprocessable Entity`** | Rejected by sending policy (e.g., recipient previously sent `STOP` / `UNSUBSCRIBE` on WhatsApp for `"service"` lane). | **No** — honor opt-out. |
| **`429 Too Many Requests`** | Either per-caller API rate limit exceeded (default `60 req/min`, burst `20`) **or** per-recipient cooldown active (default `30s` OTP, `60s` service). Read **`Retry-After`** header (integer seconds). | **Yes**, wait at least `Retry-After` seconds (keep same `Idempotency-Key`). |
| **`503 Service Unavailable`** | WhatsApp session temporarily disconnected, bounded lane queue full (default `2000`), or transient DB store issue. Read **`Retry-After`** header when present. | **Yes**, backoff retry with same `Idempotency-Key`. |

---

## 4. Poll Message Status — `GET /v1/status/{job_id}`

Fallback polling endpoint to inspect a job's current state (useful alongside webhooks for reconciliation).

### Request
- **URL:** `GET <WA_SENDER_BASE_URL>/v1/status/{job_id}` (`job_id` must match `^job_[a-z2-7]{26}$`; invalid IDs return `404` without echoing input)
- **Header:** `Authorization: Bearer <WA_SENDER_API_KEY>`

### Success Response (`200 OK`)

```json
{
  "job_id": "job_01j...",
  "session_id": "default",
  "client_ref": "login-req-1001",
  "kind": "otp",
  "status": "delivered",
  "created_at": "2026-12-07T03:36:19Z",
  "updated_at": "2026-12-07T03:36:51Z"
}
```

| Key | Type | Explanation |
| --- | --- | --- |
| `job_id` | `string` | Job ID returned by `POST /v1/send`. |
| `session_id` | `string` | Public session identifier. |
| `client_ref` | `string` (optional) | Omitted if not provided on `POST /v1/send`. |
| `kind` | `string` | `"otp"` or `"service"`. |
| `status` | `string` | Current status in the lifecycle table below. |
| `created_at` | `string` (RFC3339 UTC) | Time the job was created. |
| `updated_at` | `string` (RFC3339 UTC) | Time of the last status update. |

*(For privacy, `to` and `text` are never included in `GET /v1/status/{job_id}`.)*

### Complete Job Status Values

| `status` | Terminal? | Meaning |
| --- | --- | --- |
| `queued` | No | Accepted into durable queue; waiting for worker / active hours / cooldown. |
| `sending` | No | Worker claimed job and is executing humanized delay / WhatsApp send. |
| `sent` | No | Accepted by WhatsApp servers (message ID assigned). Receipts can advance it further. |
| `delivered` | No | Recipient device acknowledged delivery (`sent` → `delivered`). |
| `read` | Yes | Recipient opened/read the message (`delivered` → `read`). |
| `fallback_sent` | Yes | Delivered via configured SMS fallback (e.g. circuit breaker open or number not on WhatsApp). |
| `expired` | Yes | OTP exceeded `OTP_TTL` before dispatch and was discarded cleanly without sending. |
| `unknown` | Yes | Service crashed mid-send during an OTP attempt; OTP is **never** auto-resent to avoid duplicate codes. |
| `failed` | Yes | Permanent non-retryable rejection (e.g., invalid/unregistered number with no SMS fallback, recipient opted out before send, banned/logged-out policy rejection). |
| `dead_letter` | Yes | Exhausted transient retry attempts (`MAX_SEND_ATTEMPTS`, default `3`). |

---

## 5. Health Endpoint — `GET /healthz`

- **URL:** `GET <WA_SENDER_BASE_URL>/healthz` (no auth required)
- **Response:** `200 OK` when the `wa-sender` HTTP process is alive. (Note: WhatsApp connection status is reported asynchronously via `session.*` webhooks rather than `/readyz`, which is intentionally `403` publicly.)

---

## 6. Outbound Webhooks Specification (`spec_version: "1.0"`)

Whenever a message transitions status or the WhatsApp session changes connection state, `wa-sender` sends an asynchronous `POST` request with JSON body to your configured HTTPS webhook endpoint.

### Delivery & Retry Guarantees
- **Transactional durability:** Webhook events are written to Postgres `webhook_deliveries` in the exact same transaction as job state changes — events survive restarts.
- **Non-blocking:** Slow or down webhook servers never stall WhatsApp message delivery.
- **Timeout & Redirects:** Each webhook attempt times out after **`5s`**. Redirects (`3xx`) are **refused** (your URL must respond directly without redirects).
- **Success criteria:** Respond with any HTTP **`2xx`** (`200`–`299`) within 5 seconds. Anything else triggers retry.
- **Retries:** Up to **`8` attempts** with exponential backoff (`5s`, `10s`, `20s`, `40s`, `80s`, `160s`, `320s`, capped at `10m`) before becoming `dead_letter`.
- **Network constraints (SSRF guard):** Your webhook hostname must resolve to a **public IP address** (loopback/private/link-local IPs are blocked at dial time outside dev mode).

### Incoming Webhook HTTP Headers

| Header | Example | Explanation |
| --- | --- | --- |
| `Content-Type` | `application/json` | UTF-8 JSON body |
| `X-WA-Event-ID` | `evt_abcdefghijklmnopqrstuvwx22` | Unique 128-bit random event ID. Use this as an idempotency key in your DB to ignore retried deliveries. |
| `X-WA-Timestamp` | `1796608800` | Unix epoch seconds when this HTTP attempt was signed. |
| `X-WA-Sender-Signature` | `t=1796608800,v1=3a7f...` | Replay-protected HMAC-SHA256 signature (`t` = Unix timestamp, `v1` = lowercase hex digest). |

### Signature Verification Algorithm (Mandatory)

1. Parse `X-WA-Sender-Signature` header by splitting on `,` to read `t=<timestamp>` and `v1=<hex_sig>`. (Confirm `t` matches `X-WA-Timestamp` if checking both.)
2. Check replay freshness: reject if `abs(current_unix_seconds - int(t)) > 300` (5 minutes).
3. Compute expected HMAC:
   ```text
   signed_string = t + "." + raw_request_body_utf8_bytes
   expected_hex  = hex_lowercase(HMAC_SHA256(key = WA_SENDER_WEBHOOK_SECRET, message = signed_string))
   ```
4. Compare `expected_hex` and `v1` using **constant-time equality** (`crypto.timingSafeEqual` / `hmac.compare_digest` / `hmac.Equal`).
5. Deduplicate using `X-WA-Event-ID` (or `event_id` in JSON) so retries do not re-run side effects.
6. Return `200 OK` immediately (process downstream work asynchronously if slow).

---

### Webhook Payload Envelope (`spec_version: "1.0"`)

Every webhook request has this top-level JSON structure:

| Top-Level Key | Type | Description |
| --- | --- | --- |
| `spec_version` | `string` | Always `"1.0"` for this contract. |
| `event_id` | `string` | Same unique `evt_...` ID as `X-WA-Event-ID`. |
| `event_type` | `string` | Event name: either `message.*` or `session.*`. |
| `occurred_at` | `string` | RFC3339 UTC timestamp when the transition occurred. |
| `session_id` | `string` | Public session identifier (`"default"` in single-session mode). Store alongside `job_id`. |
| `data` | `object` | Event-specific payload (`MessageData` for `message.*`, `SessionData` for `session.*`). |

---

### A. Message Status Webhooks (`message.*`)

**Canonical `event_type` values:**
- `message.queued`
- `message.sent`
- `message.delivered`
- `message.read`
- `message.fallback_sent`
- `message.failed`
- `message.expired`
- `message.unknown`
- `message.dead_letter`

*(Note: A normal successful WhatsApp send produces sequential webhooks: `message.queued` → `message.sent` → `message.delivered` → `message.read`.)*

**Example payload:**
```json
{
  "spec_version": "1.0",
  "event_id": "evt_bvm73inbnp36c4gfyqshcjjhca",
  "event_type": "message.delivered",
  "occurred_at": "2026-12-07T03:36:46Z",
  "session_id": "default",
  "data": {
    "job_id": "job_frmrjy4haausptrhfxut6lpyci",
    "client_ref": "login-req-1001",
    "kind": "otp",
    "status": "delivered",
    "reason": "",
    "attempt": 1
  }
}
```

**`data` keys for `message.*`:**

| Key | Type | Description |
| --- | --- | --- |
| `job_id` | `string` | Matches `job_id` returned by `POST /v1/send`. |
| `client_ref` | `string` (optional) | Correlation ID supplied by your backend on `POST /v1/send` (omitted if empty). |
| `kind` | `string` | `"otp"` or `"service"`. |
| `status` | `string` | Mirrors the new status (`queued`, `sent`, `delivered`, `read`, `fallback_sent`, `failed`, `expired`, `unknown`, `dead_letter`). |
| `reason` | `string` | Empty `""` on normal progression, or a bounded machine-readable class when deferred/failed/fallback:<br>- `otp_ttl`: OTP aged past TTL before send<br>- `breaker_open`: WhatsApp circuit breaker open (triggered SMS fallback)<br>- `negative_cache`: number previously confirmed not on WhatsApp (routed to SMS fallback)<br>- `policy_opted_out`: recipient opted out (`STOP`/`UNSUBSCRIBE`)<br>- `policy_outside_active_hours`, `policy_daily_cap`, `policy_cooldown`: policy rejection<br>- `transient`: temporary failure / retries exhausted (`dead_letter`)<br>- `permanent`, `logged_out`, `banned`: non-retryable WhatsApp failure<br>- `crash_mid_send`: service restarted while send was in flight (`unknown` / `dead_letter`)<br>- `sms_begin_failed`, `sms_failed`, `sms_unknown`: SMS fallback error classes |
| `attempt` | `integer` (optional) | Delivery attempt number (`1`..`3`; omitted when `0` such as initial `queued`). |

---

### B. Session Lifecycle Webhooks (`session.*`)

Monitor these events to alert your operations team or update UI status if the linked WhatsApp device disconnects or needs QR re-pairing:

**Canonical `event_type` values:**
- `session.connected` — WhatsApp session is online and ready to send.
- `session.disconnected` — Temporary WebSocket disconnect (`wa-sender` auto-reconnects in background).
- `session.logged_out` — Device was unlinked from WhatsApp (**requires operator QR re-pair via `wa-pair`**).
- `session.banned` — WhatsApp issued a temporary ban (**sending halted; operator action required**).
- `session.stream_replaced` — Conflict / duplicate connection detected (**sending halted; operator check required**).

**Example payload:**
```json
{
  "spec_version": "1.0",
  "event_id": "evt_srhukvp5anztefajulciyzsqqi",
  "event_type": "session.logged_out",
  "occurred_at": "2026-12-07T03:42:44Z",
  "session_id": "default",
  "data": {
    "state": "logged_out",
    "reason": "logged_out"
  }
}
```

**`data` keys for `session.*`:**

| Key | Type | Description |
| --- | --- | --- |
| `state` | `string` | One of `connected`, `disconnected`, `logged_out`, `banned`, `stream_replaced`. |
| `reason` | `string` | Empty `""` on `connected`, or `"disconnected"`, `"logged_out"`, `"temporary_ban"`, `"stream_replaced"`. |

---

## 7. Ready-to-Use Code Examples

### Node.js / TypeScript (Send + Express Raw-Body Webhook Verifier)

```ts
import crypto from "node:crypto";
import express from "express";

const WA_BASE_URL = process.env.WA_SENDER_BASE_URL!;
const WA_API_KEY = process.env.WA_SENDER_API_KEY!;
const WA_WEBHOOK_SECRET = process.env.WA_SENDER_WEBHOOK_SECRET!;

export async function sendWhatsAppMessage(params: {
  to: string;
  kind: "otp" | "service";
  text: string;
  clientRef: string;
  idempotencyKey: string;
}) {
  const res = await fetch(`${WA_BASE_URL}/v1/send`, {
    method: "POST",
    headers: {
      "Authorization": `Bearer ${WA_API_KEY}`,
      "Content-Type": "application/json",
      "Idempotency-Key": params.idempotencyKey,
    },
    body: JSON.stringify({
      to: params.to,
      kind: params.kind,
      text: params.text,
      client_ref: params.clientRef,
    }),
  });
  const body = await res.json();
  if (!res.ok) {
    throw new Error(`wa-sender ${res.status}: ${body.error ?? "request failed"}`);
  }
  return body as { job_id: string; session_id: string; status: string };
}

function verifySignature(secret: string, sigHeader: string, rawBody: Buffer, maxAgeSec = 300): boolean {
  const parts = Object.fromEntries(sigHeader.split(",").map((kv) => kv.split("=", 2)));
  const ts = Number(parts.t);
  const v1 = parts.v1 ?? "";
  if (!Number.isFinite(ts) || !/^[0-9a-f]{64}$/.test(v1)) return false;
  if (Math.abs(Math.floor(Date.now() / 1000) - ts) > maxAgeSec) return false;

  const expectedHex = crypto
    .createHmac("sha256", secret)
    .update(`${parts.t}.`)
    .update(rawBody)
    .digest("hex");

  const a = Buffer.from(v1, "hex");
  const b = Buffer.from(expectedHex, "hex");
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

const app = express();
const seenEvents = new Set<string>(); // Replace with DB unique constraint on event_id in production

// IMPORTANT: use express.raw() on this route so JSON re-serialization never breaks the HMAC!
app.post("/whatsapp/webhook", express.raw({ type: "application/json" }), (req, res) => {
  const sig = req.header("X-WA-Sender-Signature") ?? "";
  const eventId = req.header("X-WA-Event-ID") ?? "";

  if (!Buffer.isBuffer(req.body) || !verifySignature(WA_WEBHOOK_SECRET, sig, req.body)) {
    return res.status(401).json({ error: "invalid signature" });
  }
  if (seenEvents.has(eventId)) {
    return res.status(200).json({ ok: true, duplicate: true });
  }
  seenEvents.add(eventId);

  const evt = JSON.parse(req.body.toString("utf8"));
  if (evt.event_type.startsWith("message.")) {
    // Update your message record by evt.data.job_id / evt.data.client_ref -> evt.data.status
    console.log("WA message event", evt.event_type, evt.data.job_id, evt.data.client_ref, evt.data.status);
  } else if (evt.event_type.startsWith("session.")) {
    // Alert ops if evt.event_type === "session.logged_out" or "session.banned"
    console.log("WA session event", evt.session_id, evt.event_type, evt.data.state);
  }
  return res.status(200).json({ ok: true });
});
```

### Python / FastAPI (Send + Webhook Verifier)

```python
import hashlib, hmac, json, os, time
import httpx
from fastapi import FastAPI, Header, HTTPException, Request

WA_BASE_URL = os.environ["WA_SENDER_BASE_URL"]
WA_API_KEY = os.environ["WA_SENDER_API_KEY"]
WA_WEBHOOK_SECRET = os.environ["WA_SENDER_WEBHOOK_SECRET"].encode("utf-8")

async def send_whatsapp_message(to: str, kind: str, text: str, client_ref: str, idempotency_key: str) -> dict:
    async with httpx.AsyncClient(timeout=10.0) as client:
        r = await client.post(
            f"{WA_BASE_URL}/v1/send",
            headers={
                "Authorization": f"Bearer {WA_API_KEY}",
                "Idempotency-Key": idempotency_key,
            },
            json={"to": to, "kind": kind, "text": text, "client_ref": client_ref},
        )
        r.raise_for_status()
        return r.json()

def verify_signature(sig_header: str, raw_body: bytes, max_age_sec: int = 300) -> bool:
    parts = dict(item.split("=", 1) for item in sig_header.split(",") if "=" in item)
    t_str, v1 = parts.get("t", ""), parts.get("v1", "")
    if not t_str.isdigit() or not v1:
        return False
    if abs(int(time.time()) - int(t_str)) > max_age_sec:
        return False
    expected = hmac.new(WA_WEBHOOK_SECRET, f"{t_str}.".encode("utf-8") + raw_body, hashlib.sha256).hexdigest()
    return hmac.compare_digest(v1, expected)

app = FastAPI()

@app.post("/whatsapp/webhook")
async def whatsapp_webhook(
    request: Request,
    x_wa_event_id: str = Header(default=""),
    x_wa_sender_signature: str = Header(default=""),
):
    raw = await request.body()
    if not verify_signature(x_wa_sender_signature, raw):
        raise HTTPException(status_code=401, detail="invalid signature")
    payload = json.loads(raw.decode("utf-8"))
    # Store x_wa_event_id in DB with UNIQUE constraint to deduplicate retries safely
    return {"ok": True, "event_id": x_wa_event_id, "event_type": payload["event_type"]}
```
