/**
 * Deterministic local WebP fallback photos for horses & newsroom items
 * when no custom cover photo is attached. All paths are verified same-origin
 * assets under /images/horses/ — zero external URLs or watermarked demos.
 */
const EDITORIAL_THUMBS = [
  "/images/horses/arabian-0.webp",
  "/images/horses/racing-0.webp",
  "/images/horses/turkoman-0.webp",
  "/images/horses/caspian-0.webp",
  "/images/horses/kurdish-0.webp",
  "/images/horses/arabian-2.webp",
  "/images/horses/racing-2.webp",
  "/images/horses/turkoman-2.webp",
  "/images/horses/arabian-4.webp",
  "/images/horses/racing-4.webp",
  "/images/horses/caspian-2.webp",
  "/images/horses/kurdish-2.webp",
] as const;

export function horseFallbackPhoto(breedDesc: string | null | undefined, horseId: number): string {
  const b = (breedDesc ?? "").toLowerCase();
  const idx = Math.abs(Number.isFinite(horseId) ? horseId : 0);
  if (b.includes("caspian")) return `/images/horses/caspian-${idx % 4}.webp`;
  if (b.includes("kurd")) return `/images/horses/kurdish-${idx % 4}.webp`;
  if (b.includes("turk")) return `/images/horses/turkoman-${idx % 4}.webp`;
  if (b.includes("thoroughbred") || b.includes("racing")) return `/images/horses/racing-${idx % 6}.webp`;
  return `/images/horses/arabian-${idx % 8}.webp`;
}

export function editorialFallbackPhoto(seed: string): string {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  return EDITORIAL_THUMBS[h % EDITORIAL_THUMBS.length]!;
}
