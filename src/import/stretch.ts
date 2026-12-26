/**
 * Slows a recording down without changing its pitch (WSOLA): short overlapping pieces are laid
 * out further apart, each one shifted a little so that its waves continue the previous piece.
 * `speed` 0.5 makes it twice as long. A position in the result is always the original position
 * divided by the speed, give or take a hundredth of a second.
 */
export function stretch(channels: Float32Array[], rate: number, speed: number): Float32Array[] {
  const length = channels[0]!.length;
  if (Math.abs(speed - 1) < 1e-3) return channels;
  const hop = Math.round(rate * 0.022);
  const size = hop * 2;
  const reach = Math.round(rate * 0.011);
  const total = Math.round(length / speed);
  const out = channels.map(() => new Float32Array(total));
  const window = Float32Array.from({ length: size }, (_, i) => 0.5 - 0.5 * Math.cos((Math.PI * i) / hop));

  // Compare on a mono mix at a fraction of the rate; that is plenty for lining up waves.
  const STEP = 4;
  const mix = new Float32Array(Math.ceil(length / STEP));
  for (let i = 0; i < mix.length; i++) {
    let sum = 0;
    for (const c of channels) for (let k = 0; k < STEP; k++) sum += c[i * STEP + k] ?? 0;
    mix[i] = sum;
  }
  const span = Math.floor(hop / STEP);
  const similar = (a: number, b: number) => {
    let ab = 0;
    let bb = 1e-9;
    for (let i = 0; i < span; i++) {
      const y = mix[b + i] ?? 0;
      ab += (mix[a + i] ?? 0) * y;
      bb += y * y;
    }
    return ab / Math.sqrt(bb);
  };

  let previous = 0;
  for (let at = 0; at < total; at += hop) {
    // Line up the middle of the piece, where it is loudest.
    const ideal = Math.max(0, Math.round((at + hop) * speed) - hop);
    let from = ideal;
    if (at > 0) {
      const want = Math.round((previous + hop) / STEP);
      let best = -Infinity;
      for (let d = -reach; d <= reach; d += STEP) {
        const candidate = ideal + d;
        if (candidate < 0) continue;
        const score = similar(want, Math.round(candidate / STEP));
        if (score > best) {
          best = score;
          from = candidate;
        }
      }
    }
    channels.forEach((c, k) => {
      const o = out[k]!;
      for (let i = 0; i < size && at + i < total; i++) {
        // The very first piece has nothing to blend with.
        const w = at === 0 && i < hop ? 1 : window[i]!;
        o[at + i]! += (c[from + i] ?? 0) * w;
      }
    });
    previous = from;
  }
  return out;
}
