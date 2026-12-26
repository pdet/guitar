import type { ChordSpan } from '../course/chart';
import { save, saved } from '../progress';
import type { DetectorEvent, PitchFrame, Pluck, SoundCheck, Strum } from './detector';
import type { ToWorker } from './detector.worker';
import { renderPluck } from './pluck';
import { renderBand, renderClick, renderSoundCheck } from './sounds';

export type MicProblem = 'denied' | 'missing' | 'busy' | 'unsupported';

export class MicError extends Error {
  constructor(readonly problem: MicProblem) {
    super(problem);
  }
}

/** Typical microphone delay, used until the player has done the "lock in" step. */
const DEFAULT_INPUT_DELAY = 0.02;

/** When less of the app's sound can be removed (dB), somebody talked or played during the sound check. */
const QUIET_DB = 15;

interface Microphone {
  stream: MediaStream;
  source: MediaStreamAudioSourceNode;
  node: AudioWorkletNode;
  worker: Worker;
  checked?: (result: SoundCheck) => void;
  checking?: Promise<SoundCheck>;
  again?: () => void;
}

/** Owns the audio clock, everything that makes sound, and the microphone. */
export class AudioEngine {
  readonly ctx: AudioContext;
  readonly frames = new Set<(f: PitchFrame) => void>();
  readonly plucks = new Set<(p: Pluck) => void>();
  readonly strums = new Set<(s: Strum) => void>();

  private readonly guitar: GainNode;
  private readonly music: GainNode;
  private readonly clicks: GainNode;
  /** The player's own songs. */
  private readonly tape: GainNode;
  private readonly master: GainNode;
  private readonly ticks: { plain: AudioBuffer; accent: AudioBuffer };
  private readonly bands = new Map<string, AudioBuffer>();
  /** Result of the last sound check, and the output delay it was made with. */
  private room: (SoundCheck & { output: number }) | null = null;
  private roomChanged = false;
  /** Called when the microphone disappears, for example when it is unplugged. */
  onMicLost: () => void = () => {};
  /** Called when the sound comes out somewhere else, for example after headphones were unplugged. */
  onOutputChange: () => void = () => {};
  private output = '';
  private readonly plucked = new Map<number, AudioBuffer>();
  private mic: Microphone | null = null;

  constructor() {
    this.ctx = new AudioContext({ latencyHint: 'interactive' });
    const limiter = this.ctx.createDynamicsCompressor();
    limiter.threshold.value = -10;
    limiter.ratio.value = 4;
    // Mono on purpose: the echo canceller needs to know exactly what every speaker plays.
    const master = this.ctx.createGain();
    master.channelCount = 1;
    master.channelCountMode = 'explicit';
    limiter.connect(master).connect(this.ctx.destination);
    this.master = master;

    const room = this.ctx.createConvolver();
    room.buffer = this.roomResponse();
    const wet = this.ctx.createGain();
    wet.gain.value = 0.22;
    room.connect(wet).connect(limiter);

    this.guitar = this.ctx.createGain();
    this.guitar.gain.value = 0.9;
    const body = this.bodyFilter();
    this.guitar.connect(body.input);
    body.output.connect(limiter);
    body.output.connect(room);

    this.music = this.ctx.createGain();
    this.music.connect(limiter);
    this.music.connect(room);
    this.clicks = this.ctx.createGain();
    this.clicks.connect(limiter);
    this.tape = this.ctx.createGain();
    this.tape.connect(limiter);
    this.applyVolumes();

    // Plugging headphones in or out changes everything the microphone hears.
    navigator.mediaDevices?.addEventListener?.('devicechange', async () => {
      this.forgetRoom();
      // Other devices come and go as well, such as the microphone of a phone nearby.
      if ((await this.outputName()) !== this.output) this.onOutputChange();
    });

    this.ticks = { plain: this.buffer(renderClick(this.ctx.sampleRate, false)), accent: this.buffer(renderClick(this.ctx.sampleRate, true)) };
  }

  applyVolumes() {
    this.music.gain.value = saved.settings.music;
    this.clicks.gain.value = saved.settings.click;
    // Finished recordings are mastered loud: leave room for the guitar in the player's hands.
    this.tape.gain.value = saved.settings.music * 0.6;
  }

  get now() {
    return this.ctx.currentTime;
  }

  /** Delay between scheduling a sound and hearing it. */
  get outputDelay() {
    return this.ctx.outputLatency || this.ctx.baseLatency || 0.01;
  }

  private buffer(data: Float32Array) {
    const b = this.ctx.createBuffer(1, data.length, this.ctx.sampleRate);
    b.copyToChannel(data as Float32Array<ArrayBuffer>, 0);
    return b;
  }

  /** Delay between a scheduled click and hearing a perfectly timed pluck on the microphone. */
  get roundTrip() {
    // On speakers the sound check measures this exactly.
    if (this.room?.leaks) return this.room.delay + (this.outputDelay - this.room.output);
    const measured = saved.settings.roundTrip;
    if (!measured) return this.outputDelay + DEFAULT_INPUT_DELAY;
    // Correct for a changed output, such as switching to Bluetooth headphones.
    return measured.total + (this.outputDelay - measured.output);
  }

  /** Correct the timing after noticing that plucks arrive consistently `seconds` off. */
  adjustRoundTrip(seconds: number) {
    const total = Math.max(0, Math.min(0.6, this.roundTrip + seconds));
    saved.settings.roundTrip = { total, output: this.outputDelay };
    save();
  }

  /** True when the microphone hears the app's own speakers. */
  get onSpeakers() {
    return this.room?.leaks ?? false;
  }

  // --- microphone ---------------------------------------------------------

  get micReady() {
    return this.mic !== null && this.mic.stream.getAudioTracks().some((t) => t.readyState === 'live');
  }

  /** Ask for a new sound check before the next exercise. */
  forgetRoom() {
    this.roomChanged = true;
  }

  /** The room must be learned again after moving the laptop or changing speakers. */
  get needsSoundCheck() {
    return !this.room || this.roomChanged || Math.abs(this.room.output - this.outputDelay) > 0.03;
  }

  /** The loudspeaker or headphones in use. Empty where the browser does not tell. */
  private async outputName() {
    const devices = (await navigator.mediaDevices?.enumerateDevices()) ?? [];
    return devices.find((d) => d.kind === 'audiooutput' && d.deviceId === 'default')?.label ?? '';
  }

  /**
   * Learns how the app's own sound comes back through the microphone. `again` is called when it was
   * not quiet enough and is repeated.
   */
  async soundCheck(again?: () => void): Promise<SoundCheck> {
    const { mic } = this;
    if (!mic) throw new MicError('missing');
    mic.again = again;
    // Whoever asks meanwhile gets the same answer: a second brush sound would spoil the first.
    return (mic.checking ??= this.learnRoom(mic).finally(() => delete mic.checking));
  }

  private async learnRoom(mic: Microphone): Promise<SoundCheck> {
    const output = await this.outputName();
    const first = await this.listenToRoom(mic);
    // Plugging in headphones meanwhile spoils it as well.
    if (this.output === output && (!first.leaks || first.removed > QUIET_DB)) return first;
    mic.again?.();
    return this.listenToRoom(mic);
  }

  /**
   * Plays a soft brush sound for a second and a half and learns how it comes back through
   * the microphone, so that it can be removed while the player is playing.
   */
  private async listenToRoom(mic: Microphone): Promise<SoundCheck> {
    const tell = (message: ToWorker) => mic.worker.postMessage(message);
    const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));
    const src = this.ctx.createBufferSource();
    src.buffer = this.buffer(renderSoundCheck(this.ctx.sampleRate));
    src.connect(this.master);
    // Leave some slack: browsers only estimate this.
    tell({ type: 'check', phase: 'begin', outputDelay: Math.max(0, this.outputDelay - 0.06), sent: Date.now() });
    src.start(this.now + 0.05);
    await wait(2050 + this.outputDelay * 1000);
    const result = await new Promise<SoundCheck>((resolve, reject) => {
      mic.checked = resolve;
      tell({ type: 'check', phase: 'end', sent: Date.now() });
      // The microphone may have been unplugged or replaced in the meantime.
      setTimeout(() => reject(new MicError('missing')), 5000);
    });
    this.room = { ...result, output: this.outputDelay };
    this.roomChanged = false;
    this.output = await this.outputName();
    return result;
  }

  async openMic(deviceId = saved.settings.micId): Promise<void> {
    if (!navigator.mediaDevices?.getUserMedia || !this.ctx.audioWorklet) throw new MicError('unsupported');
    // Voice processing would treat a guitar as background noise and remove it.
    const audio: MediaTrackConstraints = {
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
      ...(deviceId ? { deviceId: { ideal: deviceId } } : {}),
    };
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio });
    } catch (e) {
      const name = e instanceof DOMException ? e.name : '';
      throw new MicError(name === 'NotAllowedError' ? 'denied' : name === 'NotFoundError' ? 'missing' : 'busy');
    }
    await this.ctx.audioWorklet.addModule(`${import.meta.env.BASE_URL}capture-worklet.js`);

    // No waiting from here on: of two that open at the same time, only the later one stays.
    this.closeMic();
    this.room = null;
    const source = this.ctx.createMediaStreamSource(stream);
    const node = new AudioWorkletNode(this.ctx, 'capture', {
      numberOfInputs: 2,
      numberOfOutputs: 0,
      channelCount: 1,
      channelCountMode: 'explicit',
    });
    const worker = new Worker(new URL('./detector.worker.ts', import.meta.url), { type: 'module' });
    const channel = new MessageChannel();
    const start: ToWorker = {
      type: 'start',
      sampleRate: this.ctx.sampleRate,
      port: channel.port1,
    };
    worker.postMessage(start, [channel.port1]);
    node.port.postMessage(channel.port2, [channel.port2]);
    worker.onmessage = (e: MessageEvent<DetectorEvent | { type: 'checked'; result: SoundCheck } | { type: 'room-changed' }>) => {
      if (e.data.type === 'checked') this.mic?.checked?.(e.data.result);
      else if (e.data.type === 'room-changed') this.forgetRoom();
      else if (e.data.type === 'frame') for (const f of this.frames) f(e.data);
      else if (e.data.type === 'strum') for (const f of this.strums) f(e.data);
      else for (const f of this.plucks) f(e.data);
    };
    source.connect(node, 0, 0);
    this.master.connect(node, 0, 1);
    this.mic = { stream, source, node, worker };
    stream.getAudioTracks()[0]?.addEventListener('ended', () => this.onMicLost());
  }

  private closeMic() {
    if (!this.mic) return;
    this.mic.source.disconnect();
    this.master.disconnect(this.mic.node);
    this.mic.worker.terminate();
    for (const t of this.mic.stream.getTracks()) t.stop();
    this.mic = null;
  }

  // --- sounds -------------------------------------------------------------

  /** A group of scheduled sounds that can be silenced together. */
  track() {
    const make = (to: AudioNode) => {
      const g = this.ctx.createGain();
      g.connect(to);
      return g;
    };
    const guitar = make(this.guitar);
    const tape = make(this.tape);
    const music = make(this.music);
    const clicks = make(this.clicks);
    const sources: AudioScheduledSourceNode[] = [];
    return {
      pluck: (midi: number, at: number, seconds: number, level = 0.8) => sources.push(this.pluck(guitar, midi, at, seconds, level)),
      /** All strings of a chord, one shortly after the other. */
      strum: (midis: number[], at: number, seconds: number, up: boolean) =>
        (up ? [...midis].reverse() : midis).forEach((m, i) => sources.push(this.pluck(guitar, m, at + i * 0.013, seconds, 0.5))),
      /** A stretch of a recording, without its first `skip` seconds. */
      recording: (buffer: AudioBuffer, at: number, skip = 0) => {
        const src = this.ctx.createBufferSource();
        src.buffer = buffer;
        const g = this.ctx.createGain();
        g.gain.setValueAtTime(0, at + skip);
        g.gain.linearRampToValueAtTime(1, at + skip + 0.04);
        g.gain.setValueAtTime(1, at + buffer.duration - 0.6);
        g.gain.linearRampToValueAtTime(0, at + buffer.duration);
        src.connect(g).connect(tape);
        src.start(at + skip, skip);
        sources.push(src);
      },
      click: (at: number, accent: boolean) => sources.push(this.click(clicks, at, accent)),
      band: (chords: ChordSpan[], start: number, secondsPerBeat: number, meter = 4, shuffle = false, skip = 0) => sources.push(this.band(music, chords, start, secondsPerBeat, meter, shuffle, skip)),
      stop: () => {
        // Cut off is not enough: a source that has not ended is never let go, nor is the recording in it.
        for (const s of sources) s.stop(this.now + 0.3);
        for (const g of [guitar, music, clicks, tape]) {
          g.gain.setTargetAtTime(0, this.now, 0.03);
          setTimeout(() => g.disconnect(), 400);
        }
      },
    };
  }

  private pluck(to: AudioNode, midi: number, at: number, seconds: number, level: number) {
    let buffer = this.plucked.get(midi);
    if (!buffer) {
      buffer = this.buffer(renderPluck(midi, this.ctx.sampleRate, 3.5, { brightness: 0.55, seed: midi }));
      this.plucked.set(midi, buffer);
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(level, at);
    g.gain.setTargetAtTime(0, at + seconds, 0.05);
    src.connect(g).connect(to);
    src.start(at);
    src.stop(at + seconds + 0.4);
    return src;
  }

  private click(to: AudioNode, at: number, accent: boolean) {
    const src = this.ctx.createBufferSource();
    src.buffer = accent ? this.ticks.accent : this.ticks.plain;
    src.connect(to);
    src.start(at);
    return src;
  }

  private band(to: AudioNode, chords: ChordSpan[], start: number, secondsPerBeat: number, meter: number, shuffle: boolean, skip: number) {
    const key = `${meter}|${shuffle}|${secondsPerBeat}|${chords.map((c) => `${c.chord}:${c.beats}`).join(' ')}`;
    let buffer = this.bands.get(key);
    if (!buffer) {
      buffer = this.buffer(renderBand(chords, secondsPerBeat, this.ctx.sampleRate, meter, shuffle));
      // Keep a few: a full song is several megabytes.
      if (this.bands.size >= 3) this.bands.delete(this.bands.keys().next().value!);
      this.bands.set(key, buffer);
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    src.connect(to);
    src.start(start + skip, skip);
    return src;
  }

  /** A little chime for finishing a lesson. */
  fanfare() {
    const t = this.track();
    [48, 55, 60, 64, 67, 72].forEach((m, i) => t.pluck(m, this.now + 0.05 + i * 0.07, 2.4, 0.6));
  }

  private bodyFilter() {
    const input = this.ctx.createBiquadFilter();
    input.type = 'peaking';
    input.frequency.value = 110;
    input.gain.value = 5;
    input.Q.value = 1.4;
    const top = this.ctx.createBiquadFilter();
    top.type = 'peaking';
    top.frequency.value = 220;
    top.gain.value = 3.5;
    top.Q.value = 1.6;
    const air = this.ctx.createBiquadFilter();
    air.type = 'lowpass';
    air.frequency.value = 5200;
    input.connect(top).connect(air);
    return { input, output: air };
  }

  private roomResponse() {
    const rate = this.ctx.sampleRate;
    const buffer = this.ctx.createBuffer(1, Math.floor(rate * 1.3), rate);
    const d = buffer.getChannelData(0);
    let lp = 0;
    for (let i = 0; i < d.length; i++) {
      lp += 0.35 * (Math.random() * 2 - 1 - lp);
      d[i] = lp * (1 - i / d.length) ** 3.2;
    }
    return buffer;
  }
}
