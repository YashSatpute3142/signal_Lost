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
    <label className="grid gap-1 text-dim">{label}<input className="field" name={name} required {...props} /></label>
  );

  return (
    <form className="grid gap-3" onSubmit={submit}>
      {register && field('username', 'Username', { minLength: 3, maxLength: 20, pattern: '[A-Za-z0-9_]+', autoComplete: 'username' })}
      {field('email', 'Email', { type: 'email', autoComplete: 'email' })}
      {field('password', 'Password', { type: 'password', minLength: 8, autoComplete: register ? 'new-password' : 'current-password' })}
      {error && <p role="alert" className="text-amber">{error}</p>}
      <button className="btn" disabled={busy}>{register ? 'Create account' : 'Sign in'}</button>
      <button type="button" className="btn" onClick={() => { setRegister(!register); setError(''); }}>
        {register ? 'I have an account' : 'I need an account'}
      </button>
    </form>
  );
}
