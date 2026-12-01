import { useCallback, useEffect, useRef, useState } from 'react';
import { getCover } from './db';

const urlCache = new Map<string, string>();
const blobCache = new Map<string, Blob>();
const colorCache = new Map<string, string>();
const pending = new Map<string, Promise<void>>();

function ensureCover(id: string): Promise<void> {
  const existing = pending.get(id);
  if (existing) return existing;
  const task = getCover(id)
    .then((blob) => {
      if (blob) {
        blobCache.set(id, blob);
        urlCache.set(id, URL.createObjectURL(blob));
      }
    })
    .finally(() => {
      pending.delete(id);
    });
  pending.set(id, task);
  return task;
}

export function coverUrlSync(id?: string): string | undefined {
  return id ? urlCache.get(id) : undefined;
}

/** Smooth, vibrant colour derived from artwork, used to tint the UI. */
export async function dominantColor(blob: Blob): Promise<string> {
  const url = URL.createObjectURL(blob);
  try {
    const image = new Image();
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error('image'));
      image.src = url;
    });
    const size = 36;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return 'rgb(56, 226, 176)';
    ctx.drawImage(image, 0, 0, size, size);
    const { data } = ctx.getImageData(0, 0, size, size);
    let r = 0;
    let g = 0;
    let b = 0;
    let weight = 0;
    for (let i = 0; i < data.length; i += 4) {
      const R = data[i];
      const G = data[i + 1];
      const B = data[i + 2];
      const max = Math.max(R, G, B);
      const min = Math.min(R, G, B);
      const saturation = max - min;
      if (max < 24 || min > 236 || saturation < 26) continue;
      const w = saturation / 255 + 0.15;
      r += R * w;
      g += G * w;
      b += B * w;
      weight += w;
    }
    if (!weight) return 'rgb(56, 226, 176)';
    r /= weight;
    g /= weight;
    b /= weight;
    const peak = Math.max(r, g, b, 1);
    const boost = 205 / peak;
    const mix = (value: number) => Math.round(Math.min(255, Math.max(28, value * boost * 0.82 + 12)));
    return `rgb(${mix(r)}, ${mix(g)}, ${mix(b)})`;
  } catch {
    return 'rgb(56, 226, 176)';
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function useCoverUrl(coverId?: string): string | undefined {
  const [url, setUrl] = useState<string | undefined>(() => (coverId ? urlCache.get(coverId) : undefined));

  useEffect(() => {
    if (!coverId) {
      setUrl(undefined);
      return;
    }
    const cached = urlCache.get(coverId);
    if (cached) {
      setUrl(cached);
      return;
    }
    let alive = true;
    setUrl(undefined);
    ensureCover(coverId).then(() => {
      if (alive) setUrl(urlCache.get(coverId));
    });
    return () => {
      alive = false;
    };
  }, [coverId]);

  return url;
}

export function useCoverColor(coverId?: string): string | undefined {
  const [color, setColor] = useState<string | undefined>(() => (coverId ? colorCache.get(coverId) : undefined));

  useEffect(() => {
    if (!coverId) {
      setColor(undefined);
      return;
    }
    const cached = colorCache.get(coverId);
    if (cached) {
      setColor(cached);
      return;
    }
    let alive = true;
    ensureCover(coverId)
      .then(async () => {
        const blob = blobCache.get(coverId);
        if (!blob) return;
        const value = await dominantColor(blob);
        colorCache.set(coverId, value);
        if (alive) setColor(value);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [coverId]);

  return color;
}

export function useCoverBlob(coverId?: string): Blob | undefined {
  const [blob, setBlob] = useState<Blob | undefined>(() => (coverId ? blobCache.get(coverId) : undefined));
  useEffect(() => {
    if (!coverId) {
      setBlob(undefined);
      return;
    }
    const cached = blobCache.get(coverId);
    if (cached) {
      setBlob(cached);
      return;
    }
    let alive = true;
    ensureCover(coverId).then(() => {
      if (alive) setBlob(blobCache.get(coverId));
    });
    return () => {
      alive = false;
    };
  }, [coverId]);
  return blob;
}

export function useCoverActions(): {
  remember: (id: string, blob: Blob) => void;
} {
  const remember = useCallback((id: string, blob: Blob) => {
    blobCache.set(id, blob);
    urlCache.set(id, URL.createObjectURL(blob));
    colorCache.delete(id);
  }, []);
  return { remember };
}

const colorListeners = new Set<() => void>();
export function refreshColors(): void {
  colorCache.clear();
  colorListeners.forEach((fn) => fn());
}
export function useColorRevision(): number {
  const [rev, setRev] = useState(0);
  const fn = useRef(() => setRev((r) => r + 1));
  useEffect(() => {
    const listener = fn.current;
    colorListeners.add(listener);
    return () => {
      colorListeners.delete(listener);
    };
  }, []);
  return rev;
}
