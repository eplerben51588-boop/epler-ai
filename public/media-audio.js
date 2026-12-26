import { buildSubtitleCues, formatSrt, formatVtt, parseSubtitleFile } from "./media-audio-core.js";

(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const status = (id, message) => { const node=$(id); if(node) node.textContent=message; };
  let cues=[], cueTimer=null, musicUrl="", sfxUrl="";
  const downloadBlob=(blob,name)=>{
    const url=URL.createObjectURL(blob),a=document.createElement("a");
    a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1500);
  };
  const setDownload=(id,blob,name)=>{
    const button=$(id);button.disabled=false;button.onclick=()=>downloadBlob(blob,name);
  };
  const seconds=(n)=>{const v=Math.max(0,n),m=Math.floor(v/60),s=Math.floor(v%60);return String(m).padStart(2,"0")+":"+String(s).padStart(2,"0");};
  function renderCues(active=-1){
    const box=$("subtitle-preview");
    if(!cues.length){box.textContent="Enter a narration script or import an SRT/WebVTT file.";return;}
    box.replaceChildren();
    cues.forEach((cue,i)=>{
      const row=document.createElement("div");row.className="scene";row.style.margin="6px 0";
      row.style.borderColor=i===active?"#63e5f4":"rgba(132,190,255,.2)";
      const fields=document.createElement("div");fields.className="two";
      const start=document.createElement("input");start.type="number";start.min="0";start.step=".1";start.value=cue.start.toFixed(1);start.setAttribute("aria-label","Caption "+(i+1)+" start seconds");
      const end=document.createElement("input");end.type="number";end.min=".1";end.step=".1";end.value=cue.end.toFixed(1);end.setAttribute("aria-label","Caption "+(i+1)+" end seconds");
      const edit=document.createElement("textarea");edit.rows=2;edit.maxLength=1000;edit.value=cue.text;edit.setAttribute("aria-label","Caption "+(i+1)+" text");
      const sync=()=>{cue.start=Math.max(0,Number(start.value)||0);cue.end=Math.max(cue.start+.1,Number(end.value)||cue.start+.1);cue.text=edit.value.trim();start.value=cue.start.toFixed(1);end.value=cue.end.toFixed(1);};
      start.addEventListener("change",sync);end.addEventListener("change",sync);edit.addEventListener("change",sync);
      const labels=document.createElement("div");labels.className="two";
      const startLabel=document.createElement("label");startLabel.textContent="Start (seconds)";startLabel.append(start);
      const endLabel=document.createElement("label");endLabel.textContent="End (seconds)";endLabel.append(end);
      labels.append(startLabel,endLabel);fields.append(labels,edit);
      const remove=document.createElement("button");remove.type="button";remove.className="secondary";remove.textContent="Remove cue";remove.addEventListener("click",()=>{cues.splice(i,1);cues.forEach((item,n)=>item.index=n+1);renderCues();});
      row.append(fields,remove);box.append(row);
    });
  }
  function makeCues(){
    cues=buildSubtitleCues($("narration-script").value,Number($("narration-rate").value)*145);
    renderCues();
    $("download-srt").disabled=!cues.length;$("download-vtt").disabled=!cues.length;
    status("narration-status",cues.length+" timed caption cues created from the script. Timing is an estimate; review against the final recorded voice.");
  }
  $("make-subtitles").addEventListener("click",makeCues);
  function importSubtitleText(raw){
    const imported=parseSubtitleFile(raw);
    if(!imported.length)throw new Error("No valid SRT or WebVTT cues were found.");
    cues=imported;renderCues();$("download-srt").disabled=false;$("download-vtt").disabled=false;
    status("narration-status","Imported "+cues.length+" subtitle cues. Review the editable timings and text before export.");
  }
  $("subtitle-import").addEventListener("change",async()=>{
    const file=$("subtitle-import").files?.[0];if(!file)return;
    if(file.size>2*1024*1024){status("narration-status","Subtitle files must be smaller than 2 MB.");return;}
    try{importSubtitleText(await file.text());}catch(error){status("narration-status",error.message||"Could not import subtitles.");}
  });

  $("download-srt").addEventListener("click",()=>{if(cues.length)downloadBlob(new Blob([formatSrt(cues)],{type:"application/x-subrip;charset=utf-8"}),"epler-subtitles.srt");});
  $("download-vtt").addEventListener("click",()=>{if(cues.length)downloadBlob(new Blob([formatVtt(cues)],{type:"text/vtt;charset=utf-8"}),"epler-subtitles.vtt");});

  // Browser speech recognition provides actual words, unlike estimated script-only cues.
  const Recognition=window.SpeechRecognition||window.webkitSpeechRecognition;
  let recognition=null, recognitionStartedAt=0, recognitionCueIndex=0, recognitionFinalText="", recognitionLastEnd=0;
  if(Recognition){
    recognition=new Recognition();
    recognition.continuous=true;
    recognition.interimResults=true;
    recognition.maxAlternatives=1;
    recognition.onstart=()=>{recognitionStartedAt=performance.now()/1000;recognitionCueIndex=0;recognitionFinalText="";recognitionLastEnd=0;cues=[];renderCues();$("download-srt").disabled=true;$("download-vtt").disabled=true;$("start-transcription").disabled=true;$("stop-transcription").disabled=false;status("transcription-status","Listening. Speak clearly; recognized final phrases will be added to the narration script.");};
    recognition.onresult=event=>{
      let interim="";
      for(let i=event.resultIndex;i<event.results.length;i++){
        const result=event.results[i],text=result[0]?.transcript?.trim()||"";
        if(!text)continue;
        if(result.isFinal){
          const now=performance.now()/1000;
          const start=Math.max(recognitionLastEnd,0,now-recognitionStartedAt-Math.max(1.2,text.split(/\s+/).length/2.7));
          const end=Math.max(start+.5,now-recognitionStartedAt);
          recognitionLastEnd=end;
          recognitionCueIndex++;
          cues.push({index:recognitionCueIndex,start,end,text});
          recognitionFinalText+=(recognitionFinalText?" ":"")+text;
          const script=$("narration-script");
          script.value=(script.value.trim()?script.value.trim()+" ":"")+text;
          renderCues();
          $("download-srt").disabled=false;$("download-vtt").disabled=false;
        }else interim+=text;
      }
      if(interim)status("transcription-status","Recognizing: "+interim);
      else status("transcription-status","Recognized "+recognitionCueIndex+" phrase(s). Captions use browser result timing estimates; review before publishing.");
    };
    recognition.onerror=event=>status("transcription-status","Speech recognition error: "+event.error+". Check microphone permission, language support, and network availability.");
    recognition.onend=()=>{
      $("start-transcription").disabled=false;$("stop-transcription").disabled=true;
      if(recognitionFinalText)status("transcription-status","Transcription stopped. "+recognitionCueIndex+" phrase(s) were added to your script. Review timing, then download SRT or WebVTT.");
    };
    $("start-transcription").addEventListener("click",()=>{
      try{recognition.lang=$("transcription-language").value;recognition.start();}
      catch(error){status("transcription-status","Could not start speech recognition: "+(error.message||"try again after stopping the current session."));}
    });
    $("stop-transcription").addEventListener("click",()=>recognition.stop());
  }else{
    $("start-transcription").disabled=true;
    $("stop-transcription").disabled=true;
    status("transcription-status","This browser does not expose SpeechRecognition. Use a supported browser or enter the script manually; no cloud transcription fallback is enabled.");
  }

  const nativeStart=$("start-native-transcription"),nativeStop=$("stop-native-transcription");
  let nativeAvailable=false,nativeSessionStart=0,nativeLastEnd=0;
  const nativeBridge=window.EplerNative;
  try{
    nativeAvailable=!!nativeBridge&&typeof nativeBridge.isOnDeviceSpeechRecognitionAvailable==="function"&&nativeBridge.isOnDeviceSpeechRecognitionAvailable();
  }catch(_){nativeAvailable=false;}
  nativeStart.disabled=!nativeAvailable;
  if(!nativeAvailable)status("native-transcription-status","Android on-device recognition is unavailable in this browser/device or the Android service is not installed. No network fallback is enabled.");
  nativeStart.addEventListener("click",()=>{
    if(!nativeAvailable||!nativeBridge)return;
    nativeSessionStart=performance.now()/1000;nativeLastEnd=0;
    nativeStart.disabled=true;nativeStop.disabled=false;
    status("native-transcription-status","Requesting microphone permission and starting the Android on-device recognizer…");
    try{
      if(!nativeBridge.startOnDeviceTranscription($("transcription-language").value)){
        nativeStart.disabled=false;nativeStop.disabled=true;
        status("native-transcription-status","Could not start the on-device recognizer. Check Android support and language-pack availability.");
      }
    }catch(error){
      nativeStart.disabled=false;nativeStop.disabled=true;
      status("native-transcription-status","Native offline transcription could not start: "+(error.message||"bridge unavailable."));
    }
  });
  nativeStop.addEventListener("click",()=>{
    try{nativeBridge?.stopOnDeviceTranscription();}catch(_){}
    nativeStart.disabled=!nativeAvailable;nativeStop.disabled=true;
  });
  window.eplerNativeTranscriptionState=(state,detail)=>{
    status("native-transcription-status",detail||("On-device transcription: "+state));
    if(state==="listening"||state==="processing"){nativeStart.disabled=true;nativeStop.disabled=false;}
    else{nativeStart.disabled=!nativeAvailable;nativeStop.disabled=true;}
  };
  window.eplerNativeTranscriptionPartial=text=>{
    status("native-transcription-status","Recognizing locally: "+text);
  };
  window.eplerNativeTranscriptionResult=text=>{
    const transcript=String(text||"").trim();if(!transcript)return;
    const now=Math.max(0,performance.now()/1000-nativeSessionStart),words=transcript.split(/\s+/).filter(Boolean).length;
    const end=Math.max(nativeLastEnd+.5,now),start=Math.max(nativeLastEnd,end-Math.max(.8,words/2.7));
    nativeLastEnd=end;cues.push({index:cues.length+1,start,end,text:transcript});
    const script=$("narration-script");script.value=(script.value.trim()?script.value.trim()+" ":"")+transcript;
    renderCues();$("download-srt").disabled=false;$("download-vtt").disabled=false;
  };

  window.eplerGetSubtitleCues=()=>cues.slice();

  let narrationAudioUrl="";
  $("narration-audio-input").addEventListener("change",()=>{
    const file=$("narration-audio-input").files?.[0];if(!file)return;
    if(file.size>80*1024*1024){status("audio-mix-status","Choose a narration file smaller than 80 MB for phone memory safety.");$("narration-audio-input").value="";return;}
    if(!file.type.startsWith("audio/")){status("audio-mix-status","Choose a supported audio file.");return;}
    if(narrationAudioUrl)URL.revokeObjectURL(narrationAudioUrl);
    narrationAudioUrl=URL.createObjectURL(file);
    const player=$("narration-audio-preview");player.src=narrationAudioUrl;player.hidden=false;player.load();
    status("audio-mix-status","Narration recording loaded locally. It can be mixed with generated music into a slideshow export.");
  });
  // Shared local audio mixer used by the slideshow exporter. Sources are cloned so each export gets a fresh AudioContext.
  window.eplerCreateAudioMix=async()=>{
    const AudioContextClass=window.AudioContext||window.webkitAudioContext;
    const selected=[["music-preview","mix-music-gain",true],["narration-audio-preview","mix-voice-gain",false]]
      .filter(([id])=>$(id)?.src);
    if(!selected.length||!AudioContextClass)return null;
    const context=new AudioContextClass(),destination=context.createMediaStreamDestination(),sources=[];
    try{
      for(const [id,gainId,loop] of selected){
        const clone=new Audio($(id).src);clone.loop=loop;clone.preload="auto";
        const source=context.createMediaElementSource(clone),gain=context.createGain();
        const targetGain=Math.max(0,Math.min(1,Number($(gainId).value)/100));
        gain.gain.value=targetGain;
        source.connect(gain);gain.connect(destination);sources.push({clone,gain,targetGain});
      }
    }catch(error){
      sources.forEach(({clone})=>{clone.pause();clone.removeAttribute("src");clone.load();});
      destination.stream.getTracks().forEach(track=>track.stop());await context.close();throw error;
    }
    let stopped=false,started=false;
    return {
      stream:destination.stream,
      async start(durationSeconds=0){
        if(stopped)throw new Error("Audio mix has already been stopped.");
        if(started)return;
        started=true;await context.resume();
        const now=context.currentTime,duration=Math.max(0,Number(durationSeconds)||0);
        for(const {gain,targetGain} of sources){
          gain.gain.cancelScheduledValues(now);gain.gain.setValueAtTime(0,now);
          gain.gain.linearRampToValueAtTime(targetGain,now+.25);
          if(duration>1.1){
            const fadeAt=now+Math.max(.25,duration-.65);
            gain.gain.setValueAtTime(targetGain,fadeAt);
            gain.gain.linearRampToValueAtTime(0,now+duration);
          }
        }
        await Promise.all(sources.map(({clone})=>{clone.currentTime=0;return clone.play();}));
      },
      async stop(){
        if(stopped)return;stopped=true;
        sources.forEach(({clone})=>{clone.pause();clone.removeAttribute("src");clone.load();});
        destination.stream.getTracks().forEach(track=>track.stop());await context.close();
      }
    };
  };
  function loadVoices(){
    const select=$("narration-voice"),voices=window.speechSynthesis?.getVoices?.()||[];
    select.replaceChildren();
    if(!voices.length){const opt=document.createElement("option");opt.value="";opt.textContent="No device voices found";select.append(opt);return;}
    voices.forEach((voice,index)=>{const opt=document.createElement("option");opt.value=String(index);opt.textContent=voice.name+" ("+voice.lang+")"+(voice.default?" · default":"");select.append(opt);});
  }
  if("speechSynthesis" in window){
    loadVoices();window.speechSynthesis.onvoiceschanged=loadVoices;
  } else {
    $("speak-narration").disabled=true;
    status("narration-status","Speech synthesis is not supported by this browser. You can still create subtitle files.");
  }
  $("speak-narration").addEventListener("click",()=>{
    const text=$("narration-script").value.trim();
    if(!text){status("narration-status","Enter a narration script first.");return;}
    if(!("speechSynthesis" in window)){status("narration-status","Device speech synthesis is unavailable.");return;}
    makeCues();window.speechSynthesis.cancel();clearTimeout(cueTimer);
    const voices=window.speechSynthesis.getVoices(),voice=voices[Number($("narration-voice").value)];
    const rate=Number($("narration-rate").value);
    let index=0;
    const speakNext=()=>{
      if(index>=cues.length){renderCues();status("narration-status","Narration preview finished. Captions are still estimates; review timing before use.");return;}
      const cue=cues[index];renderCues(index);
      const utterance=new SpeechSynthesisUtterance(cue.text);utterance.rate=rate;if(voice)utterance.voice=voice;
      utterance.onend=()=>{index++;speakNext();};
      utterance.onerror=event=>status("narration-status","Device voice playback stopped: "+event.error);
      window.speechSynthesis.speak(utterance);
    };
    speakNext();
    status("narration-status","Playing device voice preview. The browser's voice engine is used; speech audio is not recorded into the video export.");
  });
  $("pause-narration").addEventListener("click",()=>{
    if(!("speechSynthesis" in window))return;
    if(window.speechSynthesis.paused)window.speechSynthesis.resume();else window.speechSynthesis.pause();
  });
  $("stop-narration").addEventListener("click",()=>{
    if("speechSynthesis" in window)window.speechSynthesis.cancel();
    clearTimeout(cueTimer);renderCues();status("narration-status","Narration stopped.");
  });

  function wavFromBuffer(buffer){
    const channels=buffer.numberOfChannels,length=buffer.length,rate=buffer.sampleRate,bytes=44+length*channels*2;
    const out=new ArrayBuffer(bytes),view=new DataView(out);
    const write=(offset,string)=>{for(let i=0;i<string.length;i++)view.setUint8(offset+i,string.charCodeAt(i));};
    write(0,"RIFF");view.setUint32(4,bytes-8,true);write(8,"WAVE");write(12,"fmt ");view.setUint32(16,16,true);
    view.setUint16(20,1,true);view.setUint16(22,channels,true);view.setUint32(24,rate,true);
    view.setUint32(28,rate*channels*2,true);view.setUint16(32,channels*2,true);view.setUint16(34,16,true);
    write(36,"data");view.setUint32(40,bytes-44,true);
    const data=Array.from({length:channels},(_,ch)=>buffer.getChannelData(ch));
    let offset=44;
    for(let i=0;i<length;i++)for(let ch=0;ch<channels;ch++){
      const sample=Math.max(-1,Math.min(1,data[ch][i]));view.setInt16(offset,sample<0?sample*32768:sample*32767,true);offset+=2;
    }
    return new Blob([out],{type:"audio/wav"});
  }
  async function renderToneTrack(kind,duration,style){
    const rate=22050,context=new OfflineAudioContext(1,Math.ceil(rate*duration),rate);
    const master=context.createGain();master.gain.value=.16;master.connect(context.destination);
    if(kind==="music"){
      const progressions={
        calm:[[220,261.63,329.63],[196,246.94,293.66],[174.61,220,261.63],[196,246.94,293.66]],
        cinematic:[[130.81,164.81,196],[146.83,174.61,220],[110,146.83,174.61],[130.81,164.81,196]],
        upbeat:[[261.63,329.63,392],[220,277.18,329.63],[246.94,311.13,369.99],[196,246.94,293.66]]
      };
      const chords=progressions[style]||progressions.calm;
      for(let t=0;t<duration;t+=6){
        const chord=chords[Math.floor(t/6)%chords.length];
        chord.forEach((frequency,n)=>{
          const osc=context.createOscillator(),gain=context.createGain();
          osc.type=n===0?"sine":"triangle";osc.frequency.value=frequency;
          const start=t,stop=Math.min(duration,t+6.2);
          gain.gain.setValueAtTime(.0001,start);gain.gain.linearRampToValueAtTime(.13/(n+1),start+.8);
          gain.gain.setValueAtTime(.13/(n+1),Math.max(start+.8,stop-.8));gain.gain.linearRampToValueAtTime(.0001,stop);
          osc.connect(gain);gain.connect(master);osc.start(start);osc.stop(stop);
        });
        const bass=context.createOscillator(),bassGain=context.createGain();
        bass.type="sine";bass.frequency.value=chord[0]/2;bassGain.gain.setValueAtTime(.0001,t);
        bassGain.gain.linearRampToValueAtTime(style==="upbeat"?.035:.055,t+.5);bassGain.gain.linearRampToValueAtTime(.0001,Math.min(duration,t+6));
        bass.connect(bassGain);bassGain.connect(master);bass.start(t);bass.stop(Math.min(duration,t+6));
      }
    } else {
      const osc=context.createOscillator(),gain=context.createGain();osc.connect(gain);gain.connect(master);
      const end=duration;
      if(style==="whoosh"){
        osc.type="sawtooth";osc.frequency.setValueAtTime(180,0);osc.frequency.exponentialRampToValueAtTime(900,end*.75);osc.frequency.exponentialRampToValueAtTime(120,end);
        gain.gain.setValueAtTime(.0001,0);gain.gain.linearRampToValueAtTime(.16,end*.35);gain.gain.exponentialRampToValueAtTime(.0001,end);
      } else if(style==="impact"){
        osc.type="sine";osc.frequency.setValueAtTime(110,0);osc.frequency.exponentialRampToValueAtTime(42,end);
        gain.gain.setValueAtTime(.2,0);gain.gain.exponentialRampToValueAtTime(.0001,end);
      } else {
        osc.type="sine";osc.frequency.setValueAtTime(880,0);osc.frequency.exponentialRampToValueAtTime(1320,end*.35);osc.frequency.exponentialRampToValueAtTime(660,end);
        gain.gain.setValueAtTime(.0001,0);gain.gain.linearRampToValueAtTime(.16,.015);gain.gain.exponentialRampToValueAtTime(.0001,end);
      }
      osc.start(0);osc.stop(end);
    }
    return wavFromBuffer(await context.startRendering());
  }
  $("generate-music").addEventListener("click",async()=>{
    const button=$("generate-music");button.disabled=true;
    try{
      const blob=await renderToneTrack("music",Number($("music-duration").value),$("music-style").value);
      if(musicUrl)URL.revokeObjectURL(musicUrl);musicUrl=URL.createObjectURL(blob);
      const player=$("music-preview");player.src=musicUrl;player.hidden=false;player.load();
      setDownload("download-music",blob,"epler-original-music.wav");
      status("audio-generation-status","Generated a "+$("music-style").selectedOptions[0].textContent+" instrumental WAV locally ("+Math.round(blob.size/1024)+" KB). Preview and download it; it is not yet mixed into video exports.");
    }catch(error){status("audio-generation-status","Music generation failed: "+(error.message||"unsupported browser audio engine."));}
    finally{button.disabled=false;}
  });
  $("generate-sfx").addEventListener("click",async()=>{
    const button=$("generate-sfx");button.disabled=true;
    try{
      const kind=$("sfx-type").value,blob=await renderToneTrack("sfx",kind==="whoosh"?.9:.65,kind);
      if(sfxUrl)URL.revokeObjectURL(sfxUrl);sfxUrl=URL.createObjectURL(blob);
      setDownload("download-sfx",blob,"epler-"+kind+"-effect.wav");
      const audio=new Audio(sfxUrl);await audio.play();
      status("audio-generation-status","Created and previewed an original "+kind+" sound effect. Download the WAV to use it in a later edit.");
    }catch(error){status("audio-generation-status","Sound effect generation failed: "+(error.message||"unsupported browser audio engine."));}
    finally{button.disabled=false;}
  });
})();
