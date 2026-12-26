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
    const canTrackProgress = mission.approvalStatus === "approved" && !["cancelled", "failed"].includes(mission.status);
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
      steps.append(item);
    }
    card.append(heading, meta, steps);

    const actions = document.createElement("div");
    actions.className = "actions";
    const activityPanel = document.createElement("div");
    activityPanel.hidden = true;
    activityPanel.className = "activity";
    const activityButton = document.createElement("button");
    activityButton.type = "button";
    activityButton.className = "secondary";
    activityButton.textContent = "Activity history";
    activityButton.addEventListener("click", async () => {
      activityPanel.hidden = !activityPanel.hidden;
      if (activityPanel.hidden) return;
      activityButton.disabled = true;
      try {
      const data = await api("/api/missions/" + mission.missionId + "/events");
      activityPanel.replaceChildren();
      if (!(data.events || []).length) {
        const empty = document.createElement("p");
        empty.className = "muted";
        empty.textContent = "No activity has been recorded yet.";
        activityPanel.append(empty);
      }
      for (const event of data.events || []) {
        const row = document.createElement("p");
        row.className = "tag";
        const type = document.createElement("strong");
        type.textContent = String(event.type || "event").replaceAll("_", " ");
        const when = document.createElement("span");
        when.textContent = " · " + String(event.createdAt || "");
        row.append(type, when);
        if (event.details && typeof event.details === "object") {
          const summary = document.createElement("span");
          const details = event.details;
          summary.textContent = typeof details.total === "number"
            ? " · " + details.completed + " completed, " + details.skipped + " skipped of " + details.total
            : typeof details.stepCount === "number" ? " · " + details.stepCount + " steps" : "";
          row.append(summary);
        }
        activityPanel.append(row);
      }
      } catch (error) {
        activityPanel.textContent = error.message;
      } finally {
        activityButton.disabled = false;
      }
    });
    actions.append(activityButton);
    if ((mission.steps || []).length && canTrackProgress) {
      actions.append(makeAction("Save progress", "secondary", async () => {
        const result = await api("/api/missions/" + mission.missionId + "/progress", {
          method: "POST",
          body: JSON.stringify({ progress })
        });
        status(result.note || "Mission progress saved.");
      }));
    }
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
    card.append(activityPanel);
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
