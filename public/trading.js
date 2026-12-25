const $=id=>document.getElementById(id);
const message=(text)=>{$("message").textContent=text};
const date=new Date(Date.now()+7*86400000);$("expiry").value=date.toISOString().slice(0,10);$("expiry").min=new Date(Date.now()+86400000).toISOString().slice(0,10);$("expiry").max=new Date(Date.now()+30*86400000).toISOString().slice(0,10);
async function api(path,options={}){const response=await fetch(path,{...options,credentials:"same-origin",cache:"no-store",headers:{"content-type":"application/json",...(options.headers||{})}});const data=await response.json().catch(()=>({error:"Invalid server response."}));if(!response.ok)throw new Error(data.error||"Request failed.");return data}
function actionButton(label,action,kind=""){const button=document.createElement("button");button.type="button";button.textContent=label;if(kind)button.className=kind;button.addEventListener("click",action);return button}
async function load(){const root=$("authorizations");root.replaceChildren();try{const data=await api("/api/trading-authorizations",{method:"GET"});if(!data.authorizations?.length){const p=document.createElement("p");p.className="muted";p.textContent="No trading authorizations saved.";root.append(p);return}
for(const item of data.authorizations){const card=document.createElement("article");card.className="item";const title=document.createElement("strong");title.textContent=item.provider.toUpperCase()+" · account "+item.accountId;const details=document.createElement("p");details.className="small";details.textContent="Status: "+item.status+" · max/order: "+item.maxOrderQuote+" USDT · max/day: "+item.maxDailyQuote+" USDT · slippage: "+item.maxSlippageBps+" bps · expires: "+item.expiresAt+" · withdrawals: disabled · transfers: disabled · live execution: disabled";card.append(title,details);const actions=document.createElement("div");actions.className="actions";
if(item.status==="pending_confirmation"){actions.append(actionButton("Confirm these limits",async()=>{const exact="Confirm Bybit Spot authorization for account "+item.accountId+" with max "+item.maxOrderQuote+" USDT/order, "+item.maxDailyQuote+" USDT/day, "+item.maxSlippageBps+" bps slippage, expiring "+item.expiresAt+"? This still does NOT enable live orders.";if(!confirm(exact))return;try{await api("/api/trading-authorizations/"+item.authorizationId+"/confirm",{method:"POST",body:"{}"});await load()}catch(e){alert(e.message)} },"primary"))}
if(["pending_confirmation","active"].includes(item.status)){actions.append(actionButton("Pause",async()=>{if(!confirm("Pause this trading authorization?"))return;try{await api("/api/trading-authorizations/"+item.authorizationId+"/pause",{method:"POST",body:"{}"});await load()}catch(e){alert(e.message)}}));}
if(item.status!=="revoked"){actions.append(actionButton("Revoke & erase key",async()=>{if(!confirm("Revoke this authorization and erase its encrypted trade key? This cannot be undone."))return;try{await api("/api/trading-authorizations/"+item.authorizationId+"/revoke",{method:"POST",body:"{}"});await load()}catch(e){alert(e.message)} },"danger"))}
card.append(actions);root.append(card)}
}catch(error){const p=document.createElement("p");p.className="muted";p.textContent=error.message;root.append(p)}}
$("trade-form").addEventListener("submit",async event=>{event.preventDefault();const button=$("verify");button.disabled=true;message("Verifying key permissions directly with Bybit…");const expiresAt=new Date($("expiry").value+"T23:59:59.000Z").toISOString();const payload={apiKey:$("api-key").value,apiSecret:$("api-secret").value,maxOrderQuote:Number($("order-cap").value),maxDailyQuote:Number($("daily-cap").value),maxSlippageBps:Number($("slippage").value),expiresAt};try{const data=await api("/api/trading-authorizations/bybit",{method:"POST",body:JSON.stringify(payload)});$("api-key").value="";$("api-secret").value="";message(data.note||"Verified. Review the saved limits below.");await load()}catch(error){message(error.message)}finally{button.disabled=false;$("api-secret").value=""}});
$("refresh").addEventListener("click",load);load();
const marketAlertMessage=(text)=>{$("market-alert-message").textContent=text};
function marketNode(tag,className,text){const node=document.createElement(tag);if(className)node.className=className;if(text!==undefined)node.textContent=String(text);return node}
async function loadMarketAlerts(){
 const watchesRoot=$("market-watchlist"),alertsRoot=$("market-alert-events");
 if(!watchesRoot||!alertsRoot)return;
 try{
  const data=await api("/api/market-alerts",{method:"GET"});
  watchesRoot.replaceChildren();alertsRoot.replaceChildren();
  if(!data.watchlist?.length)watchesRoot.append(marketNode("p","muted","No watched assets yet. Add up to five symbols above."));
  for(const watch of data.watchlist||[]){
   const card=marketNode("article","item"),title=marketNode("strong","",watch.market.toUpperCase()+" · "+watch.symbol);
   const details=marketNode("p","small","Timeframe: "+watch.timeframe+" · cloud scan every 15 minutes · last checked: "+(watch.last_scanned_at||"waiting for first scan"));
   const remove=marketNode("button","","Remove");remove.type="button";remove.addEventListener("click",async()=>{if(!confirm("Remove "+watch.symbol+" from your market watchlist?"))return;try{await api("/api/market-alerts/watchlist/"+encodeURIComponent(watch.watch_id),{method:"DELETE"});await loadMarketAlerts()}catch(e){marketAlertMessage(e.message)}});
   const actions=marketNode("div","actions");actions.append(remove);card.append(title,details,actions);watchesRoot.append(card);
  }
  if(!data.alerts?.length)alertsRoot.append(marketNode("p","muted","No strong opportunity alerts yet. EPLER will add one only when both monitored timeframes align and the setup score reaches 75/100."));
  for(const alert of data.alerts||[]){
   const card=marketNode("article","item"),direction=alert.direction==="buy_watch"?"BUY WATCH":"SELL WATCH";
   const title=marketNode("strong","",direction+" · "+alert.symbol+" · "+alert.score+"/100");
   const summary=alert.summary||{};
   const details=marketNode("p","small",(summary.label||"Strong technical setup")+". Reference price: "+alert.reference_price+". "+(summary.confirmation||""));
   const time=marketNode("p","small",new Date(alert.created_at).toLocaleString());
   card.append(title,details,time);
   if(!alert.read_at){const mark=marketNode("button","","Mark read");mark.type="button";mark.addEventListener("click",async()=>{try{await api("/api/market-alerts/"+encodeURIComponent(alert.alert_id)+"/read",{method:"POST",body:"{}"});await loadMarketAlerts()}catch(e){marketAlertMessage(e.message)}});card.append(mark)}
   alertsRoot.append(card);
  }
  marketAlertMessage("Cloud scanner status: "+(data.limits?.scanEveryMinutes||15)+"-minute checks · alert threshold "+(data.limits?.alertThreshold||75)+"/100 · Binance Spot: available"+(data.providers?.twelveData?" · Twelve Data: configured":" · Twelve Data: not configured, so stocks/forex/commodities will not scan yet")+" · FCM sender: "+(data.pushNotificationsEnabled?"configured":"not configured yet")+".");
 }catch(error){watchesRoot.replaceChildren(marketNode("p","muted",error.message));alertsRoot.replaceChildren()}
}
$("market-watch-form")?.addEventListener("submit",async event=>{
 event.preventDefault();const button=$("market-watch-add");button.disabled=true;marketAlertMessage("Adding market to your cloud watchlist…");
 try{
  const data=await api("/api/market-alerts",{method:"POST",body:JSON.stringify({market:$("market-kind").value,symbol:$("market-symbol").value,timeframe:$("market-timeframe").value})});
  $("market-symbol").value="";marketAlertMessage(data.note||"Added to watchlist.");await loadMarketAlerts();
 }catch(error){marketAlertMessage(error.message)}finally{button.disabled=false}
});
$("market-alert-refresh")?.addEventListener("click",loadMarketAlerts);
loadMarketAlerts();
if(typeof window!=="undefined")window.setInterval(()=>{if(document.visibilityState==="visible")loadMarketAlerts()},60_000);

const pushStatus=$("market-alert-push-status");
window.eplerNativePushToken=async function(token,error){
 if(error){if(pushStatus)pushStatus.textContent=error;return}
 if(!token)return;
 try{
  const result=await api("/api/market-alerts/push-token",{method:"POST",body:JSON.stringify({token})});
  if(pushStatus)pushStatus.textContent=result.deliveryConfigured?"This Android device is registered for market alerts.":"Device registered; server-side Firebase sender credentials still need configuration.";
 }catch(e){if(pushStatus)pushStatus.textContent=e.message+" Open EPLER and sign in to finish registering this device."}
};
// Re-register an opted-in token after the app is reopened, including after Firebase rotates it.
const savedPushToken=window.EplerNative?.getStoredPushToken?.();
if(savedPushToken)window.eplerNativePushToken(savedPushToken,"");
$("market-alert-enable-push")?.addEventListener("click",()=>{
 if(!window.EplerNative||typeof window.EplerNative.requestMarketAlertPush!=="function"){
  if(pushStatus)pushStatus.textContent="Open this page in the EPLER AI Android app to enable native push notifications.";
  return;
 }
 if(pushStatus)pushStatus.textContent="Requesting Android notification permission…";
 if(!window.EplerNative.requestMarketAlertPush()&&pushStatus)pushStatus.textContent="Could not start Android notification registration.";
});
