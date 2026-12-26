import { DicePoolFFG } from "../dice/pool.js";
import DiceHelpers from "./dice-helpers.js";

export default class ForcePowerHelpers {
  static getForcePoolStatus(actor) {
    const max = Number(actor?.system?.stats?.forcePool?.max) || 0;
    const manualCommitted = Number(actor?.system?.stats?.forcePool?.value) || 0;
    const powerCommitted = (actor?.items ?? [])
      .filter((i) => i.type === "forcepower")
      .reduce((sum, p) => sum + (Number(p.system?.committed) || 0), 0);
    const committed = Math.max(manualCommitted, powerCommitted);
    const available = Math.max(0, max - committed);
    return { max, committed, manualCommitted, powerCommitted, available };
  }

  static async adjustCommitted(actor, item, delta) {
    if (!actor || !item || item.type !== "forcepower") return;
    const current = Number(item.system?.committed) || 0;
    const { max, manualCommitted } = this.getForcePoolStatus(actor);
    const next = Math.max(0, current + delta);
    if (next === current) return;

    const appliedDelta = next - current;
    if (appliedDelta > 0 && manualCommitted + appliedDelta > max) {
      ui.notifications.warn(`No available Force dice to commit (max Force Rating: ${max}).`);
      return;
    }

    await item.update({ "system.committed": next }, { swffgSkipCommitSync: true });
    if (actor.system?.stats?.forcePool) {
      const nextPoolValue = Math.max(0, Math.min(max, manualCommitted + appliedDelta));
      await actor.update({ "system.stats.forcePool.value": nextPoolValue });
    }
  }

  static async rollForcePower(actor, item, sheetData = null) {
    if (!actor || !item) return;

    const { available, max, committed } = this.getForcePoolStatus(actor);
    if (available <= 0) {
      ui.notifications.warn(
        `${game.i18n.localize("SWFFG.Roll.ForcePowers.NoDice")} (Force Rating: ${max}, committed: ${committed})`
      );
      return;
    }

    const sheet = sheetData || (await actor.sheet.getData());
    const linkedSkillKey = item.system?.linkedSkill || "";
    const opposedSkillKey = item.system?.opposedSkill || "";
    const defaultDifficulty = Math.max(0, Math.min(5, Number(item.system?.defaultDifficulty) || 0));

    let dicePool;
    const flavorParts = [];
    let rollTitle = `${game.i18n.localize("SWFFG.Rolling")} ${item.name}`;
    let rollSkillLabel = item.name;

    const linkedSkill = linkedSkillKey ? actor.system?.skills?.[linkedSkillKey] : null;
    if (linkedSkill) {
      const characteristic = actor.system?.characteristics?.[linkedSkill.characteristic] || { value: 0 };
      const skillLocalized = linkedSkill.label ? game.i18n.localize(linkedSkill.label) : linkedSkillKey;
      rollSkillLabel = `${item.name} (${skillLocalized})`;
      rollTitle = `${game.i18n.localize("SWFFG.Rolling")} ${rollSkillLabel}`;
      flavorParts.push(`Combined check: ${skillLocalized} + ${available}x Force`);

      dicePool = new DicePoolFFG({
        ability: Math.max(Number(characteristic.value) || 0, Number(linkedSkill.rank) || 0),
        boost: linkedSkill.boost ?? 0,
        setback: linkedSkill.setback ?? 0,
        force: (linkedSkill.force ?? 0) + available,
        advantage: linkedSkill.advantage ?? 0,
        dark: linkedSkill.dark ?? 0,
        light: linkedSkill.light ?? 0,
        failure: linkedSkill.failure ?? 0,
        threat: linkedSkill.threat ?? 0,
        success: linkedSkill.success ?? 0,
        triumph: linkedSkill.triumph ?? 0,
        despair: linkedSkill.despair ?? 0,
        upgrades: linkedSkill.upgrades ?? 0,
        remsetback: linkedSkill.remsetback ?? 0,
        difficulty: defaultDifficulty,
      });

      dicePool.upgrade(
        Math.min(Number(characteristic.value) || 0, Number(linkedSkill.rank) || 0) + (dicePool.upgrades || 0)
      );
    } else {
      dicePool = new DicePoolFFG({
        force: available,
        difficulty: defaultDifficulty,
      });
    }

    if (opposedSkillKey && game.user.targets?.size > 0) {
      const targetToken = game.user.targets.first();
      const targetActor = targetToken?.actor;
      const targetSkill = targetActor?.system?.skills?.[opposedSkillKey];
      if (targetSkill) {
        const targetChar = targetActor?.system?.characteristics?.[targetSkill.characteristic] || { value: 0 };
        const oppBase = Math.max(Number(targetChar.value) || 0, Number(targetSkill.rank) || 0);
        const oppUpgrades = Math.min(Number(targetChar.value) || 0, Number(targetSkill.rank) || 0);
        dicePool.difficulty = oppBase;
        dicePool.challenge = 0;
        if (oppUpgrades > 0) {
          dicePool.upgradeDifficulty(oppUpgrades);
        }
        const oppSkillLabel = targetSkill.label ? game.i18n.localize(targetSkill.label) : opposedSkillKey;
        flavorParts.push(`Opposed: ${oppSkillLabel} (${targetToken.name})`);
      }
    }

    const flavorText = flavorParts.join(" | ");
    await DiceHelpers.displayRollDialog(sheet, dicePool, rollTitle, rollSkillLabel, item, flavorText);
  }

  static async _resolveActorFromMessage(message) {
    const fpFlag = message.getFlag("starwarsffg", "forcePower");
    const actorUuid = fpFlag?.actorUuid || message.getFlag("starwarsffg", "actorUuid");
    if (actorUuid) {
      const doc = await fromUuid(actorUuid);
      if (doc) return doc.actor ?? doc;
    }
    const speaker = message.speaker;
    if (speaker?.scene && speaker?.token) {
      const tokenDoc = game.scenes.get(speaker.scene)?.tokens?.get(speaker.token);
      if (tokenDoc?.actor) return tokenDoc.actor;
    }
    if (speaker?.actor) {
      return game.actors.get(speaker.actor) ?? null;
    }
    return null;
  }

  static _resolveActorSync(message) {
    const fpFlag = message.getFlag("starwarsffg", "forcePower");
    const actorUuid = fpFlag?.actorUuid || message.getFlag("starwarsffg", "actorUuid");
    if (actorUuid && typeof fromUuidSync === "function") {
      const doc = fromUuidSync(actorUuid);
      if (doc) return doc.actor ?? doc;
    }
    const speaker = message.speaker;
    if (speaker?.scene && speaker?.token) {
      const tokenDoc = game.scenes.get(speaker.scene)?.tokens?.get(speaker.token);
      if (tokenDoc?.actor) return tokenDoc.actor;
    }
    if (speaker?.actor) {
      return game.actors.get(speaker.actor) ?? null;
    }
    return null;
  }

  static enhanceChatMessage(message, html) {
    const root = html instanceof HTMLElement ? html : html?.[0];
    if (!root) return;

    // Delegacja zdarzeń na <li class="chat-message"> — odporna na nadpisanie content[0].innerHTML w swffg-main.js
    if (!root.dataset.swffgFpBound) {
      root.dataset.swffgFpBound = "1";
      root.addEventListener("click", (ev) => {
        if (ev.target.closest(".fp-upgrade-pill")) {
          ev.stopPropagation();
          return;
        }
        const panel = ev.target.closest(".swffg-darkside-panel");
        if (!panel) return;
        ev.stopPropagation();

        const btn = ev.target.closest(".swffg-use-darkside-btn");
        if (!btn || btn.disabled) return;
        ev.preventDefault();
        this._handleDarkSideClick(message, panel, btn);
      });
    }

    const roll = message?.rolls?.[0];
    if (!roll?.ffg) return;

    const darkPips = Number(roll.ffg.dark) || 0;
    if (darkPips <= 0) return;

    const fpFlag = message.getFlag("starwarsffg", "forcePower") || {};
    const actorUuid = fpFlag.actorUuid || message.getFlag("starwarsffg", "actorUuid");
    if (!actorUuid && !message.speaker?.actor && !message.speaker?.token) return;

    const msgContent = root.querySelector(".message-content");
    if (!msgContent || msgContent.querySelector(".swffg-darkside-panel")) return;

    const panel = document.createElement("div");
    panel.className = "swffg-darkside-panel";
    panel.dataset.darkPips = String(darkPips);

    if (fpFlag.darkSideResolved) {
      const used = Number(fpFlag.darkPipsUsed) || 1;
      const conflictText = fpFlag.conflictAdded ? `, +${fpFlag.conflictAdded} Conflict` : "";
      panel.classList.add("is-resolved");
      panel.innerHTML = `
        <div class="swffg-darkside-resolved">
          <i class="fas fa-check-circle"></i>
          <span>Used Dark Side (<b>${used}</b> pip(s)): -1 Light Destiny, +${fpFlag.strainAdded ?? used} Strain${conflictText}</span>
        </div>
      `;
      msgContent.appendChild(panel);
      return;
    }

    const syncActor = this._resolveActorSync(message);
    const canInteract = game.user.isGM || message.isAuthor || Boolean(syncActor?.isOwner);
    if (!canInteract) return;

    const lightPool = Number(game.settings.get("starwarsffg", "dPoolLight")) || 0;
    const pipSelector =
      darkPips > 1
        ? `<label class="swffg-darkside-qty">Pkt: <input type="number" class="swffg-dark-pip-count" min="1" max="${darkPips}" value="1" /></label>`
        : `<input type="hidden" class="swffg-dark-pip-count" value="1" />`;

    panel.innerHTML = `
      <div class="swffg-darkside-controls">
        ${pipSelector}
        <button type="button" class="swffg-use-darkside-btn" title="Flips 1 Light Destiny Point to Dark and adds Strain and Conflict">
          <i class="fas fa-bolt"></i> Use Dark Side
        </button>
      </div>
      <div class="swffg-darkside-hint">
        Cost: 1 Light Destiny (available: ${lightPool}) + Strain + Conflict
      </div>
    `;

    msgContent.appendChild(panel);
  }

  static async _handleDarkSideClick(message, panel, btn) {
    btn.disabled = true;

    try {
      const currentFlag = message.getFlag("starwarsffg", "forcePower") || {};
      if (currentFlag.darkSideResolved) return;

      const darkPips = Number(message?.rolls?.[0]?.ffg?.dark) || Number(panel.dataset.darkPips) || 1;
      const qtyInput = panel.querySelector(".swffg-dark-pip-count");
      const pipsToUse = Math.max(1, Math.min(darkPips, parseInt(qtyInput?.value, 10) || 1));

      const currentLight = Number(game.settings.get("starwarsffg", "dPoolLight")) || 0;
      const currentDark = Number(game.settings.get("starwarsffg", "dPoolDark")) || 0;

      if (currentLight < 1) {
        ui.notifications.warn("No Light Destiny Points available in the Destiny pool!");
        btn.disabled = false;
        return;
      }

      if (!game.user.isGM && !game.users.activeGM) {
        ui.notifications.warn("A GM must be connected to flip a Destiny Point automatically.");
        btn.disabled = false;
        return;
      }

      const actor = await this._resolveActorFromMessage(message);
      if (!actor) {
        ui.notifications.warn("Could not locate the actor associated with this roll.");
        btn.disabled = false;
        return;
      }

      // 1. Przerzucenie 1 Jasnego Żetonu Przeznaczenia -> Ciemna Strona
      const nextPool = { light: currentLight - 1, dark: currentDark + 1 };
      if (game.user.isGM) {
        await game.settings.set("starwarsffg", "dPoolLight", nextPool.light);
        await game.settings.set("starwarsffg", "dPoolDark", nextPool.dark);
      } else {
        game.socket.emit("system.starwarsffg", { pool: nextPool });
      }

      // 2. Naliczanie Strain i Conflict na aktorze
      const actorUpdate = {};
      let strainAdded = 0;
      let conflictAdded = 0;

      if (actor.system?.stats?.strain && "value" in actor.system.stats.strain) {
        const newStrain = (Number(actor.system.stats.strain.value) || 0) + pipsToUse;
        actorUpdate["system.stats.strain.value"] = newStrain;
        strainAdded = pipsToUse;
        const maxStrain = Number(actor.system.stats.strain.max) || 0;
        if (maxStrain > 0 && newStrain > maxStrain) {
          ui.notifications.warn(`${actor.name} exceeded Strain Threshold (${newStrain}/${maxStrain})!`);
        }
      }

      if (actor.system?.stats?.conflict && typeof actor.system.stats.conflict === "object" && "value" in actor.system.stats.conflict) {
        actorUpdate["system.stats.conflict.value"] = (Number(actor.system.stats.conflict.value) || 0) + pipsToUse;
        conflictAdded = pipsToUse;
      } else if (typeof actor.system?.stats?.conflict === "number") {
        actorUpdate["system.stats.conflict"] = actor.system.stats.conflict + pipsToUse;
        conflictAdded = pipsToUse;
      } else if (actor.system?.conflict && typeof actor.system.conflict === "object" && "value" in actor.system.conflict) {
        actorUpdate["system.conflict.value"] = (Number(actor.system.conflict.value) || 0) + pipsToUse;
        conflictAdded = pipsToUse;
      } else if (typeof actor.system?.conflict === "number") {
        actorUpdate["system.conflict"] = actor.system.conflict + pipsToUse;
        conflictAdded = pipsToUse;
      }

      if (Object.keys(actorUpdate).length > 0) {
        await actor.update(actorUpdate);
      }

      const conflictText = conflictAdded ? `, +${conflictAdded} Conflict` : "";
      ui.notifications.info(`${actor.name} used the Dark Side (${pipsToUse} pip(s)): -1 Light Destiny, +${strainAdded} Strain${conflictText}.`);

      // 3. Oznaczenie karty czatu jako rozliczonej
      if (game.user.isGM || message.isAuthor) {
        await message.setFlag("starwarsffg", "forcePower", {
          ...currentFlag,
          actorUuid: actor.uuid,
          darkSideResolved: true,
          darkPipsUsed: pipsToUse,
          strainAdded,
          conflictAdded,
          resolvedBy: game.user.name,
        });
      } else {
        panel.classList.add("is-resolved");
        panel.innerHTML = `
          <div class="swffg-darkside-resolved">
            <i class="fas fa-check-circle"></i>
            <span>Used Dark Side (<b>${pipsToUse}</b> pip(s)): -1 Light Destiny, +${strainAdded} Strain${conflictText}</span>
          </div>
        `;
      }
    } catch (err) {
      CONFIG.logger.error("Error resolving Dark Side pips", err);
      ui.notifications.error("An error occurred while resolving Dark Side pips.");
      btn.disabled = false;
    }
  }
}
