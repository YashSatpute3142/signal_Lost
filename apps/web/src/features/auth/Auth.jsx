import { useState } from 'react';
import { api, signedIn } from '../../socket/session.js';

export default function Auth() {
  const [register, setRegister] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    const result = await api(`auth/${register ? 'register' : 'login'}`, Object.fromEntries(new FormData(event.target)));
    setBusy(false);
    if (result.ok) signedIn(result.data);
    else setError(result.error.message);
  }
  const field = (name, label, props) => (
    <label className="grid gap-1 font-head text-sm text-dim"><span><span className="text-amber">&gt;</span> {label}</span><input className="field font-mono text-base" name={name} required {...props} /></label>
  );

  return (
    <form className="panel mx-auto grid w-full max-w-md gap-4" onSubmit={submit}>
      <span className="tab">{register ? 'New operative' : 'Staff login'}</span>
      <p className="text-sm text-dim">{register ? 'Create an account to join a mission.' : 'Sign in to open or join a mission.'}</p>
      {register && field('username', 'Username', { minLength: 3, maxLength: 20, pattern: '[A-Za-z0-9_]+', autoComplete: 'username' })}
      {field('email', 'Email', { type: 'email', autoComplete: 'email' })}
      {field('password', 'Password', { type: 'password', minLength: 8, autoComplete: register ? 'new-password' : 'current-password' })}
      {error && <p role="alert" className="border-2 border-red bg-blood/30 px-3 py-2 text-coral">{error}</p>}
      <button className="btn btn-main" disabled={busy}>{register ? 'Create account' : 'Sign in'}</button>
      <button type="button" className="btn" onClick={() => { setRegister(!register); setError(''); }}>
        {register ? 'I have an account' : 'I need an account'}
      </button>
    </form>
  );
}
