import { ListMusic, Play } from 'lucide-react';
import type { Playlist } from '../types';
import { useApp } from '../store';
import { Cover } from './ui';
import { cn } from '../lib/utils';

export function PlaylistCard({ playlist, className }: { playlist: Playlist; className?: string }) {
  const { setView, player } = useApp();
  const open = () => setView({ kind: 'playlist', id: playlist.id });

  return (
    <article className={cn('card', className)} onClick={open}>
      <div className="card__art">
        <Cover coverId={playlist.coverId} seed={playlist.name} className="card__cover" />
        <button
          type="button"
          className="card__play"
          aria-label={`Play ${playlist.name}`}
          onClick={(event) => {
            event.stopPropagation();
            if (playlist.trackIds.length) player.playCollection(playlist.trackIds, { startId: playlist.trackIds[0] });
          }}
        >
          <Play size={18} fill="currentColor" />
        </button>
      </div>
      <h3 className="card__title">{playlist.name}</h3>
      <p className="card__sub">
        <ListMusic size={12} /> {playlist.trackIds.length} songs
      </p>
    </article>
  );
}
