import { ActorTreeParser } from "./actor-tree-parser.js";
import { UserStateStore } from "./user-state-store.js";
import { ForceAudioFX } from "./force-sfx.js";
import { ForceParticleFX, ForceTextureCache } from "./force-vfx.js";
import { ForceEngine } from "./force-engine.js";
import { ForceReaction } from "./force-reaction.js";
import { ForceProtectShieldFX } from "./force-shield-vfx.js";
import { ForceSaberReaction } from "./force-saber-reaction.js";
import { ForceHubApp } from "./force-hub-app.js";

const SYSTEM_ID = "starwarsffg";

export class ForceHub {
  static app = null;
  static reaction = ForceReaction;
  static engine = ForceEngine;
  static shieldFX = ForceProtectShieldFX;
  static saber = ForceSaberReaction;

  static ensureStylesheet() {
    if (typeof document === "undefined" || !document.head) return;
    if (document.querySelector('link[data-force-hub-css="8"]')) return;
    // Usuń ewentualną starszą wersję, by wymusić odświeżenie stylu
    for (const old of document.querySelectorAll('link[href*="styles/force-hub.css"]')) {
      old.remove();
    }
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.type = "text/css";
    link.media = "all";
    link.dataset.forceHubCss = "8";
    link.href = "systems/starwarsffg/styles/force-hub.css?v=8";
    document.head.appendChild(link);
  }

  static async #assignToFirstEmptySlot(macro) {
    if (!macro || !game.user) return null;
    const hotbar = game.user.hotbar || {};

    // Jeśli makro jest już przypięte do paska, zwróć istniejący slot
    const existingEntry = Object.entries(hotbar).find(([, id]) => id === macro.id);
    if (existingEntry) return Number(existingEntry[0]);

    const page = Number(ui.hotbar?.page) || 1;
    const start = (page - 1) * 10 + 1;

    for (let i = start; i <= 50; i++) {
      if (!hotbar[i]) {
        await game.user.assignHotbarMacro(macro, i);
        return i;
      }
    }
    for (let i = 1; i < start; i++) {
      if (!hotbar[i]) {
        await game.user.assignHotbarMacro(macro, i);
        return i;
      }
    }
    return null;
  }

  static registerSettings() {
    game.settings.register(SYSTEM_ID, UserStateStore.SETTING_KEY, {
      scope: "client",
      config: false,
      default: {},
      type: Object,
    });
    game.settings.register(SYSTEM_ID, "fhEnableSounds", {
      name: "Force Hub: Sound Effects (SFX)",
      scope: "client",
      config: true,
      default: true,
      type: Boolean,
    });
    game.settings.register(SYSTEM_ID, "fhSoundVolume", {
      name: "Force Hub: SFX Volume",
      scope: "client",
      config: true,
      default: 0.8,
      range: { min: 0, max: 1, step: 0.05 },
      type: Number,
    });
    game.settings.register(SYSTEM_ID, "fhEnableScreenShake", {
      name: "Force Hub: Screen Shake",
      scope: "client",
      config: true,
      default: true,
      type: Boolean,
    });
    game.settings.register(SYSTEM_ID, "fhStrictTreeLocks", {
      name: "Force Hub: Strict Power Tree Locks",
      hint: "Blocks variants and higher Range/Magnitude/Strength tiers unless unlocked on the power tree.",
      scope: "world",
      config: true,
      default: true,
      type: Boolean,
    });
    game.settings.register(SYSTEM_ID, "fhProtectReactionMode", {
      name: "Force Hub: Protect Reaction on Damage",
      hint: "Controls when a target taking damage receives the Protect reaction dialog.",
      scope: "world",
      config: true,
      default: "incidental",
      type: String,
      choices: {
        incidental: "Only with Control (Incidental / Maneuver) or Mastery",
        any: "Any owner of Protect/Unleash",
        off: "Disabled",
      },
    });
    game.settings.register(SYSTEM_ID, "fhGmOverride", {
      name: "Force Hub: GM Override (bypass tree locks)",
      scope: "client",
      config: false,
      default: false,
      type: Boolean,
    });
  }

  static registerHooks() {
    this.ensureStylesheet();

    Hooks.on("getSceneControlButtons", (controls) => {
      const btn = {
        name: "swffg-force-hub",
        title: "SWFFG Force Hub",
        icon: "fa-solid fa-jedi",
        button: true,
        order: 99,
        onChange: () => ForceHub.open(),
        onClick: () => ForceHub.open(),
      };
      if (Array.isArray(controls)) {
        const tokenCtrl = controls.find((c) => c.name === "token" || c.name === "tokens");
        if (tokenCtrl && Array.isArray(tokenCtrl.tools) && !tokenCtrl.tools.some((t) => t.name === btn.name)) {
          tokenCtrl.tools.push(btn);
        }
      } else if (controls?.tokens?.tools) {
        controls.tokens.tools[btn.name] = btn;
      }
    });

    Hooks.on("renderActorSheet", (app, html) => {
      if (!app?.actor || ["vehicle", "homestead"].includes(app.actor.type)) return;
      const root = html instanceof HTMLElement ? html : html?.[0];
      const header = root?.closest(".app")?.querySelector(".window-header .window-title");
      if (!header || header.parentElement.querySelector(".fh-header-btn")) return;
      const a = document.createElement("a");
      a.className = "fh-header-btn";
      a.title = "Open SWFFG Force Hub";
      a.innerHTML = '<i class="fa-solid fa-jedi"></i> Force Hub';
      a.addEventListener("click", (ev) => {
        ev.preventDefault();
        ForceHub.open({ actor: app.actor });
      });
      header.insertAdjacentElement("afterend", a);
    });

    Hooks.on("renderItemSheet", (app, html) => {
      const item = app?.item;
      if (!item || item.type !== "weapon") return;
      const root = html instanceof HTMLElement ? html : html?.[0];
      if (!root || root.querySelector(".fh-lightsaber-toggle")) return;
      const checked = ForceSaberReaction.isWeaponLightsaber(item);
      const bar = document.createElement("div");
      bar.className = "fh-lightsaber-toggle";
      bar.innerHTML = `
        <label class="fh-ls-label" title="Marks this weapon as a lightsaber for Parry and Reflect reactions">
          <input type="checkbox" class="fh-ls-checkbox" ${checked ? "checked" : ""} ${app.isEditable ? "" : "disabled"} />
          <i class="fa-solid fa-jedi"></i>
          <span>Lightsaber (Parry / Reflect)</span>
        </label>
      `;
      bar.querySelector(".fh-ls-checkbox")?.addEventListener("change", async (ev) => {
        await item.setFlag(SYSTEM_ID, "isLightsaber", Boolean(ev.currentTarget.checked));
      });
      const anchor = root.querySelector(".sheet-tabs") || root.querySelector(".sheet-body") || root.querySelector("form");
      if (anchor?.parentElement && anchor !== root.querySelector("form")) {
        anchor.parentElement.insertBefore(bar, anchor);
      } else if (anchor) {
        anchor.prepend(bar);
      }
    });

    Hooks.on("renderRollBuilderFFG", (app, html) => {
      const item = app?.roll?.item;
      if (!item || item.type !== "weapon") return;
      const itemId = item.id || item._id;
      ForceReaction.setPendingStun(itemId, false);
      if (!ForceReaction.hasStunSetting(item)) return;
      const root = html instanceof HTMLElement ? html : html?.[0];
      if (!root || root.querySelector(".fh-stun-toggle")) return;
      const wrap = document.createElement("label");
      wrap.className = "fh-stun-toggle";
      wrap.innerHTML = `
        <input type="checkbox" class="fh-stun-setting-cb" />
        <i class="fa-solid fa-bolt"></i>
        <span><b>Stun Setting</b> — deal Strain instead of Wounds (reduced by Soak)</span>
      `;
      wrap.querySelector(".fh-stun-setting-cb")?.addEventListener("change", (ev) => {
        ForceReaction.setPendingStun(itemId, Boolean(ev.currentTarget.checked));
      });
      const btn = root.querySelector(".btn");
      if (btn?.parentElement) btn.parentElement.insertBefore(wrap, btn);
      else root.querySelector("form")?.appendChild(wrap);
    });

    Hooks.on("preCreateChatMessage", (message) => ForceReaction.captureTargetsOnMessage(message));
    Hooks.on("updateCombat", (combat, changed) => ForceReaction.cleanupExpiredOnCombat(combat, changed));
    Hooks.on("renderChatMessageHTML", (message, html) => ForceReaction.enhanceWeaponChatMessage(message, html));

    Hooks.on("canvasReady", () => ForceProtectShieldFX.syncAllTokens());
    Hooks.on("refreshToken", (token) => ForceProtectShieldFX.syncToken(token));
    Hooks.on("destroyToken", (token) => ForceProtectShieldFX.removeFromToken(token));
    Hooks.on("createActiveEffect", (effect) => {
      if (effect?.parent?.documentName === "Actor") ForceProtectShieldFX.syncActor(effect.parent);
    });
    Hooks.on("updateActiveEffect", (effect) => {
      if (effect?.parent?.documentName === "Actor") ForceProtectShieldFX.syncActor(effect.parent);
    });
    Hooks.on("deleteActiveEffect", (effect) => {
      if (effect?.parent?.documentName === "Actor") ForceProtectShieldFX.syncActor(effect.parent);
    });

    Hooks.on("canvasTearDown", () => {
      ForceProtectShieldFX.clearAll();
      ForceParticleFX.clearAll();
      ForceTextureCache.clear();
    });
  }

  static async onReady() {
    this.ensureStylesheet();
    await ForceAudioFX.discoverSystemSounds();
    await this.migrateExistingMacros();
    ForceProtectShieldFX.syncAllTokens();

    if (game.socket) {
      game.socket.on("system.starwarsffg", async (data) => {
        if (data?.eventType !== "forceHub") return;
        if (data.event === "protectRequest" || data.event === "protectResponse") {
          await ForceReaction.handleSocketMessage(data);
        } else if (data.event === "saberRequest" || data.event === "saberResponse") {
          await ForceSaberReaction.handleSocketMessage(data);
        } else if (data.event === "playFX" && data.payload) {
          ForceParticleFX.playEffect(data.payload);
        } else if (data.event === "flipDestiny" && game.user.isGM && game.user.id === game.users.activeGM?.id) {
          const curLight = Number(game.settings.get(SYSTEM_ID, "dPoolLight")) || 0;
          const curDark = Number(game.settings.get(SYSTEM_ID, "dPoolDark")) || 0;
          if (data.from === "dark" && curDark > 0) {
            await game.settings.set(SYSTEM_ID, "dPoolDark", curDark - 1);
            await game.settings.set(SYSTEM_ID, "dPoolLight", curLight + 1);
          } else if (data.from !== "dark" && curLight > 0) {
            await game.settings.set(SYSTEM_ID, "dPoolLight", curLight - 1);
            await game.settings.set(SYSTEM_ID, "dPoolDark", curDark + 1);
          }
        }
      });
    }

    globalThis.ForceHub = ForceHub;
  }

  static open({ actor = null, powerQuery = null, tab = "powers" } = {}) {
    this.ensureStylesheet();
    const targetActor = actor ?? canvas?.tokens?.controlled?.[0]?.actor ?? game.user.character ?? null;
    if (!this.app) {
      this.app = new ForceHubApp({ actor: targetActor, powerQuery, tab });
    } else {
      if (targetActor) this.app.actorId = targetActor.id;
      if (powerQuery) {
        this.app._initialPowerQuery = powerQuery;
        this.app.activeTab = "powers";
      } else if (tab) {
        this.app.activeTab = tab;
      }
    }
    this.app.render(true);
    return this.app;
  }

  static async castInstant(actorOrId, powerQuery, overrides = {}) {
    const actor = typeof actorOrId === "string" ? game.actors.get(actorOrId) : actorOrId;
    if (!actor) return ui.notifications.warn("Actor not found.");
    const gmOverride = game.user.isGM && Boolean(game.settings.get(SYSTEM_ID, "fhGmOverride"));
    const resolved = ActorTreeParser.resolveVariantForActor(actor, powerQuery, { gmOverride });
    if (!resolved.variant || (resolved.locked && !gmOverride)) {
      return ui.notifications.warn(resolved.reason || "Cannot activate this power.");
    }
    const saved = UserStateStore.getPowerPrefs(resolved.variant.fullId, actor);
    return ForceEngine.executeVariant(actor, resolved.variant, { ...saved, ...overrides }, { skipSave: true });
  }

  static async useTalent(actorOrId, talentKey) {
    const actor = typeof actorOrId === "string" ? game.actors.get(actorOrId) : actorOrId;
    if (!actor) return ui.notifications.warn("Actor not found.");
    const profile = ActorTreeParser.buildActorProfile(actor);
    const t = profile.forceTalents.find((x) => x.key === String(talentKey).toLowerCase());
    if (!t) return ui.notifications.warn(`Talent "${talentKey}" not found.`);
    return ForceEngine.executeTalent(actor, t);
  }

  static async migrateExistingMacros() {
    if (!game.macros) return;
    for (const m of game.macros.contents) {
      if (!m.isOwner) continue;
      const cmd = String(m.command || "");
      const pm = cmd.match(/game\.ffg\.ForceHub\.castInstant\(\s*"([^"]+)"\s*,\s*"([^"]+)"/);
      if (pm) {
        const [, actorId, query] = pm;
        const actor = game.actors.get(actorId);
        if (!actor) continue;
        const gmOverride = game.user.isGM && Boolean(game.settings.get(SYSTEM_ID, "fhGmOverride"));
        const resolved = ActorTreeParser.resolveVariantForActor(actor, query, { gmOverride });
        const nextImg = resolved.variant?.macroImg;
        if (nextImg && m.img !== nextImg) await m.update({ img: nextImg });
        continue;
      }
      const tm = cmd.match(/game\.ffg\.ForceHub\.useTalent\(\s*"([^"]+)"\s*,\s*"([^"]+)"/);
      if (tm && (!m.img || m.img.includes("icons/svg/aura.svg"))) {
        await m.update({ img: "systems/starwarsffg/images/force-hub/talent.svg" });
      }
    }
  }

  static async createPowerMacro(actor, variant) {
    const command = `await game.ffg.ForceHub.castInstant("${actor.id}", "${variant.fullId}");`;
    const targetImg = variant.macroImg || "systems/starwarsffg/images/force-hub/custom.svg";
    let macro = game.macros.find((m) => m.command === command);
    const created = !macro;
    if (!macro) {
      macro = await Macro.create({
        name: `${variant.label} (${actor.name})`,
        type: "script",
        img: targetImg,
        command,
      });
    } else if (macro.isOwner && macro.img !== targetImg) {
      await macro.update({ img: targetImg });
    }
    const slot = await this.#assignToFirstEmptySlot(macro);
    if (slot) {
      ui.notifications.info(`${created ? "Created and pinned" : "Pinned"} macro to hotbar (slot ${slot}): ${macro.name}`);
    } else {
      ui.notifications.warn(`Created macro "${macro.name}", but no empty hotbar slots remain (1–50).`);
    }
    return macro;
  }

  static async useSignature(actorOrId, itemId) {
    const actor = typeof actorOrId === "string" ? game.actors.get(actorOrId) : actorOrId;
    const item = actor?.items?.get(itemId);
    if (!actor || !item) return ui.notifications.warn("Signature Ability not found.");

    const strip = (s = "") => String(s || "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
    const learned = [];
    for (let i = 0; i < 8; i++) {
      const up = item.system?.upgrades?.[`upgrade${i}`];
      if (!up || up.visible === false || !up.islearned) continue;
      learned.push(`<li><b>${up.name || "Upgrade"}:</b> ${strip(up.description)}</li>`);
    }

    const token = canvas?.tokens?.controlled?.find((t) => t.actor?.id === actor.id) ?? canvas?.tokens?.placeables?.find((t) => t.actor?.id === actor.id);
    if (token) {
      const c = token.center ?? { x: token.x + token.w * 0.5, y: token.y + token.h * 0.5 };
      ForceParticleFX.playEffect({ type: "aura", side: UserStateStore.getForceSide(actor), casterCenter: c, targetStart: c, extra: { colorHex: 0xfbbf24 } });
      ForceAudioFX.play("signature", "success");
    }

    const img = item.img && !item.img.includes("item-bag") && !item.img.includes("mystery-man")
      ? item.img
      : "systems/starwarsffg/images/force-hub/signature.svg";

    await ChatMessage.create({
      user: game.user.id,
      speaker: ChatMessage.getSpeaker({ actor, token: token?.document ?? actor.token }),
      content: `
        <div class="fh-chat-card is-light">
          <div class="fh-chat-head">
            <img class="fh-svg-chat" src="${img}" alt="" />
            <div>
              <div class="fh-chat-title">${item.name}</div>
              <div class="fh-chat-sub">${actor.name} • Signature Ability</div>
            </div>
          </div>
          <div class="fh-chat-desc">${strip(item.system?.description)}</div>
          ${learned.length ? `<ul class="fh-chat-notes">${learned.join("")}</ul>` : ""}
        </div>
      `,
      flags: { [SYSTEM_ID]: { forceHub: true, signatureAbility: true } },
    });
  }

  static async createSignatureMacro(actor, item) {
    const command = `await game.ffg.ForceHub.useSignature("${actor.id}", "${item.id}");`;
    const img = item.img && !item.img.includes("item-bag") && !item.img.includes("mystery-man")
      ? item.img
      : "systems/starwarsffg/images/force-hub/signature.svg";
    let macro = game.macros.find((m) => m.command === command);
    const created = !macro;
    if (!macro) {
      macro = await Macro.create({
        name: `${item.name} (${actor.name})`,
        type: "script",
        img,
        command,
      });
    }
    const slot = await this.#assignToFirstEmptySlot(macro);
    if (slot) ui.notifications.info(`${created ? "Created and pinned" : "Pinned"} macro (slot ${slot}): ${macro.name}`);
    return macro;
  }

  static async createTalentMacro(actor, talent) {
    const command = `await game.ffg.ForceHub.useTalent("${actor.id}", "${talent.key}");`;
    let macro = game.macros.find((m) => m.command === command);
    const created = !macro;
    if (!macro) {
      macro = await Macro.create({
        name: `${talent.name} (${actor.name})`,
        type: "script",
        img: talent.img && !talent.img.includes("icons/svg/aura.svg") ? talent.img : "systems/starwarsffg/images/force-hub/talent.svg",
        command,
      });
    }
    const slot = await this.#assignToFirstEmptySlot(macro);
    if (slot) {
      ui.notifications.info(`${created ? "Created and pinned" : "Pinned"} macro to hotbar (slot ${slot}): ${macro.name}`);
    } else {
      ui.notifications.warn(`Created macro "${macro.name}", but no empty hotbar slots remain (1–50).`);
    }
    return macro;
  }
}
