'use client';

import { FormEvent, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { APP_LINKS } from '@/lib/app-links';
import { ContactError, sendContactMessage } from '@/lib/contact';
import landing from '../home/Landing.module.css';
import s from './ContactPage.module.css';

const TOPICS = [
  ['patient', 'I am a patient or family member'],
  ['doctor', 'I am a doctor'],
  ['hospital', 'I work at a hospital or clinic'],
  ['problem', 'Something is not working'],
  ['other', 'Something else'],
] as const;

const MAX_MESSAGE = 3000;

type FieldName = 'name' | 'email' | 'topic' | 'message';
const FIELDS: FieldName[] = ['name', 'email', 'topic', 'message'];
const EMPTY: Record<FieldName, string> = { name: '', email: '', topic: '', message: '' };

function check(values: Record<FieldName, string>): Partial<Record<FieldName, string>> {
  const errors: Partial<Record<FieldName, string>> = {};
  if (!values.name.trim()) errors.name = 'Enter your name';
  if (!/^\S+@\S+\.\S+$/.test(values.email.trim())) errors.email = 'Enter an email address, like name@example.com';
  if (!values.topic) errors.topic = 'Choose what your message is about';
  if (values.message.trim().length < 10) errors.message = 'Write at least 10 characters so we can help';
  return errors;
}

export function ContactPage() {
  const [values, setValues] = useState(EMPTY);
  const [errors, setErrors] = useState<Partial<Record<FieldName, string>>>({});
  const [failure, setFailure] = useState('');
  const [status, setStatus] = useState<'editing' | 'sending' | 'sent'>('editing');
  const form = useRef<HTMLFormElement>(null);
  const sentTitle = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    const topic = new URLSearchParams(window.location.search).get('topic');
    if (TOPICS.some(([id]) => id === topic)) setValues((v) => ({ ...v, topic: topic as string }));
  }, []);

  useEffect(() => {
    if (status === 'sent') sentTitle.current?.focus();
  }, [status]);

  function change(field: FieldName, value: string) {
    setValues((v) => ({ ...v, [field]: value }));
    setErrors((e) => ({ ...e, [field]: undefined }));
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (status === 'sending') return;
    setFailure('');
    const found = check(values);
    setErrors(found);
    const first = FIELDS.find((field) => found[field]);
    if (first) {
      form.current?.querySelector<HTMLElement>(`#contact-${first}`)?.focus();
      return;
    }
    const website = new FormData(event.currentTarget).get('website');
    setStatus('sending');
    try {
      await sendContactMessage({ ...values, website });
      setStatus('sent');
    } catch (error) {
      setFailure(
        error instanceof ContactError
          ? error.message
          : 'We could not reach Kandela. Check your connection and try again. Your message is still here.',
      );
      setStatus('editing');
    }
  }

  function field(name: FieldName) {
    return {
      id: `contact-${name}`,
      name,
      value: values[name],
      required: true,
      'aria-invalid': Boolean(errors[name]),
      'aria-describedby': errors[name] ? `contact-${name}-error` : undefined,
      onChange: (event: { target: { value: string } }) => change(name, event.target.value),
    };
  }

  function error(name: FieldName) {
    return errors[name] ? (
      <p id={`contact-${name}-error`} className={s.error}>
        {errors[name]}
      </p>
    ) : null;
  }

  return (
    <div className={`${landing.page} ${s.shell}`}>
      <header className={`${landing.wrap} ${s.header}`}>
        <Link href="/">
          <img src="/kandela-wordmark-white.png" alt="Kandela home" className={s.logo} />
        </Link>
        <a href={APP_LINKS.signIn} className={s.headerLink}>
          Sign in
        </a>
      </header>

      <main className={`${landing.wrap} ${s.main}`}>
        <div className={s.intro}>
          <h1 className={landing.h2}>
            Contact <span className={landing.accent}>Kandela.</span>
          </h1>
          <p className={landing.lead}>Tell us what you need. We will reply by email.</p>

          <dl className={s.notes}>
            <div>
              <dt>Questions about your eyes or treatment</dt>
              <dd>Please ask your doctor or clinic. They know your care, and we cannot give medical advice.</dd>
            </div>
            <div>
              <dt>Sudden vision loss, eye pain or an injury</dt>
              <dd>Do not wait for our reply. Get emergency medical help now.</dd>
            </div>
          </dl>
        </div>

        <div className={s.card}>
          {status === 'sent' ? (
            <div className={s.sent}>
              <span aria-hidden className={s.sentLight} />
              <h2 ref={sentTitle} tabIndex={-1}>
                Message sent
              </h2>
              <p>
                Thank you, {values.name.trim()}. We will reply to <strong>{values.email.trim()}</strong>. If you do not see
                it, check your spam folder.
              </p>
              <Link href="/" className={landing.quietBtn}>
                Back to home
              </Link>
            </div>
          ) : (
            <form ref={form} onSubmit={onSubmit} noValidate>
              <div className={s.pair}>
                <div>
                  <label htmlFor="contact-name">Your name</label>
                  <input {...field('name')} type="text" autoComplete="name" maxLength={100} />
                  {error('name')}
                </div>
                <div>
                  <label htmlFor="contact-email">Email</label>
                  <input {...field('email')} type="email" autoComplete="email" maxLength={254} />
                  {error('email')}
                </div>
              </div>

              <div>
                <label htmlFor="contact-topic">What is this about?</label>
                <select {...field('topic')}>
                  <option value="" disabled>
                    Choose one
                  </option>
                  {TOPICS.map(([id, label]) => (
                    <option key={id} value={id}>
                      {label}
                    </option>
                  ))}
                </select>
                {error('topic')}
              </div>

              <div>
                <label htmlFor="contact-message">Message</label>
                <textarea {...field('message')} rows={6} maxLength={MAX_MESSAGE} />
                {error('message')}
                <p className={s.hint}>
                  Please leave out medical details and passwords.
                  {values.message.length > MAX_MESSAGE - 300
                    ? ` ${MAX_MESSAGE - values.message.length} characters left.`
                    : ''}
                </p>
              </div>

              <div aria-hidden className={s.trap}>
                <label htmlFor="contact-website">Leave this empty</label>
                <input id="contact-website" name="website" type="text" tabIndex={-1} autoComplete="off" />
              </div>

              {failure ? (
                <p role="alert" className={s.failure}>
                  {failure}
                </p>
              ) : null}

              <div className={s.actions}>
                <button type="submit" disabled={status === 'sending'} className={landing.mainBtn}>
                  {status === 'sending' ? 'Sending…' : 'Send message'}
                </button>
                <p className={s.hint}>
                  We use these details only to answer you.{' '}
                  <Link href="/privacy" className={landing.textLink}>
                    Privacy policy
                  </Link>
                </p>
              </div>
            </form>
          )}
        </div>
      </main>

      <footer className={`${landing.wrap} ${s.footer}`}>
        <p>© {new Date().getFullYear()} Kandela. All rights reserved.</p>
        <nav aria-label="Policies">
          <Link href="/privacy">Privacy</Link>
          <Link href="/terms">Terms</Link>
        </nav>
      </footer>
    </div>
  );
}
