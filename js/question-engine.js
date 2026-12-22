/* ==========================================================================
   TERRA INCOGNITA — Never-Repeat History, Endless Procedural Bank & AI Engine
   Guarantees players never see a repeated question across voyages, plus
   optional live Gemini AI question generation via /api/ai/question.
   ========================================================================== */

(function () {
  const SEEN_STORAGE_KEY = 'terra_incognita_seen_q_v1';
  const AI_KEY_STORAGE = 'terra_incognita_ai_key_v1';
  const AI_ENABLED_STORAGE = 'terra_incognita_ai_enabled_v1';
  const MAX_SEEN_ENTRIES = 8000;
  const DEG = Math.PI / 180;

  function haversineKm(lat1, lon1, lat2, lon2) {
    const dLat = (lat2 - lat1) * DEG;
    const dLon = (lon2 - lon1) * DEG;
    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(lat1 * DEG) * Math.cos(lat2 * DEG) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
    return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  function compassBearing(lat1, lon1, lat2, lon2) {
    const y = Math.sin((lon2 - lon1) * DEG) * Math.cos(lat2 * DEG);
    const x =
      Math.cos(lat1 * DEG) * Math.sin(lat2 * DEG) -
      Math.sin(lat1 * DEG) * Math.cos(lat2 * DEG) * Math.cos((lon2 - lon1) * DEG);
    const deg = ((Math.atan2(y, x) / DEG) + 360) % 360;
    const dirs = ['North', 'Northeast', 'East', 'Southeast', 'South', 'Southwest', 'West', 'Northwest'];
    const idx = Math.round(deg / 45) % 8;
    return { dir: dirs[idx], idx };
  }

  function getClimateBand(lat) {
    const a = Math.abs(lat);
    if (a <= 23.5) return 'Tropical';
    if (a <= 35) return 'Subtropical';
    if (a <= 55) return 'Temperate';
    return 'Subpolar';
  }

  function formatArea(area) {
    if (area < 100) return `${Math.round(area)} km²`;
    if (area < 10000) return `${(Math.round(area / 100) * 100).toLocaleString('en-US')} km²`;
    return `${(Math.round(area / 1000) * 1000).toLocaleString('en-US')} km²`;
  }

  function pickRandom(arr, count, excludeSet = new Set()) {
    const pool = arr.filter((x) => x && !excludeSet.has(x));
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    return pool.slice(0, count);
  }

  // =========================================================================
  // 1. Persistent Never-Repeat Seen-Question History
  // =========================================================================
  class QuestionHistory {
    constructor() {
      this.seen = new Set();
      this.order = [];
      this._load();
    }

    _load() {
      try {
        const raw = window.localStorage.getItem(SEEN_STORAGE_KEY);
        if (!raw) return;
        const arr = JSON.parse(raw);
        if (Array.isArray(arr)) {
          this.order = arr.slice(-MAX_SEEN_ENTRIES);
          this.seen = new Set(this.order);
        }
      } catch (e) {
        this.seen = new Set();
        this.order = [];
      }
    }

    _save() {
      try {
        window.localStorage.setItem(SEEN_STORAGE_KEY, JSON.stringify(this.order));
      } catch (e) {
        // Ignore storage quota errors
      }
    }

    makeKey(country, prompt) {
      return `${String(country || '').trim()}::${String(prompt || '').trim()}`;
    }

    hasSeen(country, prompt) {
      return this.seen.has(this.makeKey(country, prompt));
    }

    markSeen(country, prompt) {
      const key = this.makeKey(country, prompt);
      if (this.seen.has(key)) return;
      this.seen.add(key);
      this.order.push(key);
      if (this.order.length > MAX_SEEN_ENTRIES) {
        const oldest = this.order.shift();
        this.seen.delete(oldest);
      }
      this._save();
    }

    getCount() {
      return this.seen.size;
    }

    clear() {
      this.seen.clear();
      this.order = [];
      try {
        window.localStorage.removeItem(SEEN_STORAGE_KEY);
      } catch (e) {
        // Ignore
      }
    }
  }

  // =========================================================================
  // 2. Endless Dynamic Procedural Question Synthesizer
  // Generates fresh, mathematically verified geography questions on demand
  // from ALL_195_COUNTRIES, checking history so no prompt ever repeats.
  // =========================================================================
  class ProceduralBank {
    constructor(history) {
      this.history = history;
      this.countriesByName = new Map();
      (window.ALL_195_COUNTRIES || []).forEach((c) => {
        this.countriesByName.set(c.country, c);
      });
    }

    generateFresh(dest, difficulty, preferredTopic) {
      const all = window.ALL_195_COUNTRIES || [];
      const c = this.countriesByName.get(dest.country);
      if (!c || all.length < 20) return null;

      const topic = preferredTopic || ['capitals', 'water', 'landforms', 'borders'][Math.floor(Math.random() * 4)];

      const generatorsByTopic = {
        borders: [
          () => this._genBearingToPeer(c, all, difficulty),
          () => this._genClosestPeer(c, all, difficulty),
          () => this._genFarthestPeer(c, all, difficulty),
          () => this._genNorthSouthPeer(c, all, difficulty),
          () => this._genBorderCountCompare(c, all, difficulty),
        ],
        landforms: [
          () => this._genAreaCompare(c, all, difficulty),
          () => this._genSameClimateBand(c, all, difficulty),
          () => this._genSameSubregion(c, all, difficulty),
          () => this._genNorthSouthPeer(c, all, difficulty),
        ],
        water: [
          () => this._genEastWestPeer(c, all, difficulty),
          () => this._genSameOceanPeer(c, all, difficulty),
          () => this._genCoastalContrast(c, all, difficulty),
          () => this._genClosestPeer(c, all, difficulty),
        ],
        capitals: [
          () => this._genClosestCapital(c, all, difficulty),
          () => this._genCapitalNorthSouth(c, all, difficulty),
          () => this._genSharedLanguage(c, all, difficulty),
          () => this._genSameSubregion(c, all, difficulty),
        ],
      };

      const fns = generatorsByTopic[topic] || generatorsByTopic.borders;
      // Try up to 16 attempts to produce a brand-new unseen prompt
      for (let attempt = 0; attempt < 16; attempt++) {
        const fn = fns[Math.floor(Math.random() * fns.length)];
        const q = fn();
        if (q && q.choices && q.choices.length === 4 && !this.history.hasSeen(dest.country, q.prompt)) {
          return q;
        }
      }
      return null;
    }

    _genBearingToPeer(c, all, difficulty) {
      const peers = all.filter((p) => {
        if (p.country === c.country) return false;
        const km = haversineKm(c.lat, c.lon, p.lat, p.lon);
        return km >= 450 && km <= 4500;
      });
      const target = pickRandom(peers, 1)[0];
      if (!target) return null;
      const b = compassBearing(c.lat, c.lon, target.lat, target.lon);
      const dirs = ['North', 'Northeast', 'East', 'Southeast', 'South', 'Southwest', 'West', 'Northwest'];
      return {
        difficulty,
        type: 'borders',
        prompt: `If you chart a direct course from ${c.country} to ${target.country}, which general compass heading do you sail?`,
        choices: [b.dir, dirs[(b.idx + 2) % 8], dirs[(b.idx + 4) % 8], dirs[(b.idx + 6) % 8]],
        answerIndex: 0,
        note: `From ${c.country}, ${target.country} lies roughly ${Math.round(haversineKm(c.lat, c.lon, target.lat, target.lon)).toLocaleString('en-US')} km to the ${b.dir.toLowerCase()}.`,
      };
    }

    _genClosestPeer(c, all, difficulty) {
      const withDist = all
        .filter((p) => p.country !== c.country)
        .map((p) => ({ p, km: haversineKm(c.lat, c.lon, p.lat, p.lon) }))
        .sort((a, b) => a.km - b.km);
      const closePool = withDist.slice(0, 14);
      const pick = pickRandom(closePool, 1)[0];
      if (!pick) return null;
      const farPool = withDist.filter((x) => x.km >= Math.max(pick.km * 2.1, pick.km + 1800));
      const dist = pickRandom(farPool, 3).map((x) => x.p.country);
      if (dist.length < 3) return null;
      return {
        difficulty,
        type: 'borders',
        prompt: `Which of these countries lies geographically CLOSEST to ${c.country}?`,
        choices: [pick.p.country, ...dist],
        answerIndex: 0,
        note: `${pick.p.country} is roughly ${Math.round(pick.km).toLocaleString('en-US')} km from ${c.country}, much nearer than the other choices.`,
      };
    }

    _genFarthestPeer(c, all, difficulty) {
      const withDist = all
        .filter((p) => p.country !== c.country)
        .map((p) => ({ p, km: haversineKm(c.lat, c.lon, p.lat, p.lon) }))
        .sort((a, b) => a.km - b.km);
      const farPick = pickRandom(withDist.slice(-35), 1)[0];
      if (!farPick) return null;
      const nearPool = withDist.filter((x) => x.km <= farPick.km * 0.45);
      const dist = pickRandom(nearPool, 3).map((x) => x.p.country);
      if (dist.length < 3) return null;
      return {
        difficulty,
        type: 'borders',
        prompt: `Measuring across the globe, which of these countries is FARTHEST from ${c.country}?`,
        choices: [farPick.p.country, ...dist],
        answerIndex: 0,
        note: `${farPick.p.country} lies roughly ${Math.round(farPick.km).toLocaleString('en-US')} km away from ${c.country}.`,
      };
    }

    _genNorthSouthPeer(c, all, difficulty) {
      const askNorth = Math.random() < 0.5 && c.lat < 45;
      const targets = all.filter((p) =>
        p.country !== c.country && (askNorth ? p.lat >= c.lat + 16 : p.lat <= c.lat - 16)
      );
      const distractors = all.filter((p) =>
        p.country !== c.country && (askNorth ? p.lat <= c.lat - 10 : p.lat >= c.lat + 10)
      );
      const target = pickRandom(targets, 1)[0];
      const dist = pickRandom(distractors, 3).map((p) => p.country);
      if (!target || dist.length < 3) return null;
      return {
        difficulty,
        type: 'borders',
        prompt: `Which of these countries lies FARTHER ${askNorth ? 'NORTH' : 'SOUTH'} in latitude than ${c.country}?`,
        choices: [target.country, ...dist],
        answerIndex: 0,
        note: `${target.country} sits near ${Math.abs(target.lat).toFixed(0)}° ${target.lat >= 0 ? 'N' : 'S'}, farther ${askNorth ? 'north' : 'south'} than ${c.country}.`,
      };
    }

    _genBorderCountCompare(c, all, difficulty) {
      const n = (c.borders || []).length;
      const askMore = n <= 4;
      const targets = all.filter((p) =>
        p.country !== c.country && (askMore ? (p.borders || []).length >= n + 3 : (p.borders || []).length <= Math.max(0, n - 3))
      );
      const distractors = all.filter((p) =>
        p.country !== c.country && (askMore ? (p.borders || []).length <= n : (p.borders || []).length >= n)
      );
      const target = pickRandom(targets, 1)[0];
      const dist = pickRandom(distractors, 3).map((p) => p.country);
      if (!target || dist.length < 3) return null;
      return {
        difficulty,
        type: 'borders',
        prompt: `Which of these countries shares ${askMore ? 'MORE' : 'FEWER'} international land borders than ${c.country} (${n})?`,
        choices: [target.country, ...dist],
        answerIndex: 0,
        note: `${target.country} shares land borders with ${(target.borders || []).length} countries, compared to ${n} for ${c.country}.`,
      };
    }

    _genAreaCompare(c, all, difficulty) {
      const askLarger = Math.random() < 0.5 && c.area < 3000000;
      const targets = all.filter((p) =>
        p.country !== c.country && (askLarger ? p.area >= c.area * 2.4 : p.area <= c.area * 0.4)
      );
      const distractors = all.filter((p) =>
        p.country !== c.country && (askLarger ? p.area <= c.area * 0.5 : p.area >= c.area * 2.0)
      );
      const target = pickRandom(targets, 1)[0];
      const dist = pickRandom(distractors, 3).map((p) => p.country);
      if (!target || dist.length < 3) return null;
      return {
        difficulty,
        type: 'landforms',
        prompt: `Which of these nations has a ${askLarger ? 'LARGER' : 'SMALLER'} total land area than ${c.country}?`,
        choices: [target.country, ...dist],
        answerIndex: 0,
        note: `${target.country} covers ~${formatArea(target.area)}, compared to ~${formatArea(c.area)} for ${c.country}.`,
      };
    }

    _genSameClimateBand(c, all, difficulty) {
      const band = getClimateBand(c.lat);
      const same = all.filter((p) => p.country !== c.country && p.continent !== c.continent && getClimateBand(p.lat) === band);
      const diff = all.filter((p) => p.country !== c.country && getClimateBand(p.lat) !== band);
      const target = pickRandom(same, 1)[0];
      const dist = pickRandom(diff, 3).map((p) => p.country);
      if (!target || dist.length < 3) return null;
      return {
        difficulty,
        type: 'landforms',
        prompt: `Which of these countries sits in the same broad latitude belt (${band}) as ${c.country}?`,
        choices: [target.country, ...dist],
        answerIndex: 0,
        note: `Both ${c.country} and ${target.country} lie in the ${band} latitude belt.`,
      };
    }

    _genSameSubregion(c, all, difficulty) {
      const same = all.filter((p) => p.country !== c.country && p.subregion === c.subregion);
      const diff = all.filter((p) => p.country !== c.country && p.subregion !== c.subregion);
      const target = pickRandom(same, 1)[0];
      const dist = pickRandom(diff, 3).map((p) => p.country);
      if (!target || dist.length < 3) return null;
      return {
        difficulty,
        type: 'landforms',
        prompt: `Which of these countries belongs to the same geographic subregion (${c.subregion}) as ${c.country}?`,
        choices: [target.country, ...dist],
        answerIndex: 0,
        note: `Both ${c.country} and ${target.country} are part of ${c.subregion}.`,
      };
    }

    _genEastWestPeer(c, all, difficulty) {
      const askEast = Math.random() < 0.5 && c.lon < 110;
      const targets = all.filter((p) =>
        p.country !== c.country && (askEast ? p.lon >= c.lon + 25 : p.lon <= c.lon - 25)
      );
      const distractors = all.filter((p) =>
        p.country !== c.country && (askEast ? p.lon <= c.lon - 15 : p.lon >= c.lon + 15)
      );
      const target = pickRandom(targets, 1)[0];
      const dist = pickRandom(distractors, 3).map((p) => p.country);
      if (!target || dist.length < 3) return null;
      return {
        difficulty,
        type: 'water',
        prompt: `Charting longitude across the globe, which of these countries lies FARTHER ${askEast ? 'EAST' : 'WEST'} than ${c.country}?`,
        choices: [target.country, ...dist],
        answerIndex: 0,
        note: `${target.country} is centered near ${Math.abs(target.lon).toFixed(0)}° ${target.lon >= 0 ? 'E' : 'W'}, farther ${askEast ? 'east' : 'west'} than ${c.country}.`,
      };
    }

    _genSameOceanPeer(c, all, difficulty) {
      if (c.landlocked) return this._genCoastalContrast(c, all, difficulty);
      const same = all.filter((p) => !p.landlocked && p.ocean === c.ocean && p.country !== c.country);
      const diff = all.filter((p) => (p.landlocked || p.ocean !== c.ocean) && p.country !== c.country);
      const target = pickRandom(same, 1)[0];
      const dist = pickRandom(diff, 3).map((p) => p.country);
      if (!target || dist.length < 3) return null;
      return {
        difficulty,
        type: 'water',
        prompt: `Which of these coastal countries connects to the same primary ocean (${c.ocean}) as ${c.country}?`,
        choices: [target.country, ...dist],
        answerIndex: 0,
        note: `Both ${c.country} (${c.sea}) and ${target.country} (${target.sea}) connect to the ${c.ocean}.`,
      };
    }

    _genCoastalContrast(c, all, difficulty) {
      const wantLandlocked = !c.landlocked;
      const targets = all.filter((p) => p.country !== c.country && p.landlocked === wantLandlocked);
      const distractors = all.filter((p) => p.country !== c.country && p.landlocked !== wantLandlocked);
      const target = pickRandom(targets, 1)[0];
      const dist = pickRandom(distractors, 3).map((p) => p.country);
      if (!target || dist.length < 3) return null;
      return {
        difficulty,
        type: 'water',
        prompt: `Unlike ${c.country}, which of these nations is ${wantLandlocked ? 'completely landlocked' : 'a coastal nation with open-ocean access'}?`,
        choices: [target.country, ...dist],
        answerIndex: 0,
        note: `${target.country} is ${wantLandlocked ? 'landlocked with no ocean coast' : `coastal along the ${target.sea}`}.`,
      };
    }

    _genClosestCapital(c, all, difficulty) {
      const withDist = all
        .filter((p) => p.country !== c.country && p.capital && p.capital !== c.capital)
        .map((p) => ({ p, km: haversineKm(c.lat, c.lon, p.lat, p.lon) }))
        .sort((a, b) => a.km - b.km);
      const pick = pickRandom(withDist.slice(0, 12), 1)[0];
      if (!pick) return null;
      const farPool = withDist.filter((x) => x.km >= Math.max(pick.km * 2.2, pick.km + 2000));
      const dist = pickRandom(farPool, 3).map((x) => x.p.capital);
      if (dist.length < 3) return null;
      return {
        difficulty,
        type: 'capitals',
        prompt: `Which of these national capitals lies geographically CLOSEST to ${c.country}’s capital (${c.capital})?`,
        choices: [pick.p.capital, ...dist],
        answerIndex: 0,
        note: `${pick.p.capital} (${pick.p.country}) is much nearer to ${c.capital} than the other capitals listed.`,
      };
    }

    _genCapitalNorthSouth(c, all, difficulty) {
      const askNorth = Math.random() < 0.5 && c.lat < 45;
      const targets = all.filter((p) =>
        p.country !== c.country && p.capital && (askNorth ? p.lat >= c.lat + 18 : p.lat <= c.lat - 18)
      );
      const distractors = all.filter((p) =>
        p.country !== c.country && p.capital && (askNorth ? p.lat <= c.lat - 10 : p.lat >= c.lat + 10)
      );
      const target = pickRandom(targets, 1)[0];
      const dist = pickRandom(distractors, 3).map((p) => p.capital);
      if (!target || dist.length < 3) return null;
      return {
        difficulty,
        type: 'capitals',
        prompt: `Which of these national capitals lies FARTHER ${askNorth ? 'NORTH' : 'SOUTH'} than ${c.country}’s capital (${c.capital})?`,
        choices: [target.capital, ...dist],
        answerIndex: 0,
        note: `${target.capital} (${target.country}) lies farther ${askNorth ? 'north' : 'south'} than ${c.capital}.`,
      };
    }

    _genSharedLanguage(c, all, difficulty) {
      const langs = c.languages || [];
      const sharedLang = langs.find((l) =>
        all.some((p) => p.country !== c.country && (p.languages || []).includes(l))
      );
      if (!sharedLang) return null;
      const same = all.filter((p) => p.country !== c.country && (p.languages || []).includes(sharedLang));
      const diff = all.filter((p) => p.country !== c.country && !(p.languages || []).includes(sharedLang));
      const target = pickRandom(same, 1)[0];
      const dist = pickRandom(diff, 3).map((p) => p.country);
      if (!target || dist.length < 3) return null;
      return {
        difficulty,
        type: 'capitals',
        prompt: `Which of these countries shares an official language (${sharedLang}) with ${c.country}?`,
        choices: [target.country, ...dist],
        answerIndex: 0,
        note: `${sharedLang} is an official or recognized national language in both ${c.country} and ${target.country}.`,
      };
    }
  }

  // =========================================================================
  // 3. Optional Live AI Cartographer Engine (Gemini API via /api/ai/question)
  // =========================================================================
  class AIBank {
    constructor() {
      this.enabled = false;
      this.apiKey = '';
      this.serverHasKey = false;
      this._loadSettings();
      this._checkServerStatus();
    }

    _loadSettings() {
      try {
        this.apiKey = window.localStorage.getItem(AI_KEY_STORAGE) || '';
        this.enabled = window.localStorage.getItem(AI_ENABLED_STORAGE) === 'true';
      } catch (e) {
        this.apiKey = '';
        this.enabled = false;
      }
    }

    async _checkServerStatus() {
      try {
        const resp = await fetch('/api/ai/status');
        if (resp.ok) {
          const data = await resp.json();
          this.serverHasKey = Boolean(data.configured);
        }
      } catch (e) {
        this.serverHasKey = false;
      }
    }

    isReady() {
      if (this.serverHasKey) return true;
      return this.enabled && Boolean(this.apiKey);
    }

    configure(enabled, apiKey) {
      this.enabled = Boolean(enabled);
      if (typeof apiKey === 'string') {
        this.apiKey = apiKey.trim();
      }
      try {
        window.localStorage.setItem(AI_ENABLED_STORAGE, String(this.enabled));
        if (this.apiKey) window.localStorage.setItem(AI_KEY_STORAGE, this.apiKey);
        else window.localStorage.removeItem(AI_KEY_STORAGE);
      } catch (e) {
        // Ignore
      }
    }

    async fetchDailyBatch(dateKey, voyage) {
      if (!Array.isArray(voyage) || voyage.length === 0) return null;
      const stops = voyage.map((s) => ({
        country: s.destination.country,
        continent: s.destination.continent,
        difficulty: s.difficulty,
        topic: s.type || 'any',
      }));
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 11000);
      try {
        const resp = await fetch('/api/ai/daily', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            dateKey,
            stops,
            apiKey: this.enabled && this.apiKey ? this.apiKey : undefined,
          }),
        });
        clearTimeout(timer);
        if (!resp.ok) return null;
        const data = await resp.json();
        if (data && Array.isArray(data.questions) && data.questions.length === voyage.length) {
          return data.questions;
        }
      } catch (e) {
        clearTimeout(timer);
      }
      return null;
    }

    async fetchQuestion(dest, difficulty, topic, avoidPrompts = []) {
      if (!this.isReady()) return null;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5500);
      try {
        const resp = await fetch('/api/ai/question', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            country: dest.country,
            continent: dest.continent,
            difficulty,
            topic: topic || 'any',
            avoidPrompts: avoidPrompts.slice(-12),
            apiKey: this.apiKey || undefined,
          }),
        });
        clearTimeout(timer);
        if (resp.ok) {
          const data = await resp.json();
          if (
            data &&
            data.question &&
            data.question.prompt &&
            Array.isArray(data.question.choices) &&
            data.question.choices.length === 4
          ) {
            return {
              difficulty: data.question.difficulty || difficulty,
              type: data.question.type || topic || 'landforms',
              prompt: data.question.prompt,
              choices: data.question.choices,
              answerIndex: Number.isInteger(data.question.answerIndex) ? data.question.answerIndex : 0,
              note: data.question.note || `An AI-charted geography fact about ${dest.country}.`,
              isAI: true,
            };
          }
        }
        // Fallback: if user provided a Gemini API key and server doesn't have /api/ai/question yet, call Gemini directly
        if (resp.status === 404 && this.apiKey) {
          return await this._fetchDirectGemini(dest, difficulty, topic, avoidPrompts);
        }
      } catch (e) {
        clearTimeout(timer);
      }
      return null;
    }

    async _fetchDirectGemini(dest, difficulty, topic, avoidPrompts = []) {
      const avoidBlock = avoidPrompts.length
        ? `\nAvoid repeating: ${avoidPrompts.slice(-8).join(' | ')}`
        : '';
      const promptText =
        `Create ONE original, 100% factually accurate multiple-choice geography question about ${dest.country} (${dest.continent}). ` +
        `Difficulty: ${difficulty}. Topic: ${topic || 'any'}. ` +
        `Never ask "What country is this?" and never leak the country name in the correct choice. ` +
        `Provide exactly 4 plausible choices with index 0 correct, and a 1-sentence factual note.${avoidBlock} ` +
        `Return strict JSON ONLY: {"prompt":string,"choices":[string,string,string,string],"answerIndex":0,"note":string,"type":"capitals"|"water"|"landforms"|"borders","difficulty":"${difficulty}"}`;

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5000);
      try {
        const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(this.apiKey)}`;
        const resp = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            contents: [{ parts: [{ text: promptText }] }],
            generationConfig: { responseMimeType: 'application/json', temperature: 0.85 },
          }),
        });
        clearTimeout(timer);
        if (!resp.ok) return null;
        const parsed = await resp.json();
        const rawText = parsed?.candidates?.[0]?.content?.parts?.[0]?.text;
        if (!rawText) return null;
        const q = JSON.parse(rawText);
        if (q && q.prompt && Array.isArray(q.choices) && q.choices.length === 4) {
          return {
            difficulty: q.difficulty || difficulty,
            type: q.type || topic || 'landforms',
            prompt: q.prompt,
            choices: q.choices,
            answerIndex: Number.isInteger(q.answerIndex) ? q.answerIndex : 0,
            note: q.note || `An AI-charted geography fact about ${dest.country}.`,
            isAI: true,
          };
        }
      } catch (e) {
        clearTimeout(timer);
      }
      return null;
    }
  }

  const history = new QuestionHistory();
  const procedural = new ProceduralBank(history);
  const ai = new AIBank();

  window.QuestionEngine = {
    history,
    procedural,
    ai,
  };
})();
