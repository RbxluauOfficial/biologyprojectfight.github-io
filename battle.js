(() => {
  "use strict";

  // Per level: health, damage per attack, armor (%), specialization.
  const profiles = {
    meristem: [[119, 16, 13, "divide"]],
    epidermis: [[125, 14, 25, "cuticle"]],
    ground: [[105, 19, 9, "store"]],
    vascular: [[106, 16, 13, "transport"]],
    support: [[138, 14, 24, "reinforce"]],
    epithelium: [
      [119, 16, 17, "barrier"],
      [122, 16, 17, "barrier"],
      [125, 16, 17, "delay"]
    ],
    connective: [
      [125, 16, 19, "reinforce"],
      [128, 16, 19, "reinforce"],
      [131, 16, 19, "transport"]
    ],
    muscle: [
      [115, 16, 15, "contract"],
      [116, 17, 15, "contract"],
      [117, 18, 15, "contract"]
    ],
    nervous: [
      [107, 16, 14, "transport"],
      [113, 18, 14, "delay"]
    ]
  };
  const spacing = 72;
  const duration = 25;
  const epsilon = 1e-9;

  function stats(id, level = 1) {
    const [hp, attack, armor, ability] = profiles[id][level - 1];
    return { id, level, hp, attack, armor, ability };
  }

  function lineup(specs, team) {
    return specs.map((spec, index) => {
      const { id, level, hp, attack, armor, ability } = stats(spec.id, spec.level);
      const offset = 100 + (specs.length - 1 - index) * spacing;
      return {
        id, level, team, index, hp, maxHp: hp, attack, armor, baseArmor: armor,
        ability,
        x: team === "plant" ? offset : 1000 - offset,
        hits: 0, attacks: 0,
        // Stagger each rank. Lighter armor lets a unit strike first.
        cooldown: index * 0.17 + armor / 60
      };
    });
  }

  function reinforce(team) {
    for (const unit of team) {
      const protectedByAlly = team.some(ally => ally !== unit && ally.ability === "reinforce");
      unit.armor = unit.baseArmor + (protectedByAlly ? 6 : 0);
    }
  }

  function create(plants, animals) {
    const left = lineup(plants, "plant");
    const right = lineup(animals, "animal");
    reinforce(left);
    reinforce(right);
    return { units: left.concat(right), time: 0, winner: null, events: [] };
  }

  function heal(source, allies, events) {
    if (source.attacks % 2 !== 0) return;
    let target = source;
    let recovery = 6;
    if (source.ability === "transport") {
      recovery = 8;
      target = allies.reduce((weakest, ally) =>
        ally.hp / ally.maxHp < weakest.hp / weakest.maxHp ? ally : weakest
      );
    } else if (source.ability !== "divide") {
      return;
    }
    const amount = Math.min(recovery, target.maxHp - target.hp);
    if (amount > 0) {
      target.hp += amount;
      events.push({ type: "heal", source, target, amount });
    }
  }

  function strike(source, target, events) {
    let damage = source.attack;
    if (source.attacks % 3 === 0) {
      if (source.ability === "contract" || source.ability === "store") {
        damage += 9;
        events.push({ type: "buff", source, target: source, amount: 9 });
      } else if (source.ability === "delay") {
        target.cooldown += 0.5;
        events.push({ type: "stun", source, target, amount: 0.5 });
      }
    }
    damage = Math.round(damage * (1 - target.armor / 100));
    if (target.hits < 3) {
      if (target.ability === "cuticle") damage -= 6;
      if (target.ability === "barrier") damage -= 5;
    }
    const amount = Math.min(target.hp, Math.max(1, damage));
    if (amount > 0) {
      target.hits++;
      target.hp -= amount;
      events.push({ type: "hit", source, target, amount });
    }
  }

  function fight(left, right, dt, events) {
    // Lock in both teams' attacks before damage, so simultaneous knockouts are fair.
    const actions = [];
    for (const team of [left, right]) {
      const target = team === left ? right[0] : left[0];
      for (const unit of team) {
        unit.cooldown -= dt;
        if (unit.cooldown > epsilon) continue;
        unit.cooldown += 1;
        unit.attacks++;
        heal(unit, team, events);
        actions.push({ unit, target });
      }
    }
    for (const { unit, target } of actions) strike(unit, target, events);
  }

  function totalHp(team) {
    return team.reduce((sum, unit) => sum + unit.hp, 0);
  }

  function step(state, dt) {
    state.events = [];
    if (state.winner) return state;
    state.time += dt;
    if (state.time >= duration - epsilon) state.time = duration;
    const left = state.units.filter(unit => unit.team === "plant" && unit.hp > 0);
    const right = state.units.filter(unit => unit.team === "animal" && unit.hp > 0);
    if (left.length && right.length) {
      const gap = right[0].x - left[0].x - spacing;
      if (gap > epsilon) {
        const advance = Math.min(108 * dt, gap / 2);
        for (const unit of left) unit.x += advance;
        for (const unit of right) unit.x -= advance;
      } else {
        fight(left, right, dt, state.events);
        if (left[0].hp === 0) reinforce(left.slice(1));
        if (right[0].hp === 0) reinforce(right.slice(1));
      }
    }
    const plantHp = totalHp(left);
    const animalHp = totalHp(right);
    if (!plantHp || !animalHp || state.time >= duration) {
      state.winner = plantHp > animalHp ? "plant" : "animal";
      if (plantHp === animalHp) state.winner = "draw";
    }
    return state;
  }

  window.Battle = { stats, create, step, duration };
})();
