# Wildrune: shared interface

Original GBA-era monster RPG (240x160 canvas, scaled up, pixelated). Plain classic `<script>` files, no modules,
no build, no dependencies, no external assets. Must work by double-clicking index.html (file://).
Script order: data.js, rules.js, art.js, art-sprites.js, art-opening.js, art-people.js, fx.js, sound.js, w3d-mesh.js, w3d-props.js, w3d-furniture.js, w3d-nature.js, w3d-rooms.js, w3d-shaders.js, w3d.js, game.js.
`node build.js` regenerates art-sprites.js from sprites/ and bundles everything into Wildrune.html: run it after any change. Top-level consts are shared between them.
Nothing from Pokemon: no names, designs, sprites, music or logos.

Owners: data.js, rules.js, test.js = lead (do not edit; report problems). art.js, gallery.html = art agent.
index.html, sound.js, game.js, save.test.js = coding agent.

## art.js provides (all canvases are HTMLCanvasElement, integer pixels, no anti-aliasing)
- `makeCanvas(w, h)` -> canvas
- `drawText(ctx, str, x, y, color = '#383840', shadow = '#c8c8c0')`: proportional bitmap pixel font, printable ASCII,
  glyphs 7px tall plus 1px descender, lines 10px apart. Pass shadow = null for none.
- `textWidth(str)` -> px
- `drawWindow(ctx, x, y, w, h)`: menu/dialogue frame with a light interior, 4px border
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

## art-sprites.js provides (SpriteCook pixel art from sprites/runekin and sprites/people, 96x96 PNGs packed as data URLs)
- `monSprite(line, stage, back = false)` -> 96x96 canvas, feet near y = 94. Backs are a 2x close-up cut off at the bottom
- `personPicture(id)` -> 96x96 full-body front picture of a person (MAPS npc id or 'player'), or null
- `portrait(id)` -> 64x64 head-and-shoulders for the dialogue box, or null
- `professorSprite()` -> the Professor's 96x96 picture

## Music (sound.js)
One 16-bit tune per scene: TRACKS title, opening, professor, evolve, town, route, cave, gym, indoor (every other map), wild, trainer, leader (Brann).
World and battle pick their own track; game.js sets `musicScene` for the title, opening, Professor and evolution scenes.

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

## Living world
New tile chars (solid unless marked walkable). drawGround draws what is under them, drawObject draws the object:
`b` leafy bush, some with berries or flowers | `L` lamp post | `n` bench | `k` barrels and crates | `l` fallen log or mossy stump |
`y` standing stone (mossy rock outdoors, stalagmite in caves) | `c` glowing rune crystal | `i` lily pad on water | `R` reeds in shallow water |
`m` mushrooms, walkable, glowing in caves | `g` ferns and wild flowers, walkable, swaying
Map `features`: `[{ type: 'fountain' | 'well', x, y }]`. Fountain 3x3 tiles, well 2x2, x/y = top-left; their tiles are `B` in the rows.
art.js: `drawFeature(ctx, feature, px, py, tick)`, sorted like buildings by its bottom row. `drawObject(ctx, ch, px, py, theme, tick = 0)` may sway.
art.js: `drawAmbient(ctx, theme, tick, camX, camY)`: screen-space life over the world: drifting cloud shadows, butterflies, birds, falling leaves,
pollen, chimney smoke; dust motes and drips in caves. Same inputs, same picture.

fx.js, loads after art files and before sound.js: `FX = { apply(canvas, info), level, setLevel(n), levels }`
WebGL post-processing of the finished 240x160 frame, onto its own canvas over the game canvas. `info = { scene: 'world' | 'battle' | 'menu' | 'cinematic',
theme, tick, lights: [{ x, y, r, color }] }` in 240x160 coordinates. Levels Off, Soft, Full. With no WebGL the plain canvas shows.

People: anyone who is not a trainer, the Professor, the keeper or a guard takes a step or looks around about every 4 seconds, within 2 tiles of home.

## w3d*.js: the 2.5D view

Every map and battle is drawn as a lit 3D place (WebGL2) on a canvas behind the 240x160 one; the pixel characters stand in it as cards. A map with W in its rows is a room (w3d-rooms.js, furniture from the map letters), `cave` and `hollow` are caves, the rest is landscape. The title, the opening and evolutions stay on the plain canvas.
`W3D = { frame(canvas, info), hide(), screen(p), onPlane(x, y, axis, value), stand(canvas, x, feet, w, h), heightAt(map, x, z), stats(), failed, scale, frameTime }`. 1 unit = 1 tile, y up.
Optional: without WebGL2 (`failed`) or with Settings > View on Classic, the game draws everything itself as before.
Models come from the map letters (data.js), so a map edit shows up in both views.

## Control dock (dock.js)

`DOCK` holds the camera distance, the chosen time of day and the chosen sky, kept in the browser and not in the save. game.js calls `DOCK.step()` every game step and `DOCK.show()` every frame, and passes `air`, `bolt` and `zoom` to `W3D.frame`. A fixed time holds `S.time` still. The chosen sky is only a picture: `B.weather` alone changes battle rules.
