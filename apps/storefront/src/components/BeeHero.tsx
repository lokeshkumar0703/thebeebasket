import { useEffect, useRef, useState } from 'react';
import { startHeroPlayback, type HeroMediaStatus } from './heroPlayback';
import './BeeHero.css';

type BeeHeroProps = {
  onShop: () => void;
  videoSrc?: string;
  fallbackSrc?: string;
  loadTimeoutMs?: number;
  stallTimeoutMs?: number;
};

function initialMediaStatus(): HeroMediaStatus {
  if (typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    return 'fallback';
  }
  return 'loading';
}

export default function BeeHero({
  onShop,
  videoSrc,
  fallbackSrc = '/images/hero-opening.webp',
  loadTimeoutMs,
  stallTimeoutMs,
}: BeeHeroProps) {
  const rootRef = useRef<HTMLElement>(null);
  const first = useRef<HTMLVideoElement>(null);
  const second = useRef<HTMLVideoElement>(null);
  const [mediaStatus, setMediaStatus] = useState<HeroMediaStatus>(initialMediaStatus);

  useEffect(() => {
    if (!rootRef.current || !first.current || !second.current) return;
    const controller = startHeroPlayback(rootRef.current, [first.current, second.current], {
      source: videoSrc,
      loadTimeoutMs,
      stallTimeoutMs,
      onStatusChange: (nextStatus) => {
        setMediaStatus((current) => (current === nextStatus ? current : nextStatus));
      },
    });
    return () => controller.destroy();
  }, [videoSrc, loadTimeoutMs, stallTimeoutMs]);

  return (
    <section className="bb-hero" ref={rootRef} aria-labelledby="hero-title">
      <div className="bb-hero__media" aria-hidden="true">
        <img
          className="bb-hero__poster"
          src={fallbackSrc}
          alt=""
          fetchPriority="high"
          decoding="async"
        />
        <div className="bb-hero__stage" data-state={mediaStatus}>
          {[first, second].map((ref, index) => (
            <video
              key={index}
              className="bb-hero__video"
              ref={ref}
              poster={fallbackSrc}
              muted
              playsInline
              preload="none"
              disablePictureInPicture
              tabIndex={-1}
              aria-hidden="true"
            />
          ))}
        </div>
      </div>
      <div className="bb-hero__shade" aria-hidden="true" />
      <div className="page-shell co-page bb-hero__content">
        <p className="co-eyebrow">MADURAI · TAMIL NADU</p>
        <h1 id="hero-title">
          From the hive,
          <br />
          <em>with care.</em>
        </h1>
        <p className="bb-hero__copy">
          Honey from local beekeepers around Madurai, available in jars from 250 g to 1 kg.
        </p>
        <div className="bb-hero__links">
          <a className="button co-gold-button" href="#/shop" onClick={onShop}>
            Shop all honey{' '}
            <span className="material-icons" aria-hidden="true">
              arrow_forward
            </span>
          </a>
          <a className="bb-hero__story" href="#story">
            Our story
          </a>
        </div>
      </div>
    </section>
  );
}
