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


export function parseSubtitleFile(raw) {
  const normalized = String(raw || "").replace(/^\uFEFF/, "").replace(/\r/g, "").trim();
  const blocks = normalized.replace(/^WEBVTT[^\n]*\n/, "").split(/\n\s*\n/);
  const cues = [];
  const parseTime = value => {
    const match = String(value || "").trim().replace(",", ".").match(/^(?:(\d+):)?(\d{2}):(\d{2})\.(\d{1,3})$/);
    if (!match) return null;
    const hours = Number(match[1] || 0), minutes = Number(match[2]), seconds = Number(match[3]);
    if (minutes > 59 || seconds > 59) return null;
    return hours * 3600 + minutes * 60 + seconds + Number("0." + match[4]);
  };
  for (const block of blocks) {
    const lines = block.split("\n");
    const timeLine = lines.find(line => line.includes("-->"));
    if (!timeLine) continue;
    const parts = timeLine.split("-->").map(part => part.trim().split(/\s+/)[0]);
    const start = parseTime(parts[0]), end = parseTime(parts[1]);
    const text = lines.slice(lines.indexOf(timeLine) + 1).join(" ").replace(/<[^>]*>/g, "").trim();
    if (start !== null && end !== null && end > start && text) {
      cues.push({ index: cues.length + 1, start, end, text });
    }
  }
  return cues;
}
