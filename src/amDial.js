// Receiver sweep printed on the RC-1091 reproduction rear plate.
// North American standard AM carrier centers in this radio's era: 540–1600 kHz, 10 kHz apart.
export const AM_MIN_KHZ = 525;
export const AM_MAX_KHZ = 1605;
export const FIRST_AM_CHANNEL_KHZ = 540;
export const LAST_AM_CHANNEL_KHZ = 1600;
export const AM_CHANNEL_STEP_KHZ = 10;
export const AM_DIAL_LABELS = [540, 600, 700, 800, 900, 1000, 1100, 1200, 1300, 1400, 1500, 1600];

export function clampFrequency(freq) {
  return Math.max(AM_MIN_KHZ, Math.min(AM_MAX_KHZ, freq));
}

export function frequencyPosition(freq) {
  return (clampFrequency(freq) - AM_MIN_KHZ) / (AM_MAX_KHZ - AM_MIN_KHZ);
}

// Same map for drum artwork and mesh rotation: the chosen channel sits at the fixed pointer.
export function frequencyToDrumU(freq) {
  return 0.86 - frequencyPosition(freq) * 0.72;
}
