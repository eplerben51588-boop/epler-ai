import { createStoryboard, storyboardCsv } from "./media-storyboard-core.js";

(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const script = $("storyboard-script"), list = $("storyboard-scenes");
  let scenes = [];
  const download = (blob, name) => {
    const url = URL.createObjectURL(blob), a = document.createElement("a");
    a.href = url; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1500);
  };
  function render() {
    list.replaceChildren();
    scenes.forEach((scene, index) => {
      const card = document.createElement("article"); card.className = "scene";
      const heading = document.createElement("h4"); heading.textContent = "Scene " + (index + 1) + " · " + scene.duration + " sec";
      const narration = document.createElement("textarea"); narration.rows = 2; narration.maxLength = 1000; narration.value = scene.narration; narration.setAttribute("aria-label", "Scene narration");
      narration.addEventListener("input", () => { scene.narration = narration.value; });
      const visual = document.createElement("textarea"); visual.rows = 2; visual.maxLength = 600; visual.value = scene.visual; visual.setAttribute("aria-label", "Visual direction");
      visual.addEventListener("input", () => { scene.visual = visual.value; });
      const controls = document.createElement("div"); controls.className = "two";
      const durationLabel = document.createElement("label"); durationLabel.textContent = "Duration (seconds)";
      const duration = document.createElement("input"); duration.type = "number"; duration.min = "1"; duration.max = "30"; duration.value = scene.duration;
      duration.addEventListener("change", () => { scene.duration = Math.max(1, Math.min(30, Number(duration.value) || 1)); duration.value = scene.duration; heading.textContent = "Scene " + (index + 1) + " · " + scene.duration + " sec"; });
      durationLabel.append(duration);
      const shotLabel = document.createElement("label"); shotLabel.textContent = "Shot type";
      const shot = document.createElement("select");
      ["Opening hook / bold close-up","Wide establishing shot","Medium human-centered shot","Product macro / close-up","Overhead demonstration / detail","Medium cinematic shot","Close-up reaction","Screen / interface capture"].forEach(value => { const option = document.createElement("option"); option.value = value; option.textContent = value; shot.append(option); });
      shot.value = scene.shot; shot.addEventListener("change", () => { scene.shot = shot.value; }); shotLabel.append(shot);
      const transitionLabel = document.createElement("label"); transitionLabel.textContent = "Transition";
      const transition = document.createElement("select");
      ["Cut","Fade in","Crossfade","Wipe"].forEach(value => { const option = document.createElement("option"); option.value = value; option.textContent = value; transition.append(option); });
      transition.value = scene.transition; transition.addEventListener("change", () => { scene.transition = transition.value; }); transitionLabel.append(transition);
      controls.append(durationLabel, shotLabel, transitionLabel);
      const actions = document.createElement("div"); actions.className = "actions";
      [["↑ Move up", () => { if(index>0){[scenes[index-1],scenes[index]]=[scenes[index],scenes[index-1]];render();} }],
       ["↓ Move down", () => { if(index<scenes.length-1){[scenes[index+1],scenes[index]]=[scenes[index],scenes[index+1]];render();} }],
       ["Remove", () => { scenes.splice(index,1);render(); }]].forEach(([label,fn]) => { const button=document.createElement("button");button.type="button";button.className="secondary";button.textContent=label;button.addEventListener("click",fn);actions.append(button); });
      card.append(heading, document.createTextNode("Narration"), narration, document.createTextNode("Visual direction"), visual, controls, actions);
      list.append(card);
    });
    $("storyboard-count").textContent = scenes.length + " scene(s) · " + scenes.reduce((sum, item) => sum + item.duration, 0) + " seconds total.";
    $("storyboard-export-json").disabled = !scenes.length;
    $("storyboard-export-csv").disabled = !scenes.length;
  }
  $("storyboard-generate").addEventListener("click", () => {
    const value = script.value.trim();
    if (!value || value.length > 5000) { $("storyboard-status").textContent = "Enter a script from 1 to 5,000 characters."; return; }
    scenes = createStoryboard(value);
    render();
    $("storyboard-status").textContent = "Created a rule-based draft locally. It is not generative AI; review every scene, shot, and factual claim.";
  });
  $("storyboard-export-json").addEventListener("click", () => download(new Blob([JSON.stringify({version:1,source:"local-rule-based-draft",scenes},null,2)],{type:"application/json"}),"epler-storyboard.json"));
  $("storyboard-export-csv").addEventListener("click", () => download(new Blob([storyboardCsv(scenes)],{type:"text/csv;charset=utf-8"}),"epler-storyboard.csv"));
})();
