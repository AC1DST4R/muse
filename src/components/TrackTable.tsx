import { Heart, MoreHorizontal, Pause, Play, Plus, Trash2 } from 'lucide-react';
import type { MouseEvent } from 'react';
import { useApp } from '../store';
import { Cover } from './ui';
import { cn, formatDuration } from '../lib/utils';

interface TrackTableProps {
  ids: string[];
  playlistId?: string;
  onRemove?: (trackId: string) => void;
  compact?: boolean;
  emptyLabel?: string;
}

export function TrackTable({ ids, playlistId, onRemove, compact = false, emptyLabel = 'No songs yet.' }: TrackTableProps) {
  const { trackMap, player, openMenu, toggleFavorite, setView, setQuery } = useApp();

  if (!ids.length) return <p className="table__empty">{emptyLabel}</p>;

  const playRow = (trackId: string) => {
    if (player.currentId === trackId) player.toggle();
    else player.playTrack(trackId, ids);
  };

  return (
    <div className={cn('table', compact && 'table--compact')}>
      <div className="table__head">
        <span className="col-index">#</span>
        <span className="col-title">Title</span>
        <span className="col-album">Album</span>
        <span className="col-added">Added</span>
        <span className="col-time">Time</span>
        <span className="col-actions" />
      </div>

      {ids.map((id, index) => {
        const track = trackMap.get(id);
        if (!track) return null;
        const isCurrent = player.currentId === id;
        return (
          <div
            key={id}
            className={cn('track-row', isCurrent && 'is-current')}
            onDoubleClick={() => playRow(id)}
            onContextMenu={(event: MouseEvent) => openMenu(event, { kind: 'track', id, playlistId })}
          >
            <button type="button" className="col-index track-row__index" onClick={() => playRow(id)}>
              <span className="track-row__number">{index + 1}</span>
              <span className="track-row__play">
                {isCurrent && player.playing ? <Pause size={13} /> : <Play size={13} />}
              </span>
              {isCurrent && player.playing ? (
                <span className="equalizer" aria-hidden>
                  <i />
                  <i />
                  <i />
                </span>
              ) : null}
            </button>

            <div className="col-title track-row__title">
              <Cover coverId={track.coverId} seed={track.title} className="track-row__cover" />
              <div className="track-row__text">
                <button type="button" className="track-row__name" onClick={() => playRow(id)}>
                  {track.title}
                </button>
                <span className="track-row__artist">{track.artist}</span>
              </div>
              <button
                type="button"
                className={cn('icon-btn icon-btn--ghost track-row__like', track.favorite && 'is-liked')}
                onClick={() => void toggleFavorite(id)}
                aria-label={track.favorite ? 'Remove from liked' : 'Add to liked'}
              >
                <Heart size={14} fill={track.favorite ? 'currentColor' : 'none'} />
              </button>
              <button
                type="button"
                className="icon-btn icon-btn--ghost track-row__add"
                title="Add to playlist"
                onClick={(event) => openMenu(event, { kind: 'track', id, playlistId })}
              >
                <Plus size={15} />
              </button>
            </div>

            <button
              type="button"
              className="col-album track-row__album"
              title={`Search ${track.album}`}
              onClick={() => {
                setQuery(track.album);
                setView({ kind: 'search' });
              }}
            >
              {track.album}
            </button>

            <span className="col-added track-row__added">
              {new Date(track.addedAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
            </span>

            <span className="col-time track-row__time">{formatDuration(track.duration)}</span>

            <span className="col-actions track-row__actions">
              {onRemove ? (
                <button
                  type="button"
                  className="icon-btn icon-btn--ghost"
                  title="Remove from playlist"
                  onClick={() => onRemove(id)}
                >
                  <Trash2 size={14} />
                </button>
              ) : null}
              <button
                type="button"
                className="icon-btn icon-btn--ghost"
                title="More"
                onClick={(event) => openMenu(event, { kind: 'track', id, playlistId })}
              >
                <MoreHorizontal size={16} />
              </button>
            </span>
          </div>
        );
      })}
    </div>
  );
}
