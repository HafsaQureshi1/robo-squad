# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

(A Three.js + Vite web game that ships as an Android APK through Capacitor. It is played in portrait, held in one hand, and steered with a finger drag. Browser play is not a goal.)

## Users

Casual mobile gamers who play short sessions on Android phones. The owner (Hafsa) reviews every look herself and decides what ships.

## Product Purpose

Robo Squad is a level-based squad-runner shooter. A squad of blue robots auto-fires down a bridge road. The player steers through math gates (+N, −N, xN, ÷N) to grow the squad, smashes a zombie horde and supply crates, dodges laser fences, and beats a big zombie boss at the end of each level. Success means each level feels harder than the last but stays winnable, so players keep coming back.

## Positioning

An original take on the squad-runner genre. It borrows nothing from any existing game's names, characters or art. Twists:
- Shooting a +/− gate raises its value, so a red gate can be flipped to blue.
- Some enemies split when they die.
- Supply crates give extra bots or rapid fire.
- Laser fences short out after burning a few bots.
- Coins buy permanent upgrades: squad, power and fire rate.

## Capabilities and Constraints

- Enemies are zombies; the hero squad is robots. Slimes were rejected on 2026-12-03.
- Difficulty must rise level by level, and the squad's speed must be high. The user asked on 2026-12-03 for it to be harder and faster.
- All art is procedural (code-built meshes). The user rejected free-asset characters in an earlier game.
- Progress is saved locally (localStorage). There is no backend.
- The APK is built by the user herself. Give her the commands, but don't run the build unless she asks.

## Brand Commitments

- The name "Robo Squad" is provisional.
- Colours must be bright, pure and high-contrast, like the owner's other games (Drop Rush, Bolt Pop). She calls muted colours "mare mare", and she does not want purple.
- Her colour reference is a set of squad-shooter store screenshots: saturated blue squad, green zombies, red/blue/yellow gates, sky-blue world.

## Evidence on Hand

There are no store listing, reviews or player data yet. Don't invent ratings, download counts or testimonials.

## Product Principles

1. Readability at a glance comes first. The squad, the enemies, the gate values and the count must be readable mid-run on a small phone.
2. Difficulty should be tight but fair: a loss should feel like the player's choice, not luck.
3. The game should feel juicy: every hit, gate and kill gets feedback.
4. All art and identity are original.
