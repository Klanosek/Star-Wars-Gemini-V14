const SYSTEM_ID = "starwarsffg";
const CONTAINER_NAME = "fhProtectShield";

export class ForceProtectShieldFX {
  static #entries = new Map();
  static #tickBound = null;

  static getActiveFlag(actor) {
    if (!actor?.effects) return null;
    const eff = actor.effects.find((e) => !e.disabled && Boolean(e.getFlag?.(SYSTEM_ID, "forceProtect")));
    return eff ? eff.getFlag(SYSTEM_ID, "forceProtect") : null;
  }

  static #ensureTicker() {
    if (this.#tickBound || !canvas?.app?.ticker) return;
    this.#tickBound = () => this.#onTick();
    canvas.app.ticker.add(this.#tickBound);
  }

  static #stopTickerIfEmpty() {
    if (this.#entries.size === 0 && this.#tickBound && canvas?.app?.ticker) {
      canvas.app.ticker.remove(this.#tickBound);
      this.#tickBound = null;
    }
  }

  static #onTick() {
    const t = performance.now() * 0.001;
    for (const [tokenId, entry] of Array.from(this.#entries.entries())) {
      if (!entry.container || entry.container.destroyed || !entry.token || entry.token.destroyed) {
        this.#entries.delete(tokenId);
        continue;
      }
      const { rotRing, outerRing, dome, fp } = entry;
      const pulse = 0.5 + 0.5 * Math.sin(t * (fp.allAttacks ? 2.6 : 4.2));
      dome.alpha = (fp.allAttacks ? 0.14 : 0.09) + pulse * 0.09;
      rotRing.rotation = t * (fp.side === "dark" ? -1.1 : 0.9);
      rotRing.alpha = 0.62 + pulse * 0.32;
      if (outerRing) {
        outerRing.rotation = -t * 0.65;
        outerRing.alpha = 0.42 + pulse * 0.34;
      }
    }
    this.#stopTickerIfEmpty();
  }

  static removeFromToken(token) {
    if (!token) return;
    const existing = this.#entries.get(token.id);
    if (existing?.container && !existing.container.destroyed) {
      existing.container.destroy({ children: true });
    }
    this.#entries.delete(token.id);
    const child = token.children?.find?.((c) => c.name === CONTAINER_NAME);
    if (child && !child.destroyed) child.destroy({ children: true });
    this.#stopTickerIfEmpty();
  }

  static syncToken(token) {
    if (!token?.actor || token.destroyed) return;
    const fp = this.getActiveFlag(token.actor);
    if (!fp) {
      this.removeFromToken(token);
      return;
    }

    const gs = canvas?.grid?.size ?? 100;
    const w = token.w ?? gs;
    const h = token.h ?? gs;
    const radius = Math.max(w, h) * 0.56;
    const key = `${radius.toFixed(0)}|${fp.side}|${fp.allAttacks ? 1 : 0}|${fp.hasMastery ? 1 : 0}`;

    const current = this.#entries.get(token.id);
    if (current && !current.container.destroyed && current.key === key && current.container.parent === token) {
      current.fp = fp;
      current.container.position.set(w * 0.5, h * 0.5);
      return;
    }

    this.removeFromToken(token);

    const isDark = fp.side === "dark";
    const mainColor = isDark ? 0xdc2626 : 0x38bdf8;
    const coreColor = isDark ? 0xff4d4d : 0xe0f2fe;
    const accentColor = isDark ? 0x7f1d1d : 0xfbbf24;

    const container = new PIXI.Container();
    container.name = CONTAINER_NAME;
    container.eventMode = "none";
    container.position.set(w * 0.5, h * 0.5);

    // Półprzezroczysta kopuła tarczy
    const dome = new PIXI.Graphics();
    dome.beginFill(mainColor, 0.85);
    dome.drawCircle(0, 0, radius);
    dome.endFill();
    dome.lineStyle(2.2, coreColor, 0.72);
    dome.drawCircle(0, 0, radius);
    dome.blendMode = PIXI.BLEND_MODES.ADD;

    // Obracające się łuki ochronne (ciągłe dla Duration, segmentowe dla 1-hit)
    const rotRing = new PIXI.Graphics();
    rotRing.blendMode = PIXI.BLEND_MODES.ADD;
    if (fp.allAttacks) {
      rotRing.lineStyle(3.2, mainColor, 0.85);
      rotRing.drawCircle(0, 0, radius + 3);
      rotRing.lineStyle(2.2, coreColor, 0.95);
      for (let i = 0; i < 3; i++) {
        const a0 = i * ((Math.PI * 2) / 3);
        rotRing.arc(0, 0, radius + 3, a0, a0 + 0.95);
      }
    } else {
      rotRing.lineStyle(3, coreColor, 0.92);
      for (let i = 0; i < 4; i++) {
        const a0 = i * (Math.PI * 0.5);
        rotRing.arc(0, 0, radius + 3, a0, a0 + 0.78);
      }
    }

    container.addChild(dome, rotRing);

    // Podwójna obwódka dla Mastery: Reflect
    let outerRing = null;
    if (fp.hasMastery) {
      outerRing = new PIXI.Graphics();
      outerRing.blendMode = PIXI.BLEND_MODES.ADD;
      outerRing.lineStyle(1.8, accentColor, 0.9);
      outerRing.drawCircle(0, 0, radius + 9);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        const px = Math.cos(a) * (radius + 9);
        const py = Math.sin(a) * (radius + 9);
        outerRing.beginFill(coreColor, 0.95);
        outerRing.drawCircle(px, py, 2.8);
        outerRing.endFill();
      }
      container.addChild(outerRing);
    }

    token.addChild(container);
    this.#entries.set(token.id, { token, container, dome, rotRing, outerRing, fp, key });
    this.#ensureTicker();
  }

  static syncActor(actor) {
    if (!actor || !canvas?.ready) return;
    for (const token of canvas.tokens?.placeables ?? []) {
      if (!token.actor) continue;
      const sameToken = actor.isToken && actor.token?.id && token.id === actor.token.id;
      const sameLinked = !actor.isToken && token.document?.actorLink && token.actor.id === actor.id;
      if (token.actor === actor || sameToken || sameLinked) {
        this.syncToken(token);
      }
    }
  }

  static syncAllTokens() {
    if (!canvas?.ready) return;
    for (const token of canvas.tokens?.placeables ?? []) {
      this.syncToken(token);
    }
  }

  static clearAll() {
    for (const entry of this.#entries.values()) {
      if (entry.container && !entry.container.destroyed) {
        entry.container.destroy({ children: true });
      }
    }
    this.#entries.clear();
    if (this.#tickBound && canvas?.app?.ticker) {
      canvas.app.ticker.remove(this.#tickBound);
      this.#tickBound = null;
    }
  }
}
