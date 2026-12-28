import assert from 'node:assert/strict';
import test from 'node:test';
import {
  startHeroPlayback,
  type HeroFallbackReason,
  type HeroMediaStatus,
} from '../src/components/heroPlayback.ts';

type Listener = (event?: Event) => void;

class FakeEmitter {
  private listeners = new Map<string, Set<Listener>>();

  addEventListener(type: string, listener: Listener, options?: { once?: boolean }) {
    const wrapped: Listener = options?.once
      ? (event) => {
          this.removeEventListener(type, wrapped);
          listener(event);
        }
      : listener;
    let set = this.listeners.get(type);
    if (!set) {
      set = new Set();
      this.listeners.set(type, set);
    }
    set.add(wrapped);
    if (options?.once) {
      (listener as { __once?: Listener }).__once = wrapped;
    }
  }

  removeEventListener(type: string, listener: Listener) {
    const set = this.listeners.get(type);
    if (!set) return;
    set.delete(listener);
    const wrapped = (listener as { __once?: Listener }).__once;
    if (wrapped) set.delete(wrapped);
  }

  emit(type: string, target?: unknown) {
    const set = this.listeners.get(type);
    if (!set) return;
    for (const listener of [...set]) {
      listener({ target } as Event);
    }
  }

  listenerCount(type: string): number {
    return this.listeners.get(type)?.size ?? 0;
  }
}

function createFakeVideo(options?: {
  canPlay?: boolean;
  playBehavior?: () => Promise<void>;
}) {
  const emitter = new FakeEmitter();
  const attrs = new Map<string, string>();
  let paused = true;
  let loadCalls = 0;

  const video = {
    readyState: 0,
    currentTime: 0,
    duration: 10,
    ended: false,
    preload: 'none',
    style: { opacity: '0', zIndex: '' },
    get paused() {
      return paused;
    },
    get loadCalls() {
      return loadCalls;
    },
    get src() {
      return attrs.get('src') ?? '';
    },
    set src(value: string) {
      attrs.set('src', value);
    },
    hasAttribute(name: string) {
      return attrs.has(name);
    },
    removeAttribute(name: string) {
      attrs.delete(name);
    },
    canPlayType() {
      return options?.canPlay === false ? '' : 'probably';
    },
    load() {
      loadCalls++;
    },
    pause() {
      paused = true;
    },
    async play() {
      if (options?.playBehavior) {
        await options.playBehavior();
      }
      paused = false;
    },
    addEventListener: emitter.addEventListener.bind(emitter),
    removeEventListener: emitter.removeEventListener.bind(emitter),
    emit(type: string) {
      emitter.emit(type, video);
    },
    listenerCount: emitter.listenerCount.bind(emitter),
  };

  return video;
}

function installGlobals(options?: { reducedMotion?: boolean; hidden?: boolean }) {
  const docEmitter = new FakeEmitter();
  const motionEmitter = new FakeEmitter();
  let observerCallback: ((entries: Array<{ isIntersecting: boolean }>) => void) | null = null;
  let observerDisconnected = false;
  let nextFrameId = 1;
  const rafCallbacks = new Map<number, FrameRequestCallback>();
  let fakeNow = 1000;

  const motion = {
    matches: Boolean(options?.reducedMotion),
    addEventListener: motionEmitter.addEventListener.bind(motionEmitter),
    removeEventListener: motionEmitter.removeEventListener.bind(motionEmitter),
    setMatches(value: boolean) {
      motion.matches = value;
      motionEmitter.emit('change');
    },
  };

  const fakeDocument = {
    hidden: Boolean(options?.hidden),
    addEventListener: docEmitter.addEventListener.bind(docEmitter),
    removeEventListener: docEmitter.removeEventListener.bind(docEmitter),
    setHidden(value: boolean) {
      fakeDocument.hidden = value;
      docEmitter.emit('visibilitychange');
    },
  };

  const prevWindow = globalThis.window;
  const prevDocument = globalThis.document;
  const prevIO = globalThis.IntersectionObserver;
  const prevRAF = globalThis.requestAnimationFrame;
  const prevCAF = globalThis.cancelAnimationFrame;
  const prevPerf = globalThis.performance;

  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: { matchMedia: () => motion },
  });
  Object.defineProperty(globalThis, 'document', {
    configurable: true,
    value: fakeDocument,
  });
  Object.defineProperty(globalThis, 'IntersectionObserver', {
    configurable: true,
    value: class FakeIntersectionObserver {
      constructor(cb: (entries: Array<{ isIntersecting: boolean }>) => void) {
        observerCallback = cb;
      }
      observe() {}
      disconnect() {
        observerDisconnected = true;
      }
    },
  });
  Object.defineProperty(globalThis, 'requestAnimationFrame', {
    configurable: true,
    value: (cb: FrameRequestCallback) => {
      const id = nextFrameId++;
      rafCallbacks.set(id, cb);
      return id;
    },
  });
  Object.defineProperty(globalThis, 'cancelAnimationFrame', {
    configurable: true,
    value: (id: number) => {
      rafCallbacks.delete(id);
    },
  });
  Object.defineProperty(globalThis, 'performance', {
    configurable: true,
    value: { now: () => fakeNow },
  });

  return {
    intersect(isIntersecting: boolean) {
      observerCallback?.([{ isIntersecting }]);
    },
    isObserverDisconnected() {
      return observerDisconnected;
    },
    advanceNow(ms: number) {
      fakeNow += ms;
    },
    motion,
    fakeDocument,
    restore() {
      Object.defineProperty(globalThis, 'window', { configurable: true, value: prevWindow });
      Object.defineProperty(globalThis, 'document', { configurable: true, value: prevDocument });
      Object.defineProperty(globalThis, 'IntersectionObserver', { configurable: true, value: prevIO });
      Object.defineProperty(globalThis, 'requestAnimationFrame', { configurable: true, value: prevRAF });
      Object.defineProperty(globalThis, 'cancelAnimationFrame', { configurable: true, value: prevCAF });
      Object.defineProperty(globalThis, 'performance', { configurable: true, value: prevPerf });
    },
  };
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

test('stays loading until canplay and play resolve, then enters playing', async () => {
  const env = installGlobals();
  try {
    const events: Array<[HeroMediaStatus, HeroFallbackReason | undefined]> = [];
    const first = createFakeVideo();
    const second = createFakeVideo();
    const controller = startHeroPlayback(
      {} as HTMLElement,
      [first as unknown as HTMLVideoElement, second as unknown as HTMLVideoElement],
      {
        loadTimeoutMs: 500,
        onStatusChange: (status, reason) => events.push([status, reason]),
      },
    );

    env.intersect(true);
    await wait(10);
    assert.equal(events.length, 0);
    assert.equal(first.src, '/videos/honey-animation.mp4');

    first.readyState = 3;
    first.emit('canplay');
    await wait(20);
    assert.deepEqual(events, [['playing', undefined]]);
    assert.equal(second.src, '/videos/honey-animation.mp4');

    controller.destroy();
  } finally {
    env.restore();
  }
});

test('falls back with load-timeout when video never reaches canplay', async () => {
  const env = installGlobals();
  try {
    const events: Array<[HeroMediaStatus, HeroFallbackReason | undefined]> = [];
    const first = createFakeVideo();
    const second = createFakeVideo();
    const controller = startHeroPlayback(
      {} as HTMLElement,
      [first as unknown as HTMLVideoElement, second as unknown as HTMLVideoElement],
      {
        loadTimeoutMs: 60,
        onStatusChange: (status, reason) => events.push([status, reason]),
      },
    );

    env.intersect(true);
    await wait(100);
    assert.deepEqual(events, [['fallback', 'load-timeout']]);
    assert.equal(first.hasAttribute('src'), false);
    assert.equal(second.hasAttribute('src'), false);
    controller.destroy();
  } finally {
    env.restore();
  }
});

test('falls back immediately for empty url or unsupported format', () => {
  const env = installGlobals();
  try {
    const eventsA: Array<[HeroMediaStatus, HeroFallbackReason | undefined]> = [];
    const c1 = startHeroPlayback(
      {} as HTMLElement,
      [createFakeVideo() as unknown as HTMLVideoElement, createFakeVideo() as unknown as HTMLVideoElement],
      {
        source: '   ',
        onStatusChange: (status, reason) => eventsA.push([status, reason]),
      },
    );
    assert.deepEqual(eventsA, [['fallback', 'unsupported-format']]);
    c1.destroy();

    const eventsB: Array<[HeroMediaStatus, HeroFallbackReason | undefined]> = [];
    const v1 = createFakeVideo({ canPlay: false });
    const v2 = createFakeVideo({ canPlay: false });
    const c2 = startHeroPlayback(
      {} as HTMLElement,
      [v1 as unknown as HTMLVideoElement, v2 as unknown as HTMLVideoElement],
      {
        source: '/videos/honey.webm',
        onStatusChange: (status, reason) => eventsB.push([status, reason]),
      },
    );
    assert.deepEqual(eventsB, [['fallback', 'unsupported-format']]);
    assert.equal(v1.hasAttribute('src'), false);
    c2.destroy();
  } finally {
    env.restore();
  }
});

test('falls back with media-error on video error event', async () => {
  const env = installGlobals();
  try {
    const events: Array<[HeroMediaStatus, HeroFallbackReason | undefined]> = [];
    const first = createFakeVideo();
    const second = createFakeVideo();
    const controller = startHeroPlayback(
      {} as HTMLElement,
      [first as unknown as HTMLVideoElement, second as unknown as HTMLVideoElement],
      {
        loadTimeoutMs: 500,
        onStatusChange: (status, reason) => events.push([status, reason]),
      },
    );

    env.intersect(true);
    await wait(5);
    first.emit('error');
    await wait(10);
    assert.deepEqual(events, [['fallback', 'media-error']]);
    assert.equal(first.hasAttribute('src'), false);
    controller.destroy();
  } finally {
    env.restore();
  }
});

test('falls back with autoplay-blocked when play rejects with NotAllowedError', async () => {
  const env = installGlobals();
  try {
    const events: Array<[HeroMediaStatus, HeroFallbackReason | undefined]> = [];
    const first = createFakeVideo({
      playBehavior: async () => {
        const err = new Error('Autoplay prevented');
        err.name = 'NotAllowedError';
        throw err;
      },
    });
    const second = createFakeVideo();
    const controller = startHeroPlayback(
      {} as HTMLElement,
      [first as unknown as HTMLVideoElement, second as unknown as HTMLVideoElement],
      {
        loadTimeoutMs: 500,
        onStatusChange: (status, reason) => events.push([status, reason]),
      },
    );

    env.intersect(true);
    first.readyState = 3;
    first.emit('canplay');
    await wait(20);
    assert.deepEqual(events, [['fallback', 'autoplay-blocked']]);
    assert.equal(first.hasAttribute('src'), false);
    controller.destroy();
  } finally {
    env.restore();
  }
});

test('falls back on sustained stall and recovers from brief buffering', async () => {
  const env = installGlobals();
  try {
    const events: Array<[HeroMediaStatus, HeroFallbackReason | undefined]> = [];
    const first = createFakeVideo();
    const second = createFakeVideo();
    const controller = startHeroPlayback(
      {} as HTMLElement,
      [first as unknown as HTMLVideoElement, second as unknown as HTMLVideoElement],
      {
        loadTimeoutMs: 500,
        stallTimeoutMs: 80,
        stallCheckIntervalMs: 30,
        onStatusChange: (status, reason) => events.push([status, reason]),
      },
    );

    env.intersect(true);
    first.readyState = 3;
    first.emit('canplay');
    await wait(20);
    assert.deepEqual(events, [['playing', undefined]]);

    first.emit('waiting');
    await wait(30);
    first.currentTime = 0.5;
    first.emit('timeupdate');
    await wait(60);
    assert.deepEqual(events, [['playing', undefined]]);

    first.emit('stalled');
    env.advanceNow(100);
    await wait(120);
    assert.deepEqual(events, [
      ['playing', undefined],
      ['fallback', 'playback-stalled'],
    ]);
    controller.destroy();
  } finally {
    env.restore();
  }
});

test('respects prefers-reduced-motion without loading video', () => {
  const env = installGlobals({ reducedMotion: true });
  try {
    const events: Array<[HeroMediaStatus, HeroFallbackReason | undefined]> = [];
    const first = createFakeVideo();
    const second = createFakeVideo();
    const controller = startHeroPlayback(
      {} as HTMLElement,
      [first as unknown as HTMLVideoElement, second as unknown as HTMLVideoElement],
      {
        onStatusChange: (status, reason) => events.push([status, reason]),
      },
    );

    env.intersect(true);
    assert.deepEqual(events, [['fallback', 'reduced-motion']]);
    assert.equal(first.hasAttribute('src'), false);
    assert.equal(second.hasAttribute('src'), false);
    controller.destroy();
  } finally {
    env.restore();
  }
});

test('pauses stall tracking when tab hides and cleans up cleanly on destroy', async () => {
  const env = installGlobals();
  try {
    const events: Array<[HeroMediaStatus, HeroFallbackReason | undefined]> = [];
    const first = createFakeVideo();
    const second = createFakeVideo();
    const controller = startHeroPlayback(
      {} as HTMLElement,
      [first as unknown as HTMLVideoElement, second as unknown as HTMLVideoElement],
      {
        loadTimeoutMs: 80,
        stallTimeoutMs: 60,
        stallCheckIntervalMs: 25,
        onStatusChange: (status, reason) => events.push([status, reason]),
      },
    );

    env.intersect(true);
    first.readyState = 3;
    first.emit('canplay');
    await wait(20);
    assert.deepEqual(events, [['playing', undefined]]);

    env.fakeDocument.setHidden(true);
    env.advanceNow(500);
    await wait(90);
    assert.deepEqual(events, [['playing', undefined]]);

    controller.destroy();
    assert.equal(env.isObserverDisconnected(), true);
    assert.equal(first.listenerCount('error'), 0);
    assert.equal(first.listenerCount('waiting'), 0);
    assert.equal(first.hasAttribute('src'), false);
    first.emit('error');
    await wait(100);
    assert.deepEqual(events, [['playing', undefined]]);
  } finally {
    env.restore();
  }
});
