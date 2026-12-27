const form = document.getElementById("mission-form");
const statusBox = document.getElementById("status");
const list = document.getElementById("missions");

function status(message) {
  statusBox.textContent = message;
}

async function api(path, options = {}) {
  const response = await fetch(path, {
    ...options,
    headers: { "content-type": "application/json", ...(options.headers || {}) },
    cache: "no-store"
  });
  let data = {};
  try { data = await response.json(); } catch {}
  if (!response.ok) throw new Error(data.error || "Request failed (" + response.status + ")");
  return data;
}

function makeAction(label, className, handler) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = className;
  button.textContent = label;
  button.addEventListener("click", async () => {
    button.disabled = true;
    try {
      await handler();
      await load();
    } catch (error) {
      status(error.message);
      button.disabled = false;
    }
  });
  return button;
}

function render(rows) {
  list.replaceChildren();
  if (!rows.length) {
    const empty = document.createElement("p");
    empty.className = "muted";
    empty.textContent = "No saved missions yet.";
    list.append(empty);
    return;
  }

  for (const mission of rows) {
    const card = document.createElement("article");
    card.className = "mission";
    const heading = document.createElement("h3");
    heading.textContent = mission.goal;
    const meta = document.createElement("div");
    meta.className = "tag";
    meta.textContent = "Status: " + mission.status + " · Approval: " + mission.approvalStatus;
    const steps = document.createElement("ol");
    const savedProgress = Array.isArray(mission.progress) ? mission.progress : [];
    const canTrackProgress = mission.approvalStatus === "approved" && !["completed", "cancelled", "failed"].includes(mission.status);
    const progress = (mission.steps || []).map((_, index) => {
      const saved = savedProgress[index];
      return saved && saved.index === index && ["pending", "in_progress", "completed", "skipped"].includes(saved.state)
        ? { index, state: saved.state, note: typeof saved.note === "string" ? saved.note : "" }
        : { index, state: "pending", note: "" };
    });
    const selectors = [];
    for (const [index, step] of (mission.steps || []).entries()) {
      const item = document.createElement("li");
      const label = document.createElement("span");
      label.textContent = step + " — ";
      const select = document.createElement("select");
      select.setAttribute("aria-label", "Progress for step " + (index + 1));
      for (const state of ["pending", "in_progress", "completed", "skipped"]) {
        const option = document.createElement("option");
        option.value = state;
        option.textContent = state.replace("_", " ");
        select.append(option);
      }
      select.value = progress[index].state;
      select.disabled = !canTrackProgress;
      select.addEventListener("change", () => { progress[index].state = select.value; });
      selectors.push(select);
      item.append(label, select);
      if (canTrackProgress) {
        item.append(makeAction("Prepare / approve", "secondary", async () => {
          const requestedState = select.value;
          if (requestedState === "pending") throw new Error("Choose in progress, completed, or skipped.");
          const prepared = await api("/api/missions/" + mission.missionId + "/actions", {
            method:"POST", body:JSON.stringify({ stepIndex:index, state:requestedState })
          });
          const action = prepared.action;
          const confirmation = "Approve this one-time mission update?\n\nStep: " + action.step + "\nNew state: " + action.requestedState.replace("_"," ") + "\n\nOnly mission progress will change. No external action will run.";
          if (!window.confirm(confirmation)) {
            await api("/api/missions/actions/" + action.actionId + "/approval", {
              method:"POST", body:JSON.stringify({ decision:"denied" })
            });
            status("Action declined. No progress was changed.");
            return;
          }
          await api("/api/missions/actions/" + action.actionId + "/approval", {
            method:"POST", body:JSON.stringify({ decision:"approved" })
          });
          const executed = await api("/api/missions/actions/" + action.actionId + "/execute", { method:"POST" });
          status(executed.note || "Approved mission progress update applied.");
        }));
      }
      steps.append(item);
    }
    card.append(heading, meta, steps);

    const actions = document.createElement("div");
    actions.className = "actions";
    if (mission.status === "draft" && mission.approvalStatus === "pending") {
      actions.append(
        makeAction("Approve plan", "", async () => {
          await api("/api/missions/" + mission.missionId + "/approval", {
            method: "POST",
            body: JSON.stringify({ decision: "approved" })
          });
          status("Approval recorded. The plan has not been executed.");
        }),
        makeAction("Decline plan", "danger", async () => {
          await api("/api/missions/" + mission.missionId + "/approval", {
            method: "POST",
            body: JSON.stringify({ decision: "denied" })
          });
          status("Decline recorded. No action was executed.");
        })
      );
    }
    if (["draft", "queued", "running"].includes(mission.status)) {
      actions.append(makeAction("Cancel plan", "danger", async () => {
        await api("/api/missions/" + mission.missionId + "/cancel", { method: "POST" });
        status("Mission plan cancelled.");
      }));
    }
    if (actions.childElementCount) card.append(actions);
    list.append(card);
  }
}

async function load() {
  try {
    const data = await api("/api/missions");
    render(data.missions || []);
    status((data.missions || []).length + " missions loaded. Each step update needs its own confirmation.");
  } catch (error) {
    render([]);
    status(error.message);
  }
}

form.addEventListener("submit", async event => {
  event.preventDefault();
  const goal = document.getElementById("goal").value;
  const steps = document.getElementById("steps").value.split("\n").map(value => value.trim()).filter(Boolean);
  try {
    await api("/api/missions", { method: "POST", body: JSON.stringify({ goal, steps }) });
    form.reset();
    await load();
    status("Mission plan saved. Review and explicitly approve or decline it; no external action was executed.");
  } catch (error) {
    status(error.message);
  }
});

document.getElementById("generate-plan").addEventListener("click", async () => {
  const goal = document.getElementById("goal").value.trim();
  if (!goal) {
    status("Enter a mission goal first.");
    return;
  }
  const button = document.getElementById("generate-plan");
  button.disabled = true;
  status("EPLER AI is drafting a plan…");
  try {
    const data = await api("/api/missions/draft", {
      method: "POST",
      body: JSON.stringify({ goal })
    });
    document.getElementById("steps").value = (data.steps || []).join("\n");
    status(data.note || "Plan draft ready. Review it before saving.");
  } catch (error) {
    status(error.message);
  } finally {
    button.disabled = false;
  }
});

document.getElementById("refresh").addEventListener("click", load);
load();
