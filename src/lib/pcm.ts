/** Streaming area-average resampling; preserves fractional position across worklet blocks. */
export class Pcm16Encoder {
  private sum = 0;
  private weight = 0;
  private frame: number[] = [];
  constructor(private readonly sourceRate: number) {}
  push(samples: Float32Array): ArrayBuffer[] {
    const frames: ArrayBuffer[] = [];
    const ratio = this.sourceRate / 16000;
    for (const sample of samples) {
      let remaining = 1;
      while (remaining > 1e-9) {
        const take = Math.min(remaining, ratio - this.weight);
        this.sum += sample * take;
        this.weight += take;
        remaining -= take;
        if (this.weight >= ratio - 1e-9) {
          const value = Math.max(-1, Math.min(1, this.sum / ratio));
          this.frame.push(Math.round(value * (value < 0 ? 32768 : 32767)));
          this.sum = 0;
          this.weight = 0;
          if (this.frame.length === 1600) {
            const buffer = new ArrayBuffer(3200);
            const view = new DataView(buffer);
            this.frame.forEach((pcm, i) => view.setInt16(i * 2, pcm, true));
            frames.push(buffer);
            this.frame = [];
          }
        }
      }
    }
    return frames;
  }
}