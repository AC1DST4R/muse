import { Clock3, Heart, Play, Plus, Shuffle, Sparkles, Upload } from 'lucide-react';
import { useApp } from '../store';
import { PlaylistCard } from './cards';
import { Cover, SectionHead, Stat } from './ui';
import { TrackTable } from './TrackTable';
import { cn, greeting, trueShuffle } from '../lib/utils';

export function HomeView() {
  const { tracks, playlists, user, pickAndImport, player, setView, openModal } = useApp();

  const recentlyPlayed = [...tracks]
    .filter((track) => track.lastPlayedAt)
    .sort((a, b) => (b.lastPlayedAt ?? 0) - (a.lastPlayedAt ?? 0))
    .slice(0, 8);
  const recentIds = recentlyPlayed.map((track) => track.id);
  const newest = tracks.slice(0, 6);
  const liked = tracks.filter((track) => track.favorite);
  const totalDuration = tracks.reduce((sum, track) => sum + (track.duration || 0), 0);
  const hours = Math.round(totalDuration / 3600);

  if (!tracks.length && !playlists.length) {
    return (
      <div className="home">
        <section className="hero hero--welcome">
          <div className="hero__text">
            <span className="eyebrow">
              <Sparkles size={13} /> {greeting()}, {user?.displayName?.split(' ')[0]}
            </span>
            <h1 className="hero__heading">Your library is empty — let&apos;s fix that.</h1>
            <p className="hero__lead">
              Drop your audio files anywhere on this page. Muse reads the embedded ID3 tags, pulls out artwork and
              keeps everything in your own browser.
            </p>
            <div className="hero__actions">
              <button type="button" className="btn btn--primary" onClick={() => void pickAndImport()}>
                <Upload size={16} /> Import audio
              </button>
              <button type="button" className="btn btn--ghost" onClick={() => openModal({ kind: 'playlist', mode: 'create' })}>
                <Plus size={16} /> New playlist
              </button>
            </div>
            <ul className="hero__facts">
              <li>MP3 · FLAC · M4A · OGG · OPUS · WAV · Aiff</li>
              <li>ID3 tags &amp; cover art read automatically</li>
              <li>Write tags straight back into MP3s</li>
            </ul>
          </div>
          <div className="hero__stack" aria-hidden>
            <div className="hero__disc hero__disc--a"><span>♪</span></div>
            <div className="hero__disc hero__disc--b"><span>♫</span></div>
            <div className="hero__disc hero__disc--c"><span>♬</span></div>
          </div>
        </section>

        <section className="panel-callout">
          <h2>Built for people who actually own their music</h2>
          <div className="callout-grid">
            <div>
              <strong>True-random shuffle</strong>
              <p>Every shuffle is a fresh cryptographic permutation — no “random” playlist that always starts the same way.</p>
            </div>
            <div>
              <strong>Speed without chipmunk</strong>
              <p>Change tempo and pitch independently, or flip on auto pitch to make speed bend the pitch too.</p>
            </div>
            <div>
              <strong>Playlists with personality</strong>
              <p>Give each playlist a cover, a name you can edit inline and a real description.</p>
            </div>
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="home">
      <div className="home__top">
        <div>
          <span className="eyebrow">{greeting()}, {user?.displayName?.split(' ')[0]}</span>
          <h1 className="home__title">What are we playing?</h1>
        </div>
        <div className="stats-row">
          <Stat label="Tracks" value={tracks.length} />
          <Stat label="Playlists" value={playlists.length} />
          <Stat label="Hours" value={hours || '—'} />
        </div>
      </div>

      <div className="quick-grid">
        <button type="button" className="quick" onClick={() => void pickAndImport()}>
          <span className="quick__icon quick__icon--import"><Upload size={18} /></span>
          <span>
            <strong>Import audio</strong>
            <small>Add files to your library</small>
          </span>
        </button>

        <button
          type="button"
          className="quick"
          onClick={() => {
            if (!tracks.length) return;
            const shuffled = trueShuffle(tracks.map((track) => track.id));
            player.playCollection(shuffled, { startId: shuffled[0] });
          }}
        >
          <span className="quick__icon quick__icon--shuffle"><Shuffle size={18} /></span>
          <span>
            <strong>Shuffle everything</strong>
            <small>True random, fresh each time</small>
          </span>
        </button>

        <button type="button" className="quick" onClick={() => setView({ kind: 'favorites' })}>
          <span className="quick__icon quick__icon--liked"><Heart size={18} /></span>
          <span>
            <strong>Liked songs</strong>
            <small>{liked.length} saved</small>
          </span>
        </button>

        {playlists.slice(0, 3).map((playlist) => (
          <button
            key={playlist.id}
            type="button"
            className="quick"
            onClick={() => setView({ kind: 'playlist', id: playlist.id })}
          >
            <Cover coverId={playlist.coverId} seed={playlist.name} className="quick__cover" />
            <span>
              <strong>{playlist.name}</strong>
              <small>{playlist.trackIds.length} songs</small>
            </span>
          </button>
        ))}
      </div>

      {recentIds.length ? (
        <section className="section">
          <SectionHead title="Jump back in" subtitle="Where you left off" />
          <TrackTable ids={recentIds} compact />
        </section>
      ) : null}

      <section className="section">
        <SectionHead
          title="Recently added"
          subtitle={`${tracks.length} tracks in your library`}
          action={
            <button type="button" className="link-btn" onClick={() => setView({ kind: 'library' })}>
              Show all
            </button>
          }
        />
        <TrackTable ids={newest.map((track) => track.id)} />
      </section>

      <section className="section">
        <SectionHead
          title="Your playlists"
          action={
            <button type="button" className="link-btn" onClick={() => openModal({ kind: 'playlist', mode: 'create' })}>
              New playlist
            </button>
          }
        />
        {playlists.length ? (
          <div className="cards">
            {playlists.map((playlist) => (
              <PlaylistCard key={playlist.id} playlist={playlist} />
            ))}
          </div>
        ) : (
          <div className="dashed-empty">
            <Clock3 size={18} />
            <p>No playlists yet. Build one around a mood, a decade or a single perfect three minutes.</p>
            <button type="button" className={cn('btn', 'btn--ghost', 'btn--sm')} onClick={() => openModal({ kind: 'playlist', mode: 'create' })}>
              <Plus size={14} /> Create playlist
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
