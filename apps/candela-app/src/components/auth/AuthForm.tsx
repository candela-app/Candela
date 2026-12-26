'use client';

import logoPng from '@candela/shared/assets/updated_Web logo.png';
import { WEBSITE_URL } from '@/lib/website-url';
import {
  FloatingLabelInput,
  FloatingLabelPasswordInput,
} from '@/components/ui/FloatingLabelInput';

const logoSrc = typeof logoPng === 'string' ? logoPng : (logoPng as any).src;

export function AuthShell({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="min-h-screen page-wash flex flex-col">
      <main className="flex-1 flex flex-col items-center justify-center px-4 py-10">
        <a href={WEBSITE_URL} className="mb-6 flex items-center hover:opacity-80 transition-opacity">
          <img src={logoSrc} alt="Kandela website" className="h-12 w-auto object-contain" />
        </a>
        <div className="w-full max-w-[420px] bg-white rounded-[13px] border border-shell-border p-6 sm:p-8 shadow-[0_12px_32px_-14px_rgba(15,23,42,0.24)]">
          <h1 className="text-[24px] font-semibold leading-tight text-shell-text">{title}</h1>
          {subtitle ? <p className="text-sm text-shell-muted mt-2 mb-6">{subtitle}</p> : <div className="mb-6" />}
          {children}
        </div>
      </main>
    </div>
  );
}

export function Field({
  label,
  type = 'text',
  value,
  onChange,
  autoComplete,
}: {
  label: string;
  type?: string;
  value: string;
  onChange: (value: string) => void;
  autoComplete?: string;
}) {
  return (
    <FloatingLabelInput
      label={label}
      type={type}
      value={value}
      onChange={onChange}
      autoComplete={autoComplete}
      variant="light"
      className="mb-4"
    />
  );
}

export function PasswordField({
  label,
  value,
  onChange,
  autoComplete,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  autoComplete?: string;
}) {
  return (
    <FloatingLabelPasswordInput
      label={label}
      value={value}
      onChange={onChange}
      autoComplete={autoComplete}
      variant="light"
      className="mb-4"
    />
  );
}

export function PrimaryButton({
  children,
  disabled,
}: {
  children: React.ReactNode;
  disabled?: boolean;
}) {
  return (
    <button
      type="submit"
      disabled={disabled}
      className="w-full mt-2 px-6 py-3 bg-brand hover:bg-brand-hover disabled:opacity-60 text-white font-semibold text-[14px] rounded-[10px] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
    >
      {children}
    </button>
  );
}
