import type { Env } from "./types";
import { requireSessionOwner } from "./auth";
import { analyzeCandles, type Candle, type MarketKind, type MarketAnalysis } from "./market-intelligence";
import { fetchPublicMarketCandles, fetchTwelveDataCandles } from "./market-data";
import { queueMarketAlertPush } from "./push-notifications";

type MarketAlertMarket = Exclude<MarketKind, "memecoin"> | "memecoin";
type WatchRow = { watch_id:string; owner_id:string; market:MarketAlertMarket; symbol:string; timeframe:string; enabled:number; last_scanned_at:string|null };
type Signal = { direction:"buy_watch"|"sell_watch"; score:number; referencePrice:number; signalKey:string; summary:Record<string,unknown> };
const json=(data:unknown,status=200)=>new Response(JSON.stringify(data),{status,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"}});
const MAX_WATCHES=5, SCAN_INTERVAL_MS=15*60_000;
const DURATIONS:Record<string,number>={"15m":900_000,"1h":3_600_000,"4h":14_400_000,"1d":86_400_000,"1w":604_800_000};

async function owner(request:Request,env:Env):Promise<string|Response>{
 const url=new URL(request.url);
 if(url.protocol!=="https:"||request.headers.get("origin")!==url.origin)return json({error:"Same-origin HTTPS request required."},403);
 const result=await requireSessionOwner(request,env);
 return result instanceof Response?result:result.ownerId;
}
async function readBody(request:Request):Promise<Record<string,unknown>|null>{
 const raw=await request.text();if(raw.length>8192)return null;
 try{const v=JSON.parse(raw);return v&&typeof v==="object"&&!Array.isArray(v)?v as Record<string,unknown>:null}catch{return null}
}
export function validateMarketWatch(value:Record<string,unknown>):{ok:true;market:MarketAlertMarket;symbol:string;timeframe:string}|{ok:false;error:string}{
 const market=value.market, symbol=typeof value.symbol==="string"?value.symbol.trim().toUpperCase():"", timeframe=value.timeframe??"1h";
 if(!["crypto","memecoin","stock","forex","commodity"].includes(String(market)))return{ok:false,error:"Choose crypto, memecoin, stock, forex, or commodity."};
 if(typeof timeframe!=="string"||!["15m","1h","4h","1d"].includes(timeframe))return{ok:false,error:"Choose a supported scan timeframe: 15m, 1h, 4h, or 1d."};
 const validSymbol=market==="forex"?/^[A-Z]{3}\/[A-Z]{3}$/.test(symbol):market==="commodity"?/^[A-Z0-9._/-]{1,24}$/.test(symbol):/^[A-Z0-9._-]{1,24}$/.test(symbol);
 if(!validSymbol)return{ok:false,error:market==="forex"?"Use a forex pair like EUR/USD.":"Use a supported provider symbol, such as BTCUSDT or AAPL."};
 if((market==="crypto"||market==="memecoin")&&!/^[A-Z0-9]{5,24}$/.test(symbol))return{ok:false,error:"Crypto and memecoin watchlists currently require a Binance Spot symbol such as BTCUSDT or PEPEUSDT."};
 return{ok:true,market:market as MarketAlertMarket,symbol,timeframe};
}
function closedCandles(candles:Candle[],timeframe:string,nowMs:number):Candle[]{
 const duration=DURATIONS[timeframe]??DURATIONS["1h"];
 return candles.filter(c=>c.timestamp+duration<=nowMs);
}
function directionalScore(a:MarketAnalysis,direction:"buy_watch"|"sell_watch"):number{
 const bullish=direction==="buy_watch";
 const expectedBias=bullish?"bullish":"bearish";
 if(a.structure.bias!==expectedBias)return 0;
 let score=20;
 const volume=a.indicators.latestVolumeRatio;
 if(volume!==null&&volume>=1.5)score+=20;
 const rsi=a.indicators.rsi14;
 if(bullish?(rsi>=50&&rsi<=68):(rsi>=32&&rsi<=50))score+=15;
 if(bullish?a.structure.latestClose>=a.structure.recentHigh*0.998:a.structure.latestClose<=a.structure.recentLow*1.002)score+=20;
 const atrPct=a.indicators.atr14/a.structure.latestClose*100;
 if(atrPct>=0.2&&atrPct<=5)score+=10;
 if(a.indicators.ema50!==null)score+=5;
 return Math.min(90,score);
}
export function buildMarketSignal(short:MarketAnalysis,long:MarketAnalysis):Signal|null{
 const directions:Array<"buy_watch"|"sell_watch">=["buy_watch","sell_watch"];
 for(const direction of directions){
  const shortScore=directionalScore(short,direction),longScore=directionalScore(long,direction);
  if(shortScore<55||longScore<55)continue;
  const score=Math.min(98,Math.round((shortScore+longScore)/2+10));
  if(score<75)continue;
  const signalKey=short.latestBarAt;
  return{
   direction,score,referencePrice:short.structure.latestClose,signalKey,
   summary:{
    label:direction==="buy_watch"?"Strong bullish setup to review":"Strong bearish setup to review",
    confirmation:`${short.timeframe} and ${long.timeframe} trend structure align`,
    timeframeScores:{[short.timeframe]:shortScore,[long.timeframe]:longScore},
    rsi14:short.indicators.rsi14,relativeVolume:short.indicators.latestVolumeRatio,
    ema20:short.indicators.ema20,ema50:short.indicators.ema50,
    recentSupport:long.structure.recentLow,recentResistance:long.structure.recentHigh,
    limitations:["This is a technical watch alert, not a prediction or guaranteed trade.","Score is a rule-based setup-strength score, not a probability of profit or win rate.","No social/news verification, order-book depth, fees, spread, slippage, or portfolio exposure is included.","Review the live price and risk before deciding. No order is placed."]
   }
  };
 }
 return null;
}
async function fetchAnalysis(env:Env,market:MarketAlertMarket,symbol:string,timeframe:string):Promise<MarketAnalysis>{
 const kind=market as MarketKind;
 const feed=market==="crypto"||market==="memecoin"
  ?await fetchPublicMarketCandles("crypto",symbol,timeframe,120)
  :await (async()=>{if(!env.TWELVEDATA_API_KEY)throw new Error("Twelve Data is not configured; stock, forex, and commodity alerts are paused.");return fetchTwelveDataCandles(market,symbol,timeframe,120,env.TWELVEDATA_API_KEY)})();
 const candles=closedCandles(feed.candles,timeframe,Date.now());
 if(candles.length<50)throw new Error("Not enough fully closed candles to evaluate a reliable multi-timeframe setup.");
 const last=candles[candles.length-1],age=Date.now()-(last.timestamp+DURATIONS[timeframe]);
 if(age>DURATIONS[timeframe]*2)throw new Error("Market data is stale; no alert generated.");
 return analyzeCandles({market:kind,symbol,timeframe,candles});
}
export async function handleMarketAlertRoutes(request:Request,env:Env,url:URL):Promise<Response>{
 if(!url.pathname.startsWith("/api/market-alerts"))return json({error:"Not found."},404);
 if(!env.MEDIA_DB)return json({error:"Market alert storage is not configured."},503);
 const ownerId=await owner(request,env);if(ownerId instanceof Response)return ownerId;
 if(url.pathname==="/api/market-alerts"&&request.method==="GET"){
  const [watches,alerts]=await Promise.all([
   env.MEDIA_DB.prepare("SELECT watch_id,market,symbol,timeframe,enabled,last_scanned_at,created_at FROM market_alert_watchlist WHERE owner_id=? ORDER BY created_at DESC").bind(ownerId).all(),
   env.MEDIA_DB.prepare("SELECT alert_id,market,symbol,direction,score,reference_price,summary_json,created_at,read_at FROM market_alert_events WHERE owner_id=? ORDER BY created_at DESC LIMIT 50").bind(ownerId).all()
  ]);
  return json({watchlist:watches.results||[],alerts:(alerts.results||[]).map((r:Record<string,unknown>)=>({...r,summary:parseJson(r.summary_json)})),limits:{maxWatchlist:MAX_WATCHES,scanEveryMinutes:15,alertThreshold:75},providers:{binanceSpot:true,twelveData:!!env.TWELVEDATA_API_KEY},delivery:"persistent_in_app_inbox",pushNotificationsEnabled:!!(env.FCM_PROJECT_ID&&env.FCM_CLIENT_EMAIL&&env.FCM_PRIVATE_KEY),pushRegistrationRoute:"/api/market-alerts/push-token"});
 }
 if(url.pathname==="/api/market-alerts"&&request.method==="POST"){
  const value=await readBody(request);if(!value)return json({error:"A valid JSON object under 8 KB is required."},400);
  const valid=validateMarketWatch(value);if(!valid.ok)return json({error:valid.error},400);
  const existing=await env.MEDIA_DB.prepare("SELECT watch_id FROM market_alert_watchlist WHERE owner_id=? AND market=? AND symbol=? AND timeframe=?").bind(ownerId,valid.market,valid.symbol,valid.timeframe).first<{watch_id:string}>();
  if(existing)return json({error:"This asset is already on your watchlist."},409);
  const count=await env.MEDIA_DB.prepare("SELECT COUNT(*) AS count FROM market_alert_watchlist WHERE owner_id=?").bind(ownerId).first<{count:number}>();
  if((count?.count??0)>=MAX_WATCHES)return json({error:"The first version supports up to five watched assets per account."},409);
  const id=crypto.randomUUID(),now=new Date().toISOString();
  await env.MEDIA_DB.prepare("INSERT INTO market_alert_watchlist(watch_id,owner_id,market,symbol,timeframe,enabled,created_at) VALUES(?,?,?,?,?,1,?)").bind(id,ownerId,valid.market,valid.symbol,valid.timeframe,now).run();
  return json({watch:{watchId:id,...valid,enabled:true,createdAt:now},note:"Added to the cloud watchlist. The scanner checks every 15 minutes when the required market feed is available. No trade is placed."},201);
 }
 const remove=url.pathname.match(/^\/api\/market-alerts\/watchlist\/([0-9a-f-]{36})$/i);
 if(remove&&request.method==="DELETE"){
  const result=await env.MEDIA_DB.prepare("DELETE FROM market_alert_watchlist WHERE watch_id=? AND owner_id=?").bind(remove[1],ownerId).run();
  return result.meta.changes?json({removed:true,watchId:remove[1]}):json({error:"Watchlist item not found."},404);
 }
 const read=url.pathname.match(/^\/api\/market-alerts\/([0-9a-f-]{36})\/read$/i);
 if(read&&request.method==="POST"){
  const now=new Date().toISOString();
  const result=await env.MEDIA_DB.prepare("UPDATE market_alert_events SET read_at=? WHERE alert_id=? AND owner_id=? AND read_at IS NULL").bind(now,read[1],ownerId).run();
  return json({markedRead:result.meta.changes>0});
 }
 return json({error:"Market alert route not found."},404);
}
function parseJson(value:unknown):unknown{try{return JSON.parse(String(value??"{}"))}catch{return{}}}

/** Cloud cron keeps scanning while the phone is offline. It creates inbox alerts only. */
export async function processMarketAlerts(env:Env,now=new Date()):Promise<{checked:number;created:number;errors:number}>{
 if(!env.MEDIA_DB)return{checked:0,created:0,errors:0};
 const dueBefore=new Date(now.getTime()-SCAN_INTERVAL_MS).toISOString();
 const rows=await env.MEDIA_DB.prepare("SELECT watch_id,owner_id,market,symbol,timeframe,enabled,last_scanned_at FROM market_alert_watchlist WHERE enabled=1 AND (last_scanned_at IS NULL OR last_scanned_at<=?) ORDER BY COALESCE(last_scanned_at,'1970-01-01') LIMIT 5").bind(dueBefore).all<WatchRow>();
 let checked=0,created=0,errors=0;
 for(const watch of rows.results||[]){
  const stamp=now.toISOString();
  try{
   const short=await fetchAnalysis(env,watch.market,watch.symbol,watch.timeframe);
   const longFrame=watch.timeframe==="1d"?"1w":watch.timeframe==="4h"?"1d":"4h";
   const long=await fetchAnalysis(env,watch.market,watch.symbol,longFrame);
   const signal=buildMarketSignal(short,long);
   if(signal){
    const alertId=crypto.randomUUID();
    const result=await env.MEDIA_DB.prepare("INSERT OR IGNORE INTO market_alert_events(alert_id,watch_id,owner_id,market,symbol,direction,score,reference_price,signal_key,summary_json,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)")
     .bind(alertId,watch.watch_id,watch.owner_id,watch.market,watch.symbol,signal.direction,signal.score,signal.referencePrice,signal.signalKey,JSON.stringify(signal.summary),stamp).run();
    if(result.meta.changes){created++;await queueMarketAlertPush(env,alertId,watch.owner_id)}
   }
  }catch(error){errors++;console.error("Market alert scan failed",watch.market,watch.symbol,error instanceof Error?error.message:"unknown error");}
  await env.MEDIA_DB.prepare("UPDATE market_alert_watchlist SET last_scanned_at=? WHERE watch_id=?").bind(stamp,watch.watch_id).run();
  checked++;
 }
 return{checked,created,errors};
}
