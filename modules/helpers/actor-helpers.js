import ModifierHelpers from "./modifiers.js";
import {migrateDataToSystem} from "./migration.js";

export default class ActorHelpers {
  static async updateActor(event, formData) {
    formData = foundry.utils.expandObject(formData);
    const ownedItems = this.actor.items;

    // as of Foundry v10, saving an editor only submits the single entry for that editor
    if (Object.keys(formData).length > 1) {
      if (this.object.type === "minion") {
        Object.keys(formData?.data?.skills).forEach((skill) => {
          if (!formData.data.skills[skill].groupskill && this.object.system.skills[skill].groupskill) {
            // this is a minion group with a group skill being removed - reduce the rank by one (since we added 1 when it was checked)
            formData.data.skills[skill].rank -= this.object.system.quantity.value;
          }
        });
      }
      if (this.object.type !== "homestead") {
        if (this.object.type !== "vehicle") {
          // Handle credits
          if (formData.data.stats?.credits?.value) {
            const rawCredits = formData.data.stats?.credits.value
              ?.toString()
              .match(/^(?!.*\.).*|.*\./)[0]
              .replace(/[^0-9]+/g, "");
            formData.data.stats.credits.value = parseInt(rawCredits, 10);
          }
        }
      }
      if (this.object.type === "minion") {
        // include the updated quantity of minions in the group in the update object so automation can access it
        formData.data.quantity.value = Math.min(formData.data.quantity.max, formData.data.quantity.max - Math.floor(formData.data.stats.wounds.value - 1) / formData.data.unit_wounds.value);
      }
    }
    // Handle the free-form attributes list
    const formAttrs = foundry.utils.expandObject(formData)?.data?.attributes || {};
    const attributes = Object.values(formAttrs).reduce((obj, v) => {
      let k = v["key"].trim();
      delete v["key"];
      obj[k] = v;
      return obj;
    }, {});

    // Remove attributes which are no longer used
    if (this.object.system?.attributes) {
      for (let k of Object.keys(this.object.system.attributes)) {
        if (!attributes.hasOwnProperty(k)) attributes[`-=${k}`] = null;
      }
    }

    // recombine attributes to formData
    formData.data.attributes = attributes;

    // Update the Actor
    foundry.utils.setProperty(formData, `flags.starwarsffg.loaded`, false);

    // as of v12, "data" is no longer shimmed into "system" for you, so we must do it ourselves
    formData = migrateDataToSystem(formData);

    // an untouched mount speed or handling stays derived, rather than saving the value shown
    if (["character", "nemesis", "rival", "minion"].includes(this.object.type)) {
      const stats = formData.system?.stats ?? {};
      if (stats.speed?.max === this.object.system.stats.speed.max) delete stats.speed.max;
      if (stats.handling === this.object.system.stats.handling) delete stats.handling;
    }

    const curXP = this.object?.system?.experience?.available ? this.object.system.experience.available : 0;
    const newXP = formData?.system?.experience?.available ? formData.system.experience.available : 0;
    if (curXP !== newXP && curXP !== 0 && newXP !== 0) {
      await xpLogEarn(this.object, newXP - curXP, newXP, this.object?.system?.experience.total, "manual adjustment", "Self");
    }

    return await this.object.update(formData);
  }

  /**
   * Records the state of all active effects on the actor and then suspends them.
   * This is used to enable manual editing without an infinite loop from the two being combined
   * Note that this returns a state, which is REQUIRED to restore the original AE state
   * For the non-persisting case the state is also stashed on the actor, so it survives the sheet being closed
   * @param actor
   * @param persistChanges - defaults to False, and generally should be. For GM XP granting, this should be True
   * @returns {Promise<{directEffects: *[], itemEffects: {}}>}
   */
  static async beginEditMode(actor, persistChanges=false) {
    CONFIG.logger.debug(`Beginning Edit mode for ${actor.name}`);
    const initialState = {
      directEffects: [],
      itemEffects: {},
    };

    const directUpdates = [];
    for (const effect of actor.effects) {
      initialState.directEffects.push({
        id: effect.id,
        disabled: effect.disabled,
      });
      if (!persistChanges) {
        effect.updateSource({disabled: true});
      } else if (!effect.disabled) {
        directUpdates.push({_id: effect.id, disabled: true});
      }
    }
    if (persistChanges && directUpdates.length) {
      await actor.updateEmbeddedDocuments("ActiveEffect", directUpdates, {render: false});
    }

    for (const item of actor.items) {
      CONFIG.logger.debug(`> examining ${item.name}`);
      initialState.itemEffects[item.id] = [];
      const itemUpdates = [];
      for (const effect of item.effects) {
        CONFIG.logger.debug(`>> Recording state for ${effect.name}`);
        initialState.itemEffects[item.id].push({
          id: effect.id,
          disabled: effect.disabled,
        });
        CONFIG.logger.debug(`>> Disabling AE for ${effect.name}`);
        if (!persistChanges) {
          effect.updateSource({disabled: true});
        } else if (!effect.disabled) {
          itemUpdates.push({_id: effect.id, disabled: true});
        }
      }
      if (persistChanges && itemUpdates.length) {
        await item.updateEmbeddedDocuments("ActiveEffect", itemUpdates, {render: false});
      }
    }

    CONFIG.logger.debug(`Final initial state: ${JSON.stringify(initialState)}`);
    if (!persistChanges) {
      actor.suspendedEffects = initialState;
    }
    return initialState;
  }

  /**
   * Restores active effects suspended by beginEditMode.
   * @param actor
   * @param originalState - state returned by beginEditMode; when omitted, the state stashed on the actor is used
   * @param persistChanges - must match the value passed to beginEditMode
   * @returns {Promise<void>}
   */
  static async endEditMode(actor, originalState, persistChanges=false) {
    if (!originalState && !persistChanges) {
      originalState = actor.suspendedEffects;
    }
    if (!originalState) {
      CONFIG.logger.debug(`Not ending Edit mode for ${actor.name} - no suspended effects`);
      return;
    }
    CONFIG.logger.debug(`Ending Edit mode for ${actor.name} - original state: ${JSON.stringify(originalState)}`);

    const directUpdates = [];
    for (const effect of actor.effects) {
      const locatedEffect = originalState.directEffects.find((s) => s.id === effect.id);
      if (locatedEffect && effect.disabled !== locatedEffect.disabled) {
        if (!persistChanges) {
          effect.updateSource({disabled: locatedEffect.disabled});
        } else {
          directUpdates.push({_id: effect.id, disabled: locatedEffect.disabled});
        }
      }
    }
    if (persistChanges && directUpdates.length) {
      await actor.updateEmbeddedDocuments("ActiveEffect", directUpdates, {render: false});
    }

    for (const item of actor.items) {
      CONFIG.logger.debug(`> examining ${item.name}`);
      if (item.id in originalState.itemEffects) {
        const storedItemState = originalState.itemEffects[item.id];
        const itemUpdates = [];
        for (const effect of item.effects) {
          const storedEffectState = storedItemState.find((s) => s.id === effect.id);
          if (storedEffectState && effect.disabled !== storedEffectState.disabled) {
            if (!persistChanges) {
              effect.updateSource({disabled: storedEffectState.disabled});
            } else {
              itemUpdates.push({_id: effect.id, disabled: storedEffectState.disabled});
            }
          }
        }
        if (persistChanges && itemUpdates.length) {
          await item.updateEmbeddedDocuments("ActiveEffect", itemUpdates, {render: false});
        }
      }
    }

    if (!persistChanges) {
      delete actor.suspendedEffects;
    }
  }
}

/**
 * Adds a SPEND log entry to the actor's XP log (accessed via the notebook under specializations)
 * @param actor - ffgActor object
 * @param action - action taken (e.g. "skill rank Astrogation 1 --> 2")
 * @param cost - XP spent
 * @param available - XP available
 * @param total - XP total
 * @param statusId - ID of the associated active effect (if in use)
 * @returns {Promise<void>}
 */
export async function xpLogSpend(actor, action, cost, available, total, statusId=undefined, extraUpdate=null) {
  const xpLog = actor.getFlag("starwarsffg", "xpLog") || [];
  const date = new Date().toISOString().slice(0, 10);
  const newEntry = {
    action: 'purchased',
    id: statusId,
    xp: {
      cost: cost,
      available: available,
      total: total,
    },
    date: date,
    description: action,
  };
  if (extraUpdate) {
    await actor.update({
      ...extraUpdate,
      "flags.starwarsffg.xpLog": [newEntry, ...xpLog],
    });
  } else {
    await actor.setFlag("starwarsffg", "xpLog", [newEntry, ...xpLog]);
  }
  await notifyXpSpend(actor, action);
}

/**
 * Whisper the GM notifying them of spending XP
 * @param actor
 * @param action
 * @returns {Promise<void>}
 */
async function notifyXpSpend(actor, action) {
  if (game.settings.get("starwarsffg", "notifyOnXpSpend")) {
    const chatData = {
      speaker: {
        actor: actor,
      },
      content: `bought ${action}`,
      whisper: ChatMessage.getWhisperRecipients("GM"),
    };
    await ChatMessage.create(chatData);
  }
}

/**
 * Adds a GRANT log entry to the actor's XP log (accessed via the notebook under specializations)
 * @param actor - ffgActor object
 * @param grant - XP granted
 * @param available - XP available
 * @param total - XP total
 * @param note - note about the grant
 * @param granter - string for who did the granting
 * @returns {Promise<void>}
 */
export async function xpLogEarn(actor, grant, available, total, note, granter="GM", statusId=undefined) {
  const xpLog = actor.getFlag("starwarsffg", "xpLog") || [];
  const date = new Date().toISOString().slice(0, 10);
  let action;
  if (granter === "GM") {
    action = "granted";
  } else {
    action = "adjusted";
  }
  const newEntry = {
    action: action,
    id: statusId, // XP grants are not done by Active Effects
    xp: {
      cost: grant,
      available: available,
      total: total,
    },
    date: date,
    description: note,
  };
  await actor.setFlag("starwarsffg", "xpLog", [newEntry, ...xpLog]);
}

/**
 * Undoes an XP grant, e.g., from removing a species
 * @param actor - ffgActor object
 * @param undone - XP undone
 * @param available - (new) XP available
 * @param total - (new) XP total
 * @returns {Promise<void>}
 */
export async function xpLogUndo(actor, undone, available, total) {
  const xpLog = actor.getFlag("starwarsffg", "xpLog") || [];
  const date = new Date().toISOString().slice(0, 10);
  const newEntry = {
    action: "undid",
    id: undefined,
    xp: {
      cost: undone,
      available: available,
      total: total,
    },
    date: date,
    description: "Species XP",
  };
  await actor.setFlag("starwarsffg", "xpLog", [newEntry, ...xpLog]);
}
