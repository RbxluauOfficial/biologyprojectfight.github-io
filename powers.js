"use strict";

const powerNames = {
  meristem: "განახლება",
  epidermis: "ფარი",
  ground: "აჩქარება",
  vascular: "მინერალური ჯავშანი",
  support: "აღორძინება",
  epithelium: "ცოცხალი კედელი",
  connective: "სისხლის ტალღა",
  muscle: "ერთიანი დანა",
  nervous: "ნერვული იმპულსი"
};

function createPowerArt(canvas, field) {
  const ctx = canvas.getContext("2d");
  const ink = "#101010";
  const tau = 2 * Math.PI;
  const bursts = [];
  let frame;
  let team;
  let people;
  let raf;
  let time;
  let width, height, floor, unit;

  function size() {
    width = canvas.clientWidth;
    height = canvas.clientHeight;
    floor = field.getBoundingClientRect().bottom;
    unit = field.querySelector("#arena .fighter")?.offsetWidth || width * .058;
    const scale = Math.min(devicePixelRatio, 2);
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
  }

  const screenX = x => width * (.05 + x * .0009);
  const screenY = y => floor - unit / 2 - y * floor * .002;
  const noise = i => Math.abs(Math.sin(i * 743.89 + 1.7) * 137.11) % 1;

  function shape(points, fill, stroke, weight = 2) {
    ctx.beginPath();
    ctx.moveTo(points[0], points[1]);
    for (let i = 2; i < points.length; i += 2) ctx.lineTo(points[i], points[i+1]);
    if (fill) {
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();
    }
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = weight;
      ctx.stroke();
    }
  }

  function ring(x, y, radius, color, weight, start = 0, end = tau) {
    ctx.beginPath();
    ctx.arc(x, y, radius, start, end);
    ctx.strokeStyle = color;
    ctx.lineWidth = weight;
    ctx.stroke();
  }

  function at(x, y, scale, draw) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);
    draw();
    ctx.restore();
  }

  // Tapered speed lines converge on the casting cell.
  function speedLines(x, y, progress) {
    ctx.save();
    ctx.globalAlpha = .68 * (1 - progress);
    for (let i = 0; i < 95; i++) {
      const edgeX = i % 2 ? width * noise(i) : (i % 4 ? width : 0);
      const edgeY = i % 2 ? (i % 4 === 1 ? 0 : height) : height * noise(i);
      const depth = (.16 + .58 * noise(i + 100)) * (1 - progress);
      const weight = 1 + 5 * noise(i + 80);
      shape([edgeX - weight, edgeY - weight, edgeX + weight, edgeY + weight,
        edgeX + (x - edgeX) * depth, edgeY + (y - edgeY) * depth], ink);
    }
    ctx.restore();
  }

  function title(label, progress) {
    const font = Math.max(16, Math.min(30, width * .036));
    const drift = reducedMotion.matches ? 0 : Math.pow(1 - progress, 8) * width * .28;
    at(width / 2 - drift, floor * .48, font / 24, () => {
      ctx.rotate(-.065);
      ctx.globalAlpha = Math.min(1, (1 - progress) * 5);
      ctx.font = "860 24px Noto, sans-serif";
      const r = ctx.measureText(label).width / 2 + 27;
      shape([-r-68,-18, r+44,-26, r+18,-16, r+78,-19, r+6,6, r+35,9,
        r-6,24, -r-54,26, -r-6,15, -r-75,10, -r,1], ink);
      for (let i = 0; i < 7; i++) {
        const y = i * 8 - 25;
        shape([-r-95*noise(i),y, r + noise(i+45)*90,y-3,-r,y+2], ink);
      }
      ctx.fillStyle = "white";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(label, 0, -1);
    });
  }

  function heal(progress) {
    ctx.globalAlpha = 1 - progress;
    for (let i = 0; i < 13; i++) {
      const x = (noise(i) - .5) * 175;
      const y = 35 - progress * (95 + 110 * noise(i + 40));
      at(x, y, .45 + noise(i + 13), () => {
        shape([-3,-10,3,-10,3,-3,10,-3,10,3,3,3,3,10,-3,10,-3,3,-10,3,-10,-3,-3,-3],
          i % 2 ? "white" : ink, ink, 1.6);
      });
    }
    ctx.scale(1,.24);
    ring(0, 90, 34 + progress * 65, ink, 4);
  }

  function shield() {
    ring(0,0,69,"white",8);
    ring(0,0,69,ink,3);
    ctx.rotate(time * 1.65);
    for (let i = 0; i < 6; i++) {
      ctx.rotate(tau / 6);
      shape([71,-38,82,0,71,38,76,0], ink);
      shape([54,0,63,-6,63,6],"white",ink);
    }
  }

  function clock() {
    ring(0,0,63,"white",8);
    ring(0,0,63,ink,2);
    ctx.rotate(-time * 2);
    for (let i = 0; i < 24; i++) {
      ctx.rotate(tau / 24);
      shape([0,52,0,i % 6 ? 57 : 63], null, ink, i % 6 ? 2 : 4);
    }
    ring(0,0,72,ink,4,0,2.2);
    shape([73,-14,62,5,81,5], ink);
    ring(0,0,72,ink,4,3.1,5.3);
    shape([-73,14,-62,-5,-81,-5], ink);
  }

  function crystals() {
    for (let i = 0; i < 8; i++) {
      ctx.rotate(tau / 8);
      const d = 61 + 4 * Math.sin(time * 4 + i);
      shape([0,d-13,14,d,0,d+24,-14,d],"white",ink,2.5);
      shape([0,d-13,0,d+24,-14,d], "#999");
      shape([-14,d,0,d+4,14,d,0,d+24],ink);
      shape([0,d+4,11,d+1,0,d+19],"#ddd");
    }
  }

  function wings(progress) {
    ctx.globalAlpha = Math.min(1, (1 - progress) * 3);
    for (const side of [1,-1]) {
      at(0,0,1,() => {
        ctx.scale(side,1);
        ctx.rotate(.65 * (1-progress) ** 4);
        for (let i=0;i<7;i++) {
          const tip = 165 - i * 15;
          const y = -130 + i * 25;
          shape([34,5,65,y*.55,tip,y,tip-19,y+26,50,16+i*2],"white",ink,2.4);
          shape([45,8,tip-12,y+12,67,6], "#aaa");
        }
      });
    }
    ctx.scale(1,.26);
    ring(0,-300,42,ink,7);
    ring(0,-300,36,"white",5);
  }

  function wall() {
    const h = Math.min(floor * .57, unit * 5.3);
    const w = unit * .58;
    const rise = reducedMotion.matches ? 1 : Math.min(1, (1.55 - frame.wall.time) * 6);
    at(screenX(frame.wall.x),floor,1,() => {
      ctx.scale(1, Math.max(.01, rise));
      const step = h/9;
      for (let i=0;i<9;i++) {
        const y = -i*step;
        for (let j=0;j<7;j++) {
          const v = y-j*step/7;
          shape([-w*.2,v,-w*(.66 + .22 * noise(i*7+j)),v-2],null,ink,2);
        }
        ctx.fillStyle = "white";
        ctx.fillRect(-w*.3,y-step,w,step);
        ctx.lineWidth = 2;
        ctx.strokeStyle = ink;
        ctx.strokeRect(-w*.3,y-step,w,step);
        ring(w*.28,y-step/2,step*.15,ink,step*.15);
        const streak = ((i*.31+time*3)%1);
        shape([w*.7,y,w*(1+streak*3),y-5,w*.7,y-6],ink);
      }
      for (let i=0;i<16;i++) {
        const t = (noise(i)+time*1.7)%1;
        const x = w*3*t, y = -w*2*Math.sin(Math.PI*t)*noise(i+20);
        shape([x,y,x+6,y-9,x+11,y+2],i%2 ? ink : "#aaa");
      }
    });
  }

  function blood(cell) {
    at(screenX(cell.x),screenY(cell.y),unit/100,() => {
      ctx.rotate(cell.angle);
      shape([-112,0,-6,-8,4,0,-6,8],ink);
      shape([-65,-11,-10,-15,-13,-11],ink);
      ctx.scale(1,.7);
      ring(0,0,10,"white",14);
      ring(0,0,15,ink,4);
      ring(0,0,5,ink,7);
    });
  }

  function blade() {
    const b = frame.blade;
    const count = frame.players.filter(p=>p.hp && people.get(p.id)?.team==="animal").length;
    const length = (.048 + .016 * (count - 1)) * width * .9;
    at(screenX(b.x),screenY(b.y),1,() => {
      ctx.scale(b.direction * length/100, unit/100);
      for (let i = 0; i < 16; i++) {
        const y = noise(i) * 108 - 54;
        const size = 80 + 215 * ((noise(i+30) + time * 4) % 1);
        shape([-76,y-2,-size,y,-76,y+2],i%3 ? ink : "#aaa");
      }
      shape([-95,-37,36,-28,110,0,36,28,-95,37,-77,0],"rgba(255,255,255,.3)",ink,4);
      shape([-92,35,108,0,39,30],ink);
      shape([-90,-35,30,-26,101,-3,26,-17],"#888");
      shape([-99,-52,-85,-38,-85,38,-99,52,-110,0],"white",ink,4);
      shape([38,-26,117,0,47,21,83,0],ink);
    });
  }

  function lightning(x, y, progress) {
    const dark = team === "plant";
    ctx.save();
    ctx.globalAlpha = 1 - progress;
    const seed = reducedMotion.matches ? 0 : Math.floor(progress * 9);
    for (let i=0;i<10;i++) {
      const endX = i%2 ? -20 : width+20;
      const endY = (i/10) * height;
      const points = [x,y];
      for (let j=1;j<=24;j++) {
        const t = j/24;
        const offset = noise(i*33+j+seed*71)-.5;
        const px = x+(endX-x)*t+offset*34;
        const py = y+(endY-y)*t+offset*110;
        points.push(px,py);
        if (j%5===0) points.push(px+45,py+offset*54,px+65,py+offset*140,px+45,py+offset*54,px,py);
      }
      shape(points,null,dark ? "#777" : ink,5);
      shape(points,null,"white",1.8);
    }
    ctx.restore();
  }

  function burst(event, t) {
    const x = screenX(event.x), y = screenY(event.y);
    if (event.type === "skill") {
      if (!reducedMotion.matches && t < .46) speedLines(x,y,t/.46);
      if (event.tissue === "nervous" && t < .85) lightning(x,y,t/.85);
    }
    at(x,y,unit/100,() => {
      if (event.type === "heal" || event.type === "revive") heal(t);
      if (event.type === "revive") wings(t);
      if (event.type === "skill") {
        if (event.tissue === "support") wings(t);
        ctx.globalAlpha = (1-t) ** 2;
        ring(0,0,50+180*t,ink,6);
        for (let i=0;i<16;i++) {
          ctx.rotate(tau/16);
          const r = 70 + t * 120;
          shape([r,-4,r+noise(i)*110,0,r,4],ink);
        }
      }
      if (event.type === "hit") {
        ctx.globalAlpha = 1-t;
        ctx.rotate(-.68);
        shape([-105*t,0,0,-9,116*t,0,0,9],"white",ink,2);
        for (let i=0;i<9;i++) {
          ctx.rotate(tau/9);
          shape([25,-3,38+noise(i)*92*t,0,25,3],ink);
        }
      }
    });
  }

  function paint(now) {
    raf = null;
    ctx.clearRect(0,0,width,height);
    time = reducedMotion.matches ? 0 : now/1000;
    let active = false;
    for (const p of frame.players) {
      if (!p.hp) continue;
      const guarded = frame.rescue && people.get(p.id)?.team === "plant";
      if (!p.shield && !p.minerals && !p.haste && !guarded) continue;
      active = true;
      at(screenX(p.x),screenY(p.y),unit/100,() => {
        if (p.shield) shield();
        if (p.minerals) crystals();
        if (p.haste) clock();
        if (guarded) {
          ctx.scale(1,.24);
          ring(0,-244,32,ink,6);
        }
      });
    }
    if (frame.wall) wall();
    if (frame.blade) blade();
    frame.blood.forEach(blood);
    if (team === "plant" && frame.darkness > 0) {
      ctx.fillStyle = "rgba(0,0,0,.967)";
      ctx.fillRect(0,0,width,height);
    }
    let latest;
    for (let i=bursts.length-1;i>=0;i--) {
      const event = bursts[i];
      const t = (now-event.start)/event.duration;
      if (t >= 1) {
        bursts.splice(i,1);
        continue;
      }
      if (event.type === "skill" && !latest) latest = {event,t};
      if (!reducedMotion.matches) burst(event,Math.max(0,t));
    }
    if (latest) title(powerNames[latest.event.tissue],Math.max(0,latest.t));
    if (bursts.length || active || frame.wall || frame.blade || frame.blood.length) raf = requestAnimationFrame(paint);
  }

  function update(snapshot, roster, side, lastEvent) {
    if (!frame) size();
    frame = snapshot;
    people = new Map(roster.map(p => [p.id,p]));
    team = side;
    for (const e of frame.events) {
      if (e.n <= lastEvent || e.type === "dash") continue;
      const tissue = people.get(e.from)?.tissue;
      if (!tissue) continue;
      const duration = e.type === "hit" ? 250 : 980;
      bursts.push({ ...e, tissue, duration, start: performance.now() });
    }
    if (!raf) raf = requestAnimationFrame(paint);
  }

  function reset() {
    cancelAnimationFrame(raf);
    raf = null;
    bursts.length = 0;
    frame = null;
    ctx.clearRect(0,0,width,height);
  }

  new ResizeObserver(size).observe(field);
  return { update, reset };
}
