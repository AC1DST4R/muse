export interface User {
  id: string;
  username: string;
  displayName: string;
  salt: string;
  hash: string;
  createdAt: number;
}

export interface Track {
  id: string;
  ownerId: string;
  title: string;
  artist: string;
  album: string;
  albumArtist: string;
  genre: string;
  year: string;
  trackNo: string;
  discNo: string;
  comment: string;
  duration: number;
  fileName: string;
  mimeType: string;
  size: number;
  coverId?: string;
  addedAt: number;
  playCount: number;
  lastPlayedAt?: number;
  favorite: boolean;
}

export interface Playlist {
  id: string;
  ownerId: string;
  name: string;
  description: string;
  coverId?: string;
  trackIds: string[];
  createdAt: number;
  updatedAt: number;
}

export type RepeatMode = 'off' | 'all' | 'one';

export interface Prefs {
  theme: string;
  coffeeUrl: string;
  volume: number;
  speed: number;
  pitch: number;
  autoPitch: boolean;
  autoplay: boolean;
  shuffle: boolean;
}

export type View =
  | { kind: 'home' }
  | { kind: 'library' }
  | { kind: 'search' }
  | { kind: 'favorites' }
  | { kind: 'playlist'; id: string };

export type Modal =
  | { kind: 'none' }
  | { kind: 'settings' }
  | { kind: 'track'; trackId: string }
  | { kind: 'playlist'; playlistId?: string; mode: 'create' | 'edit' }
  | { kind: 'addSongs'; playlistId: string }
  | {
      kind: 'confirm';
      title: string;
      message: string;
      confirmLabel: string;
      tone?: 'danger' | 'primary';
      onConfirm: () => void;
    };

export type ContextTarget =
  | { kind: 'track'; id: string; playlistId?: string }
  | { kind: 'playlist'; id: string }
  | { kind: 'collection'; ids: string[]; title: string; playlistId?: string };
