'use client';

import { imageUrl, waitForImageDecode } from '@/lib/images';
import { useRetryingImageSrc } from '@/components/retrying-image';
import { usePathname, useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import {
  PAGE_TRANSITION_EVENT,
  type PageTransitionRequest,
} from '@/lib/page-transition';

type Phase = 'idle' | 'playing' | 'arrived' | 'leaving';

/**
 * Spotlight-iris transition overlay, mounted once in the root layout so it
 * survives the route change and can fade out over the destination page.
 *
 * Flow: house lights dim, an iris opens from the click point revealing the
 * destination backdrop (always a landscape backdrop, never a poster), the
 * title settles, then the router navigates underneath and the overlay
 * fades away. Navigation is never blocked: if the route does not change,
 * a safety timer hides the overlay; reduced motion gets a simple fade.
 */
export function PageTransition() {
  const router = useRouter();
  const pathname = usePathname();
  const [phase, setPhase] = useState<Phase>('idle');
  const [request, setRequest] = useState<PageTransitionRequest | null>(null);
  const [irisStarted, setIrisStarted] = useState(false);
  const timersRef = useRef<Array<ReturnType<typeof setTimeout>>>([]);
  const phaseRef = useRef<Phase>('idle');
  const startPathRef = useRef<string | null>(null);

  const clearTimers = useCallback(() => {
    timersRef.current.forEach(clearTimeout);
    timersRef.current = [];
  }, []);

  const setPhaseBoth = useCallback((next: Phase) => {
    phaseRef.current = next;
    setPhase(next);
  }, []);

  const finish = useCallback(() => {
    clearTimers();
    setPhaseBoth('leaving');
    timersRef.current.push(
      setTimeout(() => {
        setPhaseBoth('idle');
        setRequest(null);
        document.body.style.overflow = '';
      }, 480),
    );
  }, [clearTimers, setPhaseBoth]);

  useEffect(() => {
    function onRequest(event: Event) {
      const detail = (event as CustomEvent<PageTransitionRequest>).detail;
      if (!detail || phaseRef.current !== 'idle') {
        return;
      }

      // Claim the navigation: the caller must not also push.
      event.preventDefault();
      clearTimers();
      startPathRef.current = pathname;
      setRequest(detail);
      setIrisStarted(false);
      setPhaseBoth('playing');
      document.body.style.overflow = 'hidden';

      const reduceMotion = window.matchMedia(
        '(prefers-reduced-motion: reduce)',
      ).matches;
      const navigateAt = reduceMotion ? 160 : 980;

      // Navigate once the iris animation has had its time AND the
      // backdrop is decoded/paintable, so the reveal shows the real
      // image instead of a late pop-in when the click beat the hover
      // preload. The decode wait is capped: navigation never hangs
      // on a slow network, it just proceeds after the cap.
      const animationDone = new Promise<void>((resolve) => {
        timersRef.current.push(setTimeout(resolve, navigateAt));
      });
      // Wash preset (780px): identical URL to the detail banner and to
      // the hover preload, so this is normally a cache hit. The
      // 1280px backdrop was too heavy for a ~1s reveal and often
      // arrived after the transition had already ended.
      const backdropDecoded = waitForImageDecode(
        imageUrl(detail.backdropPath, 'wash'),
        navigateAt + 700,
      );
      // Iris waits for the wash image (decoded) or 400ms, whichever
      // first: dark background + title show immediately, the image
      // fades in when it lands instead of popping in late.
      void waitForImageDecode(imageUrl(detail.backdropPath, 'wash'), 400).then(
        () => {
          if (phaseRef.current === 'playing') {
            setIrisStarted(true);
          }
        },
      );
      void Promise.all([animationDone, backdropDecoded]).then(() => {
        if (phaseRef.current === 'playing') {
          router.push(detail.href);
        }
      });
      // Safety: never trap the user behind the overlay.
      timersRef.current.push(
        setTimeout(() => {
          if (phaseRef.current === 'playing') {
            finish();
          }
        }, 5000),
      );
    }

    window.addEventListener(PAGE_TRANSITION_EVENT, onRequest);
    return () => window.removeEventListener(PAGE_TRANSITION_EVENT, onRequest);
  }, [clearTimers, finish, pathname, router, setPhaseBoth]);

  // Destination rendered underneath: settle, then fade the overlay away.
  useEffect(() => {
    if (
      phaseRef.current === 'playing' &&
      startPathRef.current !== null &&
      pathname !== startPathRef.current
    ) {
      setPhaseBoth('arrived');
      timersRef.current.push(setTimeout(finish, 520));
    }
  }, [finish, pathname, setPhaseBoth]);

  useEffect(() => clearTimers, [clearTimers]);

  const backdropUrl = imageUrl(request?.backdropPath, 'wash') ?? '/hero.jpg';
  const backdropRetry = useRetryingImageSrc(backdropUrl);

  if (phase === 'idle' || request === null) {
    return null;
  }

  const style = {
    '--ox': `${request.originX}%`,
    '--oy': `${request.originY}%`,
  } as CSSProperties;

  return (
    <div
      aria-hidden="true"
      style={style}
      className={`fixed inset-0 z-[200] overflow-hidden bg-[#0e1110] ${
        phase === 'playing' || phase === 'arrived' ? 'pt-play' : ''
      } ${irisStarted || phase === 'arrived' ? 'pt-iris' : ''} ${
        phase === 'arrived' ? 'pt-arrived' : ''
      } ${phase === 'leaving' ? 'pt-leaving pointer-events-none' : ''}`}
    >
      {!backdropRetry.failed ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          decoding="async"
          src={backdropRetry.retrySrc}
          alt=""
          fetchPriority="high"
          onLoad={backdropRetry.onLoad}
          onError={backdropRetry.onError}
          className={`pt-img absolute inset-0 h-full w-full object-cover object-[center_30%] ${
            backdropRetry.loaded ? 'opacity-100' : 'opacity-0'
          }`}
        />
      ) : null}
      <div className="pt-dim pointer-events-none absolute inset-0" />
      <div
        className="pt-ring pointer-events-none absolute h-[26px] w-[26px] rounded-full border-2 border-emerald-400/85 opacity-0 shadow-[0_0_34px_rgba(184,205,194,0.55),inset_0_0_18px_rgba(184,205,194,0.35)]"
        style={{
          left: `${request.originX}%`,
          top: `${request.originY}%`,
          marginLeft: -13,
          marginTop: -13,
        }}
      />
      <div className="absolute inset-0 z-[2] flex flex-col items-center justify-center gap-2.5 p-6 text-center">
        <p className="pt-kicker m-0 text-xs font-bold uppercase tracking-[0.22em] text-emerald-300 opacity-0">
          Finished Series
        </p>
        <p className="pt-title m-0 text-4xl font-bold tracking-tight text-white opacity-0 [text-shadow:0_6px_34px_rgba(0,0,0,0.8)] sm:text-6xl">
          {request.title}
        </p>
      </div>
    </div>
  );
}
