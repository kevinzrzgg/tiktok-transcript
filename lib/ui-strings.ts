// The words the site's own code writes, in every language the site serves.
//
// Page copy lives in content/*.json. Everything else a visitor reads comes
// from here: a tool's labels, buttons, placeholders, progress and result
// states, error messages and their fixes, aria-labels, the header's and the
// footer's own words. A component never writes a sentence inline.
//
// A page (a server component) passes `uiStringsFor(language)` to its "use
// client" tool as a prop. This module imports nothing, so a client component
// that does import it ships only these strings, never lib/site-config.json.

/** Every string the site's code uses, in the primary language. */
const primary = {
  // header and footer
  menuOpen: "Open menu",
  menuClose: "Close menu",
  skipToContent: "Skip to content",
  // transcript tool: input
  toolChooseFile: "Choose file",
  toolChangeFile: "Choose another file",
  toolDropHint: "or drop it here",
  toolDropTitle: "Drop the video here",
  toolFilePicker: "Choose a video file to transcribe",
  toolHintFree: "Free, no sign-up. Transcribed on your own device.",
  resultSearch: "Search transcript",
  resultEmpty: "Your transcript will appear here, timestamped line by line.",
  resultNoMatch: "No line matches that search.",
  toolMoreLabel: "More options",
  toolMoreBody: "",
  toolMoreProA: "Cloud minutes on a stronger model are part of Pro — see",
  toolMoreLink: "Pricing",
  toolFormats: "MP4, MOV, WebM, M4A or WAV, up to 1 GB and 10 minutes",
  toolFileNamed: "{name}, {size}",
  // transcript tool: primary
  toolStart: "Transcribe video",
  toolStartWaiting: "Choose a video first",
  toolCancel: "Cancel",
  toolAgain: "Transcribe another",
  // transcript tool: working
  stageDecoding: "Reading your file",
  stageLoading: "Loading the speech model (about 70 MB, once)",
  stageTranscribing: "Listening and writing",
  elapsed: "{time} elapsed",
  // transcript tool: result
  resultTitle: "Transcript",
  // /tiktok-script-extractor: that page's own wording for the shared tool's
  // result heading and export section, naming the timestamped text and the
  // TXT/SRT/VTT downloads instead of the generic labels
  extractorResultTitle: "Your script, timestamped and ready to copy",
  extractorMoreLabel: "Save the script as TXT, SRT or VTT",
  extractorMoreBody: "Not sure which to pick? TXT is the script alone for reading and quoting, SRT carries the timestamps into a subtitle editor, and VTT does the same job for a web player.",
  resultSummary: "{lines} lines, {duration} of speech",
  noSpeech: "No speech was detected",
  toolCopy: "Copy text",
  toolCopied: "Copied",
  toolDownloadTxt: "Download TXT",
  toolDownloadSrt: "Download SRT",
  toolDownloadVtt: "Download VTT",
  playerPlay: "Play",
  playerPause: "Pause",
  playerSeek: "Seek in the recording",
  jumpToLine: "Play from {time}",
  // transcript tool: errors
  errorGeneric: "Something went wrong. Try the file again.",
  errorCancelled: "Cancelled. Your file never left this device.",
  errorBadFile: "Upload an MP4, MOV, WebM, M4A or WAV file",
  errorEmpty: "Choose a non-empty file no larger than 1 GB",
  errorTooLong: "Use a recording of at most 10 minutes",
  errorLimits: "This file is too long or has too many sound channels. Use a clip of at most 10 minutes.",
  errorTimings: "We couldn't produce complete timings for this clip. Try another recording.",
  timingsEstimated: "These are the words we heard. Their exact timings could not be verified, so the times shown are estimates; check caption files before publishing.",
  // header, footer and home page chrome
  brandName: "Tiktok Transcript",
  railCaption: "The clip is saved in the TikTok app first, then dropped on the tool.",
  railImageAlt: "A hand holding a phone showing a vertical TikTok video, just saved from the app",
  sampleTitle: "What the result looks like",
  closingAction: "Transcribe my video",
  account: "Account",
  planLabel: "Plan: {plan}",
  faqTitle: "Questions",
  // contact form
  contactEmail: "Your email, for the reply",
  contactMessage: "Your message",
  contactSend: "Send message",
  contactSending: "Sending",
  contactSent: "Your message was stored. You will get a reply at the email you gave.",
  contactFailed: "Your message was not sent. Check your connection and try again.",
  // pricing
  pricingFree: "Free",
  pricingPaused: "Paid plans are not open for purchase right now. The free tool on this site keeps working.",
  planComingSoon: "Coming soon",
  planChoose: "Choose",
  planChoosePack: "Buy 120 minutes",
  planFree: "Start free",
  planPopular: "Most popular",
  planMonthly: "Monthly",
  planYearly: "Yearly",
  planOnce: "One-time",
  planMinutesMonth: "{minutes} cloud audio minutes a month",
  planMinutesOnce: "{minutes} cloud audio minutes that never expire",
  planPerMinute: "{price} a video minute",
  closingLineOwn: "The tool above reads a saved clip on your own device: drop the file in and the words come back as text you can copy.",
  closingLineHome: "The tool on the home page reads a saved clip on your own device: drop the file in and the words come back as text you can copy.",
} satisfies Record<string, string>;

export type UiStringKey = keyof typeof primary;
export type UiStrings = Record<UiStringKey, string>;

/** Each secondary language, keyed by its locale code. A key left out shows
 * the primary text. */
const translations: Record<string, Partial<UiStrings>> = {};

/** The strings of one language, the primary text filling any key it lacks. */
export function uiStringsFor(language: string): UiStrings {
  const code = (language || "").trim().toLowerCase();
  const own = translations[code] ?? translations[code.split("-")[0]] ?? {};
  return { ...primary, ...own } as UiStrings;
}

/** Fill "{name}" slots: formatMessage(t.playerError, { limit: "50 MB" }). */
export function formatMessage(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (slot, name: string) => (name in values ? String(values[name]) : slot));
}

/** A price in its own currency, as this language writes it. */
export function formatPrice(amount: number, currency: string, language: string): string {
  return new Intl.NumberFormat(language || "en", { style: "currency", currency }).format(amount);
}
