const list=document.getElementById("permissions");
const form=document.getElementById("permission-form");
const statusLine=document.getElementById("form-status");
const auditList=document.getElementById("permission-audit");
const FINANCIAL_PROVIDERS=new Set(["coinsph","maya","gcash","binance","bybit","okx","kraken","coinbase","interactive-brokers","etoro"]);
function updateCategoryOptions(){
  const financial=FINANCIAL_PROVIDERS.has(document.getElementById("provider").value);
  document.querySelectorAll("[data-category-group]").forEach(label=>{
    const group=label.dataset.categoryGroup;
    label.hidden=(group==="financial"&&!financial)||(group==="general"&&financial);
    if(label.hidden){const input=label.querySelector("input");if(input)input.checked=false;}
  });
}
async function api(path,options={}) {
  const response=await fetch(path,{...options,headers:{"content-type":"application/json",...(options.headers||{})},cache:"no-store"});
  let data={};try{data=await response.json()}catch{}
  if(!response.ok) throw new Error(data.error||"Request failed.");
  return data;
}
function button(label,action,kind="") {
  const el=document.createElement("button");el.type="button";el.textContent=label;if(kind)el.className=kind;
  el.addEventListener("click",action);return el;
}
async function loadPermissions() {
  list.replaceChildren();const loading=document.createElement("p");loading.className="muted";loading.textContent="Checking saved permissions…";list.append(loading);
  try {
    const data=await api("/api/app-permissions");list.replaceChildren();renderAudit(data.audit||[]);
    if(!data.permissions?.length){const empty=document.createElement("p");empty.className="muted";empty.textContent="No permission requests yet.";list.append(empty);return;}
    for(const item of data.permissions){
      const card=document.createElement("article");card.className="item";
      const title=document.createElement("strong");title.textContent=item.provider+" · "+item.accountId;
      const details=document.createElement("p");details.className="muted";
      details.textContent="Status: "+item.status+" · Data: "+(item.dataCategories||[]).join(", ")+" · Purpose: "+item.purpose+" · Duration: "+item.requestedDurationMinutes+" min"+(item.expiresAt?" · Expires: "+item.expiresAt:"");
      card.append(title,details);const actions=document.createElement("div");actions.className="actions";
      if(item.status==="pending"){
        actions.append(button("Approve",()=>act(item.permissionId,"approve"),"primary"),button("Deny",()=>act(item.permissionId,"deny")));
      }else if(item.status==="approved"){
        actions.append(button("Revoke immediately",()=>act(item.permissionId,"revoke"),"danger"));
      }
      card.append(actions);list.append(card);
    }
  } catch(error) {list.replaceChildren();const p=document.createElement("p");p.className="muted";p.textContent=error.message;list.append(p);if(auditList){auditList.replaceChildren();const a=document.createElement("p");a.className="muted";a.textContent="Audit history is unavailable until permission records can be loaded.";auditList.append(a);}}
}
function renderAudit(events) {
  if(!auditList)return;
  auditList.replaceChildren();
  if(!events.length){const empty=document.createElement("p");empty.className="muted";empty.textContent="No permission events recorded yet.";auditList.append(empty);return;}
  for(const event of events){
    const row=document.createElement("article");row.className="item";
    const title=document.createElement("strong");title.textContent=(event.provider||"Service")+" · "+(event.accountId||"Account")+" — "+String(event.event||"event").toUpperCase();
    const detail=document.createElement("p");detail.className="muted";
    const time=event.occurredAt?new Date(event.occurredAt):null;
    detail.textContent=(time&&!Number.isNaN(time.getTime())?time.toLocaleString():"Time unavailable")+" · Permission "+String(event.permissionId||"");
    row.append(title,detail);auditList.append(row);
  }
}
async function act(id,action) {
  if(action==="deny"&&!confirm("Deny this permission request? It will remain recorded as denied."))return;
  if(action==="revoke"&&!confirm("Revoke this access immediately? Any registered running task will be cancelled."))return;
  try {
    statusLine.textContent=action==="revoke"?"Revoking access…":action==="deny"?"Denying request…":"Approving read-only access…";
    await api("/api/app-permissions/"+id+"/"+action,{method:"POST",body:"{}"});
    statusLine.textContent=action==="revoke"?"Access revoked.":action==="deny"?"Request denied.":"Read-only access approved.";
    await loadPermissions();
  } catch(error){statusLine.textContent=error.message;}
}
form.addEventListener("submit",async event=>{
  event.preventDefault();statusLine.textContent="Submitting request…";
  const categories=[...form.querySelectorAll('input[type="checkbox"]:checked')].map(x=>x.value);
  try {
    const result=await api("/api/app-permissions",{method:"POST",body:JSON.stringify({
      provider:document.getElementById("provider").value,accountId:document.getElementById("account").value.trim(),
      dataCategories:categories,purpose:document.getElementById("purpose").value.trim(),
      durationMinutes:Number(document.getElementById("duration").value)
    })});
    statusLine.textContent="Request created as pending. No account data has been accessed.";
    form.reset();await loadPermissions();
  }catch(error){statusLine.textContent=error.message;}
});
document.getElementById("refresh").addEventListener("click",loadPermissions);
document.getElementById("provider").addEventListener("change",updateCategoryOptions);
updateCategoryOptions();
loadPermissions();
