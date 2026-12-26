const createMacroItem = async (macro) => {
  const macroExists = game.macros.find((m) => m.name === macro.name && m.command === macro.command);
  if (!macroExists) {
    return await Macro.create(macro);
  }

  return macroExists;
};

/**
 * Whether the system makes the macro for a hotbar drop, rather than core.
 */
export function handlesHotbarDrop(data) {
  if (["CreateMacro", "Transfer", "ForceHubMacro"].includes(data?.type)) return true;
  if (data?.type !== "Item") return false;
  try {
    const item = fromUuidSync(data.uuid);
    // an owned weapon, forcepower or talent creates a system macro
    return ["weapon", "forcepower", "talent"].includes(item?.type) && !!item?.isEmbedded;
  } catch (err) {
    return false;
  }
}

// Simple function for handling the creation of rollable weapon macros on hotbarDrop event.
export async function createFFGMacro(bar, data, slot) {
  let macro;
  if (data.type === "ForceHubMacro") {
    const command = data.kind === "talent"
      ? `await game.ffg.ForceHub.useTalent("${data.actorId}", "${data.talentKey}");`
      : data.kind === "signature"
      ? `await game.ffg.ForceHub.useSignature("${data.actorId}", "${data.itemId}");`
      : `await game.ffg.ForceHub.castInstant("${data.actorId}", "${data.powerQuery}");`;
    macro = await createMacroItem({
      name: data.label || "Force Hub",
      type: "script",
      img: data.img || "icons/svg/aura.svg",
      command,
    });
    if (macro) game.user.assignHotbarMacro(macro, slot);
    return false;
  }
  if (["Item", "Actor"].includes(data.type)) {
    const entity = await fromUuid(data.uuid);
    if (!entity) {
      return;
    }
    if (entity.type === "forcepower" && entity.isEmbedded && entity.parent) {
      const command = `await game.ffg.ForceHub.castInstant("${entity.parent.id}", "${entity.id}");`;
      macro = await createMacroItem({
        name: `${entity.name} (${entity.parent.name})`,
        type: "script",
        img: entity.img,
        command,
      });
    } else if (entity.type === "talent" && entity.isEmbedded && entity.parent) {
      const key = entity.name.trim().toLowerCase();
      const command = `await game.ffg.ForceHub.useTalent("${entity.parent.id}", "${key}");`;
      macro = await createMacroItem({
        name: `${entity.name} (${entity.parent.name})`,
        type: "script",
        img: entity.img,
        command,
      });
    } else if (entity.type === "weapon") {
      let command;
      if (!entity?.flags?.starwarsffg?.ffgIsOwned) {
        command = `await Hotbar.toggleDocumentSheet("${data.uuid}");`;
      } else {
        command = `
      game.ffg.DiceHelpers.rollItem(\"${entity.id}\", \"${entity.parent.id}\");
      `;
      }
      macro = await createMacroItem({
        name: entity.isEmbedded ? `Attack with ${entity.name}` : entity.name,
        type: "script",
        img: entity.img,
        command: command,
      });
    } else if (entity.type === "skill") {
      const actor = game.actors.get(data.actorId);
      const command = `
    const ffgactor = game.actors.get("${data.actorId}");
    const skill = ffgactor.data.data.skills["${data.data.skill}"];
    const characteristic = ffgactor.data.data.characteristics["${data.data.characteristic}"];
    const actorSheet = ffgactor.sheet.getData();
    game.ffg.DiceHelpers.rollSkillDirect(skill, characteristic, 2, actorSheet);`;
      macro = await createMacroItem({
        name: `${actor.name}-${data.data.skill}`,
        type: "script",
        command: command,
      });
    }


  } else if (data.type === "Transfer") {
    if (data.data.type !== "weapon" && data.data.type !== "skill") {
      return;
    }
    if (data.data.type === "weapon") {
      if (!("data" in data)) return ui.notifications.warn("You can only create macro buttons for owned weapon items.");
      const item = data.data;
      // Create the macro command
      const command = `
    game.ffg.DiceHelpers.rollItem(\"${item._id}\", \"${data.actorId}\");
    `;
      macro = await createMacroItem({
        name: `Attack with ${item.name}`,
        type: "script",
        img: item.img,
        command: command,
      });
    }
  } else if (data?.data?.type === "skill") {
      const actor = game.actors.get(data.actorId);
      const command = `
    // game.ffg.DiceHelpers.rollSkillDirect(skill, characteristic, difficulty, actorSheet, flavortext, sound);
    const ffgactor = game.actors.get("${data.actorId}");
    const skill = ffgactor.system.skills["${data.data.skill}"];
    const characteristic = ffgactor.system.characteristics["${data.data.characteristic}"];
    const actorSheet = ffgactor.sheet.getData();
    game.ffg.DiceHelpers.rollSkillDirect(skill, characteristic, 2, actorSheet);`;
      macro = await createMacroItem({
        name: `${actor.name}-${data.data.skill}`,
        type: "script",
        command: command,
      });
    }
  if (macro) {
    game.user.assignHotbarMacro(macro, slot);
  }
  return false;
}

/**
 * Update a macro with the image of the entity in the macro
 * @param macro
 * @returns {Promise<*>}
 */
export async function updateMacro(macro) {
  if (!macro?.command || typeof macro.command !== "string") return macro;
  const parts = macro.command.split("\"");
  const candidate = parts.length > 1 ? parts[1] : "";
  if (!candidate || !candidate.includes(".")) return macro;
  try {
    const document = await fromUuid(candidate);
    if (document?.img) {
      macro.img = document.img;
      await macro.update({img: document.img});
    }
  } catch (_err) {
    // Non-UUID macro command (e.g. ForceHub script)
  }
  return macro;
}
