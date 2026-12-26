import { ForceAudioFX } from "./force-sfx.js";

const SYSTEM_ID = "starwarsffg";

function esc(str = "") {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

// Oficjalna tabela Critical Injuries (Star Wars FFG: EotE / AoR / FaD / SWR04)
export const FFG_CRITICAL_TABLE = [
  { min: 1,   max: 5,   name: "Minor Nick",         severity: "Easy",     desc: "Target suffers 1 strain." },
  { min: 6,   max: 10,  name: "Slowed Down",        severity: "Easy",     desc: "Target may only act during the last allied Initiative slot on their next turn." },
  { min: 11,  max: 15,  name: "Sudden Jolt",        severity: "Easy",     desc: "Target drops whatever they are holding." },
  { min: 16,  max: 20,  name: "Distracted",         severity: "Easy",     desc: "Target cannot perform their free maneuver during their next turn." },
  { min: 21,  max: 25,  name: "Off-Balance",        severity: "Easy",     desc: "Add a Setback die to the target's next skill check." },
  { min: 26,  max: 30,  name: "Discouraging Wound", severity: "Easy",     desc: "Flip 1 light side Destiny Point to a dark side Destiny Point (reverse for NPCs)." },
  { min: 31,  max: 35,  name: "Stunned",            severity: "Easy",     desc: "Target is staggered until the end of their next turn." },
  { min: 36,  max: 40,  name: "Stinger",            severity: "Easy",     desc: "Increase the difficulty of the target's next check by one." },
  { min: 41,  max: 45,  name: "Bowled Over",        severity: "Average",  desc: "Target is knocked prone and suffers 1 strain." },
  { min: 46,  max: 50,  name: "Head Ringer",        severity: "Average",  desc: "Increase the difficulty of all Intellect and Cunning checks by one until end of encounter." },
  { min: 51,  max: 55,  name: "Fearsome Wound",     severity: "Average",  desc: "Increase the difficulty of all Presence and Willpower checks by one until end of encounter." },
  { min: 56,  max: 60,  name: "Agonizing Wound",    severity: "Average",  desc: "Increase the difficulty of all Brawn and Agility checks by one until end of encounter." },
  { min: 61,  max: 65,  name: "Slightly Dazed",     severity: "Average",  desc: "Target is disoriented until the end of the encounter." },
  { min: 66,  max: 70,  name: "Scattered Senses",   severity: "Average",  desc: "Target removes all Boost dice from skill checks until the end of the encounter." },
  { min: 71,  max: 75,  name: "Hamstrung",          severity: "Average",  desc: "Target loses their free maneuver until the end of the encounter." },
  { min: 76,  max: 80,  name: "Overpowered",        severity: "Average",  desc: "Target leaves themselves open; the attacker may immediately make another free attack with the same pool." },
  { min: 81,  max: 85,  name: "Winded",             severity: "Average",  desc: "Target cannot voluntarily suffer strain to activate abilities or gain extra maneuvers until end of encounter." },
  { min: 86,  max: 90,  name: "Compromised",        severity: "Average",  desc: "Increase the difficulty of all skill checks by one until end of encounter." },
  { min: 91,  max: 95,  name: "At the Brink",       severity: "Hard",     desc: "Target suffers 1 strain each time they perform an action." },
  { min: 96,  max: 100, name: "Crippled",           severity: "Hard",     desc: "One limb (chosen by GM) is crippled until healed or replaced (+1 difficulty to checks using it)." },
  { min: 101, max: 105, name: "Maimed",             severity: "Hard",     desc: "One limb (chosen by GM) is permanently lost. All other actions add 1 Setback unless replaced." },
  { min: 106, max: 110, name: "Horrific Injury",    severity: "Hard",     randomChar: true, desc: "A random characteristic is treated as 1 point lower until this Critical Injury is healed." },
  { min: 111, max: 115, name: "Temporarily Lame",   severity: "Hard",     desc: "Target cannot perform more than one maneuver per turn until this Critical Injury is healed." },
  { min: 116, max: 120, name: "Blinded",            severity: "Hard",     desc: "Target can no longer see. Upgrade difficulty of all checks twice (Perception and Vigilance three times)." },
  { min: 121, max: 125, name: "Knocked Senseless",  severity: "Hard",     desc: "Target is staggered for the remainder of the encounter." },
  { min: 126, max: 130, name: "Gruesome Injury",    severity: "Daunting", randomChar: true, desc: "A random characteristic is PERMANENTLY reduced by 1 (minimum 1)." },
  { min: 131, max: 140, name: "Bleeding Out",       severity: "Daunting", desc: "Suffer 1 wound and 1 strain at the start of every turn. For every 5 wounds beyond threshold, suffer another Critical Injury." },
  { min: 141, max: 150, name: "The End Is Nigh",    severity: "Daunting", desc: "Target dies after the last Initiative slot during the next round." },
  { min: 151, max: 999, name: "Dead",               severity: "—",        desc: "Complete, irreversible death." },
];

function lookupRandomChar(d10) {
  if (d10 <= 3) return "Brawn";
  if (d10 <= 6) return "Agility";
  if (d10 === 7) return "Intellect";
  if (d10 === 8) return "Cunning";
  if (d10 === 9) return "Presence";
  return "Willpower";
}

export class ForceCrits {
  static lookup(total) {
    const val = Math.max(1, Number(total) || 1);
    return FFG_CRITICAL_TABLE.find((e) => val >= e.min && val <= e.max) ?? FFG_CRITICAL_TABLE[FFG_CRITICAL_TABLE.length - 1];
  }

  static extractCritRating(weaponLike) {
    const raw = weaponLike?.system?.crit?.adjusted ?? weaponLike?.system?.crit?.value;
    const n = Number(raw);
    return Number.isFinite(n) && n > 0 ? Math.trunc(n) : 0;
  }

  static extractVicious(weaponLike) {
    const mods = [
      ...(weaponLike?.system?.adjusteditemmodifier ?? []),
      ...(weaponLike?.system?.itemmodifier ?? []),
    ];
    let vicious = 0;
    for (const m of mods) {
      const name = String(m?.name || "").trim().toLowerCase();
      if (name === "vicious") {
        const rank = Math.max(1, Number(m?.system?.rank_current ?? m?.system?.rank) || 1);
        vicious = Math.max(vicious, rank);
      }
    }
    const special = String(weaponLike?.system?.special?.value || "");
    const match = special.match(/\bvicious\s*(\d+)/i);
    if (match) vicious = Math.max(vicious, Number(match[1]) || 0);
    return vicious;
  }

  static countPossibleTriggers(critRating, advantage = 0, triumph = 0) {
    const cr = Number(critRating) || 0;
    if (cr <= 0) return 0;
    const adv = Math.max(0, Number(advantage) || 0);
    const tri = Math.max(0, Number(triumph) || 0);
    return tri + Math.floor(adv / cr);
  }

  static getExistingCritCount(actor) {
    if (!actor?.items) return 0;
    return actor.items.filter((i) => i.type === "criticalinjury").length;
  }

  static async rollCriticalInjury({
    attacker = null,
    targetActor = null,
    targetToken = null,
    weaponName = "Weapon",
    vicious = 0,
    extraBonus = 0,
    addToSheet = true,
  }) {
    const existingCrits = this.getExistingCritCount(targetActor);
    const existingBonus = existingCrits * 10;
    const viciousBonus = Math.max(0, Number(vicious) || 0) * 10;
    const extra = Math.max(0, Number(extraBonus) || 0);
    const totalMod = existingBonus + viciousBonus + extra;

    const roll = new Roll("1d100");
    await roll.evaluate();
    let diceAnimated3D = false;
    if (game.dice3d?.showForRoll) {
      try {
        await game.dice3d.showForRoll(roll, game.user, true);
        diceAnimated3D = true;
      } catch (_e) {
        // Dice So Nice wyłączone
      }
    }

    const rawRoll = Number(roll.total) || 1;
    const finalTotal = rawRoll + totalMod;
    const entry = this.lookup(finalTotal);

    let charNote = "";
    if (entry.randomChar) {
      const cRoll = new Roll("1d10");
      await cRoll.evaluate();
      const charName = lookupRandomChar(Number(cRoll.total) || 1);
      charNote = ` Rolled characteristic (1d10=${cRoll.total}): <b>${charName}</b>.`;
    }

    let addedNote = "";
    const targetName = targetToken?.name || targetActor?.name || "Target";
    if (addToSheet && targetActor) {
      if (targetActor.type === "minion") {
        addedNote = "Minion RAW: a single Critical Injury immediately defeats 1 minion in the group.";
      } else {
        try {
          const sevMap = { Easy: 1, Average: 2, Hard: 3, Daunting: 4, "—": 0 };
          const sevNum = sevMap[entry.severity] ?? 1;
          const created = await targetActor.createEmbeddedDocuments("Item", [
            {
              name: `${entry.name} (${finalTotal})`,
              type: "criticalinjury",
              img: "icons/svg/blood.svg",
              system: {
                description: `<p><b>[${entry.min}–${entry.max >= 999 ? "+" : entry.max}] ${entry.name}</b> (${entry.severity})</p><p>${entry.desc}${charNote}</p><p><i>Source: ${esc(weaponName)}${attacker ? ` (${esc(attacker.name)})` : ""}</i></p>`,
                min: Number(entry.min) || 0,
                max: Number(entry.max >= 999 ? 151 : entry.max) || 0,
                severity: sevNum,
              },
            },
          ]);
          addedNote = created?.length > 0
            ? `Added to sheet: ${targetName}.`
            : `Failed to add Critical Injury to sheet: ${targetName}.`;
        } catch (err) {
          console.error("SWFFG ForceHub | Error adding criticalinjury:", err);
          addedNote = "Could not automatically add the criticalinjury item to the sheet.";
        }
      }
    }

    ForceAudioFX.play("crit", "success");

    const modParts = [];
    if (existingBonus > 0) modParts.push(`+${existingBonus} (${existingCrits} crit(s))`);
    if (viciousBonus > 0) modParts.push(`+${viciousBonus} (Vicious ${vicious})`);
    if (extra > 0) modParts.push(`+${extra} (extra activations)`);
    const modText = modParts.length ? ` ${modParts.join(" ")}` : "";
    const rangeLabel = entry.max >= 999 ? "151+" : `${String(entry.min).padStart(2, "0")}–${String(entry.max).padStart(2, "0")}`;

    const msgData = {
      user: game.user.id,
      speaker: attacker ? ChatMessage.getSpeaker({ actor: attacker }) : undefined,
      content: `
        <div class="fh-chat-card is-dark fh-crit-card">
          <div class="fh-chat-head">
            <img class="fh-svg-chat" src="systems/starwarsffg/images/force-hub/harm.svg" alt="" />
            <div>
              <div class="fh-chat-title">Critical Injury: ${esc(entry.name)}</div>
              <div class="fh-chat-sub">${esc(targetName)} • ${esc(weaponName)} • Healing difficulty: <b>${esc(entry.severity)}</b></div>
            </div>
          </div>
          <div class="fh-crit-roll-line">d100: <b>${rawRoll}</b>${esc(modText)} = <b class="fh-crit-total">${finalTotal}</b> <span class="fh-crit-range">[${rangeLabel}]</span></div>
          <div class="fh-chat-status">${esc(entry.desc)}${charNote}</div>
          ${addedNote ? `<div class="fh-crit-added"><i class="fa-solid fa-kit-medical"></i> ${esc(addedNote)}</div>` : ""}
        </div>
      `,
      rolls: [roll],
      flags: { [SYSTEM_ID]: { forceHub: true, criticalInjury: true } },
    };
    if (diceAnimated3D) {
      msgData.sound = null;
      msgData.flags["dice-so-nice"] = { skip: true };
      msgData.flags["polyhedron-3d-dice"] = { skip: true };
    }

    await ChatMessage.create(msgData);

    return { rawRoll, finalTotal, entry, charNote, addedNote };
  }
}
