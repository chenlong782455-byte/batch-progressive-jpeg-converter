export type UiStrings = {
  chooseFiles: string;
  dropHint: string;
  encodingLabel: string;
  progressive: string;
  baseline: string;
  primaryEmpty: string;
  primaryReady: string;
  primaryWorking: string;
  privacyHint: string;
  moreOptions: string;
  fewerOptions: string;
  qualityLabel: string;
  backgroundLabel: string;
  sampleButton: string;
  clearQueue: string;
  downloadZip: string;
  downloadFile: string;
  statusPass: string;
  statusSkip: string;
  statusFail: string;
  statusPending: string;
  statusRunning: string;
  counts: string;
  progressLine: string;
  eta: string;
  largeBatch: string;
  largePixels: string;
  notLossless: string;
  zipNote: string;
  queueEmpty: string;
  fileError: string;
  verified: string;
  toEncode: string;
  bytesDelta: string;
  advancedNote: string;
  stayHere: string;
  menuOpen: string;
  menuClose: string;
  skipToContent: string;
  contactSend: string;
  contactSending: string;
  contactStored: string;
  contactFailed: string;
  contactEmail: string;
  contactMessage: string;
};

const en: UiStrings = {
  chooseFiles: "Choose files",
  dropHint: "JPEG, PNG, and WebP. Nothing is uploaded.",
  encodingLabel: "Encoding",
  progressive: "Progressive JPEG",
  baseline: "Baseline JPEG",
  primaryEmpty: "Add JPEG, PNG, or WebP",
  primaryReady: "Convert batch",
  primaryWorking: "Checking files",
  privacyHint: "Pictures stay in this browser. Nothing is uploaded.",
  moreOptions: "More options",
  fewerOptions: "Fewer options",
  qualityLabel: "JPEG quality",
  backgroundLabel: "Background for transparency",
  sampleButton: "Try the Golden Gate sample",
  clearQueue: "Clear queue",
  downloadZip: "Download passed files",
  downloadFile: "Download",
  statusPass: "Passed",
  statusSkip: "Skipped",
  statusFail: "Failed",
  statusPending: "Waiting",
  statusRunning: "Checking",
  counts: "{pass} passed, {skip} skipped, {fail} failed",
  progressLine: "Checking file {n} of {total}",
  eta: "About {s} left",
  largeBatch: "More than 30 pictures. The batch still runs. A large queue takes longer in this tab.",
  largePixels: "One picture is over about 4 million pixels. It still converts. It may take longer.",
  notLossless: "A scan change re-encodes the picture. This is not a lossless rearrangement of coefficients.",
  zipNote: "The zip holds {n} files that passed, plus a text list.",
  queueEmpty: "No pictures yet.",
  fileError: "Not a JPEG, PNG, or WebP",
  verified: "Verified",
  toEncode: "To encode",
  bytesDelta: "Byte change",
  advancedNote: "Quality and background apply only when a file is re-encoded.",
  stayHere: "Pictures are not uploaded.",
  menuOpen: "Open menu",
  menuClose: "Close menu",
  skipToContent: "Skip to content",
  contactSend: "Send message",
  contactSending: "Sending…",
  contactStored: "Message stored. We will reply to the email you gave.",
  contactFailed: "The message was not stored. Try again.",
  contactEmail: "Email for the reply",
  contactMessage: "Message",
};

export function uiStringsFor(_language: string): UiStrings {
  return en;
}
