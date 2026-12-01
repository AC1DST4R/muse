import { useEffect, useRef, useState } from 'react';
import {
  Download,
  Image as ImageIcon,
  Loader2,
  Music2,
  Plus,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { ReactNode } from 'react';
import { useApp } from '../store';
import { ModalShell, ThemePicker } from './ui';
import { useCoverUrl } from '../lib/covers';
import { canWriteTags } from '../lib/metadata';
import { cn, formatBytes, formatDuration, gradientFor } from '../lib/utils';
import { getAudio } from '../lib/db';
import { downloadBlob } from '../lib/utils';

/* ---------------------------------- fields -------------------------------- */

function Field({
  label,
  value,
  onChange,
  placeholder,
  wide,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  wide?: boolean;
}) {
  return (
    <label className={cn('field', wide && 'field--wide')}>
      <span className="field__label">{label}</span>
      <input className="input" value={value} onChange={(event) => onChange(event.target.value)} placeholder={placeholder} />
    </label>
  );
}

function ArtPicker({
  previewUrl,
  seed,
  onPick,
  onRemove,
  label = 'Artwork',
  hint,
}: {
  previewUrl?: string;
  seed: string;
  onPick: (file: File) => void;
  onRemove?: () => void;
  label?: string;
  hint?: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <div className="artpicker">
      <span className="field__label">{label}</span>
      <div
        className="cover artpicker__preview"
        style={previewUrl ? undefined : { backgroundImage: gradientFor(seed) }}
        onClick={() => input.current?.click()}
        role="button"
        tabIndex={0}
        onKeyDown={(event) => (event.key === 'Enter' || event.key === ' ') && input.current?.click()}
      >
        {previewUrl ? <img src={previewUrl} alt="" /> : <ImageIcon size={22} />}
      </div>
      <input
        ref={input}
        type="file"
        accept="image/*"
        hidden
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) onPick(file);
          event.target.value = '';
        }}
      />
      <div className="artpicker__actions">
        <button type="button" className="btn btn--ghost btn--sm" onClick={() => input.current?.click()}>
          <Upload size={14} /> Upload
        </button>
        {onRemove ? (
          <button type="button" className="btn btn--ghost btn--sm" onClick={onRemove}>
            <X size={14} /> Remove
          </button>
        ) : null}
      </div>
      {hint ? <p className="field__hint">{hint}</p> : null}
    </div>
  );
}

function usePreview(file: File | null): string | undefined {
  const [url, setUrl] = useState<string | undefined>(undefined);
  useEffect(() => {
    if (!file) {
      setUrl(undefined);
      return;
    }
    const objectUrl = URL.createObjectURL(file);
    setUrl(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [file]);
  return url;
}

/* -------------------------------- track tags ------------------------------ */

function TrackModal({ trackId }: { trackId: string }) {
  const app = useApp();
  const track = app.trackMap.get(trackId);
  const currentCover = useCoverUrl(track?.coverId);

  const [form, setForm] = useState({
    title: track?.title ?? '',
    artist: track?.artist ?? '',
    album: track?.album ?? '',
    albumArtist: track?.albumArtist ?? '',
    year: track?.year ?? '',
    genre: track?.genre ?? '',
    trackNo: track?.trackNo ?? '',
    discNo: track?.discNo ?? '',
    comment: track?.comment ?? '',
  });
  const [coverFile, setCoverFile] = useState<File | null>(null);
  const [removeCover, setRemoveCover] = useState(false);
  const [busy, setBusy] = useState<'save' | 'embed' | 'download' | null>(null);
  const previewUrl = usePreview(coverFile);

  if (!track) return null;
  const isMp3 = canWriteTags(track.fileName);
  const patch = {
    title: form.title.trim() || track.title,
    artist: form.artist.trim(),
    album: form.album.trim(),
    albumArtist: form.albumArtist.trim(),
    year: form.year.trim(),
    genre: form.genre.trim(),
    trackNo: form.trackNo.trim(),
    discNo: form.discNo.trim(),
    comment: form.comment.trim(),
  };
  const set = (key: keyof typeof form) => (value: string) => setForm((prev) => ({ ...prev, [key]: value }));

  const run = async (kind: 'save' | 'embed' | 'download') => {
    setBusy(kind);
    try {
      if (kind === 'save') {
        if (coverFile) await app.saveArtwork(coverFile, track.id);
        else if (removeCover) await app.updateTrack(track.id, { coverId: undefined });
        await app.updateTrack(track.id, patch);
        app.notify('Track details saved.', 'success');
      } else {
        await app.embedTags(
          track.id,
          patch,
          removeCover ? 'remove' : coverFile ? { blob: coverFile } : null,
          kind === 'download',
        );
      }
      app.closeModal();
    } catch (error) {
      app.notify(error instanceof Error ? error.message : 'Could not save those tags.', 'error');
    } finally {
      setBusy(null);
    }
  };

  const shownCover = removeCover ? undefined : previewUrl ?? currentCover;

  return (
    <ModalShell
      title="Tags & artwork"
      subtitle={track.fileName}
      wide
      onClose={app.closeModal}
      footer={
        <>
          <button type="button" className="btn btn--ghost" onClick={app.closeModal}>
            Cancel
          </button>
          <button type="button" className="btn btn--ghost" disabled={busy !== null} onClick={() => void run('save')}>
            {busy === 'save' ? <Loader2 size={15} className="spin" /> : null} Save details
          </button>
          {isMp3 ? (
            <>
              <button type="button" className="btn btn--ghost" disabled={busy !== null} onClick={() => void run('embed')}>
                {busy === 'embed' ? <Loader2 size={15} className="spin" /> : null} Write ID3 to file
              </button>
              <button type="button" className="btn btn--primary" disabled={busy !== null} onClick={() => void run('download')}>
                {busy === 'download' ? <Loader2 size={15} className="spin" /> : <Download size={15} />} Write ID3 &amp; download
              </button>
            </>
          ) : null}
        </>
      }
    >
      <div className="tag-editor">
        <div className="tag-editor__side">
          <ArtPicker
            previewUrl={shownCover}
            seed={track.title}
            onPick={(file) => {
              setCoverFile(file);
              setRemoveCover(false);
            }}
            onRemove={() => {
              setCoverFile(null);
              setRemoveCover(true);
            }}
            hint={isMp3 ? 'Artwork is embedded as an APIC frame.' : 'Artwork is stored with the library entry.'}
          />

          <dl className="file-facts">
            <div>
              <dt>Format</dt>
              <dd>{track.fileName.split('.').pop()?.toUpperCase()}</dd>
            </div>
            <div>
              <dt>Size</dt>
              <dd>{formatBytes(track.size)}</dd>
            </div>
            <div>
              <dt>Length</dt>
              <dd>{formatDuration(track.duration)}</dd>
            </div>
            <div>
              <dt>Type</dt>
              <dd>{track.mimeType || 'audio'}</dd>
            </div>
          </dl>

          <button
            type="button"
            className="link-btn"
            onClick={async () => {
              const blob = await getAudio(track.id);
              if (blob) downloadBlob(blob, track.fileName);
              else app.notify('Audio file missing.', 'error');
            }}
          >
            <Download size={13} /> Download original file
          </button>

          {!isMp3 ? (
            <p className="note">
              This format does not carry an ID3 tag, so the file itself cannot be rewritten here. Details and
              artwork stay with your library entry. MP3 files can be tagged in-place.
            </p>
          ) : null}
        </div>

        <div className="tag-editor__fields">
          <Field label="Title" value={form.title} onChange={set('title')} wide />
          <Field label="Artist" value={form.artist} onChange={set('artist')} />
          <Field label="Album artist" value={form.albumArtist} onChange={set('albumArtist')} />
          <Field label="Album" value={form.album} onChange={set('album')} />
          <Field label="Year" value={form.year} onChange={set('year')} placeholder="1997" />
          <Field label="Genre" value={form.genre} onChange={set('genre')} placeholder="Shoegaze" />
          <Field label="Track #" value={form.trackNo} onChange={set('trackNo')} placeholder="3" />
          <Field label="Disc #" value={form.discNo} onChange={set('discNo')} placeholder="1" />
          <label className="field field--wide">
            <span className="field__label">Comment</span>
            <textarea
              className="input input--area"
              rows={3}
              value={form.comment}
              onChange={(event) => set('comment')(event.target.value)}
              placeholder="Notes, credits, anything…"
            />
          </label>
        </div>
      </div>
    </ModalShell>
  );
}

/* -------------------------------- playlist -------------------------------- */

function PlaylistModal({ playlistId, mode }: { playlistId?: string; mode: 'create' | 'edit' }) {
  const app = useApp();
  const existing = playlistId ? app.playlists.find((playlist) => playlist.id === playlistId) : undefined;
  const [name, setName] = useState(existing?.name ?? '');
  const [description, setDescription] = useState(existing?.description ?? '');
  const [coverFile, setCoverFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const existingCover = useCoverUrl(existing?.coverId);
  const previewUrl = usePreview(coverFile);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    try {
      if (mode === 'create') {
        const id = await app.createPlaylist({ name, description, cover: coverFile });
        app.closeModal();
        app.setView({ kind: 'playlist', id });
      } else if (existing) {
        await app.updatePlaylist(existing.id, { name, description, cover: coverFile ?? undefined });
        app.closeModal();
        app.notify('Playlist updated.', 'success');
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <ModalShell
      title={mode === 'create' ? 'New playlist' : 'Edit playlist'}
      subtitle={mode === 'create' ? 'Give it a name, a story and a face.' : existing?.name}
      onClose={app.closeModal}
      footer={
        <>
          <button type="button" className="btn btn--ghost" onClick={app.closeModal}>
            Cancel
          </button>
          <button type="submit" form="playlist-form" className="btn btn--primary" disabled={busy}>
            {busy ? <Loader2 size={15} className="spin" /> : <Plus size={15} />}
            {mode === 'create' ? 'Create playlist' : 'Save changes'}
          </button>
        </>
      }
    >
      <form id="playlist-form" className="playlist-form" onSubmit={submit}>
        <ArtPicker
          previewUrl={previewUrl ?? existingCover}
          seed={name || 'playlist'}
          onPick={setCoverFile}
          onRemove={() => {
            setCoverFile(null);
            if (existing) void app.updatePlaylist(existing.id, { removeCover: true });
          }}
          label="Cover"
        />
        <div className="playlist-form__fields">
          <label className="field">
            <span className="field__label">Name</span>
            <input
              className="input"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Late night drive"
              autoFocus
              maxLength={80}
            />
          </label>
          <label className="field">
            <span className="field__label">Description</span>
            <textarea
              className="input input--area"
              rows={5}
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              placeholder="Neon, empty motorways and one perfect chorus."
              maxLength={400}
            />
          </label>
        </div>
      </form>
    </ModalShell>
  );
}

/* -------------------------------- add songs ------------------------------- */

function AddSongsModal({ playlistId }: { playlistId: string }) {
  const app = useApp();
  const playlist = app.playlists.find((item) => item.id === playlistId);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [query, setQuery] = useState('');

  if (!playlist) return null;
  const needle = query.trim().toLowerCase();
  const available = app.tracks.filter(
    (track) =>
      !playlist.trackIds.includes(track.id) &&
      (!needle || `${track.title} ${track.artist} ${track.album}`.toLowerCase().includes(needle)),
  );

  const toggle = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  return (
    <ModalShell
      title="Add songs"
      subtitle={`To ${playlist.name}`}
      onClose={app.closeModal}
      footer={
        <>
          <button type="button" className="btn btn--ghost" onClick={app.closeModal}>
            Cancel
          </button>
          <button
            type="button"
            className="btn btn--primary"
            disabled={!selected.size}
            onClick={async () => {
              await app.addToPlaylist(playlist.id, Array.from(selected));
              app.closeModal();
            }}
          >
            <Plus size={15} /> Add {selected.size || ''} song{selected.size === 1 ? '' : 's'}
          </button>
        </>
      }
    >
      <div className="searchbox searchbox--modal">
        <Search size={15} />
        <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Find a track" />
      </div>
      <div className="pick-list">
        {available.length ? (
          available.map((track) => (
            <button
              key={track.id}
              type="button"
              className={cn('pick', selected.has(track.id) && 'is-selected')}
              onClick={() => toggle(track.id)}
            >
              <span className="pick__check">{selected.has(track.id) ? '✓' : ''}</span>
              <span className="pick__text">
                <span className="pick__title">{track.title}</span>
                <span className="pick__sub">
                  {track.artist} · {track.album}
                </span>
              </span>
              <span className="pick__time">{formatDuration(track.duration)}</span>
            </button>
          ))
        ) : (
          <p className="table__empty">
            {app.tracks.length ? 'Every track is already in this playlist.' : 'Your library is empty — import audio first.'}
          </p>
        )}
      </div>
    </ModalShell>
  );
}

/* -------------------------------- settings -------------------------------- */

function SettingsModal() {
  const app = useApp();
  const { prefs, setPrefs, user, renameAccount, logout } = app;
  const [displayName, setDisplayName] = useState(user?.displayName ?? '');
  const [includeAudio, setIncludeAudio] = useState(true);
  const [exporting, setExporting] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  return (
    <ModalShell title="Settings" subtitle="Themes, support, accounts and moving your library." onClose={app.closeModal} wide>
      <section className="settings-section">
        <h3>Appearance</h3>
        <p className="settings-hint">Nine themes, all built from the same colour system.</p>
        <ThemePicker value={prefs.theme} onChange={app.setTheme} />
      </section>

      <section className="settings-section">
        <h3>Support</h3>
        <p className="settings-hint">
          Your Buy Me a Coffee page appears in the sidebar and at the bottom of the player.
        </p>
        <label className="field">
          <span className="field__label">Buy Me a Coffee link</span>
          <div className="field__inline">
            <input
              className="input"
              value={prefs.coffeeUrl}
              onChange={(event) => setPrefs({ coffeeUrl: event.target.value })}
              placeholder="https://www.buymeacoffee.com/yourname"
            />
            <a className="btn btn--ghost btn--sm" href={prefs.coffeeUrl || 'https://www.buymeacoffee.com/'} target="_blank" rel="noreferrer">
              Open
            </a>
          </div>
        </label>
      </section>

      <section className="settings-section">
        <h3>Account</h3>
        <p className="settings-hint">
          Accounts are local to this browser. The password is hashed with PBKDF2 and never leaves the device.
        </p>
        <div className="settings-row">
          <label className="field">
            <span className="field__label">Display name</span>
            <div className="field__inline">
              <input className="input" value={displayName} onChange={(event) => setDisplayName(event.target.value)} />
              <button type="button" className="btn btn--ghost btn--sm" onClick={() => renameAccount(displayName)}>
                Save
              </button>
            </div>
          </label>
          <div className="field">
            <span className="field__label">Username</span>
            <p className="settings-value">@{user?.username}</p>
          </div>
        </div>
        <button type="button" className="btn btn--ghost btn--sm" onClick={logout}>
          Sign out
        </button>
      </section>

      <section className="settings-section">
        <h3>Move your library</h3>
        <p className="settings-hint">
          Audio lives in this browser&apos;s IndexedDB, so it stays on this device. Export a file and import it on your
          other computer or phone to carry tracks, playlists, artwork and tags across.
        </p>
        <label className="checkbox">
          <input type="checkbox" checked={includeAudio} onChange={(event) => setIncludeAudio(event.target.checked)} />
          <span>Include audio files (needed to play the tracks on another device)</span>
        </label>
        <div className="settings-actions">
          <button
            type="button"
            className="btn btn--primary btn--sm"
            disabled={exporting}
            onClick={async () => {
              setExporting(true);
              try {
                await app.exportLibrary(includeAudio);
              } finally {
                setExporting(false);
              }
            }}
          >
            {exporting ? <Loader2 size={15} className="spin" /> : <Download size={15} />} Export library
          </button>
          <button type="button" className="btn btn--ghost btn--sm" onClick={() => fileInput.current?.click()}>
            <Upload size={15} /> Import library file
          </button>
          <input
            ref={fileInput}
            type="file"
            accept="application/json,.json"
            hidden
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) void app.importLibrary(file);
              event.target.value = '';
            }}
          />
        </div>
      </section>

      <section className="settings-section settings-section--danger">
        <h3>Danger zone</h3>
        <p className="settings-hint">Deletes every track, playlist and cover stored for this account on this device.</p>
        <button
          type="button"
          className="btn btn--danger btn--sm"
          onClick={() =>
            app.openModal({
              kind: 'confirm',
              title: 'Clear this library?',
              message: 'All tracks, playlists and artwork for this account will be deleted from this browser.',
              confirmLabel: 'Delete everything',
              tone: 'danger',
              onConfirm: () => void app.clearLibrary(),
            })
          }
        >
          <Trash2 size={15} /> Clear library
        </button>
      </section>
    </ModalShell>
  );
}

/* --------------------------------- confirm -------------------------------- */

function ConfirmModal({
  title,
  message,
  confirmLabel,
  tone,
  onConfirm,
}: {
  title: string;
  message: string;
  confirmLabel: string;
  tone?: 'danger' | 'primary';
  onConfirm: () => void;
}) {
  const app = useApp();
  return (
    <ModalShell
      title={title}
      onClose={app.closeModal}
      footer={
        <>
          <button type="button" className="btn btn--ghost" onClick={app.closeModal}>
            Cancel
          </button>
          <button
            type="button"
            className={tone === 'danger' ? 'btn btn--danger' : 'btn btn--primary'}
            onClick={() => {
              onConfirm();
              app.closeModal();
            }}
          >
            {confirmLabel}
          </button>
        </>
      }
    >
      <p className="confirm-text">{message}</p>
    </ModalShell>
  );
}

/* --------------------------------- router --------------------------------- */

export function Modals() {
  const app = useApp();
  const { modal, closeModal } = app;

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeModal();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [closeModal]);

  if (modal.kind === 'none') return null;

  switch (modal.kind) {
    case 'track':
      return <TrackModal key={modal.trackId} trackId={modal.trackId} />;
    case 'playlist':
      return <PlaylistModal key={modal.playlistId ?? 'new'} playlistId={modal.playlistId} mode={modal.mode} />;
    case 'addSongs':
      return <AddSongsModal key={modal.playlistId} playlistId={modal.playlistId} />;
    case 'settings':
      return <SettingsModal />;
    case 'confirm':
      return (
        <ConfirmModal
          title={modal.title}
          message={modal.message}
          confirmLabel={modal.confirmLabel}
          tone={modal.tone}
          onConfirm={modal.onConfirm}
        />
      );
    default:
      return null;
  }
}

export function EmptyArtwork() {
  return <Music2 size={24} />;
}
