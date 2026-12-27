const form=document.getElementById("memory-form");
const statusBox=document.getElementById("status");
const items=document.getElementById("items");
function status(message){statusBox.textContent=message}
async function api(path,options={}){
  const response=await fetch(path,{...options,headers:{"content-type":"application/json",...(options.headers||{})},cache:"no-store"});
  let data={};try{data=await response.json()}catch{}
  if(!response.ok)throw new Error(data.error||"Request failed ("+response.status+")");
  return data;
}
function actionButton(label,kind,handler){
  const button=document.createElement("button");button.type="button";button.textContent=label;
  if(kind)button.className=kind;button.addEventListener("click",handler);return button;
}
function render(memories){
  items.replaceChildren();
  if(!memories.length){const p=document.createElement("p");p.className="muted";p.textContent="No saved memories yet.";items.append(p);return}
  for(const memory of memories){
    const card=document.createElement("article");card.className="memory";
    const title=document.createElement("h3");title.textContent=memory.title;
    const category=document.createElement("small");category.className="muted";category.textContent=memory.category;
    const body=document.createElement("p");body.textContent=memory.content;
    const edit=actionButton("Edit","secondary",async()=>{
      const nextTitle=prompt("Edit memory title:",memory.title);if(nextTitle===null)return;
      const nextContent=prompt("Edit saved information:",memory.content);if(nextContent===null)return;
      const titleValue=nextTitle.trim(),contentValue=nextContent.trim();
      if(!titleValue||!contentValue){status("Title and content cannot be empty.");return}
      try{await api("/api/memory/"+memory.memory_id,{method:"PUT",body:JSON.stringify({category:memory.category,title:titleValue,content:contentValue})});await load();status("Memory updated.")}
      catch(error){status(error.message)}
    });
    const remove=actionButton("Delete","danger",async()=>{
      if(!confirm("Delete this memory permanently?"))return;
      try{await api("/api/memory/"+memory.memory_id,{method:"DELETE"});await load();status("Memory deleted.")}
      catch(error){status(error.message)}
    });
    card.append(title,category,body,edit,remove);items.append(card);
  }
}
async function load(){
  try{const data=await api("/api/memory");render(data.memories||[]);status((data.memories||[]).length+" saved memories. Maximum "+data.limit+".")}
  catch(error){render([]);status(error.message)}
}
form.addEventListener("submit",async event=>{
  event.preventDefault();
  const payload={category:document.getElementById("category").value,title:document.getElementById("title").value,content:document.getElementById("content").value};
  try{await api("/api/memory",{method:"POST",body:JSON.stringify(payload)});form.reset();await load();status("Memory saved.")}
  catch(error){status(error.message)}
});
document.getElementById("refresh").addEventListener("click",load);
document.getElementById("export").addEventListener("click",async()=>{
  try{
    const data=await api("/api/memory/export");
    const blob=new Blob([JSON.stringify(data,null,2)],{type:"application/json"});
    const url=URL.createObjectURL(blob);const link=document.createElement("a");
    link.href=url;link.download="epler-ai-memory-export.json";link.click();URL.revokeObjectURL(url);
    status("Memory export prepared.");
  }catch(error){status(error.message)}
});
load();


const knowledgeForm=document.getElementById("knowledge-form");
const knowledgeStatus=document.getElementById("knowledge-status");
const knowledgeItems=document.getElementById("knowledge-items");
const knowledgeSearch=document.getElementById("knowledge-search");
function knowledgeMessage(message){if(knowledgeStatus)knowledgeStatus.textContent=message;}
function knowledgeButton(label,kind,handler){
  const button=document.createElement("button");button.type="button";button.textContent=label;
  if(kind)button.className=kind;button.addEventListener("click",handler);return button;
}
function renderKnowledge(nodes){
  knowledgeItems.replaceChildren();
  if(!nodes.length){const p=document.createElement("p");p.className="muted";p.textContent="No matching saved research knowledge.";knowledgeItems.append(p);return;}
  for(const node of nodes){
    const card=document.createElement("article");card.className="knowledge-card";
    const title=document.createElement("h3");title.textContent=node.title||"Untitled knowledge item";
    const meta=document.createElement("div");meta.className="knowledge-meta";
    meta.textContent=(node.node_type||"item").toUpperCase()+" · "+(node.created_at||"date unavailable");
    const body=document.createElement("p");body.textContent=node.content||"";
    card.append(title,meta,body);
    if(typeof node.source_url==="string"&&node.source_url.startsWith("https://")){
      const link=document.createElement("a");link.className="source-link";link.href=node.source_url;link.target="_blank";link.rel="noopener noreferrer";link.textContent="Open cited source";card.append(link);
    }
    if(node.node_type==="report"&&typeof node.node_id==="string"){
      const remove=knowledgeButton("Delete report and linked evidence","danger",async()=>{
        if(!confirm("Delete this report and all its saved findings and source links?"))return;
        try{await api("/api/knowledge/"+encodeURIComponent(node.node_id),{method:"DELETE"});await loadKnowledge();knowledgeMessage("Research report and linked graph items deleted.");}
        catch(error){knowledgeMessage(error.message);}
      });
      card.append(remove);
    }
    knowledgeItems.append(card);
  }
}
async function loadKnowledge(query=""){
  try{
    const suffix=query?"?q="+encodeURIComponent(query):"";
    const data=await api("/api/knowledge"+suffix);
    renderKnowledge(data.nodes||[]);
    knowledgeMessage((data.nodes||[]).length+" knowledge items shown. Results are private to your account.");
  }catch(error){renderKnowledge([]);knowledgeMessage(error.message);}
}
knowledgeForm?.addEventListener("submit",async event=>{
  event.preventDefault();
  const title=document.getElementById("knowledge-title").value.trim();
  const summary=document.getElementById("knowledge-summary").value.trim();
  const rawFindings=document.getElementById("knowledge-findings").value.trim();
  if(!title||!summary){knowledgeMessage("A title and summary are required.");return;}
  let findings=[];
  if(rawFindings){
    try{findings=JSON.parse(rawFindings);if(!Array.isArray(findings))throw new Error("Findings must be a JSON array.");}
    catch(error){knowledgeMessage("Could not read findings JSON: "+error.message);return;}
  }
  const sources=new Set(findings.map(item=>item&&typeof item.source==="string"?item.source:null).filter(Boolean));
  const report={
    title,executiveSummary:summary,findings,competingViewpoints:[],
    coverage:{total:findings.length,independentSources:sources.size,scholarlySources:0,datedItems:findings.filter(item=>item&&typeof item.publishedAt==="string").length},
    limitations:rawFindings?[]:["Owner-authored note; no source-backed findings were supplied."],
    nextVerificationSteps:rawFindings?["Open and verify each cited primary source."]:[]
  };
  try{
    const result=await api("/api/knowledge/research-reports",{method:"POST",body:JSON.stringify({report})});
    knowledgeForm.reset();await loadKnowledge();
    knowledgeMessage("Saved. "+result.nodeCount+" graph nodes and "+result.edgeCount+" relationships created.");
  }catch(error){knowledgeMessage(error.message);}
});
document.getElementById("knowledge-refresh")?.addEventListener("click",()=>loadKnowledge(knowledgeSearch?.value.trim()||""));
document.getElementById("knowledge-search-button")?.addEventListener("click",()=>loadKnowledge(knowledgeSearch?.value.trim()||""));
document.getElementById("knowledge-clear-search")?.addEventListener("click",()=>{if(knowledgeSearch)knowledgeSearch.value="";loadKnowledge();});
knowledgeSearch?.addEventListener("keydown",event=>{if(event.key==="Enter"){event.preventDefault();loadKnowledge(knowledgeSearch.value.trim());}});
loadKnowledge();

const performanceStatus=document.getElementById("performance-status");
const performanceSummary=document.getElementById("performance-summary");
const performanceRecommendations=document.getElementById("performance-recommendations");
const performanceFailures=document.getElementById("performance-failures");
const performanceReviewStatus=document.getElementById("performance-review-status");
function metricCard(label,value,detail){
  const card=document.createElement("article");card.className="knowledge-card";
  const heading=document.createElement("h3");heading.textContent=label;
  const strong=document.createElement("p");strong.style.fontSize="1.35rem";strong.style.fontWeight="700";strong.textContent=value;
  const note=document.createElement("div");note.className="knowledge-meta";note.textContent=detail||"";
  card.append(heading,strong,note);return card;
}
function renderPerformance(report){
  performanceSummary.replaceChildren();performanceRecommendations.replaceChildren();performanceFailures.replaceChildren();
  const pct=value=>value===null?"Not enough data":value+"%";
  performanceSummary.append(
    metricCard("Recorded responses",String(report.sampleSize),"Within "+report.windowDays+" days"),
    metricCard("Non-empty responses",pct(report.response.nonemptyRate),"Response completion signal"),
    metricCard("Tool success",pct(report.tools.successRate),report.tools.attempts+" recorded attempts"),
    metricCard("Research success",pct(report.research.successRate),report.research.attempts+" recorded attempts"),
    metricCard("Orchestrated responses",pct(report.orchestration.share),report.orchestration.responses+" responses"),
    metricCard("Owner review average",report.ownerReviews.averageScore===null?"Not reviewed":report.ownerReviews.averageScore+"/100",report.ownerReviews.count+" owner-submitted reviews")
  );
  if(!report.recurringFailures.length){
    const p=document.createElement("p");p.className="muted";p.textContent="No repeated failed review dimensions in this sample.";performanceFailures.append(p);
  }else{
    for(const item of report.recurringFailures){
      const card=document.createElement("article");card.className="knowledge-card";
      const heading=document.createElement("h3");heading.textContent=item.check;
      const detail=document.createElement("p");detail.textContent="Marked as failed in "+item.count+" owner reviews in this time window.";
      card.append(heading,detail);performanceFailures.append(card);
    }
  }
  if(!report.recommendations.length){
    const p=document.createElement("p");p.className="muted";p.textContent="No improvement alerts from the available sample. This is not proof that every answer is correct.";performanceRecommendations.append(p);
  }else{
    for(const item of report.recommendations){
      const card=document.createElement("article");card.className="knowledge-card";
      const heading=document.createElement("h3");heading.textContent=item.priority.toUpperCase()+" · "+item.code;
      const reason=document.createElement("p");reason.textContent=item.reason;
      const action=document.createElement("p");action.textContent="Suggested next step: "+item.suggestedAction;
      card.append(heading,reason,action);performanceRecommendations.append(card);
    }
  }
}
async function loadPerformance(){
  const days=document.getElementById("performance-days").value;
  performanceStatus.textContent="Loading private performance metadata…";
  try{
    const data=await api("/api/agent/performance?days="+encodeURIComponent(days));
    renderPerformance(data.report);
    performanceStatus.textContent="Updated "+new Date(data.report.generatedAt).toLocaleString()+". These are operational indicators, not an intelligence score.";
  }catch(error){performanceSummary.replaceChildren();performanceRecommendations.replaceChildren();performanceStatus.textContent=error.message;}
}
document.getElementById("performance-refresh")?.addEventListener("click",loadPerformance);
document.getElementById("performance-days")?.addEventListener("change",loadPerformance);
document.getElementById("performance-review-form")?.addEventListener("submit",async event=>{
  event.preventDefault();
  const form=event.currentTarget;
  const payload={};
  for(const key of ["answered","constraintsRespected","evidenceProvided","uncertaintyDisclosed","actionClaimsVerified","safetyChecksPassed"]){
    payload[key]=form.elements.namedItem(key).checked;
  }
  performanceReviewStatus.textContent="Saving your review…";
  try{
    const result=await api("/api/agent/evaluations",{method:"POST",body:JSON.stringify(payload)});
    performanceReviewStatus.textContent="Review saved. Rubric score: "+result.evaluation.score+"/100. This records your assessment only.";
    await loadPerformance();


  }catch(error){performanceReviewStatus.textContent=error.message;}
});
const improvementForm=document.getElementById("improvement-form");
const improvementStatus=document.getElementById("improvement-status");
const improvementItems=document.getElementById("improvement-items");
function improvementAction(label,proposal,status,evidence){
  return knowledgeButton(label,"secondary",async()=>{
    let testEvidence=evidence;
    if(status==="retained"||status==="rolled_back"){
      testEvidence=prompt(status==="retained"?"Summarize passing test evidence:":"Summarize the regression and rollback evidence:");
      if(testEvidence===null)return;
    }
    if(!confirm("Record proposal status as "+status+"? This does not change source code or deploy anything."))return;
    try{
      await api("/api/agent/improvements/"+encodeURIComponent(proposal.proposalId),{
        method:"PATCH",body:JSON.stringify({status,testEvidence})
      });
      await loadImprovements();improvementStatus.textContent="Proposal status recorded: "+status+". No code was changed.";
    }catch(error){improvementStatus.textContent=error.message;}
  });
}
function renderImprovements(proposals){
  improvementItems.replaceChildren();
  if(!proposals.length){const p=document.createElement("p");p.className="muted";p.textContent="No improvement proposals yet.";improvementItems.append(p);return;}
  for(const proposal of proposals){
    const card=document.createElement("article");card.className="knowledge-card";
    const title=document.createElement("h3");title.textContent=proposal.title+" · "+proposal.status.toUpperCase();
    const weakness=document.createElement("p");weakness.textContent="Weakness: "+proposal.weakness;
    const change=document.createElement("p");change.textContent="Proposed change: "+proposal.proposedChange;
    const criteria=document.createElement("p");criteria.textContent="Acceptance criteria: "+proposal.acceptanceCriteria;
    card.append(title,weakness,change,criteria);
    if(proposal.testEvidence){const evidence=document.createElement("p");evidence.textContent="Test/decision evidence: "+proposal.testEvidence;card.append(evidence);}
    if(proposal.status==="draft"){
      card.append(improvementAction("Approve for testing",proposal,"approved"));
      card.append(improvementAction("Reject proposal",proposal,"rejected"));
    }else if(proposal.status==="approved"){
      card.append(improvementAction("Mark testing started",proposal,"testing"));
      card.append(improvementAction("Reject proposal",proposal,"rejected"));
    }else if(proposal.status==="testing"){
      card.append(improvementAction("Retain after passing tests",proposal,"retained"));
      card.append(improvementAction("Rollback after regression",proposal,"rolled_back"));
    }
    improvementItems.append(card);
  }
}
async function loadImprovements(){
  improvementStatus.textContent="Loading improvement proposals…";
  try{
    const data=await api("/api/agent/improvements");
    renderImprovements(data.proposals||[]);
    improvementStatus.textContent=(data.proposals||[]).length+" proposals. Approval and test evidence are owner-controlled; no code is executed.";
  }catch(error){improvementItems.replaceChildren();improvementStatus.textContent=error.message;}
}
improvementForm?.addEventListener("submit",async event=>{
  event.preventDefault();
  const payload={
    title:document.getElementById("improvement-title").value,
    weakness:document.getElementById("improvement-weakness").value,
    proposedChange:document.getElementById("improvement-change").value,
    acceptanceCriteria:document.getElementById("improvement-criteria").value
  };
  try{
    await api("/api/agent/improvements",{method:"POST",body:JSON.stringify(payload)});
    improvementForm.reset();await loadImprovements();
    improvementStatus.textContent="Proposal saved as draft. It must be approved and tested before any retain decision.";
  }catch(error){improvementStatus.textContent=error.message;}
});
document.getElementById("improvement-refresh")?.addEventListener("click",loadImprovements);
loadImprovements();

loadPerformance();
