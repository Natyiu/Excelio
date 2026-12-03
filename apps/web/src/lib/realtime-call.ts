/**
 * A live voice call with an OpenAI Realtime model over WebRTC, in the browser.
 * The server mints a short-lived key (see `startTutorSession`); this connects the
 * microphone and speaker to it and passes events back and forth on a data channel.
 */

export type RealtimeEvent = { type: string; [key: string]: unknown };

export class RealtimeCall {
  private pc: RTCPeerConnection | null = null;
  private dc: RTCDataChannel | null = null;
  private mic: MediaStream | null = null;
  private audio: HTMLAudioElement | null = null;
  private ctx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private levelData: Uint8Array<ArrayBuffer> | null = null;

  constructor(private onEvent: (event: RealtimeEvent) => void) {}

  /** Asks for the microphone, then connects. Throws if the mic is refused or the call can't connect. */
  async connect(clientSecret: string, model: string): Promise<void> {
    this.mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });

    const pc = new RTCPeerConnection();
    this.pc = pc;

    // Play what the model says, and measure how loud it is so the mascot's mouth can move.
    this.audio = new Audio();
    this.audio.autoplay = true;
    pc.ontrack = (e) => {
      const stream = e.streams[0];
      if (!stream || !this.audio) return;
      this.audio.srcObject = stream;
      try {
        this.ctx = new AudioContext();
        const source = this.ctx.createMediaStreamSource(stream);
        this.analyser = this.ctx.createAnalyser();
        this.analyser.fftSize = 512;
        source.connect(this.analyser);
        this.levelData = new Uint8Array(new ArrayBuffer(this.analyser.fftSize));
      } catch {
        // No level meter: the mouth just won't move with the voice.
      }
    };
    for (const track of this.mic.getAudioTracks()) pc.addTrack(track, this.mic);

    const dc = pc.createDataChannel("oai-events");
    this.dc = dc;
    dc.onmessage = (e) => {
      try {
        this.onEvent(JSON.parse(e.data as string) as RealtimeEvent);
      } catch {
        // Ignore anything that isn't JSON.
      }
    };
    const opened = new Promise<void>((resolve, reject) => {
      dc.onopen = () => resolve();
      setTimeout(() => reject(new Error("Timed out connecting")), 15000);
    });

    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    const res = await fetch(`https://api.openai.com/v1/realtime/calls?model=${encodeURIComponent(model)}`, {
      method: "POST",
      body: offer.sdp,
      headers: { Authorization: `Bearer ${clientSecret}`, "Content-Type": "application/sdp" },
    });
    if (!res.ok) throw new Error(`Could not connect (${res.status})`);
    await pc.setRemoteDescription({ type: "answer", sdp: await res.text() });
    await opened;
  }

  send(event: RealtimeEvent) {
    if (this.dc?.readyState === "open") this.dc.send(JSON.stringify(event));
  }

  /** Turn the microphone on or off (off sends silence, the call stays up). */
  setMic(on: boolean) {
    for (const track of this.mic?.getAudioTracks() ?? []) track.enabled = on;
  }

  /** How loud the model is speaking right now, 0 to 1. */
  level(): number {
    if (!this.analyser || !this.levelData) return 0;
    this.analyser.getByteTimeDomainData(this.levelData);
    let sum = 0;
    for (const v of this.levelData) {
      const x = (v - 128) / 128;
      sum += x * x;
    }
    return Math.min(1, Math.sqrt(sum / this.levelData.length) * 4);
  }

  close() {
    this.dc?.close();
    this.pc?.getSenders().forEach((s) => s.track?.stop());
    this.pc?.close();
    this.mic?.getTracks().forEach((t) => t.stop());
    if (this.audio) this.audio.srcObject = null;
    void this.ctx?.close().catch(() => {});
    this.pc = null;
    this.dc = null;
    this.mic = null;
  }
}
