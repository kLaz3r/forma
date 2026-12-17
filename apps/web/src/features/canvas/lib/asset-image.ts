const imageCache = new Map<string, HTMLImageElement>();
const pending = new Map<string, Promise<HTMLImageElement>>();

export function getCachedAssetImage(url: string): HTMLImageElement | null {
  return imageCache.get(url) ?? null;
}

/** Loads and caches a board asset image for Konva and PNG export. */
export function loadAssetImage(url: string): Promise<HTMLImageElement> {
  const cached = imageCache.get(url);
  if (cached) return Promise.resolve(cached);
  const existing = pending.get(url);
  if (existing) return existing;
  const promise = new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new window.Image();
    image.decoding = "async";
    image.onload = () => {
      imageCache.set(url, image);
      pending.delete(url);
      resolve(image);
    };
    image.onerror = () => {
      pending.delete(url);
      reject(new Error("Could not load image."));
    };
    image.src = url;
  });
  pending.set(url, promise);
  return promise;
}

export function assetUrl(assetId: string): string {
  return `/api/assets/${assetId}`;
}
