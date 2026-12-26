import {
  CANONICAL_FORCE_POWERS,
  FFG_RANGE_BANDS,
  buildCustomPowerDefinition,
  normalizePowerSlug,
} from "./force-catalog.js";

function stripHtml(raw = "") {
  return String(raw || "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export class ActorTreeParser {
  /**
   * Skanuje wszystkie 16 slotów drzewka mocy (upgrade0..upgrade15) na przedmiocie aktora,
   * zachowując osobne opisy kafelków Control oraz zliczając rangi Range/Magnitude/Strength/Duration/Mastery.
   */
  static parsePowerItem(item) {
    const upgradesObj = item?.system?.upgrades ?? {};
    const learnedSlots = [];
    const ranks = {
      range: 0,
      magnitude: 0,
      strength: 0,
      duration: 0,
      mastery: 0,
      control: 0,
    };

    for (let i = 0; i < 16; i++) {
      const slotKey = `upgrade${i}`;
      const slot = upgradesObj[slotKey];
      if (!slot || slot.visible === false || !slot.islearned) continue;

      const name = String(slot.name || "Upgrade").trim();
      const rawDesc = String(slot.description || "");
      const plainDesc = stripHtml(rawDesc);

      let category = "control";
      if (/\brange\b/i.test(name)) {
        ranks.range += 1;
        category = "range";
      } else if (/\bmagnitude\b/i.test(name)) {
        ranks.magnitude += 1;
        category = "magnitude";
      } else if (/\bstrength\b/i.test(name)) {
        ranks.strength += 1;
        category = "strength";
      } else if (/\bduration\b/i.test(name)) {
        ranks.duration += 1;
        category = "duration";
      } else if (/\bmastery\b/i.test(name)) {
        ranks.mastery += 1;
        category = "mastery";
      } else {
        ranks.control += 1;
      }

      learnedSlots.push({
        slotKey,
        name,
        category,
        cost: Number(slot.cost) || 0,
        rawDesc,
        plainDesc,
      });
    }

    const combinedControlText = learnedSlots
      .filter((s) => s.category === "control" || s.category === "mastery")
      .map((s) => `${s.name} ${s.plainDesc}`)
      .join(" || ");

    return {
      itemId: item.id,
      name: item.name,
      slug: normalizePowerSlug(item.name),
      img: item.img,
      committed: Number(item.system?.committed) || 0,
      requiredFR: Number(item.system?.required_force_rating) || 1,
      linkedSkillOverride: item.system?.linkedSkill || "",
      opposedSkillOverride: item.system?.opposedSkill || "",
      difficultyOverride: Number(item.system?.defaultDifficulty) || 0,
      ranks,
      learnedSlots,
      combinedControlText,
    };
  }

  /**
   * Pobiera wykupione talenty aktora z actor.talentList (ze specjalizacji oraz osobnych przedmiotów talentów).
   */
  static parseActorTalents(actor) {
    const rawList = Array.isArray(actor?.talentList) ? actor.talentList : [];
    const directTalents = (actor?.items ?? [])
      .filter((i) => i.type === "talent")
      .map((i) => ({
        itemId: i.id,
        name: i.name,
        description: i.system?.description || "",
        longDesc: i.system?.longDesc || "",
        activation: i.system?.activation?.value || "Passive",
        isForceTalent: Boolean(i.system?.isForceTalent),
        isConflictTalent: Boolean(i.system?.isConflictTalent),
        isRanked: Boolean(i.system?.ranks?.ranked),
        rank: i.system?.ranks?.ranked ? Number(i.system?.ranks?.current) || 1 : "N/A",
        img: i.img,
      }));

    const merged = new Map();
    for (const t of [...rawList, ...directTalents]) {
      if (!t?.name) continue;
      const key = t.name.trim().toLowerCase();
      if (merged.has(key)) continue;

      const activation = String(t.activation || "Passive");
      const isPassive = /^passive$/i.test(activation);
      const isForce = t.isForceTalent === true || t.isForceTalent === "true";
      const plainDesc = stripHtml(t.description || t.longDesc || "");
      const strainMatch = plainDesc.match(/suffer\s+(\d+)\s+strain/i);

      merged.set(key, {
        key,
        itemId: t.itemId || "",
        name: t.name.trim(),
        activation,
        isPassive,
        isActive: !isPassive,
        isForceTalent: isForce,
        isConflictTalent: Boolean(t.isConflictTalent),
        rank: t.rank && t.rank !== "N/A" ? Number(t.rank) || 1 : null,
        rawDesc: t.description || t.longDesc || "",
        plainDesc,
        suggestedStrainCost: strainMatch ? Number(strainMatch[1]) || 0 : 0,
        img: t.img || "icons/svg/aura.svg",
      });
    }

    return Array.from(merged.values()).sort((a, b) => {
      if (a.isForceTalent !== b.isForceTalent) return a.isForceTalent ? -1 : 1;
      if (a.isActive !== b.isActive) return a.isActive ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
  }

  /**
   * Zwraca pełny profil Mocy i Talentów wybranego aktora.
   */
  static buildActorProfile(actor, { gmOverride = false } = {}) {
    if (!actor) {
      return {
        hasActor: false,
        powers: [],
        unlockedVariants: [],
        allVariants: [],
        talents: [],
        forceTalents: [],
      };
    }

    const talents = this.parseActorTalents(actor);
    const talentNamesJoined = talents.map((t) => t.name).join(" || ");
    const powerItems = (actor.items ?? []).filter((i) => i.type === "forcepower");

    const powers = [];
    const unlockedVariants = [];
    const allVariants = [];

    for (const item of powerItems) {
      const tree = this.parsePowerItem(item);
      const catalogDef = CANONICAL_FORCE_POWERS[tree.slug] || buildCustomPowerDefinition(item);

      const resolvedVariants = catalogDef.variants.map((v) => {
        let unlocked = true;
        if (v.requiresControlRegex) {
          const matchesControl = v.requiresControlRegex.test(tree.combinedControlText);
          const matchesTalent = v.requiresTalentRegex ? v.requiresTalentRegex.test(talentNamesJoined) : false;
          unlocked = matchesControl || matchesTalent;
        }

        const effectiveUnlocked = unlocked || Boolean(gmOverride);
        const fullId = `${catalogDef.slug}:${v.variantId}`;

        return {
          ...v,
          fullId,
          powerSlug: catalogDef.slug,
          powerName: item.name,
          itemId: item.id,
          itemImg: item.img,
          tree,
          nativeUnlocked: unlocked,
          unlocked: effectiveUnlocked,
        };
      });

      // Jeśli żaden wariant nie jest odblokowany (nietypowe drzewko), odblokuj pierwszy jako bazowy
      if (!resolvedVariants.some((v) => v.unlocked) && resolvedVariants.length > 0) {
        resolvedVariants[0].unlocked = true;
        resolvedVariants[0].nativeUnlocked = true;
      }

      powers.push({
        item,
        tree,
        catalogDef,
        variants: resolvedVariants,
      });

      for (const rv of resolvedVariants) {
        allVariants.push(rv);
        if (rv.unlocked) unlockedVariants.push(rv);
      }
    }

    return {
      hasActor: true,
      powers,
      unlockedVariants,
      allVariants,
      talents,
      forceTalents: talents.filter((t) => t.isForceTalent || t.isActive),
      passiveForceTalents: talents.filter((t) => t.isForceTalent && t.isPassive),
    };
  }

  /**
   * Wyszukuje konkretny wariant mocy na karcie aktora po kluczu (np. "move:hurl", "push", "Move", itemId).
   */
  static resolveVariantForActor(actor, query, { gmOverride = false } = {}) {
    const profile = this.buildActorProfile(actor, { gmOverride });
    if (!query) return { profile, variant: null, reason: "Missing power identifier." };

    const raw = String(query).trim();
    const lower = raw.toLowerCase();

    // 1. Dokładne dopasowanie po fullId (np. "move:hurl")
    let match = profile.allVariants.find((v) => v.fullId === lower);

    // 2. Stare skróty kompatybilne z moce-kinetyczne ("push", "pull", "lightning", "jump", "sense", "move")
    if (!match) {
      const legacyMap = {
        push: "move:push",
        pull: "move:pull",
        hurl: "move:hurl",
        lightning: "protect-unleash:unleash",
        unleash: "protect-unleash:unleash",
        protect: "protect-unleash:protect",
        jump: "enhance:jump",
        heal: "heal-harm:heal",
        harm: "heal-harm:harm",
      };
      if (legacyMap[lower]) {
        match = profile.allVariants.find((v) => v.fullId === legacyMap[lower]);
      }
    }

    // 3. Po ID przedmiotu lub nazwie mocy na karcie (np. "Move" -> pierwszy odblokowany wariant)
    if (!match) {
      const slug = normalizePowerSlug(raw);
      const candidates = profile.allVariants.filter(
        (v) => v.itemId === raw || v.powerSlug === slug || v.powerName.toLowerCase() === lower || v.variantId === lower
      );
      match = candidates.find((v) => v.unlocked) || candidates[0] || null;
    }

    if (!match) {
      return {
        profile,
        variant: null,
        reason: `${actor?.name ?? ""} does not have the power "${raw}" on their sheet!`,
      };
    }

    if (!match.unlocked && !gmOverride) {
      return {
        profile,
        variant: match,
        locked: true,
        reason: `Variant "${match.label}" is locked (${match.unlockHint || "missing required Control upgrade"}).`,
      };
    }

    return { profile, variant: match, locked: false, reason: "" };
  }

  /**
   * Wylicza budżet punktów Mocy (○/●) zgodnie z RAW FFG z obsługą wielokrotnej aktywacji ("przepłacania").
   */
  static calculatePipBudget(variant, selection = {}, { gmOverride = false, strictLocks = true } = {}) {
    const ranks = variant?.tree?.ranks ?? { range: 0, magnitude: 0, strength: 0, duration: 0 };
    const enforceLocks = Boolean(strictLocks) && !gmOverride;

    const baseBand = FFG_RANGE_BANDS[variant?.baseRangeBand] ?? FFG_RANGE_BANDS.short;
    const chosenBand = FFG_RANGE_BANDS[selection.rangeBand] ?? baseBand;
    const rangeSteps = Math.max(0, chosenBand.index - baseBand.index);
    const rangeLocked = enforceLocks && rangeSteps > 0 && ranks.range <= 0;
    const rangePips = rangeSteps > 0 ? Math.ceil(rangeSteps / Math.max(1, ranks.range)) : 0;

    const magnitude = Math.max(1, Number(selection.magnitude) || 1);
    const extraTargets = Math.max(0, magnitude - 1);
    const magnitudeLocked = enforceLocks && extraTargets > 0 && ranks.magnitude <= 0;
    const magnitudePips = extraTargets > 0 ? Math.ceil(extraTargets / Math.max(1, ranks.magnitude)) : 0;

    const strengthLevel = Math.max(0, Number(selection.strengthLevel) || 0);
    const strengthLocked = enforceLocks && strengthLevel > 0 && ranks.strength <= 0;
    const strengthPips = strengthLevel > 0 ? Math.ceil(strengthLevel / Math.max(1, ranks.strength)) : 0;

    const basePips = Number(variant?.basePipCost ?? 1);
    const manualDelta = Number(selection.manualPipDelta) || 0;
    const totalPips = Math.max(0, basePips + rangePips + magnitudePips + strengthPips + manualDelta);

    const breakdown = [`${basePips} base`];
    if (rangePips > 0) {
      breakdown.push(
        `+${rangePips} Range (+${rangeSteps} ${rangeSteps === 1 ? "band" : "bands"}, rank ${ranks.range})`
      );
    }
    if (magnitudePips > 0) {
      breakdown.push(`+${magnitudePips} Magnitude (targets: ${magnitude}, rank ${ranks.magnitude})`);
    }
    if (strengthPips > 0) {
      const label = variant?.strengthMode === "silhouette" ? `Sil. ${strengthLevel}` : `Strength +${strengthLevel}`;
      breakdown.push(`+${strengthPips} Strength (${label}, rank ${ranks.strength})`);
    }
    if (manualDelta !== 0) {
      breakdown.push(`${manualDelta > 0 ? "+" : ""}${manualDelta} manual`);
    }

    return {
      basePips,
      rangeSteps,
      rangeLocked,
      rangePips,
      magnitude,
      extraTargets,
      magnitudeLocked,
      magnitudePips,
      strengthLevel,
      strengthLocked,
      strengthPips,
      totalPips,
      hasAnyLock: rangeLocked || magnitudeLocked || strengthLocked,
      breakdownText: breakdown.join(" • "),
    };
  }
}
