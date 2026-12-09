import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type {
  ContextTarget,
  Modal,
  Playlist,
  Prefs,
  RepeatMode,
  Track,
  User,
  View,
} from './types';
import * as db from './lib/db';
import { accountById, createAccount, getSession, setSession, updateProfile, verifyAccount } from './lib/auth';
import { AudioEngine } from './lib/audio';
import {
  type Artwork,
  type AudioContainer,
  type TagData,
  artworkToBlob,
  canWriteTags,
  probeDuration,
  readTags,
  writeId3Tags,
} from './lib/metadata';
import {
  AUDIO_ACCEPT,
  base64ToBlob,
  blobToBase64,
  clamp,
  downloadBlob,
  isAudioFile,
  safeFileName,
  titleFromFileName,
  trueShuffle,
  uid,
} from './lib/utils';
import { refreshColors, useCoverActions } from './lib/covers';

const PREFS_KEY = 'muse:prefs';

const DEFAULT_PREFS: Prefs = {
  theme: 'midnight',
  coffeeUrl: 'https://www.buymeacoffee.com/yourname',
  volume: 0.85,
  speed: 1,
  pitch: 0,
  autoPitch: false,
  autoplay: true,
  shuffle: false,
};

export interface Toast {
  id: number;
  message: string;
  tone: 'info' | 'success' | 'error';
}

export interface PlayerApi {
  queue: string[];
  index: number;
  currentId: string | null;
  playing: boolean;
  time: number;
  duration: number;
  speed: number;
  pitch: number;
  autoPitch: boolean;
  autoplay: boolean;
  effectivePitch: number;
  volume: number;
  muted: boolean;
  shuffle: boolean;
  repeat: RepeatMode;
  order: number[];
  pointer: number;
  playTrack: (trackId: string, ids?: string[], options?: { shuffle?: boolean }) => void;
  playCollection: (ids: string[], options?: { shuffle?: boolean; startId?: string }) => void;
  toggle: () => void;
  next: (manual?: boolean) => void;
  previous: () => void;
  seek: (seconds: number) => void;
  setSpeed: (value: number) => void;
  setPitch: (value: number) => void;
  setAutoPitch: (value: boolean) => void;
  setAutoplay: (value: boolean) => void;
  setVolume: (value: number) => void;
  toggleMute: () => void;
  toggleShuffle: () => void;
  cycleRepeat: () => void;
  playNext: (trackId: string) => void;
  addToQueue: (trackId: string) => void;
  removeFromQueue: (index: number) => void;
  clearQueue: () => void;
}

export interface AppApi {
  ready: boolean;
  user: User | null;
  accounts: User[];
  tracks: Track[];
  playlists: Playlist[];
  trackMap: Map<string, Track>;
  view: View;
  query: string;
  prefs: Prefs;
  toasts: Toast[];
  modal: Modal;
  menu: { x: number; y: number; target: ContextTarget } | null;
  rightPanel: boolean;
  setView: (view: View) => void;
  setQuery: (value: string) => void;
  setRightPanel: (open: boolean) => void;
  setTheme: (theme: string) => void;
  setPrefs: (patch: Partial<Prefs>) => void;
  signup: (username: string, password: string, displayName: string) => Promise<void>;
  login: (username: string, password: string) => Promise<void>;
  logout: () => void;
  renameAccount: (displayName: string) => void;
  openModal: (modal: Modal) => void;
  closeModal: () => void;
  openMenu: (event: React.MouseEvent, target: ContextTarget) => void;
  closeMenu: () => void;
  notify: (message: string, tone?: Toast['tone']) => void;
  importFiles: (files: File[]) => Promise<void>;
  pickAndImport: () => Promise<void>;
  updateTrack: (trackId: string, patch: Partial<Track>) => Promise<void>;
  deleteTrack: (trackId: string) => Promise<void>;
  toggleFavorite: (trackId: string) => Promise<void>;
  saveArtwork: (blob: Blob, trackId?: string, playlistId?: string) => Promise<string>;
  embedTags: (
    trackId: string,
    patch: Partial<Track>,
    cover: { blob: Blob } | 'remove' | null,
    download: boolean,
  ) => Promise<void>;
  createPlaylist: (input: { name: string; description: string; cover?: Blob | null }) => Promise<string>;
  updatePlaylist: (
    playlistId: string,
    patch: { name?: string; description?: string; cover?: Blob | null; removeCover?: boolean },
  ) => Promise<void>;
  deletePlaylist: (playlistId: string) => Promise<void>;
  addToPlaylist: (playlistId: string, trackIds: string[]) => Promise<void>;
  removeFromPlaylist: (playlistId: string, trackId: string) => Promise<void>;
  moveInPlaylist: (playlistId: string, trackId: string, direction: -1 | 1) => Promise<void>;
  exportLibrary: (includeAudio: boolean) => Promise<void>;
  importLibrary: (file: File) => Promise<void>;
  clearLibrary: () => Promise<void>;
  player: PlayerApi;
}

interface QueueState {
  queue: string[];
  index: number;
  shuffle: boolean;
  repeat: RepeatMode;
  order: number[];
  pointer: number;
}

const AppCtx = createContext<AppApi | null>(null);

export function useApp(): AppApi {
  const value = useContext(AppCtx);
  if (!value) throw new Error('useApp must be used inside AppProvider');
  return value;
}

export function usePlayer(): PlayerApi {
  return useApp().player;
}

function loadPrefs(userId: string | null): Prefs {
  try {
    const raw = localStorage.getItem(`${PREFS_KEY}:${userId ?? 'guest'}`);
    if (!raw) return DEFAULT_PREFS;
    return { ...DEFAULT_PREFS, ...(JSON.parse(raw) as Partial<Prefs>) };
  } catch {
    return DEFAULT_PREFS;
  }
}

function savePrefs(userId: string | null, prefs: Prefs): void {
  try {
    localStorage.setItem(`${PREFS_KEY}:${userId ?? 'guest'}`, JSON.stringify(prefs));
  } catch {
    /* storage blocked */
  }
}

function readAccountList(): User[] {
  try {
    const parsed = JSON.parse(localStorage.getItem('muse:accounts') ?? '[]');
    return Array.isArray(parsed) ? (parsed as User[]) : [];
  } catch {
    return [];
  }
}

function pickFiles(): Promise<File[]> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = AUDIO_ACCEPT;
    input.multiple = true;
    input.style.display = 'none';
    document.body.appendChild(input);
    input.addEventListener('change', () => {
      const files = Array.from(input.files ?? []);
      input.remove();
      resolve(files);
    });
    input.addEventListener('cancel', () => {
      input.remove();
      resolve([]);
    });
    input.click();
  });
}

function mimeFor(container: AudioContainer, fileName: string): string {
  switch (container) {
    case 'mp3':
      return 'audio/mpeg';
    case 'flac':
      return 'audio/flac';
    case 'ogg':
      return fileName.toLowerCase().endsWith('.opus') ? 'audio/opus' : 'audio/ogg';
    case 'm4a':
      return 'audio/mp4';
    case 'wav':
      return 'audio/wav';
    case 'aiff':
      return 'audio/aiff';
    default:
      return 'audio/mpeg';
  }
}

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [accounts, setAccounts] = useState<User[]>(readAccountList);
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);
  const [tracks, setTracks] = useState<Track[]>([]);
  const [playlists, setPlaylists] = useState<Playlist[]>([]);
  const [view, setView] = useState<View>({ kind: 'home' });
  const [query, setQuery] = useState('');
  const [prefs, setPrefsState] = useState<Prefs>(DEFAULT_PREFS);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [modal, setModal] = useState<Modal>({ kind: 'none' });
  const [menu, setMenu] = useState<{ x: number; y: number; target: ContextTarget } | null>(null);
  const [rightPanel, setRightPanel] = useState(false);
  const { remember } = useCoverActions();

  const userRef = useRef<User | null>(null);
  userRef.current = user;
  const tracksRef = useRef<Track[]>(tracks);
  tracksRef.current = tracks;
  const playlistsRef = useRef<Playlist[]>(playlists);
  playlistsRef.current = playlists;

  const notify = useCallback((message: string, tone: Toast['tone'] = 'info') => {
    const id = Date.now() + Math.random();
    setToasts((prev) => [...prev.slice(-3), { id, message, tone }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((toast) => toast.id !== id));
    }, 4200);
  }, []);

  /* ------------------------------- session ------------------------------ */

  useEffect(() => {
    setAccounts(readAccountList());
    const sessionId = getSession();
    if (sessionId) {
      const account = accountById(sessionId);
      if (account) {
        setUser(account);
        return;
      }
      setSession(null);
    }
    setReady(true);
  }, []);

  useEffect(() => {
    if (!user) {
      setTracks([]);
      setPlaylists([]);
      return;
    }
    let alive = true;
    setReady(false);
    const stored = loadPrefs(user.id);
    setPrefsState(stored);
    setSpeedState(stored.speed);
    setPitchState(stored.pitch);
    setAutoPitchState(stored.autoPitch);
    setAutoplayState(stored.autoplay);
    setVolumeState(stored.volume);
    Promise.all([db.getTracks(user.id), db.getPlaylists(user.id)]).then(([loadedTracks, loadedPlaylists]) => {
      if (!alive) return;
      setTracks(loadedTracks);
      setPlaylists(loadedPlaylists);
      setReady(true);
    });
    return () => {
      alive = false;
    };
  }, [user]);

  useEffect(() => {
    document.documentElement.dataset.theme = prefs.theme;
    document.documentElement.dataset.mode = ['daylight', 'paper'].includes(prefs.theme) ? 'light' : 'dark';
    savePrefs(user?.id ?? null, prefs);
  }, [prefs, user]);

  const finishLogin = useCallback((account: User) => {
    setSession(account.id);
    setUser(account);
    setAccounts(readAccountList());
    setView({ kind: 'home' });
    setQuery('');
  }, []);

  const signup = useCallback(
    async (username: string, password: string, displayName: string) => {
      const account = await createAccount(username, password, displayName);
      finishLogin(account);
      notify(`Welcome to Muse, ${account.displayName}.`, 'success');
    },
    [finishLogin, notify],
  );

  const login = useCallback(
    async (username: string, password: string) => {
      const account = await verifyAccount(username, password);
      finishLogin(account);
      notify(`Signed in as ${account.displayName}.`, 'success');
    },
    [finishLogin, notify],
  );

  const logout = useCallback(() => {
    setSession(null);
    setUser(null);
    setPlaying(false);
    setQueueState({ queue: [], index: 0, shuffle: false, repeat: 'off', order: [], pointer: 0 });
    engineRef.current?.stop();
    setRightPanel(false);
    setView({ kind: 'home' });
    setQuery('');
  }, []);

  const renameAccount = useCallback(
    (displayName: string) => {
      if (!user) return;
      const next = updateProfile(user.id, { displayName });
      if (next) {
        setUser(next);
        setAccounts(readAccountList());
        notify('Display name updated.', 'success');
      }
    },
    [notify, user],
  );

  /* -------------------------------- tracks ------------------------------ */

  const persistTracks = useCallback((next: Track[]) => {
    tracksRef.current = next;
    setTracks(next);
  }, []);

  const updateTrack = useCallback(
    async (trackId: string, patch: Partial<Track>) => {
      const track = tracksRef.current.find((item) => item.id === trackId);
      if (!track) return;
      const next = { ...track, ...patch };
      persistTracks(tracksRef.current.map((item) => (item.id === trackId ? next : item)));
      await db.putTrack(next);
    },
    [persistTracks],
  );

  const deleteTrack = useCallback(
    async (trackId: string) => {
      persistTracks(tracksRef.current.filter((item) => item.id !== trackId));
      await db.deleteTrack(trackId);
      const changed: Playlist[] = [];
      const nextPlaylists = playlistsRef.current.map((playlist) => {
        if (!playlist.trackIds.includes(trackId)) return playlist;
        const updated = {
          ...playlist,
          trackIds: playlist.trackIds.filter((id) => id !== trackId),
          updatedAt: Date.now(),
        };
        changed.push(updated);
        return updated;
      });
      setPlaylists(nextPlaylists);
      playlistsRef.current = nextPlaylists;
      await Promise.all(changed.map((playlist) => db.putPlaylist(playlist)));
      if (currentIdRef.current === trackId) {
        setPlaying(false);
        engineRef.current?.pause();
      }
      notify('Track removed from your library.', 'success');
    },
    [notify, persistTracks],
  );

  const toggleFavorite = useCallback(
    async (trackId: string) => {
      const track = tracksRef.current.find((item) => item.id === trackId);
      if (!track) return;
      await updateTrack(trackId, { favorite: !track.favorite });
    },
    [updateTrack],
  );

  const saveArtwork = useCallback(
    async (blob: Blob, trackId?: string, playlistId?: string) => {
      const id = uid();
      await db.putCover(id, blob);
      remember(id, blob);
      refreshColors();
      if (trackId) await updateTrack(trackId, { coverId: id });
      if (playlistId) {
        const playlist = playlistsRef.current.find((item) => item.id === playlistId);
        if (playlist) {
          const next = { ...playlist, coverId: id, updatedAt: Date.now() };
          const list = playlistsRef.current.map((item) => (item.id === playlistId ? next : item));
          playlistsRef.current = list;
          setPlaylists(list);
          await db.putPlaylist(next);
        }
      }
      return id;
    },
    [remember, updateTrack],
  );

  const importFiles = useCallback(
    async (rawFiles: File[]) => {
      const account = userRef.current;
      if (!account) return;
      const files = rawFiles.filter(isAudioFile);
      if (!files.length) {
        notify('No supported audio files found in that drop.', 'error');
        return;
      }
      notify(`Importing ${files.length} file${files.length === 1 ? '' : 's'}…`);
      const seen = new Set(tracksRef.current.map((track) => `${track.fileName}:${track.size}`));
      const added: Track[] = [];
      let skipped = 0;
      let failed = 0;
      for (const file of files) {
        const signature = `${file.name}:${file.size}`;
        if (seen.has(signature)) {
          skipped += 1;
          continue;
        }
        try {
          const buffer = await file.arrayBuffer();
          const parsed = readTags(buffer, file.name);
          const duration = parsed.duration && parsed.duration > 0 ? parsed.duration : await probeDuration(file);
          const fallback = titleFromFileName(file.name);
          let coverId: string | undefined;
          if (parsed.picture && parsed.picture.data.length) {
            const artwork = artworkToBlob(parsed.picture);
            coverId = uid();
            await db.putCover(coverId, artwork);
            remember(coverId, artwork);
          }
          const track: Track = {
            id: uid(),
            ownerId: account.id,
            title: parsed.title || fallback.title,
            artist: parsed.artist || fallback.artist || 'Unknown artist',
            album: parsed.album || fallback.album || 'Unknown album',
            albumArtist: parsed.albumArtist || parsed.artist || fallback.artist || '',
            genre: parsed.genre || '',
            year: parsed.year || '',
            trackNo: parsed.track || '',
            discNo: parsed.disc || '',
            comment: parsed.comment || '',
            duration,
            fileName: file.name,
            mimeType: file.type || mimeFor(parsed.container, file.name),
            size: file.size,
            coverId,
            addedAt: Date.now(),
            playCount: 0,
            favorite: false,
          };
          await db.putAudio(track.id, file);
          await db.putTrack(track);
          seen.add(signature);
          added.push(track);
        } catch (error) {
          console.warn('[muse] failed to import', file.name, error);
          failed += 1;
        }
      }
      if (added.length) {
        persistTracks([...added.reverse(), ...tracksRef.current]);
        notify(
          `Added ${added.length} track${added.length === 1 ? '' : 's'}${skipped ? `, skipped ${skipped} duplicate${skipped === 1 ? '' : 's'}` : ''}${failed ? `, ${failed} unreadable` : ''}.`,
          'success',
        );
      } else if (skipped || failed) {
        notify('Nothing new was added — those files may already be in your library.', 'info');
      }
    },
    [notify, persistTracks, remember],
  );

  const pickAndImport = useCallback(async () => {
    const files = await pickFiles();
    if (files.length) await importFiles(files);
  }, [importFiles]);

  /* ------------------------------ ID3 writing --------------------------- */

  const embedTags = useCallback(
    async (
      trackId: string,
      patch: Partial<Track>,
      cover: { blob: Blob } | 'remove' | null,
      download: boolean,
    ) => {
      const track = tracksRef.current.find((item) => item.id === trackId);
      if (!track) throw new Error('That track is no longer in your library.');
      if (!canWriteTags(track.fileName)) throw new Error('ID3 tags can only be embedded into MP3 files.');
      const blob = await db.getAudio(trackId);
      if (!blob) throw new Error('The original audio file is missing.');

      let picture: Artwork | null = null;
      if (cover === 'remove') {
        picture = null;
      } else if (cover) {
        picture = {
          mime: cover.blob.type || 'image/jpeg',
          data: new Uint8Array(await cover.blob.arrayBuffer()),
        };
      } else if (track.coverId) {
        const existing = await db.getCover(track.coverId);
        if (existing) {
          picture = {
            mime: existing.type || 'image/jpeg',
            data: new Uint8Array(await existing.arrayBuffer()),
          };
        }
      }

      const merged: TagData = {
        title: patch.title ?? track.title,
        artist: patch.artist ?? track.artist,
        album: patch.album ?? track.album,
        albumArtist: patch.albumArtist ?? track.albumArtist,
        genre: patch.genre ?? track.genre,
        year: patch.year ?? track.year,
        track: patch.trackNo ?? track.trackNo,
        disc: patch.discNo ?? track.discNo,
        comment: patch.comment ?? track.comment,
        picture: picture ?? undefined,
      };

      const tagged = writeId3Tags(await blob.arrayBuffer(), merged);
      const newBlob = new Blob([tagged], { type: 'audio/mpeg' });
      await db.putAudio(trackId, newBlob);

      let coverId = track.coverId;
      if (cover === 'remove') {
        coverId = undefined;
      } else if (cover) {
        coverId = uid();
        await db.putCover(coverId, cover.blob);
        remember(coverId, cover.blob);
        refreshColors();
      }

      await updateTrack(trackId, { ...patch, size: newBlob.size, coverId });

      if (currentIdRef.current === trackId) {
        const engine = engineRef.current;
        if (engine) {
          const position = engine.audio.currentTime;
          const wasPlaying = !engine.audio.paused;
          engine.load(newBlob);
          engine.seek(position);
          if (wasPlaying) void engine.play();
        }
      }

      if (download) {
        const name = `${safeFileName(`${merged.artist ? `${merged.artist} - ` : ''}${merged.title || 'track'}`)}.mp3`;
        downloadBlob(newBlob, name);
      }
      notify('ID3 tag written into the MP3 file.', 'success');
    },
    [notify, remember, updateTrack],
  );

  /* ------------------------------- playlists ---------------------------- */

  const createPlaylist = useCallback(
    async (input: { name: string; description: string; cover?: Blob | null }) => {
      const account = userRef.current;
      if (!account) throw new Error('Sign in first.');
      let coverId: string | undefined;
      if (input.cover) {
        coverId = uid();
        await db.putCover(coverId, input.cover);
        remember(coverId, input.cover);
        refreshColors();
      }
      const playlist: Playlist = {
        id: uid(),
        ownerId: account.id,
        name: input.name.trim() || 'New playlist',
        description: input.description.trim(),
        coverId,
        trackIds: [],
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
      await db.putPlaylist(playlist);
      setPlaylists((prev) => [...prev, playlist]);
      notify(`Created “${playlist.name}”.`, 'success');
      return playlist.id;
    },
    [notify, remember],
  );

  const updatePlaylist = useCallback(
    async (
      playlistId: string,
      patch: { name?: string; description?: string; cover?: Blob | null; removeCover?: boolean },
    ) => {
      const playlist = playlistsRef.current.find((item) => item.id === playlistId);
      if (!playlist) return;
      let coverId = playlist.coverId;
      if (patch.cover) {
        coverId = uid();
        await db.putCover(coverId, patch.cover);
        remember(coverId, patch.cover);
        refreshColors();
      } else if (patch.removeCover) {
        coverId = undefined;
      }
      const next: Playlist = {
        ...playlist,
        name: patch.name?.trim() || playlist.name,
        description: patch.description ?? playlist.description,
        coverId,
        updatedAt: Date.now(),
      };
      const list = playlistsRef.current.map((item) => (item.id === playlistId ? next : item));
      playlistsRef.current = list;
      setPlaylists(list);
      await db.putPlaylist(next);
    },
    [remember],
  );

  const deletePlaylist = useCallback(
    async (playlistId: string) => {
      await db.deletePlaylist(playlistId);
      const list = playlistsRef.current.filter((item) => item.id !== playlistId);
      playlistsRef.current = list;
      setPlaylists(list);
      setView((prev) => (prev.kind === 'playlist' && prev.id === playlistId ? { kind: 'home' } : prev));
      notify('Playlist deleted.', 'success');
    },
    [notify],
  );

  const addToPlaylist = useCallback(
    async (playlistId: string, trackIds: string[]) => {
      const playlist = playlistsRef.current.find((item) => item.id === playlistId);
      if (!playlist) return;
      const fresh = trackIds.filter((id) => !playlist.trackIds.includes(id));
      if (!fresh.length) {
        notify('Already in that playlist.');
        return;
      }
      const next = { ...playlist, trackIds: [...playlist.trackIds, ...fresh], updatedAt: Date.now() };
      const list = playlistsRef.current.map((item) => (item.id === playlistId ? next : item));
      playlistsRef.current = list;
      setPlaylists(list);
      await db.putPlaylist(next);
      notify(`Added ${fresh.length} track${fresh.length === 1 ? '' : 's'} to “${next.name}”.`, 'success');
    },
    [notify],
  );

  const removeFromPlaylist = useCallback(async (playlistId: string, trackId: string) => {
    const playlist = playlistsRef.current.find((item) => item.id === playlistId);
    if (!playlist) return;
    const next = { ...playlist, trackIds: playlist.trackIds.filter((id) => id !== trackId), updatedAt: Date.now() };
    const list = playlistsRef.current.map((item) => (item.id === playlistId ? next : item));
    playlistsRef.current = list;
    setPlaylists(list);
    await db.putPlaylist(next);
  }, []);

  const moveInPlaylist = useCallback(async (playlistId: string, trackId: string, direction: -1 | 1) => {
    const playlist = playlistsRef.current.find((item) => item.id === playlistId);
    if (!playlist) return;
    const ids = [...playlist.trackIds];
    const from = ids.indexOf(trackId);
    const to = from + direction;
    if (from < 0 || to < 0 || to >= ids.length) return;
    [ids[from], ids[to]] = [ids[to], ids[from]];
    const next = { ...playlist, trackIds: ids, updatedAt: Date.now() };
    const list = playlistsRef.current.map((item) => (item.id === playlistId ? next : item));
    playlistsRef.current = list;
    setPlaylists(list);
    await db.putPlaylist(next);
  }, []);

  /* -------------------------------- player ------------------------------ */

  const engineRef = useRef<AudioEngine | null>(null);
  const [queueState, setQueueState] = useState<QueueState>({
    queue: [],
    index: 0,
    shuffle: false,
    repeat: 'off',
    order: [],
    pointer: 0,
  });
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [speed, setSpeedState] = useState(1);
  const [pitch, setPitchState] = useState(0);
  const [autoPitch, setAutoPitchState] = useState(false);
  const [autoplay, setAutoplayState] = useState(true);
  const [volume, setVolumeState] = useState(0.85);
  const [muted, setMuted] = useState(false);
  const lastBumped = useRef<string | null>(null);

  const effectivePitch = clamp(autoPitch ? 12 * Math.log2(speed || 1) : pitch, -24, 24);
  const currentId = queueState.queue[queueState.index] ?? null;

  const currentIdRef = useRef<string | null>(null);
  currentIdRef.current = currentId;
  const queueRef = useRef(queueState);
  queueRef.current = queueState;
  const playingRef = useRef(playing);
  playingRef.current = playing;
  const autoplayRef = useRef(autoplay);
  autoplayRef.current = autoplay;
  const speedRef = useRef(speed);
  speedRef.current = speed;
  const pitchRef = useRef(effectivePitch);
  pitchRef.current = effectivePitch;
  const volumeRef = useRef(volume);
  volumeRef.current = volume;
  const mutedRef = useRef(muted);
  mutedRef.current = muted;
  const notifyRef = useRef(notify);
  notifyRef.current = notify;
  const endedRef = useRef<() => void>(() => {});
  const nextRef = useRef<(manual: boolean) => void>(() => {});

  const getEngine = useCallback((): AudioEngine => {
    if (!engineRef.current) {
      const engine = new AudioEngine();
      engine.onTime = setTime;
      engine.onDuration = setDuration;
      engine.onPlayState = (value) => setPlaying(value);
      engine.onError = (message) => notifyRef.current(message, 'error');
      engine.onEnded = () => endedRef.current();
      engine.setVolume(volumeRef.current);
      engine.setMuted(mutedRef.current);
      engineRef.current = engine;
    }
    return engineRef.current;
  }, []);

  // Load audio whenever the current track changes.
  useEffect(() => {
    if (!currentId) return;
    let cancelled = false;
    (async () => {
      const blob = await db.getAudio(currentId);
      if (cancelled) return;
      if (!blob) {
        notifyRef.current('The audio file for this track is missing.', 'error');
        setPlaying(false);
        return;
      }
      const engine = getEngine();
      await engine.init();
      if (cancelled) return;
      engine.load(blob);
      engine.setSpeed(speedRef.current);
      void engine.setPitch(pitchRef.current);
      // The engine keeps the play intent across the source swap, so this also
      // covers a track that ended or was started while the blob was loading.
      if (playingRef.current) void engine.play();
      const track = tracksRef.current.find((item) => item.id === currentId);
      if (track && lastBumped.current !== currentId) {
        lastBumped.current = currentId;
        void updateTrack(currentId, {
          playCount: (track.playCount ?? 0) + 1,
          lastPlayedAt: Date.now(),
        });
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentId]);

  const playCollection = useCallback(
    (ids: string[], options: { shuffle?: boolean; startId?: string } = {}) => {
      const usable = ids.filter((id) => tracksRef.current.some((track) => track.id === id));
      if (!usable.length) {
        notify('Nothing to play yet — import some audio first.');
        return;
      }
      const startId = options.startId && usable.includes(options.startId) ? options.startId : usable[0];
      const startIndex = usable.indexOf(startId);
      const shuffled = options.shuffle ?? queueRef.current.shuffle;
      if (shuffled) {
        const rest = trueShuffle(usable.map((_, i) => i).filter((i) => i !== startIndex));
        setQueueState((prev) => ({
          ...prev,
          queue: usable,
          shuffle: true,
          order: [startIndex, ...rest],
          pointer: 0,
          index: startIndex,
        }));
      } else {
        setQueueState((prev) => ({ ...prev, queue: usable, shuffle: false, order: [], pointer: 0, index: startIndex }));
      }
      lastBumped.current = null;
      setPlaying(true);
      // Unlock the audio graph inside the user gesture that started playback.
      void getEngine().init();
    },
    [getEngine, notify],
  );

  /** Tracks from the library that the current queue has not used yet. */
  const leftoverTracks = useCallback((queue: string[]): string[] => {
    if (!autoplayRef.current) return [];
    return tracksRef.current.map((track) => track.id).filter((id) => !queue.includes(id));
  }, []);

  const goNext = useCallback(
    (manual: boolean) => {
      const state = queueRef.current;
      if (!state.queue.length) return;
      const stopAtEnd = () => {
        setPlaying(false);
        engineRef.current?.pause();
      };
      if (state.shuffle) {
        const nextPointer = state.pointer + 1;
        if (nextPointer >= state.order.length) {
          if (state.repeat !== 'off') {
            const freshOrder = trueShuffle(state.queue.map((_, i) => i));
            setQueueState((prev) => ({ ...prev, order: freshOrder, pointer: 0, index: freshOrder[0] }));
            return;
          }
          // Autoplay: keep going with library tracks this queue has not played yet.
          const extra = leftoverTracks(state.queue);
          if (extra.length) {
            const base = state.queue.length;
            const freshOrder = trueShuffle(extra.map((_, i) => base + i));
            setQueueState((prev) => ({
              ...prev,
              queue: [...prev.queue, ...extra],
              order: [...prev.order, ...freshOrder],
              pointer: prev.order.length,
              index: freshOrder[0],
            }));
            return;
          }
          if (!manual) {
            stopAtEnd();
            return;
          }
          const reshuffle = trueShuffle(state.queue.map((_, i) => i));
          setQueueState((prev) => ({ ...prev, order: reshuffle, pointer: 0, index: reshuffle[0] }));
          return;
        }
        setQueueState((prev) => ({ ...prev, pointer: nextPointer, index: prev.order[nextPointer] }));
        return;
      }
      const nextIndex = state.index + 1;
      if (nextIndex >= state.queue.length) {
        if (state.repeat !== 'off') {
          setQueueState((prev) => ({ ...prev, index: 0 }));
          return;
        }
        const extra = leftoverTracks(state.queue);
        if (extra.length) {
          setQueueState((prev) => ({ ...prev, queue: [...prev.queue, ...extra], index: prev.queue.length }));
          return;
        }
        if (!manual) {
          stopAtEnd();
          return;
        }
        setQueueState((prev) => ({ ...prev, index: 0 }));
        return;
      }
      setQueueState((prev) => ({ ...prev, index: nextIndex }));
    },
    [leftoverTracks],
  );
  nextRef.current = goNext;

  endedRef.current = () => {
    const state = queueRef.current;
    if (!state.queue.length) return;
    if (state.repeat === 'one') {
      engineRef.current?.seek(0);
      void engineRef.current?.play();
      return;
    }
    nextRef.current(false);
  };

  const playTrack = useCallback(
    (trackId: string, ids?: string[], options?: { shuffle?: boolean }) => {
      const list = ids && ids.length ? ids : tracksRef.current.map((track) => track.id);
      playCollection(list, { ...options, startId: trackId });
    },
    [playCollection],
  );

  /** Hardware media keys and headphones resume here. */
  const resumeFromMediaSession = useCallback(() => {
    if (!currentIdRef.current) {
      const ids = tracksRef.current.map((track) => track.id);
      if (ids.length) playCollection(ids, { startId: ids[0] });
      return;
    }
    setPlaying(true);
  }, [playCollection]);

  const toggle = useCallback(() => {
    if (!currentIdRef.current) {
      const first = tracksRef.current[0];
      if (first) playCollection(tracksRef.current.map((track) => track.id), { startId: first.id });
      return;
    }
    setPlaying((prev) => !prev);
  }, [playCollection]);

  const seek = useCallback(
    (seconds: number) => {
      getEngine().seek(seconds);
      setTime(seconds);
    },
    [getEngine],
  );

  const previous = useCallback(() => {
    const state = queueRef.current;
    if (!state.queue.length) return;
    if ((engineRef.current?.audio.currentTime ?? 0) > 3) {
      engineRef.current?.seek(0);
      setTime(0);
      return;
    }
    if (state.shuffle && state.order.length) {
      const prevPointer = Math.max(0, state.pointer - 1);
      setQueueState((prev) => ({ ...prev, pointer: prevPointer, index: prev.order[prevPointer] ?? prev.index }));
      return;
    }
    const prevIndex = state.index > 0 ? state.index - 1 : state.queue.length - 1;
    setQueueState((prev) => ({ ...prev, index: prevIndex }));
  }, []);

  const setSpeed = useCallback((value: number) => {
    const next = Math.round(clamp(value, 0.5, 2) * 100) / 100;
    setSpeedState(next);
    setPrefsState((prev) => ({ ...prev, speed: next }));
    engineRef.current?.setSpeed(next);
  }, []);

  const setPitch = useCallback((value: number) => {
    const next = Math.round(clamp(value, -12, 12) * 2) / 2;
    setPitchState(next);
    setPrefsState((prev) => ({ ...prev, pitch: next }));
  }, []);

  const setAutoPitch = useCallback((value: boolean) => {
    setAutoPitchState(value);
    setPrefsState((prev) => ({ ...prev, autoPitch: value }));
  }, []);

  const setAutoplay = useCallback(
    (value: boolean) => {
      setAutoplayState(value);
      setPrefsState((prev) => ({ ...prev, autoplay: value }));
      notifyRef.current(
        value ? 'Autoplay on — Muse continues with more of your library.' : 'Autoplay off — playback stops at the end of the queue.',
        'success',
      );
    },
    [],
  );

  const setVolume = useCallback((value: number) => {
    const next = clamp(value, 0, 1);
    setVolumeState(next);
    setMuted(false);
    setPrefsState((prev) => ({ ...prev, volume: next }));
  }, []);

  const toggleMute = useCallback(() => setMuted((prev) => !prev), []);

  const toggleShuffle = useCallback(() => {
    setQueueState((prev) => {
      if (!prev.queue.length) {
        setPrefsState((p) => ({ ...p, shuffle: !prev.shuffle }));
        return { ...prev, shuffle: !prev.shuffle };
      }
      if (!prev.shuffle) {
        const rest = trueShuffle(prev.queue.map((_, i) => i).filter((i) => i !== prev.index));
        setPrefsState((p) => ({ ...p, shuffle: true }));
        return { ...prev, shuffle: true, order: [prev.index, ...rest], pointer: 0 };
      }
      setPrefsState((p) => ({ ...p, shuffle: false }));
      return { ...prev, shuffle: false, order: [], pointer: 0 };
    });
  }, []);

  const cycleRepeat = useCallback(() => {
    setQueueState((prev) => {
      const next: RepeatMode = prev.repeat === 'off' ? 'all' : prev.repeat === 'all' ? 'one' : 'off';
      return { ...prev, repeat: next };
    });
  }, []);

  const playNext = useCallback(
    (trackId: string) => {
      setQueueState((prev) => {
        const queue = [...prev.queue];
        const existing = queue.indexOf(trackId);
        if (existing >= 0) queue.splice(existing, 1);
        const insertAt = prev.queue.length ? Math.min(queue.length, prev.index + 1) : 0;
        queue.splice(insertAt, 0, trackId);
        return { ...prev, queue, shuffle: false, order: [], pointer: 0 };
      });
      notify('Playing next.', 'success');
    },
    [notify],
  );

  const addToQueue = useCallback(
    (trackId: string) => {
      setQueueState((prev) => ({ ...prev, queue: [...prev.queue, trackId] }));
      notify('Added to queue.', 'success');
    },
    [notify],
  );

  const removeFromQueue = useCallback((index: number) => {
    setQueueState((prev) => {
      const queue = prev.queue.filter((_, i) => i !== index);
      const nextIndex = index < prev.index ? Math.max(0, prev.index - 1) : prev.index;
      return { ...prev, queue, index: Math.min(nextIndex, Math.max(0, queue.length - 1)) };
    });
  }, []);

  const clearQueue = useCallback(() => {
    setPlaying(false);
    engineRef.current?.pause();
    setQueueState({ queue: [], index: 0, shuffle: false, repeat: 'off', order: [], pointer: 0 });
  }, []);

  useEffect(() => {
    engineRef.current?.setSpeed(speed);
  }, [speed]);

  useEffect(() => {
    const engine = engineRef.current;
    if (!engine) return;
    void engine.setPitch(effectivePitch);
  }, [effectivePitch, currentId]);

  useEffect(() => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.setVolume(volume);
    engine.setMuted(muted);
  }, [volume, muted]);

  useEffect(() => {
    if (!engineRef.current) return;
    if (playing) {
      void engineRef.current.init().then(() => engineRef.current?.play());
    } else {
      engineRef.current.pause();
    }
  }, [playing]);

  // Title bar + OS media controls (lock screen, keyboard media keys).
  useEffect(() => {
    const track = currentId ? tracksRef.current.find((item) => item.id === currentId) : undefined;
    document.title = track ? `${track.title} — ${track.artist} · Muse` : 'Muse — your music, your rules';
    if (!('mediaSession' in navigator)) return;
    const session = navigator.mediaSession;
    if (!track) {
      session.metadata = null;
      return;
    }
    let artUrl: string | null = null;
    let cancelled = false;
    const base = { title: track.title, artist: track.artist, album: track.album };
    session.metadata = new MediaMetadata(base);
    if (track.coverId) {
      void db.getCover(track.coverId).then((blob) => {
        if (!blob || cancelled) return;
        artUrl = URL.createObjectURL(blob);
        session.metadata = new MediaMetadata({
          ...base,
          artwork: [{ src: artUrl, sizes: '512x512', type: blob.type || 'image/jpeg' }],
        });
      });
    }
    return () => {
      cancelled = true;
      if (artUrl) URL.revokeObjectURL(artUrl);
    };
  }, [currentId]);

  useEffect(() => {
    if (!('mediaSession' in navigator)) return;
    navigator.mediaSession.playbackState = playing ? 'playing' : 'paused';
  }, [playing]);

  // Position lets headphones, lock screens and car displays show and scrub the track.
  useEffect(() => {
    if (!('mediaSession' in navigator)) return;
    if (!Number.isFinite(duration) || duration <= 0) return;
    try {
      navigator.mediaSession.setPositionState({
        duration,
        playbackRate: speed,
        position: Math.min(Math.max(time, 0), duration),
      });
    } catch {
      /* older browsers do not expose position state */
    }
  }, [duration, speed, time]);

  useEffect(() => {
    if (!('mediaSession' in navigator)) return;
    const session = navigator.mediaSession;
    const jump = (offset: number) => {
      const audio = engineRef.current?.audio;
      if (!audio) return;
      seek(audio.currentTime + offset);
    };
    const handlers: Array<[MediaSessionAction, MediaSessionActionHandler | null]> = [
      ['play', () => resumeFromMediaSession()],
      ['pause', () => setPlaying(false)],
      ['stop', () => {
        setPlaying(false);
        jump(-1e6);
      }],
      ['nexttrack', () => nextRef.current(true)],
      ['previoustrack', () => previous()],
      ['seekbackward', (details) => jump(-(details.seekOffset ?? 10))],
      ['seekforward', (details) => jump(details.seekOffset ?? 10)],
      [
        'seekto',
        (details) => {
          if (typeof details.seekTime === 'number') seek(details.seekTime);
        },
      ],
    ];
    for (const [action, handler] of handlers) {
      try {
        session.setActionHandler(action, handler);
      } catch {
        /* action not supported by this browser */
      }
    }
    return () => {
      for (const [action] of handlers) {
        try {
          session.setActionHandler(action, null);
        } catch {
          /* ignore */
        }
      }
    };
  }, [previous, resumeFromMediaSession, seek]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;
      if (target?.isContentEditable) return;
      if (event.code === 'Space') {
        event.preventDefault();
        toggle();
      } else if (event.code === 'ArrowRight' && event.shiftKey) {
        nextRef.current(true);
      } else if (event.code === 'ArrowLeft' && event.shiftKey) {
        previous();
      } else if (event.code === 'MediaPlayPause') {
        event.preventDefault();
        if (playingRef.current) setPlaying(false);
        else resumeFromMediaSession();
      } else if (event.code === 'MediaTrackNext') {
        event.preventDefault();
        nextRef.current(true);
      } else if (event.code === 'MediaTrackPrevious') {
        event.preventDefault();
        previous();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [previous, resumeFromMediaSession, toggle]);

  /* ---------------------------- library import/export -------------------- */

  const exportLibrary = useCallback(
    async (includeAudio: boolean) => {
      const account = userRef.current;
      if (!account) return;
      notify('Packing your library…');
      const covers: Record<string, string> = {};
      const audio: Record<string, string> = {};
      const coverIds = new Set<string>();
      tracks.forEach((track) => track.coverId && coverIds.add(track.coverId));
      playlists.forEach((playlist) => playlist.coverId && coverIds.add(playlist.coverId));
      for (const id of coverIds) {
        const blob = await db.getCover(id);
        if (blob) covers[id] = await blobToBase64(blob);
      }
      if (includeAudio) {
        for (const track of tracks) {
          const blob = await db.getAudio(track.id);
          if (blob) audio[track.id] = await blobToBase64(blob);
        }
      }
      const payload = {
        format: 'muse-library',
        version: 1,
        exportedAt: new Date().toISOString(),
        account: { username: account.username, displayName: account.displayName },
        includeAudio,
        tracks,
        playlists,
        covers,
        audio,
      };
      downloadBlob(
        new Blob([JSON.stringify(payload)], { type: 'application/json' }),
        `muse-library-${new Date().toISOString().slice(0, 10)}.json`,
      );
      notify('Library exported — import it on another device to carry your music across.', 'success');
    },
    [notify, playlists, tracks],
  );

  const importLibrary = useCallback(
    async (file: File) => {
      const account = userRef.current;
      if (!account) return;
      try {
        const payload = JSON.parse(await file.text()) as {
          format?: string;
          tracks?: Track[];
          playlists?: Playlist[];
          covers?: Record<string, string>;
          audio?: Record<string, string>;
        };
        if (payload.format !== 'muse-library' || !Array.isArray(payload.tracks)) {
          throw new Error('Unrecognised file');
        }
        const coverIdMap = new Map<string, string>();
        for (const [oldId, base64] of Object.entries(payload.covers ?? {})) {
          const id = uid();
          const blob = base64ToBlob(base64, 'image/jpeg');
          await db.putCover(id, blob);
          remember(id, blob);
          coverIdMap.set(oldId, id);
        }
        const trackIdMap = new Map<string, string>();
        const addedTracks: Track[] = [];
        let withoutAudio = 0;
        for (const track of payload.tracks) {
          const audioBase64 = payload.audio?.[track.id];
          if (!audioBase64) {
            // Metadata-only exports cannot be played, so they are not imported.
            withoutAudio += 1;
            continue;
          }
          const id = uid();
          trackIdMap.set(track.id, id);
          try {
            await db.putAudio(id, base64ToBlob(audioBase64, track.mimeType || 'audio/mpeg'));
          } catch {
            withoutAudio += 1;
            continue;
          }
          const next: Track = {
            ...track,
            id,
            ownerId: account.id,
            coverId: track.coverId ? coverIdMap.get(track.coverId) : undefined,
          };
          await db.putTrack(next);
          addedTracks.push(next);
        }
        const addedPlaylists: Playlist[] = [];
        for (const playlist of payload.playlists ?? []) {
          const next: Playlist = {
            ...playlist,
            id: uid(),
            ownerId: account.id,
            coverId: playlist.coverId ? coverIdMap.get(playlist.coverId) : undefined,
            trackIds: playlist.trackIds.map((id) => trackIdMap.get(id) ?? '').filter(Boolean),
          };
          await db.putPlaylist(next);
          addedPlaylists.push(next);
        }
        persistTracks([...addedTracks, ...tracksRef.current]);
        setPlaylists((prev) => [...prev, ...addedPlaylists]);
        refreshColors();
        notify(
          `Imported ${addedTracks.length} tracks and ${addedPlaylists.length} playlists${withoutAudio ? `, skipped ${withoutAudio} without audio` : ''}.`,
          'success',
        );
      } catch (error) {
        console.error(error);
        notify('That file could not be imported as a Muse library.', 'error');
      }
    },
    [notify, persistTracks, remember],
  );

  const clearLibrary = useCallback(async () => {
    const account = userRef.current;
    if (!account) return;
    await db.clearUserData(account.id);
    persistTracks([]);
    setPlaylists([]);
    playlistsRef.current = [];
    clearQueue();
    notify('Library cleared.', 'success');
  }, [clearQueue, notify, persistTracks]);

  /* -------------------------------- menus ------------------------------- */

  const openMenu = useCallback((event: React.MouseEvent, target: ContextTarget) => {
    event.preventDefault();
    event.stopPropagation();
    setMenu({ x: event.clientX, y: event.clientY, target });
  }, []);

  const setPrefs = useCallback((patch: Partial<Prefs>) => {
    setPrefsState((prev) => ({ ...prev, ...patch }));
  }, []);

  const setTheme = useCallback((theme: string) => setPrefsState((prev) => ({ ...prev, theme })), []);

  const player: PlayerApi = useMemo(
    () => ({
      queue: queueState.queue,
      index: queueState.index,
      currentId,
      playing,
      time,
      duration,
      speed,
      pitch,
      autoPitch,
      autoplay,
      effectivePitch,
      volume,
      muted,
      shuffle: queueState.shuffle,
      repeat: queueState.repeat,
      order: queueState.order,
      pointer: queueState.pointer,
      playTrack,
      playCollection,
      toggle,
      next: (manual = true) => nextRef.current(manual),
      previous,
      seek,
      setSpeed,
      setPitch,
      setAutoPitch,
      setAutoplay,
      setVolume,
      toggleMute,
      toggleShuffle,
      cycleRepeat,
      playNext,
      addToQueue,
      removeFromQueue,
      clearQueue,
    }),
    [
      addToQueue,
      autoPitch,
      autoplay,
      clearQueue,
      currentId,
      cycleRepeat,
      duration,
      effectivePitch,
      muted,
      pitch,
      playCollection,
      playNext,
      playTrack,
      playing,
      previous,
      queueState.index,
      queueState.queue,
      queueState.repeat,
      queueState.shuffle,
      queueState.order,
      queueState.pointer,
      removeFromQueue,
      seek,
      setAutoPitch,
      setAutoplay,
      setPitch,
      setSpeed,
      setVolume,
      speed,
      time,
      toggle,
      toggleMute,
      toggleShuffle,
      volume,
    ],
  );

  const trackMap = useMemo(() => new Map(tracks.map((track) => [track.id, track])), [tracks]);

  const value: AppApi = {
    ready,
    user,
    accounts,
    tracks,
    playlists,
    trackMap,
    view,
    query,
    prefs,
    toasts,
    modal,
    menu,
    rightPanel,
    setView,
    setQuery,
    setRightPanel,
    setTheme,
    setPrefs,
    signup,
    login,
    logout,
    renameAccount,
    openModal: setModal,
    closeModal: () => setModal({ kind: 'none' }),
    openMenu,
    closeMenu: () => setMenu(null),
    notify,
    importFiles,
    pickAndImport,
    updateTrack,
    deleteTrack,
    toggleFavorite,
    saveArtwork,
    embedTags,
    createPlaylist,
    updatePlaylist,
    deletePlaylist,
    addToPlaylist,
    removeFromPlaylist,
    moveInPlaylist,
    exportLibrary,
    importLibrary,
    clearLibrary,
    player,
  };

  return <AppCtx.Provider value={value}>{children}</AppCtx.Provider>;
}
