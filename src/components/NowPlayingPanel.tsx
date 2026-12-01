import { ListMusic, Trash2, X } from 'lucide-react';
import type { CSSProperties } from 'react';
import { useApp } from '../store';
import { useCoverColor } from '../lib/covers';
import { Cover } from './ui';
import { cn, formatDuration } from '../lib/utils';

export function NowPlayingPanel() {
  const { player, trackMap, setRightPanel, openMenu } = useApp();
  const track = player.currentId ? trackMap.get(player.currentId) : undefined;
  const color = useCoverColor(track?.coverId);

  const upNext = player.shuffle && player.order.length
    ? player.order.slice(player.pointer + 1).map((index) => player.queue[index]).filter(Boolean)
    : player.queue.slice(player.index + 1);

  return (
    <aside
      className="panel"
      style={color ? ({ '--tint': color } as CSSProperties) : undefined}
    >
      <header className="panel__head">
        <span>Now playing</span>
        <button type="button" className="icon-btn icon-btn--ghost" onClick={() => setRightPanel(false)} title="Hide">
          <X size={16} />
        </button>
      </header>

      <div className="panel__scroll">
        {track ? (
          <>
            <div className="np">
              <Cover coverId={track.coverId} seed={track.title} className="np__cover" />
              <div className="np__meta">
                <h2 className="np__title">{track.title}</h2>
                <p className="np__artist">{track.artist}</p>
                <div className="np__chips">
                  <span className="chip chip--tiny">{track.album}</span>
                  {track.year ? <span className="chip chip--tiny">{track.year}</span> : null}
                  {track.genre ? <span className="chip chip--tiny">{track.genre}</span> : null}
                </div>
              </div>
              <dl className="np__facts">
                <div>
                  <dt>File</dt>
                  <dd title={track.fileName}>{track.fileName}</dd>
                </div>
                <div>
                  <dt>Length</dt>
                  <dd>{formatDuration(track.duration)}</dd>
                </div>
                <div>
                  <dt>Played</dt>
                  <dd>{track.playCount} times</dd>
                </div>
              </dl>
            </div>

            <div className="queue">
              <div className="queue__head">
                <span>
                  <ListMusic size={14} /> Up next
                </span>
                {player.queue.length ? (
                  <button type="button" className="link-btn" onClick={player.clearQueue}>
                    Clear
                  </button>
                ) : null}
              </div>
              {upNext.length ? (
                upNext.slice(0, 40).map((id) => {
                  const nextTrack = trackMap.get(id);
                  if (!nextTrack) return null;
                  return (
                    <div
                      key={id}
                      className="queue-item"
                      onContextMenu={(event) => openMenu(event, { kind: 'track', id })}
                    >
                      <button
                        type="button"
                        className="queue-item__main"
                        onClick={() => player.playTrack(id, player.queue)}
                      >
                        <Cover coverId={nextTrack.coverId} seed={nextTrack.title} className="queue-item__cover" />
                        <span className="queue-item__text">
                          <span className="queue-item__title">{nextTrack.title}</span>
                          <span className="queue-item__artist">{nextTrack.artist}</span>
                        </span>
                      </button>
                      <button
                        type="button"
                        className="icon-btn icon-btn--ghost queue-item__remove"
                        title="Remove from queue"
                        onClick={() => {
                          const index = player.queue.indexOf(id);
                          if (index >= 0) player.removeFromQueue(index);
                        }}
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  );
                })
              ) : (
                <p className="queue__empty">
                  {player.queue.length ? 'Nothing queued after this track.' : 'Play something to build a queue.'}
                </p>
              )}
            </div>
          </>
        ) : (
          <div className={cn('queue__empty', 'queue__empty--big')}>
            <ListMusic size={22} />
            <p>Pick a track and the queue, artwork and tags will show up here.</p>
          </div>
        )}
      </div>
    </aside>
  );
}
