import { getTransitionState } from "./media-transition-core.js";
import { enhanceImagePixels } from "./media-image-core.js";
import { calculateCenteredCrop } from "./media-image-transform.js";
import { getVideoExportProfile } from "./media-video-core.js";
/* EPLER AI Media Tools — free-only image inference and local browser media processing. */
(() => {
  "use strict";
  const byId = id => document.getElementById(id);
  const setStatus = (id, message) => { const node=byId(id); if(node) node.textContent=message; };
  const makeDownload = (blob, name, anchor) => {
    if (anchor.dataset.url) URL.revokeObjectURL(anchor.dataset.url);
    const url=URL.createObjectURL(blob); anchor.dataset.url=url; anchor.href=url; anchor.download=name; anchor.classList.remove("hidden");
  };
  const supportsRecorder = () => typeof MediaRecorder !== "undefined" && HTMLCanvasElement.prototype.captureStream;

  const nativeCaptureButton=byId("native-video-capture");
  if(nativeCaptureButton){
    nativeCaptureButton.addEventListener("click",()=>{
      if(!window.EplerNative||typeof window.EplerNative.startNativeVideoCapture!=="function"){
        setStatus("native-video-capture-status","Native stabilized capture is available only in the updated EPLER AI Android app, not in a regular browser.");
        return;
      }
      nativeCaptureButton.disabled=true;
      setStatus("native-video-capture-status","Opening Android CameraX. Camera and microphone permission will be requested by Android if needed.");
      const started=window.EplerNative.startNativeVideoCapture();
      if(!started){nativeCaptureButton.disabled=false;setStatus("native-video-capture-status","Android could not open the native camera. Check camera permission and try again.");}
    });
    window.eplerNativeVideoCaptureResult=(uri,supported,requested)=>{
      nativeCaptureButton.disabled=false;
      if(uri){
        setStatus("native-video-capture-status","Native recording saved to your gallery. CameraX stabilization support: "+(supported?"supported":"not reported")+". Stabilization requested: "+(requested?"yes":"no")+". Open the gallery to preview or import the new clip into the editor.");
      }else{
        setStatus("native-video-capture-status","Native camera closed without a completed recording.");
      }
    };
  }

  // Cloudflare Workers AI generation: same-origin authenticated endpoint; never sends provider credentials to the browser.
  let generatedDataUrl = "";
  byId("generate-image").addEventListener("click", async () => {
    const prompt=byId("image-prompt").value.trim(), button=byId("generate-image");
    if(!prompt || prompt.length>1200){setStatus("image-generation-status","Enter a prompt from 1 to 1,200 characters.");return;}
    button.disabled=true; setStatus("image-generation-status","Checking sign-in, free-plan switch, and daily quota…");
    try {
      const response=await fetch("/api/media/generate-image",{method:"POST",headers:{"content-type":"application/json","accept":"application/json"},body:JSON.stringify({prompt})});
      const data=await response.json();
      if(!response.ok) throw new Error(data.error||"Image generation is unavailable.");
      generatedDataUrl="data:"+data.mimeType+";base64,"+data.image;
      const image=byId("generated-image"); image.src=generatedDataUrl; image.hidden=false;
      byId("download-generated-image").disabled=false;
      setStatus("image-generation-status","Generated with "+data.model+". Remaining app generations today: "+data.remainingToday+". Download the image to keep it; this preview is not saved to cloud storage.");
    } catch(error) {
      generatedDataUrl="";
      const image=byId("generated-image"); image.removeAttribute("src"); image.hidden=true;
      byId("download-generated-image").disabled=true;
      setStatus("image-generation-status",error instanceof Error?error.message:"Image generation failed. No paid fallback was attempted.");
    } finally {button.disabled=false;}
  });
  byId("download-generated-image").addEventListener("click",()=>{
    if(!generatedDataUrl)return;
    const a=document.createElement("a");a.href=generatedDataUrl;a.download="epler-ai-generated.jpg";a.click();
  });

  // Local photo adjustments.
  const photoCanvas=byId("photo-canvas"), photoCtx=photoCanvas.getContext("2d",{willReadFrequently:true});
  let photoImage=null, photoName="photo";
  let photoQuarterTurns=0, photoFlipX=false;
  function renderPhoto(){
    if(!photoImage)return;
    const max=2048,scale=Math.min(1,max/Math.max(photoImage.naturalWidth,photoImage.naturalHeight));
    const baseWidth=Math.max(1,Math.round(photoImage.naturalWidth*scale));
    const baseHeight=Math.max(1,Math.round(photoImage.naturalHeight*scale));
    const swapped=Math.abs(photoQuarterTurns)%2===1;
    const orientedWidth=swapped?baseHeight:baseWidth,orientedHeight=swapped?baseWidth:baseHeight;
    const oriented=document.createElement("canvas");oriented.width=orientedWidth;oriented.height=orientedHeight;
    const orientedCtx=oriented.getContext("2d");
    orientedCtx.translate(orientedWidth/2,orientedHeight/2);
    orientedCtx.rotate(photoQuarterTurns*Math.PI/2);
    orientedCtx.scale(photoFlipX?-1:1,1);
    orientedCtx.drawImage(photoImage,-baseWidth/2,-baseHeight/2,baseWidth,baseHeight);
    const cropValue=byId("photo-crop").value;
    const ratio=cropValue==="original"?null:Number(cropValue);
    const crop=calculateCenteredCrop(orientedWidth,orientedHeight,ratio);
    photoCanvas.width=Math.max(1,Math.round(crop.width));photoCanvas.height=Math.max(1,Math.round(crop.height));
    const b=byId("photo-brightness").value,c=byId("photo-contrast").value,s=byId("photo-saturation").value;
    const sharp=Number(byId("photo-sharpness").value)/100,denoise=Number(byId("photo-denoise").value)/100;
    byId("photo-brightness-value").textContent=b+"%";byId("photo-contrast-value").textContent=c+"%";byId("photo-saturation-value").textContent=s+"%";
    byId("photo-sharpness-value").textContent=Math.round(sharp*100)+"%";byId("photo-denoise-value").textContent=Math.round(denoise*100)+"%";
    photoCtx.clearRect(0,0,photoCanvas.width,photoCanvas.height);
    photoCtx.filter="brightness("+b+"%) contrast("+c+"%) saturate("+s+"%)";
    photoCtx.drawImage(oriented,crop.x,crop.y,crop.width,crop.height,0,0,photoCanvas.width,photoCanvas.height);photoCtx.filter="none";
    if(sharp>0||denoise>0){
      const blurred=document.createElement("canvas");blurred.width=photoCanvas.width;blurred.height=photoCanvas.height;
      const blurCtx=blurred.getContext("2d",{willReadFrequently:true});
      blurCtx.filter="blur(1px)";blurCtx.drawImage(photoCanvas,0,0);blurCtx.filter="none";
      const base=photoCtx.getImageData(0,0,photoCanvas.width,photoCanvas.height),soft=blurCtx.getImageData(0,0,photoCanvas.width,photoCanvas.height);
      base.data.set(enhanceImagePixels(base.data,soft.data,sharp,denoise));
      photoCtx.putImageData(base,0,0);
    }
    byId("download-photo").disabled=false;
  }
  byId("photo-input").addEventListener("change",()=>{
    const file=byId("photo-input").files?.[0];if(!file)return;
    if(file.size>25*1024*1024){setStatus("photo-status","For phone memory safety, choose a photo smaller than 25 MB.");return;}
    if(!/^image\/(jpeg|png|webp)$/.test(file.type)){setStatus("photo-status","Choose a JPEG, PNG, or WebP image.");return;}
    const url=URL.createObjectURL(file), image=new Image();
    image.onload=()=>{photoImage=image;photoName=file.name.replace(/\.[^.]+$/,"")||"photo";photoQuarterTurns=0;photoFlipX=false;byId("photo-crop").value="original";renderPhoto();URL.revokeObjectURL(url);setStatus("photo-status","Photo loaded locally. Crop, rotate, flip, and adjust it before exporting a corrected copy.");};
    image.onerror=()=>{URL.revokeObjectURL(url);setStatus("photo-status","The selected image could not be decoded.");};image.src=url;
  });
  ["photo-brightness","photo-contrast","photo-saturation","photo-sharpness","photo-denoise"].forEach(id=>byId(id).addEventListener("input",renderPhoto));
  byId("photo-crop").addEventListener("change",renderPhoto);
  byId("photo-rotate-left").addEventListener("click",()=>{photoQuarterTurns=(photoQuarterTurns+3)%4;renderPhoto();});
  byId("photo-rotate-right").addEventListener("click",()=>{photoQuarterTurns=(photoQuarterTurns+1)%4;renderPhoto();});
  byId("photo-flip").addEventListener("click",()=>{photoFlipX=!photoFlipX;renderPhoto();});
  byId("photo-reset").addEventListener("click",()=>{
    ["photo-brightness","photo-contrast","photo-saturation"].forEach(id=>byId(id).value=100);
    ["photo-sharpness","photo-denoise"].forEach(id=>byId(id).value=0);
    byId("photo-crop").value="original";photoQuarterTurns=0;photoFlipX=false;renderPhoto();
    setStatus("photo-status","Crop, rotation, flip, and color adjustments reset. Original photo remains unchanged.");
  });
  byId("download-photo").addEventListener("click",()=>{
    if(!photoImage)return;photoCanvas.toBlob(blob=>{if(!blob){setStatus("photo-status","Could not export the enhanced image.");return;}
      const a=document.createElement("a"),url=URL.createObjectURL(blob);a.href=url;a.download=photoName+"-enhanced.jpg";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
    },"image/jpeg",.92);
  });

  // Optional generative image editing. The server enforces the Free-plan gate and shared daily quota.
  let aiEditedDataUrl="";
  byId("edit-photo-with-ai").addEventListener("click",async()=>{
    if(!photoImage){setStatus("photo-ai-status","Choose a photo and apply any local adjustments first.");return;}
    const prompt=byId("photo-ai-prompt").value.trim(),button=byId("edit-photo-with-ai");
    if(!prompt||prompt.length>1200){setStatus("photo-ai-status","Enter an edit prompt from 1 to 1,200 characters.");return;}
    button.disabled=true;setStatus("photo-ai-status","Preparing a small local reference image and checking the free-plan gate…");
    try{
      const scale=Math.min(1,510/Math.max(photoCanvas.width,photoCanvas.height));
      const inputCanvas=document.createElement("canvas");inputCanvas.width=Math.max(1,Math.round(photoCanvas.width*scale));inputCanvas.height=Math.max(1,Math.round(photoCanvas.height*scale));
      inputCanvas.getContext("2d").drawImage(photoCanvas,0,0,inputCanvas.width,inputCanvas.height);
      const blob=await new Promise(resolve=>inputCanvas.toBlob(resolve,"image/jpeg",.82));
      if(!blob)throw new Error("Could not prepare the reference photo.");
      const bytes=new Uint8Array(await blob.arrayBuffer());let binary="";
      for(let offset=0;offset<bytes.length;offset+=0x8000)binary+=String.fromCharCode(...bytes.subarray(offset,offset+0x8000));
      const response=await fetch("/api/media/edit-image",{method:"POST",headers:{"content-type":"application/json","accept":"application/json"},body:JSON.stringify({prompt,imageBase64:btoa(binary)})});
      const data=await response.json();if(!response.ok)throw new Error(data.error||"AI image editing is unavailable.");
      aiEditedDataUrl="data:"+data.mimeType+";base64,"+data.image;
      const preview=byId("photo-ai-preview");preview.src=aiEditedDataUrl;preview.hidden=false;
      byId("download-ai-edited-photo").disabled=false;
      setStatus("photo-ai-status","Generative edit complete with "+data.model+". Remaining shared app image calls today: "+data.remainingToday+". Review carefully: generated edits may change faces, text, labels, logos, or product details.");
    }catch(error){setStatus("photo-ai-status",error instanceof Error?error.message:"AI image editing failed. No paid fallback was attempted.");}
    finally{button.disabled=false;}
  });
  byId("download-ai-edited-photo").addEventListener("click",()=>{
    if(!aiEditedDataUrl)return;const a=document.createElement("a");a.href=aiEditedDataUrl;a.download=photoName+"-ai-edited.png";a.click();
  });

  // Render a local slideshow to WebM using canvas capture and MediaRecorder.
  const slideCanvas=byId("slideshow-canvas"), slideCtx=slideCanvas.getContext("2d");
  let slideUrls=[];
  function clearSlideUrls(){slideUrls.forEach(URL.revokeObjectURL);slideUrls=[];}
  function cover(ctx,image,w,h,zoom=1){
    const sourceRatio=image.width/image.height,targetRatio=w/h;let sw=image.width,sh=image.height;
    if(sourceRatio>targetRatio)sw=image.height*targetRatio;else sh=image.width/targetRatio;
    sw/=zoom;sh/=zoom;const sx=(image.width-sw)/2,sy=(image.height-sh)/2;
    ctx.drawImage(image,sx,sy,sw,sh,0,0,w,h);
  }
  function drawSlide(image,index,total,title,progress=0,elapsed=0,nextImage=null,transitionMode="cut",transitionProgress=0){
    const w=slideCanvas.width,h=slideCanvas.height;
    slideCtx.fillStyle="#07101f";slideCtx.fillRect(0,0,w,h);cover(slideCtx,image,w,h,1+progress*.035);
    if(nextImage&&transitionProgress>0){
      const p=Math.max(0,Math.min(1,transitionProgress));
      slideCtx.save();
      if(transitionMode==="crossfade"){
        slideCtx.globalAlpha=p;cover(slideCtx,nextImage,w,h,1);
      }else if(transitionMode==="wipe"){
        slideCtx.beginPath();slideCtx.rect(0,0,w*p,h);slideCtx.clip();cover(slideCtx,nextImage,w,h,1);
      }else if(transitionMode==="fade"){
        if(p<.5){
          slideCtx.fillStyle="rgba(0,0,0,"+(p*2)+")";slideCtx.fillRect(0,0,w,h);
        }else{
          slideCtx.fillStyle="#000";slideCtx.fillRect(0,0,w,h);
          slideCtx.globalAlpha=(p-.5)*2;cover(slideCtx,nextImage,w,h,1);
        }
      }
      slideCtx.restore();
    }
    const shade=slideCtx.createLinearGradient(0,h*.55,0,h);shade.addColorStop(0,"rgba(0,0,0,0)");shade.addColorStop(1,"rgba(0,0,0,.76)");
    slideCtx.fillStyle=shade;slideCtx.fillRect(0,0,w,h);
    if(title){slideCtx.fillStyle="#ffffff";slideCtx.textAlign="center";slideCtx.font="700 "+Math.round(w*.052)+"px system-ui";slideCtx.shadowColor="#000";slideCtx.shadowBlur=10;
      const words=title.split(/\s+/);let lines=[],line="";for(const word of words){const candidate=(line+" "+word).trim();if(slideCtx.measureText(candidate).width>w*.82&&line){lines.push(line);line=word;}else line=candidate;}if(line)lines.push(line);
      lines.slice(0,3).forEach((text,i)=>slideCtx.fillText(text,w/2,h*.82+i*Math.round(w*.065)));slideCtx.shadowBlur=0;}
    if(byId("slideshow-burn-captions")?.checked&&window.eplerGetSubtitleCues){
      const cue=window.eplerGetSubtitleCues().find(item=>elapsed>=item.start&&elapsed<=item.end);
      if(cue){
        slideCtx.font="700 "+Math.round(w*.034)+"px system-ui";slideCtx.textAlign="center";
        const maxWidth=w*.84,words=cue.text.split(/\s+/),lines=[];let line="";
        for(const word of words){const candidate=(line+" "+word).trim();if(slideCtx.measureText(candidate).width>maxWidth&&line){lines.push(line);line=word;}else line=candidate;}
        if(line)lines.push(line);
        const visible=lines.slice(0,2),lineHeight=Math.round(w*.045),boxHeight=visible.length*lineHeight+Math.round(w*.045),boxY=h*.68;
        slideCtx.fillStyle="rgba(0,0,0,.72)";slideCtx.fillRect(w*.07,boxY,w*.86,boxHeight);
        slideCtx.fillStyle="#fff";visible.forEach((text,i)=>slideCtx.fillText(text,w/2,boxY+lineHeight*(i+1)));
      }
    }
    slideCtx.fillStyle="rgba(255,255,255,.8)";slideCtx.font="500 "+Math.round(w*.022)+"px system-ui";slideCtx.textAlign="right";slideCtx.fillText((index+1)+"/"+total,w*.95,h*.96);
  }
  byId("slideshow-format").addEventListener("change",()=>{
    const f=byId("slideshow-format").value;slideCanvas.width=f==="square"?900:f==="landscape"?1280:720;slideCanvas.height=f==="square"?900:f==="landscape"?720:1280;
  });
  byId("create-slideshow").addEventListener("click",async()=>{
    const files=Array.from(byId("slideshow-images").files||[]).filter(f=>f.type.startsWith("image/")).slice(0,12);
    if(files.some(file=>file.size>20*1024*1024)||files.reduce((sum,file)=>sum+file.size,0)>120*1024*1024){setStatus("slideshow-status","For phone memory safety, keep each photo under 20 MB and the total under 120 MB.");return;}
    if(files.length<2){setStatus("slideshow-status","Choose at least two image files.");return;}
    if(!supportsRecorder()){setStatus("slideshow-status","This browser does not support local WebM recording. Try an up-to-date Chrome browser.");return;}
    const button=byId("create-slideshow");button.disabled=true;clearSlideUrls();
    let stream=null,audioMix=null,recorder=null;
    try{
      const images=await Promise.all(files.map(file=>new Promise((resolve,reject)=>{const url=URL.createObjectURL(file);slideUrls.push(url);const img=new Image();img.onload=()=>resolve(img);img.onerror=()=>reject(new Error("Could not load "+file.name));img.src=url;})));
      const seconds=Number(byId("slideshow-seconds").value),title=byId("slideshow-title").value.trim();
      const totalDuration=images.length*seconds;
      drawSlide(images[0],0,images.length,title,0,0);
      stream=slideCanvas.captureStream(30);
      audioMix=window.eplerCreateAudioMix?await window.eplerCreateAudioMix(totalDuration):null;
      if(audioMix)audioMix.stream.getAudioTracks().forEach(track=>stream.addTrack(track));
      const mime=["video/webm;codecs=vp9,opus","video/webm;codecs=vp8,opus","video/webm;codecs=vp9","video/webm;codecs=vp8","video/webm"].find(type=>MediaRecorder.isTypeSupported(type));
      if(!mime)throw new Error("This browser does not support WebM encoding.");
      recorder=new MediaRecorder(stream,{mimeType:mime,videoBitsPerSecond:3500000});
      const chunks=[];recorder.ondataavailable=event=>{if(event.data.size)chunks.push(event.data);};
      const stopped=new Promise((resolve,reject)=>{recorder.onstop=resolve;recorder.onerror=()=>reject(new Error("Browser video recording failed."));});
      recorder.start(500);
      if(audioMix){await audioMix.start(totalDuration);setStatus("slideshow-status","Recording slideshow with local narration/music audio mix…");}
      const transitionMode=byId("slideshow-transition").value;
      const transitionSeconds=Number(byId("slideshow-transition-seconds").value);
      for(let i=0;i<images.length;i++){
        const startTime=performance.now(),duration=seconds*1000;
        await new Promise(resolve=>{
          const frame=now=>{
            const elapsed=Math.min(seconds,(now-startTime)/1000);
            const p=Math.min(1,elapsed/seconds);
            const state=getTransitionState(elapsed,seconds,transitionSeconds,transitionMode,i===images.length-1);
            drawSlide(images[i],i,images.length,title,p,i*seconds+elapsed,images[i+1]||null,state.mode,state.progress);
            if(p<1)requestAnimationFrame(frame);else resolve();
          };
          requestAnimationFrame(frame);
        });
      }
      recorder.stop();await stopped;
      const blob=new Blob(chunks,{type:"video/webm"});if(!blob.size)throw new Error("The browser returned an empty video.");
      makeDownload(blob,"epler-slideshow.webm",byId("download-slideshow"));
      setStatus("slideshow-status","Created "+Math.round(blob.size/1024)+" KB WebM locally from "+images.length+" photos. Transition: "+transitionMode+" ("+transitionSeconds+"s). "+(audioMix?"Narration/music mix included with gentle fade-in/out.":"No audio tracks selected; export is silent.")+" No provider call or upload was made.");
    }catch(error){setStatus("slideshow-status",error instanceof Error?error.message:"Could not create the slideshow.");}
    finally{
      if(recorder&&recorder.state!=="inactive"){try{recorder.stop();}catch{}}
      if(stream)stream.getTracks().forEach(track=>track.stop());
      if(audioMix){try{await audioMix.stop();}catch{}}
      button.disabled=false;
    }
  });

  // Basic local video correction and center crop; original remains untouched.
  const video=byId("video-preview"),videoCanvas=document.createElement("canvas"),videoCtx=videoCanvas.getContext("2d",{willReadFrequently:true}),videoBlurCanvas=document.createElement("canvas"),videoBlurCtx=videoBlurCanvas.getContext("2d",{willReadFrequently:true});
  let videoUrl="";
  byId("video-input").addEventListener("change",()=>{
    const file=byId("video-input").files?.[0];if(!file)return;
    if(file.size>250*1024*1024){setStatus("video-status","For phone memory safety, choose a video smaller than 250 MB.");byId("video-input").value="";return;}
    if(videoUrl)URL.revokeObjectURL(videoUrl);videoUrl=URL.createObjectURL(file);video.src=videoUrl;video.load();
    setStatus("video-status","Video loaded locally. You can preserve its audio and optionally mix narration/music; the original file is unchanged.");
  });
  ["video-brightness","video-contrast","video-saturation","video-sharpness","video-denoise"].forEach(id=>byId(id).addEventListener("input",()=>{
    byId(id+"-value").textContent=byId(id).value+"%";
  }));
  function drawVideoCaptions(){
    if(!byId("video-burn-captions").checked||!window.eplerGetSubtitleCues)return;
    const cue=window.eplerGetSubtitleCues().find(item=>video.currentTime>=item.start&&video.currentTime<=item.end);
    if(!cue)return;
    const w=videoCanvas.width,h=videoCanvas.height;videoCtx.save();
    videoCtx.font="700 "+Math.max(18,Math.round(w*.035))+"px system-ui";videoCtx.textAlign="center";videoCtx.textBaseline="middle";
    const maxWidth=w*.86,words=cue.text.split(/\s+/),lines=[];let line="";
    for(const word of words){const candidate=(line+" "+word).trim();if(videoCtx.measureText(candidate).width>maxWidth&&line){lines.push(line);line=word;}else line=candidate;}
    if(line)lines.push(line);
    const visible=lines.slice(0,2),lineHeight=Math.round(w*.047),boxHeight=visible.length*lineHeight+Math.round(w*.04),boxY=h-boxHeight-Math.round(h*.07);
    videoCtx.fillStyle="rgba(0,0,0,.76)";videoCtx.fillRect(w*.05,boxY,w*.9,boxHeight);
    videoCtx.fillStyle="#fff";visible.forEach((text,i)=>videoCtx.fillText(text,w/2,boxY+lineHeight*(i+.5)+Math.round(w*.02)));
    videoCtx.restore();
  }
  byId("enhance-video").addEventListener("click",async()=>{
    if(!video.src||!video.videoWidth){setStatus("video-status","Choose a video and wait for its preview to load.");return;}
    if(!Number.isFinite(video.duration)||video.duration>180){setStatus("video-status","For phone memory and thermal safety, local correction is limited to videos up to 3 minutes.");return;}
    if(!supportsRecorder()){setStatus("video-status","This browser does not support local WebM recording.");return;}
    const button=byId("enhance-video");button.disabled=true;
    let sourceStream=null,stream=null,audioMix=null,recorder=null,hadAudio=false;
    try{
      const profile=getVideoExportProfile(byId("video-resolution").value,Number(byId("video-frame-rate").value),byId("video-quality").value,byId("video-aspect").value,video.videoWidth,video.videoHeight);
      videoCanvas.width=profile.width;videoCanvas.height=profile.height;
      videoBlurCanvas.width=videoCanvas.width;videoBlurCanvas.height=videoCanvas.height;
      video.pause();video.currentTime=0;
      await new Promise(resolve=>{if(video.readyState>=2)resolve();else video.onloadeddata=resolve;});
      stream=videoCanvas.captureStream(profile.frameRate);
      if(byId("video-include-audio").checked){
        const capture=video.captureStream||video.mozCaptureStream;
        if(capture){video.muted=false;sourceStream=capture.call(video);const audioTracks=sourceStream.getAudioTracks();hadAudio=audioTracks.length>0;audioTracks.forEach(track=>stream.addTrack(track));}
      }
      if(byId("video-mix-audio").checked&&window.eplerCreateAudioMix){
        audioMix=await window.eplerCreateAudioMix(video.duration);
        if(audioMix)audioMix.stream.getAudioTracks().forEach(track=>stream.addTrack(track));
      }
      const mime=["video/webm;codecs=vp9,opus","video/webm;codecs=vp8,opus","video/webm;codecs=vp9","video/webm;codecs=vp8","video/webm"].find(type=>MediaRecorder.isTypeSupported(type));
      if(!mime)throw new Error("This browser does not support WebM encoding.");
      recorder=new MediaRecorder(stream,{mimeType:mime,videoBitsPerSecond:profile.videoBitsPerSecond});const chunks=[];
      recorder.ondataavailable=event=>{if(event.data.size)chunks.push(event.data);};
      const stopped=new Promise((resolve,reject)=>{recorder.onstop=resolve;recorder.onerror=()=>reject(new Error("Video processing failed."));});
      const draw=()=>{
        if(video.readyState<2)return;
        const w=videoCanvas.width,h=videoCanvas.height,crop=profile.crop;
        videoCtx.filter="brightness("+byId("video-brightness").value+"%) contrast("+byId("video-contrast").value+"%) saturate("+byId("video-saturation").value+"%)";
        videoCtx.drawImage(video,crop.x,crop.y,crop.width,crop.height,0,0,w,h);videoCtx.filter="none";
        const sharp=Number(byId("video-sharpness").value)/100,denoise=Number(byId("video-denoise").value)/100;
        if(sharp>0||denoise>0){
          videoBlurCtx.filter="blur(1px)";videoBlurCtx.drawImage(videoCanvas,0,0);videoBlurCtx.filter="none";
          const base=videoCtx.getImageData(0,0,w,h),soft=videoBlurCtx.getImageData(0,0,w,h);
          for(let i=0;i<base.data.length;i+=4)for(let channel=0;channel<3;channel++){
            const original=base.data[i+channel],low=soft.data[i+channel],smoothed=original*(1-denoise)+low*denoise;
            base.data[i+channel]=Math.max(0,Math.min(255,smoothed+(smoothed-low)*sharp));
          }
          videoCtx.putImageData(base,0,0);
        }
        drawVideoCaptions();
      };
      recorder.start(500);if(audioMix)await audioMix.start(video.duration);await video.play();
      await new Promise((resolve,reject)=>{
        const frame=()=>{draw();if(video.ended||video.paused){resolve();return;}requestAnimationFrame(frame);};
        video.addEventListener("error",()=>reject(new Error("The source video stopped decoding.")),{once:true});requestAnimationFrame(frame);
      });
      draw();recorder.stop();await stopped;
      const blob=new Blob(chunks,{type:"video/webm"});if(!blob.size)throw new Error("The browser returned an empty video.");
      makeDownload(blob,"epler-video-enhanced.webm",byId("download-video"));
      setStatus("video-status","Created a corrected WebM copy ("+Math.round(blob.size/1024)+" KB). "+(hadAudio?"Original audio included. ":"Original audio was not capturable or not selected. ")+(audioMix?"Additional narration/music mix included. ":"")+(byId("video-burn-captions").checked?"Current subtitle cues burned in. ":"")+"Applied color correction, optional spatial smoothing/sharpening, "+byId("video-aspect").selectedOptions[0].text+" reframing, "+profile.width+"×"+profile.height+" at "+profile.frameRate+"fps ("+byId("video-quality").value+" bitrate preset). Stabilization is not applied; this export does not perform temporal denoising or AI deblur.");
    }catch(error){setStatus("video-status",error instanceof Error?error.message:"Could not process this video.");}
    finally{
      video.pause();video.muted=true;
      if(recorder&&recorder.state!=="inactive"){try{recorder.stop();}catch{}}
      if(stream)stream.getTracks().forEach(track=>track.stop());
      if(sourceStream)sourceStream.getTracks().forEach(track=>track.stop());
      if(audioMix){try{await audioMix.stop();}catch{}}
      button.disabled=false;
    }
  });

  fetch("/api/media/capabilities",{headers:{accept:"application/json"}}).then(r=>r.json()).then(data=>{
    if(data.capabilities){const image=data.capabilities.find(x=>x.kind==="image");if(image?.available)setStatus("image-generation-status","Image provider reports available. Sign-in and the explicit free-plan gates still apply.");}
  }).catch(()=>undefined);
})();
