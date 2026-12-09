import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  ChevronRight,
  Download,
  Gauge,
  Heart,
  Infinity as InfinityIcon,
  ListPlus,
  ListX,
  Pencil,
  Play,
  Plus,
  Repeat,
  Shuffle,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import type { ReactNode } from 'react';
import { useApp } from '../store';
import { getAudio } from '../lib/db';
import { canWriteTags } from '../lib/metadata';
import { cn, downloadBlob } from '../lib/utils';

const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 2];
const PITCHES = [-12, -7, -5, -3, -1, 0, 1, 3, 5, 7, 12];

function Item({
  icon,
  label,
  hint,
  onClick,
  danger,
  checked,
  disabled,
  trailing,
}: {
  icon?: ReactNode;
  label: ReactNode;
  hint?: string;
  onClick?: () => void;
  danger?: boolean;
  checked?: boolean;
  disabled?: boolean;
  trailing?: ReactNode;
}) {
  return (
    <button
      type="button"
      className={cn('menu__item', danger && 'menu__item--danger')}
      onClick={onClick}
      disabled={disabled}
    >
      <span className="menu__icon">
        {checked === undefined ? icon : checked ? <Check size={14} /> : <span className="menu__dot" />}
      </span>
      <span className="menu__label">{label}</span>
      {hint ? <span className="menu__hint">{hint}</span> : null}
      {trailing}
    </button>
  );
}

export function ContextMenu() {
  const app = useApp();
  const { menu, closeMenu, player, playlists, trackMap, openModal, notify } = app;
  const [sub, setSub] = useState<string | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number; flip: boolean } | null>(null);

  useEffect(() => {
    setSub(null);
    setPos(null);
  }, [menu]);

  useLayoutEffect(() => {
    if (!menu || !ref.current) return;
    const rect = ref.current.getBoundingClientRect();
    const pad = 10;
    const left = Math.max(pad, Math.min(menu.x, window.innerWidth - rect.width - pad));
    const top = Math.max(pad, Math.min(menu.y, window.innerHeight - rect.height - pad));
    setPos({ left, top, flip: left + rect.width + 250 > window.innerWidth });
  }, [menu, sub]);

  useEffect(() => {
    if (!menu) return;
    const onDown = (event: MouseEvent) => {
      if (!ref.current?.contains(event.target as Node)) closeMenu();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeMenu();
    };
    const onScroll = (event: Event) => {
      if (!ref.current?.contains(event.target as Node)) closeMenu();
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', closeMenu);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', closeMenu);
    };
  }, [menu, closeMenu]);

  if (!menu) return null;
  const target = menu.target;

  const downloadTrack = async (id: string) => {
    const track = trackMap.get(id);
    const blob = await getAudio(id);
    if (!track || !blob) {
      notify('Could not find that audio file.', 'error');
      return;
    }
    downloadBlob(blob, track.fileName);
  };

  const playlistSubmenu = (trackIds: string[]) => (
    <>
      {playlists.map((playlist) => (
        <Item
          key={playlist.id}
          icon={<ListPlus size={14} />}
          label={playlist.name}
          onClick={() => {
            void app.addToPlaylist(playlist.id, trackIds);
            closeMenu();
          }}
        />
      ))}
      <div className="menu__sep" />
      <Item
        icon={<Plus size={14} />}
        label="New playlist…"
        onClick={() => {
          closeMenu();
          openModal({ kind: 'playlist', mode: 'create' });
        }}
      />
    </>
  );

  const playbackSubmenu = (
    <>
      <span className="menu__section">Speed</span>
      {SPEEDS.map((value) => (
        <Item
          key={`speed-${value}`}
          checked={Math.abs(player.speed - value) < 0.001}
          label={`${value}×`}
          onClick={() => player.setSpeed(value)}
        />
      ))}
      <span className="menu__section">Pitch</span>
      {PITCHES.map((value) => (
        <Item
          key={`pitch-${value}`}
          checked={Math.abs(player.pitch - value) < 0.001 && !player.autoPitch}
          label={value === 0 ? 'Original pitch' : `${value > 0 ? '+' : ''}${value} semitones`}
          onClick={() => {
            player.setPitch(value);
            if (player.autoPitch) player.setAutoPitch(false);
          }}
          disabled={player.autoPitch && Math.abs(value - player.pitch) < 0.001}
        />
      ))}
      <div className="menu__sep" />
      <Item
        checked={player.autoPitch}
        icon={<Gauge size={14} />}
        label="Auto pitch follows speed"
        hint={player.autoPitch ? `${player.effectivePitch.toFixed(1)} st` : undefined}
        onClick={() => player.setAutoPitch(!player.autoPitch)}
      />
    </>
  );

  let content: ReactNode = null;

  if (target.kind === 'track') {
    const track = trackMap.get(target.id);
    if (!track) return null;
    const inPlaylist = target.playlistId;
    const playlistIds = inPlaylist
      ? playlists.find((playlist) => playlist.id === inPlaylist)?.trackIds ?? []
      : undefined;

    content = (
      <>
        <div className="menu__header">
          <strong>{track.title}</strong>
          <span>{track.artist}</span>
        </div>
        <Item
          icon={<Play size={14} />}
          label="Play"
          onClick={() => {
            player.playTrack(track.id, playlistIds);
            closeMenu();
          }}
        />
        <Item
          icon={<ListPlus size={14} />}
          label="Play next"
          onClick={() => {
            player.playNext(track.id);
            closeMenu();
          }}
        />
        <Item
          icon={<ListPlus size={14} />}
          label="Add to queue"
          onClick={() => {
            player.addToQueue(track.id);
            closeMenu();
          }}
        />

        <div className="menu__sep" />
        <div className="menu__sub-wrap" onMouseEnter={() => setSub('playlist')}>
          <button
            type="button"
            className="menu__item"
            onClick={() => setSub(sub === 'playlist' ? null : 'playlist')}
          >
            <span className="menu__icon"><ListPlus size={14} /></span>
            <span className="menu__label">Add to playlist</span>
            <ChevronRight size={14} className="menu__chevron" />
          </button>
          {sub === 'playlist' ? (
            <div className={cn('menu__sub', pos?.flip && 'menu__sub--left')}>{playlistSubmenu([track.id])}</div>
          ) : null}
        </div>

        <div className="menu__sub-wrap" onMouseEnter={() => setSub('playback')}>
          <button
            type="button"
            className="menu__item"
            onClick={() => setSub(sub === 'playback' ? null : 'playback')}
          >
            <span className="menu__icon"><Gauge size={14} /></span>
            <span className="menu__label">Speed &amp; pitch</span>
            <span className="menu__hint">
              {player.speed.toFixed(2)}× {player.autoPitch ? 'auto' : ''}
            </span>
            <ChevronRight size={14} className="menu__chevron" />
          </button>
          {sub === 'playback' ? (
            <div className={cn('menu__sub', 'menu__sub--tall', pos?.flip && 'menu__sub--left')}>{playbackSubmenu}</div>
          ) : null}
        </div>

        <div className="menu__sep" />
        <Item
          checked={player.autoplay}
          icon={<InfinityIcon size={14} />}
          label="Autoplay when the track ends"
          hint={player.autoplay ? 'on' : 'off'}
          onClick={() => player.setAutoplay(!player.autoplay)}
        />
        <Item
          icon={<Tag size={14} />}
          label="Edit tags & artwork…"
          hint="ID3"
          onClick={() => {
            closeMenu();
            openModal({ kind: 'track', trackId: track.id });
          }}
        />
        <Item
          icon={<Heart size={14} fill={track.favorite ? 'currentColor' : 'none'} />}
          label={track.favorite ? 'Remove from liked' : 'Add to liked'}
          onClick={() => {
            void app.toggleFavorite(track.id);
            closeMenu();
          }}
        />
        <Item
          icon={<Download size={14} />}
          label={canWriteTags(track.fileName) ? 'Download original' : 'Download file'}
          onClick={() => {
            void downloadTrack(track.id);
            closeMenu();
          }}
        />

        {inPlaylist ? (
          <>
            <div className="menu__sep" />
            <Item
              icon={<ListX size={14} />}
              label="Remove from this playlist"
              onClick={() => {
                void app.removeFromPlaylist(inPlaylist, track.id);
                closeMenu();
              }}
            />
          </>
        ) : null}

        <div className="menu__sep" />
        <Item
          icon={<Trash2 size={14} />}
          label="Remove from library"
          danger
          onClick={() => {
            closeMenu();
            openModal({
              kind: 'confirm',
              title: `Remove “${track.title}”?`,
              message: 'The file and its tags are deleted from this browser. This cannot be undone.',
              confirmLabel: 'Remove track',
              tone: 'danger',
              onConfirm: () => void app.deleteTrack(track.id),
            });
          }}
        />
      </>
    );
  } else if (target.kind === 'playlist') {
    const playlist = playlists.find((item) => item.id === target.id);
    if (!playlist) return null;
    content = (
      <>
        <div className="menu__header">
          <strong>{playlist.name}</strong>
          <span>{playlist.trackIds.length} songs</span>
        </div>
        <Item
          icon={<Play size={14} />}
          label="Play"
          onClick={() => {
            if (playlist.trackIds.length) player.playCollection(playlist.trackIds, { startId: playlist.trackIds[0] });
            closeMenu();
          }}
        />
        <Item
          icon={<Shuffle size={14} />}
          label="True-random shuffle"
          onClick={() => {
            if (!playlist.trackIds.length) return;
            player.playCollection(playlist.trackIds, { shuffle: true });
            closeMenu();
          }}
        />
        <div className="menu__sep" />
        <Item
          icon={<Pencil size={14} />}
          label="Edit details"
          onClick={() => {
            closeMenu();
            openModal({ kind: 'playlist', playlistId: playlist.id, mode: 'edit' });
          }}
        />
        <Item
          icon={<Plus size={14} />}
          label="Add songs"
          onClick={() => {
            closeMenu();
            openModal({ kind: 'addSongs', playlistId: playlist.id });
          }}
        />
        <div className="menu__sep" />
        <Item
          icon={<Trash2 size={14} />}
          label="Delete playlist"
          danger
          onClick={() => {
            closeMenu();
            openModal({
              kind: 'confirm',
              title: `Delete “${playlist.name}”?`,
              message: 'The playlist is removed; your audio files stay in the library.',
              confirmLabel: 'Delete playlist',
              tone: 'danger',
              onConfirm: () => void app.deletePlaylist(playlist.id),
            });
          }}
        />
      </>
    );
  } else {
    const ids = target.ids;
    content = (
      <>
        <div className="menu__header">
          <strong>{target.title}</strong>
          <span>{ids.length} songs</span>
        </div>
        <Item
          icon={<Play size={14} />}
          label="Play all"
          onClick={() => {
            if (ids.length) player.playCollection(ids, { startId: ids[0] });
            closeMenu();
          }}
        />
        <Item
          icon={<Shuffle size={14} />}
          label="True-random shuffle"
          onClick={() => {
            if (ids.length) player.playCollection(ids, { shuffle: true });
            closeMenu();
          }}
        />
        <Item
          icon={<Repeat size={14} />}
          label="Add all to queue"
          onClick={() => {
            ids.forEach((id) => player.addToQueue(id));
            closeMenu();
          }}
        />
        <div className="menu__sep" />
        <div className="menu__sub-wrap" onMouseEnter={() => setSub('playlist')}>
          <button type="button" className="menu__item" onClick={() => setSub(sub === 'playlist' ? null : 'playlist')}>
            <span className="menu__icon"><ListPlus size={14} /></span>
            <span className="menu__label">Add all to playlist</span>
            <ChevronRight size={14} className="menu__chevron" />
          </button>
          {sub === 'playlist' ? (
            <div className={cn('menu__sub', pos?.flip && 'menu__sub--left')}>{playlistSubmenu(ids)}</div>
          ) : null}
        </div>
      </>
    );
  }

  return createPortal(
    <div
      ref={ref}
      className="menu"
      style={{ left: pos?.left ?? menu.x, top: pos?.top ?? menu.y, visibility: pos ? 'visible' : 'hidden' }}
      onContextMenu={(event) => event.preventDefault()}
    >
      {content}
      <button type="button" className="menu__close" onClick={closeMenu} aria-label="Close menu">
        <X size={12} />
      </button>
    </div>,
    document.body,
  );
}
