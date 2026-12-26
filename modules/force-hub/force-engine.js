import { DicePoolFFG } from "../dice/pool.js";
import ForcePowerHelpers from "../helpers/forcepower-helpers.js";
import { FFG_RANGE_BANDS, MOVE_SILHOUETTE_TIERS } from "./force-catalog.js";
import { ActorTreeParser } from "./actor-tree-parser.js";
import { UserStateStore } from "./user-state-store.js";
import { ForceAudioFX } from "./force-sfx.js";
import { ForceParticleFX, getForceTheme } from "./force-vfx.js";
import { ForceReaction } from "./force-reaction.js";
import { ForceSaberReaction } from "./force-saber-reaction.js";

const SYSTEM_ID = "starwarsffg";

function esc(str = "") {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export class ForceEngine {
  static getForcePoolInfo(actor) {
    return ForcePowerHelpers.getForcePoolStatus(actor);
  }

  static getCasterToken(actor) {
    if (!canvas?.ready || !actor) return null;
    const controlled = canvas.tokens?.controlled?.find((t) => t.actor?.id === actor.id);
    if (controlled) return controlled;
    if (actor.token?.object) return actor.token.object;
    return canvas.tokens?.placeables?.find((t) => t.actor?.id === actor.id) ?? null;
  }

  static getTargetTokens() {
    return Array.from(game.user?.targets ?? []);
  }

  static getTokenCenter(token) {
    if (!token) return { x: 0, y: 0 };
    if (token.center) return { x: token.center.x, y: token.center.y };
    const w = token.w ?? (token.document?.width ?? 1) * (canvas?.grid?.size ?? 100);
    const h = token.h ?? (token.document?.height ?? 1) * (canvas?.grid?.size ?? 100);
    return { x: token.x + w * 0.5, y: token.y + h * 0.5 };
  }

  static measureGridDistance(tokenA, tokenB) {
    if (!tokenA || !tokenB || !canvas?.grid?.size) return 0;
    const a = this.getTokenCenter(tokenA);
    const b = this.getTokenCenter(tokenB);
    return Math.hypot(b.x - a.x, b.y - a.y) / canvas.grid.size;
  }

  static computeBaseDamage(actor, variant, config = {}) {
    if (!variant?.canDealDamage) return 0;
    const sil = Math.max(0, Number(config.strengthLevel ?? variant.defaultSilhouette ?? 0));
    const formula = variant.damageFormula || "fixed";
    if (formula === "silhouette10") {
      return sil <= 0 ? (MOVE_SILHOUETTE_TIERS[0]?.suggestedDamage ?? 5) : sil * 10;
    }
    if (formula === "willpower") {
      return Number(actor?.system?.characteristics?.Willpower?.value) || Number(variant.defaultBaseDamage) || 4;
    }
    if (formula === "intellect") {
      return Number(actor?.system?.characteristics?.Intellect?.value) || Number(variant.defaultBaseDamage) || 3;
    }
    return Number(config.baseDamage ?? variant.defaultBaseDamage ?? 0);
  }

  static computeWallSafeDestination(origin, desired) {
    try {
      const backend = CONFIG?.Canvas?.polygonBackends?.move;
      if (backend?.testCollision) {
        const hit = backend.testCollision(origin, desired, { mode: "closest", type: "move" });
        if (hit && typeof hit.x === "number" && typeof hit.y === "number") {
          const dx = origin.x - hit.x;
          const dy = origin.y - hit.y;
          const len = Math.hypot(dx, dy) || 1;
          const pad = Math.min(len * 0.5, (canvas?.grid?.size ?? 100) * 0.42);
          return { x: hit.x + (dx / len) * pad, y: hit.y + (dy / len) * pad, collided: true };
        }
      }
    } catch (_err) {
      // Fallback bez kolizji
    }
    return { x: desired.x, y: desired.y, collided: false };
  }

  static getSnappedTopLeft(token, centerPoint) {
    const gridSize = canvas?.grid?.size ?? 100;
    const halfW = (token.w ?? gridSize) * 0.5;
    const halfH = (token.h ?? gridSize) * 0.5;
    const rawTL = { x: centerPoint.x - halfW, y: centerPoint.y - halfH };
    try {
      if (canvas?.grid?.getSnappedPoint) {
        const snapped = canvas.grid.getSnappedPoint(rawTL, { mode: CONST.GRID_SNAPPING_MODES.TOP_LEFT_CORNER });
        if (snapped) return { x: snapped.x, y: snapped.y };
      }
    } catch (_err) {
      // Fallback do zaokrąglenia siatki
    }
    return {
      x: Math.round(rawTL.x / gridSize) * gridSize,
      y: Math.round(rawTL.y / gridSize) * gridSize,
    };
  }

  static pickJumpDestination(casterToken, maxGrids, theme) {
    return new Promise((resolve) => {
      if (!canvas?.ready || !canvas?.controls || !canvas?.stage) {
        resolve(null);
        return;
      }
      const gridSize = canvas.grid?.size ?? 100;
      const origin = this.getTokenCenter(casterToken);
      const maxPx = Math.max(1, maxGrids) * gridSize;

      const overlay = new PIXI.Container();
      overlay.eventMode = "none";
      const ring = new PIXI.Graphics();
      ring.beginFill(theme.primaryColor, 0.08);
      ring.lineStyle(3, theme.primaryColor, 0.85);
      ring.drawCircle(origin.x, origin.y, maxPx);
      ring.endFill();

      const cursorGfx = new PIXI.Graphics();
      overlay.addChild(ring, cursorGfx);
      canvas.controls.addChild(overlay);

      ui.notifications.info(`Force Leap: left-click landing square (max ${maxGrids} squares). Right-click / ESC = cancel.`);

      let finished = false;
      const finish = (result) => {
        if (finished) return;
        finished = true;
        canvas.stage.off("pointermove", onMove);
        canvas.stage.off("pointerdown", onDown);
        window.removeEventListener("keydown", onKey);
        if (!overlay.destroyed) overlay.destroy({ children: true });
        resolve(result);
      };

      const clampToRange = (pt) => {
        const dx = pt.x - origin.x;
        const dy = pt.y - origin.y;
        const d = Math.hypot(dx, dy);
        if (d <= maxPx) return pt;
        return { x: origin.x + (dx / d) * maxPx, y: origin.y + (dy / d) * maxPx };
      };

      const onMove = (ev) => {
        const world = ev.getLocalPosition(canvas.stage);
        const clamped = clampToRange(world);
        const tl = this.getSnappedTopLeft(casterToken, clamped);
        const w = casterToken.w ?? gridSize;
        const h = casterToken.h ?? gridSize;
        cursorGfx.clear();
        cursorGfx.lineStyle(2, theme.secondaryColor, 0.75);
        cursorGfx.moveTo(origin.x, origin.y);
        cursorGfx.lineTo(tl.x + w * 0.5, tl.y + h * 0.5);
        cursorGfx.beginFill(theme.primaryColor, 0.25);
        cursorGfx.drawRect(tl.x, tl.y, w, h);
        cursorGfx.endFill();
      };

      const onDown = (ev) => {
        if (ev.button === 2) {
          finish(null);
          return;
        }
        if (ev.button !== 0) return;
        const world = ev.getLocalPosition(canvas.stage);
        const clamped = clampToRange(world);
        const tl = this.getSnappedTopLeft(casterToken, clamped);
        const destCenter = { x: tl.x + (casterToken.w ?? gridSize) * 0.5, y: tl.y + (casterToken.h ?? gridSize) * 0.5 };
        finish({ tl, center: destCenter });
      };

      const onKey = (ev) => {
        if (ev.key === "Escape") finish(null);
      };

      canvas.stage.on("pointermove", onMove);
      canvas.stage.on("pointerdown", onDown);
      window.addEventListener("keydown", onKey);
    });
  }

  static async flipDestinyToDark() {
    const curLight = Number(game.settings.get(SYSTEM_ID, "dPoolLight")) || 0;
    const curDark = Number(game.settings.get(SYSTEM_ID, "dPoolDark")) || 0;
    if (curLight < 1) return false;

    if (game.user.isGM) {
      await game.settings.set(SYSTEM_ID, "dPoolLight", curLight - 1);
      await game.settings.set(SYSTEM_ID, "dPoolDark", curDark + 1);
      return true;
    }
    if (!game.users.activeGM) {
      ui.notifications.warn("A GM must be connected to flip a Destiny Point.");
      return false;
    }
    game.socket.emit("system.starwarsffg", {
      eventType: "forceHub",
      event: "flipDestiny",
    });
    return true;
  }

  static async promptDarkSideTemptation({ actor, variant, lightPips, darkPips, totalPipsNeeded, lightPool }) {
    const missing = Math.max(1, totalPipsNeeded - lightPips);
    const usable = Math.min(missing, darkPips);
    const canFlip = lightPool >= 1 && (game.user.isGM || Boolean(game.users.activeGM));

    return new Promise((resolve) => {
      const content = `
        <div class="fh-temptation-dialog">
          <div class="fh-tempt-header">
            <i class="fa-solid fa-bolt"></i>
            <span>Dark Side Temptation</span>
          </div>
          <p>Moc <b>${esc(variant.label)}</b> requires <b>${totalPipsNeeded}</b> Force pips, but only <b>${lightPips} ○</b> were rolled (dark available: <b>${darkPips} ●</b>).</p>
          <p class="fh-tempt-cost">
            Using <b>${usable} ●</b>: -1 Light Destiny Point (pool: ${lightPool}), <b>+${usable} Strain</b> and <b>+${usable} Conflict</b> for <b>${esc(actor.name)}</b>.
          </p>
        </div>
      `;

      const buttons = {
        dark: {
          icon: '<i class="fa-solid fa-bolt"></i>',
          label: `Use Dark Side (+${usable} ●)`,
          disabled: !canFlip,
          callback: () => resolve({ accept: true, darkUsed: usable }),
        },
        cancel: {
          icon: '<i class="fa-solid fa-xmark"></i>',
          label: "Decline",
          callback: () => resolve({ accept: false, darkUsed: 0 }),
        },
      };

      new Dialog(
        {
          title: "Dark Side Temptation",
          content,
          buttons,
          default: canFlip ? "dark" : "cancel",
          close: () => resolve({ accept: false, darkUsed: 0 }),
        },
        { classes: ["dialog", "starwarsffg", "fh-dark-dialog"] }
      ).render(true);
    });
  }

  static async applyDamageOrHeal(targetActor, amount, damageType = "wounds", pierce = 0) {
    if (!targetActor || amount <= 0) return { applied: 0, note: "" };
    const stats = targetActor.system?.stats ?? {};

    if (damageType === "heal-wounds") {
      if (!stats.wounds) return { applied: 0, note: "" };
      const cur = Number(stats.wounds.value) || 0;
      const next = Math.max(0, cur - amount);
      await targetActor.update({ "system.stats.wounds.value": next });
      return { applied: cur - next, note: `-${cur - next} Wounds` };
    }

    if (damageType === "heal-strain") {
      if (!stats.strain) return { applied: 0, note: "" };
      const cur = Number(stats.strain.value) || 0;
      const next = Math.max(0, cur - amount);
      await targetActor.update({ "system.stats.strain.value": next });
      return { applied: cur - next, note: `-${cur - next} Strain` };
    }

    if (damageType === "stun-strain") {
      const soak = Math.max(0, (Number(stats.soak?.value) || 0) - Math.max(0, Number(pierce) || 0));
      const dmg = Math.max(0, amount - soak);
      const hasStrainThreshold = Boolean(stats.strain) && (Number(stats.strain.max) || 0) > 0 && !["minion", "rival"].includes(targetActor.type);
      const soakInfo = soak > 0 ? ` (Soak ${soak})` : "";
      if (hasStrainThreshold) {
        const cur = Number(stats.strain.value) || 0;
        await targetActor.update({ "system.stats.strain.value": cur + dmg });
        return { applied: dmg, note: `+${dmg} Strain [Stun]${soakInfo}` };
      }
      if (!stats.wounds) return { applied: 0, note: "" };
      const cur = Number(stats.wounds.value) || 0;
      await targetActor.update({ "system.stats.wounds.value": cur + dmg });
      return { applied: dmg, note: `+${dmg} Wounds [Stun→Wounds]${soakInfo}` };
    }

    if (damageType === "strain") {
      if (!stats.strain) return { applied: 0, note: "" };
      const cur = Number(stats.strain.value) || 0;
      await targetActor.update({ "system.stats.strain.value": cur + amount });
      return { applied: amount, note: `+${amount} Strain` };
    }

    if (!stats.wounds) return { applied: 0, note: "" };
    const soak = damageType === "breach" ? 0 : Math.max(0, (Number(stats.soak?.value) || 0) - Math.max(0, Number(pierce) || 0));
    const dmg = Math.max(0, amount - soak);
    const cur = Number(stats.wounds.value) || 0;
    await targetActor.update({ "system.stats.wounds.value": cur + dmg });
    const soakInfo = damageType === "breach" ? " (ignores Soak)" : soak > 0 ? ` (Soak ${soak})` : "";
    return { applied: dmg, note: `+${dmg} Wounds${soakInfo}` };
  }

  static async resolveIncomingDamage({ attacker, attackerToken, targetToken, variant, amount, damageMode, pierce = 0, attackType = "other", rollMeta = {} }) {
    const targetActor = targetToken?.actor;
    if (!targetActor || amount <= 0) return [];
    const out = [];
    out.appliedDamage = 0;
    out.reflected = false;

    // 1. Protect (aktywna tarcza / reakcja Incidental)
    const reaction = await ForceReaction.checkAndPrompt({
      attacker,
      attackerToken,
      targetActor,
      targetToken,
      powerLabel: variant?.label || "Atak Mocy",
      variantEffectMode: variant?.effectMode || "damage",
      amount,
      damageMode,
      pierce,
    });

    if (reaction?.used) {
      if (reaction.reflected && reaction.reflectedDamage > 0) {
        out.reflected = true;
        out.push(`${targetToken.name}: Protect reduced to 0 and REFLECTED ${reaction.reflectedDamage} dmg!`);
        if (attacker) {
          const rRes = await this.applyDamageOrHeal(attacker, reaction.reflectedDamage, damageMode, pierce);
          if (rRes.note) out.push(`Reflected → ${attacker.name}: ${rRes.note}`);
        }
        return out;
      }
      out.push(`${targetToken.name}: Protect reduced damage (${amount} → ${reaction.reducedDamage}).`);
    }

    let finalAmt = reaction?.used ? reaction.reducedDamage : amount;

    // 2. Parry (melee) / Reflect (ranged) mieczem świetlnym — RAW przed Soak
    if (finalAmt > 0 && ["melee", "ranged"].includes(attackType)) {
      const saberRes = await ForceSaberReaction.checkAndPrompt({
        attacker,
        attackerToken,
        targetActor,
        targetToken,
        attackType,
        powerLabel: variant?.label || "Atak",
        amount: finalAmt,
        damageMode,
        rollMeta,
      });
      if (saberRes?.used) {
        out.push(`${targetToken.name}: ${saberRes.talentName} (${finalAmt} → ${saberRes.reducedDamage}).`);
        finalAmt = saberRes.reducedDamage;
        if (saberRes.triggeredImproved && saberRes.counterDamage > 0 && attacker) {
          const cRes = await this.applyDamageOrHeal(attacker, saberRes.counterDamage, saberRes.counterMode || damageMode, 0);
          if (cRes.note) out.push(`Improved ${saberRes.talentName} → ${attacker.name}: ${cRes.note}`);
        }
      }
    }

    // 3. Soak + aplikacja obrażeń
    if (finalAmt > 0) {
      const res = await this.applyDamageOrHeal(targetActor, finalAmt, damageMode, pierce);
      out.appliedDamage = Number(res.applied) || 0;
      if (res.note) out.push(`${targetToken.name}: ${res.note}`);
    } else if (reaction?.used || out.length > 0) {
      out.push(`${targetToken.name}: damage reduced to 0!`);
    }
    return out;
  }

  static broadcastFX(payload, localOnly = false) {
    ForceParticleFX.playEffect(payload);
    if (payload.soundKey) ForceAudioFX.play(payload.soundKey, payload.soundEvent || "success");
    if (!localOnly && game.socket) {
      game.socket.emit("system.starwarsffg", {
        eventType: "forceHub",
        event: "playFX",
        payload,
      });
    }
  }

  static async executeVariant(actor, variant, rawConfig = {}, { skipSave = false } = {}) {
    if (!actor || !variant) {
      ui.notifications.warn("Select a character and a Force power.");
      return null;
    }

    const gmOverride = game.user.isGM && Boolean(game.settings.get(SYSTEM_ID, "fhGmOverride"));
    const strictLocks = Boolean(game.settings.get(SYSTEM_ID, "fhStrictTreeLocks"));
    const cfg = {
      forceSide: rawConfig.forceSide || UserStateStore.getForceSide(actor),
      rangeBand: rawConfig.rangeBand || variant.baseRangeBand || "short",
      magnitude: Math.max(1, Number(rawConfig.magnitude) || 1),
      strengthLevel: Math.max(0, Number(rawConfig.strengthLevel ?? variant.defaultSilhouette ?? 0)),
      grids: Math.max(1, Number(rawConfig.grids ?? variant.defaultGrids ?? 3)),
      scaleMoveWithPips: rawConfig.scaleMoveWithPips !== false,
      autoScaleDamage: rawConfig.autoScaleDamage !== false,
      senseFilter: rawConfig.senseFilter || "all",
      senseDurationSec: Math.max(2, Number(rawConfig.senseDurationSec) || 6),
      rollDice: rawConfig.rollDice !== false,
      useDarkSide: Boolean(rawConfig.useDarkSide),
      requirePipBudget: rawConfig.requirePipBudget !== false,
      requireCheckSuccess: rawConfig.requireCheckSuccess !== false,
      manualPipDelta: Number(rawConfig.manualPipDelta) || 0,
      damageEnabled: rawConfig.damageEnabled ?? Boolean(variant.defaultDamageOn),
      baseDamage: rawConfig.baseDamage ?? this.computeBaseDamage(actor, variant, rawConfig),
      pierce: Math.max(0, Number(rawConfig.pierce) || 0),
      damageMode: rawConfig.damageMode || variant.defaultDamageType || "wounds",
      addSuccessToDamage: rawConfig.addSuccessToDamage !== false,
      addPipsToDamage: Boolean(rawConfig.addPipsToDamage),
      autoApplyDamage: Boolean(rawConfig.autoApplyDamage),
      applyBindStatus: rawConfig.applyBindStatus !== false,
    };

    if (!skipSave) {
      await UserStateStore.savePowerPrefs(variant.fullId, actor, cfg);
    }

    const budget = ActorTreeParser.calculatePipBudget(variant, cfg, { gmOverride, strictLocks });
    if (budget.hasAnyLock && strictLocks && !gmOverride) {
      ui.notifications.warn(`Missing required upgrades on the tree for "${variant.powerName}” (${budget.breakdownText}). Enable GM Override to bypass tree locks.`);
      return null;
    }

    const targets = this.getTargetTokens();
    if (variant.needsTarget && targets.length === 0) {
      ui.notifications.warn(`Moc „${variant.label}" requires a targeted token [T]!`);
      return null;
    }

    const casterToken = this.getCasterToken(actor);
    const casterCenter = casterToken ? this.getTokenCenter(casterToken) : null;

    let poolInfo = this.getForcePoolInfo(actor);
    if (cfg.rollDice && poolInfo.available <= 0) {
      ui.notifications.warn(`No available Force dice (Force Rating: ${poolInfo.max}, committed: ${poolInfo.committed}).`);
      return null;
    }

    let jumpDest = null;
    let activeSide = cfg.forceSide;
    const theme = getForceTheme(activeSide);

    if (variant.effectMode === "jump") {
      if (!casterToken) {
        ui.notifications.warn(`Could not find a token for "${actor.name}" on the active scene.`);
        return null;
      }
      const bandMaxGrids = FFG_RANGE_BANDS[cfg.rangeBand]?.grids ?? cfg.grids;
      const maxJumpGrids = Math.max(cfg.grids, bandMaxGrids);
      jumpDest = await this.pickJumpDestination(casterToken, maxJumpGrids, theme);
      if (!jumpDest) return null;
    }

    // --- 1. Rzut kośćmi FFG (native DicePoolFFG + RollFFG + Dice So Nice) ---
    let roll = null;
    let ffgRes = { success: 0, failure: 0, advantage: 0, threat: 0, triumph: 0, despair: 0, light: 0, dark: 0 };
    let hasSkillCheck = false;
    let darkUsed = 0;
    let diceAnimated3D = false;

    if (cfg.rollDice) {
      const skillKey = variant.defaultSkill || variant.tree?.linkedSkillOverride || "";
      const skill = skillKey ? actor.system?.skills?.[skillKey] : null;
      let difficulty = 0;
      if (variant.defaultDifficulty === "silhouette") {
        difficulty = Math.max(1, cfg.strengthLevel);
      } else {
        difficulty = Math.max(0, Number(variant.defaultDifficulty || variant.tree?.difficultyOverride || 0));
      }

      let poolObj = { force: poolInfo.available, difficulty };
      if (skill) {
        hasSkillCheck = true;
        const charVal = Number(actor.system?.characteristics?.[skill.characteristic]?.value) || 0;
        const rankVal = Number(skill.rank) || 0;
        poolObj = {
          ability: Math.max(charVal, rankVal),
          boost: Number(skill.boost) || 0,
          setback: Number(skill.setback) || 0,
          force: (Number(skill.force) || 0) + poolInfo.available,
          advantage: Number(skill.advantage) || 0,
          dark: Number(skill.dark) || 0,
          light: Number(skill.light) || 0,
          failure: Number(skill.failure) || 0,
          threat: Number(skill.threat) || 0,
          success: Number(skill.success) || 0,
          triumph: Number(skill.triumph) || 0,
          despair: Number(skill.despair) || 0,
          upgrades: Number(skill.upgrades) || 0,
          remsetback: Number(skill.remsetback) || 0,
          difficulty,
        };
      }

      const dicePool = new DicePoolFFG(poolObj);
      if (skill) {
        const charVal = Number(actor.system?.characteristics?.[skill.characteristic]?.value) || 0;
        const rankVal = Number(skill.rank) || 0;
        dicePool.upgrade(Math.min(charVal, rankVal) + (dicePool.upgrades || 0));
      }

      const oppKey = variant.opposedSkill || variant.tree?.opposedSkillOverride || "";
      if (oppKey && targets.length > 0) {
        const tActor = targets[0].actor;
        const tSkill = tActor?.system?.skills?.[oppKey];
        if (tSkill) {
          hasSkillCheck = true;
          const tChar = Number(tActor.system?.characteristics?.[tSkill.characteristic]?.value) || 0;
          const tRank = Number(tSkill.rank) || 0;
          dicePool.difficulty = Math.max(tChar, tRank);
          dicePool.challenge = 0;
          const upg = Math.min(tChar, tRank);
          if (upg > 0) dicePool.upgradeDifficulty(upg);
        }
      }

      const expr = dicePool.renderDiceExpression();
      const itemDoc = actor.items.get(variant.itemId) || null;
      roll = new game.ffg.RollFFG(expr, itemDoc || undefined, dicePool, variant.label);
      await roll.evaluate();

      if (game.dice3d?.showForRoll) {
        try {
          await game.dice3d.showForRoll(roll, game.user, true);
          diceAnimated3D = true;
        } catch (_e) {
          // Kontynuuj jeśli moduł kości 3D jest wyłączony
        }
      }

      ffgRes = roll.ffg || ffgRes;
      let totalPips = activeSide === "dark" ? ffgRes.dark + (cfg.useDarkSide ? ffgRes.light : 0) : ffgRes.light;

      // Dark Side Temptation (gdy brakuje białych ○, a wypadły czarne ●)
      if (activeSide === "light" && cfg.requirePipBudget && totalPips < budget.totalPips && ffgRes.dark > 0) {
        const lightPool = Number(game.settings.get(SYSTEM_ID, "dPoolLight")) || 0;
        if (cfg.useDarkSide) {
          darkUsed = Math.min(budget.totalPips - totalPips, ffgRes.dark);
        } else {
          const decision = await this.promptDarkSideTemptation({
            actor,
            variant,
            lightPips: totalPips,
            darkPips: ffgRes.dark,
            totalPipsNeeded: budget.totalPips,
            lightPool,
          });
          if (decision.accept) darkUsed = decision.darkUsed;
        }

        if (darkUsed > 0) {
          const flipped = await this.flipDestinyToDark();
          if (flipped) {
            totalPips += darkUsed;
            activeSide = "dark";
            const upd = {};
            if (actor.system?.stats?.strain) {
              upd["system.stats.strain.value"] = (Number(actor.system.stats.strain.value) || 0) + darkUsed;
            }
            if (actor.system?.stats?.conflict && typeof actor.system.stats.conflict === "object") {
              upd["system.stats.conflict.value"] = (Number(actor.system.stats.conflict.value) || 0) + darkUsed;
            } else if (typeof actor.system?.stats?.conflict === "number") {
              upd["system.stats.conflict"] = actor.system.stats.conflict + darkUsed;
            }
            if (Object.keys(upd).length > 0) await actor.update(upd);
          } else {
            darkUsed = 0;
          }
        }
      }

      // Weryfikacja budżetu oczek Mocy
      if (cfg.requirePipBudget && totalPips < budget.totalPips) {
        ForceAudioFX.play(variant.soundKey, "fail");
        await this.postChatCard({
          actor, variant, side: activeSide, roll, ffgRes, budget, darkUsed, diceAnimated3D,
          statusText: `Not enough Force pips (${totalPips} / ${budget.totalPips}). The power failed to activate.`,
          isSuccess: false, notes: [],
        });
        return { ok: false, reason: "pips", roll };
      }

      // Weryfikacja sukcesu testu (jeśli był rzut umiejętności)
      if (hasSkillCheck && cfg.requireCheckSuccess && ffgRes.success <= 0) {
        ForceAudioFX.play(variant.soundKey, "fail");
        await this.postChatCard({
          actor, variant, side: activeSide, roll, ffgRes, budget, darkUsed, diceAnimated3D,
          statusText: "Skill check failed.",
          isSuccess: false, notes: [],
        });
        return { ok: false, reason: "check", roll };
      }
    }

    // --- 2. Obliczanie skalowania ---
    const netSuccess = Math.max(0, Number(ffgRes.success) || 0);
    const totalAvailablePips = activeSide === "dark" ? (ffgRes.dark || 0) + (cfg.useDarkSide ? ffgRes.light || 0 : 0) : (ffgRes.light || 0) + darkUsed;
    const extraPips = Math.max(0, totalAvailablePips - budget.totalPips);
    const gridSize = canvas?.grid?.size ?? 100;
    const notes = [];

    let finalDamage = 0;
    if (cfg.damageEnabled && variant.canDealDamage) {
      const baseDmg = cfg.autoScaleDamage ? this.computeBaseDamage(actor, variant, cfg) : Number(cfg.baseDamage) || 0;
      const strengthBonus = variant.strengthMode === "bonus" ? cfg.strengthLevel : 0;
      finalDamage = baseDmg + strengthBonus;
      if (cfg.addSuccessToDamage && hasSkillCheck) finalDamage += netSuccess;
      if (cfg.addPipsToDamage) finalDamage += extraPips;
    }

    // --- 3. Efekty mapowe, VFX i SFX ---
    const effectTargets = targets.slice(0, Math.max(1, cfg.magnitude));

    if (variant.effectMode === "jump" && jumpDest && casterToken) {
      const startC = this.getTokenCenter(casterToken);
      await casterToken.document.update({ x: jumpDest.tl.x, y: jumpDest.tl.y });
      this.broadcastFX({
        type: "jump", side: activeSide, casterCenter: startC,
        targetStart: startC, targetEnd: jumpDest.center, soundKey: "jump",
      });
      notes.push(`Force Leap completed (${FFG_RANGE_BANDS[cfg.rangeBand]?.label ?? cfg.rangeBand}).`);
    } else if (variant.effectMode === "sense") {
      const rangeBand = FFG_RANGE_BANDS[cfg.rangeBand] ?? FFG_RANGE_BANDS.short;
      const maxGrids = rangeBand.grids;
      const radiusPx = maxGrids * gridSize;
      const detected = [];

      if (casterToken && canvas?.tokens?.placeables) {
        for (const tk of canvas.tokens.placeables) {
          if (tk.id === casterToken.id || !tk.actor) continue;
          const distG = this.measureGridDistance(casterToken, tk);
          if (distG > maxGrids + 0.5) continue;
          if (cfg.senseFilter === "hostile" && tk.document.disposition !== -1) continue;
          if (cfg.senseFilter === "friendly" && tk.document.disposition !== 1) continue;
          const c = this.getTokenCenter(tk);
          detected.push({ name: tk.name, x: c.x, y: c.y, disposition: tk.document.disposition, grids: Math.round(distG) });
        }
      }

      this.broadcastFX({
        type: "senseWave", side: activeSide, casterCenter: casterCenter || { x: 0, y: 0 },
        extra: { radiusPx }, soundKey: "sense",
      }, true);

      if (detected.length > 0) {
        ForceParticleFX.playEffect({
          type: "sensePings", side: activeSide, casterCenter: casterCenter || { x: 0, y: 0 },
          extra: { pings: detected, durationSec: cfg.senseDurationSec },
        });
        notes.push(`Lifeforms detected (${detected.length}): ${detected.map((d) => `${d.name} (${d.grids} sq.)`).join(", ")}.`);
      } else {
        notes.push("No lifeforms detected within scan range.");
      }
    } else if (variant.effectMode === "push" || variant.effectMode === "pull") {
      const isPush = variant.effectMode === "push";
      const moveGrids = cfg.grids + (cfg.scaleMoveWithPips ? extraPips : 0);
      for (const tk of effectTargets) {
        const tStart = this.getTokenCenter(tk);
        let tEnd = tStart;
        if (casterCenter) {
          const dx = isPush ? tStart.x - casterCenter.x : casterCenter.x - tStart.x;
          const dy = isPush ? tStart.y - casterCenter.y : casterCenter.y - tStart.y;
          const dist = Math.hypot(dx, dy) || 1;
          const maxPull = Math.max(0, dist - gridSize);
          const movePx = isPush ? moveGrids * gridSize : Math.min(moveGrids * gridSize, maxPull);
          const desired = { x: tStart.x + (dx / dist) * movePx, y: tStart.y + (dy / dist) * movePx };
          const safe = this.computeWallSafeDestination(tStart, desired);
          const tl = this.getSnappedTopLeft(tk, safe);
          tEnd = { x: tl.x + (tk.w ?? gridSize) * 0.5, y: tl.y + (tk.h ?? gridSize) * 0.5 };
          await tk.document.update({ x: tl.x, y: tl.y });
          notes.push(`${tk.name}: ${isPush ? "pushed" : "pulled"}${safe.collided ? " (wall impact!)" : ""}.`);
        }
        this.broadcastFX({
          type: isPush ? "push" : "pull", side: activeSide,
          casterCenter: casterCenter || tStart, targetStart: tStart, targetEnd: tEnd,
          soundKey: isPush ? "push" : "pull",
        });
        if (cfg.autoApplyDamage && finalDamage > 0 && tk.actor) {
          const dNotes = await this.resolveIncomingDamage({
            attacker: actor,
            attackerToken: casterToken,
            targetToken: tk,
            variant,
            amount: finalDamage,
            damageMode: cfg.damageMode,
            pierce: cfg.pierce,
            attackType: ["hurl", "damage"].includes(variant?.effectMode) && variant?.vfxType === "lightning" ? "ranged" : (variant?.effectMode === "hurl" ? "ranged" : "other"),
            rollMeta: { threat: Number(ffgRes.threat) || 0, despair: Number(ffgRes.despair) || 0 },
          });
          notes.push(...dNotes);
        }
      }
    } else if (variant.effectMode === "hurl") {
      for (let i = 0; i < effectTargets.length; i++) {
        const tk = effectTargets[i];
        const tCenter = this.getTokenCenter(tk);
        this.broadcastFX({
          type: "move", side: activeSide, casterCenter: casterCenter || tCenter,
          targetStart: tCenter, targetEnd: tCenter,
          extra: { silhouette: cfg.strengthLevel, targetIndex: i }, soundKey: "move",
        });
        if (i === 0) {
          setTimeout(() => ForceAudioFX.play("move", "impact"), 700);
        }
        if (cfg.autoApplyDamage && finalDamage > 0 && tk.actor) {
          const dNotes = await this.resolveIncomingDamage({
            attacker: actor,
            attackerToken: casterToken,
            targetToken: tk,
            variant,
            amount: finalDamage,
            damageMode: cfg.damageMode,
            pierce: cfg.pierce,
          });
          notes.push(...dNotes);
        }
      }
    } else if (variant.effectMode === "bind") {
      for (const tk of effectTargets) {
        const tCenter = this.getTokenCenter(tk);
        this.broadcastFX({
          type: "beam", side: activeSide, casterCenter: casterCenter || tCenter,
          targetStart: tCenter, targetEnd: tCenter, soundKey: "beam",
        });
        if (cfg.applyBindStatus && tk.actor?.toggleStatusEffect) {
          try {
            await tk.actor.toggleStatusEffect("starwarsffg-immobilized", { active: true });
            notes.push(`${tk.name}: applied Immobilized status.`);
          } catch (_e) {
            notes.push(`${tk.name}: restrained by the Force.`);
          }
        }
        if (cfg.autoApplyDamage && finalDamage > 0 && tk.actor) {
          const dNotes = await this.resolveIncomingDamage({
            attacker: actor,
            attackerToken: casterToken,
            targetToken: tk,
            variant,
            amount: finalDamage,
            damageMode: cfg.damageMode,
            pierce: cfg.pierce,
          });
          notes.push(...dNotes);
        }
      }
    } else if (variant.effectMode === "damage" || variant.effectMode === "heal") {
      const recipTargets = effectTargets.length > 0 ? effectTargets : casterToken ? [casterToken] : [];
      if (recipTargets.length > 0) {
        for (const tk of recipTargets) {
          const tCenter = this.getTokenCenter(tk);
          this.broadcastFX({
            type: variant.vfxType || (variant.effectMode === "heal" ? "aura" : "beam"),
            side: activeSide, casterCenter: casterCenter || tCenter,
            targetStart: tCenter, targetEnd: tCenter,
            soundKey: variant.soundKey || "aura",
          });
          if (cfg.autoApplyDamage && finalDamage > 0 && tk.actor) {
            const res = await this.applyDamageOrHeal(tk.actor, finalDamage, cfg.damageMode, cfg.pierce);
            if (res.note) notes.push(`${tk.name}: ${res.note}`);
          }
        }
      } else {
        this.broadcastFX({
          type: variant.vfxType || "aura", side: activeSide,
          casterCenter: casterCenter || { x: 0, y: 0 }, soundKey: variant.soundKey || "aura",
        });
        if (variant.effectMode === "heal" && cfg.autoApplyDamage && finalDamage > 0) {
          const res = await this.applyDamageOrHeal(actor, finalDamage, cfg.damageMode, 0);
          if (res.note) notes.push(`${actor.name}: ${res.note}`);
        }
      }
    } else {
      const targetCenter = effectTargets[0] ? this.getTokenCenter(effectTargets[0]) : casterCenter;
      this.broadcastFX({
        type: variant.vfxType || "aura", side: activeSide,
        casterCenter: casterCenter || targetCenter || { x: 0, y: 0 },
        targetStart: targetCenter || casterCenter || { x: 0, y: 0 },
        soundKey: variant.soundKey || "aura",
      });
      if (variant.variantId === "protect" || variant.fullId === "protect-unleash:protect") {
        const protectActors = effectTargets.length > 0
          ? effectTargets.map((t) => t.actor).filter(Boolean)
          : [actor];
        const pNotes = await ForceReaction.applyActiveProtect({
          sourceActor: actor,
          targetActors: protectActors,
          variant,
          side: activeSide,
          netSuccess,
          extraPips,
          threat: Number(ffgRes.threat) || 0,
          strengthLevel: cfg.strengthLevel,
        });
        notes.push(...pNotes);
      }
    }

    if (finalDamage > 0 && !cfg.autoApplyDamage) {
      const modeLabel = cfg.damageMode.startsWith("heal") ? "Healing" : cfg.damageMode === "strain" ? "Strain" : cfg.damageMode === "breach" ? "Damage (Breach)" : "Damage";
      notes.push(`${modeLabel}: ${finalDamage}${cfg.pierce > 0 ? ` (Pierce ${cfg.pierce})` : ""}`);
    }

    await this.postChatCard({
      actor, variant, side: activeSide, roll, ffgRes, budget, darkUsed, diceAnimated3D,
      statusText: `Activation succeeded (range: ${FFG_RANGE_BANDS[cfg.rangeBand]?.label ?? cfg.rangeBand}).`,
      isSuccess: true, notes,
    });

    return { ok: true, roll, finalDamage, notes, activeSide };
  }

  static async executeTalent(actor, talent, { spendStrain = true } = {}) {
    if (!actor || !talent) return;
    const strainCost = spendStrain ? Math.max(0, Number(talent.suggestedStrainCost) || 0) : 0;
    if (strainCost > 0 && actor.system?.stats?.strain) {
      const cur = Number(actor.system.stats.strain.value) || 0;
      await actor.update({ "system.stats.strain.value": cur + strainCost });
    }
    const side = UserStateStore.getForceSide(actor);
    const theme = getForceTheme(side);
    const casterToken = this.getCasterToken(actor);
    if (casterToken) {
      this.broadcastFX({
        type: "aura", side, casterCenter: this.getTokenCenter(casterToken), soundKey: "aura",
      });
    }

    const html = `
      <div class="fh-chat-card ${side === "dark" ? "is-dark" : "is-light"}" style="border-left-color:${theme.chatBorder}">
        <div class="fh-chat-head">
          <i class="fa-solid fa-sparkles"></i>
          <div>
            <div class="fh-chat-title">${esc(talent.name)}</div>
            <div class="fh-chat-sub">Force Talent • ${esc(talent.activation || "Active")}${strainCost > 0 ? ` • +${strainCost} Strain` : ""}</div>
          </div>
        </div>
        <div class="fh-chat-desc">${esc(talent.plainDesc || "")}</div>
      </div>
    `;

    await ChatMessage.create({
      user: game.user.id,
      speaker: ChatMessage.getSpeaker({ actor, token: casterToken?.document ?? actor.token }),
      content: html,
    });
  }

  static async postChatCard({ actor, variant, side, roll, ffgRes, budget, darkUsed, diceAnimated3D = false, statusText, isSuccess, notes = [] }) {
    const theme = getForceTheme(side);
    const syms = [];
    if (ffgRes.light > 0) syms.push(`<span class="fh-sym fh-sym-light">${ffgRes.light} ○</span>`);
    if (ffgRes.dark > 0) syms.push(`<span class="fh-sym fh-sym-dark">${ffgRes.dark} ●</span>`);
    if (ffgRes.success > 0) syms.push(`<span class="fh-sym fh-sym-ok">${ffgRes.success} Succ.</span>`);
    if (ffgRes.failure > 0) syms.push(`<span class="fh-sym fh-sym-fail">${ffgRes.failure} Fail.</span>`);
    if (ffgRes.advantage > 0) syms.push(`<span class="fh-sym fh-sym-adv">${ffgRes.advantage} Adv.</span>`);
    if (ffgRes.threat > 0) syms.push(`<span class="fh-sym fh-sym-thr">${ffgRes.threat} Thr.</span>`);
    if (ffgRes.triumph > 0) syms.push(`<span class="fh-sym fh-sym-tri">${ffgRes.triumph} Triumph</span>`);
    if (ffgRes.despair > 0) syms.push(`<span class="fh-sym fh-sym-des">${ffgRes.despair} Despair</span>`);

    const notesHtml = notes.length > 0
      ? `<ul class="fh-chat-notes">${notes.map((n) => `<li>${esc(n)}</li>`).join("")}</ul>`
      : "";
    const darkNote = darkUsed > 0
      ? `<div class="fh-chat-dark-note"><i class="fa-solid fa-bolt"></i> Used Dark Side (+${darkUsed} ●): -1 Light Destiny, +${darkUsed} Strain/Conflict</div>`
      : "";

    const content = `
      <div class="fh-chat-card ${side === "dark" ? "is-dark" : "is-light"} ${isSuccess ? "is-ok" : "is-fail"}" style="border-left-color:${theme.chatBorder}">
        <div class="fh-chat-head">
          <img class="fh-svg-chat" src="${esc(variant.macroImg || "systems/starwarsffg/images/force-hub/custom.svg")}" alt="" />
          <div>
            <div class="fh-chat-title">${esc(variant.label)}</div>
            <div class="fh-chat-sub">${esc(actor.name)} • ${esc(theme.shortLabel)} • Cost: ${budget.totalPips} pips</div>
          </div>
        </div>
        ${syms.length ? `<div class="fh-chat-symbols">${syms.join("")}</div>` : ""}
        <div class="fh-chat-status">${esc(statusText)}</div>
        ${darkNote}
        ${notesHtml}
        <div class="fh-chat-meta">${esc(budget.breakdownText)}</div>
      </div>
    `;

    const msgData = {
      user: game.user.id,
      speaker: ChatMessage.getSpeaker({ actor, token: this.getCasterToken(actor)?.document ?? actor.token }),
      content,
      flags: {
        starwarsffg: {
          forceHub: true,
          actorUuid: actor.uuid,
          variantId: variant.fullId,
        },
      },
    };
    if (roll) {
      msgData.rolls = [roll];
      if (diceAnimated3D) {
        msgData.sound = null;
        msgData.flags["dice-so-nice"] = { skip: true };
        msgData.flags["polyhedron-3d-dice"] = { skip: true };
      }
    }

    await ChatMessage.create(msgData);
  }
}
