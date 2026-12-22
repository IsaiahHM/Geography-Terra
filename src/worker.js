/* ==========================================================================
   TERRA INCOGNITA — Cloudflare Worker + Durable Objects Backend
   Handles:
   - Daily Challenge Shared Leaderboard & Sailboat Percentile (DailyBoardDO)
   - Daily Challenge Server-Cached Live Gemini AI Batch (DailyBoardDO)
   - Group Multiplayer Rooms with Lockstep Rounds (GroupRoomDO)
   - Live Gemini AI Geography Question Generation (/api/ai/*)
   ========================================================================== */

import { DurableObject } from 'cloudflare:workers';

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const TOTAL_GROUP_ROUNDS = 7;
const ROOM_TTL_MS = 6 * 3600 * 1000;

// ==========================================================================
// Deterministic Seeded PRNG & Daily Cohort (matches server.rb / game.js)
// ==========================================================================

function fnv1aHash(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function seededCohortForDate(dateKey) {
  const rng = mulberry32(fnv1aHash(`TERRA-FLEET-${dateKey}`));
  const fleetSize = 260 + Math.floor(rng() * 121);
  const dailyMean = 408.0 + rng() * 24.0;
  const dailySd = 135.0;

  const scores = [];
  for (let i = 0; i < fleetSize; i++) {
    const u1 = Math.max(rng(), 1e-9);
    const u2 = rng();
    const z = Math.sqrt(-2.0 * Math.log(u1)) * Math.cos(2.0 * Math.PI * u2);
    let pts = Math.round(dailyMean + z * dailySd);
    if (pts < 0) pts = 0;
    if (pts > 700) pts = 700;
    scores.push(pts);
  }
  return scores;
}

function computeDailyStatsFromScores(dateKey, playerPoints, realScores) {
  let pts = Math.trunc(Number(playerPoints) || 0);
  if (pts < 0) pts = 0;
  if (pts > 700) pts = 700;

  const cohort = seededCohortForDate(dateKey).concat(realScores);
  const sum = cohort.reduce((acc, v) => acc + v, 0);
  const avg = cohort.length === 0 ? 0 : Math.round(sum / cohort.length);

  let percentile;
  if (pts <= 0) {
    percentile = 0;
  } else if (pts >= 700) {
    percentile = 100;
  } else {
    let below = 0;
    let equal = 0;
    for (const s of cohort) {
      if (s < pts) below++;
      else if (s === pts) equal++;
    }
    percentile = Math.round(((below + 0.5 * equal) / cohort.length) * 100);
    percentile = Math.max(1, Math.min(99, percentile));
  }

  return {
    dateKey,
    totalPoints: pts,
    percentile,
    totalExplorers: cohort.length,
    avgPoints: avg,
  };
}

function todayDateKey() {
  return new Date().toISOString().slice(0, 10);
}

function cleanDateKey(raw) {
  const cleaned = String(raw || todayDateKey()).replace(/[^0-9-]/g, '');
  return cleaned || todayDateKey();
}

function sanitizeName(raw, fallback) {
  const cleaned = String(raw || '').trim().replace(/\s+/g, ' ').slice(0, 24);
  return cleaned || fallback;
}

function randomHex(bytes = 8) {
  const arr = new Uint8Array(bytes);
  crypto.getRandomValues(arr);
  return Array.from(arr, (b) => b.toString(16).padStart(2, '0')).join('');
}

function generateRoomCode() {
  const arr = new Uint8Array(6);
  crypto.getRandomValues(arr);
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += CODE_ALPHABET[arr[i] % CODE_ALPHABET.length];
  }
  return code;
}

// ==========================================================================
// Gemini 2.5 Flash Live AI Helpers (executed in stateless Worker)
// ==========================================================================

async function generateAiGeographyQuestion(apiKey, country, continent, difficulty, topic, avoidPrompts) {
  const key = String(apiKey || '').trim();
  if (!key) return null;

  const topicMap = {
    capitals: 'Capitals & Cities (national capital, major cities, ports, or urban geography)',
    water: 'Waterways & Coasts (rivers, lakes, oceans, seas, straits, canals, or reefs)',
    landforms: 'Landforms & Peaks (mountains, volcanoes, deserts, plateaus, islands, or glaciers)',
    borders: 'Borders & Extremes (neighboring countries, enclaves, records, climates, or coordinates)',
  };
  const topicLabel = topicMap[topic] || 'any interesting physical or political geography topic';

  const avoidBlock =
    Array.isArray(avoidPrompts) && avoidPrompts.length > 0
      ? `\nDo NOT repeat or closely paraphrase any of these already-asked questions:\n- ${avoidPrompts.slice(0, 10).join('\n- ')}`
      : '';

  const promptText = `Create ONE original, 100% factually accurate multiple-choice geography question about ${country} (${continent}).
Difficulty: ${difficulty} (easy = famous facts, medium = regional geography, hard = specific physical/political geography, expert = grandmaster cartography).
Topic focus: ${topicLabel}.
Rules:
- The player already knows the country is ${country}, so NEVER ask "What country is this?" and NEVER include "${country}" or its demonym as a giveaway inside the correct choice.
- Provide exactly 4 distinct, plausible choices with index 0 being the single unambiguously correct answer.
- Include a crisp 1-sentence factual explanation ("note").${avoidBlock}
Return strict JSON ONLY with keys: {"prompt": string, "choices": [string, string, string, string], "answerIndex": 0, "note": string, "type": "capitals"|"water"|"landforms"|"borders", "difficulty": "${difficulty}"}.`;

  try {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(key)}`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(8000),
      body: JSON.stringify({
        contents: [{ parts: [{ text: promptText }] }],
        generationConfig: {
          responseMimeType: 'application/json',
          temperature: 0.85,
        },
      }),
    });
    if (!res.ok) return null;

    const parsed = await res.json();
    const rawText = parsed?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!rawText) return null;

    const q = JSON.parse(rawText);
    if (!q || typeof q.prompt !== 'string' || !Array.isArray(q.choices) || q.choices.length !== 4) {
      return null;
    }
    if (typeof q.answerIndex !== 'number' || q.answerIndex < 0 || q.answerIndex > 3) {
      q.answerIndex = 0;
    }
    return q;
  } catch (err) {
    console.warn(JSON.stringify({ event: 'ai_question_fallback', error: String(err) }));
    return null;
  }
}

async function generateAiBatchQuestions(apiKey, stops) {
  const key = String(apiKey || '').trim();
  if (!key || !Array.isArray(stops) || stops.length === 0) return null;

  const lines = stops
    .map((s, idx) => {
      const topicStr = s.topic && s.topic !== 'any' ? s.topic : 'any';
      return `${idx + 1}. Country: ${s.country} (${s.continent}) | Difficulty: ${s.difficulty || 'medium'} | Topic: ${topicStr}`;
    })
    .join('\n');

  const promptText = `Create ${stops.length} original, 100% factually accurate multiple-choice geography questions—one for each numbered destination below, in exact order:
${lines}

Rules for EVERY question:
- The player already knows the country name, so NEVER ask "What country is this?" and NEVER leak the country name or its demonym as a giveaway inside the correct choice.
- Provide exactly 4 distinct, plausible choices with index 0 being the single unambiguously correct answer.
- Match the requested difficulty (easy = famous facts, medium = regional geography, hard = specific physical/political geography, expert = grandmaster cartography) and topic (capitals, water, landforms, or borders).
- Include a crisp 1-sentence factual explanation ("note").
Return strict JSON ONLY as an array of ${stops.length} objects:
[{"prompt": string, "choices": [string, string, string, string], "answerIndex": 0, "note": string, "type": "capitals"|"water"|"landforms"|"borders", "difficulty": "easy"|"medium"|"hard"|"expert"}]`;

  try {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(key)}`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(14000),
      body: JSON.stringify({
        contents: [{ parts: [{ text: promptText }] }],
        generationConfig: {
          responseMimeType: 'application/json',
          temperature: 0.8,
        },
      }),
    });
    if (!res.ok) return null;

    const parsed = await res.json();
    const rawText = parsed?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!rawText) return null;

    const arr = JSON.parse(rawText);
    if (!Array.isArray(arr) || arr.length !== stops.length) return null;

    const validTypes = new Set(['capitals', 'water', 'landforms', 'borders']);
    const validDiffs = new Set(['easy', 'medium', 'hard', 'expert']);
    const result = [];
    for (let idx = 0; idx < arr.length; idx++) {
      const q = arr[idx];
      if (!q || typeof q.prompt !== 'string' || !Array.isArray(q.choices) || q.choices.length !== 4) {
        return null;
      }
      result.push({
        prompt: q.prompt,
        choices: q.choices.map((c) => String(c)),
        answerIndex: typeof q.answerIndex === 'number' && q.answerIndex >= 0 && q.answerIndex <= 3 ? q.answerIndex : 0,
        note: q.note ? String(q.note) : `A geography fact about ${stops[idx].country}.`,
        type: validTypes.has(String(q.type)) ? String(q.type) : stops[idx].topic || 'landforms',
        difficulty: validDiffs.has(String(q.difficulty)) ? String(q.difficulty) : stops[idx].difficulty || 'medium',
        isAI: true,
      });
    }
    return result;
  } catch (err) {
    console.warn(JSON.stringify({ event: 'ai_batch_fallback', error: String(err) }));
    return null;
  }
}

// ==========================================================================
// Durable Object 1: DailyBoardDO (1 instance per calendar dateKey)
// Stores real player daily scores & cached shared Daily AI batch in SQLite
// ==========================================================================

export class DailyBoardDO extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    ctx.blockConcurrencyWhile(async () => {
      this.ctx.storage.sql.exec(`
        CREATE TABLE IF NOT EXISTS daily_scores (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          total_points INTEGER NOT NULL,
          correct_count INTEGER NOT NULL,
          recorded_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS daily_ai_cache (
          date_key TEXT PRIMARY KEY,
          questions_json TEXT NOT NULL,
          created_at TEXT NOT NULL
        );
      `);
    });
  }

  _listScorePoints() {
    const rows = this.ctx.storage.sql.exec('SELECT total_points FROM daily_scores').toArray();
    return rows.map((r) => Number(r.total_points) || 0);
  }

  async getStats(dateKey, playerPoints) {
    const realScores = this._listScorePoints();
    return computeDailyStatsFromScores(dateKey, playerPoints, realScores);
  }

  async recordScore(dateKey, totalPoints, correctCount) {
    const pts = Math.max(0, Math.min(700, Math.trunc(Number(totalPoints) || 0)));
    const correct = Math.max(0, Math.min(7, Math.trunc(Number(correctCount) || 0)));
    this.ctx.storage.sql.exec(
      'INSERT INTO daily_scores (total_points, correct_count, recorded_at) VALUES (?, ?, ?)',
      pts,
      correct,
      new Date().toISOString()
    );
    const realScores = this._listScorePoints();
    return computeDailyStatsFromScores(dateKey, pts, realScores);
  }

  async getAiCache(dateKey) {
    const rows = this.ctx.storage.sql
      .exec('SELECT questions_json FROM daily_ai_cache WHERE date_key = ?', dateKey)
      .toArray();
    if (rows.length === 0) return null;
    try {
      return JSON.parse(rows[0].questions_json);
    } catch {
      return null;
    }
  }

  async setAiCacheIfEmpty(dateKey, questions) {
    const existing = await this.getAiCache(dateKey);
    if (existing) return { questions: existing, cached: true };
    this.ctx.storage.sql.exec(
      'INSERT OR IGNORE INTO daily_ai_cache (date_key, questions_json, created_at) VALUES (?, ?, ?)',
      dateKey,
      JSON.stringify(questions),
      new Date().toISOString()
    );
    const finalQs = (await this.getAiCache(dateKey)) || questions;
    return { questions: finalQs, cached: false };
  }
}

// ==========================================================================
// Durable Object 2: GroupRoomDO (1 instance per 6-character room code)
// Stores room state in SQLite with 6-hour automatic cleanup alarm
// ==========================================================================

export class GroupRoomDO extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    ctx.blockConcurrencyWhile(async () => {
      this.ctx.storage.sql.exec(`
        CREATE TABLE IF NOT EXISTS room_state (
          id INTEGER PRIMARY KEY CHECK (id = 1),
          payload TEXT NOT NULL
        );
      `);
    });
  }

  _loadRoom() {
    const rows = this.ctx.storage.sql.exec('SELECT payload FROM room_state WHERE id = 1').toArray();
    if (rows.length === 0) return null;
    try {
      const room = JSON.parse(rows[0].payload);
      if (Date.now() - (room.createdAtMs || 0) > ROOM_TTL_MS) {
        this.ctx.storage.sql.exec('DELETE FROM room_state WHERE id = 1');
        return null;
      }
      return room;
    } catch {
      return null;
    }
  }

  _saveRoom(room) {
    this.ctx.storage.sql.exec(
      'INSERT INTO room_state (id, payload) VALUES (1, ?) ON CONFLICT(id) DO UPDATE SET payload = excluded.payload',
      JSON.stringify(room)
    );
  }

  async alarm() {
    this.ctx.storage.sql.exec('DELETE FROM room_state WHERE id = 1');
  }

  _advanceIfReady(room) {
    if (room.status !== 'playing' || room.roundState !== 'round_complete') return false;
    if (!room.nextRoundAt || Date.now() < room.nextRoundAt) return false;

    if (room.currentRound + 1 >= TOTAL_GROUP_ROUNDS) {
      room.status = 'finished';
      room.roundState = 'finished';
      room.nextRoundAt = null;
    } else {
      room.currentRound += 1;
      room.roundState = 'question';
      room.nextRoundAt = null;
    }
    return true;
  }

  _checkRoundCompletion(room) {
    if (room.status !== 'playing' || room.roundState !== 'question') return false;
    const activePlayers = room.players.filter((p) => !p.isSpectator);
    if (activePlayers.length === 0) return false;

    const rKey = String(room.currentRound);
    const allAnswered = activePlayers.every((p) => Object.prototype.hasOwnProperty.call(p.answers, rKey));
    if (allAnswered) {
      room.roundState = 'round_complete';
      room.nextRoundAt = Date.now() + 3200;
      return true;
    }
    return false;
  }

  _serialize(room) {
    const advanced = this._advanceIfReady(room);
    if (advanced) this._saveRoom(room);

    const rKey = String(room.currentRound);
    const activePlayers = room.players.filter((p) => !p.isSpectator);
    const answeredCount = activePlayers.filter((p) => Object.prototype.hasOwnProperty.call(p.answers, rKey)).length;

    const sortedPlayers = [...room.players].sort((a, b) => {
      if (a.isSpectator !== b.isSpectator) return a.isSpectator ? 1 : -1;
      if (b.totalPoints !== a.totalPoints) return b.totalPoints - a.totalPoints;
      if (b.score !== a.score) return b.score - a.score;
      return a.joinedAt - b.joinedAt;
    });

    return {
      code: room.code,
      status: room.status,
      currentRound: room.currentRound,
      totalRounds: TOTAL_GROUP_ROUNDS,
      roundState: room.roundState,
      nextRoundAt: room.nextRoundAt,
      serverNow: Date.now(),
      settings: room.settings,
      aiQuestions: room.aiQuestions || null,
      activePlayerCount: activePlayers.length,
      answeredCount,
      players: sortedPlayers.map((p) => {
        const curAns = p.answers[rKey] || null;
        return {
          id: p.id,
          name: p.name,
          isHost: p.isHost,
          isSpectator: p.isSpectator,
          score: p.score,
          totalPoints: p.totalPoints,
          answeredCurrent: curAns !== null,
          lastRoundCorrect: curAns ? curAns.isCorrect : null,
          lastRoundPoints: curAns ? curAns.points : null,
          lastCountry: curAns ? curAns.country : null,
          answersCount: Object.keys(p.answers).length,
        };
      }),
    };
  }

  async createRoom(code, params) {
    if (this._loadRoom()) {
      return { collision: true };
    }

    const hostId = randomHex(8);
    const sharedSeed = `GROUP-${code}-${randomHex(4)}`;
    const hostPlays = params.hostPlays !== undefined ? Boolean(params.hostPlays) : true;
    const sameQuestions = params.sameQuestions !== undefined ? Boolean(params.sameQuestions) : true;
    const now = Date.now();

    const room = {
      code,
      hostId,
      createdAtMs: now,
      status: 'lobby',
      currentRound: 0,
      roundState: 'lobby',
      nextRoundAt: null,
      aiQuestions: null,
      settings: {
        region: String(params.region || 'Whole Globe'),
        difficulty: String(params.difficulty || 'medium'),
        topics: Array.isArray(params.topics) ? params.topics.map(String) : [],
        sameQuestions,
        hostPlays,
        sharedSeed,
      },
      players: [
        {
          id: hostId,
          name: sanitizeName(params.hostName, 'Captain'),
          isHost: true,
          isSpectator: !hostPlays,
          joinedAt: now,
          score: 0,
          totalPoints: 0,
          answers: {},
        },
      ],
    };

    this._saveRoom(room);
    await this.ctx.storage.setAlarm(now + ROOM_TTL_MS);
    return { code, playerId: hostId, room: this._serialize(room) };
  }

  async updateConfig(playerId, params) {
    const room = this._loadRoom();
    if (!room) return { error: 'Room not found', status: 400 };
    if (room.hostId !== playerId) return { error: 'Only the host can update group settings', status: 400 };
    if (room.status !== 'lobby') return { error: 'Cannot change settings after the game has started', status: 400 };

    if (Object.prototype.hasOwnProperty.call(params, 'sameQuestions')) {
      room.settings.sameQuestions = Boolean(params.sameQuestions);
    }
    if (Object.prototype.hasOwnProperty.call(params, 'hostPlays')) {
      const hp = Boolean(params.hostPlays);
      room.settings.hostPlays = hp;
      const hostP = room.players.find((p) => p.id === playerId);
      if (hostP) hostP.isSpectator = !hp;
    }
    if (Object.prototype.hasOwnProperty.call(params, 'hostName')) {
      const hostP = room.players.find((p) => p.id === playerId);
      if (hostP) hostP.name = sanitizeName(params.hostName, 'Captain');
    }

    this._saveRoom(room);
    return { room: this._serialize(room) };
  }

  async joinRoom(playerName) {
    const room = this._loadRoom();
    if (!room) return { error: 'No group found with that 6-character code.', status: 404 };
    if (room.status !== 'lobby') return { error: 'That expedition has already set sail!', status: 404 };
    if (room.players.length >= 24) return { error: 'This crew is full (maximum 24 explorers).', status: 404 };

    const pid = randomHex(8);
    room.players.push({
      id: pid,
      name: sanitizeName(playerName, 'Explorer'),
      isHost: false,
      isSpectator: false,
      joinedAt: Date.now(),
      score: 0,
      totalPoints: 0,
      answers: {},
    });

    this._saveRoom(room);
    return { code: room.code, playerId: pid, room: this._serialize(room) };
  }

  async checkCanStart(playerId) {
    const room = this._loadRoom();
    if (!room) return { error: 'Room not found.' };
    if (room.hostId !== playerId) return { error: 'Only the host can start the expedition.' };
    if (room.status !== 'lobby') return { error: 'Expedition has already started.' };
    const active = room.players.filter((p) => !p.isSpectator);
    if (active.length < 2) {
      return { error: 'At least 2 active players are required to start a group expedition.' };
    }
    return { ok: true, sameQuestions: Boolean(room.settings.sameQuestions) };
  }

  async startRoom(playerId, sharedAiQuestions) {
    const room = this._loadRoom();
    if (!room || room.hostId !== playerId || room.status !== 'lobby') {
      return { error: 'Room could not be started.', status: 400 };
    }
    room.aiQuestions = sharedAiQuestions || null;
    room.status = 'playing';
    room.currentRound = 0;
    room.roundState = 'question';
    room.nextRoundAt = null;
    this._saveRoom(room);
    return { room: this._serialize(room) };
  }

  async submitAnswer(playerId, roundIndex, isCorrect, points, country, timedOut) {
    const room = this._loadRoom();
    if (!room) return { error: 'Room not found.', status: 400 };
    this._advanceIfReady(room);

    const player = room.players.find((p) => p.id === playerId);
    if (!player || player.isSpectator) return { error: 'Player not active in this room.', status: 400 };

    const rIdx = Math.trunc(Number(roundIndex) || 0);
    if (room.status !== 'playing' || rIdx !== room.currentRound) {
      this._saveRoom(room);
      return { room: this._serialize(room) };
    }

    const rKey = String(rIdx);
    const pts = Math.max(0, Math.min(100, Math.trunc(Number(points) || 0)));
    if (!Object.prototype.hasOwnProperty.call(player.answers, rKey)) {
      player.answers[rKey] = {
        isCorrect: Boolean(isCorrect),
        points: isCorrect ? pts : 0,
        country: String(country || '').slice(0, 60),
        timedOut: Boolean(timedOut),
      };
      if (isCorrect) {
        player.score += 1;
        player.totalPoints += pts;
      }
    }

    this._checkRoundCompletion(room);
    this._saveRoom(room);
    return { room: this._serialize(room) };
  }

  async forceNext(playerId) {
    const room = this._loadRoom();
    if (!room || room.hostId !== playerId) return { error: 'Unauthorized or room not found.', status: 400 };

    if (room.status === 'playing' && room.roundState === 'round_complete') {
      room.nextRoundAt = Date.now();
      this._advanceIfReady(room);
      this._saveRoom(room);
    }
    return { room: this._serialize(room) };
  }

  async leaveRoom(playerId) {
    const room = this._loadRoom();
    if (room) {
      room.players = room.players.filter((p) => p.id !== playerId);
      this._checkRoundCompletion(room);
      this._saveRoom(room);
    }
    return { ok: true };
  }

  async getState() {
    const room = this._loadRoom();
    if (!room) return { error: 'Group room not found.', status: 404 };
    return { room: this._serialize(room) };
  }
}

// ==========================================================================
// Main Worker Fetch Router
// ==========================================================================

function jsonResp(payload, status = 200) {
  return Response.json(payload, {
    status,
    headers: { 'Cache-Control': 'no-cache' },
  });
}

async function readJsonBody(request) {
  try {
    return await request.json();
  } catch {
    return {};
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;
    const method = request.method.toUpperCase();

    // ---- Daily Challenge Stats & Score ----
    if (method === 'GET' && path === '/api/daily/stats') {
      const dateKey = cleanDateKey(url.searchParams.get('date'));
      const points = Number(url.searchParams.get('points')) || 0;
      const stub = env.DAILY_BOARD.getByName(dateKey);
      const stats = await stub.getStats(dateKey, points);
      return jsonResp(stats);
    }

    if (method === 'POST' && path === '/api/daily/score') {
      const payload = await readJsonBody(request);
      const dateKey = cleanDateKey(payload.dateKey);
      const stub = env.DAILY_BOARD.getByName(dateKey);
      const stats = await stub.recordScore(dateKey, payload.totalPoints, payload.correctCount);
      return jsonResp(stats);
    }

    // ---- Live Gemini AI Endpoints ----
    if (method === 'GET' && path === '/api/ai/status') {
      const configured = Boolean(env.GEMINI_API_KEY && String(env.GEMINI_API_KEY).trim());
      return jsonResp({ configured });
    }

    if (method === 'POST' && path === '/api/ai/question') {
      const payload = await readJsonBody(request);
      const apiKey = String(payload.apiKey || '').trim() || String(env.GEMINI_API_KEY || '').trim();
      if (!apiKey) {
        return jsonResp({ error: 'No Gemini API key configured.' }, 503);
      }
      const q = await generateAiGeographyQuestion(
        apiKey,
        String(payload.country || ''),
        String(payload.continent || ''),
        String(payload.difficulty || 'medium'),
        String(payload.topic || 'any'),
        Array.isArray(payload.avoidPrompts) ? payload.avoidPrompts.map(String) : []
      );
      if (q) return jsonResp({ question: q });
      return jsonResp({ error: 'AI generation unavailable; falling back to local bank.' }, 502);
    }

    if (method === 'POST' && path === '/api/ai/daily') {
      const payload = await readJsonBody(request);
      const dateKey = cleanDateKey(payload.dateKey);
      const stops = Array.isArray(payload.stops) ? payload.stops : [];
      const apiKey = String(payload.apiKey || '').trim() || String(env.GEMINI_API_KEY || '').trim();

      const stub = env.DAILY_BOARD.getByName(dateKey);
      const cachedQs = await stub.getAiCache(dateKey);
      if (Array.isArray(cachedQs) && cachedQs.length === stops.length && stops.length > 0) {
        return jsonResp({ dateKey, questions: cachedQs, cached: true });
      }

      if (!apiKey || stops.length === 0) {
        return jsonResp({ error: 'No cached daily AI quiz and no Gemini API key configured.' }, 503);
      }

      const generated = await generateAiBatchQuestions(apiKey, stops);
      if (!generated) {
        return jsonResp({ error: 'Daily AI generation unavailable; falling back to local bank.' }, 502);
      }
      const saved = await stub.setAiCacheIfEmpty(dateKey, generated);
      return jsonResp({ dateKey, questions: saved.questions, cached: saved.cached });
    }

    // ---- Group Multiplayer Endpoints ----
    if (method === 'POST' && path === '/api/group/create') {
      const payload = await readJsonBody(request);
      for (let attempt = 0; attempt < 6; attempt++) {
        const code = generateRoomCode();
        const stub = env.GROUP_ROOM.getByName(code);
        const res = await stub.createRoom(code, payload);
        if (!res.collision) return jsonResp(res);
      }
      return jsonResp({ error: 'Could not allocate room code. Please try again.' }, 500);
    }

    if (method === 'POST' && path === '/api/group/config') {
      const payload = await readJsonBody(request);
      const code = String(payload.code || '').toUpperCase().trim();
      const stub = env.GROUP_ROOM.getByName(code);
      const res = await stub.updateConfig(String(payload.playerId || ''), payload);
      if (res.error) return jsonResp({ error: res.error }, res.status || 400);
      return jsonResp(res);
    }

    if (method === 'POST' && path === '/api/group/join') {
      const payload = await readJsonBody(request);
      const code = String(payload.code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
      if (code.length !== 6) {
        return jsonResp({ error: 'No group found with that 6-character code.' }, 404);
      }
      const stub = env.GROUP_ROOM.getByName(code);
      const res = await stub.joinRoom(payload.playerName);
      if (res.error) return jsonResp({ error: res.error }, res.status || 404);
      return jsonResp(res);
    }

    if (method === 'POST' && path === '/api/group/start') {
      const payload = await readJsonBody(request);
      const code = String(payload.code || '').toUpperCase().trim();
      const playerId = String(payload.playerId || '');
      const stub = env.GROUP_ROOM.getByName(code);

      const check = await stub.checkCanStart(playerId);
      if (check.error) return jsonResp({ error: check.error }, 400);

      const useAi = Boolean(payload.useAi);
      const stops = Array.isArray(payload.stops) ? payload.stops : [];
      const apiKey = String(payload.apiKey || '').trim() || String(env.GEMINI_API_KEY || '').trim();
      const sharedAiQs =
        useAi && check.sameQuestions && apiKey && stops.length > 0
          ? await generateAiBatchQuestions(apiKey, stops)
          : null;

      const res = await stub.startRoom(playerId, sharedAiQs);
      if (res.error) return jsonResp({ error: res.error }, res.status || 400);
      return jsonResp(res);
    }

    if (method === 'POST' && path === '/api/group/answer') {
      const payload = await readJsonBody(request);
      const code = String(payload.code || '').toUpperCase().trim();
      const stub = env.GROUP_ROOM.getByName(code);
      const res = await stub.submitAnswer(
        String(payload.playerId || ''),
        payload.roundIndex,
        payload.isCorrect,
        payload.points,
        payload.country,
        payload.timedOut
      );
      if (res.error) return jsonResp({ error: res.error }, res.status || 400);
      return jsonResp(res);
    }

    if (method === 'POST' && path === '/api/group/next') {
      const payload = await readJsonBody(request);
      const code = String(payload.code || '').toUpperCase().trim();
      const stub = env.GROUP_ROOM.getByName(code);
      const res = await stub.forceNext(String(payload.playerId || ''));
      if (res.error) return jsonResp({ error: res.error }, res.status || 400);
      return jsonResp(res);
    }

    if (method === 'POST' && path === '/api/group/leave') {
      const payload = await readJsonBody(request);
      const code = String(payload.code || '').toUpperCase().trim();
      if (code) {
        const stub = env.GROUP_ROOM.getByName(code);
        await stub.leaveRoom(String(payload.playerId || ''));
      }
      return jsonResp({ ok: true });
    }

    if (method === 'GET' && path === '/api/group/state') {
      const code = String(url.searchParams.get('code') || '').toUpperCase().trim();
      if (!code) return jsonResp({ error: 'Group room not found.' }, 404);
      const stub = env.GROUP_ROOM.getByName(code);
      const res = await stub.getState();
      if (res.error) return jsonResp({ error: res.error }, res.status || 404);
      return jsonResp(res);
    }

    // Fallback to static assets (index.html, styles.css, js/*, data/*, lib/*)
    if (env.ASSETS) {
      return env.ASSETS.fetch(request);
    }
    return new Response('Not Found', { status: 404 });
  },
};
