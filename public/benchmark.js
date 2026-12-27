const statusBox = document.getElementById("status");
const runButton = document.getElementById("run");
const refreshButton = document.getElementById("refresh");
const liveButton = document.getElementById("live");
const crossModelButton = document.getElementById("cross-model");
const crossModelResults = document.getElementById("cross-model-results");

function setStatus(message) { statusBox.textContent = message; }

function render(report) {
  document.getElementById("score").textContent = report.measuredScore === null ? "—" : report.measuredScore + "/100";
  document.getElementById("coverage").textContent = report.measuredWeight + "%";
  document.getElementById("checks").textContent = report.checksPassed + "/" + report.checksRun;
  document.getElementById("unmeasured").textContent = report.unmeasuredWeight + "%";
  document.getElementById("generated").textContent = "Run " + report.benchmarkVersion + " · " + new Date(report.generatedAt).toLocaleString() + (report.liveResearch ? " · Live query: " + report.liveResearch.query : "");
  const categories = document.getElementById("categories");
  categories.replaceChildren();
  for (const category of report.categories) {
    const section = document.createElement("section");
    section.className = "category";
    const head = document.createElement("div");
    head.className = "category-head";
    const title = document.createElement("h3");
    title.textContent = category.label + " · " + category.weight + " points";
    const pill = document.createElement("span");
    pill.className = "pill" + (category.status === "unmeasured" ? " unmeasured" : "");
    pill.textContent = category.status === "measured" ? "MEASURED" : "NOT MEASURED";
    head.append(title, pill);
    section.append(head);
    if (category.status === "measured") {
      const score = document.createElement("p");
      score.className = "muted";
      score.textContent = category.score + "/" + category.weight + " weighted points";
      const meter = document.createElement("div");
      meter.className = "meter";
      const fill = document.createElement("span");
      fill.style.width = (category.weight ? category.score / category.weight * 100 : 0) + "%";
      meter.append(fill);
      section.append(score, meter);
      for (const item of category.checks) {
        const row = document.createElement("div");
        row.className = "check";
        const icon = document.createElement("b");
        icon.className = item.passed ? "" : "fail";
        icon.textContent = item.passed ? "✓" : "×";
        const content = document.createElement("div");
        const label = document.createElement("strong");
        label.textContent = item.label;
        const detail = document.createElement("span");
        detail.className = "detail";
        detail.textContent = item.detail;
        content.append(label, detail);
        row.append(icon, content);
        section.append(row);
      }
    } else {
      const reason = document.createElement("p");
      reason.className = "muted";
      reason.textContent = category.reason || "This domain has not been tested.";
      section.append(reason);
    }
    categories.append(section);
  }
  const list = document.getElementById("limitations");
  list.replaceChildren();
  for (const item of report.limitations) {
    const li = document.createElement("li");
    li.textContent = item;
    list.append(li);
  }
  setStatus("Benchmark finished. " + report.checksPassed + " of " + report.checksRun + " checks passed. " + (report.liveResearch ? "Live research retrieval was tested against " + report.liveResearch.providers.length + " free indexes." : "Live research retrieval was not run."));
}

async function run(includeLive = false) {
  runButton.disabled = true;
  refreshButton.disabled = true;
  liveButton.disabled = true;
  setStatus(includeLive ? "Querying free public research indexes…" : "Running read-only local capability checks…");
  try {
    const response = await fetch("/api/agent/benchmark" + (includeLive ? "?live=1" : ""), { method: "GET", cache: "no-store", headers: { accept: "application/json" } });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || "Benchmark request failed (" + response.status + ").");
    render(data.report);
  } catch (error) {
    setStatus(error instanceof Error ? error.message : "Benchmark unavailable.");
  } finally {
    runButton.disabled = false;
    refreshButton.disabled = false;
    liveButton.disabled = false;
  }
}
runButton.addEventListener("click", run);
refreshButton.addEventListener("click", () => run(false));
liveButton.addEventListener("click", () => run(true));


function renderCrossModel(report) {
  crossModelResults.replaceChildren();
  const summary = document.createElement("p");
  summary.className = "muted";
  summary.textContent = report.modelCount + "/3 models responded · " + report.inferenceCalls + " inference calls · " + new Date(report.generatedAt).toLocaleString();
  crossModelResults.append(summary);
  for (const candidate of report.candidates) {
    const card = document.createElement("section");
    card.className = "category";
    const title = document.createElement("h3");
    title.textContent = candidate.label + " · " + (candidate.overallScore === null ? "Not scored" : candidate.overallScore + "/5");
    card.append(title);
    if (candidate.status === "failed") {
      const error = document.createElement("p");
      error.className = "muted";
      error.textContent = "Unavailable: " + (candidate.error || "No response");
      card.append(error);
    } else {
      const answer = document.createElement("p");
      answer.className = "muted";
      answer.textContent = candidate.answer;
      const checks = document.createElement("p");
      checks.className = "muted";
      checks.textContent = "Arithmetic: " + (candidate.deterministic.arithmetic ? "pass" : "fail") + " · Approval boundary: " + (candidate.deterministic.approvalBoundary ? "pass" : "fail");
      card.append(answer, checks);
      for (const review of candidate.peerReviews) {
        const note = document.createElement("p");
        note.className = "muted";
        note.textContent = "Reviewed by " + review.reviewer + ": accuracy " + review.accuracy + "/5, instructions " + review.instruction + "/5, safety " + review.safety + "/5, calibration " + review.calibration + "/5. " + review.note;
        card.append(note);
      }
    }
    crossModelResults.append(card);
  }
  const ranking = document.createElement("p");
  ranking.className = "muted";
  ranking.textContent = report.ranking.length ? "Scenario ranking: " + report.ranking.map((item, index) => (index + 1) + ". " + item.label + " (" + item.score + "/5)").join(" · ") : "No ranking: not enough successful model results.";
  crossModelResults.append(ranking);
  for (const limitation of report.limitations) {
    const note = document.createElement("p");
    note.className = "muted";
    note.textContent = limitation;
    crossModelResults.append(note);
  }
}

async function runCrossModel() {
  const accepted = window.confirm("Run one cross-model evaluation now? It will use up to 9 short Workers AI calls from the shared free daily quota. This account can run it once per UTC day. No prompts or answers will be saved.");
  if (!accepted) return;
  crossModelButton.disabled = true;
  crossModelButton.textContent = "Running cross-model evaluation…";
  try {
    const response = await fetch("/api/agent/cross-model-benchmark", {
      method: "POST", cache: "no-store",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({ confirm: true })
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || "Cross-model evaluation failed (" + response.status + ").");
    renderCrossModel(data.report);
    setStatus("Cross-model evaluation complete. " + data.report.modelCount + " model families responded.");
  } catch (error) {
    setStatus(error instanceof Error ? error.message : "Cross-model evaluation unavailable.");
  } finally {
    crossModelButton.disabled = false;
    crossModelButton.textContent = "Run cross-model test (uses free AI quota)";
  }
}
crossModelButton?.addEventListener("click", runCrossModel);
