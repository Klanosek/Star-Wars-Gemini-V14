# Star Wars FFG (v14) + Force Hub

Enhanced **Star Wars FFG** Foundry VTT v14 system including **Force Hub**, custom PIXI VFX, matching SVG macro icons, per-power SFX discovery, RAW **Protect**, **Parry / Reflect**, **Signature Abilities**, **Stun Setting**, and **Critical Injury (d100)** automation.

## Installation
1. Back up your existing `Data/systems/starwarsffg` folder.
2. Place this `starwarsffg` folder inside your Foundry `Data/systems/` directory.
3. Launch or restart Foundry VTT.

## Key Features
- **Force Hub** (header button, Force Powers section, token control toolbar, or click any power's dice icon; `Shift+Click` = instant cast, `Alt+Click` = legacy roll).
- **Power Tree Parsing** across all 16 upgrade slots (Control, Range, Magnitude, Strength, Duration, Mastery) with live Force pip budgeting and GM Override.
- **Light / Dark Side Themes** (white-gold vs crimson-obsidian) + Dark Side Temptation dialog.
- **Active Protect Barrier & Reactions** (1-round ActiveEffect, persistent PIXI shield dome, Duration support, Mastery Reflect, Light & Dark Side Destiny flipping).
- **Lightsaber Parry & Reflect** (weapon checkbox, `+3 Strain`, `2 + rank` reduction before Soak, Improved Parry / Reflect on Despair or 3+ Threat).
- **Stun Setting** toggle in `RollBuilderFFG` (deals Strain reduced by Soak; converts to Wounds for Minions/Rivals).
- **Critical Injuries (d100)** button shown only when an attack actually deals damage (> 0) with sufficient Advantage/Triumph (supports Vicious, existing crits, extra activations, auto-adds to sheet).
- **Signature Abilities** tab with search, chat cards, and hotbar macros.
- **Custom SFX**: drop `.mp3/.ogg/.wav/.webm/.m4a` files into `sounds/` (see the Settings tab in Force Hub for exact filenames and live detection).
