/* ==========================================================================
   TERRA INCOGNITA — 3D Antique Orthographic Cartography Globe Engine
   Powered by bundled d3-geo + Natural Earth 110m TopoJSON
   ========================================================================== */

(function () {
  const DEG = Math.PI / 180;

  // Hand-tinted antique vellum palette (warm sepia/ochre/parchment variations per country)
  const COUNTRY_TINTS = [
    '#e4cd9e',
    '#dcc08c',
    '#e8d5ac',
    '#d5b680',
    '#dfc797',
    '#ceb07c',
    '#e6d0a1',
    '#d9bc89',
  ];

  // Decorative antique ocean compass rose coordinates (lon, lat)
  const OCEAN_ROSES = [
    [-38, 22],   // North Atlantic
    [-22, -26],  // South Atlantic
    [-142, 14],  // North Pacific
    [-128, -28], // South Pacific
    [76, -18],   // Indian Ocean
  ];

  function easeOutQuart(t) {
    return 1 - Math.pow(1 - t, 4);
  }

  function easeInOutCubic(t) {
    return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  }

  function easeOutCubic(t) {
    return 1 - Math.pow(1 - t, 3);
  }

  function shortestAngleDelta(from, to) {
    let delta = ((to - from + 540) % 360) - 180;
    return delta;
  }

  class AntiqueGlobe {
    constructor(canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');

      // Load world features from local bundled TopoJSON
      const topo = window.WORLD_TOPO;
      this.countries = topojson.feature(topo, topo.objects.countries).features;
      this.countryById = new Map();
      this.countries.forEach((f, idx) => {
        const idStr = String(f.id || '');
        f._tint = COUNTRY_TINTS[idx % COUNTRY_TINTS.length];
        if (idStr) this.countryById.set(idStr, f);
      });

      this.graticule = d3.geoGraticule10();
      this.equator = {
        type: 'LineString',
        coordinates: d3.range(-180, 181, 4).map((lon) => [lon, 0]),
      };
      this.tropicCancer = {
        type: 'LineString',
        coordinates: d3.range(-180, 181, 6).map((lon) => [lon, 23.44]),
      };
      this.tropicCapricorn = {
        type: 'LineString',
        coordinates: d3.range(-180, 181, 6).map((lon) => [lon, -23.44]),
      };

      // Camera state: rotLon / rotLat are geographic coords centered on screen
      this.centerLon = -25;
      this.centerLat = 16;
      this.zoom = 1.0;

      // Highlight & expedition state
      this.activeDestination = null; // currently focused destination object
      this.highlightAlpha = 0;       // 0..1 smooth highlight fade
      this.previewContinentIds = null; // Set of ISO ids highlighted on menu preview
      this.visitedStops = [];        // [{ lon, lat, name, correct }]

      // Interaction & animation state
      this.mode = 'idle'; // 'idle' | 'animating' | 'locked'
      this.interactive = true;
      this.isDragging = false;
      this.dragStart = null;
      this.currentAnim = null;
      this.pulsePhase = 0;
      this.lastTime = performance.now();

      // Projection
      this.projection = d3.geoOrthographic().clipAngle(90).precision(0.4);
      this.path = d3.geoPath(this.projection, this.ctx);

      this.width = 600;
      this.height = 600;
      this.baseRadius = 220;

      this._bindEvents();
      this.resize();
      this._startLoop();
    }

    _bindEvents() {
      const resizeObserver = new ResizeObserver(() => this.resize());
      resizeObserver.observe(this.canvas.parentElement);
      window.addEventListener('resize', () => this.resize());

      this.canvas.addEventListener('pointerdown', (e) => {
        if (!this.interactive || this.mode === 'animating') return;
        this.isDragging = true;
        this.dragStart = {
          x: e.clientX,
          y: e.clientY,
          lon: this.centerLon,
          lat: this.centerLat,
        };
        this.canvas.setPointerCapture(e.pointerId);
      });

      this.canvas.addEventListener('pointermove', (e) => {
        if (!this.isDragging || !this.dragStart) return;
        const dx = e.clientX - this.dragStart.x;
        const dy = e.clientY - this.dragStart.y;
        const sensitivity = 0.32 / Math.max(1, this.zoom * 0.7);
        this.centerLon = this.dragStart.lon - dx * sensitivity;
        this.centerLat = Math.max(-84, Math.min(84, this.dragStart.lat + dy * sensitivity));
      });

      const endDrag = () => {
        this.isDragging = false;
        this.dragStart = null;
      };
      this.canvas.addEventListener('pointerup', endDrag);
      this.canvas.addEventListener('pointercancel', endDrag);
    }

    resize() {
      const parent = this.canvas.parentElement;
      if (!parent) return;
      const rect = parent.getBoundingClientRect();
      if (rect.width < 10 || rect.height < 10) return;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const nextW = Math.round(rect.width);
      const nextH = Math.round(rect.height);
      const nextCanvasW = Math.round(nextW * dpr);
      const nextCanvasH = Math.round(nextH * dpr);

      this.dpr = dpr;
      this.width = nextW;
      this.height = nextH;

      if (this.canvas.width !== nextCanvasW || this.canvas.height !== nextCanvasH) {
        this.canvas.width = nextCanvasW;
        this.canvas.height = nextCanvasH;
      }

      // Leave generous 44px margin on all sides so the brass bezel + N/E/S/W medallions never clip
      const minDim = Math.min(this.width, this.height);
      this.baseRadius = Math.max(88, Math.min((minDim / 2) - 44, 275));
      this._render();
    }

    setInteractive(val) {
      this.interactive = val;
      this.canvas.style.cursor = val ? 'grab' : 'default';
    }

    setPreviewContinentIds(idSet) {
      this.previewContinentIds = idSet;
    }

    resetVoyage() {
      this.visitedStops = [];
      this.activeDestination = null;
      this.highlightAlpha = 0;
    }

    addVisitedStop(dest, correct) {
      this.visitedStops.push({
        lon: dest.lon,
        lat: dest.lat,
        name: dest.country,
        correct: Boolean(correct),
      });
    }

    // Smoothly rotate globe to preview a chosen region on the start menu
    focusView(targetLon, targetLat, targetZoom = 1.0, duration = 900) {
      return this._runAnimation(duration, (t, start) => {
        const e = easeInOutCubic(t);
        const dLon = shortestAngleDelta(start.lon, targetLon);
        this.centerLon = start.lon + dLon * e;
        this.centerLat = start.lat + (targetLat - start.lat) * e;
        this.zoom = start.zoom + (targetZoom - start.zoom) * e;
      }, 'idle');
    }

    // Main dramatic sequence: vigorous spin -> smooth slowdown onto country -> spyglass zoom-in!
    async spinAndZoomTo(destination, callbacks = {}) {
      this.setInteractive(false);
      this.activeDestination = destination;
      this.highlightAlpha = 0;

      // Ensure we start from zoomed-out scale if not already
      if (this.zoom > 1.05) {
        await this.zoomOut(420);
      }

      if (callbacks.onSpinStart) callbacks.onSpinStart(destination);

      // Phase 1: Spin globe (~1.65 full revolutions) & ease out directly onto destination
      const startLon = this.centerLon;
      const startLat = this.centerLat;
      const deltaShortest = shortestAngleDelta(startLon, destination.lon);
      // Always spin dramatically eastward/westward (~540 deg + shortest alignment)
      const totalLonTravel = 540 + deltaShortest;

      let lastTickBucket = 0;
      let slowingNotified = false;

      await this._runAnimation(2550, (t) => {
        const eased = easeOutQuart(t);
        const currentLonTravel = totalLonTravel * eased;
        this.centerLon = startLon + currentLonTravel;

        // Gentle latitude wave during fast spin, settling accurately onto target lat
        const latWave = Math.sin(t * Math.PI * 2.2) * 14 * (1 - t) * (1 - t);
        const latBlend = easeInOutCubic(Math.min(1, t * 1.12));
        this.centerLat = startLat + (destination.lat - startLat) * latBlend + latWave;

        // Subtle astrolabe wheel click ticks proportional to angular distance covered
        const bucket = Math.floor(Math.abs(currentLonTravel) / 26);
        if (bucket !== lastTickBucket) {
          lastTickBucket = bucket;
          const speedApprox = Math.max(0.15, 1 - t);
          if (window.SoundEngine) window.SoundEngine.playTick(speedApprox);
        }

        // Fade in target country glow during final slowdown
        if (t > 0.62) {
          this.highlightAlpha = Math.min(0.65, (t - 0.62) / 0.38 * 0.65);
          if (!slowingNotified) {
            slowingNotified = true;
            if (callbacks.onSlowing) callbacks.onSlowing(destination);
          }
        }
      }, 'locked');

      // Normalize longitude
      this.centerLon = ((destination.lon + 540) % 360) - 180;
      this.centerLat = destination.lat;

      // Phase 2: Smooth Spyglass Zoom-In into the picked country!
      if (callbacks.onZoomStart) callbacks.onZoomStart(destination);
      if (window.SoundEngine) window.SoundEngine.playArrive();

      const targetZoom = destination.zoom || 3.1;
      await this._runAnimation(1100, (t, start) => {
        const e = easeInOutCubic(t);
        this.zoom = start.zoom + (targetZoom - start.zoom) * e;
        this.highlightAlpha = 0.65 + 0.35 * e;
      }, 'locked');

      if (callbacks.onZoomComplete) callbacks.onZoomComplete(destination);
    }

    // Smoothly zoom back out to full globe view
    async zoomOut(duration = 780) {
      await this._runAnimation(duration, (t, start) => {
        const e = easeOutCubic(t);
        this.zoom = start.zoom + (1.0 - start.zoom) * e;
        this.highlightAlpha = start.highlightAlpha * (1 - e);
      }, 'locked');
      this.zoom = 1.0;
      this.highlightAlpha = 0;
      this.activeDestination = null;
    }

    // Gentle celebratory orbit on summary screen
    startSummaryOrbit() {
      this.activeDestination = null;
      this.highlightAlpha = 0;
      this.mode = 'idle';
      this.setInteractive(true);
    }

    _runAnimation(duration, stepFn, endMode = 'idle') {
      if (this.currentAnim && this.currentAnim.cancel) {
        this.currentAnim.cancel();
      }
      return new Promise((resolve) => {
        const anim = {
          startTime: performance.now(),
          duration,
          startState: {
            lon: this.centerLon,
            lat: this.centerLat,
            zoom: this.zoom,
            highlightAlpha: this.highlightAlpha,
          },
          stepFn,
          endMode,
          resolve,
          cancelled: false,
          cancel() {
            this.cancelled = true;
            resolve();
          },
        };
        this.mode = 'animating';
        this.currentAnim = anim;
      });
    }

    _startLoop() {
      const tick = (now) => {
        const dt = Math.min(0.05, (now - this.lastTime) / 1000);
        this.lastTime = now;
        this.pulsePhase += dt * 3.1;

        if (this.currentAnim && !this.currentAnim.cancelled) {
          const elapsed = now - this.currentAnim.startTime;
          const t = Math.min(1, elapsed / this.currentAnim.duration);
          this.currentAnim.stepFn(t, this.currentAnim.startState);
          if (t >= 1) {
            const done = this.currentAnim;
            this.currentAnim = null;
            this.mode = done.endMode;
            done.resolve();
          }
        } else if (this.mode === 'idle' && !this.isDragging) {
          // Gentle antique globe idle rotation
          this.centerLon += dt * 7.5;
          if (this.centerLon > 180) this.centerLon -= 360;
        }

        this._render();
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    }

    _isPointVisible(lon, lat) {
      return d3.geoDistance([lon, lat], [this.centerLon, this.centerLat]) < Math.PI / 2 - 0.03;
    }

    _render() {
      const ctx = this.ctx;
      const dpr = this.dpr || Math.min(window.devicePixelRatio || 1, 2);
      const w = this.width;
      const h = this.height;
      const cx = w / 2;
      const cy = h / 2;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      // Aperture radius stays framed cleanly like an antique globe / brass spyglass
      const apertureR = this.baseRadius;
      const projScale = apertureR * this.zoom;

      this.projection
        .translate([cx, cy])
        .scale(projScale)
        .rotate([-this.centerLon, -this.centerLat, 0]);

      // 1. Soft parchment table shadow under the globe/spyglass
      ctx.save();
      const shadowGrad = ctx.createRadialGradient(
        cx + 8,
        cy + 14,
        apertureR * 0.72,
        cx + 8,
        cy + 14,
        apertureR * 1.18
      );
      shadowGrad.addColorStop(0, 'rgba(34, 17, 7, 0.44)');
      shadowGrad.addColorStop(0.75, 'rgba(34, 17, 7, 0.16)');
      shadowGrad.addColorStop(1, 'rgba(34, 17, 7, 0)');
      ctx.fillStyle = shadowGrad;
      ctx.beginPath();
      ctx.arc(cx + 8, cy + 14, apertureR * 1.18, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // 2. Outer Engraved Brass Meridian & Compass Bezel Ring
      this._drawBrassBezel(ctx, cx, cy, apertureR);

      // 3. Clipped Interior of the 3D Globe / Spyglass Lens
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, apertureR, 0, Math.PI * 2);
      ctx.clip();

      // 3a. Aged Parchment Ocean Sphere Base
      const oceanGrad = ctx.createRadialGradient(
        cx - apertureR * 0.32,
        cy - apertureR * 0.32,
        apertureR * 0.08,
        cx,
        cy,
        apertureR * 1.05
      );
      oceanGrad.addColorStop(0, '#f2e4c2');
      oceanGrad.addColorStop(0.5, '#dec595');
      oceanGrad.addColorStop(0.84, '#c29d65');
      oceanGrad.addColorStop(1, '#8c6233');
      ctx.fillStyle = oceanGrad;
      ctx.fillRect(cx - apertureR - 2, cy - apertureR - 2, apertureR * 2 + 4, apertureR * 2 + 4);

      // 3b. Subtle Portolan Rhumb Lines radiating across the ocean
      this._drawRhumbLines(ctx, cx, cy, apertureR);

      // 3c. Antique Graticule, Equator & Tropics
      ctx.beginPath();
      this.path(this.graticule);
      ctx.strokeStyle = 'rgba(84, 53, 28, 0.16)';
      ctx.lineWidth = 0.7;
      ctx.stroke();

      ctx.save();
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      this.path(this.equator);
      ctx.strokeStyle = 'rgba(138, 47, 29, 0.34)';
      ctx.lineWidth = 1.05;
      ctx.stroke();

      ctx.beginPath();
      this.path(this.tropicCancer);
      this.path(this.tropicCapricorn);
      ctx.strokeStyle = 'rgba(92, 58, 28, 0.24)';
      ctx.lineWidth = 0.8;
      ctx.stroke();
      ctx.restore();

      // 3d. Subtle Engraved Ocean Compass Roses
      this._drawOceanRoses(ctx);

      // 3e. Coastal Ripple Glow (classic 17th-century engraved shoreline shading)
      ctx.save();
      ctx.beginPath();
      for (let i = 0; i < this.countries.length; i++) {
        this.path(this.countries[i]);
      }
      ctx.strokeStyle = 'rgba(98, 63, 30, 0.22)';
      ctx.lineWidth = Math.min(7, 3.6 + this.zoom * 0.7);
      ctx.lineJoin = 'round';
      ctx.stroke();
      ctx.restore();

      // 3f. Render All 177 Countries
      const activeId = this.activeDestination ? String(this.activeDestination.isoId || '') : '';
      let activeFeature = null;

      for (let i = 0; i < this.countries.length; i++) {
        const feature = this.countries[i];
        const fId = String(feature.id || '');
        if (activeId && fId === activeId) {
          activeFeature = feature;
        }

        ctx.beginPath();
        this.path(feature);

        // Subtle continental highlight when previewing a continent on the start menu
        if (this.previewContinentIds && this.previewContinentIds.has(fId)) {
          ctx.fillStyle = '#efd295';
        } else {
          ctx.fillStyle = feature._tint;
        }
        ctx.fill();

        ctx.strokeStyle = this.zoom > 1.8 ? 'rgba(62, 36, 17, 0.72)' : 'rgba(68, 40, 19, 0.56)';
        ctx.lineWidth = this.zoom > 2.2 ? 1.05 : 0.75;
        ctx.stroke();
      }

      // 3g. Highlighted Target Country Polygon (glowing crimson-gold antique wash)
      if (activeFeature && this.highlightAlpha > 0.01) {
        const pulse = 0.5 + 0.5 * Math.sin(this.pulsePhase);
        ctx.save();
        ctx.beginPath();
        this.path(activeFeature);
        ctx.fillStyle = `rgba(168, 52, 28, ${(0.42 + 0.14 * pulse) * this.highlightAlpha})`;
        ctx.fill();

        // Warm gold outer halo + crisp dark crimson ink border
        ctx.strokeStyle = `rgba(242, 200, 102, ${0.9 * this.highlightAlpha})`;
        ctx.lineWidth = 3.2;
        ctx.lineJoin = 'round';
        ctx.stroke();

        ctx.strokeStyle = `rgba(98, 22, 12, ${0.92 * this.highlightAlpha})`;
        ctx.lineWidth = 1.4;
        ctx.stroke();
        ctx.restore();
      }

      // Subtle island halo when target is a compact island nation without a 110m polygon
      if (this.activeDestination && !activeFeature && this.highlightAlpha > 0.05) {
        const pt = this.projection([this.activeDestination.lon, this.activeDestination.lat]);
        if (pt && this._isPointVisible(this.activeDestination.lon, this.activeDestination.lat)) {
          ctx.save();
          ctx.beginPath();
          ctx.arc(pt[0], pt[1], 14, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(168, 52, 28, ${0.28 * this.highlightAlpha})`;
          ctx.fill();
          ctx.restore();
        }
      }

      // 3h. Voyage Route Trail & Previously Visited Pins
      this._drawVoyageTrail(ctx);

      // 3i. Active Destination Compass Reticle & Engraved Brass Pin
      if (this.activeDestination && this.highlightAlpha > 0.05) {
        this._drawTargetMarker(ctx, this.activeDestination);
      }

      // 3j. 3D Spherical Rim Shading & Subtle Glass Specular Sheen
      const rimGrad = ctx.createRadialGradient(
        cx - apertureR * 0.22,
        cy - apertureR * 0.22,
        apertureR * 0.52,
        cx,
        cy,
        apertureR
      );
      rimGrad.addColorStop(0, 'rgba(255, 248, 226, 0.06)');
      rimGrad.addColorStop(0.68, 'rgba(58, 32, 13, 0.05)');
      rimGrad.addColorStop(0.92, 'rgba(42, 21, 9, 0.28)');
      rimGrad.addColorStop(1, 'rgba(26, 12, 5, 0.56)');
      ctx.fillStyle = rimGrad;
      ctx.fillRect(cx - apertureR, cy - apertureR, apertureR * 2, apertureR * 2);

      // Subtle spyglass crosshairs when zoomed closely in
      if (this.zoom > 1.45) {
        const crossAlpha = Math.min(0.28, (this.zoom - 1.45) * 0.16);
        ctx.save();
        ctx.strokeStyle = `rgba(62, 34, 15, ${crossAlpha})`;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(cx - apertureR, cy);
        ctx.lineTo(cx - 28, cy);
        ctx.moveTo(cx + 28, cy);
        ctx.lineTo(cx + apertureR, cy);
        ctx.moveTo(cx, cy - apertureR);
        ctx.lineTo(cx, cy - 28);
        ctx.moveTo(cx, cy + 28);
        ctx.lineTo(cx, cy + apertureR);
        ctx.stroke();
        ctx.restore();
      }

      ctx.restore(); // end globe interior clip

      // 4. Crisp inner ink ring edge
      ctx.beginPath();
      ctx.arc(cx, cy, apertureR, 0, Math.PI * 2);
      ctx.strokeStyle = '#2d180a';
      ctx.lineWidth = 2.2;
      ctx.stroke();
    }

    _drawBrassBezel(ctx, cx, cy, r) {
      const outerR = r + 15;
      ctx.save();

      // Burnished antique brass gradient bezel
      const bezelGrad = ctx.createLinearGradient(cx - outerR, cy - outerR, cx + outerR, cy + outerR);
      bezelGrad.addColorStop(0, '#e5c171');
      bezelGrad.addColorStop(0.28, '#b68534');
      bezelGrad.addColorStop(0.54, '#6d4716');
      bezelGrad.addColorStop(0.78, '#c59540');
      bezelGrad.addColorStop(1, '#4c2e0d');

      ctx.beginPath();
      ctx.arc(cx, cy, outerR, 0, Math.PI * 2);
      ctx.fillStyle = bezelGrad;
      ctx.fill();

      ctx.strokeStyle = '#251307';
      ctx.lineWidth = 2;
      ctx.stroke();

      // Inner dark groove ring
      ctx.beginPath();
      ctx.arc(cx, cy, r + 3.5, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(37, 19, 7, 0.72)';
      ctx.lineWidth = 1.4;
      ctx.stroke();

      // Degree tick marks around the brass meridian ring
      ctx.strokeStyle = 'rgba(34, 17, 7, 0.65)';
      for (let deg = 0; deg < 360; deg += 5) {
        const rad = deg * DEG;
        const isMajor = deg % 30 === 0;
        const isMid = deg % 15 === 0;
        const inner = r + (isMajor ? 4 : isMid ? 6.5 : 9);
        const outer = outerR - 2;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(rad) * inner, cy + Math.sin(rad) * inner);
        ctx.lineTo(cx + Math.cos(rad) * outer, cy + Math.sin(rad) * outer);
        ctx.lineWidth = isMajor ? 1.5 : 0.8;
        ctx.stroke();
      }

      // Cardinal Compass Diamonds at N, E, S, W
      const cardinals = [
        { label: 'N', angle: -90 },
        { label: 'E', angle: 0 },
        { label: 'S', angle: 90 },
        { label: 'W', angle: 180 },
      ];
      ctx.font = '700 11px Cinzel, Georgia, serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      cardinals.forEach((c) => {
        const rad = c.angle * DEG;
        const dist = outerR + 12;
        const px = cx + Math.cos(rad) * dist;
        const py = cy + Math.sin(rad) * dist;

        // Small brass medallion backing
        ctx.beginPath();
        ctx.arc(px, py, 9.5, 0, Math.PI * 2);
        ctx.fillStyle = '#ead5a8';
        ctx.fill();
        ctx.strokeStyle = '#3b2210';
        ctx.lineWidth = 1.3;
        ctx.stroke();

        ctx.fillStyle = c.label === 'N' ? '#8f291c' : '#2b160a';
        ctx.fillText(c.label, px, py + 0.5);
      });

      ctx.restore();
    }

    _drawRhumbLines(ctx, cx, cy, r) {
      ctx.save();
      ctx.strokeStyle = 'rgba(84, 53, 28, 0.08)';
      ctx.lineWidth = 0.7;
      for (let i = 0; i < 16; i++) {
        const a = (i * Math.PI) / 8;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx + Math.cos(a) * r * 1.1, cy + Math.sin(a) * r * 1.1);
        ctx.stroke();
      }
      ctx.restore();
    }

    _drawOceanRoses(ctx) {
      ctx.save();
      for (let i = 0; i < OCEAN_ROSES.length; i++) {
        const [lon, lat] = OCEAN_ROSES[i];
        if (!this._isPointVisible(lon, lat)) continue;
        const pt = this.projection([lon, lat]);
        if (!pt) continue;

        const size = Math.min(20, 11 + this.zoom * 2.2);
        ctx.save();
        ctx.translate(pt[0], pt[1]);
        ctx.strokeStyle = 'rgba(84, 53, 28, 0.22)';
        ctx.fillStyle = 'rgba(84, 53, 28, 0.14)';
        ctx.lineWidth = 0.8;

        // 8-point antique compass rose star
        for (let k = 0; k < 8; k++) {
          const ang = (k * Math.PI) / 4;
          const len = k % 2 === 0 ? size : size * 0.62;
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(Math.cos(ang - 0.18) * len * 0.26, Math.sin(ang - 0.18) * len * 0.26);
          ctx.lineTo(Math.cos(ang) * len, Math.sin(ang) * len);
          ctx.lineTo(Math.cos(ang + 0.18) * len * 0.26, Math.sin(ang + 0.18) * len * 0.26);
          ctx.closePath();
          ctx.stroke();
          if (k % 2 === 0) ctx.fill();
        }
        ctx.restore();
      }
      ctx.restore();
    }

    _drawVoyageTrail(ctx) {
      if (this.visitedStops.length === 0) return;

      ctx.save();
      // Dashed great-circle sailing arcs between stops
      if (this.visitedStops.length > 1) {
        ctx.setLineDash([4, 4]);
        ctx.strokeStyle = 'rgba(138, 41, 25, 0.68)';
        ctx.lineWidth = 1.8;
        for (let i = 1; i < this.visitedStops.length; i++) {
          const a = this.visitedStops[i - 1];
          const b = this.visitedStops[i];
          const arcLine = {
            type: 'LineString',
            coordinates: [
              [a.lon, a.lat],
              [b.lon, b.lat],
            ],
          };
          ctx.beginPath();
          this.path(arcLine);
          ctx.stroke();
        }
        ctx.setLineDash([]);
      }

      // Draw wax-seal pin for each visited destination
      for (let i = 0; i < this.visitedStops.length; i++) {
        const stop = this.visitedStops[i];
        if (!this._isPointVisible(stop.lon, stop.lat)) continue;
        const pt = this.projection([stop.lon, stop.lat]);
        if (!pt) continue;

        ctx.beginPath();
        ctx.arc(pt[0], pt[1], 5, 0, Math.PI * 2);
        ctx.fillStyle = stop.correct ? '#26633e' : '#96291c';
        ctx.fill();
        ctx.strokeStyle = '#f6e8c6';
        ctx.lineWidth = 1.6;
        ctx.stroke();
      }
      ctx.restore();
    }

    _drawTargetMarker(ctx, dest) {
      if (!this._isPointVisible(dest.lon, dest.lat)) return;
      const pt = this.projection([dest.lon, dest.lat]);
      if (!pt) return;

      const [x, y] = pt;
      const pulse = 0.5 + 0.5 * Math.sin(this.pulsePhase);
      const alpha = this.highlightAlpha;

      ctx.save();
      ctx.translate(x, y);

      // Expanding astrolabe pulse ring
      ctx.beginPath();
      ctx.arc(0, 0, 14 + pulse * 10, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(143, 41, 28, ${(0.55 - pulse * 0.35) * alpha})`;
      ctx.lineWidth = 1.8;
      ctx.stroke();

      // Inner brass spyglass circle
      ctx.beginPath();
      ctx.arc(0, 0, 11, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(242, 206, 120, ${0.95 * alpha})`;
      ctx.lineWidth = 2;
      ctx.stroke();

      // 4-point compass star pin
      ctx.beginPath();
      for (let i = 0; i < 8; i++) {
        const ang = (i * Math.PI) / 4;
        const r = i % 2 === 0 ? 9.5 : 3.4;
        if (i === 0) ctx.moveTo(Math.cos(ang) * r, Math.sin(ang) * r);
        else ctx.lineTo(Math.cos(ang) * r, Math.sin(ang) * r);
      }
      ctx.closePath();
      ctx.fillStyle = `rgba(143, 41, 28, ${alpha})`;
      ctx.fill();
      ctx.strokeStyle = `rgba(250, 232, 184, ${alpha})`;
      ctx.lineWidth = 1.2;
      ctx.stroke();

      // Center brass pinhead
      ctx.beginPath();
      ctx.arc(0, 0, 2.3, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(250, 232, 184, ${alpha})`;
      ctx.fill();

      // Engraved parchment label badge right above marker when zoomed in
      if (this.zoom > 1.75) {
        const label = dest.country.toUpperCase();
        ctx.font = '700 11.5px Cinzel, Georgia, serif';
        const textW = ctx.measureText(label).width;
        const padX = 10;
        const boxW = textW + padX * 2;
        const boxH = 22;
        const boxY = -36;

        ctx.fillStyle = `rgba(246, 234, 204, ${0.93 * alpha})`;
        ctx.strokeStyle = `rgba(45, 24, 11, ${0.88 * alpha})`;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.roundRect(-boxW / 2, boxY, boxW, boxH, 4);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = `rgba(34, 17, 7, ${alpha})`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(label, 0, boxY + boxH / 2 + 0.5);
      }

      ctx.restore();
    }
  }

  window.AntiqueGlobe = AntiqueGlobe;
})();
