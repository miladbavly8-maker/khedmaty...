/* ===== ثيم الكريسماس 🎄 — تلج بيقع، والأرض الخضرا بتبيض مع الوقت ===== */
(function(){
  'use strict';
  var calm=window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* سلك النور */
  var L=document.createElement('div');L.id='xLights';
  var cols=['#e63946','#ffd166','#2fbf71','#4cc9f0','#f72585'];
  for(var i=0;i<16;i++){var b=document.createElement('i');b.style.setProperty('--c',cols[i%5]);b.style.setProperty('--d',(i%4)*.4+'s');L.appendChild(b)}
  document.body.appendChild(L);

  /* الترحيب: شجرة + جملة */
  var hero=document.querySelector('#s-home .hero');
  if(hero){
    var cr=hero.querySelector('.cross');
    if(cr)cr.outerHTML='<svg class="xtree" viewBox="0 0 120 150" aria-hidden="true">'+
      '<polygon class="star" points="60,2 64,11 74,12 66,18 69,28 60,22 51,28 54,18 46,12 56,11" fill="#ffd166"/>'+
      '<polygon points="60,22 88,62 32,62" fill="#1f8a4c"/><polygon points="60,44 98,94 22,94" fill="#1a7a43"/><polygon points="60,70 108,128 12,128" fill="#166b3a"/>'+
      '<rect x="52" y="128" width="16" height="16" rx="2" fill="#7a4a24"/>'+
      '<circle class="orn" cx="50" cy="56" r="4" fill="#e63946"/><circle class="orn" cx="72" cy="84" r="4" fill="#ffd166" style="animation-delay:.5s"/>'+
      '<circle class="orn" cx="42" cy="104" r="4.5" fill="#4cc9f0" style="animation-delay:1s"/><circle class="orn" cx="80" cy="116" r="4.5" fill="#e63946" style="animation-delay:1.5s"/>'+
      '<circle class="orn" cx="60" cy="96" r="4" fill="#f72585" style="animation-delay:.8s"/></svg>';
    var h1=hero.querySelector('h1');
    if(h1){var m=document.createElement('p');m.className='xmerry';m.textContent='🎄 ميلاد مجيد وكل سنة وانتم طيبين ✨';h1.insertAdjacentElement('afterend',m)}
    heroSnow(hero);
  }
  if(!calm)allSnow();

  /* التلج اللي بيتراكم على الأرض */
  function heroSnow(box){
    var c=document.createElement('canvas');c.id='xHeroSnow';box.insertBefore(c,box.firstChild);
    var x=c.getContext('2d'),W=0,H=0,G=90,dpr=1,cell=4,pile=[],flakes=[],t0=performance.now();
    var KEY='x_pile',saved=null;
    try{saved=JSON.parse(sessionStorage.getItem(KEY)||'null')}catch(e){}
    function size(){
      dpr=Math.min(window.devicePixelRatio||1,2);W=box.clientWidth;H=box.clientHeight;
      c.width=W*dpr;c.height=H*dpr;x.setTransform(dpr,0,0,dpr,0,0);
      var n=Math.ceil(W/cell)+1,old=pile;pile=new Array(n).fill(0);
      for(var i=0;i<n;i++)pile[i]=old.length?old[Math.min(old.length-1,i)]:(saved&&saved[Math.min(saved.length-1,i)])||0;
    }
    function flake(top){return{x:Math.random()*W,y:top?-10:Math.random()*H,r:1+Math.random()*3,v:.5+Math.random()*1.3,s:Math.random()*6,w:.3+Math.random()*.8}}
    size();for(var i=0;i<(calm?0:110);i++)flakes.push(flake(false));
    window.addEventListener('resize',function(){size()});
    var MAX=26;
    function ground(){return H-G}
    function draw(now){
      requestAnimationFrame(draw);
      if(!box.offsetParent)return;              // الترحيب مش ظاهر
      var gy=ground(),avg=0;for(var k=0;k<pile.length;k++)avg+=pile[k];avg/=pile.length||1;
      var white=Math.min(1,avg/MAX);
      x.clearRect(0,0,W,H);
      /* الأرض: خضرا → بيضا */
      var g=x.createLinearGradient(0,gy,0,H);
      g.addColorStop(0,mix([46,160,67],[240,248,255],white));g.addColorStop(1,mix([22,107,58],[205,225,238],white));
      x.fillStyle=g;x.beginPath();x.moveTo(0,gy+8);
      for(var px=0;px<=W;px+=20)x.lineTo(px,gy+6*Math.sin(px/60));
      x.lineTo(W,H);x.lineTo(0,H);x.fill();
      /* عشب صغير بيختفي تحت التلج */
      if(white<.95){x.strokeStyle='rgba(30,120,55,'+(1-white)+')';x.lineWidth=2;
        for(var q=6;q<W;q+=14){var by=gy+6*Math.sin(q/60)+2;x.beginPath();x.moveTo(q,by);x.lineTo(q-3,by-8);x.moveTo(q,by);x.lineTo(q+3,by-7);x.stroke()}}
      /* طبقة التلج المتراكم */
      x.fillStyle='#fff';x.beginPath();x.moveTo(0,H);
      for(var j=0;j<pile.length;j++)x.lineTo(j*cell,gy+6*Math.sin(j*cell/60)+4-pile[j]);
      x.lineTo(W,H);x.closePath();x.shadowColor='#cfe6ff';x.shadowBlur=8;x.fill();x.shadowBlur=0;
      /* الندف */
      x.fillStyle='rgba(255,255,255,.92)';
      for(var f=0;f<flakes.length;f++){
        var s=flakes[f];s.y+=s.v;s.s+=.02;s.x+=Math.sin(s.s)*s.w;
        var ci=Math.max(0,Math.min(pile.length-1,Math.round(s.x/cell)));
        var land=gy+6*Math.sin(s.x/60)+4-pile[ci];
        if(s.y>=land){addSnow(ci,s.r);flakes[f]=flake(true);continue}
        x.beginPath();x.arc(s.x,s.y,s.r,0,6.283);x.fill();
      }
    }
    function addSnow(i,r){
      var a=r*.35;
      for(var d=-2;d<=2;d++){var k=i+d;if(k>=0&&k<pile.length&&pile[k]<MAX)pile[k]+=a*(1-Math.abs(d)*.3)}
      /* تنعيم عشان الكومة تبقى طبيعية */
      for(var k2=1;k2<pile.length-1;k2++)if(pile[k2]-pile[k2-1]>3)pile[k2]-=.5,pile[k2-1]+=.5;
    }
    function mix(a,b,t){return'rgb('+a.map(function(v,i){return Math.round(v+(b[i]-v)*t)}).join(',')+')'}
    setInterval(function(){try{sessionStorage.setItem(KEY,JSON.stringify(pile.map(function(v){return Math.round(v*10)/10})))}catch(e){}},4000);
    if(calm){for(var z=0;z<pile.length;z++)pile[z]=MAX*.8}
    requestAnimationFrame(draw);
  }

  /* ثلج خفيف فوق كل الأقسام */
  function allSnow(){
    var c=document.createElement('canvas');c.id='xSnowAll';document.body.appendChild(c);
    var x=c.getContext('2d'),W,H,fl=[];
    function size(){W=c.width=innerWidth;H=c.height=innerHeight}
    size();addEventListener('resize',size);
    for(var i=0;i<40;i++)fl.push({x:Math.random()*W,y:Math.random()*H,r:.8+Math.random()*2,v:.3+Math.random()*.8,s:Math.random()*6});
    (function tick(){
      requestAnimationFrame(tick);
      var home=document.getElementById('s-home');
      if(document.hidden||(home&&home.classList.contains('on'))){x.clearRect(0,0,W,H);return}
      x.clearRect(0,0,W,H);x.fillStyle='rgba(255,255,255,.55)';
      fl.forEach(function(s){s.y+=s.v;s.s+=.015;s.x+=Math.sin(s.s)*.4;if(s.y>H+5){s.y=-5;s.x=Math.random()*W}x.beginPath();x.arc(s.x,s.y,s.r,0,6.283);x.fill()});
    })();
  }
})();
