import { ActorTreeParser } from "./actor-tree-parser.js";
import { UserStateStore } from "./user-state-store.js";
import { ForceAudioFX } from "./force-sfx.js";
import { ForceParticleFX } from "./force-vfx.js";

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

export class ForceSaberReaction {
  static #pending = new Map();

  static isWeaponLightsaber(item) {
    if (!item || item.type !== "weapon") return false;
    const flag = item.getFlag?.(SYSTEM_ID, "isLightsaber");
    if (typeof flag === "boolean") return flag;
    return String(item.system?.skill?.value || "") === "Lightsaber";
  }

  static getEquippedLightsaber(actor) {
    if (!actor?.items) return null;
    return actor.items.find((i) => {
      if (i.type !== "weapon") return false;
      if (i.system?.stowed) return false;
      if (!i.system?.equippable?.equipped) return false;
      return this.isWeaponLightsaber(i);
    }) ?? null;
  }

  static inspectDefender(actor, attackType = "other") {
    if (!actor || !["melee", "ranged"].includes(attackType)) return null;
    const lightsaber = this.getEquippedLightsaber(actor);
    if (!lightsaber) return null;

    const talents = ActorTreeParser.parseActorTalents(actor);
    const findTalent = (rx) => talents.find((t) => rx.test(t.name));

    const parryT = findTalent(/^parry$/i);
    const reflectT = findTalent(/^reflect$/i);
    const improvedParry = Boolean(findTalent(/^improved\s+parry$/i));
    const improvedReflect = Boolean(findTalent(/^improved\s+reflect$/i));

    const isMelee = attackType === "melee";
    const mainTalent = isMelee ? parryT : reflectT;
    if (!mainTalent) return null;

    const rank = Math.max(1, Number(mainTalent.rank) || 1);
    const reduction = 2 + rank;
    const strainCost = 3;
    const curStrain = Number(actor.system?.stats?.strain?.value) || 0;
    const maxStrain = Number(actor.system?.stats?.strain?.max) || 0;
    const hasStrainStat = Boolean(actor.system?.stats?.strain) && maxStrain > 0;
    const baseDmg = Number(lightsaber.system?.damage?.adjusted ?? lightsaber.system?.damage?.value) || 6;
    const side = UserStateStore.getForceSide(actor);

    return {
      talentName: isMelee ? "Parry" : "Reflect",
      isMelee,
      rank,
      reduction,
      strainCost,
      curStrain,
      maxStrain,
      hasStrainStat,
      hasImproved: isMelee ? improvedParry : improvedReflect,
      lightsaberId: lightsaber.id,
      lightsaberName: lightsaber.name,
      lightsaberBaseDmg: baseDmg,
      side,
    };
  }

  static pickResponderUser(targetActor) {
    const player = (game.users?.contents ?? []).find(
      (u) => u.active && !u.isGM && targetActor?.testUserPermission?.(u, "OWNER")
    );
    if (player) return player;
    if (game.users?.activeGM) return game.users.activeGM;
    return game.user;
  }

  static #resolveIds(actorId, tokenId) {
    if (tokenId && canvas?.tokens?.get) {
      const tk = canvas.tokens.get(tokenId);
      if (tk?.actor) return { actor: tk.actor, token: tk };
    }
    const actor = actorId ? game.actors?.get(actorId) ?? null : null;
    const token = actor ? canvas?.tokens?.placeables?.find((t) => t.actor?.id === actor.id) ?? null : null;
    return { actor, token };
  }

  static async checkAndPrompt({
    attacker,
    attackerToken,
    targetActor,
    targetToken,
    attackType = "other",
    powerLabel = "Attack",
    amount = 0,
    damageMode = "wounds",
    rollMeta = {},
  }) {
    const empty = { used: false, reduction: 0, reducedDamage: amount, triggeredImproved: false, counterDamage: 0, counterMode: "wounds" };
    if (!targetActor || amount <= 0) return empty;
    if (damageMode === "heal-wounds" || damageMode === "heal-strain") return empty;
    if (attacker?.id && attacker.id === targetActor.id) return empty;

    const info = this.inspectDefender(targetActor, attackType);
    if (!info) return empty;

    const threat = Number(rollMeta?.threat) || 0;
    const despair = Number(rollMeta?.despair) || 0;
    const canTriggerImproved = Boolean(info.hasImproved && (despair >= 1 || threat >= 3));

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
      powerLabel,
      amount: Number(amount) || 0,
      damageMode,
      threat,
      despair,
      canTriggerImproved,
      info,
    };

    if (!responder || responder.id === game.user.id || !game.socket) {
      return this.showReactionDialog(payload);
    }

    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        if (this.#pending.has(payload.requestId)) {
          this.#pending.delete(payload.requestId);
          ui.notifications.warn(`${info.talentName} reaction timed out for ${payload.targetName} (60s).`);
          resolve(empty);
        }
      }, 60000);

      this.#pending.set(payload.requestId, (result) => {
        clearTimeout(timer);
        resolve(result || empty);
      });

      game.socket.emit("system.starwarsffg", {
        eventType: "forceHub",
        event: "saberRequest",
        payload,
      });
    });
  }

  static async handleSocketMessage(data) {
    if (data.event === "saberRequest" && data.payload?.targetUserId === game.user.id) {
      const result = await this.showReactionDialog(data.payload);
      game.socket.emit("system.starwarsffg", {
        eventType: "forceHub",
        event: "saberResponse",
        requestId: data.payload.requestId,
        requesterId: data.payload.requesterId,
        result,
      });
      return true;
    }
    if (data.event === "saberResponse" && data.requesterId === game.user.id) {
      const cb = this.#pending.get(data.requestId);
      if (cb) {
        this.#pending.delete(data.requestId);
        cb(data.result);
      }
      return true;
    }
    return false;
  }

  static async showReactionDialog(payload) {
    const { info, targetName, attackerName, powerLabel, amount, damageMode, threat, despair, canTriggerImproved } = payload;
    const isDark = info.side === "dark";
    const dmgLabel = damageMode === "stun-strain" ? "Strain (Stun)" : damageMode === "strain" ? "Strain" : damageMode === "breach" ? "Wounds (Breach)" : "Wounds";
    const nextStrain = info.curStrain + info.strainCost;
    const overThreshold = info.hasStrainStat && nextStrain > info.maxStrain;
    const reducedPreview = Math.max(0, amount - info.reduction);

    const improvedText = info.isMelee
      ? `Improved Parry: lightsaber counter-strike (${info.lightsaberBaseDmg} dmg)`
      : `Improved Reflect: reflect attack (${amount} dmg back at attacker)`;

    const content = `
      <div class="fh-react-dialog ${isDark ? "is-dark" : ""}">
        <div class="fh-react-head">
          <img class="fh-svg-chat" src="systems/starwarsffg/images/force-hub/${info.isMelee ? "protect" : "unleash"}.svg" alt="" />
          <div>
            <div class="fh-react-title">${info.talentName} (${esc(targetName)})</div>
            <div class="fh-react-sub">Weapon: <b>${esc(info.lightsaberName)}</b> • Attack: <b>${esc(attackerName)}</b> (${esc(powerLabel)})</div>
          </div>
        </div>

        <div class="fh-react-incoming">
          <span>Before Soak: <b>${amount} ${esc(dmgLabel)}</b></span>
          <span>After ${info.talentName}: <b>${reducedPreview}</b></span>
        </div>

        <div class="fh-react-badges">
          <span class="fh-react-badge is-ok"><i class="fa-solid fa-shield-halved"></i> ${info.talentName} (rank ${info.rank}): -${info.reduction} dmg</span>
          <span class="fh-react-badge ${overThreshold ? "is-danger" : "is-warn"}">Cost: +${info.strainCost} Strain (${info.hasStrainStat ? `${info.curStrain}→${nextStrain}/${info.maxStrain}` : "no threshold"})</span>
          ${info.hasImproved ? `<span class="fh-react-badge is-mastery">Improved (Desp: ${despair}, Thr: ${threat})</span>` : ""}
        </div>

        ${overThreshold ? '<div class="fh-react-note fh-react-note-err"><i class="fa-solid fa-triangle-exclamation"></i> This cost will exceed the Strain Threshold!</div>' : ""}

        ${canTriggerImproved ? `
          <div class="fh-react-options">
            <label class="fh-react-check fh-react-reflect">
              <input type="checkbox" name="useImproved" checked />
              <span><b>${esc(improvedText)}</b> (triggered by ${despair >= 1 ? "Despair" : "3+ Threat"})</span>
            </label>
          </div>
        ` : ""}
      </div>
    `;

    const choice = await new Promise((resolve) => {
      let done = false;
      const finish = (v) => { if (!done) { done = true; resolve(v); } };
      new Dialog(
        {
          title: `${info.talentName} Reaction — ${targetName}`,
          content,
          buttons: {
            use: {
              icon: '<i class="fa-solid fa-shield-halved"></i>',
              label: `Use ${info.talentName} (-${info.reduction} dmg, +${info.strainCost} Strain)`,
              callback: (html) => finish({ use: true, useImproved: Boolean(html.find('[name="useImproved"]')[0]?.checked) }),
            },
            skip: {
              icon: '<i class="fa-solid fa-xmark"></i>',
              label: "Take Damage",
              callback: () => finish({ use: false, useImproved: false }),
            },
          },
          default: "use",
          close: () => finish({ use: false, useImproved: false }),
        },
        { classes: ["dialog", "starwarsffg", "fh-react-dialog-win"] }
      ).render(true);
    });

    if (!choice?.use) {
      return { used: false, reduction: 0, reducedDamage: amount, triggeredImproved: false, counterDamage: 0, counterMode: "wounds" };
    }

    const { actor: targetActor, token: targetToken } = this.#resolveIds(payload.targetActorId, payload.targetTokenId);
    const { token: attackerToken } = this.#resolveIds(payload.attackerActorId, payload.attackerTokenId);

    // RAW: +3 Strain
    if (targetActor?.system?.stats?.strain) {
      const cur = Number(targetActor.system.stats.strain.value) || 0;
      await targetActor.update({ "system.stats.strain.value": cur + info.strainCost });
    }

    const reducedDamage = Math.max(0, amount - info.reduction);
    const triggeredImproved = Boolean(canTriggerImproved && choice.useImproved);
    const counterDamage = triggeredImproved ? (info.isMelee ? info.lightsaberBaseDmg : amount) : 0;
    const counterMode = triggeredImproved && info.isMelee ? "breach" : damageMode;

    // VFX + SFX
    const defC = getTokenCenter(targetToken);
    const atkC = getTokenCenter(attackerToken);
    const colorHex = isDark ? 0xdc2626 : 0x38bdf8;
    if (defC) {
      ForceParticleFX.playEffect({ type: "aura", side: info.side, casterCenter: defC, targetStart: defC, extra: { colorHex } });
      ForceAudioFX.play(info.isMelee ? "parry" : "reflect", "success");
      game.socket?.emit("system.starwarsffg", {
        eventType: "forceHub",
        event: "playFX",
        payload: { type: "aura", side: info.side, casterCenter: defC, targetStart: defC, extra: { colorHex } },
      });
    }
    if (triggeredImproved && defC && atkC) {
      ForceParticleFX.playEffect({ type: "beam", side: info.side, casterCenter: defC, targetStart: atkC, targetEnd: atkC, extra: { colorHex } });
      game.socket?.emit("system.starwarsffg", {
        eventType: "forceHub",
        event: "playFX",
        payload: { type: "beam", side: info.side, casterCenter: defC, targetStart: atkC, targetEnd: atkC, extra: { colorHex } },
      });
    }

    const improvedHtml = triggeredImproved
      ? `<div class="fh-react-reflect-hit"><i class="fa-solid fa-arrows-rotate"></i> <b>Improved ${info.talentName}!</b> ${counterDamage} dmg hits ${esc(attackerName)}!</div>`
      : "";

    await ChatMessage.create({
      user: game.user.id,
      speaker: ChatMessage.getSpeaker({ actor: targetActor, token: targetToken?.document ?? targetActor?.token }),
      content: `
        <div class="fh-chat-card ${isDark ? "is-dark" : "is-light"} fh-react-chat">
          <div class="fh-chat-head">
            <img class="fh-svg-chat" src="systems/starwarsffg/images/force-hub/${info.isMelee ? "protect" : "unleash"}.svg" alt="" />
            <div>
              <div class="fh-chat-title">${info.talentName} — ${esc(targetName)}</div>
              <div class="fh-chat-sub">Weapon: ${esc(info.lightsaberName)} • +${info.strainCost} Strain • Against: ${esc(attackerName)}</div>
            </div>
          </div>
          <div class="fh-react-math">Before Soak: <b>${amount}</b> → ${info.talentName}: <b>-${info.reduction}</b> → Remaining: <b>${reducedDamage}</b></div>
          ${improvedHtml}
        </div>
      `,
      flags: { [SYSTEM_ID]: { forceHub: true, saberReaction: true } },
    });

    return { used: true, talentName: info.talentName, reduction: info.reduction, reducedDamage, triggeredImproved, counterDamage, counterMode };
  }
}
