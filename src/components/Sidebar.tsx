import { Coffee, Heart, Home, Library, ListMusic, Plus, Search, Settings2 } from 'lucide-react';
import { useApp } from '../store';
import { Cover } from './ui';
import { cn, initials } from '../lib/utils';
import type { View } from '../types';

export function Sidebar() {
  const { view, setView, playlists, tracks, prefs, openModal, user, setRightPanel } = useApp();

  const navItem = (target: View, label: string, Icon: typeof Home) => {
    const active = view.kind === target.kind;
    return (
      <button
        type="button"
        className={cn('nav__item', active && 'is-active')}
        onClick={() => {
          setView(target);
          setRightPanel(false);
        }}
      >
        <Icon size={18} />
        <span>{label}</span>
      </button>
    );
  };

  const likedCount = tracks.filter((track) => track.favorite).length;

  return (
    <aside className="sidebar">
      <div className="sidebar__brand">
        <span className="brand__mark brand__mark--sm">
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8">
            <circle cx="8" cy="17" r="3" />
            <circle cx="18" cy="14.5" r="3" />
            <path d="M11 17V6.6l10-2.2v10.1" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </span>
        <span className="brand__word">Muse</span>
      </div>

      <nav className="nav">
        {navItem({ kind: 'home' }, 'Home', Home)}
        {navItem({ kind: 'search' }, 'Search', Search)}
        {navItem({ kind: 'library' }, 'Your library', Library)}
        {navItem({ kind: 'favorites' }, `Liked${likedCount ? ` · ${likedCount}` : ''}`, Heart)}
      </nav>

      <div className="sidebar__divider" />

      <div className="sidebar__head">
        <span>Playlists</span>
        <button
          type="button"
          className="icon-btn icon-btn--ghost"
          title="New playlist"
          onClick={() => openModal({ kind: 'playlist', mode: 'create' })}
        >
          <Plus size={16} />
        </button>
      </div>

      <div className="sidebar__scroll">
        {playlists.length ? (
          playlists.map((playlist) => (
            <button
              key={playlist.id}
              type="button"
              className={cn(
                'playlist-item',
                view.kind === 'playlist' && view.id === playlist.id && 'is-active',
              )}
              onClick={() => {
                setView({ kind: 'playlist', id: playlist.id });
                setRightPanel(false);
              }}
            >
              <Cover coverId={playlist.coverId} seed={playlist.name} className="playlist-item__cover" />
              <span className="playlist-item__meta">
                <span className="playlist-item__name">{playlist.name}</span>
                <span className="playlist-item__sub">
                  <ListMusic size={12} /> {playlist.trackIds.length} songs
                </span>
              </span>
            </button>
          ))
        ) : (
          <div className="sidebar__empty">
            <p>No playlists yet.</p>
            <button
              type="button"
              className="btn btn--ghost btn--sm"
              onClick={() => openModal({ kind: 'playlist', mode: 'create' })}
            >
              <Plus size={14} /> Create one
            </button>
          </div>
        )}
      </div>

      <div className="sidebar__foot">
        <a
          className="coffee"
          href={prefs.coffeeUrl || 'https://www.buymeacoffee.com/'}
          target="_blank"
          rel="noreferrer noopener"
        >
          <Coffee size={17} />
          <span>
            Buy me a coffee
            <small>Support the artist</small>
          </span>
        </a>

        <div className="account">
          <span className="account__avatar">{user ? initials(user.displayName) : '?'}</span>
          <span className="account__meta">
            <span className="account__name">{user?.displayName}</span>
            <span className="account__handle">@{user?.username}</span>
          </span>
          <button
            type="button"
            className="icon-btn icon-btn--ghost"
            title="Settings"
            onClick={() => openModal({ kind: 'settings' })}
          >
            <Settings2 size={16} />
          </button>
        </div>
      </div>
    </aside>
  );
}
