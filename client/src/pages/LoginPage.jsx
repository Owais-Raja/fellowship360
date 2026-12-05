import { useState } from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext.js';

export function LoginPage() {
  const { user, signIn } = useAuth();
  const [mode, setMode] = useState('login');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(null);
  if (user) return <Navigate to="/account" replace />;
  async function submit(event) {
    event.preventDefault();
    const input = Object.fromEntries(new FormData(event.currentTarget));
    setPending(true);
    setError(null);
    try { await signIn(mode, input); }
    catch (error) { setError(error); }
    finally { setPending(false); }
  }
  return <section className="max-w-md mx-auto rounded-lg border border-slate-200 bg-white p-6 shadow-xs">
    <h1 className="text-xl font-semibold">{mode === 'login' ? 'Sign in' : 'Create applicant account'}</h1>
    <p className="mt-2 text-sm text-slate-600">Use synthetic demo details only. Sign in again after refreshing this page.</p>
    <form className="mt-6" onSubmit={submit}>
      <fieldset disabled={pending} className="space-y-4">
        {mode === 'register' && <label className="block text-sm">Full name<input name="name" autoComplete="name" required maxLength={120} className="mt-1 block w-full rounded border p-2" /></label>}
        <label className="block text-sm">Email<input name="email" type="email" autoComplete="email" required maxLength={254} className="mt-1 block w-full rounded border p-2" /></label>
        <label className="block text-sm">Password<input name="password" type="password" autoComplete={mode === 'register' ? 'new-password' : 'current-password'} required minLength={mode === 'register' ? 8 : 1} className="mt-1 block w-full rounded border p-2" /></label>
        {mode === 'register' && <p className="text-xs text-slate-600">Use at least 8 characters, up to 72 UTF-8 bytes.</p>}
        {error && <div role="alert" className="text-sm text-rose-700"><p>{error.message}</p>{error.fields && <ul>{Object.entries(error.fields).map(([field, message]) => <li key={field}>{field}: {message}</li>)}</ul>}</div>}
        <button type="submit" className="w-full rounded bg-slate-900 p-2 text-white disabled:opacity-50">{pending ? 'Please wait...' : mode === 'login' ? 'Sign in' : 'Create account'}</button>
        <button type="button" className="text-sm underline" onClick={() => { setMode(mode === 'login' ? 'register' : 'login'); setError(null); }}>{mode === 'login' ? 'Create an applicant account' : 'Already have an account? Sign in'}</button>
      </fieldset>
    </form>
  </section>;
}
