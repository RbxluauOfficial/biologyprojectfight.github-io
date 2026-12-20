"use strict";

const selectionSeconds = 30;
const actions = ["left", "right", "jump", "dash", "skill", "attack"];

function makePlayer(id, name, team) {
  return { id, name, team, tissue: teams[team][0], level: 1 };
}

function validPlayer(player) {
  if (!player || typeof player.id !== "string" || typeof player.name !== "string") return false;
  if (player.team !== "plant" && player.team !== "animal") return false;
  if (!teams[player.team].includes(player.tissue)) return false;
  return Number.isInteger(player.level) && player.level >= 1 &&
    player.level <= (tissues[player.tissue].levels?.length || 1);
}

function hasOpponents(players) {
  return players.some(player => player.team !== players[0].team);
}

// Selections are locked when the host's clock reaches the end of the draft.
function hostGame(net, name, showRoom, draw) {
  let roster = [makePlayer("host", name, "plant")];
  let phase;
  let deadline;
  let state;
  let lastTick;
  let lastSent;
  let remainder = 0;
  const held = new Map();
  const inputs = new Map();

  function sync() {
    const message = { type: "room", roster, phase, winner: state.winner };
    net.broadcast(message);
    showRoom(message);
  }

  function change(next) {
    phase = next;
    held.clear();
    inputs.clear();
    lastTick = performance.now();
    lastSent = 0;
    remainder = 0;
    if (phase === "select") deadline = lastTick + selectionSeconds * 1000;
    if (phase === "result") deadline = lastTick + 3200;
    if (phase === "playground" || phase === "fight") state = Arena.create(roster);
    sync();
  }

  function receive(id, message) {
    const player = roster.find(p => p.id === id);
    if (!player) {
      if (message.type !== "join" || typeof message.name !== "string") return;
      if (phase !== "playground" || roster.length >= 10) {
        net.send(id, {type: "busy"});
        return;
      }
      const plants = roster.filter(p => p.team === "plant").length;
      const team = plants * 2 > roster.length ? "animal" : "plant";
      roster.push(makePlayer(id, message.name.trim().slice(0, 16) || "მოთამაშე", team));
      change("playground");
      return;
    }
    if (message.type === "team" && phase === "playground") {
      if (!["plant", "animal"].includes(message.team) || player.team === message.team) return;
      if (roster.filter(p => p.team === message.team).length >= 5) return;
      Object.assign(player, makePlayer(id, player.name, message.team));
      change("playground");
    }
    if (message.type === "pick" && phase === "select" && performance.now() < deadline) {
      const choice = { ...player, tissue: message.tissue, level: message.level };
      if (validPlayer(choice)) Object.assign(player, choice);
    }
    if (message.type === "input" && (phase === "fight" || phase === "playground")) {
      const keys = {};
      const pending = inputs.get(id) || {};
      // Preserve very short taps between simulation steps.
      for (const key of actions) {
        keys[key] = message[key] === true;
        pending[key] = pending[key] || keys[key];
      }
      held.set(id, keys);
      inputs.set(id, pending);
    }
  }

  function remove(id) {
    if (!roster.some(p => p.id === id)) return;
    roster = roster.filter(p => p.id !== id);
    held.delete(id);
    inputs.delete(id);
    if (phase === "playground" || phase === "select" && !hasOpponents(roster)) {
      change("playground");
    } else {
      if (phase === "fight") Arena.remove(state, id);
      sync();
    }
  }

  function tick() {
    const now = performance.now();
    if (phase === "result") {
      if (now >= deadline) change("playground");
      return;
    }
    if (phase === "select" && now >= deadline) {
      change("fight");
      return;
    }
    if (phase !== "select") {
      remainder += Math.min((now - lastTick) / 1000, .25);
      lastTick = now;
      while (remainder >= 1 / 60) {
        Arena.step(state, inputs, 1 / 60, phase === "playground");
        for (const [id, keys] of held) inputs.set(id, { ...keys });
        remainder -= 1 / 60;
      }
      if (state.winner) {
        const finalFrame = Arena.snapshot(state);
        draw(finalFrame);
        net.broadcast({ type: "frame", frame: finalFrame });
        change("result");
        return;
      }
    }
    if (now - lastSent < 36) return;
    lastSent = now;
    const frame = phase === "select" ? { time: (deadline - now) / 1000 } : Arena.snapshot(state);
    draw(frame);
    net.broadcast({ type: "frame", frame });
  }

  change("playground");
  const interval = setInterval(tick, 1000 / 60);
  return {
    receive, remove,
    start() {
      if (phase === "playground" && hasOpponents(roster)) change("select");
    },
    stop() { clearInterval(interval); }
  };
}

function initOnline(sound) {
  const get = id => document.getElementById(id);
  const game = get("game");
  const room = get("room");
  const form = get("connect");
  const nickname = get("nickname");
  const invite = get("invite-code");
  const message = get("room-message");
  const pad = get("pad");
  const art = createPowerArt(get("power-art"), get("field"));
  const figures = new Map();
  const pressed = new Map();
  let net;
  let host;
  let myId;
  let phase;
  let me;
  let players;
  let lastEvent = 0;
  let copyTimeout;
  const winners = {
    animal: "ცხოველებმა გაიმარჯვეს!",
    plant: "მცენარეებმა გაიმარჯვეს!",
    draw: "ფრე!"
  };

  function send(packet) {
    if (host) host.receive("host", packet);
    else net?.send("host", packet);
  }

  function exit(error = "") {
    art.reset();
    host?.stop();
    net?.close();
    host = net = phase = me = null;
    pressed.clear();
    figures.clear();
    get("arena").replaceChildren();
    delete game.dataset.phase;
    form.hidden = false;
    get("selection").hidden = true;
    get("choose-time").hidden = true;
    get("room-title").innerHTML = icon("users-round") + "ონლაინ ბრძოლა";
    get("room").querySelector(".close").hidden = false;
    form.querySelectorAll("button").forEach(b => b.disabled = false);
    message.textContent = error;
    if (error && !room.open) room.showModal();
    if (!error) room.close();
  }

  function connect(isJoining) {
    const name = nickname.value.trim();
    const code = invite.value.toUpperCase().trim();
    if (!name) {
      nickname.focus();
      message.textContent = "ჩაწერე შენი სახელი.";
      return;
    }
    if (isJoining && !/^[A-Z]{6}$/.test(code)) {
      message.textContent = "შეიყვანე ოთახის 6 ლათინური ასო.";
      return;
    }
    message.textContent = "დაკავშირება…";
    form.querySelectorAll("button").forEach(b => b.disabled = true);
    sound("tick");
    net = new RoomNetwork({
      open(id, code) {
        myId = id;
        get("room-code").textContent = code;
        get("copy-link").hidden = location.protocol === "file:";
        if (id === "host") host = hostGame(net, name, showRoom, draw);
        else send({ type: "join", name });
      },
      leave(id) { host?.remove(id); },
      error: exit,
      data(id, packet) {
        if (host) {
          host.receive(id, packet);
        } else if (id === "host") {
          if (packet.type === "busy") exit("ოთახი სავსეა ან ბრძოლა უკვე დაიწყო.");
          if (packet.type === "room") showRoom(packet);
          if (packet.type === "frame") draw(packet.frame);
        }
      }
    });
    try {
      net.open(isJoining ? code : "");
    } catch {
      exit("ბრაუზერმა კავშირის დამყარება ვერ შეძლო.");
    }
  }

  function showRoom(packet) {
    if (!Array.isArray(packet.roster) || packet.roster.length > 10 ||
        !packet.roster.every(validPlayer)) return;
    const local = packet.roster.find(p => p.id === myId);
    if (!local) return;
    players = packet.roster;
    const changed = phase !== packet.phase;
    if (changed || phase !== "select") me = { ...local };
    phase = packet.phase;
    game.dataset.phase = phase;
    message.textContent = "";
    if (changed) {
      art.reset();
      get("choose-time").hidden = phase !== "select";
      pressed.clear();
      pad.querySelectorAll("button").forEach(b => b.classList.remove("held"));
      lastEvent = 0;
    }
    if (phase === "select") {
      if (changed) {
        form.hidden = true;
        get("selection").hidden = false;
        get("room-title").textContent = "აირჩიე ქსოვილი";
        room.querySelector(".close").hidden = true;
        get("choose-time").textContent = selectionSeconds;
        get("choose-time").style.setProperty("--left", 1);
        renderPick();
        room.showModal();
        sound("tick");
      }
      return;
    }
    room.close();
    if (phase === "result") {
      get("round-result").textContent = winners[packet.winner] || "";
      if (changed) sound("end");
      return;
    }
    if (phase === "playground") renderLobby();
    if (phase === "fight" && changed) sound("start");
    figures.clear();
    get("arena").replaceChildren();
    for (const player of players) {
      const el = document.createElement("div");
      el.className = "fighter " + player.team;
      el.classList.toggle("mine", player.id === myId);
      el.innerHTML = '<b></b><div class="health"><i></i></div>' + sprite(player.tissue);
      el.querySelector("b").textContent = player.name;
      figures.set(player.id, { el, bar: el.querySelector(".health i"), team: player.team });
      get("arena").append(el);
    }
  }

  function renderLobby() {
    for (const button of get("roster").querySelectorAll("button")) {
      const team = button.dataset.side;
      const group = players.filter(p => p.team === team);
      const list = button.nextElementSibling;
      button.setAttribute("aria-pressed", me.team === team);
      button.disabled = group.length >= 5 && me.team !== team;
      button.onclick = () => send({ type: "team", team });
      list.replaceChildren();
      for (const player of group) {
        const item = document.createElement("li");
        item.textContent = player.name;
        item.classList.toggle("mine", player.id === myId);
        list.append(item);
      }
    }
    get("ready").hidden = myId !== "host";
    get("ready").disabled = !hasOpponents(players);
    let text = myId === "host" ? `ქსოვილის არჩევა · ${selectionSeconds} წამი` : "დაელოდე ოთახის შემქმნელს";
    if (!hasOpponents(players)) text = "მოიწვიე მეტოქე ოთახის კოდით";
    get("waiting").textContent = text;
  }

  function renderPick() {
    const options = teams[me.team];
    const selected = tissues[me.tissue];
    get("picks").replaceChildren();
    for (const tissue of options) {
      const button = document.createElement("button");
      button.className = "thumbnail";
      button.innerHTML = sprite(tissue);
      button.setAttribute("aria-label", tissues[tissue].name);
      button.setAttribute("aria-pressed", me.tissue === tissue);
      button.onclick = () => choose(tissue, tissue === me.tissue ? me.level : 1);
      get("picks").append(button);
    }
    const levels = get("pick-level");
    levels.hidden = !selected.levels;
    levels.replaceChildren();
    selected.levels?.forEach((label, i) => {
      const button = document.createElement("button");
      button.textContent = "დონე " + (i + 1);
      button.title = label;
      button.setAttribute("aria-pressed", me.level === i + 1);
      button.onclick = () => choose(me.tissue, i + 1);
      levels.append(button);
    });
    get("pick-name").textContent = selected.name;
    get("pick-description").textContent = selected.description;
    get("pick-subtype").textContent = selected.levels?.[me.level - 1] || "";
    get("skill-title").textContent = "Q · " + powerNames[me.tissue];
    get("skill-delay").textContent = "აღდგენა " + Arena.cooldowns[me.tissue] + " წმ";
    get("skill-info").textContent = Arena.skills[me.tissue];
  }

  function choose(tissue, level) {
    me.tissue = tissue;
    me.level = level;
    send({ type: "pick", tissue, level });
    renderPick();
    sound("tick");
  }

  function draw(frame) {
    if (!frame) return;
    if (phase === "select") {
      const clock = get("choose-time");
      clock.textContent = Math.ceil(frame.time);
      clock.style.setProperty("--left", frame.time / selectionSeconds);
      return;
    }
    if (!Array.isArray(frame.players)) return;
    const hp = { plant: 0, animal: 0 };
    for (const p of frame.players) {
      const fighter = figures.get(p.id);
      if (!fighter) continue;
      const { el, bar, team } = fighter;
      hp[team] += p.hp;
      el.style.left = (5 + p.x * .09) + "%";
      el.style.bottom = p.y * .2 + "%";
      el.style.setProperty("--facing", p.facing === 1 ? 1 : -1);
      el.classList.toggle("defeated", !p.hp);
      el.classList.toggle("striking", p.attack > 0);
      for (const key of ["dashing", "hit", "heal"]) {
        el.classList.toggle(key, p[key] > 0);
      }
      el.classList.toggle("fused", team === "animal" && !!frame.blade);
      bar.style.transform = "scaleX(" + p.hp / p.maxHp + ")";
      if (p.id === myId) {
        for (const key of ["skill", "dash"]) {
          const tag = pad.querySelector('[data-action="' + key + '"] span');
          tag.textContent = p[key] > 0 ? Math.ceil(p[key]) : "";
        }
      }
    }
    get("seconds").textContent = Math.ceil(frame.time);
    get("plant-total").textContent = "მცენარეები · " + hp.plant;
    get("animal-total").textContent = "ცხოველები · " + hp.animal;
    if (phase === "fight") art.update(frame, players, me.team, lastEvent);
    for (const event of frame.events || []) {
      if (event.n <= lastEvent) continue;
      lastEvent = event.n;
      if (event.type === "hit" || event.type === "heal" || event.type === "revive") {
        const target = figures.get(event.to);
        if (!target) continue;
        const number = document.createElement("span");
        number.className = "effect";
        number.textContent = (event.type === "hit" ? "−" : "+") + event.amount;
        number.onanimationend = () => number.remove();
        target.el.append(number);
        sound(event.type === "revive" ? "start" : event.type);
      } else if (event.type === "skill") sound("power");
      else if (event.from === myId) sound("tick");
    }
  }

  const keys = {
    KeyA: "left", ArrowLeft: "left", Comma: "left", KeyD: "right", ArrowRight: "right", Period: "right",
    Space: "jump", KeyW: "jump", ArrowUp: "jump", ShiftLeft: "dash",
    ShiftRight: "dash", KeyQ: "skill", KeyJ: "attack"
  };

  function control(id, action) {
    if (phase !== "playground" && phase !== "fight") return;
    if (action) pressed.set(id, action);
    else pressed.delete(id);
    const packet = { type: "input" };
    for (const key of pressed.values()) packet[key] = true;
    for (const button of pad.children) {
      button.classList.toggle("held", !!packet[button.dataset.action]);
    }
    send(packet);
  }

  window.addEventListener("keydown", event => {
    if (!keys[event.code] || (phase !== "playground" && phase !== "fight")) return;
    event.preventDefault();
    if (!event.repeat) control(event.code, keys[event.code]);
  });
  window.addEventListener("keyup", event => {
    if (pressed.has(event.code)) control(event.code);
  });
  game.addEventListener("pointerdown", event => {
    if (!phase || event.button !== 0) return;
    const button = event.target.closest("button");
    const action = button?.dataset.action || (!button && event.target.closest("#field") && "attack");
    if (!action) return;
    event.target.setPointerCapture(event.pointerId);
    control(event.pointerId, action);
  });
  for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) {
    game.addEventListener(type, event => {
      if (pressed.has(event.pointerId)) control(event.pointerId);
    });
  }
  window.addEventListener("blur", () => {
    pressed.clear();
    control(null);
  });
  window.addEventListener("pagehide", () => exit());

  function openDialog() {
    sound("tick");
    room.showModal();
    nickname.focus();
  }
  get("online").onclick = openDialog;
  get("leave").onclick = room.querySelector(".close").onclick = () => exit();
  room.oncancel = event => {
    event.preventDefault();
    if (phase !== "select") exit();
  };
  form.onsubmit = event => {
    event.preventDefault();
    connect(event.submitter === get("join-room"));
  };
  form.onkeydown = event => {
    if (event.key === "Enter" && event.target.tagName === "INPUT") {
      event.preventDefault();
      get(invite.value.trim() ? "join-room" : "create-room").click();
    }
  };
  get("ready").onclick = () => host?.start();
  async function copy(text) {
    const label = get("waiting");
    try {
      await navigator.clipboard.writeText(text);
      label.textContent = "დაკოპირდა";
    } catch {
      label.textContent = text;
    }
    clearTimeout(copyTimeout);
    copyTimeout = setTimeout(() => {
      if (phase === "playground") renderLobby();
    }, 3000);
  }
  get("copy-code").onclick = () => copy(net.code);
  get("copy-link").onclick = () => copy(location.href.split("#")[0] + "#room=" + net.code);
  const invitation = /^#room=([A-Z]{6})$/.exec(location.hash);
  if (invitation) {
    invite.value = invitation[1];
    room.showModal();
    nickname.focus();
  }
}
