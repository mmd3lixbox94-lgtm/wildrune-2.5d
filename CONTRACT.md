# Wildrune: shared interface

Original GBA-era monster RPG (240x160 canvas, scaled up, pixelated). Plain classic `<script>` files, no modules,
no build, no dependencies, no external assets. Must work by double-clicking index.html (file://).
Script order: data.js, rules.js, art.js, sound.js, game.js. Top-level consts are shared between them.
Nothing from Pokemon: no names, designs, sprites, music or logos.

Owners: data.js, rules.js, test.js = lead (do not edit; report problems). art.js, gallery.html = art agent.
index.html, sound.js, game.js, save.test.js = coding agent.

## art.js provides (all canvases are HTMLCanvasElement, integer pixels, no anti-aliasing)
- `makeCanvas(w, h)` -> canvas
- `drawText(ctx, str, x, y, color = '#383840', shadow = '#c8c8c0')`: proportional bitmap pixel font, printable ASCII,
  glyphs 7px tall plus 1px descender, lines 10px apart. Pass shadow = null for none.
- `textWidth(str)` -> px
- `drawWindow(ctx, x, y, w, h)`: menu/dialogue frame with a light interior, 4px border
- `monSprite(line, stage, back = false)` -> cached 64x64 canvas, feet near y = 61. line is a LINES key, stage 0..3
- `silhouette(canvas, color)` -> cached same-size canvas, solid color where opaque
- `personSprite(look, dir, frame)` -> cached 16x21 canvas. look = {hair, shirt, pants, hat?} from data.js,
  dir up/down/left/right, frame 0 stand, 1 and 2 steps. Draw at tileX, tileY - 7
- `PLAYER_LOOK` -> the player's look
- `drawGround(ctx, ch, px, py, tick, theme)`: 16x16 ground for any tile char. theme is the map id. For T, o, B, D, S and F
  this is the ground under the object
- `drawObject(ctx, ch, px, py, theme)`: the object on top (T, o, S, F and indoor s, t); may extend up to 8px above the tile.
  No-op for other chars. Drawn row by row, sorted with people
- `drawGrassFront(ctx, px, py)`: front blades of tall grass, drawn over a person's feet
- `drawBuilding(ctx, building, px, py)`: 80x64 building from {roof, label}, door in the third column of the bottom row
- `drawBattleBack(ctx, theme)`: full 240x112 backdrop with a foe platform centred (184, 74) and own platform centred (60, 110)
- `drawRune(ctx, x, y, open = false)`: the capture rune, about 12x12, centred

## Battle layout
Foe sprite at (152, 12); own back sprite at (28, 50); text box y 112..160. Foe info (8, 10, 104x30), own info (130, 72, 104x36).

## Opening scene (the user's own brief)
Word for all monsters: **Runekin** (singular and plural). The legend shown here: **Ignarok**. World: **Darksasia**. The scientist is just **the Professor**.
Never use the word Pokemon in the game.
art.js provides:
- `OPENING`: `{ length, roars: [tick, ...], fire: [tick, ...] }` in 60ths of a second, about 10 to 14 seconds in all
- `drawOpening(ctx, t)`: the whole 240x160 cinematic at tick t: epic scenery, Ignarok rises on huge wings, growls, roars into the sky and breathes fire
- `legendSprite()`: cached canvas of Ignarok, about 96x80, for the Professor's scene
- `drawIntroBack(ctx)`: 240x160 backdrop for the Professor's scene
- `professorSprite()`: cached canvas, about 72x104, waist-up or full figure
- `person` looks may have `glasses: true` and `beard: true`; personSprite must show them
Script (game.js), after New game:
1. Cinematic with roar and fire sounds and a little screen shake. Any confirm key or click skips it.
2. The Professor appears. "Ah... you saw it too." / "That was IGNAROK. It is a RUNEKIN." / "Runekin are living legends, born from ancient runes."
3. "Do you want to be the very best?" Yes / No. Yes: "Good. I can see the fire in you." No: "Honest. I like that. Let's see if the road changes your mind."
4. "What is your name?" Typed name entry, 1 to 10 characters, with a clear confirm.
5. "Welcome to DARKSASIA, {name}!" / "A world of forests, deserts and neon cities, where you must capture all of the RUNEKIN." / "Come and find me in my LAB." Then fade to the town.

## Mouse
Click a person or sign: walk up to it and talk or read. Click ground: walk there. Click menu rows to choose them, click to advance messages.

## World
Maps are large and scroll; the player always sees a 15x10 tile window. The starting position is `MAPS.town.start` {x, y}. Map sizes and coordinates will change, so never hard-code any.
