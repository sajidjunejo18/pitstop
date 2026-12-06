// Server-only Cloudflare Turnstile check: proves a real person (not a bot)
// asked for an upload URL. The browser side is lib/turnstile-client.ts.

import "server-only";

const SITEVERIFY = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

export type TurnstileResult = { ok: true } | { ok: false; reason: string };

export async function verifyTurnstile(token: unknown, remoteip?: string | null): Promise<TurnstileResult> {
  const secret = process.env.TURNSTILE_SECRET_KEY;
  if (!secret) {
    // Local development without keys: allow, but never in production.
    if (process.env.NODE_ENV !== "production") return { ok: true };
    return { ok: false, reason: "TURNSTILE_SECRET_KEY is not set on the server." };
  }
  if (typeof token !== "string" || !token || token.length > 2048) {
    return { ok: false, reason: "Missing bot check token." };
  }

  try {
    const res = await fetch(SITEVERIFY, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ secret, response: token, ...(remoteip ? { remoteip } : {}) }),
    });
    const data = (await res.json()) as { success?: boolean; "error-codes"?: string[] };
    return data.success ? { ok: true } : { ok: false, reason: `Bot check failed (${(data["error-codes"] ?? []).join(", ") || "unknown"}).` };
  } catch (e) {
    console.error("[turnstile] siteverify failed:", e);
    return { ok: false, reason: "Could not reach the bot check service." };
  }
}
