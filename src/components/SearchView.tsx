import { useMemo } from 'react';
import { SearchX } from 'lucide-react';
import { useApp } from '../store';
import { TrackTable } from './TrackTable';
import { PlaylistCard } from './cards';

export function SearchView() {
  const { query, tracks, playlists } = useApp();
  const needle = query.trim().toLowerCase();

  const matchedTracks = useMemo(() => {
    if (!needle) return [];
    return tracks
      .filter((track) =>
        [track.title, track.artist, track.album, track.genre, track.year, track.comment]
          .join(' ')
          .toLowerCase()
          .includes(needle),
      )
      .map((track) => track.id);
  }, [needle, tracks]);

  const matchedPlaylists = useMemo(() => {
    if (!needle) return [];
    return playlists.filter((playlist) =>
      `${playlist.name} ${playlist.description}`.toLowerCase().includes(needle),
    );
  }, [needle, playlists]);

  return (
    <div className="view">
      <div className="search-head">
        <span className="eyebrow">Search</span>
        <h1 className="view__title">{needle ? `“${query}”` : 'Find something to play'}</h1>
        <p className="view__sub">
          {needle
            ? `${matchedTracks.length} songs · ${matchedPlaylists.length} playlists`
            : 'Search by title, artist, album, genre, year or a description.'}
        </p>
      </div>

      {matchedPlaylists.length ? (
        <section className="section">
          <h2 className="section__title section__title--sm">Playlists</h2>
          <div className="cards">
            {matchedPlaylists.map((playlist) => (
              <PlaylistCard key={playlist.id} playlist={playlist} />
            ))}
          </div>
        </section>
      ) : null}

      {matchedTracks.length ? (
        <section className="section">
          <h2 className="section__title section__title--sm">Songs</h2>
          <TrackTable ids={matchedTracks} />
        </section>
      ) : null}

      {needle && !matchedTracks.length && !matchedPlaylists.length ? (
        <div className="dashed-empty">
          <SearchX size={20} />
          <p>
            Nothing matches “{query}”. Try a different spelling, or search the album or genre from the ID3 tag.
          </p>
        </div>
      ) : null}
    </div>
  );
}
