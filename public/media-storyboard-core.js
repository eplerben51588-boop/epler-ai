export function createStoryboard(script) {
  const sentences = String(script || "").replace(/\s+/g, " ").trim()
    .match(/[^.!?。！？]+[.!?。！？]?/g)?.map(value => value.trim()).filter(Boolean) || [];
  return sentences.slice(0, 30).map((text, index) => {
    const lower = text.toLowerCase();
    let shot = "Medium cinematic shot";
    if (index === 0) shot = "Opening hook / bold close-up";
    else if (/step|how to|first|next|then|process|use|apply|make|build/.test(lower)) shot = "Overhead demonstration / detail";
    else if (/place|city|street|travel|store|shop|home|room|beach|mountain/.test(lower)) shot = "Wide establishing shot";
    else if (/face|person|customer|people|story|feel|you|we|I /.test(lower)) shot = "Medium human-centered shot";
    else if (/product|feature|quality|design|texture|material|device/.test(lower)) shot = "Product macro / close-up";
    const words = text.split(/\s+/).filter(Boolean).length;
    const duration = Math.max(3, Math.min(8, Math.round(words / 2.5)));
    const transition = index === 0 ? "Fade in" : (index % 3 === 0 ? "Crossfade" : "Cut");
    return {
      id: index + 1,
      duration,
      narration: text,
      shot,
      visual: "Show: " + text.replace(/[.!?。！？]+$/, "") + ". Keep visuals factual and consistent with approved source material.",
      transition
    };
  });
}

export function storyboardCsv(scenes) {
  const quote = value => '"' + String(value ?? "").replace(/"/g, '""') + '"';
  return ["Scene,Duration seconds,Narration,Shot,Visual direction,Transition",
    ...scenes.map(scene => [scene.id, scene.duration, scene.narration, scene.shot, scene.visual, scene.transition].map(quote).join(","))].join("\n");
}
