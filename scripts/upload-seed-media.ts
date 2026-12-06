// Uploads the demo product photos to Cloudflare R2, one per part type.
//
// Run once (before `npm run seed`):   npm run seed-media
// (same as: node --env-file=.env.local scripts/upload-seed-media.ts)
//
// Photos live in scripts/seed-media/products/<partType>.webp (credits in
// scripts/seed-media/CREDITS.md) and go to seed/products/<partType>.webp in
// the bucket. scripts/seed.ts and scripts/demo-setup.ts point products at those
// URLs. Running it again overwrites the same keys.
//
// Self-contained on purpose, like seed.ts: lib/r2.ts imports "server-only",
// which throws outside Next.js.

import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { PutObjectCommand, S3Client } from "@aws-sdk/client-s3";

const env = (name: string): string => {
  const value = process.env[name];
  if (!value) {
    console.error(`${name} is not set. Fill in .env.local first (see .env.local.example).`);
    process.exit(1);
  }
  return value;
};

const bucket = env("R2_BUCKET");
const base = env("NEXT_PUBLIC_MEDIA_BASE_URL").replace(/\/+$/, "");
const s3 = new S3Client({
  region: "auto",
  forcePathStyle: true,
  endpoint: `https://${env("R2_ACCOUNT_ID")}.r2.cloudflarestorage.com`,
  credentials: { accessKeyId: env("R2_ACCESS_KEY_ID"), secretAccessKey: env("R2_SECRET_ACCESS_KEY") },
});

const dir = path.join(import.meta.dirname, "seed-media", "products");
const files = (await readdir(dir)).filter((f) => f.endsWith(".webp")).sort();

for (const file of files) {
  const key = `seed/products/${file}`;
  await s3.send(
    new PutObjectCommand({
      Bucket: bucket,
      Key: key,
      Body: await readFile(path.join(dir, file)),
      ContentType: "image/webp",
      CacheControl: "public, max-age=31536000, immutable",
    }),
  );
  console.log(`✓ ${base}/${key}`);
}
console.log(`Uploaded ${files.length} product photos. Now run: npm run seed`);
