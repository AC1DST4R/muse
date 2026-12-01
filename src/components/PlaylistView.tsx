import { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Image as ImageIcon,
  ListMusic,
  MoreHorizontal,
  Pencil,
  Play,
  Plus,
  Shuffle,
  Trash2,
  X,
} from 'lucide-react';
import { useApp } from '../store';
import { TrackTable } from './TrackTable';
import { useCoverColor } from '../lib/covers';
import { Cover } from './ui';
import { formatLongDuration, trueShuffle } from '../lib/utils';

export function PlaylistView({ playlistId }: { playlistId: string }) {
  const {
    playlists,
    trackMap,
    player,
    updatePlaylist,
    deletePlaylist,
    removeFromPlaylist,
    moveInPlaylist,
    openModal,
    openMenu,
    setView,
  } = useApp();
  const playlist = playlists.find((item) => item.id === playlistId);
  const color = useCoverColor(playlist?.coverId);
  const artInput = useRef<HTMLInputElement>(null);

  const [editingName, setEditingName] = useState(false);
  const [editingDescription, setEditingDescription] = useState(false);
  const [nameDraft, setNameDraft] = useState(playlist?.name ?? '');
  const [descriptionDraft, setDescriptionDraft] = useState(playlist?.description ?? '');

  useEffect(() => {
    setNameDraft(playlist?.name ?? '');
    setDescriptionDraft(playlist?.description ?? '');
    setEditingName(false);
    setEditingDescription(false);
  }, [playlist?.id, playlist?.name, playlist?.description]);

  if (!playlist) {
    return (
      <div className="view">
        <p className="table__empty">This playlist no longer exists.</p>
      </div>
    );
  }

  const tracks = playlist.trackIds.map((id) => trackMap.get(id)).filter(Boolean);
  const totalTime = tracks.reduce((sum, track) => sum + (track?.duration ?? 0), 0);

  const commitName = () => {
    setEditingName(false);
    const value = nameDraft.trim();
    if (value && value !== playlist.name) void updatePlaylist(playlist.id, { name: value });
    else setNameDraft(playlist.name);
  };

  const commitDescription = () => {
    setEditingDescription(false);
    if (descriptionDraft !== playlist.description) {
      void updatePlaylist(playlist.id, { description: descriptionDraft });
    }
  };

  return (
    <div className="view playlist">
      <header className="playlist__hero" style={color ? { '--tint': color } as React.CSSProperties : undefined}>
        <div className="playlist__art">
          <Cover coverId={playlist.coverId} seed={playlist.name} className="playlist__cover" />
          <button type="button" className="playlist__art-btn" onClick={() => artInput.current?.click()}>
            <ImageIcon size={16} /> Change
          </button>
          <input
            ref={artInput}
            type="file"
            accept="image/*"
            hidden
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) void updatePlaylist(playlist.id, { cover: file });
              event.target.value = '';
            }}
          />
        </div>

        <div className="playlist__meta">
          <span className="eyebrow">Playlist</span>
          {editingName ? (
            <input
              className="playlist__name-input"
              value={nameDraft}
              autoFocus
              maxLength={80}
              onChange={(event) => setNameDraft(event.target.value)}
              onBlur={commitName}
              onKeyDown={(event) => {
                if (event.key === 'Enter') commitName();
                if (event.key === 'Escape') {
                  setNameDraft(playlist.name);
                  setEditingName(false);
                }
              }}
            />
          ) : (
            <button type="button" className="playlist__name" onClick={() => setEditingName(true)} title="Click to rename">
              {playlist.name}
              <Pencil size={16} className="playlist__name-pencil" />
            </button>
          )}

          {editingDescription ? (
            <textarea
              className="playlist__desc-input"
              value={descriptionDraft}
              autoFocus
              rows={3}
              maxLength={400}
              placeholder="What is this playlist about?"
              onChange={(event) => setDescriptionDraft(event.target.value)}
              onBlur={commitDescription}
              onKeyDown={(event) => {
                if (event.key === 'Escape') {
                  setDescriptionDraft(playlist.description);
                  setEditingDescription(false);
                }
              }}
            />
          ) : (
            <button
              type="button"
              className="playlist__desc"
              onClick={() => setEditingDescription(true)}
              title="Click to edit the description"
            >
              {playlist.description || 'Add a description…'}
            </button>
          )}

          <p className="playlist__stats">
            <ListMusic size={13} /> {playlist.trackIds.length} songs · {formatLongDuration(totalTime)}
            {playlist.coverId ? (
              <button type="button" className="link-btn" onClick={() => void updatePlaylist(playlist.id, { removeCover: true })}>
                <X size={12} /> Remove art
              </button>
            ) : null}
          </p>
        </div>
      </header>

      <div className="playlist__actions">
        <button
          type="button"
          className="play-btn"
          disabled={!playlist.trackIds.length}
          onClick={() =>
            playlist.trackIds.length &&
            player.playCollection(playlist.trackIds, { startId: playlist.trackIds[0], shuffle: false })
          }
        >
          <Play size={20} fill="currentColor" />
        </button>
        <button
          type="button"
          className="btn btn--ghost btn--sm"
          disabled={!playlist.trackIds.length}
          onClick={() => {
            if (!playlist.trackIds.length) return;
            const shuffled = trueShuffle(playlist.trackIds);
            player.playCollection(shuffled, { startId: shuffled[0], shuffle: true });
          }}
          title="Fresh cryptographic shuffle of this playlist"
        >
          <Shuffle size={15} /> True shuffle
        </button>
        <button type="button" className="btn btn--ghost btn--sm" onClick={() => openModal({ kind: 'addSongs', playlistId })}>
          <Plus size={15} /> Add songs
        </button>
        <button
          type="button"
          className="icon-btn icon-btn--round"
          title="More options"
          onClick={(event) =>
            openMenu(event, { kind: 'playlist', id: playlist.id })
          }
        >
          <MoreHorizontal size={18} />
        </button>
      </div>

      <TrackTable
        ids={playlist.trackIds}
        playlistId={playlist.id}
        onRemove={(trackId) => void removeFromPlaylist(playlist.id, trackId)}
        emptyLabel="No songs yet — add some from your library."
      />

      {playlist.trackIds.length > 1 ? (
        <details className="reorder">
          <summary>Reorder songs</summary>
          <div className="reorder__grid">
            {playlist.trackIds.map((id, index) => {
              const track = trackMap.get(id);
              if (!track) return null;
              return (
                <div key={id} className="reorder__row">
                  <span className="reorder__index">{index + 1}</span>
                  <span className="reorder__title">{track.title}</span>
                  <button
                    type="button"
                    className="icon-btn icon-btn--ghost"
                    title="Move up"
                    disabled={index === 0}
                    onClick={() => void moveInPlaylist(playlist.id, id, -1)}
                  >
                    <ChevronUp size={15} />
                  </button>
                  <button
                    type="button"
                    className="icon-btn icon-btn--ghost"
                    title="Move down"
                    disabled={index === playlist.trackIds.length - 1}
                    onClick={() => void moveInPlaylist(playlist.id, id, 1)}
                  >
                    <ChevronDown size={15} />
                  </button>
                </div>
              );
            })}
          </div>
        </details>
      ) : null}

      <div className="playlist__danger">
        <button
          type="button"
          className="link-btn link-btn--danger"
          onClick={() =>
            openModal({
              kind: 'confirm',
              title: `Delete “${playlist.name}”?`,
              message: 'The playlist is removed. Your audio files stay in the library.',
              confirmLabel: 'Delete playlist',
              tone: 'danger',
              onConfirm: () => {
                void deletePlaylist(playlist.id);
                setView({ kind: 'home' });
              },
            })
          }
        >
          <Trash2 size={13} /> Delete playlist
        </button>
      </div>
    </div>
  );
}
