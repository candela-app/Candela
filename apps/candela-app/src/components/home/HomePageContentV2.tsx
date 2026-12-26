'use client';

import Link from 'next/link';
import React from 'react';
import { ArrowRightIcon, LogOutIcon, UserIcon } from '@/components/icons/VectorIcons';
import { LandingSections } from './LandingSections';
import styles from './HomePageContentV2.module.css';

const FOOTER_LINKS = [
  {
    title: 'Kandela',
    links: [
      ['How it works', '#how-it-works'],
      ['Activities', '#activities'],
      ['For doctors', '#analytics'],
      ['For hospitals', '#hospitals'],
      ['Contact us', '/contact'],
    ],
  },
  {
    title: 'Account',
    links: [
      ['Create account', '/signup'],
      ['Sign in', '/login'],
    ],
  },
  {
    title: 'Policies',
    links: [
      ['Privacy', '/privacy'],
      ['Terms', '/terms'],
      ['Medical disclaimer', '/terms#medical'],
    ],
  },
];

interface HomePageContentProps {
  onOpenDashboard: () => void;
  onSelectFamily?: (familyId: string) => void;
  isAuthenticated?: boolean;
  authLoading?: boolean;
  userName?: string;
  userEmail?: string;
  userRole?: string;
  onSignOut?: () => void;
}

export function HomePageContent({
  onOpenDashboard,
  onSelectFamily,
  isAuthenticated = false,
  authLoading = false,
  userName,
  userEmail,
  userRole,
  onSignOut,
}: HomePageContentProps) {
  const productMenuRef = React.useRef<HTMLDivElement>(null);
  const accountMenuRef = React.useRef<HTMLDivElement>(null);
  const heroVideoRef = React.useRef<HTMLVideoElement>(null);
  const ctaRowRef = React.useRef<HTMLDivElement>(null);
  const scrollFrameRef = React.useRef<number | null>(null);
  const [isHeaderVisible, setIsHeaderVisible] = React.useState(true);
  const [isProductMenuOpen, setIsProductMenuOpen] = React.useState(false);
  const [isAccountMenuOpen, setIsAccountMenuOpen] = React.useState(false);

  // Instant session detection to eliminate "Checking session..." delay
  const [hasCachedSession, setHasCachedSession] = React.useState<boolean | null>(null);

  React.useEffect(() => {
    try {
      const hint = localStorage.getItem('candela_has_session');
      if (hint === 'true') {
        setHasCachedSession(true);
      } else if (hint === 'false') {
        setHasCachedSession(false);
      }
    } catch {
      // Ignore storage errors in restricted browser modes
    }
  }, []);

  React.useEffect(() => {
    if (!authLoading) {
      try {
        localStorage.setItem('candela_has_session', isAuthenticated ? 'true' : 'false');
      } catch {
        // Ignore storage errors
      }
    }
  }, [authLoading, isAuthenticated]);

  const isUserAuthenticated = isAuthenticated || (authLoading && hasCachedSession === true);
  const dashboardLabel = isUserAuthenticated ? 'Open Dashboard' : 'Get Started';

  React.useEffect(() => {
    return () => {
      if (scrollFrameRef.current !== null) cancelAnimationFrame(scrollFrameRef.current);
    };
  }, []);

  const scrollToHome = () => {
    const scrollingElement = document.scrollingElement ?? document.documentElement;
    const start = scrollingElement.scrollTop || window.scrollY;
    if (start <= 0) return;

    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      scrollingElement.scrollTop = 0;
      return;
    }

    if (scrollFrameRef.current !== null) cancelAnimationFrame(scrollFrameRef.current);
    const duration = Math.min(1600, Math.max(800, start * 0.55));
    const startedAt = performance.now();

    const step = (now: number) => {
      const progress = Math.min(1, (now - startedAt) / duration);
      const eased = 1 - (1 - progress) ** 3;
      const next = Math.round(start * (1 - eased));
      scrollingElement.scrollTop = next;
      if (progress < 1) {
        scrollFrameRef.current = requestAnimationFrame(step);
        return;
      }
      scrollFrameRef.current = null;
    };

    scrollFrameRef.current = requestAnimationFrame(step);
  };

  React.useEffect(() => {
    document.documentElement.classList.add(styles.hideScrollbar);
    return () => document.documentElement.classList.remove(styles.hideScrollbar);
  }, []);

  React.useEffect(() => {
    const updateHeaderVisibility = () => {
      setIsHeaderVisible(window.scrollY < 24);
    };

    updateHeaderVisibility();
    window.addEventListener('scroll', updateHeaderVisibility, { passive: true });
    window.addEventListener('resize', updateHeaderVisibility);

    return () => {
      window.removeEventListener('scroll', updateHeaderVisibility);
      window.removeEventListener('resize', updateHeaderVisibility);
    };
  }, []);

  React.useEffect(() => {
    if (!isHeaderVisible) {
      setIsProductMenuOpen(false);
      setIsAccountMenuOpen(false);
    }
  }, [isHeaderVisible]);

  React.useEffect(() => {
    if (!isProductMenuOpen && !isAccountMenuOpen) return;

    const closeOnOutsidePointer = (event: PointerEvent) => {
      const target = event.target as Node;
      if (isProductMenuOpen && !productMenuRef.current?.contains(target)) {
        setIsProductMenuOpen(false);
      }
      if (isAccountMenuOpen && !accountMenuRef.current?.contains(target)) {
        setIsAccountMenuOpen(false);
      }
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setIsProductMenuOpen(false);
      setIsAccountMenuOpen(false);
    };

    document.addEventListener('pointerdown', closeOnOutsidePointer);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('pointerdown', closeOnOutsidePointer);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [isProductMenuOpen, isAccountMenuOpen]);

  React.useEffect(() => {
    const video = heroVideoRef.current;
    const row = ctaRowRef.current;
    if (!video || !row) return;

    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const canvas = document.createElement('canvas');
    canvas.width = 48;
    canvas.height = 27;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;

    let frameId = 0;
    let lastSampleAt = 0;

    const sampleVideoIntoButtons = (now: number) => {
      frameId = window.requestAnimationFrame(sampleVideoIntoButtons);
      if (prefersReducedMotion.matches || document.hidden) return;
      if (now - lastSampleAt < 90) return;
      if (video.readyState < 2) return;
      lastSampleAt = now;

      try {
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        // Sample mid/lower frame — roughly where the CTAs sit over the hero.
        const { data } = ctx.getImageData(10, 14, 28, 10);
        let r = 0;
        let g = 0;
        let b = 0;
        let count = 0;
        for (let i = 0; i < data.length; i += 16) {
          r += data[i];
          g += data[i + 1];
          b += data[i + 2];
          count += 1;
        }
        if (!count) return;
        r = Math.round(r / count);
        g = Math.round(g / count);
        b = Math.round(b / count);
        const luma = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
        row.style.setProperty('--video-r', String(r));
        row.style.setProperty('--video-g', String(g));
        row.style.setProperty('--video-b', String(b));
        row.style.setProperty('--video-luma', luma.toFixed(3));
        row.style.setProperty('--video-glow', `${Math.round(0.18 + luma * 0.35)}`);
        if (row.dataset.pointerActive !== 'true') {
          const idleAngle = ((now / 36) % 360) - 180;
          row.style.setProperty('--refraction-idle', `${idleAngle.toFixed(1)}deg`);
        }
      } catch {
        // Ignore canvas security / decode edge cases.
      }
    };

    frameId = window.requestAnimationFrame(sampleVideoIntoButtons);
    return () => window.cancelAnimationFrame(frameId);
  }, []);

  const moveBorderRefraction = (event: React.PointerEvent<HTMLElement>) => {
    if (event.pointerType === 'touch') return;
    ctaRowRef.current?.setAttribute('data-pointer-active', 'true');
    const rect = event.currentTarget.getBoundingClientRect();
    const angle =
      (Math.atan2(
        event.clientY - (rect.top + rect.height / 2),
        event.clientX - (rect.left + rect.width / 2),
      ) *
        180) /
      Math.PI;
    event.currentTarget.style.setProperty('--refraction-angle', `${angle}deg`);
  };
  const resetBorderRefraction = (event: React.PointerEvent<HTMLElement>) => {
    ctaRowRef.current?.removeAttribute('data-pointer-active');
    event.currentTarget.style.removeProperty('--refraction-angle');
  };

  return (
    <div className="relative min-h-dvh overflow-hidden bg-slate-950 text-white">
      {isHeaderVisible ? (
        <header className="fixed inset-x-0 top-0 z-50 px-3 pt-3 sm:px-6">
          <div className="mx-auto flex h-16 max-w-7xl items-center gap-4">
            <Link href="/" className="flex items-center gap-2 rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600">
              <img src="/kandela-wordmark-white.png" alt="Kandela" className="h-12 w-auto object-contain" />
            </Link>

            <div className="ml-auto hidden h-14 items-center gap-2 sm:flex">
              <nav aria-label="Homepage" className="hidden items-center gap-1 lg:flex">
                <div ref={productMenuRef} className="relative">
                  <button
                    type="button"
                    aria-expanded={isProductMenuOpen}
                    aria-controls="product-menu"
                    aria-haspopup="menu"
                    onClick={() => {
                      setIsAccountMenuOpen(false);
                      setIsProductMenuOpen((open) => !open);
                    }}
                    className={`${styles.navGlassLink} inline-flex items-center gap-1 rounded-xl px-3 py-2 text-sm font-bold focus:outline-none focus-visible:ring-2 focus-visible:ring-white/50`}
                  >
                    <span className="relative z-10 inline-flex items-center gap-1">
                      Product
                      <svg aria-hidden viewBox="0 0 20 20" className={`h-4 w-4 transition ${isProductMenuOpen ? 'rotate-180' : ''}`}>
                        <path d="M5 7.5 10 12.5 15 7.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                      </svg>
                    </span>
                  </button>
                  {isProductMenuOpen ? (
                    <div
                      id="product-menu"
                      role="menu"
                      aria-label="Product"
                      className={`${styles.liquidGlassCard} ${styles.liquidGlassCardDark} ${styles.productMenu} min-w-52 rounded-2xl p-2 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.35),0_18px_40px_-24px_rgba(0,0,0,0.65)]`}
                    >
                      {[
                        ['How it works', '#how-it-works'],
                        ['Activities', '#activities'],
                        ['For doctors', '#analytics'],
                        ['For hospitals', '#hospitals'],
                        ['Privacy', '#security'],
                      ].map(([label, href]) => (
                        <a
                          key={href}
                          href={href}
                          role="menuitem"
                          onClick={() => setIsProductMenuOpen(false)}
                          className="block rounded-xl px-3 py-2 text-sm font-bold text-white [text-shadow:0_1px_8px_rgba(15,23,42,0.75)] transition hover:bg-white/10 hover:text-blue-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-300"
                        >
                          {label}
                        </a>
                      ))}
                    </div>
                  ) : null}
                </div>
                <Link
                  href="/blog"
                  className={`${styles.navGlassLink} rounded-xl px-3 py-2 text-sm font-bold focus:outline-none focus-visible:ring-2 focus-visible:ring-white/50`}
                >
                  <span className="relative z-10">Blogs</span>
                </Link>
                <Link
                  href="/contact"
                  className={`${styles.navGlassLink} rounded-xl px-3 py-2 text-sm font-bold focus:outline-none focus-visible:ring-2 focus-visible:ring-white/50`}
                >
                  <span className="relative z-10">Contact Us</span>
                </Link>
                <a
                  href="#about"
                  className={`${styles.navGlassLink} rounded-xl px-3 py-2 text-sm font-bold focus:outline-none focus-visible:ring-2 focus-visible:ring-white/50`}
                >
                  <span className="relative z-10">About</span>
                </a>
              </nav>

              <div className="flex items-center gap-2">
                {!isUserAuthenticated ? (
                  <Link
                    href="/login"
                    className={`${styles.navGlassLink} rounded-xl px-3 py-2 text-sm font-extrabold focus:outline-none focus-visible:ring-2 focus-visible:ring-white/50`}
                  >
                    <span className="relative z-10">Sign in</span>
                  </Link>
                ) : (
                  <div ref={accountMenuRef} className="relative">
                    <button
                      type="button"
                      aria-expanded={isAccountMenuOpen}
                      aria-controls="account-menu"
                      aria-haspopup="menu"
                      aria-label={userName ? `Account menu for ${userName}` : 'Account menu'}
                      onClick={() => {
                        setIsProductMenuOpen(false);
                        setIsAccountMenuOpen((open) => !open);
                      }}
                      className={`${styles.navGlassLink} inline-flex h-9 w-9 items-center justify-center rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-white/50`}
                    >
                      <span className="relative z-10">
                        <UserIcon className="h-5 w-5" />
                      </span>
                    </button>
                    {isAccountMenuOpen ? (
                      <div
                        id="account-menu"
                        role="menu"
                        aria-label="Account"
                        className={`${styles.liquidGlassCard} ${styles.liquidGlassCardDark} ${styles.accountMenu} w-64 rounded-2xl p-2 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.35),0_18px_40px_-24px_rgba(0,0,0,0.65)]`}
                      >
                        <div className="px-3 pb-2 pt-3">
                          {userName ? (
                            <p
                              className="truncate text-sm font-bold text-white [text-shadow:0_1px_8px_rgba(15,23,42,0.75)]"
                              title={userRole === 'patient' ? `user-${userName}` : userName}
                            >
                              {userRole === 'patient' ? `user-${userName}` : userName}
                            </p>
                          ) : null}
                          {userEmail ? (
                            <p className="mt-2 truncate text-xs font-medium text-white/85 [text-shadow:0_1px_8px_rgba(15,23,42,0.75)]" title={userEmail}>
                              {userEmail}
                            </p>
                          ) : null}
                        </div>
                        <div className="mx-2 h-px bg-white/15" />
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setIsAccountMenuOpen(false);
                            onSignOut?.();
                          }}
                          className="mt-1 flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-sm font-bold text-white [text-shadow:0_1px_8px_rgba(15,23,42,0.75)] transition hover:bg-red-500/15 hover:text-red-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-red-300"
                        >
                          <LogOutIcon className="h-4 w-4" />
                          Sign out
                        </button>
                      </div>
                    ) : null}
                  </div>
                )}
              </div>
            </div>
          </div>
        </header>
      ) : null}

      <main className="relative z-10">
        <div className="lg:flex lg:h-dvh lg:flex-col">
        <section className="relative flex min-h-[720px] items-center overflow-hidden bg-slate-950 px-5 pb-16 pt-32 text-white sm:px-8 lg:min-h-0 lg:flex-1">
          <div aria-hidden className="absolute inset-0">
            <video
              ref={heroVideoRef}
              autoPlay
              loop
              muted
              playsInline
              preload="auto"
              poster="/hero-background.jpg"
              className="absolute inset-0 h-full w-full object-cover object-center pointer-events-none"
              crossOrigin="anonymous"
            >
              <source src="/hero-background.mp4" type="video/mp4" />
              <img
                src="/hero-background.jpg"
                alt=""
                className="absolute inset-0 h-full w-full object-cover object-center"
              />
            </video>
            <div className="absolute inset-0 bg-slate-950/60" />
            <div className="absolute inset-0 bg-gradient-to-b from-slate-950/30 via-transparent to-slate-950/65" />
            <div className="absolute left-[12%] top-[5%] h-80 w-80 rounded-full bg-blue-600/25 blur-[100px]" />
            <div className="absolute bottom-[-10%] right-[5%] h-96 w-96 rounded-full bg-cyan-500/20 blur-[110px]" />
          </div>

          <div className="relative mx-auto w-full max-w-4xl text-center">
            <div className="mx-auto max-w-4xl">
              <h1 className="text-[clamp(1.15rem,5vw,1.45rem)] font-extrabold leading-[1.15] tracking-[-0.04em] sm:text-[2rem] md:text-5xl lg:text-[3.6rem]">
                <span className="block whitespace-nowrap">Interactive vision therapy,</span>
                <span className="mt-1 block whitespace-nowrap">
                  built around{' '}
                  <span className="bg-gradient-to-r from-blue-300 via-sky-200 to-emerald-200 bg-clip-text text-transparent">
                    measurable progress
                  </span>
                </span>
              </h1>
              <p className="mx-auto mt-6 max-w-2xl text-sm leading-6 text-slate-300 sm:text-lg sm:leading-8">
                Configurable visual and cognitive exercises for patients and clinicians, with clear session
                results and progress analytics across supported devices.
              </p>
              <div ref={ctaRowRef} className={`${styles.ctaReactiveRow} mt-8 flex flex-row justify-center gap-3`}>
                <button
                  type="button"
                  onClick={onOpenDashboard}
                  onPointerMove={moveBorderRefraction}
                  onPointerLeave={resetBorderRefraction}
                  className={`${styles.liquidGlassControl} group relative isolate inline-flex items-center justify-center gap-2 overflow-hidden whitespace-nowrap rounded-full px-3 py-3.5 text-sm font-bold text-white transition duration-300 hover:-translate-y-0.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-white/60 active:translate-y-0 active:scale-[0.98] motion-reduce:transform-none sm:px-7 sm:text-base`}
                >
                  <span aria-hidden className={styles.glassSheen} />
                  <span aria-hidden className={styles.videoReactiveGlow} />
                  <span aria-hidden className={styles.refractionBorder} />
                  <span aria-hidden className="absolute inset-x-5 top-px h-px rounded-full bg-gradient-to-r from-transparent via-white/70 to-transparent" />
                  <span className="relative z-10 flex items-center gap-2 drop-shadow-[0_1px_1px_rgba(0,0,0,0.35)]">
                    {dashboardLabel}
                    <ArrowRightIcon className="h-4 w-4" />
                  </span>
                </button>
                <a
                  href="#how-it-works"
                  onPointerMove={moveBorderRefraction}
                  onPointerLeave={resetBorderRefraction}
                  className={`${styles.liquidGlassControl} group relative isolate inline-flex items-center justify-center overflow-hidden whitespace-nowrap rounded-full px-3 py-3.5 text-sm font-bold text-white transition duration-300 hover:-translate-y-0.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-white/60 active:translate-y-0 active:scale-[0.98] motion-reduce:transform-none sm:px-7 sm:text-base`}
                >
                  <span aria-hidden className={styles.glassSheen} />
                  <span aria-hidden className={styles.videoReactiveGlow} />
                  <span aria-hidden className={`${styles.refractionBorder} ${styles.refractionBorderNeutral}`} />
                  <span aria-hidden className="absolute inset-x-5 top-px h-px rounded-full bg-gradient-to-r from-transparent via-white/60 to-transparent" />
                  <span className="relative z-10 drop-shadow-[0_1px_1px_rgba(0,0,0,0.35)]">See how it works</span>
                </a>
              </div>
              <p className="mx-auto mt-5 flex max-w-2xl items-center justify-center gap-2 text-xs leading-5 text-slate-400">
                <svg aria-hidden viewBox="0 0 24 24" className="h-4 w-4 shrink-0 text-slate-300" fill="none">
                  <path
                    d="M12 3 19 6v5c0 4.5-2.7 7.8-7 10-4.3-2.2-7-5.5-7-10V6l7-3Z"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinejoin="round"
                  />
                  <path d="m9.2 12 1.8 1.8 3.9-4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
                <span>Therapy-support software. Not a diagnostic tool or a substitute for professional medical advice.</span>
              </p>
            </div>
          </div>
        </section>
        </div>

        <LandingSections
          onSelectFamily={(id) => (onSelectFamily ? onSelectFamily(id) : onOpenDashboard())}
          onOpenDashboard={onOpenDashboard}
          isAuthenticated={isUserAuthenticated}
        />
      </main>

      <footer id="footer" className="relative z-10 bg-slate-950 px-5 pb-24 text-slate-300 sm:pb-10">
        <div className="mx-auto max-w-[1080px] border-t border-white/15 pt-12">
          <div className="grid gap-10 sm:grid-cols-2 lg:grid-cols-[1.6fr_repeat(3,1fr)]">
            <div>
              <img src="/kandela-wordmark-white.png" alt="Kandela" className="-ml-8 h-10 w-auto object-contain" />
              <p className="mt-3 max-w-xs text-[15px] leading-7">
                Guided practice at home that adds to your clinical therapy.
              </p>
            </div>
            {FOOTER_LINKS.map(({ title, links }) => (
              <div key={title}>
                <h2 className="text-[15px] font-semibold text-white">{title}</h2>
                <ul className="mt-3 space-y-1 text-[15px]">
                  {links.map(([label, href]) => (
                    <li key={href}>
                      <Link href={href} className="inline-block py-1 hover:text-white hover:underline">
                        {label}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
          <div className="mt-12 flex flex-col gap-2 text-sm text-slate-400 sm:flex-row sm:justify-between">
            <p>© {new Date().getFullYear()} Kandela. All rights reserved.</p>
            <p>A Measure of Light, A Measure of Progress</p>
          </div>
        </div>
      </footer>

      {!isHeaderVisible ? (
        <button
          type="button"
          aria-label="Back to top of home"
          onClick={scrollToHome}
          className="fixed bottom-6 right-6 z-40 inline-flex h-12 w-12 items-center justify-center rounded-full bg-slate-900 text-white ring-1 ring-white/30 focus:outline-none focus-visible:ring-4 focus-visible:ring-blue-300"
        >
          <svg aria-hidden viewBox="0 0 20 20" className="relative z-10 h-5 w-5" fill="none">
            <path d="M10 15V5M5.5 9.5 10 5l4.5 4.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
      ) : null}
    </div>
  );
}
