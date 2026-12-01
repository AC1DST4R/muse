/**
 * Audio tag engine.
 *
 * Reads: ID3v2 (MP3/AIFF/WAV), FLAC Vorbis comments + pictures, Ogg Vorbis/Opus
 * comments, MP4/M4A iTunes atoms, RIFF INFO chunks, ID3v1 fallback.
 * Writes: ID3v2.3 with UTF-16 text frames, comment, lyrics and APIC artwork,
 * rewriting an MP3 in place (old ID3v2 and ID3v1 tags are stripped first).
 */

export interface Artwork {
  mime: string;
  data: Uint8Array;
}

export interface TagData {
  title?: string;
  artist?: string;
  album?: string;
  albumArtist?: string;
  genre?: string;
  year?: string;
  track?: string;
  disc?: string;
  comment?: string;
  lyrics?: string;
  picture?: Artwork | null;
}

export type AudioContainer = 'mp3' | 'flac' | 'ogg' | 'm4a' | 'wav' | 'aiff' | 'other';

export interface ParsedAudio extends TagData {
  container: AudioContainer;
  duration?: number;
  sampleRate?: number;
  bitrate?: number;
}

const latin1 = new TextDecoder('latin1');
const utf8 = new TextDecoder('utf-8');
const utf16le = new TextDecoder('utf-16le');
const utf16be = new TextDecoder('utf-16be');
const utf8Encoder = new TextEncoder();

const ID3V1_GENRES = [
  'Blues', 'Classic Rock', 'Country', 'Dance', 'Disco', 'Funk', 'Grunge', 'Hip-Hop', 'Jazz', 'Metal',
  'New Age', 'Oldies', 'Other', 'Pop', 'R&B', 'Rap', 'Reggae', 'Rock', 'Techno', 'Industrial',
  'Alternative', 'Ska', 'Death Metal', 'Pranks', 'Soundtrack', 'Euro-Techno', 'Ambient', 'Trip-Hop',
  'Vocal', 'Jazz+Funk', 'Fusion', 'Trance', 'Classical', 'Instrumental', 'Acid', 'House', 'Game',
  'Sound Clip', 'Gospel', 'Noise', 'AlternRock', 'Bass', 'Soul', 'Punk', 'Space', 'Meditative',
  'Instrumental Pop', 'Instrumental Rock', 'Ethnic', 'Gothic', 'Darkwave', 'Techno-Industrial',
  'Electronic', 'Pop-Folk', 'Eurodance', 'Dream', 'Southern Rock', 'Comedy', 'Cult', 'Gangsta',
  'Top 40', 'Christian Rap', 'Pop/Funk', 'Jungle', 'Native American', 'Cabaret', 'New Wave',
  'Psychadelic', 'Rave', 'Showtunes', 'Trailer', 'Lo-Fi', 'Tribal', 'Acid Punk', 'Acid Jazz',
  'Polka', 'Retro', 'Musical', 'Rock & Roll', 'Hard Rock',
];

/* ------------------------------ byte helpers ----------------------------- */

function ascii(bytes: Uint8Array, start: number, end: number): string {
  return latin1.decode(bytes.subarray(start, end));
}

function u16be(b: Uint8Array, o: number): number {
  return (b[o] << 8) | b[o + 1];
}

function u24be(b: Uint8Array, o: number): number {
  return (b[o] << 16) | (b[o + 1] << 8) | b[o + 2];
}

function u32be(b: Uint8Array, o: number): number {
  return ((b[o] << 24) >>> 0) + (b[o + 1] << 16) + (b[o + 2] << 8) + b[o + 3];
}

function u32le(b: Uint8Array, o: number): number {
  return (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | ((b[o + 3] << 24) >>> 0)) >>> 0;
}

function syncsafe(b: Uint8Array, o: number): number {
  return ((b[o] & 0x7f) << 21) | ((b[o + 1] & 0x7f) << 14) | ((b[o + 2] & 0x7f) << 7) | (b[o + 3] & 0x7f);
}

function syncsafeBytes(value: number): Uint8Array {
  return new Uint8Array([
    (value >> 21) & 0x7f,
    (value >> 14) & 0x7f,
    (value >> 7) & 0x7f,
    value & 0x7f,
  ]);
}

function clean(value: string): string {
  return value.replace(/\u0000+/g, ' ').replace(/\s+/g, ' ').trim();
}

function cutAtNul(value: string): string {
  const idx = value.indexOf('\u0000');
  return idx >= 0 ? value.slice(0, idx) : value;
}

function concatBytes(parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((sum, part) => sum + part.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

function indexOfSeq(haystack: Uint8Array, needle: Uint8Array): number {
  if (!needle.length) return -1;
  outer: for (let i = 0; i <= haystack.length - needle.length; i += 1) {
    for (let j = 0; j < needle.length; j += 1) {
      if (haystack[i + j] !== needle[j]) continue outer;
    }
    return i;
  }
  return -1;
}

function deUnsynchronise(bytes: Uint8Array): Uint8Array {
  const out = new Uint8Array(bytes.length);
  let w = 0;
  for (let i = 0; i < bytes.length; i += 1) {
    out[w++] = bytes[i];
    if (bytes[i] === 0xff && bytes[i + 1] === 0x00) i += 1;
  }
  return out.subarray(0, w);
}

function base64ToBytes(value: string): Uint8Array {
  try {
    const binary = atob(value.replace(/\s+/g, ''));
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    return bytes;
  } catch {
    return new Uint8Array(0);
  }
}

function sniffImageMime(data: Uint8Array): string {
  if (data[0] === 0x89 && data[1] === 0x50) return 'image/png';
  if (data[0] === 0x47 && data[1] === 0x49) return 'image/gif';
  if (data[0] === 0x52 && data[1] === 0x49) return 'image/webp';
  return 'image/jpeg';
}

/* -------------------------------- ID3 read ------------------------------- */

function decodeId3Text(body: Uint8Array, encoding: number): string {
  if (!body.length) return '';
  switch (encoding) {
    case 0:
      return clean(cutAtNul(latin1.decode(body)));
    case 3:
      return clean(cutAtNul(utf8.decode(body)));
    case 1: {
      if (body[0] === 0xff && body[1] === 0xfe) return clean(cutAtNul(utf16le.decode(body.subarray(2))));
      if (body[0] === 0xfe && body[1] === 0xff) return clean(cutAtNul(utf16be.decode(body.subarray(2))));
      return clean(cutAtNul(utf16le.decode(body)));
    }
    case 2:
      return clean(cutAtNul(utf16be.decode(body)));
    default:
      return clean(cutAtNul(latin1.decode(body)));
  }
}

function textLengthAt(body: Uint8Array, start: number, encoding: number): number {
  if (encoding === 1 || encoding === 2) {
    for (let i = start; i + 1 < body.length; i += 2) {
      if (body[i] === 0 && body[i + 1] === 0) return i;
    }
    return body.length;
  }
  for (let i = start; i < body.length; i += 1) {
    if (body[i] === 0) return i;
  }
  return body.length;
}

export function hasId3v2(b: Uint8Array): boolean {
  return b.length > 10 && b[0] === 0x49 && b[1] === 0x44 && b[2] === 0x33;
}

function parseId3v2(b: Uint8Array): TagData | null {
  if (!hasId3v2(b)) return null;
  const major = b[3];
  const flags = b[5];
  const tagSize = syncsafe(b, 6);
  const tagEnd = Math.min(b.length, 10 + tagSize);

  let body: Uint8Array = b.subarray(0, tagEnd);
  let start = 10;

  if (flags & 0x80 && major < 4) {
    body = deUnsynchronise(body);
  }

  if (flags & 0x40) {
    if (major === 4) {
      const extSize = syncsafe(body, start);
      start += Math.max(extSize, 6);
    } else {
      const extSize = u32be(body, start);
      start += extSize + 4;
    }
  }

  const frames: Record<string, Uint8Array> = {};
  const headerSize = major === 2 ? 6 : 10;
  let offset = start;

  while (offset + headerSize <= body.length) {
    const id = major === 2 ? ascii(body, offset, offset + 3) : ascii(body, offset, offset + 4);
    if (!/^[A-Z0-9]+$/.test(id)) break;
    let frameSize: number;
    let dataStart: number;
    let frameFlags = 0;
    if (major === 2) {
      frameSize = u24be(body, offset + 3);
      dataStart = offset + 6;
    } else {
      frameSize = major === 4 ? syncsafe(body, offset + 4) : u32be(body, offset + 4);
      frameFlags = (body[offset + 8] << 8) | body[offset + 9];
      dataStart = offset + 10;
    }
    if (frameSize <= 0 || dataStart + frameSize > body.length) break;
    const encrypted = major === 2 ? false : major === 3 ? (frameFlags & 0x0040) !== 0 : (frameFlags & 0x0004) !== 0;
    const compressed = major === 2 ? false : major === 3 ? (frameFlags & 0x0080) !== 0 : (frameFlags & 0x0008) !== 0;
    if (!encrypted && !compressed) {
      let data = body.subarray(dataStart, dataStart + frameSize);
      if (major === 4 && frameFlags & 0x0002) data = deUnsynchronise(data);
      frames[id] = data;
    }
    offset = dataStart + frameSize;
  }

  const get = (...ids: string[]): Uint8Array | undefined => {
    for (const id of ids) if (frames[id]) return frames[id];
    return undefined;
  };
  const text = (...ids: string[]): string | undefined => {
    const frame = get(...ids);
    if (!frame || !frame.length) return undefined;
    const value = decodeId3Text(frame.subarray(1), frame[0]);
    return value || undefined;
  };

  const tags: TagData = {
    title: text('TIT2', 'TT2'),
    artist: text('TPE1', 'TP1'),
    album: text('TALB', 'TAL'),
    albumArtist: text('TPE2', 'TP2'),
    genre: text('TCON', 'TCO')?.replace(/^\((\d+)\)/, (_, n) => ID3V1_GENRES[Number(n)] ?? `#${n}`),
    year: text('TDRC', 'TYER', 'TYE'),
    track: text('TRCK', 'TRK'),
    disc: text('TPOS', 'TPA'),
    lyrics: text('USLT', 'ULT') || undefined,
  };

  const comment = get('COMM', 'COM');
  if (comment && comment.length > 4) {
    const encoding = comment[0];
    const end = textLengthAt(comment, 4, encoding);
    const value = decodeId3Text(comment.subarray(end + (encoding === 1 || encoding === 2 ? 2 : 1)), encoding);
    if (value) tags.comment = value;
  }

  const picture = get('APIC', 'PIC');
  if (picture && picture.length > 4) {
    const encoding = picture[0];
    if (picture.length > 6 && ascii(picture, 1, 4) === 'PNG' && false) {
      // v2.2 PIC handled below
    }
    let cursor = 1;
    let mime = 'image/jpeg';
    if (major === 2) {
      mime = `image/${ascii(picture, 1, 4).toLowerCase().replace('jpg', 'jpeg')}`;
      cursor = 4;
    } else {
      const mimeEnd = textLengthAt(picture, cursor, 0);
      mime = ascii(picture, cursor, mimeEnd) || 'image/jpeg';
      cursor = mimeEnd + 1;
    }
    if (cursor >= picture.length) return tags;
    cursor += 1; // picture type
    const descEnd = textLengthAt(picture, cursor, encoding);
    cursor = descEnd + (encoding === 1 || encoding === 2 ? 2 : 1);
    if (cursor < picture.length) {
      tags.picture = { mime, data: picture.subarray(cursor) };
    }
  }

  return tags;
}

function parseId3v1(b: Uint8Array): TagData | null {
  if (b.length < 128) return null;
  const start = b.length - 128;
  if (ascii(b, start, start + 3) !== 'TAG') return null;
  const field = (from: number, len: number) => clean(latin1.decode(b.subarray(start + from, start + from + len)));
  const genreIndex = b[start + 127];
  return {
    title: field(3, 30) || undefined,
    artist: field(33, 30) || undefined,
    album: field(63, 30) || undefined,
    year: field(93, 4) || undefined,
    comment: field(97, 28) || undefined,
    track: b[start + 125] === 0 && b[start + 126] ? String(b[start + 126]) : undefined,
    genre: ID3V1_GENRES[genreIndex] || undefined,
  };
}

/* --------------------------- Vorbis comments ---------------------------- */

function parseFlacPicture(data: Uint8Array): Artwork | null {
  if (data.length < 32) return null;
  try {
    let offset = 0;
    offset += 4; // picture type
    const mimeLen = u32be(data, offset);
    offset += 4;
    const mime = ascii(data, offset, offset + mimeLen) || 'image/jpeg';
    offset += mimeLen;
    const descLen = u32be(data, offset);
    offset += 4 + descLen;
    offset += 16; // width, height, depth, colors
    const dataLen = u32be(data, offset);
    offset += 4;
    const pictureData = data.subarray(offset, offset + dataLen);
    if (!pictureData.length) return null;
    return { mime: mime || sniffImageMime(pictureData), data: pictureData };
  } catch {
    return null;
  }
}

function parseVorbisComments(b: Uint8Array, start: number): TagData | null {
  try {
    let offset = start;
    const vendorLen = u32le(b, offset);
    offset += 4 + vendorLen;
    const count = u32le(b, offset);
    offset += 4;
    const tags: TagData = {};
    for (let i = 0; i < count && offset + 4 <= b.length; i += 1) {
      const len = u32le(b, offset);
      offset += 4;
      if (offset + len > b.length) break;
      const entry = utf8.decode(b.subarray(offset, offset + len));
      offset += len;
      const eq = entry.indexOf('=');
      if (eq < 0) continue;
      const key = entry.slice(0, eq).toUpperCase();
      const value = clean(entry.slice(eq + 1));
      if (!value) continue;
      switch (key) {
        case 'TITLE':
          tags.title ??= value;
          break;
        case 'ARTIST':
          tags.artist ??= value;
          break;
        case 'ALBUM':
          tags.album ??= value;
          break;
        case 'ALBUMARTIST':
        case 'ALBUM ARTIST':
          tags.albumArtist ??= value;
          break;
        case 'GENRE':
          tags.genre ??= value;
          break;
        case 'DATE':
        case 'YEAR':
          tags.year ??= value;
          break;
        case 'TRACKNUMBER':
          tags.track ??= value;
          break;
        case 'DISCNUMBER':
          tags.disc ??= value;
          break;
        case 'COMMENT':
        case 'DESCRIPTION':
          tags.comment ??= value;
          break;
        case 'LYRICS':
        case 'UNSYNCEDLYRICS':
          tags.lyrics ??= value;
          break;
        case 'METADATA_BLOCK_PICTURE':
          tags.picture ??= parseFlacPicture(base64ToBytes(value));
          break;
        case 'COVERART':
          if (!tags.picture) {
            const bytes = base64ToBytes(value);
            tags.picture = bytes.length ? { mime: sniffImageMime(bytes), data: bytes } : null;
          }
          break;
        case 'COVERARTMIME':
          if (tags.picture && !tags.picture.mime) tags.picture.mime = value;
          break;
        default:
          break;
      }
    }
    return tags;
  } catch {
    return null;
  }
}

/* --------------------------------- FLAC -------------------------------- */

function parseFlac(b: Uint8Array): TagData | null {
  const tags: TagData = {};
  let offset = 4;
  let sampleRate = 0;
  let totalSamples = 0;
  while (offset + 4 <= b.length) {
    const header = b[offset];
    const isLast = (header & 0x80) !== 0;
    const type = header & 0x7f;
    const size = u24be(b, offset + 1);
    const start = offset + 4;
    if (start + size > b.length) break;
    if (type === 0 && size >= 34) {
      sampleRate = (b[start + 10] << 12) | (b[start + 11] << 4) | (b[start + 12] >> 4);
      totalSamples = (b[start + 13] & 0x0f) * 4294967296 + u32be(b, start + 14);
    } else if (type === 4) {
      Object.assign(tags, parseVorbisComments(b, start) ?? {});
    } else if (type === 6) {
      const artwork = parseFlacPicture(b.subarray(start, start + size));
      if (artwork) tags.picture = artwork;
    }
    offset = start + size;
    if (isLast) break;
  }
  if (sampleRate && totalSamples) {
    Object.defineProperty(tags, 'duration', { value: totalSamples / sampleRate, enumerable: false });
  }
  return tags;
}

function parseFlacDuration(b: Uint8Array): number | undefined {
  if (ascii(b, 0, 4) !== 'fLaC') return undefined;
  const size = u24be(b, 5);
  const start = 8;
  if (start + size > b.length) return undefined;
  const sampleRate = (b[start + 10] << 12) | (b[start + 11] << 4) | (b[start + 12] >> 4);
  const totalSamples = (b[start + 13] & 0x0f) * 4294967296 + u32be(b, start + 14);
  return sampleRate && totalSamples ? totalSamples / sampleRate : undefined;
}

/* --------------------------------- Ogg --------------------------------- */

function parseOgg(b: Uint8Array): TagData | null {
  const packets: Uint8Array[] = [];
  let offset = 0;
  let total = 0;
  while (offset + 27 <= b.length && total < 262144 && packets.length < 8) {
    if (ascii(b, offset, offset + 4) !== 'OggS') break;
    const segments = b[offset + 26];
    if (offset + 27 + segments > b.length) break;
    let size = 0;
    for (let i = 0; i < segments; i += 1) size += b[offset + 27 + i];
    const start = offset + 27 + segments;
    const payload = b.subarray(start, Math.min(b.length, start + size));
    packets.push(payload);
    total += payload.length;
    offset = start + size;
  }
  const all = concatBytes(packets);
  const vorbis = indexOfSeq(all, new Uint8Array([0x03, 0x76, 0x6f, 0x72, 0x62, 0x69, 0x73]));
  if (vorbis >= 0) return parseVorbisComments(all, vorbis + 7);
  const opus = indexOfSeq(all, utf8Encoder.encode('OpusTags'));
  if (opus >= 0) return parseVorbisComments(all, opus + 8);
  const speex = indexOfSeq(all, utf8Encoder.encode('Speex   '));
  if (speex >= 0) {
    let offset = speex + 8;
    const vendorLen = u32le(all, offset);
    offset += 4 + vendorLen;
    return parseVorbisComments(all, offset - 0);
  }
  return null;
}

/* --------------------------------- MP4 --------------------------------- */

function findBox(b: Uint8Array, start: number, end: number, type: string): { start: number; end: number } | null {
  let offset = start;
  while (offset + 8 <= end) {
    const size = u32be(b, offset);
    const boxType = ascii(b, offset + 4, offset + 8);
    if (size < 8) return null;
    const boxEnd = Math.min(offset + size, end);
    if (boxType === type) return { start: offset + 8, end: boxEnd };
    offset = boxEnd;
  }
  return null;
}

function parseMp4Text(b: Uint8Array, data: { start: number; end: number }): string | undefined {
  if (data.end - data.start < 8) return undefined;
  const flag = u32be(b, data.start) & 0xffffff;
  const value = b.subarray(data.start + 8, data.end);
  if (flag === 21 || flag === 22) {
    let n = 0;
    for (const byte of value) n = n * 256 + byte;
    return String(n);
  }
  if (flag === 2) {
    const decoded = utf16be.decode(value);
    const out = clean(decoded);
    return out || undefined;
  }
  return clean(utf8.decode(value)) || undefined;
}

function parseMp4(b: Uint8Array): TagData | null {
  const moov = findBox(b, 0, b.length, 'moov');
  if (!moov) return null;
  const udta = findBox(b, moov.start, moov.end, 'udta');
  if (!udta) return null;
  const meta = findBox(b, udta.start, udta.end, 'meta');
  if (!meta) return null;
  const ilst = findBox(b, meta.start + 4, meta.end, 'ilst');
  if (!ilst) return null;

  const tags: TagData = {};
  let offset = ilst.start;
  while (offset + 8 <= ilst.end) {
    const size = u32be(b, offset);
    if (size < 8) break;
    const itemEnd = Math.min(offset + size, ilst.end);
    const name = ascii(b, offset + 4, offset + 8);
    const data = findBox(b, offset + 8, itemEnd, 'data');
    if (data) {
      const flag = u32be(b, data.start) & 0xffffff;
      const value = b.subarray(data.start + 8, data.end);
      switch (name) {
        case '\u00a9nam':
          tags.title ??= parseMp4Text(b, data);
          break;
        case '\u00a9ART':
          tags.artist ??= parseMp4Text(b, data);
          break;
        case '\u00a9alb':
          tags.album ??= parseMp4Text(b, data);
          break;
        case 'aART':
          tags.albumArtist ??= parseMp4Text(b, data);
          break;
        case '\u00a9gen':
          tags.genre ??= parseMp4Text(b, data);
          break;
        case 'gnre': {
          const index = value.length >= 2 ? u16be(value, 0) : 0;
          tags.genre ??= ID3V1_GENRES[index - 1];
          break;
        }
        case '\u00a9day':
          tags.year ??= parseMp4Text(b, data);
          break;
        case '\u00a9cmt':
        case 'desc':
          tags.comment ??= parseMp4Text(b, data);
          break;
        case '\u00a9lyr':
          tags.lyrics ??= parseMp4Text(b, data);
          break;
        case 'trkn':
          if (value.length >= 4) {
            const track = u16be(value, 2);
            if (track) tags.track = String(track);
          }
          break;
        case 'disk':
          if (value.length >= 4) {
            const disc = u16be(value, 2);
            if (disc) tags.disc = String(disc);
          }
          break;
        case 'covr':
          if (value.length) {
            tags.picture = {
              mime: flag === 14 ? 'image/png' : flag === 13 ? 'image/jpeg' : sniffImageMime(value),
              data: value,
            };
          }
          break;
        default:
          break;
      }
    }
    offset = itemEnd;
  }
  return tags;
}

/* --------------------------------- WAV --------------------------------- */

function parseWav(b: Uint8Array): TagData | null {
  const tags: TagData = {};
  let offset = 12;
  while (offset + 8 <= b.length) {
    const id = ascii(b, offset, offset + 4);
    const size = u32le(b, offset + 4);
    const start = offset + 8;
    const end = Math.min(b.length, start + size);
    if (id === 'LIST' && ascii(b, start, start + 4) === 'INFO') {
      let cursor = start + 4;
      while (cursor + 8 <= end) {
        const key = ascii(b, cursor, cursor + 4);
        const len = u32le(b, cursor + 4);
        const value = clean(latin1.decode(b.subarray(cursor + 8, cursor + 8 + len)));
        cursor += 8 + len + (len % 2);
        if (!value) continue;
        if (key === 'INAM') tags.title = value;
        else if (key === 'IART') tags.artist = value;
        else if (key === 'IPRD') tags.album = value;
        else if (key === 'IGNR') tags.genre = value;
        else if (key === 'ICRD') tags.year = value;
        else if (key === 'ICMT') tags.comment = value;
        else if (key === 'ITRK' || key === 'IPRT') tags.track = value;
      }
    } else if (id === 'id3 ' || id === 'ID3 ') {
      const id3 = parseId3v2(b.subarray(start, end));
      if (id3) Object.assign(tags, id3);
    }
    offset = end + (size % 2);
  }
  return tags;
}

/* --------------------------------- AIFF -------------------------------- */

function parseAiff(b: Uint8Array): TagData | null {
  let offset = 12;
  while (offset + 8 <= b.length) {
    const id = ascii(b, offset, offset + 4);
    const size = u32be(b, offset + 4);
    const start = offset + 8;
    const end = Math.min(b.length, start + size);
    if (id === 'ID3 ' || id === 'id3 ') {
      return parseId3v2(b.subarray(start, end));
    }
    offset = end + (size % 2);
  }
  return null;
}

/* ------------------------------- detection ----------------------------- */

export function detectContainer(b: Uint8Array, fileName = ''): AudioContainer {
  const head = ascii(b, 0, 4);
  if (head === 'fLaC') return 'flac';
  if (head === 'OggS') return 'ogg';
  if (head === 'RIFF' && ascii(b, 8, 12) === 'WAVE') return 'wav';
  if (head === 'FORM' && (ascii(b, 8, 12) === 'AIFF' || ascii(b, 8, 12) === 'AIFC')) return 'aiff';
  if (ascii(b, 4, 8) === 'ftyp') return 'm4a';
  if (hasId3v2(b)) return 'mp3';
  if (b.length > 2 && b[0] === 0xff && (b[1] & 0xe0) === 0xe0) return 'mp3';
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.flac')) return 'flac';
  if (lower.endsWith('.ogg') || lower.endsWith('.oga') || lower.endsWith('.opus')) return 'ogg';
  if (lower.endsWith('.m4a') || lower.endsWith('.m4b') || lower.endsWith('.mp4')) return 'm4a';
  if (lower.endsWith('.wav')) return 'wav';
  if (lower.endsWith('.aiff') || lower.endsWith('.aif')) return 'aiff';
  if (lower.endsWith('.mp3')) return 'mp3';
  return 'other';
}

export function readTags(buffer: ArrayBuffer, fileName = ''): ParsedAudio {
  const b = new Uint8Array(buffer);
  const container = detectContainer(b, fileName);
  let tags: TagData | null = null;

  switch (container) {
    case 'flac':
      tags = parseFlac(b);
      break;
    case 'ogg':
      tags = parseOgg(b);
      break;
    case 'm4a':
      tags = parseMp4(b);
      break;
    case 'wav':
      tags = parseWav(b);
      break;
    case 'aiff':
      tags = parseAiff(b);
      break;
    default:
      tags = parseId3v2(b) ?? parseId3v1(b);
      break;
  }

  const duration = container === 'flac' ? parseFlacDuration(b) : undefined;
  return { container, ...(tags ?? {}), duration };
}

/* ------------------------------- ID3 write ----------------------------- */

function utf16Body(value: string): Uint8Array {
  const out = new Uint8Array(2 + value.length * 2 + 2);
  out[0] = 0xff;
  out[1] = 0xfe;
  const view = new DataView(out.buffer);
  for (let i = 0; i < value.length; i += 1) view.setUint16(2 + i * 2, value.charCodeAt(i), true);
  return out;
}

function textFrameBody(value: string): Uint8Array {
  return concatBytes([new Uint8Array([0x01]), utf16Body(value)]);
}

function commentFrameBody(value: string): Uint8Array {
  return concatBytes([
    new Uint8Array([0x01]),
    new Uint8Array([0x65, 0x6e, 0x67]), // "eng"
    utf16Body(''),
    utf16Body(value),
  ]);
}

function apicFrameBody(artwork: Artwork): Uint8Array {
  const mime = new Uint8Array(artwork.mime.length + 1);
  for (let i = 0; i < artwork.mime.length; i += 1) mime[i] = artwork.mime.charCodeAt(i) & 0x7f;
  return concatBytes([
    new Uint8Array([0x00]), // latin1
    mime,
    new Uint8Array([0x03]), // front cover
    new Uint8Array([0x00]), // empty description
    artwork.data,
  ]);
}

function buildFrame(id: string, body: Uint8Array): Uint8Array {
  const header = new Uint8Array(10);
  for (let i = 0; i < 4; i += 1) header[i] = id.charCodeAt(i);
  new DataView(header.buffer).setUint32(4, body.length, false);
  const out = new Uint8Array(10 + body.length);
  out.set(header, 0);
  out.set(body, 10);
  return out;
}

export const PADDING_BYTES = 1024;

/** Rebuilds the file with a fresh ID3v2.3 tag. Only meaningful for MP3 data. */
export function writeId3Tags(input: ArrayBuffer, tags: TagData): ArrayBuffer {
  const b = new Uint8Array(input);
  let audioStart = 0;
  if (hasId3v2(b)) audioStart = Math.min(b.length, 10 + syncsafe(b, 6));
  let audioEnd = b.length;
  if (audioEnd - 128 >= audioStart && ascii(b, audioEnd - 128, audioEnd - 125) === 'TAG') audioEnd -= 128;

  const frames: Uint8Array[] = [];
  const addText = (id: string, value?: string) => {
    if (value && value.trim()) frames.push(buildFrame(id, textFrameBody(value.trim())));
  };
  addText('TIT2', tags.title);
  addText('TPE1', tags.artist);
  addText('TALB', tags.album);
  addText('TPE2', tags.albumArtist);
  addText('TCON', tags.genre);
  addText('TDRC', tags.year);
  addText('TRCK', tags.track);
  addText('TPOS', tags.disc);
  if (tags.comment && tags.comment.trim()) frames.push(buildFrame('COMM', commentFrameBody(tags.comment.trim())));
  if (tags.lyrics && tags.lyrics.trim()) frames.push(buildFrame('USLT', commentFrameBody(tags.lyrics.trim())));
  if (tags.picture && tags.picture.data.length) frames.push(buildFrame('APIC', apicFrameBody(tags.picture)));

  const body = concatBytes(frames);
  const audio = b.subarray(audioStart, audioEnd);
  const padding = PADDING_BYTES;
  const tagBodySize = body.length + padding;
  const out = new Uint8Array(10 + tagBodySize + audio.length);
  out.set([0x49, 0x44, 0x33, 0x03, 0x00, 0x00], 0);
  out.set(syncsafeBytes(tagBodySize), 6);
  out.set(body, 10);
  out.set(audio, 10 + tagBodySize);
  return out.buffer;
}

/** True when the site can embed tags back into the file. */
export function canWriteTags(fileName: string, container?: AudioContainer): boolean {
  const resolved = container ?? detectContainer(new Uint8Array(0), fileName);
  return resolved === 'mp3' || /\.mp3$/i.test(fileName);
}

export function artworkToBlob(artwork: Artwork): Blob {
  const bytes = new Uint8Array(artwork.data.byteLength);
  bytes.set(artwork.data);
  return new Blob([bytes.buffer as ArrayBuffer], { type: artwork.mime || 'image/jpeg' });
}

export async function probeDuration(blob: Blob): Promise<number> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(blob);
    const audio = document.createElement('audio');
    let settled = false;
    const done = (value: number) => {
      if (settled) return;
      settled = true;
      audio.removeAttribute('src');
      URL.revokeObjectURL(url);
      resolve(Number.isFinite(value) && value > 0 ? value : 0);
    };
    audio.preload = 'metadata';
    audio.addEventListener('loadedmetadata', () => done(audio.duration), { once: true });
    audio.addEventListener('error', () => done(0), { once: true });
    audio.src = url;
    window.setTimeout(() => done(audio.duration || 0), 10_000);
  });
}
