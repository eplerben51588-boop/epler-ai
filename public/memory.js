const form=document.getElementById("memory-form");
const statusBox=document.getElementById("status");
const items=document.getElementById("items");
const deletedItems=document.getElementById("deleted-items");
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
let allMemories=[];
function renderHistory(panel,revisions,memory){
  panel.replaceChildren();
  const heading=document.createElement("h4");heading.textContent="Saved versions";panel.append(heading);
  if(!revisions.length){const empty=document.createElement("p");empty.className="muted";empty.textContent="No earlier versions are available.";panel.append(empty);return}
  for(const revision of revisions){
    const entry=document.createElement("article");entry.className="memory";
    const title=document.createElement("strong");title.textContent=revision.title+" · "+revision.event.replaceAll("_"," ");
    const date=document.createElement("small");date.className="muted";date.textContent=revision.created_at;
    const content=document.createElement("p");content.textContent=revision.content;
    const restore=actionButton("Restore this version","secondary",async()=>{
      if(!confirm("Restore this earlier version? The current content will first be saved as another version."))return;
      try{await api("/api/memory/"+memory.memory_id+"/restore/"+revision.revision_id,{method:"POST",body:"{}"});await load();status("Earlier version restored.");}
      catch(error){status(error.message)}
    });
    entry.append(title,date,content,restore);panel.append(entry);
  }
}
function render(memories){
  allMemories=Array.isArray(memories)?memories:[];
  const query=(document.getElementById("memory-search")?.value||"").trim().toLocaleLowerCase();
  const visible=globalThis.EplerMemorySearch.filterMemories(allMemories,query);
  items.replaceChildren();
  if(!visible.length){
    const p=document.createElement("p");p.className="muted";
    p.textContent=query?"No saved memories match your search.":"No saved memories yet.";
    items.append(p);status(query?"No matching memories.":"No saved memories yet. Maximum 100.");return;
  }
  status(query?visible.length+" matching memories out of "+allMemories.length+".":allMemories.length+" saved memories. Maximum 100.");
  for(const memory of visible){
    const card=document.createElement("article");card.className="memory";
    const title=document.createElement("h3");title.textContent=memory.title;
    const category=document.createElement("small");category.className="muted";category.textContent=memory.category;
    const body=document.createElement("p");body.textContent=memory.content;
    const edit=actionButton("Edit","secondary",async()=>{
      const nextTitle=prompt("Edit memory title:",memory.title);if(nextTitle===null)return;
      const nextContent=prompt("Edit saved information:",memory.content);if(nextContent===null)return;
      const titleValue=nextTitle.trim(),contentValue=nextContent.trim();
      if(!titleValue||!contentValue){status("Title and content cannot be empty.");return}
      try{await api("/api/memory/"+memory.memory_id,{method:"PUT",body:JSON.stringify({category:memory.category,title:titleValue,content:contentValue})});await load();status("Memory updated. Previous content is in version history.");}
      catch(error){status(error.message)}
    });
    const historyPanel=document.createElement("div");historyPanel.hidden=true;
    const history=actionButton("Version history","secondary",async()=>{
      historyPanel.hidden=!historyPanel.hidden;
      if(historyPanel.hidden)return;
      try{const data=await api("/api/memory/"+memory.memory_id+"/history");renderHistory(historyPanel,data.revisions||[],memory);}
      catch(error){historyPanel.textContent=error.message}
    });
    const remove=actionButton("Delete","danger",async()=>{
      if(!confirm("Delete this memory? Its current content will be kept in version history, subject to your retention policy."))return;
      try{await api("/api/memory/"+memory.memory_id,{method:"DELETE"});await load();status("Memory deleted. You can recover it from its version history only while retained.");}
      catch(error){status(error.message)}
    });
    card.append(title,category,body,edit,history,remove,historyPanel);items.append(card);
  }
}
function renderRecoverable(memories){
  deletedItems.replaceChildren();
  if(!memories.length){const empty=document.createElement("p");empty.className="muted";empty.textContent="No recoverable deleted memories.";deletedItems.append(empty);return}
  for(const memory of memories){
    const card=document.createElement("article");card.className="memory";
    const title=document.createElement("h3");title.textContent=memory.title;
    const body=document.createElement("p");body.textContent=memory.content;
    const date=document.createElement("small");date.className="muted";date.textContent="Deleted version saved: "+memory.created_at;
    const restore=actionButton("Restore deleted memory","secondary",async()=>{
      if(!confirm("Restore this deleted memory to your Memory Vault?"))return;
      try{await api("/api/memory/"+memory.memory_id+"/restore/"+memory.revision_id,{method:"POST",body:"{}"});await load();status("Deleted memory restored.");}
      catch(error){status(error.message)}
    });
    card.append(title,body,date,restore);deletedItems.append(card);
  }
}
async function load(){
  try{
    const [data,recoverable]=await Promise.all([api("/api/memory"),api("/api/memory/recoverable")]);
    render(data.memories||[]);renderRecoverable(recoverable.memories||[]);
  }catch(error){render([]);renderRecoverable([]);status(error.message)}
}
async function loadSettings(){
  try{const data=await api("/api/memory/settings");document.getElementById("revision-limit").value=String(data.revisionLimit);document.getElementById("retention-days").value=String(data.retentionDays)}
  catch(error){status(error.message)}
}
document.getElementById("memory-search").addEventListener("input",()=>render(allMemories));
form.addEventListener("submit",async event=>{
  event.preventDefault();
  const payload={category:document.getElementById("category").value,title:document.getElementById("title").value,content:document.getElementById("content").value};
  try{await api("/api/memory",{method:"POST",body:JSON.stringify(payload)});form.reset();await load();status("Memory saved.");}
  catch(error){status(error.message)}
});
document.getElementById("refresh").addEventListener("click",load);
document.getElementById("export").addEventListener("click",async()=>{
  try{
    const data=await api("/api/memory/export");
    const blob=new Blob([JSON.stringify(data,null,2)],{type:"application/json"});
    const url=URL.createObjectURL(blob);const link=document.createElement("a");
    link.href=url;link.download="epler-ai-memory-vault-backup.json";link.click();URL.revokeObjectURL(url);
    status("Versioned Memory Vault backup prepared.");
  }catch(error){status(error.message)}
});
const importInput=document.getElementById("import-file");
document.getElementById("import").addEventListener("click",()=>importInput.click());
importInput.addEventListener("change",async()=>{
  const file=importInput.files?.[0];if(!file)return;
  if(file.size>512*1024){status("Backup file is too large (maximum 512 KB).");importInput.value="";return}
  try{
    const backup=JSON.parse(await file.text());
    if(!confirm("Import this backup? Existing memories will not be overwritten. Duplicate items will be skipped."))return;
    const result=await api("/api/memory/import",{method:"POST",body:JSON.stringify(backup)});
    await load();status("Imported "+result.imported+" memories; skipped "+result.skippedDuplicates+" duplicates.");
  }catch(error){status(error instanceof SyntaxError?"The selected file is not valid JSON.":error.message)}
  finally{importInput.value=""}
});
document.getElementById("save-retention").addEventListener("click",async()=>{
  const revisionLimit=Number(document.getElementById("revision-limit").value);
  const retentionDays=Number(document.getElementById("retention-days").value);
  if(!confirm("Save this retention policy? It will be applied as new versions are created and will not immediately delete existing history."))return;
  try{await api("/api/memory/settings",{method:"PUT",body:JSON.stringify({revisionLimit,retentionDays})});status("Version history retention policy saved.");}
  catch(error){status(error.message)}
});
load();loadSettings();
