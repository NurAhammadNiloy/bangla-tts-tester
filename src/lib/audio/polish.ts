/** Conservative local speech edit. Runs independently on each take so the
 * explicit pauses and joins in the master aren't compressed a second time.
 * The caller supplies a disposable buffer, which is compacted in place. */
export function polishTake(samples: Float32Array, rate: number, preservePauses = false): Float32Array {
  const ms = (n: number) => Math.round(n * rate / 1000);
  const win = ms(10);
  if (!win || !samples.length) return samples;

  // Separate phrases only at sustained quiet. Keep transients and breaths.
  const gaps: { start: number; end: number }[] = [];
  let quiet = -1;
  for (let i = 0; i < samples.length; i += win) {
    const end = Math.min(samples.length, i + win);
    let sum = 0, peak = 0;
    for (let j = i; j < end; j++) {
      const v = samples[j];
      sum += v*v;
      peak = Math.max(peak, Math.abs(v));
    }
    if (peak < 0.012 && sum / (end-i) < 0.000025) {
      if (quiet < 0) quiet = i;
    } else {
      if (quiet > 0 && i-quiet >= ms(240)) gaps.push({ start: quiet, end: i });
      quiet = -1;
    }
  }

  // Give sustained quiet speech more room than brief sounds. Apply one
  // gain per phrase so breaths and syllables keep their original dynamics.
  let start = 0;
  for (const gap of [...gaps, { start: samples.length, end: samples.length }]) {
    const end = gap.start;
    let peak = 0, sum = 0, count = 0;
    for (let i = start; i < end; i++) {
      const v = Math.abs(samples[i]);
      peak = Math.max(v, peak);
      if (v > 0.012) { sum += v*v; count++; }
    }
    if (count >= ms(45) && peak > 0.07) {
      const rms = Math.sqrt(sum/count);
      const quietSpeech = count >= ms(280) && end-start >= ms(600) && rms < 0.09;
      const gain = Math.min(0.89/peak, quietSpeech ? 2.4 : 1.445,
        Math.max(0.82, (0.155/rms)**(quietSpeech ? 0.88 : 0.65)));
      const ramp = ms(30);
      for (let i = start; i < end; i++) {
        const blend = Math.min(1, (i-start)/ramp, (end-1-i)/ramp);
        samples[i] *= 1 + blend*(gain-1);
      }
    }
    start = gap.end;
  }

  if (preservePauses) return samples;

  // Retain some variation in long pauses. Crossfade only in the quiet middle.
  let read = 0, write = 0;
  for (const gap of gaps) {
    const duration = gap.end-gap.start;
    if (duration <= ms(520)) continue;
    const keep = ms(470) + Math.round((duration-ms(520))*0.16);
    const cut = gap.start + Math.floor((keep-win)/2);
    const next = cut + duration-keep;
    // Check the cut and both crossfade windows at half the phrase detector's
    // RMS threshold. A single noise peak shouldn't veto the entire edit.
    let protectedSound = false;
    for (let i = cut; i < next+win; i += win) {
      const end = Math.min(i+win, next+win);
      let energy = 0;
      for (let j = i; j < end; j++) energy += samples[j] ** 2;
      if (energy >= (end-i) * 0.0025 ** 2) {
        protectedSound = true;
        break;
      }
    }
    if (protectedSound) continue;
    samples.copyWithin(write,read,cut);
    write += cut-read;
    for (let j = 0; j < win; j++) {
      const p = j/win;
      samples[write++] = samples[cut+j]*(1-p) + samples[next+j]*p;
    }
    read = next+win;
  }
  samples.copyWithin(write,read);
  return samples.subarray(0,write + samples.length-read);
}
