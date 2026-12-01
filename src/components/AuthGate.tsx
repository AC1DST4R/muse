import { useState } from 'react';
import { Disc3, Loader2, LockKeyhole, UserRound } from 'lucide-react';
import { useApp } from '../store';
import { AuthError } from '../lib/auth';
import { cn } from '../lib/utils';

export function AuthGate() {
  const { login, signup, accounts } = useApp();
  const [mode, setMode] = useState<'login' | 'signup'>(accounts.length ? 'login' : 'signup');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    setBusy(true);
    try {
      if (mode === 'signup') await signup(username, password, displayName);
      else await login(username, password);
    } catch (err) {
      setError(err instanceof AuthError ? err.message : 'Something went wrong. Try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="auth">
      <div className="auth__glow" aria-hidden />
      <div className="auth__card">
        <div className="auth__brand">
          <span className="brand__mark">
            <Disc3 size={22} />
          </span>
          <div>
            <h1 className="brand__name">Muse</h1>
            <p className="brand__tag">Your music. Your rules.</p>
          </div>
        </div>

        <div className="auth__tabs">
          <button
            type="button"
            className={cn('tab', mode === 'login' && 'is-active')}
            onClick={() => setMode('login')}
          >
            Sign in
          </button>
          <button
            type="button"
            className={cn('tab', mode === 'signup' && 'is-active')}
            onClick={() => setMode('signup')}
          >
            Create account
          </button>
        </div>

        <form className="auth__form" onSubmit={submit}>
          {mode === 'signup' ? (
            <label className="field">
              <span className="field__label">Display name</span>
              <div className="field__control">
                <UserRound size={16} />
                <input
                  value={displayName}
                  onChange={(event) => setDisplayName(event.target.value)}
                  placeholder="Alex"
                  autoComplete="name"
                />
              </div>
            </label>
          ) : null}

          <label className="field">
            <span className="field__label">Username</span>
            <div className="field__control">
              <UserRound size={16} />
              <input
                value={username}
                onChange={(event) => setUsername(event.target.value)}
                placeholder="alex"
                autoComplete="username"
                required
              />
            </div>
          </label>

          <label className="field">
            <span className="field__label">Password</span>
            <div className="field__control">
              <LockKeyhole size={16} />
              <input
                type="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="At least 6 characters"
                autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                required
              />
            </div>
          </label>

          {error ? <p className="auth__error">{error}</p> : null}

          <button type="submit" className="btn btn--primary btn--wide" disabled={busy}>
            {busy ? <Loader2 size={16} className="spin" /> : null}
            {mode === 'signup' ? 'Create my library' : 'Open my library'}
          </button>
        </form>

        {accounts.length ? (
          <div className="auth__accounts">
            <span className="field__hint">Accounts on this device</span>
            <div className="auth__chips">
              {accounts.map((account) => (
                <button
                  key={account.id}
                  type="button"
                  className="chip"
                  onClick={() => {
                    setUsername(account.username);
                    setMode('login');
                  }}
                >
                  {account.displayName}
                </button>
              ))}
            </div>
          </div>
        ) : null}

        <p className="auth__note">
          Accounts and libraries live in this browser only — nothing is uploaded. Use Settings → Transfer to move
          your library to another device.
        </p>
      </div>

      <ul className="auth__features">
        <li>ID3 tags read from every file, writable back into MP3s</li>
        <li>True-random shuffle, speed and independent pitch control</li>
        <li>Playlists with artwork, descriptions and drag-free ordering</li>
      </ul>
    </div>
  );
}
