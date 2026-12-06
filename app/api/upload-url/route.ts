// Media uploads to Cloudflare R2 (replaces Firebase Storage, which needs Blaze).
//
// POST { folder, files: [{ type, size }], turnstileToken }
//   with Authorization: Bearer <Firebase ID token>
// → { uploads: [{ uploadUrl, publicUrl }] }   one per file, same order
//
// The browser then PUTs each file to its uploadUrl (expires in 5 minutes) with
// the same Content-Type, and saves publicUrl in Firestore.
//
// Checks, in order: signed in (Firebase) → human (Turnstile) → folder, type,
// size and count. The object key starts with folder/uid/, so a user can only
// write into their own folder, as storage.rules enforced before.

import { checkUploadRequest } from "@/lib/media-rules";

const bad = (error: string, status = 400) => Response.json({ error }, { status });

export async function POST(request: Request) {
  // Imported lazily so missing server env vars can't break the build.
  const { verifyRequest } = await import("@/lib/firebase-admin");
  const { verifyTurnstile } = await import("@/lib/turnstile");
  const { mediaBaseUrl, presignPut } = await import("@/lib/r2");

  const uid = await verifyRequest(request);
  if (!uid) return bad("Sign in required.", 401);

  let body: { folder?: unknown; files?: unknown; turnstileToken?: unknown };
  try {
    body = await request.json();
  } catch {
    return bad("Send JSON: { folder, files, turnstileToken }.");
  }

  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || null;
  const human = await verifyTurnstile(body.turnstileToken, ip);
  if (!human.ok) return bad(human.reason, 403);

  const check = checkUploadRequest(body.folder, body.files);
  if (!check.ok) return bad(check.error);
  const { folder, files } = check;

  try {
    const base = mediaBaseUrl();
    const uploads = await Promise.all(
      files.map(async ({ type, size, ext }) => {
        const key = `${folder}/${uid}/${crypto.randomUUID()}.${ext}`;
        return { uploadUrl: await presignPut(key, type, size), publicUrl: `${base}/${key}` };
      }),
    );
    return Response.json({ uploads });
  } catch (e) {
    console.error("[api/upload-url] presign failed:", e);
    return bad("Uploads are not configured on the server.", 500);
  }
}
