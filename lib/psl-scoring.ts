// PSL scoring from MediaPipe FaceLandmarker landmarks (478 points, iris
// refinement included). Pure math, no DOM: the client tool detects the face
// in the visitor's browser and hands the normalized landmarks here.
//
// The five sub-scores are the ones the report publishes (0–100 ints); the
// headline score is their mean mapped onto the published 0–8 PSL scale, and
// the tier comes from the site's own published scale overview (content/home.json,
// scale-overview: True Adam/Eve 7.75–8, Chad/Stacy 6.5–7.75, Chadlite 6–6.5,
// HTN/HTB 5–6, MTN 3.5–5, LTN 2–3.5, below 2 very low).

export type Landmark = { x: number; y: number; z?: number };

export type PslSubScores = {
  symmetry: number;
  facialThirds: number;
  eyeArea: number;
  jawline: number;
  midface: number;
};

export type PslMeasurements = {
  faceWidthPx: number;
  faceHeightPx: number;
  symmetryIndex: number;
  thirds: [number, number, number];
  interocularRatio: number;
  canthalTiltDeg: number;
  eyeOpennessRatio: number;
  jawToCheekRatio: number;
  midfaceRatio: number;
};

export type PslReport = {
  score: number;
  tier: string;
  subScores: PslSubScores;
  measurements: PslMeasurements;
};

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

/** A proportion in [lo, hi] as a 5–98 sub-score; the middle of the band lands mid-scale. */
function scale(v: number, lo: number, hi: number): number {
  return clamp(Math.round(((v - lo) / (hi - lo)) * 93) + 5, 5, 98);
}

function dist(a: Landmark, b: Landmark): number {
  const dx = a.x - b.x;
  const dy = (a.y - b.y) * 1; // landmarks are aspect-corrected by the caller's image size
  return Math.hypot(dx, dy);
}

/** Perpendicular distance of a point from the midsagittal axis (through 10 and 152). */
function axisDistance(top: Landmark, chin: Landmark, p: Landmark): number {
  const vx = chin.x - top.x;
  const vy = chin.y - top.y;
  const len = Math.hypot(vx, vy) || 1e-9;
  const cross = (p.x - top.x) * vy - (p.y - top.y) * vx;
  return Math.abs(cross) / len;
}

// Left/right landmark pairs used for the symmetry index.
const SYM_PAIRS: Array<[number, number]> = [
  [33, 263], [133, 362], [159, 386], [145, 374],
  [61, 291], [50, 280], [105, 334], [172, 397],
  [136, 365], [150, 379], [58, 288], [70, 300],
  [132, 361], [207, 427],
];

const TIER_BANDS: Array<{ min: number; tier: string }> = [
  { min: 7.75, tier: "True Adam / True Eve" },
  { min: 6.5, tier: "Chad / Stacy" },
  { min: 6, tier: "Chadlite" },
  { min: 5, tier: "HTN / HTB" },
  { min: 3.5, tier: "MTN" },
  { min: 2, tier: "LTN" },
  { min: 0, tier: "Very low" },
];

export function tierFor(score: number): string {
  const s = clamp(score, 0, 8);
  for (const band of TIER_BANDS) {
    if (s >= band.min) return band.tier;
  }
  return TIER_BANDS[TIER_BANDS.length - 1].tier;
}

/** Turn one face's normalized landmarks (MediaPipe FaceLandmarker output) into a report. */
export function scoreFace(
  lm: Landmark[],
  imageWidth: number,
  imageHeight: number,
): PslReport {
  const top = lm[10];
  const chin = lm[152];
  const cheekL = lm[234];
  const cheekR = lm[454];
  const faceW = dist(cheekL, cheekR);
  const faceH = Math.abs(chin.y - top.y);

  // — Symmetry: paired landmarks against the midsagittal axis —
  let symDelta = 0;
  for (const [li, ri] of SYM_PAIRS) {
    const dl = axisDistance(top, chin, lm[li]);
    const dr = axisDistance(top, chin, lm[ri]);
    symDelta += Math.abs(dl - dr);
  }
  symDelta /= SYM_PAIRS.length;
  const symmetryIndex = clamp(1 - (symDelta / (faceW || 1e-9)) * 4.5, 0.5, 1);
  const symmetry = scale(symmetryIndex, 0.72, 0.97);

  // — Facial thirds: top of forehead → brow line → nose base → chin —
  const browY = (lm[105].y + lm[334].y) / 2;
  const noseY = lm[2].y;
  const t1 = (browY - top.y) / faceH;
  const t2 = (noseY - browY) / faceH;
  const t3 = (chin.y - noseY) / faceH;
  const thirdsIndex = 1 - (Math.abs(t1 - 1 / 3) + Math.abs(t2 - 1 / 3) + Math.abs(t3 - 1 / 3)) * 1.5;
  const facialThirds = scale(thirdsIndex, 0.55, 0.95);

  // — Eye area: how open the eyes sit against their own width —
  const eyeWidthL = dist(lm[33], lm[133]);
  const eyeWidthR = dist(lm[263], lm[362]);
  const eyeWidth = (eyeWidthL + eyeWidthR) / 2 || 1e-9;
  const openL = dist(lm[159], lm[145]);
  const openR = dist(lm[386], lm[374]);
  const eyeOpennessRatio = (openL + openR) / 2 / eyeWidth;
  const eyeArea = scale(eyeOpennessRatio, 0.24, 0.44);

  // — Jawline: bigonial width against the cheek (bizygomatic) width —
  const jawWidth = dist(lm[172], lm[397]);
  const jawToCheekRatio = jawWidth / (faceW || 1e-9);
  const jawline = scale(jawToCheekRatio, 0.78, 0.98);

  // — Midface: eye line to nose base over face height (ideal ≈ 0.27) —
  const hasIris = lm.length > 473 && lm[468] && lm[473];
  const pupilY = hasIris ? (lm[468].y + lm[473].y) / 2 : (lm[159].y + lm[386].y) / 2;
  const pupilDist = hasIris ? dist(lm[468], lm[473]) : dist(
    { x: lm[133].x, y: lm[159].y, z: 0 },
    { x: lm[362].x, y: lm[386].y, z: 0 },
  );
  const midfaceRatio = (noseY - pupilY) / faceH;
  const midface = clamp(Math.round(100 - Math.abs(midfaceRatio - 0.27) * 600), 5, 98);

  // — Measurements kept in the report —
  // Canthal tilt: outer corner higher than inner = positive (screen y grows down).
  const tiltRad = Math.atan2(lm[362].y - lm[263].y, Math.abs(lm[263].x - lm[362].x));
  const canthalTiltDeg = (tiltRad * 180) / Math.PI;

  const subScores: PslSubScores = { symmetry, facialThirds, eyeArea, jawline, midface };
  const mean = (symmetry + facialThirds + eyeArea + jawline + midface) / 5;
  const score = clamp(Math.round((mean / 100) * 8 * 10) / 10, 0, 8);

  return {
    score,
    tier: tierFor(score),
    subScores,
    measurements: {
      faceWidthPx: Math.round(faceW * imageWidth),
      faceHeightPx: Math.round(faceH * imageHeight),
      symmetryIndex: Math.round(symmetryIndex * 1000) / 1000,
      thirds: [Math.round(t1 * 100) / 100, Math.round(t2 * 100) / 100, Math.round(t3 * 100) / 100],
      interocularRatio: Math.round((pupilDist / (faceW || 1e-9)) * 1000) / 1000,
      canthalTiltDeg: Math.round(canthalTiltDeg * 10) / 10,
      eyeOpennessRatio: Math.round(eyeOpennessRatio * 1000) / 1000,
      jawToCheekRatio: Math.round(jawToCheekRatio * 1000) / 1000,
      midfaceRatio: Math.round(midfaceRatio * 1000) / 1000,
    },
  };
}

// pupil distance uses the iris centres when the model emits them (it does:
// face_landmarker.task ships 478 landmarks), else the lid midpoints.
