import { useMemo, useState } from 'react';
import { ArrowUpDown, Play, Shuffle, Upload } from 'lucide-react';
import { useApp } from '../store';
import { TrackTable } from './TrackTable';
import { formatLongDuration, trueShuffle } from '../lib/utils';

type SortKey = 'added' | 'title' | 'artist' | 'album';

export function LibraryView() {
  const { tracks, pickAndImport, player } = useApp();
  const [sort, setSort] = useState<SortKey>('added');

  const ids = useMemo(() => {
    const list = [...tracks];
    switch (sort) {
      case 'title':
        list.sort((a, b) => a.title.localeCompare(b.title));
        break;
      case 'artist':
        list.sort((a, b) => a.artist.localeCompare(b.artist) || a.title.localeCompare(b.title));
        break;
      case 'album':
        list.sort((a, b) => a.album.localeCompare(b.album) || (Number(a.trackNo) || 0) - (Number(b.trackNo) || 0));
        break;
      default:
        list.sort((a, b) => b.addedAt - a.addedAt);
    }
    return list.map((track) => track.id);
  }, [sort, tracks]);

  const totalTime = tracks.reduce((sum, track) => sum + (track.duration || 0), 0);

  return (
    <div className="view">
      <header className="view__head">
        <div>
          <span className="eyebrow">Your library</span>
          <h1 className="view__title">All songs</h1>
          <p className="view__sub">
            {tracks.length} tracks · {formatLongDuration(totalTime)}
          </p>
        </div>
        <div className="view__actions">
          <button
            type="button"
            className="btn btn--ghost btn--sm"
            onClick={() => {
              if (tracks.length) player.playCollection(ids, { startId: ids[0] });
            }}
          >
            <Play size={15} /> Play all
          </button>
          <button
            type="button"
            className="btn btn--ghost btn--sm"
            onClick={() => {
              if (!tracks.length) return;
              const shuffled = trueShuffle(ids);
              player.playCollection(shuffled, { startId: shuffled[0] });
            }}
          >
            <Shuffle size={15} /> Shuffle
          </button>
          <button type="button" className="btn btn--primary btn--sm" onClick={() => void pickAndImport()}>
            <Upload size={15} /> Import
          </button>
        </div>
      </header>

      <div className="view__toolbar">
        <label className="select">
          <ArrowUpDown size={14} />
          <span>Sort</span>
          <select value={sort} onChange={(event) => setSort(event.target.value as SortKey)}>
            <option value="added">Recently added</option>
            <option value="title">Title</option>
            <option value="artist">Artist</option>
            <option value="album">Album</option>
          </select>
        </label>
      </div>

      <TrackTable ids={ids} emptyLabel="No songs yet — import some audio to get started." />
    </div>
  );
}
