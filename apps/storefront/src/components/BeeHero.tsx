import { useLayoutEffect, useRef } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import './BeeHero.css';

gsap.registerPlugin(ScrollTrigger);

export default function BeeHero() {
  const rootRef = useRef<HTMLElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);

  useLayoutEffect(() => {
    const root = rootRef.current;
    const video = videoRef.current;
    if (!root || !video) return;

    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let trigger: ScrollTrigger | undefined;
    let seekFrame = 0;
    let desiredTime = 0;
    let metadataReady = false;

    const seek = () => {
      seekFrame = 0;
      if (!metadataReady || !Number.isFinite(video.duration) || video.duration <= 0) return;
      const next = Math.min(Math.max(desiredTime, 0), Math.max(0, video.duration - 0.04));
      if (Math.abs(video.currentTime - next) > 0.035) {
        try { video.currentTime = next; } catch { root.classList.add('bb-hero--video-error'); }
      }
    };

    const onMetadata = () => {
      metadataReady = true;
      video.pause();
      root.classList.add('bb-hero--video-ready');
      if (reduceMotion) {
        video.currentTime = Math.max(0, video.duration - 0.04);
        return;
      }
      trigger = ScrollTrigger.create({
        trigger: root,
        start: 'top top',
        end: 'bottom top',
        scrub: 0.45,
        invalidateOnRefresh: true,
        onUpdate: (self) => {
          desiredTime = self.progress * Math.max(0, video.duration - 0.04);
          if (!seekFrame) seekFrame = window.requestAnimationFrame(seek);
        },
      });
      const content = root.querySelector('.bb-hero__content');
      if (content) {
        gsap.fromTo(content, { y: 28, opacity: 0.75 }, {
          y: 0, opacity: 1, ease: 'none',
          scrollTrigger: { trigger: root, start: 'top top', end: 'top -35%', scrub: 0.6 },
        });
      }
    };

    const onError = () => {
      root.classList.add('bb-hero--video-error');
      video.pause();
    };

    video.addEventListener('loadedmetadata', onMetadata);
    video.addEventListener('error', onError);
    if (video.readyState >= HTMLMediaElement.HAVE_METADATA) onMetadata();

    return () => {
      video.removeEventListener('loadedmetadata', onMetadata);
      video.removeEventListener('error', onError);
      if (seekFrame) window.cancelAnimationFrame(seekFrame);
      trigger?.kill();
      ScrollTrigger.getAll().filter((item) => item.trigger === root).forEach((item) => item.kill());
      gsap.killTweensOf(root.querySelector('.bb-hero__content'));
    };
  }, []);

  return (
    <section className="bb-hero" ref={rootRef} aria-label="TheBeeBasket honey story">
      <div className="bb-hero__media" aria-hidden="true">
        <img className="bb-hero__poster" src="/images/honeycomb-poster.png" alt="" fetchPriority="high" />
        <video
          className="bb-hero__video"
          ref={videoRef}
          muted
          playsInline
          preload="metadata"
          poster="/images/honeycomb-poster.png"
          tabIndex={-1}
        >
          <source src="/videos/honey-animation.mp4" type="video/mp4" />
        </video>
      </div>
      <div className="bb-hero__shade" aria-hidden="true" />
      <div className="bb-hero__content">
        <span className="bb-hero__brand"><img src="/brand/thebeebasket_logo.svg" alt="" />TheBeeBasket</span>
        <p className="bb-hero__eyebrow">✳ FROM LOCAL BEEKEEPERS · MADURAI</p>
        <h1>From the hive,<br /><em>with care.</em></h1>
        <p className="bb-hero__copy">Thoughtfully sourced honey, gathered around Madurai and brought a little closer to your table.</p>
        <a className="button bb-hero__cta" href="#/shop">SHOP NOW <span className="material-icons" aria-hidden="true">arrow_outward</span></a>
      </div>
      <div className="bb-hero__cue" aria-hidden="true"><span>SCROLL TO EXPLORE</span><i /></div>
    </section>
  );
}

