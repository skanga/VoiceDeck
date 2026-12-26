(()=>{
 const send=Worker.prototype.postMessage;window.log=[];let seen=false;
 Worker.prototype.postMessage=function(data,...args){
   if(data.samples&&!seen){seen=true;console.log('rate',data.rate);this.addEventListener('message',({data})=>{if(data.text) log.push([data.text,data.final])})}
   return send.call(this,data,...args)
 }
 window.heldDevices=navigator.mediaDevices;Object.getPrototypeOf(heldDevices).getUserMedia=async()=>{window.ctx=new AudioContext({sampleRate:48000});await ctx.resume();window.out=ctx.createMediaStreamDestination();return out.stream}
 window.speak=async data=>{const a=ctx.createBufferSource();a.buffer=await ctx.decodeAudioData(Uint8Array.from(atob(data),c=>c.charCodeAt(0)).buffer);a.connect(out);a.start();await new Promise(r=>a.onended=r)}
})()
