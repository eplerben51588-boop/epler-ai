export function splitSentences(text) {
  return String(text || "").replace(/\s+/g, " ").trim().match(/[^.!?。！？]+[.!?。！？]?/g)?.map(part => part.trim()).filter(Boolean) || [];
}

export function buildSubtitleCues(text, wordsPerMinute = 145) {
  const sentences = splitSentences(text);
  let cursor = 0;
  return sentences.map((sentence, index) => {
    const words = sentence.split(/\s+/).filter(Boolean).length;
    const duration = Math.max(1.6, Math.min(8, (words / Math.max(80, wordsPerMinute)) * 60 + 0.35));
    const cue = { index: index + 1, start: cursor, end: cursor + duration, text: sentence };
    cursor += duration + 0.18;
    return cue;
  });
}

function stamp(seconds, decimal = ",") {
  const ms = Math.max(0, Math.round(seconds * 1000));
  const hours = Math.floor(ms / 3600000);
  const minutes = Math.floor((ms % 3600000) / 60000);
  const secs = Math.floor((ms % 60000) / 1000);
  const millis = ms % 1000;
  return String(hours).padStart(2, "0") + ":" + String(minutes).padStart(2, "0") + ":" + String(secs).padStart(2, "0") + decimal + String(millis).padStart(3, "0");
}

export function formatSrt(cues) {
  return cues.map(cue => cue.index + "\n" + stamp(cue.start) + " --> " + stamp(cue.end) + "\n" + cue.text + "\n").join("\n");
}

export function formatVtt(cues) {
  return "WEBVTT\n\n" + cues.map(cue => stamp(cue.start, ".") + " --> " + stamp(cue.end, ".") + "\n" + cue.text + "\n").join("\n");
}
