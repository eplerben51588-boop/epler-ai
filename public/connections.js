const services=[
 {id:"facebook",name:"Facebook",initials:"f",group:"social",desc:"Pages, eligible account insights, and approved publishing."},
 {id:"instagram",name:"Instagram",initials:"IG",group:"social",desc:"Professional account content, insights, and eligible publishing."},
 {id:"threads",name:"Threads",initials:"Th",group:"social",desc:"Threads profile, content, and eligible publishing."},
 {id:"tiktok",name:"TikTok",initials:"Tk",group:"social",desc:"Creator account content and eligible publishing tools."},
 {id:"messenger",name:"Messenger",initials:"Ms",group:"messaging",desc:"Business messaging where Meta’s approved messaging APIs allow it; personal inbox access is not assumed."},
 {id:"whatsapp",name:"WhatsApp",initials:"Wa",group:"messaging",desc:"WhatsApp Business Platform workflows where eligible; not automatic access to personal chats."},
 {id:"telegram",name:"Telegram",initials:"Tg",group:"messaging",desc:"Bot-based messaging and workflows; user-account automation has separate restrictions."},
 {id:"gmail",name:"Gmail",initials:"G",group:"email",desc:"Email and attachment workflows through Google authorization."},
 {id:"outlook",name:"Outlook",initials:"O",group:"email",desc:"Microsoft email and calendar workflows through Microsoft authorization."},
 {id:"shopee",name:"Shopee",initials:"Sh",group:"shopping",desc:"Seller, affiliate, or shop integrations only where Shopee grants API access."},
 {id:"tiktok-shop",name:"TikTok Shop",initials:"TS",group:"shopping",desc:"Shop seller/affiliate tools subject to market eligibility and partner APIs."},
 {id:"lazada",name:"Lazada",initials:"Lz",group:"shopping",desc:"Seller and affiliate workflows through eligible Lazada integrations."},
 {id:"shopify",name:"Shopify",initials:"S",group:"shopping",desc:"Store catalog, orders, and fulfillment workflows with approved Shopify scopes."},
 {id:"amazon-seller",name:"Amazon Seller",initials:"Am",group:"shopping",desc:"Seller Central workflows subject to Selling Partner API role approval."},
 {id:"ebay",name:"eBay",initials:"eB",group:"shopping",desc:"Marketplace listings and order tools through eligible eBay APIs."},
 {id:"etsy",name:"Etsy",initials:"Et",group:"shopping",desc:"Shop management and listings through approved Etsy API access."},
 {id:"coinsph",name:"Coins.ph",initials:"C",group:"finance",desc:"Read-only balance access and Spot-only limit-order preflight are implemented. Exact-order approval is required; live order submission remains disabled. No transfers or withdrawals."},
 {id:"maya",name:"Maya",initials:"M",group:"finance",desc:"Not connectable yet. Requires an approved Maya partner API for the exact wallet product; no personal-wallet scraping or password login."},
 {id:"gcash",name:"GCash",initials:"G",group:"finance",desc:"Not connectable yet. Requires an approved GCash partner API for the exact wallet product; no personal-wallet scraping or password login."},
 {id:"binance",name:"Binance",initials:"B",group:"finance",desc:"Exchange data and trading scopes only through official API authorization; withdrawals must remain disabled."},
 {id:"bybit",name:"Bybit",initials:"By",group:"finance",desc:"Exchange data and trading scopes only through official API authorization; withdrawals must remain disabled."},
 {id:"okx",name:"OKX",initials:"OK",group:"finance",desc:"Exchange data and trading scopes only through official API authorization; withdrawals must remain disabled."},
 {id:"kraken",name:"Kraken",initials:"Kr",group:"finance",desc:"Exchange data and trading scopes only through official API authorization; withdrawals must remain disabled."},
 {id:"coinbase",name:"Coinbase",initials:"Cb",group:"finance",desc:"Exchange data and trading scopes only through official API authorization; transfers require separate approval."},
 {id:"interactive-brokers",name:"Interactive Brokers",initials:"IB",group:"finance",desc:"Brokerage account connection only through an approved official integration and eligible account permissions."},
 {id:"etoro",name:"eToro",initials:"eT",group:"finance",desc:"Brokerage account connection only where an official supported API or partner authorization is available."},
 {id:"youtube",name:"YouTube",initials:"Yt",group:"other",desc:"Channel uploads and analytics through Google/YouTube APIs."},
 {id:"pinterest",name:"Pinterest",initials:"P",group:"other",desc:"Business account content and analytics where supported."},
 {id:"x",name:"X",initials:"X",group:"other",desc:"Account features depend on current API access and plan."},
 {id:"linkedin",name:"LinkedIn",initials:"in",group:"other",desc:"Page and professional publishing features subject to API approval."}
];
const DEFAULT_ACCOUNT_LIMIT=3;
const accountCounts=Object.fromEntries(services.map(service=>[service.id,0]));
let connectedAccounts=[];
let configuredProviders=[];
let financialApiProviders=[];
let financialProviderStatus=[];
let providerAccountLimits={};
const balanceSnapshots={};
let savedProfiles=[];
// Provider-specific limits will be supplied by verified integration metadata.
const accountLimit=service=>service.maxAccounts||providerAccountLimits[service.id]||DEFAULT_ACCOUNT_LIMIT;
const labels={social:"Social media",messaging:"Messaging",email:"Email",shopping:"Shopping & seller tools",finance:"Financial & trading apps",other:"Other platforms"};
const catalog=document.getElementById("catalog");
function render(){
 const q=document.getElementById("search").value.trim().toLowerCase(), filter=document.getElementById("filter").value;
 catalog.replaceChildren();
 for(const group of Object.keys(labels)){
  const matches=services.filter(s=>(filter==="all"||filter===group)&&s.group===group&&(s.name+" "+s.desc).toLowerCase().includes(q));
  if(!matches.length)continue;
  const section=document.createElement("section");section.className="group";
  const heading=document.createElement("h2");heading.textContent=labels[group];section.append(heading);
  const grid=document.createElement("div");grid.className="grid";
  for(const service of matches){
   const card=document.createElement("article");card.className="card";
   const head=document.createElement("div");head.className="head";
   const logo=document.createElement("div");logo.className="logo";logo.textContent=service.initials;
   const nameWrap=document.createElement("div");const name=document.createElement("div");name.className="name";name.textContent=service.name;
   const kind=document.createElement("div");kind.className="kind";kind.textContent=labels[group];nameWrap.append(name,kind);head.append(logo,nameWrap);
   const desc=document.createElement("p");desc.className="desc";desc.textContent=service.desc;
   const readiness=financialProviderStatus.find(item=>item&&item.provider===service.id);
   let capability=null;
   if(readiness){
    capability=document.createElement("p");capability.className="kind";
    capability.textContent=typeof readiness.explanation==="string"?readiness.explanation:
     readiness.status==="read_only_api_available"?"Read-only balance access available.":
     readiness.status==="official_partner_integration_required"?"Official partner integration required; connection disabled.":
     "Dedicated provider adapter not available.";
   }
   const foot=document.createElement("div");foot.className="foot";
   const count=accountCounts[service.id]||0,limit=accountLimit(service);
   const state=document.createElement("span");state.className="state";state.textContent=count+" / "+limit+" accounts connected";
   const connect=document.createElement("button");connect.type="button";connect.className="btn";
   const financialReady=financialApiProviders.includes(service.id);
   const configured=configuredProviders.includes(service.id)||financialReady;
   connect.textContent=configured?"Add account":"Not available yet";
   connect.disabled=!configured || count>=limit;
   connect.title=financialReady?"Add a read-only key, or a Coins.ph Spot-and-Account key with no wallet/fiat/transfer/withdrawal permissions.":configured?"Continue to the provider official authorization page.":"This provider is listed, but its official integration is not configured yet.";
   connect.addEventListener("click",async()=>{
    if(financialReady){openFinancialConnect(service);return;}
    connect.disabled=true;connect.textContent="Connecting…";
    try{
     const response=await fetch("/api/connections/"+encodeURIComponent(service.id)+"/start",{method:"POST",credentials:"same-origin",headers:{"content-type":"application/json"}});
     const data=await response.json();
     if(!response.ok)throw new Error(data.error||"Could not start authorization.");
     if(!data.authorizationUrl||!data.authorizationUrl.startsWith("https://"))throw new Error("Provider returned an invalid authorization URL.");
     window.location.assign(data.authorizationUrl);
    }catch(error){alert(error.message||"Could not start authorization.");connect.disabled=false;connect.textContent=configured?"Add account":"Not available yet";}
   });
   const accountHint=document.createElement("p");accountHint.className="kind";accountHint.textContent="Target: up to "+limit+" separate accounts · each account will have its own permissions and disconnect control.";
   foot.append(state,connect);card.append(head,desc);if(capability)card.append(capability);card.append(accountHint,foot);
   const canSaveProfile=["facebook","youtube","instagram","threads","tiktok","gmail","outlook"].includes(service.id);
   if(canSaveProfile){
    const addProfile=document.createElement("button");addProfile.type="button";addProfile.className="btn";addProfile.textContent="Save profile / email";
    addProfile.addEventListener("click",async()=>{
     const isEmail=["gmail","outlook"].includes(service.id);
     const value=prompt(isEmail?"Email address:":"Official profile URL:");
     if(value===null||!value.trim())return;
     const label=prompt("Account label:",service.name+" account");
     if(label===null||!label.trim())return;
     addProfile.disabled=true;
     try{const res=await fetch("/api/account-profiles",{method:"POST",credentials:"same-origin",headers:{"content-type":"application/json"},body:JSON.stringify({provider:service.id,label:label.trim(),...(isEmail?{email:value.trim()}:{profileUrl:value.trim()})})});const data=await res.json();if(!res.ok)throw new Error(data.error||"Could not save profile.");await loadAccounts()}
     catch(error){alert(error.message||"Could not save profile.");addProfile.disabled=false}
    });
    const profileHead=document.createElement("div");profileHead.className="foot";profileHead.style.marginTop="8px";profileHead.append(addProfile);card.append(profileHead);
   }
   for(const profile of savedProfiles.filter(p=>p.provider===service.id)){
    const line=document.createElement("div");line.className="foot";line.style.marginTop="8px";
    const detail=document.createElement("span");detail.className="kind";detail.textContent=profile.account_label+" · "+(profile.email_address||profile.profile_url)+" · saved, not connected";
    const removeProfile=document.createElement("button");removeProfile.type="button";removeProfile.className="btn";removeProfile.textContent="Remove";
    removeProfile.addEventListener("click",async()=>{if(!confirm("Remove this saved profile reference?"))return;removeProfile.disabled=true;try{const res=await fetch("/api/account-profiles?id="+encodeURIComponent(profile.profile_id),{method:"DELETE",credentials:"same-origin"});const data=await res.json();if(!res.ok)throw new Error(data.error||"Remove failed.");await loadAccounts()}catch(error){alert(error.message||"Remove failed.");removeProfile.disabled=false}});
    line.append(detail,removeProfile);card.append(line);
   }
   const accounts=connectedAccounts.filter(a=>a.provider===service.id);
   for(const account of accounts){
    const line=document.createElement("div");line.className="foot";line.style.marginTop="9px";
    const label=document.createElement("span");label.className="kind";label.textContent=account.account_label+" · "+account.status;
    const actions=document.createElement("div");actions.className="foot";
    const rename=document.createElement("button");rename.type="button";rename.className="btn";rename.textContent="Rename";
    rename.addEventListener("click",async()=>{
     const next=prompt("Account label (1–80 characters):",account.account_label||"");
     if(next===null)return;
     rename.disabled=true;
     try{const res=await fetch("/api/connections/"+encodeURIComponent(account.connection_id),{method:"PATCH",credentials:"same-origin",headers:{"content-type":"application/json"},body:JSON.stringify({label:next})});const data=await res.json();if(!res.ok)throw new Error(data.error||"Rename failed.");await loadAccounts()}
     catch(error){alert(error.message||"Rename failed.");rename.disabled=false}
    });
    if(account.status==="connected"&&(["binance","bybit"].includes(account.provider)||(account.provider==="coinsph"&&Array.isArray(account.scopes)&&account.scopes.includes("balances")))){
     const readBalance=document.createElement("button");readBalance.type="button";readBalance.className="btn";readBalance.textContent="Read balances once";
     readBalance.addEventListener("click",async()=>{
      readBalance.disabled=true;readBalance.textContent="Reading…";
      try{
       const res=await fetch("/api/financial-connections/"+encodeURIComponent(account.connection_id)+"/balances",{method:"POST",credentials:"same-origin",headers:{"content-type":"application/json"},body:"{}"});
       const data=await res.json();if(!res.ok)throw new Error(data.error||"Balance read failed.");
       balanceSnapshots[account.connection_id]=data.balances||[];
       await loadAccounts();
      }catch(error){alert(error.message||"Balance read failed.");readBalance.disabled=false;readBalance.textContent="Read balances once";}
     });
     actions.append(readBalance);
    }
    if(account.provider==="coinsph"&&account.status==="connected"&&Array.isArray(account.scopes)&&account.scopes.includes("trade_prepare")){
     const prepareOrder=document.createElement("button");prepareOrder.type="button";prepareOrder.className="btn";prepareOrder.textContent="Prepare Spot limit order";
     prepareOrder.addEventListener("click",async()=>{
      const symbol=prompt("Coins.ph trading pair (example: BTCPHP):","BTCPHP");if(!symbol)return;
      const side=(prompt("Side: BUY or SELL","BUY")||"").trim().toUpperCase();if(side!=="BUY"&&side!=="SELL"){alert("Choose BUY or SELL.");return}
      const quantity=prompt("Exact base-asset quantity (example: 0.001):","0.001");if(!quantity)return;
      const price=prompt("Exact limit price in quote currency:");if(!price)return;
      prepareOrder.disabled=true;prepareOrder.textContent="Checking order…";
      try{
       const res=await fetch("/api/coinsph/orders/prepare",{method:"POST",credentials:"same-origin",headers:{"content-type":"application/json"},body:JSON.stringify({connectionId:account.connection_id,symbol,side,quantity,price})});
       const data=await res.json();if(!res.ok)throw new Error(data.error||"Order preflight failed.");
       const order=data.intent;
       const details="Coins.ph Spot LIMIT order\\n"+order.side+" "+order.quantity+" "+order.symbol+" at "+order.price+"\\nEstimated quote notional: "+order.estimatedQuoteNotional+"\\nExpires: "+order.expiresAt+"\\n\\nProvider test-order preflight passed. Live order sent: NO.";
       if(data.liveExecutionEnabled===true){
        if(!confirm(details+"\\n\\nPlace this exact order now?"))return;
        const confirmed=await fetch("/api/coinsph/orders/"+encodeURIComponent(order.intentId)+"/confirm",{method:"POST",credentials:"same-origin",headers:{"content-type":"application/json"},body:JSON.stringify({confirm:"PLACE_THIS_COINS_PH_ORDER"})});
        const result=await confirmed.json();if(!confirmed.ok)throw new Error(result.note||result.error||"Order confirmation failed.");
        alert(result.note||"Coins.ph accepted the order.");
       }else{
        alert(details+"\\n\\nLive submission is disabled in this build. No order has been placed.");
       }
      }catch(error){alert(error.message||"Could not prepare the Coins.ph order.");}
      finally{prepareOrder.disabled=false;prepareOrder.textContent="Prepare Spot limit order";}
     });
     actions.append(prepareOrder);
    }
    const refresh=document.createElement("button");refresh.type="button";refresh.className="btn";refresh.textContent="Refresh token";
    refresh.disabled=account.status==="disconnected";
    refresh.addEventListener("click",async()=>{
     refresh.disabled=true;refresh.textContent="Refreshing…";
     try{const res=await fetch("/api/connections/"+encodeURIComponent(account.connection_id)+"/refresh",{method:"POST",credentials:"same-origin",headers:{"content-type":"application/json"}});const data=await res.json();if(!res.ok)throw new Error(data.error||"Token refresh failed.");await loadAccounts()}
     catch(error){alert(error.message||"Token refresh failed.");refresh.disabled=false;refresh.textContent="Refresh token"}
    });
    const remove=document.createElement("button");remove.type="button";remove.className="btn";remove.textContent="Disconnect";
    remove.addEventListener("click",async()=>{
     if(!confirm("Disconnect "+account.account_label+"? This erases the locally stored credential and revokes EPLER AI permissions. For exchange API keys, you must also delete the key in the provider's security settings."))return;
     remove.disabled=true;
     try{const res=await fetch("/api/connections/"+encodeURIComponent(account.connection_id),{method:"DELETE",credentials:"same-origin"});const data=await res.json();if(!res.ok)throw new Error(data.error||"Disconnect failed.");await loadAccounts()}
     catch(error){alert(error.message||"Disconnect failed.");remove.disabled=false}
    });
    actions.append(rename,remove);
    if(!["binance","bybit"].includes(account.provider))actions.append(refresh);
    line.append(label,actions);card.append(line);
    if(balanceSnapshots[account.connection_id]){
     const output=document.createElement("pre");output.className="balance-output";output.textContent=JSON.stringify(balanceSnapshots[account.connection_id],null,2);card.append(output);
    }
   }
   grid.append(card);
  }
  section.append(grid);catalog.append(section);
 }
 if(!catalog.children.length){const empty=document.createElement("p");empty.className="muted";empty.textContent="No services match your search.";catalog.append(empty);}
}
async function loadAccounts(){
 try{
  const [res,profilesRes]=await Promise.all([fetch("/api/connections",{credentials:"same-origin"}),fetch("/api/account-profiles",{credentials:"same-origin"})]);
  if(res.ok){const data=await res.json();connectedAccounts=Array.isArray(data.accounts)?data.accounts:[];configuredProviders=Array.isArray(data.configuredProviders)?data.configuredProviders:[];financialApiProviders=Array.isArray(data.financialApiProviders)?data.financialApiProviders:[];financialProviderStatus=Array.isArray(data.financialProviderStatus)?data.financialProviderStatus:[];providerAccountLimits=data.providerAccountLimits&&typeof data.providerAccountLimits==="object"?data.providerAccountLimits:{ };}
  if(profilesRes.ok){const data=await profilesRes.json();savedProfiles=Array.isArray(data.profiles)?data.profiles:[];}
 }catch{}
 for(const service of services)accountCounts[service.id]=connectedAccounts.filter(a=>a.provider===service.id&&(a.status==="connected"||a.status==="needs_reauthorization")).length;
 render();
}
document.getElementById("search").addEventListener("input",render);
document.getElementById("filter").addEventListener("change",render);
const requestedCategory=new URLSearchParams(window.location.search).get("category");
if(Object.prototype.hasOwnProperty.call(labels,requestedCategory))document.getElementById("filter").value=requestedCategory;
loadAccounts();


function openFinancialConnect(service){
 const dialog=document.getElementById("financial-connect-dialog");
 const provider=document.getElementById("financial-provider");
 const title=document.getElementById("financial-connect-title");
 const form=document.getElementById("financial-connect-form");
 const mode=document.getElementById("financial-connection-mode");
 form.reset();
 provider.value=service.id;
 title.textContent="Connect "+service.name;
 mode.value="read-only";
 mode.querySelector('option[value="coinsph-spot"]').disabled=service.id!=="coinsph";
 mode.hidden=service.id!=="coinsph";
 dialog.showModal();
}
document.getElementById("financial-connect-form").addEventListener("submit",async event=>{
 event.preventDefault();
 const form=event.currentTarget;
 const submit=form.querySelector('button[type="submit"]');
 const apiKey=document.getElementById("financial-api-key");
 const apiSecret=document.getElementById("financial-api-secret");
 submit.disabled=true;submit.textContent="Verifying securely…";
 try{
  const providerId=document.getElementById("financial-provider").value;
  const mode=document.getElementById("financial-connection-mode").value;
  const endpoint=providerId==="coinsph"&&mode==="coinsph-spot"?"/api/coinsph/trading/connect":"/api/financial-connections/"+encodeURIComponent(providerId);
  const response=await fetch(endpoint,{
   method:"POST",credentials:"same-origin",headers:{"content-type":"application/json"},
   body:JSON.stringify({apiKey:apiKey.value,apiSecret:apiSecret.value,label:document.getElementById("financial-account-label").value})
  });
  const data=await response.json();
  if(!response.ok)throw new Error(data.error||"Could not verify this read-only API key.");
  apiKey.value="";apiSecret.value="";document.getElementById("financial-connect-dialog").close();
  await loadAccounts();
  alert(mode==="coinsph-spot"?"Coins.ph Spot-only API key connected. Order preflight is available, but live order submission remains disabled. No wallet, fiat, transfer, or withdrawal permissions were accepted.":"Read-only account connected. You can choose Read balances once on its account card. No trading or withdrawal access was granted.");
 }catch(error){alert(error.message||"Connection failed.");}
 finally{apiKey.value="";apiSecret.value="";submit.disabled=false;submit.textContent="Verify and connect";}
});
document.getElementById("financial-connect-cancel").addEventListener("click",()=>document.getElementById("financial-connect-dialog").close());
