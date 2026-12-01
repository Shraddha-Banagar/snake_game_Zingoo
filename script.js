/* ============================================================
   Snake Rush — game engine, renderer, audio, persistence, UI
   Vanilla JavaScript. No frameworks, no external assets.
   ============================================================ */

(() => {
  'use strict';

  /* ---------- Configuration ---------- */

  const STORAGE_KEY = 'snakeRush.save.v1';
  const GRID_SIZE = 24;
  const CELL = 25;
  const BOARD_SIZE = GRID_SIZE * CELL;
  const COIN_DURATION = 7000;

  const DIRS = {
    up: { x: 0, y: -1 },
    down: { x: 0, y: 1 },
    left: { x: -1, y: 0 },
    right: { x: 1, y: 0 }
  };

  const OPPOSITE = {
    up: 'down',
    down: 'up',
    left: 'right',
    right: 'left'
  };

  const DIFFICULTIES = {
    easy: { tick: 150, obstacles: 4, coinDelay: [5500, 9000], scoreMult: 1 },
    medium: { tick: 115, obstacles: 7, coinDelay: [8000, 12500], scoreMult: 1.25 },
    hard: { tick: 85, obstacles: 10, coinDelay: [11000, 17000], scoreMult: 1.5 }
  };

  const THEMES = [
    { id: 'cyber', name: 'Cyber Cyan', price: 0, head: '#22e8d8', body: '#149dba', tail: '#0b5f91', accent: '#a8fff4' },
    { id: 'magenta', name: 'Neon Magenta', price: 60, head: '#ff4fd8', body: '#b52ba8', tail: '#5c167e', accent: '#ffc1f2' },
    { id: 'lime', name: 'Electric Lime', price: 90, head: '#a6ff3d', body: '#4fbe2c', tail: '#1c6f3d', accent: '#e2ff9c' },
    { id: 'gold', name: 'Solar Gold', price: 120, head: '#ffd34d', body: '#e89322', tail: '#8c4a0e', accent: '#fff0b0' },
    { id: 'ultraviolet', name: 'Ultraviolet', price: 150, head: '#a980ff', body: '#6f45df', tail: '#35207f', accent: '#e0ccff' },
    { id: 'crimson', name: 'Crimson Pulse', price: 180, head: '#ff5470', body: '#c42655', tail: '#6d123b', accent: '#ffb3c2' }
  ];

  const THEME_BY_ID = THEMES.reduce((map, theme) => {
    map[theme.id] = theme;
    return map;
  }, {});

  const CHALLENGE_POOL = [
    { id: 'food-25', title: 'Feast Frenzy', description: 'Eat 25 food in a single run.', target: 25, metric: 'food', reward: 35 },
    { id: 'coins-10', title: 'Coin Collector', description: 'Collect 10 coins across today’s runs.', target: 10, metric: 'coins', reward: 40 },
    { id: 'speed-500', title: 'Velocity Score', description: 'Score 500 points in Speed Mode.', target: 500, metric: 'score', mode: 'speed', reward: 50 },
    { id: 'time-90', title: 'Marathon', description: 'Survive for 90 seconds in one run.', target: 90, metric: 'time', reward: 45 },
    { id: 'classic-15', title: 'Pure Skill', description: 'Eat 15 food in Classic Mode.', target: 15, metric: 'food', mode: 'classic', reward: 25 },
    { id: 'challenge-coins-5', title: 'Hazard Hunter', description: 'Collect 5 coins in Challenge Mode.', target: 5, metric: 'coins', mode: 'challenge', reward: 30 },
    { id: 'challenge-score-350', title: 'Wall Breaker', description: 'Score 350 points in Challenge Mode.', target: 350, metric: 'score', mode: 'challenge', reward: 45 },
    { id: 'food-40', title: 'Bottomless Appetite', description: 'Eat 40 food in a single run.', target: 40, metric: 'food', reward: 55 }
  ];

  /* ---------- Helpers ---------- */

  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
  const cellKey = (x, y) => `${x},${y}`;
  const randomInt = (min, max) => Math.floor(Math.random() * (max - min + 1)) + min;

  function todayKey() {
    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const day = String(now.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  function formatDate(key) {
    const [year, month, day] = key.split('-').map(Number);
    return new Intl.DateTimeFormat('en', { month: 'long', day: 'numeric' }).format(new Date(year, month - 1, day));
  }

  function hashString(value) {
    let hash = 2166136261;
    for (let i = 0; i < value.length; i += 1) {
      hash ^= value.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    return hash >>> 0;
  }

  function mulberry32(seed) {
    return function next() {
      let value = (seed += 0x6d2b79f5);
      value = Math.imul(value ^ (value >>> 15), value | 1);
      value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
      return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
    };
  }

  function seededShuffle(items, seed) {
    const random = mulberry32(seed);
    const copy = items.slice();
    for (let i = copy.length - 1; i > 0; i -= 1) {
      const j = Math.floor(random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }

  function createDaily(dateKey) {
    const selected = seededShuffle(CHALLENGE_POOL, hashString(dateKey)).slice(0, 3);
    return {
      date: dateKey,
      missions: selected.map((template) => ({ ...template, progress: 0, claimed: false }))
    };
  }

  function hexToRgb(hex) {
    let clean = String(hex).replace('#', '');
    if (clean.length === 3) {
      clean = clean.split('').map((char) => char + char).join('');
    }
    const value = parseInt(clean, 16);
    return { r: (value >> 16) & 255, g: (value >> 8) & 255, b: value & 255 };
  }

  function parseColor(value) {
    const color = String(value).trim();
    if (color.startsWith('rgb')) {
      const parts = color.match(/[\d.]+/g) || [0, 0, 0];
      return { r: Number(parts[0]) || 0, g: Number(parts[1]) || 0, b: Number(parts[2]) || 0 };
    }
    return hexToRgb(color);
  }

  function mixColor(from, to, amount) {
    const a = parseColor(from);
    const b = parseColor(to);
    const t = clamp(amount, 0, 1);
    const r = Math.round(a.r + (b.r - a.r) * t);
    const g = Math.round(a.g + (b.g - a.g) * t);
    const blue = Math.round(a.b + (b.b - a.b) * t);
    return `rgb(${r}, ${g}, ${blue})`;
  }

  function readPalette() {
    const styles = window.getComputedStyle(document.documentElement);
    const value = (name) => styles.getPropertyValue(name).trim();
    return {
      canvasBg: value('--canvas-bg'),
      canvasGlow: value('--canvas-glow'),
      canvasGrid: value('--canvas-grid'),
      portalGlow: value('--portal-glow'),
      foodHighlight: value('--food-highlight'),
      foodCore: value('--food-core'),
      foodShadow: value('--food-shadow'),
      foodFade: value('--food-fade'),
      obstacleFill: value('--obstacle-fill'),
      obstacleStroke: value('--obstacle-stroke'),
      obstacleShadow: value('--obstacle-shadow'),
      obstacleHatch: value('--obstacle-hatch'),
      coinShadow: value('--coin-shadow'),
      homeGrid: value('--home-grid'),
      homeHead: value('--home-snake-head'),
      homeTail: value('--home-snake-tail'),
      homeFood: value('--home-food')
    };
  }

  function roundRectPath(ctx, x, y, width, height, radius) {
    const r = Math.min(radius, width / 2, height / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + width, y, x + width, y + height, r);
    ctx.arcTo(x + width, y + height, x, y + height, r);
    ctx.arcTo(x, y + height, x, y, r);
    ctx.arcTo(x, y, x + width, y, r);
    ctx.closePath();
  }

  /* ---------- LocalStorage manager ---------- */

  class StorageManager {
    constructor(key) {
      this.key = key;
      this.memoryFallback = null;
    }

    load() {
      const defaults = {
        coins: 0,
        best: { classic: 0, speed: 0, challenge: 0 },
        unlockedThemes: ['cyber'],
        equippedTheme: 'cyber',
        settings: { sfx: true, music: false, theme: 'dark' },
        daily: null
      };

      let parsed = this.memoryFallback;
      if (parsed === null) {
        try {
          parsed = JSON.parse(window.localStorage.getItem(this.key) || 'null');
        } catch (error) {
          parsed = null;
        }
      }
      if (!parsed || typeof parsed !== 'object') return defaults;

      const best = { ...defaults.best };
      Object.keys(best).forEach((mode) => {
        best[mode] = Math.max(0, Number(parsed.best && parsed.best[mode]) || 0);
      });

      const unlockedThemes = Array.isArray(parsed.unlockedThemes)
        ? parsed.unlockedThemes.filter((id) => Boolean(THEME_BY_ID[id]))
        : [];
      if (!unlockedThemes.includes('cyber')) unlockedThemes.unshift('cyber');

      const equippedTheme = unlockedThemes.includes(parsed.equippedTheme) ? parsed.equippedTheme : 'cyber';

      let daily = null;
      const storedDaily = parsed.daily;
      if (
        storedDaily &&
        storedDaily.date === todayKey() &&
        Array.isArray(storedDaily.missions) &&
        storedDaily.missions.length === 3
      ) {
        daily = {
          date: storedDaily.date,
          missions: storedDaily.missions.map((mission) => ({
            id: String(mission.id || 'mission'),
            title: String(mission.title || 'Mission'),
            description: String(mission.description || ''),
            target: Math.max(1, Number(mission.target) || 1),
            metric: String(mission.metric || ''),
            mode: typeof mission.mode === 'string' ? mission.mode : undefined,
            reward: Math.max(0, Number(mission.reward) || 0),
            progress: clamp(Number(mission.progress) || 0, 0, Math.max(1, Number(mission.target) || 1)),
            claimed: Boolean(mission.claimed)
          }))
        };
      }

      return {
        coins: Math.max(0, Number(parsed.coins) || 0),
        best,
        unlockedThemes,
        equippedTheme,
        settings: {
          sfx: parsed.settings ? parsed.settings.sfx !== false : true,
          music: Boolean(parsed.settings && parsed.settings.music),
          theme: parsed.settings && parsed.settings.theme === 'light' ? 'light' : 'dark'
        },
        daily
      };
    }

    save(data) {
      this.memoryFallback = data;
      try {
        window.localStorage.setItem(this.key, JSON.stringify(data));
      } catch (error) {
        // Storage can be unavailable in private browsing; memory fallback keeps the session playable.
      }
    }
  }

  /* ---------- Web Audio synthesizer ---------- */

  class SoundManager {
    constructor(settings) {
      this.ctx = null;
      this.master = null;
      this.sfxEnabled = settings.sfx;
      this.musicEnabled = settings.music;
      this.active = false;
      this.musicTimer = null;
      this.nextNoteTime = 0;
      this.musicStep = 0;
    }

    unlock() {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextClass) return;
      if (!this.ctx) {
        this.ctx = new AudioContextClass();
        this.master = this.ctx.createGain();
        this.master.gain.value = 0.42;
        this.master.connect(this.ctx.destination);
      }
      if (this.ctx.state === 'suspended') this.ctx.resume();
    }

    playTone({ freq, endFreq, duration, type = 'sine', volume = 0.12, delay = 0, attack = 0.008, channel = 'sfx' }) {
      const enabled = channel === 'music' ? this.musicEnabled : this.sfxEnabled;
      if (!enabled || !this.ctx || !this.master) return;

      const start = this.ctx.currentTime + Math.max(0, delay);
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, start);
      if (endFreq && endFreq > 0) {
        osc.frequency.exponentialRampToValueAtTime(endFreq, start + duration);
      }
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(volume, start + Math.min(attack, duration * 0.5));
      gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
      osc.connect(gain);
      gain.connect(this.master);
      osc.start(start);
      osc.stop(start + duration + 0.03);
    }

    playEat(foodEaten) {
      const base = 430 + Math.min(22, foodEaten) * 14;
      this.playTone({ freq: base, endFreq: base * 1.55, duration: 0.12, type: 'triangle', volume: 0.16 });
      this.playTone({ freq: base * 1.5, duration: 0.06, type: 'sine', volume: 0.06, delay: 0.045 });
    }

    playCoin() {
      this.playTone({ freq: 988, duration: 0.11, type: 'sine', volume: 0.15 });
      this.playTone({ freq: 1319, duration: 0.17, type: 'sine', volume: 0.13, delay: 0.085 });
    }

    playUnlock() {
      [523.25, 659.25, 783.99, 1046.5].forEach((freq, index) => {
        this.playTone({ freq, duration: 0.2, type: 'triangle', volume: 0.12, delay: index * 0.075 });
      });
    }

    playClick() {
      this.playTone({ freq: 620, endFreq: 780, duration: 0.055, type: 'sine', volume: 0.07 });
    }

    playGameOver() {
      this.playTone({ freq: 190, endFreq: 42, duration: 0.62, type: 'sawtooth', volume: 0.17 });
      this.playTone({ freq: 96, endFreq: 34, duration: 0.7, type: 'square', volume: 0.07, delay: 0.07 });
    }

    setSfxEnabled(enabled) {
      this.sfxEnabled = enabled;
    }

    setMusicEnabled(enabled) {
      this.musicEnabled = enabled;
      if (enabled) {
        this.unlock();
        if (this.active) this.startMusic();
      } else {
        this.stopMusic();
      }
    }

    setGameplayActive(active) {
      this.active = active;
      if (active && this.musicEnabled) this.startMusic();
      else this.stopMusic();
    }

    startMusic() {
      if (!this.ctx || this.musicTimer) return;
      this.nextNoteTime = this.ctx.currentTime + 0.05;
      this.musicTimer = window.setInterval(() => this.scheduleMusic(), 220);
      this.scheduleMusic();
    }

    scheduleMusic() {
      if (!this.ctx || !this.active || !this.musicEnabled) return;
      const notes = [110, 164.81, 130.81, 146.83, 98, 130.81, 164.81, 196];
      while (this.nextNoteTime < this.ctx.currentTime + 0.5) {
        const step = this.musicStep % notes.length;
        const delay = Math.max(0, this.nextNoteTime - this.ctx.currentTime);
        this.playTone({
          freq: notes[step],
          endFreq: notes[step] * 0.996,
          duration: 0.9,
          type: 'triangle',
          volume: 0.05,
          attack: 0.14,
          delay,
          channel: 'music'
        });
        if (step % 4 === 0) {
          this.playTone({ freq: 55, duration: 0.75, type: 'sine', volume: 0.035, attack: 0.1, delay, channel: 'music' });
        }
        this.nextNoteTime += 0.5;
        this.musicStep += 1;
      }
    }

    stopMusic() {
      if (this.musicTimer) window.clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
  }

  /* ---------- Canvas renderer ---------- */

  class Renderer {
    constructor(canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.palette = readPalette();
      this.resize();
      window.addEventListener('resize', () => this.resize());
    }

    setPalette() {
      this.palette = readPalette();
    }

    resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      this.canvas.width = BOARD_SIZE * dpr;
      this.canvas.height = BOARD_SIZE * dpr;
      this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    draw(game, time, alpha) {
      const ctx = this.ctx;
      ctx.clearRect(0, 0, BOARD_SIZE, BOARD_SIZE);
      this.drawBackground(time);
      this.drawPortalEdges();
      this.drawObstacles(game);
      this.drawFood(game, time);
      this.drawCoin(game, time);
      this.drawSnake(game, time, alpha);
    }

    drawBackground() {
      const ctx = this.ctx;
      const palette = this.palette;
      const gradient = ctx.createRadialGradient(BOARD_SIZE / 2, 0, 12, BOARD_SIZE / 2, BOARD_SIZE / 2, BOARD_SIZE * 0.82);
      gradient.addColorStop(0, palette.canvasGlow || '#1c1b3a');
      gradient.addColorStop(1, palette.canvasBg || '#0d0f1e');
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, BOARD_SIZE, BOARD_SIZE);

      ctx.strokeStyle = palette.canvasGrid || 'rgba(139, 92, 246, 0.06)';
      ctx.lineWidth = 1;
      for (let i = 0; i <= GRID_SIZE; i += 1) {
        const position = i * CELL + 0.5;
        ctx.beginPath();
        ctx.moveTo(position, 0);
        ctx.lineTo(position, BOARD_SIZE);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(0, position);
        ctx.lineTo(BOARD_SIZE, position);
        ctx.stroke();
      }
    }

    drawPortalEdges() {
      const ctx = this.ctx;
      ctx.save();
      ctx.strokeStyle = this.palette.portalGlow || 'rgba(167, 139, 250, 0.22)';
      ctx.shadowColor = this.palette.portalGlow || 'rgba(167, 139, 250, 0.22)';
      ctx.shadowBlur = 16;
      ctx.lineWidth = 1.5;
      ctx.setLineDash([10, 8]);
      ctx.strokeRect(2, 2, BOARD_SIZE - 4, BOARD_SIZE - 4);
      ctx.restore();
    }

    drawObstacles(game) {
      const ctx = this.ctx;
      game.obstacles.forEach((key) => {
        const [x, y] = key.split(',').map(Number);
        const px = x * CELL + 2;
        const py = y * CELL + 2;
        const size = CELL - 4;
        ctx.save();
        ctx.shadowColor = this.palette.obstacleShadow || 'rgba(124, 92, 252, 0.7)';
        ctx.shadowBlur = 13;
        roundRectPath(ctx, px, py, size, size, 5);
        ctx.fillStyle = this.palette.obstacleFill || 'rgba(88, 52, 170, 0.34)';
        ctx.fill();
        ctx.shadowBlur = 0;
        ctx.strokeStyle = this.palette.obstacleStroke || 'rgba(167, 139, 250, 0.55)';
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.clip();
        ctx.strokeStyle = this.palette.obstacleHatch || 'rgba(255, 138, 61, 0.24)';
        ctx.lineWidth = 2;
        for (let offset = -CELL; offset < CELL * 2; offset += 8) {
          ctx.beginPath();
          ctx.moveTo(px + offset, py + size);
          ctx.lineTo(px + offset + size, py);
          ctx.stroke();
        }
        ctx.restore();
      });
    }

    drawFood(game, time) {
      if (!game.food) return;
      const ctx = this.ctx;
      const x = (game.food.x + 0.5) * CELL;
      const y = (game.food.y + 0.5) * CELL;
      const radius = CELL * 0.32 * (1 + Math.sin(time * 0.006) * 0.09);
      const glow = ctx.createRadialGradient(x - 2, y - 2, 1, x, y, radius * 2.2);
      glow.addColorStop(0, this.palette.foodHighlight || '#fff3d6');
      glow.addColorStop(0.35, this.palette.foodCore || '#ff8a3d');
      glow.addColorStop(1, this.palette.foodFade || 'rgba(255, 138, 61, 0)');
      ctx.save();
      ctx.shadowColor = this.palette.foodShadow || 'rgba(255, 138, 61, 0.72)';
      ctx.shadowBlur = 22;
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(x, y, radius * 2.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.fillStyle = this.palette.foodCore || '#ff8a3d';
      ctx.beginPath();
      ctx.arc(x, y, radius * 0.66, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.7)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    drawCoin(game, time) {
      if (!game.coin) return;
      const ctx = this.ctx;
      const x = (game.coin.x + 0.5) * CELL;
      const y = (game.coin.y + 0.5) * CELL;
      const fade = clamp((game.coin.expiresAt - time) / 1200, 0, 1);
      const spin = 0.22 + Math.abs(Math.cos(time * 0.005 + game.coin.phase)) * 0.78;
      const radius = CELL * 0.34;

      ctx.save();
      ctx.globalAlpha = fade;
      ctx.translate(x, y);
      ctx.scale(spin, 1);
      ctx.shadowColor = this.palette.coinShadow || 'rgba(255, 184, 77, 0.7)';
      ctx.shadowBlur = 18;
      const gold = ctx.createRadialGradient(-3, -4, 1, 0, 0, radius * 1.25);
      gold.addColorStop(0, '#fff6c6');
      gold.addColorStop(0.5, '#ffc857');
      gold.addColorStop(1, '#b56d0c');
      ctx.fillStyle = gold;
      ctx.beginPath();
      ctx.arc(0, 0, radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.strokeStyle = 'rgba(255, 248, 205, 0.85)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(0, 0, radius * 0.72, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#5a3504';
      ctx.font = 'bold 12px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('$', 0, 1);
      ctx.restore();
    }

    drawSnake(game, time, alpha) {
      const ctx = this.ctx;
      const theme = THEME_BY_ID[game.themeId] || THEMES[0];
      const length = game.snake.length;

      // Take the shortest grid path during a portal crossing so segments never streak across the board.
      const wrappedDelta = (delta) => {
        if (delta > GRID_SIZE / 2) return delta - GRID_SIZE;
        if (delta < -GRID_SIZE / 2) return delta + GRID_SIZE;
        return delta;
      };

      for (let i = length - 1; i >= 0; i -= 1) {
        const current = game.snake[i];
        const previous = game.prevSnake[i] || game.prevSnake[game.prevSnake.length - 1] || current;
        const isHead = i === 0;
        const ratio = length > 1 ? i / (length - 1) : 0;
        const size = isHead ? CELL - 2 : CELL - 4;
        const offset = (CELL - size) / 2;
        const x = (previous.x + wrappedDelta(current.x - previous.x) * alpha) * CELL + offset;
        const y = (previous.y + wrappedDelta(current.y - previous.y) * alpha) * CELL + offset;
        const color = isHead ? theme.head : mixColor(theme.body, theme.tail, ratio);

        // Draw a mirrored copy whenever a segment straddles a wrap edge.
        const xs = [x];
        const ys = [y];
        if (x < 0) xs.push(x + BOARD_SIZE);
        if (x + size > BOARD_SIZE) xs.push(x - BOARD_SIZE);
        if (y < 0) ys.push(y + BOARD_SIZE);
        if (y + size > BOARD_SIZE) ys.push(y - BOARD_SIZE);

        xs.forEach((px) => {
          ys.forEach((py) => {
            ctx.save();
            ctx.shadowColor = theme.head;
            ctx.shadowBlur = isHead ? 19 : 9;
            roundRectPath(ctx, px, py, size, size, isHead ? 8 : 6);
            ctx.fillStyle = color;
            ctx.fill();
            ctx.shadowBlur = 0;
            ctx.strokeStyle = 'rgba(255, 255, 255, 0.13)';
            ctx.lineWidth = 1;
            ctx.stroke();
            roundRectPath(ctx, px + 3, py + 3, size - 6, size - 6, 4);
            ctx.fillStyle = 'rgba(255, 255, 255, 0.07)';
            ctx.fill();
            ctx.restore();

            if (isHead) this.drawFace(theme, px, py, size, game.direction);
          });
        });
      }
    }

    drawFace(theme, x, y, size, direction) {
      const ctx = this.ctx;
      const centerX = x + size / 2;
      const centerY = y + size / 2;
      const perpX = -direction.y;
      const perpY = direction.x;
      const eyeOffset = size * 0.19;
      const sideOffset = size * 0.18;

      ctx.save();
      ctx.fillStyle = 'rgba(3, 8, 18, 0.92)';
      [sideOffset, -sideOffset].forEach((side) => {
        ctx.beginPath();
        ctx.arc(centerX + direction.x * eyeOffset + perpX * side, centerY + direction.y * eyeOffset + perpY * side, 2.1, 0, Math.PI * 2);
        ctx.fill();
      });
      ctx.fillStyle = theme.accent;
      ctx.shadowColor = theme.accent;
      ctx.shadowBlur = 8;
      ctx.beginPath();
      ctx.arc(centerX + direction.x * size * 0.38, centerY + direction.y * size * 0.38, 1.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    drawThemePreview(canvas, theme, time) {
      const ctx = canvas.getContext('2d');
      const width = 200;
      const height = 58;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      if (canvas.width !== width * dpr || canvas.height !== height * dpr) {
        canvas.width = width * dpr;
        canvas.height = height * dpr;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);

      const background = ctx.createRadialGradient(width / 2, 0, 4, width / 2, height / 2, width * 0.7);
      background.addColorStop(0, this.palette.canvasGlow || '#1c1b3a');
      background.addColorStop(1, this.palette.canvasBg || '#0d0f1e');
      ctx.fillStyle = background;
      ctx.fillRect(0, 0, width, height);

      ctx.strokeStyle = this.palette.canvasGrid || 'rgba(139, 92, 246, 0.06)';
      for (let x = 0; x < width; x += 18) {
        ctx.beginPath();
        ctx.moveTo(x + 0.5, 0);
        ctx.lineTo(x + 0.5, height);
        ctx.stroke();
      }

      const bob = Math.sin(time * 0.004) * 1.5;
      for (let i = 5; i >= 0; i -= 1) {
        const x = 16 + i * 21;
        const y = 19 + bob;
        const isHead = i === 0;
        const size = isHead ? 19 : 17;
        ctx.save();
        ctx.shadowColor = theme.head;
        ctx.shadowBlur = isHead ? 15 : 7;
        roundRectPath(ctx, x, y, size, size, 6);
        ctx.fillStyle = isHead ? theme.head : mixColor(theme.body, theme.tail, i / 5);
        ctx.fill();
        ctx.restore();
      }

      const orbX = 165;
      const orbY = 28 + Math.sin(time * 0.006 + 1) * 2;
      const glow = ctx.createRadialGradient(orbX, orbY, 1, orbX, orbY, 16);
      glow.addColorStop(0, this.palette.foodHighlight || '#fff3d6');
      glow.addColorStop(0.4, this.palette.foodCore || '#ff8a3d');
      glow.addColorStop(1, this.palette.foodFade || 'rgba(255, 138, 61, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(orbX, orbY, 16, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  /* ---------- Ambient home-screen backdrop ---------- */

  class HomeBackdrop {
    constructor(canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.palette = readPalette();
      this.cell = 56;
      this.tickMs = 190;
      this.raf = 0;
      this.running = false;
      this.loop = this.loop.bind(this);
      this.resize();
      window.addEventListener('resize', () => this.resize());
    }

    setPalette() {
      this.palette = readPalette();
    }

    resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      this.width = window.innerWidth;
      this.height = window.innerHeight;
      this.canvas.width = this.width * dpr;
      this.canvas.height = this.height * dpr;
      this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      this.cols = Math.max(8, Math.ceil(this.width / this.cell));
      this.rows = Math.max(8, Math.ceil(this.height / this.cell));
      this.reset();
      if (!this.running) this.draw(1);
    }

    reset() {
      this.directions = [{ x: 1, y: 0 }, { x: 0, y: 1 }, { x: -1, y: 0 }, { x: 0, y: -1 }];
      this.legSteps = [
        Math.max(5, Math.floor(this.cols * 0.55)),
        Math.max(3, Math.floor(this.rows * 0.32)),
        Math.max(5, Math.floor(this.cols * 0.55)),
        Math.max(3, Math.floor(this.rows * 0.32))
      ];
      const startX = 2;
      const startY = Math.max(1, Math.floor(this.rows * 0.42));
      this.snake = Array.from({ length: 10 }, (_, index) => ({
        x: (startX - index + this.cols * 2) % this.cols,
        y: startY
      }));
      this.prevSnake = this.cloneSnake();
      this.leg = 0;
      this.legStep = 0;
      this.direction = this.directions[0];
      this.accumulator = 0;
      this.lastFrame = performance.now();
    }

    cloneSnake() {
      return this.snake.map((segment) => ({ x: segment.x, y: segment.y }));
    }

    start() {
      if (this.running) return;
      this.running = true;
      this.lastFrame = performance.now();
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        this.draw(1);
        return;
      }
      this.raf = requestAnimationFrame(this.loop);
    }

    stop() {
      this.running = false;
      if (this.raf) cancelAnimationFrame(this.raf);
      this.raf = 0;
    }

    loop(timestamp) {
      if (!this.running) return;
      const delta = Math.min(80, Math.max(0, timestamp - this.lastFrame));
      this.lastFrame = timestamp;
      this.accumulator += delta;
      while (this.accumulator >= this.tickMs) {
        this.accumulator -= this.tickMs;
        this.advance();
      }
      this.draw(this.accumulator / this.tickMs);
      this.raf = requestAnimationFrame(this.loop);
    }

    advance() {
      if (this.legStep >= this.legSteps[this.leg]) {
        this.leg = (this.leg + 1) % this.directions.length;
        this.legStep = 0;
      }
      this.direction = this.directions[this.leg];
      this.prevSnake = this.cloneSnake();
      const head = this.snake[0];
      this.snake.unshift({
        x: (head.x + this.direction.x + this.cols) % this.cols,
        y: (head.y + this.direction.y + this.rows) % this.rows
      });
      this.snake.pop();
      this.legStep += 1;
    }

    draw(alpha) {
      const ctx = this.ctx;
      const palette = this.palette;
      const boardWidth = this.cols * this.cell;
      const boardHeight = this.rows * this.cell;
      ctx.clearRect(0, 0, this.width, this.height);

      ctx.save();
      ctx.strokeStyle = palette.homeGrid || 'rgba(139, 92, 246, 0.05)';
      ctx.lineWidth = 1;
      for (let x = 0; x <= boardWidth; x += this.cell) {
        ctx.beginPath();
        ctx.moveTo(x + 0.5, 0);
        ctx.lineTo(x + 0.5, boardHeight);
        ctx.stroke();
      }
      for (let y = 0; y <= boardHeight; y += this.cell) {
        ctx.beginPath();
        ctx.moveTo(0, y + 0.5);
        ctx.lineTo(boardWidth, y + 0.5);
        ctx.stroke();
      }
      ctx.restore();

      const wrappedDelta = (delta, count) => {
        if (delta > count / 2) return delta - count;
        if (delta < -count / 2) return delta + count;
        return delta;
      };
      const tail = palette.homeTail || '#7c5cfc';
      const headColor = palette.homeHead || '#a855f7';
      const size = this.cell - 12;
      const offset = (this.cell - size) / 2;

      for (let i = this.snake.length - 1; i >= 0; i -= 1) {
        const current = this.snake[i];
        const previous = this.prevSnake[i] || current;
        const ratio = this.snake.length > 1 ? i / (this.snake.length - 1) : 0;
        const x = (previous.x + wrappedDelta(current.x - previous.x, this.cols) * alpha) * this.cell + offset;
        const y = (previous.y + wrappedDelta(current.y - previous.y, this.rows) * alpha) * this.cell + offset;
        const xs = [x];
        const ys = [y];
        if (x < 0) xs.push(x + boardWidth);
        if (x + size > this.width) xs.push(x - boardWidth);
        if (y < 0) ys.push(y + boardHeight);
        if (y + size > this.height) ys.push(y - boardHeight);

        xs.forEach((px) => {
          ys.forEach((py) => {
            ctx.save();
            ctx.globalAlpha = 0.48 - ratio * 0.22;
            ctx.shadowColor = headColor;
            ctx.shadowBlur = i === 0 ? 18 : 8;
            roundRectPath(ctx, px, py, size, size, 9);
            ctx.fillStyle = mixColor(tail, headColor, 1 - ratio);
            ctx.fill();
            ctx.restore();
          });
        });
      }

      const lead = this.snake[0];
      const orbX = ((lead.x + this.direction.x + this.cols) % this.cols + 0.5) * this.cell;
      const orbY = ((lead.y + this.direction.y + this.rows) % this.rows + 0.5) * this.cell;
      const orb = ctx.createRadialGradient(orbX, orbY, 1, orbX, orbY, 20);
      orb.addColorStop(0, palette.foodHighlight || '#fff3d6');
      orb.addColorStop(0.35, palette.homeFood || '#ff8a3d');
      orb.addColorStop(1, palette.foodFade || 'rgba(255, 138, 61, 0)');
      ctx.save();
      ctx.globalAlpha = 0.42;
      ctx.fillStyle = orb;
      ctx.beginPath();
      ctx.arc(orbX, orbY, 20, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  /* ---------- Game engine ---------- */

  class Game {
    constructor(renderer, sound, callbacks) {
      this.renderer = renderer;
      this.sound = sound;
      this.callbacks = callbacks;
      this.loop = this.loop.bind(this);
      this.raf = 0;
      this.running = false;
      this.paused = false;
      this.over = false;
      this.obstacles = new Set();
      this.snake = [];
      this.prevSnake = [];
      this.inputQueue = [];
    }

    start(mode, difficulty, themeId) {
      this.stop();
      const config = DIFFICULTIES[difficulty];
      this.mode = mode;
      this.difficulty = difficulty;
      this.themeId = themeId;
      this.baseTick = config.tick;
      this.tickInterval = config.tick + (mode === 'challenge' ? 4 : 0);
      this.snake = [{ x: 8, y: 12 }, { x: 7, y: 12 }, { x: 6, y: 12 }];
      this.prevSnake = this.cloneSnake(this.snake);
      this.directionName = 'right';
      this.direction = DIRS.right;
      this.inputQueue = [];
      this.score = 0;
      this.foodEaten = 0;
      this.coinsCollected = 0;
      this.elapsed = 0;
      this.accumulator = 0;
      this.food = null;
      this.coin = null;
      this.obstacles = new Set();
      this.paused = false;
      this.over = false;
      this.running = true;

      if (mode === 'challenge') {
        for (let i = 0; i < config.obstacles; i += 1) this.addObstacle();
      }
      this.spawnFood();
      this.nextCoinAt = performance.now() + randomInt(config.coinDelay[0], config.coinDelay[1]);
      this.lastFrame = performance.now();
      this.raf = requestAnimationFrame(this.loop);
    }

    stop() {
      if (this.raf) cancelAnimationFrame(this.raf);
      this.raf = 0;
      this.running = false;
    }

    cloneSnake(snake) {
      return snake.map((segment) => ({ x: segment.x, y: segment.y }));
    }

    loop(timestamp) {
      if (!this.running) return;
      const delta = Math.min(100, Math.max(0, timestamp - this.lastFrame));
      this.lastFrame = timestamp;

      if (!this.paused && !this.over) {
        this.elapsed += delta;
        this.accumulator += delta;
        while (this.accumulator >= this.tickInterval && !this.over) {
          this.accumulator -= this.tickInterval;
          this.tick();
        }
        this.handleCoin(timestamp);
      }

      if (!this.running) return;
      const alpha = this.paused || this.over ? 1 : clamp(this.accumulator / this.tickInterval, 0, 1);
      this.renderer.draw(this, timestamp, alpha);
      this.raf = requestAnimationFrame(this.loop);
    }

    tick() {
      this.prevSnake = this.cloneSnake(this.snake);

      if (this.inputQueue.length) {
        const nextName = this.inputQueue.shift();
        if (nextName !== this.directionName && nextName !== OPPOSITE[this.directionName]) {
          this.directionName = nextName;
          this.direction = DIRS[nextName];
        }
      }

      const head = this.snake[0];
      // All four edges are safe portals; only body and hazard collisions end a run.
      const nextX = (head.x + this.direction.x + GRID_SIZE) % GRID_SIZE;
      const nextY = (head.y + this.direction.y + GRID_SIZE) % GRID_SIZE;

      if (this.obstacles.has(cellKey(nextX, nextY))) {
        this.gameOver();
        return;
      }

      const willEat = Boolean(this.food && this.food.x === nextX && this.food.y === nextY);
      const bodyLimit = willEat ? this.snake.length : this.snake.length - 1;
      for (let i = 0; i < bodyLimit; i += 1) {
        if (this.snake[i].x === nextX && this.snake[i].y === nextY) {
          this.gameOver();
          return;
        }
      }

      this.snake.unshift({ x: nextX, y: nextY });

      if (this.coin && this.coin.x === nextX && this.coin.y === nextY) this.collectCoin();
      if (willEat) this.handleEat();
      else this.snake.pop();
    }

    handleEat() {
      const config = DIFFICULTIES[this.difficulty];
      this.foodEaten += 1;
      const speedBonus = this.mode === 'speed' ? Math.min(20, Math.floor(this.foodEaten / 5) * 2) : 0;
      const points = Math.round((10 + speedBonus) * config.scoreMult);
      this.score += points;
      this.food = null;

      if (this.mode === 'speed') {
        this.tickInterval = Math.max(58, this.baseTick * Math.pow(0.94, this.foodEaten));
      }
      if (this.mode === 'challenge') {
        if (this.foodEaten % 6 === 0) this.addObstacle();
        if (this.foodEaten % 12 === 0) this.shiftObstacles();
      }

      this.spawnFood();
      this.sound.playEat(this.foodEaten);
      this.callbacks.onScore(this);
      this.callbacks.onDailyFood(this);
    }

    collectCoin() {
      this.coin = null;
      this.coinsCollected += 1;
      const config = DIFFICULTIES[this.difficulty];
      this.nextCoinAt = performance.now() + randomInt(config.coinDelay[0], config.coinDelay[1]);
      this.sound.playCoin();
      this.callbacks.onCoin(this);
      this.callbacks.onDailyCoin(this);
    }

    handleCoin(now) {
      const config = DIFFICULTIES[this.difficulty];
      if (this.coin && now >= this.coin.expiresAt) {
        this.coin = null;
        this.nextCoinAt = now + randomInt(config.coinDelay[0], config.coinDelay[1]);
      }
      if (!this.coin && now >= this.nextCoinAt) this.spawnCoin(now);
    }

    freeCells(extraCheck) {
      const cells = [];
      for (let y = 0; y < GRID_SIZE; y += 1) {
        for (let x = 0; x < GRID_SIZE; x += 1) {
          if (this.snake.some((segment) => segment.x === x && segment.y === y)) continue;
          if (this.obstacles.has(cellKey(x, y))) continue;
          if (this.food && this.food.x === x && this.food.y === y) continue;
          if (this.coin && this.coin.x === x && this.coin.y === y) continue;
          if (extraCheck && !extraCheck(x, y)) continue;
          cells.push({ x, y });
        }
      }
      return cells;
    }

    spawnFood() {
      const cells = this.freeCells();
      if (!cells.length) {
        this.food = null;
        return;
      }
      const choice = cells[randomInt(0, cells.length - 1)];
      this.food = { x: choice.x, y: choice.y };
    }

    spawnCoin(now) {
      const cells = this.freeCells();
      if (!cells.length) {
        this.nextCoinAt = now + 3000;
        return;
      }
      const choice = cells[randomInt(0, cells.length - 1)];
      this.coin = {
        x: choice.x,
        y: choice.y,
        expiresAt: now + COIN_DURATION,
        phase: Math.random() * Math.PI * 2
      };
    }

    addObstacle() {
      const head = this.snake[0];
      if (!head) return;
      const cells = this.freeCells((x, y) =>
        x > 0 && x < GRID_SIZE - 1 &&
        y > 0 && y < GRID_SIZE - 1 &&
        Math.abs(x - head.x) + Math.abs(y - head.y) > 2
      );
      if (!cells.length) return;
      const choice = cells[randomInt(0, cells.length - 1)];
      this.obstacles.add(cellKey(choice.x, choice.y));
    }

    shiftObstacles() {
      const config = DIFFICULTIES[this.difficulty];
      const count = config.obstacles + Math.min(6, Math.floor(this.foodEaten / 6));
      this.obstacles.clear();
      for (let i = 0; i < count; i += 1) this.addObstacle();
    }

    gameOver() {
      if (this.over) return;
      this.over = true;
      this.accumulator = 0;
      this.sound.playGameOver();
      this.sound.setGameplayActive(false);
      this.callbacks.onGameOver(this);
      this.running = false;
    }
  }

  /* ---------- UI controller ---------- */

  const store = new StorageManager(STORAGE_KEY);
  let profile;
  let sound;
  let renderer;
  let homeBackdrop;
  let game;
  let selectedMode = 'classic';
  let selectedDifficulty = 'medium';
  let activeModal = null;
  let lastFocused = null;
  let previewLoop = 0;
  let toastTimer = 0;
  let touchStart = null;

  let dom = {};

  function init() {
    dom = {
      body: document.body,
      root: document.documentElement,
      screens: Array.from(document.querySelectorAll('.screen')),
      homeScreen: document.getElementById('home-screen'),
      gameScreen: document.getElementById('game-screen'),
      modeSelector: document.getElementById('mode-selector'),
      difficultySelector: document.getElementById('difficulty-selector'),
      playBtn: document.getElementById('play-btn'),
      themeToggle: document.getElementById('theme-toggle'),
      themeColor: document.getElementById('theme-color'),
      homeCanvas: document.getElementById('home-canvas'),
      canvas: document.getElementById('game-canvas'),
      hudScore: document.getElementById('hud-score'),
      hudBest: document.getElementById('hud-best'),
      hudCoins: document.getElementById('hud-coins'),
      pauseBtn: document.getElementById('pause-btn'),
      pauseOverlay: document.getElementById('pause-overlay'),
      resumeBtn: document.getElementById('resume-btn'),
      pauseHomeBtn: document.getElementById('pause-home-btn'),
      gameOver: document.getElementById('game-over'),
      finalScore: document.getElementById('final-score'),
      earnedCoins: document.getElementById('earned-coins'),
      bestBadge: document.getElementById('best-badge'),
      bestModeLabel: document.getElementById('best-mode-label'),
      restartBtn: document.getElementById('restart-btn'),
      gameOverHomeBtn: document.getElementById('game-over-home-btn'),
      themeModal: document.getElementById('theme-modal'),
      themeGrid: document.getElementById('theme-grid'),
      themeWallet: document.getElementById('theme-wallet'),
      dailyModal: document.getElementById('daily-modal'),
      dailyDate: document.getElementById('daily-date'),
      missionList: document.getElementById('mission-list'),
      helpModal: document.getElementById('help-modal'),
      settingsSection: document.getElementById('settings-section'),
      sfxToggle: document.getElementById('sfx-toggle'),
      musicToggle: document.getElementById('music-toggle'),
      toast: document.getElementById('toast')
    };

    profile = store.load();
    ensureDailyFresh();
    renderer = new Renderer(dom.canvas);
    homeBackdrop = new HomeBackdrop(dom.homeCanvas);
    sound = new SoundManager(profile.settings);
    game = new Game(renderer, sound, {
      onScore: handleScore,
      onCoin: handleCoin,
      onDailyFood: updateDailyFood,
      onDailyCoin: updateDailyCoin,
      onGameOver: handleGameOver
    });

    applyAccent();
    applyVisualTheme();
    applySettingsToUI();
    setScreen('home');
    updateHud();
    wireEvents();
    requestAnimationFrame(alignPillIndicators);
    window.addEventListener('resize', alignPillIndicators);
    window.addEventListener('beforeunload', () => store.save(profile));
  }

  function wireEvents() {
    dom.modeSelector.querySelectorAll('.pill').forEach((button) => {
      button.addEventListener('click', () => selectOption('mode', button.dataset.mode, button));
    });
    dom.difficultySelector.querySelectorAll('.pill').forEach((button) => {
      button.addEventListener('click', () => selectOption('difficulty', button.dataset.difficulty, button));
    });

    dom.playBtn.addEventListener('click', startGame);
    dom.themeToggle.addEventListener('click', toggleVisualTheme);
    dom.pauseBtn.addEventListener('click', togglePause);
    dom.resumeBtn.addEventListener('click', togglePause);
    dom.pauseHomeBtn.addEventListener('click', goHome);
    dom.restartBtn.addEventListener('click', startGame);
    dom.gameOverHomeBtn.addEventListener('click', goHome);

    document.getElementById('theme-open').addEventListener('click', () => openModal(dom.themeModal));
    document.getElementById('daily-open').addEventListener('click', () => openModal(dom.dailyModal));
    document.getElementById('help-open').addEventListener('click', () => openModal(dom.helpModal));
    document.getElementById('settings-open').addEventListener('click', () => {
      openModal(dom.helpModal);
      dom.settingsSection.scrollIntoView({ block: 'center', behavior: 'smooth' });
    });

    document.querySelectorAll('[data-close]').forEach((button) => {
      button.addEventListener('click', closeModal);
    });
    document.querySelectorAll('.overlay').forEach((overlay) => {
      overlay.addEventListener('click', (event) => {
        if (event.target === overlay && overlay !== dom.gameOver) closeModal();
      });
    });

    dom.sfxToggle.addEventListener('change', (event) => {
      profile.settings.sfx = event.target.checked;
      sound.setSfxEnabled(profile.settings.sfx);
      store.save(profile);
      if (profile.settings.sfx) {
        sound.unlock();
        sound.playClick();
      }
    });
    dom.musicToggle.addEventListener('change', (event) => {
      profile.settings.music = event.target.checked;
      store.save(profile);
      sound.setMusicEnabled(profile.settings.music);
    });

    document.addEventListener('keydown', handleKeydown);

    dom.canvas.addEventListener('touchstart', (event) => {
      if (!game || game.paused || game.over) return;
      const touch = event.changedTouches[0];
      touchStart = { x: touch.clientX, y: touch.clientY, id: touch.identifier };
      event.preventDefault();
    }, { passive: false });

    dom.canvas.addEventListener('touchmove', (event) => {
      if (touchStart) event.preventDefault();
    }, { passive: false });

    dom.canvas.addEventListener('touchend', (event) => {
      if (!touchStart) return;
      const touch = Array.from(event.changedTouches).find((item) => item.identifier === touchStart.id) || event.changedTouches[0];
      const dx = touch.clientX - touchStart.x;
      const dy = touch.clientY - touchStart.y;
      touchStart = null;
      event.preventDefault();
      if (Math.max(Math.abs(dx), Math.abs(dy)) < 24) return;
      if (Math.abs(dx) > Math.abs(dy)) queueDirection(dx > 0 ? 'right' : 'left');
      else queueDirection(dy > 0 ? 'down' : 'up');
    }, { passive: false });
  }

  function selectOption(group, value, button) {
    if (group === 'mode') selectedMode = value;
    else selectedDifficulty = value;
    const container = group === 'mode' ? dom.modeSelector : dom.difficultySelector;
    container.querySelectorAll('.pill').forEach((pill) => {
      const selected = pill === button;
      pill.classList.toggle('is-selected', selected);
      pill.setAttribute('aria-pressed', String(selected));
    });
    movePillIndicator(container, button);
    sound.unlock();
    sound.playClick();
    updateHud();
  }

  function setScreen(name) {
    dom.screens.forEach((screen) => screen.classList.toggle('is-active', screen.id === `${name}-screen`));
    dom.body.dataset.screen = name;
    if (name === 'home') homeBackdrop.start();
    else homeBackdrop.stop();
  }

  function startGame() {
    closeModal();
    dom.gameOver.hidden = true;
    dom.pauseOverlay.hidden = true;
    dom.body.classList.remove('is-paused');
    sound.unlock();
    sound.playClick();
    game.start(selectedMode, selectedDifficulty, profile.equippedTheme);
    setScreen('game');
    sound.setGameplayActive(true);
    updateHud();
  }

  function goHome() {
    game.stop();
    sound.setGameplayActive(false);
    dom.gameOver.hidden = true;
    dom.pauseOverlay.hidden = true;
    dom.body.classList.remove('is-paused');
    setScreen('home');
    updateHud();
  }

  function togglePause() {
    if (!game || !game.running || game.over) return;
    game.paused = !game.paused;
    dom.pauseOverlay.hidden = !game.paused;
    dom.body.classList.toggle('is-paused', game.paused);
    dom.pauseBtn.setAttribute('aria-label', game.paused ? 'Resume game' : 'Pause game');
    sound.setGameplayActive(!game.paused && profile.settings.music);
    if (game.paused) (dom.resumeBtn).focus();
  }

  function handleKeydown(event) {
    const key = event.key.toLowerCase();

    if (key === 'escape') {
      if (activeModal) closeModal();
      else if (dom.body.dataset.screen === 'game' && game && !game.over) togglePause();
      return;
    }

    if (activeModal) return;

    if (dom.body.dataset.screen === 'game') {
      if (game && game.over && key === 'r') {
        event.preventDefault();
        startGame();
        return;
      }
      if (key === ' ' || key === 'spacebar') {
        event.preventDefault();
        togglePause();
        return;
      }
      const directions = {
        arrowup: 'up', w: 'up',
        arrowdown: 'down', s: 'down',
        arrowleft: 'left', a: 'left',
        arrowright: 'right', d: 'right'
      };
      if (directions[key]) {
        event.preventDefault();
        queueDirection(directions[key]);
      }
    }
  }

  function queueDirection(name) {
    if (!game || game.paused || game.over) return;
    const last = game.inputQueue.length ? game.inputQueue[game.inputQueue.length - 1] : game.directionName;
    if (name === last || name === OPPOSITE[last]) return;
    if (game.inputQueue.length < 2) game.inputQueue.push(name);
  }

  function handleScore(currentGame) {
    dom.hudScore.textContent = String(currentGame.score);
    const best = Math.max(profile.best[currentGame.mode] || 0, currentGame.score);
    dom.hudBest.textContent = String(best);
  }

  function handleCoin() {
    profile.coins += 1;
    store.save(profile);
    updateHud();
    if (activeModal === dom.themeModal) renderThemes();
  }

  function handleGameOver(currentGame) {
    const bestBefore = profile.best[currentGame.mode] || 0;
    const isBest = currentGame.score > bestBefore;
    if (isBest) profile.best[currentGame.mode] = currentGame.score;
    store.save(profile);

    dom.finalScore.textContent = String(currentGame.score);
    dom.earnedCoins.textContent = String(currentGame.coinsCollected);
    dom.bestBadge.hidden = !isBest;
    dom.bestModeLabel.textContent = currentGame.mode.toUpperCase();
    dom.pauseOverlay.hidden = true;
    dom.body.classList.remove('is-paused');
    dom.gameOver.hidden = false;
    updateHud();
    updateDailyFinal(currentGame);
    window.setTimeout(() => dom.restartBtn.focus(), 40);
  }

  function updateHud() {
    const inGame = dom.body && dom.body.dataset.screen === 'game';
    const currentScore = inGame && game ? game.score : 0;
    const bestMode = inGame && game ? game.mode : selectedMode;
    dom.hudScore.textContent = String(currentScore);
    dom.hudBest.textContent = String(profile.best[bestMode] || 0);
    dom.hudCoins.textContent = String(profile.coins);
    dom.themeWallet.textContent = String(profile.coins);
  }

  /* ---------- Modal management ---------- */

  function openModal(modal) {
    if (activeModal && activeModal !== modal) closeModal(false);
    if (!activeModal) lastFocused = document.activeElement;
    activeModal = modal;
    modal.hidden = false;
    const focusTarget = modal.querySelector('.close-btn') || modal.querySelector('button');
    if (focusTarget) focusTarget.focus();

    if (modal === dom.themeModal) {
      renderThemes();
      startThemePreviews();
    }
    if (modal === dom.dailyModal) renderDaily();
  }

  function closeModal(restoreFocus = true) {
    if (!activeModal) return;
    if (activeModal === dom.themeModal) {
      if (previewLoop) cancelAnimationFrame(previewLoop);
      previewLoop = 0;
    }
    activeModal.hidden = true;
    activeModal = null;
    if (restoreFocus && lastFocused && typeof lastFocused.focus === 'function') lastFocused.focus();
    lastFocused = null;
  }

  function applySettingsToUI() {
    dom.sfxToggle.checked = profile.settings.sfx;
    dom.musicToggle.checked = profile.settings.music;
  }

  function movePillIndicator(container, button) {
    const indicator = container.querySelector('.pill-indicator');
    if (!indicator || !button) return;
    indicator.style.width = `${button.offsetWidth}px`;
    indicator.style.transform = `translateX(${button.offsetLeft - 4}px)`;
  }

  function alignPillIndicators() {
    movePillIndicator(dom.modeSelector, dom.modeSelector.querySelector('.pill.is-selected'));
    movePillIndicator(dom.difficultySelector, dom.difficultySelector.querySelector('.pill.is-selected'));
  }

  function applyVisualTheme() {
    const mode = profile.settings.theme === 'light' ? 'light' : 'dark';
    const switchingToLight = mode === 'dark';
    dom.root.dataset.theme = mode;
    dom.themeToggle.setAttribute('aria-label', switchingToLight ? 'Switch to light theme' : 'Switch to dark theme');
    dom.themeToggle.dataset.tooltip = switchingToLight ? 'Light Mode' : 'Dark Mode';
    dom.themeColor.setAttribute('content', switchingToLight ? '#0D0F1E' : '#F5F4FA');
    renderer.setPalette();
    homeBackdrop.setPalette();
    homeBackdrop.draw(1);
  }

  function toggleVisualTheme() {
    profile.settings.theme = profile.settings.theme === 'light' ? 'dark' : 'light';
    store.save(profile);
    sound.unlock();
    sound.playClick();
    applyVisualTheme();
    showToast(`${profile.settings.theme === 'light' ? 'Light' : 'Dark'} mode enabled`);
  }

  function applyAccent() {
    const theme = THEME_BY_ID[profile.equippedTheme] || THEMES[0];
    const rgb = hexToRgb(theme.head);
    dom.root.style.setProperty('--snake-accent', theme.head);
    dom.root.style.setProperty('--snake-accent-rgb', `${rgb.r}, ${rgb.g}, ${rgb.b}`);
  }

  function showToast(message) {
    dom.toast.textContent = message;
    dom.toast.classList.add('is-visible');
    if (toastTimer) window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => dom.toast.classList.remove('is-visible'), 2200);
  }

  /* ---------- Theme store ---------- */

  function renderThemes() {
    dom.themeWallet.textContent = String(profile.coins);
    dom.themeGrid.innerHTML = '';

    THEMES.forEach((theme, index) => {
      const unlocked = profile.unlockedThemes.includes(theme.id);
      const equipped = profile.equippedTheme === theme.id;
      const affordable = profile.coins >= theme.price;
      const item = document.createElement('article');
      item.className = `theme-item${equipped ? ' is-equipped' : ''}`;

      const preview = document.createElement('canvas');
      preview.className = 'theme-preview';
      preview.setAttribute('aria-label', `${theme.name} preview`);
      item.appendChild(preview);

      const info = document.createElement('div');
      info.className = 'theme-info';
      const name = document.createElement('strong');
      name.textContent = theme.name;
      const price = document.createElement('span');
      price.className = 'theme-price';
      if (unlocked) {
        price.textContent = 'OWNED';
      } else {
        const glyph = document.createElement('i');
        glyph.className = 'coin-glyph';
        price.appendChild(glyph);
        price.appendChild(document.createTextNode(String(theme.price)));
      }
      info.append(name, price);
      item.appendChild(info);

      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'btn btn-primary';
      if (equipped) {
        button.textContent = 'Equipped';
        button.disabled = true;
      } else if (unlocked) {
        button.textContent = 'Equip';
      } else if (affordable) {
        button.textContent = `Unlock · ${theme.price}`;
      } else {
        button.textContent = `Need ${theme.price - profile.coins}`;
        button.disabled = true;
      }
      button.addEventListener('click', () => handleThemeAction(theme));
      item.appendChild(button);
      dom.themeGrid.appendChild(item);
      renderer.drawThemePreview(preview, theme, performance.now());
    });
  }

  function handleThemeAction(theme) {
    sound.unlock();
    if (profile.unlockedThemes.includes(theme.id)) {
      profile.equippedTheme = theme.id;
      store.save(profile);
      sound.playClick();
      applyAccent();
      renderThemes();
      showToast(`${theme.name} equipped`);
      return;
    }
    if (profile.coins < theme.price) {
      showToast('Collect more coins to unlock this skin');
      return;
    }
    profile.coins -= theme.price;
    profile.unlockedThemes.push(theme.id);
    profile.equippedTheme = theme.id;
    store.save(profile);
    sound.playUnlock();
    applyAccent();
    updateHud();
    renderThemes();
    showToast(`${theme.name} unlocked`);
  }

  function startThemePreviews() {
    if (previewLoop) cancelAnimationFrame(previewLoop);
    const draw = (time) => {
      if (activeModal !== dom.themeModal) return;
      THEMES.forEach((theme, index) => {
        const canvas = dom.themeGrid.querySelectorAll('.theme-preview')[index];
        if (canvas) renderer.drawThemePreview(canvas, theme, time);
      });
      previewLoop = requestAnimationFrame(draw);
    };
    previewLoop = requestAnimationFrame(draw);
  }

  /* ---------- Daily challenges ---------- */

  function ensureDailyFresh() {
    const today = todayKey();
    if (!profile.daily || profile.daily.date !== today) {
      profile.daily = createDaily(today);
      store.save(profile);
    }
  }

  function missionMatches(mission, currentGame) {
    return !mission.mode || mission.mode === currentGame.mode;
  }

  function dailyChanged() {
    store.save(profile);
    if (activeModal === dom.dailyModal) renderDaily();
  }

  function updateDailyFood(currentGame) {
    ensureDailyFresh();
    let changed = false;
    profile.daily.missions.forEach((mission) => {
      if (!missionMatches(mission, currentGame)) return;
      if (mission.metric === 'food') {
        const next = Math.min(mission.target, currentGame.foodEaten);
        if (next > mission.progress) {
          mission.progress = next;
          changed = true;
        }
      }
      if (mission.metric === 'score') {
        const next = Math.min(mission.target, currentGame.score);
        if (next > mission.progress) {
          mission.progress = next;
          changed = true;
        }
      }
    });
    if (changed) dailyChanged();
  }

  function updateDailyCoin(currentGame) {
    ensureDailyFresh();
    let changed = false;
    profile.daily.missions.forEach((mission) => {
      if (mission.metric !== 'coins' || !missionMatches(mission, currentGame)) return;
      const next = Math.min(mission.target, mission.progress + 1);
      if (next > mission.progress) {
        mission.progress = next;
        changed = true;
      }
    });
    if (changed) dailyChanged();
  }

  function updateDailyFinal(currentGame) {
    ensureDailyFresh();
    let changed = false;
    const seconds = Math.floor(currentGame.elapsed / 1000);
    profile.daily.missions.forEach((mission) => {
      if (!missionMatches(mission, currentGame)) return;
      let next = mission.progress;
      if (mission.metric === 'food') next = Math.max(next, currentGame.foodEaten);
      if (mission.metric === 'score') next = Math.max(next, currentGame.score);
      if (mission.metric === 'time') next = Math.max(next, seconds);
      next = Math.min(mission.target, next);
      if (next > mission.progress) {
        mission.progress = next;
        changed = true;
      }
    });
    if (changed) dailyChanged();
    else store.save(profile);
  }

  function renderDaily() {
    ensureDailyFresh();
    dom.dailyDate.textContent = `TODAY · ${formatDate(profile.daily.date).toUpperCase()}`;
    dom.missionList.innerHTML = '';

    profile.daily.missions.forEach((mission, index) => {
      const ready = !mission.claimed && mission.progress >= mission.target;
      const article = document.createElement('article');
      article.className = 'mission';
      article.innerHTML = '<div class="mission-top"><h3></h3></div><p></p><div class="mission-bottom"><div class="progress-track"><div class="progress-fill"></div></div><span class="progress-text"></span><button class="btn btn-ghost claim-btn" type="button"></button></div>';

      article.querySelector('h3').textContent = mission.title;
      article.querySelector('p').textContent = mission.description;
      article.querySelector('.progress-fill').style.width = `${clamp((mission.progress / mission.target) * 100, 0, 100)}%`;
      article.querySelector('.progress-text').textContent = `${Math.min(mission.progress, mission.target)}/${mission.target}`;

      const button = article.querySelector('.claim-btn');
      button.textContent = mission.claimed ? 'Claimed' : ready ? `Claim +${mission.reward}` : 'Locked';
      button.disabled = mission.claimed || !ready;
      button.classList.toggle('is-ready', ready);
      button.addEventListener('click', () => claimMission(index));
      dom.missionList.appendChild(article);
    });
  }

  function claimMission(index) {
    const mission = profile.daily.missions[index];
    if (!mission || mission.claimed || mission.progress < mission.target) return;
    mission.claimed = true;
    profile.coins += mission.reward;
    store.save(profile);
    sound.unlock();
    sound.playUnlock();
    updateHud();
    renderDaily();
    showToast(`+${mission.reward} coins claimed`);
  }

  /* ---------- Boot ---------- */

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
