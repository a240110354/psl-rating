// Every word the site's own code writes for a visitor comes from here, by key.
// Pages pass uiStringsFor(language) to client tools as props; a client component
// never imports lib/site-config. Approved page copy lives in content/*.json —
// these are only the tool's own states, controls and chrome words.

export type UiStrings = typeof en;

export const en = {
  // Chrome
  skipToContent: "Skip to content",
  menuOpen: "Open menu",
  menuClose: "Close menu",
  brandName: "Psl Rating",
  headerCta: "Rate my photo",
  privacyPolicyLink: "privacy policy",
  backHome: "Back to the rating tool",

  // The rating tool
  toolLabel: "PSL face rating tool",
  fileLabel: "Your photo",
  choosePhoto: "Choose photo",
  rechoosePhoto: "Choose a different photo",
  dragHere: "Drop it here to rate it.",
  dropHint: "One clear, front-facing photo. JPG, PNG or WebP. For scoring, we send face landmarks and image dimensions to our server, not your photo.",
  rateReady: "Rate my photo",
  rateNotReady: "Add a photo to rate",
  stageLoadModel: "Loading the face model (about 18 MB, first run only)…",
  stageScore: "Calculating your score from face landmarks…",
  errorUnavailable: "Scoring is temporarily unavailable. Please try again later.",
  errorScore: "We couldn’t get a score. Check your connection and try again with a clear, front-facing photo.",
  stageDetect: "Detecting the face and measuring proportions…",

  // Result card
  viewJson: "View JSON data",
  scoreTitle: "Your PSL score",
  scoreOutOf: "out of 8",
  tierLabel: "Tier",
  dimensionTitle: "What went into the score",
  measurementTitle: "The measurements behind it",
  subScores: {
    symmetry: "Facial symmetry",
    facialThirds: "Facial thirds",
    eyeArea: "Eye area",
    jawline: "Jawline",
    midface: "Midface ratio",
  },
  measurements: {
    faceWidth: "Face width",
    faceHeight: "Face height",
    symmetryIndex: "Symmetry index",
    thirds: "Thirds (upper / mid / lower)",
    interocular: "Interocular distance",
    canthalTilt: "Canthal tilt",
    eyeOpenness: "Eye openness",
    jawToCheek: "Jaw-to-cheek width",
    midfaceRatio: "Midface ratio",
  },
  downloadJson: "Download report (JSON)",
  resultNote: "How your photo is handled: see the",
  sampleNote: "Sample photo — a public-domain portrait, run through the same tool.",

  // Errors (the no-face message carries the words "no face" and never "score")
  errorNoFace:
    "We found no face in this photo. Use a clear, front-facing photo with one face and try again.",
  errorUnsupported: "That file type isn't supported. Use a JPG, PNG or WebP photo.",
  errorTooLarge: "That photo is over 10 MB. Choose a smaller one or compress it first.",
  errorModel: "The face model didn't load. Check your connection and try again.",
  errorTryAnother: "Choose a different photo",

  // Sample photo
  trySample: "Try a sample photo",
  sampleLoading: "Fetching the sample photo…",
  backToMine: "Back to my photo",

  // Written Full Report (server route, metered — one free each day)
  reportTitle: "Written Full Report",
  reportIntro:
    "Send this photo and its measurements to our server for a breakdown and photo tips. One free written report per day when available.",
  reportButton: "Get the written Full Report",
  reportWorking: "Writing your report… this can take up to a minute.",
  reportQuota: "That's today's written report used. Yours resets tomorrow (UTC).",
  reportBusy: "The report writer is busy right now. Try again in a minute.",
  reportNotConnected:
    "The written report isn't connected yet — the site's model isn't set up on the operator's side. Your PSL score above is not affected.",
  reportError: "The report didn't come through. Your score is safe — try again in a minute.",
  reportIdLabel: "Report",
  retry: "Try again",

  // Contact form
  contactEmailLabel: "Your email",
  contactMessageLabel: "Your message",
  contactSend: "Send message",
  contactSending: "Sending…",
  contactSent: "Thanks — your message is stored. We reply by email.",
  contactFailed: "That didn't go through. Please try again.",
  contactInvalid: "Add your email and a short message first.",
  pricingCloseTitle: "Start with the free score",
  pricingCloseLine: "Compare photos with the same five measurements. No account required.",
  contactCloseTitle: "Score a face first",
  contactCloseLine: "Try another angle and compare the two sets of measurements.",
} as const;

const strings: Record<string, UiStrings> = { en };

export function uiStringsFor(language: string): UiStrings {
  return strings[language] ?? en;
}
