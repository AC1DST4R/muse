import { useEffect, useRef, useState } from 'react';
import {
  Gauge,
  Heart,
  Infinity as InfinityIcon,
  ListMusic,
  Pause,
  Play,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  Volume1,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { CSSProperties } from 'react';
import { useApp } from '../store';
import { Cover } from './ui';
import { cn, formatDuration } from '../lib/utils';

const SPEED_PRESETS = [0.75, 1, 1.25, 1.5, 2];

function signed(value: number): string {
  const rounded = Math.round(value * 10) / 10;
  if (Math.abs(rounded) < 0.05) return '0';
  return `${rounded > 0 ? '+' : ''}${rounded}`;
}

export function PlayerBar() {
  const { player, trackMap, toggleFavorite, setRightPanel, rightPanel } = useApp();
  const track = player.currentId ? trackMap.get(player.currentId) : undefined;
  const [playbackOpen, setPlaybackOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const pct = player.duration ? Math.min(100, (player.time / player.duration) * 100) : 0;
  const volumePct = player.muted ? 0 : player.volume * 100;

  useEffect(() => {
    if (!playbackOpen) return;
    const onDown = (event: MouseEvent) => {
      if (!wrapRef.current?.contains(event.target as Node)) setPlaybackOpen(false);
    };
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && setPlaybackOpen(false);
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [playbackOpen]);

  const VolumeIcon = player.muted || player.volume === 0 ? VolumeX : player.volume < 0.5 ? Volume1 : Volume2;

  return (
    <footer className="player">
      <div className="player__left">
        {track ? (
          <>
            <Cover coverId={track.coverId} seed={track.title} className="player__cover" />
            <div className="player__meta">
              <span className="player__title" title={track.title}>{track.title}</span>
              <span className="player__artist">{track.artist}</span>
            </div>
            <button
              type="button"
              className={cn('icon-btn icon-btn--ghost', track.favorite && 'is-liked')}
              onClick={() => void toggleFavorite(track.id)}
              aria-label="Like"
            >
              <Heart size={16} fill={track.favorite ? 'currentColor' : 'none'} />
            </button>
          </>
        ) : (
          <div className="player__meta player__meta--idle">
            <span className="player__title">Nothing playing</span>
            <span className="player__artist">Import a track to begin</span>
          </div>
        )}
      </div>

      <div className="player__center">
        <div className="transport">
          <button
            type="button"
            className={cn('icon-btn', player.shuffle && 'is-active')}
            title="True-random shuffle"
            onClick={player.toggleShuffle}
          >
            <Shuffle size={16} />
          </button>
          <button type="button" className="icon-btn" title="Previous" onClick={player.previous}>
            <SkipBack size={18} fill="currentColor" />
          </button>
          <button type="button" className="play-btn" onClick={player.toggle} title={player.playing ? 'Pause' : 'Play'}>
            {player.playing ? <Pause size={19} fill="currentColor" /> : <Play size={19} fill="currentColor" />}
          </button>
          <button type="button" className="icon-btn" title="Next" onClick={() => player.next(true)}>
            <SkipForward size={18} fill="currentColor" />
          </button>
          <button
            type="button"
            className={cn('icon-btn', player.repeat !== 'off' && 'is-active')}
            title={`Repeat: ${player.repeat}`}
            onClick={player.cycleRepeat}
          >
            {player.repeat === 'one' ? <Repeat1 size={16} /> : <Repeat size={16} />}
          </button>
          <button
            type="button"
            className={cn('icon-btn', player.autoplay && 'is-active')}
            title={
              player.autoplay
                ? 'Autoplay on — Muse keeps playing when a track ends'
                : 'Autoplay off — playback stops at the end of the queue'
            }
            aria-label="Autoplay"
            aria-pressed={player.autoplay}
            onClick={() => player.setAutoplay(!player.autoplay)}
          >
            <InfinityIcon size={16} />
          </button>
        </div>

        <div className="progress">
          <span className="progress__time">{formatDuration(player.time)}</span>
          <input
            className="seek"
            type="range"
            min={0}
            max={player.duration || 0}
            step={0.1}
            value={Math.min(player.time, player.duration || 0)}
            onChange={(event) => player.seek(Number(event.target.value))}
            style={{ '--pct': `${pct}%` } as CSSProperties}
            aria-label="Seek"
          />
          <span className="progress__time">{formatDuration(player.duration)}</span>
        </div>
      </div>

      <div className="player__right">
        {player.autoPitch || player.speed !== 1 || Math.abs(player.effectivePitch) > 0.05 ? (
          <span className="player__badge" title="Playback speed and pitch">
            {player.speed.toFixed(2)}× · {signed(player.effectivePitch)} st
          </span>
        ) : null}

        <div className="popover-wrap" ref={wrapRef}>
          <button
            type="button"
            className={cn('icon-btn icon-btn--round', playbackOpen && 'is-active')}
            title="Speed & pitch"
            onClick={() => setPlaybackOpen((open) => !open)}
          >
            <Gauge size={17} />
          </button>
          {playbackOpen ? (
            <div className="popover popover--playback">
              <div className="popover__head">
                <span>Speed &amp; pitch</span>
                <button
                  type="button"
                  className="link-btn"
                  onClick={() => {
                    player.setSpeed(1);
                    player.setPitch(0);
                    player.setAutoPitch(false);
                  }}
                >
                  Reset
                </button>
              </div>

              <div className="control">
                <div className="control__label">
                  <span>Speed</span>
                  <b>{player.speed.toFixed(2)}×</b>
                </div>
                <input
                  className="slider"
                  type="range"
                  min={0.5}
                  max={2}
                  step={0.05}
                  value={player.speed}
                  onChange={(event) => player.setSpeed(Number(event.target.value))}
                />
                <div className="presets">
                  {SPEED_PRESETS.map((value) => (
                    <button
                      key={value}
                      type="button"
                      className={cn('chip chip--tiny', Math.abs(player.speed - value) < 0.001 && 'is-active')}
                      onClick={() => player.setSpeed(value)}
                    >
                      {value}×
                    </button>
                  ))}
                </div>
              </div>

              <div className="control">
                <div className="control__label">
                  <span>Pitch</span>
                  <b>{signed(player.effectivePitch)} semitones</b>
                </div>
                <input
                  className="slider"
                  type="range"
                  min={-12}
                  max={12}
                  step={0.5}
                  value={player.pitch}
                  disabled={player.autoPitch}
                  onChange={(event) => player.setPitch(Number(event.target.value))}
                />
                <div className="presets">
                  {[-6, -3, 0, 3, 6].map((value) => (
                    <button
                      key={value}
                      type="button"
                      className={cn('chip chip--tiny', Math.abs(player.pitch - value) < 0.001 && !player.autoPitch && 'is-active')}
                      onClick={() => player.setPitch(value)}
                      disabled={player.autoPitch}
                    >
                      {signed(value)}
                    </button>
                  ))}
                </div>
              </div>

              <label className="switch-row">
                <input
                  type="checkbox"
                  checked={player.autoPitch}
                  onChange={(event) => player.setAutoPitch(event.target.checked)}
                />
                <span className="switch" aria-hidden />
                <span className="switch-row__text">
                  <strong>Auto pitch</strong>
                  <small>Pitch follows speed — like a turntable. {player.autoPitch ? `At ${player.speed.toFixed(2)}× that is ${signed(player.effectivePitch)} st.` : ''}</small>
                </span>
              </label>
            </div>
          ) : null}
        </div>

        <button
          type="button"
          className={cn('icon-btn icon-btn--round', rightPanel && 'is-active')}
          title="Queue"
          onClick={() => setRightPanel(!rightPanel)}
        >
          <ListMusic size={17} />
        </button>

        <div className="volume">
          <button type="button" className="icon-btn icon-btn--ghost" onClick={player.toggleMute} title="Mute">
            <VolumeIcon size={17} />
          </button>
          <input
            className="seek seek--volume"
            type="range"
            min={0}
            max={1}
            step={0.01}
            value={player.muted ? 0 : player.volume}
            onChange={(event) => player.setVolume(Number(event.target.value))}
            style={{ '--pct': `${volumePct}%` } as CSSProperties}
            aria-label="Volume"
          />
        </div>
      </div>
    </footer>
  );
}
