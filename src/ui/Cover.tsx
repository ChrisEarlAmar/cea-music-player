import { createContext, useContext, useEffect, useRef, useState } from 'react';
import type { SourceLocator } from '../domain/types';
import { Icon } from './icons';

export type ArtworkLoader = (uri: string, size: number) => Promise<string | null>;

const LIMIT = 150;

/** Bounded cache keyed by file, version and size, so an edited cover replaces the old one. */
export function createArtworkCache(load: ArtworkLoader) {
  const cache = new Map<string, Promise<string | null>>();
  return (uri: string, version: string, size: number) => {
    const key = `${uri}|${version}|${size}`;
    let hit = cache.get(key);
    if (hit) cache.delete(key);
    else hit = load(uri, size).catch(() => null);
    cache.set(key, hit);
    if (cache.size > LIMIT) cache.delete(cache.keys().next().value!);
    return hit;
  };
}

export const ArtworkContext = createContext<ReturnType<typeof createArtworkCache>>(async () => null);

export interface CoverSource { source: SourceLocator; artworkVersion: string }

export function Cover({ of, size, className = '' }: { of: CoverSource | undefined; size: number; className?: string }) {
  const artwork = useContext(ArtworkContext);
  const box = useRef<HTMLSpanElement>(null);
  const [visible, setVisible] = useState(false);
  const [image, setImage] = useState<{ key: string; url: string | null } | null>(null);
  const uri = of?.source.uri;
  const version = of?.artworkVersion ?? '';
  const key = `${uri}|${version}`;

  useEffect(() => {
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        setVisible(true);
        observer.disconnect();
      }
    }, { rootMargin: '200px' });
    observer.observe(box.current!);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!visible || !uri) return;
    let stale = false;
    artwork(uri, version, size).then((url) => { if (!stale) setImage({ key: `${uri}|${version}`, url }); });
    return () => { stale = true; };
  }, [artwork, visible, uri, version, size]);

  const url = image?.key === key ? image.url : null;
  return (
    <span ref={box} className={`cover ${className}`} aria-hidden="true">
      {url ? <img src={url} alt="" decoding="async" /> : <Icon name="note" size={24} />}
    </span>
  );
}
