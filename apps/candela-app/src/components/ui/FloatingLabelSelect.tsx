'use client';

import { ChevronDown } from 'lucide-react';
import { useId, useState } from 'react';

/** A drop-down with the same size and label as `FloatingLabelInput` with `scale="golden"`, so they line up in a row. */
export function FloatingLabelSelect({
  label,
  value,
  onChange,
  options,
  required,
  className = '',
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: ReadonlyArray<{ value: string; label: string }>;
  required?: boolean;
  className?: string;
}) {
  const id = useId();
  const [focused, setFocused] = useState(false);
  const floated = focused || value !== '';
  return (
    <div className={`relative ${className}`}>
      <div className="relative rounded-[13px] border border-shell-border bg-white transition-all focus-within:border-brand focus-within:ring-2 focus-within:ring-brand/20">
        <select
          id={id}
          value={value}
          required={required}
          onChange={(event) => onChange(event.target.value)}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          className={`min-h-[55px] w-full cursor-pointer appearance-none truncate rounded-[13px] bg-transparent py-[13px] pl-[13px] pr-10 text-[13px] font-semibold outline-none ${
            floated ? 'text-shell-text' : 'text-transparent'
          }`}
        >
          <option value="" className="text-shell-muted">
            Choose one
          </option>
          {options.map((option) => (
            <option key={option.value} value={option.value} className="text-shell-text">
              {option.label}
            </option>
          ))}
        </select>
        <ChevronDown aria-hidden className="pointer-events-none absolute right-[13px] top-1/2 size-4 -translate-y-1/2 text-shell-muted" />
      </div>
      <label
        htmlFor={id}
        className={`pointer-events-none absolute left-[13px] z-10 px-[8px] text-[13px] font-semibold transition-all duration-150 -translate-y-1/2 ${
          floated ? 'top-0 bg-white text-brand' : 'top-1/2 text-shell-muted'
        }`}
      >
        {label}
      </label>
    </div>
  );
}
