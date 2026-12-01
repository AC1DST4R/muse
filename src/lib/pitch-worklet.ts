/**
 * Granular (dual-grain, Hann-windowed) pitch shifter.
 *
 * Tempo is handled by the media element with pitch preservation enabled, so
 * this worklet only shifts pitch. Two overlapping grains resync to the live
 * input every grain/2 samples, which changes pitch without changing duration.
 */
export const pitchWorkletSource = `
class MusePitchShifter extends AudioWorkletProcessor {
  constructor() {
    super();
    this.grain = 4096;
    this.mask = 65535;
    this.bufLen = 65536;
    this.rings = [];
    this.w = 0;
    this.ratio = 1;
    this.target = 1;
    this.started = false;
    this.grains = [
      { age: 0, src: 0 },
      { age: this.grain >> 1, src: 0 },
    ];
    this.win = new Float32Array(this.grain);
    for (let i = 0; i < this.grain; i += 1) {
      this.win[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / this.grain);
    }
    this.port.onmessage = (event) => {
      const data = event.data || {};
      if (data.type === 'ratio') {
        this.target = Math.max(0.125, Math.min(8, Number(data.value) || 1));
      } else if (data.type === 'reset') {
        this.started = false;
      }
    };
  }

  ring(channel) {
    while (this.rings.length <= channel) this.rings.push(new Float32Array(this.bufLen));
    return this.rings[channel];
  }

  read(ring, position) {
    const i0 = Math.floor(position);
    const frac = position - i0;
    const a = i0 & this.mask;
    const b = (a + 1) & this.mask;
    return ring[a] * (1 - frac) + ring[b] * frac;
  }

  process(inputs, outputs) {
    const input = inputs[0];
    const output = outputs[0];
    if (!output || !output.length) return true;
    const frames = output[0].length;
    const outChannels = output.length;
    const inChannels = input && input.length ? input.length : 0;

    if (!inChannels || !input[0]) {
      for (let c = 0; c < outChannels; c += 1) output[c].fill(0);
      return true;
    }

    for (let c = 0; c < outChannels; c += 1) {
      const source = input[Math.min(c, inChannels - 1)];
      const ring = this.ring(c);
      let write = this.w;
      for (let i = 0; i < frames; i += 1) {
        ring[(write + i) & this.mask] = source[i] || 0;
      }
    }
    this.w += frames;

    if (!this.started) {
      this.started = true;
      this.ratio = this.target;
      for (const grain of this.grains) grain.src = this.w - this.grain * this.ratio;
    }

    const rings = [];
    for (let c = 0; c < outChannels; c += 1) rings.push(this.ring(c));

    const smoothing = 0.0004;
    const g0 = this.grains[0];
    const g1 = this.grains[1];
    for (let i = 0; i < frames; i += 1) {
      this.ratio += (this.target - this.ratio) * smoothing;
      const ratio = this.ratio;
      const src0 = g0.src;
      const src1 = g1.src;
      const gain0 = this.win[g0.age];
      const gain1 = this.win[g1.age];
      for (let c = 0; c < outChannels; c += 1) {
        output[c][i] = gain0 * this.read(rings[c], src0) + gain1 * this.read(rings[c], src1);
      }
      g0.src += ratio;
      g1.src += ratio;
      g0.age += 1;
      g1.age += 1;
      if (g0.age >= this.grain) {
        g0.age = 0;
        g0.src = this.w - this.grain * ratio;
      }
      if (g1.age >= this.grain) {
        g1.age = 0;
        g1.src = this.w - this.grain * ratio;
      }
    }
    return true;
  }
}
registerProcessor('muse-pitch-shifter', MusePitchShifter);
`;
