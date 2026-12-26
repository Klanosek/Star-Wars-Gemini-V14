import { DicePoolFFG } from "../dice/pool.js";
import ForcePowerHelpers from "../helpers/forcepower-helpers.js";
import { ActorTreeParser } from "./actor-tree-parser.js";
import { UserStateStore } from "./user-state-store.js";
import { ForceAudioFX } from "./force-sfx.js";
import { ForceParticleFX } from "./force-vfx.js";
import { ForceCrits } from "./force-crits.js";

const SYSTEM_ID = "starwarsffg";

function esc(str = "") {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function getTokenCenter(token) {
  if (!token) return null;
  if (token.center) return { x: token.center.x, y: token.center.y };
  const gs = canvas?.grid?.size ?? 100;
  return { x: token.x + (token.w ?? gs) * 0.5, y: token.y + (token.h ?? gs) * 0.5 };
}

function extractWeaponQualities(weaponLike) {
  const mods = [
    ...(weaponLike?.system?.adjusteditemmodifier ?? []),
    ...(weaponLike?.system?.itemmodifier ?? []),
  ];
  let pierce = 0;
  let breach = false;
  for (const m of mods) {
    const n = String(m?.name || "").trim().toLowerCase();
    const rank = Math.max(1, Number(m?.system?.rank_current ?? m?.system?.rank) || 1);
    if (n === "pierce") pierce = Math.max(pierce, rank);
    if (n === "breach") breach = true;
  }
  const special = String(weaponLike?.system?.special?.value || "");
  if (!breach && /\bbreach\b/i.test(special)) breach = true;
  const pMatch = special.match(/\bpierce\s*(\d+)/i);
  if (pMatch) pierce = Math.max(pierce, Number(pMatch[1]) || 0);
  return { pierce, breach, damageMode: breach ? "breach" : "wounds" };
}

export class ForceReaction {
  static #pending = new Map();
  static #cleaning = false;
  static #pendingStun = new Map();

  static hasStunSetting(weaponLike) {
    if (!weaponLike || weaponLike.type !== "weapon") return false;
    const mods = [
      ...(weaponLike.system?.adjusteditemmodifier ?? []),
      ...(weaponLike.system?.itemmodifier ?? []),
    ];
    if (mods.some((m) => /^stun\s*setting$/i.test(String(m?.name || "").trim()))) return true;
    const special = String(weaponLike.system?.special?.value || "");
    return /\bstun\s*setting\b/i.test(special);
  }

  static setPendingStun(itemId, enabled) {
    if (!itemId) return;
    if (enabled) this.#pendingStun.set(itemId, { enabled: true, at: Date.now() });
    else this.#pendingStun.delete(itemId);
  }

  static consumePendingStun(itemId) {
    if (!itemId) return false;
    const entry = this.#pendingStun.get(itemId);
    this.#pendingStun.delete(itemId);
    if (!entry) return false;
    return entry.enabled && (Date.now() - entry.at < 120000);
  }

  static classifyWeaponAttackType(weaponLike) {
    const sk = String(weaponLike?.system?.skill?.value || "");
    if (["Brawl", "Melee", "Melee-Light", "Melee-Heavy", "Lightsaber"].includes(sk)) return "melee";
    if (["Ranged: Light", "Ranged: Heavy", "Ranged-Light", "Ranged-Heavy", "Ranged", "Gunnery"].includes(sk)) return "ranged";
    return "other";
  }

  static getActiveProtectEffect(actor) {
    if (!actor?.effects) return null;
    return actor.effects.find((e) => !e.disabled && Boolean(e.getFlag?.(SYSTEM_ID, "forceProtect"))) ?? null;
  }

  static async applyActiveProtect({
    sourceActor,
    targetActors = [],
    variant = null,
    side = "light",
    netSuccess = 0,
    extraPips = 0,
    threat = 0,
    strengthLevel = 0,
    reductionOverride = null,
    allAttacksOverride = null,
    hasMasteryOverride = null,
  }) {
    const targets = targetActors.filter(Boolean);
    if (!sourceActor || targets.length === 0) return [];

    const tree = variant?.tree ?? (() => {
      const pItem = sourceActor.items?.find((i) => i.type === "forcepower" && String(i.name || "").toLowerCase().includes("protect"));
      return pItem ? ActorTreeParser.parsePowerItem(pItem) : { ranks: { strength: 0, duration: 0, mastery: 0 }, combinedControlText: "" };
    })();

    const willpower = Number(sourceActor.system?.characteristics?.Willpower?.value) || 0;
    const strengthRank = Number(tree.ranks?.strength) || 0;
    const strengthBonus = Math.max(0, Number(strengthLevel) || 0) * strengthRank;
    const hasDuration = Number(tree.ranks?.duration) > 0;
    const allAttacks = allAttacksOverride !== null ? Boolean(allAttacksOverride) : (hasDuration && Number(threat) <= 0);
    const hasMastery = hasMasteryOverride !== null
      ? Boolean(hasMasteryOverride)
      : (Number(tree.ranks?.mastery) > 0 || /reflect|reduce.*to\s*0|initial attack/i.test(tree.combinedControlText || ""));
    const reduction = reductionOverride !== null
      ? Math.max(0, Number(reductionOverride) || 0)
      : Math.max(0, willpower + Math.max(0, Number(netSuccess) || 0) + strengthBonus);

    const combat = game.combat?.started ? game.combat : null;
    const appliedRound = combat ? Number(combat.round) || 0 : 0;
    const appliedTurn = combat ? Number(combat.turn) || 0 : 0;
    const tag = allAttacks ? "all attacks" : "1 hit";
    const effName = `Protect (-${reduction} dmg • ${tag})`;

    const notes = [];
    for (const target of targets) {
      const oldEffects = target.effects.filter((e) => Boolean(e.getFlag?.(SYSTEM_ID, "forceProtect")));
      if (oldEffects.length > 0) {
        await target.deleteEmbeddedDocuments("ActiveEffect", oldEffects.map((e) => e.id));
      }

      await target.createEmbeddedDocuments("ActiveEffect", [
        {
          name: effName,
          img: "systems/starwarsffg/images/force-hub/protect.svg",
          ...(typeof CONST.ACTIVE_EFFECT_SHOW_ICON?.ALWAYS === "number"
            ? { showIcon: CONST.ACTIVE_EFFECT_SHOW_ICON.ALWAYS }
            : {}),
          flags: {
            [SYSTEM_ID]: {
              forceProtect: {
                reduction,
                allAttacks,
                hasMastery,
                side: side === "dark" ? "dark" : "light",
                sourceActorId: sourceActor.id,
                sourceName: sourceActor.name,
                appliedRound,
                appliedTurn,
                hitsAbsorbed: 0,
              },
            },
          },
        },
      ]);

      notes.push(
        `${target.name}: active Protect barrier (-${reduction} dmg, ${tag}${hasMastery ? ", Mastery: Reflect" : ""}, until ${sourceActor.name}'s next turn).`
      );
    }

    return notes;
  }

  static async cleanupExpiredOnCombat(combat, changed) {
    if (!game.user.isGM || game.user.id !== game.users.activeGM?.id) return;
    if (!combat?.started || this.#cleaning) return;
    if (changed.turn === undefined && changed.round === undefined) return;

    const currentActorId = combat.combatant?.actorId;
    if (!currentActorId) return;

    this.#cleaning = true;
    try {
      const visited = new Set();
      const actors = [
        ...(game.actors?.contents ?? []),
        ...(canvas?.tokens?.placeables?.map((t) => t.actor).filter(Boolean) ?? []),
      ];

      for (const actor of actors) {
        const key = actor.uuid || actor.id;
        if (visited.has(key)) continue;
        visited.add(key);

        const toDelete = [];
        for (const eff of actor.effects ?? []) {
          const fp = eff.getFlag?.(SYSTEM_ID, "forceProtect");
          if (!fp || fp.sourceActorId !== currentActorId) continue;
          const round = Number(combat.round) || 0;
          const turn = Number(combat.turn) || 0;
          const passed = round > (Number(fp.appliedRound) || 0) ||
            (round === (Number(fp.appliedRound) || 0) && turn > (Number(fp.appliedTurn) || 0));
          if (passed && actor.effects.has(eff.id)) toDelete.push(eff.id);
        }
        if (toDelete.length > 0) {
          await actor.deleteEmbeddedDocuments("ActiveEffect", toDelete);
          ui.notifications.info(`Protect barrier on ${actor.name} expired (new turn).`);
        }
      }
    } finally {
      this.#cleaning = false;
    }
  }

  static inspectDefender(actor) {
    if (!actor?.items) return null;
    const item = actor.items.find((i) => {
      if (i.type !== "forcepower") return false;
      return String(i.name || "").toLowerCase().includes("protect");
    });
    if (!item) return null;

    const tree = ActorTreeParser.parsePowerItem(item);
    const controlText = tree.combinedControlText || "";
    const hasIncidental = /incidental|out[-\s]?of[-\s]?turn|maneuver/i.test(controlText);
    const hasDuration = Number(tree.ranks?.duration) > 0;
    const hasMastery = tree.ranks.mastery > 0 || /reflect|reduce.*to\s*0|initial attack/i.test(controlText);
    const strengthRank = Number(tree.ranks.strength) || 0;
    const willpower = Number(actor.system?.characteristics?.Willpower?.value) || 0;
    const pool = ForcePowerHelpers.getForcePoolStatus(actor);
    const forceSide = UserStateStore.getForceSide(actor);
    const isDarkUser = forceSide === "dark";

    return {
      itemId: item.id,
      itemName: item.name,
      hasProtect: true,
      hasIncidental,
      hasDuration,
      hasMastery,
      strengthRank,
      willpower,
      availableForce: pool.available,
      maxForce: pool.max,
      forceSide,
      isDarkUser,
    };
  }

  static isEligible(info) {
    if (!info?.hasProtect) return false;
    let mode = "incidental";
    try {
      mode = game.settings.get(SYSTEM_ID, "fhProtectReactionMode") || "incidental";
    } catch (_e) {
      mode = "incidental";
    }
    if (mode === "off") return false;
    if (mode === "any") return true;
    return Boolean(info.hasIncidental || info.hasMastery);
  }

  static pickResponderUser(targetActor) {
    const activePlayerOwner = (game.users?.contents ?? []).find(
      (u) => u.active && !u.isGM && targetActor?.testUserPermission?.(u, "OWNER")
    );
    if (activePlayerOwner) return activePlayerOwner;
    if (game.users?.activeGM) return game.users.activeGM;
    return game.user;
  }

  static #resolveActorFromIds(actorId, tokenId) {
    if (tokenId && canvas?.tokens?.get) {
      const tk = canvas.tokens.get(tokenId);
      if (tk?.actor) return { actor: tk.actor, token: tk };
    }
    const actor = actorId ? game.actors?.get(actorId) ?? null : null;
    const token = actor
      ? canvas?.tokens?.placeables?.find((t) => t.actor?.id === actor.id) ?? null
      : null;
    return { actor, token };
  }

  static #playProtectFX(defenderToken, attackerToken, side = "light", reflected = false, broadcast = true) {
    const isDark = side === "dark";
    const colorHex = isDark ? 0xdc2626 : 0x38bdf8;
    const defCenter = getTokenCenter(defenderToken);
    const atkCenter = getTokenCenter(attackerToken);

    if (defCenter) {
      ForceParticleFX.playEffect({ type: "aura", side, casterCenter: defCenter, targetStart: defCenter, extra: { colorHex } });
      ForceAudioFX.play("protect", "success");
      if (broadcast && game.socket) {
        game.socket.emit("system.starwarsffg", {
          eventType: "forceHub",
          event: "playFX",
          payload: { type: "aura", side, casterCenter: defCenter, targetStart: defCenter, extra: { colorHex } },
        });
      }
    }
    if (reflected && defCenter && atkCenter) {
      const beamColor = isDark ? 0xff2a2a : 0x38bdf8;
      ForceParticleFX.playEffect({ type: "beam", side, casterCenter: defCenter, targetStart: atkCenter, targetEnd: atkCenter, extra: { colorHex: beamColor } });
      ForceAudioFX.play("lightning", "success");
      if (broadcast && game.socket) {
        game.socket.emit("system.starwarsffg", {
          eventType: "forceHub",
          event: "playFX",
          payload: { type: "beam", side, casterCenter: defCenter, targetStart: atkCenter, targetEnd: atkCenter, extra: { colorHex: beamColor } },
        });
      }
    }
  }

  static async #flipDestiny(fromSide = "light") {
    const curLight = Number(game.settings.get(SYSTEM_ID, "dPoolLight")) || 0;
    const curDark = Number(game.settings.get(SYSTEM_ID, "dPoolDark")) || 0;
    const isDark = fromSide === "dark";
    if (isDark ? curDark < 1 : curLight < 1) return false;

    if (game.user.isGM) {
      if (isDark) {
        await game.settings.set(SYSTEM_ID, "dPoolDark", curDark - 1);
        await game.settings.set(SYSTEM_ID, "dPoolLight", curLight + 1);
      } else {
        await game.settings.set(SYSTEM_ID, "dPoolLight", curLight - 1);
        await game.settings.set(SYSTEM_ID, "dPoolDark", curDark + 1);
      }
      return true;
    }
    if (!game.users.activeGM) return false;
    game.socket.emit("system.starwarsffg", {
      eventType: "forceHub",
      event: "flipDestiny",
      from: isDark ? "dark" : "light",
    });
    return true;
  }

  /**
   * 1) Jeśli cel ma AKTYWNY efekt Protect z wcześniejszej tury -> absorbuje automatycznie bez popupu!
   * 2) W przeciwnym razie, jeśli ma Protect/Unleash (Incidental/Mastery) -> pyta o reakcję.
   */
  static async checkAndPrompt({
    attacker,
    attackerToken,
    targetActor,
    targetToken,
    powerLabel,
    variantEffectMode,
    amount,
    damageMode,
    pierce = 0,
  }) {
    if (!targetActor || amount <= 0) return { used: false, reducedDamage: amount, reduction: 0, reflected: false, reflectedDamage: 0 };
    if (damageMode === "heal-wounds" || damageMode === "heal-strain") {
      return { used: false, reducedDamage: amount, reduction: 0, reflected: false, reflectedDamage: 0 };
    }
    if (attacker?.id && targetActor.id === attacker.id) {
      return { used: false, reducedDamage: amount, reduction: 0, reflected: false, reflectedDamage: 0 };
    }

    // --- ŚCIEŻKA 1: Aktywna tarcza Protect (ActiveEffect z własnej tury!) ---
    const activeEff = this.getActiveProtectEffect(targetActor);
    if (activeEff) {
      const fp = activeEff.getFlag(SYSTEM_ID, "forceProtect") || {};
      const side = fp.side === "dark" ? "dark" : "light";
      const isDark = side === "dark";
      const reduction = Math.max(0, Number(fp.reduction) || 0);
      const reducedDamage = Math.max(0, amount - reduction);
      const reflected = Boolean(fp.hasMastery && reducedDamage === 0);
      const reflectedDamage = reflected ? amount : 0;
      const targetName = targetToken?.name || targetActor.name;
      const attackerName = attacker?.name || attackerToken?.name || "Attacker";

      this.#playProtectFX(targetToken, attackerToken, side, reflected, true);

      if (fp.allAttacks) {
        if (targetActor.effects.has(activeEff.id)) {
          const nextHits = (Number(fp.hitsAbsorbed) || 0) + 1;
          await activeEff.setFlag(SYSTEM_ID, "forceProtect", { ...fp, hitsAbsorbed: nextHits }).catch(() => {});
        }
      } else if (targetActor.effects.has(activeEff.id)) {
        await targetActor.deleteEmbeddedDocuments("ActiveEffect", [activeEff.id]);
      }

      const reflectHtml = reflected
        ? `<div class="fh-react-reflect-hit"><i class="fa-solid fa-arrows-rotate"></i> <b>REFLECTED (Mastery)!</b> ${reflectedDamage} dmg reflected back at ${esc(attackerName)}!</div>`
        : "";
      const sustainText = fp.allAttacks
        ? "Barrier remains active (Duration)."
        : "Single-hit Protect barrier consumed.";

      await ChatMessage.create({
        user: game.user.id,
        speaker: ChatMessage.getSpeaker({ actor: targetActor, token: targetToken?.document ?? targetActor.token }),
        content: `
          <div class="fh-chat-card ${isDark ? "is-dark" : "is-light"} fh-react-chat">
            <div class="fh-chat-head">
              <img class="fh-svg-chat" src="systems/starwarsffg/images/force-hub/protect.svg" alt="" />
              <div>
                <div class="fh-chat-title">Protect (Active Barrier) — ${esc(targetName)}</div>
                <div class="fh-chat-sub">${isDark ? "Dark Side" : "Light Side"} • Against: ${esc(attackerName)} (${esc(powerLabel || "Attack")})</div>
              </div>
            </div>
            <div class="fh-chat-status">${esc(sustainText)}</div>
            <div class="fh-react-math">Incoming: <b>${amount}</b> → Barrier: <b>-${reduction}</b> → Remaining: <b>${reducedDamage}</b></div>
            ${reflectHtml}
          </div>
        `,
        flags: { [SYSTEM_ID]: { forceHub: true, protectBarrier: true } },
      });

      return { used: true, fromActiveEffect: true, reduction, reducedDamage, reflected, reflectedDamage };
    }

    // --- ŚCIEŻKA 2: Brak aktywnej tarczy -> reakcja Incidental ---
    const info = this.inspectDefender(targetActor);
    if (!this.isEligible(info)) {
      return { used: false, reducedDamage: amount, reduction: 0, reflected: false, reflectedDamage: 0 };
    }

    const responder = this.pickResponderUser(targetActor);
    const payload = {
      requestId: foundry.utils.randomID(),
      requesterId: game.user.id,
      targetUserId: responder?.id ?? game.user.id,
      attackerActorId: attacker?.id ?? null,
      attackerTokenId: attackerToken?.id ?? null,
      attackerName: attacker?.name || attackerToken?.name || "Attacker",
      targetActorId: targetActor.id,
      targetTokenId: targetToken?.id ?? null,
      targetName: targetToken?.name || targetActor.name,
      powerLabel: powerLabel || "Attack",
      variantEffectMode: variantEffectMode || "damage",
      amount: Number(amount) || 0,
      damageMode: damageMode || "wounds",
      pierce: Number(pierce) || 0,
      info,
    };

    if (!responder || responder.id === game.user.id || !game.socket) {
      return this.showReactionDialog(payload);
    }

    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        if (this.#pending.has(payload.requestId)) {
          this.#pending.delete(payload.requestId);
          ui.notifications.warn(`Protect reaction timed out for ${payload.targetName} (60s).`);
          resolve({ used: false, reducedDamage: payload.amount, reduction: 0, reflected: false, reflectedDamage: 0 });
        }
      }, 60000);

      this.#pending.set(payload.requestId, (result) => {
        clearTimeout(timer);
        resolve(result);
      });

      game.socket.emit("system.starwarsffg", {
        eventType: "forceHub",
        event: "protectRequest",
        payload,
      });
    });
  }

  static async handleSocketMessage(data) {
    if (data.event === "protectRequest" && data.payload?.targetUserId === game.user.id) {
      const result = await this.showReactionDialog(data.payload);
      game.socket.emit("system.starwarsffg", {
        eventType: "forceHub",
        event: "protectResponse",
        requestId: data.payload.requestId,
        requesterId: data.payload.requesterId,
        result,
      });
      return true;
    }
    if (data.event === "protectResponse" && data.requesterId === game.user.id) {
      const cb = this.#pending.get(data.requestId);
      if (cb) {
        this.#pending.delete(data.requestId);
        cb(data.result || { used: false, reducedDamage: 0, reduction: 0, reflected: false, reflectedDamage: 0 });
      }
      return true;
    }
    return false;
  }

  static async showReactionDialog(payload) {
    const { info, targetName, attackerName, powerLabel, variantEffectMode, amount, damageMode } = payload;
    const isDark = Boolean(info.isDarkUser);
    const side = isDark ? "dark" : "light";
    const lightPool = Number(game.settings.get(SYSTEM_ID, "dPoolLight")) || 0;
    const darkPool = Number(game.settings.get(SYSTEM_ID, "dPoolDark")) || 0;
    const ownPool = isDark ? darkPool : lightPool;
    const destinyLabel = isDark ? "Dark Destiny" : "Light Destiny";
    const primaryPip = isDark ? "●" : "○";
    const oppositeLabel = isDark ? "light pips ○ (Light Side)" : "dark pips ● (Dark Side)";

    const isPhysical = variantEffectMode === "hurl";
    const dmgLabel = damageMode === "strain" ? "Strain" : damageMode === "breach" ? "Wounds (Breach)" : "Wounds";
    const canSpendDestiny = ownPool >= 1 && (game.user.isGM || Boolean(game.users.activeGM));

    const badges = [
      `<span class="fh-react-badge ${isDark ? "is-darkside" : "is-lightside"}"><i class="fa-solid ${isDark ? "fa-moon" : "fa-sun"}"></i> ${isDark ? "Dark Side (●)" : "Light Side (○)"}</span>`,
      info.hasIncidental
        ? '<span class="fh-react-badge is-ok"><i class="fa-solid fa-bolt"></i> Control: Incidental</span>'
        : '<span class="fh-react-badge is-warn">No Control: Incidental</span>',
      info.hasDuration
        ? '<span class="fh-react-badge is-ok"><i class="fa-solid fa-hourglass-half"></i> Duration</span>'
        : "",
      info.hasMastery
        ? '<span class="fh-react-badge is-mastery"><i class="fa-solid fa-shield-halved"></i> Mastery: Reflect</span>'
        : "",
      `<span class="fh-react-badge">Willpower: ${info.willpower}</span>`,
      info.strengthRank > 0 ? `<span class="fh-react-badge">Strength: +${info.strengthRank}/${primaryPip}</span>` : "",
      `<span class="fh-react-badge ${info.availableForce <= 0 ? "is-danger" : ""}">Free Force dice: ${info.availableForce}</span>`,
    ].filter(Boolean).join("");

    const content = `
      <div class="fh-react-dialog ${isDark ? "is-dark" : ""}">
        <div class="fh-react-head">
          <img class="fh-svg-chat" src="systems/starwarsffg/images/force-hub/protect.svg" alt="" />
          <div>
            <div class="fh-react-title">Protect Reaction (Incidental): ${esc(targetName)}</div>
            <div class="fh-react-sub">Attack: <b>${esc(attackerName)}</b> — ${esc(powerLabel)}</div>
          </div>
        </div>

        <div class="fh-react-incoming">
          <span>Incoming damage:</span>
          <b>${amount} ${esc(dmgLabel)}</b>
        </div>

        <div class="fh-react-badges">${badges}</div>

        ${info.availableForce <= 0 ? '<div class="fh-react-note fh-react-note-err"><i class="fa-solid fa-triangle-exclamation"></i> No available Force dice (Force Rating = 0 or all committed) — Protect check unavailable.</div>' : ""}
        ${isPhysical ? '<div class="fh-react-note"><i class="fa-solid fa-circle-info"></i> RAW Note: Protect reduces energy damage by default; GM may allow it against kinetic attacks.</div>' : ""}
        ${isDark && info.hasMastery ? '<div class="fh-react-note"><i class="fa-solid fa-circle-info"></i> RAW Note: Mastery (Reflect) is written for Light Side users — enabled as a Sith/GM option.</div>' : ""}

        <div class="fh-react-options">
          <label class="fh-react-check">
            <input type="checkbox" name="spendDestiny" ${info.hasIncidental && canSpendDestiny ? "checked" : ""} ${canSpendDestiny ? "" : "disabled"} />
            <span>Spend 1 ${destinyLabel} Point (Incidental; pool: ${ownPool})</span>
          </label>
          <label class="fh-react-check">
            <input type="checkbox" name="allowOppositePips" />
            <span>Also allow ${oppositeLabel}</span>
          </label>
          ${info.hasMastery ? `
            <label class="fh-react-check fh-react-reflect">
              <input type="checkbox" name="tryReflect" checked />
              <span><b>Mastery: Reflect</b> — if reduced to 0, reflect ${amount} dmg back at the attacker!</span>
            </label>
          ` : ""}
        </div>
      </div>
    `;

    const choice = await new Promise((resolve) => {
      let done = false;
      const finish = (val) => {
        if (done) return;
        done = true;
        resolve(val);
      };

      const readOpts = (html) => ({
        spendDestiny: Boolean(html.find('[name="spendDestiny"]')[0]?.checked),
        allowOppositePips: Boolean(html.find('[name="allowOppositePips"]')[0]?.checked),
        tryReflect: Boolean(html.find('[name="tryReflect"]')[0]?.checked),
      });

      new Dialog(
        {
          title: `Protect Reaction — ${targetName}`,
          content,
          buttons: {
            roll: {
              icon: '<i class="fa-solid fa-shield-halved"></i>',
              label: "Roll Protect",
              disabled: info.availableForce <= 0,
              callback: (html) => finish({ action: "roll", ...readOpts(html) }),
            },
            skip: {
              icon: '<i class="fa-solid fa-xmark"></i>',
              label: "Take Damage",
              callback: () => finish({ action: "skip" }),
            },
          },
          default: info.availableForce > 0 ? "roll" : "skip",
          close: () => finish({ action: "skip" }),
        },
        { classes: ["dialog", "starwarsffg", "fh-react-dialog-win"] }
      ).render(true);
    });

    if (!choice || choice.action === "skip") {
      return { used: false, reducedDamage: amount, reduction: 0, reflected: false, reflectedDamage: 0 };
    }

    const { actor: targetActor, token: targetToken } = this.#resolveActorFromIds(payload.targetActorId, payload.targetTokenId);
    const { token: attackerToken } = this.#resolveActorFromIds(payload.attackerActorId, payload.attackerTokenId);

    if (choice.spendDestiny) {
      await this.#flipDestiny(side);
    }

    const disc = targetActor?.system?.skills?.Discipline;
    const charVal = disc ? Number(targetActor.system?.characteristics?.[disc.characteristic]?.value) || 0 : 0;
    const rankVal = disc ? Number(disc.rank) || 0 : 0;
    const poolObj = disc
      ? {
          ability: Math.max(charVal, rankVal),
          boost: Number(disc.boost) || 0,
          setback: Number(disc.setback) || 0,
          force: (Number(disc.force) || 0) + info.availableForce,
          difficulty: 2,
        }
      : { force: info.availableForce, difficulty: 2 };

    const dicePool = new DicePoolFFG(poolObj);
    if (disc) dicePool.upgrade(Math.min(charVal, rankVal) + (Number(disc.upgrades) || 0));

    const itemDoc = targetActor?.items?.get(info.itemId);
    const roll = new game.ffg.RollFFG(dicePool.renderDiceExpression(), itemDoc || undefined, dicePool, "Protect (Reaction)");
    await roll.evaluate();

    let diceAnimated3D = false;
    if (game.dice3d?.showForRoll) {
      try {
        await game.dice3d.showForRoll(roll, game.user, true);
        diceAnimated3D = true;
      } catch (_e) {
        // Dice So Nice wyłączone
      }
    }

    const ffg = roll.ffg || { success: 0, threat: 0, light: 0, dark: 0 };
    const primaryCount = isDark ? (Number(ffg.dark) || 0) : (Number(ffg.light) || 0);
    const oppositeCount = isDark ? (Number(ffg.light) || 0) : (Number(ffg.dark) || 0);
    const availablePips = primaryCount + (choice.allowOppositePips ? oppositeCount : 0);
    const netSuccess = Math.max(0, Number(ffg.success) || 0);
    const netThreat = Math.max(0, Number(ffg.threat) || 0);

    let success = true;
    let reduction = 0;
    let pipsSpent = 0;
    let detailText = "";
    let persistedNote = "";

    if (netSuccess <= 0 || availablePips < 1) {
      success = false;
      detailText = netSuccess <= 0
        ? "Discipline check failed — Protect barrier failed."
        : `Not enough Force pips (${availablePips}${primaryPip}/1) — Protect barrier failed.`;
    } else {
      pipsSpent = availablePips;
      const reserveForReflect = choice.tryReflect && info.hasMastery && availablePips >= 2 ? 1 : 0;
      const extraStrengthPips = Math.max(0, availablePips - 1 - reserveForReflect);
      const strengthBonus = extraStrengthPips * info.strengthRank;
      reduction = info.willpower + netSuccess + strengthBonus;
      detailText = `Willpower ${info.willpower} + ${netSuccess} succ.${strengthBonus > 0 ? ` + ${strengthBonus} (Strength)` : ""}`;

      // Jeśli ma Duration i nie wypadły Zagrożenia (Threat), tarcza zostaje aktywna na resztę rundy!
      if (info.hasDuration && netThreat <= 0 && targetActor) {
        await this.applyActiveProtect({
          sourceActor: targetActor,
          targetActors: [targetActor],
          side,
          reductionOverride: reduction,
          allAttacksOverride: true,
          hasMasteryOverride: Boolean(info.hasMastery && choice.tryReflect),
        });
        persistedNote = " (Duration: barrier stays active until next turn!)";
      }
    }

    const reducedDamage = Math.max(0, amount - reduction);
    const reflected = Boolean(success && choice.tryReflect && info.hasMastery && reducedDamage === 0);
    const reflectedDamage = reflected ? amount : 0;

    if (success) {
      this.#playProtectFX(targetToken, attackerToken, side, reflected, true);
    } else {
      ForceAudioFX.play("protect", "fail");
    }

    const reflectHtml = reflected
      ? `<div class="fh-react-reflect-hit"><i class="fa-solid fa-arrows-rotate"></i> <b>REFLECTED (Mastery)!</b> ${reflectedDamage} dmg reflected back at ${esc(attackerName)}!</div>`
      : "";
    const destinyHtml = choice.spendDestiny ? ` • -1 ${destinyLabel}` : "";

    const msgData = {
      user: game.user.id,
      speaker: ChatMessage.getSpeaker({ actor: targetActor, token: targetToken?.document ?? targetActor?.token }),
      content: `
        <div class="fh-chat-card ${isDark ? "is-dark" : "is-light"} fh-react-chat">
          <div class="fh-chat-head">
            <img class="fh-svg-chat" src="systems/starwarsffg/images/force-hub/protect.svg" alt="" />
            <div>
              <div class="fh-chat-title">Protect (Reaction) — ${esc(targetName)}</div>
              <div class="fh-chat-sub">${isDark ? "Dark Side" : "Light Side"} • Against: ${esc(attackerName)} (${esc(powerLabel)})${destinyHtml}</div>
            </div>
          </div>
          <div class="fh-chat-status">${esc(detailText)}${esc(persistedNote)}</div>
          <div class="fh-react-math">Incoming: <b>${amount}</b> → Reduction: <b>-${reduction}</b> → Remaining: <b>${reducedDamage}</b></div>
          ${reflectHtml}
        </div>
      `,
      rolls: [roll],
      flags: { [SYSTEM_ID]: { forceHub: true, protectReaction: true } },
    };
    if (diceAnimated3D) {
      msgData.sound = null;
      msgData.flags["dice-so-nice"] = { skip: true };
      msgData.flags["polyhedron-3d-dice"] = { skip: true };
    }

    await ChatMessage.create(msgData);

    return { used: success, reduction, reducedDamage, reflected, reflectedDamage, pipsSpent, spentDestiny: choice.spendDestiny };
  }

  static captureTargetsOnMessage(message) {
    try {
      const roll = message?.rolls?.[0];
      if (!roll?.ffg) return;
      if (roll.data?.type !== "weapon") return;
      const update = {};
      const ids = Array.from(game.user?.targets ?? []).map((t) => t.id).filter(Boolean);
      if (ids.length) update["flags.starwarsffg.forceHubTargets"] = ids;
      const itemId = roll.data?._id || roll.data?.id || (message.getFlag(SYSTEM_ID, "itemUuid") || "").split(".").pop();
      if (itemId && this.consumePendingStun(itemId)) {
        update["flags.starwarsffg.stunSetting"] = true;
      }
      if (Object.keys(update).length > 0) message.updateSource(update);
    } catch (_e) {
      // Ignoruj
    }
  }

  static enhanceWeaponChatMessage(message, html) {
    const root = html instanceof HTMLElement ? html : html?.[0];
    if (!root) return;
    if (message.getFlag(SYSTEM_ID, "forceHub")) return;

    const roll = message?.rolls?.[0];
    if (!roll?.ffg || Number(roll.ffg.success) <= 0) return;

    const itemUuid = message.getFlag(SYSTEM_ID, "itemUuid");
    const syncItem = itemUuid && typeof fromUuidSync === "function" ? fromUuidSync(itemUuid) : null;
    const weapon = syncItem?.type === "weapon" ? syncItem : (roll.data?.type === "weapon" ? roll.data : null);
    if (!weapon) return;

    const baseDmg = Number(weapon.system?.damage?.adjusted ?? weapon.system?.damage?.value) || 0;
    const totalDmg = baseDmg + Math.max(0, Number(roll.ffg.success) || 0);
    if (totalDmg <= 0) return;

    const { pierce, breach, damageMode: baseDamageMode } = extractWeaponQualities(weapon);
    const isStunSetting = Boolean(message.getFlag(SYSTEM_ID, "stunSetting"));
    const damageMode = isStunSetting ? "stun-strain" : baseDamageMode;
    const attackType = this.classifyWeaponAttackType(weapon);
    const rollMeta = {
      threat: Math.max(0, Number(roll.ffg.threat) || 0),
      despair: Math.max(0, Number(roll.ffg.despair) || 0),
      weaponName: weapon.name,
    };
    const savedTargetIds = message.getFlag(SYSTEM_ID, "forceHubTargets") || [];

    const resolveTargets = () => {
      const live = Array.from(game.user?.targets ?? []);
      if (live.length > 0) return live;
      return savedTargetIds.map((id) => canvas?.tokens?.get?.(id)).filter(Boolean);
    };

    if (!game.user.isGM && !message.isAuthor) return;

    const msgContent = root.querySelector(".message-content");
    if (!msgContent || msgContent.querySelector(".fh-wpn-dmg-bar")) return;

    const targets = resolveTargets();
    const targetNames = targets.length > 0 ? targets.map((t) => t.name).join(", ") : "target [T]";
    const qualText = isStunSetting
      ? ` (Stun Setting${pierce > 0 ? `, Pierce ${pierce}` : ""})`
      : (breach ? " (Breach)" : pierce > 0 ? ` (Pierce ${pierce})` : "");
    const resolvedNotes = message.getFlag(SYSTEM_ID, "weaponDamageNotes");

    const critOffer = message.getFlag(SYSTEM_ID, "critOffer");
    let critHtml = "";
    if (resolvedNotes && critOffer) {
      if (critOffer.rolled) {
        critHtml = `<div class="fh-crit-done"><i class="fa-solid fa-skull"></i> ${esc(critOffer.summary || "Critical Injury resolved.")}</div>`;
      } else if (critOffer.ready && Array.isArray(critOffer.targets) && critOffer.targets.length > 0) {
        const tgt = critOffer.targets[0];
        const liveTk = canvas?.tokens?.get?.(tgt.id);
        const existingCrits = liveTk?.actor ? ForceCrits.getExistingCritCount(liveTk.actor) : 0;
        const trigParts = [];
        if (critOffer.triumph > 0) trigParts.push(`${critOffer.triumph} Triumph`);
        if (critOffer.advantage >= critOffer.critRating) trigParts.push(`${critOffer.advantage}/${critOffer.critRating} Adv`);
        const baseMod = existingCrits * 10 + (Number(critOffer.vicious) || 0) * 10;
        const maxExtra = Math.max(0, (Number(critOffer.maxTriggers) || 1) - 1);
        const extraOpts = maxExtra > 0
          ? `<select class="fh-crit-extra" title="Extra crit activations (+10 each)">
              ${Array.from({ length: maxExtra + 1 }, (_, i) => `<option value="${i * 10}">+${i * 10}</option>`).join("")}
            </select>`
          : "";
        critHtml = `
          <div class="fh-crit-bar">
            <div class="fh-crit-info">
              <i class="fa-solid fa-skull-crossbones"></i>
              <span>Critical Injury available! (${esc(trigParts.join(" + "))}${baseMod > 0 ? ` • mod: +${baseMod}` : ""})</span>
            </div>
            <div class="fh-crit-actions">
              ${extraOpts}
              <button type="button" class="fh-crit-roll-btn" title="Roll d100 on the FFG Critical Injury table and add it to the target">
                <i class="fa-solid fa-dice-d20"></i> Trigger Crit (d100) → ${esc(tgt.name)}
              </button>
            </div>
          </div>
        `;
      } else if (critOffer.reason === "zero-damage") {
        critHtml = `<div class="fh-crit-blocked"><i class="fa-solid fa-shield"></i> Crit unavailable — attack dealt no damage (reduced to 0).</div>`;
      }
    }

    const bar = document.createElement("div");
    bar.className = "fh-wpn-dmg-bar";
    bar.innerHTML = (resolvedNotes
      ? `<div class="fh-wpn-done"><i class="fa-solid fa-check-circle"></i> ${esc(resolvedNotes)}</div>`
      : `<button type="button" class="fh-wpn-apply-btn ${isStunSetting ? "is-stun" : ""}" title="Applies damage after Protect, Parry/Reflect, and Soak">
          <i class="fa-solid ${isStunSetting ? "fa-bolt" : "fa-crosshairs"}"></i> Deal ${totalDmg} ${isStunSetting ? "STRAIN" : "dmg"}${qualText} → ${esc(targetNames)}
        </button>`) + critHtml;

    msgContent.appendChild(bar);

    if (!root.dataset.fhWpnBound) {
      root.dataset.fhWpnBound = "1";
      root.addEventListener("click", async (ev) => {
        const critBtn = ev.target.closest(".fh-crit-roll-btn");
        if (critBtn && !critBtn.disabled) {
          ev.preventDefault();
          ev.stopPropagation();
          critBtn.disabled = true;
          try {
            const offer = message.getFlag(SYSTEM_ID, "critOffer");
            if (!offer?.ready || offer.rolled) return;
            const tgtInfo = offer.targets?.[0];
            const tk = tgtInfo?.id ? canvas?.tokens?.get?.(tgtInfo.id) : null;
            const targetActor = tk?.actor ?? null;
            const attackerUuid = message.getFlag(SYSTEM_ID, "actorUuid");
            const attackerDoc = attackerUuid ? await fromUuid(attackerUuid) : null;
            const attacker = attackerDoc?.actor ?? attackerDoc ?? (message.speaker?.actor ? game.actors.get(message.speaker.actor) : null);
            const extraSel = root.querySelector(".fh-crit-extra");
            const extraBonus = Number(extraSel?.value) || 0;

            const res = await ForceCrits.rollCriticalInjury({
              attacker,
              targetActor,
              targetToken: tk,
              weaponName: offer.weaponName || "Weapon",
              vicious: Number(offer.vicious) || 0,
              extraBonus,
              addToSheet: true,
            });
            await message.setFlag(SYSTEM_ID, "critOffer", {
              ...offer,
              rolled: true,
              summary: `[${res.finalTotal}] ${res.entry.name} (${res.entry.severity})`,
            });
          } catch (err) {
            console.error("SWFFG ForceHub | Critical Injury roll error:", err);
            ui.notifications.error("Error rolling Critical Injury.");
            critBtn.disabled = false;
          }
          return;
        }

        const btn = ev.target.closest(".fh-wpn-apply-btn");
        if (!btn || btn.disabled) return;
        ev.preventDefault();
        ev.stopPropagation();

        const currentTargets = resolveTargets();
        if (!currentTargets.length) {
          ui.notifications.warn("Target a token [T] on the canvas first!");
          return;
        }
        btn.disabled = true;

        try {
          const attackerUuid = message.getFlag(SYSTEM_ID, "actorUuid");
          const attackerDoc = attackerUuid ? await fromUuid(attackerUuid) : null;
          const attacker = attackerDoc?.actor ?? attackerDoc ?? (message.speaker?.actor ? game.actors.get(message.speaker.actor) : null);
          const attackerToken = message.speaker?.token ? canvas?.tokens?.get?.(message.speaker.token) : null;

          const notes = [];
          const damagedTargets = [];
          for (const tk of currentTargets) {
            const dNotes = await globalThis.ForceHub.engine.resolveIncomingDamage({
              attacker,
              attackerToken,
              targetToken: tk,
              variant: { label: weapon.name || "Weapon Attack", effectMode: isStunSetting ? "stun" : "damage" },
              amount: totalDmg,
              damageMode,
              pierce,
              attackType,
              rollMeta,
            });
            notes.push(...dNotes);
            if ((Number(dNotes.appliedDamage) || 0) > 0 && !dNotes.reflected) {
              damagedTargets.push({ id: tk.id, name: tk.name });
            }
          }

          const critRating = ForceCrits.extractCritRating(weapon);
          const vicious = ForceCrits.extractVicious(weapon);
          const adv = Math.max(0, Number(roll.ffg.advantage) || 0);
          const tri = Math.max(0, Number(roll.ffg.triumph) || 0);
          const maxTriggers = ForceCrits.countPossibleTriggers(critRating, adv, tri);
          let critOffer = null;
          if (!isStunSetting && critRating > 0 && maxTriggers > 0) {
            critOffer = damagedTargets.length > 0
              ? { ready: true, rolled: false, targets: damagedTargets, critRating, vicious, maxTriggers, advantage: adv, triumph: tri, weaponName: weapon.name || "Weapon" }
              : { ready: false, rolled: false, reason: "zero-damage" };
          }

          const summary = notes.join(" | ") || "Damage resolved.";
          if (game.user.isGM || message.isAuthor) {
            const flagUpd = { "flags.starwarsffg.weaponDamageNotes": summary };
            if (critOffer) flagUpd["flags.starwarsffg.critOffer"] = critOffer;
            await message.update(flagUpd);
          } else {
            bar.innerHTML = `<div class="fh-wpn-done"><i class="fa-solid fa-check-circle"></i> ${esc(summary)}</div>`;
          }
        } catch (err) {
          console.error("SWFFG ForceHub | Weapon damage error:", err);
          ui.notifications.error("Error resolving weapon damage.");
          btn.disabled = false;
        }
      });
    }
  }
}
