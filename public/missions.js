const form = document.getElementById("mission-form");
const statusBox = document.getElementById("status");
const list = document.getElementById("missions");
const goalInput = document.getElementById("goal");
const stepsInput = document.getElementById("steps");

const blueprints = {
  research: { goal: "Research and produce an evidence-based briefing on [topic]", steps: ["Define the research question, scope, and success criteria", "Find authoritative and recent sources", "Cross-check key claims and record uncertainty", "Synthesize findings, disagreements, and implications", "Prepare a concise report with source links", "Review accuracy, gaps, and next research questions"] },
  build: { goal: "Design and build [project or product]", steps: ["Define users, problem, requirements, and acceptance criteria", "Map architecture, data flows, and security boundaries", "Design the user experience and technical interfaces", "Implement the smallest useful end-to-end version", "Run automated tests and fix defects", "Review accessibility, privacy, performance, and release readiness"] },
  business: { goal: "Find and validate promising opportunities in [market or niche]", steps: ["Define constraints, target market, and available resources", "Scan demand signals, customer pain points, and trends", "Compare competitors and existing alternatives", "Estimate costs, risks, and potential revenue drivers", "Validate the strongest opportunity with low-cost evidence", "Prepare a recommendation with assumptions and confidence levels"] },
  learn: { goal: "Master [skill or subject] through a structured learning sprint", steps: ["Assess current knowledge and define a measurable outcome", "Break the subject into core concepts and prerequisites", "Gather free, reliable learning resources", "Create a daily study and practice schedule", "Complete practical exercises and explain concepts from memory", "Take a final assessment and identify remaining gaps"] },
  content: { goal: "Create a content campaign about [topic] for [audience]", steps: ["Define audience, objective, niche, and platform constraints", "Research audience questions and content angles", "Build a publishing calendar and creative briefs", "Draft scripts, visual directions, and calls to action", "Review factual accuracy, rights, and brand consistency", "Prepare assets and obtain approval before scheduling or publishing"] },
  improve: { goal: "Improve [system or workflow] safely and measurably", steps: ["Capture baseline behavior, performance, and known defects", "Identify bottlenecks and rank improvement opportunities", "Design a small, reversible change with a rollback plan", "Implement the change in an isolated development environment", "Run regression, security, and performance checks", "Compare results with baseline and document the decision"] }
};

function status(message) { statusBox.textContent = message; }

function updateReadiness() {
  const count = stepsInput.value.split("\n").map(value => value.trim()).filter(Boolean).length;
  const hasGoal = goalInput.value.trim().length >= 8;
  const score = Math.min(100, (hasGoal ? 25 : 0) + Math.min(count, 6) * 12.5);
  document.getElementById("step-count").textContent = count + (count === 1 ? " step" : " steps");
  document.getElementById("plan-readiness").textContent = score >= 95 ? "Strong draft — review before saving" : score >= 60 ? "Good structure — refine the details" : "Add a goal and at least 3 steps for a stronger plan";
  document.getElementById("readiness-meter").style.width = score + "%";
}
goalInput.addEventListener("input", updateReadiness);
stepsInput.addEventListener("input", updateReadiness);

document.getElementById("mission-templates").addEventListener("click", event => {
  const button = event.target.closest("[data-template]");
  if (!button) return;
  const blueprint = blueprints[button.dataset.template];
  if (!blueprint) return;
  goalInput.value = blueprint.goal;
  stepsInput.value = blueprint.steps.join("\n");
  updateReadiness();
  goalInput.focus();
  status("Blueprint loaded. Replace the bracketed details, customize the steps, and review before saving.");
});

async function api(path, options = {}) {
  const response = await fetch(path, { ...options, headers: { "content-type": "application/json", ...(options.headers || {}) }, cache: "no-store" });
  let data = {};
  try { data = await response.json(); } catch {}
  if (!response.ok) throw new Error(data.error || "Request failed (" + response.status + ")");
  return data;
}

function makeAction(label, className, handler) {
  const button = document.createElement("button");
  button.type = "button"; button.className = className; button.textContent = label;
  button.addEventListener("click", async () => {
    button.disabled = true;
    try { await handler(); await load(); }
    catch (error) { status(error.message); button.disabled = false; }
  });
  return button;
}

function render(rows) {
  list.replaceChildren();
  const total = rows.length;
  const completed = rows.filter(m => m.status === "completed").length;
  const active = rows.filter(m => m.approvalStatus === "approved" && !["completed", "cancelled", "failed"].includes(m.status)).length;
  document.getElementById("total-count").textContent = total;
  document.getElementById("active-count").textContent = active;
  document.getElementById("completed-count").textContent = completed;
  if (!rows.length) {
    const empty = document.createElement("p"); empty.className = "muted"; empty.textContent = "No saved missions yet. Choose a blueprint or create your first mission above."; list.append(empty); return;
  }
  for (const mission of rows) {
    const card = document.createElement("article"); card.className = "mission";
    const heading = document.createElement("h3"); heading.textContent = mission.goal;
    const meta = document.createElement("div"); meta.className = "tag";
    meta.textContent = "Status: " + mission.status + " · Approval: " + mission.approvalStatus;
    const steps = document.createElement("ol");
    const savedProgress = Array.isArray(mission.progress) ? mission.progress : [];
    const canTrackProgress = mission.approvalStatus === "approved" && !["completed", "cancelled", "failed"].includes(mission.status);
    const progress = (mission.steps || []).map((_, index) => {
      const saved = savedProgress[index];
      return saved && saved.index === index && ["pending", "in_progress", "completed", "skipped"].includes(saved.state) ? { index, state: saved.state } : { index, state: "pending" };
    });
    for (const [index, step] of (mission.steps || []).entries()) {
      const item = document.createElement("li");
      const label = document.createElement("span"); label.textContent = step + " — ";
      const select = document.createElement("select"); select.setAttribute("aria-label", "Progress for step " + (index + 1));
      for (const state of ["pending", "in_progress", "completed", "skipped"]) {
        const option = document.createElement("option"); option.value = state; option.textContent = state.replace("_", " "); select.append(option);
      }
      select.value = progress[index].state; select.disabled = !canTrackProgress;
      item.append(label, select);
      if (canTrackProgress) item.append(makeAction("Prepare / approve", "secondary", async () => {
        const requestedState = select.value;
        if (requestedState === "pending") throw new Error("Choose in progress, completed, or skipped.");
        const prepared = await api("/api/missions/" + mission.missionId + "/actions", { method:"POST", body:JSON.stringify({ stepIndex:index, state:requestedState }) });
        const action = prepared.action;
        const confirmation = "Approve this one-time mission update?\n\nStep: " + action.step + "\nNew state: " + action.requestedState.replace("_"," ") + "\n\nOnly mission progress will change. No external action will run.";
        if (!window.confirm(confirmation)) {
          await api("/api/missions/actions/" + action.actionId + "/approval", { method:"POST", body:JSON.stringify({ decision:"denied" }) });
          status("Action declined. No progress was changed."); return;
        }
        await api("/api/missions/actions/" + action.actionId + "/approval", { method:"POST", body:JSON.stringify({ decision:"approved" }) });
        const executed = await api("/api/missions/actions/" + action.actionId + "/execute", { method:"POST" });
        status(executed.note || "Approved mission progress update applied.");
      }));
      steps.append(item);
    }
    card.append(heading, meta, steps);
    const actions = document.createElement("div"); actions.className = "actions";
    if (mission.status === "draft" && mission.approvalStatus === "pending") {
      actions.append(
        makeAction("Approve plan", "", async () => { await api("/api/missions/" + mission.missionId + "/approval", { method:"POST", body:JSON.stringify({ decision:"approved" }) }); status("Approval recorded. The plan has not been executed."); }),
        makeAction("Decline plan", "danger", async () => { await api("/api/missions/" + mission.missionId + "/approval", { method:"POST", body:JSON.stringify({ decision:"denied" }) }); status("Decline recorded. No action was executed."); })
      );
    }
    if (["draft", "queued", "running"].includes(mission.status)) actions.append(makeAction("Cancel plan", "danger", async () => { await api("/api/missions/" + mission.missionId + "/cancel", { method:"POST" }); status("Mission plan cancelled."); }));
    if (actions.childElementCount) card.append(actions);
    list.append(card);
  }
}

async function load() {
  try { const data = await api("/api/missions"); render(data.missions || []); status((data.missions || []).length + " missions loaded. Every plan and progress change remains approval-gated."); }
  catch (error) { render([]); status(error.message); }
}

form.addEventListener("submit", async event => {
  event.preventDefault();
  const goal = goalInput.value.trim();
  const steps = stepsInput.value.split("\n").map(value => value.trim()).filter(Boolean);
  try {
    await api("/api/missions", { method:"POST", body:JSON.stringify({ goal, steps }) });
    form.reset(); updateReadiness(); await load();
    status("Mission plan saved. Review and explicitly approve or decline it; no external action was executed.");
  } catch (error) { status(error.message); }
});

document.getElementById("generate-plan").addEventListener("click", async () => {
  const goal = goalInput.value.trim();
  if (!goal) { status("Enter a mission goal first."); return; }
  const button = document.getElementById("generate-plan"); button.disabled = true; status("EPLER AI is drafting a plan…");
  try {
    const data = await api("/api/missions/draft", { method:"POST", body:JSON.stringify({ goal }) });
    stepsInput.value = (data.steps || []).join("\n"); updateReadiness();
    status(data.note || "Plan draft ready. Review it before saving.");
  } catch (error) { status(error.message); }
  finally { button.disabled = false; }
});
document.getElementById("refresh").addEventListener("click", load);
updateReadiness();
load();
