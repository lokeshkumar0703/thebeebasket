import { type FormEvent, useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import './NotesFromTheHive.css';

type NotesFromTheHiveProps = {
  apiBaseUrl: string;
  onNotice?: (message: string) => void;
};

type FormPhase = 'idle' | 'submitting' | 'success' | 'already' | 'error';

function validateEmailAddress(raw: string): string {
  const value = raw.trim();
  if (!value) return 'Please enter your email address to join the hive.';
  if (value.length > 254 || value.includes('..') || /\s/.test(value)) {
    return 'Enter a valid email address, such as you@example.com.';
  }
  const parts = value.split('@');
  if (parts.length !== 2) {
    return 'Enter a valid email address, such as you@example.com.';
  }
  const [local, domain] = parts;
  if (!local || local.length > 64 || !domain) {
    return 'Enter a valid email address, such as you@example.com.';
  }
  const labels = domain.split('.');
  if (
    labels.length < 2 ||
    labels.some((label) => !label || label.startsWith('-') || label.endsWith('-')) ||
    labels[labels.length - 1].length < 2
  ) {
    return 'Enter a valid email address, such as you@example.com.';
  }
  return '';
}

export default function NotesFromTheHive({ apiBaseUrl, onNotice }: NotesFromTheHiveProps) {
  const sectionRef = useRef<HTMLElement>(null);
  const medallionRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const stateCardRef = useRef<HTMLDivElement>(null);

  const [email, setEmail] = useState('');
  const [honeypot, setHoneypot] = useState('');
  const [fieldError, setFieldError] = useState('');
  const [apiError, setApiError] = useState('');
  const [phase, setPhase] = useState<FormPhase>('idle');
  const [submittedEmail, setSubmittedEmail] = useState('');

  // Subtle GSAP scroll entrance animation with prefers-reduced-motion respect.
  useEffect(() => {
    const section = sectionRef.current;
    if (!section) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const animTargets = section.querySelectorAll<HTMLElement>('[data-hive-animate]');
    if (!animTargets.length) return;

    const ctx = gsap.context(() => {
      gsap.set(animTargets, { opacity: 0, y: 20 });
      const observer = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            if (!entry.isIntersecting) continue;
            gsap.to(animTargets, {
              opacity: 1,
              y: 0,
              duration: 0.72,
              stagger: 0.09,
              ease: 'power3.out',
              clearProps: 'transform,opacity',
            });
            if (medallionRef.current) {
              gsap.fromTo(
                medallionRef.current,
                { scale: 0.88, rotate: -10 },
                { scale: 1, rotate: 0, duration: 0.85, ease: 'back.out(1.4)', clearProps: 'transform' },
              );
            }
            observer.disconnect();
            break;
          }
        },
        { threshold: 0.18 },
      );
      observer.observe(section);
      return () => observer.disconnect();
    }, sectionRef);

    return () => ctx.revert();
  }, []);

  // Gentle entrance when transitioning to confirmation or already-subscribed card.
  useEffect(() => {
    if ((phase !== 'success' && phase !== 'already') || !stateCardRef.current) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const tween = gsap.fromTo(
      stateCardRef.current,
      { opacity: 0, y: 14, scale: 0.98 },
      { opacity: 1, y: 0, scale: 1, duration: 0.48, ease: 'power3.out', clearProps: 'transform,opacity' },
    );
    return () => {
      tween.kill();
    };
  }, [phase]);

  const submitSubscription = async (overrideEmail?: string) => {
    if (phase === 'submitting') return;
    const candidate = (overrideEmail ?? email).trim();
    const validation = validateEmailAddress(candidate);
    if (validation) {
      setFieldError(validation);
      setApiError('');
      inputRef.current?.focus();
      return;
    }

    setFieldError('');
    setApiError('');
    setPhase('submitting');

    try {
      const response = await fetch(`${apiBaseUrl}/newsletter/subscribe`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: candidate.toLowerCase(),
          source: 'home_notes_from_hive',
          ...(honeypot ? { website: honeypot } : {}),
        }),
      });
      const result = (await response.json().catch(() => ({}))) as {
        data?: { alreadySubscribed?: boolean; subscriber?: { email?: string } };
        error?: { message?: string };
      };
      if (!response.ok) {
        throw new Error(
          result.error?.message ?? 'We couldn’t save your email right now. Please try again.',
        );
      }

      const normalized = result.data?.subscriber?.email ?? candidate.toLowerCase();
      setSubmittedEmail(normalized);
      if (result.data?.alreadySubscribed) {
        setPhase('already');
        onNotice?.('You’re already part of The Bee Basket family!');
      } else {
        setPhase('success');
        setEmail('');
        onNotice?.('Welcome to The Bee Basket family!');
      }
    } catch (error) {
      setPhase('error');
      setApiError(
        error instanceof TypeError
          ? 'We couldn’t reach our newsletter service. Check your connection and try again.'
          : error instanceof Error
            ? error.message
            : 'Something went wrong while subscribing. Please try again.',
      );
    }
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void submitSubscription();
  };

  const resetToForm = () => {
    setPhase('idle');
    setFieldError('');
    setApiError('');
    setSubmittedEmail('');
    window.setTimeout(() => inputRef.current?.focus(), 40);
  };

  return (
    <section
      className="hive-notes"
      ref={sectionRef}
      aria-labelledby="hive-notes-heading"
    >
      <div className="hive-notes__glow" aria-hidden="true" />
      <div className="hive-notes__grain" aria-hidden="true" />

      <div className="hive-notes__inner">
        <div
          className="hive-notes__medallion"
          ref={medallionRef}
          data-hive-animate
          aria-hidden="true"
        >
          <svg viewBox="0 0 64 64" width="38" height="38" fill="none">
            <polygon
              points="32,5 54,18 54,46 32,59 10,46 10,18"
              stroke="currentColor"
              strokeWidth="1.5"
              fill="rgba(244, 185, 66, 0.14)"
            />
            <polygon
              points="32,12 48,21 48,43 32,52 16,43 16,21"
              stroke="currentColor"
              strokeWidth="0.9"
              strokeOpacity="0.45"
            />
            <path
              d="M32 18V46M18 32H46M22.5 22.5L41.5 41.5M41.5 22.5L22.5 41.5"
              stroke="currentColor"
              strokeWidth="1.55"
              strokeLinecap="round"
            />
            <circle cx="32" cy="32" r="4.2" fill="#F4B942" stroke="currentColor" strokeWidth="1.4" />
          </svg>
        </div>

        <p className="hive-notes__eyebrow" data-hive-animate>
          NOTES FROM THE HIVE
        </p>
        <h2 id="hive-notes-heading" className="hive-notes__title" data-hive-animate>
          A little goodness in your <em>inbox.</em>
        </h2>
        <p className="hive-notes__subtitle" data-hive-animate>
          Seasonal harvest stories, fresh restock alerts, and warm subscriber offers straight from our beekeeper partners around Madurai.
        </p>

        {phase === 'success' ? (
          <div
            className="hive-notes__card hive-notes__card--success"
            ref={stateCardRef}
            role="status"
            aria-live="polite"
          >
            <span className="hive-notes__card-badge" aria-hidden="true">
              <span className="material-icons">check</span>
            </span>
            <h3>Welcome to The Bee Basket family!</h3>
            <p>
              You’re subscribed with{' '}
              <strong>{submittedEmail}</strong> — look out for seasonal Madurai harvest
              stories, restocks, and exclusive offers.
            </p>
            <div className="hive-notes__card-actions">
              <a className="hive-notes__shop-link" href="#/shop">
                Explore the honey
                <span className="material-icons" aria-hidden="true">arrow_forward</span>
              </a>
              <button
                type="button"
                className="hive-notes__text-btn"
                onClick={resetToForm}
              >
                Add another email
              </button>
            </div>
          </div>
        ) : phase === 'already' ? (
          <div
            className="hive-notes__card hive-notes__card--already"
            ref={stateCardRef}
            role="status"
            aria-live="polite"
          >
            <span className="hive-notes__card-badge hive-notes__card-badge--gold" aria-hidden="true">
              <span className="material-icons">favorite_border</span>
            </span>
            <h3>You’re already part of The Bee Basket family!</h3>
            <p>
              <strong>{submittedEmail}</strong> is already on our list. Stay tuned for our
              next Madurai harvest notes, fresh restocks, and subscriber-only offers.
            </p>
            <div className="hive-notes__card-actions">
              <a className="hive-notes__shop-link" href="#/shop">
                Browse the collection
                <span className="material-icons" aria-hidden="true">arrow_forward</span>
              </a>
              <button
                type="button"
                className="hive-notes__text-btn"
                onClick={resetToForm}
              >
                Use a different email
              </button>
            </div>
          </div>
        ) : (
          <div className="hive-notes__form-wrap" data-hive-animate>
            <form
              className={`hive-notes__form${fieldError ? ' has-error' : ''}`}
              onSubmit={handleSubmit}
              noValidate
            >
              <label className="sr-only" htmlFor="hive-notes-email">
                Email address
              </label>

              {/* Accessible honeypot field for spam protection */}
              <div className="hive-notes__hp" aria-hidden="true">
                <label htmlFor="hive-notes-website">Website</label>
                <input
                  id="hive-notes-website"
                  name="website"
                  type="text"
                  tabIndex={-1}
                  autoComplete="off"
                  value={honeypot}
                  onChange={(event) => setHoneypot(event.target.value)}
                />
              </div>

              <div className="hive-notes__input-shell">
                <span className="material-icons hive-notes__input-icon" aria-hidden="true">
                  mail_outline
                </span>
                <input
                  ref={inputRef}
                  id="hive-notes-email"
                  name="email"
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  placeholder="Enter your email address"
                  value={email}
                  disabled={phase === 'submitting'}
                  aria-invalid={Boolean(fieldError)}
                  aria-describedby={
                    fieldError
                      ? 'hive-notes-field-error'
                      : apiError
                        ? 'hive-notes-api-error'
                        : 'hive-notes-cues'
                  }
                  onChange={(event) => {
                    const next = event.target.value;
                    setEmail(next);
                    if (fieldError) setFieldError(validateEmailAddress(next));
                    if (phase === 'error') {
                      setPhase('idle');
                      setApiError('');
                    }
                  }}
                />
              </div>

              <button
                type="submit"
                className="hive-notes__submit"
                disabled={phase === 'submitting'}
                aria-busy={phase === 'submitting'}
              >
                {phase === 'submitting' ? (
                  <>
                    <span className="hive-notes__spinner" aria-hidden="true" />
                    <span>Joining…</span>
                  </>
                ) : (
                  <>
                    <span>Join the list</span>
                    <span className="material-icons hive-notes__arrow" aria-hidden="true">
                      arrow_forward
                    </span>
                  </>
                )}
              </button>
            </form>

            {fieldError && (
              <p
                id="hive-notes-field-error"
                className="hive-notes__feedback hive-notes__feedback--error"
                role="alert"
              >
                <span className="material-icons" aria-hidden="true">error_outline</span>
                <span>{fieldError}</span>
              </p>
            )}

            {phase === 'error' && apiError && (
              <div
                id="hive-notes-api-error"
                className="hive-notes__error-banner"
                role="alert"
              >
                <span>{apiError}</span>
                <button
                  type="button"
                  className="hive-notes__retry-btn"
                  onClick={() => void submitSubscription()}
                >
                  Try again
                </button>
              </div>
            )}

            <ul id="hive-notes-cues" className="hive-notes__cues">
              <li>
                <span aria-hidden="true">✦</span> Fresh harvest alerts
              </li>
              <li>
                <span aria-hidden="true">✦</span> Exclusive subscriber offers
              </li>
              <li>
                <span aria-hidden="true">✦</span> No spam, unsubscribe anytime
              </li>
            </ul>
          </div>
        )}
      </div>
    </section>
  );
}
