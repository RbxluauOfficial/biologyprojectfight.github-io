(() => {
  "use strict";

  const duration = 90;
  const skillCooldown = 6;
  const dashCooldown = 1.6;
  const skills = {
    meristem: "გაყოფით 28 სიცოცხლეს იბრუნებ.",
    epidermis: "კუტიკულა 2 წამით ზიანს 70%-ით ამცირებს.",
    ground: "დაგროვილი ენერგიით ახლომდებარე მეტოქეებს აზიანებ და უკან სწევ.",
    vascular: "შენ და ახლომდებარე თანაგუნდელები 18 სიცოცხლეს იბრუნებთ.",
    support: "შენ და ახლომდებარე თანაგუნდელები 1,5 წამით 70%-ით ნაკლებ ზიანს იღებთ.",
    epithelium: "ბარიერით ახლომდებარე მეტოქეებს უკან სწევ და 1,5 წამით თავს იცავ.",
    connective: "ბოჭკოებით უახლოეს მეტოქეს შენკენ იზიდავ და აზიანებ.",
    muscle: "ძლიერი შეკუმშვით ორმაგ დარტყმას აყენებ და მეტოქეს უკან სწევ.",
    nervous: "იმპულსით უახლოეს მეტოქეს 1 წამით აჩერებ."
  };

  function create(roster) {
    const counts = { plant: 0, animal: 0 };
    const players = roster.map(({ id, team, tissue, level }) => {
      const stats = window.Battle.stats(tissue, level);
      const start = 110 + counts[team]++ * 66;
      return {
        id, team, tissue, hp: stats.hp, maxHp: stats.hp, damage: stats.attack, armor: stats.armor,
        x: team === "plant" ? start : 1000 - start,
        y: 0, vy: 0, push: 0, facing: team === "plant" ? 1 : -1,
        attack: 0, recovery: 0, connected: false, skill: 0, cast: 0,
        dash: 0, dashing: 0, stun: 0, shield: 0, hit: 0, heal: 0,
        wasJumping: false, wasDashing: false, wasCasting: false
      };
    });
    return { players, time: duration, winner: null, events: [], sequence: 0 };
  }

  function emit(state, type, from, to = from, amount = 0) {
    state.events.push({ n: ++state.sequence, type, from: from.id, to: to.id, amount });
    // Keep recent actions across network updates, even if a frame is skipped.
    if (state.events.length > 24) state.events.shift();
  }

  function resolve(state) {
    let plant = 0;
    let animal = 0;
    for (const player of state.players) {
      if (player.team === "plant") plant += player.hp;
      else animal += player.hp;
    }
    if (plant && animal && state.time > 0) return;
    if (plant === animal) state.winner = "draw";
    else state.winner = plant > animal ? "plant" : "animal";
  }

  function remove(state, id) {
    if (state.winner) return;
    state.players = state.players.filter(player => player.id !== id);
    resolve(state);
  }

  const timers = ["attack", "recovery", "skill", "cast", "dash", "dashing", "stun", "shield", "hit", "heal"];

  function countdown(value, dt) {
    return value <= dt + 1e-8 ? 0 : value - dt;
  }

  function bound(x) {
    return Math.max(32, Math.min(968, x));
  }

  function move(state, player, input, dt) {
    for (const key of timers) player[key] = countdown(player[key], dt);
    const direction = Number(!!input.right) - Number(!!input.left);
    if (!player.stun) {
      if (direction && !player.dashing) player.facing = direction;
      if (input.jump && !player.wasJumping && !player.y) player.vy = 735;
      if (input.dash && !player.wasDashing && !player.dash) {
        player.dashing = .15;
        player.dash = dashCooldown;
        emit(state, "dash", player);
      }
    }
    player.wasJumping = !!input.jump;
    player.wasDashing = !!input.dash;

    let speed = player.stun ? 0 : direction * 240;
    if (player.dashing) speed = player.facing * 880;
    player.x = bound(player.x + (speed + player.push) * dt);
    player.push *= Math.exp(-8 * dt);
    player.y = Math.max(0, player.y + player.vy * dt - 900 * dt * dt);
    player.vy = player.y > 0 ? player.vy - 1800 * dt : 0;
  }

  // Dashing or jumping past a defender lets a player switch sides.
  function separate(players) {
    for (let i = 0; i < players.length; i++) {
      const a = players[i];
      for (let j = i + 1; j < players.length; j++) {
        const b = players[j];
        if (a.dashing || b.dashing || Math.abs(a.y - b.y) > 50) continue;
        const overlap = 55 - Math.abs(b.x - a.x);
        if (overlap <= 0) continue;
        const shift = b.x >= a.x ? overlap / 2 : -overlap / 2;
        a.x = bound(a.x - shift);
        b.x = bound(b.x + shift);
      }
    }
  }

  function distance(a, b) {
    return Math.hypot(b.x - a.x, b.y - a.y);
  }

  function nearest(players, source, radius, height = radius) {
    let target;
    for (const other of players) {
      if (other.team === source.team || Math.abs(other.y - source.y) > height) continue;
      const gap = distance(source, other);
      if (gap <= radius) {
        radius = gap;
        target = other;
      }
    }
    return target;
  }

  function heal(state, from, to, amount) {
    const restored = Math.min(to.maxHp - to.hp, amount);
    if (!restored) return;
    to.hp += restored;
    to.heal = .35;
    emit(state, "heal", from, to, restored);
  }

  function useSkill(state, players, source, strikes) {
    source.skill = skillCooldown;
    source.cast = .32;
    emit(state, "skill", source);
    const tissue = source.tissue;
    if (tissue === "meristem") {
      heal(state, source, source, 28);
    } else if (tissue === "epidermis") {
      source.shield = 2;
    } else if (tissue === "vascular" || tissue === "support") {
      for (const ally of players) {
        if (ally.team !== source.team || distance(source, ally) > 220) continue;
        if (tissue === "vascular") heal(state, source, ally, 18);
        else ally.shield = Math.max(ally.shield, 1.5);
      }
    } else if (tissue === "ground" || tissue === "epithelium") {
      const barrier = tissue === "epithelium";
      if (barrier) source.shield = Math.max(source.shield, 1.5);
      for (const target of players) {
        if (target.team === source.team || distance(source, target) > 180) continue;
        strikes.push({ source, target, damage: barrier ? 6 : 24, force: 840 });
      }
    } else {
      const range = tissue === "muscle" ? 130 : 275;
      const target = nearest(players, source, range);
      if (!target) return;
      if (tissue === "nervous") strikes.push({ source, target, damage: 8, stun: 1 });
      if (tissue === "muscle") strikes.push({ source, target, damage: 2 * source.damage, force: 1080 });
      if (tissue === "connective") strikes.push({ source, target, damage: 16, force: -1520 });
    }
  }

  function act(state, players, player, input, strikes) {
    const cast = input.skill && !player.wasCasting && !player.skill;
    player.wasCasting = !!input.skill;
    if (player.stun || player.dashing) return;
    if (cast) useSkill(state, players, player, strikes);
    if (input.attack && !player.recovery) {
      player.attack = .22;
      player.recovery = .55;
      player.connected = false;
    }
    if (player.attack && !player.connected) {
      const target = nearest(players, player, 105, 65);
      if (!target) return;
      player.facing = Math.sign(target.x - player.x) || player.facing;
      player.connected = true;
      strikes.push({ source: player, target, damage: player.damage, force: 120 });
    }
  }

  function strike(state, { source, target, damage, force = 0, stun = 0 }) {
    if (!target.hp) return;
    const multiplier = (1 - target.armor / 100) * (target.shield ? .3 : 1);
    const amount = Math.min(target.hp, Math.round(damage * multiplier));
    target.hp -= amount;
    target.hit = .16;
    target.push += force * (Math.sign(target.x - source.x) || source.facing);
    if (stun) {
      target.stun = Math.max(target.stun, stun);
      target.dashing = 0;
    }
    emit(state, "hit", source, target, amount);
  }

  function step(state, inputs, dt, practice = false) {
    if (state.winner) return state;
    const players = state.players.filter(player => player.hp > 0);
    for (const player of players) move(state, player, inputs.get(player.id) || {}, dt);
    separate(players);
    if (practice) return state;
    state.time = countdown(state.time, dt);
    // Resolve both teams' actions together, including simultaneous knockouts.
    const strikes = [];
    for (const player of players) act(state, players, player, inputs.get(player.id) || {}, strikes);
    for (const action of strikes) strike(state, action);
    resolve(state);
    return state;
  }

  function round(n) {
    return Math.round(n * 100) / 100;
  }

  function snapshot(state) {
    const players = state.players.map(player => ({
      id: player.id, x: round(player.x), y: round(player.y), facing: player.facing,
      hp: player.hp, maxHp: player.maxHp, attack: round(player.attack),
      skill: round(player.skill), dash: round(player.dash), stun: round(player.stun),
      shield: round(player.shield), dashing: round(player.dashing), cast: round(player.cast),
      hit: round(player.hit), heal: round(player.heal)
    }));
    return { time: round(state.time), winner: state.winner, players, events: state.events.slice() };
  }

  window.Arena = { create, step, remove, snapshot, skills, duration, skillCooldown, dashCooldown };
})();
