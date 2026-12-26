const SYSTEM_ID = "starwarsffg";
const SOUNDS_DIR = "systems/starwarsffg/sounds";

const clampNumber = (val, min, max) => Math.min(Math.max(val, min), max);

export const FORCE_SOUND_GUIDE = [
  { key: "push", file: "Push.mp3", label: "Move: Push" },
  { key: "pull", file: "Pull.mp3", label: "Move: Pull" },
  { key: "move", file: "Throw.mp3", label: "Move: Hurl Object (throw)" },
  { key: "move:impact", file: "Impact.mp3", label: "Move: Hurl Object (impact)" },
  { key: "jump", file: "ForceJump.mp3", label: "Enhance: Force Leap" },
  { key: "athletics", file: "Athletics.mp3", label: "Enhance: Athletics" },
  { key: "coordination", file: "Coordination.mp3", label: "Enhance: Coordination" },
  { key: "resilience", file: "Resilience.mp3", label: "Enhance: Resilience" },
  { key: "protect", file: "Protect.mp3", label: "Protect" },
  { key: "lightning", file: "Lightning.mp3", label: "Unleash" },
  { key: "heal", file: "Heal.mp3", label: "Heal" },
  { key: "harm", file: "Harm.mp3", label: "Harm" },
  { key: "sense", file: "Sense.mp3", label: "Sense: Lifeforms (local)" },
  { key: "thoughts", file: "ReadThoughts.mp3", label: "Sense: Read Thoughts (local)" },
  { key: "bind", file: "Bind.mp3", label: "Bind" },
  { key: "mindtrick", file: "MindTrick.mp3", label: "Influence: Mind Trick" },
  { key: "mindstrain", file: "MindStrain.mp3", label: "Influence: Mind Strain" },
  { key: "misdirect", file: "Misdirect.mp3", label: "Misdirect" },
  { key: "suppress", file: "Suppress.mp3", label: "Suppress" },
  { key: "foresee", file: "Foresee.mp3", label: "Foresee (local)" },
  { key: "meditation", file: "BattleMeditation.mp3", label: "Battle Meditation" },
  { key: "seek", file: "Seek.mp3", label: "Seek (local)" },
  { key: "manipulate", file: "Manipulate.mp3", label: "Manipulate" },
  { key: "flow", file: "Flow.mp3", label: "Ebb/Flow: Flow" },
  { key: "ebb", file: "Ebb.mp3", label: "Ebb/Flow: Ebb" },
  { key: "farsight", file: "Farsight.mp3", label: "Farsight (local)" },
  { key: "alter", file: "Alter.mp3", label: "Alter" },
  { key: "conjure", file: "Conjure.mp3", label: "Conjure" },
  { key: "imbue", file: "Imbue.mp3", label: "Imbue" },
  { key: "aura", file: "Aura.mp3", label: "Talents / custom powers" },
  { key: "mind", file: "Mind.mp3", label: "Custom (opposed check)" },
  { key: "parry", file: "Parry.mp3", label: "Reaction: Parry (lightsaber)" },
  { key: "reflect", file: "Reflect.mp3", label: "Reaction: Reflect (deflect)" },
  { key: "signature", file: "Signature.mp3", label: "Signature Ability" },
  { key: "crit", file: "Crit.mp3", label: "Critical Injury (d100)" },
  { key: "fail", file: "Fail.mp3", label: "Global check failure" },
];

const DEFAULT_POWER_SOUNDS = {
  push:         { success: `${SOUNDS_DIR}/Push.mp3`,      volume: 1.0,  localOnly: false },
  pull:         { success: `${SOUNDS_DIR}/Pull.mp3`,      volume: 1.0,  localOnly: false },
  move:         { success: `${SOUNDS_DIR}/Throw.mp3`,     impact: "", volume: 1.0, localOnly: false },
  jump:         { success: `${SOUNDS_DIR}/ForceJump.mp3`, volume: 0.9,  localOnly: false },
  athletics:    { success: `${SOUNDS_DIR}/ForceJump.mp3`, volume: 0.65, localOnly: false },
  coordination: { success: `${SOUNDS_DIR}/ForceJump.mp3`, volume: 0.65, localOnly: false },
  resilience:   { success: `${SOUNDS_DIR}/Sense.mp3`,     volume: 0.65, localOnly: false },
  protect:      { success: `${SOUNDS_DIR}/Sense.mp3`,     volume: 0.7,  localOnly: false },
  lightning:    { success: `${SOUNDS_DIR}/Lightning.mp3`, volume: 1.0,  localOnly: false },
  heal:         { success: `${SOUNDS_DIR}/Sense.mp3`,     volume: 0.7,  localOnly: false },
  harm:         { success: `${SOUNDS_DIR}/Pull.mp3`,      volume: 0.75, localOnly: false },
  sense:        { success: `${SOUNDS_DIR}/Sense.mp3`,     volume: 0.85, localOnly: true  },
  thoughts:     { success: `${SOUNDS_DIR}/Sense.mp3`,     volume: 0.7,  localOnly: true  },
  bind:         { success: `${SOUNDS_DIR}/Pull.mp3`,      volume: 0.75, localOnly: false },
  mindtrick:    { success: `${SOUNDS_DIR}/Sense.mp3`,     volume: 0.65, localOnly: false },
  mindstrain:   { success: `${SOUNDS_DIR}/Lightning.mp3`, volume: 0.6,  localOnly: false },
  misdirect:    { success: `${SOUNDS_DIR}/Sense.mp3`,     volume: 0.65, localOnly: false },
  suppress:     { success: `${SOUNDS_DIR}/Pull.mp3`,      volume: 0.65, localOnly: false },
  foresee:      { success: `${SOUNDS_DIR}/Sense.mp3`,     volume: 0.7,  localOnly: true  },
  meditation:   { success: `${SOUNDS_DIR}/Sense.mp3`,     volume: 0.75, localOnly: false },
  seek:         { success: `${SOUNDS_DIR}/Sense.mp3`,     volume: 0.75, localOnly: true  },
  manipulate:   { success: `${SOUNDS_DIR}/Throw.mp3`,     volume: 0.6,  localOnly: false },
  flow:         { success: `${SOUNDS_DIR}/Sense.mp3`,     volume: 0.65, localOnly: false },
  ebb:          { success: `${SOUNDS_DIR}/Pull.mp3`,      volume: 0.65, localOnly: false },
  farsight:     { success: `${SOUNDS_DIR}/Sense.mp3`,     volume: 0.75, localOnly: true  },
  alter:        { success: `${SOUNDS_DIR}/Throw.mp3`,     volume: 0.7,  localOnly: false },
  conjure:      { success: `${SOUNDS_DIR}/Sense.mp3`,     volume: 0.7,  localOnly: false },
  imbue:        { success: `${SOUNDS_DIR}/Sense.mp3`,     volume: 0.7,  localOnly: false },
  aura:         { success: `${SOUNDS_DIR}/Sense.mp3`,     volume: 0.55, localOnly: false },
  mind:         { success: `${SOUNDS_DIR}/Sense.mp3`,     volume: 0.6,  localOnly: false },
  beam:         { success: `${SOUNDS_DIR}/Pull.mp3`,      volume: 0.65, localOnly: false },
  parry:        { success: `${SOUNDS_DIR}/ForceJump.mp3`, volume: 0.85, localOnly: false },
  reflect:      { success: `${SOUNDS_DIR}/Lightning.mp3`, volume: 0.75, localOnly: false },
  signature:    { success: `${SOUNDS_DIR}/Sense.mp3`,     volume: 0.75, localOnly: false },
  crit:         { success: `${SOUNDS_DIR}/Lightning.mp3`, volume: 0.85, localOnly: false },
};

const ALIAS_MAP = {
  push: "push:success",
  movepush: "push:success",
  pull: "pull:success",
  movepull: "pull:success",
  throw: "move:success",
  move: "move:success",
  hurl: "move:success",
  hurlobject: "move:success",
  impact: "move:impact",
  throwimpact: "move:impact",
  moveimpact: "move:impact",
  forcejump: "jump:success",
  forceleap: "jump:success",
  jump: "jump:success",
  leap: "jump:success",
  athletics: "athletics:success",
  enhanceathletics: "athletics:success",
  coordination: "coordination:success",
  enhancecoordination: "coordination:success",
  resilience: "resilience:success",
  enhanceresilience: "resilience:success",
  protect: "protect:success",
  lightning: "lightning:success",
  unleash: "lightning:success",
  heal: "heal:success",
  harm: "harm:success",
  sense: "sense:success",
  senselifeforms: "sense:success",
  lifeforms: "sense:success",
  readthoughts: "thoughts:success",
  thoughts: "thoughts:success",
  bind: "bind:success",
  mindtrick: "mindtrick:success",
  influence: "mindtrick:success",
  mindstrain: "mindstrain:success",
  misdirect: "misdirect:success",
  conceal: "misdirect:success",
  suppress: "suppress:success",
  foresee: "foresee:success",
  battlemeditation: "meditation:success",
  meditation: "meditation:success",
  seek: "seek:success",
  manipulate: "manipulate:success",
  flow: "flow:success",
  ebb: "ebb:success",
  farsight: "farsight:success",
  alter: "alter:success",
  conjure: "conjure:success",
  imbue: "imbue:success",
  aura: "aura:success",
  mind: "mind:success",
  beam: "beam:success",
  parry: "parry:success",
  reflect: "reflect:success",
  signature: "signature:success",
  signatureability: "signature:success",
  crit: "crit:success",
  critical: "crit:success",
  criticalinjury: "crit:success",
  fail: "global:fail",
};

export class ForceAudioFX {
  static #discoveredSounds = new Map();

  static hasCustomSound(key) {
    const mapKey = key === "fail" ? "global:fail" : key.includes(":") ? key : `${key}:success`;
    return this.#discoveredSounds.has(mapKey);
  }

  static getDiscoveredPath(key) {
    const mapKey = key === "fail" ? "global:fail" : key.includes(":") ? key : `${key}:success`;
    return this.#discoveredSounds.get(mapKey) || null;
  }

  static async discoverSystemSounds() {
    const FilePickerCls =
      foundry.applications?.apps?.FilePicker?.implementation ?? globalThis.FilePicker;
    if (!FilePickerCls?.browse || !game.user?.can?.("FILES_BROWSE")) return;

    try {
      const res = await FilePickerCls.browse("data", SOUNDS_DIR);
      const files = Array.isArray(res?.files) ? res.files : [];
      this.#discoveredSounds.clear();

      for (const filePath of files) {
        if (!/\.(mp3|ogg|wav|webm|m4a)$/i.test(filePath)) continue;
        const rawName = decodeURIComponent(filePath.split("/").pop() || "");
        const baseName = rawName.replace(/\.[^.]+$/, "").toLowerCase().replace(/[\s_-]+/g, "");
        const mappedKey = ALIAS_MAP[baseName];
        if (mappedKey && !this.#discoveredSounds.has(mappedKey)) {
          this.#discoveredSounds.set(mappedKey, filePath);
        }
      }
    } catch (_err) {
      // Fallback do DEFAULT_POWER_SOUNDS
    }
  }

  static play(soundKey, eventType = "success") {
    try {
      if (!game.settings.get(SYSTEM_ID, "fhEnableSounds")) return;
      const key = eventType === "fail" ? "fail" : soundKey;
      const cfg = DEFAULT_POWER_SOUNDS[soundKey] ?? DEFAULT_POWER_SOUNDS.aura;
      const discoveredKey = key === "fail" ? "global:fail" : `${soundKey}:${eventType}`;
      const src = this.#discoveredSounds.get(discoveredKey) || String(cfg[eventType] ?? "").trim();
      if (!src) return;

      let masterVol = Number(game.settings.get(SYSTEM_ID, "fhSoundVolume"));
      if (Number.isNaN(masterVol)) masterVol = 0.8;
      const volume = clampNumber(masterVol * (Number(cfg.volume) || 1), 0, 1);
      if (volume <= 0) return;

      const AudioHelperCls = foundry.audio?.AudioHelper ?? globalThis.AudioHelper;
      if (!AudioHelperCls?.play) return;

      const maybePromise = AudioHelperCls.play(
        { src, volume, autoplay: true, loop: false },
        !cfg.localOnly
      );
      if (maybePromise?.catch) {
        maybePromise.catch((err) => console.warn(`SWFFG ForceHub | Audio file error "${src}":`, err));
      }
    } catch (err) {
      console.warn("SWFFG ForceHub | Audio exception:", err);
    }
  }
}
