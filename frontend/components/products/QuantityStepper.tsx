'use client';

import { useEffect, useState } from 'react';

interface Props {
  value: number;
  min: number;
  step: number;
  max?: number | null;
  onChange: (value: number) => void;
  disabled?: boolean;
  size?: 'sm' | 'md';
  label?: string;
}

const round = (n: number) => Math.round(n * 1000) / 1000;

/** A − [qty] + control that keeps quantities on valid steps (e.g. 0.5 kg increments). */
export function QuantityStepper({ value, min, step, max, onChange, disabled, size = 'md', label = 'Quantity' }: Props) {
  const [text, setText] = useState(String(value));
  useEffect(() => setText(String(value)), [value]);

  const clamp = (n: number) => {
    let v = Math.max(min, round(Math.round(n / step) * step));
    if (max) v = Math.min(v, max);
    return round(v);
  };

  const commit = () => {
    const n = Number(text);
    if (!Number.isFinite(n) || n <= 0) return setText(String(value));
    const v = clamp(n);
    setText(String(v));
    if (v !== value) onChange(v);
  };

  return (
    <div className={`fb-qty ${size === 'sm' ? 'is-sm' : ''}`}>
      <button type="button" aria-label={`Decrease ${label.toLowerCase()}`} disabled={disabled || value <= min} onClick={() => onChange(clamp(value - step))}>
        −
      </button>
      <input
        aria-label={label}
        inputMode="decimal"
        value={text}
        disabled={disabled}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => e.key === 'Enter' && commit()}
      />
      <button type="button" aria-label={`Increase ${label.toLowerCase()}`} disabled={disabled || (!!max && value >= max)} onClick={() => onChange(clamp(value + step))}>
        +
      </button>
    </div>
  );
}
