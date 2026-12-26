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
let allMemories=[];
function render(memories){
  allMemories=Array.isArray(memories)?memories:[];
  const query=(document.getElementById("memory-search")?.value||"").trim().toLocaleLowerCase();
  const visible=allMemories.filter(memory=>{
    if(!query)return true;
    return [memory.title,memory.category,memory.content].some(value=>
      String(value||"").toLocaleLowerCase().includes(query)
    );
  });
  items.replaceChildren();
  if(!visible.length){
    const p=document.createElement("p");p.className="muted";
    p.textContent=query?"No saved memories match your search.":"No saved memories yet.";
    items.append(p);
    status(query?"No matching memories.":"No saved memories yet. Maximum 100.");
    return;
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
  try{const data=await api("/api/memory");render(data.memories||[])}
  catch(error){render([]);status(error.message)}
}
document.getElementById("memory-search").addEventListener("input",()=>render(allMemories));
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
