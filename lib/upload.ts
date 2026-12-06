// One place for media uploads. Files go straight from the browser to
// Cloudflare R2 through short-lived presigned URLs from /api/upload-url, so
// no file passes through our server. Moving videos to Cloudflare Stream later
// is a change to uploadVideo() only.

import { getIdToken } from "./firebase";
import { getTurnstileToken } from "./turnstile-client";
import {
  IMAGE_MAX_EDGE,
  IMAGE_TYPES,
  MAX_IMAGES_PER_REQUEST,
  MAX_VIDEO_SECONDS,
  type MediaFolder,
} from "./media-rules";
import type { ProductVideo } from "./store-types";

type ImageFolder = Exclude<MediaFolder, "videos">;

/** Asks the server for one upload URL per file, then PUTs every file to R2. */
async function uploadToR2(files: Blob[], folder: MediaFolder): Promise<string[]> {
  const [idToken, turnstileToken] = await Promise.all([getIdToken(), getTurnstileToken()]);
  if (!idToken) throw new Error("Sign in first.");

  const res = await fetch("/api/upload-url", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${idToken}` },
    body: JSON.stringify({
      folder,
      files: files.map((f) => ({ type: f.type, size: f.size })),
      turnstileToken,
    }),
  });
  const data = (await res.json().catch(() => ({}))) as {
    uploads?: { uploadUrl: string; publicUrl: string }[];
    error?: string;
  };
  if (!res.ok || !data.uploads) throw new Error(data.error ?? `Upload refused (${res.status}).`);

  await Promise.all(
    data.uploads.map(async ({ uploadUrl }, i) => {
      const put = await fetch(uploadUrl, {
        method: "PUT",
        headers: { "content-type": files[i].type },
        body: files[i],
      });
      if (!put.ok) throw new Error(`Upload failed (${put.status}).`);
    }),
  );
  return data.uploads.map((u) => u.publicUrl);
}

function canvasToBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
}

/**
 * Shrinks a photo to at most IMAGE_MAX_EDGE px and re-encodes it as WebP
 * (JPEG where the browser can't encode WebP, e.g. older Safari). Phone photos
 * drop from 3-8 MB to roughly 200-400 KB, which matters on mobile data.
 * Returns the original file when it can't be decoded or the result isn't smaller.
 */
export async function compressImage(file: File): Promise<Blob> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    return file;
  }
  const scale = Math.min(1, IMAGE_MAX_EDGE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();

  let blob = await canvasToBlob(canvas, "image/webp", 0.8);
  if (!blob || blob.type !== "image/webp") blob = await canvasToBlob(canvas, "image/jpeg", 0.82);
  if (!blob) return file;
  return blob.size < file.size || !(file.type in IMAGE_TYPES) ? blob : file;
}

/** Compresses and uploads up to 4 images in one request. Returns their public URLs in order. */
export async function uploadImages(files: File[], folder: ImageFolder): Promise<string[]> {
  const picked = files.slice(0, MAX_IMAGES_PER_REQUEST);
  if (!picked.length) return [];
  const blobs = await Promise.all(picked.map(compressImage));
  return uploadToR2(blobs, folder);
}

/** Uploads one image and returns its public URL. */
export async function uploadImage(file: File, folder: ImageFolder): Promise<string> {
  const [url] = await uploadImages([file], folder);
  return url;
}

/** Reads a video's length in seconds without uploading it. */
function videoDuration(file: File): Promise<number> {
  return new Promise((resolve, reject) => {
    const video = document.createElement("video");
    const src = URL.createObjectURL(file);
    video.preload = "metadata";
    video.onloadedmetadata = () => {
      URL.revokeObjectURL(src);
      resolve(video.duration);
    };
    video.onerror = () => {
      URL.revokeObjectURL(src);
      reject(new Error("Couldn't read this video. Use an MP4 or WebM file."));
    };
    video.src = src;
  });
}

/** Uploads one short review video (MP4/WebM, up to MAX_VIDEO_SECONDS) to R2. */
export async function uploadVideo(file: File): Promise<ProductVideo> {
  const duration = await videoDuration(file);
  if (!Number.isFinite(duration) || duration > MAX_VIDEO_SECONDS + 0.5) {
    throw new Error(`Videos can be at most ${MAX_VIDEO_SECONDS} seconds long.`);
  }
  const [url] = await uploadToR2([file], "videos");
  return { url, durationSec: Math.round(duration), provider: "r2" };
}
