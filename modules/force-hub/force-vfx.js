const SYSTEM_ID = "starwarsffg";
const clampNumber = (val, min, max) => Math.min(Math.max(val, min), max);

export const FORCE_VISUAL_THEMES = {
  light: {
    id: "light",
    label: "Light Side (White-Gold)",
    shortLabel: "Light Side",
    isDark: false,
    coreColor: 0xffffff,
    primaryColor: 0xfbbf24,
    secondaryColor: 0xfef08a,
    outerGlowColor: 0xd97706,
    smokeColor: 0xfef3c7,
    smokeAlpha: 0.28,
    sparkPalette: [0xffffff, 0xfef9c3, 0xfbbf24, 0xf59e0b],
    boulderFill: 0x475569,
    boulderRidge: 0x94a3b8,
    boulderVeinColor: 0xfef08a,
    uiAccent: "#d97706",
    uiAccentLight: "#fbbf24",
    chatBorder: "#eab308",
  },
  dark: {
    id: "dark",
    label: "Dark Side (Black-Red)",
    shortLabel: "Dark Side",
    isDark: true,
    coreColor: 0x070709,
    primaryColor: 0xdc2626,
    secondaryColor: 0xff3b3b,
    outerGlowColor: 0x7f1d1d,
    smokeColor: 0x070709,
    smokeAlpha: 0.82,
    sparkPalette: [0xdc2626, 0xff2a2a, 0x991b1b, 0xfca5a5],
    boulderFill: 0x18181b,
    boulderRidge: 0x27272a,
    boulderVeinColor: 0xff2a2a,
    uiAccent: "#b91c1c",
    uiAccentLight: "#f87171",
    chatBorder: "#dc2626",
  },
};

export function getForceTheme(side = "light") {
  return side === "dark" ? FORCE_VISUAL_THEMES.dark : FORCE_VISUAL_THEMES.light;
}

export class ForceScreenShake {
  static #rafId = null;

  static trigger(intensityPx = 6, durationMs = 260) {
    try {
      if (!game.settings.get(SYSTEM_ID, "fhEnableScreenShake")) return;
    } catch (_e) {
      return;
    }
    const view = canvas?.app?.canvas ?? canvas?.app?.view;
    if (!view) return;

    if (this.#rafId) cancelAnimationFrame(this.#rafId);
    const start = performance.now();

    const step = (now) => {
      const p = (now - start) / durationMs;
      if (p >= 1) {
        view.style.transform = "";
        this.#rafId = null;
        return;
      }
      const damp = Math.pow(1 - p, 2);
      const dx = (Math.random() - 0.5) * 2 * intensityPx * damp;
      const dy = (Math.random() - 0.5) * 2 * intensityPx * damp;
      view.style.transform = `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px)`;
      this.#rafId = requestAnimationFrame(step);
    };

    this.#rafId = requestAnimationFrame(step);
  }
}

export class ForceTextureCache {
  static #orbTexture = null;
  static #sparkTexture = null;
  static #starTexture = null;
  static #smokeTexture = null;

  static getOrbTexture() {
    if (!canvas?.app?.renderer) return null;
    if (this.#orbTexture && !this.#orbTexture.destroyed) return this.#orbTexture;
    const gfx = new PIXI.Graphics();
    for (const s of [
      { radius: 22, alpha: 0.06 },
      { radius: 17, alpha: 0.14 },
      { radius: 12, alpha: 0.3 },
      { radius: 7, alpha: 0.65 },
      { radius: 3.5, alpha: 1.0 },
    ]) {
      gfx.beginFill(0xffffff, s.alpha);
      gfx.drawCircle(24, 24, s.radius);
      gfx.endFill();
    }
    this.#orbTexture = canvas.app.renderer.generateTexture(gfx, {
      scaleMode: PIXI.SCALE_MODES.LINEAR,
      resolution: 2,
    });
    gfx.destroy();
    return this.#orbTexture;
  }

  static getSparkTexture() {
    if (!canvas?.app?.renderer) return null;
    if (this.#sparkTexture && !this.#sparkTexture.destroyed) return this.#sparkTexture;
    const gfx = new PIXI.Graphics();
    gfx.beginFill(0xffffff, 0.25);
    gfx.drawPolygon([0, 10, 26, 2, 52, 10, 26, 18]);
    gfx.endFill();
    gfx.beginFill(0xffffff, 0.96);
    gfx.drawPolygon([7, 10, 26, 6, 45, 10, 26, 14]);
    gfx.endFill();
    this.#sparkTexture = canvas.app.renderer.generateTexture(gfx, {
      scaleMode: PIXI.SCALE_MODES.LINEAR,
      resolution: 2,
    });
    gfx.destroy();
    return this.#sparkTexture;
  }

  static getStarTexture() {
    if (!canvas?.app?.renderer) return null;
    if (this.#starTexture && !this.#starTexture.destroyed) return this.#starTexture;
    const gfx = new PIXI.Graphics();
    gfx.beginFill(0xffffff, 0.01);
    gfx.drawRect(0, 0, 48, 48);
    gfx.endFill();
    gfx.beginFill(0xffffff, 0.22);
    gfx.drawCircle(24, 24, 14);
    gfx.endFill();
    gfx.beginFill(0xffffff, 0.96);
    gfx.drawPolygon([24, 2, 27.5, 20.5, 46, 24, 27.5, 27.5, 24, 46, 20.5, 27.5, 2, 24, 20.5, 20.5]);
    gfx.endFill();
    this.#starTexture = canvas.app.renderer.generateTexture(gfx, {
      scaleMode: PIXI.SCALE_MODES.LINEAR,
      resolution: 2,
    });
    gfx.destroy();
    return this.#starTexture;
  }

  static getSmokeTexture() {
    if (!canvas?.app?.renderer) return null;
    if (this.#smokeTexture && !this.#smokeTexture.destroyed) return this.#smokeTexture;
    const gfx = new PIXI.Graphics();
    gfx.beginFill(0xffffff, 0.01);
    gfx.drawRect(0, 0, 56, 56);
    gfx.endFill();
    for (const p of [
      { x: 28, y: 28, r: 20, a: 0.18 },
      { x: 22, y: 25, r: 15, a: 0.22 },
      { x: 34, y: 26, r: 14, a: 0.2 },
      { x: 27, y: 34, r: 14, a: 0.2 },
      { x: 28, y: 28, r: 10, a: 0.34 },
    ]) {
      gfx.beginFill(0xffffff, p.a);
      gfx.drawCircle(p.x, p.y, p.r);
      gfx.endFill();
    }
    this.#smokeTexture = canvas.app.renderer.generateTexture(gfx, {
      scaleMode: PIXI.SCALE_MODES.LINEAR,
      resolution: 2,
    });
    gfx.destroy();
    return this.#smokeTexture;
  }

  static clear() {
    for (const tex of [this.#orbTexture, this.#sparkTexture, this.#starTexture, this.#smokeTexture]) {
      if (tex && !tex.destroyed) tex.destroy(true);
    }
    this.#orbTexture = null;
    this.#sparkTexture = null;
    this.#starTexture = null;
    this.#smokeTexture = null;
  }
}

export class ForceParticleFX {
  static #activeCleanupCallbacks = new Set();

  static clearAll() {
    for (const cleanup of Array.from(this.#activeCleanupCallbacks)) {
      try {
        cleanup();
      } catch (_e) {
        // Ignoruj błędy przy zamykaniu sceny
      }
    }
    this.#activeCleanupCallbacks.clear();
  }

  static playEffect({ type, side = "light", casterCenter, targetStart, targetEnd, extra = {} }) {
    try {
      if (!canvas?.ready || !canvas?.controls || !canvas?.app?.ticker) return;
      const tex = {
        orb: ForceTextureCache.getOrbTexture(),
        spark: ForceTextureCache.getSparkTexture(),
        star: ForceTextureCache.getStarTexture(),
        smoke: ForceTextureCache.getSmokeTexture(),
      };
      if (!tex.orb || !tex.spark || !tex.star || !tex.smoke) return;

      const theme = getForceTheme(side);
      const root = new PIXI.Container();
      root.eventMode = "none";
      canvas.controls.addChild(root);

      const safeCaster = casterCenter || targetStart || { x: 0, y: 0 };
      const safeTarget = targetStart || casterCenter || { x: 0, y: 0 };
      const safeEnd = targetEnd || safeTarget;

      switch (type) {
        case "push":
          this.#runPushAnimation(root, tex, theme, safeCaster, safeTarget, safeEnd);
          break;
        case "pull":
          this.#runPullAnimation(root, tex, theme, safeCaster, safeTarget, safeEnd);
          break;
        case "move":
          this.#runMoveBoulderAnimation(root, tex, theme, safeCaster, safeTarget, extra);
          break;
        case "lightning":
          this.#runLightningAnimation(root, tex, theme, safeCaster, safeTarget);
          break;
        case "jump":
          this.#runJumpAnimation(root, tex, theme, safeTarget, safeEnd);
          break;
        case "senseWave":
        case "sense":
          this.#runSenseWaveAnimation(root, tex, theme, safeCaster, extra);
          break;
        case "sensePings":
          this.#runSensePingsAnimation(root, tex, theme, safeCaster, extra);
          break;
        case "beam":
          this.#runBeamAnimation(root, tex, theme, safeCaster, safeTarget, extra);
          break;
        case "mind":
          this.#runMindAnimation(root, tex, theme, safeCaster, safeTarget, extra);
          break;
        case "aura":
        default:
          this.#runAuraAnimation(root, tex, theme, safeCaster, targetStart, extra);
          break;
      }
    } catch (err) {
      console.error(`SWFFG ForceHub | PIXI effect error (${type}):`, err);
    }
  }

  static #registerLoop(root, totalDuration, stepFn) {
    let elapsed = 0;
    const cleanup = () => {
      canvas?.app?.ticker?.remove(tick);
      this.#activeCleanupCallbacks.delete(cleanup);
      if (root && !root.destroyed) {
        root.destroy({ children: true, texture: false, baseTexture: false });
      }
    };
    this.#activeCleanupCallbacks.add(cleanup);

    const tick = () => {
      if (!canvas?.app?.ticker || root.destroyed) {
        cleanup();
        return;
      }
      const dtMs = canvas.app.ticker.deltaMS ?? 16.67;
      elapsed += dtMs;
      stepFn(elapsed, dtMs / 1000, dtMs);
      if (elapsed >= totalDuration) cleanup();
    };

    canvas.app.ticker.add(tick);
  }

  static #generateBoltPoints(x1, y1, x2, y2, displace, iterations = 4) {
    const points = [{ x: x1, y: y1 }, { x: x2, y: y2 }];
    let curDisplace = displace;
    for (let iter = 0; iter < iterations; iter++) {
      for (let i = points.length - 1; i > 0; i--) {
        const pA = points[i - 1];
        const pB = points[i];
        const midX = (pA.x + pB.x) * 0.5;
        const midY = (pA.y + pB.y) * 0.5;
        const segDx = pB.x - pA.x;
        const segDy = pB.y - pA.y;
        const segLen = Math.hypot(segDx, segDy) || 1;
        const nx = -segDy / segLen;
        const ny = segDx / segLen;
        const offset = (Math.random() - 0.5) * 2 * curDisplace;
        points.splice(i, 0, { x: midX + nx * offset, y: midY + ny * offset });
      }
      curDisplace *= 0.52;
    }
    return points;
  }

  static #drawPolyline(gfx, pts) {
    if (!pts || pts.length < 2) return;
    gfx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) gfx.lineTo(pts[i].x, pts[i].y);
  }

  static #runPushAnimation(root, tex, theme, caster, targetStart, targetEnd) {
    const dx = targetStart.x - caster.x;
    const dy = targetStart.y - caster.y;
    const dist = Math.hypot(dx, dy) || 1;
    const baseAngle = Math.atan2(dy, dx);

    const underLayer = new PIXI.Container();
    const addLayer = new PIXI.Container();
    root.addChild(underLayer, addLayer);

    const shadowWaveGfx = new PIXI.Graphics();
    underLayer.addChild(shadowWaveGfx);

    const glowWaveGfx = new PIXI.Graphics();
    glowWaveGfx.blendMode = PIXI.BLEND_MODES.ADD;
    addLayer.addChild(glowWaveGfx);

    const casterFlare = new PIXI.Sprite(theme.isDark ? tex.orb : tex.star);
    casterFlare.anchor.set(0.5);
    casterFlare.blendMode = PIXI.BLEND_MODES.ADD;
    casterFlare.tint = theme.isDark ? theme.primaryColor : theme.coreColor;
    casterFlare.position.set(caster.x, caster.y);
    addLayer.addChild(casterFlare);

    const particles = [];
    for (let s = 0; s < 24; s++) {
      const sp = new PIXI.Sprite(tex.smoke);
      sp.anchor.set(0.5);
      sp.tint = theme.smokeColor;
      sp.blendMode = theme.isDark ? PIXI.BLEND_MODES.NORMAL : PIXI.BLEND_MODES.ADD;
      const ang = baseAngle + (Math.random() - 0.5) * 0.52;
      const spd = 240 + Math.random() * 360;
      sp.x = caster.x + Math.cos(ang) * (10 + Math.random() * 25);
      sp.y = caster.y + Math.sin(ang) * (10 + Math.random() * 25);
      const bs = 0.65 + Math.random() * 0.85;
      sp.scale.set(bs);
      (theme.isDark ? underLayer : addLayer).addChild(sp);
      particles.push({
        sprite: sp, vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd,
        vRot: (Math.random() - 0.5) * 3, drag: 0.95, age: -Math.random() * 140,
        maxLife: 560 + Math.random() * 280, baseScale: bs, maxAlpha: theme.smokeAlpha, kind: "smoke",
      });
    }

    for (let i = 0; i < 64; i++) {
      const atImpact = i >= 44;
      const useStar = !theme.isDark && i % 5 === 0;
      const sp = new PIXI.Sprite(useStar ? tex.star : i % 2 === 0 ? tex.spark : tex.orb);
      sp.anchor.set(0.5);
      sp.blendMode = PIXI.BLEND_MODES.ADD;
      sp.tint = theme.sparkPalette[i % theme.sparkPalette.length];
      const ang = baseAngle + (Math.random() - 0.5) * (atImpact ? 1.65 : 0.45);
      const spd = atImpact ? 180 + Math.random() * 420 : 560 + Math.random() * 620;
      if (atImpact) {
        const lerp = Math.random() * 0.65;
        sp.x = targetStart.x + (targetEnd.x - targetStart.x) * lerp;
        sp.y = targetStart.y + (targetEnd.y - targetStart.y) * lerp;
      } else {
        sp.x = caster.x + Math.cos(ang) * (Math.random() * 28);
        sp.y = caster.y + Math.sin(ang) * (Math.random() * 28);
      }
      sp.rotation = ang;
      const bs = useStar ? 0.55 + Math.random() * 0.5 : 0.5 + Math.random() * 0.7;
      sp.scale.set(bs);
      addLayer.addChild(sp);
      particles.push({
        sprite: sp, vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd,
        vRot: useStar ? 4 : 0, drag: 0.955,
        age: atImpact ? -(90 + Math.random() * 130) : -Math.random() * 110,
        maxLife: 440 + Math.random() * 260, baseScale: bs, maxAlpha: 1.0,
        kind: useStar ? "star" : i % 2 === 0 ? "spark" : "orb",
      });
    }

    ForceScreenShake.trigger(4.5, 210);

    this.#registerLoop(root, 1020, (elapsed, dtSec, dtMs) => {
      shadowWaveGfx.clear();
      glowWaveGfx.clear();
      if (elapsed < 520) {
        const p = elapsed / 520;
        const ease = 1 - Math.pow(1 - p, 3);
        casterFlare.visible = true;
        casterFlare.alpha = (1 - p) * 0.95;
        casterFlare.scale.set(1.3 + ease * 1.5);
        casterFlare.rotation += dtSec * 3;
        for (let w = 0; w < 3; w++) {
          const wp = clampNumber((elapsed - w * 65) / 420, 0, 1);
          if (wp <= 0 || wp >= 1) continue;
          const wEase = 1 - Math.pow(1 - wp, 2.6);
          const radius = 20 + wEase * Math.max(115, dist * 0.95);
          const span = 0.62 - w * 0.08;
          const alpha = (1 - wp) * 0.88;
          if (theme.isDark) {
            shadowWaveGfx.lineStyle(12 * (1 - wp * 0.5), theme.coreColor, alpha * 0.88);
            shadowWaveGfx.arc(caster.x, caster.y, radius, baseAngle - span, baseAngle + span);
          }
          glowWaveGfx.lineStyle(6 * (1 - wp * 0.5), theme.primaryColor, alpha);
          glowWaveGfx.arc(caster.x, caster.y, radius, baseAngle - span, baseAngle + span);
          glowWaveGfx.lineStyle(2.4, theme.isDark ? theme.secondaryColor : theme.coreColor, alpha);
          glowWaveGfx.arc(caster.x, caster.y, radius + 3, baseAngle - span * 0.9, baseAngle + span * 0.9);
        }
        const ringR = 14 + ease * 68;
        if (theme.isDark) {
          shadowWaveGfx.lineStyle(7 * (1 - p), theme.coreColor, (1 - p) * 0.82);
          shadowWaveGfx.drawCircle(targetStart.x, targetStart.y, ringR);
        }
        glowWaveGfx.lineStyle(4 * (1 - p), theme.primaryColor, (1 - p) * 0.92);
        glowWaveGfx.drawCircle(targetStart.x, targetStart.y, ringR);
      } else {
        casterFlare.visible = false;
      }

      for (const pt of particles) {
        pt.age += dtMs;
        if (pt.age < 0 || pt.age >= pt.maxLife) {
          pt.sprite.visible = false;
          continue;
        }
        pt.sprite.visible = true;
        const r = pt.age / pt.maxLife;
        pt.sprite.x += pt.vx * dtSec;
        pt.sprite.y += pt.vy * dtSec;
        pt.vx *= pt.drag;
        pt.vy *= pt.drag;
        if (pt.vRot) pt.sprite.rotation += pt.vRot * dtSec;
        pt.sprite.alpha = Math.min(1, r * 5) * (1 - Math.pow(r, 1.55)) * pt.maxAlpha;
        if (pt.kind === "smoke") pt.sprite.scale.set(pt.baseScale * (0.85 + r * 0.95));
        else if (pt.kind === "spark") pt.sprite.scale.set(pt.baseScale * (1.25 - r * 0.45), pt.baseScale * (0.95 - r * 0.55));
        else pt.sprite.scale.set(pt.baseScale * (1.05 - r * 0.6));
      }
    });
  }

  static #runPullAnimation(root, tex, theme, caster, targetStart, targetEnd) {
    const dx = caster.x - targetStart.x;
    const dy = caster.y - targetStart.y;
    const pullAngle = Math.atan2(dy, dx);
    const perpX = -Math.sin(pullAngle);
    const perpY = Math.cos(pullAngle);

    const underLayer = new PIXI.Container();
    const addLayer = new PIXI.Container();
    root.addChild(underLayer, addLayer);

    const shadowGfx = new PIXI.Graphics();
    underLayer.addChild(shadowGfx);
    const glowGfx = new PIXI.Graphics();
    glowGfx.blendMode = PIXI.BLEND_MODES.ADD;
    addLayer.addChild(glowGfx);

    const particles = [];
    for (let i = 0; i < 64; i++) {
      const isSmoke = i < 16;
      const isSpark = !isSmoke && i % 2 === 0;
      const sp = new PIXI.Sprite(isSmoke ? tex.smoke : isSpark ? tex.spark : tex.orb);
      sp.anchor.set(0.5);
      if (isSmoke) {
        sp.tint = theme.smokeColor;
        sp.blendMode = theme.isDark ? PIXI.BLEND_MODES.NORMAL : PIXI.BLEND_MODES.ADD;
        (theme.isDark ? underLayer : addLayer).addChild(sp);
      } else {
        sp.tint = theme.sparkPalette[i % theme.sparkPalette.length];
        sp.blendMode = PIXI.BLEND_MODES.ADD;
        addLayer.addChild(sp);
      }
      const spawnAngle = Math.random() * Math.PI * 2;
      const spawnRadius = 22 + Math.random() * 62;
      const startX = targetStart.x + Math.cos(spawnAngle) * spawnRadius;
      const startY = targetStart.y + Math.sin(spawnAngle) * spawnRadius;
      sp.position.set(startX, startY);
      const bs = isSmoke ? 0.65 + Math.random() * 0.7 : 0.45 + Math.random() * 0.55;
      sp.scale.set(bs);
      particles.push({
        sprite: sp, startX, startY, swirlAmp: (Math.random() - 0.5) * 82,
        swirlFreq: 1.6 + Math.random() * 2.2, age: -Math.random() * 220,
        maxLife: 500 + Math.random() * 260, baseScale: bs,
        maxAlpha: isSmoke ? theme.smokeAlpha : 1.0, isSpark,
      });
    }

    this.#registerLoop(root, 1020, (elapsed, _dtSec, dtMs) => {
      shadowGfx.clear();
      glowGfx.clear();
      if (elapsed < 560) {
        const p = elapsed / 560;
        const ringR = Math.max(8, 84 * (1 - p * p));
        if (theme.isDark) {
          shadowGfx.beginFill(theme.coreColor, (1 - p) * 0.48);
          shadowGfx.drawCircle(targetStart.x, targetStart.y, ringR * 0.78);
          shadowGfx.endFill();
          shadowGfx.lineStyle(6, theme.coreColor, (1 - p * 0.4) * 0.9);
          shadowGfx.drawCircle(targetStart.x, targetStart.y, ringR);
        }
        glowGfx.lineStyle(3.5, theme.primaryColor, (1 - p * 0.4) * 0.92);
        glowGfx.drawCircle(targetStart.x, targetStart.y, ringR);

        const curTargetX = targetStart.x + (targetEnd.x - targetStart.x) * Math.min(1, p * 1.25);
        const curTargetY = targetStart.y + (targetEnd.y - targetStart.y) * Math.min(1, p * 1.25);
        for (const sign of [-1, 1]) {
          if (theme.isDark) {
            shadowGfx.lineStyle(5, theme.coreColor, (1 - p) * 0.78);
            for (let s = 0; s <= 18; s++) {
              const t = s / 18;
              const wave = Math.sin(t * Math.PI * 3 + elapsed * 0.014) * 14 * sign * Math.sin(t * Math.PI);
              const px = caster.x + (curTargetX - caster.x) * t + perpX * wave;
              const py = caster.y + (curTargetY - caster.y) * t + perpY * wave;
              if (s === 0) shadowGfx.moveTo(px, py); else shadowGfx.lineTo(px, py);
            }
          }
          glowGfx.lineStyle(2.6, sign > 0 ? theme.primaryColor : theme.secondaryColor, (1 - p) * 0.88);
          for (let s = 0; s <= 18; s++) {
            const t = s / 18;
            const wave = Math.sin(t * Math.PI * 3 + elapsed * 0.014) * 14 * sign * Math.sin(t * Math.PI);
            const px = caster.x + (curTargetX - caster.x) * t + perpX * wave;
            const py = caster.y + (curTargetY - caster.y) * t + perpY * wave;
            if (s === 0) glowGfx.moveTo(px, py); else glowGfx.lineTo(px, py);
          }
        }
      }

      for (const pt of particles) {
        pt.age += dtMs;
        if (pt.age < 0 || pt.age >= pt.maxLife) {
          pt.sprite.visible = false;
          continue;
        }
        pt.sprite.visible = true;
        const t = pt.age / pt.maxLife;
        const prog = Math.pow(t, 1.75);
        const prevX = pt.sprite.x;
        const prevY = pt.sprite.y;
        const wave = Math.sin(t * Math.PI * pt.swirlFreq) * pt.swirlAmp * (1 - t);
        const nx = pt.startX + (caster.x - pt.startX) * prog + perpX * wave;
        const ny = pt.startY + (caster.y - pt.startY) * prog + perpY * wave;
        pt.sprite.position.set(nx, ny);
        if (pt.isSpark) pt.sprite.rotation = Math.atan2(ny - prevY, nx - prevX);
        pt.sprite.alpha = Math.min(1, t * 4.5) * (1 - Math.pow(t, 3)) * pt.maxAlpha;
        pt.sprite.scale.set(pt.baseScale * (1.15 - t * 0.55));
      }
    });
  }

  static #runMoveBoulderAnimation(root, tex, theme, caster, targetCenter, extra = {}) {
    const rawSil = clampNumber(Number(extra.silhouette ?? 1), 0, 4);
    const visualSil = Math.max(1, rawSil);
    const targetIndex = Number(extra.targetIndex) || 0;
    const radiusBySil = { 0: 12, 1: 18, 2: 28, 3: 42, 4: 58 };
    const rockRadius = radiusBySil[rawSil] ?? 20;

    const underLayer = new PIXI.Container();
    const rockLayer = new PIXI.Container();
    const addLayer = new PIXI.Container();
    root.addChild(underLayer, rockLayer, addLayer);

    const angleToTarget = Math.atan2(targetCenter.y - caster.y, targetCenter.x - caster.x);
    const sideSign = targetIndex % 2 === 0 ? 1 : -1;
    const spawnOffsetAngle = angleToTarget + sideSign * (0.65 + (targetIndex >> 1) * 0.35);
    const spawnDist = 42 + rockRadius * 0.55;
    const originPos = {
      x: caster.x + Math.cos(spawnOffsetAngle) * spawnDist,
      y: caster.y + Math.sin(spawnOffsetAngle) * spawnDist,
    };

    const groundShadow = new PIXI.Graphics();
    groundShadow.beginFill(0x000000, 0.44);
    groundShadow.drawEllipse(0, 0, rockRadius * 1.05, rockRadius * 0.65);
    groundShadow.endFill();
    underLayer.addChild(groundShadow);

    const boulderContainer = new PIXI.Container();
    rockLayer.addChild(boulderContainer);

    const boulderAura = new PIXI.Sprite(tex.orb);
    boulderAura.anchor.set(0.5);
    boulderAura.blendMode = theme.isDark ? PIXI.BLEND_MODES.NORMAL : PIXI.BLEND_MODES.ADD;
    boulderAura.tint = theme.isDark ? theme.coreColor : theme.primaryColor;
    boulderAura.scale.set((rockRadius * 2.9) / 48);
    boulderContainer.addChild(boulderAura);

    if (theme.isDark) {
      const crimsonHalo = new PIXI.Sprite(tex.orb);
      crimsonHalo.anchor.set(0.5);
      crimsonHalo.blendMode = PIXI.BLEND_MODES.ADD;
      crimsonHalo.tint = theme.primaryColor;
      crimsonHalo.scale.set((rockRadius * 3.2) / 48);
      boulderContainer.addChild(crimsonHalo);
    }

    const boulderGfx = new PIXI.Graphics();
    const vertCount = 11;
    const outerPts = [];
    const innerPts = [];
    for (let v = 0; v < vertCount; v++) {
      const a = (v / vertCount) * Math.PI * 2;
      const r = rockRadius * (0.78 + Math.random() * 0.34);
      outerPts.push(Math.cos(a) * r, Math.sin(a) * r);
      innerPts.push(Math.cos(a + 0.16) * r * 0.55, Math.sin(a + 0.16) * r * 0.55);
    }
    boulderGfx.lineStyle(2.5, theme.boulderVeinColor, 0.92);
    boulderGfx.beginFill(theme.boulderFill, 1.0);
    boulderGfx.drawPolygon(outerPts);
    boulderGfx.endFill();
    boulderGfx.lineStyle(1.1, 0xcbd5e1, 0.3);
    boulderGfx.beginFill(theme.boulderRidge, 0.85);
    boulderGfx.drawPolygon(innerPts);
    boulderGfx.endFill();
    boulderContainer.addChild(boulderGfx);

    const shadowFxGfx = new PIXI.Graphics();
    underLayer.addChild(shadowFxGfx);
    const glowFxGfx = new PIXI.Graphics();
    glowFxGfx.blendMode = PIXI.BLEND_MODES.ADD;
    addLayer.addChild(glowFxGfx);

    const impactStar = new PIXI.Sprite(tex.star);
    impactStar.anchor.set(0.5);
    impactStar.blendMode = PIXI.BLEND_MODES.ADD;
    impactStar.tint = theme.isDark ? theme.secondaryColor : theme.coreColor;
    impactStar.position.set(targetCenter.x, targetCenter.y);
    impactStar.visible = false;
    addLayer.addChild(impactStar);

    const debris = [];
    for (let d = 0; d < 10 + visualSil * 5; d++) {
      const shard = new PIXI.Graphics();
      const sRad = 3.5 + Math.random() * (4 + visualSil * 2.2);
      shard.lineStyle(1.2, theme.boulderVeinColor, 0.75);
      shard.beginFill(d % 2 === 0 ? theme.boulderFill : theme.boulderRidge, 1.0);
      shard.drawPolygon([-sRad, -sRad * 0.6, sRad * 0.8, -sRad * 0.9, sRad, sRad * 0.5, -sRad * 0.4, sRad * 0.9]);
      shard.endFill();
      shard.visible = false;
      rockLayer.addChild(shard);
      const ang = Math.random() * Math.PI * 2;
      const spd = 130 + Math.random() * (210 + visualSil * 70);
      debris.push({
        gfx: shard, vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd,
        vRot: (Math.random() - 0.5) * 14, drag: 0.92, age: 0, maxLife: 460 + Math.random() * 320,
      });
    }

    const trailParticles = [];
    const levitateDuration = 340;
    const flightDuration = 360;
    const impactTime = levitateDuration + flightDuration;
    let impactTriggered = false;

    this.#registerLoop(root, impactTime + 680, (elapsed, dtSec, dtMs) => {
      shadowFxGfx.clear();
      glowFxGfx.clear();

      if (elapsed < levitateDuration) {
        const p = elapsed / levitateDuration;
        const ease = 1 - Math.pow(1 - p, 2.5);
        const liftY = ease * (30 + visualSil * 7);
        groundShadow.position.set(originPos.x, originPos.y + 8);
        groundShadow.scale.set(1 - ease * 0.25);
        boulderContainer.position.set(originPos.x + (Math.random() - 0.5) * 3 * p, originPos.y - liftY);
        boulderContainer.scale.set(0.35 + 0.65 * ease);
        boulderContainer.rotation += dtSec * 2.2;
        glowFxGfx.lineStyle(2.6, theme.primaryColor, 0.88);
        glowFxGfx.drawCircle(originPos.x, originPos.y, rockRadius * (0.9 + p * 0.6));
        glowFxGfx.moveTo(caster.x, caster.y);
        glowFxGfx.lineTo(boulderContainer.x, boulderContainer.y);
      } else if (elapsed < impactTime) {
        const fp = (elapsed - levitateDuration) / flightDuration;
        const curLift = (30 + visualSil * 7) * (1 - fp) + (60 + visualSil * 12) * Math.sin(fp * Math.PI);
        const gx = originPos.x + (targetCenter.x - originPos.x) * fp;
        const gy = originPos.y + (targetCenter.y - originPos.y) * fp;
        groundShadow.position.set(gx, gy + 8);
        groundShadow.scale.set(0.7 + fp * 0.35);
        boulderContainer.position.set(gx, gy - curLift);
        boulderContainer.scale.set(1.0 + Math.sin(fp * Math.PI) * 0.22);
        boulderContainer.rotation += dtSec * (5 + visualSil);

        if (theme.isDark) {
          shadowFxGfx.lineStyle(rockRadius * 0.65, theme.coreColor, 0.42 * (1 - fp * 0.4));
          shadowFxGfx.moveTo(originPos.x, originPos.y - 20);
          shadowFxGfx.lineTo(boulderContainer.x, boulderContainer.y);
        }
        glowFxGfx.lineStyle(3.2, theme.primaryColor, 0.78);
        glowFxGfx.moveTo(originPos.x, originPos.y - 20);
        glowFxGfx.lineTo(boulderContainer.x, boulderContainer.y);

        const sp = new PIXI.Sprite(Math.random() < 0.35 ? tex.smoke : tex.orb);
        sp.anchor.set(0.5);
        sp.position.set(boulderContainer.x + (Math.random() - 0.5) * rockRadius, boulderContainer.y + (Math.random() - 0.5) * rockRadius);
        sp.tint = theme.sparkPalette[Math.floor(Math.random() * theme.sparkPalette.length)];
        sp.blendMode = theme.isDark ? PIXI.BLEND_MODES.NORMAL : PIXI.BLEND_MODES.ADD;
        const bs = 0.4 + Math.random() * 0.45;
        sp.scale.set(bs);
        addLayer.addChild(sp);
        trailParticles.push({ sprite: sp, age: 0, maxLife: 240 + Math.random() * 140, baseScale: bs });
      } else {
        if (!impactTriggered) {
          impactTriggered = true;
          boulderContainer.visible = false;
          groundShadow.visible = false;
          impactStar.visible = true;
          ForceScreenShake.trigger(5 + visualSil * 2.5, 280 + visualSil * 40);
          for (const sh of debris) {
            sh.gfx.visible = true;
            sh.gfx.position.set(targetCenter.x, targetCenter.y);
          }
          for (let i = 0; i < 24 + visualSil * 8; i++) {
            const ang = Math.random() * Math.PI * 2;
            const spd = 140 + Math.random() * (280 + visualSil * 70);
            const sp = new PIXI.Sprite(i % 2 === 0 ? tex.spark : tex.orb);
            sp.anchor.set(0.5);
            sp.position.set(targetCenter.x, targetCenter.y);
            sp.rotation = ang;
            sp.tint = theme.sparkPalette[i % theme.sparkPalette.length];
            sp.blendMode = PIXI.BLEND_MODES.ADD;
            const bs = 0.55 + Math.random() * 0.7;
            sp.scale.set(bs);
            addLayer.addChild(sp);
            trailParticles.push({
              sprite: sp, vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd, drag: 0.94,
              age: 0, maxLife: 380 + Math.random() * 260, baseScale: bs,
            });
          }
        }

        const ip = clampNumber((elapsed - impactTime) / 680, 0, 1);
        const ease = 1 - Math.pow(1 - ip, 3);
        const ringR = rockRadius * 0.6 + ease * (70 + visualSil * 32);
        if (theme.isDark) {
          shadowFxGfx.lineStyle(10 * (1 - ip), theme.coreColor, (1 - ip) * 0.85);
          shadowFxGfx.drawCircle(targetCenter.x, targetCenter.y, ringR);
        }
        glowFxGfx.lineStyle(5 * (1 - ip), theme.primaryColor, (1 - ip) * 0.95);
        glowFxGfx.drawCircle(targetCenter.x, targetCenter.y, ringR);
        glowFxGfx.lineStyle(2.2, theme.isDark ? theme.secondaryColor : theme.coreColor, (1 - ip) * 0.9);
        glowFxGfx.drawCircle(targetCenter.x, targetCenter.y, ringR * 0.72);

        impactStar.alpha = Math.max(0, 1 - ip * 2.4);
        impactStar.scale.set(1.2 + visualSil * 0.55 + ip * 1.4);
        impactStar.rotation += dtSec * 3.5;

        for (const sh of debris) {
          sh.age += dtMs;
          const sr = clampNumber(sh.age / sh.maxLife, 0, 1);
          sh.gfx.x += sh.vx * dtSec;
          sh.gfx.y += sh.vy * dtSec;
          sh.vx *= sh.drag;
          sh.vy *= sh.drag;
          sh.gfx.rotation += sh.vRot * dtSec;
          sh.gfx.alpha = 1 - sr * sr;
        }
      }

      for (const tp of trailParticles) {
        tp.age += dtMs;
        if (tp.age >= tp.maxLife) {
          tp.sprite.visible = false;
          continue;
        }
        const tr = tp.age / tp.maxLife;
        if (tp.vx !== undefined) {
          tp.sprite.x += tp.vx * dtSec;
          tp.sprite.y += tp.vy * dtSec;
          tp.vx *= tp.drag;
          tp.vy *= tp.drag;
        }
        tp.sprite.alpha = (1 - tr) * 0.92;
        tp.sprite.scale.set(tp.baseScale * (1 - tr * 0.45));
      }
    });
  }

  static #runLightningAnimation(root, tex, theme, caster, target) {
    const boltGfx = new PIXI.Graphics();
    boltGfx.blendMode = PIXI.BLEND_MODES.ADD;
    const darkBoltGfx = new PIXI.Graphics();
    root.addChild(darkBoltGfx, boltGfx);

    const impactFlare = new PIXI.Sprite(tex.star);
    impactFlare.anchor.set(0.5);
    impactFlare.blendMode = PIXI.BLEND_MODES.ADD;
    impactFlare.tint = theme.isDark ? theme.secondaryColor : theme.coreColor;
    impactFlare.position.set(target.x, target.y);
    root.addChild(impactFlare);

    const boltColor = theme.isDark ? 0xff2a2a : 0x60a5fa;
    const boltCore = theme.isDark ? 0xfecaca : 0xffffff;
    const dx = target.x - caster.x;
    const dy = target.y - caster.y;
    const dist = Math.hypot(dx, dy) || 1;
    let nextJitter = 0;
    let cachedBolts = [];

    ForceScreenShake.trigger(5.5, 320);

    this.#registerLoop(root, 680, (elapsed, dtSec) => {
      const p = elapsed / 680;
      const alpha = p < 0.72 ? 1.0 : (1 - p) / 0.28;
      if (elapsed >= nextJitter) {
        nextJitter = elapsed + 42;
        cachedBolts = [];
        for (let b = 0; b < 3; b++) {
          const pts = this.#generateBoltPoints(caster.x, caster.y, target.x, target.y, Math.min(46, dist * 0.16) * (b === 0 ? 1 : 1.35), 4);
          cachedBolts.push(pts);
        }
      }
      darkBoltGfx.clear();
      boltGfx.clear();
      for (const pts of cachedBolts) {
        if (theme.isDark) {
          darkBoltGfx.lineStyle(9, theme.coreColor, alpha * 0.65);
          this.#drawPolyline(darkBoltGfx, pts);
        }
        boltGfx.lineStyle(6, boltColor, alpha * 0.42);
        this.#drawPolyline(boltGfx, pts);
        boltGfx.lineStyle(2.4, boltColor, alpha * 0.92);
        this.#drawPolyline(boltGfx, pts);
        boltGfx.lineStyle(1.1, boltCore, alpha);
        this.#drawPolyline(boltGfx, pts);
      }
      impactFlare.alpha = alpha * (0.75 + Math.random() * 0.25);
      impactFlare.scale.set(0.9 + Math.random() * 0.75);
      impactFlare.rotation += dtSec * 8;
    });
  }

  static #runJumpAnimation(root, tex, theme, startPos, endPos) {
    const gfx = new PIXI.Graphics();
    gfx.blendMode = PIXI.BLEND_MODES.ADD;
    root.addChild(gfx);

    const trail = [];
    for (let i = 0; i < 28; i++) {
      const sp = new PIXI.Sprite(i % 4 === 0 ? tex.star : tex.orb);
      sp.anchor.set(0.5);
      sp.blendMode = PIXI.BLEND_MODES.ADD;
      sp.tint = theme.sparkPalette[i % theme.sparkPalette.length];
      sp.visible = false;
      root.addChild(sp);
      trail.push({ sprite: sp, t: i / 27 });
    }

    this.#registerLoop(root, 720, (elapsed) => {
      gfx.clear();
      const p = elapsed / 720;
      const midX = (startPos.x + endPos.x) * 0.5;
      const midY = (startPos.y + endPos.y) * 0.5 - Math.min(140, Math.hypot(endPos.x - startPos.x, endPos.y - startPos.y) * 0.45);
      const quad = (t) => {
        const inv = 1 - t;
        return {
          x: inv * inv * startPos.x + 2 * inv * t * midX + t * t * endPos.x,
          y: inv * inv * startPos.y + 2 * inv * t * midY + t * t * endPos.y,
        };
      };

      const head = Math.min(1, p * 1.45);
      gfx.lineStyle(5 * (1 - p), theme.primaryColor, (1 - p) * 0.8);
      for (let s = 0; s <= 24; s++) {
        const t = (s / 24) * head;
        const pt = quad(t);
        if (s === 0) gfx.moveTo(pt.x, pt.y);
        else gfx.lineTo(pt.x, pt.y);
      }

      const ringR = 12 + p * 68;
      gfx.lineStyle(3.2 * (1 - p), theme.secondaryColor, (1 - p) * 0.9);
      gfx.drawCircle(startPos.x, startPos.y, ringR * 0.8);
      if (p > 0.35) {
        const lp = (p - 0.35) / 0.65;
        gfx.lineStyle(4 * (1 - lp), theme.primaryColor, (1 - lp) * 0.95);
        gfx.drawCircle(endPos.x, endPos.y, 10 + lp * 78);
      }

      for (const tp of trail) {
        if (tp.t > head) {
          tp.sprite.visible = false;
          continue;
        }
        const pt = quad(tp.t);
        tp.sprite.visible = true;
        tp.sprite.position.set(pt.x, pt.y);
        const fade = clampNumber(1 - (head - tp.t) * 1.8, 0, 1) * (1 - p * 0.7);
        tp.sprite.alpha = fade;
        tp.sprite.scale.set(0.45 + fade * 0.6);
      }
    });
  }

  static #runSenseWaveAnimation(root, tex, theme, caster, extra = {}) {
    const maxRadius = Math.max(160, Number(extra.radiusPx) || 480);
    const gfx = new PIXI.Graphics();
    gfx.blendMode = PIXI.BLEND_MODES.ADD;
    root.addChild(gfx);

    const pulseColor = theme.isDark ? theme.primaryColor : 0x22d3ee;
    const coreColor = theme.isDark ? theme.secondaryColor : 0xecfeff;

    this.#registerLoop(root, 1150, (elapsed) => {
      gfx.clear();
      for (let w = 0; w < 2; w++) {
        const p = clampNumber((elapsed - w * 220) / 920, 0, 1);
        if (p <= 0 || p >= 1) continue;
        const ease = 1 - Math.pow(1 - p, 2.2);
        const r = 14 + ease * maxRadius;
        gfx.lineStyle(6 * (1 - p * 0.5), pulseColor, (1 - p) * 0.72);
        gfx.drawCircle(caster.x, caster.y, r);
        gfx.lineStyle(2, coreColor, (1 - p) * 0.92);
        gfx.drawCircle(caster.x, caster.y, r);
      }
    });
  }

  static #runSensePingsAnimation(root, tex, theme, _caster, extra = {}) {
    const durationMs = clampNumber((Number(extra.durationSec) || 6) * 1000, 1500, 30000);
    const pings = Array.isArray(extra.pings) ? extra.pings : [];
    if (!pings.length) {
      root.destroy({ children: true });
      return;
    }

    const gfx = new PIXI.Graphics();
    gfx.blendMode = PIXI.BLEND_MODES.ADD;
    root.addChild(gfx);

    const sprites = pings.map((pg) => {
      const sp = new PIXI.Sprite(tex.orb);
      sp.anchor.set(0.5);
      sp.position.set(pg.x, pg.y);
      sp.blendMode = PIXI.BLEND_MODES.ADD;
      sp.tint = pg.disposition === -1 ? 0xef4444 : pg.disposition === 1 ? 0x22c55e : 0x38bdf8;
      root.addChild(sp);
      return { pg, sp, color: sp.tint };
    });

    this.#registerLoop(root, durationMs, (elapsed) => {
      gfx.clear();
      const fadeOut = elapsed > durationMs - 900 ? clampNumber((durationMs - elapsed) / 900, 0, 1) : 1;
      for (const item of sprites) {
        const pulse = ((elapsed * 0.0014) % 1);
        const ringR = 16 + pulse * 44;
        gfx.lineStyle(2.8 * (1 - pulse), item.color, (1 - pulse) * 0.92 * fadeOut);
        gfx.drawCircle(item.pg.x, item.pg.y, ringR);
        gfx.lineStyle(1.4, 0xffffff, 0.55 * fadeOut);
        gfx.drawCircle(item.pg.x, item.pg.y, 12 + Math.sin(elapsed * 0.006) * 3);
        item.sp.alpha = (0.45 + 0.35 * Math.sin(elapsed * 0.008)) * fadeOut;
        item.sp.scale.set(0.85 + Math.sin(elapsed * 0.005) * 0.25);
      }
    });
  }

  static #runBeamAnimation(root, tex, theme, caster, target, extra = {}) {
    const color = extra.colorHex ?? (theme.isDark ? 0xdc2626 : 0x8b5cf6);
    const core = theme.isDark ? 0xfca5a5 : 0xf5f3ff;
    const dx = target.x - caster.x;
    const dy = target.y - caster.y;
    const ang = Math.atan2(dy, dx);
    const perpX = -Math.sin(ang);
    const perpY = Math.cos(ang);

    const under = new PIXI.Graphics();
    const glow = new PIXI.Graphics();
    glow.blendMode = PIXI.BLEND_MODES.ADD;
    root.addChild(under, glow);

    const orb = new PIXI.Sprite(tex.orb);
    orb.anchor.set(0.5);
    orb.blendMode = PIXI.BLEND_MODES.ADD;
    orb.tint = color;
    orb.position.set(target.x, target.y);
    root.addChild(orb);

    this.#registerLoop(root, 760, (elapsed) => {
      const p = elapsed / 760;
      const alpha = Math.sin(Math.min(1, p * 1.1) * Math.PI);
      under.clear();
      glow.clear();

      if (theme.isDark) {
        under.lineStyle(10 * alpha, theme.coreColor, alpha * 0.72);
        under.moveTo(caster.x, caster.y);
        under.lineTo(target.x, target.y);
      }
      glow.lineStyle(7 * alpha, color, alpha * 0.5);
      glow.moveTo(caster.x, caster.y);
      glow.lineTo(target.x, target.y);
      glow.lineStyle(2.2, core, alpha * 0.95);
      glow.moveTo(caster.x, caster.y);
      glow.lineTo(target.x, target.y);

      for (const sign of [-1, 1]) {
        glow.lineStyle(2.2, color, alpha * 0.85);
        for (let s = 0; s <= 22; s++) {
          const t = s / 22;
          const wave = Math.sin(t * Math.PI * 5 - elapsed * 0.018) * 14 * sign * Math.sin(t * Math.PI);
          const px = caster.x + dx * t + perpX * wave;
          const py = caster.y + dy * t + perpY * wave;
          if (s === 0) glow.moveTo(px, py); else glow.lineTo(px, py);
        }
      }

      glow.lineStyle(3 * (1 - p), color, (1 - p) * 0.9);
      glow.drawCircle(target.x, target.y, 16 + p * 48);
      orb.alpha = alpha * 0.9;
      orb.scale.set(1.0 + Math.sin(p * Math.PI) * 1.1);
    });
  }

  static #runMindAnimation(root, tex, theme, caster, target) {
    const gfx = new PIXI.Graphics();
    gfx.blendMode = PIXI.BLEND_MODES.ADD;
    root.addChild(gfx);

    const stars = [];
    for (let i = 0; i < 12; i++) {
      const sp = new PIXI.Sprite(tex.star);
      sp.anchor.set(0.5);
      sp.blendMode = PIXI.BLEND_MODES.ADD;
      sp.tint = theme.isDark ? theme.secondaryColor : 0xa5b4fc;
      root.addChild(sp);
      stars.push({ sp, angle: (i / 12) * Math.PI * 2, radius: 18 + Math.random() * 28 });
    }

    const color = theme.isDark ? theme.primaryColor : 0x818cf8;

    this.#registerLoop(root, 980, (elapsed) => {
      gfx.clear();
      const p = elapsed / 980;
      if (caster && target && (caster.x !== target.x || caster.y !== target.y) && p < 0.5) {
        const lp = p / 0.5;
        gfx.lineStyle(2.2, color, (1 - lp) * 0.72);
        gfx.moveTo(caster.x, caster.y);
        gfx.lineTo(target.x, target.y);
      }
      for (let r = 0; r < 3; r++) {
        const rp = clampNumber((elapsed - r * 140) / 680, 0, 1);
        if (rp <= 0 || rp >= 1) continue;
        gfx.lineStyle(3.2 * (1 - rp), color, (1 - rp) * 0.9);
        gfx.drawCircle(target.x, target.y, 12 + rp * 76);
      }
      for (const st of stars) {
        const ang = st.angle + elapsed * 0.004;
        const rad = st.radius + p * 34;
        st.sp.position.set(target.x + Math.cos(ang) * rad, target.y + Math.sin(ang) * rad);
        st.sp.alpha = Math.sin(p * Math.PI) * 0.9;
        st.sp.scale.set(0.35 + Math.sin(p * Math.PI) * 0.35);
      }
    });
  }

  static #runAuraAnimation(root, tex, theme, caster, targetStart, extra = {}) {
    const center = targetStart || caster;
    const color = extra.colorHex ?? theme.primaryColor;
    const gfx = new PIXI.Graphics();
    gfx.blendMode = PIXI.BLEND_MODES.ADD;
    root.addChild(gfx);

    const motes = [];
    for (let i = 0; i < 18; i++) {
      const sp = new PIXI.Sprite(i % 3 === 0 ? tex.star : tex.orb);
      sp.anchor.set(0.5);
      sp.blendMode = PIXI.BLEND_MODES.ADD;
      sp.tint = i % 2 === 0 ? color : theme.secondaryColor;
      root.addChild(sp);
      motes.push({
        sp,
        ang: (i / 18) * Math.PI * 2,
        rad: 14 + Math.random() * 28,
        speed: 0.002 + Math.random() * 0.003,
        rise: 28 + Math.random() * 44,
      });
    }

    this.#registerLoop(root, 960, (elapsed) => {
      gfx.clear();
      const p = elapsed / 960;
      const alpha = Math.sin(p * Math.PI);
      for (let w = 0; w < 2; w++) {
        const wp = clampNumber((elapsed - w * 180) / 720, 0, 1);
        if (wp <= 0 || wp >= 1) continue;
        gfx.lineStyle(4 * (1 - wp), color, (1 - wp) * 0.9);
        gfx.drawCircle(center.x, center.y, 16 + wp * 68);
      }
      for (const m of motes) {
        const a = m.ang + elapsed * m.speed;
        m.sp.position.set(center.x + Math.cos(a) * m.rad, center.y + Math.sin(a) * m.rad * 0.45 - p * m.rise);
        m.sp.alpha = alpha * 0.92;
        m.sp.scale.set(0.3 + alpha * 0.35);
      }
    });
  }
}
