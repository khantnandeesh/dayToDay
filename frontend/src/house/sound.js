/** Footsteps, doors and air. Every sound is made here from noise and tones, so there is nothing to download. */
const SURFACES = {
  //        body: pitch, loudness    grit: filter, sharpness, length, loudness
  wood: { body: [105, 0.5], grit: [950, 1.1, 0.055, 0.2] },
  rug: { body: [80, 0.32], grit: [380, 0.7, 0.07, 0.1] },
  stone: { body: [130, 0.26], grit: [2100, 0.9, 0.05, 0.22] },
  grass: { body: [70, 0.12], grit: [3300, 0.5, 0.13, 0.15] },
  metal: { body: [150, 0.34], grit: [1700, 3, 0.09, 0.18], ringing: [418, 1130] },
};
const AIR = {
  day: { tone: 520, level: 0.05, echo: 0 },
  night: { tone: 380, level: 0.04, echo: 0 },
  room: { tone: 210, level: 0.035, echo: 0.12 },
  vault: { tone: 120, level: 0.09, echo: 0.42 },
};
const about = (value, spread = 0.12) => value * (1 + (Math.random() * 2 - 1) * spread);

export class Sound {
  constructor(on) {
    this.on = on;
    this.air = 'day';
    this.next = 0;
  }

  /** Browsers only allow sound after a tap or a key, so this is called from those. */
  wake() {
    if (this.gone || !this.on) return;
    if (!this.context) this.build();
    if (this.context.state === 'suspended') this.context.resume().catch(() => {});
  }

  build() {
    const context = new AudioContext();
    this.context = context;
    this.out = context.createGain();
    this.out.gain.value = 0;
    this.out.gain.setTargetAtTime(0.8, context.currentTime, 0.4);
    this.out.connect(context.destination);

    const noise = context.createBuffer(1, context.sampleRate * 4, context.sampleRate);
    const samples = noise.getChannelData(0);
    for (let index = 0; index < samples.length; index += 1) samples[index] = Math.random() * 2 - 1;
    this.noise = noise;

    // How a room answers back
    const tail = context.createBuffer(2, context.sampleRate * 0.9, context.sampleRate);
    for (const side of [0, 1]) {
      const data = tail.getChannelData(side);
      for (let index = 0; index < data.length; index += 1) data[index] = (Math.random() * 2 - 1) * (1 - index / data.length) ** 4;
    }
    const room = context.createConvolver();
    room.buffer = tail;
    this.echo = context.createGain();
    this.echo.connect(room).connect(this.out);

    const wind = context.createBufferSource();
    wind.buffer = noise;
    wind.loop = true;
    this.windTone = context.createBiquadFilter();
    this.windTone.type = 'lowpass';
    this.wind = context.createGain();
    wind.connect(this.windTone).connect(this.wind).connect(this.out);
    wind.start();
    this.setAir(this.air, 0.01);
  }

  setAir(name, ease = 0.8) {
    this.air = name;
    if (!this.context) return;
    const { tone, level, echo } = AIR[name];
    const now = this.context.currentTime;
    this.windTone.frequency.setTargetAtTime(tone, now, ease);
    this.wind.gain.setTargetAtTime(level, now, ease);
    this.echo.gain.setTargetAtTime(echo, now, ease);
  }

  setAirOnce(name) {
    if (name !== this.air) this.setAir(name);
  }

  setOn(on) {
    this.on = on;
    if (on) this.wake();
    else this.context?.suspend();
  }

  dispose() {
    this.gone = true;
    this.context?.close();
  }

  get live() {
    return this.on && this.context?.state === 'running';
  }

  // --- Building blocks ---

  hiss([tone, sharpness, length, level], { delay = 0, slide = 1, type = 'bandpass' } = {}) {
    const { context } = this;
    const at = context.currentTime + delay;
    const source = context.createBufferSource();
    source.buffer = this.noise;
    const filter = context.createBiquadFilter();
    filter.type = type;
    filter.frequency.setValueAtTime(tone, at);
    filter.frequency.exponentialRampToValueAtTime(tone * slide, at + length);
    filter.Q.value = sharpness;
    const gain = context.createGain();
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(level, at + Math.min(0.012, length / 4));
    gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
    source.connect(filter).connect(gain);
    gain.connect(this.out);
    gain.connect(this.echo);
    source.start(at, Math.random() * 3, length + 0.05);
  }

  tone([pitch, length, level], { delay = 0, slide = 0.6, type = 'sine' } = {}) {
    const { context } = this;
    const at = context.currentTime + delay;
    const source = context.createOscillator();
    source.type = type;
    source.frequency.setValueAtTime(pitch, at);
    source.frequency.exponentialRampToValueAtTime(pitch * slide, at + length);
    const gain = context.createGain();
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(level, at + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
    source.connect(gain);
    gain.connect(this.out);
    gain.connect(this.echo);
    source.start(at);
    source.stop(at + length + 0.05);
  }

  // --- Things that happen ---

  /** No two steps are the same, and the heel lands just before the toe. */
  step(surface) {
    if (!this.live) return;
    const { body, grit, ringing } = SURFACES[surface];
    const [pitch, sharp, length, level] = grit;
    this.tone([about(body[0]), 0.09, about(body[1], 0.2)]);
    this.hiss([about(pitch, 0.2), sharp, about(length), about(level, 0.25)]);
    this.hiss([about(pitch * 1.25, 0.2), sharp, length * 0.8, about(level * 0.5, 0.3)], { delay: about(0.07) });
    for (const note of ringing || []) this.tone([about(note, 0.04), 0.22, 0.025], { slide: 0.98 });
  }

  /** A switch, a latch. */
  click() {
    if (!this.live) return;
    this.hiss([3200, 5, 0.02, 0.3]);
    this.tone([310, 0.03, 0.16], { delay: 0.012 });
  }

  /** Rings running along a rail, and the cloth behind them. */
  cloth() {
    if (!this.live) return;
    for (let ringing = 0; ringing < 7; ringing += 1) this.hiss([about(4200, 0.1), 7, 0.03, 0.06], { delay: ringing * 0.07 });
    this.hiss([900, 0.7, 0.7, 0.12], { slide: 0.7 });
  }

  door() {
    if (!this.live) return;
    this.hiss([2400, 4, 0.03, 0.3]);
    this.tone([240, 0.05, 0.25], { delay: 0.05 });
    this.hiss([420, 5, 0.6, 0.1], { delay: 0.1, slide: 1.5 });
  }

  /** The wheel ticks round, the bolts draw back, then tonnes of steel begin to move. */
  vault() {
    if (!this.live) return;
    for (let tick = 0; tick < 11; tick += 1) this.hiss([about(2600, 0.05), 6, 0.025, 0.24], { delay: 0.12 + tick * 0.115 });
    for (const delay of [0.95, 1.2, 1.4]) {
      this.tone([92, 0.28, 0.65], { delay });
      this.hiss([1300, 3, 0.09, 0.26], { delay });
    }
    this.hiss([150, 1.2, 1.7, 0.5], { delay: 1.5, slide: 0.7 });
    this.tone([58, 1.6, 0.35], { delay: 1.5, slide: 0.8 });
  }

  /** Now and then a bird by day, or a cricket by night. */
  tick(time) {
    if (!this.live || time < this.next) return;
    this.next = time + 1.6 + Math.random() * 4.5;
    if (this.air === 'day') {
      const pitch = 2300 + Math.random() * 1700;
      const notes = 2 + Math.floor(Math.random() * 4);
      for (let note = 0; note < notes; note += 1) this.tone([about(pitch, 0.08), 0.09, 0.022], { delay: note * 0.13, slide: 0.78 + Math.random() * 0.5 });
    } else if (this.air === 'night') {
      for (let note = 0; note < 9; note += 1) this.tone([4300, 0.035, 0.013], { delay: note * 0.055, slide: 0.99 });
    }
  }
}
