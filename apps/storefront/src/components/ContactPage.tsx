import { useRef, useState, type FormEvent } from 'react';
import './CheckoutPage.css';
import './ContactPage.css';

const mailbox = 'hello.thebeebasket@gmail.com';
const phone = '919345689559';
const channels = [
  { icon: 'mail_outline', label: 'Email', value: mailbox, href: `mailto:${mailbox}` },
  { icon: 'phone_in_talk', label: 'Phone', value: '+91 93456 89559', href: `tel:+${phone}` },
  {
    icon: 'chat_bubble_outline',
    label: 'WhatsApp',
    value: 'Start a chat',
    href: `https://wa.me/${phone}`,
  },
  {
    icon: 'photo_camera',
    label: 'Instagram',
    value: '@thebeebasket.in',
    href: 'https://www.instagram.com/thebeebasket.in',
  },
];
const prompts = {
  General: 'What would you like to know?',
  Honey: 'Tell us which variety or batch you’re asking about.',
  Orders: 'Tell us how we can help with your order. Include your order number if you have it.',
  Delivery: 'Tell us your delivery question and include your town or PIN code.',
};
type Topic = keyof typeof prompts;
type Enquiry = { name: string; email: string; message: string };
type Errors = Partial<Record<keyof Enquiry, string>>;
type Props = { apiBaseUrl: string; customer: { name: string; email?: string } | null };

function validate({ name, email, message }: Enquiry): Errors {
  const errors: Errors = {};
  if (name.length < 2) errors.name = 'Enter at least 2 characters for your name.';
  if (!/^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/.test(email) || email.includes('..'))
    errors.email = 'Enter a valid email address, such as you@example.com.';
  if (message.length < 5) errors.message = 'Write at least 5 characters so we can help.';
  if (message.length > 3000) errors.message = 'Shorten your message to fit the character limit.';
  return errors;
}

function ContactLinks({ enquiry }: { enquiry: Enquiry }) {
  const { name, email, message } = enquiry;
  const subject = encodeURIComponent(`TheBeeBasket enquiry from ${name}`);
  const body = encodeURIComponent(`Name: ${name}\nEmail: ${email}\n\n${message}`);
  return (
    <div className="reach-alternatives">
      <a href={`mailto:${mailbox}?subject=${subject}&body=${body}`}>Open in email app</a>
      <a href={`https://wa.me/${phone}?text=${body}`} target="_blank" rel="noreferrer">
        Open in WhatsApp
      </a>
    </div>
  );
}

export default function ContactPage({ apiBaseUrl, customer }: Props) {
  const [draft, setDraft] = useState<Partial<Enquiry>>({});
  const [topic, setTopic] = useState<Topic>('General');
  const [errors, setErrors] = useState<Errors>({});
  const [sending, setSending] = useState(false);
  const [failure, setFailure] = useState('');
  const [sent, setSent] = useState<Enquiry | null>(null);
  const panel = useRef<HTMLElement>(null);
  const direct = useRef<HTMLElement>(null);
  const name = draft.name ?? customer?.name ?? '';
  const email = draft.email ?? customer?.email ?? '';
  const message = draft.message ?? '';
  const prefix = topic === 'General' ? '' : `[${topic}]\n`;
  const limit = 3000 - prefix.length;
  const enquiry = { name: name.trim(), email: email.trim(), message: prefix + message.trim() };

  function update(field: keyof Enquiry, value: string) {
    setDraft((current) => ({ ...current, [field]: value }));
    setErrors((current) => ({ ...current, [field]: undefined }));
    setFailure('');
  }

  function focusPanel() {
    requestAnimationFrame(() => panel.current?.querySelector<HTMLElement>('h2')?.focus());
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (sending) return;
    const invalid = validate({ ...enquiry, message: message.trim() });
    if (enquiry.message.length > 3000)
      invalid.message = `Shorten your message by ${enquiry.message.length - 3000} characters.`;
    setErrors(invalid);
    setFailure('');
    const first = Object.keys(invalid)[0];
    if (first) {
      requestAnimationFrame(() => document.getElementById(`reach-${first}`)?.focus());
      return;
    }
    setSending(true);
    try {
      const response = await fetch(`${apiBaseUrl}/contact`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(enquiry),
        signal: AbortSignal.timeout(20000),
      });
      if (!response.ok) {
        const result = await response.json().catch(() => null);
        setFailure(
          response.status === 429
            ? 'Too many requests. Please wait a few minutes before trying again.'
            : response.status === 400 && result?.error?.message
              ? result.error.message
              : 'We couldn’t send your enquiry. Try again or use one of the options below.',
        );
        return;
      }
      const result = await response.json();
      if (!result?.data?.id) throw new Error('Missing enquiry confirmation');
      setSent(enquiry);
      setDraft({});
      setTopic('General');
      focusPanel();
    } catch {
      setFailure(
        'We couldn’t confirm delivery. Your message is still here. You can retry or open it in another app.',
      );
    } finally {
      setSending(false);
    }
  }

  return (
    <main className="page-shell co-page reach-page">
      <header className="co-header">
        <div>
          <p className="co-eyebrow">CUSTOMER CARE</p>
          <h1 className="co-title">
            Let’s talk <em>honey</em>
          </h1>
        </div>
        <button
          className="reach-jump"
          onClick={() => {
            direct.current?.focus({ preventScroll: true });
            direct.current?.scrollIntoView({ block: 'start' });
          }}
        >
          Other ways to reach us{' '}
          <span className="material-icons" aria-hidden="true">
            arrow_downward
          </span>
        </button>
        <a className="reach-faq" href="#faq">
          <span className="material-icons" aria-hidden="true">
            help_outline
          </span>
          Quick answers
        </a>
      </header>
      <div className="co-layout reach-layout">
        <section ref={panel} className="co-card reach-panel" aria-labelledby="reach-heading">
          {sent ? (
            <div className="reach-success" role="status">
              <span className="material-icons" aria-hidden="true">
                check_circle
              </span>
              <h2 id="reach-heading" tabIndex={-1}>
                Enquiry received
              </h2>
              <p>
                Thanks, {sent.name}. We’ll reply to <strong>{sent.email}</strong>.
              </p>
              <button
                className="button co-gold-button"
                onClick={() => {
                  setSent(null);
                  focusPanel();
                }}
              >
                Send another enquiry{' '}
                <span className="material-icons" aria-hidden="true">
                  arrow_forward
                </span>
              </button>
              <details>
                <summary>Follow up with your message</summary>
                <ContactLinks enquiry={sent} />
              </details>
            </div>
          ) : (
            <>
              <div className="co-card-head">
                <div>
                  <h2 id="reach-heading" tabIndex={-1}>
                    Send an enquiry
                  </h2>
                  <p>Ask about our honey, delivery or an existing order.</p>
                </div>
              </div>
              <form onSubmit={submit} noValidate aria-busy={sending}>
                <fieldset className="reach-fields" disabled={sending}>
                  <div className="co-grid-2">
                    <div className="co-field">
                      <label htmlFor="reach-name">Name</label>
                      <input
                        id="reach-name"
                        name="name"
                        autoComplete="name"
                        placeholder="Your name"
                        value={name}
                        required
                        minLength={2}
                        maxLength={100}
                        onChange={(e) => update('name', e.target.value)}
                        aria-invalid={!!errors.name}
                        aria-describedby={errors.name ? 'reach-name-help' : undefined}
                      />
                      {errors.name && (
                        <small id="reach-name-help" className="co-field-error">
                          {errors.name}
                        </small>
                      )}
                    </div>
                    <div className="co-field">
                      <label htmlFor="reach-email">Email address</label>
                      <input
                        id="reach-email"
                        name="email"
                        type="email"
                        autoComplete="email"
                        placeholder="you@example.com"
                        value={email}
                        required
                        maxLength={254}
                        onChange={(e) => update('email', e.target.value)}
                        aria-invalid={!!errors.email}
                        aria-describedby={errors.email ? 'reach-email-help' : undefined}
                      />
                      {errors.email && (
                        <small id="reach-email-help" className="co-field-error">
                          {errors.email}
                        </small>
                      )}
                    </div>
                  </div>
                  <fieldset className="reach-topics">
                    <legend>What’s this about?</legend>
                    <div>
                      {(Object.keys(prompts) as Topic[]).map((item) => (
                        <label key={item}>
                          <input
                            type="radio"
                            name="topic"
                            checked={topic === item}
                            value={item}
                            onChange={() => {
                              setTopic(item);
                              update('message', message);
                            }}
                          />
                          <span>{item}</span>
                        </label>
                      ))}
                    </div>
                  </fieldset>
                  <div className="co-field">
                    <label htmlFor="reach-message">
                      Message{' '}
                      <span className="reach-count" id="reach-count">
                        {message.length.toLocaleString('en-IN')} / {limit.toLocaleString('en-IN')}
                      </span>
                    </label>
                    <textarea
                      id="reach-message"
                      name="message"
                      required
                      rows={5}
                      minLength={5}
                      maxLength={limit}
                      value={message}
                      placeholder={prompts[topic]}
                      onChange={(e) => update('message', e.target.value)}
                      aria-invalid={!!errors.message}
                      aria-describedby={
                        errors.message ? 'reach-message-help reach-count' : 'reach-count'
                      }
                    />
                    {errors.message && (
                      <small id="reach-message-help" className="co-field-error">
                        {errors.message}
                      </small>
                    )}
                  </div>
                  {failure && (
                    <div role="alert" className="co-error-banner">
                      <div>
                        {failure}
                        <ContactLinks enquiry={enquiry} />
                      </div>
                    </div>
                  )}
                  <button
                    className="button co-gold-button co-submit-btn"
                    type="submit"
                    disabled={sending}
                  >
                    {sending ? 'Sending enquiry…' : failure ? 'Try again' : 'Send enquiry'}
                    <span className="material-icons" aria-hidden="true">
                      {sending ? 'hourglass_empty' : 'arrow_forward'}
                    </span>
                  </button>
                </fieldset>
                <p className="reach-note">We’ll reply to the email address you enter above.</p>
              </form>
            </>
          )}
        </section>
        <aside
          className="co-summary-card reach-direct"
          aria-labelledby="reach-direct-title"
          ref={direct}
          tabIndex={-1}
        >
          <div className="co-card-head">
            <div>
              <h2 id="reach-direct-title">Direct contact</h2>
              <p>Choose how you’d like to get in touch.</p>
            </div>
          </div>
          {channels.map(({ icon, label, value, href }) => {
            const external = href.startsWith('https:');
            return (
              <a
                className="reach-channel"
                href={href}
                key={label}
                target={external ? '_blank' : undefined}
                rel={external ? 'noreferrer' : undefined}
              >
                <span className="material-icons" aria-hidden="true">
                  {icon}
                </span>
                <span>
                  <small>{label}</small>
                  <strong>{value}</strong>
                </span>
                <span className="material-icons" aria-hidden="true">
                  arrow_outward
                </span>
              </a>
            );
          })}
          <div className="reach-address">
            <span className="material-icons" aria-hidden="true">
              place
            </span>
            <div>
              <small>Business address</small>
              <strong>R.S. Global Enterprises</strong>
              <address>
                371/13 Siva Nagar, Ramasamy Nagar,
                <br />
                Tiruppalai, Madurai – 625014,
                <br />
                Tamil Nadu, India
              </address>
            </div>
          </div>
        </aside>
      </div>
      <a className="reach-faq reach-mobile-faq" href="#faq">
        <span className="material-icons" aria-hidden="true">
          help_outline
        </span>
        Quick answers
      </a>
    </main>
  );
}
