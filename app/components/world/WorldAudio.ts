export type WorldMusicTrack = "sunset-drive" | "neon-coast" | "open-road";

const TRACKS: Record<WorldMusicTrack, { bpm: number; notes: number[]; bass: number[]; wave: OscillatorType }> = {
  "sunset-drive": { bpm: 104, notes: [60, 64, 67, 72, 69, 67, 64, 62, 60, 64, 67, 74, 72, 67, 64, 62], bass: [36, 43, 40, 35], wave: "triangle" },
  "neon-coast": { bpm: 118, notes: [64, 67, 71, 76, 74, 71, 67, 69, 64, 67, 73, 76, 73, 69, 67, 62], bass: [40, 47, 43, 38], wave: "sine" },
  "open-road": { bpm: 92, notes: [57, 60, 64, 67, 69, 67, 64, 60, 55, 59, 62, 67, 64, 62, 59, 55], bass: [33, 40, 36, 31], wave: "triangle" },
};

export type WorldAudio = {
  resume: () => Promise<void>;
  setEngine: (speed: number, throttle: number, active: boolean) => void;
  playTrack: (track: WorldMusicTrack) => void;
  stopMusic: () => void;
  setMusicVolume: (volume: number) => void;
  setEngineVolume: (volume: number) => void;
  dispose: () => void;
};

export function createWorldAudio(): WorldAudio {
  const context = new AudioContext();
  const master = context.createGain();
  const engineGain = context.createGain();
  const musicGain = context.createGain();
  const engineFilter = context.createBiquadFilter();
  const engineLow = context.createOscillator();
  const engineHigh = context.createOscillator();

  master.gain.value = 0.8;
  engineGain.gain.value = 0;
  musicGain.gain.value = 0.42;
  engineFilter.type = "lowpass";
  engineFilter.frequency.value = 520;
  engineLow.type = "sawtooth";
  engineHigh.type = "triangle";
  engineLow.frequency.value = 42;
  engineHigh.frequency.value = 84;
  engineLow.connect(engineFilter);
  engineHigh.connect(engineFilter);
  engineFilter.connect(engineGain);
  engineGain.connect(master);
  musicGain.connect(master);
  master.connect(context.destination);
  engineLow.start();
  engineHigh.start();

  let musicTimer: ReturnType<typeof setInterval> | null = null;
  let activeTrack: WorldMusicTrack | null = null;
  let engineVolumeLevel = 0.75;
  let engineActive = false;
  let engineSpeed = 0;
  let engineThrottle = 0;
  const updateEngineLevel = () => {
    const level = engineActive ? (0.055 + Math.min(36, Math.abs(engineSpeed)) * 0.0025 + Math.max(0, engineThrottle) * 0.012) * engineVolumeLevel : 0;
    engineGain.gain.setTargetAtTime(level, context.currentTime, 0.12);
  };
  let noteIndex = 0;
  let nextNoteTime = 0;
  const musicNodes = new Set<OscillatorNode>();

  const scheduleTone = (frequency: number, at: number, duration: number, wave: OscillatorType, volume: number, destination = musicGain) => {
    const oscillator = context.createOscillator();
    const envelope = context.createGain();
    oscillator.type = wave;
    oscillator.frequency.setValueAtTime(frequency, at);
    envelope.gain.setValueAtTime(0.0001, at);
    envelope.gain.exponentialRampToValueAtTime(Math.max(0.0002, volume), at + 0.025);
    envelope.gain.exponentialRampToValueAtTime(0.0001, at + duration);
    oscillator.connect(envelope);
    envelope.connect(destination);
    musicNodes.add(oscillator);
    oscillator.onended = () => {
      musicNodes.delete(oscillator);
      oscillator.disconnect();
      envelope.disconnect();
    };
    oscillator.start(at);
    oscillator.stop(at + duration + 0.04);
  };

  const stopMusic = () => {
    if (musicTimer) clearInterval(musicTimer);
    musicTimer = null;
    activeTrack = null;
    musicNodes.forEach((node) => {
      try { node.stop(); } catch { /* already stopped */ }
    });
    musicNodes.clear();
  };

  const playTrack = (track: WorldMusicTrack) => {
    if (activeTrack === track && musicTimer) return;
    stopMusic();
    activeTrack = track;
    noteIndex = 0;
    nextNoteTime = context.currentTime + 0.08;
    const config = TRACKS[track];
    const beat = 60 / config.bpm;
    const scheduleAhead = () => {
      if (!activeTrack) return;
      while (nextNoteTime < context.currentTime + 0.22) {
        const note = config.notes[noteIndex % config.notes.length];
        const bass = config.bass[Math.floor(noteIndex / 4) % config.bass.length];
        const melodyFrequency = 440 * Math.pow(2, (note - 69) / 12);
        const bassFrequency = 440 * Math.pow(2, (bass - 69) / 12);
        scheduleTone(melodyFrequency, nextNoteTime, beat * 0.78, config.wave, 0.105);
        if (noteIndex % 2 === 0) scheduleTone(bassFrequency, nextNoteTime, beat * 1.7, "sine", 0.12);
        if (noteIndex % 4 === 0) {
          scheduleTone(melodyFrequency * 2, nextNoteTime, beat * 0.42, "sine", 0.035);
        }
        noteIndex++;
        nextNoteTime += beat / 2;
      }
    };
    scheduleAhead();
    musicTimer = setInterval(scheduleAhead, 90);
  };

  return {
    resume: async () => {
      if (context.state !== "running") await context.resume();
    },
    setEngine: (speed, throttle, active) => {
      engineSpeed = speed;
      engineThrottle = throttle;
      engineActive = active;
      const safeSpeed = Math.max(0, Math.min(36, Math.abs(speed)));
      const rpm = 42 + safeSpeed * 3.1 + Math.max(0, throttle) * 17;
      const now = context.currentTime;
      engineLow.frequency.setTargetAtTime(rpm, now, 0.075);
      engineHigh.frequency.setTargetAtTime(rpm * 2.04, now, 0.075);
      engineFilter.frequency.setTargetAtTime(360 + safeSpeed * 42, now, 0.09);
      updateEngineLevel();
    },
    playTrack,
    stopMusic,
    setMusicVolume: (volume) => musicGain.gain.setTargetAtTime(Math.max(0, Math.min(1, volume)) * 0.42, context.currentTime, 0.04),
    setEngineVolume: (volume) => { engineVolumeLevel = Math.max(0, Math.min(1, volume)); updateEngineLevel(); },
    dispose: () => {
      stopMusic();
      try { engineLow.stop(); engineHigh.stop(); } catch { /* already stopped */ }
      void context.close();
    },
  };
}
