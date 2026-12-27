/* Pure helpers for local video reframing and export presets. No browser APIs. */
export function getVideoCropRect(sourceWidth, sourceHeight, aspect = "original") {
  const width=Number(sourceWidth),height=Number(sourceHeight);
  if(!Number.isFinite(width)||!Number.isFinite(height)||width<=0||height<=0) throw new TypeError("Video dimensions must be positive finite numbers.");
  const ratios={original:null,vertical:9/16,square:1,landscape:16/9};
  if(!(aspect in ratios)) throw new TypeError("Unsupported video aspect preset.");
  const ratio=ratios[aspect];
  if(ratio===null) return {x:0,y:0,width,height};
  const sourceRatio=width/height;
  if(sourceRatio>ratio){const cropWidth=height*ratio;return{x:(width-cropWidth)/2,y:0,width:cropWidth,height};}
  const cropHeight=width/ratio;return{x:0,y:(height-cropHeight)/2,width,height:cropHeight};
}
export function getVideoExportProfile(resolution="720p",frameRate=30,quality="standard",aspect="original",sourceWidth=1280,sourceHeight=720) {
  const widths={"720p":1280,"1080p":1920,source:1920};
  const rates=[24,30];
  const bitrates={standard:2500000,high:5000000};
  if(!(resolution in widths)||!rates.includes(Number(frameRate))||!(quality in bitrates)) throw new TypeError("Unsupported video export profile.");
  const crop=getVideoCropRect(sourceWidth,sourceHeight,aspect);
  const scale=Math.min(1,widths[resolution]/crop.width,1920/crop.width);
  const width=Math.max(2,Math.round(crop.width*scale/2)*2),height=Math.max(2,Math.round(crop.height*scale/2)*2);
  return {crop,width,height,frameRate:Number(frameRate),videoBitsPerSecond:bitrates[quality]};
}
