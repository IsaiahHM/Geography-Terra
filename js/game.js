/* ==========================================================================
   TERRA INCOGNITA — Geography Expedition Game Controller
   7-stop spin -> slow -> zoom -> quiz -> zoom-out -> repeat -> score out of 7
   ========================================================================== */

(function () {
  const TOTAL_QUESTIONS = 7;
  const QUESTION_DURATION_SEC = 30;
  const UNLIMITED_READING_SEC = 5;
  const MAX_POINTS_PER_QUESTION = 100;
  const POINTS_LOST_PER_SEC = 3;
  const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'];
  const LETTERS = ['A', 'B', 'C', 'D'];
  const DAILY_DIFFICULTY_CURVE = ['easy', 'easy', 'medium', 'medium', 'hard', 'hard', 'expert'];
  const ALL_CONTINENTS = ['Africa', 'Asia', 'Europe', 'North America', 'South America', 'Oceania', 'Antarctica'];

  const RANKS = [
    { min: 7, title: 'Grand Cartographer of the Realm', flavor: 'Flawless navigation! Every coast, peak, and meridian bowed to your compass.' },
    { min: 5, title: 'Master Navigator', flavor: 'A remarkable voyage—your astrolabe held true across distant lands and seas.' },
    { min: 3, title: 'Seasoned Wayfarer', flavor: 'Fair winds and steady bearing! A few uncharted reefs remain to master.' },
    { min: 1, title: 'Apprentice Seafarer', flavor: 'Every great explorer begins by charting unfamiliar waters. Set sail again!' },
    { min: 0, title: 'Adrift in Uncharted Waters', flavor: 'The mists of Terra Incognita proved treacherous today—recalibrate your compass and try anew!' },
  ];

  function shuffle(arr, rng = Math.random) {
    const copy = arr.slice();
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }

  // Deterministic FNV-1a string hash + Mulberry32 PRNG for shared Daily Challenge
  function hashSeed(str) {
    let h = 2166136261 >>> 0;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function createSeededRng(seedStr) {
    let a = hashSeed(seedStr);
    return function () {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function getTodayKey() {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  function formatDailyDate(dateKey) {
    const [y, m, d] = dateKey.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    return dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  }

  function getMidnightCountdown() {
    const now = new Date();
    const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 0);
    const diffSec = Math.max(0, Math.floor((tomorrow.getTime() - now.getTime()) / 1000));
    const hrs = String(Math.floor(diffSec / 3600)).padStart(2, '0');
    const mins = String(Math.floor((diffSec % 3600) / 60)).padStart(2, '0');
    const secs = String(diffSec % 60).padStart(2, '0');
    return `${hrs}:${mins}:${secs}`;
  }

  // Deterministic offline fallback matching server.rb's daily global fleet distribution
  function computeLocalDailyStats(dateKey, playerPoints) {
    const pts = Math.max(0, Math.min(700, Math.round(playerPoints || 0)));
    const rng = createSeededRng(`TERRA-FLEET-${dateKey}`);
    const fleetSize = 260 + Math.floor(rng() * 121);
    const dailyMean = 408 + rng() * 24;
    const dailySd = 135;

    const cohort = [];
    let sum = 0;
    for (let i = 0; i < fleetSize; i++) {
      const u1 = Math.max(rng(), 1e-9);
      const u2 = rng();
      const z = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
      const val = Math.max(0, Math.min(700, Math.round(dailyMean + z * dailySd)));
      cohort.push(val);
      sum += val;
    }

    const avgPoints = Math.round(sum / cohort.length);
    let percentile = 0;
    if (pts <= 0) {
      percentile = 0;
    } else if (pts >= 700) {
      percentile = 100;
    } else {
      let below = 0;
      let equal = 0;
      for (let i = 0; i < cohort.length; i++) {
        if (cohort[i] < pts) below++;
        else if (cohort[i] === pts) equal++;
      }
      percentile = Math.round(((below + 0.5 * equal) / cohort.length) * 100);
      percentile = Math.max(1, Math.min(99, percentile));
    }

    return {
      dateKey,
      totalPoints: pts,
      percentile,
      totalExplorers: cohort.length,
      avgPoints,
    };
  }

  function formatCoords(lat, lon) {
    const ns = lat >= 0 ? 'N' : 'S';
    const ew = lon >= 0 ? 'E' : 'W';
    return `${Math.abs(lat).toFixed(1)}° ${ns}, ${Math.abs(lon).toFixed(1)}° ${ew}`;
  }

  function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  class GeographyGame {
    constructor() {
      this.appEl = document.getElementById('app');
      this.hudEl = document.getElementById('hud');
      this.menuPanel = document.getElementById('menu-panel');
      this.questionPanel = document.getElementById('question-panel');
      this.summaryPanel = document.getElementById('summary-panel');

      this.navBanner = document.getElementById('nav-banner');
      this.navStepTag = document.getElementById('nav-step-tag');
      this.navHeadline = document.getElementById('nav-headline');
      this.navCoords = document.getElementById('nav-coords');

      this.globeCaption = document.getElementById('globe-caption');
      this.captionCountry = document.getElementById('caption-country');
      this.captionContinent = document.getElementById('caption-continent');
      this.captionCoords = document.getElementById('caption-coords');

      this.hudLeftEl = this.hudEl.querySelector('.hud-left');
      this.hudCenterEl = this.hudEl.querySelector('.hud-center');
      this.hudRightEl = this.hudEl.querySelector('.hud-right');
      this.btnHomeEl = document.getElementById('btn-home');
      this.btnSoundEl = document.getElementById('btn-sound');
      this.hudScorePill = document.getElementById('hud-score');
      this.hudPointsPill = document.getElementById('hud-points');

      this.hudRegionLabel = document.getElementById('hud-region-label');
      this.hudDifficultyLabel = document.getElementById('hud-difficulty-label');
      this.difficultyDesc = document.getElementById('difficulty-desc');
      this.voyageTrack = document.getElementById('voyage-track');
      this.scoreNum = document.getElementById('score-num');
      this.pointsNum = document.getElementById('points-num');

      this.timerBarWrap = document.getElementById('timer-bar-wrap');
      this.timerIconEl = this.timerBarWrap ? this.timerBarWrap.querySelector('.timer-icon') : null;
      this.timerSecondsEl = document.getElementById('timer-seconds');
      this.timerFillEl = document.getElementById('timer-fill');
      this.timerPointsLiveEl = document.getElementById('timer-points-live');

      this.qStopBadge = document.getElementById('q-stop-badge');
      this.qAiTag = document.getElementById('q-ai-tag');
      this.qTopicTag = document.getElementById('q-topic-tag');
      this.qContinentTag = document.getElementById('q-continent-tag');

      // Endless & AI Question Bank Modal controls
      this.btnOpenAiModal = document.getElementById('btn-open-ai-modal');
      this.aiPillLabel = document.getElementById('ai-pill-label');
      this.aiModal = document.getElementById('ai-modal');
      this.aiSeenCountEl = document.getElementById('ai-seen-count');
      this.chkAiEnabled = document.getElementById('chk-ai-enabled');
      this.inputAiKey = document.getElementById('input-ai-key');
      this.aiStatusNote = document.getElementById('ai-status-note');
      this.qCountryName = document.getElementById('q-country-name');
      this.qCountryCoords = document.getElementById('q-country-coords');
      this.qPrompt = document.getElementById('q-prompt');
      this.qChoices = document.getElementById('q-choices');

      this.feedbackBox = document.getElementById('feedback-box');
      this.feedbackStamp = document.getElementById('feedback-stamp');
      this.feedbackPoints = document.getElementById('feedback-points');
      this.feedbackNewStamp = document.getElementById('feedback-new-stamp');
      this.feedbackSummary = document.getElementById('feedback-summary');
      this.feedbackNote = document.getElementById('feedback-note');

      // Explorer's Passport & Daily Streak controls
      this.btnOpenPassport = document.getElementById('btn-open-passport');
      this.btnHudPassport = document.getElementById('btn-hud-passport');
      this.menuPassportCount = document.getElementById('menu-passport-count');
      this.hudPassportCount = document.getElementById('hud-passport-count');
      this.dailyStreakBadge = document.getElementById('daily-streak-badge');
      this.passportModal = document.getElementById('passport-modal');
      this.ppCurrentStreak = document.getElementById('pp-current-streak');
      this.ppBestStreak = document.getElementById('pp-best-streak');
      this.ppStampedCount = document.getElementById('pp-stamped-count');
      this.ppStampedPct = document.getElementById('pp-stamped-pct');
      this.ppOverallAcc = document.getElementById('pp-overall-acc');
      this.ppTotalVoyages = document.getElementById('pp-total-voyages');
      this.ppBestDaily = document.getElementById('pp-best-daily');
      this.ppAvgDaily = document.getElementById('pp-avg-daily');
      this.ppAvgOcean = document.getElementById('pp-avg-ocean');
      this.ppDailyCount = document.getElementById('pp-daily-count');
      this.ppPaneOverview = document.getElementById('pp-pane-overview');
      this.ppPaneAtlas = document.getElementById('pp-pane-atlas');
      this.ppContinentBars = document.getElementById('pp-continent-bars');
      this.ppTopicBars = document.getElementById('pp-topic-bars');
      this.ppFilterContinent = document.getElementById('pp-filter-continent');
      this.ppFilterSearch = document.getElementById('pp-filter-search');
      this.ppAtlasMeta = document.getElementById('pp-atlas-meta');
      this.ppAtlasGrid = document.getElementById('pp-atlas-grid');
      this.passportAtlasStatus = 'all';
      this.btnNext = document.getElementById('btn-next');
      this.btnNextLabel = document.getElementById('btn-next-label');

      // Group Waiting Strip & Host Leaderboard-Only Panel
      this.groupWaitStrip = document.getElementById('group-wait-strip');
      this.groupWaitStatus = document.getElementById('group-wait-status');
      this.groupWaitChips = document.getElementById('group-wait-chips');
      this.btnGroupForceNext = document.getElementById('btn-group-force-next');
      this.hostBoardPanel = document.getElementById('host-board-panel');
      this.hbStopBadge = document.getElementById('hb-stop-badge');
      this.hbCodeTag = document.getElementById('hb-code-tag');
      this.hbSubhead = document.getElementById('hb-subhead');
      this.hbSharedQuestion = document.getElementById('hb-shared-question');
      this.hbSharedCountry = document.getElementById('hb-shared-country');
      this.hbAiTag = document.getElementById('hb-ai-tag');
      this.hbSharedTopic = document.getElementById('hb-shared-topic');
      this.hbSharedPrompt = document.getElementById('hb-shared-prompt');
      this.hbAnsweredPill = document.getElementById('hb-answered-pill');
      this.btnHbNext = document.getElementById('btn-hb-next');
      this.hbLeaderboardList = document.getElementById('hb-leaderboard-list');

      // Group Final Standings on Summary Ledger
      this.groupFinalBoard = document.getElementById('group-final-board');
      this.groupFinalCode = document.getElementById('group-final-code');
      this.groupFinalList = document.getElementById('group-final-list');
      this.summaryScoreEmblem = this.summaryPanel.querySelector('.score-emblem');
      this.summaryLogSection = this.summaryPanel.querySelector('.log-section');

      this.summaryRegionEyebrow = document.getElementById('summary-region-eyebrow');
      this.summaryRank = document.getElementById('summary-rank');
      this.summaryScoreBig = document.getElementById('summary-score-big');
      this.summaryPointsTotal = document.getElementById('summary-points-total');
      this.summaryFlavor = document.getElementById('summary-flavor');
      this.voyageLog = document.getElementById('voyage-log');

      // Daily Challenge vs Unlimited mode elements
      this.tabDaily = document.getElementById('tab-daily');
      this.tabUnlimited = document.getElementById('tab-unlimited');
      this.dailyTabBadge = document.getElementById('daily-tab-badge');
      this.dailyModeView = document.getElementById('daily-mode-view');
      this.unlimitedModeView = document.getElementById('unlimited-mode-view');
      this.unlimitedPlaySwitcher = document.getElementById('unlimited-play-switcher');
      this.subtabSolo = document.getElementById('subtab-solo');
      this.subtabGroup = document.getElementById('subtab-group');
      this.groupChoiceView = document.getElementById('group-choice-view');
      this.groupJoinView = document.getElementById('group-join-view');
      this.groupLobbyView = document.getElementById('group-lobby-view');
      this.hostStep1Bar = document.getElementById('host-step1-bar');
      this.step1HeadingText = document.getElementById('step1-heading-text');
      this.hostStep2Options = document.getElementById('host-step2-options');
      this.btnStartLabel = document.getElementById('btn-start-label');
      this.inputHostName = document.getElementById('input-host-name');
      this.inputJoinName = document.getElementById('input-join-name');
      this.inputJoinCode = document.getElementById('input-join-code');
      this.joinErrorEl = document.getElementById('join-error');
      this.lobbyCodeDisplay = document.getElementById('lobby-code-display');
      this.lobbySettingsPills = document.getElementById('lobby-settings-pills');
      this.lobbyHostControls = document.getElementById('lobby-host-controls');
      this.lobbyCrewCount = document.getElementById('lobby-crew-count');
      this.lobbyCrewList = document.getElementById('lobby-crew-list');
      this.lobbyErrorEl = document.getElementById('lobby-error');
      this.lobbyHostActions = document.getElementById('lobby-host-actions');
      this.lobbyGuestWaiting = document.getElementById('lobby-guest-waiting');
      this.btnGroupStart = document.getElementById('btn-group-start');
      this.lobbyMinHint = document.getElementById('lobby-min-hint');

      this.unlimitedStepRegion = document.getElementById('unlimited-step-region');
      this.unlimitedStepOptions = document.getElementById('unlimited-step-options');
      this.selectedRegionDisplay = document.getElementById('selected-region-display');
      this.topicHintEl = document.getElementById('topic-hint');
      this.dailyDateLabel = document.getElementById('daily-date-label');
      this.dailyReadyBox = document.getElementById('daily-ready-box');
      this.dailyLockedBox = document.getElementById('daily-locked-box');
      this.dailyLockedStatus = document.getElementById('daily-locked-status');
      this.dailySavedFrac = document.getElementById('daily-saved-frac');
      this.dailySavedPts = document.getElementById('daily-saved-pts');
      this.dailyCountdownEl = document.getElementById('daily-countdown');
      this.dailySummaryMeta = document.getElementById('daily-summary-meta');
      this.summaryDailyCountdownEl = document.getElementById('summary-daily-countdown');
      this.summaryActionsUnlimited = document.getElementById('summary-actions-unlimited');
      this.summaryActionsDaily = document.getElementById('summary-actions-daily');

      // Daily Challenge Ocean Crossing sailboat elements
      this.dailyOceanCrossing = document.getElementById('daily-ocean-crossing');
      this.oceanPctBadge = document.getElementById('ocean-pct-badge');
      this.oceanWakeFill = document.getElementById('ocean-wake-fill');
      this.oceanShip = document.getElementById('ocean-ship');
      this.oceanShipTag = document.getElementById('ocean-ship-tag');
      this.oceanCaption = document.getElementById('ocean-caption');
      this.oceanAnimFrame = null;
      this.latestDailyStats = null;

      this.selectedMode = 'daily'; // 'daily' | 'unlimited'
      this.activeMode = 'daily';   // 'daily' | 'unlimited' | 'group'
      this.activeDailyDateKey = getTodayKey();
      this.selectedRegion = 'Whole Globe';
      this.selectedDifficulty = 'medium';
      this.selectedTopics = new Set(); // empty = All Geography Types
      this.unlimitedPlayType = 'solo'; // 'solo' | 'group'
      this.unlimitedStep = 'region';   // 'region' | 'options' | 'group-choice' | 'group-join' | 'host-region' | 'host-options' | 'group-lobby'
      this.hostSameQuestions = true;
      this.groupSession = null;        // { code, playerId, isHost, isSpectator, lastRoom, lastStartedRound, finishedHandled }
      this.groupPollInterval = null;
      this.voyage = []; // Array of 7 { destination, prompt, note, choices, correctIndex, difficulty, type }
      this.results = []; // Array of { destination, prompt, correctAnswer, chosenAnswer, isCorrect, points, timedOut }
      this.currentIndex = 0;
      this.score = 0;
      this.totalPoints = 0;
      this.state = 'menu'; // 'menu' | 'spinning' | 'zooming' | 'question' | 'answered' | 'summary'
      this.sessionToken = 0;

      // 30-second question chronometer state
      this.timerInterval = null;
      this.questionStartTime = 0;
      this.currentAvailablePoints = MAX_POINTS_PER_QUESTION;
      this.currentElapsedSec = 0;
      this.lastUrgentTickSec = -1;

      // Initialize 3D Antique Globe
      const canvas = document.getElementById('globe-canvas');
      this.globe = new window.AntiqueGlobe(canvas);

      this._bindUI();
      this._renderVoyageTrack();
      this._selectRegion('Whole Globe', false);
      this._selectDifficulty('medium');
      this._renderTopicSelection();
      this._refreshDailyUI();
      this._refreshAiPill();
      this._refreshPassportBadges();
      this._selectMode('daily', false);

      // Keep midnight countdown ticking cleanly for Daily Challenge
      setInterval(() => this._tickDailyCountdown(), 1000);
    }

    _bindUI() {
      // Mode tabs (Daily Challenge vs Unlimited)
      this.tabDaily.addEventListener('click', () => this._selectMode('daily', true));
      this.tabUnlimited.addEventListener('click', () => this._selectMode('unlimited', true));

      document.getElementById('btn-start-daily').addEventListener('click', () => {
        this.startDailyChallenge();
      });

      document.getElementById('btn-switch-unlimited').addEventListener('click', () => {
        this._selectMode('unlimited', true);
      });

      document.getElementById('btn-view-daily-ledger').addEventListener('click', () => {
        this.viewSavedDailyLedger();
      });

      document.getElementById('btn-copy-daily-menu').addEventListener('click', (e) => {
        this._copyDailyResult(e.currentTarget);
      });

      document.getElementById('btn-copy-daily-summary').addEventListener('click', (e) => {
        this._copyDailyResult(document.getElementById('btn-copy-daily-label'));
      });

      document.getElementById('btn-summary-unlimited').addEventListener('click', () => {
        this.returnToMenu('unlimited');
      });

      // Solo vs Group sub-tabs inside Unlimited Mode
      if (this.subtabSolo) {
        this.subtabSolo.addEventListener('click', () => this._selectUnlimitedPlayType('solo'));
      }
      if (this.subtabGroup) {
        this.subtabGroup.addEventListener('click', () => this._selectUnlimitedPlayType('group'));
      }

      // Group Host / Join flow buttons
      const btnGroupHost = document.getElementById('btn-group-host');
      if (btnGroupHost) {
        btnGroupHost.addEventListener('click', () => {
          this._setUnlimitedStep('host-region');
          this._selectRegion(this.selectedRegion, true);
        });
      }
      const btnGroupJoin = document.getElementById('btn-group-join');
      if (btnGroupJoin) {
        btnGroupJoin.addEventListener('click', () => {
          if (this.joinErrorEl) this.joinErrorEl.classList.add('hidden');
          this._setUnlimitedStep('group-join');
          if (this.inputJoinCode) this.inputJoinCode.focus();
        });
      }
      const btnJoinBack = document.getElementById('btn-join-back');
      if (btnJoinBack) {
        btnJoinBack.addEventListener('click', () => this._setUnlimitedStep('group-choice'));
      }
      const btnHostCancelStep1 = document.getElementById('btn-host-cancel-step1');
      if (btnHostCancelStep1) {
        btnHostCancelStep1.addEventListener('click', () => this._setUnlimitedStep('group-choice'));
      }
      if (this.inputJoinCode) {
        this.inputJoinCode.addEventListener('input', () => {
          this.inputJoinCode.value = this.inputJoinCode.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
        });
      }
      const btnSubmitJoin = document.getElementById('btn-submit-join');
      if (btnSubmitJoin) {
        btnSubmitJoin.addEventListener('click', () => this._joinGroupRoom());
      }
      document.querySelectorAll('[data-setupsameq]').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.hostSameQuestions = btn.getAttribute('data-setupsameq') === 'true';
          document.querySelectorAll('[data-setupsameq]').forEach((b) => {
            const match = b.getAttribute('data-setupsameq') === String(this.hostSameQuestions);
            b.classList.toggle('selected', match);
            b.setAttribute('aria-checked', String(match));
          });
        });
      });

      // Lobby controls (Copy Code, Host Role, Same/Diff Questions, Start, Leave)
      const btnCopyRoomCode = document.getElementById('btn-copy-room-code');
      if (btnCopyRoomCode) {
        btnCopyRoomCode.addEventListener('click', () => {
          if (!this.groupSession) return;
          const prev = btnCopyRoomCode.textContent;
          const done = () => {
            btnCopyRoomCode.textContent = 'Copied!';
            setTimeout(() => { btnCopyRoomCode.textContent = prev; }, 1600);
          };
          if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(this.groupSession.code).then(done).catch(done);
          } else {
            done();
          }
        });
      }
      document.querySelectorAll('[data-hostplays]').forEach((btn) => {
        btn.addEventListener('click', () => {
          this._updateHostConfig({ hostPlays: btn.getAttribute('data-hostplays') === 'true' });
        });
      });
      document.querySelectorAll('[data-sameq]').forEach((btn) => {
        btn.addEventListener('click', () => {
          this._updateHostConfig({ sameQuestions: btn.getAttribute('data-sameq') === 'true' });
        });
      });
      if (this.btnGroupStart) {
        this.btnGroupStart.addEventListener('click', () => this._startGroupRoom());
      }
      const leaveHost = document.getElementById('btn-lobby-leave-host');
      if (leaveHost) leaveHost.addEventListener('click', () => this._leaveGroupAndReset());
      const leaveGuest = document.getElementById('btn-lobby-leave-guest');
      if (leaveGuest) leaveGuest.addEventListener('click', () => this._leaveGroupAndReset());
      if (this.btnGroupForceNext) {
        this.btnGroupForceNext.addEventListener('click', () => this._hostForceNextRound());
      }
      if (this.btnHbNext) {
        this.btnHbNext.addEventListener('click', () => this._hostForceNextRound());
      }

      // Endless & AI Question Bank modal wiring
      if (this.btnOpenAiModal) {
        this.btnOpenAiModal.addEventListener('click', () => this._openAiModal());
      }
      const btnCloseAi = document.getElementById('btn-close-ai-modal');
      if (btnCloseAi) {
        btnCloseAi.addEventListener('click', () => this._closeAiModal());
      }
      if (this.aiModal) {
        this.aiModal.addEventListener('click', (e) => {
          if (e.target === this.aiModal) this._closeAiModal();
        });
      }
      const btnSaveAi = document.getElementById('btn-save-ai');
      if (btnSaveAi) {
        btnSaveAi.addEventListener('click', () => {
          if (window.QuestionEngine) {
            window.QuestionEngine.ai.configure(
              Boolean(this.chkAiEnabled && this.chkAiEnabled.checked),
              this.inputAiKey ? this.inputAiKey.value : ''
            );
          }
          this._refreshAiPill();
      this._refreshPassportBadges();
          this._closeAiModal();
        });
      }
      const btnResetSeen = document.getElementById('btn-reset-seen');
      if (btnResetSeen) {
        btnResetSeen.addEventListener('click', () => {
          if (window.QuestionEngine) {
            window.QuestionEngine.history.clear();
            if (this.aiSeenCountEl) this.aiSeenCountEl.textContent = '0';
          }
        });
      }

      // Explorer's Passport modal wiring
      if (this.btnOpenPassport) {
        this.btnOpenPassport.addEventListener('click', () => this._openPassportModal());
      }
      if (this.btnHudPassport) {
        this.btnHudPassport.addEventListener('click', () => this._openPassportModal());
      }
      const btnClosePassport = document.getElementById('btn-close-passport');
      const btnDonePassport = document.getElementById('btn-done-passport');
      if (btnClosePassport) btnClosePassport.addEventListener('click', () => this._closePassportModal());
      if (btnDonePassport) btnDonePassport.addEventListener('click', () => this._closePassportModal());
      if (this.passportModal) {
        this.passportModal.addEventListener('click', (e) => {
          if (e.target === this.passportModal) this._closePassportModal();
        });
      }
      document.querySelectorAll('.passport-tab').forEach((tabBtn) => {
        tabBtn.addEventListener('click', () => {
          this._setPassportTab(tabBtn.getAttribute('data-pp-tab') || 'overview');
        });
      });
      if (this.ppFilterContinent) {
        this.ppFilterContinent.addEventListener('change', () => this._renderPassportAtlas());
      }
      if (this.ppFilterSearch) {
        this.ppFilterSearch.addEventListener('input', () => this._renderPassportAtlas());
      }
      document.querySelectorAll('.pp-filter-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.passportAtlasStatus = btn.getAttribute('data-pp-status') || 'all';
          document.querySelectorAll('.pp-filter-btn').forEach((b) => {
            b.classList.toggle('selected', b === btn);
          });
          this._renderPassportAtlas();
        });
      });
      const btnResetPassport = document.getElementById('btn-reset-passport');
      if (btnResetPassport) {
        btnResetPassport.addEventListener('click', () => {
          const ok = window.confirm(
            'Reset your Explorer’s Passport? This clears all stamped countries, streaks, and accuracy stats in this browser.'
          );
          if (!ok) return;
          if (window.ExplorerPassport) {
            window.ExplorerPassport.reset();
          }
          this._refreshPassportBadges();
          this._renderPassportModal();
        });
      }

      // Region selection buttons
      document.querySelectorAll('.region-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          const region = btn.getAttribute('data-region');
          this._selectRegion(region, true);
        });
      });

      // Unlimited step transitions (Step 1 Region -> Step 2 Question Types & Difficulty)
      const btnToTopics = document.getElementById('btn-to-topics');
      if (btnToTopics) {
        btnToTopics.addEventListener('click', () => {
          const nextStep = this.unlimitedStep === 'host-region' ? 'host-options' : 'options';
          this._setUnlimitedStep(nextStep);
        });
      }
      const btnBackRegion = document.getElementById('btn-back-region');
      if (btnBackRegion) {
        btnBackRegion.addEventListener('click', () => {
          const prevStep = this.unlimitedStep === 'host-options' ? 'host-region' : 'region';
          this._setUnlimitedStep(prevStep);
        });
      }

      // Question type multi-select toggle buttons
      document.querySelectorAll('.topic-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          const topic = btn.getAttribute('data-topic');
          this._toggleTopic(topic);
        });
      });

      // Difficulty selection buttons (Easy, Medium, Hard, Expert)
      document.querySelectorAll('.diff-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          const diff = btn.getAttribute('data-difficulty');
          this._selectDifficulty(diff);
        });
      });

      document.getElementById('btn-start').addEventListener('click', () => {
        if (this.unlimitedStep === 'host-options') {
          this._createGroupRoom();
        } else {
          this.startUnlimitedExpedition();
        }
      });

      document.getElementById('btn-home').addEventListener('click', () => {
        this.returnToMenu();
      });

      document.getElementById('btn-sound').addEventListener('click', (e) => {
        const enabled = window.SoundEngine.toggle();
        document.getElementById('sound-icon').textContent = enabled ? '🔊' : '🔇';
        e.currentTarget.setAttribute('aria-pressed', String(enabled));
      });

      this.btnNext.addEventListener('click', () => {
        this.advanceVoyage();
      });

      document.getElementById('btn-replay').addEventListener('click', () => {
        if (this.activeMode === 'group') {
          this.returnToMenu('unlimited');
          this._selectUnlimitedPlayType('group');
        } else {
          this.startUnlimitedExpedition();
        }
      });

      document.getElementById('btn-change-region').addEventListener('click', () => {
        this.returnToMenu('unlimited');
      });

      // Keyboard shortcuts for snappy play (1-4 or A-D to answer, Enter/Space to continue in Solo/Daily)
      window.addEventListener('keydown', (e) => {
        if (this.state === 'question') {
          const key = e.key.toUpperCase();
          let idx = -1;
          if (['1', '2', '3', '4'].includes(key)) idx = Number(key) - 1;
          else if (LETTERS.includes(key)) idx = LETTERS.indexOf(key);
          if (idx >= 0) {
            const btn = this.qChoices.children[idx];
            if (btn && !btn.disabled) btn.click();
          }
        } else if (this.state === 'answered' && this.activeMode !== 'group' && (e.key === 'Enter' || e.key === ' ')) {
          e.preventDefault();
          this.advanceVoyage();
        }
      });
    }

    _selectMode(mode, animateGlobe) {
      this.selectedMode = mode === 'unlimited' ? 'unlimited' : 'daily';
      const isDaily = this.selectedMode === 'daily';

      this.tabDaily.classList.toggle('selected', isDaily);
      this.tabDaily.setAttribute('aria-selected', String(isDaily));
      this.tabUnlimited.classList.toggle('selected', !isDaily);
      this.tabUnlimited.setAttribute('aria-selected', String(!isDaily));

      this.dailyModeView.classList.toggle('hidden', !isDaily);
      this.unlimitedModeView.classList.toggle('hidden', isDaily);

      this._refreshDailyUI();

      if (isDaily) {
        if (this.groupSession) this._leaveGroupSilently();
        this.globe.setPreviewContinentIds(null);
        if (animateGlobe) {
          const view = window.GEO_DATA.REGION_VIEWS['Whole Globe'];
          this.globe.focusView(view.lon, view.lat, 1.0, 820);
        }
      } else {
        this._selectUnlimitedPlayType(this.unlimitedPlayType, animateGlobe);
      }
    }

    _selectUnlimitedPlayType(playType, animateGlobe = true) {
      this.unlimitedPlayType = playType === 'group' ? 'group' : 'solo';
      const isGroup = this.unlimitedPlayType === 'group';

      if (this.subtabSolo) {
        this.subtabSolo.classList.toggle('selected', !isGroup);
        this.subtabSolo.setAttribute('aria-selected', String(!isGroup));
      }
      if (this.subtabGroup) {
        this.subtabGroup.classList.toggle('selected', isGroup);
        this.subtabGroup.setAttribute('aria-selected', String(isGroup));
      }

      if (isGroup) {
        if (this.groupSession) {
          this._setUnlimitedStep('group-lobby');
        } else {
          this._setUnlimitedStep('group-choice');
          this.globe.setPreviewContinentIds(null);
        }
      } else {
        if (this.groupSession) this._leaveGroupSilently();
        this._setUnlimitedStep('region');
        this._selectRegion(this.selectedRegion, animateGlobe);
      }
    }

    _setUnlimitedStep(step) {
      this.unlimitedStep = step;
      const isRegion = step === 'region' || step === 'host-region';
      const isOptions = step === 'options' || step === 'host-options';
      const isHosting = step === 'host-region' || step === 'host-options';
      const isLobby = step === 'group-lobby';

      if (this.unlimitedPlaySwitcher) {
        this.unlimitedPlaySwitcher.classList.toggle('hidden', isLobby);
      }
      if (this.groupChoiceView) {
        this.groupChoiceView.classList.toggle('hidden', step !== 'group-choice');
      }
      if (this.groupJoinView) {
        this.groupJoinView.classList.toggle('hidden', step !== 'group-join');
      }
      if (this.groupLobbyView) {
        this.groupLobbyView.classList.toggle('hidden', !isLobby);
      }
      if (this.unlimitedStepRegion) {
        this.unlimitedStepRegion.classList.toggle('hidden', !isRegion);
      }
      if (this.unlimitedStepOptions) {
        this.unlimitedStepOptions.classList.toggle('hidden', !isOptions);
      }
      if (this.hostStep1Bar) {
        this.hostStep1Bar.classList.toggle('hidden', step !== 'host-region');
      }
      if (this.hostStep2Options) {
        this.hostStep2Options.classList.toggle('hidden', step !== 'host-options');
      }
      if (this.btnStartLabel) {
        this.btnStartLabel.textContent = isHosting
          ? 'Create Group & Get 6-Char Code →'
          : 'Set Sail — Spin the Globe';
      }
      if (this.selectedRegionDisplay) {
        this.selectedRegionDisplay.textContent =
          this.selectedRegion === 'Whole Globe' ? 'The Whole Globe' : this.selectedRegion;
      }
    }

    _toggleTopic(topicId) {
      const allTopicIds = Object.keys(window.GEO_DATA.QUESTION_TYPES || {});
      if (topicId === 'all') {
        this.selectedTopics.clear();
      } else {
        if (this.selectedTopics.size === 0) {
          // Switching from All Types -> select just this single topic in 1 click
          this.selectedTopics.add(topicId);
        } else if (this.selectedTopics.has(topicId)) {
          this.selectedTopics.delete(topicId);
        } else {
          this.selectedTopics.add(topicId);
        }
        // If all 4 individual types are checked, normalize back to "All Types"
        if (this.selectedTopics.size >= allTopicIds.length) {
          this.selectedTopics.clear();
        }
      }
      this._renderTopicSelection();
    }

    _renderTopicSelection() {
      const isAll = this.selectedTopics.size === 0;
      const typesMeta = window.GEO_DATA.QUESTION_TYPES || {};

      document.querySelectorAll('.topic-btn').forEach((btn) => {
        const t = btn.getAttribute('data-topic');
        const active = t === 'all' ? isAll : this.selectedTopics.has(t);
        btn.classList.toggle('selected', active);
        btn.setAttribute('aria-pressed', String(active));
      });

      if (this.topicHintEl) {
        if (isAll) {
          this.topicHintEl.textContent = 'All 4 geography question types enabled — click any to filter';
        } else {
          const names = Array.from(this.selectedTopics)
            .map((id) => (typesMeta[id] ? typesMeta[id].label : id))
            .join(' • ');
          this.topicHintEl.textContent = `Selected: ${names}`;
        }
      }
    }

    _dailyStorageKey(dateKey) {
      return `terra_incognita_daily_v1_${dateKey}`;
    }

    _loadDailyRecord(dateKey = getTodayKey()) {
      try {
        const raw = window.localStorage.getItem(this._dailyStorageKey(dateKey));
        return raw ? JSON.parse(raw) : null;
      } catch (e) {
        return null;
      }
    }

    _saveDailyRecord(record) {
      try {
        window.localStorage.setItem(this._dailyStorageKey(record.dateKey), JSON.stringify(record));
      } catch (e) {
        // Ignore storage quota / private-mode restrictions
      }
    }

    _refreshDailyUI() {
      const todayKey = getTodayKey();
      const formatted = formatDailyDate(todayKey);
      const record = this._loadDailyRecord(todayKey);

      if (this.dailyDateLabel) this.dailyDateLabel.textContent = formatted;
      this._tickDailyCountdown();

      if (record) {
        this.dailyReadyBox.classList.add('hidden');
        this.dailyLockedBox.classList.remove('hidden');
        this.dailyLockedStatus.textContent = record.completed
          ? 'DAILY VOYAGE SEALED'
          : 'TODAY’S ATTEMPT USED';
        if (this.dailySavedPts) {
          this.dailySavedPts.textContent = `${record.totalPoints} / 700 pts`;
        }

        this.dailyTabBadge.textContent = '✓ Done';
        this.dailyTabBadge.classList.add('is-done');
      } else {
        this.dailyReadyBox.classList.remove('hidden');
        this.dailyLockedBox.classList.add('hidden');

        this.dailyTabBadge.textContent = '1 / Day';
        this.dailyTabBadge.classList.remove('is-done');
      }

      this._refreshPassportBadges();
    }

    _tickDailyCountdown() {
      const text = getMidnightCountdown();
      if (this.dailyCountdownEl) this.dailyCountdownEl.textContent = text;
      if (this.summaryDailyCountdownEl) this.summaryDailyCountdownEl.textContent = text;
    }

    _copyDailyResult(labelTarget) {
      const todayKey = this.activeDailyDateKey || getTodayKey();
      const record = this._loadDailyRecord(todayKey);
      const results = record ? record.results : this.results;
      const score = record ? record.score : this.score;
      const pts = record ? record.totalPoints : this.totalPoints;

      const squares = Array.from({ length: TOTAL_QUESTIONS }, (_, i) => {
        const r = results[i];
        return r && r.isCorrect ? '🟩' : '🟥';
      }).join('');

      const stats = (record && record.dailyStats) || this.latestDailyStats || computeLocalDailyStats(todayKey, pts);
      const streak = window.ExplorerPassport ? window.ExplorerPassport.getEffectiveCurrentStreak(todayKey) : 0;
      const streakText = streak > 0 ? ` • 🔥 ${streak}-Day Streak` : '';
      const shareText =
        `🧭 Terra Incognita — Daily Voyage (${formatDailyDate(todayKey)})\n` +
        `Score: ${score} / ${TOTAL_QUESTIONS} • ${pts} / 700 pts (⛵ ${stats.percentile}% across the ocean${streakText})\n` +
        `${squares}`;

      const prevText = labelTarget.textContent;
      const confirmCopied = () => {
        labelTarget.textContent = 'Copied!';
        setTimeout(() => {
          labelTarget.textContent = prevText;
        }, 1800);
      };

      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(shareText).then(confirmCopied).catch(confirmCopied);
      } else {
        confirmCopied();
      }
    }

    _openAiModal() {
      if (!this.aiModal) return;
      const qe = window.QuestionEngine;
      if (qe) {
        if (this.aiSeenCountEl) this.aiSeenCountEl.textContent = String(qe.history.getCount());
        if (this.chkAiEnabled) this.chkAiEnabled.checked = qe.ai.enabled;
        if (this.inputAiKey) this.inputAiKey.value = qe.ai.apiKey || '';
        if (this.aiStatusNote) {
          this.aiStatusNote.textContent = qe.ai.serverHasKey
            ? 'Server GEMINI_API_KEY detected! Live AI generation works immediately when enabled.'
            : 'Paste a Gemini API key to enable live AI generation, or enjoy the 5,020+ endless zero-repeat local bank offline.';
        }
      }
      this.aiModal.classList.remove('hidden');
    }

    _closeAiModal() {
      if (this.aiModal) this.aiModal.classList.add('hidden');
    }

    _refreshAiPill() {
      const qe = window.QuestionEngine;
      const aiActive = Boolean(qe && qe.ai.isReady());
      if (this.btnOpenAiModal) {
        this.btnOpenAiModal.classList.toggle('is-ai-active', aiActive);
      }
      if (this.aiPillLabel) {
        this.aiPillLabel.textContent = aiActive ? 'AI Bank Active' : 'Endless Bank';
      }
    }

    _refreshPassportBadges() {
      const pp = window.ExplorerPassport;
      if (!pp) return;
      const todayKey = getTodayKey();
      const summary = pp.getSummary(todayKey);
      const countLabel = `${summary.stampedCount}/${summary.totalSovereign}`;

      if (this.menuPassportCount) this.menuPassportCount.textContent = countLabel;
      if (this.hudPassportCount) this.hudPassportCount.textContent = countLabel;

      if (this.dailyStreakBadge) {
        const s = summary.currentStreak;
        this.dailyStreakBadge.textContent = s === 1 ? '🔥 1-Day Streak' : `🔥 ${s}-Day Streak`;
        this.dailyStreakBadge.classList.toggle('has-streak', s > 0);
      }
    }

    _openPassportModal() {
      if (!this.passportModal) return;
      this._renderPassportModal();
      this.passportModal.classList.remove('hidden');
    }

    _closePassportModal() {
      if (this.passportModal) this.passportModal.classList.add('hidden');
    }

    _setPassportTab(tabName) {
      const isAtlas = tabName === 'atlas';
      document.querySelectorAll('.passport-tab').forEach((btn) => {
        const active = (btn.getAttribute('data-pp-tab') === tabName);
        btn.classList.toggle('selected', active);
        btn.setAttribute('aria-selected', String(active));
      });
      if (this.ppPaneOverview) this.ppPaneOverview.classList.toggle('hidden', isAtlas);
      if (this.ppPaneAtlas) this.ppPaneAtlas.classList.toggle('hidden', !isAtlas);
      if (isAtlas) this._renderPassportAtlas();
    }

    _renderPassportModal() {
      const pp = window.ExplorerPassport;
      if (!pp) return;
      const summary = pp.getSummary(getTodayKey());

      if (this.ppCurrentStreak) {
        this.ppCurrentStreak.textContent = `🔥 ${summary.currentStreak}`;
      }
      if (this.ppBestStreak) {
        this.ppBestStreak.textContent = `Best: ${summary.bestStreak} ${summary.bestStreak === 1 ? 'day' : 'days'}`;
      }
      if (this.ppStampedCount) {
        this.ppStampedCount.textContent = `${summary.stampedCount} / ${summary.totalSovereign}`;
      }
      if (this.ppStampedPct) {
        const pct = summary.totalSovereign > 0 ? Math.round((summary.stampedCount / summary.totalSovereign) * 100) : 0;
        this.ppStampedPct.textContent = `${pct}% of sovereign world`;
      }
      if (this.ppOverallAcc) {
        this.ppOverallAcc.textContent = summary.overallAccuracy !== null ? `${summary.overallAccuracy}%` : '—';
      }
      if (this.ppTotalVoyages) {
        this.ppTotalVoyages.textContent = `${summary.totalVoyages} ${summary.totalVoyages === 1 ? 'voyage' : 'voyages'} (${summary.totalCorrect}/${summary.totalAnswers})`;
      }
      if (this.ppBestDaily) {
        this.ppBestDaily.textContent = summary.bestDailyPoints !== null ? `${summary.bestDailyPoints} / 700` : '—';
      }
      if (this.ppAvgDaily) {
        this.ppAvgDaily.textContent = summary.avgDailyPoints !== null ? `Avg: ${summary.avgDailyPoints} pts` : 'Avg: —';
      }
      if (this.ppAvgOcean) {
        this.ppAvgOcean.textContent = summary.avgOceanPct !== null ? `⛵ ${summary.avgOceanPct}%` : '⛵ —';
      }
      if (this.ppDailyCount) {
        this.ppDailyCount.textContent = `${summary.dailyCompletedCount} daily ${summary.dailyCompletedCount === 1 ? 'voyage' : 'voyages'}`;
      }

      if (this.ppContinentBars) {
        this.ppContinentBars.innerHTML = '';
        summary.continents.forEach((c) => {
          const row = document.createElement('div');
          row.className = 'pp-bar-row';
          const accStr = c.accuracy !== null ? ` • Accuracy ${c.accuracy}% (${c.correct}/${c.answered})` : '';
          row.innerHTML = `
            <div class="pp-bar-top">
              <span class="pp-bar-name"></span>
              <span class="pp-bar-meta"></span>
            </div>
            <div class="pp-bar-track"><div class="pp-bar-fill" style="width:${c.pct}%"></div></div>
          `;
          row.querySelector('.pp-bar-name').textContent = c.continent;
          row.querySelector('.pp-bar-meta').textContent = `${c.stamped} / ${c.total} stamped (${c.pct}%)${accStr}`;
          this.ppContinentBars.appendChild(row);
        });
      }

      if (this.ppTopicBars) {
        this.ppTopicBars.innerHTML = '';
        summary.topics.forEach((t) => {
          const row = document.createElement('div');
          row.className = 'pp-bar-row';
          const widthPct = t.accuracy !== null ? t.accuracy : 0;
          const metaStr = t.accuracy !== null ? `${t.accuracy}% (${t.correct} / ${t.answered})` : 'No answers yet';
          row.innerHTML = `
            <div class="pp-bar-top">
              <span class="pp-bar-name"></span>
              <span class="pp-bar-meta"></span>
            </div>
            <div class="pp-bar-track"><div class="pp-bar-fill is-topic" style="width:${widthPct}%"></div></div>
          `;
          row.querySelector('.pp-bar-name').textContent = t.label;
          row.querySelector('.pp-bar-meta').textContent = metaStr;
          this.ppTopicBars.appendChild(row);
        });
      }

      this._renderPassportAtlas();
    }

    _renderPassportAtlas() {
      const pp = window.ExplorerPassport;
      if (!pp || !this.ppAtlasGrid) return;
      const summary = pp.getSummary(getTodayKey());
      const contFilter = this.ppFilterContinent ? this.ppFilterContinent.value : 'ALL';
      const searchQ = (this.ppFilterSearch ? this.ppFilterSearch.value : '').trim().toLowerCase();
      const statusFilter = this.passportAtlasStatus || 'all';

      const filtered = summary.atlas.filter((item) => {
        if (contFilter !== 'ALL' && item.continent !== contFilter) return false;
        if (statusFilter === 'stamped' && !item.isStamped) return false;
        if (statusFilter === 'unstamped' && item.isStamped) return false;
        if (searchQ && !item.country.toLowerCase().includes(searchQ) && !item.continent.toLowerCase().includes(searchQ)) {
          return false;
        }
        return true;
      });

      if (this.ppAtlasMeta) {
        const stampedInView = filtered.filter((i) => i.isStamped).length;
        this.ppAtlasMeta.textContent = `Showing ${filtered.length} of ${summary.totalSovereign} countries (${stampedInView} stamped in view)`;
      }

      this.ppAtlasGrid.innerHTML = '';
      filtered.forEach((item) => {
        const chip = document.createElement('div');
        chip.className = `pp-country-chip${item.isStamped ? ' is-stamped' : ''}`;
        chip.title = `${item.country} (${item.continent})${item.isStamped ? ' — Stamped!' : ' — Uncharted'}`;
        const nameSpan = document.createElement('span');
        nameSpan.textContent = item.country;
        const sealSpan = document.createElement('span');
        sealSpan.className = 'pp-chip-seal';
        sealSpan.textContent = item.isStamped ? '✦' : '○';
        chip.appendChild(nameSpan);
        chip.appendChild(sealSpan);
        this.ppAtlasGrid.appendChild(chip);
      });
    }

    _selectRegion(region, animateGlobe) {
      this.selectedRegion = region;
      document.querySelectorAll('.region-btn').forEach((btn) => {
        const isMatch = btn.getAttribute('data-region') === region;
        btn.classList.toggle('selected', isMatch);
        btn.setAttribute('aria-checked', String(isMatch));
      });

      // Highlight matching continent on globe preview
      if (region === 'Whole Globe') {
        this.globe.setPreviewContinentIds(null);
      } else {
        this.globe.setPreviewContinentIds(window.GEO_DATA.CONTINENT_ISO_IDS[region] || null);
      }

      if (animateGlobe) {
        const view = window.GEO_DATA.REGION_VIEWS[region] || window.GEO_DATA.REGION_VIEWS['Whole Globe'];
        this.globe.focusView(view.lon, view.lat, 1.0, 820);
      }
    }

    _selectDifficulty(diffId) {
      const cfg = window.GEO_DATA.DIFFICULTIES[diffId] || window.GEO_DATA.DIFFICULTIES.medium;
      this.selectedDifficulty = cfg.id;

      document.querySelectorAll('.diff-btn').forEach((btn) => {
        const isMatch = btn.getAttribute('data-difficulty') === cfg.id;
        btn.classList.toggle('selected', isMatch);
        btn.setAttribute('aria-checked', String(isMatch));
      });

      if (this.difficultyDesc) {
        this.difficultyDesc.textContent = cfg.desc;
      }
    }

    _setAppState(newState) {
      this.state = newState;
      this.appEl.classList.remove(
        'state-menu',
        'state-spinning',
        'state-zooming',
        'state-question',
        'state-hostboard',
        'state-summary'
      );

      if (newState === 'menu') this.appEl.classList.add('state-menu');
      else if (newState === 'spinning') this.appEl.classList.add('state-spinning');
      else if (newState === 'zooming') this.appEl.classList.add('state-zooming');
      else if (newState === 'question' || newState === 'answered') this.appEl.classList.add('state-question');
      else if (newState === 'hostboard') this.appEl.classList.add('state-hostboard');
      else if (newState === 'summary') this.appEl.classList.add('state-summary');

      this.hudEl.classList.toggle('hidden', newState === 'menu');
      this._syncHudLayout(newState);
      this.menuPanel.classList.toggle('hidden', newState !== 'menu');
      this.questionPanel.classList.toggle('hidden', newState !== 'question' && newState !== 'answered');
      if (this.hostBoardPanel) {
        this.hostBoardPanel.classList.toggle('hidden', newState !== 'hostboard');
      }
      this.summaryPanel.classList.toggle('hidden', newState !== 'summary');
      this.navBanner.classList.toggle('hidden', newState !== 'spinning' && newState !== 'zooming');
      this.globeCaption.classList.toggle('hidden', newState !== 'question' && newState !== 'answered');

      // Re-measure canvas smoothly after layout class transition
      requestAnimationFrame(() => this.globe.resize());
      setTimeout(() => this.globe.resize(), 450);
    }

    _syncHudLayout(stateName) {
      const isDailyResult = stateName === 'summary' && this.activeMode === 'daily';
      this.hudEl.classList.toggle('hud-daily-result', isDailyResult);

      if (isDailyResult) {
        // Move Points pill to center and Date pill to top-right next to sound button
        if (this.hudPointsPill && this.hudCenterEl) {
          this.hudCenterEl.appendChild(this.hudPointsPill);
        }
        if (this.hudRegionLabel && this.hudRightEl && this.btnSoundEl) {
          this.hudRightEl.insertBefore(this.hudRegionLabel, this.btnSoundEl);
        }
      } else {
        // Restore default HUD element positions for gameplay & Unlimited mode
        if (this.hudRegionLabel && this.hudLeftEl && this.hudDifficultyLabel) {
          this.hudLeftEl.insertBefore(this.hudRegionLabel, this.hudDifficultyLabel);
        }
        if (this.hudPointsPill && this.hudRightEl && this.btnSoundEl) {
          this.hudRightEl.insertBefore(this.hudPointsPill, this.btnSoundEl);
        }
      }
    }

    _buildDailyVoyage(dateKey) {
      // Deterministic PRNG seeded by today's calendar date so every player gets the exact same 7 questions
      const rng = createSeededRng(`TERRA-INCOGNITA-DAILY-${dateKey}`);
      const all = window.GEO_DATA.DESTINATIONS;
      const continentsOrder = shuffle(ALL_CONTINENTS, rng);

      return continentsOrder.map((continent, stopIdx) => {
        const tier = DAILY_DIFFICULTY_CURVE[stopIdx] || 'medium';
        let candidates = all.filter(
          (d) => d.continent === continent && d.questions.some((q) => q.difficulty === tier)
        );
        if (candidates.length === 0) {
          candidates = all.filter((d) => d.continent === continent);
        }
        const dest = candidates[Math.floor(rng() * candidates.length)];
        const matchingQs = dest.questions.filter((q) => q.difficulty === tier);
        const qPool = matchingQs.length > 0 ? matchingQs : dest.questions;
        const q = qPool[Math.floor(rng() * qPool.length)];

        const indexed = q.choices.map((text, idx) => ({ text, isCorrect: idx === q.answerIndex }));
        const shuffled = shuffle(indexed, rng);
        const correctIndex = shuffled.findIndex((item) => item.isCorrect);

        return {
          destination: dest,
          prompt: q.prompt,
          note: q.note,
          choices: shuffled.map((item) => item.text),
          correctIndex,
          difficulty: q.difficulty || tier,
          type: q.type || 'landforms',
        };
      });
    }

    _buildVoyage(region, difficulty, selectedTopics, rng = Math.random) {
      const all = window.GEO_DATA.DESTINATIONS;
      const diffOrder = ['easy', 'medium', 'hard', 'expert'];
      const targetDiffIdx = Math.max(0, diffOrder.indexOf(difficulty));
      const filterTopics = selectedTopics && selectedTopics.size > 0 ? selectedTopics : null;

      const regionPool = region === 'Whole Globe'
        ? all.slice()
        : all.filter((d) => d.continent === region);

      const isDeterministic = rng !== Math.random;
      const qe = !isDeterministic ? window.QuestionEngine : null;

      const pickQuestionForDest = (dest, requireTopic, requireDiff) => {
        let qs = dest.questions.slice();
        if (requireTopic && filterTopics) {
          qs = qs.filter((q) => filterTopics.has(q.type));
        }
        // Strictly prioritize unseen questions in Solo mode so players never see repeats!
        if (qe) {
          const unseen = qs.filter((q) => !qe.history.hasSeen(dest.country, q.prompt));
          if (unseen.length > 0) {
            qs = unseen;
          } else {
            // Static bank for this country & filter exhausted -> synthesize a brand-new verified procedural question!
            const prefTopic = filterTopics
              ? Array.from(filterTopics)[Math.floor(Math.random() * filterTopics.size)]
              : null;
            const fresh = qe.procedural.generateFresh(dest, difficulty, prefTopic);
            if (fresh) return fresh;
          }
        }
        if (qs.length === 0) return null;
        if (requireDiff) {
          const exact = qs.filter((q) => q.difficulty === difficulty);
          return exact.length > 0 ? exact[Math.floor(rng() * exact.length)] : null;
        }
        // Prefer closest difficulty tier to player's chosen difficulty
        qs.sort((a, b) => {
          const da = Math.abs(diffOrder.indexOf(a.difficulty) - targetDiffIdx);
          const db = Math.abs(diffOrder.indexOf(b.difficulty) - targetDiffIdx);
          return da - db;
        });
        const bestDist = Math.abs(diffOrder.indexOf(qs[0].difficulty) - targetDiffIdx);
        const bestTier = qs.filter(
          (q) => Math.abs(diffOrder.indexOf(q.difficulty) - targetDiffIdx) === bestDist
        );
        return bestTier[Math.floor(rng() * bestTier.length)];
      };

      const selectedPairs = [];
      const usedCountries = new Set();
      const continentCounts = {};

      const addFromPass = (requireTopic, requireDiff, respectContinentCap) => {
        const candidates = shuffle(regionPool, rng);
        for (const dest of candidates) {
          if (selectedPairs.length >= TOTAL_QUESTIONS) break;
          if (usedCountries.has(dest.country)) continue;
          if (region === 'Whole Globe' && respectContinentCap) {
            const cap = dest.continent === 'Antarctica' ? 1 : 2;
            if ((continentCounts[dest.continent] || 0) >= cap) continue;
          }
          const q = pickQuestionForDest(dest, requireTopic, requireDiff);
          if (!q) continue;
          selectedPairs.push({ dest, q });
          usedCountries.add(dest.country);
          continentCounts[dest.continent] = (continentCounts[dest.continent] || 0) + 1;
        }
      };

      // Priority cascade:
      // 1. Exact match: topic + difficulty (with balanced continents on Whole Globe)
      addFromPass(true, true, true);
      // 2. Same topic + exact difficulty (relaxing continent cap if needed)
      if (selectedPairs.length < TOTAL_QUESTIONS) addFromPass(true, true, false);
      // 3. Same topic + closest difficulty (keeps chosen question types strictly honored!)
      if (selectedPairs.length < TOTAL_QUESTIONS) addFromPass(true, false, false);
      // 4. Final safety fallback (only if a region has <7 destinations for a topic, e.g. Antarctica + Capitals)
      if (selectedPairs.length < TOTAL_QUESTIONS) addFromPass(false, true, false);
      if (selectedPairs.length < TOTAL_QUESTIONS) addFromPass(false, false, false);

      return shuffle(selectedPairs, rng).map(({ dest, q }) => {
        const indexed = q.choices.map((text, idx) => ({ text, isCorrect: idx === q.answerIndex }));
        const shuffled = shuffle(indexed, rng);
        const correctIndex = shuffled.findIndex((item) => item.isCorrect);
        return {
          destination: dest,
          prompt: q.prompt,
          note: q.note,
          choices: shuffled.map((item) => item.text),
          correctIndex,
          difficulty: q.difficulty || difficulty,
          type: q.type || 'landforms',
        };
      });
    }

    _renderVoyageTrack() {
      this.voyageTrack.innerHTML = '';
      for (let i = 0; i < TOTAL_QUESTIONS; i++) {
        const node = document.createElement('span');
        node.className = 'voyage-node';
        const res = this.results[i];
        if (res) {
          node.classList.add(res.isCorrect ? 'correct' : 'wrong');
          node.textContent = res.isCorrect ? '✓' : '✗';
          node.title = `${res.destination.country}: ${res.isCorrect ? 'Correct' : 'Incorrect'}`;
        } else if (i === this.currentIndex && this.state !== 'menu' && this.state !== 'summary') {
          node.classList.add('current');
          node.textContent = ROMAN[i];
          node.title = `Stop ${i + 1} of ${TOTAL_QUESTIONS}`;
        } else {
          node.textContent = ROMAN[i];
          node.title = `Stop ${i + 1} of ${TOTAL_QUESTIONS}`;
        }
        this.voyageTrack.appendChild(node);
      }
      this.scoreNum.textContent = String(this.score);
      if (this.pointsNum) this.pointsNum.textContent = String(this.totalPoints);
    }

    _startQuestionTimer() {
      this._stopQuestionTimer();
      const readingMs = (this.activeMode === 'unlimited' || this.activeMode === 'group')
        ? UNLIMITED_READING_SEC * 1000
        : 0;
      const durationMs = QUESTION_DURATION_SEC * 1000;

      this.questionStartTime = performance.now();
      this.currentAvailablePoints = MAX_POINTS_PER_QUESTION;
      this.currentElapsedSec = 0;
      this.inReadingPhase = readingMs > 0;
      this.lastUrgentTickSec = -1;

      if (this.timerBarWrap) {
        this.timerBarWrap.classList.remove('is-warning', 'is-urgent', 'is-stopped', 'is-reading');
      }

      if (readingMs > 0) {
        this._updateReadingDisplay(UNLIMITED_READING_SEC);
      } else {
        this._updateTimerDisplay(durationMs, MAX_POINTS_PER_QUESTION);
      }

      this.timerInterval = setInterval(() => {
        if (this.state !== 'question') {
          this._stopQuestionTimer();
          return;
        }
        const totalElapsedMs = performance.now() - this.questionStartTime;

        // 5-second reading window for Unlimited mode before the 30s timer starts
        if (totalElapsedMs < readingMs) {
          this.inReadingPhase = true;
          this.currentElapsedSec = 0;
          this.currentAvailablePoints = MAX_POINTS_PER_QUESTION;
          const readLeftSec = Math.ceil((readingMs - totalElapsedMs) / 1000);
          this._updateReadingDisplay(readLeftSec);
          return;
        }

        this.inReadingPhase = false;
        const elapsedMs = totalElapsedMs - readingMs;
        const remainingMs = Math.max(0, durationMs - elapsedMs);
        const elapsedSec = Math.min(QUESTION_DURATION_SEC, Math.floor(elapsedMs / 1000));
        const remainingSec = Math.ceil(remainingMs / 1000);
        const availablePts = remainingMs <= 0
          ? 0
          : Math.max(0, MAX_POINTS_PER_QUESTION - elapsedSec * POINTS_LOST_PER_SEC);

        this.currentElapsedSec = elapsedSec;
        this.currentAvailablePoints = availablePts;
        this._updateTimerDisplay(remainingMs, availablePts);

        if (remainingSec <= 5 && remainingSec >= 1 && remainingSec !== this.lastUrgentTickSec) {
          this.lastUrgentTickSec = remainingSec;
          if (window.SoundEngine) window.SoundEngine.playUrgentTick();
        }

        if (remainingMs <= 0) {
          this._handleTimeout();
        }
      }, 100);
    }

    _stopQuestionTimer() {
      if (this.timerInterval !== null) {
        clearInterval(this.timerInterval);
        this.timerInterval = null;
      }
      if (this.timerBarWrap) {
        this.timerBarWrap.classList.add('is-stopped');
      }
    }

    _updateReadingDisplay(readLeftSec) {
      if (this.timerIconEl) this.timerIconEl.textContent = '📖';
      if (this.timerSecondsEl) this.timerSecondsEl.textContent = `Read ${readLeftSec}s`;
      if (this.timerFillEl) this.timerFillEl.style.width = '100%';
      if (this.timerPointsLiveEl) this.timerPointsLiveEl.textContent = `${MAX_POINTS_PER_QUESTION} pts`;
      if (this.timerBarWrap) {
        this.timerBarWrap.classList.add('is-reading');
        this.timerBarWrap.classList.remove('is-warning', 'is-urgent');
      }
    }

    _updateTimerDisplay(remainingMs, availablePts) {
      const durationMs = QUESTION_DURATION_SEC * 1000;
      const remainingSec = Math.ceil(remainingMs / 1000);
      const pct = Math.max(0, Math.min(100, (remainingMs / durationMs) * 100));

      if (this.timerIconEl) this.timerIconEl.textContent = '⏳';
      if (this.timerSecondsEl) this.timerSecondsEl.textContent = `${remainingSec}s`;
      if (this.timerFillEl) this.timerFillEl.style.width = `${pct.toFixed(1)}%`;
      if (this.timerPointsLiveEl) this.timerPointsLiveEl.textContent = `${availablePts} pts`;

      if (this.timerBarWrap) {
        this.timerBarWrap.classList.remove('is-reading');
        this.timerBarWrap.classList.toggle('is-warning', remainingSec <= 12 && remainingSec > 5);
        this.timerBarWrap.classList.toggle('is-urgent', remainingSec <= 5);
      }
    }

    async startDailyChallenge() {
      const todayKey = getTodayKey();
      // Strictly enforce once-per-day attempt
      if (this._loadDailyRecord(todayKey)) {
        this._refreshDailyUI();
        return;
      }

      const token = ++this.sessionToken;
      this._stopQuestionTimer();

      this.activeMode = 'daily';
      this.activeDailyDateKey = todayKey;
      this.voyage = this._buildDailyVoyage(todayKey);
      this.results = [];
      this.currentIndex = 0;
      this.score = 0;
      this.totalPoints = 0;

      // Kick off shared server-cached Daily AI questions in parallel while Stop I spins!
      this.dailyAiBatchPromise = null;
      if (window.QuestionEngine && window.QuestionEngine.ai) {
        this.dailyAiBatchPromise = window.QuestionEngine.ai
          .fetchDailyBatch(todayKey, this.voyage)
          .then((aiQs) => {
            if (!aiQs || token !== this.sessionToken) return null;
            this._applySharedAiBatch(this.voyage, aiQs, `DAILY-AI-SHUFFLE-${todayKey}`);
            return aiQs;
          });
      }

      // Immediately lock today's single Daily Challenge attempt on start
      this._saveDailyRecord({
        dateKey: todayKey,
        completed: false,
        abandoned: false,
        score: 0,
        totalPoints: 0,
        results: [],
      });

      this.hudRegionLabel.textContent = `Daily • ${formatDailyDate(todayKey)}`;
      if (this.hudDifficultyLabel) {
        this.hudDifficultyLabel.textContent = 'Daily';
        this.hudDifficultyLabel.className = 'hud-diff-pill diff-daily';
      }

      this.globe.setPreviewContinentIds(null);
      this.globe.resetVoyage();
      this._renderVoyageTrack();

      await this._runStop(token);
    }

    async startUnlimitedExpedition() {
      const token = ++this.sessionToken;
      this._stopQuestionTimer();
      this.activeMode = 'unlimited';

      const diffCfg = window.GEO_DATA.DIFFICULTIES[this.selectedDifficulty] || window.GEO_DATA.DIFFICULTIES.medium;
      this.voyage = this._buildVoyage(this.selectedRegion, diffCfg.id, this.selectedTopics);
      this.results = [];
      this.currentIndex = 0;
      this.score = 0;
      this.totalPoints = 0;

      this.hudRegionLabel.textContent = this.selectedRegion;
      if (this.hudDifficultyLabel) {
        this.hudDifficultyLabel.textContent = diffCfg.label;
        this.hudDifficultyLabel.className = `hud-diff-pill diff-${diffCfg.id}`;
      }
      this.globe.setPreviewContinentIds(null);
      this.globe.resetVoyage();
      this._renderVoyageTrack();

      await this._runStop(token);
    }

    viewSavedDailyLedger() {
      const todayKey = getTodayKey();
      const record = this._loadDailyRecord(todayKey);
      if (!record) return;

      this.sessionToken += 1;
      this._stopQuestionTimer();
      this.activeMode = 'daily';
      this.activeDailyDateKey = todayKey;
      this.score = record.score;
      this.totalPoints = record.totalPoints;
      this.results = record.results || [];
      this.currentIndex = Math.max(0, this.results.length - 1);

      this.hudRegionLabel.textContent = `Daily • ${formatDailyDate(todayKey)}`;
      if (this.hudDifficultyLabel) {
        this.hudDifficultyLabel.textContent = 'Daily';
        this.hudDifficultyLabel.className = 'hud-diff-pill diff-daily';
      }

      this.globe.setPreviewContinentIds(null);
      this.globe.resetVoyage();
      this.results.forEach((r) => {
        if (r.destination) this.globe.addVisitedStop(r.destination, r.isCorrect);
      });
      this._renderVoyageTrack();

      const view = window.GEO_DATA.REGION_VIEWS['Whole Globe'];
      this.globe.focusView(view.lon, view.lat, 1.0, 650);
      this.globe.startSummaryOrbit();

      this._populateSummaryCard();
      this._setAppState('summary');
      this._loadAndAnimateOceanCrossing(todayKey, this.totalPoints, false);
    }

    async _loadAndAnimateOceanCrossing(dateKey, totalPoints, submitToServer) {
      if (!this.dailyOceanCrossing) return;
      this.dailyOceanCrossing.classList.remove('hidden');

      // Reset sailboat cleanly to Home Port (0%) while fetching fleet stats
      this._stopOceanAnimation();
      this._setShipPosition(0);
      if (this.oceanCaption) {
        this.oceanCaption.textContent = 'Charting your ship’s course across today’s fleet…';
      }

      const existing = this._loadDailyRecord(dateKey);
      let stats = null;

      try {
        if (submitToServer && (!existing || !existing.submittedToServer) && !this._submittingDaily) {
          this._submittingDaily = true;
          const resp = await fetch('/api/daily/score', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              dateKey,
              totalPoints,
              correctCount: this.score,
            }),
          });
          if (resp.ok) {
            stats = await resp.json();
            if (existing) {
              existing.submittedToServer = true;
              existing.dailyStats = stats;
              this._saveDailyRecord(existing);
            }
          }
          this._submittingDaily = false;
        } else {
          const resp = await fetch(
            `/api/daily/stats?date=${encodeURIComponent(dateKey)}&points=${encodeURIComponent(totalPoints)}`
          );
          if (resp.ok) {
            stats = await resp.json();
            if (existing) {
              existing.dailyStats = stats;
              this._saveDailyRecord(existing);
            }
          }
        }
      } catch (e) {
        // Offline / file:// fallback
      }

      if (!stats) {
        stats = computeLocalDailyStats(dateKey, totalPoints);
      }

      this.latestDailyStats = stats;
      if (window.ExplorerPassport && stats && typeof stats.percentile === 'number') {
        window.ExplorerPassport.recordDailyOceanPct(dateKey, stats.percentile);
        this._refreshPassportBadges();
      }
      if (this.state !== 'summary' || this.activeMode !== 'daily') return;
      this._animateOceanCrossing(stats);
    }

    _stopOceanAnimation() {
      if (this.oceanAnimFrame !== null) {
        cancelAnimationFrame(this.oceanAnimFrame);
        this.oceanAnimFrame = null;
      }
    }

    _setShipPosition(pct) {
      const clamped = Math.max(0, Math.min(100, pct));
      const rounded = Math.round(clamped);
      if (this.oceanShip) this.oceanShip.style.left = `${clamped.toFixed(2)}%`;
      if (this.oceanWakeFill) this.oceanWakeFill.style.width = `${clamped.toFixed(2)}%`;
      if (this.oceanShipTag) this.oceanShipTag.textContent = `${rounded}%`;
      if (this.oceanPctBadge) this.oceanPctBadge.textContent = `${rounded}% Across`;
    }

    _animateOceanCrossing(stats) {
      this._stopOceanAnimation();
      const targetPct = Math.max(0, Math.min(100, Number(stats.percentile) || 0));
      const avg = stats.avgPoints;
      const fleet = stats.totalExplorers;

      if (this.oceanCaption) {
        if (targetPct === 0) {
          this.oceanCaption.innerHTML =
            `Your ship stayed anchored at Home Port (<strong>0%</strong>) — better winds await tomorrow! (daily avg: ${avg} pts across ${fleet} explorers)`;
        } else {
          this.oceanCaption.innerHTML =
            `Your sailboat crossed <strong>${targetPct}%</strong> of the ocean — outscoring <strong>${targetPct}%</strong> of today’s ${fleet} explorers! (daily avg: ${avg} pts)`;
        }
      }

      if (targetPct === 0) {
        this._setShipPosition(0);
        return;
      }

      // Smoothly glide the sailboat from 0% across the ocean to targetPct%
      const duration = Math.max(950, 1200 + targetPct * 11);
      const startTime = performance.now() + 200;

      const step = (now) => {
        if (this.state !== 'summary' || this.activeMode !== 'daily') {
          this.oceanAnimFrame = null;
          return;
        }
        if (now < startTime) {
          this.oceanAnimFrame = requestAnimationFrame(step);
          return;
        }
        const t = Math.min(1, (now - startTime) / duration);
        const eased = 1 - Math.pow(1 - t, 3);
        this._setShipPosition(targetPct * eased);

        if (t < 1) {
          this.oceanAnimFrame = requestAnimationFrame(step);
        } else {
          this._setShipPosition(targetPct);
          this.oceanAnimFrame = null;
        }
      };

      this.oceanAnimFrame = requestAnimationFrame(step);
    }

    async _runStop(token) {
      if (token !== this.sessionToken) return;
      const stop = this.voyage[this.currentIndex];
      const dest = stop.destination;

      this._setAppState('spinning');
      this._renderVoyageTrack();

      this.navStepTag.textContent = `STOP ${ROMAN[this.currentIndex]} OF VII`;
      this.navHeadline.textContent = 'Spinning the Astrolabe Globe…';
      this.navCoords.textContent =
        this.activeMode === 'daily'
          ? `Daily Voyage (${formatDailyDate(this.activeDailyDateKey)}) • Charting shared stop`
          : this.selectedRegion === 'Whole Globe'
            ? 'Charting a random destination across the seven seas'
            : `Charting a random destination in ${this.selectedRegion}`;

      // Show active tier pill in HUD for Daily Challenge's progressive difficulty
      if (this.activeMode === 'daily' && this.hudDifficultyLabel) {
        const tierCfg = window.GEO_DATA.DIFFICULTIES[stop.difficulty] || window.GEO_DATA.DIFFICULTIES.medium;
        this.hudDifficultyLabel.textContent = `Daily • ${tierCfg.label}`;
        this.hudDifficultyLabel.className = `hud-diff-pill diff-${tierCfg.id}`;
      }

      // Let layout center transition settle briefly before spinning
      await sleep(220);
      if (token !== this.sessionToken) return;
      this.globe.resize();

      // If Live AI Cartographer is enabled in Solo Unlimited or Group (Different Each),
      // generate a fresh AI question in parallel while the globe spins & zooms (~3.7s)!
      let aiPromise = null;
      const isGroupDiff =
        this.activeMode === 'group' &&
        this.groupSession &&
        this.groupSession.lastRoom &&
        !this.groupSession.lastRoom.settings.sameQuestions;
      if (
        (this.activeMode === 'unlimited' || isGroupDiff) &&
        window.QuestionEngine &&
        window.QuestionEngine.ai.isReady()
      ) {
        const prefTopic = this.selectedTopics.size > 0
          ? Array.from(this.selectedTopics)[Math.floor(Math.random() * this.selectedTopics.size)]
          : stop.type;
        const recentPrompts = this.results.map((r) => r.prompt).concat([stop.prompt]);
        aiPromise = window.QuestionEngine.ai.fetchQuestion(dest, stop.difficulty, prefTopic, recentPrompts);
      }

      await this.globe.spinAndZoomTo(dest, {
        onSlowing: () => {
          if (token !== this.sessionToken) return;
          this.navHeadline.textContent = `Approaching ${dest.country}…`;
          this.navCoords.textContent = `${formatCoords(dest.lat, dest.lon)} • ${dest.continent}`;
        },
        onZoomStart: () => {
          if (token !== this.sessionToken) return;
          const stopDiff = stop.difficulty || this.selectedDifficulty;
          const diffCfg = window.GEO_DATA.DIFFICULTIES[stopDiff];
          this._setAppState('zooming');
          this.navHeadline.textContent = `Zooming into ${dest.country}`;
          this.navCoords.textContent = diffCfg && diffCfg.hideRegionHint
            ? `${formatCoords(dest.lat, dest.lon)} • ${diffCfg.label} Mode`
            : `${formatCoords(dest.lat, dest.lon)} • ${dest.regionNote}`;
        },
      });

      if (token !== this.sessionToken) return;

      // For Daily Challenge Stop I, wait briefly if the shared server-cached AI batch is almost ready
      if (this.activeMode === 'daily' && this.currentIndex === 0 && this.dailyAiBatchPromise) {
        await Promise.race([this.dailyAiBatchPromise, sleep(2200)]);
        if (token !== this.sessionToken) return;
      }

      if (aiPromise) {
        const aiQ = await Promise.race([aiPromise, sleep(450).then(() => null)]);
        if (aiQ && token === this.sessionToken && !window.QuestionEngine.history.hasSeen(dest.country, aiQ.prompt)) {
          const indexed = aiQ.choices.map((text, idx) => ({ text, isCorrect: idx === aiQ.answerIndex }));
          const shuffled = shuffle(indexed);
          stop.prompt = aiQ.prompt;
          stop.note = aiQ.note;
          stop.choices = shuffled.map((item) => item.text);
          stop.correctIndex = shuffled.findIndex((item) => item.isCorrect);
          stop.type = aiQ.type || stop.type;
          stop.isAI = true;
        }
      }

      await sleep(220);
      if (token !== this.sessionToken) return;

      this._presentQuestion(this.voyage[this.currentIndex]);
    }

    _applySharedAiBatch(voyage, aiQs, shuffleSeed) {
      if (!Array.isArray(voyage) || !Array.isArray(aiQs)) return;
      const rng = createSeededRng(shuffleSeed);
      for (let i = 0; i < voyage.length && i < aiQs.length; i++) {
        const q = aiQs[i];
        if (!q || !q.prompt || !Array.isArray(q.choices) || q.choices.length !== 4) continue;
        const indexed = q.choices.map((text, idx) => ({ text, isCorrect: idx === (q.answerIndex || 0) }));
        const shuffled = shuffle(indexed, rng);
        voyage[i].prompt = q.prompt;
        voyage[i].note = q.note || voyage[i].note;
        voyage[i].choices = shuffled.map((item) => item.text);
        voyage[i].correctIndex = shuffled.findIndex((item) => item.isCorrect);
        voyage[i].type = q.type || voyage[i].type;
        voyage[i].isAI = true;
      }
    }

    _presentQuestion(stop) {
      const dest = stop.destination;
      const coordsStr = formatCoords(dest.lat, dest.lon);

      // Update zoomed globe caption plate
      this.captionCountry.textContent = dest.country;
      this.captionContinent.textContent = dest.continent;
      this.captionCoords.textContent = coordsStr;

      // Populate question cartouche
      const stopDiff = stop.difficulty || this.selectedDifficulty;
      const diffCfg = window.GEO_DATA.DIFFICULTIES[stopDiff];
      const topicMeta = (window.GEO_DATA.QUESTION_TYPES || {})[stop.type];
      this.qStopBadge.textContent = `DESTINATION ${ROMAN[this.currentIndex]} OF VII`;
      if (this.qAiTag) {
        this.qAiTag.classList.toggle('hidden', !stop.isAI);
      }
      if (this.qTopicTag) {
        this.qTopicTag.textContent = topicMeta ? topicMeta.shortLabel : 'Geography';
      }
      if (window.QuestionEngine) {
        window.QuestionEngine.history.markSeen(dest.country, stop.prompt);
      }
      this.qContinentTag.textContent = dest.continent;
      this.qCountryName.textContent = dest.country;
      this.qCountryCoords.textContent = diffCfg && diffCfg.hideRegionHint
        ? `${coordsStr} • Expert Expedition`
        : `${coordsStr} • ${dest.regionNote}`;
      this.qPrompt.textContent = stop.prompt;

      this.feedbackBox.classList.add('hidden');
      this.feedbackBox.classList.remove('correct', 'wrong');
      if (this.groupWaitStrip) this.groupWaitStrip.classList.add('hidden');
      if (this.btnNext) this.btnNext.classList.toggle('hidden', this.activeMode === 'group');

      this.qChoices.innerHTML = '';
      stop.choices.forEach((choiceText, idx) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'choice-btn';
        btn.innerHTML = `
          <span class="choice-letter">${LETTERS[idx]}</span>
          <span class="choice-text"></span>
          <span class="choice-status" aria-hidden="true"></span>
        `;
        btn.querySelector('.choice-text').textContent = choiceText;
        btn.addEventListener('click', () => this._handleAnswer(idx));
        this.qChoices.appendChild(btn);
      });

      this._setAppState('question');
      this._startQuestionTimer();
    }

    _handleAnswer(chosenIdx) {
      if (this.state !== 'question') return;
      this._stopQuestionTimer();
      this.state = 'answered';

      const stop = this.voyage[this.currentIndex];
      const isCorrect = chosenIdx === stop.correctIndex;
      const earnedPoints = isCorrect ? this.currentAvailablePoints : 0;

      if (isCorrect) {
        this.score += 1;
        this.totalPoints += earnedPoints;
        window.SoundEngine.playCorrect();
      } else {
        window.SoundEngine.playWrong();
      }

      this.results.push({
        destination: stop.destination,
        prompt: stop.prompt,
        correctAnswer: stop.choices[stop.correctIndex],
        chosenAnswer: stop.choices[chosenIdx],
        isCorrect,
        points: earnedPoints,
        timedOut: false,
      });

      this._persistDailyProgress();

      // Record pin on the globe voyage trail
      this.globe.addVisitedStop(stop.destination, isCorrect);
      this._renderVoyageTrack();

      // Style all 4 choice buttons clearly
      const buttons = Array.from(this.qChoices.querySelectorAll('.choice-btn'));
      buttons.forEach((btn, idx) => {
        btn.disabled = true;
        const statusEl = btn.querySelector('.choice-status');
        if (idx === stop.correctIndex) {
          btn.classList.add('is-correct');
          statusEl.textContent = '✓';
        } else if (idx === chosenIdx && !isCorrect) {
          btn.classList.add('is-wrong');
          statusEl.textContent = '✗';
        } else {
          btn.classList.add('is-dimmed');
        }
      });

      // Record in Explorer's Passport (195-country stamp + accuracy)
      let isNewPassportStamp = false;
      if (window.ExplorerPassport) {
        const stampRes = window.ExplorerPassport.recordAnswer({
          country: stop.destination.country,
          continent: stop.destination.continent,
          topic: stop.type || stop.topic,
          isCorrect,
        });
        isNewPassportStamp = Boolean(stampRes && stampRes.isNewStamp);
        this._refreshPassportBadges();
      }

      // Reveal Cartographer's Feedback Box
      this.feedbackBox.classList.remove('hidden', 'correct', 'wrong');
      this.feedbackBox.classList.add(isCorrect ? 'correct' : 'wrong');
      this.feedbackStamp.textContent = isCorrect ? 'CHARTED TRUE' : 'OFF COURSE';
      if (this.feedbackPoints) {
        this.feedbackPoints.textContent = `+${earnedPoints} pts`;
      }
      if (this.feedbackNewStamp) {
        this.feedbackNewStamp.classList.toggle('hidden', !isNewPassportStamp);
      }
      this.feedbackSummary.textContent = isCorrect
        ? (this.inReadingPhase
            ? 'Answered during reading time! Full 100 points!'
            : this.currentElapsedSec === 0
              ? 'Lightning bearing! Full 100 points!'
              : `Correct in ${this.currentElapsedSec}s!`)
        : `Correct answer: ${stop.choices[stop.correctIndex]}`;
      this.feedbackNote.textContent = stop.note;

      const isFinal = this.currentIndex === TOTAL_QUESTIONS - 1;
      this.btnNextLabel.textContent = isFinal ? 'View Final Score & Captain’s Log' : 'Zoom Out & Spin Again';

      if (this.activeMode === 'group' && this.groupSession) {
        if (this.btnNext) this.btnNext.classList.add('hidden');
        if (this.groupWaitStrip) this.groupWaitStrip.classList.remove('hidden');
        this._submitGroupAnswer(this.currentIndex, stop.destination.country, isCorrect, earnedPoints, false);
      }
    }

    _handleTimeout() {
      if (this.state !== 'question') return;
      this._stopQuestionTimer();
      this.state = 'answered';

      const stop = this.voyage[this.currentIndex];
      window.SoundEngine.playWrong();

      this.results.push({
        destination: stop.destination,
        prompt: stop.prompt,
        correctAnswer: stop.choices[stop.correctIndex],
        chosenAnswer: null,
        isCorrect: false,
        points: 0,
        timedOut: true,
      });

      this._persistDailyProgress();

      this.globe.addVisitedStop(stop.destination, false);
      this._renderVoyageTrack();

      const buttons = Array.from(this.qChoices.querySelectorAll('.choice-btn'));
      buttons.forEach((btn, idx) => {
        btn.disabled = true;
        const statusEl = btn.querySelector('.choice-status');
        if (idx === stop.correctIndex) {
          btn.classList.add('is-correct');
          statusEl.textContent = '✓';
        } else {
          btn.classList.add('is-dimmed');
        }
      });

      if (window.ExplorerPassport) {
        window.ExplorerPassport.recordAnswer({
          country: stop.destination.country,
          continent: stop.destination.continent,
          topic: stop.type || stop.topic,
          isCorrect: false,
        });
        this._refreshPassportBadges();
      }

      this.feedbackBox.classList.remove('hidden', 'correct', 'wrong');
      this.feedbackBox.classList.add('wrong');
      this.feedbackStamp.textContent = 'TIME EXPIRED';
      if (this.feedbackPoints) {
        this.feedbackPoints.textContent = '+0 pts';
      }
      if (this.feedbackNewStamp) {
        this.feedbackNewStamp.classList.add('hidden');
      }
      this.feedbackSummary.textContent = `Out of time! Correct answer: ${stop.choices[stop.correctIndex]}`;
      this.feedbackNote.textContent = stop.note;

      const isFinal = this.currentIndex === TOTAL_QUESTIONS - 1;
      this.btnNextLabel.textContent = isFinal ? 'View Final Score & Captain’s Log' : 'Zoom Out & Spin Again';

      if (this.activeMode === 'group' && this.groupSession) {
        if (this.btnNext) this.btnNext.classList.add('hidden');
        if (this.groupWaitStrip) this.groupWaitStrip.classList.remove('hidden');
        this._submitGroupAnswer(this.currentIndex, stop.destination.country, false, 0, true);
      }
    }

    async advanceVoyage() {
      if (this.state !== 'answered') return;
      const token = this.sessionToken;

      if (this.currentIndex < TOTAL_QUESTIONS - 1) {
        this.currentIndex += 1;
        // Zoom back out first, then spin again for the next random country
        this._setAppState('spinning');
        this.navStepTag.textContent = `STOP ${ROMAN[this.currentIndex]} OF VII`;
        this.navHeadline.textContent = 'Weighing Anchor & Zooming Out…';
        this.navCoords.textContent = 'Preparing compass for the next random country';

        await sleep(160);
        if (token !== this.sessionToken) return;
        this.globe.resize();
        await this.globe.zoomOut(740);
        if (token !== this.sessionToken) return;

        await this._runStop(token);
      } else {
        await this._showSummary(token);
      }
    }

    _persistDailyProgress(completed = false) {
      if (this.activeMode !== 'daily') return;
      const isDone = completed || this.results.length >= TOTAL_QUESTIONS;
      this._saveDailyRecord({
        dateKey: this.activeDailyDateKey,
        completed: isDone,
        abandoned: false,
        score: this.score,
        totalPoints: this.totalPoints,
        results: this.results.map((r) => ({
          destination: {
            country: r.destination.country,
            continent: r.destination.continent,
            lon: r.destination.lon,
            lat: r.destination.lat,
          },
          correctAnswer: r.correctAnswer,
          chosenAnswer: r.chosenAnswer,
          isCorrect: r.isCorrect,
          points: r.points,
          timedOut: r.timedOut,
        })),
      });
    }

    _populateSummaryCard() {
      const rank = RANKS.find((r) => this.score >= r.min) || RANKS[RANKS.length - 1];
      const isDaily = this.activeMode === 'daily';
      const isGroup = this.activeMode === 'group';
      const isSpectator = Boolean(isGroup && this.groupSession && this.groupSession.isSpectator);

      if (isDaily) {
        this.summaryRegionEyebrow.textContent = `Daily Challenge • ${formatDailyDate(this.activeDailyDateKey)}`;
      } else if (isGroup && this.groupSession && this.groupSession.lastRoom) {
        const s = this.groupSession.lastRoom.settings;
        const diffCfg = window.GEO_DATA.DIFFICULTIES[s.difficulty] || window.GEO_DATA.DIFFICULTIES.medium;
        this.summaryRegionEyebrow.textContent = `Group Expedition • ${s.region} • ${diffCfg.label}`;
      } else {
        const diffCfg = window.GEO_DATA.DIFFICULTIES[this.selectedDifficulty] || window.GEO_DATA.DIFFICULTIES.medium;
        const typesMeta = window.GEO_DATA.QUESTION_TYPES || {};
        const topicSuffix = this.selectedTopics.size > 0
          ? ` • ${Array.from(this.selectedTopics).map((id) => (typesMeta[id] ? typesMeta[id].shortLabel : id)).join(', ')}`
          : '';
        this.summaryRegionEyebrow.textContent = `Expedition Ledger • ${this.selectedRegion}${topicSuffix} • ${diffCfg.label}`;
      }

      this.summaryRank.textContent = isSpectator ? 'Fleet Expedition Complete' : rank.title;
      this.summaryScoreBig.textContent = String(this.score);
      if (this.summaryPointsTotal) {
        this.summaryPointsTotal.textContent = String(this.totalPoints);
      }
      this.summaryFlavor.textContent = isSpectator
        ? 'All seven stops have been charted! Behold the final crew standings.'
        : rank.flavor;

      if (this.summaryScoreEmblem) {
        this.summaryScoreEmblem.classList.toggle('hidden', isSpectator);
      }
      if (this.summaryLogSection) {
        this.summaryLogSection.classList.toggle('hidden', isSpectator);
      }

      if (this.groupFinalBoard) {
        this.groupFinalBoard.classList.toggle('hidden', !isGroup);
        if (isGroup && this.groupSession && this.groupSession.lastRoom) {
          this._renderGroupLeaderboardList(this.groupFinalList, this.groupSession.lastRoom, true);
          if (this.groupFinalCode) {
            this.groupFinalCode.textContent = `CODE: ${this.groupSession.code}`;
          }
        }
      }

      this.dailySummaryMeta.classList.toggle('hidden', !isDaily);
      this.summaryActionsDaily.classList.toggle('hidden', !isDaily);
      this.summaryActionsUnlimited.classList.toggle('hidden', isDaily);
      if (this.dailyOceanCrossing) {
        this.dailyOceanCrossing.classList.toggle('hidden', !isDaily);
      }
      this._tickDailyCountdown();

      if (isSpectator) return;

      // Populate Captain's Log
      this.voyageLog.innerHTML = '';
      if (this.results.length === 0) {
        const emptyLi = document.createElement('li');
        emptyLi.className = 'log-item wrong';
        emptyLi.innerHTML = `
          <span class="log-mark" aria-hidden="true">✗</span>
          <div class="log-content">
            <div class="log-country">Voyage Ended Early</div>
            <div class="log-answer">No destinations were charted during today’s attempt.</div>
          </div>
          <span class="log-pts">+0 pts</span>
        `;
        this.voyageLog.appendChild(emptyLi);
        return;
      }

      this.results.forEach((res, idx) => {
        const li = document.createElement('li');
        li.className = `log-item ${res.isCorrect ? 'correct' : 'wrong'}`;
        li.innerHTML = `
          <span class="log-mark" aria-hidden="true">${res.isCorrect ? '✓' : '✗'}</span>
          <div class="log-content">
            <div class="log-country">${ROMAN[idx]}. ${res.destination.country}</div>
            <div class="log-answer"></div>
          </div>
          <span class="log-pts">+${res.points} pts</span>
        `;
        li.querySelector('.log-answer').textContent = res.isCorrect
          ? res.correctAnswer
          : res.timedOut
            ? `Time expired — Answer: ${res.correctAnswer}`
            : `Answer: ${res.correctAnswer} (you chose ${res.chosenAnswer})`;
        this.voyageLog.appendChild(li);
      });
    }

    async _showSummary(token) {
      this._persistDailyProgress(true);
      const isSpectator = Boolean(this.activeMode === 'group' && this.groupSession && this.groupSession.isSpectator);
      if (window.ExplorerPassport && !isSpectator) {
        window.ExplorerPassport.recordVoyageComplete({
          mode: this.activeMode,
          dateKey: this.activeDailyDateKey,
          score: this.score,
          totalPoints: this.totalPoints,
        });
        this._refreshPassportBadges();
      }

      this._setAppState('spinning');
      this.navStepTag.textContent = 'EXPEDITION COMPLETE';
      this.navHeadline.textContent = 'Returning to the Grand Atlas…';
      this.navCoords.textContent = 'Compiling your Captain’s Voyage Log';

      await sleep(160);
      if (token !== this.sessionToken) return;
      this.globe.resize();
      await this.globe.zoomOut(850);
      if (token !== this.sessionToken) return;

      // Focus nicely on the chosen region to showcase all 7 pins & sailing trail
      const regionKey = this.activeMode === 'daily' ? 'Whole Globe' : this.selectedRegion;
      const view = window.GEO_DATA.REGION_VIEWS[regionKey] || window.GEO_DATA.REGION_VIEWS['Whole Globe'];
      this.globe.focusView(view.lon, view.lat, 1.0, 650);
      this.globe.startSummaryOrbit();

      this._populateSummaryCard();
      window.SoundEngine.playComplete();
      this._setAppState('summary');

      if (this.activeMode === 'daily') {
        this._loadAndAnimateOceanCrossing(this.activeDailyDateKey, this.totalPoints, true);
      }
    }

    returnToMenu(preferredMode) {
      this._stopQuestionTimer();
      this._stopOceanAnimation();
      if (this.groupSession) {
        this._leaveGroupSilently();
      }
      this.sessionToken += 1;
      this.globe.resetVoyage();
      this.globe.setInteractive(true);
      this._setAppState('menu');
      this._refreshDailyUI();
      this._selectMode(preferredMode || this.selectedMode, true);
    }

    // =========================================================================
    // GROUP MULTIPLAYER EXPEDITION ENGINE (Host / Join / Sync Rounds / Board)
    // =========================================================================

    async _createGroupRoom() {
      const hostName = (this.inputHostName && this.inputHostName.value.trim()) || 'Captain';
      const topicsArr = Array.from(this.selectedTopics);

      try {
        const resp = await fetch('/api/group/create', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            region: this.selectedRegion,
            difficulty: this.selectedDifficulty,
            topics: topicsArr,
            sameQuestions: this.hostSameQuestions,
            hostPlays: true,
            hostName,
          }),
        });
        const data = await resp.json();
        if (!resp.ok) throw new Error(data.error || 'Could not create group.');

        this.groupSession = {
          code: data.code,
          playerId: data.playerId,
          isHost: true,
          isSpectator: false,
          lastRoom: data.room,
          lastStartedRound: -1,
          finishedHandled: false,
        };
        if (this.lobbyErrorEl) this.lobbyErrorEl.classList.add('hidden');
        this._setUnlimitedStep('group-lobby');
        this._renderGroupLobby(data.room);
        this._startGroupPolling();
      } catch (err) {
        alert(err.message || 'Unable to connect to the group server.');
      }
    }

    async _joinGroupRoom() {
      const name = (this.inputJoinName && this.inputJoinName.value.trim()) || 'Explorer';
      const code = (this.inputJoinCode && this.inputJoinCode.value.trim().toUpperCase()) || '';

      if (code.length !== 6) {
        if (this.joinErrorEl) {
          this.joinErrorEl.textContent = 'Please enter a valid 6-character group code.';
          this.joinErrorEl.classList.remove('hidden');
        }
        return;
      }

      if (this.joinErrorEl) this.joinErrorEl.classList.add('hidden');

      try {
        const resp = await fetch('/api/group/join', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ code, playerName: name }),
        });
        const data = await resp.json();
        if (!resp.ok) {
          if (this.joinErrorEl) {
            this.joinErrorEl.textContent = data.error || 'Could not join that group code.';
            this.joinErrorEl.classList.remove('hidden');
          }
          return;
        }

        this.groupSession = {
          code: data.code,
          playerId: data.playerId,
          isHost: false,
          isSpectator: false,
          lastRoom: data.room,
          lastStartedRound: -1,
          finishedHandled: false,
        };
        this._setUnlimitedStep('group-lobby');
        this._renderGroupLobby(data.room);
        this._startGroupPolling();
      } catch (err) {
        if (this.joinErrorEl) {
          this.joinErrorEl.textContent = 'Unable to reach the group server.';
          this.joinErrorEl.classList.remove('hidden');
        }
      }
    }

    async _updateHostConfig(patch) {
      if (!this.groupSession || !this.groupSession.isHost) return;
      try {
        const resp = await fetch('/api/group/config', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            code: this.groupSession.code,
            playerId: this.groupSession.playerId,
            ...patch,
          }),
        });
        const data = await resp.json();
        if (resp.ok && data.room) {
          this.groupSession.lastRoom = data.room;
          this.groupSession.isSpectator = !data.room.settings.hostPlays;
          this._renderGroupLobby(data.room);
        }
      } catch (e) {
        // Ignore transient network hiccup; next poll will resync
      }
    }

    async _startGroupRoom() {
      if (!this.groupSession || !this.groupSession.isHost) return;
      if (this.lobbyErrorEl) this.lobbyErrorEl.classList.add('hidden');

      const room = this.groupSession.lastRoom;
      const useAi = Boolean(
        room &&
        room.settings &&
        room.settings.sameQuestions &&
        window.QuestionEngine &&
        window.QuestionEngine.ai.isReady()
      );

      let stopsPayload = undefined;
      if (useAi && room) {
        const s = room.settings;
        const seededVoyage = this._buildVoyage(
          s.region,
          s.difficulty,
          new Set(s.topics || []),
          createSeededRng(s.sharedSeed)
        );
        stopsPayload = seededVoyage.map((st) => ({
          country: st.destination.country,
          continent: st.destination.continent,
          difficulty: st.difficulty,
          topic: st.type || 'any',
        }));
      }

      const startBtnSpan = this.btnGroupStart ? this.btnGroupStart.querySelector('span:last-child') : null;
      const prevBtnText = startBtnSpan ? startBtnSpan.textContent : '';
      if (useAi && this.btnGroupStart) {
        this.btnGroupStart.disabled = true;
        if (startBtnSpan) startBtnSpan.textContent = 'Generating AI Voyage…';
      }

      try {
        const resp = await fetch('/api/group/start', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            code: this.groupSession.code,
            playerId: this.groupSession.playerId,
            useAi,
            stops: stopsPayload,
            apiKey: useAi && window.QuestionEngine.ai.apiKey ? window.QuestionEngine.ai.apiKey : undefined,
          }),
        });
        const data = await resp.json();
        if (startBtnSpan && prevBtnText) startBtnSpan.textContent = prevBtnText;
        if (!resp.ok) {
          if (this.btnGroupStart) this.btnGroupStart.disabled = false;
          if (this.lobbyErrorEl) {
            this.lobbyErrorEl.textContent = data.error || 'Could not start group expedition.';
            this.lobbyErrorEl.classList.remove('hidden');
          }
          return;
        }
        this._handleGroupRoomUpdate(data.room);
      } catch (e) {
        if (startBtnSpan && prevBtnText) startBtnSpan.textContent = prevBtnText;
        if (this.btnGroupStart) this.btnGroupStart.disabled = false;
        if (this.lobbyErrorEl) {
          this.lobbyErrorEl.textContent = 'Connection error while starting group.';
          this.lobbyErrorEl.classList.remove('hidden');
        }
      }
    }

    async _submitGroupAnswer(roundIndex, country, isCorrect, points, timedOut) {
      if (!this.groupSession) return;
      try {
        const resp = await fetch('/api/group/answer', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            code: this.groupSession.code,
            playerId: this.groupSession.playerId,
            roundIndex,
            country,
            isCorrect,
            points,
            timedOut,
          }),
        });
        const data = await resp.json();
        if (resp.ok && data.room) {
          this._handleGroupRoomUpdate(data.room);
        }
      } catch (e) {
        // Poll loop will recover
      }
    }

    async _hostForceNextRound() {
      if (!this.groupSession || !this.groupSession.isHost) return;
      try {
        const resp = await fetch('/api/group/next', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            code: this.groupSession.code,
            playerId: this.groupSession.playerId,
          }),
        });
        const data = await resp.json();
        if (resp.ok && data.room) {
          this._handleGroupRoomUpdate(data.room);
        }
      } catch (e) {
        // Ignore
      }
    }

    _leaveGroupSilently() {
      this._stopGroupPolling();
      if (this.groupSession) {
        const { code, playerId } = this.groupSession;
        this.groupSession = null;
        fetch('/api/group/leave', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ code, playerId }),
        }).catch(() => {});
      }
    }

    _leaveGroupAndReset() {
      this._leaveGroupSilently();
      this._setUnlimitedStep('group-choice');
    }

    _startGroupPolling() {
      this._stopGroupPolling();
      this.groupPollInterval = setInterval(async () => {
        if (!this.groupSession) {
          this._stopGroupPolling();
          return;
        }
        try {
          const resp = await fetch(
            `/api/group/state?code=${encodeURIComponent(this.groupSession.code)}&playerId=${encodeURIComponent(this.groupSession.playerId)}`
          );
          if (!resp.ok) return;
          const data = await resp.json();
          if (data.room) {
            this._handleGroupRoomUpdate(data.room);
          }
        } catch (e) {
          // Transient error; retry next tick
        }
      }, 750);
    }

    _stopGroupPolling() {
      if (this.groupPollInterval !== null) {
        clearInterval(this.groupPollInterval);
        this.groupPollInterval = null;
      }
    }

    _renderGroupLobby(room) {
      if (!this.groupSession) return;
      const isHost = this.groupSession.isHost;
      const s = room.settings;
      const diffCfg = window.GEO_DATA.DIFFICULTIES[s.difficulty] || window.GEO_DATA.DIFFICULTIES.medium;
      const typesMeta = window.GEO_DATA.QUESTION_TYPES || {};

      if (this.lobbyCodeDisplay) {
        this.lobbyCodeDisplay.textContent = room.code;
      }

      if (this.lobbySettingsPills) {
        const topicText = s.topics && s.topics.length > 0
          ? s.topics.map((t) => (typesMeta[t] ? typesMeta[t].shortLabel : t)).join(', ')
          : 'All Topics';
        const qModeText = s.sameQuestions ? 'Same Questions' : 'Different Questions';
        const labels = [s.region, topicText, diffCfg.label, qModeText];
        this.lobbySettingsPills.innerHTML = labels.map(() => `<span class="lobby-pill"></span>`).join('');
        Array.from(this.lobbySettingsPills.children).forEach((el, i) => {
          el.textContent = labels[i];
        });
      }

      if (this.lobbyHostControls) {
        this.lobbyHostControls.classList.toggle('hidden', !isHost);
        if (isHost) {
          document.querySelectorAll('[data-hostplays]').forEach((b) => {
            const match = b.getAttribute('data-hostplays') === String(s.hostPlays);
            b.classList.toggle('selected', match);
            b.setAttribute('aria-checked', String(match));
          });
          document.querySelectorAll('[data-sameq]').forEach((b) => {
            const match = b.getAttribute('data-sameq') === String(s.sameQuestions);
            b.classList.toggle('selected', match);
            b.setAttribute('aria-checked', String(match));
          });
        }
      }

      if (this.lobbyHostActions) this.lobbyHostActions.classList.toggle('hidden', !isHost);
      if (this.lobbyGuestWaiting) this.lobbyGuestWaiting.classList.toggle('hidden', isHost);

      const needed = Math.max(0, 2 - room.activePlayerCount);
      if (this.btnGroupStart) {
        this.btnGroupStart.disabled = needed > 0;
        this.btnGroupStart.style.opacity = needed > 0 ? '0.55' : '1';
        this.btnGroupStart.style.cursor = needed > 0 ? 'not-allowed' : 'pointer';
      }
      if (this.lobbyMinHint) {
        this.lobbyMinHint.classList.toggle('hidden', needed === 0);
        if (needed > 0) {
          this.lobbyMinHint.textContent = `Need ${needed} more ${needed === 1 ? 'player' : 'players'} to start (minimum 2 active players)`;
        }
      }

      if (this.lobbyCrewCount) {
        const n = room.activePlayerCount;
        this.lobbyCrewCount.textContent = `${n} Active ${n === 1 ? 'Explorer' : 'Explorers'}`;
      }

      if (this.lobbyCrewList) {
        this.lobbyCrewList.innerHTML = '';
        room.players.forEach((p) => {
          const li = document.createElement('li');
          li.className = 'crew-item';
          const nameSpan = document.createElement('span');
          nameSpan.textContent = `${p.isHost ? '👑 ' : '🧭 '}${p.name}${p.id === this.groupSession.playerId ? ' (You)' : ''}`;
          const roleSpan = document.createElement('span');
          roleSpan.className = 'crew-role-tag';
          roleSpan.textContent = p.isHost
            ? (p.isSpectator ? 'Host · Leaderboard Only' : 'Host · Playing')
            : 'Crew Ready';
          li.appendChild(nameSpan);
          li.appendChild(roleSpan);
          this.lobbyCrewList.appendChild(li);
        });
      }
    }

    async _handleGroupRoomUpdate(room) {
      if (!this.groupSession) return;
      this.groupSession.lastRoom = room;
      const me = room.players.find((p) => p.id === this.groupSession.playerId);
      if (me) this.groupSession.isSpectator = Boolean(me.isSpectator);

      if (room.status === 'lobby') {
        this._renderGroupLobby(room);
        return;
      }

      if (room.status === 'playing') {
        // First time transitioning from lobby -> active group expedition
        if (this.groupSession.lastStartedRound === -1) {
          this.activeMode = 'group';
          this.selectedRegion = room.settings.region;
          this.selectedDifficulty = room.settings.difficulty;
          this.selectedTopics = new Set(room.settings.topics || []);
          this.results = [];
          this.score = 0;
          this.totalPoints = 0;

          const seedStr = room.settings.sameQuestions
            ? room.settings.sharedSeed
            : `${room.settings.sharedSeed}-${this.groupSession.playerId}`;
          const seededRng = createSeededRng(seedStr);
          this.voyage = this._buildVoyage(
            room.settings.region,
            room.settings.difficulty,
            this.selectedTopics,
            seededRng
          );
          // Apply shared server-generated AI questions if the host launched with Live AI enabled
          if (room.settings.sameQuestions && Array.isArray(room.aiQuestions) && room.aiQuestions.length === this.voyage.length) {
            this._applySharedAiBatch(this.voyage, room.aiQuestions, `${room.settings.sharedSeed}-AI`);
          }

          const diffCfg = window.GEO_DATA.DIFFICULTIES[room.settings.difficulty] || window.GEO_DATA.DIFFICULTIES.medium;
          this.hudRegionLabel.textContent = `Group • ${room.code}`;
          if (this.hudDifficultyLabel) {
            this.hudDifficultyLabel.textContent = diffCfg.label;
            this.hudDifficultyLabel.className = `hud-diff-pill diff-${diffCfg.id}`;
          }
          this.globe.setPreviewContinentIds(null);
          this.globe.resetVoyage();
        }

        // Handle advancing into a new round (0..6) in lockstep across all browsers
        if (room.currentRound !== this.groupSession.lastStartedRound) {
          const prevRound = this.groupSession.lastStartedRound;
          this.groupSession.lastStartedRound = room.currentRound;
          this.currentIndex = room.currentRound;
          this._renderVoyageTrack();

          if (this.groupSession.isSpectator) {
            this._startHostSpectatorRound(room);
          } else {
            const token = ++this.sessionToken;
            this._stopQuestionTimer();
            if (prevRound >= 0) {
              this._setAppState('spinning');
              this.navStepTag.textContent = `STOP ${ROMAN[this.currentIndex]} OF VII`;
              this.navHeadline.textContent = 'All Explorers Answered! Weighing Anchor…';
              this.navCoords.textContent = `Charting Stop ${this.currentIndex + 1} for crew ${room.code}`;
              await sleep(160);
              if (token !== this.sessionToken) return;
              this.globe.resize();
              await this.globe.zoomOut(680);
              if (token !== this.sessionToken) return;
            }
            this._runStop(token);
          }
        }

        // Update live waiting strip (for active players who already answered) or Host Leaderboard display
        if (this.groupSession.isSpectator) {
          this._renderHostBoard(room);
        } else if (this.state === 'answered') {
          this._renderGroupWaitStrip(room);
        }
        return;
      }

      if (room.status === 'finished' && !this.groupSession.finishedHandled) {
        this.groupSession.finishedHandled = true;
        this._stopGroupPolling();
        const token = ++this.sessionToken;
        this._stopQuestionTimer();
        await this._showSummary(token);
      }
    }

    _startHostSpectatorRound(room) {
      this._setAppState('hostboard');
      this._renderHostBoard(room);

      if (room.settings.sameQuestions && this.voyage[room.currentRound]) {
        const dest = this.voyage[room.currentRound].destination;
        this.globe.spinAndZoomTo(dest, {});
      } else {
        const view = window.GEO_DATA.REGION_VIEWS[room.settings.region] || window.GEO_DATA.REGION_VIEWS['Whole Globe'];
        this.globe.focusView(view.lon, view.lat, 1.0, 800);
        this.globe.startSummaryOrbit();
      }
    }

    _renderHostBoard(room) {
      if (!this.hostBoardPanel) return;
      const rIdx = room.currentRound;
      if (this.hbStopBadge) this.hbStopBadge.textContent = `STOP ${ROMAN[rIdx] || rIdx + 1} OF VII`;
      if (this.hbCodeTag) this.hbCodeTag.textContent = `CODE: ${room.code}`;

      const isRoundDone = room.roundState === 'round_complete';
      const secsLeft = room.nextRoundAt
        ? Math.max(1, Math.ceil((room.nextRoundAt - room.serverNow) / 1000))
        : 3;

      if (this.hbSubhead) {
        this.hbSubhead.textContent = isRoundDone
          ? (rIdx === TOTAL_QUESTIONS - 1
              ? `All explorers finished! Revealing final podium in ${secsLeft}s…`
              : `All explorers answered! Next stop in ${secsLeft}s…`)
          : `Waiting for every explorer to lock in their answer…`;
      }

      if (this.hbAnsweredPill) {
        this.hbAnsweredPill.textContent = `${room.answeredCount} / ${room.activePlayerCount} Answered`;
      }

      if (this.btnHbNext) {
        this.btnHbNext.classList.toggle('hidden', !isRoundDone);
      }

      // Show shared question on Host board if Same Questions is enabled
      if (this.hbSharedQuestion) {
        const showShared = Boolean(room.settings.sameQuestions && this.voyage[rIdx]);
        this.hbSharedQuestion.classList.toggle('hidden', !showShared);
        if (showShared) {
          const stop = this.voyage[rIdx];
          const topicMeta = (window.GEO_DATA.QUESTION_TYPES || {})[stop.type];
          this.hbSharedCountry.textContent = `${stop.destination.country} (${stop.destination.continent})`;
          if (this.hbAiTag) this.hbAiTag.classList.toggle('hidden', !stop.isAI);
          this.hbSharedTopic.textContent = topicMeta ? topicMeta.shortLabel : 'Geography';
          this.hbSharedPrompt.textContent = stop.prompt;
        }
      }

      this._renderGroupLeaderboardList(this.hbLeaderboardList, room, false);
    }

    _renderGroupWaitStrip(room) {
      if (!this.groupWaitStrip) return;
      this.groupWaitStrip.classList.remove('hidden');

      const isRoundDone = room.roundState === 'round_complete';
      const secsLeft = room.nextRoundAt
        ? Math.max(1, Math.ceil((room.nextRoundAt - room.serverNow) / 1000))
        : 3;

      if (this.groupWaitStatus) {
        if (isRoundDone) {
          this.groupWaitStatus.textContent = room.currentRound === TOTAL_QUESTIONS - 1
            ? `✦ Everyone finished! Opening final leaderboard in ${secsLeft}s…`
            : `✦ Everyone answered! Spinning for Stop ${ROMAN[room.currentRound + 1]} in ${secsLeft}s…`;
        } else {
          this.groupWaitStatus.textContent = `⏳ Waiting for crew to answer (${room.answeredCount} / ${room.activePlayerCount})…`;
        }
      }

      if (this.btnGroupForceNext) {
        this.btnGroupForceNext.classList.toggle('hidden', !(isRoundDone && this.groupSession && this.groupSession.isHost));
      }

      if (this.groupWaitChips) {
        this.groupWaitChips.innerHTML = '';
        room.players.filter((p) => !p.isSpectator).forEach((p) => {
          const chip = document.createElement('span');
          chip.className = `wait-chip ${p.answeredCurrent ? 'is-done' : ''}`;
          chip.textContent = `${p.answeredCurrent ? '✓' : '⏳'} ${p.name}`;
          this.groupWaitChips.appendChild(chip);
        });
      }
    }

    _renderGroupLeaderboardList(listEl, room, isFinal) {
      if (!listEl) return;
      listEl.innerHTML = '';
      const activePlayers = room.players.filter((p) => !p.isSpectator);

      activePlayers.forEach((p, idx) => {
        const rankNum = idx + 1;
        const isMe = this.groupSession && p.id === this.groupSession.playerId;
        const li = document.createElement('li');
        li.className = `lb-row rank-${rankNum}${isMe ? ' is-me' : ''}`;

        let statusText = '';
        if (isFinal) {
          statusText = `${p.score} / 7 correct`;
        } else if (p.answeredCurrent) {
          statusText = p.lastRoundCorrect
            ? `✓ Answered (+${p.lastRoundPoints} pts)`
            : '✗ Answered (+0 pts)';
        } else {
          statusText = '⏳ Thinking…';
        }

        li.innerHTML = `
          <span class="lb-rank">${rankNum}</span>
          <div class="lb-main">
            <div class="lb-name"></div>
            <div class="lb-meta"></div>
          </div>
          <div class="lb-score-col">
            <span class="lb-pts">${p.totalPoints} pts</span>
            <span class="lb-frac">${p.score} / 7</span>
          </div>
        `;
        li.querySelector('.lb-name').textContent = `${p.isHost ? '👑 ' : ''}${p.name}${isMe ? ' (You)' : ''}`;
        li.querySelector('.lb-meta').textContent = statusText;
        listEl.appendChild(li);
      });
    }
  }

  window.addEventListener('DOMContentLoaded', () => {
    window.terraGame = new GeographyGame();
  });
})();
