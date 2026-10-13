(function () {
  const CFG = window.GameConfig;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const rand = (a, b) => a + Math.random() * (b - a);
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

  class TidefrontGame {
    constructor(canvas, ui) {
      this.canvas = canvas;
      this.ctx = canvas.getContext("2d");
      this.w = canvas.width;
      this.h = canvas.height;
      this.worldH = 1280;
      this.sourceW = 1280;
      this.sourceH = 720;
      this.ui = ui;
      this.speed = 1;
      this.paused = false;
      this.lastTs = 0;
      this.reset();
    }

    reset() {
      this.phase = "heroSelect";
      this.levelIndex = 0;
      this.gold = 0;
      this.xp = 0;
      this.heroType = null;
      this.heroCurrentHp = null;
      this.formationType = "standard";
      this.formationAnchor = { x: this.w / 2, y: this.playerAnchorY() };
      this.roster = { swordsman: 0, phalanx: 0, archer: 0 };
      this.soldierMods = {
        swordsman: { hp: 1, damage: 1, range: 1, attackRate: 1, speed: 1, damageTaken: 1 },
        phalanx: { hp: 1, damage: 1, range: 1, attackRate: 1, speed: 1, damageTaken: 1 },
        archer: { hp: 1, damage: 1, range: 1, attackRate: 1, speed: 1, damageTaken: 1 }
      };
      this.heroMods = { hp: 1, damage: 1, range: 1, attackRate: 1, speed: 1, skill: 1, extraShots: 0, pierce: 0 };
      this.heroHealthBoostPending = false;
      this.units = [];
      this.projectiles = [];
      this.particles = [];
      this.floaters = [];
      this.slashes = [];
      this.blasts = [];
      this.graveMarkers = [];
      this.battleStats = this.emptyBattleStats();
      this.cameraY = 0;
      this.formationToastTimer = 0;
      this.triggeredSummons = {};
      this.nextId = 1;
      this.renderHeroChoices();
      this.showOnly("hero");
      this.updateUi();
      this.updateRosterCards();
    }

    chooseHero(type) {
      this.heroType = type;
      this.gold = 0;
      this.xp = 0;
      const hero = CFG.heroes[type];
      this.heroCurrentHp = hero.hp;
      this.showOnly(null);
      this.startBattle();
    }

    currentLevel() {
      const base = CFG.levels[Math.min(this.levelIndex, CFG.levels.length - 1)];
      return { ...base, chapter: this.chapterFor(base.chapterId) };
    }

    chapterFor(chapterId) {
      return CFG.chapters.find(chapter => chapter.chapterId === chapterId) || CFG.chapters[0];
    }

    startBattle() {
      const level = this.currentLevel();
      this.phase = "battle";
      this.level = level;
      this.terrain = this.prepareTerrain(CFG.terrains[level.terrainId]);
      this.units = [];
      this.projectiles = [];
      this.particles = [];
      this.floaters = [];
      this.slashes = [];
      this.blasts = [];
      this.graveMarkers = [];
      this.battleStats = this.emptyBattleStats();
      this.cameraY = this.openingCameraY();
      this.formationToastTimer = 0;
      this.triggeredSummons = {};
      this.formationAnchor = { x: this.w / 2, y: this.playerAnchorY() };
      this.spawnPlayerArmy();
      this.assignFormationSlots();
      this.spawnEnemies(level);
      this.showOnly(null);
      this.updateUi();
      this.updateRosterCards();
    }

    emptyBattleStats() {
      return { kills: 0, gold: 0, xp: 0, casualties: 0 };
    }

    sx(value) {
      return value * this.w / this.sourceW;
    }

    sy(value) {
      return value * this.worldH / this.sourceH;
    }

    playerAnchorY() {
      return this.sy(620);
    }

    playerSpawnY() {
      return this.sy(618);
    }

    soldierSpawnY() {
      return this.sy(648);
    }

    formationTopY() {
      return this.sy(255);
    }

    cameraViewHeight() {
      return this.h;
    }

    openingCameraY() {
      return clamp(this.playerAnchorY() - this.cameraViewHeight() * 0.78, 0, this.cameraMaxY());
    }

    cameraMaxY() {
      return Math.max(0, this.worldH - this.cameraViewHeight());
    }

    updateCamera(dt) {
      if (this.phase !== "battle") return;
      const viewH = this.cameraViewHeight();
      const target = clamp(this.formationAnchor.y - viewH * 0.68, 0, this.cameraMaxY());
      this.cameraY += (target - this.cameraY) * Math.min(1, dt * 2.6);
    }

    prepareTerrain(raw) {
      const scaleRect = rect => rect ? Object.fromEntries(Object.entries(rect).map(([key, value]) => {
        if (key === "x1" || key === "x2" || key === "leftX" || key === "rightX") return [key, this.sx(value)];
        if (key === "y1" || key === "y2") return [key, this.sy(value)];
        return [key, value];
      })) : null;
      return {
        ...raw,
        bounds: scaleRect(raw.bounds),
        pass: scaleRect(raw.pass),
        swamp: scaleRect(raw.swamp),
        highGround: scaleRect(raw.highGround),
        cover: scaleRect(raw.cover),
        splitLanes: scaleRect(raw.splitLanes)
      };
    }

    setFormation(type) {
      this.formationType = type;
      if (this.phase === "battle") this.assignFormationSlots();
      this.formationToastTimer = 1.0;
      if (this.ui.formationToast) {
        this.ui.formationToast.textContent = `切換為：${this.localFormation(type)}`;
        this.ui.formationToast.classList.remove("hidden");
        window.clearTimeout(this.formationToastHide);
        this.formationToastHide = window.setTimeout(() => this.ui.formationToast.classList.add("hidden"), 950);
      }
      this.renderPrep();
      this.updateFormationButtons();
      this.updateUi();
    }

    openPrep() {
      this.phase = "prep";
      this.level = this.currentLevel();
      this.terrain = this.prepareTerrain(CFG.terrains[this.level.terrainId]);
      this.cameraY = this.openingCameraY();
      this.renderPrep();
      this.showOnly("prep");
      this.updateUi();
      this.updateRosterCards();
    }

    loop(ts) {
      if (!this.lastTs) this.lastTs = ts;
      const dt = Math.min(0.033, (ts - this.lastTs) / 1000);
      this.lastTs = ts;
      if (!this.paused && this.phase === "battle") {
        const steps = this.speed === 2 ? 2 : 1;
        for (let i = 0; i < steps; i++) this.update(dt);
      }
      this.draw();
      requestAnimationFrame(t => this.loop(t));
    }

    update(dt) {
      this.updateUnits(dt);
      this.resolveCollisions();
      this.updateProjectiles(dt);
      this.updateBlasts(dt);
      this.updateEffects(dt);
      this.updateCamera(dt);
      this.updateBossSummons();
      this.checkBattleEnd();
      this.updateUi();
    }

    spawnPlayerArmy() {
      const cx = this.w / 2;
      const hero = this.makeUnit("player", "hero", this.heroType, cx, this.playerSpawnY());
      if (this.heroCurrentHp !== null) hero.hp = Math.min(hero.maxHp, this.heroCurrentHp);
      if (this.heroHealthBoostPending) {
        hero.hp = hero.maxHp;
        this.heroHealthBoostPending = false;
      }
      this.units.push(hero);

      const slots = [];
      for (let i = 0; i < this.roster.phalanx; i++) slots.push({ type: "phalanx", row: 0 });
      for (let i = 0; i < this.roster.swordsman; i++) slots.push({ type: "swordsman", row: 1 });
      for (let i = 0; i < this.roster.archer; i++) slots.push({ type: "archer", row: 2 });
      const rowCounts = { 0: 0, 1: 0, 2: 0 };
      const rowSeen = { 0: 0, 1: 0, 2: 0 };
      slots.forEach(s => { rowCounts[s.row] += 1; });

      for (const slot of slots) {
        const row = slot.row;
        const index = rowSeen[row]++;
        const count = rowCounts[row];
        const spread = Math.min(this.formationWidth(), 28 * Math.max(1, count - 1));
        const x = cx - spread / 2 + (count === 1 ? 0 : spread * index / (count - 1)) + rand(-5, 5);
        const y = this.soldierSpawnY() - row * 34 + rand(-5, 5);
        this.units.push(this.makeUnit("player", "soldier", slot.type, x, y));
      }
    }

    formationWidth() {
      if (this.formationType === "shieldwall") return this.w * 0.45;
      if (this.formationType === "protect") return this.w * 0.6;
      return this.w * 0.55;
    }

    assignFormationSlots() {
      const players = this.units.filter(u => u.team === "player" && !u.dead);
      const phalanx = players.filter(u => u.type === "phalanx");
      const swords = players.filter(u => u.type === "swordsman");
      const archers = players.filter(u => u.type === "archer" && u.category === "soldier");
      const hero = players.find(u => u.category === "hero");
      if (!phalanx.length && !swords.length && !archers.length) {
        if (hero) {
          hero.slotX = 0;
          hero.slotY = 0;
        }
        return;
      }
      this.assignRow(phalanx, this.rowY("phalanx"), 38, 0);
      this.assignSwords(swords);
      this.assignRow(archers, this.rowY("archer"), this.formationType === "protect" ? 30 : 36, 0);
      if (hero) {
        const slot = this.heroSlot(hero.type);
        hero.slotX = slot.x;
        hero.slotY = slot.y;
      }
      for (const unit of players) {
        if (unit.slotX == null) {
          unit.slotX = 0;
          unit.slotY = 0;
        }
        unit.x = this.formationAnchor.x + unit.slotX + rand(-4, 4);
        unit.y = this.formationAnchor.y + unit.slotY + rand(-4, 4);
      }
    }

    rowY(kind) {
      if (this.formationType === "shieldwall") {
        if (kind === "phalanx") return -116;
        if (kind === "swordsman") return -62;
        return 76;
      }
      if (this.formationType === "protect") {
        if (kind === "phalanx") return -108;
        if (kind === "swordsman") return -18;
        return 82;
      }
      if (kind === "phalanx") return -104;
      if (kind === "swordsman") return -54;
      return 72;
    }

    heroSlot(type) {
      if (this.formationType === "shieldwall") {
        if (type === "warrior") return { x: -42, y: -72 };
        if (type === "archer") return { x: 0, y: 108 };
        return { x: 0, y: 96 };
      }
      if (this.formationType === "protect") {
        if (type === "warrior") return { x: 0, y: 12 };
        if (type === "archer") return { x: 0, y: 112 };
        return { x: 34, y: 100 };
      }
      if (type === "warrior") return { x: 0, y: -70 };
      if (type === "archer") return { x: 0, y: 104 };
      return { x: 0, y: 84 };
    }

    assignRow(units, y, spacing, center) {
      const count = units.length;
      const perRow = Math.max(1, Math.floor(this.formationWidth() / spacing) + 1);
      for (let i = 0; i < count; i++) {
        const row = Math.floor(i / perRow);
        const inRow = Math.min(perRow, count - row * perRow);
        const index = i - row * perRow;
        units[i].slotX = center + (index - (inRow - 1) / 2) * spacing;
        units[i].slotY = y + row * 42;
      }
    }

    assignSwords(units) {
      if (this.formationType !== "protect") {
        this.assignRow(units, this.rowY("swordsman"), 40, 0);
        return;
      }
      const sideBase = Math.min(92, this.formationWidth() * 0.24);
      const sideStep = Math.min(30, this.formationWidth() * 0.08);
      for (let i = 0; i < units.length; i++) {
        const side = i % 2 === 0 ? -1 : 1;
        const rank = Math.floor(i / 2);
        units[i].slotX = side * (sideBase + (rank % 5) * sideStep);
        units[i].slotY = this.rowY("swordsman") + Math.floor(rank / 5) * 44;
      }
    }

    spawnEnemies(level) {
      const scale = 1 + this.levelIndex * 0.045;
      for (const group of level.enemyWaves) {
        for (let i = 0; i < group.count; i++) {
          const p = this.enemyPoint(group.area, i, group.count, group.side);
          const unit = this.makeUnit("enemy", "enemy", group.type, p.x, p.y);
          unit.maxHp *= scale * (group.hpMult || 1);
          unit.hp = unit.maxHp;
          unit.damage *= scale * (group.damageMult || 1);
          this.units.push(unit);
        }
      }
    }

    enemyPoint(area, i, count, side) {
      const t = count <= 1 ? 0.5 : i / (count - 1);
      const point = (x1, x2, y1, y2) => ({ x: rand(this.sx(x1), this.sx(x2)), y: rand(this.sy(y1), this.sy(y2)) });
      if (area === "topCenter") return point(500, 780, 86, 188);
      if (area === "topFlanks") return i % 2 ? point(850, 1070, 118, 250) : point(210, 430, 118, 250);
      if (area === "passTop") return point(530, 750, 108, 218);
      if (area === "leftLane") return point(245, 470, 115, 285);
      if (area === "rightLane") return point(810, 1035, 115, 285);
      if (area === "backline") return { x: this.sx(220 + t * 840 + rand(-25, 25)), y: rand(this.sy(70), this.sy(130)) };
      return { x: this.sx(150 + t * 980 + rand(-45, 45)), y: rand(this.sy(86), this.sy(235)) };
    }

    makeUnit(team, category, type, x, y) {
      const source = category === "hero" ? CFG.heroes[type] : category === "soldier" ? CFG.units[type] : CFG.enemies[type];
      const mods = category === "hero" ? this.heroMods : category === "soldier" ? this.soldierMods[type] : null;
      const hpMult = mods ? mods.hp : 1;
      const unit = {
        id: this.nextId++,
        team,
        category,
        type,
        label: source.label,
        short: source.short,
        color: source.color,
        icon: source.icon || null,
        x,
        y,
        vx: 0,
        vy: 0,
        radius: source.radius * (category === "hero" ? 1.18 : 1),
        maxHp: source.hp * hpMult,
        hp: source.hp * hpMult,
        damage: source.damage * (mods ? mods.damage : 1),
        range: source.range * (mods ? mods.range : 1),
        attackRate: source.attackRate * (mods ? mods.attackRate : 1),
        attackCd: rand(0, source.attackRate),
        speed: this.baseSpeedFor(category, source) * (mods ? mods.speed : 1),
        heroMoveSpeed: source.heroMoveSpeed || null,
        heroSoloMoveSpeed: source.heroSoloMoveSpeed || null,
        heroEngageRange: source.heroEngageRange || null,
        heroLeashRange: source.heroLeashRange || null,
        heroMaxAheadDistance: source.heroMaxAheadDistance || null,
        detectRange: source.detectRange,
        knockback: source.knockback,
        damageTaken: (mods ? mods.damageTaken : 1) * (1 - (source.damageReduction || 0)),
        projectile: !!source.projectile,
        magic: !!source.magic,
        blastRadius: source.blastRadius || 0,
        blastDelay: source.blastDelay || 0,
        cleaveRadius: source.cleaveRadius || 0,
        gold: source.gold || 0,
        elite: !!source.elite,
        divesBackline: !!source.divesBackline,
        summonType: source.summonType || null,
        flash: 0
      };
      return unit;
    }

    baseSpeedFor(category, source) {
      if (category !== "hero") return source.speed;
      if (source.heroMoveSpeed) return source.heroMoveSpeed;
      const reference = CFG.units[source.speedFrom];
      return reference ? reference.speed * source.speedRatio : source.speed;
    }

    updateUnits(dt) {
      const players = this.units.filter(u => u.team === "player" && !u.dead);
      const enemies = this.units.filter(u => u.team === "enemy" && !u.dead);
      const playerFront = players.length ? Math.min(...players.map(u => u.y)) : this.soldierSpawnY();
      const playerBack = players.length ? Math.max(...players.map(u => u.y)) : this.soldierSpawnY();
      this.updateFormationAnchor(players, enemies, dt);
      const formation = this.formationMetrics(players);

      for (const unit of this.units) {
        if (unit.dead) continue;
        unit.attackCd -= dt;
        unit.flash = Math.max(0, unit.flash - dt * 7);
        const foes = unit.team === "player" ? enemies : players;
        const slot = unit.team === "player" && unit.category === "soldier" ? this.slotWorld(unit) : null;
        const target = unit.category === "hero" && unit.team === "player" ? this.findHeroTarget(unit, foes, formation) : slot ? this.findFormationTarget(unit, foes, slot) : this.findTarget(unit, foes);
        const speedMult = this.terrainSpeedAt(unit.x, unit.y, unit);
        const range = this.effectiveRange(unit);
        const moveSpeed = this.moveSpeedFor(unit, formation);
        let desiredX = 0;
        let desiredY = unit.team === "player" ? -moveSpeed : moveSpeed * 0.45;
        let slotDist = 0;
        if (slot) {
          const sx = slot.x - unit.x;
          const sy = slot.y - unit.y;
          slotDist = Math.hypot(sx, sy);
          desiredX = sx * 2.2;
          desiredY = sy * 2.2;
        }

        if (this.terrain.pass) {
          const steer = this.passSteer(unit);
          desiredX += steer.x * moveSpeed;
          desiredY += steer.y * moveSpeed;
        }
        if (this.terrain.splitLanes) {
          const steer = this.splitLaneSteer(unit);
          desiredX += steer.x * moveSpeed;
        }

        if (target) {
          const dx = target.x - unit.x;
          const dy = target.y - unit.y;
          const d = Math.hypot(dx, dy) || 1;
          const inRange = d <= range + unit.radius + target.radius;
          const isRanged = unit.projectile || unit.magic;
          if (inRange) {
            desiredX *= isRanged ? 0 : 0.08;
            desiredY *= isRanged ? 0 : 0.08;
            if (isRanged && unit.team === "player" && d < range * 0.42) {
              desiredX -= (dx / d) * moveSpeed * 0.48;
              desiredY -= (dy / d) * moveSpeed * 0.48;
            }
            if (unit.attackCd <= 0) this.attack(unit, target);
          } else if (isRanged && unit.team === "player") {
            desiredX *= 0.6;
            desiredY *= 0.65;
          } else {
            const chaseMult = slot ? (slotDist > 80 ? 0.12 : 0.55) : unit.category === "hero" && formation.solo ? 0.42 : 0.95;
            desiredX += (dx / d) * moveSpeed * chaseMult;
            desiredY += (dy / d) * moveSpeed * chaseMult;
          }

          if (unit.type === "phalanx" && unit.team === "player") {
            if (unit.y < playerBack - 150) desiredY = Math.max(desiredY, 10);
            if (!inRange && d > unit.detectRange * 0.72) {
              desiredX *= 0.36;
              desiredY = Math.max(desiredY * 0.25, -moveSpeed * 0.28);
            }
          }
        }

        if (unit.category === "hero" && unit.team === "player") {
          const adjusted = this.applyHeroFormation(unit, target, desiredX, desiredY, formation, range);
          desiredX = adjusted.x;
          desiredY = adjusted.y;
        }

        if (unit.team === "enemy" && !target) desiredY = moveSpeed * 0.28;
        unit.vx += (desiredX * speedMult - unit.vx) * Math.min(1, dt * 8);
        unit.vy += (desiredY * speedMult - unit.vy) * Math.min(1, dt * 8);
      }

      for (const unit of this.units) {
        if (unit.dead) continue;
        unit.x += unit.vx * dt;
        unit.y += unit.vy * dt;
        this.keepInBounds(unit);
      }
    }

    updateFormationAnchor(players, enemies, dt) {
      if (!players.some(u => u.category === "soldier")) {
        this.formationAnchor = { x: this.w / 2, y: this.playerAnchorY() };
        return;
      }
      const nearestEnemy = enemies.reduce((best, enemy) => Math.min(best, Math.hypot(enemy.x - this.formationAnchor.x, enemy.y - this.formationAnchor.y)), Infinity);
      const advanceSpeed = nearestEnemy < 235 ? 12 : 34;
      this.formationAnchor.y = clamp(this.formationAnchor.y - advanceSpeed * dt, this.formationTopY(), this.playerAnchorY());
      const living = players.filter(u => u.category === "soldier");
      if (living.length) {
        const cx = living.reduce((sum, unit) => sum + unit.x, 0) / living.length;
        this.formationAnchor.x += (cx - this.formationAnchor.x) * Math.min(1, dt * 0.35);
        const halfFormation = this.formationWidth() * 0.5;
        this.formationAnchor.x = clamp(this.formationAnchor.x, this.w * 0.08 + halfFormation, this.w * 0.92 - halfFormation);
      }
    }

    slotWorld(unit) {
      if (unit.slotX == null || unit.slotY == null) return null;
      return { x: this.formationAnchor.x + unit.slotX, y: this.formationAnchor.y + unit.slotY };
    }

    findFormationTarget(unit, foes, slot) {
      let best = null;
      let bestScore = Infinity;
      const isRanged = unit.projectile || unit.magic;
      const engageRange = isRanged ? this.effectiveRange(unit) + 12 : Math.min(unit.detectRange, 118);
      for (const foe of foes) {
        if (foe.dead) continue;
        const d = dist(unit, foe);
        const slotD = Math.hypot(foe.x - slot.x, foe.y - slot.y);
        if (d > engageRange && slotD > engageRange) continue;
        if (!isRanged && Math.hypot(unit.x - slot.x, unit.y - slot.y) > 88 && d > unit.range + foe.radius + unit.radius) continue;
        const score = d + slotD * 0.35;
        if (score < bestScore) {
          best = foe;
          bestScore = score;
        }
      }
      return best;
    }

    moveSpeedFor(unit, formation) {
      if (unit.category === "hero" && unit.team === "player" && formation.solo) {
        return unit.heroSoloMoveSpeed || unit.speed * 0.68;
      }
      return unit.speed;
    }

    formationMetrics(players) {
      const allies = players.filter(u => u.category !== "hero");
      if (!allies.length) return { solo: true, cx: players[0] ? players[0].x : this.w / 2, cy: this.playerAnchorY(), frontY: this.playerAnchorY(), backY: this.soldierSpawnY(), rangedY: this.soldierSpawnY() };
      const frontAllies = allies.filter(u => !u.projectile && !u.magic);
      const rangedAllies = allies.filter(u => u.projectile || u.magic);
      const sum = allies.reduce((acc, u) => {
        acc.x += u.x;
        acc.y += u.y;
        return acc;
      }, { x: 0, y: 0 });
      return {
        solo: false,
        cx: sum.x / allies.length,
        cy: sum.y / allies.length,
        frontY: frontAllies.length ? Math.min(...frontAllies.map(u => u.y)) : Math.min(...allies.map(u => u.y)),
        backY: Math.max(...allies.map(u => u.y)),
        rangedY: rangedAllies.length ? rangedAllies.reduce((sumY, u) => sumY + u.y, 0) / rangedAllies.length : Math.max(...allies.map(u => u.y))
      };
    }

    findHeroTarget(unit, foes, formation) {
      if (formation.solo) return this.findHeroSoloTarget(unit, foes);
      let best = null;
      let bestScore = Infinity;
      const engageRange = unit.heroEngageRange || (unit.type === "warrior" ? 165 : unit.type === "archer" ? Math.min(this.effectiveRange(unit), 230) : Math.min(this.effectiveRange(unit), 190));
      const leashRange = unit.heroLeashRange || (unit.type === "warrior" ? 175 : 155);
      const maxAhead = unit.heroMaxAheadDistance || (unit.type === "warrior" ? 105 : 55);
      for (const foe of foes) {
        if (foe.dead) continue;
        const d = dist(unit, foe);
        if (d > engageRange) continue;
        if (Math.hypot(foe.x - formation.cx, foe.y - formation.frontY) > leashRange + 55) continue;
        if (foe.y < formation.frontY - maxAhead - 45) continue;
        let score = d;
        if (unit.type === "mage") score -= this.enemyClusterScore(foe, foes) * 18;
        if ((unit.projectile || unit.magic) && foe.y > unit.y + 20) score += 30;
        if (score < bestScore) {
          best = foe;
          bestScore = score;
        }
      }
      return best;
    }

    findHeroSoloTarget(unit, foes) {
      let best = null;
      let bestScore = Infinity;
      const range = this.effectiveRange(unit);
      const engageRange = unit.magic || unit.projectile ? Math.min(unit.heroEngageRange || range, range + 30) : (unit.heroEngageRange || 135);
      for (const foe of foes) {
        if (foe.dead) continue;
        const d = dist(unit, foe);
        if (d > engageRange) continue;
        let score = d;
        if (unit.type === "mage") score -= this.enemyClusterScore(foe, foes) * 18;
        if (score < bestScore) {
          best = foe;
          bestScore = score;
        }
      }
      return best;
    }

    enemyClusterScore(center, foes) {
      let count = 0;
      for (const foe of foes) {
        if (!foe.dead && Math.hypot(foe.x - center.x, foe.y - center.y) < 58) count += 1;
      }
      return count;
    }

    applyHeroFormation(unit, target, desiredX, desiredY, formation, range) {
      if (formation.solo) {
        const soloSpeed = unit.heroSoloMoveSpeed || unit.speed * 0.68;
        if (!target) return { x: desiredX * 0.2, y: -soloSpeed * 0.58 };
        if (unit.projectile || unit.magic) {
          const d = dist(unit, target);
          if (d <= range) return { x: desiredX * 0.15, y: desiredY * 0.15 };
          return { x: desiredX * 0.55, y: desiredY * 0.55 };
        }
        return { x: desiredX * 0.62, y: desiredY * 0.62 };
      }
      const dxAnchor = formation.cx - unit.x;
      const distAnchor = Math.hypot(dxAnchor, formation.cy - unit.y);
      const role = unit.type;
      const idealY = role === "warrior" ? formation.frontY + 22 : role === "archer" ? formation.rangedY + 8 : formation.rangedY + 24;
      const maxAhead = unit.heroMaxAheadDistance || (role === "warrior" ? 105 : role === "archer" ? 38 : 48);
      const tooFarAhead = unit.y < formation.frontY - maxAhead;
      if (distAnchor > (role === "warrior" ? 175 : 145)) {
        desiredX += dxAnchor * 1.35;
        desiredY += (formation.cy - unit.y) * 1.35;
      }
      if (tooFarAhead) {
        desiredY = Math.max(desiredY, unit.speed * 0.25);
        desiredX += dxAnchor * 0.8;
      }
      if (!target) {
        desiredX += dxAnchor * 0.55;
        desiredY += (idealY - unit.y) * 0.85;
        return { x: desiredX, y: desiredY };
      }
      const d = dist(unit, target);
      if ((unit.projectile || unit.magic) && d < range * 0.62) {
        desiredY += unit.speed * 0.7;
        desiredX -= (target.x - unit.x) * 0.45;
      }
      if (unit.magic && d < range * 0.75) {
        desiredY += unit.speed * 0.25;
      }
      return { x: desiredX, y: desiredY };
    }

    findTarget(unit, foes) {
      let best = null;
      let bestScore = Infinity;
      for (const foe of foes) {
        if (foe.dead) continue;
        const d = dist(unit, foe);
        const detection = Math.max(unit.detectRange, this.effectiveRange(unit) + 35);
        if (d > detection && unit.team === "player") continue;
        let score = d;
        if (unit.divesBackline && foe.team === "player" && foe.projectile) score -= 70;
        if (unit.type === "phalanx" && foe.y > unit.y + 55) score += 55;
        if (score < bestScore) {
          best = foe;
          bestScore = score;
        }
      }
      return best;
    }

    attack(unit, target) {
      unit.attackCd = unit.attackRate;
      if (unit.magic) {
        const radius = unit.blastRadius * (unit.category === "hero" ? this.heroMods.skill : 1);
        this.blasts.push({ x: target.x, y: target.y, radius, delay: unit.blastDelay, team: unit.team, damage: unit.damage, life: 0.36 });
        return;
      }
      if (unit.projectile) {
        const shots = unit.category === "hero" ? 1 + this.heroMods.extraShots : 1;
        for (let i = 0; i < shots; i++) {
          this.projectiles.push({
            x: unit.x,
            y: unit.y,
            tx: target.x + (i - (shots - 1) / 2) * 24,
            ty: target.y,
            target,
            team: unit.team,
            damage: unit.damage,
            speed: 455,
            life: 1.15,
            knockback: unit.knockback,
            pierce: unit.category === "hero" ? this.heroMods.pierce : 0
          });
        }
        return;
      }
      if (unit.category === "hero" && unit.type === "warrior") {
        this.slashes.push({ x: unit.x, y: unit.y - 10, life: 0.18, team: unit.team });
        const radius = unit.cleaveRadius * this.heroMods.skill;
        for (const foe of this.units) {
          if (foe.team !== unit.team && !foe.dead && dist(unit, foe) <= radius) this.damage(foe, unit.damage, unit);
        }
      } else if (unit.cleaveRadius) {
        this.slashes.push({ x: unit.x, y: unit.y - 8, life: 0.16, team: unit.team });
        for (const foe of this.units) {
          if (foe.team !== unit.team && !foe.dead && dist(unit, foe) <= unit.cleaveRadius) this.damage(foe, unit.damage, unit);
        }
      } else {
        this.damage(target, unit.damage, unit);
      }
    }

    damage(target, amount, source) {
      if (!target || target.dead) return;
      const finalAmount = amount * target.damageTaken;
      target.hp -= finalAmount;
      target.flash = 1;
      const dx = target.x - (source ? source.x : target.x);
      const dy = target.y - (source ? source.y : target.y - 1);
      const d = Math.hypot(dx, dy) || 1;
      target.vx += (dx / d) * (source ? source.knockback : 4) * 8;
      target.vy += (dy / d) * (source ? source.knockback : 4) * 8;
      this.floaters.push({ x: target.x + rand(-7, 7), y: target.y - 18, value: Math.ceil(finalAmount), team: source ? source.team : "player", life: 0.58 });
      if (target.type === "phalanx" || target.type === "brute" || target.type === "grassBeast" || target.type === "swampTroll" || target.type === "forestWarden") this.blockSpark(target);
      if (target.hp <= 0) this.killUnit(target);
    }

    killUnit(unit) {
      unit.dead = true;
      if (unit.team === "enemy") {
        const gold = unit.gold || 0;
        const xp = this.xpForEnemy(unit);
        this.gold += gold;
        this.xp += xp;
        this.battleStats.kills += 1;
        this.battleStats.gold += gold;
        this.battleStats.xp += xp;
      } else if (unit.team === "player" && unit.category === "soldier") {
        this.battleStats.casualties += 1;
        this.addGraveMarker(unit);
      }
      for (let i = 0; i < (unit.elite ? 22 : 8); i++) {
        this.particles.push({ x: unit.x, y: unit.y, vx: rand(-95, 95), vy: rand(-95, 95), life: rand(0.24, 0.62), color: unit.color, size: rand(2, 4) });
      }
    }

    xpForEnemy(unit) {
      if (unit.elite) return 40;
      return {
        rabble: 2,
        raider: 3,
        brute: 6,
        shaman: 5,
        bowman: 5,
        ambusher: 3
      }[unit.type] || 2;
    }

    addGraveMarker(unit) {
      this.graveMarkers.push({
        x: unit.x + rand(-6, 6),
        y: unit.y + rand(-5, 5),
        rot: rand(-0.18, 0.18),
        age: 0
      });
      if (this.graveMarkers.length > 50) this.graveMarkers.shift();
    }

    blockSpark(unit) {
      for (let i = 0; i < 3; i++) {
        this.particles.push({ x: unit.x + rand(-8, 8), y: unit.y + rand(-8, 8), vx: rand(-70, 70), vy: rand(-70, 20), life: rand(0.12, 0.24), color: "#f7e18a", size: 2 });
      }
    }

    resolveCollisions() {
      for (let i = 0; i < this.units.length; i++) {
        const a = this.units[i];
        if (a.dead) continue;
        for (let j = i + 1; j < this.units.length; j++) {
          const b = this.units[j];
          if (b.dead) continue;
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const d2 = dx * dx + dy * dy;
          if (d2 <= 0) continue;
          const hard = a.team !== b.team;
          const minDist = a.radius + b.radius + (hard ? 5 : -1);
          if (d2 >= minDist * minDist) continue;
          const d = Math.sqrt(d2);
          const nx = dx / d;
          const ny = dy / d;
          const push = (minDist - d) * (hard ? 0.66 : 0.28);
          a.x -= nx * push;
          a.y -= ny * push;
          b.x += nx * push;
          b.y += ny * push;
          if (hard) {
            a.vx *= 0.62;
            a.vy *= 0.62;
            b.vx *= 0.62;
            b.vy *= 0.62;
          }
        }
      }
      this.units = this.units.filter(u => !u.dead);
    }

    updateProjectiles(dt) {
      for (const p of this.projectiles) {
        p.life -= dt;
        let tx = p.tx;
        let ty = p.ty;
        if (p.target && !p.target.dead) {
          tx = p.target.x;
          ty = p.target.y;
        }
        const dx = tx - p.x;
        const dy = ty - p.y;
        const d = Math.hypot(dx, dy) || 1;
        p.x += (dx / d) * p.speed * dt;
        p.y += (dy / d) * p.speed * dt;
        for (const unit of this.units) {
          if (unit.team === p.team || unit.dead) continue;
          if (Math.hypot(unit.x - p.x, unit.y - p.y) <= unit.radius + 5) {
            this.damage(unit, p.damage, { x: p.x, y: p.y, team: p.team, knockback: p.knockback });
            if (p.pierce > 0) p.pierce -= 1;
            else p.dead = true;
            break;
          }
        }
        if (p.life <= 0) p.dead = true;
      }
      this.projectiles = this.projectiles.filter(p => !p.dead);
    }

    updateBlasts(dt) {
      for (const b of this.blasts) {
        b.delay -= dt;
        if (b.delay <= 0 && !b.done) {
          b.done = true;
          for (const unit of this.units) {
            if (unit.team !== b.team && !unit.dead && Math.hypot(unit.x - b.x, unit.y - b.y) <= b.radius + unit.radius) {
              this.damage(unit, b.damage, { x: b.x, y: b.y, team: b.team, knockback: 7 });
            }
          }
          for (let i = 0; i < 16; i++) {
            this.particles.push({ x: b.x, y: b.y, vx: rand(-130, 130), vy: rand(-130, 130), life: rand(0.18, 0.44), color: "#d7a8ff", size: rand(2, 4) });
          }
        }
        if (b.done) b.life -= dt;
      }
      this.blasts = this.blasts.filter(b => !b.done || b.life > 0);
    }

    updateEffects(dt) {
      if (this.formationToastTimer > 0) {
        this.formationToastTimer = Math.max(0, this.formationToastTimer - dt);
        if (this.ui.formationToast) this.ui.formationToast.classList.toggle("hidden", this.formationToastTimer <= 0);
      }
      for (const grave of this.graveMarkers) grave.age += dt;
      for (const f of this.floaters) {
        f.y -= 34 * dt;
        f.life -= dt;
      }
      for (const p of this.particles) {
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vx *= 0.9;
        p.vy *= 0.9;
        p.life -= dt;
      }
      for (const s of this.slashes) s.life -= dt;
      this.floaters = this.floaters.filter(f => f.life > 0);
      this.particles = this.particles.filter(p => p.life > 0);
      this.slashes = this.slashes.filter(s => s.life > 0);
    }

    terrainSpeedAt(x, y, unit) {
      const s = this.terrain.swamp;
      if (s && x > s.x1 && x < s.x2 && y > s.y1 && y < s.y2) return s.speedMult;
      return 1;
    }

    effectiveRange(unit) {
      let range = unit.range;
      const isFriendlyArcher = unit.team === "player" && (unit.type === "archer" || unit.type === "archer");
      const isRanged = unit.projectile || unit.magic;
      if (!isRanged) return range;
      const high = this.terrain.highGround;
      if (isFriendlyArcher && high && unit.x > high.x1 && unit.x < high.x2 && unit.y > high.y1 && unit.y < high.y2) {
        range *= high.archerRangeMult;
      }
      const cover = this.terrain.cover;
      if (cover && unit.x > cover.x1 && unit.x < cover.x2 && unit.y > cover.y1 && unit.y < cover.y2) {
        range *= cover.archerRangeMult;
      }
      return range;
    }

    passSteer(unit) {
      const p = this.terrain.pass;
      if (!p) return { x: 0, y: 0 };
      if (unit.y < p.y1 - this.sy(70) || unit.y > p.y2 + this.sy(120)) return { x: 0, y: 0 };
      const center = (p.x1 + p.x2) / 2;
      if (unit.x < p.x1 || unit.x > p.x2) {
        return { x: clamp((center - unit.x) / this.sx(190), -1, 1) * p.steer, y: 0 };
      }
      return { x: clamp((center - unit.x) / this.sx(360), -0.6, 0.6), y: 0 };
    }

    splitLaneSteer(unit) {
      const lanes = this.terrain.splitLanes;
      if (!lanes || unit.y < lanes.y1 || unit.y > lanes.y2) return { x: 0, y: 0 };
      const targetX = unit.x < this.w / 2 ? lanes.leftX : lanes.rightX;
      return { x: clamp((targetX - unit.x) / this.sx(190), -1, 1) * lanes.steer, y: 0 };
    }

    keepInBounds(unit) {
      const b = this.terrain.bounds;
      unit.x = clamp(unit.x, b.x1 + unit.radius, b.x2 - unit.radius);
      unit.y = clamp(unit.y, b.y1 + unit.radius, b.y2 - unit.radius);
      const p = this.terrain.pass;
      if (p && unit.y > p.y1 && unit.y < p.y2) {
        unit.x = clamp(unit.x, p.x1 + unit.radius, p.x2 - unit.radius);
      }
    }

    updateBossSummons() {
      if (!this.level.bossSummons) return;
      const boss = this.units.find(u => u.team === "enemy" && u.elite && !u.dead);
      if (!boss) return;
      const hpPct = boss.hp / boss.maxHp;
      this.level.bossSummons.forEach((summon, index) => {
        if (this.triggeredSummons[index] || hpPct > summon.hpPct) return;
        this.triggeredSummons[index] = true;
        for (let i = 0; i < summon.count; i++) {
          const p = this.enemyPoint(summon.area, i, summon.count);
          const unit = this.makeUnit("enemy", "enemy", summon.type, p.x, p.y);
          unit.hp *= 0.9;
          unit.maxHp *= 0.9;
          this.units.push(unit);
        }
      });
    }

    checkBattleEnd() {
      const enemiesAlive = this.units.some(u => u.team === "enemy" && !u.dead);
      const heroAlive = this.units.some(u => u.team === "player" && u.category === "hero" && !u.dead);
      if (!enemiesAlive) this.finishBattle(true);
      else if (!heroAlive) this.finishBattle(false);
    }

    finishBattle(victory) {
      if (this.phase !== "battle") return;
      this.phase = victory ? "victory" : "defeat";
      const hero = this.units.find(u => u.category === "hero" && u.team === "player" && !u.dead);
      if (hero) this.heroCurrentHp = Math.max(1, hero.hp);
      if (victory) {
        this.gold += this.level.rewardGold;
        this.battleStats.gold += this.level.rewardGold;
        this.ui.resultTitle.textContent = "勝利";
        this.ui.resultText.innerHTML = this.resultSummaryText();
      } else {
        this.ui.resultTitle.textContent = "失敗";
        this.ui.resultText.innerHTML = this.resultSummaryText();
      }
      this.graveMarkers = [];
      this.showOnly("result");
      this.updateUi();
      this.updateRosterCards();
    }

    resultSummaryText() {
      const s = this.battleStats;
      return `本關擊殺 ${s.kills}｜獲得 ${s.gold} 金幣｜獲得 ${s.xp} XP｜我方陣亡 ${s.casualties}<br>本關陣亡士兵將於下一關重新歸隊。`;
    }

    continueAfterResult() {
      if (this.phase === "victory") {
        this.levelIndex += 1;
        if (this.levelIndex >= CFG.levels.length) {
          this.ui.resultTitle.textContent = "冒險完成";
          this.ui.resultText.textContent = "三個章節已全部完成。可以重開嘗試不同英雄。";
          this.phase = "complete";
          this.showOnly("result");
        } else {
          this.openPrep();
        }
      } else {
        this.reset();
      }
    }

    recruit(type) {
      const data = CFG.units[type];
      const cost = (CFG.recruit[type] && CFG.recruit[type].cost) || data.cost;
      if (this.gold < cost || this.levelIndex === 0) return;
      this.gold -= cost;
      this.roster[type] += 1;
      this.renderPrep();
      this.updateUi();
      this.updateRosterCards();
    }

    buyUpgrade(upgrade) {
      const cost = this.upgradeCost(upgrade);
      if (this.xp < cost) return;
      this.xp -= cost;
      upgrade.apply(this);
      this.renderPrep();
      this.updateUi();
    }

    upgradeCost(upgrade) {
      return upgrade.xpCost || upgrade.cost;
    }

    renderHeroChoices() {
      this.ui.heroChoices.innerHTML = "";
      Object.entries(CFG.heroes).forEach(([type, hero]) => {
        const btn = document.createElement("button");
        btn.className = "choice-card";
        btn.innerHTML = `<span class="icon-chip" style="background:${hero.color}">${hero.short}</span><strong>${hero.label}</strong><span>${hero.role}<br>${hero.skillText}</span><em>選擇</em>`;
        btn.addEventListener("click", () => this.chooseHero(type));
        this.ui.heroChoices.appendChild(btn);
      });
    }

    renderPrep() {
      const level = this.currentLevel();
      const terrain = CFG.terrains[level.terrainId];
      const chapter = level.chapter;
      this.ui.prepTitle.textContent = `${level.levelId} ${this.localLevelName(level)} | ${this.localFormation(this.formationType)}`;
      this.ui.prepPreview.textContent = `${this.localChapterName(chapter.chapterName)} | 地形：${this.localTerrain(terrain.label)} | 敵人預告：${this.localPreview(level)} | 戰術提示：${this.localHint(level)}`;
      this.ui.recruitList.innerHTML = "";
      Object.entries(CFG.units).filter(([, u]) => !u.future).forEach(([type, unit]) => {
        const cost = (CFG.recruit[type] && CFG.recruit[type].cost) || unit.cost;
        const btn = this.shopButton(this.localUnit(type, unit.label), unit.short, unit.color, `目前數量 ${this.roster[type]} / 價格 ${cost} 金幣 / 招募 +1`, cost, this.gold >= cost, () => this.recruit(type), "金");
        this.ui.recruitList.appendChild(btn);
      });
      this.ui.soldierUpgradeList.innerHTML = "";
      CFG.soldierUpgrades.forEach(up => {
        const cost = this.upgradeCost(up);
        this.ui.soldierUpgradeList.appendChild(this.shopButton(this.localUpgrade(up.label), "+", "#e3b64b", this.localUpgrade(up.text), cost, this.xp >= cost, () => this.buyUpgrade(up), "XP"));
      });
      this.ui.heroUpgradeList.innerHTML = "";
      CFG.heroUpgrades.filter(up => !up.hero || up.hero === this.heroType).forEach(up => {
        const cost = this.upgradeCost(up);
        this.ui.heroUpgradeList.appendChild(this.shopButton(this.localUpgrade(up.label), "+", "#d7a8ff", this.localUpgrade(up.text), cost, this.xp >= cost, () => this.buyUpgrade(up), "XP"));
      });
    }

    shopButton(label, short, color, text, cost, enabled, onClick, resourceLabel) {
      const btn = document.createElement("button");
      btn.className = `shop-item ${enabled ? "can-buy" : ""}`;
      btn.disabled = !enabled;
      btn.innerHTML = `<span class="icon-chip" style="background:${color}">${short}</span><span><strong>${label}</strong><span>${text}</span></span><span class="price">${cost}${resourceLabel}</span>`;
      btn.addEventListener("click", onClick);
      return btn;
    }

    showOnly(name) {
      this.ui.gameShell.classList.toggle("prep-mode", name === "prep");
      this.ui.heroModal.classList.toggle("hidden", name !== "hero");
      this.ui.prepDock.classList.toggle("hidden", name !== "prep");
      this.ui.rosterCards.classList.toggle("hidden", name === "prep");
      this.ui.resultModal.classList.toggle("hidden", name !== "result");
    }

    updateUi() {
      const level = this.currentLevel();
      const terrain = CFG.terrains[level.terrainId];
      const chapter = level.chapter;
      const enemies = this.units.filter(u => u.team === "enemy" && !u.dead).length;
      const army = this.armyCountFromRoster();
      const hero = this.units.find(u => u.category === "hero" && u.team === "player" && !u.dead);
      this.ui.phaseText.textContent = this.phase === "heroSelect" ? "英雄" : this.phase === "prep" ? "準備" : this.phase === "battle" ? (hero ? `血量 ${Math.ceil(hero.hp)}/${Math.ceil(hero.maxHp)}` : "戰鬥") : this.phase === "victory" ? "勝利" : "失敗";
      this.ui.stageTitle.textContent = this.phase === "heroSelect" ? "選擇英雄" : `${level.levelId} ${this.localLevelName(level)}`;
      this.ui.levelText.textContent = `${this.localChapterName(chapter.chapterName)}${level.isBossLevel ? " 首領" : ""}`;
      this.ui.coinText.textContent = `金幣 ${Math.floor(this.gold)}`;
      if (this.ui.xpText) this.ui.xpText.textContent = `經驗值 ${Math.floor(this.xp)}`;
      this.ui.armyText.textContent = `軍隊 ${army}`;
      this.ui.enemyText.textContent = `敵人 ${enemies || this.previewEnemyCount(level)}`;
      this.ui.terrainName.textContent = terrain ? this.localTerrain(terrain.label) : "選擇英雄";
      this.updateIntelPanel(level, terrain, chapter);
      this.updateFormationButtons();
    }

    updateIntelPanel(level, terrain, chapter) {
      if (!this.ui.chapterCard) return;
      this.ui.chapterCard.textContent = `${this.localChapterName(chapter.chapterName)}｜${chapter.theme || "戰術推進"}`;
      this.ui.levelCard.textContent = `${level.levelId} ${this.localLevelName(level)}`;
      this.ui.bossBadge.textContent = level.isBossLevel ? "BOSS" : "普通關";
      this.ui.bossBadge.classList.toggle("boss", !!level.isBossLevel);
      this.ui.terrainCard.textContent = this.localTerrain(terrain.label);
      this.ui.terrainEffect.textContent = this.terrainEffectText(terrain);
      this.ui.hintCard.textContent = this.truncateText(this.localHint(level), 42);
      this.ui.formationName.textContent = this.localFormation(this.formationType);
      this.ui.enemyCardList.innerHTML = "";
      this.enemyPreviewChips(level).forEach(chip => {
        const item = document.createElement("span");
        item.className = "enemy-chip";
        item.innerHTML = `<b>${chip.icon}</b>${chip.name}<em>${chip.amount}</em>`;
        this.ui.enemyCardList.appendChild(item);
      });
    }

    updateFormationButtons() {
      document.querySelectorAll(".formation-tab").forEach(item => {
        item.classList.toggle("active", item.dataset.formation === this.formationType);
      });
    }

    terrainEffectText(terrain) {
      if (terrain.pass && terrain.swamp) return "泥地減速，窄口容易形成瓶頸。";
      if (terrain.pass) return "通道狹窄，前排卡位價值提高。";
      if (terrain.swamp) return "中段泥地會降低移動速度。";
      if (terrain.cover) return "遮蔽物限制弓箭手射程。";
      if (terrain.highGround) return "高地可提高我方弓箭手射程。";
      return "開闊地形，隊伍容易展開。";
    }

    enemyPreviewChips(level) {
      const groups = {};
      for (const wave of level.enemyWaves) groups[wave.type] = (groups[wave.type] || 0) + wave.count;
      return Object.entries(groups).slice(0, 4).map(([type, count]) => ({
        icon: this.enemyIcon(type),
        name: this.localEnemy(type),
        amount: count >= 12 ? "大量" : count >= 6 ? "中量" : count >= 3 ? "少量" : "精英"
      }));
    }

    enemyIcon(type) {
      return { rabble: "●", raider: "◆", brute: "■", shaman: "✦", bowman: "▲", ambusher: "◇", grassBeast: "♛", swampTroll: "♛", forestWarden: "♛" }[type] || "●";
    }

    localEnemy(type) {
      return {
        rabble: "普通敵兵",
        raider: "快速敵兵",
        brute: "重甲敵兵",
        shaman: "遠程敵兵",
        bowman: "敵方弓手",
        ambusher: "伏擊敵人",
        grassBeast: "草原巨獸",
        swampTroll: "沼澤巨魔",
        forestWarden: "森林守衛"
      }[type] || type;
    }

    truncateText(text, max) {
      return text.length > max ? `${text.slice(0, max - 1)}…` : text;
    }

    armyCountFromRoster() {
      return (this.heroType ? 1 : 0) + this.roster.swordsman + this.roster.phalanx + this.roster.archer;
    }

    previewEnemyCount(level) {
      return level.enemyWaves.reduce((sum, g) => sum + g.count, 0);
    }

    updateRosterCards() {
      this.ui.rosterCards.innerHTML = "";
      if (this.heroType) {
        const hero = CFG.heroes[this.heroType];
        this.ui.rosterCards.appendChild(this.rosterCard(hero.label, hero.short, hero.color, `血量 ${Math.ceil(this.heroCurrentHp || hero.hp)}/${Math.ceil(hero.hp * this.heroMods.hp)}`));
      }
      Object.entries(this.roster).forEach(([type, count]) => {
        const data = CFG.units[type];
        this.ui.rosterCards.appendChild(this.rosterCard(this.localUnit(type, data.label), data.short, data.color, `數量 ${count}`));
      });
    }

    localChapterName(name) {
      return {
        "Grassland Frontier": "草原邊境",
        "Swamp Ruins": "沼澤古道",
        "Forest Highlands": "森林高地"
      }[name] || name;
    }

    localFormation(type) {
      return { standard: "標準陣型", shieldwall: "盾牆陣型", protect: "弓兵保護陣型" }[type] || "標準陣型";
    }

    localTerrain(name) {
      return {
        "Plains": "平原",
        "Narrow Pass": "狹窄通道",
        "Swamp": "沼澤",
        "Swamp Narrow Pass": "沼澤窄橋",
        "Forest / Cover": "森林",
        "High Ground": "高地",
        "Split Forest Paths": "森林雙路"
      }[name] || name;
    }

    localUnit(type, fallback) {
      return { swordsman: "刀兵", phalanx: "槍盾兵", archer: "弓箭手" }[type] || fallback;
    }

    localRole(text) {
      if (text.includes("Fast cheap")) return "便宜快速近戰";
      if (text.includes("Slow heavy")) return "重裝前排";
      if (text.includes("Fragile ranged")) return "脆弱遠程後排";
      return text;
    }

    localUpgrade(text) {
      return {
        "Swordsman Damage": "刀兵傷害",
        "Swordsman damage +20%.": "刀兵傷害 +20%",
        "Swordsman Health": "刀兵血量",
        "Swordsman health +22%.": "刀兵血量 +22%",
        "Shield Health": "槍盾兵血量",
        "Spear Shield health +24%.": "槍盾兵血量 +24%",
        "Shield Block": "盾牌格擋",
        "Spear Shield damage taken -8%.": "槍盾兵受傷 -8%",
        "Archer Range": "弓箭手射程",
        "Archer range +16%.": "弓箭手射程 +16%",
        "Archer Fire Rate": "弓箭手攻速",
        "Archer attack interval -14%.": "弓箭手攻擊間隔 -14%",
        "Hero Health": "英雄血量",
        "Hero max health +22%.": "英雄血量 +22%",
        "Hero Damage": "英雄傷害",
        "Hero damage +20%.": "英雄傷害 +20%",
        "Hero Reach": "英雄攻擊範圍",
        "Hero attack range +12%.": "英雄攻擊範圍 +12%",
        "Wider Cleave": "斬擊範圍",
        "Warrior slash radius +18%.": "戰士斬擊範圍 +18%",
        "Piercing Arrow": "穿透箭",
        "Archer Hero arrows pierce one extra enemy.": "英雄箭矢額外穿透 1 名敵人",
        "Multi Shot": "多重箭",
        "Archer Hero fires an extra arrow.": "弓箭手英雄多射 1 支箭",
        "Larger Blast": "爆炸範圍",
        "Mage blast radius +20%.": "法師爆炸範圍 +20%"
      }[text] || text;
    }

    localLevelName(level) {
      return {
        "Hero Trial": "英雄試煉",
        "Open Field Skirmish": "平原初戰",
        "Front And Back": "前後排教學",
        "Narrow Entrance": "狹窄入口",
        "Grassland Beast": "草原巨獸",
        "First Swamp": "沼澤初見",
        "Armored Advance": "重甲推進",
        "Fast Raid": "快速突襲",
        "Mud Bridge": "泥地窄橋",
        "Swamp Troll": "沼澤巨魔",
        "Forest Entrance": "森林入口",
        "Highland Archers": "高地射手",
        "Two-Lane Ambush": "雙路夾擊",
        "Enemy Backline": "敵方後排",
        "Forest Warden": "森林守衛"
      }[level.levelName] || level.levelName;
    }

    localPreview(level) {
      return {
        "Hero Trial": "少量普通敵兵",
        "Open Field Skirmish": "平原上的普通敵兵",
        "Front And Back": "普通敵兵 + 少量快速敵兵",
        "Narrow Entrance": "狹窄入口的普通敵兵與快速敵兵",
        "Grassland Beast": "首領草原巨獸 + 普通敵兵",
        "First Swamp": "沼澤中的普通敵兵與快速敵兵",
        "Armored Advance": "重甲敵兵 + 普通敵兵",
        "Fast Raid": "大量快速敵兵",
        "Mud Bridge": "普通敵兵 + 重甲敵兵",
        "Swamp Troll": "首領沼澤巨魔 + 法術敵兵",
        "Forest Entrance": "伏擊敵人 + 普通敵兵",
        "Highland Archers": "遠程敵兵 + 前排護衛",
        "Two-Lane Ambush": "左右雙路伏擊",
        "Enemy Backline": "重甲前排 + 遠程敵兵",
        "Forest Warden": "首領森林守衛 + 遠程敵兵"
      }[level.levelName] || level.enemyPreview;
    }

    localHint(level) {
      return {
        "Hero Trial": "慢速推進，熟悉英雄攻擊。",
        "Open Field Skirmish": "招募刀兵，形成近戰人海。",
        "Front And Back": "前排保護弓箭手。",
        "Narrow Entrance": "槍盾兵卡住入口，弓箭手後排輸出。",
        "Grassland Beast": "前排扛擊退，後排穩定輸出。",
        "First Swamp": "利用沼澤減速消耗敵人。",
        "Armored Advance": "提高輸出或增加弓箭手。",
        "Fast Raid": "前排要夠寬，避免後排被切。",
        "Mud Bridge": "槍盾兵守橋，弓箭手消耗。",
        "Swamp Troll": "拖慢首領，用遠程慢慢消耗。",
        "Forest Entrance": "森林會壓低弓箭手價值。",
        "Highland Archers": "站上高地提高弓箭手射程。",
        "Two-Lane Ambush": "分散前排覆蓋兩路。",
        "Enemy Backline": "突破前排處理遠程敵兵。",
        "Forest Warden": "兼顧前排壓力與後排威脅。"
      }[level.levelName] || level.tacticalHint;
    }

    rosterCard(label, short, color, text) {
      const card = document.createElement("div");
      card.className = "roster-card";
      card.innerHTML = `<span class="icon-chip" style="background:${color}">${short}</span><span><strong>${label}</strong><span>${text}</span></span>`;
      return card;
    }

    draw() {
      const ctx = this.ctx;
      ctx.clearRect(0, 0, this.w, this.h);
      ctx.save();
      if (this.phase === "battle" || this.phase === "prep") ctx.translate(0, -this.cameraY);
      this.drawTerrain(ctx);
      if (this.phase === "prep") {
        this.drawFormationPreview(ctx);
      } else {
        this.drawGraves(ctx);
        this.drawBlasts(ctx);
        this.drawProjectiles(ctx);
        [...this.units].sort((a, b) => a.y - b.y).forEach(u => this.drawUnit(ctx, u));
        this.drawSlashes(ctx);
        this.drawEffects(ctx);
      }
      ctx.restore();
    }

    drawTerrain(ctx) {
      const terrain = this.terrain || this.prepareTerrain(CFG.terrains.plains);
      ctx.fillStyle = terrain.baseColor;
      ctx.fillRect(0, 0, this.w, this.worldH);
      ctx.fillStyle = "rgba(16,20,18,0.36)";
      ctx.fillRect(0, 0, this.w, this.sy(50));
      ctx.fillRect(0, this.sy(665), this.w, this.sy(55));
      ctx.fillStyle = "rgba(255,255,255,0.08)";
      for (let y = this.sy(95); y < this.sy(640); y += this.sy(70)) ctx.fillRect(this.sx(80), y, this.sx(1120), 1);
      ctx.fillStyle = "rgba(82,151,210,0.18)";
      ctx.fillRect(this.sx(80), this.sy(580), this.sx(1120), this.sy(86));
      ctx.fillStyle = "rgba(224,94,84,0.14)";
      ctx.fillRect(this.sx(80), this.sy(50), this.sx(1120), this.sy(92));
      this.drawBattleGuides(ctx);

      if (terrain.swamp) {
        const s = terrain.swamp;
        ctx.fillStyle = "rgba(43, 84, 73, 0.78)";
        ctx.fillRect(s.x1, s.y1, s.x2 - s.x1, s.y2 - s.y1);
        ctx.fillStyle = "rgba(152, 170, 96, 0.24)";
        for (let i = 0; i < 36; i++) {
          ctx.beginPath();
          ctx.ellipse(s.x1 + (i * this.sx(71)) % (s.x2 - s.x1), s.y1 + (i * this.sy(43)) % (s.y2 - s.y1), this.sx(28), this.sy(8), 0.1, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      if (terrain.highGround) {
        const g = terrain.highGround;
        ctx.fillStyle = "rgba(184, 170, 112, 0.32)";
        ctx.fillRect(g.x1, g.y1, g.x2 - g.x1, g.y2 - g.y1);
        ctx.fillStyle = "rgba(255,255,255,0.12)";
        for (let y = g.y1 + this.sy(18); y < g.y2; y += this.sy(30)) ctx.fillRect(g.x1 + this.sx(12), y, g.x2 - g.x1 - this.sx(24), 2);
      }

      if (terrain.cover) {
        const c = terrain.cover;
        ctx.fillStyle = "rgba(20, 48, 31, 0.54)";
        ctx.fillRect(c.x1, c.y1, c.x2 - c.x1, c.y2 - c.y1);
        ctx.fillStyle = "rgba(95, 139, 84, 0.42)";
        for (let i = 0; i < 42; i++) {
          const x = c.x1 + (i * this.sx(83)) % (c.x2 - c.x1);
          const y = c.y1 + (i * this.sy(47)) % (c.y2 - c.y1);
          ctx.beginPath();
          ctx.arc(x, y, this.sx(10 + (i % 4) * 2), 0, Math.PI * 2);
          ctx.fill();
        }
      }

      if (terrain.pass) {
        const p = terrain.pass;
        ctx.fillStyle = "#303733";
        ctx.fillRect(this.sx(80), p.y1, p.x1 - this.sx(80), p.y2 - p.y1);
        ctx.fillRect(p.x2, p.y1, this.sx(1200) - p.x2, p.y2 - p.y1);
        ctx.fillStyle = "#75644b";
        ctx.fillRect(p.x1, p.y1, p.x2 - p.x1, p.y2 - p.y1);
        ctx.fillStyle = "rgba(255,255,255,0.08)";
        for (let y = p.y1 + this.sy(18); y < p.y2; y += this.sy(38)) ctx.fillRect(p.x1 + this.sx(8), y, p.x2 - p.x1 - this.sx(16), 3);
      }

      if (terrain.splitLanes) {
        const l = terrain.splitLanes;
        ctx.fillStyle = "rgba(112, 94, 62, 0.34)";
        ctx.fillRect(l.leftX - this.sx(82), l.y1, this.sx(164), l.y2 - l.y1);
        ctx.fillRect(l.rightX - this.sx(82), l.y1, this.sx(164), l.y2 - l.y1);
      }
    }

    drawBattleGuides(ctx) {
      const startY = this.playerAnchorY() + this.sy(12);
      ctx.save();
      ctx.fillStyle = "rgba(88, 177, 232, 0.18)";
      ctx.fillRect(this.sx(95), startY - this.sy(42), this.w - this.sx(190), this.sy(78));
      ctx.strokeStyle = "rgba(155, 218, 255, 0.58)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(this.sx(120), startY);
      ctx.lineTo(this.w - this.sx(120), startY);
      ctx.stroke();
      ctx.fillStyle = "rgba(218, 242, 255, 0.78)";
      ctx.font = "700 13px system-ui, Microsoft JhengHei";
      ctx.textAlign = "center";
      ctx.fillText("出發點", this.w / 2, startY + this.sy(24));
      ctx.strokeStyle = "rgba(255,255,255,0.13)";
      ctx.lineWidth = 3;
      for (let y = startY - this.sy(95); y > this.sy(175); y -= this.sy(95)) {
        ctx.beginPath();
        ctx.moveTo(this.w / 2, y - this.sy(26));
        ctx.lineTo(this.w / 2, y + this.sy(18));
        ctx.moveTo(this.w / 2, y - this.sy(26));
        ctx.lineTo(this.w / 2 - this.sx(16), y - this.sy(8));
        ctx.moveTo(this.w / 2, y - this.sy(26));
        ctx.lineTo(this.w / 2 + this.sx(16), y - this.sy(8));
        ctx.stroke();
      }
      ctx.restore();
    }

    drawFormationPreview(ctx) {
      const anchor = { x: this.w / 2, y: this.playerAnchorY() };
      const drawDot = (x, y, color, label, r = 8) => {
        ctx.save();
        ctx.globalAlpha = 0.92;
        ctx.fillStyle = "rgba(0,0,0,0.32)";
        ctx.beginPath();
        ctx.ellipse(x, y + r + 3, r * 1.45, r * 0.45, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = color;
        ctx.strokeStyle = "rgba(255,255,255,0.65)";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = "#102024";
        ctx.font = "700 9px system-ui";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(label, x, y);
        ctx.restore();
      };
      const previewRow = (count, y, color, label, spacing, maxCount) => {
        const shown = Math.min(count, maxCount);
        for (let i = 0; i < shown; i++) {
          const x = anchor.x + (i - (shown - 1) / 2) * spacing;
          drawDot(x, anchor.y + y, color, label);
        }
      };
      const hero = CFG.heroes[this.heroType];
      if (hero) drawDot(anchor.x, anchor.y + this.heroSlot(this.heroType).y, hero.color, hero.short, 10);
      previewRow(this.roster.phalanx || 2, this.rowY("phalanx"), "#dfe8d4", "盾", 34, this.formationType === "shieldwall" ? 6 : 4);
      if (this.formationType === "protect") {
        const swords = Math.min(this.roster.swordsman || 4, 6);
        for (let i = 0; i < swords; i++) {
          const side = i % 2 === 0 ? -1 : 1;
          const rank = Math.floor(i / 2);
          drawDot(anchor.x + side * (70 + (rank % 3) * 28), anchor.y + this.rowY("swordsman") + rank * 10, "#f3e2ad", "刀");
        }
      } else {
        previewRow(this.roster.swordsman || 4, this.rowY("swordsman"), "#f3e2ad", "刀", 34, 6);
      }
      previewRow(this.roster.archer || 3, this.rowY("archer"), "#9edcff", "弓", 32, 5);
    }

    drawUnit(ctx, unit) {
      if (unit.dead) return;
      ctx.save();
      ctx.translate(unit.x, unit.y);
      ctx.fillStyle = "rgba(0,0,0,0.28)";
      ctx.beginPath();
      ctx.ellipse(0, unit.radius + 4, unit.radius * 1.55, unit.radius * 0.52, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = unit.flash > 0 ? "#fff" : unit.color;
      ctx.strokeStyle = unit.team === "player" ? "#68b7e8" : "#e86159";
      ctx.lineWidth = unit.category === "hero" || unit.elite ? 4 : 2;
      ctx.beginPath();
      if (unit.type === "phalanx") this.roundRectPath(ctx, -unit.radius, -unit.radius, unit.radius * 2, unit.radius * 2, 3);
      else if (unit.projectile) {
        ctx.moveTo(0, -unit.radius - 2);
        ctx.lineTo(unit.radius + 2, unit.radius);
        ctx.lineTo(-unit.radius - 2, unit.radius);
        ctx.closePath();
      } else if (unit.magic) {
        ctx.rect(-unit.radius, -unit.radius, unit.radius * 2, unit.radius * 2);
      } else {
        ctx.arc(0, 0, unit.radius, 0, Math.PI * 2);
      }
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#111";
      ctx.font = `700 ${unit.category === "hero" ? 12 : 9}px Segoe UI`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(unit.short, 0, 0);
      this.drawWeapon(ctx, unit);
      const hpW = unit.radius * 2.7;
      ctx.fillStyle = "rgba(0,0,0,0.52)";
      ctx.fillRect(-hpW / 2, -unit.radius - 12, hpW, 3);
      ctx.fillStyle = unit.team === "player" ? "#9edcff" : "#ff9a93";
      ctx.fillRect(-hpW / 2, -unit.radius - 12, hpW * clamp(unit.hp / unit.maxHp, 0, 1), 3);
      ctx.restore();
    }

    drawWeapon(ctx, unit) {
      ctx.save();
      ctx.lineCap = "round";
      if (unit.type === "swordsman") {
        ctx.strokeStyle = "#e9eef0";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(unit.radius * 0.6, -unit.radius * 0.7);
        ctx.lineTo(unit.radius * 1.55, -unit.radius * 1.55);
        ctx.stroke();
      } else if (unit.type === "phalanx") {
        ctx.strokeStyle = "#d9d1a6";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(unit.radius * 0.7, -unit.radius * 1.2);
        ctx.lineTo(unit.radius * 0.7, -unit.radius * 2.35);
        ctx.stroke();
        ctx.fillStyle = "#dfe8d4";
        ctx.fillRect(-unit.radius * 1.25, -unit.radius * 0.65, unit.radius * 0.62, unit.radius * 1.3);
      } else if (unit.projectile) {
        ctx.strokeStyle = "#332719";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(unit.radius * 0.95, 0, unit.radius * 0.72, -Math.PI / 2, Math.PI / 2);
        ctx.stroke();
      }
      ctx.restore();
    }

    drawProjectiles(ctx) {
      ctx.strokeStyle = "#f8df8b";
      ctx.lineWidth = 2;
      for (const p of this.projectiles) {
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x, p.y + (p.team === "player" ? 14 : -14));
        ctx.stroke();
      }
    }

    drawBlasts(ctx) {
      for (const b of this.blasts) {
        ctx.save();
        ctx.globalAlpha = b.done ? clamp(b.life * 3, 0, 0.65) : 0.45;
        ctx.strokeStyle = b.done ? "#f0ccff" : "#cf8cff";
        ctx.lineWidth = b.done ? 5 : 2;
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.done ? b.radius : b.radius * (1 - b.delay / 0.55), 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    }

    drawGraves(ctx) {
      if (!this.graveMarkers.length) return;
      ctx.save();
      ctx.lineCap = "round";
      for (let i = 0; i < this.graveMarkers.length; i++) {
        const grave = this.graveMarkers[i];
        const ageAlpha = clamp(grave.age * 4, 0, 1);
        const crowdAlpha = i < this.graveMarkers.length - 34 ? 0.38 : 0.62;
        ctx.globalAlpha = ageAlpha * crowdAlpha;
        ctx.translate(grave.x, grave.y);
        ctx.rotate(grave.rot);
        ctx.strokeStyle = "#e7e3d7";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(0, -9);
        ctx.lineTo(0, 9);
        ctx.moveTo(-6, -2);
        ctx.lineTo(6, -2);
        ctx.stroke();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
      }
      ctx.restore();
      ctx.globalAlpha = 1;
    }

    drawSlashes(ctx) {
      ctx.save();
      ctx.strokeStyle = "#fff";
      ctx.lineWidth = 4;
      for (const s of this.slashes) {
        ctx.globalAlpha = clamp(s.life * 6, 0, 1);
        ctx.beginPath();
        ctx.moveTo(s.x - 30, s.y + 24);
        ctx.lineTo(s.x + 34, s.y - 28);
        ctx.stroke();
      }
      ctx.restore();
    }

    drawEffects(ctx) {
      for (const p of this.particles) {
        ctx.globalAlpha = clamp(p.life * 2.2, 0, 1);
        ctx.fillStyle = p.color;
        ctx.fillRect(p.x, p.y, p.size, p.size);
      }
      ctx.globalAlpha = 1;
      ctx.font = "700 13px Segoe UI";
      ctx.textAlign = "center";
      for (const f of this.floaters) {
        ctx.globalAlpha = clamp(f.life * 2, 0, 1);
        ctx.fillStyle = f.team === "player" ? "#f9e28a" : "#ffaaa4";
        ctx.fillText(String(f.value), f.x, f.y);
      }
      ctx.globalAlpha = 1;
    }

    roundRectPath(ctx, x, y, w, h, r) {
      ctx.moveTo(x + r, y);
      ctx.lineTo(x + w - r, y);
      ctx.quadraticCurveTo(x + w, y, x + w, y + r);
      ctx.lineTo(x + w, y + h - r);
      ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
      ctx.lineTo(x + r, y + h);
      ctx.quadraticCurveTo(x, y + h, x, y + h - r);
      ctx.lineTo(x, y + r);
      ctx.quadraticCurveTo(x, y, x + r, y);
    }
  }

  window.TidefrontGame = TidefrontGame;
})();
