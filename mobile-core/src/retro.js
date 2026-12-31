/* The site's toys: a trail behind the finger or mouse, a pet to look after, a small tune. Runs on the page only: it stores and sends nothing. */
(function(){
 var calm=matchMedia('(prefers-reduced-motion:reduce)').matches,trail=document.body.dataset.trail;
 if(trail&&!calm){
  var marks={sparkles:['✦','✧','★'],hearts:['♥','♡'],rainbow:['●'],bubbles:['○','◯']}[trail]||['✦'],hue=0,last=0;
  addEventListener('pointermove',function(e){
   var now=Date.now();if(now-last<45)return;last=now;hue=(hue+28)%360;
   var s=document.createElement('span');s.textContent=marks[Math.floor(Math.random()*marks.length)];s.setAttribute('aria-hidden','true');
   s.style.cssText='position:fixed;z-index:60;pointer-events:none;left:'+(e.clientX-8)+'px;top:'+(e.clientY-10)+'px;font-size:'+(14+Math.random()*14)+'px;color:'+(trail==='hearts'?'#ff4fb4':'hsl('+hue+',100%,60%)');
   document.body.appendChild(s);
   s.animate([{opacity:1,transform:'none'},{opacity:0,transform:'translate('+(Math.random()*40-20)+'px,46px) scale(.4)'}],{duration:900}).onfinish=function(){s.remove();};
  },{passive:true});
 }
 document.querySelectorAll('.pet').forEach(function(pet){
  var says=pet.querySelector('.pet-says'),timer;
  pet.addEventListener('click',function(e){
   var b=e.target.closest('button[data-act]');if(!b)return;
   clearTimeout(timer);pet.dataset.does='';void pet.offsetWidth;pet.dataset.does=b.dataset.act;says.textContent=b.dataset.says;
   timer=setTimeout(function(){pet.dataset.does='';},b.dataset.act==='sleep'?6000:2200);
  });
 });
 // Every site gets a tune of its own: the notes come from its name, the mood from the choice in the editor.
 var moods={happy:[132,[0,2,4,7,9],'square'],dreamy:[78,[0,2,4,6,9,11],'triangle'],spooky:[92,[0,1,3,6,7,10],'sawtooth'],arcade:[160,[0,2,3,5,7,10],'square'],sad:[70,[0,2,3,7,8],'triangle'],boss:[150,[0,1,5,6,7],'sawtooth']};
 var audio,playing;
 function stop(){if(!playing)return;clearInterval(playing.timer);playing.box.removeAttribute('data-on');playing.button.setAttribute('aria-pressed','false');playing=null;}
 document.querySelectorAll('.tune-play').forEach(function(button){
  button.addEventListener('click',function(){
   var mine=playing&&playing.button===button;stop();if(mine)return;
   var Kit=window.AudioContext||window.webkitAudioContext;if(!Kit)return;
   audio=audio||new Kit();audio.resume();
   var mood=moods[button.dataset.tune]||moods.happy,seed=2166136261;
   (document.title+button.dataset.tune).split('').forEach(function(c){seed=Math.imul(seed^c.charCodeAt(0),16777619)>>>0;});
   function dice(n){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return (seed>>>8)%n;}
   var scale=mood[1],root=48+dice(8),bars=[0,scale[3%scale.length],scale[2],scale[scale.length-2]],lead=[];
   for(var i=0;i<16;i++)lead.push(dice(4)?scale[dice(scale.length)]+12*dice(2):null);
   var step=0,length=15/mood[0];
   function note(midi,at,long,type,loud){
    var o=audio.createOscillator(),g=audio.createGain();o.type=type;o.frequency.value=440*Math.pow(2,(midi-69)/12);
    g.gain.setValueAtTime(loud,at);g.gain.exponentialRampToValueAtTime(.0008,at+long);o.connect(g);g.connect(audio.destination);o.start(at);o.stop(at+long);
   }
   function tick(){
    var bar=bars[Math.floor(step/16)%4],n=step%16,at=audio.currentTime+.05;
    if(n%4===0)note(root-12+bar,at,length*3.6,'triangle',.16);
    if(n%2===0)note(root+12+bar+scale[(n/2)%scale.length],at,length*1.5,'square',.025);
    if(lead[n]!=null)note(root+24+lead[(n+Math.floor(step/32)*3)%16],at,length*1.8,mood[2],.05);
    step++;
   }
   var box=button.closest('.tune');box.setAttribute('data-on','');button.setAttribute('aria-pressed','true');
   playing={button:button,box:box,timer:setInterval(tick,length*1000)};tick();
  });
 });
 addEventListener('pagehide',stop);
})();
