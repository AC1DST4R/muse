import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ChevronDown, Palette, Search, Settings2, Upload, UserRound, X } from 'lucide-react';
import { useApp } from '../store';
import { ThemePicker } from './ui';
import { cn } from '../lib/utils';

export function TopBar() {
  const { view, setView, query, setQuery, prefs, setTheme, openModal, user, logout, pickAndImport } = useApp();
  const [themeOpen, setThemeOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDown = (event: MouseEvent) => {
      if (!wrapRef.current?.contains(event.target as Node)) {
        setThemeOpen(false);
        setAccountOpen(false);
      }
    };
    window.addEventListener('mousedown', onDown);
    return () => window.removeEventListener('mousedown', onDown);
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        searchRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const searchValue = view.kind === 'search' ? query : '';

  return (
    <header className="topbar" ref={wrapRef}>
      <div className="topbar__left">
        <button
          type="button"
          className={cn('icon-btn icon-btn--round', view.kind === 'home' && 'is-hidden')}
          onClick={() => {
            setView({ kind: 'home' });
            setQuery('');
          }}
          title="Back home"
        >
          <ArrowLeft size={17} />
        </button>
        <div className="searchbox">
          <Search size={16} />
          <input
            ref={searchRef}
            placeholder="Search songs, albums, playlists…"
            value={searchValue}
            onFocus={() => {
              if (view.kind !== 'search') setView({ kind: 'search' });
            }}
            onChange={(event) => {
              setQuery(event.target.value);
              if (view.kind !== 'search') setView({ kind: 'search' });
            }}
          />
          {searchValue ? (
            <button type="button" className="icon-btn icon-btn--ghost" onClick={() => setQuery('')} aria-label="Clear">
              <X size={14} />
            </button>
          ) : (
            <kbd className="searchbox__kbd">⌘K</kbd>
          )}
        </div>
      </div>

      <div className="topbar__right">
        <button type="button" className="btn btn--ghost btn--sm" onClick={() => openModal({ kind: 'playlist', mode: 'create' })}>
          <span className="btn__plus">+</span> New playlist
        </button>
        <button type="button" className="btn btn--primary btn--sm" onClick={() => void pickAndImport()}>
          <Upload size={15} /> Import audio
        </button>

        <div className="popover-wrap">
          <button
            type="button"
            className="icon-btn icon-btn--round"
            title="Change theme"
            onClick={() => {
              setThemeOpen((open) => !open);
              setAccountOpen(false);
            }}
          >
            <Palette size={17} />
            <ChevronDown size={11} className="icon-btn__caret" />
          </button>
          {themeOpen ? (
            <div className="popover popover--themes">
              <p className="popover__title">Theme</p>
              <ThemePicker value={prefs.theme} onChange={setTheme} layout="row" />
            </div>
          ) : null}
        </div>

        <div className="popover-wrap">
          <button
            type="button"
            className="avatar-btn"
            onClick={() => {
              setAccountOpen((open) => !open);
              setThemeOpen(false);
            }}
            title={user?.displayName}
          >
            {user?.displayName?.[0]?.toUpperCase() ?? <UserRound size={15} />}
          </button>
          {accountOpen ? (
            <div className="popover popover--account">
              <div className="popover__account">
                <strong>{user?.displayName}</strong>
                <span>@{user?.username}</span>
              </div>
              <button type="button" className="menu__item" onClick={() => openModal({ kind: 'settings' })}>
                <Settings2 size={15} /> Settings
              </button>
              <button
                type="button"
                className="menu__item"
                onClick={() => {
                  setAccountOpen(false);
                  openModal({ kind: 'settings' });
                }}
              >
                <Upload size={15} /> Transfer library
              </button>
              <button type="button" className="menu__item menu__item--danger" onClick={logout}>
                Sign out
              </button>
            </div>
          ) : null}
        </div>
      </div>
    </header>
  );
}
