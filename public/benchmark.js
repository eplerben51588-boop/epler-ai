const statusBox = document.getElementById("status");
const runButton = document.getElementById("run");
const refreshButton = document.getElementById("refresh");
const liveButton = document.getElementById("live");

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
