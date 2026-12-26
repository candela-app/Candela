import Link from 'next/link';
import type { ReactNode } from 'react';
import logoPng from '@candela/shared/assets/updated_Web logo.png';
import { LEGAL_DETAILS, LEGAL_IS_DRAFT } from './legal-details';

const logoSrc = typeof logoPng === 'string' ? logoPng : (logoPng as { src: string }).src;

export type LegalSection = { id: string; title: string; content: ReactNode };

/** Shows a detail, or a visible blank while it is still missing. */
export function Detail({ name, label }: { name: keyof typeof LEGAL_DETAILS; label: string }) {
  const value = LEGAL_DETAILS[name];
  if (value === null) {
    return <mark className="rounded bg-amber-100 px-1 text-amber-900">[{label}]</mark>;
  }
  if (name === 'contactEmail') {
    return (
      <a href={`mailto:${value}`} className="font-semibold text-shell-blue hover:underline">
        {value}
      </a>
    );
  }
  return <>{value}</>;
}

export function LegalPage({
  title,
  summary,
  sections,
}: {
  title: string;
  summary: string[];
  sections: LegalSection[];
}) {
  return (
    <div className="min-h-dvh select-text bg-page text-shell-text">
      <header className="border-b border-shell-border bg-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-5 py-4">
          <Link href="/">
            <img src={logoSrc} alt="Kandela home" className="h-10 w-auto object-contain" />
          </Link>
          <nav aria-label="Policies" className="flex gap-5 text-sm font-semibold text-shell-muted">
            <Link href="/privacy" className="hover:text-shell-blue">
              Privacy
            </Link>
            <Link href="/terms" className="hover:text-shell-blue">
              Terms
            </Link>
          </nav>
        </div>
      </header>

      <main className="mx-auto grid max-w-5xl gap-10 px-5 py-10 lg:grid-cols-[220px_minmax(0,1fr)] lg:py-14">
        <nav aria-label="On this page" className="hidden lg:block">
          <ol className="sticky top-8 space-y-2.5 text-[13px] leading-5 text-shell-muted">
            {sections.map((section) => (
              <li key={section.id}>
                <a href={`#${section.id}`} className="hover:text-shell-blue">
                  {section.title}
                </a>
              </li>
            ))}
          </ol>
        </nav>

        <article className="min-w-0 max-w-2xl">
          {LEGAL_IS_DRAFT ? (
            <p role="note" className="mb-6 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
              <strong>Draft.</strong> This page is awaiting legal review and is not in force yet.
            </p>
          ) : null}
          <h1 className="text-3xl font-bold tracking-tight md:text-4xl">{title}</h1>
          <p className="mt-2 text-sm text-shell-muted">
            Effective from <Detail name="effectiveDate" label="date" />
          </p>

          <div className="mt-6 rounded-2xl border border-shell-border bg-white p-5">
            <h2 className="text-base font-bold">In short</h2>
            <ul className="mt-3 list-disc space-y-2 pl-5 text-[15px] leading-6 text-slate-700">
              {summary.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </div>

          {sections.map((section) => (
            <section
              key={section.id}
              id={section.id}
              className="mt-10 scroll-mt-8 text-[15px] leading-7 text-slate-700 [&_li]:mt-1.5 [&_p]:mt-3 [&_strong]:text-shell-text [&_ul]:mt-3 [&_ul]:list-disc [&_ul]:pl-5"
            >
              <h2 className="text-xl font-bold text-shell-text">{section.title}</h2>
              {section.content}
            </section>
          ))}
        </article>
      </main>
    </div>
  );
}
