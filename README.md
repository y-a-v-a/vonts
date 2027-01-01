# vonts

**Scribble something. Pause for three seconds. It grows letters.**

**Try it: [y-a-v-a.github.io/vonts](https://y-a-v-a.github.io/vonts/)**

vonts is a small browser app that turns a scribble into a typeface. Not a typeface *inspired by* your scribble: the line you drew is spliced into all 62 letters of `a–z A–Z 0–9`. A claw mark grows barbs, a spiral swallows the alphabet, a tantrum shatters it. You can export the result as an `.otf` that never sets the same letter the same way twice in a row.

Everything runs in the browser, with no server and no network calls after the page loads.

![Eight scribbles and the word "Vonts" set in the font each one grew into: claws became Thorn, a spiral became Eclipse, and so on](screenshots/00-gallery.png)

Nobody picked those styles. Each scribble was measured and grew into the species that suited it.

Why it exists: cheap, punk-rock fonts on request, for people who never learned to draw type. The [About page](https://y-a-v-a.github.io/vonts/about.html) tells the story, and the [Making of](https://y-a-v-a.github.io/vonts/making.html) shows how it works, with figures that run while you read.

The **vonts** masthead is set in *Vonts Claw*, the font in the top left corner above. As soon as you draw something, the masthead wears your font instead. The section headings are in *Vonts Slab*, from the app's tamer days. Both are `.otf` files that vonts made itself (`npm run build:fonts`).

## Screenshots

<img src="screenshots/13-dish.png" alt="Loops drawn in a Petri dish, with colonies growing over them from day one to day three, until a strip of tape says what they became" width="560">

**The pad is a Petri dish.** Your line streaks the agar, and the colonies start where your hand lingered. The tape says what it turned into. You can draw over the rim. (This is an animated PNG.)

![The page at rising feral settings: mold climbs over the rim of the dish, then spreads to the headings and cards](screenshots/14-contamination.png)

**It does not stay in the dish.** As the **Feral** slider goes up, mold climbs over the rim and spreads along the edges of the cards, the letters and the headings. It grows from your own scribble, stays off the controls and the small print, and lets every click through. **Clear** disinfects the page.

![The specimen flicking between the three takes in the font](screenshots/10-boil.png)

**Boil:** every letter comes in three takes. The button flicks the whole text between them, like the wobbling lines in hand-drawn cartoons. (This is an animated PNG.)

![One scribble grown into fourteen species and a chimera](screenshots/03-species.png)

**One scribble, fourteen species,** plus a chimera in which every letter picks its own.

![The same scribble at rising feral settings](screenshots/09-feral.png)

**Feral:** at 0 the drawing is only measured, which is all vonts used to do. Turn it up and the scribble takes over. Past 88 the font goes rabid: letters jump out of line and out of scale, and start catching other species from each other.

![The word “Culture” in the Mold species on day one, three and seven](screenshots/11-mold.png)

**Mold** is the one species that really grows. The scribble is the inoculation, as when a microbiologist streaks a Petri dish. The three takes are the same colonies on day one, three and seven, so a line of text shows cultures of every age, and **Boil** turns into a time-lapse:

![The specimen growing moldy from day one to day seven](screenshots/12-incubation.png)

| | |
| --- | --- |
| ![The page after loading the Claws scribble](screenshots/01-hero.png) | ![Scribbling with the mouse; slow passages are thick, fast ones thin](screenshots/02-scribble.png) |
| **The page,** masthead included, dressed in the font it just grew. | **Scribble tool:** slow strokes are thick, fast ones thin. |
| ![Comics-page specimen in the Shard species](screenshots/04-comic-shard.png) | ![Full Tangle alphabet](screenshots/05-alphabet-tangle.png) |
| **Specimen:** a comics page of editable text. This one is *Rage*, which became Shard. | **Alphabet:** *Curls* became Tangle. The pen never lifts, not even between strokes. |
| ![Glyph inspector with three takes of the letter g](screenshots/06-inspector.png) | ![Dark mode, Signal species](screenshots/07-dark.png) |
| **Inspector:** outline, centerlines, metrics and all three takes. | **Dark mode:** *Swell* became Signal, whose lines run on from letter to letter. |

<img src="screenshots/08-phone.png" alt="Phone layout with the Nest scribble" width="320">

<img src="screenshots/15-about.png" alt="Four sections of the About page, each in one flat color: the title About, and the letter R as grown by the Thorn, Mold and Eclipse species" width="640">

**The About page:** one letter, four fates. Every giant letter is grown on the spot by the real generator. Press one for another roll of the dice.

<img src="screenshots/16-making.png" alt="Four sections of the Making of page: the neural network reading a drawn R, the letter R in four steps from skeleton to species, fourteen species ranked for one scribble, and mold threads growing around an R" width="640">

**The Making of page:** one scribble, followed from the line to the font file. Draw on it and watch 128 neurons guess, or unplug the network and make another font.

Regenerate them with `npm run screenshots`.

## Specimens

Seven fonts, each grown from a different preset, set in several sizes and weights. The red circles show the weight. Nothing here is lettered by hand: every line is text, set in a font that vonts made.

<p>
<img src="docs/specimen-1-thorn.png" width="24%" alt="Thorn, grown from Claws: “Every stroke of it bites back”, “Do not pet the letters”, “Grown not drawn”, “Nettle” and “BITE”, each line heavier than the one above">
<img src="docs/specimen-2-shard.png" width="24%" alt="Shard, grown from Rage: a comics page with slanted panels that say “CRASH”, “Mind the glass”, “ZAP”, “No two letters crack alike” and “Broken on purpose every time”">
<img src="docs/specimen-3-signal.png" width="24%" alt="Signal, grown from Swell: “is anybody out there”, “all lines are open”, “say it in waves”, “louder”, “AHOY” and “yo”, in waves that run from edge to edge">
<img src="docs/specimen-4-melt.png" width="24%" alt="Melt, grown from Hail: “Ice cream is a deadline”, “Lick faster”, “Too hot” and “MILK”, on layers of ice cream that drip into each other">
<img src="docs/specimen-5-tangle.png" width="24%" alt="Tangle, grown from Curls: one sentence that starts with “the pen never lifts” and spirals outward from the scribble until it runs off the paper">
<img src="docs/specimen-6-eclipse.png" width="24%" alt="Eclipse, grown from Spiral: a quilt of black and colored targets, with subtitles because nobody can read it">
<img src="docs/specimen-7-mold.png" width="24%" alt="Mold, grown from Streak: “it was bread on Monday now it is Culture and it has opinions” in a Petri dish, with mold climbing over the rim">
</p>

Redraw them with `npm run specimens`.

## Using it

| Action | How |
| --- | --- |
| Just draw | Scribble (<kbd>B</kbd>, the default): drag. Speed sets the thickness; a stylus uses pressure |
| Corner point | Pen (<kbd>P</kbd>): click |
| Smooth point (curve) | Pen: click and drag to pull out symmetric handles |
| Cusp (break the handle while placing) | Pen: <kbd>Alt</kbd> + drag |
| Retract the last out-handle | Pen: click the last point again |
| Close a path | Pen: click the first point |
| Finish an open path | <kbd>Enter</kbd>, <kbd>Esc</kbd> or double-click |
| Continue an open path | Pen: click one of its end points |
| Move points, handles, whole paths | Select (<kbd>A</kbd> / <kbd>V</kbd>): drag |
| Toggle smooth / corner | Select: <kbd>Alt</kbd> + click a point |
| Break handle symmetry | Select: <kbd>Alt</kbd> + drag a handle |
| Delete point / path | Select, then <kbd>Delete</kbd> / <kbd>Backspace</kbd> |
| Undo / redo | <kbd>Ctrl/⌘</kbd>+<kbd>Z</kbd>, <kbd>Shift</kbd>+<kbd>Ctrl/⌘</kbd>+<kbd>Z</kbd> |

The generator runs 3 seconds after your last edit. While you wait, a culture grows over your drawing: three seconds are three days in the dish. It withers when you start drawing again. **Generate now** skips the wait. The sliders regenerate right away. A scribble is stored as a handful of Bézier points, so you can still edit it with the Select tool.

- **Feral:** how much the scribble is in charge. 0 gives tidy letters that only measure the drawing, and a clean page.
- **Mutate:** a preview of your scribble in every species. **Auto** lets the drawing decide, **Chimera** gives each letter a species of its own.
- **Presets:** eight scribbles to steal (Claws, Spiral, Rage, Nest, Swell, Pulse, Curls, Hail) and the eight tidy sketches from before (Loop, Quill, Block, Slab, Zigzag, Hex, Wide A, Ribbon).
- **Inspector:** click a glyph for a close-up with metric lines, the centerline strokes it was built from, and its advance width and its takes. Step through glyphs with ← / →. Hovering over a letter in the grid makes it twitch between takes.
- **Live specimen:** every generation is installed as a real web font through the `FontFace` API. The comics page under the grid is editable text in that font: click a panel and type. **Boil** animates it.
- **Temperature:** at 0 you get exactly the style your sketch implies. Turn it up for something less predictable (see [Temperature](#7-temperature-srcstyletemperaturets)). **Reroll** rolls the dice again: other barbs, other cracks, sometimes another species.
- **Export:** give the font a name and click **Export .otf**.

## How it works

The [Making of page](https://y-a-v-a.github.io/vonts/making.html) is the short version, with live figures. This is the long one.

```
scribble ─► Bézier paths with ink
   ├─► feature extraction ──► style parameters ──► 62 parametric skeletons ─┐
   ├─► tiny MLP classifier ─► "looks like a" ───────────────────────────────┤
   │                                                                        ▼
   │                                      feral 0: terminals, wobble, slant ─► nib-stroked outlines ─┐
   │                                                                        │                        │
   └─► genome ─► species ───────────────► feral > 0: bend, then grow ◄──────┘                        │
                                              3 takes per letter ────────────────────────────────────┤
                                                                                                     ▼
                                                                     grid / specimen / OTF with calt, ss01, ss02
```

Generation runs in a pool of one to four Web Workers (`src/engine.ts`) so drawing never stutters. A tame alphabet takes roughly 30–150 ms. A feral one is 186 much busier glyphs and takes one to five seconds of CPU time, depending on the species, shared by the pool.

### 1. Measuring the drawing (`src/style/features.ts`)

This part treats the drawing as a **style sample**, not as a shape to copy. The app measures it and turns the measurements into style parameters:

| Measured in the sketch | Becomes |
| --- | --- |
| Share of curved vs. straight ink | Smooth bowls, or bowls built from facets (square → 4-sided, hexagonal, …) |
| Handle length relative to chord ("tension") | Superellipse exponent: pointed ↔ round ↔ squarish bowls |
| Sharp corners at junctions | Round pen or chisel (square) pen |
| Median corner angle | Number of facets |
| Lean of near-vertical strokes | Italic angle |
| Dominant stroke direction and how dominant it is | Nib angle and thick/thin contrast (broad-nib calligraphy) |
| Alternating zig-zag turns | Hand-drawn wobble |
| Short kinked ends / curled ends | Serifs / hooks |
| Vertical balance of the ink | Crossbar and lobe height ("waist") |
| Aspect ratio | Width and x-height |

These mappings are deliberate design heuristics, not learned ones. They're easy to read and tweak in `featuresToStyle`.

### 2. Recognizing the drawing (`src/classifier/`)

A tiny dependency-free neural network, a 403→128→62 perceptron, guesses which character you drew. Its input is a 20×20 anti-aliased raster of the ink plus three shape statistics. The weights ship int8-quantized in `weights.json` (80 KB), and inference takes microseconds.

It was trained offline by `scripts/train-classifier.ts` on **synthetic data**: the app's own 62 skeletons rendered in thousands of random styles, with random slant, wobble, facets, affine distortion and misaligned strokes. On held-out synthetic glyphs it scores ~89% top-1 and ~100% top-3. The misses are mostly genuinely ambiguous shapes like `o/O/0` and `l/I/1`.

When the classifier is at least 50% confident, two things happen:

- Your drawing itself becomes that glyph. It's scaled to the letter's height and stroked with the same pen, and marked *drawn* in the grid.
- The whole family's width is adjusted by comparing your letter's proportions with the skeleton's.

Below 50%, the drawing counts as a pure style sample.

The network has only ever seen letters, so it will call a furious knot a “w” with 99% confidence. In feral mode it is only believed when the drawing also lies close to that letter's skeleton (a chamfer distance).

I chose this over a generative font model on purpose. The small open font-generation models are still too large or too fragile to run well in a browser tab, while a classifier plus a parametric system is instant, deterministic and testable.

### 3. Building glyphs (`src/glyphs/`)

Each character is a function that draws **centerline strokes** from lines and superellipse arcs (`skeletons.ts`). It uses metric landmarks (baseline, x-height, cap height, ascender, descender) and base widths. Because the style parameters feed into this construction, they change the letter's structure, not just its outline. After that, `build.ts` adds serifs or hooks where vertical strokes meet a metric line, a seeded wobble, and slant.

### 4. Stroking (`src/render/outline.ts`)

Centerlines are expanded into filled outlines with [Clipper](https://github.com/junmer/clipper-lib), and all strokes are merged into one outline:

- **Round monoline pen:** round offset.
- **Elliptical calligraphic nib:** an elliptical nib is a disk under a linear map `A`, and Minkowski sums commute with linear maps. So the path is mapped by `A⁻¹`, offset round, then mapped back by `A`. This gives an exact result about 10× faster than a Minkowski sum.
- **Chisel nib:** a Minkowski sum with a rotated rectangle.

Outer contours come out counter-clockwise and counters clockwise, as font rasterizers expect.

### 5. Going feral (`src/feral/`)

The steps above boil a drawing down to a dozen averages, and averages are why the results looked like fonts. So there is a second reading, the **genome** (`genome.ts`), that keeps the drawing itself in forms that can be spliced into a letter:

| Taken from the scribble | Used for |
| --- | --- |
| **Gesture:** the longest stroke, minus its straight-line progress | Added to a letter's stem, it makes the stem perform the scribble |
| **Ink:** all lines, stretched to a unit box, with pressure | Scratched through letters, or shrunk to a brush tip |
| **Rhythm:** how violently the hand turned over time | Paces barbs, rings, drips and bands |
| **Magnetic field:** the direction of the nearest ink at each spot | Bends every centerline |
| **Cartogram:** where the ink is dense and where it is empty | Dense parts of the letter swell, empty parts shrink |
| **Cuts:** the straightest long moves | Fracture lines |
| **Spores:** where the hand lingered or kept coming back | Where mold starts |
| **Vitals:** Shannon entropy of the turns, crossings, coils, angularity | Choosing a species, and how hard it bites |

Every skeleton is first bent by the field and the cartogram (`mutate.ts`). Then one of fourteen **species** (`species.ts`) grows on it:

| Species | What it does | Grows from |
| --- | --- | --- |
| Thorn | Strokes sharpen into needles and grow barbs where the hand turned hard | A few separate slashes |
| Tangle | Every stem performs the scribble, lap after lap | Coils and curls |
| Gouge | Slabs of black with the scribble scratched straight through | Dense knots |
| Eclipse | The scribble closes into stained glass and swaps black for white | Spirals |
| Shard | Letters break along the straightest lines and blow apart | Angry zigzags |
| Glitch | Scanlines tear sideways, following the sway of the drawing | Spiky single lines |
| Signal | Lines repeat the gesture and run on from letter to letter | Calm waves |
| Echo | Shockwaves at the rhythm of the hand | One plain loop |
| Melt | Drips where the rhythm lets go | Tall, soft shapes |
| Fur | Hair along every stroke, combed by the gesture | A few crossing strokes |
| Web | String art on the times table; the multiplier comes from loops and crossings | Angular closed shapes |
| Swarm | Letters made of small copies of the scribble | Many short marks |
| Ben Day | Newsprint dots, blown away along the drawing | Plain straight lines |
| Mold | Colonies spread from where the hand lingered | Rubbing back and forth, from several sides |

**Mold is a simulation (`colony.ts`).** Food is scattered along the strokes and thins out around them. Spores land where the hand lingered, and threads grow toward the nearest food by space colonization, an algorithm made for modeling leaf veins and trees. They fork where food lies on two sides and stop where another colony has already eaten. The rim of every colony is your gesture bent into a ring. Where two colonies meet, neither gives way, which leaves the thin lines you also see in a real dish. A younger take is the same simulation stopped earlier.

`pick.ts` scores how well each species fits the vitals and adds a little seeded luck. Like the mappings in step 1, those scores are my taste written down as numbers, not something learned.

The result stays deterministic: the same scribble, settings and seed always give the same font.

### 6. OTF export (`src/export/otf.ts`)

The outlines are packed into a CFF-flavored OpenType font with [opentype.js](https://github.com/opentypejs/opentype.js): `.notdef`, `space` and the 62 glyphs, 1000 units per em. A feral font adds two alternates per letter, 188 glyphs in all. The e2e suite loads the exported file into Chromium's `FontFace`. Chromium sanitizes fonts with OTS, so a successful load means the file is well-formed.

**The font rolls its own dice (`src/export/gsub.ts`).** A feral font contains a small Markov chain, written as an OpenType contextual substitution. Which take a letter gets depends on the letter before it *and* on which take that one was. No glyph ever asks for its own take, so the letters in “zzz” always differ from their neighbors. It sits in the `calt` feature, which browsers and most design apps switch on by default, so this works outside vonts too. `ss01` and `ss02` set a whole text in one take, and win from `calt` when both are on. All takes of a letter share one advance width, so text never reflows.

### 7. Temperature (`src/style/temperature.ts`)

One sketch gives one style. The **Temperature** slider samples *around* that inferred style instead, much like temperature in a language model. It works in three overlapping levels:

| Temperature | Level | What changes |
| --- | --- | --- |
| 0 | exact | Nothing. You get the inferred style. |
| up to 0.35 | nudge | The whole family moves together. First it exaggerates what the sketch implied (more slant if you drew slanted, rounder if you drew round), then seeded noise grows (∝ t^1.5). Covers width, x-height, slant, roundness, contrast, nib angle, waist and wobble. |
| 0.35–0.65 | flip | On/off traits may flip: stroke endings (plain/serif/hook), round vs. chisel pen, smooth vs. faceted bowls. Proportions inside letters vary too: arch height (n, h, m, u, r), aperture (c, e, C, G) and the k/K arm joint. |
| 0.65–1 | drift | Each glyph gets its own small deviations, plus a slight tilt and lift, drifting from hand-made toward ransom note. |

Sampling is seeded by the sketch and a seed that **Reroll** replaces, so a given sketch, temperature and seed always produce the same font. That keeps exports reproducible. The recognized, *drawn* glyph is never perturbed.

## Development

Requires Node 20+.

```sh
npm install
npm run dev          # http://localhost:5173
npm test             # unit tests (Vitest)
npm run test:e2e     # end-to-end tests (Playwright, builds + previews the app)
npm run typecheck
npm run build        # static site in dist/
npm run train:model  # retrain the classifier (~2 min), writes src/classifier/weights.json
npm run build:fonts  # regenerate the house fonts (Vonts Claw / Slab / Quill) from their preset sketches
npm run screenshots  # rebuild and recapture screenshots/
npm run film         # render the promo video (~1 min, needs ffmpeg), writes film/out/vonts-film.mp4
npm run specimens    # draw the type specimens (~30 s), writes docs/
```

Playwright normally downloads its own Chromium (`npx playwright install chromium`). To use one you already have, set `CHROMIUM_PATH`; the e2e tests and the screenshot scripts respect it.

Dev helpers:

```sh
# Render every glyph for one or more styles to an SVG contact sheet
npx tsx scripts/contact-sheet.ts sheet.svg '{}' '{"slant":12,"contrast":0.6}' '{"facets":4,"nibShape":"square"}'
node scripts/svg-to-png.mjs sheet.svg sheet.png
```

In the browser console, `window.vonts` exposes `loadSketch(doc)`, `loadPreset(id)`, `setTemperature(t, seed?)`, `setFeral(f, species?)`, `sketch`, `result` and `generateNow()`.

Run `npm run train:model` again whenever you change the skeletons, so the classifier keeps matching them. Also run `npm run build:fonts` so the house fonts pick up the change.

### The film

`npm run film` renders a vertical video (1080×1920, 26 seconds, with sound) that shows off vonts. It is not a screen recording: `film/film.ts` runs the real dish, mold and letters and draws every frame as a pure function of time. `film/soundtrack.ts` synthesizes the music, so there is no license to worry about.

The words, colors and timing are in `film/screenplay.ts`. The picture and the sound both read it, so they stay in sync. To try out a change, render only a few moments, given in seconds:

```sh
npm run film -- 14.7 21.5   # film/out/still-14.7.png and still-21.5.png
```

You need [ffmpeg](https://ffmpeg.org): `brew install ffmpeg` or `sudo apt install ffmpeg`.

### The specimens

`npm run specimens` draws the seven posters in `docs/`, or only some of them: `npm run specimens -- thorn mold`. Each poster grows its own font in five weights with the real generator, and shares its colors and parts with the page. The layouts and the words are in `specimens/posters.ts`, and `specimens/fonts.ts` says which scribble grows into what. Stick to letters, digits and spaces, because the fonts have nothing else.

### Project layout

```
src/
  sketch/       document model, undo history, scribble/pen/select tool controller (DOM-free), freehand curve fitting, the culture that grows over a drawing and how it gets out, presets
  style/        sketch → features → style parameters; temperature sampling
  glyphs/       charset, style params, stroke pen, 62 skeletons, decorations, glyph assembly
  render/       stroke → outline expansion (Clipper)
  feral/        genome, fourteen species, choosing one, bending and growing letters
  geometry/     vectors, Béziers, variable-width brush
  classifier/   rasterizer, MLP (inference + training), synthetic data, bundled weights
  export/       OpenType export, contextual alternates
  ui/           sketch pad view, Petri dish, page contamination, species strip, glyph grid, inspector, live FontFace specimen, thumbnails
  assets/fonts/ the house fonts, generated by vonts itself
  generator.ts  the pipeline;  worker.ts / engine.ts  off-main-thread execution
  idle.ts       the 3-second idle trigger
  main.ts       the drawing page (index.html);  about.ts  the About page (about.html);  making.ts  the Making of page (making.html)
tests/unit/     Vitest: geometry, tools, features, glyphs, outlines, classifier, generator, OTF, presets, freehand fitting, genome and species, alternates, cultures, outbreaks
tests/e2e/      Playwright: drawing, touch, idle generation, incubation, contamination, recognition, export, weight, undo, select, presets, inspector, house fonts, scribbling, species, boil, alternates, the About and Making of pages
scripts/        classifier training, house fonts, screenshots, contact sheets, film, specimens
film/           the promo video: screenplay, stage, soundtrack
specimens/      the type specimens: fonts, layouts;  docs/  the finished images
screenshots/    README screenshots
```

## Deployment (GitHub Pages)

`.github/workflows/pages.yml` builds and deploys `dist/` to [y-a-v-a.github.io/vonts](https://y-a-v-a.github.io/vonts/) on every push to `main`. To turn it on in a fork, go to **Settings → Pages → Build and deployment → Source** and select **GitHub Actions**. The build uses relative asset paths, so it also works from a project sub-path.

`.github/workflows/ci.yml` runs the typecheck, unit tests and e2e tests on pushes and pull requests.

## Limitations

- **The style mappings are heuristics.** They read a drawing's geometry, not its intent. What they miss: a drawing's *meaning* (a sketch of a cat won't give you cat-themed letters) and the optical corrections a type designer would make, such as overshoot, stroke-weight compensation and spacing tuned per pair.
- **Recognition is case- and look-alike-blind.** Once the drawing is normalized, `o/O/0` and `l/I/1` look the same. The classifier has also only seen synthetic letters, so unusual handwriting may be read as a style sample instead.
- **Feral fonts are for display.** Legibility is what the slider spends. Above 80 expect posters, not paragraphs.
- **Feral files are heavy.** They run from about 60 KB (Shard) to 2 MB (Swarm, Tangle, Signal, Ben Day).
- **The exported font is minimal:** no kerning, no hinting, no punctuation beyond the space. Outlines are polygons, which render fine but make files larger than hand-drawn Béziers would.

## License

The code is [MIT](LICENSE) © 2026 Vincent Bruijn. The house fonts in `src/assets/fonts/` were generated with vonts and are covered by the same license.

**The fonts you grow are yours.** Use them, sell them, give them away or license them as you like. Vonts claims no rights to them and asks for no credit. As far as anything that belongs to vonts ends up inside an exported font, such as the construction of the letters, it is dedicated to the public domain under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/).
