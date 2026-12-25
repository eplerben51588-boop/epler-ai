const $=id=>document.getElementById(id);
const loginPanel=$("login-panel"),setupPanel=$("setup-panel"),message=$("message");
function showError(text){message.textContent=text}
function showPanel(which){loginPanel.hidden=which!=="login";setupPanel.hidden=which!=="setup";message.textContent=""}
$("show-setup").addEventListener("click",()=>showPanel("setup"));
$("show-login").addEventListener("click",()=>showPanel("login"));
async function submit(url,body,headers={}){const response=await fetch(url,{method:"POST",credentials:"same-origin",headers:{"content-type":"application/json",...headers},body:JSON.stringify(body)});let data={};try{data=await response.json()}catch{}if(!response.ok)throw new Error(data.error||"Authentication failed.");return data}
$("login-form").addEventListener("submit",async event=>{event.preventDefault();const button=$("login-button");button.disabled=true;message.textContent="Signing in…";try{await submit("/api/auth/login",{email:$("login-email").value,password:$("login-password").value});location.assign("/")}catch(error){showError(error.message)}finally{button.disabled=false}});
$("setup-form").addEventListener("submit",async event=>{event.preventDefault();const button=$("setup-button");button.disabled=true;message.textContent="Creating the owner account…";try{await submit("/api/auth/bootstrap",{email:$("setup-email").value,password:$("setup-password").value},{"x-epler-setup-key":$("setup-key").value});$("setup-key").value="";$("setup-password").value="";location.assign("/")}catch(error){showError(error.message)}finally{button.disabled=false}});
(async()=>{try{const response=await fetch("/api/auth/session",{credentials:"same-origin",cache:"no-store"});const data=await response.json();if(data.authenticated)location.replace("/")}catch{}})();
