import { Heart, Play, Shuffle } from 'lucide-react';
import { useApp } from '../store';
import { TrackTable } from './TrackTable';
import { trueShuffle } from '../lib/utils';

export function FavoritesView() {
  const { tracks, player } = useApp();
  const ids = tracks.filter((track) => track.favorite).map((track) => track.id);

  return (
    <div className="view">
      <header className="view__head">
        <div>
          <span className="eyebrow">Playlist</span>
          <h1 className="view__title">Liked songs</h1>
          <p className="view__sub">
            <Heart size={13} /> {ids.length} songs you saved
          </p>
        </div>
        <div className="view__actions">
          <button
            type="button"
            className="btn btn--ghost btn--sm"
            disabled={!ids.length}
            onClick={() => ids.length && player.playCollection(ids, { startId: ids[0] })}
          >
            <Play size={15} /> Play
          </button>
          <button
            type="button"
            className="btn btn--ghost btn--sm"
            disabled={!ids.length}
            onClick={() => {
              if (!ids.length) return;
              const shuffled = trueShuffle(ids);
              player.playCollection(shuffled, { startId: shuffled[0] });
            }}
          >
            <Shuffle size={15} /> Shuffle
          </button>
        </div>
      </header>

      <TrackTable ids={ids} emptyLabel="Tap the heart on any track to keep it here." />
    </div>
  );
}
