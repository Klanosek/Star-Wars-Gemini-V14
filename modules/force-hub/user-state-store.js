const SYSTEM_ID = "starwarsffg";

export class UserStateStore {
  static SETTING_KEY = "forceHubUserConfigs";

  static #getProfileKey(actor) {
    return actor?.id || "default";
  }

  static #readAll() {
    try {
      const raw = game.settings.get(SYSTEM_ID, this.SETTING_KEY);
      return raw && typeof raw === "object" ? foundry.utils.deepClone(raw) : {};
    } catch (_e) {
      return {};
    }
  }

  static async #writeAll(data) {
    try {
      await game.settings.set(SYSTEM_ID, this.SETTING_KEY, data);
    } catch (err) {
      console.warn("SWFFG ForceHub | Failed to save user preferences:", err);
    }
  }

  static detectActorAlignment(actor) {
    const morality = Number(actor?.system?.stats?.morality?.value ?? actor?.system?.morality?.value);
    if (!Number.isNaN(morality) && morality > 0 && morality < 50) {
      return "dark";
    }
    return "light";
  }

  static getForceSide(actor = null) {
    const all = this.#readAll();
    const key = this.#getProfileKey(actor);
    const savedSide = all[key]?.forceSide ?? all.default?.forceSide;
    if (savedSide === "light" || savedSide === "dark") return savedSide;
    return this.detectActorAlignment(actor);
  }

  static async setForceSide(side, actor = null) {
    const cleanSide = side === "dark" ? "dark" : "light";
    const all = this.#readAll();
    const key = this.#getProfileKey(actor);
    all[key] = all[key] || { powers: {} };
    all[key].forceSide = cleanSide;
    all.default = all.default || { powers: {} };
    all.default.forceSide = cleanSide;
    await this.#writeAll(all);
    return cleanSide;
  }

  static getPowerPrefs(fullVariantId, actor = null) {
    const all = this.#readAll();
    const key = this.#getProfileKey(actor);
    return all[key]?.powers?.[fullVariantId] ?? {};
  }

  static async savePowerPrefs(fullVariantId, actor, config) {
    if (!fullVariantId || !config) return;
    const all = this.#readAll();
    const key = this.#getProfileKey(actor);
    all[key] = all[key] || { powers: {} };
    all[key].powers = all[key].powers || {};

    if (config.forceSide === "light" || config.forceSide === "dark") {
      all[key].forceSide = config.forceSide;
    }

    all[key].powers[fullVariantId] = {
      rangeBand: config.rangeBand,
      magnitude: config.magnitude,
      strengthLevel: config.strengthLevel,
      grids: config.grids,
      scaleMoveWithPips: config.scaleMoveWithPips,
      autoScaleDamage: config.autoScaleDamage,
      senseFilter: config.senseFilter,
      senseDurationSec: config.senseDurationSec,
      rollDice: config.rollDice,
      useDarkSide: config.useDarkSide,
      requirePipBudget: config.requirePipBudget,
      requireCheckSuccess: config.requireCheckSuccess,
      manualPipDelta: config.manualPipDelta,
      damageEnabled: config.damageEnabled,
      baseDamage: config.baseDamage,
      pierce: config.pierce,
      damageMode: config.damageMode,
      addSuccessToDamage: config.addSuccessToDamage,
      addPipsToDamage: config.addPipsToDamage,
      autoApplyDamage: config.autoApplyDamage,
      applyBindStatus: config.applyBindStatus,
    };

    await this.#writeAll(all);
  }

  static async clearPowerPrefs(fullVariantId, actor = null) {
    const all = this.#readAll();
    const key = this.#getProfileKey(actor);
    if (all[key]?.powers?.[fullVariantId]) {
      delete all[key].powers[fullVariantId];
      await this.#writeAll(all);
    }
  }
}
