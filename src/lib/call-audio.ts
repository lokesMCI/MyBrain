import { Pcm16Encoder } from './pcm';

export async function captureCallAudio(
  send: (speaker: 'rm' | 'customer', frame: ArrayBuffer) => void,
  customerDeviceId?: string,
): Promise<() => void> {
  const streams: MediaStream[] = [];
  const contexts: AudioContext[] = [];
  const nodes: AudioWorkletNode[] = [];
  const stop = () => {
    nodes.forEach(n => { n.port.onmessage = null; n.disconnect(); });
    streams.forEach(s => s.getTracks().forEach(t => t.stop()));
    contexts.forEach(c => { void c.close(); });
  };
  try {
    const input = async (speaker: 'rm' | 'customer', deviceId?: string) => {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, ...(deviceId ? { deviceId: { exact: deviceId } } : {}) } });
      streams.push(stream);
      const context = new AudioContext();
      contexts.push(context);
      const module = new Blob([`class Capture extends AudioWorkletProcessor {
        process(inputs) { const channels = inputs[0]; if (channels?.length) {
          const mono = new Float32Array(channels[0].length);
          for (const ch of channels) for(let i=0;i<mono.length;i++) mono[i] += ch[i]/channels.length;
          this.port.postMessage(mono, [mono.buffer]);
        } return true; }
      } registerProcessor('trustloop-capture', Capture);`], { type: 'text/javascript' });
      const url = URL.createObjectURL(module);
      try { await context.audioWorklet.addModule(url); } finally { URL.revokeObjectURL(url); }
      const node = new AudioWorkletNode(context, 'trustloop-capture');
      nodes.push(node);
      const encoder = new Pcm16Encoder(context.sampleRate);
      node.port.onmessage = (event: MessageEvent<Float32Array>) => encoder.push(event.data).forEach(frame => send(speaker, frame));
      const source = context.createMediaStreamSource(stream);
      const muted = context.createGain();
      muted.gain.value = 0;
      source.connect(node).connect(muted).connect(context.destination);
      await context.resume();
    };
    await input('rm');
    if (customerDeviceId) await input('customer', customerDeviceId);
    return stop;
  } catch (error) { stop(); throw error; }
}