import { FFG_RANGE_LADDER, FFG_RANGE_BANDS, MOVE_SILHOUETTE_TIERS } from "./force-catalog.js";
import { ActorTreeParser } from "./actor-tree-parser.js";
import { UserStateStore } from "./user-state-store.js";
import ForcePowerHelpers from "../helpers/forcepower-helpers.js";
import { ForceEngine } from "./force-engine.js";
import { ForceAudioFX, FORCE_SOUND_GUIDE } from "./force-sfx.js";
import { getForceTheme } from "./force-vfx.js";

const SYSTEM_ID = "starwarsffg";
const BaseApp = foundry.appv1?.api?.Application ?? globalThis.Application;

function esc(str = "") {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export class ForceHubApp extends BaseApp {
  constructor({ actor = null, powerQuery = null, tab = "powers" } = {}, options = {}) {
    super(options);
    this.actorId = actor?.id ?? this.#detectDefaultActor()?.id ?? null;
    this.activeTab = tab;
    this.selectedVariantId = null;
    this.talentSearch = "";
    this.signatureSearch = "";
    this.showPassiveTalents = false;
    this.draftConfig = {};
    this._initialPowerQuery = powerQuery;
  }

  static get defaultOptions() {
    return foundry.utils.mergeObject(super.defaultOptions, {
      id: "swffg-force-hub",
      title: "SWFFG Force Hub",
      classes: ["starwarsffg", "swffg-force-hub"],
      width: 880,
      height: 670,
      resizable: true,
    });
  }

  #detectDefaultActor() {
    const controlled = canvas?.tokens?.controlled?.[0]?.actor;
    if (controlled && !["vehicle", "homestead"].includes(controlled.type)) return controlled;
    if (game.user.character) return game.user.character;
    return game.actors?.contents?.find((a) => a.isOwner && !["vehicle", "homestead"].includes(a.type) && a.items?.some((i) => i.type === "forcepower")) ??
      game.actors?.contents?.find((a) => a.isOwner && !["vehicle", "homestead"].includes(a.type)) ??
      null;
  }

  get actor() {
    return this.actorId ? game.actors?.get(this.actorId) ?? null : null;
  }

  #getAvailableActors() {
    return (game.actors?.contents ?? [])
      .filter((a) => (game.user.isGM || a.isOwner) && !["vehicle", "homestead"].includes(a.type))
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  #ensureSelection(profile) {
    if (this._initialPowerQuery && this.actor) {
      const resolved = ActorTreeParser.resolveVariantForActor(this.actor, this._initialPowerQuery, {
        gmOverride: game.user.isGM && Boolean(game.settings.get(SYSTEM_ID, "fhGmOverride")),
      });
      if (resolved.variant) {
        this.selectedVariantId = resolved.variant.fullId;
        this.#loadDraft(resolved.variant);
      }
      this._initialPowerQuery = null;
    }

    if (!this.selectedVariantId || !profile.allVariants.some((v) => v.fullId === this.selectedVariantId)) {
      const first = profile.unlockedVariants[0] ?? profile.allVariants[0] ?? null;
      this.selectedVariantId = first?.fullId ?? null;
      if (first) this.#loadDraft(first);
    }
  }

  #loadDraft(variant) {
    const saved = UserStateStore.getPowerPrefs(variant.fullId, this.actor);
    this.draftConfig = {
      forceSide: UserStateStore.getForceSide(this.actor),
      rangeBand: saved.rangeBand || variant.baseRangeBand || "short",
      magnitude: Math.max(1, Number(saved.magnitude) || 1),
      strengthLevel: Math.max(0, Number(saved.strengthLevel ?? variant.defaultSilhouette ?? 0)),
      grids: Math.max(1, Number(saved.grids ?? variant.defaultGrids ?? 3)),
      scaleMoveWithPips: saved.scaleMoveWithPips !== false,
      autoScaleDamage: saved.autoScaleDamage !== false,
      senseFilter: saved.senseFilter || "all",
      senseDurationSec: Math.max(2, Number(saved.senseDurationSec) || 6),
      rollDice: saved.rollDice !== false,
      useDarkSide: Boolean(saved.useDarkSide),
      requirePipBudget: saved.requirePipBudget !== false,
      requireCheckSuccess: saved.requireCheckSuccess !== false,
      manualPipDelta: Number(saved.manualPipDelta) || 0,
      damageEnabled: saved.damageEnabled ?? Boolean(variant.defaultDamageOn),
      baseDamage: saved.baseDamage ?? ForceEngine.computeBaseDamage(this.actor, variant, saved),
      pierce: Math.max(0, Number(saved.pierce) || 0),
      damageMode: saved.damageMode || variant.defaultDamageType || "wounds",
      addSuccessToDamage: saved.addSuccessToDamage !== false,
      addPipsToDamage: Boolean(saved.addPipsToDamage),
      autoApplyDamage: Boolean(saved.autoApplyDamage),
      applyBindStatus: saved.applyBindStatus !== false,
    };
  }

  async _renderInner() {
    globalThis.ForceHub?.ensureStylesheet?.();
    const actor = this.actor;
    const gmOverride = game.user.isGM && Boolean(game.settings.get(SYSTEM_ID, "fhGmOverride"));
    const strictLocks = Boolean(game.settings.get(SYSTEM_ID, "fhStrictTreeLocks"));
    const side = UserStateStore.getForceSide(actor);
    const theme = getForceTheme(side);
    const profile = ActorTreeParser.buildActorProfile(actor, { gmOverride });
    this.#ensureSelection(profile);

    const selectedVariant = profile.allVariants.find((v) => v.fullId === this.selectedVariantId) ?? null;
    if (selectedVariant && !this.draftConfig.rangeBand) this.#loadDraft(selectedVariant);

    const pool = actor ? ForcePowerHelpers.getForcePoolStatus(actor) : { max: 0, committed: 0, available: 0 };
    const actors = this.#getAvailableActors();
    const actorOpts = actors.map((a) => `<option value="${esc(a.id)}" ${a.id === actor?.id ? "selected" : ""}>${esc(a.name)}</option>`).join("");

    const signatures = (actor?.items ?? []).filter((i) => i.type === "signatureability");
    const bodyHtml = this.activeTab === "talents"
      ? this.#renderTalentsTab(profile)
      : this.activeTab === "signatures"
      ? this.#renderSignaturesTab(signatures)
      : this.activeTab === "settings"
      ? this.#renderSettingsTab(side)
      : this.#renderPowersTab(profile, selectedVariant, { gmOverride, strictLocks });

    const html = `
      <div class="fh-root ${side === "dark" ? "fh-theme-dark" : "fh-theme-light"}" style="--fh-accent:${theme.uiAccent};--fh-accent-light:${theme.uiAccentLight};">
        <header class="fh-header">
          <div class="fh-header-left">
            <div class="fh-brand"><i class="fa-solid fa-jedi"></i></div>
            <select class="fh-actor-select" title="Select character">${actorOpts || '<option value="">No actors</option>'}</select>
            <div class="fh-pool-pills" title="Force Rating / Available / Committed">
              <span class="fh-pill">FR <b>${pool.max}</b></span>
              <span class="fh-pill fh-pill-ok">Free <b>${pool.available}</b></span>
              <span class="fh-pill fh-pill-dim">Comm <b>${pool.committed}</b></span>
            </div>
          </div>
          <div class="fh-header-right">
            ${game.user.isGM ? `
              <label class="fh-gm-toggle" title="Bypass power tree locks (Control / Range / Magnitude / Strength)">
                <input type="checkbox" class="fh-gm-override" ${gmOverride ? "checked" : ""} />
                <span>GM Override</span>
              </label>
            ` : ""}
            <button type="button" class="fh-side-toggle" title="Toggle Light / Dark Side theme">
              <i class="fa-solid ${side === "dark" ? "fa-moon" : "fa-sun"}"></i>
              <span>${theme.shortLabel}</span>
            </button>
          </div>
        </header>

        <nav class="fh-tabs">
          <button type="button" class="fh-tab ${this.activeTab === "powers" ? "active" : ""}" data-tab="powers">
            <i class="fa-solid fa-hand-sparkles"></i> Powers <span class="fh-tab-count">${profile.unlockedVariants.length}</span>
          </button>
          <button type="button" class="fh-tab ${this.activeTab === "talents" ? "active" : ""}" data-tab="talents">
            <i class="fa-solid fa-star"></i> Talents <span class="fh-tab-count">${profile.forceTalents.length}</span>
          </button>
          <button type="button" class="fh-tab ${this.activeTab === "signatures" ? "active" : ""}" data-tab="signatures">
            <i class="fa-solid fa-crown"></i> Signatures <span class="fh-tab-count">${signatures.length}</span>
          </button>
          <button type="button" class="fh-tab ${this.activeTab === "settings" ? "active" : ""}" data-tab="settings">
            <i class="fa-solid fa-sliders"></i> Settings
          </button>
        </nav>

        <section class="fh-body">${bodyHtml}</section>
      </div>
    `;

    return $(html);
  }

  #renderPowersTab(profile, selectedVariant, { gmOverride, strictLocks }) {
    if (!this.actor || profile.powers.length === 0) {
      return `<div class="fh-empty"><i class="fa-solid fa-jedi"></i><p>This character has no Force Powers on their sheet yet.</p></div>`;
    }

    const seenVariants = new Set();
    const sidebarHtml = profile.powers.map((p) => {
      const uniqueVars = p.variants.filter((v) => {
        if (seenVariants.has(v.fullId)) return false;
        seenVariants.add(v.fullId);
        return true;
      });
      if (!uniqueVars.length) return "";

      const items = uniqueVars.map((v) => {
        const active = v.fullId === selectedVariant?.fullId;
        const shortName = v.label.includes(": ") ? v.label.split(": ").slice(1).join(": ") : v.label;
        return `
          <button type="button" class="fh-variant-item ${active ? "active" : ""} ${v.unlocked ? "" : "locked"}"
                  data-variant-id="${esc(v.fullId)}" draggable="true"
                  title="${esc(v.unlocked ? v.shortDesc : v.unlockHint || "Locked")}">
            <span class="fh-v-icon">
              <img class="fh-svg-icon" src="${esc(v.macroImg || "systems/starwarsffg/images/force-hub/custom.svg")}" alt="" />
            </span>
            <span class="fh-v-text">
              <span class="fh-v-label">${esc(shortName)}</span>
              <span class="fh-v-sub">${esc(v.subLabel || "")}</span>
            </span>
            ${v.unlocked
              ? '<i class="fa-solid fa-chevron-right fh-v-arrow"></i>'
              : '<i class="fa-solid fa-lock fh-lock-ic"></i>'}
          </button>
        `;
      }).join("");

      const r = p.tree.ranks;
      return `
        <div class="fh-power-group">
          <div class="fh-power-group-title">
            <span class="fh-pg-name">${esc(p.item.name)}</span>
            <span class="fh-ranks-mini">
              <b class="${r.range ? "on" : ""}">R${r.range}</b>
              <b class="${r.magnitude ? "on" : ""}">M${r.magnitude}</b>
              <b class="${r.strength ? "on" : ""}">S${r.strength}</b>
            </span>
          </div>
          <div class="fh-power-group-items">${items}</div>
        </div>
      `;
    }).join("");

    if (!selectedVariant) {
      return `<div class="fh-powers-layout"><aside class="fh-sidebar">${sidebarHtml}</aside><main class="fh-panel"><div class="fh-empty"><p>Select a power from the list on the left.</p></div></main></div>`;
    }

    const cfg = this.draftConfig;
    const budget = ActorTreeParser.calculatePipBudget(selectedVariant, cfg, { gmOverride, strictLocks });

    const rangeOptions = FFG_RANGE_LADDER.map((id) => {
      const b = FFG_RANGE_BANDS[id];
      return `<option value="${id}" ${cfg.rangeBand === id ? "selected" : ""}>${b.label} (${b.en}, ~${b.grids} kr.)</option>`;
    }).join("");

    const silOptions = Object.values(MOVE_SILHOUETTE_TIERS).map((t) =>
      `<option value="${t.value}" ${Number(cfg.strengthLevel) === t.value ? "selected" : ""}>${t.label} — ${t.desc}</option>`
    ).join("");

    const dmgHint = selectedVariant.canDealDamage && cfg.autoScaleDamage
      ? ` (auto: ${ForceEngine.computeBaseDamage(this.actor, selectedVariant, cfg)})`
      : "";

    return `
      <div class="fh-powers-layout">
        <aside class="fh-sidebar">
          <div class="fh-sidebar-hint">Click a variant or drag to hotbar</div>
          ${sidebarHtml}
        </aside>

        <main class="fh-panel">
          <div class="fh-panel-scroll">
            <div class="fh-hero">
              <div class="fh-hero-left">
                <div class="fh-hero-icon">
                  <img class="fh-svg-icon fh-svg-hero" src="${esc(selectedVariant.macroImg || "systems/starwarsffg/images/force-hub/custom.svg")}" alt="" />
                </div>
                <div>
                  <h3 class="fh-hero-title">${esc(selectedVariant.label)}</h3>
                  <div class="fh-hero-sub">
                    ${esc(selectedVariant.subLabel || "")}
                    ${selectedVariant.unlocked ? "" : '<span class="fh-badge-locked"><i class="fa-solid fa-lock"></i> Locked on tree</span>'}
                  </div>
                </div>
              </div>
              <div class="fh-pip-box ${budget.hasAnyLock ? "is-locked" : ""}">
                <div class="fh-pip-total">${budget.totalPips} pkt ○/●</div>
                <div class="fh-pip-break">${esc(budget.breakdownText)}</div>
              </div>
            </div>

            <p class="fh-desc">${esc(selectedVariant.shortDesc || "")}</p>
            ${!selectedVariant.unlocked && selectedVariant.unlockHint
              ? `<div class="fh-warn-banner"><i class="fa-solid fa-lock"></i> ${esc(selectedVariant.unlockHint)}</div>`
              : ""}

            <div class="fh-card">
              <div class="fh-card-title"><i class="fa-solid fa-sliders"></i> Activation Parameters</div>
              <div class="fh-grid">
                <label class="fh-field">
                  <span>Range Band ${budget.rangeLocked ? "🔒" : ""}</span>
                  <select name="rangeBand">${rangeOptions}</select>
                </label>

                ${selectedVariant.supportsMagnitude ? `
                  <label class="fh-field">
                    <span>Targets (Magnitude) ${budget.magnitudeLocked ? "🔒" : ""}</span>
                    <input type="number" name="magnitude" min="1" max="10" value="${Number(cfg.magnitude) || 1}" />
                  </label>
                ` : ""}

                ${selectedVariant.supportsStrength ? (selectedVariant.strengthMode === "silhouette" ? `
                  <label class="fh-field">
                    <span>Silhouette (Strength) ${budget.strengthLocked ? "🔒" : ""}</span>
                    <select name="strengthLevel">${silOptions}</select>
                  </label>
                ` : `
                  <label class="fh-field">
                    <span>Strength Rank ${budget.strengthLocked ? "🔒" : ""}</span>
                    <input type="number" name="strengthLevel" min="0" max="10" value="${Number(cfg.strengthLevel) || 0}" />
                  </label>
                `) : ""}

                ${selectedVariant.usesGrids ? `
                  <label class="fh-field">
                    <span>${esc(selectedVariant.gridsLabel || "Distance (grid squares)")}</span>
                    <input type="number" name="grids" min="1" max="30" value="${Number(cfg.grids) || 3}" />
                  </label>
                ` : ""}

                <label class="fh-field">
                  <span>Manual pip offset ○/●</span>
                  <input type="number" name="manualPipDelta" min="-5" max="10" value="${Number(cfg.manualPipDelta) || 0}" />
                </label>
              </div>
            </div>

            ${selectedVariant.effectMode === "sense" ? `
              <div class="fh-card">
                <div class="fh-card-title"><i class="fa-solid fa-radar"></i> Sense Sonar Settings</div>
                <div class="fh-grid">
                  <label class="fh-field">
                    <span>Target Filter</span>
                    <select name="senseFilter">
                      <option value="all" ${cfg.senseFilter === "all" ? "selected" : ""}>All beings</option>
                      <option value="hostile" ${cfg.senseFilter === "hostile" ? "selected" : ""}>Hostile only</option>
                      <option value="friendly" ${cfg.senseFilter === "friendly" ? "selected" : ""}>Friendly only</option>
                    </select>
                  </label>
                  <label class="fh-field">
                    <span>Ping duration (sec)</span>
                    <input type="number" name="senseDurationSec" min="2" max="30" value="${Number(cfg.senseDurationSec) || 6}" />
                  </label>
                </div>
              </div>
            ` : ""}

            ${selectedVariant.canDealDamage ? `
              <div class="fh-card">
                <div class="fh-card-title">
                  <label class="fh-switch">
                    <input type="checkbox" name="damageEnabled" ${cfg.damageEnabled ? "checked" : ""} />
                    <span><i class="fa-solid fa-burst"></i> Damage / Healing${dmgHint}</span>
                  </label>
                </div>
                <div class="fh-grid ${cfg.damageEnabled ? "" : "fh-dimmed"}">
                  <label class="fh-field">
                    <span>Effect Type</span>
                    <select name="damageMode">
                      <option value="wounds" ${cfg.damageMode === "wounds" ? "selected" : ""}>Wounds (with Soak)</option>
                      <option value="breach" ${cfg.damageMode === "breach" ? "selected" : ""}>Wounds (Breach / ignore Soak)</option>
                      <option value="strain" ${cfg.damageMode === "strain" ? "selected" : ""}>Strain</option>
                      <option value="heal-wounds" ${cfg.damageMode === "heal-wounds" ? "selected" : ""}>Heal Wounds</option>
                      <option value="heal-strain" ${cfg.damageMode === "heal-strain" ? "selected" : ""}>Recover Strain</option>
                    </select>
                  </label>
                  <label class="fh-field">
                    <span>Base</span>
                    <input type="number" name="baseDamage" min="0" max="60" value="${Number(cfg.baseDamage) || 0}" />
                  </label>
                  <label class="fh-field">
                    <span>Pierce</span>
                    <input type="number" name="pierce" min="0" max="20" value="${Number(cfg.pierce) || 0}" />
                  </label>
                </div>
                <div class="fh-toggle-row ${cfg.damageEnabled ? "" : "fh-dimmed"}">
                  <label class="fh-chip"><input type="checkbox" name="autoScaleDamage" ${cfg.autoScaleDamage ? "checked" : ""} /> Auto-scale</label>
                  <label class="fh-chip"><input type="checkbox" name="addSuccessToDamage" ${cfg.addSuccessToDamage ? "checked" : ""} /> +Successes</label>
                  <label class="fh-chip"><input type="checkbox" name="addPipsToDamage" ${cfg.addPipsToDamage ? "checked" : ""} /> +Extra Pips ○/●</label>
                  <label class="fh-chip"><input type="checkbox" name="autoApplyDamage" ${cfg.autoApplyDamage ? "checked" : ""} /> Auto-apply to [T]</label>
                </div>
              </div>
            ` : ""}

            <div class="fh-card">
              <div class="fh-card-title"><i class="fa-solid fa-dice-d20"></i> Roll Rules</div>
              <div class="fh-toggle-row">
                <label class="fh-chip"><input type="checkbox" name="rollDice" ${cfg.rollDice ? "checked" : ""} /> Roll FFG dice</label>
                <label class="fh-chip"><input type="checkbox" name="requirePipBudget" ${cfg.requirePipBudget ? "checked" : ""} /> Require pip budget ○/●</label>
                <label class="fh-chip"><input type="checkbox" name="requireCheckSuccess" ${cfg.requireCheckSuccess ? "checked" : ""} /> Require check success</label>
                <label class="fh-chip fh-chip-dark"><input type="checkbox" name="useDarkSide" ${cfg.useDarkSide ? "checked" : ""} /> Auto-use ●</label>
                ${selectedVariant.effectMode === "push" || selectedVariant.effectMode === "pull" ? `
                  <label class="fh-chip"><input type="checkbox" name="scaleMoveWithPips" ${cfg.scaleMoveWithPips ? "checked" : ""} /> Scale distance with extra ○/●</label>
                ` : ""}
                ${selectedVariant.effectMode === "bind" ? `
                  <label class="fh-chip"><input type="checkbox" name="applyBindStatus" ${cfg.applyBindStatus ? "checked" : ""} /> Apply Immobilized</label>
                ` : ""}
              </div>
            </div>
          </div>

          <footer class="fh-actions">
            <button type="button" class="fh-btn fh-btn-primary" data-action="cast">
              <i class="fa-solid fa-bolt"></i> Cast Power
            </button>
            <button type="button" class="fh-btn" data-action="save" title="Save preferences for this power">
              <i class="fa-solid fa-floppy-disk"></i> Save
            </button>
            <button type="button" class="fh-btn" data-action="macro" title="Create macro and pin to hotbar">
              <i class="fa-solid fa-thumbtack"></i> Hotbar
            </button>
            <button type="button" class="fh-btn fh-btn-muted" data-action="reset" title="Reset to defaults">
              <i class="fa-solid fa-rotate-left"></i> Reset
            </button>
          </footer>
        </main>
      </div>
    `;
  }

  #renderTalentsTab(profile) {
    const query = this.talentSearch.trim().toLowerCase();
    const baseList = this.showPassiveTalents ? (profile.talents ?? []) : (profile.forceTalents ?? []);
    const list = baseList.filter((t) =>
      !query || t.name.toLowerCase().includes(query) || t.plainDesc.toLowerCase().includes(query)
    );

    const rows = list.map((t) => `
      <div class="fh-talent-card" draggable="true" data-talent-key="${esc(t.key)}">
        <div class="fh-talent-head">
          <div class="fh-talent-meta">
            <strong>${esc(t.name)}</strong>
            ${t.rank ? `<span class="fh-tag">Rank ${t.rank}</span>` : ""}
            <span class="fh-tag">${esc(t.activation)}</span>
            ${t.suggestedStrainCost > 0 ? `<span class="fh-tag fh-tag-strain">${t.suggestedStrainCost} Strain</span>` : ""}
          </div>
          <div class="fh-talent-btns">
            <button type="button" class="fh-btn fh-btn-sm" data-action="use-talent" data-talent-key="${esc(t.key)}"><i class="fa-solid fa-sparkles"></i> Use</button>
            <button type="button" class="fh-btn fh-btn-sm" data-action="macro-talent" data-talent-key="${esc(t.key)}" title="Pin macro to hotbar"><i class="fa-solid fa-thumbtack"></i></button>
          </div>
        </div>
        <div class="fh-talent-desc">${esc(t.plainDesc.slice(0, 260))}${t.plainDesc.length > 260 ? "…" : ""}</div>
      </div>
    `).join("");

    return `
      <div class="fh-talents-wrap">
        <div class="fh-talents-toolbar">
          <input type="text" class="fh-talent-search" placeholder="Search talent..." value="${esc(this.talentSearch)}" />
          <label class="fh-chip"><input type="checkbox" class="fh-show-passive" ${this.showPassiveTalents ? "checked" : ""} /> Show passive (${profile.talents?.length ?? 0})</label>
        </div>
        <div class="fh-talents-list">${rows || '<div class="fh-empty"><i class="fa-solid fa-star"></i><p>No matching talents. Check "Show passive" to include passive talents.</p></div>'}</div>
      </div>
    `;
  }

  #renderSignaturesTab(signatures = []) {
    const query = this.signatureSearch.trim().toLowerCase();
    const strip = (s = "") => String(s || "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
    const list = signatures.filter((s) => {
      if (!query) return true;
      return s.name.toLowerCase().includes(query) || strip(s.system?.description).toLowerCase().includes(query);
    });

    const rows = list.map((sig) => {
      const upgradesObj = sig.system?.upgrades ?? {};
      const learned = [];
      for (let i = 0; i < 8; i++) {
        const up = upgradesObj[`upgrade${i}`];
        if (!up || up.visible === false || !up.islearned) continue;
        learned.push({ name: up.name || "Upgrade", desc: strip(up.description) });
      }
      const img = sig.img && !sig.img.includes("item-bag") && !sig.img.includes("mystery-man")
        ? sig.img
        : "systems/starwarsffg/images/force-hub/signature.svg";
      const upHtml = learned.length
        ? `<div class="fh-sig-upgrades">${learned.map((u) => `<div class="fh-sig-up"><b>${esc(u.name)}:</b> ${esc(u.desc.slice(0, 140))}${u.desc.length > 140 ? "…" : ""}</div>`).join("")}</div>`
        : '<div class="fh-sig-empty-up">No tree upgrades purchased.</div>';

      return `
        <div class="fh-talent-card fh-sig-card" draggable="true" data-sig-id="${esc(sig.id)}">
          <div class="fh-talent-head">
            <div class="fh-sig-title-wrap">
              <img class="fh-svg-icon" src="${esc(img)}" alt="" />
              <div>
                <strong>${esc(sig.name)}</strong>
                <span class="fh-tag">Upgrades: ${learned.length}</span>
              </div>
            </div>
            <div class="fh-talent-btns">
              <button type="button" class="fh-btn fh-btn-sm" data-action="use-sig" data-sig-id="${esc(sig.id)}"><i class="fa-solid fa-crown"></i> Use</button>
              <button type="button" class="fh-btn fh-btn-sm" data-action="macro-sig" data-sig-id="${esc(sig.id)}" title="Pin macro to hotbar"><i class="fa-solid fa-thumbtack"></i></button>
            </div>
          </div>
          <div class="fh-talent-desc">${esc(strip(sig.system?.description).slice(0, 260))}${strip(sig.system?.description).length > 260 ? "…" : ""}</div>
          ${upHtml}
        </div>
      `;
    }).join("");

    return `
      <div class="fh-talents-wrap">
        <div class="fh-talents-toolbar">
          <input type="text" class="fh-sig-search" placeholder="Search signature ability..." value="${esc(this.signatureSearch)}" />
        </div>
        <div class="fh-talents-list">${rows || '<div class="fh-empty"><i class="fa-solid fa-crown"></i><p>This character has no Signature Abilities on their sheet yet.</p></div>'}</div>
      </div>
    `;
  }

  #renderSettingsTab(side) {
    const enableSounds = Boolean(game.settings.get(SYSTEM_ID, "fhEnableSounds"));
    const volume = Number(game.settings.get(SYSTEM_ID, "fhSoundVolume"));
    const shake = Boolean(game.settings.get(SYSTEM_ID, "fhEnableScreenShake"));
    const strictLocks = Boolean(game.settings.get(SYSTEM_ID, "fhStrictTreeLocks"));

    return `
      <div class="fh-settings-wrap">
        <div class="fh-card">
          <div class="fh-card-title"><i class="fa-solid fa-volume-high"></i> Audio & Visual Effects</div>
          <label class="fh-switch"><input type="checkbox" class="fh-set-sounds" ${enableSounds ? "checked" : ""} /> <span>Force SFX (from systems/starwarsffg/sounds/)</span></label>
          <label class="fh-field">
            <span>SFX Volume (${Math.round((Number.isNaN(volume) ? 0.8 : volume) * 100)}%)</span>
            <input type="range" class="fh-set-volume" min="0" max="1" step="0.05" value="${Number.isNaN(volume) ? 0.8 : volume}" />
          </label>
          <label class="fh-switch"><input type="checkbox" class="fh-set-shake" ${shake ? "checked" : ""} /> <span>Screen Shake</span></label>
          ${game.user.isGM ? `
            <label class="fh-switch"><input type="checkbox" class="fh-set-strict" ${strictLocks ? "checked" : ""} /> <span>Strict power tree locks (world setting)</span></label>
          ` : ""}
          <div class="fh-sfx-list">
            ${FORCE_SOUND_GUIDE.map((s) => {
              const found = ForceAudioFX.hasCustomSound(s.key);
              const [sk, ev = "success"] = s.key.split(":");
              return `
                <div class="fh-sfx-row">
                  <span class="fh-sfx-label">${esc(s.label)}</span>
                  <code class="fh-sfx-file">${esc(s.file)}</code>
                  <span class="fh-sfx-badge ${found ? "is-ok" : "is-fb"}">${found ? "Found" : "Default"}</span>
                  <button type="button" class="fh-btn fh-btn-sm" data-sound-test="${esc(sk)}" data-sound-event="${esc(ev)}">Test</button>
                </div>
              `;
            }).join("")}
          </div>
        </div>
        <p class="fh-hint">Current character theme: <b>${side === "dark" ? "Dark Side" : "Light Side"}</b>. You can also drag powers, talents, and signature abilities straight onto hotbar slots 1–0.</p>
      </div>
    `;
  }

  activateListeners(html) {
    super.activateListeners(html);

    html.find(".fh-actor-select").on("change", (ev) => {
      this.actorId = ev.currentTarget.value || null;
      this.selectedVariantId = null;
      this.draftConfig = {};
      this.render(true);
    });

    html.find(".fh-side-toggle").on("click", async () => {
      const next = UserStateStore.getForceSide(this.actor) === "dark" ? "light" : "dark";
      await UserStateStore.setForceSide(next, this.actor);
      this.draftConfig.forceSide = next;
      this.render(true);
    });

    html.find(".fh-gm-override").on("change", async (ev) => {
      await game.settings.set(SYSTEM_ID, "fhGmOverride", ev.currentTarget.checked);
      this.render(true);
    });

    html.find(".fh-tab").on("click", (ev) => {
      this.activeTab = ev.currentTarget.dataset.tab || "powers";
      this.render(true);
    });

    html.find(".fh-variant-item").on("click", (ev) => {
      const vid = ev.currentTarget.dataset.variantId;
      const profile = ActorTreeParser.buildActorProfile(this.actor, {
        gmOverride: game.user.isGM && Boolean(game.settings.get(SYSTEM_ID, "fhGmOverride")),
      });
      const v = profile.allVariants.find((x) => x.fullId === vid);
      if (!v) return;
      this.selectedVariantId = vid;
      this.#loadDraft(v);
      this.render(true);
    });

    html.find(".fh-variant-item").on("dragstart", (ev) => {
      const vid = ev.currentTarget.dataset.variantId;
      const profile = ActorTreeParser.buildActorProfile(this.actor, {
        gmOverride: game.user.isGM && Boolean(game.settings.get(SYSTEM_ID, "fhGmOverride")),
      });
      const v = profile.allVariants.find((x) => x.fullId === vid);
      if (!v || !this.actor) return;
      const dt = ev.originalEvent?.dataTransfer ?? ev.dataTransfer;
      dt?.setData("text/plain", JSON.stringify({
        type: "ForceHubMacro",
        kind: "power",
        actorId: this.actor.id,
        powerQuery: v.fullId,
        label: v.label,
        img: v.macroImg || v.itemImg || "icons/svg/aura.svg",
      }));
    });

    html.find(".fh-panel input, .fh-panel select").on("change", (ev) => {
      const el = ev.currentTarget;
      const name = el.name;
      if (!name) return;
      if (el.type === "checkbox") this.draftConfig[name] = el.checked;
      else if (el.type === "number") this.draftConfig[name] = Number(el.value) || 0;
      else this.draftConfig[name] = el.value;
      this.render(true);
    });

    html.find('[data-action="cast"]').on("click", async () => {
      const profile = ActorTreeParser.buildActorProfile(this.actor, {
        gmOverride: game.user.isGM && Boolean(game.settings.get(SYSTEM_ID, "fhGmOverride")),
      });
      const variant = profile.allVariants.find((x) => x.fullId === this.selectedVariantId);
      if (!variant) return;
      await ForceEngine.executeVariant(this.actor, variant, this.draftConfig);
      this.render(true);
    });

    html.find('[data-action="save"]').on("click", async () => {
      if (!this.selectedVariantId) return;
      await UserStateStore.savePowerPrefs(this.selectedVariantId, this.actor, this.draftConfig);
      ui.notifications.info("Power preferences saved.");
    });

    html.find('[data-action="reset"]').on("click", async () => {
      if (!this.selectedVariantId) return;
      await UserStateStore.clearPowerPrefs(this.selectedVariantId, this.actor);
      const profile = ActorTreeParser.buildActorProfile(this.actor, {
        gmOverride: game.user.isGM && Boolean(game.settings.get(SYSTEM_ID, "fhGmOverride")),
      });
      const variant = profile.allVariants.find((x) => x.fullId === this.selectedVariantId);
      if (variant) this.#loadDraft(variant);
      this.render(true);
    });

    html.find('[data-action="macro"]').on("click", async () => {
      const profile = ActorTreeParser.buildActorProfile(this.actor, {
        gmOverride: game.user.isGM && Boolean(game.settings.get(SYSTEM_ID, "fhGmOverride")),
      });
      const variant = profile.allVariants.find((x) => x.fullId === this.selectedVariantId);
      if (!variant || !this.actor) return;
      await globalThis.ForceHub?.createPowerMacro(this.actor, variant);
    });

    html.find(".fh-talent-search").on("input", (ev) => {
      this.talentSearch = ev.currentTarget.value || "";
      this.render(true);
    });

    html.find(".fh-show-passive").on("change", (ev) => {
      this.showPassiveTalents = ev.currentTarget.checked;
      this.render(true);
    });

    html.find(".fh-sig-search").on("input", (ev) => {
      this.signatureSearch = ev.currentTarget.value || "";
      this.render(true);
    });

    html.find('[data-action="use-sig"]').on("click", async (ev) => {
      const sigId = ev.currentTarget.dataset.sigId;
      if (sigId && this.actor) await globalThis.ForceHub?.useSignature(this.actor, sigId);
    });

    html.find('[data-action="macro-sig"]').on("click", async (ev) => {
      const sigId = ev.currentTarget.dataset.sigId;
      const item = this.actor?.items?.get(sigId);
      if (item && this.actor) await globalThis.ForceHub?.createSignatureMacro(this.actor, item);
    });

    html.find(".fh-sig-card").on("dragstart", (ev) => {
      const sigId = ev.currentTarget.dataset.sigId;
      const item = this.actor?.items?.get(sigId);
      if (!item || !this.actor) return;
      const img = item.img && !item.img.includes("item-bag") && !item.img.includes("mystery-man")
        ? item.img
        : "systems/starwarsffg/images/force-hub/signature.svg";
      const dt = ev.originalEvent?.dataTransfer ?? ev.dataTransfer;
      dt?.setData("text/plain", JSON.stringify({
        type: "ForceHubMacro",
        kind: "signature",
        actorId: this.actor.id,
        itemId: item.id,
        label: item.name,
        img,
      }));
    });

    html.find('[data-action="use-talent"]').on("click", async (ev) => {
      const key = ev.currentTarget.dataset.talentKey;
      const profile = ActorTreeParser.buildActorProfile(this.actor);
      const list = this.showPassiveTalents ? profile.talents : profile.forceTalents;
      const t = list.find((x) => x.key === key);
      if (t) await ForceEngine.executeTalent(this.actor, t);
    });

    html.find('[data-action="macro-talent"]').on("click", async (ev) => {
      const key = ev.currentTarget.dataset.talentKey;
      const profile = ActorTreeParser.buildActorProfile(this.actor);
      const list = this.showPassiveTalents ? profile.talents : profile.forceTalents;
      const t = list.find((x) => x.key === key);
      if (t && this.actor) await globalThis.ForceHub?.createTalentMacro(this.actor, t);
    });

    html.find(".fh-talent-card").on("dragstart", (ev) => {
      const key = ev.currentTarget.dataset.talentKey;
      const profile = ActorTreeParser.buildActorProfile(this.actor);
      const list = this.showPassiveTalents ? profile.talents : profile.forceTalents;
      const t = list.find((x) => x.key === key);
      if (!t || !this.actor) return;
      const dt = ev.originalEvent?.dataTransfer ?? ev.dataTransfer;
      dt?.setData("text/plain", JSON.stringify({
        type: "ForceHubMacro",
        kind: "talent",
        actorId: this.actor.id,
        talentKey: t.key,
        label: t.name,
        img: t.img && !t.img.includes("icons/svg/aura.svg") ? t.img : "systems/starwarsffg/images/force-hub/talent.svg",
      }));
    });

    html.find(".fh-set-sounds").on("change", (ev) => game.settings.set(SYSTEM_ID, "fhEnableSounds", ev.currentTarget.checked));
    html.find(".fh-set-volume").on("change", (ev) => game.settings.set(SYSTEM_ID, "fhSoundVolume", Number(ev.currentTarget.value)));
    html.find(".fh-set-shake").on("change", (ev) => game.settings.set(SYSTEM_ID, "fhEnableScreenShake", ev.currentTarget.checked));
    html.find(".fh-set-strict").on("change", (ev) => game.settings.set(SYSTEM_ID, "fhStrictTreeLocks", ev.currentTarget.checked));
    html.find("[data-sound-test]").on("click", (ev) => ForceAudioFX.play(ev.currentTarget.dataset.soundTest, ev.currentTarget.dataset.soundEvent || "success"));
  }
}
