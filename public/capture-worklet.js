// Runs on the audio thread. Collects the microphone (input 0) and what the app itself
// is playing (input 1), stamped with the audio clock, and sends both to the detector worker.
// The time of sending tells the worker how long they had to wait for it.
class Capture extends AudioWorkletProcessor {
  constructor() {
    super();
    this.size = 512;
    this.fill = 0;
    this.start = 0;
    this.out = null;
    this.renew();
    this.port.onmessage = (e) => {
      this.out = e.data;
    };
  }

  renew() {
    this.mic = new Float32Array(this.size);
    this.own = new Float32Array(this.size);
  }

  process(inputs) {
    const mic = inputs[0]?.[0];
    const own = inputs[1]?.[0];
    if (!this.out) return true;
    const n = mic?.length ?? own?.length ?? 128;
    for (let i = 0; i < n; i++) {
      if (this.fill === 0) this.start = currentFrame + i;
      this.mic[this.fill] = mic ? mic[i] : 0;
      this.own[this.fill] = own ? own[i] : 0;
      if (++this.fill === this.size) {
        const { mic: a, own: b } = this;
        this.out.postMessage({ mic: a, own: b, start: this.start, sent: Date.now() }, [a.buffer, b.buffer]);
        this.renew();
        this.fill = 0;
      }
    }
    return true;
  }
}
registerProcessor('capture', Capture);
