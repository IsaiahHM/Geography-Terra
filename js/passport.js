/* ==========================================================================
   TERRA INCOGNITA — Explorer's Passport & Daily Streak Engine
   Tracks 195 Sovereign Country Stamps, Daily Streaks, and Cross-Mode Stats
   ========================================================================== */

(function () {
  'use strict';

  const STORAGE_KEY = 'terra_incognita_passport_v1';

  const CONTINENT_ORDER = [
    'Africa',
    'Asia',
    'Europe',
    'North America',
    'South America',
    'Oceania',
  ];

  const TOPIC_META = [
    { id: 'capitals', label: 'Capitals & Cities' },
    { id: 'water', label: 'Rivers, Seas & Oceans' },
    { id: 'landforms', label: 'Mountains & Landforms' },
    { id: 'borders', label: 'Borders & Regions' },
  ];

  // Common alternate spellings from hand-crafted questions vs. ALL_195_COUNTRIES
  const NAME_ALIASES = {
    'united states of america': 'united states',
    'usa': 'united states',
    'u.s.a.': 'united states',
    'uk': 'united kingdom',
    'great britain': 'united kingdom',
    'czech republic': 'czechia',
    "cote d'ivoire": 'ivory coast',
    'côte d’ivoire': 'ivory coast',
    "côte d'ivoire": 'ivory coast',
    'turkiye': 'turkey',
    'türkiye': 'turkey',
    'swaziland': 'eswatini',
    'east timor': 'timor-leste',
    'cabo verde': 'cape verde',
    'congo': 'republic of the congo',
    'congo-brazzaville': 'republic of the congo',
    'democratic republic of the congo': 'dr congo',
    'congo-kinshasa': 'dr congo',
    'drc': 'dr congo',
    'burma': 'myanmar',
    'macedonia': 'north macedonia',
    'the gambia': 'gambia',
    'the bahamas': 'bahamas',
    'holy see': 'vatican city',
    'vatican': 'vatican city',
    'micronesia': 'federated states of micronesia',
    'st. lucia': 'saint lucia',
    'st. vincent and the grenadines': 'saint vincent and the grenadines',
    'st. kitts and nevis': 'saint kitts and nevis',
    'sao tome and principe': 'são tomé and príncipe',
    'russian federation': 'russia',
    'republic of korea': 'south korea',
    'korea, south': 'south korea',
    'korea, north': 'north korea',
    'viet nam': 'vietnam',
    'syrian arab republic': 'syria',
    'lao pdr': 'laos',
    'brunei darussalam': 'brunei',
  };

  function normalizeName(str) {
    return String(str || '')
      .trim()
      .toLowerCase()
      .replace(/\s+/g, ' ');
  }

  function stripDiacritics(str) {
    return String(str || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .trim()
      .toLowerCase()
      .replace(/\s+/g, ' ');
  }

  function getTodayKeyLocal() {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  function getPrevDateKey(dateKey) {
    const parts = String(dateKey || '').split('-').map(Number);
    if (parts.length !== 3 || parts.some(isNaN)) return '';
    const dt = new Date(parts[0], parts[1] - 1, parts[2]);
    dt.setDate(dt.getDate() - 1);
    const y = dt.getFullYear();
    const m = String(dt.getMonth() + 1).padStart(2, '0');
    const d = String(dt.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  function createEmptyState() {
    return {
      version: 1,
      stamped: {}, // { [cca3]: { country, continent, firstStampedAt, correctCount } }
      totalAnswers: 0,
      totalCorrect: 0,
      totalVoyages: 0,
      byContinent: {}, // { [continent]: { answered, correct } }
      byTopic: {}, // { [topicId]: { answered, correct } }
      daily: {
        currentStreak: 0,
        bestStreak: 0,
        lastCompletedDate: null,
        completedDates: {}, // { [dateKey]: { score, totalPoints, oceanPct } }
        bestPoints: 0,
      },
    };
  }

  class ExplorerPassport {
    constructor() {
      this.countries = [];
      this.byKey = new Map();
      this.byCca3 = new Map();
      this._buildRegistry();
      this.state = this._load();
    }

    _buildRegistry() {
      const list = Array.isArray(window.ALL_195_COUNTRIES) ? window.ALL_195_COUNTRIES : [];
      this.countries = list
        .map((c) => ({
          cca3: c.cca3,
          country: c.country,
          continent: c.continent,
          capital: c.capital || '',
          subregion: c.subregion || '',
        }))
        .sort((a, b) => a.country.localeCompare(b.country));

      this.byKey.clear();
      this.byCca3.clear();

      for (const item of this.countries) {
        this.byCca3.set(item.cca3, item);
        this.byKey.set(normalizeName(item.country), item);
        this.byKey.set(stripDiacritics(item.country), item);
      }

      // Register aliases
      for (const [alias, canonical] of Object.entries(NAME_ALIASES)) {
        const match = this.byKey.get(canonical) || this.byKey.get(stripDiacritics(canonical));
        if (match) {
          this.byKey.set(alias, match);
          this.byKey.set(stripDiacritics(alias), match);
        }
      }
    }

    _ensureRegistry() {
      if (this.countries.length === 0 && Array.isArray(window.ALL_195_COUNTRIES) && window.ALL_195_COUNTRIES.length > 0) {
        this._buildRegistry();
      }
    }

    lookupCountry(countryName) {
      this._ensureRegistry();
      if (!countryName) return null;
      const norm = normalizeName(countryName);
      if (this.byKey.has(norm)) return this.byKey.get(norm);
      const stripped = stripDiacritics(countryName);
      if (this.byKey.has(stripped)) return this.byKey.get(stripped);
      return null;
    }

    _load() {
      const base = createEmptyState();
      try {
        const raw = window.localStorage.getItem(STORAGE_KEY);
        if (!raw) return base;
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== 'object') return base;
        return {
          ...base,
          ...parsed,
          stamped: parsed.stamped && typeof parsed.stamped === 'object' ? parsed.stamped : {},
          byContinent: parsed.byContinent && typeof parsed.byContinent === 'object' ? parsed.byContinent : {},
          byTopic: parsed.byTopic && typeof parsed.byTopic === 'object' ? parsed.byTopic : {},
          daily: {
            ...base.daily,
            ...(parsed.daily && typeof parsed.daily === 'object' ? parsed.daily : {}),
            completedDates:
              parsed.daily && parsed.daily.completedDates && typeof parsed.daily.completedDates === 'object'
                ? parsed.daily.completedDates
                : {},
          },
        };
      } catch (e) {
        return base;
      }
    }

    _save() {
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(this.state));
      } catch (e) {
        // Ignore storage quota / private mode errors
      }
    }

    recordAnswer({ country, continent, topic, isCorrect }) {
      this._ensureRegistry();
      const s = this.state;
      s.totalAnswers += 1;
      if (isCorrect) s.totalCorrect += 1;

      const matched = this.lookupCountry(country);
      const effectiveContinent = (matched && matched.continent) || continent || '';

      if (effectiveContinent) {
        if (!s.byContinent[effectiveContinent]) {
          s.byContinent[effectiveContinent] = { answered: 0, correct: 0 };
        }
        s.byContinent[effectiveContinent].answered += 1;
        if (isCorrect) s.byContinent[effectiveContinent].correct += 1;
      }

      const topicKey = topic && typeof topic === 'string' ? topic.toLowerCase() : '';
      if (topicKey && TOPIC_META.some((t) => t.id === topicKey)) {
        if (!s.byTopic[topicKey]) {
          s.byTopic[topicKey] = { answered: 0, correct: 0 };
        }
        s.byTopic[topicKey].answered += 1;
        if (isCorrect) s.byTopic[topicKey].correct += 1;
      }

      let isNewStamp = false;
      if (isCorrect && matched) {
        if (!s.stamped[matched.cca3]) {
          s.stamped[matched.cca3] = {
            country: matched.country,
            continent: matched.continent,
            firstStampedAt: Date.now(),
            correctCount: 1,
          };
          isNewStamp = true;
        } else {
          s.stamped[matched.cca3].correctCount = (s.stamped[matched.cca3].correctCount || 1) + 1;
        }
      }

      this._save();
      return {
        isNewStamp,
        countryName: matched ? matched.country : country,
        totalStamped: Object.keys(s.stamped).length,
        totalSovereign: this.countries.length || 195,
      };
    }

    recordVoyageComplete({ mode, dateKey, score, totalPoints }) {
      const s = this.state;
      s.totalVoyages += 1;

      if (mode === 'daily' && dateKey) {
        const d = s.daily;
        const alreadyLogged = Boolean(d.completedDates[dateKey]);
        if (!alreadyLogged) {
          const prevDay = getPrevDateKey(dateKey);
          if (d.lastCompletedDate === prevDay) {
            d.currentStreak = (d.currentStreak || 0) + 1;
          } else if (d.lastCompletedDate !== dateKey) {
            d.currentStreak = 1;
          }
          if (d.currentStreak > (d.bestStreak || 0)) {
            d.bestStreak = d.currentStreak;
          }
          d.lastCompletedDate = dateKey;
          d.completedDates[dateKey] = {
            score: Number(score) || 0,
            totalPoints: Number(totalPoints) || 0,
            oceanPct: null,
          };
          if ((Number(totalPoints) || 0) > (d.bestPoints || 0)) {
            d.bestPoints = Number(totalPoints) || 0;
          }
        }
      }

      this._save();
    }

    recordDailyOceanPct(dateKey, percentile) {
      if (!dateKey || typeof percentile !== 'number' || Number.isNaN(percentile)) return;
      const d = this.state.daily;
      if (d.completedDates[dateKey]) {
        d.completedDates[dateKey].oceanPct = Math.max(0, Math.min(100, Math.round(percentile)));
        this._save();
      }
    }

    getEffectiveCurrentStreak(todayKey) {
      const today = todayKey || getTodayKeyLocal();
      const d = this.state.daily;
      if (!d.lastCompletedDate || !d.currentStreak) return 0;
      const yesterday = getPrevDateKey(today);
      if (d.lastCompletedDate === today || d.lastCompletedDate === yesterday) {
        return d.currentStreak;
      }
      return 0;
    }

    getSummary(todayKey) {
      this._ensureRegistry();
      const s = this.state;
      const today = todayKey || getTodayKeyLocal();
      const d = s.daily;
      const completedEntries = Object.values(d.completedDates || {});
      const dailyCount = completedEntries.length;
      const avgDailyPoints =
        dailyCount > 0
          ? Math.round(completedEntries.reduce((sum, e) => sum + (Number(e.totalPoints) || 0), 0) / dailyCount)
          : null;

      const oceanEntries = completedEntries.filter((e) => typeof e.oceanPct === 'number');
      const avgOceanPct =
        oceanEntries.length > 0
          ? Math.round(oceanEntries.reduce((sum, e) => sum + e.oceanPct, 0) / oceanEntries.length)
          : null;

      const overallAccuracy =
        s.totalAnswers > 0 ? Math.round((s.totalCorrect / s.totalAnswers) * 100) : null;

      // Continent progress bars (stamped / total sovereign + accuracy)
      const continents = CONTINENT_ORDER.map((cont) => {
        const list = this.countries.filter((c) => c.continent === cont);
        const stampedCount = list.filter((c) => Boolean(s.stamped[c.cca3])).length;
        const accObj = s.byContinent[cont] || { answered: 0, correct: 0 };
        const accuracy = accObj.answered > 0 ? Math.round((accObj.correct / accObj.answered) * 100) : null;
        return {
          continent: cont,
          stamped: stampedCount,
          total: list.length,
          pct: list.length > 0 ? Math.round((stampedCount / list.length) * 100) : 0,
          answered: accObj.answered,
          correct: accObj.correct,
          accuracy,
        };
      });

      // Topic accuracy bars
      const topics = TOPIC_META.map((t) => {
        const accObj = s.byTopic[t.id] || { answered: 0, correct: 0 };
        return {
          id: t.id,
          label: t.label,
          answered: accObj.answered,
          correct: accObj.correct,
          accuracy: accObj.answered > 0 ? Math.round((accObj.correct / accObj.answered) * 100) : null,
        };
      });

      const atlas = this.countries.map((c) => ({
        cca3: c.cca3,
        country: c.country,
        continent: c.continent,
        capital: c.capital,
        isStamped: Boolean(s.stamped[c.cca3]),
        correctCount: s.stamped[c.cca3] ? s.stamped[c.cca3].correctCount || 1 : 0,
      }));

      return {
        currentStreak: this.getEffectiveCurrentStreak(today),
        bestStreak: d.bestStreak || 0,
        dailyCompletedCount: dailyCount,
        bestDailyPoints: dailyCount > 0 ? d.bestPoints || 0 : null,
        avgDailyPoints,
        avgOceanPct,
        totalVoyages: s.totalVoyages || 0,
        totalAnswers: s.totalAnswers || 0,
        totalCorrect: s.totalCorrect || 0,
        overallAccuracy,
        stampedCount: Object.keys(s.stamped).length,
        totalSovereign: this.countries.length || 195,
        continents,
        topics,
        atlas,
      };
    }

    reset() {
      this.state = createEmptyState();
      try {
        window.localStorage.removeItem(STORAGE_KEY);
      } catch (e) {
        // Ignore
      }
      this._save();
    }
  }

  window.ExplorerPassport = new ExplorerPassport();
})();
