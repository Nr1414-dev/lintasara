// Procedural sound only: every effect is a WebAudio oscillator, so the game
// ships no audio files at all. The context is created on the first user
// gesture and every call is guarded, so a browser without audio still plays.
export function createAudio() {
  let ctx = null;
  let master = null;
  let hum = null;
  let humGain = null;
  let muted = false;

  function ensure() {
    if (ctx !== null) return true;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC === undefined) return false;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0.35;
      master.connect(ctx.destination);
      return true;
    } catch {
      return false;
    }
  }

  function tone(freq, dur, type, vol, when) {
    if (!ensure()) return;
    try {
      const t0 = ctx.currentTime + (when || 0);
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type || 'sine';
      osc.frequency.setValueAtTime(freq, t0);
      gain.gain.setValueAtTime(0, t0);
      gain.gain.linearRampToValueAtTime(vol || 0.2, t0 + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
      osc.connect(gain);
      gain.connect(master);
      osc.start(t0);
      osc.stop(t0 + dur + 0.05);
    } catch {
      // Sound is garnish: never let it break the game.
    }
  }

  return {
    /** Call once from a user gesture; also resumes a suspended context. */
    unlock() {
      if (!ensure()) return;
      try {
        if (ctx.state === 'suspended') ctx.resume();
      } catch {
        // Ignore: the game runs fine silent.
      }
    },
    /** Mute or unmute everything; returns the new muted state. */
    toggleMute() {
      muted = !muted;
      if (master !== null) {
        try {
          master.gain.value = muted ? 0 : 0.35;
        } catch {
          // Ignore: the game runs fine silent.
        }
      }
      return muted;
    },
    /** The engine drone, on while thrusting and off otherwise. */
    setThrust(on) {
      if (!ensure()) return;
      try {
        if (on && hum === null) {
          hum = ctx.createOscillator();
          hum.type = 'sawtooth';
          hum.frequency.value = 52;
          humGain = ctx.createGain();
          humGain.gain.value = 0;
          hum.connect(humGain);
          humGain.connect(master);
          hum.start();
          humGain.gain.linearRampToValueAtTime(0.10, ctx.currentTime + 0.15);
        } else if (!on && hum !== null) {
          const dead = hum;
          const deadGain = humGain;
          hum = null;
          humGain = null;
          deadGain.gain.linearRampToValueAtTime(0, ctx.currentTime + 0.12);
          dead.stop(ctx.currentTime + 0.2);
        }
      } catch {
        hum = null;
        humGain = null;
      }
    },
    scanTick() {
      tone(880, 0.07, 'square', 0.10);
    },
    scanDone() {
      tone(660, 0.12, 'sine', 0.22);
      tone(990, 0.18, 'sine', 0.22, 0.12);
    },
    relic() {
      tone(523, 0.16, 'sine', 0.24);
      tone(659, 0.16, 'sine', 0.24, 0.14);
      tone(784, 0.26, 'sine', 0.26, 0.28);
      tone(1047, 0.4, 'sine', 0.22, 0.44);
    },
    hit() {
      tone(140, 0.22, 'sawtooth', 0.28);
      tone(90, 0.3, 'square', 0.16, 0.02);
    },
    upgrade() {
      tone(440, 0.1, 'triangle', 0.2);
      tone(660, 0.14, 'triangle', 0.2, 0.09);
      tone(880, 0.2, 'triangle', 0.2, 0.18);
    },
    win() {
      tone(523, 0.2, 'sine', 0.24);
      tone(659, 0.2, 'sine', 0.24, 0.18);
      tone(784, 0.2, 'sine', 0.24, 0.36);
      tone(1047, 0.55, 'sine', 0.26, 0.54);
    },
    lose() {
      tone(330, 0.3, 'sine', 0.22);
      tone(247, 0.35, 'sine', 0.22, 0.28);
      tone(165, 0.6, 'sine', 0.2, 0.6);
    },
  };
}
