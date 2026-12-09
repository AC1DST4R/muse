import { pitchWorkletSource } from './pitch-worklet';
import { clamp } from './utils';

/**
 * Playback engine.
 *
 * Speed  -> HTMLAudioElement.playbackRate with pitch preservation on (tempo).
 * Pitch  -> Web Audio worklet granular shifter, independent of speed.
 */
export class AudioEngine {
  readonly audio: HTMLAudioElement;
  private ctx: AudioContext | null = null;
  private pitchNode: AudioWorkletNode | null = null;
  private dry: GainNode | null = null;
  private wet: GainNode | null = null;
  private objectUrl: string | null = null;
  private pitchSemitones = 0;
  private initPromise: Promise<void> | null = null;
  /** True while a new source is being loaded, so the old element's pause is ignored. */
  private switchingSource = false;
  /** What the listener asked for: play, even if the audio data is not ready yet. */
  private wantedPlayback = false;

  onTime: (time: number) => void = () => {};
  onDuration: (duration: number) => void = () => {};
  onEnded: () => void = () => {};
  onPlayState: (playing: boolean) => void = () => {};
  onError: (message: string) => void = () => {};

  constructor() {
    this.audio = new Audio();
    this.audio.preload = 'auto';
    this.audio.setAttribute('playsinline', '');
    // Some browsers (iOS Safari, hardware media keys) only route a media
    // element to the OS when it is part of the document.
    this.audio.style.display = 'none';
    if (typeof document !== 'undefined' && document.body) {
      document.body.appendChild(this.audio);
    }
    this.audio.addEventListener('timeupdate', () => this.onTime(this.audio.currentTime));
    this.audio.addEventListener('durationchange', () => this.onDuration(this.audio.duration));
    this.audio.addEventListener('loadedmetadata', () => this.onDuration(this.audio.duration));
    this.audio.addEventListener('ended', () => this.onEnded());
    this.audio.addEventListener('play', () => this.onPlayState(true));
    this.audio.addEventListener('pause', () => {
      // Browsers fire `pause` right before `ended`, and replacing the source
      // pauses the old element. Neither one is a user pause.
      if (this.switchingSource || this.audio.ended) return;
      this.wantedPlayback = false;
      this.onPlayState(false);
    });
    this.audio.addEventListener('error', () => {
      if (this.audio.src) this.onError('This file could not be played by your browser.');
    });
  }

  get pitchSupported(): boolean {
    return Boolean(this.pitchNode);
  }

  async init(): Promise<void> {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') await this.ctx.resume().catch(() => {});
      return;
    }
    if (this.initPromise) return this.initPromise;
    this.initPromise = (async () => {
      const Ctor: typeof AudioContext =
        window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return;
      const ctx = new Ctor();
      this.ctx = ctx;
      const source = ctx.createMediaElementSource(this.audio);
      const master = ctx.createGain();
      master.gain.value = 1;
      master.connect(ctx.destination);

      const dry = ctx.createGain();
      dry.gain.value = 1;
      source.connect(dry).connect(master);
      this.dry = dry;

      const wet = ctx.createGain();
      wet.gain.value = 0;
      wet.connect(master);
      this.wet = wet;

      try {
        const url = URL.createObjectURL(new Blob([pitchWorkletSource], { type: 'text/javascript' }));
        await ctx.audioWorklet.addModule(url);
        URL.revokeObjectURL(url);
        const node = new AudioWorkletNode(ctx, 'muse-pitch-shifter', {
          numberOfInputs: 1,
          numberOfOutputs: 1,
          outputChannelCount: [2],
          channelCount: 2,
          channelCountMode: 'explicit',
          channelInterpretation: 'speakers',
        });
        source.connect(node).connect(wet);
        node.port.postMessage({ type: 'ratio', value: Math.pow(2, this.pitchSemitones / 12) });
        this.pitchNode = node;
        if (Math.abs(this.pitchSemitones) > 0.01) this.applyMix(true);
      } catch (error) {
        console.warn('[muse] pitch shifter unavailable', error);
      }
      if (ctx.state === 'suspended') await ctx.resume().catch(() => {});
    })();
    return this.initPromise;
  }

  private applyMix(shifted: boolean): void {
    if (!this.ctx || !this.dry || !this.wet) return;
    const now = this.ctx.currentTime;
    this.wet.gain.setTargetAtTime(shifted ? 1 : 0, now, 0.025);
    this.dry.gain.setTargetAtTime(shifted ? 0 : 1, now, 0.025);
  }

  async setPitch(semitones: number): Promise<void> {
    this.pitchSemitones = semitones;
    await this.init();
    if (!this.pitchNode) return;
    this.pitchNode.port.postMessage({ type: 'ratio', value: Math.pow(2, semitones / 12) });
    this.applyMix(Math.abs(semitones) > 0.01);
  }

  setSpeed(rate: number): void {
    const value = clamp(rate, 0.25, 4);
    this.audio.playbackRate = value;
    const withPitch = this.audio as HTMLAudioElement & {
      mozPreservesPitch?: boolean;
      webkitPreservesPitch?: boolean;
    };
    // Tempo only: let the browser keep the pitch, the worklet handles pitch.
    this.audio.preservesPitch = true;
    withPitch.mozPreservesPitch = true;
    withPitch.webkitPreservesPitch = true;
  }

  load(blob: Blob): void {
    if (this.objectUrl) URL.revokeObjectURL(this.objectUrl);
    this.objectUrl = URL.createObjectURL(blob);
    this.switchingSource = true;
    this.audio.src = this.objectUrl;
    this.audio.load();
    window.setTimeout(() => {
      this.switchingSource = false;
    }, 400);
    // The listener already asked to play, so start as soon as data arrives.
    if (this.wantedPlayback) void this.play();
  }

  async play(): Promise<void> {
    this.wantedPlayback = true;
    // No source yet: the pending load() starts playback when the blob is ready.
    if (!this.audio.src) return;
    try {
      await this.init();
      await this.audio.play();
    } catch (error) {
      const name = (error as { name?: string })?.name;
      if (name !== 'AbortError') console.warn('[muse] play failed', error);
    }
  }

  pause(): void {
    this.wantedPlayback = false;
    this.audio.pause();
  }

  seek(seconds: number): void {
    if (!Number.isFinite(seconds)) return;
    try {
      this.audio.currentTime = clamp(seconds, 0, Math.max(0, (this.audio.duration || 0) - 0.05));
    } catch {
      /* ignore seek races */
    }
  }

  setVolume(value: number): void {
    this.audio.volume = clamp(value, 0, 1);
  }

  setMuted(muted: boolean): void {
    this.audio.muted = muted;
  }

  stop(): void {
    this.wantedPlayback = false;
    this.switchingSource = true;
    this.audio.pause();
    this.audio.removeAttribute('src');
    this.audio.load();
    window.setTimeout(() => {
      this.switchingSource = false;
    }, 0);
    if (this.objectUrl) {
      URL.revokeObjectURL(this.objectUrl);
      this.objectUrl = null;
    }
  }
}
