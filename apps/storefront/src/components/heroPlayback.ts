const defaultSource = '/videos/honey-animation.mp4';
const defaultLoadTimeoutMs = 6000;
const defaultStallTimeoutMs = 4500;
const defaultStallCheckIntervalMs = 1000;
const fadeSeconds = 1;
const progressEpsilonSeconds = 0.02;

export type HeroMediaStatus = 'loading' | 'playing' | 'fallback';

export type HeroFallbackReason =
  | 'reduced-motion'
  | 'unsupported-format'
  | 'load-timeout'
  | 'autoplay-blocked'
  | 'media-error'
  | 'playback-stalled';

export type HeroPlaybackOptions = {
  source?: string;
  loadTimeoutMs?: number;
  stallTimeoutMs?: number;
  stallCheckIntervalMs?: number;
  onStatusChange?: (status: HeroMediaStatus, reason?: HeroFallbackReason) => void;
};

export type HeroPlaybackController = {
  setPaused: (paused: boolean) => void;
  destroy: () => void;
};

function canPlaySource(video: HTMLVideoElement, source: string): boolean {
  const trimmed = source.trim();
  if (!trimmed) return false;
  if (typeof video.canPlayType !== 'function') return true;
  const cleanPath = trimmed.split(/[?#]/)[0].toLowerCase();
  if (cleanPath.endsWith('.mp4')) return video.canPlayType('video/mp4') !== '';
  if (cleanPath.endsWith('.webm')) return video.canPlayType('video/webm') !== '';
  if (cleanPath.endsWith('.ogv') || cleanPath.endsWith('.ogg')) {
    return video.canPlayType('video/ogg') !== '';
  }
  return true;
}

export function startHeroPlayback(
  hero: HTMLElement,
  videos: [HTMLVideoElement, HTMLVideoElement],
  options: HeroPlaybackOptions = {},
): HeroPlaybackController {
  const source = options.source ?? defaultSource;
  const loadTimeoutMs = options.loadTimeoutMs ?? defaultLoadTimeoutMs;
  const stallTimeoutMs = options.stallTimeoutMs ?? defaultStallTimeoutMs;
  const stallCheckIntervalMs = options.stallCheckIntervalMs ?? defaultStallCheckIntervalMs;
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');

  let active = 0;
  let blending = false;
  let playbackFailed = false;
  let running = false;
  let visible = false;
  let userPaused = false;
  let destroyed = false;
  let ignoringErrors = false;
  let status: HeroMediaStatus = 'loading';
  let generation = 0;
  let frame = 0;
  let loadTimer: ReturnType<typeof setTimeout> | undefined;
  let stallTimer: ReturnType<typeof setTimeout> | undefined;
  let stallInterval: ReturnType<typeof setInterval> | undefined;
  let readyCleanup: (() => void) | undefined;
  let lastProgressAt = 0;
  let lastObservedTime = -1;
  let lastIncomingTime = -1;

  const current = () => videos[active];
  const standby = () => videos[1 - active];

  function emitStatus(next: HeroMediaStatus, reason?: HeroFallbackReason) {
    if (destroyed) return;
    if (status === next && next !== 'fallback') return;
    status = next;
    options.onStatusChange?.(next, reason);
  }

  function clearLoadTimer() {
    if (loadTimer !== undefined) {
      clearTimeout(loadTimer);
      loadTimer = undefined;
    }
  }

  function clearStallTimer() {
    if (stallTimer !== undefined) {
      clearTimeout(stallTimer);
      stallTimer = undefined;
    }
  }

  function clearStallWatchdog() {
    clearStallTimer();
    if (stallInterval !== undefined) {
      clearInterval(stallInterval);
      stallInterval = undefined;
    }
  }

  function clearReadyWait() {
    readyCleanup?.();
    readyCleanup = undefined;
  }

  function stopMotionLoop() {
    running = false;
    generation++;
    clearLoadTimer();
    clearStallWatchdog();
    clearReadyWait();
    videos.forEach((video) => video.pause());
    if (frame) {
      cancelAnimationFrame(frame);
      frame = 0;
    }
  }

  function detachSources() {
    ignoringErrors = true;
    try {
      videos.forEach((video) => {
        video.pause();
        video.style.opacity = '0';
        video.removeAttribute('src');
        if (typeof video.load === 'function') video.load();
      });
    } finally {
      ignoringErrors = false;
    }
  }

  function resetVisualLayers() {
    blending = false;
    current().style.opacity = '1';
    current().style.zIndex = '1';
    standby().style.opacity = '0';
    standby().style.zIndex = '2';
  }

  function fail(reason: HeroFallbackReason) {
    if (destroyed || playbackFailed) return;
    playbackFailed = true;
    blending = false;
    stopMotionLoop();
    detachSources();
    emitStatus('fallback', reason);
  }

  function armLoadTimer(version: number) {
    if (status === 'playing' || loadTimer !== undefined || playbackFailed) return;
    loadTimer = setTimeout(() => {
      loadTimer = undefined;
      if (destroyed || !running || version !== generation || status === 'playing') return;
      fail('load-timeout');
    }, loadTimeoutMs);
  }

  function startStallWatchdog() {
    if (stallInterval !== undefined || destroyed || !running) return;
    lastProgressAt = performance.now();
    stallInterval = setInterval(() => {
      if (
        destroyed ||
        !running ||
        status !== 'playing' ||
        !visible ||
        document.hidden ||
        userPaused
      ) {
        return;
      }
      if (performance.now() - lastProgressAt >= stallTimeoutMs) {
        fail('playback-stalled');
      }
    }, stallCheckIntervalMs);
  }

  function markProgress(video: HTMLVideoElement) {
    if (destroyed || !running) return;
    const isIncoming = blending && video === standby();
    const isCurrent = video === current();
    if (!isIncoming && !isCurrent) return;

    const now = performance.now();
    if (isIncoming) {
      if (video.currentTime > lastIncomingTime + progressEpsilonSeconds) {
        lastIncomingTime = video.currentTime;
        lastProgressAt = now;
        clearStallTimer();
      }
      return;
    }

    if (video.currentTime > lastObservedTime + progressEpsilonSeconds) {
      lastObservedTime = video.currentTime;
      lastProgressAt = now;
      clearStallTimer();
    }
  }

  function markPlayingConfirmed(video: HTMLVideoElement) {
    if (destroyed || !running || playbackFailed) return;
    if (video === current() && status !== 'playing') {
      clearLoadTimer();
      lastObservedTime = Math.max(0, video.currentTime);
      lastProgressAt = performance.now();
      emitStatus('playing');
      startStallWatchdog();
    }
  }

  function waitUntilCanPlay(video: HTMLVideoElement, version: number): Promise<boolean> {
    if (video.readyState >= 3) return Promise.resolve(running && version === generation && !destroyed);
    clearReadyWait();
    return new Promise((resolve) => {
      const done = (ready: boolean) => {
        clearReadyWait();
        resolve(ready && running && version === generation && !destroyed);
      };
      const onCanPlay = () => done(true);
      const onError = () => done(false);
      video.addEventListener('canplay', onCanPlay, { once: true });
      video.addEventListener('error', onError, { once: true });
      readyCleanup = () => {
        video.removeEventListener('canplay', onCanPlay);
        video.removeEventListener('error', onError);
      };
    });
  }

  async function safePlay(video: HTMLVideoElement, version: number): Promise<boolean> {
    try {
      await video.play();
      return running && version === generation && !destroyed;
    } catch (error: unknown) {
      if (version === generation && running && !destroyed) {
        const name = error instanceof Error ? error.name : '';
        fail(name === 'NotAllowedError' ? 'autoplay-blocked' : 'media-error');
      }
      return false;
    }
  }

  function drawFade() {
    frame = 0;
    if (!running || !blending || destroyed) return;
    const incoming = standby();
    const t = Math.min(1, incoming.currentTime / fadeSeconds);
    incoming.style.opacity = String(t * t * (3 - 2 * t));
    markProgress(incoming);
    if (t < 1) {
      frame = requestAnimationFrame(drawFade);
      return;
    }
    const outgoing = current();
    outgoing.style.opacity = '0';
    outgoing.pause();
    if (outgoing.readyState >= 1) outgoing.currentTime = 0;
    active = 1 - active;
    lastObservedTime = incoming.currentTime;
    lastIncomingTime = -1;
    lastProgressAt = performance.now();
    blending = false;
  }

  async function playIncoming(version: number) {
    const incoming = standby();
    incoming.style.zIndex = '2';
    incoming.style.opacity = '0';
    current().style.zIndex = '1';
    lastIncomingTime = -1;
    if (!(await waitUntilCanPlay(incoming, version))) return;
    if (await safePlay(incoming, version)) {
      lastProgressAt = performance.now();
      drawFade();
    }
  }

  function checkTime(event?: Event) {
    const video = (event?.target as HTMLVideoElement | null) ?? current();
    if (!running || destroyed) return;
    if (video === standby() && blending) {
      markProgress(video);
      return;
    }
    if (video !== current()) return;
    markProgress(video);
    if (status !== 'playing' && (video.currentTime > 0 || video.readyState >= 3)) {
      markPlayingConfirmed(video);
    }
    if (blending || !Number.isFinite(video.duration)) return;
    if (video.duration - video.currentTime > fadeSeconds) return;
    blending = true;
    void playIncoming(generation);
  }

  function handlePlaying(event: Event) {
    const video = event.target as HTMLVideoElement;
    if (!running || destroyed) return;
    if (video === current() || (blending && video === standby())) {
      clearStallTimer();
      lastProgressAt = performance.now();
      markPlayingConfirmed(video);
    }
  }

  function handleWaitingOrStalled(event: Event) {
    const video = event.target as HTMLVideoElement;
    if (!running || destroyed || status !== 'playing' || !visible || document.hidden || userPaused) {
      return;
    }
    const isRelevant = video === current() || (blending && video === standby());
    if (!isRelevant || stallTimer !== undefined) return;
    stallTimer = setTimeout(() => {
      stallTimer = undefined;
      if (destroyed || !running || status !== 'playing' || !visible || document.hidden || userPaused) {
        return;
      }
      fail('playback-stalled');
    }, stallTimeoutMs);
  }

  function handleError(event: Event) {
    if (destroyed || ignoringErrors || playbackFailed) return;
    const target = event.target as HTMLVideoElement | null;
    if (!target || !target.hasAttribute('src')) return;
    if (!running && status !== 'loading') return;
    fail('media-error');
  }

  async function resume(version: number) {
    const resumeBlend = blending;
    const video = current();
    if (!video.hasAttribute('src')) {
      video.preload = 'auto';
      video.src = source;
    }
    resetVisualLayers();
    if (status !== 'playing') {
      armLoadTimer(version);
      if (!(await waitUntilCanPlay(video, version))) return;
    }
    if (!video.ended && !(await safePlay(video, version))) return;
    if (version !== generation || !running || destroyed) return;
    if (video.readyState >= 3 || video.currentTime > 0) {
      markPlayingConfirmed(video);
    }
    if (!standby().hasAttribute('src')) {
      standby().preload = 'auto';
      standby().src = source;
    }
    if (resumeBlend) void playIncoming(version);
    else checkTime();
  }

  function sync() {
    if (destroyed) return;
    const shouldPlay =
      visible && !document.hidden && !motion.matches && !playbackFailed && !userPaused;
    if (running === shouldPlay) return;
    if (!shouldPlay) {
      stopMotionLoop();
      return;
    }
    if (!canPlaySource(current(), source)) {
      fail('unsupported-format');
      return;
    }
    running = true;
    const version = ++generation;
    void resume(version);
  }

  function motionChanged() {
    if (destroyed) return;
    if (motion.matches) {
      stopMotionLoop();
      detachSources();
      emitStatus('fallback', 'reduced-motion');
      return;
    }
    if (playbackFailed) return;
    sync();
  }

  resetVisualLayers();

  if (motion.matches) {
    emitStatus('fallback', 'reduced-motion');
  } else if (!canPlaySource(current(), source)) {
    playbackFailed = true;
    emitStatus('fallback', 'unsupported-format');
  }

  const observer = new IntersectionObserver(([entry]) => {
    visible = Boolean(entry?.isIntersecting);
    sync();
  });
  observer.observe(hero);

  videos.forEach((video) => {
    video.addEventListener('timeupdate', checkTime);
    video.addEventListener('ended', checkTime);
    video.addEventListener('playing', handlePlaying);
    video.addEventListener('waiting', handleWaitingOrStalled);
    video.addEventListener('stalled', handleWaitingOrStalled);
    video.addEventListener('error', handleError);
  });
  motion.addEventListener('change', motionChanged);
  document.addEventListener('visibilitychange', sync);

  return {
    setPaused(paused: boolean) {
      userPaused = paused;
      sync();
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      observer.disconnect();
      motion.removeEventListener('change', motionChanged);
      document.removeEventListener('visibilitychange', sync);
      stopMotionLoop();
      videos.forEach((video) => {
        video.removeEventListener('timeupdate', checkTime);
        video.removeEventListener('ended', checkTime);
        video.removeEventListener('playing', handlePlaying);
        video.removeEventListener('waiting', handleWaitingOrStalled);
        video.removeEventListener('stalled', handleWaitingOrStalled);
        video.removeEventListener('error', handleError);
      });
      detachSources();
    },
  };
}
