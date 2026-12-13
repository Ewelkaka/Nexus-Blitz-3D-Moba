import { Entity, EntityType, Team, Vector2D, Ability, Projectile, GAME_CONFIG, MinionType, GameState, EffectType, BuffType, StatusEffect, StatusEffectType, GameMode, EventType, DamageData, DamageType, Item, AbilitySlot, AbilityType, AnimationState, HEROES, Ping, PingType, AnnounceEvent, AnnounceKind, Ward } from './types';
import { getDistance, moveTowards, getAngle } from './utils';
import { soundManager, spatialMix, abilityVoice, AudioBus } from './SoundManager';
import { Pathfinder } from './pathfinding';
import { EconomySystem } from './systems/EconomySystem';
import { ShopSystem } from './systems/ShopSystem';
import { CombatManager } from './systems/CombatManager';
import { StatusEffectController } from './systems/StatusEffectController';
import { AIChampionController } from './ai/AIChampionController';
import { getHeroAbilities } from './heroData';
import { MapGenerator, MonsterCamp } from './MapGenerator';
import { PROGRESSION, xpForKill, upgradeCheck } from './progression';
import { COMBAT, comboForHero, ComboAction, CCApplication } from './combat';
import { JUNGLE } from './jungle';

export class GameEngine {
  entities: Map<string, Entity> = new Map();
  aiControllers: Map<string, AIChampionController> = new Map();
  monsterCamps: MonsterCamp[] = [];
  lanes: { [key: string]: Vector2D[] } = {};
  projectiles: Projectile[] = [];
  projectilePool: Projectile[] = [];
  playerID: string = 'player-1';
  camera: Vector2D = { x: 0, y: 0 };
  lastUpdate: number = Date.now();
  startTime: number = Date.now();
  
  // Pathfinding
  pathfinder: Pathfinder;
  
  // Combat Systems
  combatManager: CombatManager;
  statusEffectController: StatusEffectController;
  economySystem: EconomySystem;
  shopSystem: ShopSystem;

  // Input state
  mousePos: Vector2D = { x: 0, y: 0 };
  targetMovePos: Vector2D | null = null;

  // Game State
  gold: { [key in Team]: number } = { [Team.BLUE]: 0, [Team.RED]: 0, [Team.NEUTRAL]: 0 };
  goldGainMultiplier: { [key in Team]: number } = { [Team.BLUE]: 1, [Team.RED]: 1, [Team.NEUTRAL]: 1 };
  gameState: GameState = GameState.IN_GAME;
  gameMode: GameMode = GameMode.STANDARD;
  gameStartTime: number = 0;
  // Match conclusion (set once by checkGameEnd, read by UI/server).
  winningTeam: Team | null = null;
  gameOverAt: number = 0;
  towersDestroyed: { [key in Team]: number } = { [Team.BLUE]: 0, [Team.RED]: 0, [Team.NEUTRAL]: 0 };
  lastEventTime: number = Date.now();
  activeEvent: EventType | null = null;
  activeEventEndTime: number = 0;
  destroyedInhibitors: Set<string> = new Set();
  superMinionBuffs: { [key in Team]: boolean } = { [Team.BLUE]: false, [Team.RED]: false, [Team.NEUTRAL]: false };

  // Announcements & kill streaks (driven by real gameplay events only).
  firstBloodDone: boolean = false;
  private killStreaks: Map<string, { multi: number; multiAt: number; spree: number }> = new Map();
  private lastNexusWarn: { [key in Team]: number } = { [Team.BLUE]: 0, [Team.RED]: 0, [Team.NEUTRAL]: 0 };

  // Map pings (tactical markers; readers treat entries older than PING_TTL_MS as expired).
  pings: Ping[] = [];
  static readonly PING_TTL_MS = 3500;

  // Combo tracker (per champion action history + locked target).
  private comboState: Map<string, { seq: { a: ComboAction; t: number }[]; target?: string }> = new Map();

  // Vision wards (plain data, synced like pings).
  wards: Ward[] = [];

  // Starting gold (custom lobbies may raise it; default 500).
  startingGold: number = 500;

  // Event System
  private listeners: Map<string, Set<(data: any) => void>> = new Map();
  public multiplayer: boolean = false;

  public soundQueue: { sound: string, volume: number, bus?: AudioBus, x?: number, y?: number, rate?: number }[] = [];

  playSound(sound: string, volume: number = 0.5, bus: AudioBus = 'sfx') {
    if (this.multiplayer && typeof window === 'undefined') {
      this.soundQueue.push({ sound, volume, bus });
    } else {
      soundManager.play(sound, volume, { bus });
    }
  }

  // Positional SFX: the server ships world coords, each client pans/mixes
  // against its own camera; local play mixes immediately.
  playSoundAt(sound: string, x: number, y: number, volume: number = 0.5, bus: AudioBus = 'sfx', rate?: number) {
    if (this.multiplayer && typeof window === 'undefined') {
      this.soundQueue.push({ sound, volume, bus, x, y, rate });
      return;
    }
    const cx = this.camera.x + GAME_CONFIG.VIEWPORT_WIDTH / 2;
    const cy = this.camera.y + GAME_CONFIG.VIEWPORT_HEIGHT / 2;
    const { gain, pan } = spatialMix(x, y, cx, cy);
    if (gain <= 0) return;
    soundManager.play(sound, volume * gain, { bus, pan, rate });
  }

  // Per-hero ability voice at the caster's position.
  playAbilityVoice(entity: Entity, slot: 'q' | 'w' | 'e' | 'r', volume: number = 0.6) {
    const v = abilityVoice(entity.heroId, slot);
    this.playSoundAt(`ability${slot.toUpperCase()}`, entity.pos.x, entity.pos.y, volume * v.vol, 'sfx', v.rate);
  }

  constructor() {
    this.pathfinder = new Pathfinder(100); // 100x100 grid cells
    this.combatManager = new CombatManager();
    this.statusEffectController = new StatusEffectController();
    this.economySystem = new EconomySystem();
    this.shopSystem = new ShopSystem();
  }

  on(event: string, listener: (data: any) => void) {
    if (!this.listeners.has(event)) {
      this.listeners.set(event, new Set());
    }
    this.listeners.get(event)!.add(listener);
    return () => this.off(event, listener);
  }

  off(event: string, listener: (data: any) => void) {
    this.listeners.get(event)?.delete(listener);
  }

  emit(event: string, data: any) {
    this.listeners.get(event)?.forEach(listener => listener(data));
  }

  init(playerHeroId: string, players?: {id: string, heroId: string, team: Team, skinId?: string, laneRole?: string}[], enemyHeroId?: string, opts?: { startingGold?: number }) {
    this.startingGold = opts?.startingGold ?? 500;
    this.gameStartTime = Date.now();
    this.gameState = GameState.IN_GAME;
    this.winningTeam = null;
    this.gameOverAt = 0;
    this.towersDestroyed = { [Team.BLUE]: 0, [Team.RED]: 0, [Team.NEUTRAL]: 0 };
    this.destroyedInhibitors = new Set();
    this.superMinionBuffs = { [Team.BLUE]: false, [Team.RED]: false, [Team.NEUTRAL]: false };
    this.firstBloodDone = false;
    this.killStreaks = new Map();
    this.lastNexusWarn = { [Team.BLUE]: 0, [Team.RED]: 0, [Team.NEUTRAL]: 0 };
    this.pings = [];
    this.comboState = new Map();
    this.wards = [];
    this.bossIntroShown = false;
    this.lastBossAggroWarn = 0;
    this.activeEvent = null;
    this.entities.clear();
    this.aiControllers.clear();
    this.lastUpdate = Date.now();
    this.projectiles = [];
    this.gold = { [Team.BLUE]: 0, [Team.RED]: 0, [Team.NEUTRAL]: 0 };
    this.goldGainMultiplier = { 
      [Team.BLUE]: this.gameMode === GameMode.BLITZ ? 2 : 1, 
      [Team.RED]: this.gameMode === GameMode.BLITZ ? 2 : 1, 
      [Team.NEUTRAL]: 1 
    };
    this.pathfinder.reset();
    this.combatManager.init(this);
    this.economySystem.onLevelUp = (e) => this.handleLevelUp(e);
    this.statusEffectController.init();
    this.lastEventTime = Date.now();
    this.activeEvent = null;
    
    // Generate Map
    this.lanes = MapGenerator.generateLanes();
    const terrain = MapGenerator.generateTerrain();
    terrain.forEach(t => {
      this.entities.set(t.id, t);
      this.pathfinder.markObstacle(t.pos, t.radius);
    });

    this.monsterCamps = MapGenerator.generateMonsterCamps();
    this.monsterCamps.forEach(camp => {
      this.spawnCamp(camp);
    });

    if (players && players.length > 0) {
      players.forEach(p => {
        const hero = HEROES.find(h => h.id === p.heroId) || HEROES[0];
        const heroAbilities = getHeroAbilities(hero.id);
        const isBlue = p.team === Team.BLUE;
        
        const playerEntity: Entity = {
          id: p.id,
          type: EntityType.CHAMPION,
          heroId: hero.id,
          skinId: p.skinId,
          laneRole: p.laneRole,
          team: p.team,
          pos: { 
            x: isBlue ? 200 : GAME_CONFIG.MAP_WIDTH - 200, 
            y: GAME_CONFIG.MAP_HEIGHT / 2 + (Math.random() * 200 - 100)
          },
          radius: 25,
          health: hero.stats.health,
          maxHealth: hero.stats.health,
          mana: hero.stats.mana,
          maxMana: hero.stats.mana,
          gold: this.startingGold,
          speed: hero.stats.speed,
          attackRange: hero.stats.attackRange,
          attackDamage: hero.stats.attackDamage,
          attackSpeed: hero.stats.attackSpeed,
          resistance: hero.stats.resistance,
          lastAttackTime: 0,
          isDead: false,
          shield: 0,
          maxShield: 0,
          visionRange: 800,
          isVisible: true,
          rotationSpeed: 0,
          isMoving: false,
          stoppingDistance: 0,
          isStunned: false,
          isRooted: false,
          isCasting: false,
          animationState: AnimationState.IDLE,
          items: [],
          activeBuffs: [],
          activeStatusEffects: [],
          level: 1,
          xp: 0,
          skillPoints: 1,
          kills: 0,
          deaths: 0,
          assists: 0,
          totalGoldEarned: this.startingGold,
          abilities: {
            passive: { data: { id: 'passive', name: 'Passive', description: '', slot: AbilitySlot.PASSIVE, type: AbilityType.SELF, castTime: 0, cooldown: 0, manaCost: 0, range: 0, baseValue: 0, valuePerLevel: 0 }, level: 1, maxLevel: 1, lastUsed: 0, isCasting: false },
            q: { data: heroAbilities.q, level: 0, maxLevel: 5, lastUsed: 0, isCasting: false },
            w: { data: heroAbilities.w, level: 0, maxLevel: 5, lastUsed: 0, isCasting: false },
            e: { data: heroAbilities.e, level: 0, maxLevel: 5, lastUsed: 0, isCasting: false },
            r: { data: heroAbilities.r, level: 0, maxLevel: 3, lastUsed: 0, isCasting: false }
          }
        };
        this.entities.set(playerEntity.id, playerEntity);
        
        if (!this.multiplayer && p.id !== this.playerID) {
          this.aiControllers.set(playerEntity.id, new AIChampionController(this, playerEntity.id));
        }
      });
    } else {
      // Create Single Player
      const hero = HEROES.find(h => h.id === playerHeroId) || HEROES[0];
      const heroAbilities = getHeroAbilities(hero.id);

      const player: Entity = {
        id: this.playerID,
        type: EntityType.CHAMPION,
        heroId: hero.id,
        team: Team.BLUE,
        pos: { x: 200, y: GAME_CONFIG.MAP_HEIGHT / 2 },
        radius: 25,
        health: hero.stats.health,
        maxHealth: hero.stats.health,
        mana: hero.stats.mana,
        maxMana: hero.stats.mana,
        gold: this.startingGold,
        speed: hero.stats.speed,
        attackRange: hero.stats.attackRange,
        attackDamage: hero.stats.attackDamage,
        attackSpeed: hero.stats.attackSpeed,
        resistance: hero.stats.resistance,
        lastAttackTime: 0,
        isDead: false,
        shield: 0,
        maxShield: 0,
        visionRange: 800,
        isVisible: true,
        rotationSpeed: 0,
        isMoving: false,
        stoppingDistance: 0,
        isStunned: false,
        isRooted: false,
        isCasting: false,
        animationState: AnimationState.IDLE,
        items: [],
        activeBuffs: [],
        activeStatusEffects: [],
        level: 1,
        xp: 0,
        skillPoints: 1,
        kills: 0,
        deaths: 0,
        assists: 0,
        totalGoldEarned: this.startingGold,
        abilities: {
          passive: { data: { id: 'passive', name: 'Passive', description: '', slot: AbilitySlot.PASSIVE, type: AbilityType.SELF, castTime: 0, cooldown: 0, manaCost: 0, range: 0, baseValue: 0, valuePerLevel: 0 }, level: 1, maxLevel: 1, lastUsed: 0, isCasting: false },
          q: { data: heroAbilities.q, level: 0, maxLevel: 5, lastUsed: 0, isCasting: false },
          w: { data: heroAbilities.w, level: 0, maxLevel: 5, lastUsed: 0, isCasting: false },
          e: { data: heroAbilities.e, level: 0, maxLevel: 5, lastUsed: 0, isCasting: false },
          r: { data: heroAbilities.r, level: 0, maxLevel: 3, lastUsed: 0, isCasting: false }
        }
      };
      this.entities.set(player.id, player);
    }

    // Create Blue Nexus
    const blueNexus = {
      id: 'blue-nexus',
      type: EntityType.NEXUS,
      team: Team.BLUE,
      pos: { x: 100, y: GAME_CONFIG.MAP_HEIGHT / 2 },
      radius: 80,
      health: 3000,
      maxHealth: 3000,
      speed: 0,
      attackRange: 0,
      attackDamage: 0,
      attackSpeed: 0,
      lastAttackTime: 0,
      isDead: false,
      shield: 0,
      maxShield: 0,
      visionRange: 800,
      isVisible: true,
      rotationSpeed: 0,
      isMoving: false,
      stoppingDistance: 0,
      isStunned: false,
      isRooted: false,
      isCasting: false,
      items: [],
      activeBuffs: [],
      activeStatusEffects: [],
      level: 1,
      xp: 0,
      gold: 0,
      kills: 0,
      deaths: 0,
      assists: 0,
      totalGoldEarned: 0,
      skillPoints: 0
    };
    this.entities.set('blue-nexus', blueNexus);
    this.pathfinder.markObstacle(blueNexus.pos, blueNexus.radius);

    // Create Red Nexus
    const redNexus = {
      id: 'red-nexus',
      type: EntityType.NEXUS,
      team: Team.RED,
      pos: { x: GAME_CONFIG.MAP_WIDTH - 100, y: GAME_CONFIG.MAP_HEIGHT / 2 },
      radius: 80,
      health: 3000,
      maxHealth: 3000,
      speed: 0,
      attackRange: 0,
      attackDamage: 0,
      attackSpeed: 0,
      lastAttackTime: 0,
      isDead: false,
      shield: 0,
      maxShield: 0,
      visionRange: 800,
      isVisible: false,
      rotationSpeed: 0,
      isMoving: false,
      stoppingDistance: 0,
      isStunned: false,
      isRooted: false,
      isCasting: false,
      items: [],
      activeBuffs: [],
      activeStatusEffects: [],
      level: 1,
      xp: 0,
      gold: 0,
      kills: 0,
      deaths: 0,
      assists: 0,
      totalGoldEarned: 0,
      skillPoints: 0
    };
    this.entities.set('red-nexus', redNexus);
    this.pathfinder.markObstacle(redNexus.pos, redNexus.radius);

    // Practice-mode sparring bot only: when a players roster is given, every
    // champion comes from that roster (multiplayer) and no bot spawns — it
    // used to leak in as an idle extra RED body (farmable, summary-polluting).
    // Keyed on the roster (same condition as the init branch above), not the
    // multiplayer flag, so headless practice inits keep their bot. See D5.
    if (!players || players.length === 0) {
    // Create Enemy Champion (pre-rolled by the draft when provided)
    const enemyHero = HEROES.find(h => h.id === enemyHeroId) ?? HEROES[Math.floor(Math.random() * HEROES.length)];
    const enemyAbilities = getHeroAbilities(enemyHero.id);
    const enemyChampId = 'enemy-champ';
    this.entities.set(enemyChampId, {
      id: enemyChampId,
      type: EntityType.CHAMPION,
      heroId: enemyHero.id,
      team: Team.RED,
      pos: { x: GAME_CONFIG.MAP_WIDTH - 300, y: GAME_CONFIG.MAP_HEIGHT / 2 },
      radius: 25,
      health: enemyHero.stats.health,
      maxHealth: enemyHero.stats.health,
      mana: enemyHero.stats.mana,
      maxMana: enemyHero.stats.mana,
      gold: this.startingGold,
      speed: enemyHero.stats.speed,
      attackRange: enemyHero.stats.attackRange,
      attackDamage: enemyHero.stats.attackDamage,
      attackSpeed: enemyHero.stats.attackSpeed,
      resistance: enemyHero.stats.resistance,
      lastAttackTime: 0,
      isDead: false,
      shield: 0,
      maxShield: 0,
      visionRange: 800,
      isVisible: false,
      rotationSpeed: 0,
      isMoving: false,
      stoppingDistance: 0,
      isStunned: false,
      isRooted: false,
      isCasting: false,
      animationState: AnimationState.IDLE,
      items: [],
      activeBuffs: [],
      activeStatusEffects: [],
      level: 1,
      xp: 0,
      skillPoints: 1,
      kills: 0,
      deaths: 0,
      assists: 0,
      totalGoldEarned: this.startingGold,
      abilities: {
        passive: { data: { id: 'passive', name: 'Passive', description: '', slot: AbilitySlot.PASSIVE, type: AbilityType.SELF, castTime: 0, cooldown: 0, manaCost: 0, range: 0, baseValue: 0, valuePerLevel: 0 }, level: 1, maxLevel: 1, lastUsed: 0, isCasting: false },
        q: { data: enemyAbilities.q, level: 1, maxLevel: 5, lastUsed: 0, isCasting: false },
        w: { data: enemyAbilities.w, level: 1, maxLevel: 5, lastUsed: 0, isCasting: false },
        e: { data: enemyAbilities.e, level: 1, maxLevel: 5, lastUsed: 0, isCasting: false },
        r: { data: enemyAbilities.r, level: 1, maxLevel: 3, lastUsed: 0, isCasting: false }
      }
    });
    this.aiControllers.set(enemyChampId, new AIChampionController(this, enemyChampId));
    } // end practice-bot guard

    // Create Towers
    this.spawnTower(Team.BLUE, { x: 800, y: GAME_CONFIG.MAP_HEIGHT / 2 });
    this.spawnTower(Team.RED, { x: GAME_CONFIG.MAP_WIDTH - 800, y: GAME_CONFIG.MAP_HEIGHT / 2 });
    
    // Create Inhibitors
    this.spawnInhibitor(Team.BLUE, { x: 400, y: GAME_CONFIG.MAP_HEIGHT / 2 });
    this.spawnInhibitor(Team.RED, { x: GAME_CONFIG.MAP_WIDTH - 400, y: GAME_CONFIG.MAP_HEIGHT / 2 });
    
    // Initial Minion Spawn
    this.spawnMinions();
    this.playSound('minionSpawn', 0.5);
  }

  spawnTower(team: Team, pos: Vector2D) {
    const id = `tower-${team}-${Math.random()}`;
    const radius = 50;
    this.entities.set(id, {
      id,
      type: EntityType.TOWER,
      team,
      pos,
      radius,
      health: 2000,
      maxHealth: 2000,
      speed: 0,
      attackRange: GAME_CONFIG.TOWER_RANGE,
      attackDamage: GAME_CONFIG.TOWER_DAMAGE,
      attackSpeed: 1,
      lastAttackTime: 0,
      isDead: false,
      shield: 0,
      maxShield: 0,
      visionRange: 700,
      isVisible: team === Team.BLUE,
      rotationSpeed: 0,
      isMoving: false,
      stoppingDistance: 0,
      isStunned: false,
      isRooted: false,
      isCasting: false,
      items: [],
      activeBuffs: [],
      activeStatusEffects: [],
      level: 1,
      xp: 0,
      gold: 0,
      kills: 0,
      deaths: 0,
      assists: 0,
      totalGoldEarned: 0,
      skillPoints: 0
    });
    this.pathfinder.markObstacle(pos, radius);
  }

  spawnInhibitor(team: Team, pos: Vector2D) {
    const id = `inhibitor-${team}-${Math.random()}`;
    const radius = 60;
    this.entities.set(id, {
      id,
      type: EntityType.INHIBITOR,
      team,
      pos,
      radius,
      health: 4000,
      maxHealth: 4000,
      speed: 0,
      attackRange: 0,
      attackDamage: 0,
      attackSpeed: 0,
      lastAttackTime: 0,
      isDead: false,
      shield: 0,
      maxShield: 0,
      visionRange: 500,
      isVisible: team === Team.BLUE,
      rotationSpeed: 0,
      isMoving: false,
      stoppingDistance: 0,
      isStunned: false,
      isRooted: false,
      isCasting: false,
      items: [],
      activeBuffs: [],
      activeStatusEffects: [],
      level: 1,
      xp: 0,
      gold: 0,
      kills: 0,
      deaths: 0,
      assists: 0,
      totalGoldEarned: 0,
      skillPoints: 0
    });
    this.pathfinder.markObstacle(pos, radius);
  }



  spawnCamp(camp: MonsterCamp) {
    camp.isDead = false;
    camp.monsterIds = [];

    if (camp.type === 'SMALL') {
      for (let i = 0; i < 3; i++) {
        const offset = { x: (i - 1) * 30, y: (i - 1) * 30 };
        const id = this.createMonster(camp.pos.x + offset.x, camp.pos.y + offset.y, 'SMALL', camp.id);
        camp.monsterIds.push(id);
      }
    } else if (camp.type === 'LARGE') {
      const id = this.createMonster(camp.pos.x, camp.pos.y, 'LARGE', camp.id);
      camp.monsterIds.push(id);
    } else if (camp.type === 'ELITE') {
      const id = this.createMonster(camp.pos.x, camp.pos.y, 'ELITE', camp.id);
      camp.monsterIds.push(id);
      for (let i = 0; i < JUNGLE.ELITE.guards; i++) {
        const offset = { x: (i === 0 ? -1 : 1) * 60, y: 40 };
        camp.monsterIds.push(this.createMonster(camp.pos.x + offset.x, camp.pos.y + offset.y, 'SMALL', camp.id));
      }
    } else if (camp.type === 'BOSS') {
      const id = this.createMonster(camp.pos.x, camp.pos.y, 'BOSS', camp.id);
      camp.monsterIds.push(id);
    }
  }

  createMonster(x: number, y: number, type: 'SMALL' | 'LARGE' | 'ELITE' | 'BOSS', campId: string): string {
    const id = `monster-${campId}-${Math.random()}`;
    const camp = this.monsterCamps.find(c => c.id === campId);
    const stats = {
      SMALL: { health: 300, damage: 20, gold: 30, xp: 50, radius: 20 },
      LARGE: { health: 800, damage: 45, gold: 100, xp: 150, radius: 35 },
      ELITE: {
        health: JUNGLE.ELITE.health, damage: JUNGLE.ELITE.damage,
        gold: JUNGLE.ELITE.gold, xp: JUNGLE.ELITE.xp, radius: JUNGLE.ELITE.radius,
      },
      BOSS: { health: 5000, damage: 120, gold: 500, xp: 1000, radius: 60 }
    }[type];

    const monster: Entity = {
      id,
      type: type === 'BOSS' ? EntityType.BOSS : EntityType.MONSTER,
      team: Team.NEUTRAL,
      pos: { x, y },
      radius: stats.radius,
      health: stats.health,
      maxHealth: stats.health,
      homePos: camp ? { ...camp.pos } : { x, y },
      grantsBuff: type === 'ELITE' ? camp?.buff : undefined,
      bossPhase: type === 'BOSS' ? 1 : undefined,
      bossSlamAt: type === 'BOSS' ? 0 : undefined,
      speed: type === 'BOSS' ? 2 : type === 'ELITE' ? 2.5 : 3,
      attackRange: type === 'BOSS' ? 150 : type === 'ELITE' ? JUNGLE.ELITE.attackRange : 80,
      attackDamage: stats.damage,
      attackSpeed: 1,
      lastAttackTime: 0,
      isDead: false,
      shield: 0,
      maxShield: 0,
      gold: 0,
      goldReward: stats.gold,
      xpReward: stats.xp,
      level: 1,
      xp: 0,
      kills: 0,
      deaths: 0,
      assists: 0,
      totalGoldEarned: 0,
      skillPoints: 0,
      items: [],
      activeBuffs: [],
      activeStatusEffects: [],
      rotationSpeed: 0,
      isMoving: false,
      stoppingDistance: 0,
      isStunned: false,
      isRooted: false,
      isCasting: false,
      isVisible: true,
      visionRange: 400
    };

    this.entities.set(id, monster);
    return id;
  }

  updateMonsterAI(monster: Entity, now: number) {
    if (monster.isDead) return;
    if (monster.isStunned || monster.isAirborne) return;

    // Monsters stay at their camp unless provoked; dragged too far, they
    // leash home and reset (full heal on arrival, no re-aggro mid-return).
    const home = monster.homePos ?? monster.pos;
    if (getDistance(monster.pos, home) > JUNGLE.LEASH_MAX) monster.leashing = true;
    if (monster.leashing) {
      monster.target = undefined;
      if (getDistance(monster.pos, home) < 60) {
        monster.health = monster.maxHealth;
        monster.lastAttackerId = undefined;
        monster.leashing = false;
      } else {
        this.moveEntity(monster, home);
      }
      return;
    }

    const vision = monster.visionRange || 400;
    // Cheap per-tick validation; the full scan runs on schedule below.
    // Aggro is measured from home so kiting out of the camp drops combat.
    let nearestEnemy = monster.target ? this.entities.get(monster.target) ?? null : null;
    if (nearestEnemy) {
      if (nearestEnemy.isDead || nearestEnemy.team === Team.NEUTRAL ||
        nearestEnemy.type !== EntityType.CHAMPION ||
        getDistance(monster.pos, nearestEnemy.pos) > vision ||
        getDistance(home, nearestEnemy.pos) > JUNGLE.LEASH_AGGRO) {
        monster.target = undefined;
        nearestEnemy = null;
      }
    }
    if (monster.aiNextScan === undefined) {
      let h = 0;
      for (let i = 0; i < monster.id.length; i++) h = (h * 31 + monster.id.charCodeAt(i)) >>> 0;
      monster.aiNextScan = now + (h % 300);
    }
    if (!nearestEnemy && now >= monster.aiNextScan) {
      monster.aiNextScan = now + 300;
      let minDist = vision;
      for (const other of this.entities.values()) {
        if (other.team !== Team.NEUTRAL && !other.isDead && other.type === EntityType.CHAMPION) {
          const dist = getDistance(monster.pos, other.pos);
          if (dist < minDist && getDistance(home, other.pos) <= JUNGLE.LEASH_AGGRO) {
            minDist = dist;
            nearestEnemy = other;
          }
        }
      }
    }

    if (nearestEnemy) {
      const hadTarget = !!monster.target;
      monster.target = nearestEnemy.id;
      if (!hadTarget && monster.type === EntityType.BOSS) this.onBossAggro(monster, now);
      const minDist = getDistance(monster.pos, nearestEnemy.pos);
      if (minDist < monster.attackRange) {
        if (now - monster.lastAttackTime > 1000 / monster.attackSpeed) {
          this.fireProjectile(monster, nearestEnemy, monster.attackDamage);
          monster.lastAttackTime = now;
        }
      } else {
        this.moveEntity(monster, nearestEnemy.pos);
      }
      if (monster.type === EntityType.BOSS) this.updateBossFight(monster, now);
    } else {
      // Drift home when idle away from camp, then hold position.
      if (getDistance(monster.pos, home) > 40) {
        this.moveEntity(monster, home);
      }
      monster.target = undefined;
    }
  }

  // Boss phases: P1 basics, P2+P3 slam AoE (faster in P3), P3 enrage.
  private updateBossFight(boss: Entity, now: number) {
    const frac = boss.health / boss.maxHealth;
    const phase = frac > 0.66 ? 1 : frac > 0.33 ? 2 : 3;
    if (phase !== (boss.bossPhase ?? 1)) {
      boss.bossPhase = phase;
      this.playSoundAt('abilityR', boss.pos.x, boss.pos.y, 0.4);
      if (phase === 3) {
        boss.attackSpeed *= JUNGLE.BOSS.ENRAGE_AS_MULT;
        this.emit('message', { text: 'THE RIFT TITAN IS ENRAGED!', type: 'warning' });
      } else {
        this.emit('message', { text: `Rift Titan — phase ${phase}!`, type: 'warning' });
      }
    }
    if (phase >= 2 && now >= (boss.bossSlamAt || 0)) {
      boss.bossSlamAt = now + (phase >= 3 ? JUNGLE.BOSS.SLAM_CD_P3 : JUNGLE.BOSS.SLAM_CD_P2);
      this.playSoundAt('hit', boss.pos.x, boss.pos.y, 0.5);
      this.dealAoEDamage(boss, boss.pos, JUNGLE.BOSS.SLAM_RADIUS, JUNGLE.BOSS.SLAM_DAMAGE);
    }
  }

  private lastBossAggroWarn = 0;
  private bossIntroShown = false;

  private onBossAggro(boss: Entity, now: number) {
    // Cinematic intro fires once per match; the warning may repeat.
    if (!this.bossIntroShown) {
      this.bossIntroShown = true;
      this.emit('boss_intro', { bossId: boss.id, position: { ...boss.pos } });
    }
    this.playSoundAt('abilityR', boss.pos.x, boss.pos.y, 0.5);
    if (now - this.lastBossAggroWarn < JUNGLE.BOSS.AGGRO_WARN_MS) return;
    this.lastBossAggroWarn = now;
    const target = boss.target ? this.entities.get(boss.target) : undefined;
    const side = target && target.team !== Team.NEUTRAL ? target.team : null;
    this.emit('message', {
      text: side === Team.BLUE ? 'Your team engaged the Rift Titan!' : side === Team.RED ? 'ENEMY team engaged the Rift Titan!' : 'The Rift Titan is under attack!',
      type: 'warning',
    });
  }

  spawnMinions() {
    const lanes = ['top', 'mid', 'bottom'];
    lanes.forEach(lane => {
      for (let i = 0; i < 3; i++) {
        this.createMinion(Team.BLUE, lane, MinionType.MELEE, i);
        this.createMinion(Team.RED, lane, MinionType.MELEE, i);
      }
      this.createMinion(Team.BLUE, lane, MinionType.RANGED, 3);
      this.createMinion(Team.RED, lane, MinionType.RANGED, 3);
    });
  }

  // Nexus shield (single source of truth): a Nexus is invulnerable
  // while ANY same-team tower or inhibitor stands. Every damage path
  // (melee, projectile, AoE) must consult this — see D5 report.
  isNexusShielded(target: Entity): boolean {
    if (target.type !== EntityType.NEXUS) return false;
    for (const e of this.entities.values()) {
      if (!e.isDead && e.team === target.team &&
        (e.type === EntityType.TOWER || e.type === EntityType.INHIBITOR)) return true;
    }
    return false;
  }

  checkGameEnd() {
    if (this.gameState !== GameState.IN_GAME) return;

    const blueNexus = Array.from(this.entities.values()).find(e => e.type === EntityType.NEXUS && e.team === Team.BLUE);
    const redNexus = Array.from(this.entities.values()).find(e => e.type === EntityType.NEXUS && e.team === Team.RED);

    // End Game if a Nexus is dead. One-shot: the IN_GAME guard above makes
    // a second call a no-op, and update() freezes right after the flip.
    if (blueNexus && blueNexus.isDead) {
      this.finishMatch(Team.RED, GameState.DEFEAT);
    } else if (redNexus && redNexus.isDead) {
      this.finishMatch(Team.BLUE, GameState.VICTORY);
    }
  }

  private finishMatch(winner: Team, state: GameState) {
    this.gameState = state;
    this.winningTeam = winner;
    this.gameOverAt = Date.now();
    this.emit('game_over', {
      winner,
      gameState: state,
      summary: this.getMatchSummary(),
    });
  }

  // Frozen-safe match summary (plain JSON data for UI and server broadcast).
  getMatchSummary() {
    const champions = Array.from(this.entities.values()).filter(e => e.type === EntityType.CHAMPION);
    const teamKills = (team: Team) => champions.filter(c => c.team === team).reduce((s, c) => s + c.kills, 0);
    const teamDeaths = (team: Team) => champions.filter(c => c.team === team).reduce((s, c) => s + c.deaths, 0);
    const teamAssists = (team: Team) => champions.filter(c => c.team === team).reduce((s, c) => s + c.assists, 0);
    return {
      winner: this.winningTeam,
      gameState: this.gameState,
      durationMs: (this.gameOverAt || Date.now()) - this.gameStartTime,
      blueKills: teamKills(Team.BLUE),
      redKills: teamKills(Team.RED),
      blueDeaths: teamDeaths(Team.BLUE),
      redDeaths: teamDeaths(Team.RED),
      blueAssists: teamAssists(Team.BLUE),
      redAssists: teamAssists(Team.RED),
      blueTowersLost: this.towersDestroyed[Team.BLUE],
      redTowersLost: this.towersDestroyed[Team.RED],
      champions: champions.map(c => ({
        id: c.id,
        heroId: c.heroId,
        team: c.team,
        kills: c.kills,
        deaths: c.deaths,
        assists: c.assists,
        level: c.level,
        gold: c.totalGoldEarned,
      })),
    };
  }

  // ---- Rewards, announcements, streaks, pings, respawn query (HUD support) ----

  private killGoldReward(entity: Entity): number {
    if (entity.type === EntityType.MINION) return 20;
    if (entity.type === EntityType.CHAMPION) return 300;
    if (entity.type === EntityType.TOWER) return 500;
    if (entity.type === EntityType.MONSTER) return entity.goldReward || 30;
    if (entity.type === EntityType.BOSS) return entity.goldReward || 500;
    return 0;
  }

  // Single-payout kill rewards shared by the projectile and AoE paths.
  private grantKillRewards(killer: Entity | null | undefined, victim: Entity) {
    const gold = this.killGoldReward(victim);
    const xp = xpForKill(victim);
    if (killer && killer.type === EntityType.CHAMPION) {
      if (gold > 0) this.economySystem.grantGold(killer, gold * this.goldGainMultiplier[killer.team]);
      if (xp > 0) this.economySystem.grantXP(killer, xp);
      // Elite jungle buffs go to the killer.
      if (victim.grantsBuff === 'RED') {
        this.applyBuff(killer, BuffType.RED_BUFF, JUNGLE.BUFFS.DURATION_MS);
        this.emit('message', { text: 'RED FURY claimed! (+damage, attacks slow)', type: 'success', targetId: killer.id });
      } else if (victim.grantsBuff === 'BLUE') {
        this.applyBuff(killer, BuffType.BLUE_BUFF, JUNGLE.BUFFS.DURATION_MS);
        this.emit('message', { text: 'BLUE ESSENCE claimed! (+mana, faster spells)', type: 'success', targetId: killer.id });
      }
      // Boss empowers the killer's whole team.
      if (victim.type === EntityType.BOSS) this.onBossSlain(killer);
    }
    // Tower takedown: surviving teammates share objective XP.
    if (victim.type === EntityType.TOWER && killer) {
      for (const e of this.entities.values()) {
        if (e.type === EntityType.CHAMPION && e.team === killer.team && e.id !== killer.id && !e.isDead) {
          this.economySystem.grantXP(e, PROGRESSION.XP.TOWER_TEAM);
        }
      }
    }
  }

  // ---- Central damage pipeline (single calculation order) ----
  // Crit -> armor/MR -> block -> shield. One bonus can never apply twice.

  resolveHit(
    src: Entity | undefined,
    target: Entity,
    base: number,
    dtype: DamageType,
    allowCrit: boolean,
    evadable: boolean,
    now: number = Date.now(),
  ): { damage: number; crit: boolean; blocked: boolean; dodged: boolean } {
    // Dodge: projectiles phase through (AoE is never evadable).
    if (evadable && target.dodgeEvadeUntil && now < target.dodgeEvadeUntil) {
      return { damage: 0, crit: false, blocked: false, dodged: true };
    }
    let damage = base;
    let crit = false;
    if (allowCrit && src && src.type === EntityType.CHAMPION && !src.isDead) {
      const cc = Math.min(Math.max(src.critChance || 0, 0), 1);
      if (cc > 0 && Math.random() < cc) {
        damage *= COMBAT.CRIT_BASE_MULT + (src.critDamage || 0);
        crit = true;
      }
    }
    if (dtype === DamageType.PHYSICAL) {
      const armor = Math.max(target.armor || 0, 0);
      if (armor > 0) damage *= 100 / (100 + armor);
    } else if (dtype === DamageType.MAGICAL) {
      const mr = Math.max(target.magicResistance || 0, 0);
      if (mr > 0) damage *= 100 / (100 + mr);
    }
    let blocked = false;
    if (target.blockUntil && now < target.blockUntil && (target.blockAmount || 0) > 0) {
      damage *= 1 - Math.min(0.9, target.blockAmount || 0);
      blocked = true;
    }
    if (target.shieldEndTime && target.shieldEndTime > now) {
      damage *= 0.5;
    }
    return { damage, crit, blocked, dodged: false };
  }

  // ---- Combo tracker (per-hero signature sequences) ----

  private recordComboAction(source: Entity, action: ComboAction, targetId?: string) {
    if (source.isDead || this.gameState !== GameState.IN_GAME) return;
    const def = comboForHero(source.heroId);
    if (!def) return;
    const now = Date.now();
    let st = this.comboState.get(source.id);
    if (!st) {
      st = { seq: [], target: undefined };
      this.comboState.set(source.id, st);
    }
    // Lost or dead target breaks the chain.
    if (st.target) {
      const t = this.entities.get(st.target);
      if (!t || t.isDead) {
        st.seq = [];
        st.target = undefined;
      }
    }
    if (action === 'BASIC' && targetId) {
      if (st.target && st.target !== targetId) st.seq = [];
      st.target = targetId;
    }
    st.seq = st.seq.filter((s) => now - s.t <= def.windowMs);
    st.seq.push({ a: action, t: now });
    if (st.seq.length > def.sequence.length) st.seq = st.seq.slice(-def.sequence.length);
    const tail = st.seq.map((s) => s.a);
    if (tail.length === def.sequence.length && tail.every((a, i) => a === def.sequence[i])) {
      st.seq = [];
      const target = st.target ? this.entities.get(st.target) : undefined;
      if (target && !target.isDead) {
        this.fireProjectile(source, target, def.bonusDamage, DamageType.TRUE);
        this.emit('message', { text: `COMBO: ${def.name}! +${def.bonusDamage}`, type: 'success', targetId: source.id });
        this.playSoundAt('abilityR', target.pos.x, target.pos.y, 0.35, 'voice');
      }
    }
  }

  // ---- Dodge (dash + brief projectile phase) ----

  dodge(): boolean {
    const player = this.entities.get(this.playerID);
    if (!player) return false;
    return this.dodgeFor(player, this.mousePos.x, this.mousePos.y);
  }

  dodgeFor(player: Entity, tx: number, ty: number, now: number = Date.now()): boolean {
    if (this.gameState !== GameState.IN_GAME) return false;
    if (player.isDead || player.type !== EntityType.CHAMPION) return false;
    if (now < (player.dodgeReadyAt || 0)) return false;
    if (player.isStunned || player.isRooted || player.isAirborne) return false;
    if (!Number.isFinite(tx) || !Number.isFinite(ty)) return false;
    const dx = tx - player.pos.x;
    const dy = ty - player.pos.y;
    const len = Math.hypot(dx, dy);
    if (len < 1) return false;
    const d = COMBAT.DODGE.DISTANCE;
    player.pos.x = Math.max(player.radius, Math.min(GAME_CONFIG.MAP_WIDTH - player.radius, player.pos.x + (dx / len) * d));
    player.pos.y = Math.max(player.radius, Math.min(GAME_CONFIG.MAP_HEIGHT - player.radius, player.pos.y + (dy / len) * d));
    player.dodgeReadyAt = now + COMBAT.DODGE.COOLDOWN_MS;
    player.dodgeEvadeUntil = now + COMBAT.DODGE.EVADE_MS;
    this.playSound('abilityE', 0.5);
    return true;
  }

  // ---- Vision wards ----

  placeWard(): boolean {
    const player = this.entities.get(this.playerID);
    if (!player) return false;
    return this.placeWardFor(player, this.mousePos.x, this.mousePos.y);
  }

  placeWardFor(player: Entity, x: number, y: number, now: number = Date.now()): boolean {
    if (this.gameState !== GameState.IN_GAME) return false;
    if (player.isDead || player.type !== EntityType.CHAMPION) return false;
    if (now < (player.wardReadyAt || 0)) return false;
    if (!Number.isFinite(x) || !Number.isFinite(y)) return false;
    if (getDistance(player.pos, { x, y }) > JUNGLE.WARD.RANGE) return false;
    const cx = Math.max(0, Math.min(GAME_CONFIG.MAP_WIDTH, x));
    const cy = Math.max(0, Math.min(GAME_CONFIG.MAP_HEIGHT, y));
    // Cap per team: oldest ward fizzles.
    const teamWards = this.wards.filter(w => w.team === player.team);
    if (teamWards.length >= JUNGLE.WARD.MAX_PER_TEAM) {
      teamWards.sort((a, b) => a.placedAt - b.placedAt);
      this.wards = this.wards.filter(w => w.id !== teamWards[0].id);
    }
    const ward: Ward = {
      id: `ward-${now}-${Math.random().toString(36).slice(2, 7)}`,
      x: cx, y: cy, team: player.team, fromId: player.id,
      placedAt: now, expiresAt: now + JUNGLE.WARD.DURATION_MS,
    };
    this.wards.push(ward);
    player.wardReadyAt = now + JUNGLE.WARD.COOLDOWN_MS;
    this.emit('ward', ward);
    this.playSound('abilityW', 0.3);
    return true;
  }

  private onBossSlain(killer: Entity) {
    for (const e of this.entities.values()) {
      if (e.type === EntityType.CHAMPION && e.team === killer.team) {
        this.applyBuff(e, BuffType.BOSS_BUFF, JUNGLE.BUFFS.BOSS_DURATION_MS);
      }
    }
    const winner = killer.team === Team.BLUE ? 'Blue' : 'Red';
    this.emit('message', { text: `RIFT BOSS SLAIN — ${winner} team empowered!`, type: 'success' });
    console.log(`Boss defeated! ${killer.team} team gains the Boss Buff!`);
  }

  private handleLevelUp(entity: Entity) {
    this.emit('level_up', {
      entityId: entity.id,
      level: entity.level,
      position: { ...entity.pos },
    });
    // Targeted at the owner's client (each client filters by its playerID).
    this.emit('message', {
      text: `LEVEL UP! Level ${entity.level} — skill point earned`,
      type: 'success',
      targetId: entity.id,
    });
    if (entity.id === this.playerID) {
      this.playSound('levelUp', 0.7, 'voice');
    }
  }

  announce(kind: AnnounceKind, extra: Partial<AnnounceEvent> = {}) {
    const event: AnnounceEvent = { kind, at: Date.now(), ...extra };
    this.emit('announce', event);
  }

  private onEntitySlain(victim: Entity, killer: Entity | undefined, now: number) {
    if (victim.type === EntityType.CHAMPION) {
      const s = this.killStreaks.get(victim.id);
      if (s) { s.spree = 0; s.multi = 0; }
      if (killer && killer.type === EntityType.CHAMPION && killer.id !== victim.id) {
        this.registerChampionKill(killer.id, victim.id, now);
      }
    } else if (victim.type === EntityType.TOWER) {
      this.announce('TOWER_DESTROYED', { team: victim.team, killerId: killer?.id, victimId: victim.id });
    }
  }

  private registerChampionKill(killerId: string, victimId: string, now: number) {
    if (!this.firstBloodDone) {
      this.firstBloodDone = true;
      this.announce('FIRST_BLOOD', { killerId, victimId });
    }
    let s = this.killStreaks.get(killerId);
    if (!s) {
      s = { multi: 0, multiAt: 0, spree: 0 };
      this.killStreaks.set(killerId, s);
    }
    s.multi = now - s.multiAt <= 10000 ? s.multi + 1 : 1;
    s.multiAt = now;
    s.spree += 1;
    if (s.multi === 2) this.announce('DOUBLE_KILL', { killerId, victimId });
    else if (s.multi >= 3) this.announce('TRIPLE_KILL', { killerId, victimId });
    else if (s.spree === 3) this.announce('KILLING_SPREE', { killerId, victimId });
  }

  private maybeWarnNexus(entity: Entity, now: number) {
    if (entity.type !== EntityType.NEXUS || entity.isDead) return;
    if (now - this.lastNexusWarn[entity.team] < 20000) return;
    this.lastNexusWarn[entity.team] = now;
    this.announce('NEXUS_UNDER_ATTACK', { team: entity.team, victimId: entity.id });
  }

  addPing(x: number, y: number, type: PingType, fromId: string) {
    if (!Object.values(PingType).includes(type)) return;
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    const cx = Math.max(0, Math.min(GAME_CONFIG.MAP_WIDTH, x));
    const cy = Math.max(0, Math.min(GAME_CONFIG.MAP_HEIGHT, y));
    const ping: Ping = {
      id: `ping-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      x: cx,
      y: cy,
      type,
      fromId,
      at: Date.now(),
    };
    const now = Date.now();
    this.pings = [...this.pings.filter((p) => now - p.at < GameEngine.PING_TTL_MS), ping].slice(-20);
    this.emit('ping', ping);
  }

  // Single source of truth for "when do I respawn" (both respawn systems).
  getRespawnRemaining(entity: Entity, now: number = Date.now()): number {
    if (!entity.isDead || entity.type !== EntityType.CHAMPION) return 0;
    if (entity.respawnTimer) return Math.max(0, (entity.respawnTimer - now) / 1000);
    if (entity.deathTime) {
      const gameTime = (now - this.gameStartTime) / 1000;
      let respawnDuration = 10;
      if (gameTime > 1200) respawnDuration = 40;
      else if (gameTime > 600) respawnDuration = 20;
      return Math.max(0, (entity.deathTime + respawnDuration * 1000 - now) / 1000);
    }
    return 0;
  }

  // ---- Buffs (snapshot apply once, remove exactly once on expiry) ----

  hasBuff(entity: Entity, type: BuffType, now: number = Date.now()): boolean {
    return (entity.activeBuffs ?? []).some(b => b.type === type && b.endTime > now);
  }

  applyBuff(champion: Entity, buffType: BuffType, duration: number) {
    if (champion.isDead) return;
    champion.activeBuffs = champion.activeBuffs ?? [];
    const now = Date.now();
    // Refresh, never stack: re-granting only extends the timer.
    const existing = champion.activeBuffs.find(b => b.type === buffType);
    if (existing) {
      existing.endTime = now + duration;
      return;
    }
    const granted: { ad?: number; as?: number; mana?: number } = {};
    if (buffType === BuffType.RED_BUFF) {
      granted.ad = champion.attackDamage * JUNGLE.BUFFS.RED_AD_PCT;
      champion.attackDamage += granted.ad;
    } else if (buffType === BuffType.BLUE_BUFF) {
      granted.mana = JUNGLE.BUFFS.BLUE_MANA;
      champion.maxMana = (champion.maxMana || 0) + granted.mana;
      champion.mana = Math.min(champion.maxMana, (champion.mana || 0) + granted.mana);
    } else if (buffType === BuffType.BOSS_BUFF) {
      granted.ad = champion.attackDamage * JUNGLE.BUFFS.BOSS_AD_PCT;
      granted.as = champion.attackSpeed * JUNGLE.BUFFS.BOSS_AS_PCT;
      champion.attackDamage += granted.ad;
      champion.attackSpeed += granted.as;
    }
    champion.activeBuffs.push({ type: buffType, endTime: now + duration, granted });
  }

  // Per-tick: expire buffs (removing the exact granted snapshot) and run
  // the Blue mana drip. Runs for every entity each tick, next to CC.
  deriveBuffs(entity: Entity, now: number, dt: number) {
    if (!entity.activeBuffs || entity.activeBuffs.length === 0) return;
    const kept = [];
    for (const b of entity.activeBuffs) {
      if (b.endTime <= now) {
        if (b.granted?.ad) entity.attackDamage -= b.granted.ad;
        if (b.granted?.as) entity.attackSpeed -= b.granted.as;
        if (b.granted?.mana) {
          entity.maxMana = Math.max(0, (entity.maxMana || 0) - b.granted.mana);
          entity.mana = Math.min(entity.mana || 0, entity.maxMana || 0);
        }
        continue;
      }
      kept.push(b);
    }
    entity.activeBuffs = kept;
    if (entity.type === EntityType.CHAMPION && this.hasBuff(entity, BuffType.BLUE_BUFF, now) && entity.mana !== undefined && entity.maxMana !== undefined) {
      entity.mana = Math.min(entity.maxMana, entity.mana + JUNGLE.BUFFS.BLUE_MANA_REGEN * dt);
    }
  }

  // Effective cooldown (items + Blue buff), capped at 40% reduction.
  cooldownOf(entity: Entity, baseCd: number): number {
    const cdr = Math.min(0.4, (entity.cooldownReduction || 0) + (this.hasBuff(entity, BuffType.BLUE_BUFF) ? JUNGLE.BUFFS.BLUE_CDR : 0));
    return baseCd * (1 - cdr) * (this.gameMode === GameMode.BLITZ ? 0.7 : 1);
  }

  // ---- Crowd control (single system; structures are immune) ----

  private static readonly CC_IMMUNE = new Set([EntityType.TOWER, EntityType.NEXUS, EntityType.INHIBITOR]);

  applyCC(target: Entity, type: StatusEffectType, durationMs: number, intensity: number = 0, now: number = Date.now()) {
    if (target.isDead || GameEngine.CC_IMMUNE.has(target.type) || durationMs <= 0) return;
    target.activeStatusEffects = target.activeStatusEffects ?? [];
    // Refresh, never stack: one entry per type, strongest slow wins.
    const existing = target.activeStatusEffects.find(e => e.type === type);
    if (existing) {
      existing.endTime = now + durationMs;
      existing.intensity = Math.max(existing.intensity, intensity);
      existing.duration = durationMs;
    } else {
      target.activeStatusEffects.push({ type, duration: durationMs, endTime: now + durationMs, intensity });
    }
    this.deriveCCFlags(target, now);
  }

  // Prunes expired effects and derives the synced boolean flags. Runs for
  // every entity each tick (server-authoritative; clients read snapshots).
  deriveCCFlags(entity: Entity, now: number = Date.now()) {
    // Terrain doodads predate the status system and carry no list.
    entity.activeStatusEffects = (entity.activeStatusEffects ?? []).filter(e => e.endTime > now);
    const has = (t: StatusEffectType) => entity.activeStatusEffects.some(e => e.type === t);
    entity.isStunned = has(StatusEffectType.STUN);
    entity.isRooted = has(StatusEffectType.ROOT);
    entity.isSilenced = has(StatusEffectType.SILENCE);
    entity.isAirborne = has(StatusEffectType.AIRBORNE);
  }

  slowMultiplier(entity: Entity): number {
    let mult = 1;
    for (const e of entity.activeStatusEffects ?? []) {
      if (e.type === StatusEffectType.SLOW) mult = Math.min(mult, 1 - Math.max(0, Math.min(0.9, e.intensity)));
    }
    return mult;
  }

  // Full combat-state wipe (death, cleanse paths).
  clearCC(entity: Entity) {
    entity.activeStatusEffects = [];
    entity.isStunned = false;
    entity.isRooted = false;
    entity.isSilenced = false;
    entity.isAirborne = false;
    entity.stunEndTime = undefined;
    entity.rootEndTime = undefined;
    entity.silenceEndTime = undefined;
    entity.airborneEndTime = undefined;
    entity.blockUntil = undefined;
    entity.blockAmount = undefined;
    this.comboState.delete(entity.id);
  }

  // Real positional knockback (structures and dead units excluded).
  applyKnockback(target: Entity, fromX: number, fromY: number, dist: number) {
    if (target.isDead || GameEngine.CC_IMMUNE.has(target.type) || dist <= 0) return;
    const dx = target.pos.x - fromX;
    const dy = target.pos.y - fromY;
    const len = Math.hypot(dx, dy) || 1;
    target.pos.x = Math.max(target.radius, Math.min(GAME_CONFIG.MAP_WIDTH - target.radius, target.pos.x + (dx / len) * dist));
    target.pos.y = Math.max(target.radius, Math.min(GAME_CONFIG.MAP_HEIGHT - target.radius, target.pos.y + (dy / len) * dist));
  }

  castAbility(entity: Entity, slot: 'q' | 'w' | 'e' | 'r', target?: Vector2D) {
    if (!entity.abilities || !entity.abilities[slot]) return;
    const ability = entity.abilities[slot];
    if (ability.level <= 0) return;
    if (entity.isSilenced) return;
    const now = Date.now();

    // Check Cooldown (items + Blue buff)
    if (now - ability.lastUsed < this.cooldownOf(entity, ability.data.cooldown)) return;

    // Check Mana
    if ((entity.mana || 0) < ability.data.manaCost) return;

    // Consume Mana
    entity.mana = (entity.mana || 0) - ability.data.manaCost;
    ability.lastUsed = now;

    const targetPos = target || this.mousePos;
    
    // Execute hero-specific logic
    this.executeAbility(entity, slot, targetPos);
  }

  // Keep these for backward compatibility or AI if needed
  castAbilityQ(champion: Entity, target?: Vector2D) {
    this.castAbility(champion, 'q', target);
  }

  castAbilityW(champion: Entity, target?: Vector2D) {
    this.castAbility(champion, 'w', target);
  }

  castAbilityE(champion: Entity, target?: Vector2D) {
    this.castAbility(champion, 'e', target);
  }

  castAbilityR(champion: Entity, target?: Vector2D) {
    this.castAbility(champion, 'r', target);
  }

  createMinion(team: Team, laneId: string, type: MinionType = MinionType.MELEE, slot: number = 0) {
    const id = `minion-${team}-${laneId}-${Math.random()}`;
    const isMelee = type === MinionType.MELEE;
    const laneWaypoints = this.lanes[laneId];
    const startPos = team === Team.BLUE ? laneWaypoints[0] : laneWaypoints[laneWaypoints.length - 1];
    // Wave formation: lateral spread + staggered depth so the wave reads as
    // a formation instead of a stack. Lane waypoints themselves are untouched.
    const lateral = [-34, 0, 34, 0][slot] ?? 0;
    const back = [0, 25, 25, 60][slot] ?? 0;
    const nextWp = team === Team.BLUE ? laneWaypoints[1] : laneWaypoints[laneWaypoints.length - 2];
    let fdx = 0;
    let fdy = 0;
    if (nextWp) {
      const len = Math.hypot(nextWp.x - startPos.x, nextWp.y - startPos.y) || 1;
      fdx = (nextWp.x - startPos.x) / len;
      fdy = (nextWp.y - startPos.y) / len;
    }
    const spawnPos = {
      x: startPos.x + (-fdy) * lateral - fdx * back,
      y: startPos.y + fdx * lateral - fdy * back,
    };

    this.entities.set(id, {
      id,
      type: EntityType.MINION,
      minionType: type,
      minionData: {
        laneId,
        currentWaypointIndex: team === Team.BLUE ? 1 : laneWaypoints.length - 2
      },
      team,
      pos: { ...spawnPos },
      radius: 15,
      health: isMelee ? 400 : 250,
      maxHealth: isMelee ? 400 : 250,
      gold: 0,
      speed: isMelee ? 3 : 3.5,
      attackRange: isMelee ? 40 : 450,
      attackDamage: isMelee ? 12 : 10,
      attackSpeed: 0.7,
      lastAttackTime: 0,
      isDead: false,
      shield: 0,
      maxShield: 0,
      goldReward: isMelee ? 20 : 25,
      xpReward: isMelee ? 50 : 60,
      visionRange: 300,
      isVisible: team === Team.BLUE,
      rotationSpeed: 0,
      isMoving: false,
      stoppingDistance: 0,
      isStunned: false,
      isRooted: false,
      isCasting: false,
      items: [],
      activeBuffs: [],
      activeStatusEffects: [],
      level: 1,
      xp: 0,
      kills: 0,
      deaths: 0,
      assists: 0,
      totalGoldEarned: 0,
      skillPoints: 0
    });

    if (this.superMinionBuffs[team]) {
        this.applyMinionBuff(this.entities.get(id)!);
    }
  }

  moveEntity(entity: Entity, targetPos: Vector2D) {
    const distToTarget = getDistance(entity.pos, targetPos);

    // Hard CC and roots pin the unit in place (rooted units still attack).
    if (entity.isStunned || entity.isAirborne || entity.isRooted) return;

    // Calculate desired move vector
    let vx = 0;
    let vy = 0;

    if (distToTarget > 0) {
        const angle = getAngle(entity.pos, targetPos);
        // Temporary haste from item actives (zero when inactive/expired).
        const haste = entity.hasteEndTime && Date.now() < entity.hasteEndTime ? (entity.hasteAmount || 0) : 0;
        // Slows scale effective speed (never mutate base speed).
        const effSpeed = (entity.speed + haste) * this.slowMultiplier(entity);
        // Cap movement by distance to target (don't overshoot)
        const actualMoveDist = Math.min(effSpeed, distToTarget);
        vx = Math.cos(angle) * actualMoveDist;
        vy = Math.sin(angle) * actualMoveDist;
    }

    // Separation Force (Obstacle Avoidance)
    let sepX = 0;
    let sepY = 0;
    
    for (const other of this.entities.values()) {
      if (other.id === entity.id || other.isDead) continue;
      if (other.type === EntityType.PROJECTILE) continue; 
      
      // Simple circle collision
      const dist = getDistance(entity.pos, other.pos);
      const minDist = entity.radius + other.radius;
      
      if (dist < minDist) {
        // Push away
        const angle = getAngle(other.pos, entity.pos);
        const overlap = minDist - dist;
        // Soft collision: push by a fraction of overlap to resolve smoothly
        const force = overlap * 0.5; 
        sepX += Math.cos(angle) * force;
        sepY += Math.sin(angle) * force;
      }
    }

    // Apply forces
    entity.pos.x += vx + sepX;
    entity.pos.y += vy + sepY;

    // Map Boundaries
    entity.pos.x = Math.max(entity.radius, Math.min(GAME_CONFIG.MAP_WIDTH - entity.radius, entity.pos.x));
    entity.pos.y = Math.max(entity.radius, Math.min(GAME_CONFIG.MAP_HEIGHT - entity.radius, entity.pos.y));
  }

  triggerRandomEvent() {
    const events = [EventType.DOUBLE_DAMAGE, EventType.METEOR_ZONES, EventType.KOTH];
    this.activeEvent = events[Math.floor(Math.random() * events.length)];
    this.activeEventEndTime = Date.now() + 30000; // 30 seconds duration
    this.lastEventTime = Date.now(); // Reset timer
  }

  checkInhibitors() {
    const inhibitors = Array.from(this.entities.values()).filter(e => e.type === EntityType.INHIBITOR);
    for (const inhibitor of inhibitors) {
      if (inhibitor.isDead && !this.destroyedInhibitors.has(inhibitor.id)) {
        this.destroyedInhibitors.add(inhibitor.id);
        const buffTeam = inhibitor.team === Team.BLUE ? Team.RED : Team.BLUE;
        this.superMinionBuffs[buffTeam] = true;
        this.buffExistingMinions(buffTeam);
        console.log(`Inhibitor destroyed! ${buffTeam} minions are now stronger!`);
      }
    }
  }

  buffExistingMinions(team: Team) {
    for (const entity of this.entities.values()) {
      if (entity.type === EntityType.MINION && entity.team === team && !entity.isDead) {
        this.applyMinionBuff(entity);
      }
    }
  }

  applyMinionBuff(minion: Entity) {
    const buffMultiplier = 1.5;
    const oldMaxHealth = minion.maxHealth;
    minion.maxHealth *= buffMultiplier;
    minion.health += (minion.maxHealth - oldMaxHealth);
    minion.attackDamage *= buffMultiplier;
    minion.resistance = (minion.resistance || 0) + 0.2; // Increase resistance by 20%
    minion.radius *= 1.2; 
  }

  update() {
    const now = Date.now();
    const dt = (now - this.lastUpdate) / 1000;
    this.lastUpdate = now;

    this.checkInhibitors();
    this.checkGameEnd();

    // Frozen after the match ends: no AI, attacks, damage, projectiles,
    // spawns, respawns or timers. The scene stays exactly as it was.
    if (this.gameState !== GameState.IN_GAME) return;

    // Event System
    if (now - this.lastEventTime > 180000) { // Every 3 minutes
      this.triggerRandomEvent();
    }
    if (this.activeEvent && now > this.activeEventEndTime) {
      this.activeEvent = null;
    }

    this.updateVisibility();
    this.economySystem.update(this.entities, now);

    // Update Entities
    for (const entity of this.entities.values()) {
      // Respawn check
      if (entity.isDead && entity.type === EntityType.CHAMPION && entity.deathTime) {
        const gameTime = (now - this.gameStartTime) / 1000;
        let respawnDuration = 10; // Early
        if (gameTime > 1200) respawnDuration = 40; // Late (20min)
        else if (gameTime > 600) respawnDuration = 20; // Mid (10min)

        if (now - entity.deathTime > respawnDuration * 1000) {
          // Respawn
          entity.isDead = false;
          entity.health = entity.maxHealth;
          entity.mana = entity.maxMana;
          entity.pos = { x: entity.team === Team.BLUE ? 200 : GAME_CONFIG.MAP_WIDTH - 200, y: GAME_CONFIG.MAP_HEIGHT / 2 };
          entity.animationState = AnimationState.IDLE;
          entity.deathTime = undefined;
          this.emit('respawn', { entityId: entity.id, position: { ...entity.pos } });
          this.playSound('respawn', 0.8);
        }
      }

      if (entity.isDead) continue;

      // Crowd-control flags for this tick (prune expired, derive booleans).
      this.deriveCCFlags(entity, now);
      // Buff expiry + Blue mana drip.
      this.deriveBuffs(entity, now, dt);

      // Shield Expiration
      if (entity.shieldEndTime && now > entity.shieldEndTime) {
        entity.shield = 0;
        entity.shieldEndTime = undefined;
      }

      // Champion Movement and Attack
      if (entity.type === EntityType.CHAMPION) {
        const isStunned = entity.isStunned || entity.isAirborne;
        const isCasting = entity.castingAbilityEndTime && entity.castingAbilityEndTime > now;

        if (isStunned) {
           // Disable input
        } else if (isCasting) {
           // Disable movement
        } else {
          // Attack-move: grab the nearest legal target while travelling
          // (champions first, then anything else attackable).
          if (entity.seekEnemies && !entity.target && entity.targetPosition) {
            const found = this.acquireAttackMoveTarget(entity);
            if (found) entity.target = found.id;
          }
          // Attack Logic (stale targets are dropped, never attacked)
          if (entity.target) {
            const targetEntity = this.entities.get(entity.target);
            if (targetEntity && (targetEntity.isDead || targetEntity.team === entity.team || targetEntity.type === EntityType.TERRAIN)) {
              entity.target = undefined;
            }
          }
          if (entity.target) {
            const targetEntity = this.entities.get(entity.target);
            if (targetEntity && !targetEntity.isDead) {
              const dist = getDistance(entity.pos, targetEntity.pos);
              if (dist <= entity.attackRange + targetEntity.radius) {
                // Stop moving to attack
                entity.targetPosition = undefined;
                if (now - entity.lastAttackTime > 1000 / entity.attackSpeed) {
                  const damage = entity.attackDamage;
                  this.fireProjectile(entity, targetEntity, damage);
                  entity.lastAttackTime = now;
                }
              } else {
                // Move towards target to get in range
                this.moveEntity(entity, targetEntity.pos);
              }
            } else {
              entity.target = undefined; // Target dead or gone
            }
          } else if (entity.targetPosition) {
            // Travel Movement (A* around obstacles, arrival ends the order)
            this.moveEntityWithPath(entity, entity.targetPosition);
            if (getDistance(entity.pos, entity.targetPosition) < 5) {
              entity.targetPosition = undefined;
              entity.path = undefined;
              entity.seekEnemies = false;
            }
          }
        }
      }

      // Mana Regeneration for Champions (+ item mana regen)
      if (entity.type === EntityType.CHAMPION && entity.mana !== undefined && entity.maxMana !== undefined) {
        entity.mana = Math.min(entity.maxMana, entity.mana + ((5 + (entity.manaRegen || 0)) * dt));
      }

      // Health Regeneration from items (champions only)
      if (entity.type === EntityType.CHAMPION && (entity.healthRegen || 0) > 0) {
        entity.health = Math.min(entity.maxHealth, entity.health + (entity.healthRegen || 0) * dt);
      }

      // AI Logic (Minions, Towers, and Enemy Champions)
      if (entity.type === EntityType.TOWER) {
        this.updateTowerAI(entity, now);
      } else if (entity.type === EntityType.CHAMPION && !this.multiplayer) {
        // Only run AI if not in multiplayer, or if it's an AI bot
        if (entity.id !== this.playerID) {
          this.aiControllers.get(entity.id)?.update();
        }
      } else if (entity.type === EntityType.MINION) {
        this.updateMinionAI(entity, now);
      } else if (entity.type === EntityType.MONSTER || entity.type === EntityType.BOSS) {
        this.updateMonsterAI(entity, now);
      }
    }

    // Reap long-dead small units so corpses free their slots and memory.
    // Champions respawn and structures persist, so they are never removed.
    // (View corpses only need ~1.2s; camp logic tolerates missing entries.)
    for (const [id, e] of this.entities) {
      if (!e.isDead) continue;
      if (e.type !== EntityType.MINION && e.type !== EntityType.MONSTER && e.type !== EntityType.BOSS) continue;
      if (e.lastDamageTime && now - e.lastDamageTime > 5000) {
        this.entities.delete(id);
      }
    }

    // Handle Monster Respawn (per-camp timers; frozen with the sim).
    this.monsterCamps.forEach(camp => {
      if (camp.isDead && now >= camp.respawnTime) {
        this.spawnCamp(camp);
        if (camp.type === 'BOSS') {
          this.emit('message', { text: 'THE RIFT TITAN HAS AWAKENED!', type: 'warning' });
        }
      } else if (!camp.isDead) {
        const allDead = camp.monsterIds.length > 0 && camp.monsterIds.every(id => {
          const m = this.entities.get(id);
          return !m || m.isDead;
        });
        if (allDead) {
          camp.isDead = true;
          camp.respawnTime = now + (JUNGLE.RESPAWN_MS[camp.type] ?? 90000);
        }
      }
    });

    // Ward expiry.
    if (this.wards.length > 0) {
      this.wards = this.wards.filter(w => w.expiresAt > now);
    }

    // Update Projectiles
    const activeProjectiles: Projectile[] = [];
    for (let i = 0; i < this.projectiles.length; i++) {
      const p = this.projectiles[i];
      // Guided shots steer toward their live target every tick; dead or
      // gone targets leave the shot flying straight (existing behavior).
      if (p.homing && p.targetId) {
        const t = this.entities.get(p.targetId);
        if (t && !t.isDead) p.angle = getAngle(p.pos, t.pos);
      }
      p.pos.x += Math.cos(p.angle) * p.speed;
      p.pos.y += Math.sin(p.angle) * p.speed;
      p.distanceTravelled += p.speed;

      let hit = false;
      // Collision check (decor TERRAIN never intercepts: targeting,
      // acquisition and clicks already exclude it — D14 consistency fix).
      for (const entity of this.entities.values()) {
        if (entity.team !== p.team && !entity.isDead && entity.type !== EntityType.TERRAIN && getDistance(p.pos, entity.pos) < entity.radius) {
          if (this.isNexusShielded(entity)) { hit = true; break; } // shielded: fizzle
          const dtype = p.damageType ?? DamageType.PHYSICAL;
          const src = p.sourceId ? this.entities.get(p.sourceId) : undefined;
          const res = this.resolveHit(src, entity, p.damage, dtype, true, true, now);
          if (res.dodged) continue; // phased through a dodging target
          const damage = res.damage;
          const isCrit = res.crit;
          entity.health -= damage;
          entity.lastDamageTime = now;
          entity.lastAttackerId = p.sourceId;
          this.emit('damage', {
            targetId: entity.id,
            amount: damage,
            position: { ...entity.pos },
            type: dtype,
            crit: isCrit,
            blocked: res.blocked,
            sourceId: p.sourceId,
            targetMaxHealth: entity.maxHealth,
          });
          if (isCrit) this.playSoundAt('hit', entity.pos.x, entity.pos.y, 0.5);
          else if (res.blocked) this.playSoundAt('hit', entity.pos.x, entity.pos.y, 0.3);
          if (p.cc) this.applyCC(entity, p.cc.type, p.cc.duration, p.cc.intensity, now);
          // Red buff: basic attacks slow the victim.
          if (src && src.type === EntityType.CHAMPION && this.hasBuff(src, BuffType.RED_BUFF, now)) {
            this.applyCC(entity, StatusEffectType.SLOW, JUNGLE.BUFFS.RED_SLOW_MS, JUNGLE.BUFFS.RED_SLOW, now);
          }
          this.maybeWarnNexus(entity, now);
          if (entity.health <= 0) {
            entity.isDead = true;
            entity.deathTime = now;
            entity.deaths++;
            entity.animationState = AnimationState.DEATH;
            this.clearCC(entity);
            this.playSoundAt('death', entity.pos.x, entity.pos.y, 0.3);
            if (entity.type === EntityType.TOWER) {
              this.towersDestroyed[entity.team]++;
            }
            const projectileKiller = p.sourceId ? this.entities.get(p.sourceId) : undefined;
            this.emit('kill', {
              targetId: entity.id,
              killerId: p.sourceId,
              targetType: entity.type,
              killerType: projectileKiller?.type,
            });
            
            // Gold & XP Logic (payouts happen once, below, via grantGold)
            const killer = p.sourceId ? this.entities.get(p.sourceId) : null;
            if (killer && killer.type === EntityType.CHAMPION) {
                killer.kills++;
            }

            // Assist Logic (simple: last attacker gets assist + gold + XP)
            for (const e of this.entities.values()) {
                if (e.type === EntityType.CHAMPION && e.id !== killer?.id && e.lastAttackerId === entity.id) {
                    e.assists++;
                    this.economySystem.grantGold(e, 150 * this.goldGainMultiplier[e.team]);
                    this.economySystem.grantXP(e, PROGRESSION.XP.ASSIST);
                }
            }
            this.onEntitySlain(entity, killer ?? undefined, now);
            
            const goldReward = this.killGoldReward(entity);
            this.grantKillRewards(killer, entity);

            if (!p.sourceId && p.team && this.gold[p.team] !== undefined) {
               // Fallback for team gold if no source
               this.gold[p.team] += goldReward * this.goldGainMultiplier[p.team];
            }

            if (entity.type === EntityType.CHAMPION) {
               // Respawn player after 5s
               entity.respawnTimer = now + 5000;
            }
          }
          if (p.onHit) {
            p.onHit(entity);
          }
          hit = true;
          break;
        }
      }

      if (!hit && p.distanceTravelled < p.range) {
        activeProjectiles.push(p);
      } else {
        this.projectilePool.push(p);
      }
    }
    this.projectiles = activeProjectiles;

    // Handle Respawn
    for (const entity of this.entities.values()) {
      if (entity.type === EntityType.CHAMPION && entity.isDead && entity.respawnTimer && now >= entity.respawnTimer) {
        entity.isDead = false;
        entity.health = entity.maxHealth;
        entity.mana = entity.maxMana;
        entity.pos = { x: entity.team === Team.BLUE ? 200 : GAME_CONFIG.MAP_WIDTH - 200, y: GAME_CONFIG.MAP_HEIGHT / 2 };
        entity.respawnTimer = undefined;
        entity.target = undefined;
        this.emit('respawn', { entityId: entity.id, position: { ...entity.pos } });
        if (entity.id === this.playerID) {
          this.targetMovePos = null;
          this.playSound('respawn', 0.8);
        }
      }
    }

    // Camera follow player
    const player = this.entities.get(this.playerID);
    if (player) {
      this.camera.x = player.pos.x - GAME_CONFIG.VIEWPORT_WIDTH / 2;
      this.camera.y = player.pos.y - GAME_CONFIG.VIEWPORT_HEIGHT / 2;
      
      // Clamp camera
      this.camera.x = Math.max(0, Math.min(this.camera.x, GAME_CONFIG.MAP_WIDTH - GAME_CONFIG.VIEWPORT_WIDTH));
      this.camera.y = Math.max(0, Math.min(this.camera.y, GAME_CONFIG.MAP_HEIGHT - GAME_CONFIG.VIEWPORT_HEIGHT));
    }

    // Periodic Minion Spawning (Every 30 seconds)
    if (Math.floor(now / 30000) > Math.floor((now - dt * 1000) / 30000)) {
       this.spawnMinions();
       this.playSound('minionSpawn', 0.4);
    }
  }

  updateVisibility() {
    // Reset visibility for non-friendly entities
    for (const entity of this.entities.values()) {
      if (entity.team !== Team.BLUE) {
        entity.isVisible = false;
      } else {
        entity.isVisible = true;
      }
    }

    // Check vision (champions, structures, minions — plus live wards).
    const blueEntities = Array.from(this.entities.values()).filter(e => e.team === Team.BLUE && !e.isDead);
    const now = Date.now();
    const wardSources = this.wards
      .filter(w => w.team === Team.BLUE && w.expiresAt > now)
      .map(w => ({ pos: { x: w.x, y: w.y }, visionRange: JUNGLE.WARD.VISION }));
    const otherEntities = Array.from(this.entities.values()).filter(e => e.team !== Team.BLUE && !e.isDead);

    for (const blueEntity of [...blueEntities, ...wardSources] as Entity[]) {
      const range = blueEntity.visionRange || 0;
      if (range <= 0) continue;

      for (const other of otherEntities) {
        if (other.isVisible) continue; // Already visible

        const dist = getDistance(blueEntity.pos, other.pos);
        if (dist <= range + other.radius) {
          other.isVisible = true;
        }
      }
    }
  }

  updateTowerAI(tower: Entity, now: number) {
    if (tower.isStunned || tower.isAirborne) return;
    const range = tower.attackRange;
    let currentTarget = tower.target ? this.entities.get(tower.target) : null;

    // 1. Check if current target is invalid (dead, out of range)
    if (currentTarget) {
      const dist = getDistance(tower.pos, currentTarget.pos);
      if (currentTarget.isDead || currentTarget.team === tower.team || dist > range) {
        tower.target = undefined;
        currentTarget = null;
        tower.consecutiveHits = 0; // Reset ramp
      }
    }

    // 2. Retarget scan on a fixed schedule (300ms); validation above is cheap.
    if (tower.aiNextScan === undefined) {
      let h = 0;
      for (let i = 0; i < tower.id.length; i++) h = (h * 31 + tower.id.charCodeAt(i)) >>> 0;
      tower.aiNextScan = now + (h % 300);
    }
    if (now >= tower.aiNextScan) {
      tower.aiNextScan = now + 300;
      // Find all potential targets in range
      const potentialTargets = Array.from(this.entities.values()).filter(e =>
        e.team !== tower.team &&
        !e.isDead &&
        getDistance(tower.pos, e.pos) <= range
      );

      if (potentialTargets.length === 0) {
        tower.target = undefined;
      } else {
        // Priority Helper
        const getPriority = (target: Entity) => {
          // Priority 0: champion hitting this tower right now
          if (target.type === EntityType.CHAMPION && target.target === tower.id) return 0;
          if (target.type === EntityType.CHAMPION) {
            // Priority 1: Champion attacking allied champion
            const isAttackingAlly = Array.from(this.entities.values()).some(e =>
              e.team === tower.team &&
              e.type === EntityType.CHAMPION &&
              !e.isDead &&
              target.target === e.id &&
              getDistance(tower.pos, e.pos) <= range
            );
            if (isAttackingAlly) return 1;
            return 2; // Regular champion
          }
          return 3; // Minion
        };

        // Sort by priority then distance
        potentialTargets.sort((a, b) => {
          const pA = getPriority(a);
          const pB = getPriority(b);
          if (pA !== pB) return pA - pB;
          return getDistance(tower.pos, a.pos) - getDistance(tower.pos, b.pos);
        });

        const topTarget = potentialTargets[0];
        const topPriority = getPriority(topTarget);
        const currentPriority = currentTarget ? getPriority(currentTarget) : 4;

        // 3. Target Selection / Switching Logic
        // Switch if:
        // - No current target
        // - A higher priority target is available (e.g. champion starts attacking ally)
        if (!currentTarget || topPriority < currentPriority) {
          if (tower.target !== topTarget.id) {
            tower.target = topTarget.id;
            tower.consecutiveHits = 0;
          }
        }
        // Otherwise, stick to the current target even if it's not the closest (Stickiness)
      }
    }

    // 4. Fire at the selected target (config damage/range/speed untouched).
    const firing = tower.target ? this.entities.get(tower.target) : null;
    if (firing && !firing.isDead && getDistance(tower.pos, firing.pos) <= range) {
      if (tower.attackSpeed > 0 && now - tower.lastAttackTime > 1000 / tower.attackSpeed) {
        this.fireProjectile(tower, firing, tower.attackDamage);
        tower.lastAttackTime = now;
      }
    }
  }

  updateMinionAI(entity: Entity, now: number) {
    if (entity.isStunned || entity.isAirborne) return;
    const visionRange = 400;
    const isRanged = entity.minionType === MinionType.RANGED;

    // 1. Cheap per-tick validation of the current target (no full scan).
    let currentTarget = entity.target ? this.entities.get(entity.target) : null;
    if (currentTarget) {
      const dist = getDistance(entity.pos, currentTarget.pos);
      if (currentTarget.isDead || currentTarget.team === entity.team || dist > visionRange * 1.5) {
        entity.target = undefined;
        currentTarget = null;
      }
    }

    // 2. Full target scan on a staggered schedule (250ms per minion).
    if (entity.aiNextScan === undefined) {
      // Deterministic stagger so the whole wave never scans in one tick.
      let h = 0;
      for (let i = 0; i < entity.id.length; i++) h = (h * 31 + entity.id.charCodeAt(i)) >>> 0;
      entity.aiNextScan = now + (h % 250);
    }
    if (now >= entity.aiNextScan) {
      entity.aiNextScan = now + 250;
      // Leash: strayed off the lane line while chasing — drop everything
      // and walk back without acquiring new targets until back in range.
      // Marching along the lane never trips this (lateral drift is tiny).
      let leashed = false;
      if (entity.minionData) {
        const lane = this.lanes[entity.minionData.laneId];
        if (lane && lane.length >= 2 && this.laneLateralDist(entity.pos, lane) > 300) {
          leashed = true;
          entity.target = undefined;
          currentTarget = null;
        }
      }
      if (!leashed) {
        // The holder keeps its score: challengers need a strictly better
        // one, so minions don't bounce chaotically between equal targets.
        let bestTarget: Entity | null = currentTarget;
        let bestScore = currentTarget ? this.calculateMinionScore(entity, currentTarget) : -Infinity;
        for (const other of this.entities.values()) {
          if (other.team !== entity.team && !other.isDead && other.team !== Team.NEUTRAL) {
            if (other.id === entity.target) continue;
            const dist = getDistance(entity.pos, other.pos);
            if (dist <= visionRange) {
              const score = this.calculateMinionScore(entity, other);
              if (score > bestScore) {
                bestScore = score;
                bestTarget = other;
              }
            }
          }
        }
        if (bestTarget) {
          entity.target = bestTarget.id;
          currentTarget = bestTarget;
        } else {
          entity.target = undefined;
        }
      }
    }

    // 3. Execute Action
    if (currentTarget) {
      const dist = getDistance(entity.pos, currentTarget.pos);
      if (dist <= entity.attackRange + currentTarget.radius) {
        // Attack: hold ground. Ranged backs off at knife-fight range while
        // still firing on cooldown (positioning only, DPS unchanged).
        entity.path = undefined; // Clear path when attacking
        if (isRanged && dist < 110) {
          const away = getAngle(currentTarget.pos, entity.pos);
          this.moveEntity(entity, {
            x: entity.pos.x + Math.cos(away) * 40,
            y: entity.pos.y + Math.sin(away) * 40,
          });
        }
        if (now - entity.lastAttackTime > 1000 / entity.attackSpeed) {
          this.fireProjectile(entity, currentTarget, entity.attackDamage);
          entity.lastAttackTime = now;
        }
      } else {
        // Move towards target
        this.moveEntityWithPath(entity, currentTarget.pos);
      }
    } else {
      // No target, move along lane
      if (entity.minionData) {
        const lane = this.lanes[entity.minionData.laneId];
        if (lane) {
          const targetWaypoint = lane[entity.minionData.currentWaypointIndex];
          if (targetWaypoint) {
            this.moveEntityWithPath(entity, targetWaypoint);
            // Stuck watchdog: no progress for 2.5s -> skip to the next
            // waypoint so nobody idles in a jam forever.
            const sx = entity.aiStuckX ?? entity.pos.x;
            const sy = entity.aiStuckY ?? entity.pos.y;
            if (getDistance(entity.pos, { x: sx, y: sy }) < 8) {
              if (entity.aiStuckAt !== undefined && now - entity.aiStuckAt > 2500) {
                if (entity.team === Team.BLUE) {
                  entity.minionData.currentWaypointIndex = Math.min(entity.minionData.currentWaypointIndex + 1, lane.length - 1);
                } else {
                  entity.minionData.currentWaypointIndex = Math.max(entity.minionData.currentWaypointIndex - 1, 0);
                }
                entity.path = undefined;
                entity.aiStuckAt = now;
                entity.aiStuckX = entity.pos.x;
                entity.aiStuckY = entity.pos.y;
              } else if (entity.aiStuckAt === undefined) {
                entity.aiStuckAt = now;
                entity.aiStuckX = entity.pos.x;
                entity.aiStuckY = entity.pos.y;
              }
            } else {
              entity.aiStuckAt = now;
              entity.aiStuckX = entity.pos.x;
              entity.aiStuckY = entity.pos.y;
            }
            if (getDistance(entity.pos, targetWaypoint) < 50) {
              if (entity.team === Team.BLUE) {
                if (entity.minionData.currentWaypointIndex < lane.length - 1) {
                  entity.minionData.currentWaypointIndex++;
                }
              } else {
                if (entity.minionData.currentWaypointIndex > 0) {
                  entity.minionData.currentWaypointIndex--;
                }
              }
            }
          }
        }
      }
    }
  }

  // Perpendicular distance from the lane polyline (reads lane data only).
  private laneLateralDist(p: Vector2D, lane: Vector2D[]): number {
    let best = Infinity;
    for (let i = 0; i + 1 < lane.length; i++) {
      const a = lane[i];
      const b = lane[i + 1];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const lenSq = dx * dx + dy * dy || 1;
      let t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq;
      t = Math.max(0, Math.min(1, t));
      best = Math.min(best, Math.hypot(p.x - (a.x + dx * t), p.y - (a.y + dy * t)));
    }
    return best;
  }

  // Minion target priority, extending the tower score order (minion >
  // champion > tower > nexus): whoever is currently hitting me jumps first.
  private calculateMinionScore(entity: Entity, other: Entity): number {
    let score = this.calculateTowerScore(entity, other);
    if (entity.lastAttackerId && other.id === entity.lastAttackerId && !other.isDead) {
      score += 8000;
    }
    return score;
  }

  // Attack-move acquisition: nearest champion in range wins, otherwise
  // the nearest attackable unit or structure.
  private acquireAttackMoveTarget(entity: Entity): Entity | null {
    const ACQUIRE = 350;
    let bestChamp: Entity | null = null;
    let bestChampDist = Infinity;
    let bestOther: Entity | null = null;
    let bestOtherDist = Infinity;
    for (const other of this.entities.values()) {
      if (other.team === entity.team || other.isDead || other.type === EntityType.TERRAIN) continue;
      const dist = getDistance(entity.pos, other.pos);
      if (dist > ACQUIRE) continue;
      if (other.type === EntityType.CHAMPION) {
        if (dist < bestChampDist) { bestChampDist = dist; bestChamp = other; }
      } else if (dist < bestOtherDist) {
        bestOtherDist = dist; bestOther = other;
      }
    }
    return bestChamp ?? bestOther;
  }

  moveEntityWithPath(entity: Entity, targetPos: Vector2D) {
    // If we have a path, follow it
    // If no path or target changed significantly, recalculate
    // For simplicity, let's recalculate if no path or end of path is far from target
    
    const needsPath = !entity.path || entity.path.length === 0 || getDistance(entity.path[entity.path.length - 1], targetPos) > 200;

    if (needsPath) {
        // Only use A* for long distances to save performance
        const dist = getDistance(entity.pos, targetPos);
        if (dist > 300) {
             entity.path = this.pathfinder.findPath(entity.pos, targetPos);
             // If path found, remove first node if it's too close (current position)
             if (entity.path.length > 0 && getDistance(entity.pos, entity.path[0]) < entity.radius) {
                 entity.path.shift();
             }
        } else {
            entity.path = [targetPos];
        }
    }

    if (entity.path && entity.path.length > 0) {
        const nextPoint = entity.path[0];
        this.moveEntity(entity, nextPoint);
        
        // Reached waypoint?
        if (getDistance(entity.pos, nextPoint) < entity.radius) {
            entity.path.shift();
        }
    } else {
        // Fallback direct movement
        this.moveEntity(entity, targetPos);
    }
  }

  fireProjectile(source: Entity, target: Entity, damage?: number, damageType: DamageType = DamageType.PHYSICAL) {
    const angle = getAngle(source.pos, target.pos);
    this.playSoundAt('attack', source.pos.x, source.pos.y, 0.2);
    // Tower shots are guided so they always reach the chosen target.
    const homing = source.type === EntityType.TOWER;

    let p = this.projectilePool.pop();
    if (p) {
      p.id = `proj-${Math.random()}`;
      p.pos.x = source.pos.x;
      p.pos.y = source.pos.y;
      p.angle = angle;
      p.speed = 10;
      p.damage = damage ?? source.attackDamage;
      p.damageType = damageType;
      p.team = source.team;
      p.sourceId = source.id;
      p.range = source.attackRange + 100;
      p.distanceTravelled = 0;
      p.color = source.type === EntityType.TOWER ? 'red' : 'yellow';
      p.onHit = undefined;
      p.targetId = target.id;
      p.homing = homing;
      p.cc = undefined;
    } else {
      p = {
        id: `proj-${Math.random()}`,
        pos: { ...source.pos },
        angle,
        speed: 10,
        damage: damage ?? source.attackDamage,
        damageType,
        team: source.team,
        sourceId: source.id,
        range: source.attackRange + 100,
        distanceTravelled: 0,
        color: source.type === EntityType.TOWER ? 'red' : 'yellow',
        targetId: target.id,
        homing
      };
    }
    this.projectiles.push(p);
    if (source.type === EntityType.CHAMPION) this.recordComboAction(source, 'BASIC', target.id);
  }

  upgradeAbility(abilityId: string): boolean {
    const player = this.entities.get(this.playerID);
    if (!player) return false;
    return this.upgradeAbilityFor(player, abilityId);
  }

  upgradeAbilityFor(player: Entity, abilityId: string): boolean {
    const ability = player.abilities ? Object.values(player.abilities).find(a => a.data.id === abilityId) : null;
    if (!ability) return false;

    const check = upgradeCheck(player, ability);
    if (!check.ok) return false;

    ability.level++;
    player.skillPoints--;
    this.playSound('levelUp', 0.5);
    return true;
  }

  // Real effect value of an entity's ability at its current rank.
  private abValue(entity: Entity, slot: 'q' | 'w' | 'e' | 'r', fallback: number): number {
    const a = entity.abilities?.[slot];
    if (!a || a.level <= 0) return fallback;
    return a.data.baseValue + a.data.valuePerLevel * (a.level - 1);
  }

  buyItem(itemId: string): boolean {
    const player = this.entities.get(this.playerID);
    if (!player) return false;
    return this.buyItemFor(player, itemId);
  }

  buyItemFor(player: Entity, itemId: string): boolean {
    if (this.shopSystem.buyItem(player, itemId)) {
      const item = player.items[player.items.length - 1];
      this.emit('message', { text: `Purchased ${item?.name ?? itemId}!`, type: 'success' });
      this.playSound('buy', 0.5);
      return true;
    }
    const check = this.shopSystem.canBuy(player, itemId);
    this.emit('message', { text: check.reason ?? 'Cannot buy item', type: 'warning' });
    return false;
  }

  sellItem(itemIndex: number): boolean {
    const player = this.entities.get(this.playerID);
    if (!player) return false;
    return this.sellItemFor(player, itemIndex);
  }

  sellItemFor(player: Entity, itemIndex: number): boolean {
    const item = player.items[itemIndex];
    if (this.shopSystem.sellItem(player, itemIndex)) {
      const value = item ? this.shopSystem.sellValue(item) : 0;
      this.emit('message', { text: `Sold ${item?.name ?? 'item'} (+${value}g)`, type: 'info' });
      this.playSound('sell', 0.5);
      return true;
    }
    const check = this.shopSystem.canSell(player, itemIndex);
    this.emit('message', { text: check.reason ?? 'Cannot sell item', type: 'warning' });
    return false;
  }

  useItem(slot: number): boolean {
    const player = this.entities.get(this.playerID);
    if (!player) return false;
    return this.useItemFor(player, slot);
  }

  useItemFor(player: Entity, slot: number, now: number = Date.now()): boolean {
    if (this.gameState !== GameState.IN_GAME || player.isDead) return false;
    const item = player.items[slot];
    if (!item?.active) return false;
    player.itemCooldowns = player.itemCooldowns ?? [];
    if (now < (player.itemCooldowns[slot] || 0)) return false;

    const a = item.active;
    player.itemCooldowns[slot] = now + a.cooldown;
    switch (a.effect) {
      case 'SHIELD':
        player.shield = a.value;
        player.maxShield = a.value;
        player.shieldEndTime = now + a.duration;
        break;
      case 'HASTE':
        player.hasteAmount = a.value;
        player.hasteEndTime = now + a.duration;
        break;
      case 'DAMAGE':
        this.dealAoEDamage(player, player.pos, a.radius ?? 300, a.value);
        break;
      case 'HEAL':
        player.health = Math.min(player.maxHealth, player.health + a.value);
        break;
      case 'CLEANSE':
        this.clearCC(player);
        break;
    }
    this.emit('message', { text: `${item.name}: ${a.name}!`, type: 'success' });
    this.playSound('abilityW', 0.5);
    return true;
  }

  handleInput(type: string, data: any, entityId?: string) {
    if (this.gameState !== GameState.IN_GAME) return;
    const entity = entityId ? this.entities.get(entityId) : this.entities.get(this.playerID);
    if (!entity) return;

    if (type === 'MOVE') {
      if (!data || typeof data.x !== 'number' || typeof data.y !== 'number') return;
      if (!Number.isFinite(data.x) || !Number.isFinite(data.y)) return;
      // Check if clicked on an enemy (skipped for raw steering orders)
      let clickedEnemy: Entity | null = null;

      let worldX = Math.max(0, Math.min(GAME_CONFIG.MAP_WIDTH, data.x));
      let worldY = Math.max(0, Math.min(GAME_CONFIG.MAP_HEIGHT, data.y));

      if (!data.isWorld) {
          worldX += this.camera.x;
          worldY += this.camera.y;
      }

      if (!data.raw) {
        for (const e of this.entities.values()) {
          if (e.team !== entity.team && !e.isDead && e.type !== EntityType.TERRAIN) {
            const dist = Math.sqrt(Math.pow(e.pos.x - worldX, 2) + Math.pow(e.pos.y - worldY, 2));
            if (dist <= e.radius + 10) { // +10 for easier clicking
              clickedEnemy = e;
              break;
            }
          }
        }
      }

      if (clickedEnemy) {
        entity.target = clickedEnemy.id;
        entity.targetPosition = undefined;
      } else {
        entity.target = undefined;
        entity.targetPosition = { x: worldX, y: worldY };
      }
      entity.seekEnemies = false;
      entity.isMoving = true;
    }
    if (type === 'ATTACK_MOVE') {
      if (!data || typeof data.x !== 'number' || typeof data.y !== 'number') return;
      if (!Number.isFinite(data.x) || !Number.isFinite(data.y)) return;
      let worldX = Math.max(0, Math.min(GAME_CONFIG.MAP_WIDTH, data.x));
      let worldY = Math.max(0, Math.min(GAME_CONFIG.MAP_HEIGHT, data.y));
      if (!data.isWorld) {
        worldX += this.camera.x;
        worldY += this.camera.y;
      }
      // Direct click on an enemy = focused attack; ground = travelling swipe.
      let clickedEnemy: Entity | null = null;
      for (const e of this.entities.values()) {
        if (e.team !== entity.team && !e.isDead && e.type !== EntityType.TERRAIN) {
          const dist = Math.sqrt(Math.pow(e.pos.x - worldX, 2) + Math.pow(e.pos.y - worldY, 2));
          if (dist <= e.radius + 10) {
            clickedEnemy = e;
            break;
          }
        }
      }
      if (clickedEnemy) {
        entity.target = clickedEnemy.id;
        entity.targetPosition = undefined;
        entity.seekEnemies = false;
      } else {
        entity.target = undefined;
        entity.targetPosition = { x: worldX, y: worldY };
        entity.seekEnemies = true;
      }
      entity.isMoving = true;
    }
    if (type === 'STOP') {
      entity.target = undefined;
      entity.targetPosition = undefined;
      entity.path = undefined;
      entity.seekEnemies = false;
      entity.isMoving = false;
    }
    if (type === 'ABILITY') {
      const player = entity;
      if (!player || player.isDead || !player.abilities) return;
      if (!data || (data.key !== 'q' && data.key !== 'w' && data.key !== 'e' && data.key !== 'r')) return;
      if (typeof data.x !== 'number' || typeof data.y !== 'number') return;
      if (!Number.isFinite(data.x) || !Number.isFinite(data.y)) return;

      const key = data.key as 'q' | 'w' | 'e' | 'r';
      const ability = player.abilities[key];

      if (!ability || ability.level <= 0) return;
      if (player.isSilenced) return;

      // Check Cooldown (items + Blue buff, same rule as castAbility)
      const now = Date.now();
      if (now - ability.lastUsed < this.cooldownOf(player, ability.data.cooldown)) {
          return;
      }

      // Check Mana
      if ((player.mana || 0) < ability.data.manaCost) {
          // Optional: Play "not enough mana" sound
          return;
      }

      // Consume Mana
      player.mana = (player.mana || 0) - ability.data.manaCost;
      ability.lastUsed = now;

      let targetX = data.x;
      let targetY = data.y;

      if (!data.isWorld) {
          targetX += this.camera.x;
          targetY += this.camera.y;
      }
      // Server-side range clamp (mirrors the client castAt rule): never trust
      // the client on how far an ability can reach.
      const range = ability.data.range || 0;
      if (range > 0) {
        const dx = targetX - player.pos.x;
        const dy = targetY - player.pos.y;
        const d = Math.hypot(dx, dy);
        if (d > range) {
          targetX = player.pos.x + (dx / d) * range;
          targetY = player.pos.y + (dy / d) * range;
        }
      }

      if (data.key === 'q') {
        this.executeAbility(player, 'q', { x: targetX, y: targetY });
      } else if (data.key === 'w') {
        this.executeAbility(player, 'w', { x: targetX, y: targetY });
      } else if (data.key === 'e') {
        this.executeAbility(player, 'e', { x: targetX, y: targetY });
      } else if (data.key === 'r') {
        this.executeAbility(player, 'r', { x: targetX, y: targetY });
      }
    }
    if (type === 'UPGRADE_ABILITY') {
      const player = entity;
      if (!player || typeof data.key !== 'string') return;
      this.upgradeAbilityFor(player, data.key);
    }
    if (type === 'BUY_ITEM') {
      const player = entity;
      if (!player || typeof data.itemId !== 'string') return;
      this.buyItemFor(player, data.itemId);
    }
    if (type === 'SELL_ITEM') {
      const player = entity;
      if (!player || typeof data.itemIndex !== 'number') return;
      this.sellItemFor(player, data.itemIndex);
    }
    if (type === 'USE_ITEM') {
      const player = entity;
      if (!player || typeof data.slot !== 'number') return;
      this.useItemFor(player, data.slot);
    }
    if (type === 'DODGE') {
      const player = entity;
      if (!player || !data || typeof data.x !== 'number' || typeof data.y !== 'number') return;
      if (!Number.isFinite(data.x) || !Number.isFinite(data.y)) return;
      let tx = data.x;
      let ty = data.y;
      if (!data.isWorld) {
        tx += this.camera.x;
        ty += this.camera.y;
      }
      this.dodgeFor(player, tx, ty);
    }
    if (type === 'WARD') {
      const player = entity;
      if (!player || !data || typeof data.x !== 'number' || typeof data.y !== 'number') return;
      if (!Number.isFinite(data.x) || !Number.isFinite(data.y)) return;
      let tx = data.x;
      let ty = data.y;
      if (!data.isWorld) {
        tx += this.camera.x;
        ty += this.camera.y;
      }
      this.placeWardFor(player, tx, ty);
    }
  }

  private executeAbility(entity: Entity, slot: 'q' | 'w' | 'e' | 'r', target: Vector2D) {
    if (!entity.abilities || !entity.abilities[slot]) return;
    const ability = entity.abilities[slot];
    const heroId = entity.heroId;

    // Telemetry for combat VFX (no gameplay effect): view layers subscribe
    // to render cast feedback. Covers both castAbility and handleInput paths.
    this.emit('ability_cast', {
      sourceId: entity.id,
      heroId,
      slot,
      x: target.x,
      y: target.y,
      cx: entity.pos.x,
      cy: entity.pos.y,
    });
    this.recordComboAction(entity, slot.toUpperCase() as ComboAction, undefined);

    // Per-hero ability voice at the caster's position.
    this.playAbilityVoice(entity, slot, 0.6);

    switch (heroId) {
      case 'valkyrie':
        this.executeValkyrieAbility(entity, slot, target);
        break;
      case 'ignis':
        this.executeIgnisAbility(entity, slot, target);
        break;
      case 'shadow':
        this.executeShadowAbility(entity, slot, target);
        break;
      case 'titan':
        this.executeTitanAbility(entity, slot, target);
        break;
      case 'hawk':
        this.executeHawkAbility(entity, slot, target);
        break;
    }
  }

  private executeValkyrieAbility(entity: Entity, slot: string, target: Vector2D) {
    if (slot === 'q') {
      // Dash Strike
      entity.pos = moveTowards(entity.pos, target, 150);
      this.dealAoEDamage(entity, entity.pos, 100, this.abValue(entity, 'q', 100));
    } else if (slot === 'w') {
      // Battle Cry (Shield + Speed + brief block)
      const sv = this.abValue(entity, 'w', 200);
      entity.shield = sv;
      entity.maxShield = sv;
      entity.shieldEndTime = Date.now() + 3000;
      entity.blockUntil = Date.now() + 1500;
      entity.blockAmount = 0.35;
      this.applyBuff(entity, BuffType.BLUE_BUFF, 3000); // Temporary speed/cdr buff
    } else if (slot === 'e') {
      // Leap
      entity.pos = moveTowards(entity.pos, target, 250);
    } else if (slot === 'r') {
      // Valkyrie's Wrath (knockback + airborne)
      this.dealAoEDamage(entity, entity.pos, 300, this.abValue(entity, 'r', 300), {
        knockback: 150,
        cc: { type: StatusEffectType.AIRBORNE, duration: 600, intensity: 0 },
      });
    }
  }

  private executeIgnisAbility(entity: Entity, slot: string, target: Vector2D) {
    if (slot === 'q') {
      // Fireball
      const angle = getAngle(entity.pos, target);
      this.projectiles.push({
        id: `proj-${Math.random()}`,
        pos: { ...entity.pos },
        angle,
        speed: 12,
        damage: this.abValue(entity, 'q', 120) + (entity.abilityPower || 0) * 0.6,
        damageType: DamageType.MAGICAL,
        team: entity.team,
        sourceId: entity.id,
        range: 800,
        distanceTravelled: 0,
        color: '#ff4400'
      });
    } else if (slot === 'w') {
      // Flame Shield
      const sv = this.abValue(entity, 'w', 150);
      entity.shield = sv;
      entity.maxShield = sv;
      entity.shieldEndTime = Date.now() + 4000;
    } else if (slot === 'e') {
      // Blink
      entity.pos = moveTowards(entity.pos, target, 300);
    } else if (slot === 'r') {
      // Inferno (burning ground slows)
      this.dealAoEDamage(entity, target, 400, this.abValue(entity, 'r', 400), {
        cc: { type: StatusEffectType.SLOW, duration: 1500, intensity: 0.2 },
      });
    }
  }

  private executeShadowAbility(entity: Entity, slot: string, target: Vector2D) {
    if (slot === 'q') {
      // Shuriken
      const angle = getAngle(entity.pos, target);
      this.projectiles.push({
        id: `proj-${Math.random()}`,
        pos: { ...entity.pos },
        angle,
        speed: 20,
        damage: this.abValue(entity, 'q', 80) + (entity.abilityPower || 0) * 0.5,
        damageType: DamageType.MAGICAL,
        team: entity.team,
        sourceId: entity.id,
        range: 700,
        distanceTravelled: 0,
        color: '#8800ff',
        cc: { type: StatusEffectType.SLOW, duration: 2000, intensity: 0.25 }
      });
    } else if (slot === 'w') {
      // Shadow Focus: haste buff (BLUE_BUFF). No stealth exists —
      // no flag, no filter, no reveal (D16 audit).
      this.applyBuff(entity, BuffType.BLUE_BUFF, 2000);
    } else if (slot === 'e') {
      // Shadow Dash
      entity.pos = moveTowards(entity.pos, target, 200);
    } else if (slot === 'r') {
      // Assassinate (silences survivors)
      entity.pos = moveTowards(entity.pos, target, 400);
      this.dealAoEDamage(entity, entity.pos, 100, this.abValue(entity, 'r', 500), {
        cc: { type: StatusEffectType.SILENCE, duration: 2000, intensity: 0 },
      });
    }
  }

  private executeTitanAbility(entity: Entity, slot: string, target: Vector2D) {
    if (slot === 'q') {
      // Ground Slam (slows)
      this.dealAoEDamage(entity, entity.pos, 150, this.abValue(entity, 'q', 100), {
        cc: { type: StatusEffectType.SLOW, duration: 2000, intensity: 0.3 },
      });
    } else if (slot === 'w') {
      // Iron Skin (shield + heavy block)
      const sv = this.abValue(entity, 'w', 400);
      entity.shield = sv;
      entity.maxShield = sv;
      entity.shieldEndTime = Date.now() + 5000;
      entity.blockUntil = Date.now() + 2000;
      entity.blockAmount = 0.5;
    } else if (slot === 'e') {
      // Charge (roots enemies at the landing point)
      entity.pos = moveTowards(entity.pos, target, 200);
      this.dealAoEDamage(entity, entity.pos, 120, this.abValue(entity, 'e', 50), {
        cc: { type: StatusEffectType.ROOT, duration: 1200, intensity: 0 },
      });
    } else if (slot === 'r') {
      // Earthshaker (stuns)
      this.dealAoEDamage(entity, entity.pos, 400, this.abValue(entity, 'r', 250), {
        cc: { type: StatusEffectType.STUN, duration: 1500, intensity: 0 },
      });
    }
  }

  private executeHawkAbility(entity: Entity, slot: string, target: Vector2D) {
    if (slot === 'q') {
      // Piercing Arrow
      const angle = getAngle(entity.pos, target);
      this.projectiles.push({
        id: `proj-${Math.random()}`,
        pos: { ...entity.pos },
        angle,
        speed: 25,
        damage: this.abValue(entity, 'q', 150) + (entity.abilityPower || 0) * 0.4,
        damageType: DamageType.MAGICAL,
        team: entity.team,
        sourceId: entity.id,
        range: 1000,
        distanceTravelled: 0,
        color: '#00ff88'
      });
    } else if (slot === 'w') {
      // Eagle Eye (Buff)
      this.applyBuff(entity, BuffType.BOSS_BUFF, 5000);
    } else if (slot === 'e') {
      // Vault (Dash backwards)
      const angle = getAngle(target, entity.pos);
      const backPos = {
        x: entity.pos.x + Math.cos(angle) * 200,
        y: entity.pos.y + Math.sin(angle) * 200
      };
      entity.pos = backPos;
    } else if (slot === 'r') {
      // Rain of Arrows (slows)
      this.dealAoEDamage(entity, target, 250, this.abValue(entity, 'r', 300), {
        cc: { type: StatusEffectType.SLOW, duration: 2000, intensity: 0.25 },
      });
    }
  }

  private dealAoEDamage(attacker: Entity, center: Vector2D, radius: number, damage: number, opts?: { cc?: CCApplication; knockback?: number }) {
    // Ability power scaling (zero AP = unchanged base damage).
    const scaledBase = damage + (attacker.abilityPower || 0) * 0.6;
    for (const entity of this.entities.values()) {
      // Decor TERRAIN takes no AoE (same rule as projectiles/targeting).
      if (entity.team !== attacker.team && !entity.isDead && entity.type !== EntityType.TERRAIN && getDistance(center, entity.pos) < radius) {
        if (this.isNexusShielded(entity)) continue;
        const final = this.resolveHit(attacker, entity, scaledBase, DamageType.MAGICAL, false, false).damage;
        entity.health -= final;
        entity.lastDamageTime = Date.now();
        entity.lastAttackerId = attacker.id;
        this.emit('damage', {
          targetId: entity.id,
          amount: final,
          position: { ...entity.pos },
          type: DamageType.MAGICAL,
          sourceId: attacker.id,
          targetMaxHealth: entity.maxHealth,
        });
        this.maybeWarnNexus(entity, Date.now());
        // Survivors eat the rider effects (corpses don't get CC'd).
        if (entity.health > 0) {
          if (opts?.cc) this.applyCC(entity, opts.cc.type, opts.cc.duration, opts.cc.intensity);
          if (opts?.knockback) this.applyKnockback(entity, center.x, center.y, opts.knockback);
        }
        if (entity.health <= 0) {
          entity.isDead = true;
          entity.deathTime = Date.now();
          entity.deaths++;
          this.clearCC(entity);
          this.playSoundAt('death', entity.pos.x, entity.pos.y, 0.3);
          if (attacker.type === EntityType.CHAMPION) {
            attacker.kills++;
            // Same reward table as the projectile path (single payout).
            this.grantKillRewards(attacker, entity);
          }
          if (entity.type === EntityType.TOWER) {
            this.towersDestroyed[entity.team]++;
          }
          this.emit('kill', {
            targetId: entity.id,
            killerId: attacker.id,
            targetType: entity.type,
            killerType: attacker.type,
          });
          if (entity.type === EntityType.CHAMPION) {
            entity.respawnTimer = Date.now() + 5000;
          }
          this.onEntitySlain(entity, attacker, Date.now());
        }
      }
    }
  }

  private calculateTowerScore(entity: Entity, other: Entity): number {
    const dist = getDistance(entity.pos, other.pos);
    let score = -dist;

    // Minion Priority
    if (other.type === EntityType.MINION) score += 5000;
    else if (other.type === EntityType.CHAMPION) score += 3000;
    else if (other.type === EntityType.TOWER) score += 1000;
    else if (other.type === EntityType.NEXUS) score += 100;

    // Special rule: Ignore champion if a tower is in range
    if (other.type === EntityType.CHAMPION) {
      const towerInRange = Array.from(this.entities.values()).some(e => 
        e.type === EntityType.TOWER && 
        e.team !== entity.team && 
        getDistance(entity.pos, e.pos) <= entity.visionRange
      );
      if (towerInRange) score -= 10000;
    }
    
    return score;
  }
}
