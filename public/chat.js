/**
 * EPLER AI chat client.
 * All conversation text is inserted with textContent to prevent HTML injection.
 */
const chatMessages = document.getElementById("chat-messages");
const userInput = document.getElementById("user-input");
const sendButton = document.getElementById("send-button");
const typingIndicator = document.getElementById("typing-indicator");
const statusIndicator = document.getElementById("connection-status");
const clearButton = document.getElementById("clear-button");
const voiceButton = document.getElementById("voice-button");
const speakButton = document.getElementById("speak-button");
const chatFileInput = document.getElementById("chat-file-input");
const attachFileButton = document.getElementById("attach-file-button");
const attachmentStatus = document.getElementById("attachment-status");
let pendingFileAssetIds = [];
const companion = document.getElementById("epler-companion");
const companionCaption = document.getElementById("companion-caption");
const companionStateLabel = document.getElementById("companion-state-label");

function setCompanionState(state, caption) {
  if (!companion) return;
  const allowed = ["idle", "listening", "thinking", "speaking"];
  const next = allowed.includes(state) ? state : "idle";
  companion.dataset.state = next;
  if (companionStateLabel) companionStateLabel.textContent = next.toUpperCase();
  if (caption && companionCaption) companionCaption.textContent = caption;
}
let speechSequence = 0;
let activeSpeechId = null;
let activeBrowserUtterance = null;

function resetCompanionSpeech(caption = "I'm here. What shall we do next?") {
  activeSpeechId = null;
  activeBrowserUtterance = null;
  companion?.style.removeProperty("--speech-open");
  setCompanionState("idle", caption);
}

function stopCompanionSpeech(caption) {
  const nativeWasActive = activeSpeechId !== null && window.EplerNative &&
    typeof window.EplerNative.stopSpeech === "function";
  activeSpeechId = null;
  activeBrowserUtterance = null;
  if ("speechSynthesis" in window) {
    try { window.speechSynthesis.cancel(); } catch {}
  }
  if (nativeWasActive) {
    try { window.EplerNative.stopSpeech(); } catch {}
  }
  resetCompanionSpeech(caption);
}

window.eplerNativeSpeechState = (state, utteranceId) => {
  if (typeof utteranceId !== "string" || utteranceId !== activeSpeechId) return;
  if (state === "speaking") {
    setCompanionState("speaking", "I'm speaking with you.");
  } else if (state === "idle") {
    resetCompanionSpeech();
  }
};

function updateCompanionLipSync(start, end, text = lastAssistantReply) {
  if (!companion || companion.dataset.state !== "speaking" || typeof text !== "string") return;
  const from = Number.isFinite(start) ? Math.max(0, Math.min(text.length, Math.floor(start))) : 0;
  const to = Number.isFinite(end) ? Math.max(from, Math.min(text.length, Math.floor(end))) : from + 1;
  const segment = text.slice(from, to).toLowerCase();
  if (!segment) return;

  // A lightweight mouth-shape estimate: open vowels widen the jaw, closed
  // consonants narrow it, and punctuation creates a brief rest. This is a
  // visual approximation, not phoneme-accurate facial animation.
  const weights = [...segment].map((character) => {
    if (/[ao]/.test(character)) return 11;
    if (/[e]/.test(character)) return 8.5;
    if (/[iuy]/.test(character)) return 6;
    if (/[bmp]/.test(character)) return 2.5;
    if (/[fv]/.test(character)) return 3.5;
    if (/[.,!?;:]/.test(character)) return 1.8;
    if (/\s/.test(character)) return 3;
    return 5;
  });
  const peak = Math.max(...weights);
  const average = weights.reduce((sum, value) => sum + value, 0) / weights.length;
  const opening = Math.max(2, Math.min(13, peak * 0.62 + average * 0.38));
  companion.style.setProperty("--speech-open", opening.toFixed(1) + "px");
}
window.eplerNativeSpeechProgress = (start, end, utteranceId) => {
  if (typeof utteranceId !== "string" || utteranceId !== activeSpeechId) return;
  if (!Number.isInteger(start) || !Number.isInteger(end) || end < start) return;
  updateCompanionLipSync(start, end);
};
const SpeechRecognitionAPI = window.SpeechRecognition || window.webkitSpeechRecognition;
let speechRecognition = null;
let lastAssistantReply = "";

/* Procedural WebGL bust renderer; retain CSS portrait when WebGL is unavailable. */
function initCompanionWebGL() {
  const portrait = companion?.querySelector(".companion-portrait");
  if (!portrait || companion?.dataset.riggedAvatar === "true" || portrait.querySelector("canvas")) return;
  const canvas = document.createElement("canvas");
  canvas.className = "companion-webgl";
  canvas.setAttribute("aria-hidden", "true");
  canvas.style.cssText = "position:absolute;inset:0;width:100%;height:100%;display:block;";
  portrait.appendChild(canvas);
  let gl;
  try { gl = canvas.getContext("webgl", { alpha: true, antialias: true, powerPreference: "low-power" }); } catch { gl = null; }
  if (!gl) { canvas.remove(); return; }

  const vertex = [
    "attribute vec3 aPosition; attribute vec3 aNormal;",
    "uniform mat4 uMVP; uniform mat4 uModel;",
    "varying vec3 vNormal;",
    "void main(){ vNormal=normalize(mat3(uModel)*aNormal); gl_Position=uMVP*vec4(aPosition,1.0); }"
  ].join("\\n");
  const fragment = [
    "precision mediump float; uniform vec3 uColor; varying vec3 vNormal;",
    "void main(){ vec3 n=normalize(vNormal); vec3 l=normalize(vec3(-0.45,0.75,0.9));",
    "float d=max(dot(n,l),0.0); float rim=pow(1.0-max(dot(n,vec3(0.0,0.0,1.0)),0.0),2.0);",
    "vec3 c=uColor*(0.42+d*0.68)+vec3(0.08,0.20,0.28)*rim*0.22; gl_FragColor=vec4(c,1.0); }"
  ].join("\\n");
  function compile(type, source) {
    const shader=gl.createShader(type); gl.shaderSource(shader,source); gl.compileShader(shader);
    if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS)){gl.deleteShader(shader);throw new Error("Avatar shader compilation failed");}
    return shader;
  }
  let program;
  try {
    program=gl.createProgram();
    gl.attachShader(program,compile(gl.VERTEX_SHADER,vertex));
    gl.attachShader(program,compile(gl.FRAGMENT_SHADER,fragment));
    gl.linkProgram(program);
    if(!gl.getProgramParameter(program,gl.LINK_STATUS)) throw new Error("Avatar shader link failed");
  } catch { canvas.remove(); return; }

  const positions=[],normals=[],indices=[],latitudes=18,longitudes=24;
  for(let y=0;y<=latitudes;y++){
    const theta=y*Math.PI/latitudes;
    for(let x=0;x<=longitudes;x++){
      const phi=x*2*Math.PI/longitudes,px=-Math.cos(phi)*Math.sin(theta),py=Math.cos(theta),pz=Math.sin(phi)*Math.sin(theta);
      positions.push(px,py,pz);normals.push(px,py,pz);
    }
  }
  for(let y=0;y<latitudes;y++)for(let x=0;x<longitudes;x++){
    const a=y*(longitudes+1)+x,b=a+longitudes+1;indices.push(a,b,a+1,b,b+1,a+1);
  }
  const positionBuffer=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,positionBuffer);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(positions),gl.STATIC_DRAW);
  const normalBuffer=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,normalBuffer);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(normals),gl.STATIC_DRAW);
  const indexBuffer=gl.createBuffer();gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,indexBuffer);gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,new Uint16Array(indices),gl.STATIC_DRAW);
  const aPosition=gl.getAttribLocation(program,"aPosition"),aNormal=gl.getAttribLocation(program,"aNormal");
  const uMVP=gl.getUniformLocation(program,"uMVP"),uModel=gl.getUniformLocation(program,"uModel"),uColor=gl.getUniformLocation(program,"uColor");
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER,positionBuffer);gl.enableVertexAttribArray(aPosition);gl.vertexAttribPointer(aPosition,3,gl.FLOAT,false,0,0);
  gl.bindBuffer(gl.ARRAY_BUFFER,normalBuffer);gl.enableVertexAttribArray(aNormal);gl.vertexAttribPointer(aNormal,3,gl.FLOAT,false,0,0);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,indexBuffer);gl.enable(gl.DEPTH_TEST);gl.enable(gl.CULL_FACE);gl.clearColor(0,0,0,0);

  const identity=()=>new Float32Array([1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1]);
  function multiply(a,b){const o=new Float32Array(16);for(let c=0;c<4;c++)for(let r=0;r<4;r++)o[c*4+r]=a[r]*b[c*4]+a[4+r]*b[c*4+1]+a[8+r]*b[c*4+2]+a[12+r]*b[c*4+3];return o;}
  function translate(x,y,z){const m=identity();m[12]=x;m[13]=y;m[14]=z;return m;}
  function scale(x,y,z){const m=identity();m[0]=x;m[5]=y;m[10]=z;return m;}
  function rotateX(a){const c=Math.cos(a),s=Math.sin(a),m=identity();m[5]=c;m[6]=s;m[9]=-s;m[10]=c;return m;}
  function rotateY(a){const c=Math.cos(a),s=Math.sin(a),m=identity();m[0]=c;m[2]=-s;m[8]=s;m[10]=c;return m;}
  function rotateZ(a){const c=Math.cos(a),s=Math.sin(a),m=identity();m[0]=c;m[1]=s;m[4]=-s;m[5]=c;return m;}
  function perspective(fov,aspect,near,far){const f=1/Math.tan(fov/2),nf=1/(near-far),m=new Float32Array(16);m[0]=f/aspect;m[5]=f;m[10]=(far+near)*nf;m[11]=-1;m[14]=2*far*near*nf;return m;}
  const view=translate(0,0,-7.35);
  let avatarRoot=translate(0,0.94,0);
  function drawPart(projection,x,y,z,sx,sy,sz,color,rx=0,ry=0){
    const local=multiply(multiply(multiply(translate(x,y,z),rotateY(ry)),rotateX(rx)),scale(sx,sy,sz));
    const model=multiply(avatarRoot,local);
    gl.uniformMatrix4fv(uModel,false,model);gl.uniformMatrix4fv(uMVP,false,multiply(multiply(projection,view),model));
    gl.uniform3fv(uColor,color);gl.drawElements(gl.TRIANGLES,indices.length,gl.UNSIGNED_SHORT,0);
  }
  function drawBone(projection,a,b,radius,depth,color){
    const dx=b.x-a.x,dy=b.y-a.y,length=Math.max(0.001,Math.hypot(dx,dy));
    const angle=Math.atan2(-dx,dy);
    const local=multiply(multiply(multiply(translate((a.x+b.x)/2,(a.y+b.y)/2,(a.z+b.z)/2),rotateZ(angle)),scale(radius,length/2+radius*0.42,depth)),identity());
    const model=multiply(avatarRoot,local);
    gl.uniformMatrix4fv(uModel,false,model);gl.uniformMatrix4fv(uMVP,false,multiply(multiply(projection,view),model));
    gl.uniform3fv(uColor,color);gl.drawElements(gl.TRIANGLES,indices.length,gl.UNSIGNED_SHORT,0);
  }
  const skin=[0.73,0.43,0.31],hair=[0.055,0.085,0.13],shirt=[0.07,0.19,0.31],eye=[0.91,0.79,0.67],iris=[0.075,0.12,0.15],lip=[0.31,0.105,0.12],collar=[0.36,0.68,0.79];
  let frame=0,stopped=false,lastDraw=0;
  const reducedMotion=window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches||false;
  function render(time){
    if(stopped||!canvas.isConnected||document.hidden)return;
    frame=requestAnimationFrame(render);
    if(time-lastDraw<1000/24)return;
    lastDraw=time;
    const w=Math.max(1,portrait.clientWidth),h=Math.max(1,portrait.clientHeight),dpr=Math.min(window.devicePixelRatio||1,1.5);
    const cw=Math.round(w*dpr),ch=Math.round(h*dpr);if(canvas.width!==cw||canvas.height!==ch){canvas.width=cw;canvas.height=ch;}
    gl.viewport(0,0,cw,ch);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
    const projection=perspective(0.66,cw/ch,0.1,30),t=reducedMotion?0:time*0.001,state=companion?.dataset.state||"idle";
    const bob=reducedMotion?0:Math.sin(t*1.5)*0.035,yaw=reducedMotion?0:(state==="listening"?Math.sin(t*2.2)*0.16:Math.sin(t*0.45)*0.055),tilt=reducedMotion?0:(state==="thinking"?-0.12:Math.sin(t*0.8)*0.025);
    avatarRoot=multiply(translate(0,0.94+bob,0),rotateY(yaw*0.18));
    // Layered jacket, shoulders and sleeves give the procedural bust a clearer upper-body silhouette.
    drawPart(projection,0,-1.15,0,0.94,0.58,0.48,shirt,-0.08,yaw*0.25);
    drawPart(projection,-0.76,-1.12,0.015,0.34,0.49,0.39,shirt,-0.18,yaw*0.2);
    drawPart(projection,0.76,-1.12,0.015,0.34,0.49,0.39,shirt,-0.18,yaw*0.2);
    drawPart(projection,-0.91,-1.43,0.015,0.22,0.40,0.29,shirt,-0.12,yaw*0.2);
    drawPart(projection,0.91,-1.43,0.015,0.22,0.40,0.29,shirt,-0.12,yaw*0.2);
    drawPart(projection,0,-0.62,0,0.24,0.43,0.25,skin);
    drawPart(projection,0,-0.91,0.39,0.43,0.22,0.11,collar);
    drawPart(projection,-0.22,-1.12,0.405,0.13,0.34,0.045,collar,-0.12,-0.18);
    drawPart(projection,0.22,-1.12,0.405,0.13,0.34,0.045,collar,-0.12,0.18);
    // Bone-driven full-body rig: torso, pelvis, paired legs and articulated arms share joint endpoints.
    const pants=[0.035,0.075,0.13],pantsLight=[0.075,0.14,0.22],boot=[0.025,0.045,0.075],skinTone=skin;
    drawPart(projection,0,-1.66,0,0.53,0.36,0.34,shirt);
    drawPart(projection,0,-1.98,0.015,0.51,0.31,0.34,pants);
    drawPart(projection,0,-1.78,0.34,0.52,0.075,0.055,collar);
    const gait=reducedMotion?0:Math.sin(t*2.1)*0.035;
    const hipL={x:-0.27,y:-2.08+gait,z:0.02},kneeL={x:-0.31,y:-2.79+gait,z:0.035},ankleL={x:-0.32,y:-3.43+gait,z:0.07};
    const hipR={x:0.27,y:-2.08-gait,z:0.02},kneeR={x:0.31,y:-2.79-gait,z:0.035},ankleR={x:0.32,y:-3.43-gait,z:0.07};
    drawBone(projection,hipL,kneeL,0.205,0.245,pants);
    drawBone(projection,kneeL,ankleL,0.145,0.18,pantsLight);
    drawBone(projection,hipR,kneeR,0.205,0.245,pants);
    drawBone(projection,kneeR,ankleR,0.145,0.18,pantsLight);
    drawPart(projection,-0.32,-3.48+gait,0.22,0.19,0.13,0.31,boot,-0.12);
    drawPart(projection,0.32,-3.48-gait,0.22,0.19,0.13,0.31,boot,-0.12);
    const armSwing=reducedMotion?0:Math.sin(t*1.35)*0.055;
    const shoulderL={x:-0.76,y:-0.83,z:0.02},elbowL={x:-0.92-armSwing,y:-1.47,z:0.14},wristL={x:-0.86-armSwing,y:-2.05,z:0.22};
    let shoulderR={x:0.76,y:-0.83,z:0.02},elbowR={x:0.92+armSwing,y:-1.47,z:0.14},wristR={x:0.86+armSwing,y:-2.05,z:0.22};
    if(state==="thinking"){elbowR={x:0.98,y:-1.26,z:0.28};wristR={x:0.54,y:0.02,z:0.49};}
    if(state==="speaking"&&!reducedMotion){elbowR={x:1.02+Math.sin(t*3)*0.06,y:-1.32,z:0.22};wristR={x:1.06+Math.sin(t*3)*0.12,y:-0.78+Math.sin(t*3)*0.08,z:0.31};}
    drawBone(projection,shoulderL,elbowL,0.145,0.17,shirt);
    drawBone(projection,elbowL,wristL,0.105,0.13,shirt);
    drawBone(projection,shoulderR,elbowR,0.145,0.17,shirt);
    drawBone(projection,elbowR,wristR,0.105,0.13,shirt);
    drawPart(projection,shoulderL.x,-0.84,0.06,0.19,0.19,0.18,shirt);
    drawPart(projection,shoulderR.x,-0.84,0.06,0.19,0.19,0.18,shirt);
    // Rounded joint caps and individually articulated fingers keep the limb rig readable at phone scale.
    drawPart(projection,elbowL.x,elbowL.y,elbowL.z,0.12,0.13,0.12,skinTone);
    drawPart(projection,elbowR.x,elbowR.y,elbowR.z,0.12,0.13,0.12,skinTone);
    drawPart(projection,kneeL.x,kneeL.y,kneeL.z,0.17,0.16,0.19,pantsLight);
    drawPart(projection,kneeR.x,kneeR.y,kneeR.z,0.17,0.16,0.19,pantsLight);
    drawPart(projection,wristL.x,wristL.y-0.07,wristL.z+0.025,0.105,0.14,0.105,skinTone);
    drawPart(projection,wristR.x,wristR.y-0.07,wristR.z+0.025,0.105,0.14,0.105,skinTone);
    for(let finger=0;finger<4;finger++){
      const offset=(finger-1.5)*0.043;
      drawPart(projection,wristL.x+offset,wristL.y-0.19,wristL.z+0.055,0.022,0.075,0.025,skinTone,-0.12);
      drawPart(projection,wristR.x+offset,wristR.y-0.19,wristR.z+0.055,0.022,0.075,0.025,skinTone,-0.12);
    }
    drawPart(projection,-0.32,-3.56+gait,0.46,0.16,0.035,0.12,[0.10,0.23,0.32]);
    drawPart(projection,0.32,-3.56-gait,0.46,0.16,0.035,0.12,[0.10,0.23,0.32]);
    // Neck, head and facial features remain on the same animated root as the new body rig.
    // Small luminous chest insignia anchors the companion's visual identity.
    drawPart(projection,0,-1.28,0.49,0.105,0.105,0.035,[0.08,0.35,0.49]);
    drawPart(projection,0,-1.28,0.53,0.052,0.052,0.018,[0.58,0.91,0.98]);
    drawPart(projection,0,0.27+bob,0,0.62,0.81,0.53,skin,tilt,yaw);
    drawPart(projection,-0.61,0.29+bob,0,0.14,0.22,0.13,skin,0,yaw);
    drawPart(projection,0.61,0.29+bob,0,0.14,0.22,0.13,skin,0,yaw);
    drawPart(projection,0.79,0.27+bob,0.39,0.10,0.10,0.025,[0.83,0.58,0.48],0,yaw);
    drawPart(projection,-0.79,0.27+bob,0.39,0.10,0.10,0.025,[0.83,0.58,0.48],0,yaw);
    drawPart(projection,0,0.79+bob,-0.015,0.64,0.40,0.55,hair,-0.12,yaw);
    drawPart(projection,-0.08,0.59+bob,0.43,0.40,0.16,0.12,hair,-0.18,yaw);
    drawPart(projection,-0.53,0.55+bob,0.10,0.12,0.30,0.40,hair,-0.12,yaw);
    drawPart(projection,0.53,0.55+bob,0.10,0.12,0.30,0.40,hair,-0.12,yaw);
    const blink=Math.sin(t*1.7+0.7)>0.985?0.25:1;
    const browLift=state==="thinking"?0.055:0.0,eyeShift=state==="listening"?Math.sin(t*2.2)*0.025:0;
    drawPart(projection,-0.235,0.36+bob,0.49,0.105,0.055*blink,0.05,eye,0,yaw);
    drawPart(projection,0.235,0.36+bob,0.49,0.105,0.055*blink,0.05,eye,0,yaw);
    drawPart(projection,-0.22+eyeShift,0.36+bob,0.535,0.035,0.04*blink,0.025,iris,0,yaw);
    drawPart(projection,0.25+eyeShift,0.36+bob,0.535,0.035,0.04*blink,0.025,iris,0,yaw);
    drawPart(projection,-0.235,0.49+bob+browLift,0.475,0.13,0.025,0.045,hair,state==="thinking"?-0.16:0.02,yaw);
    drawPart(projection,0.235,0.49+bob+browLift,0.475,0.13,0.025,0.045,hair,state==="thinking"?0.16:-0.02,yaw);
    // Soft cheek volume, a shaped nose bridge and separate lip surfaces add facial depth.
    drawPart(projection,-0.34,0.04+bob,0.43,0.19,0.13,0.075,[0.78,0.47,0.36],0,yaw);
    drawPart(projection,0.34,0.04+bob,0.43,0.19,0.13,0.075,[0.78,0.47,0.36],0,yaw);
    drawPart(projection,0,0.13+bob,0.535,0.065,0.16,0.075,skin,0,yaw);
    drawPart(projection,0,0.015+bob,0.59,0.085,0.065,0.075,[0.82,0.53,0.39],0,yaw);
    const open=state==="speaking"?Math.max(0.045,Math.min(0.22,(parseFloat(getComputedStyle(companion).getPropertyValue("--speech-open"))||7)/48)):0.035;
    const smile=state==="idle"||state==="listening";
    drawPart(projection,0,-0.12+bob,0.535,0.15,smile?0.035:open,0.045,lip,0,yaw);
    if(!smile) drawPart(projection,0,-0.165+bob,0.548,0.09,0.018,0.025,[0.78,0.37,0.36],0,yaw);
    else {
      drawPart(projection,-0.145,-0.105+bob,0.53,0.025,0.025,0.025,[0.31,0.105,0.12],0,yaw);
      drawPart(projection,0.145,-0.105+bob,0.53,0.025,0.025,0.025,[0.31,0.105,0.12],0,yaw);
    }
  }
  portrait.querySelector(".companion-body")?.setAttribute("hidden","");
  portrait.classList.add("has-webgl-avatar");
  frame=requestAnimationFrame(render);
  document.addEventListener("visibilitychange",()=>{if(document.hidden)cancelAnimationFrame(frame);else if(!stopped)frame=requestAnimationFrame(render);});
  canvas.addEventListener("webglcontextlost",event=>{event.preventDefault();stopped=true;cancelAnimationFrame(frame);canvas.remove();portrait.classList.remove("has-webgl-avatar");portrait.querySelector(".companion-body")?.removeAttribute("hidden");},{once:true});
}
if(companion){if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",initCompanionWebGL,{once:true});else initCompanionWebGL();}


const welcomeMessage = "Hello. I'm EPLER AI. What would you like to work on?";
let chatHistory = [];
const MAX_CHAT_HISTORY_MESSAGES = 20;
let isProcessing = false;

function trimChatHistory() {
  while (chatHistory.length > MAX_CHAT_HISTORY_MESSAGES) chatHistory.shift();
  // Keep the retained context aligned to a complete user turn.
  if (chatHistory[0]?.role === "assistant") chatHistory.shift();
}

const CHAT_SESSION_STORAGE_KEY = "epler-ai-chat-session-v1";
let chatSessionRestored = false;

function persistChatHistory() {
  try {
    const safeHistory = chatHistory
      .filter((item) => item && (item.role === "user" || item.role === "assistant") &&
        typeof item.content === "string" && item.content.trim())
      .slice(-MAX_CHAT_HISTORY_MESSAGES)
      .map((item) => ({ role: item.role, content: item.content.slice(0, 12_000) }));
    sessionStorage.setItem(CHAT_SESSION_STORAGE_KEY, JSON.stringify(safeHistory));
  } catch (error) {
    // Storage can be disabled or full; chat must remain usable without it.
    console.warn("EPLER AI could not preserve this tab's conversation:", error);
  }
}

function restoreChatHistory() {
  if (chatSessionRestored) return;
  chatSessionRestored = true;
  try {
    const raw = sessionStorage.getItem(CHAT_SESSION_STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) throw new Error("Invalid saved conversation");
    chatHistory = parsed
      .filter((item) => item && typeof item === "object" &&
        (item.role === "user" || item.role === "assistant") &&
        typeof item.content === "string" && item.content.trim().length > 0)
      .slice(-MAX_CHAT_HISTORY_MESSAGES)
      .map((item) => ({ role: item.role, content: item.content.slice(0, 12_000) }));
    trimChatHistory();
    if (!chatHistory.length) {
      sessionStorage.removeItem(CHAT_SESSION_STORAGE_KEY);
      return;
    }
    chatMessages.replaceChildren();
    for (const item of chatHistory) renderMessage(item.role, item.content);
    const lastAssistant = [...chatHistory].reverse().find((item) => item.role === "assistant");
    lastAssistantReply = lastAssistant?.content || "";
  } catch (error) {
    chatHistory = [];
    try { sessionStorage.removeItem(CHAT_SESSION_STORAGE_KEY); } catch {}
    console.warn("EPLER AI discarded an invalid saved conversation:", error);
  }
}

function discardChatHistory() {
  chatSessionRestored = false;
  chatHistory = [];
  try { sessionStorage.removeItem(CHAT_SESSION_STORAGE_KEY); } catch {}
}

userInput.addEventListener("input", () => {
  userInput.style.height = "auto";
  userInput.style.height = Math.min(userInput.scrollHeight, 180) + "px";
});

userInput.addEventListener("keydown", (event) => {
  if (event.key === "Enter" && !event.shiftKey) {
    event.preventDefault();
    sendMessage();
  }
});

const allowedChatFileTypes = {
  txt: "text/plain", md: "text/markdown", markdown: "text/markdown",
  csv: "text/csv", json: "application/json", pdf: "application/pdf"
};
attachFileButton?.addEventListener("click", () => chatFileInput?.click());
chatFileInput?.addEventListener("change", async () => {
  const files = [...(chatFileInput.files || [])];
  chatFileInput.value = "";
  if (!files.length) return;
  if (pendingFileAssetIds.length + files.length > 3) {
    if (attachmentStatus) attachmentStatus.textContent = "Attach up to three files per message.";
    return;
  }
  attachFileButton.disabled = true;
  try {
    for (const file of files) {
      const extension = file.name.split(".").pop()?.toLowerCase() || "";
      const contentType = allowedChatFileTypes[extension];
      const maxBytes = contentType === "application/pdf" ? 2 * 1024 * 1024 : 64 * 1024;
      if (!contentType || file.size < 1 || file.size > maxBytes) {
        throw new Error("Attach TXT, Markdown, CSV or JSON up to 64 KB, or PDF up to 2 MB.");
      }
      const response = await fetch("/api/media/assets", {
        method: "POST",
        headers: { "Content-Type": contentType, "X-File-Name": file.name },
        body: file
      });
      const result = await response.json();
      if (!response.ok || typeof result?.asset?.assetId !== "string") {
        throw new Error(typeof result?.error === "string" ? result.error : "The file could not be uploaded.");
      }
      pendingFileAssetIds.push(result.asset.assetId);
    }
    if (attachmentStatus) attachmentStatus.textContent = pendingFileAssetIds.length + " private file(s) attached to your next message.";
  } catch (error) {
    if (attachmentStatus) attachmentStatus.textContent = error.message || "File upload failed.";
  } finally {
    attachFileButton.disabled = false;
  }
});

document.getElementById("chat-form").addEventListener("submit", (event) => {
  event.preventDefault();
  sendMessage();
});
clearButton?.addEventListener("click", clearConversation);

window.eplerNativeVoiceResult = (transcript) => {
  if (typeof transcript !== "string") return;
  userInput.value = transcript;
  userInput.dispatchEvent(new Event("input"));
  userInput.focus();
  setCompanionState("idle", "I heard you. Review your words, then send when ready.");
};

window.eplerNativeVoiceCancelled = () => {
  setCompanionState("idle", "Voice input stopped. You can try again or type.");
};

if (!SpeechRecognitionAPI) {
  if (voiceButton && window.EplerNative && typeof window.EplerNative.startVoiceInput === "function") {
    voiceButton.addEventListener("click", () => {
      if (!window.EplerNative.startVoiceInput()) renderMessage("assistant", "Android voice recognition could not be started."); else setCompanionState("listening", "I\u0027m listening. Take your time.");
    });
  } else if (voiceButton) {
    voiceButton.disabled = true;
    voiceButton.title = "Voice input is not supported by this browser.";
  }
} else {
  speechRecognition = new SpeechRecognitionAPI();
  speechRecognition.lang = navigator.language || "en-US";
  speechRecognition.interimResults = true;
  speechRecognition.continuous = false;
  speechRecognition.onstart = () => { voiceButton.textContent = "Stop"; voiceButton.setAttribute("aria-label", "Stop voice input"); setCompanionState("listening", "I\u0027m listening. Take your time."); };
  speechRecognition.onend = () => { voiceButton.textContent = "Mic"; voiceButton.setAttribute("aria-label", "Start voice input"); setCompanionState("idle", "I\u0027m here. What shall we do next?"); };
  speechRecognition.onerror = (event) => { setCompanionState("idle", "I couldn\u0027t hear that clearly. Try again or type."); renderMessage("assistant", "Voice input stopped: " + (event.error || "microphone unavailable") + ". You can type instead."); };
  speechRecognition.onresult = (event) => {
    let transcript = "";
    for (let i = event.resultIndex; i < event.results.length; i++) transcript += event.results[i][0].transcript;
    userInput.value = transcript.trim();
    userInput.dispatchEvent(new Event("input"));
  };
  voiceButton?.addEventListener("click", () => {
    if (isProcessing) return;
    try {
      if (voiceButton.textContent === "Stop") speechRecognition.stop();
      else speechRecognition.start();
    } catch { renderMessage("assistant", "Voice input is already starting or unavailable. Please try again."); }
  });
}

speakButton?.addEventListener("click", () => {
  if (activeSpeechId !== null || activeBrowserUtterance) {
    stopCompanionSpeech("Speech stopped. I'm here.");
    return;
  }
  if (!lastAssistantReply) {
    renderMessage("assistant", "There is no reply to speak yet.");
    return;
  }

  const utteranceId = String(++speechSequence);
  activeSpeechId = utteranceId;
  if (window.EplerNative && typeof window.EplerNative.speak === "function") {
    let started = false;
    try { started = window.EplerNative.speak(lastAssistantReply, utteranceId); } catch {}
    if (!started) {
      if (activeSpeechId === utteranceId) resetCompanionSpeech("Android text-to-speech is not ready.");
      renderMessage("assistant", "Android text-to-speech is not ready.");
    } else {
      setCompanionState("speaking", "I'm speaking with you.");
    }
  } else if ("speechSynthesis" in window) {
    const utterance = new SpeechSynthesisUtterance(lastAssistantReply);
    activeBrowserUtterance = utterance;
    utterance.lang = navigator.language || "en-US";
    const isCurrent = () => activeBrowserUtterance === utterance;
    utterance.onstart = () => {
      if (isCurrent()) setCompanionState("speaking", "I'm speaking with you.");
    };
    utterance.onboundary = (event) => {
      if (!isCurrent()) return;
      const start = event.charIndex || 0;
      updateCompanionLipSync(start, start + (event.charLength || 2), lastAssistantReply);
    };
    const finish = () => {
      if (isCurrent()) resetCompanionSpeech();
    };
    utterance.onend = finish;
    utterance.onerror = finish;
    window.speechSynthesis.speak(utterance);
  } else {
    resetCompanionSpeech("Spoken replies are not available here.");
    renderMessage("assistant", "Spoken replies are not available in this browser yet.");
  }
});

document.querySelectorAll("[data-open-app]").forEach((button) => {
  button.addEventListener("click", () => openPhoneApp(button.dataset.openApp));
});

document.getElementById("floating-assistant-button")?.addEventListener("click", () => {
  if (!window.EplerNative || typeof window.EplerNative.enableFloatingAssistant !== "function") {
    renderMessage("assistant", "The floating assistant requires the native EPLER AI Android app.");
    return;
  }
  const started = window.EplerNative.enableFloatingAssistant();
  renderMessage("assistant", started
    ? "Floating assistant enabled. Use its close control to stop it."
    : "Android opened the overlay permission screen. Grant Display over other apps and return to EPLER AI; the floating assistant will start automatically.");
});

function openPhoneApp(appId) {
  if (!window.EplerNative || typeof window.EplerNative.openApp !== "function") {
    renderMessage("assistant", "Opening installed apps is available in the EPLER AI Android app. In a browser, use the service website instead.");
    return false;
  }
  const opened = window.EplerNative.openApp(appId);
  renderMessage("assistant", opened ? "Opening " + appId + " on your phone." : "I could not open " + appId + ". It may not be installed.");
  return opened;
}

function handleExplicitAppCommand(message) {
  const match = message.trim().match(/^(?:please\s+)?(?:open|go\s+to|launch)\s+(?:my\s+)?(email|gmail|facebook|instagram|tiktok|threads|whatsapp|telegram)(?:\s+app)?[.!]?$/i);
  if (!match) return false;
  const appId = match[1].toLowerCase() === "email" ? "gmail" : match[1].toLowerCase();
  openPhoneApp(appId);
  return true;
}

function renderMessage(role, content) {
  const message = document.createElement("article");
  message.className = `message ${role}-message`;
  const label = document.createElement("span");
  label.className = "message-label";
  label.textContent = role === "user" ? "YOU" : "EPLER AI";
  const paragraph = document.createElement("p");
  paragraph.textContent = content;
  message.append(label, paragraph);
  chatMessages.appendChild(message);
  chatMessages.scrollTop = chatMessages.scrollHeight;
  return paragraph;
}

function clearConversation() {
  if (speechRecognition) { try { speechRecognition.stop(); } catch {} }
  stopCompanionSpeech("A fresh conversation. I'm ready.");
  lastAssistantReply = "";
  if (isProcessing) return;
  discardChatHistory();
  chatMessages.replaceChildren();
  renderMessage("assistant", welcomeMessage);
  userInput.focus();
}

function setPulseCard(name, value, state = "ready") {
  const card = document.getElementById("pulse-" + name);
  const output = document.getElementById("pulse-" + name + "-value");
  if (card) card.dataset.state = state;
  if (output) output.textContent = value;
}

function refreshLocalDashboardStatus() {
  const online = navigator.onLine !== false;
  setPulseCard("network", online ? "Online" : "Offline", online ? "ready" : "error");
  const recognitionAvailable = Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);
  const speechAvailable = "speechSynthesis" in window;
  const voiceState = recognitionAvailable && speechAvailable
    ? "Input & output ready"
    : recognitionAvailable || speechAvailable ? "Partially available" : "Unavailable";
  setPulseCard("voice", voiceState, recognitionAvailable && speechAvailable ? "ready" : "checking");
  const nativeAndroid = Boolean(window.EplerNative);
  const runtime = nativeAndroid ? "Android app" : window.matchMedia?.("(display-mode: standalone)")?.matches ? "Installed web app" : "Web browser";
  setPulseCard("runtime", runtime, "ready");
}

function setupInstallPrompt() {
  const button = document.getElementById("install-app-button");
  if (!button) return;

  let deferredPrompt = null;
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    deferredPrompt = event;
    button.hidden = false;
    button.textContent = "＋ Install app";
  });

  button.addEventListener("click", async () => {
    if (!deferredPrompt) return;
    const promptEvent = deferredPrompt;
    deferredPrompt = null;
    button.disabled = true;
    try {
      await promptEvent.prompt();
      const choice = await promptEvent.userChoice;
      if (choice?.outcome === "accepted") {
        button.hidden = true;
      } else {
        button.textContent = "Install later";
      }
    } catch {
      button.textContent = "Install unavailable";
    } finally {
      button.disabled = false;
    }
  });

  window.addEventListener("appinstalled", () => {
    deferredPrompt = null;
    button.hidden = true;
  });
}

function setupDashboardControls() {
  const search = document.getElementById("module-search");
  const grid = document.getElementById("dashboard-modules");
  const empty = document.getElementById("empty-modules");
  const refresh = document.getElementById("refresh-system-status");
  const favoritesFilter = document.getElementById("favorites-filter");
  const count = document.getElementById("module-count");
  const filters = [...document.querySelectorAll("[data-module-filter]")];
  const cards = grid ? [...grid.querySelectorAll(".module-card")] : [];
  const favoritesKey = "epler.dashboard.favorites.v1";
  let favorites = new Set();

  try {
    const stored = JSON.parse(localStorage.getItem(favoritesKey) || "[]");
    if (Array.isArray(stored)) favorites = new Set(stored.filter((value) => typeof value === "string"));
  } catch {
    favorites = new Set();
  }

  let activeCategory = "all";
  let favoritesOnly = false;

  // Owner-local Mission Control layout: visibility and order never grant permissions.
  const layoutKey = "epler.dashboard.layout.v1";
  const defaultOrder = cards.slice();
  let hiddenModules = new Set();
  try {
    const savedLayout = JSON.parse(localStorage.getItem(layoutKey) || "null");
    if (savedLayout && typeof savedLayout === "object") {
      if (Array.isArray(savedLayout.hidden)) hiddenModules = new Set(savedLayout.hidden.filter((value) => typeof value === "string"));
      if (Array.isArray(savedLayout.order)) {
        const byHref = new Map(cards.map((card) => [card.querySelector(".dashboard-tile")?.getAttribute("href"), card]));
        const ordered = savedLayout.order.map((href) => byHref.get(href)).filter(Boolean);
        for (const card of cards) if (!ordered.includes(card)) ordered.push(card);
        cards.splice(0, cards.length, ...ordered);
        if (grid) grid.append(...cards, empty);
      }
    }
  } catch { hiddenModules = new Set(); }
  for (const card of cards) {
    const href = card.querySelector(".dashboard-tile")?.getAttribute("href");
    card.dataset.layoutHidden = String(Boolean(href && hiddenModules.has(href)));
  }

  const applyFilters = () => {
    const query = search?.value.trim().toLocaleLowerCase() || "";
    let visible = 0;
    for (const card of cards) {
      const link = card.querySelector(".dashboard-tile");
      const key = link?.getAttribute("href") || "";
      const matchesQuery = !query || card.textContent.toLocaleLowerCase().includes(query);
      const matchesCategory = activeCategory === "all" || card.dataset.category === activeCategory;
      const matchesFavorite = !favoritesOnly || favorites.has(key);
      const show = card.dataset.layoutHidden !== "true" && matchesQuery && matchesCategory && matchesFavorite;
      card.hidden = !show;
      if (show) visible += 1;
    }
    if (empty) empty.classList.toggle("visible", visible === 0);
    if (count) count.textContent = visible + (visible === 1 ? " module" : " modules");
  };

  const syncFavoriteButtons = () => {
    for (const card of cards) {
      const link = card.querySelector(".dashboard-tile");
      const button = card.querySelector(".favorite-toggle");
      if (!link || !button) continue;
      const selected = favorites.has(link.getAttribute("href"));
      button.setAttribute("aria-pressed", String(selected));
      button.textContent = selected ? "★" : "☆";
      button.title = selected ? "Remove from favorites" : "Pin to favorites";
    }
  };

  for (const card of cards) {
    const link = card.querySelector(".dashboard-tile");
    const button = card.querySelector(".favorite-toggle");
    button?.addEventListener("click", () => {
      const key = link?.getAttribute("href");
      if (!key) return;
      if (favorites.has(key)) favorites.delete(key);
      else favorites.add(key);
      try {
        localStorage.setItem(favoritesKey, JSON.stringify([...favorites]));
      } catch {
        // Favorites remain available for this page session if storage is blocked.
      }
      syncFavoriteButtons();
      applyFilters();
    });
  }

  for (const filter of filters) {
    filter.addEventListener("click", () => {
      const category = filter.dataset.moduleFilter;
      activeCategory = category || "all";
      favoritesOnly = false;
      if (favoritesFilter) favoritesFilter.setAttribute("aria-pressed", "false");
      filters.forEach((item) => {
        const active = item === filter;
        item.classList.toggle("active", active);
        item.setAttribute("aria-pressed", String(active));
      });
      applyFilters();
    });
  }

  favoritesFilter?.addEventListener("click", () => {
    favoritesOnly = !favoritesOnly;
    activeCategory = "all";
    favoritesFilter.classList.toggle("active", favoritesOnly);
    favoritesFilter.setAttribute("aria-pressed", String(favoritesOnly));
    filters.filter((item) => item !== favoritesFilter).forEach((item) => {
      const active = item.dataset.moduleFilter === "all" && !favoritesOnly;
      item.classList.toggle("active", active);
      item.setAttribute("aria-pressed", String(active));
    });
    applyFilters();
  });

  search?.addEventListener("input", applyFilters);
  document.addEventListener("keydown", (event) => {
    const target = event.target;
    const typing = target instanceof HTMLElement &&
      (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName));
    if (event.key === "/" && !typing && !event.ctrlKey && !event.metaKey && !event.altKey && search) {
      event.preventDefault();
      search.focus();
    } else if (event.key === "Escape" && document.activeElement === search) {
      search.value = "";
      applyFilters();
      search.blur();
    }
  });

  // Fast command palette and locally persisted display preferences.
  const dialog = document.getElementById("epler-command-dialog");
  const openPalette = document.getElementById("open-command-palette");
  const closePalette = document.getElementById("close-command-palette");
  const commandSearch = document.getElementById("command-search");
  const commandResults = document.getElementById("command-results");
  const commandItems = commandResults ? [...commandResults.querySelectorAll(".command-option")] : [];
  let selectedCommand = 0;

  const setPreferenceClass = (key, className) => {
    let enabled = false;
    try { enabled = localStorage.getItem(key) === "true"; } catch { /* session-only fallback */ }
    document.body.classList.toggle(className, enabled);
    return enabled;
  };
  let focusMode = setPreferenceClass("epler.dashboard.focus-mode.v1", "dashboard-focus");
  let compactMode = setPreferenceClass("epler.dashboard.compact-mode.v1", "dashboard-compact");

  const persistPreference = (key, enabled) => {
    try { localStorage.setItem(key, String(enabled)); } catch { /* keep current session state */ }
  };
  const visibleCommands = () => commandItems.filter((item) => !item.hidden);
  const selectCommand = (index) => {
    const visible = visibleCommands();
    if (!visible.length) { selectedCommand = 0; return; }
    selectedCommand = (index + visible.length) % visible.length;
    commandItems.forEach((item) => item.setAttribute("aria-selected", String(item === visible[selectedCommand])));
    visible[selectedCommand].scrollIntoView({ block: "nearest" });
  };
  const filterCommands = () => {
    const query = commandSearch?.value.trim().toLocaleLowerCase() || "";
    for (const item of commandItems) item.hidden = !item.textContent.toLocaleLowerCase().includes(query);
    selectCommand(0);
  };
  const closeCommandPalette = () => {
    if (dialog?.open) dialog.close();
    openPalette?.focus();
  };
  const runCommand = (item) => {
    if (!item) return;
    const action = item.dataset.action;
    if (action === "navigate" && item.dataset.href) window.location.assign(item.dataset.href);
    else if (action === "chat") {
      closeCommandPalette();
      const composer = document.getElementById("message-input") || document.querySelector("textarea");
      composer?.focus();
      document.querySelector(".workspace")?.scrollIntoView({ behavior: "smooth", block: "start" });
    } else if (action === "refresh") {
      closeCommandPalette();
      refreshLocalDashboardStatus();
      checkConnection();
    } else if (action === "focus") {
      focusMode = !focusMode;
      document.body.classList.toggle("dashboard-focus", focusMode);
      persistPreference("epler.dashboard.focus-mode.v1", focusMode);
      closeCommandPalette();
    } else if (action === "compact") {
      compactMode = !compactMode;
      document.body.classList.toggle("dashboard-compact", compactMode);
      persistPreference("epler.dashboard.compact-mode.v1", compactMode);
      closeCommandPalette();
    }
  };

  openPalette?.addEventListener("click", () => {
    if (!dialog?.showModal) return;
    dialog.showModal();
    if (commandSearch) { commandSearch.value = ""; filterCommands(); commandSearch.focus(); }
  });
  closePalette?.addEventListener("click", closeCommandPalette);
  dialog?.addEventListener("click", (event) => {
    if (event.target === dialog) closeCommandPalette();
  });
  commandSearch?.addEventListener("input", filterCommands);
  commandSearch?.addEventListener("keydown", (event) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      selectCommand(selectedCommand + (event.key === "ArrowDown" ? 1 : -1));
    } else if (event.key === "Enter") {
      event.preventDefault();
      runCommand(visibleCommands()[selectedCommand]);
    }
  });
  commandItems.forEach((item) => {
    item.addEventListener("click", () => runCommand(item));
    item.addEventListener("mouseenter", () => {
      const index = visibleCommands().indexOf(item);
      if (index >= 0) selectCommand(index);
    });
  });

  document.addEventListener("keydown", (event) => {
    const target = event.target;
    const typing = target instanceof HTMLElement &&
      (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName));
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
      event.preventDefault();
      if (dialog?.showModal && !dialog.open) openPalette?.click();
    } else if (event.key === "Escape" && dialog?.open) {
      closeCommandPalette();
    } else if (event.key === "/" && !typing && !event.ctrlKey && !event.metaKey && !event.altKey && search) {
      event.preventDefault();
      search.focus();
    } else if (event.key === "Escape" && document.activeElement === search) {
      search.value = "";
      applyFilters();
      search.blur();
    }
  });

  // Accessible layout editor uses move controls instead of drag-only interaction.
  const layoutDialog = document.getElementById("epler-layout-dialog");
  const layoutList = document.getElementById("layout-customizer-list");
  const openLayout = document.getElementById("open-layout-customizer");
  const closeLayout = document.getElementById("close-layout-customizer");
  const saveLayout = document.getElementById("save-dashboard-layout");
  const resetLayout = document.getElementById("reset-dashboard-layout");
  const getHref = (card) => card.querySelector(".dashboard-tile")?.getAttribute("href") || "";
  const persistLayout = () => {
    try {
      localStorage.setItem(layoutKey, JSON.stringify({ order: cards.map(getHref), hidden: cards.filter((card) => card.dataset.layoutHidden === "true").map(getHref) }));
    } catch { /* Layout remains active for this page session if storage is blocked. */ }
  };
  const renderLayoutEditor = () => {
    if (!layoutList) return;
    layoutList.replaceChildren();
    cards.forEach((card, index) => {
      const href = getHref(card);
      const title = card.querySelector(".tile-title")?.textContent?.trim() || href;
      const row = document.createElement("div");
      row.className = "layout-row";
      const checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.checked = card.dataset.layoutHidden !== "true";
      checkbox.id = "layout-visible-" + index;
      checkbox.addEventListener("change", () => {
        card.dataset.layoutHidden = String(!checkbox.checked);
        applyFilters();
      });
      const label = document.createElement("label");
      label.htmlFor = checkbox.id;
      label.textContent = title;
      const up = document.createElement("button");
      up.type = "button"; up.className = "layout-move"; up.textContent = "↑";
      up.setAttribute("aria-label", "Move " + title + " up"); up.disabled = index === 0;
      up.addEventListener("click", () => moveCard(index, -1));
      const down = document.createElement("button");
      down.type = "button"; down.className = "layout-move"; down.textContent = "↓";
      down.setAttribute("aria-label", "Move " + title + " down"); down.disabled = index === cards.length - 1;
      down.addEventListener("click", () => moveCard(index, 1));
      row.append(checkbox, label, up, down);
      layoutList.append(row);
    });
  };
  const moveCard = (index, delta) => {
    const target = index + delta;
    if (target < 0 || target >= cards.length) return;
    [cards[index], cards[target]] = [cards[target], cards[index]];
    if (grid) grid.append(...cards, empty);
    renderLayoutEditor();
    applyFilters();
  };
  openLayout?.addEventListener("click", () => {
    if (!layoutDialog?.showModal) return;
    renderLayoutEditor();
    layoutDialog.showModal();
  });
  closeLayout?.addEventListener("click", () => layoutDialog?.close());
  layoutDialog?.addEventListener("click", (event) => { if (event.target === layoutDialog) layoutDialog.close(); });
  saveLayout?.addEventListener("click", () => {
    persistLayout();
    layoutDialog?.close();
    openLayout?.focus();
  });
  resetLayout?.addEventListener("click", () => {
    cards.splice(0, cards.length, ...defaultOrder);
    for (const card of cards) card.dataset.layoutHidden = "false";
    if (grid) grid.append(...cards, empty);
    renderLayoutEditor();
    applyFilters();
  });

  syncFavoriteButtons();
  applyFilters();
  refresh?.addEventListener("click", () => {
    refreshLocalDashboardStatus();
    checkConnection();
  });
  refreshLocalDashboardStatus();
}

async function checkConnection() {
  if (!statusIndicator) return;
  refreshLocalDashboardStatus();
  if (navigator.onLine === false) {
    statusIndicator.textContent = "OFFLINE — CHAT UNAVAILABLE";
    statusIndicator.dataset.state = "error";
    setPulseCard("api", "Offline", "error");
    return;
  }
  setPulseCard("api", "Checking…", "checking");
  try {
    const health = await fetch("/api/health", { cache: "no-store" });
    if (!health.ok) throw new Error("API unavailable");
    setPulseCard("api", "API reachable", "ready");

    // The chat API is owner-only. Check the session before enabling the composer
    // so signed-out users get a clear sign-in path instead of a failed chat turn.
    const sessionResponse = await fetch("/api/auth/session", {
      credentials: "same-origin",
      cache: "no-store"
    });
    if (!sessionResponse.ok) throw new Error("Session check unavailable");
    const session = await sessionResponse.json();
    if (session.authenticated !== true) {
      setPulseCard("api", "Sign-in required", "error");
      discardChatHistory();
      statusIndicator.textContent = "DASHBOARD READY · SIGN IN TO CHAT";
      statusIndicator.dataset.state = "error";
      // Keep the command center visible while signed out. Only chat actions
      // require an owner session; navigating away here hid the whole dashboard.
      if (userInput) {
        userInput.disabled = true;
        userInput.placeholder = "Sign in to start an AI conversation…";
      }
      if (sendButton) sendButton.disabled = true;
      if (voiceButton) voiceButton.disabled = true;
      if (attachFileButton) attachFileButton.disabled = true;
      return;
    }

    restoreChatHistory();
    setPulseCard("api", "Connected & signed in", "ready");
    statusIndicator.textContent = "SYSTEM READY";
    statusIndicator.dataset.state = "ready";
  } catch {
    setPulseCard("api", "Unavailable", "error");
    statusIndicator.textContent = "CONNECTION CHECK FAILED";
    statusIndicator.dataset.state = "error";
  }
}

async function sendMessage() {
  const attachmentIds = [...pendingFileAssetIds];
  const message = userInput.value.trim() || (attachmentIds.length ? "Please review the attached file(s) and summarize their contents." : "");
  if (!message || isProcessing) return;
  if (navigator.onLine === false) {
    if (statusIndicator) {
      statusIndicator.textContent = "OFFLINE — MESSAGE NOT SENT";
      statusIndicator.dataset.state = "error";
    }
    setCompanionState("idle", "You're offline. Your message is still here; reconnect and try again.");
    return;
  }
  if (!attachmentIds.length && handleExplicitAppCommand(message)) {
    renderMessage("user", attachmentIds.length ? message + "\n[Attached " + attachmentIds.length + " text file(s)]" : message);
    userInput.value = "";
    userInput.style.height = "auto";
    return;
  }

  stopCompanionSpeech();
  isProcessing = true;
  setCompanionState("thinking", "I\u0027m thinking through that with you.");
  userInput.disabled = true;
  sendButton.disabled = true;
  renderMessage("user", attachmentIds.length ? message + "\n[Attached " + attachmentIds.length + " text file(s)]" : message);
  userInput.value = "";
  userInput.style.height = "auto";
  typingIndicator?.classList.add("visible");
  chatHistory.push({ role: "user", content: message });
  trimChatHistory();

  let assistantParagraph;
  let responseText = "";
  const requestController = new AbortController();
  const requestTimeout = window.setTimeout(() => requestController.abort(), 120_000);

  try {
    assistantParagraph = renderMessage("assistant", "");
    const response = await fetch("/api/chat", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Epler-Time-Zone": Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC"
      },
      body: JSON.stringify({ messages: chatHistory, ...(attachmentIds.length ? { fileAssetIds: attachmentIds } : {}) }),
      signal: requestController.signal
    });

    if (typingIndicator && response.headers.get("x-epler-agent-mode") === "orchestrated") {
      typingIndicator.textContent = "EPLER AI is coordinating specialist agents";
    }
    const toolsUsed = response.headers.get("x-epler-tools-used");
    if (typingIndicator && toolsUsed) typingIndicator.textContent = "EPLER AI is using its " + toolsUsed.replace(/_/g, " ") + " tool";

    if (!response.ok) {
      let detail = "EPLER AI couldn't process that request.";
      try {
        const errorBody = await response.json();
        if (typeof errorBody.error === "string") detail = errorBody.error;
      } catch { /* Keep the safe fallback message. */ }
      throw new Error(detail);
    }
    if (!response.body) throw new Error("The response stream was unavailable.");

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    let finished = false;

    while (!finished) {
      const { value, done } = await reader.read();
      buffer += decoder.decode(value || new Uint8Array(), { stream: !done });
      const parsed = consumeSseEvents(buffer, done);
      buffer = parsed.buffer;

      for (const data of parsed.events) {
        if (data === "[DONE]") {
          finished = true;
          break;
        }
        try {
          const chunk = JSON.parse(data);
          const text = typeof chunk.response === "string"
            ? chunk.response
            : typeof chunk.choices?.[0]?.delta?.content === "string"
              ? chunk.choices[0].delta.content
              : "";
          if (text) {
            responseText += text;
            assistantParagraph.textContent = responseText;
            chatMessages.scrollTop = chatMessages.scrollHeight;
          }
          if (chunk.error) throw new Error("The AI provider returned an error.");
        } catch (error) {
          if (error instanceof SyntaxError) {
            console.warn("Skipping an unrecognized stream event.");
          } else {
            throw error;
          }
        }
      }
      if (done) finished = true;
    }

    if (!responseText) {
      assistantParagraph.textContent = "I didn't receive a response. Please try again.";
      chatHistory.pop();
    } else {
      chatHistory.push({ role: "assistant", content: responseText });
      trimChatHistory();
      persistChatHistory();
      lastAssistantReply = responseText;
      if (attachmentIds.length) { pendingFileAssetIds = []; if (attachmentStatus) attachmentStatus.textContent = ""; }
    }
  } catch (error) {
    console.error("EPLER AI request error:", error);
    const timedOut = error && error.name === "AbortError";
    const detail = timedOut
      ? "That request took too long and was stopped. Your message is back in the composer so you can retry."
      : (error.message || "Something went wrong. Please try again.");
    if (assistantParagraph) assistantParagraph.textContent = detail;
    else renderMessage("assistant", detail);
    // Restore the unsent text and remove its failed turn from request history.
    if (!userInput.value.trim()) userInput.value = message;
    chatHistory.pop();
  } finally {
    window.clearTimeout(requestTimeout);
    typingIndicator?.classList.remove("visible");
    setCompanionState("idle", responseText ? "I\u0027ve got a response ready. Tap Speak to hear me." : "I\u0027m here. You can try again.");
    isProcessing = false;
    userInput.disabled = false;
    sendButton.disabled = false;
    userInput.focus();
  }
}

function consumeSseEvents(input, flush = false) {
  const normalized = input.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const chunks = normalized.split("\n\n");
  const remainder = flush ? "" : (chunks.pop() ?? "");
  if (flush && chunks.length === 0 && normalized.trim()) chunks.push(normalized);
  else if (flush && chunks.length > 0 && chunks[chunks.length - 1].trim()) chunks.push(chunks.pop());
  const events = [];

  for (const rawEvent of chunks) {
    const data = rawEvent
      .split("\n")
      .filter((line) => line.startsWith("data:"))
      .map((line) => line.slice(5).replace(/^ /, ""));
    if (data.length) events.push(data.join("\n"));
  }
  return { events, buffer: remainder };
}

renderMessage("assistant", welcomeMessage);
setupDashboardControls();
setupInstallPrompt();
checkConnection();
window.addEventListener("online", () => {
  refreshLocalDashboardStatus();
  checkConnection();
});
window.addEventListener("offline", () => {
  setPulseCard("network", "Offline", "error");
  setPulseCard("api", "Offline", "error");
  if (statusIndicator) {
    statusIndicator.textContent = "OFFLINE — CHAT UNAVAILABLE";
    statusIndicator.dataset.state = "error";
  }
  setCompanionState("idle", "You're offline. I'll be ready when your connection returns.");
});

if ("serviceWorker" in navigator && window.isSecureContext) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch((error) => {
      console.warn("EPLER AI offline shell could not be enabled:", error);
    });
  }, { once: true });
}
