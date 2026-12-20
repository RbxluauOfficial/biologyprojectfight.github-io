(() => {
  "use strict";

  const duration = 90;
  const dashCooldown = 1.6;
  const cooldowns = {
    meristem: 8, epidermis: 9, ground: 12, vascular: 11, support: 18,
    epithelium: 9, connective: 13, muscle: 15, nervous: 12
  };
  const skills = {
    meristem: "გუნდის თითოეულ წევრს 28 სიცოცხლეს აღუდგენ.",
    epidermis: "გუნდს 2 წამით ზიანისგან სრულად იცავ.",
    ground: "5 წამით გუნდს სუპერძალა და სწრაფი გადაადგილება ორჯერ მალე აღუდგება.",
    vascular: "მინერალური ჯავშანი 5 წამით გუნდს ზიანს უნახევრებს.",
    support: "ერთ უჯრედს ნახევარი სიცოცხლით აცოცხლებ. წინასწარი დაცვა 8 წამს გრძელდება.",
    epithelium: "კედელი ცენტრიდან მარცხნივ სწევს მეტოქეებს და აზიანებს.",
    connective: "გუნდს 40 სიცოცხლეს აღუდგენ. უჯრედები სისხლის სხეულაკებს ისვრიან.",
    muscle: "4 წამით ერთ დანად იქცევით. მართეთ ← → ღილაკებით. დარტყმა მეტოქეს სიცოცხლეს უნახევრებს.",
    nervous: "იმპულსი მცენარეებს ეკრანს 3 წამით უბნელებს."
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
        dash: 0, dashing: 0, shield: 0, hit: 0, heal: 0, minerals: 0, haste: 0,
        wasJumping: false, wasDashing: false, wasCasting: false
      };
    });
    return {
      players, time: duration, winner: null, events: [], sequence: 0,
      blade: null, wall: null, blood: [], darkness: 0, rescue: null
    };
  }

  function emit(state, type, from, to = from, amount = 0) {
    state.events.push({ n: ++state.sequence, type, from: from.id, to: to.id, amount,
      x: Math.round(to.x), y: Math.round(to.y) });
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

  const timers = ["attack", "recovery", "cast", "dashing", "shield", "hit", "heal", "minerals", "haste"];

  function countdown(value, dt) {
    return value <= dt + 1e-8 ? 0 : value - dt;
  }

  function bound(x) {
    return Math.max(32, Math.min(968, x));
  }

  function move(state, player, input, dt) {
    const recharge = player.haste ? 2 * dt : dt;
    player.skill = countdown(player.skill, recharge);
    player.dash = countdown(player.dash, recharge);
    for (const key of timers) player[key] = countdown(player[key], dt);
    if (state.blade && player.team === "animal") return;
    const direction = Number(!!input.right) - Number(!!input.left);
    if (direction && !player.dashing) player.facing = direction;
    if (input.jump && !player.wasJumping && !player.y) player.vy = 735;
    if (input.dash && !player.wasDashing && !player.dash) {
      player.dashing = .15;
      player.dash = dashCooldown;
      emit(state, "dash", player);
    }
    player.wasJumping = !!input.jump;
    player.wasDashing = !!input.dash;

    const speed = player.dashing ? player.facing * 880 : direction * 240;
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

  function revive(state, from, target) {
    target.hp = Math.ceil(target.maxHp / 2);
    target.shield = 1;
    target.hit = target.attack = target.dashing = target.push = 0;
    target.y = target.vy = 0;
    emit(state, "revive", from, target, target.hp);
  }

  function useSkill(state, players, source) {
    const allies = players.filter(p => p.team === source.team);
    const tissue = source.tissue;
    if (tissue === "muscle" && state.blade) return;
    source.skill = cooldowns[tissue];
    source.cast = .45;
    emit(state, "skill", source);

    switch (tissue) {
      case "meristem":
        for (const ally of allies) heal(state, source, ally, 28);
        break;
      case "epidermis":
        for (const ally of allies) ally.shield = 2;
        break;
      case "ground":
        for (const ally of allies) ally.haste = 5;
        break;
      case "vascular":
        for (const ally of allies) ally.minerals = 5;
        break;
      case "support": {
        const fallen = state.players.find(p => p.team === source.team && !p.hp);
        if (fallen) revive(state, source, fallen);
        else state.rescue = { source, time: 8 };
        break;
      }
      case "epithelium":
        state.wall = { source, time: 1.55, x: 500, touched: new Set() };
        break;
      case "connective":
        for (const ally of allies) {
          heal(state, source, ally, 40);
          const target = nearest(players, ally, 1200);
          if (!target) continue;
          for (let i = -1; i <= 1; i++) {
            state.blood.push({
              source: ally, target, x: ally.x, y: ally.y + 12, age: 0,
              vx: 180 * Math.sign(target.x - ally.x) + i * 280, vy: 500 - i * i * 160
            });
          }
        }
        break;
      case "muscle":
        state.blade = {
          source, x: source.x, y: source.y, direction: source.facing,
          time: 4, hit: new Set(), steering: new Map()
        };
        break;
      case "nervous":
        state.darkness = 3;
        break;
    }
  }

  function moveWall(state, players, dt, strikes) {
    const wall = state.wall;
    wall.time = countdown(wall.time, dt);
    // First raise the wall at midfield, then sweep it toward the plant flag.
    wall.x = 500 - Math.min(1, Math.max(0, (1.32 - wall.time) / 1.16)) * 420;
    for (const p of players) {
      if (p.team !== "plant" || p.x < wall.x - 38) continue;
      p.x = bound(wall.x - 38);
      p.push = Math.min(0, p.push);
      p.dashing = 0;
      if (!wall.touched.has(p.id)) {
        wall.touched.add(p.id);
        strikes.push({source: wall.source, target: p, damage: 10});
      }
    }
    if (!wall.time) state.wall = null;
  }

  function flyBlood(state, dt, strikes) {
    state.blood = state.blood.filter(cell => {
      cell.age += dt;
      const target = cell.target;
      if (!target.hp || !state.players.includes(target) || cell.age > 3) return false;
      const gap = distance(cell, target);
      if (gap < 31) {
        strikes.push({source: cell.source, target, damage: 7});
        return false;
      }
      const steering = Math.min(1, dt * (cell.age < .17 ? 2 : 14));
      cell.vx += ((target.x - cell.x) * 810 / gap - cell.vx) * steering;
      cell.vy += ((target.y - cell.y) * 810 / gap - cell.vy) * steering;
      cell.x += cell.vx * dt;
      cell.y = Math.max(0, cell.y + cell.vy * dt);
      return true;
    });
  }

  function moveBlade(state, players, inputs, dt, strikes) {
    const blade = state.blade;
    const allies = players.filter(p => p.team === "animal");
    for (const ally of allies) {
      const keys = inputs.get(ally.id) || {};
      const direction = Number(!!keys.right) - Number(!!keys.left);
      if (direction && direction !== blade.steering.get(ally.id)) blade.direction = direction;
      blade.steering.set(ally.id, direction);
    }
    blade.time = countdown(blade.time, dt);
    const radius = 48 + 16 * (allies.length - 1);
    blade.x = Math.max(radius, Math.min(1000 - radius, blade.x + blade.direction * 550 * dt));
    blade.y = Math.max(12, blade.y - 330 * dt);
    allies.forEach((ally, i) => {
      ally.x = blade.x + blade.direction * (allies.length - 1 - 2 * i) * 16;
      ally.y = blade.y;
      ally.facing = blade.direction;
      ally.dashing = ally.push = ally.vy = 0;
    });
    for (const target of players) {
      if (target.team !== "plant" || blade.hit.has(target.id)) continue;
      if (Math.abs(target.x - blade.x) > radius + 24 || Math.abs(target.y - blade.y) > 60) continue;
      blade.hit.add(target.id);
      strikes.push({source: blade.source, target, halve: true, force: 620});
    }
    if (!blade.time) state.blade = null;
  }

  function act(state, players, player, input, strikes) {
    const cast = input.skill && !player.wasCasting && !player.skill;
    player.wasCasting = !!input.skill;
    if (player.dashing) return;
    if (cast) useSkill(state, players, player);
    if (state.blade && player.team === "animal") return;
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

  function strike(state, { source, target, damage, force = 0, halve = false }) {
    if (!target.hp || target.shield) return;
    const hardened = target.minerals || (state.blade && target.team === "animal");
    const multiplier = (1 - target.armor / 100) * (hardened ? .5 : 1);
    const amount = halve ? Math.ceil(target.hp / 2) : Math.min(target.hp, Math.round(damage * multiplier));
    target.hp -= amount;
    target.hit = .16;
    target.push += force * (Math.sign(target.x - source.x) || source.facing);
    emit(state, "hit", source, target, amount);
    if (!target.hp && target.team === "plant" && state.rescue) {
      revive(state, state.rescue.source, target);
      state.rescue = null;
    }
  }

  function step(state, inputs, dt, practice = false) {
    if (state.winner) return state;
    const players = state.players.filter(player => player.hp > 0);
    for (const player of players) move(state, player, inputs.get(player.id) || {}, dt);
    separate(state.blade ? players.filter(p => p.team === "plant") : players);
    if (practice) return state;
    state.time = countdown(state.time, dt);
    state.darkness = countdown(state.darkness, dt);
    if (state.rescue) {
      state.rescue.time = countdown(state.rescue.time, dt);
      if (!state.rescue.time) state.rescue = null;
    }
    // Resolve both teams' actions together, including simultaneous knockouts.
    const strikes = [];
    for (const player of players) act(state, players, player, inputs.get(player.id) || {}, strikes);
    if (state.wall) moveWall(state, players, dt, strikes);
    if (state.blade) moveBlade(state, players, inputs, dt, strikes);
    if (state.blood.length) flyBlood(state, dt, strikes);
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
      skill: round(player.skill), dash: round(player.dash),
      minerals: round(player.minerals), haste: round(player.haste),
      shield: round(player.shield), dashing: round(player.dashing), cast: round(player.cast),
      hit: round(player.hit), heal: round(player.heal)
    }));
    const { wall, blade, darkness, rescue } = state;
    return {
      time: round(state.time), winner: state.winner, players, events: state.events.slice(),
      darkness: round(darkness), rescue: rescue ? round(rescue.time) : 0,
      wall: wall && { x: round(wall.x), time: round(wall.time) },
      blade: blade && { x: round(blade.x), y: round(blade.y), direction: blade.direction },
      blood: state.blood.map(b => ({ x: round(b.x), y: round(b.y), angle: round(Math.atan2(-b.vy, b.vx)) }))
    };
  }

  window.Arena = { create, step, remove, snapshot, skills, duration, cooldowns, dashCooldown };
})();
