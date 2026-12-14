---
version: 1
slug: "index-html"
primary_target: "index.html"
related_targets: []
---

Scope: the whole game screen of Robo Squad, which is the 3D run plus the HUD, menu and result overlays. Visitor mode: Experience, because the player is inside the game; the menu and result screens work in Operate mode. Portrait phone, Android APK.

Audience/job: casual Android players. They steer a robot squad through math gates, gun down zombie hordes and beat the boss. The owner rejected the slime theme and the washed-out pastel colours.

Constraints: the palette is pinned by the owner (her Drop Rush and Bolt Pop games, plus her squad-shooter references). Pure, saturated, high contrast; no purple, no muted tones. Code-led, because image generation is not available.

## Direction contract

THESIS: a toy-bright battlefield read in one glance. Blue squad, green horde, and red/blue/yellow gates form three colour families that never blur together. It refuses the soft pastel, hazy, glow-everything look of the first build.

OWN-WORLD: pure colours on clean light.
- Sky #2EA8FF fading to #CDEFFF at the horizon. Cyan sea #00B4F0.
- Asphalt bridge #3B4256 with white lane paint, a red/white kerb (#FF2B4A), and white rails.
- Squad: blue #0A4DFF with a white head and yellow #FFD400 trim. Zombies: green #3BD94A skin with ragged shirts in pure colours. Gates: blue good, red bad, yellow multiply.
- UI uses ink #14213D pills and panels with white Lilita One numerals; the primary action is a yellow #FFD400 button with ink text; icons are drawn SVG. No tone-mapping wash, and bloom only on true emissives.

STORY: the player sees their count, the gate maths and the threat at a glance, picks a lane, watches the horde burst, and beats the Zombie Giant. Then they spend coins and push to the next, harder and faster level.

FIRST VIEWPORT:
- Menu: the live 3D squad is on the road behind. The "ROBO SQUAD" wordmark (white Lilita, ink stroke) sits in the top third, with a green "VS ZOMBIES" tag. The level pill and coin pill are at the top. The yellow PLAY bar sits at about 62% height, full width minus 32px. The upgrade dock (3 columns, white panel) is at the bottom.
- In-run: a thin top HUD (level pill, progress track, coins) with the 3D action filling the rest; the count badge floats over the squad.

FORM: pinned brief, code-built 3D game with HUD overlays. seed: none (pinned) — "colors contrast wale rkho jese drop rush or screw wale m rkhe hen", "inspirations k colors follow kro".

Signature interaction: a gate hit punches its number up and flips its colour from red to blue live. A kill bursts green goo and coin sparks. Motion grammar: quick ease-out pops of 120–250ms and no idle loops on the UI except the PLAY bar's single breathing pulse.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
