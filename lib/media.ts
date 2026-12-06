// Image delivery. Photos in our R2 bucket are served through Cloudflare
// Image Transformations at the size each spot needs (a 480 px card instead of
// the 1600 px original). Needs a custom domain on Cloudflare with
// Transformations enabled; r2.dev URLs and anything else (Google avatars,
// old Firebase URLs) are returned unchanged.

const BASE = (process.env.NEXT_PUBLIC_MEDIA_BASE_URL ?? "").replace(/\/+$/, "");
const TRANSFORMS = Boolean(BASE) && !BASE.includes(".r2.dev") && process.env.NEXT_PUBLIC_MEDIA_TRANSFORMS !== "off";

export function mediaUrl(url: string, { width }: { width: number }): string {
  if (!TRANSFORMS || !url.startsWith(`${BASE}/`)) return url;
  const path = url.slice(BASE.length + 1);
  // Request double width for sharp images on high-DPI phones; capped by the original size.
  return `${BASE}/cdn-cgi/image/width=${width * 2},quality=80,format=auto,fit=scale-down/${path}`;
}
