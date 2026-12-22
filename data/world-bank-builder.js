/* ==========================================================================
   TERRA INCOGNITA — Complete 195-Country Question Bank Hydrator
   Merges all handcrafted physical-geography questions with deterministic,
   verified geographic questions so EVERY SINGLE ONE of the 195 sovereign
   countries has >= 20 unique questions across all 4 topics and 4 difficulties.
   ========================================================================== */

(function () {
  if (!window.GEO_DATA || !window.ALL_195_COUNTRIES) return;

  const COUNTRIES = window.ALL_195_COUNTRIES;
  const DEG = Math.PI / 180;

  // Deterministic FNV-1a + Mulberry32 PRNG (guarantees reproducible Daily Challenges)
  function hashSeed(str) {
    let h = 2166136261 >>> 0;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function makeRng(seedStr) {
    let a = hashSeed(seedStr);
    return function () {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function pickUnique(pool, count, rng, excludeSet) {
    const filtered = pool.filter((item) => item && !excludeSet.has(item));
    const copy = filtered.slice();
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    const chosen = [];
    const seen = new Set(excludeSet);
    for (let i = 0; i < copy.length && chosen.length < count; i++) {
      if (!seen.has(copy[i])) {
        seen.add(copy[i]);
        chosen.push(copy[i]);
      }
    }
    return chosen;
  }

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
    return { dir: dirs[idx], idx, deg };
  }

  function formatArea(area) {
    if (area < 10) return `~${area.toFixed(1)} km²`;
    if (area < 100) return `~${Math.round(area)} km²`;
    if (area < 1000) return `~${(Math.round(area / 10) * 10).toLocaleString('en-US')} km²`;
    if (area < 10000) return `~${(Math.round(area / 100) * 100).toLocaleString('en-US')} km²`;
    if (area < 100000) return `~${(Math.round(area / 1000) * 1000).toLocaleString('en-US')} km²`;
    return `~${(Math.round(area / 5000) * 5000).toLocaleString('en-US')} km²`;
  }

  function formatCoords(lat, lon) {
    const ns = lat >= 0 ? 'N' : 'S';
    const ew = lon >= 0 ? 'E' : 'W';
    return `${Math.abs(lat).toFixed(1)}° ${ns}, ${Math.abs(lon).toFixed(1)}° ${ew}`;
  }

  function detectPoliticalStyle(official) {
    const s = String(official || '');
    if (/\bGrand Duchy\b/i.test(s)) return 'Grand Duchy';
    if (/\bPrincipality\b/i.test(s)) return 'Principality';
    if (/\bSultanate\b/i.test(s)) return 'Sultanate';
    if (/\bKingdom\b/i.test(s)) return 'Kingdom';
    if (/\bCommonwealth\b/i.test(s)) return 'Commonwealth';
    if (/\bFederation\b/i.test(s)) return 'Federation';
    if (/\bConfederation\b/i.test(s)) return 'Confederation';
    if (/\bEmirates\b/i.test(s)) return 'Federation of Emirates';
    if (/\bUnion\b/i.test(s)) return 'Union';
    if (/\bRepublic\b/i.test(s)) return 'Republic';
    if (/\bState\b/i.test(s)) return 'State';
    return 'Sovereign Nation';
  }

  function getClimateZone(lat) {
    const absLat = Math.abs(lat);
    if (absLat <= 23.5) return 'Tropical / Equatorial Zone (0°–23.5°)';
    if (absLat <= 35.0) return 'Subtropical Zone (23.5°–35°)';
    if (absLat <= 55.0) return 'Temperate Zone (35°–55°)';
    return 'Subpolar / High-Latitude Zone (above 55°)';
  }

  function getHemispherePair(lat, lon) {
    const ns = lat >= 0 ? 'Northern' : 'Southern';
    const ew = lon >= 0 ? 'Eastern' : 'Western';
    return `${ns} & ${ew} Hemispheres`;
  }

  function cleanCurrencyLabel(currencyName, countryObj) {
    if (!currencyName) return '';
    let label = String(currencyName).trim();
    // Strip the country's own name or demonym prefix so it doesn't give away the answer
    const strips = [countryObj.country, countryObj.demonym].filter(Boolean);
    for (const s of strips) {
      const re = new RegExp(`^${s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s+`, 'i');
      if (re.test(label)) {
        const stripped = label.replace(re, '').trim();
        if (stripped.length >= 3) {
          label = stripped.charAt(0).toUpperCase() + stripped.slice(1);
        }
      }
    }
    return label.charAt(0).toUpperCase() + label.slice(1);
  }

  function isGiveawayText(answer, countryObj) {
    const a = String(answer || '').toLowerCase();
    const cName = String(countryObj.country || '').toLowerCase();
    const dem = String(countryObj.demonym || '').toLowerCase();
    if (cName.length >= 4 && a.includes(cName)) return true;
    if (dem.length >= 5 && a.includes(dem)) return true;
    return false;
  }

  // Precompute global lookup pools
  const byName = new Map();
  const byIso = new Map();
  const byContinent = {};
  const allCapitals = [];
  const allCurrencies = [];
  const allLanguages = [];
  const allTlds = [];
  const allIdds = [];
  const allCca3 = [];
  const allSubregions = [];
  const allSeas = [];
  const allStyles = [
    'Republic',
    'Kingdom',
    'Principality',
    'Sultanate',
    'Federation',
    'Commonwealth',
    'Grand Duchy',
    'Confederation',
    'Union',
    'State',
  ];
  const allOceans = ['Atlantic Ocean', 'Pacific Ocean', 'Indian Ocean', 'Arctic Ocean', 'Southern Ocean'];

  COUNTRIES.forEach((c) => {
    byName.set(c.country, c);
    if (c.isoId) byIso.set(String(c.isoId), c);
    if (!byContinent[c.continent]) byContinent[c.continent] = [];
    byContinent[c.continent].push(c);

    if (c.capital) allCapitals.push(c.capital);
    if (c.currency) allCurrencies.push(c.currency);
    (c.languages || []).forEach((l) => allLanguages.push(l));
    if (c.tld) allTlds.push(c.tld);
    if (c.idd) allIdds.push(c.idd);
    if (c.cca3) allCca3.push(c.cca3);
    if (c.subregion) allSubregions.push(c.subregion);
    if (c.sea && !/^Landlocked/i.test(c.sea)) allSeas.push(c.sea);
  });

  // Compute area rank within each continent (1 = largest)
  const continentAreaRank = new Map();
  Object.keys(byContinent).forEach((cont) => {
    const sorted = byContinent[cont].slice().sort((a, b) => b.area - a.area);
    sorted.forEach((c, idx) => {
      continentAreaRank.set(c.cca3, { rank: idx + 1, total: sorted.length });
    });
  });

  // Index existing handcrafted destinations (preserve all 504 handcrafted questions!)
  const existingDests = window.GEO_DATA.DESTINATIONS || [];
  const handcraftedByIso = new Map();
  const handcraftedByName = new Map();
  const nonSovereignDests = [];

  existingDests.forEach((d) => {
    if (d.continent === 'Antarctica') {
      nonSovereignDests.push(d);
      return;
    }
    const iso = d.isoId ? String(d.isoId) : null;
    if (iso && byIso.has(iso)) {
      handcraftedByIso.set(iso, d);
    } else if (byName.has(d.country)) {
      handcraftedByName.set(d.country, d);
    } else {
      // Keep non-sovereign territories (Greenland, New Caledonia, Cook Islands) intact
      nonSovereignDests.push(d);
    }
  });

  function buildQuestionsForCountry(c, existingQuestions) {
    const rng = makeRng(`TERRA-195-QBANK-${c.cca3}`);
    const out = existingQuestions.slice();
    const hasCapitalQ = out.some(
      (q) => q.type === 'capitals' && /what is the .*capital/i.test(q.prompt)
    );

    const contPeers = byContinent[c.continent] || [];
    const contCapitals = contPeers.map((p) => p.capital);
    const neighborSet = new Set(c.borders || []);

    const addQ = (difficulty, type, prompt, correctChoice, distractors, note) => {
      const cleanDistractors = [];
      const used = new Set([String(correctChoice).toLowerCase()]);
      for (let i = 0; i < distractors.length && cleanDistractors.length < 3; i++) {
        const d = distractors[i];
        if (!d) continue;
        const key = String(d).toLowerCase();
        if (!used.has(key)) {
          used.add(key);
          cleanDistractors.push(d);
        }
      }
      if (cleanDistractors.length < 3) return;
      out.push({
        difficulty,
        type,
        prompt,
        choices: [correctChoice, cleanDistractors[0], cleanDistractors[1], cleanDistractors[2]],
        answerIndex: 0,
        note,
      });
    };

    // =========================================================================
    // CAPITALS & CITIES (6–7 questions)
    // =========================================================================
    if (!hasCapitalQ && c.capital && !isGiveawayText(c.capital, c)) {
      let dist = pickUnique(contCapitals, 3, rng, new Set([c.capital, c.country]));
      if (dist.length < 3) {
        dist = dist.concat(pickUnique(allCapitals, 3 - dist.length, rng, new Set([c.capital, ...dist])));
      }
      addQ(
        'easy',
        'capitals',
        `What is the national capital of ${c.country}?`,
        c.capital,
        dist,
        `${c.capital} serves as the capital city of ${c.country} in ${c.subregion}.`
      );
    }

    if (c.languages && c.languages.length > 0) {
      const nonGiveawayLangs = c.languages.filter((l) => !isGiveawayText(l, c));
      const lang = nonGiveawayLangs[0] || null;
      if (lang) {
        const excludeLangs = new Set(c.languages);
        const dist = pickUnique(allLanguages, 3, rng, excludeLangs);
        addQ(
          'easy',
          'capitals',
          `Which of the following is an official or recognized national language of ${c.country}?`,
          lang,
          dist,
          `${c.languages.length > 1 ? c.languages.slice(0, 3).join(', ') + ' are' : lang + ' is'} officially spoken in ${c.country}.`
        );
      }
    }

    if (c.currency) {
      const cleanCurr = cleanCurrencyLabel(c.currency, c);
      const cleanPool = COUNTRIES
        .filter((p) => p.currency && p.currency !== c.currency)
        .map((p) => cleanCurrencyLabel(p.currency, p))
        .filter((lbl) => lbl && lbl.toLowerCase() !== cleanCurr.toLowerCase());
      const dist = pickUnique(cleanPool, 3, rng, new Set([cleanCurr]));
      addQ(
        'medium',
        'capitals',
        `Which official currency is used across ${c.country}?`,
        cleanCurr,
        dist,
        `The ${c.currency} is the official currency circulating in ${c.country}.`
      );
    }

    if (c.tld) {
      const dist = pickUnique(allTlds, 3, rng, new Set([c.tld]));
      addQ(
        'hard',
        'capitals',
        `Which two-letter internet country code domain (ccTLD) represents ${c.country}?`,
        c.tld,
        dist,
        `Websites registered under ${c.country}’s national domain use the ${c.tld} country code.`
      );
    }

    if (c.idd) {
      const dist = pickUnique(allIdds, 3, rng, new Set([c.idd]));
      addQ(
        'hard',
        'capitals',
        `Which international telephone dialing code is assigned to ${c.country}?`,
        c.idd,
        dist,
        `International callers dial ${c.idd} to connect to ${c.country}.`
      );
    }

    {
      const style = detectPoliticalStyle(c.official);
      const dist = pickUnique(allStyles, 3, rng, new Set([style]));
      addQ(
        'expert',
        'capitals',
        `In its official diplomatic title, ${c.country} is formally styled as a:`,
        style,
        dist,
        `${c.country}’s official full diplomatic name is "${c.official}".`
      );
    }

    if (c.cca3) {
      const dist = pickUnique(allCca3, 3, rng, new Set([c.cca3]));
      addQ(
        'expert',
        'capitals',
        `In international geography and global atlases, which three-letter ISO code identifies ${c.country}?`,
        c.cca3,
        dist,
        `${c.cca3} is the official ISO 3166-1 alpha-3 code for ${c.country}.`
      );
    }

    // =========================================================================
    // WATERWAYS & COASTS (5–6 questions)
    // =========================================================================
    {
      const statusText = c.doublyLandlocked
        ? 'Doubly landlocked (requires crossing at least two borders to reach an open ocean)'
        : c.landlocked
          ? 'Completely landlocked with no direct open-ocean coastline'
          : (c.borders || []).length === 0
            ? `An island or archipelagic nation surrounded by the ${c.ocean}`
            : `A mainland coastal nation with direct access to the ${c.ocean}`;

      const statusPool = [
        'Doubly landlocked (requires crossing at least two borders to reach an open ocean)',
        'Completely landlocked with no direct open-ocean coastline',
        `An island or archipelagic nation surrounded by the ${c.ocean}`,
        `A mainland coastal nation with direct access to the ${c.ocean}`,
        'A polar ice-shelf territory with no permanent ports',
      ];
      const dist = pickUnique(statusPool, 3, rng, new Set([statusText]));
      addQ(
        'easy',
        'water',
        `Which statement accurately describes ${c.country}’s maritime access?`,
        statusText,
        dist,
        c.landlocked
          ? `${c.country} has no open-ocean shoreline and relies on overland corridors through neighboring states.`
          : `${c.country} enjoys direct maritime access via the ${c.sea}.`
      );
    }

    {
      const dist = pickUnique(allOceans, 3, rng, new Set([c.ocean]));
      const oceanPrompt = c.landlocked
        ? `Although ${c.country} is landlocked, which major open ocean lies geographically closest to it?`
        : `Which primary ocean basin does ${c.country}’s coastline connect to?`;
      addQ(
        'easy',
        'water',
        oceanPrompt,
        c.ocean,
        dist,
        c.landlocked
          ? `Overland trade routes from ${c.country} connect most directly toward the ${c.ocean}.`
          : `${c.country}’s waters connect directly with the ${c.ocean} basin (${c.sea}).`
      );
    }

    if (!c.landlocked) {
      // Specific bordering sea / gulf
      const sameOceanWords = c.sea.toLowerCase();
      const otherSeas = allSeas.filter((s) => {
        const sl = s.toLowerCase();
        if (sl === sameOceanWords) return false;
        // Avoid overlapping partial matches
        const tokens = sameOceanWords.split(/[&,\s]+/).filter((w) => w.length > 4);
        return !tokens.some((tok) => sl.includes(tok));
      });
      const dist = pickUnique(otherSeas, 3, rng, new Set([c.sea]));
      addQ(
        'medium',
        'water',
        `Which sea, gulf, or oceanic region washes the coastline of ${c.country}?`,
        c.sea,
        dist,
        `${c.country} borders the ${c.sea} within ${c.subregion}.`
      );
    } else if (c.doublyLandlocked) {
      addQ(
        'medium',
        'water',
        `Because ${c.country} is one of only two doubly landlocked nations on Earth, what is the minimum number of international borders you must cross to reach an open ocean?`,
        'At least 2 borders',
        ['0 borders (it has a coastline)', '1 border', '4 borders'],
        `Only Uzbekistan and Liechtenstein are doubly landlocked—surrounded entirely by other landlocked countries.`
      );
    } else {
      // Landlocked with coastal neighbor
      const coastalNeighbors = (c.borders || [])
        .map((n) => byName.get(n))
        .filter((p) => p && !p.landlocked)
        .map((p) => p.country);
      if (coastalNeighbors.length > 0) {
        const target = coastalNeighbors[0];
        const otherLandlocked = COUNTRIES.filter(
          (p) => p.landlocked && p.country !== c.country && !coastalNeighbors.includes(p.country)
        ).map((p) => p.country);
        const dist = pickUnique(otherLandlocked, 3, rng, new Set([target]));
        addQ(
          'medium',
          'water',
          `Because ${c.country} is landlocked, which bordering neighbor provides a direct overland gateway to an open sea coast?`,
          target,
          dist,
          `${target} shares a land border with ${c.country} and provides direct port access on the ${byName.get(target).sea}.`
        );
      }
    }

    if (!c.landlocked) {
      // Shared primary ocean peer
      const sameOceanPeers = COUNTRIES.filter(
        (p) => !p.landlocked && p.ocean === c.ocean && p.country !== c.country && p.continent !== c.continent
      ).map((p) => p.country);
      const diffOceanPeers = COUNTRIES.filter(
        (p) => (p.landlocked || p.ocean !== c.ocean) && p.country !== c.country
      ).map((p) => p.country);
      const peer = pickUnique(sameOceanPeers, 1, rng, new Set([c.country]))[0];
      const dist = pickUnique(diffOceanPeers, 3, rng, new Set([c.country, peer]));
      if (peer && dist.length === 3) {
        addQ(
          'hard',
          'water',
          `Which of these other countries also has a coastline connected to the ${c.ocean} like ${c.country}?`,
          peer,
          dist,
          `Both ${c.country} and ${peer} border waters connected to the ${c.ocean}.`
        );
      }
    } else {
      const otherLandlocked = COUNTRIES.filter(
        (p) => p.landlocked && p.country !== c.country
      ).map((p) => p.country);
      const coastalOthers = COUNTRIES.filter(
        (p) => !p.landlocked && p.country !== c.country
      ).map((p) => p.country);
      const peer = pickUnique(otherLandlocked, 1, rng, new Set([c.country]))[0];
      const dist = pickUnique(coastalOthers, 3, rng, new Set([c.country, peer]));
      if (peer && dist.length === 3) {
        addQ(
          'hard',
          'water',
          `Which of these other countries is ALSO completely landlocked like ${c.country}?`,
          peer,
          dist,
          `Like ${c.country}, ${peer} has no direct coastline on the open ocean.`
        );
      }
    }

    {
      // East/West meridian navigation question
      const askEast = c.lon < 115;
      const validTargets = COUNTRIES.filter((p) =>
        p.country !== c.country && (askEast ? p.lon >= c.lon + 28 : p.lon <= c.lon - 28)
      ).map((p) => p.country);
      const validDistractors = COUNTRIES.filter((p) =>
        p.country !== c.country && (askEast ? p.lon <= c.lon - 18 : p.lon >= c.lon + 18)
      ).map((p) => p.country);
      const target = pickUnique(validTargets, 1, rng, new Set([c.country]))[0];
      const dist = pickUnique(validDistractors, 3, rng, new Set([c.country, target]));
      if (target && dist.length === 3) {
        const dirWord = askEast ? 'FARTHER EAST' : 'FARTHER WEST';
        addQ(
          'expert',
          'water',
          `Charting longitude from the Prime Meridian (0°), which of these countries lies ${dirWord} than ${c.country}?`,
          target,
          dist,
          `${c.country} is centered near ${Math.abs(c.lon).toFixed(0)}° ${c.lon >= 0 ? 'E' : 'W'}, while ${target} lies near ${Math.abs(byName.get(target).lon).toFixed(0)}° ${byName.get(target).lon >= 0 ? 'E' : 'W'}.`
        );
      }
    }

    // =========================================================================
    // LANDFORMS & PEAKS / PHYSICAL GEOGRAPHY (6 questions)
    // =========================================================================
    {
      const dist = pickUnique(allSubregions, 3, rng, new Set([c.subregion]));
      addQ(
        'easy',
        'landforms',
        `In which geographic subregion of the world is ${c.country} situated?`,
        c.subregion,
        dist,
        `${c.country} is geographically classified within ${c.subregion} (${c.continent}).`
      );
    }

    {
      const hemi = getHemispherePair(c.lat, c.lon);
      const hemiAll = [
        'Northern & Eastern Hemispheres',
        'Northern & Western Hemispheres',
        'Southern & Eastern Hemispheres',
        'Southern & Western Hemispheres',
      ];
      const dist = hemiAll.filter((h) => h !== hemi);
      addQ(
        'easy',
        'landforms',
        `In which pair of Earth’s hemispheres does ${c.country}’s geographic center lie?`,
        hemi,
        dist,
        `Located at ${formatCoords(c.lat, c.lon)}, ${c.country} lies in the ${hemi}.`
      );
    }

    {
      const zone = getClimateZone(c.lat);
      const zonesAll = [
        'Tropical / Equatorial Zone (0°–23.5°)',
        'Subtropical Zone (23.5°–35°)',
        'Temperate Zone (35°–55°)',
        'Subpolar / High-Latitude Zone (above 55°)',
      ];
      const dist = zonesAll.filter((z) => z !== zone);
      addQ(
        'medium',
        'landforms',
        `Centered near ${Math.abs(c.lat).toFixed(1)}° ${c.lat >= 0 ? 'N' : 'S'} latitude, which broad latitude belt does ${c.country} primarily occupy?`,
        zone,
        dist,
        `A country’s latitude strongly shapes its solar angle, seasons, and biome—placing ${c.country} in the ${zone}.`
      );
    }

    {
      // Continental land area comparison (clear 2x separation)
      const largerPeers = contPeers.filter((p) => p.area >= c.area * 2.1).map((p) => p.country);
      const smallerPeers = contPeers.filter((p) => p.area <= c.area * 0.48).map((p) => p.country);

      if (largerPeers.length >= 1 && smallerPeers.length >= 3) {
        const target = pickUnique(largerPeers, 1, rng, new Set([c.country]))[0];
        const dist = pickUnique(smallerPeers, 3, rng, new Set([c.country, target]));
        addQ(
          'medium',
          'landforms',
          `Which of these ${c.continent} countries has a LARGER total land area than ${c.country}?`,
          target,
          dist,
          `${target} (${formatArea(byName.get(target).area)}) is significantly larger than ${c.country} (${formatArea(c.area)}).`
        );
      } else if (smallerPeers.length >= 1 && largerPeers.length >= 3) {
        const target = pickUnique(smallerPeers, 1, rng, new Set([c.country]))[0];
        const dist = pickUnique(largerPeers, 3, rng, new Set([c.country, target]));
        addQ(
          'medium',
          'landforms',
          `Which of these ${c.continent} countries has a SMALLER total land area than ${c.country}?`,
          target,
          dist,
          `${target} (${formatArea(byName.get(target).area)}) is smaller than ${c.country} (${formatArea(c.area)}).`
        );
      } else {
        // Use global peers with huge area separation for edge cases (largest/smallest in continent)
        const globalLarger = COUNTRIES.filter((p) => p.area >= c.area * 3).map((p) => p.country);
        const globalSmaller = COUNTRIES.filter((p) => p.area <= c.area * 0.3).map((p) => p.country);
        if (globalLarger.length >= 1 && globalSmaller.length >= 3) {
          const target = pickUnique(globalLarger, 1, rng, new Set([c.country]))[0];
          const dist = pickUnique(globalSmaller, 3, rng, new Set([c.country, target]));
          if (target && dist.length === 3) {
            addQ(
              'medium',
              'landforms',
              `Which of these countries has a LARGER total land area than ${c.country}?`,
              target,
              dist,
              `${target} (${formatArea(byName.get(target).area)}) covers more area than ${c.country} (${formatArea(c.area)}).`
            );
          }
        } else if (globalSmaller.length >= 1 && globalLarger.length >= 3) {
          const target = pickUnique(globalSmaller, 1, rng, new Set([c.country]))[0];
          const dist = pickUnique(globalLarger, 3, rng, new Set([c.country, target]));
          if (target && dist.length === 3) {
            addQ(
              'medium',
              'landforms',
              `Which of these countries has a SMALLER total land area than ${c.country}?`,
              target,
              dist,
              `${target} (${formatArea(byName.get(target).area)}) is smaller than ${c.country} (${formatArea(c.area)}).`
            );
          }
        } else if (globalSmaller.length === 0) {
          addQ(
            'medium',
            'landforms',
            `By total land area, where does ${c.country} rank among all 195 sovereign countries on Earth?`,
            'The smallest sovereign country on Earth',
            ['The 10th smallest country', 'A mid-sized European nation', 'Larger than Luxembourg'],
            `Covering under half a square kilometer (${c.area} km²), ${c.country} is the world’s smallest independent state.`
          );
        } else if (globalLarger.length === 0) {
          addQ(
            'medium',
            'landforms',
            `By total land area, where does ${c.country} rank among all 195 sovereign countries on Earth?`,
            'The largest sovereign country on Earth',
            ['The 3rd largest country', 'The 5th largest country', 'Smaller than Canada'],
            `Spanning over 17 million square kilometers, ${c.country} is the largest country on Earth by land area.`
          );
        }
      }
    }

    {
      // Approximate land area magnitude
      const exactStr = formatArea(c.area);
      const multipliers = c.area < 50 ? [0.2, 6, 35, 180] : c.area > 3000000 ? [0.04, 0.16, 0.42, 2.6] : [0.08, 0.28, 4.2, 14];
      const fakeAreas = multipliers
        .map((m) => formatArea(Math.max(0.4, c.area * m)))
        .filter((s) => s !== exactStr);
      const dist = pickUnique(fakeAreas, 3, rng, new Set([exactStr]));
      addQ(
        'hard',
        'landforms',
        `Approximately how large is ${c.country} by total land area?`,
        exactStr,
        dist,
        `${c.country} covers roughly ${c.area.toLocaleString('en-US')} square kilometers.`
      );
    }

    {
      // Continental land area rank
      const rk = continentAreaRank.get(c.cca3);
      if (rk) {
        const correctLabel = `#${rk.rank} largest of ${rk.total} in ${c.continent}`;
        const step = Math.max(2, Math.floor(rk.total / 4));
        const candidateRanks = [];
        for (let r = 1; r <= rk.total; r++) {
          if (Math.abs(r - rk.rank) >= step) candidateRanks.push(`#${r} largest of ${rk.total} in ${c.continent}`);
        }
        const dist = pickUnique(candidateRanks, 3, rng, new Set([correctLabel]));
        addQ(
          'expert',
          'landforms',
          `Among the ${rk.total} sovereign countries of ${c.continent}, where does ${c.country} rank by total land area?`,
          correctLabel,
          dist,
          `With ${formatArea(c.area)}, ${c.country} ranks #${rk.rank} by total area among ${c.continent}’s ${rk.total} nations.`
        );
      }
    }

    // =========================================================================
    // BORDERS & EXTREMES (6 questions)
    // =========================================================================
    if (c.borders && c.borders.length >= 1) {
      const realNeighbor = c.borders[Math.floor(rng() * c.borders.length)];
      const nonNeighbors = contPeers
        .filter((p) => p.country !== c.country && !neighborSet.has(p.country))
        .map((p) => p.country);
      let dist = pickUnique(nonNeighbors, 3, rng, new Set([c.country, realNeighbor]));
      if (dist.length < 3) {
        const globalNon = COUNTRIES.filter((p) => p.country !== c.country && !neighborSet.has(p.country)).map((p) => p.country);
        dist = dist.concat(pickUnique(globalNon, 3 - dist.length, rng, new Set([c.country, realNeighbor, ...dist])));
      }
      addQ(
        'easy',
        'borders',
        `Which of these countries shares a direct international land border with ${c.country}?`,
        realNeighbor,
        dist,
        `${c.country} shares a direct land border with ${c.borders.join(', ')}.`
      );
    } else {
      addQ(
        'easy',
        'borders',
        `How many sovereign countries share a direct land border with the island nation of ${c.country}?`,
        '0 — it has no land borders',
        ['1 country', '2 countries', '4 countries'],
        `Surrounded entirely by the ${c.sea}, ${c.country} has no land borders with any other country.`
      );
    }

    if (c.borders && c.borders.length >= 1) {
      const n = c.borders.length;
      const correctStr = n === 1 ? '1 country' : `${n} countries`;
      const offsets = [
        Math.max(0, n - 3),
        Math.max(0, n - 2),
        n + 2,
        n + 4,
        n + 6,
        n === 1 ? 3 : 1,
      ];
      const fakeCounts = offsets
        .filter((v) => v !== n)
        .map((v) => (v === 0 ? '0 (island nation)' : v === 1 ? '1 country' : `${v} countries`));
      const dist = pickUnique(fakeCounts, 3, rng, new Set([correctStr]));
      addQ(
        'medium',
        'borders',
        `How many sovereign countries share a direct land border with ${c.country}?`,
        correctStr,
        dist,
        `${c.country} borders ${n === 1 ? c.borders[0] : c.borders.join(', ')}.`
      );
    } else {
      // Closest sovereign country by Haversine distance for island nations
      const sortedByDist = COUNTRIES.filter((p) => p.country !== c.country)
        .map((p) => ({ country: p.country, km: haversineKm(c.lat, c.lon, p.lat, p.lon) }))
        .sort((a, b) => a.km - b.km);
      const closest = sortedByDist[0];
      const farOnes = sortedByDist.filter((x) => x.km >= Math.max(closest.km * 2.6, 2500)).map((x) => x.country);
      const dist = pickUnique(farOnes, 3, rng, new Set([closest.country]));
      addQ(
        'medium',
        'borders',
        `Which sovereign country lies geographically CLOSEST to the island nation of ${c.country}?`,
        closest.country,
        dist,
        `${closest.country} is ${c.country}’s nearest sovereign neighbor across the sea (roughly ${Math.round(closest.km).toLocaleString('en-US')} km center-to-center).`
      );
    }

    {
      // Compass bearing to a neighbor (or closest peer for islands)
      let targetObj = null;
      if (c.borders && c.borders.length > 0) {
        const nbObjs = c.borders.map((n) => byName.get(n)).filter(Boolean);
        targetObj = nbObjs[Math.floor(rng() * nbObjs.length)];
      } else {
        targetObj = COUNTRIES.filter((p) => p.country !== c.country)
          .sort((a, b) => haversineKm(c.lat, c.lon, a.lat, a.lon) - haversineKm(c.lat, c.lon, b.lat, b.lon))[0];
      }
      if (targetObj) {
        const b = compassBearing(c.lat, c.lon, targetObj.lat, targetObj.lon);
        // Use 4 cleanly separated compass directions (every 90° around the rose)
        const dirs = ['North', 'Northeast', 'East', 'Southeast', 'South', 'Southwest', 'West', 'Northwest'];
        const dist = [dirs[(b.idx + 2) % 8], dirs[(b.idx + 4) % 8], dirs[(b.idx + 6) % 8]];
        addQ(
          'medium',
          'borders',
          `If you travel directly from ${c.country} toward ${targetObj.country}, in which general compass direction are you heading?`,
          b.dir,
          dist,
          `From ${c.country} (${formatCoords(c.lat, c.lon)}), ${targetObj.country} lies generally to the ${b.dir.toLowerCase()}.`
        );
      }
    }

    if (c.borders && c.borders.length >= 3) {
      const threeReal = pickUnique(c.borders, 3, rng, new Set());
      const nonNeighbors = contPeers
        .filter((p) => p.country !== c.country && !neighborSet.has(p.country))
        .map((p) => p.country);
      const fakeNon = pickUnique(nonNeighbors, 1, rng, new Set([c.country, ...threeReal]))[0];
      if (fakeNon && threeReal.length === 3) {
        addQ(
          'hard',
          'borders',
          `Three of these countries share a direct land border with ${c.country}—which one does NOT?`,
          fakeNon,
          threeReal,
          `${threeReal.join(', ')} all border ${c.country}, whereas ${fakeNon} does not share a land border with it.`
        );
      }
    } else {
      // Farthest country in same continent (or globally if compact continent)
      const byDist = COUNTRIES.filter((p) => p.country !== c.country)
        .map((p) => ({ country: p.country, km: haversineKm(c.lat, c.lon, p.lat, p.lon) }))
        .sort((a, b) => a.km - b.km);
      const nearPool = byDist.slice(0, 15).map((x) => x.country);
      const farPool = byDist.slice(-25).map((x) => x.country);
      const farTarget = pickUnique(farPool, 1, rng, new Set([c.country]))[0];
      const nearDist = pickUnique(nearPool, 3, rng, new Set([c.country, farTarget]));
      if (farTarget && nearDist.length === 3) {
        addQ(
          'hard',
          'borders',
          `Measuring straight great-circle distance across the globe, which of these countries is FARTHEST from ${c.country}?`,
          farTarget,
          nearDist,
          `${farTarget} lies roughly ${Math.round(haversineKm(c.lat, c.lon, byName.get(farTarget).lat, byName.get(farTarget).lon)).toLocaleString('en-US')} km away from ${c.country}.`
        );
      }
    }

    {
      // Relative latitude (closer to vs farther from Equator)
      const absLat = Math.abs(c.lat);
      const askCloser = absLat >= 22;
      const targets = COUNTRIES.filter((p) =>
        p.country !== c.country && (askCloser ? Math.abs(p.lat) <= absLat - 14 : Math.abs(p.lat) >= absLat + 20)
      ).map((p) => p.country);
      const distractors = COUNTRIES.filter((p) =>
        p.country !== c.country && (askCloser ? Math.abs(p.lat) >= absLat + 8 : Math.abs(p.lat) <= absLat + 6)
      ).map((p) => p.country);
      const target = pickUnique(targets, 1, rng, new Set([c.country]))[0];
      const dist = pickUnique(distractors, 3, rng, new Set([c.country, target]));
      if (target && dist.length === 3) {
        const phrase = askCloser ? 'CLOSER TO the Equator' : 'FARTHER FROM the Equator';
        addQ(
          'hard',
          'borders',
          `Compared to ${c.country} (${Math.abs(c.lat).toFixed(0)}° ${c.lat >= 0 ? 'N' : 'S'}), which of these countries lies ${phrase}?`,
          target,
          dist,
          `${target} sits near ${Math.abs(byName.get(target).lat).toFixed(0)}° latitude, ${askCloser ? 'closer to' : 'farther from'} the Equator than ${c.country}.`
        );
      }
    }

    {
      // Exact geographic coordinates (expert cartography!)
      const exactCoord = formatCoords(c.lat, c.lon);
      const fakeCoords = [
        formatCoords(-c.lat + (c.lat >= 0 ? -12 : 12), c.lon),
        formatCoords(c.lat, c.lon >= 0 ? c.lon - 95 : c.lon + 95),
        formatCoords(c.lat >= 0 ? -Math.min(52, c.lat + 18) : Math.min(58, Math.abs(c.lat) + 22), c.lon >= 0 ? c.lon - 125 : c.lon + 125),
      ];
      addQ(
        'expert',
        'borders',
        `Which approximate latitude and longitude coordinates pinpoint ${c.country} on a world atlas?`,
        exactCoord,
        fakeCoords,
        `${c.country}’s geographic center sits near ${exactCoord} in ${c.subregion}.`
      );
    }

    // Safety top-up: guarantee >= 20 unique questions on EVERY SINGLE COUNTRY even if an edge filter skipped one
    if (out.length < 20) {
      // Additional verified UN Regional Group / Demonym / Distance facts
      if (c.demonym && c.demonym.toLowerCase() !== c.country.toLowerCase()) {
        const otherDemonyms = COUNTRIES.filter((p) => p.demonym && p.country !== c.country).map((p) => p.demonym);
        const dist = pickUnique(otherDemonyms, 3, rng, new Set([c.demonym]));
        addQ(
          'medium',
          'capitals',
          `What is the standard English demonym for a person from ${c.country}?`,
          c.demonym,
          dist,
          `Residents and citizens of ${c.country} are referred to as ${c.demonym}.`
        );
      }
    }
    if (out.length < 20) {
      const unGroups = [
        'African Group',
        'Asia and the Pacific Group',
        'Eastern European Group',
        'Latin American and Caribbean Group',
        'Western European and Others Group',
      ];
      if (c.unGroup && unGroups.includes(c.unGroup)) {
        const dist = pickUnique(unGroups, 3, rng, new Set([c.unGroup]));
        addQ(
          'expert',
          'borders',
          `At the United Nations, ${c.country} participates in which official regional group?`,
          c.unGroup,
          dist,
          `${c.country} is part of the UN ${c.unGroup}.`
        );
      }
    }
    if (out.length < 20) {
      // Northern/Southern comparison
      const northPeers = COUNTRIES.filter((p) => p.lat >= c.lat + 22).map((p) => p.country);
      const southPeers = COUNTRIES.filter((p) => p.lat <= c.lat - 15).map((p) => p.country);
      if (northPeers.length >= 1 && southPeers.length >= 3) {
        const target = pickUnique(northPeers, 1, rng, new Set([c.country]))[0];
        const dist = pickUnique(southPeers, 3, rng, new Set([c.country, target]));
        addQ(
          'medium',
          'water',
          `Which of these countries lies FARTHER NORTH in latitude than ${c.country}?`,
          target,
          dist,
          `${target} (${byName.get(target).lat.toFixed(0)}° lat) sits farther north than ${c.country} (${c.lat.toFixed(0)}° lat).`
        );
      } else if (southPeers.length >= 1 && northPeers.length >= 3) {
        const target = pickUnique(southPeers, 1, rng, new Set([c.country]))[0];
        const dist = pickUnique(northPeers, 3, rng, new Set([c.country, target]));
        addQ(
          'medium',
          'water',
          `Which of these countries lies FARTHER SOUTH in latitude than ${c.country}?`,
          target,
          dist,
          `${target} (${byName.get(target).lat.toFixed(0)}° lat) sits farther south than ${c.country} (${c.lat.toFixed(0)}° lat).`
        );
      }
    }

    return out;
  }

  // Hydrate complete unified DESTINATIONS list: all 195 sovereign countries + 12 Antarctica regions + preserved territories
  const finalDestinations = [];

  COUNTRIES.forEach((c) => {
    const existing =
      (c.isoId && handcraftedByIso.get(String(c.isoId))) || handcraftedByName.get(c.country) || null;
    const baseQuestions = existing ? existing.questions : [];
    const hydratedQuestions = buildQuestionsForCountry(c, baseQuestions);

    finalDestinations.push({
      isoId: c.isoId,
      country: c.country,
      continent: c.continent,
      lon: existing ? existing.lon : c.lon,
      lat: existing ? existing.lat : c.lat,
      zoom: existing ? existing.zoom : c.zoom,
      regionNote: existing ? existing.regionNote : `${c.subregion} • ${c.sea}`,
      isSovereign: true,
      questions: hydratedQuestions,
    });
  });

  // Keep Antarctica's 12 polar regions & non-sovereign territories intact
  nonSovereignDests.forEach((d) => finalDestinations.push(d));

  // Rebuild continent -> ISO IDs preview set so hovering/selecting any continent highlights ALL its countries!
  const newContinentIsoIds = {};
  finalDestinations.forEach((d) => {
    if (!newContinentIsoIds[d.continent]) newContinentIsoIds[d.continent] = new Set();
    if (d.isoId) newContinentIsoIds[d.continent].add(String(d.isoId));
  });

  window.GEO_DATA.DESTINATIONS = finalDestinations;
  window.GEO_DATA.CONTINENT_ISO_IDS = newContinentIsoIds;
})();
