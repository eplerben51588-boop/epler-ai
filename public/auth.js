const $=id=>document.getElementById(id);
const loginPanel=$("login-panel"),setupPanel=$("setup-panel"),securityPanel=$("security-panel"),message=$("message");
function showError(text){message.textContent=text}
function showPanel(which){loginPanel.hidden=which!=="login";setupPanel.hidden=which!=="setup";securityPanel.hidden=which!=="security";message.textContent=""}
$("show-setup").addEventListener("click",()=>showPanel("setup"));
$("show-login").addEventListener("click",()=>showPanel("login"));
async function request(url,body,headers={}){const response=await fetch(url,{method:"POST",credentials:"same-origin",headers:{"content-type":"application/json",...headers},body:JSON.stringify(body)});let data={};try{data=await response.json()}catch{}if(!response.ok)throw new Error(data.error||"Request failed.");return data}
$("login-form").addEventListener("submit",async event=>{event.preventDefault();const button=$("login-button");button.disabled=true;message.textContent="Signing in…";try{await request("/api/auth/login",{email:$("login-email").value,password:$("login-password").value});location.assign("/")}catch(error){showError(error.message)}finally{button.disabled=false}});
$("setup-form").addEventListener("submit",async event=>{event.preventDefault();const button=$("setup-button");button.disabled=true;message.textContent="Creating the owner account…";try{await request("/api/auth/bootstrap",{email:$("setup-email").value,password:$("setup-password").value},{"x-epler-setup-key":$("setup-key").value});$("setup-key").value="";$("setup-password").value="";location.assign("/")}catch(error){showError(error.message)}finally{button.disabled=false}});
$("password-form").addEventListener("submit",async event=>{event.preventDefault();const button=$("password-button");button.disabled=true;message.textContent="Updating password…";try{await request("/api/auth/password",{currentPassword:$("current-password").value,newPassword:$("new-password").value});$("current-password").value="";$("new-password").value="";showError("Password changed. Other active sessions have been signed out.")}catch(error){showError(error.message)}finally{button.disabled=false}});
async function loadSessions(){
 const list=$("session-list");list.textContent="Loading active sessions…";
 try{
  const response=await fetch("/api/auth/sessions",{credentials:"same-origin",cache:"no-store"});
  const data=await response.json();if(!response.ok)throw new Error(data.error||"Could not load sessions.");
  list.replaceChildren();
  if(!Array.isArray(data.sessions)||!data.sessions.length){list.textContent="No active sessions found.";return}
  for(const session of data.sessions){
   const item=document.createElement("div");item.className="session-item";
   const details=document.createElement("div");
   const title=document.createElement("strong");title.textContent=session.current?"This device":"Signed-in session";
   const created=document.createElement("p");created.textContent="Started: "+new Date(session.createdAt).toLocaleString();
   const expires=document.createElement("p");expires.textContent="Expires: "+new Date(session.expiresAt).toLocaleString();
   details.append(title,created,expires);item.append(details);
   if(session.current){const current=document.createElement("span");current.className="session-current";current.textContent="Current";item.append(current)}
   else{const revoke=document.createElement("button");revoke.type="button";revoke.className="secondary";revoke.textContent="Revoke";revoke.addEventListener("click",async()=>{
    if(!confirm("Revoke this session? That device will need to sign in again."))return;
    revoke.disabled=true;try{await request("/api/auth/sessions/revoke",{sessionId:session.sessionId});await loadSessions();showError("Selected session revoked.")}catch(error){showError(error.message);revoke.disabled=false}
   });item.append(revoke)}
   list.append(item);
  }
 }catch(error){list.textContent=error.message}
}
$("refresh-sessions").addEventListener("click",loadSessions);
$("logout-button").addEventListener("click",async()=>{
 const button=$("logout-button");button.disabled=true;
 try{
  const token=window.EplerNative?.getStoredPushToken?.();
  let pushTokenForLogout=token||null;
  if(token){
   try{
    const response=await fetch("/api/market-alerts/push-token",{method:"DELETE",credentials:"same-origin",headers:{"content-type":"application/json"},body:JSON.stringify({token})});
    if(response.ok){
     window.EplerNative?.clearStoredPushToken?.();
     pushTokenForLogout=null;
    }
   }catch{}
  }
  const logout=await request("/api/auth/logout",{pushToken:pushTokenForLogout});
  if(logout.pushTokenUnregistered)window.EplerNative?.clearStoredPushToken?.();
  try{sessionStorage.removeItem("epler-ai-chat-session-v1")}catch{}
  location.assign("/auth.html")
 }catch(error){showError(error.message);button.disabled=false}
});
(async()=>{try{const response=await fetch("/api/auth/session",{credentials:"same-origin",cache:"no-store"});const data=await response.json();if(data.authenticated){$("signed-in-as").textContent="Signed in as "+(data.email||"owner");showPanel("security");await loadSessions()}else showPanel("login")}catch{showPanel("login")}})();
