(() => {
  "use strict";

  const lineup = document.querySelector("#lineup");
  const effects = document.querySelector("#effects");
  const categories = document.querySelector("#categories");
  const score = document.querySelector("#score");
  const result = document.querySelector("#result");
  const timer = document.querySelector("#timer");
  const controls = document.querySelector("#controls");
  const fight = document.querySelector("#fight");
  const edit = document.querySelector("#edit");
  const reset = document.querySelector("#reset");
  const instructions = document.querySelector("#instructions");
  const notice = document.querySelector("#notice");
  const audio = document.querySelector("#audio");
  const tooltip = document.createElement("div");
  tooltip.className = "tooltip";
  tooltip.hidden = true;
  document.body.append(tooltip);

  const orders = { plant: [], animal: [] };
  const fighters = new Map();
  const slots = {};
  let match;
  let paused = false;
  let resumeAfterHelp = false;
  let lastTime;
  let accumulator;
  let frame;
  let noticeTimeout;
  let soundEnabled = true;
  let context;

  const tones = {
    tick: [530, 400, .045],
    add: [390, 740, .13],
    remove: [320, 160, .1],
    hit: [160, 51, .09],
    heal: [500, 670, .1],
    power: [920, 80, .52],
    start: [280, 510, .25],
    end: [400, 810, .48]
  };

  function sound(kind) {
    if (!soundEnabled || !window.AudioContext) return;
    context ||= new AudioContext();
    if (context.state === "suspended") context.resume();
    const [start, end, duration] = tones[kind];
    const osc = context.createOscillator();
    const gain = context.createGain();
    const now = context.currentTime;
    osc.type = kind === "hit" ? "triangle" : "sine";
    osc.frequency.setValueAtTime(start, now);
    osc.frequency.exponentialRampToValueAtTime(end, now + duration);
    gain.gain.setValueAtTime(.04, now);
    gain.gain.exponentialRampToValueAtTime(.0001, now + duration);
    osc.connect(gain).connect(context.destination);
    osc.start(now);
    osc.stop(now + duration);
  }

  audio.onclick = () => {
    soundEnabled = !soundEnabled;
    audio.innerHTML = icon(soundEnabled ? "volume-2" : "volume-x");
    audio.title = soundEnabled ? "ხმის გამორთვა" : "ხმის ჩართვა";
    audio.setAttribute("aria-label", audio.title);
    sound("tick");
  };

  function message(text) {
    clearTimeout(noticeTimeout);
    notice.textContent = text;
    notice.classList.add("show");
    noticeTimeout = setTimeout(() => notice.classList.remove("show"), 2200);
  }

  function hint(button, text) {
    function show() {
      const bounds = button.getBoundingClientRect();
      tooltip.textContent = text;
      tooltip.hidden = false;
      const x = bounds.left + (bounds.width - tooltip.offsetWidth) / 2;
      tooltip.style.left = Math.max(6, Math.min(x, innerWidth - tooltip.offsetWidth - 6)) + "px";
      tooltip.style.top = bounds.top - tooltip.offsetHeight - 12 + "px";
    }
    button.onpointerenter = event => {
      if (event.pointerType === "mouse") show();
    };
    button.onfocus = () => {
      if (button.matches(":focus-visible")) show();
    };
    button.onpointerleave = button.onblur = () => { tooltip.hidden = true; };
  }

  const isFull = team => orders[team].length >= 5;

  function nameOf({ id, level }) {
    return tissues[id].name + (tissues[id].levels ? " · დონე " + level : "");
  }

  function updateLevel(id) {
    const button = slots[id];
    const level = selectedLevels[id] || 1;
    const name = nameOf({ id, level });
    button.setAttribute("aria-label", name + " — დამატება");
    button.innerHTML = sprite(id) + `<span class="add-mark">${icon("plus")}</span>`;
    if (level > 1) button.innerHTML += `<span class="rank">${level}</span>`;
    hint(button, name);
  }

  for (const [team, ids] of Object.entries(teams)) {
    const bar = document.querySelector(`#${team}-spawns`);
    for (const id of ids) {
      const button = document.createElement("button");
      button.className = "slot";
      button.onclick = () => spawn(team, id);
      slots[id] = button;
      updateLevel(id);
      bar.append(button);
    }
  }

  function spawn(team, id) {
    if (isFull(team)) {
      message("გუნდი სავსეა (5/5). მოსაშორებლად დააჭირე ქსოვილს ველზე.");
      return;
    }
    const spec = { id, level: selectedLevels[id] || 1 };
    orders[team].push(spec);
    sound("add");
    renderSetup(spec);
  }

  function position(x) {
    // Leave space for the flags at the edges.
    return (6 + x * .088) + "%";
  }

  function renderSetup(added) {
    lineup.replaceChildren();
    notice.classList.remove("show");
    reset.hidden = orders.plant.length + orders.animal.length === 0;
    const formation = Battle.create(orders.plant, orders.animal);
    for (const unit of formation.units) {
      const { team, index, level } = unit;
      const button = document.createElement("button");
      button.className = "fighter editable";
      button.style.left = position(unit.x);
      button.innerHTML = sprite(unit.id) + `<span class="remove">${icon("x")}</span>`;
      if (level > 1) button.innerHTML += `<span class="rank">${level}</span>`;
      button.setAttribute("aria-label", nameOf(unit) + " — მოშორება");
      hint(button, nameOf(unit) + " · მოშორება");
      if (added === orders[team][index]) button.classList.add("appearing");
      button.onclick = () => {
        tooltip.hidden = true;
        orders[team].splice(index, 1);
        sound("remove");
        renderSetup();
      };
      lineup.append(button);
    }
  }

  reset.onclick = () => {
    orders.plant.length = orders.animal.length = 0;
    tooltip.hidden = true;
    renderSetup();
    sound("remove");
  };

  function renderFighters() {
    lineup.replaceChildren();
    for (const unit of match.units) {
      const element = document.createElement("div");
      element.className = "fighter " + unit.team;
      element.innerHTML = `<div class="health"><i></i></div>${sprite(unit.id)}`;
      element.setAttribute("role", "img");
      element.setAttribute("aria-label", nameOf(unit));
      fighters.set(unit, {
        element,
        art: element.querySelector(".sprite"),
        health: element.querySelector(".health i")
      });
      lineup.append(element);
    }
  }

  function renderHealth() {
    const totals = { plant: 0, animal: 0 };
    const maximums = { plant: 0, animal: 0 };
    for (const unit of match.units) {
      const { element, health } = fighters.get(unit);
      totals[unit.team] += unit.hp;
      maximums[unit.team] += unit.maxHp;
      health.style.transform = `scaleX(${unit.hp / unit.maxHp})`;
      if (!unit.hp) element.classList.add("defeated");
    }
    score.querySelectorAll(".team-score").forEach((panel, index) => {
      const side = index === 0 ? "plant" : "animal";
      panel.querySelector("i").style.transform = `scaleX(${totals[side] / maximums[side]})`;
      panel.querySelector(".hp").textContent = totals[side] + " / " + maximums[side];
    });
    return totals;
  }

  function floatText(target, label, special) {
    const number = document.createElement("span");
    number.textContent = label;
    number.className = special ? "effect special" : "effect";
    number.style.left = position(target.x);
    effects.append(number);
    number.onanimationend = () => number.remove();
    return number;
  }

  function showDamage(target, amount) {
    const fighter = fighters.get(target);
    // Several ranks may hit the same defender within a fraction of a second.
    if (fighter.damageLabel?.isConnected) {
      fighter.damageLabel.remove();
      fighter.damage += amount;
    } else {
      fighter.damage = amount;
    }
    fighter.damageLabel = floatText(target, "−" + fighter.damage, false);
  }

  function pulse(source, target, healing) {
    if (source === target || reducedMotion.matches) return;
    const point = document.createElement("i");
    point.className = healing ? "pulse healing" : "pulse";
    effects.append(point);
    const apex = (source.x + target.x) / 2;
    point.animate([
      { left: position(source.x), opacity: 0 },
      { left: position(apex), transform: "translateY(calc(var(--unit) * -.65))", opacity: 1 },
      { left: position(target.x), opacity: 0 }
    ], 210).onfinish = () => point.remove();
  }

  function animateEvent({ type, source, target, amount }) {
    const attacker = fighters.get(source);
    if (type === "hit") {
      const direction = source.team === "plant" ? 1 : -1;
      if (!reducedMotion.matches) {
        attacker.art.animate([
          { transform: "none" },
          { transform: `translate(${20 * direction}%, -7%) rotate(${direction * 9}deg)` },
          { transform: "none" }
        ], 260);
        fighters.get(target).art.animate([
          { filter: "none" }, { filter: "invert(1)" }, { filter: "none" }
        ], 165);
      }
      if (Math.abs(source.x - target.x) > 75) pulse(source, target, false);
      showDamage(target, amount);
      sound("hit");
    } else if (type === "heal") {
      pulse(source, target, true);
      floatText(target, "+" + amount, true);
      sound("heal");
    } else if (type === "stun") {
      floatText(source, "0,5 წმ", true);
    } else if (type === "buff") {
      floatText(source, "+" + amount, true);
    }
  }

  function finish() {
    const totals = renderHealth();
    score.hidden = true;
    result.querySelector("h2").textContent = {
      plant: "მცენარეებმა გაიმარჯვეს!",
      animal: "ცხოველებმა გაიმარჯვეს!",
      draw: "ფრე!"
    }[match.winner];
    result.querySelector("p").textContent = `მცენარეები ${totals.plant}  —  ${totals.animal} ცხოველები`;
    result.hidden = false;
    fight.innerHTML = icon("rotate-ccw") + "ხელახლა";
    sound("end");
  }

  function moveFighters() {
    for (const [unit, { element }] of fighters) {
      if (unit.hp) element.style.left = position(unit.x);
    }
  }

  function tick(now) {
    accumulator += Math.min(.1, (now - lastTime) / 1000);
    lastTime = now;
    const dt = 1 / 60;
    while (accumulator >= dt && !match.winner) {
      accumulator -= dt;
      Battle.step(match, dt);
      if (match.events.length) {
        for (const event of match.events) animateEvent(event);
        renderHealth();
      }
    }
    moveFighters();
    const seconds = Math.ceil(Battle.duration - match.time);
    if (timer.textContent !== String(seconds)) timer.textContent = seconds;
    if (match.winner) finish();
    else frame = requestAnimationFrame(tick);
  }

  function togglePause() {
    paused = !paused;
    if (paused) {
      cancelAnimationFrame(frame);
      fight.innerHTML = icon("play") + "გაგრძელება";
    } else {
      fight.innerHTML = icon("pause") + "პაუზა";
      lastTime = performance.now();
      frame = requestAnimationFrame(tick);
    }
  }

  function start() {
    if (!orders.plant.length || !orders.animal.length) {
      message("ორივე მხარეს დაამატე თითო ქსოვილი მაინც.");
      return;
    }
    sound("start");
    notice.classList.remove("show");
    tooltip.hidden = reset.hidden = categories.hidden = result.hidden = true;
    controls.classList.add("playing");
    score.hidden = edit.hidden = false;
    fighters.clear();
    effects.replaceChildren();
    match = Battle.create(orders.plant, orders.animal);
    renderFighters();
    moveFighters();
    renderHealth();
    paused = true;
    accumulator = 0;
    togglePause();
  }

  fight.onclick = () => {
    if (!match || match.winner) start();
    else togglePause();
  };
  edit.onclick = () => {
    cancelAnimationFrame(frame);
    match = null;
    fighters.clear();
    effects.replaceChildren();
    score.hidden = edit.hidden = result.hidden = true;
    categories.hidden = false;
    fight.innerHTML = icon("swords") + "ბრძოლა";
    controls.classList.remove("playing");
    renderSetup();
    sound("tick");
  };

  document.querySelector("#help").onclick = () => {
    resumeAfterHelp = match && !match.winner && !paused;
    if (resumeAfterHelp) togglePause();
    instructions.showModal();
    sound("tick");
  };
  instructions.onclose = () => {
    if (resumeAfterHelp) togglePause();
  };
  for (const dialog of [document.querySelector("#catalog"), instructions]) {
    dialog.querySelector(".close").onclick = () => dialog.close();
    dialog.onclick = event => {
      if (event.target !== dialog) return;
      const box = dialog.getBoundingClientRect();
      if (event.clientX < box.left || event.clientX > box.right ||
          event.clientY < box.top || event.clientY > box.bottom) dialog.close();
    };
  }
  initCatalog({ spawn, updateLevel, isFull, sound });
  initOnline(sound);
})();
