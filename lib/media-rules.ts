// Upload rules shared by the browser (lib/upload.ts) and the server
// (app/api/upload-url). They replace what storage.rules enforced on Firebase
// Storage: own folder only, allowed types only, size limits.

export const MEDIA_FOLDERS = ["portfolio", "posts", "products", "stores", "videos"] as const;
export type MediaFolder = (typeof MEDIA_FOLDERS)[number];

export const IMAGE_TYPES: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};
export const VIDEO_TYPES: Record<string, string> = {
  "video/mp4": "mp4",
  "video/webm": "webm",
};

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const MAX_VIDEO_BYTES = 50 * 1024 * 1024;
export const MAX_IMAGES_PER_REQUEST = 4;
export const MAX_VIDEO_SECONDS = 60;

/** Longest edge of an image after the browser shrinks it before upload. */
export const IMAGE_MAX_EDGE = 1600;

export function isMediaFolder(value: unknown): value is MediaFolder {
  return typeof value === "string" && (MEDIA_FOLDERS as readonly string[]).includes(value);
}

export type UploadFile = { type: string; size: number; ext: string };
export type UploadCheck = { ok: true; folder: MediaFolder; files: UploadFile[] } | { ok: false; error: string };

/** Validates an upload request body's folder and files. Pure, so it is easy to test. */
export function checkUploadRequest(folder: unknown, files: unknown): UploadCheck {
  if (!isMediaFolder(folder)) return { ok: false, error: "Unknown upload folder." };
  const isVideo = folder === "videos";
  const allowed = isVideo ? VIDEO_TYPES : IMAGE_TYPES;
  const maxBytes = isVideo ? MAX_VIDEO_BYTES : MAX_IMAGE_BYTES;
  const maxCount = isVideo ? 1 : MAX_IMAGES_PER_REQUEST;

  if (!Array.isArray(files) || files.length === 0) return { ok: false, error: "No files to upload." };
  if (files.length > maxCount) return { ok: false, error: `At most ${maxCount} file${maxCount === 1 ? "" : "s"} per upload.` };

  const out: UploadFile[] = [];
  for (const f of files as unknown[]) {
    const { type, size } = (f ?? {}) as { type?: unknown; size?: unknown };
    if (typeof type !== "string" || !Object.hasOwn(allowed, type)) {
      return { ok: false, error: isVideo ? "Videos must be MP4 or WebM." : "Images must be JPEG, PNG or WebP." };
    }
    if (typeof size !== "number" || !Number.isInteger(size) || size <= 0) return { ok: false, error: "Invalid file size." };
    if (size > maxBytes) return { ok: false, error: `Each file must be under ${maxBytes / 1024 / 1024} MB.` };
    out.push({ type, size, ext: allowed[type] });
  }
  return { ok: true, folder, files: out };
}
