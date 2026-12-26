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
    for (const step of mission.steps || []) {
      const item = document.createElement("li");
      item.textContent = step;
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
    status((data.missions || []).length + " missions loaded. Approval records a decision only; it does not run a plan.");
  } catch (error) {
    render([]);
    status(error.message);
  }
}

form.addEventListener("submit", async event => {
  event.preventDefault();
  const goal = document.getElementById("goal").value;
  const steps = document.getElementById("steps").value.split("\\n").map(value => value.trim()).filter(Boolean);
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
    document.getElementById("steps").value = (data.steps || []).join("\\n");
    status(data.note || "Plan draft ready. Review it before saving.");
  } catch (error) {
    status(error.message);
  } finally {
    button.disabled = false;
  }
});

document.getElementById("refresh").addEventListener("click", load);
load();
