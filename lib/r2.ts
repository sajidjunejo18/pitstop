// Server-only Cloudflare R2 access (S3-compatible API).
// The browser never sees these credentials: it gets a short-lived presigned
// PUT URL from /api/upload-url and uploads the file straight to R2.

import "server-only";
import { PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set. See .env.local.example.`);
  return value;
}

let client: S3Client | null = null;

function r2(): S3Client {
  client ??= new S3Client({
    region: "auto",
    forcePathStyle: true,
    endpoint: `https://${required("R2_ACCOUNT_ID")}.r2.cloudflarestorage.com`,
    credentials: {
      accessKeyId: required("R2_ACCESS_KEY_ID"),
      secretAccessKey: required("R2_SECRET_ACCESS_KEY"),
    },
    // Newer SDKs add CRC32 checksum headers to every PUT by default. A browser
    // uploading through a presigned URL can't send them, so only add them when
    // an operation requires it.
    requestChecksumCalculation: "WHEN_REQUIRED",
    responseChecksumValidation: "WHEN_REQUIRED",
  });
  return client;
}

/** Public base URL of the bucket (custom domain or r2.dev), without a trailing slash. */
export function mediaBaseUrl(): string {
  return required("NEXT_PUBLIC_MEDIA_BASE_URL").replace(/\/+$/, "");
}

/**
 * A URL the browser can PUT exactly one file to, for `expiresIn` seconds.
 * Content-Type and Content-Length are part of the signature, so R2 rejects
 * an upload whose type or size differs from what the server approved.
 */
export async function presignPut(key: string, contentType: string, contentLength: number, expiresIn = 300) {
  const command = new PutObjectCommand({
    Bucket: required("R2_BUCKET"),
    Key: key,
    ContentType: contentType,
    ContentLength: contentLength,
  });
  return getSignedUrl(r2(), command, {
    expiresIn,
    signableHeaders: new Set(["content-type", "content-length"]),
  });
}
