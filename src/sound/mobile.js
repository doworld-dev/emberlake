import cover from '../../assets/cover.jpg';
import { Soundscape } from './synthesis.js';
import { fireGain, mixLoop, rate, renderLoop, track } from './track.js';

export function useMobileAudio() {
  return (
    navigator.userAgentData?.mobile ||
    navigator.maxTouchPoints > 0 ||
    matchMedia('(pointer: coarse)').matches ||
    /Android|iPhone|iPad|iPod/.test(navigator.userAgent)
  );
}

function prepare(beds) {
  // A play() triggered by the first tap must not wait for a worker. The same
  // generator runs synchronously if a channel isn't ready or workers are blocked.
  const url = URL.createObjectURL(new Blob([__PREPARE_JS__], { type: 'text/javascript' }));
  try {
    const worker = new Worker(url);
    worker.onmessage = ({ data }) => {
      beds[data.channel] ??= data.pair;
    };
    worker.onerror = (event) => {
      event.preventDefault();
      worker.terminate();
    };
  } catch {
    // Some file viewers restrict workers.
  } finally {
    URL.revokeObjectURL(url);
  }
}

// The phone's media player owns a single audible track from the very first
// tap. No background JavaScript, silent keepalive, or Web Audio graph is
// required to keep that track playing while the screen is locked.
export class MobileMixer {
  constructor(audio, { control, expire, error }) {
    this.audio = audio;
    this.control = control;
    this.expire = expire;
    this.error = error;
    this.beds = {};
    this.deadline = 0;
    this.offset = 0;
    this.playing = false;
    this.request = 0;
    prepare(this.beds);

    // Native play/pause events also cover headset controls and interruptions
    // on devices where the Media Session API is incomplete.
    audio.addEventListener('play', () => {
      if (audio.paused || !this.url || this.expired()) return;
      if (!this.playing) control(true);
    });
    audio.addEventListener('playing', () => {
      if (audio.paused || !this.playing || this.expired()) return;
      this.align();
      this.state('playing');
    });
    audio.addEventListener('pause', () => {
      if (audio.paused && !audio.ended && this.playing && !this.expired()) control(false);
    });
    audio.addEventListener('timeupdate', () => {
      if (this.deadline && this.playing && !this.expired() && !audio.seeking && !audio.paused) {
        this.align();
      }
    });
    audio.addEventListener('ended', () => {
      if (audio.ended && this.deadline) expire();
    });
    audio.addEventListener('error', () => {
      if (this.url && audio.error && this.playing) this.fail();
    });
  }

  expired() {
    if (!this.deadline || Date.now() < this.deadline) return false;
    this.expire();
    return true;
  }

  connect() {
    try {
      if (navigator.audioSession) navigator.audioSession.type = 'playback';
    } catch {
      // AudioSession is optional. The <audio> element still plays natively.
    }
    const session = navigator.mediaSession;
    if (!session) return;
    for (const action of ['play', 'pause', 'stop']) {
      try {
        session.setActionHandler(action, () => {
          if (!this.url || this.expired()) return;
          this.control(action === 'play');
          if (action === 'stop') this.release();
        });
      } catch {
        // Register actions independently, since some phones only support a subset.
      }
    }
  }

  describe() {
    const session = navigator.mediaSession;
    if (!session || !window.MediaMetadata) return;
    const sounds = [this.fire && '장작 소리', this.rain && '빗소리'].filter(Boolean);
    try {
      session.metadata = new MediaMetadata({
        title: '호숫가 불멍',
        artist: 'Emberlake · ' + sounds.join('와 '),
        artwork: [{ src: cover, sizes: '512x512', type: 'image/jpeg' }],
      });
    } catch {
      // Metadata support is independent from audio playback.
    }
  }

  state(value) {
    const session = navigator.mediaSession;
    if (session && 'playbackState' in session) session.playbackState = value;
  }

  // Wall time keeps advancing during pauses and buffering. On resume, skip
  // ahead in the same native track so the fade still ends at the original time.
  align() {
    const { audio, deadline } = this;
    if (!deadline || deadline !== this.trackDeadline || !Number.isFinite(audio.duration)) return;
    const position = Math.max(0, audio.duration - (deadline - Date.now()) / 1000);
    if (Math.abs(audio.currentTime - position) > 0.5) audio.currentTime = position;
  }

  set(playing, fire, rain, editing = false) {
    clearTimeout(this.pending);
    this.pending = null;
    this.playing = playing;
    this.fire = fire;
    this.rain = rain;
    if (!playing) {
      this.request++;
      this.audio.pause();
      if (this.url) this.state('paused');
    } else if (editing && !this.audio.paused) {
      // Keep the old mix audible while a finger drags the slider.
      this.pending = setTimeout(() => this.start(), 140);
    } else {
      this.start();
    }
  }

  flush() {
    if (this.pending != null) this.start();
  }

  endAt(deadline) {
    this.deadline = deadline;
    if (this.playing) this.start();
  }

  start() {
    clearTimeout(this.pending);
    this.pending = null;
    if (!this.playing || this.expired()) return;
    const { audio, fire, rain, deadline } = this;
    const request = ++this.request;
    try {
      if (!this.url) this.connect();
      const remix = !this.loop || fire !== this.loop.fire || rain !== this.loop.rain;
      if (remix) {
        if (fire) this.beds.fire ??= renderLoop('fire');
        if (rain) this.beds.rain ??= renderLoop('rain');
        this.loop = mixLoop(this.beds, fire, rain);
        this.loop.fire = fire;
        this.loop.rain = rain;
      }
      if (remix || deadline !== this.trackDeadline || !this.url) {
        if (this.expired()) return;
        const remaining = deadline ? (deadline - Date.now()) / 1000 : null;
        this.offset = (this.offset + audio.currentTime) % (this.loop.frames / rate);
        const source = track(this.loop, remaining, this.offset);
        const previous = this.url;
        this.url = URL.createObjectURL(source);
        this.trackDeadline = deadline;
        audio.loop = !deadline;
        audio.src = this.url;
        if (previous) URL.revokeObjectURL(previous);
        this.describe();
      } else this.align();
      audio.play().catch(() => {
        if (this.request === request && this.playing) this.fail();
      });
    } catch {
      this.fail();
    }
  }

  fail() {
    this.release();
    this.error();
  }

  release() {
    clearTimeout(this.pending);
    this.pending = null;
    this.request++;
    this.playing = false;
    this.audio.pause();
    if (!this.url) return;
    URL.revokeObjectURL(this.url);
    this.url = null;
    this.audio.removeAttribute('src');
    this.audio.load();
    this.loop = null;
    this.offset = 0;
    this.state('none');
    if (navigator.mediaSession) navigator.mediaSession.metadata = null;
    try {
      if (navigator.audioSession) navigator.audioSession.type = 'auto';
    } catch {
      // This browser manages audio focus on its own.
    }
  }

  // Only the short user-triggered spark needs Web Audio on a phone.
  pop(power, pan, stoked) {
    if (!stoked || !this.playing || !this.fire || !window.AudioContext) return;
    const ctx = (this.effects ??= new AudioContext());
    const synth = new Soundscape(rate);
    synth.pop(power, pan);
    const sound = ctx.createBuffer(2, rate * 0.32, rate);
    synth.fire(sound.getChannelData(0), sound.getChannelData(1));
    const node = ctx.createBufferSource();
    node.buffer = sound;
    const gain = ctx.createGain();
    const remaining = this.deadline ? (this.deadline - Date.now()) / 10000 : 1;
    gain.gain.value = fireGain(this.fire) * Math.max(0, Math.min(1, remaining));
    gain.gain.setTargetAtTime(0, ctx.currentTime + 0.22, 0.018);
    node.connect(gain).connect(ctx.destination);
    ctx.resume().catch(() => {});
    node.start();
    this.lastSpark = node;
    node.onended = () => {
      if (this.lastSpark === node) ctx.suspend().catch(() => {});
    };
  }
}
