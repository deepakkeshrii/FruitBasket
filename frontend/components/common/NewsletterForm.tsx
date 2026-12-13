'use client';

import { useState, type FormEvent } from 'react';
import { api, errorMessage } from '@/lib/api/client';

export function NewsletterForm() {
  const [email, setEmail] = useState('');
  const [state, setState] = useState<{ ok?: string; error?: string; busy?: boolean }>({});

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setState({ busy: true });
    try {
      const res = await api.post<{ message: string }>('/newsletter', { email });
      setState({ ok: res.message });
      setEmail('');
    } catch (err) {
      setState({ error: errorMessage(err) });
    }
  };

  return (
    <form onSubmit={submit} className="d-flex flex-column flex-sm-row gap-2" noValidate>
      <label htmlFor="newsletter-email" className="visually-hidden">
        Email address
      </label>
      <input
        id="newsletter-email"
        type="email"
        required
        className="form-control form-control-lg"
        placeholder="you@example.com"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
      />
      <button className="btn btn-light btn-lg text-orchard fw-bold" disabled={state.busy}>
        {state.busy ? 'Subscribing…' : 'Subscribe'}
      </button>
      <div className="w-100 d-sm-none" />
      <div aria-live="polite" className="small align-self-center">
        {state.ok && <span className="text-white">{state.ok}</span>}
        {state.error && <span className="text-warning">{state.error}</span>}
      </div>
    </form>
  );
}
