# Building a game scene

Dodgeball, Tag, and Simon Says live in `src/game/rounds.ts`. Hide and Seek is `src/game/hide.ts` and Hopscotch is `src/game/hop.ts`; their places and props (deep forest, hiding spots, chalk court, chalk squares) are in `src/render/scenery.ts`. This is how they are put together.

## Where a scene lives

`src/game/director.ts` owns the flow: tap, map, slides, rap, pick, shout, play, celebrate, story, bonus. Play is the only mode that runs a game. `enterPlay` builds a question, then `createRound(world.game, host)` from `src/game/rounds.ts`, and the frame loop calls `round.update(dt, input, t)`.

A round is a plain object:

- `update(dt, input, t)` moves actors and calls `stage.aim` every frame.
- `retarget()` rebuilds the targets when the question changes.
- `celebrate()` is the success pose.
- `celebrateHold()` is optional. Return seconds to keep the round up after `celebrate()` (Hide uses about 2.2, Hopscotch about 2.6 on the hop home). If it is missing, the director still waits 0.62s.
- `probe()` returns positions for `?debug=1` (`window.__AT`).
- `destroy()` removes everything the round added to `stage.world`.

`createRound` picks `dodgeball`, `tag`, `simon`, `hide`, or `hopscotch`. Copy `tag` or `simon` when replacing Hide or Hopscotch. Call `host.correct()` and `host.wrong(id)` only. Do not draw a score, a timer, stars, or lives. `host.busy()` is true while a line is speaking; ignore new answers until it is false. `host.heat()` is the number of corrects in this visit and is only for pace.

`FeelInput` is edges, not raw events. `left` / `right` / `up` / `down` are held. `actPressed`, `leftPressed`, and `rightPressed` are true for one frame. `move` is a click on the ground (`{x, z}`). `pickId` is set when the ray hits an object whose `userData.pick` is a non-empty string. Walk up parent groups if the mesh itself has no pick id.

## Sound

The call is the lesson. `enterPlay` plays `question.assetId` after the listen line, and a correct or a wrong answer plays the call again. While a round is waiting for an answer the same call starts again every 3 seconds. It stays quiet during the wrong-answer line and during the celebration. The first pointer or key press calls `juice.unlock()` and `audio.unlock()` so a desktop browser will actually start the `AudioContext`.

A real file under `public/assets/audio/` wins. If that file is missing, `at_sound_` and `at_syl_` play `public/audio/standin/<id>.wav`. Those clips are eSpeak NG readings of the manifest IPA (the sound, not the letter name). Rebuild them with `python3 scripts/standin-audio.py`. Other ids still use speech or a tone. `?debug=1` puts `{ state, trace }` on `window.__AT.audio`, including each play's id and whether it came from `file`, `standin`, `speech`, or `tone`.

There is no replay button. The call itself repeats.

`audio.aside("yip")` and `audio.aside("whine")` play the recorded bark and whine in `public/audio/sfx/`. They do not cancel the call. `host.correct` and `host.wrong` play them and call `cueZoey("happy" | "sad")`, so every game gets Zoey's reaction without extra code.

In a game the only letters on screen are the hopscotch chalk and the ink printed on a kid's shirt. Shirt ink is `makeShirtPatch`: the spelling only, parented to the torso so it moves with the shirt. Dodgeball, Tag, Hide and Seek, and Simon use it. Balls are plain. Dodgeball splits the gym at a center line. The kids stand on the far half and throw. The alien stays on the near half and catches the ball from the shirt that matches the call.

## Places and props

Places are groups in `src/render/places.ts`. `buildGym`, `buildPlayground`, `buildStreet`, `buildForest`, `buildChalk`, and `buildPark` each return a `THREE.Group`. The round does `stage.world.add(place)` and removes it in `destroy`. The director does the same with `usePlace` for the map and the story beats.

Add a prop as a mesh inside that group. `lit(color, extra)` is a `MeshStandardMaterial` (roughness about 0.78) so the hemisphere, sun, and rim lights shade it. `box(w, h, d, color)` is a shaded box. `tex(key, w, h, draw)` caches a canvas texture; use a new key when the drawing changes. Put the texture on a `PlaneGeometry` with default 1×1 segments so the software renderer can draw it as one textured quad.

`tickPlace` swings anything with `userData.swing` and bobs anything with `userData.bob` (it reads `userData.baseY`). The director calls it every frame for the current place. A round that owns its own place should call `tickPlace(place, t)` itself if it wants that motion. Tag, the street, the forest, and the chalk path do not, so their swings stay still unless you add the call.

`stage.setSky(top, mid, bot)` and `stage.setFog(color, near, far)` are per scene. Indoor rooms can use a warm sky and a long fog so the walls stay solid.

## Characters

`createActor(who)` in `src/render/cast.ts` is the only way to put a character on screen. `who` is `amy`, `ben`, `mia`, `sam`, `alien`, or `zoey`. It returns the approved cut-out rig or throws. There is no procedural body.

`prepareCutouts()` in `src/render/puppet.ts` loads `data/at_rig_<who>.json` and every PNG under `public/assets/img/` before the first frame. Parts are `MeshBasicMaterial` planes with `alphaTest`, so the PNG colours stay true and the software canvas draws the same images. Each actor has a soft shadow on the ground. `renderOrder` follows the rig `z` so the face sits in front of the body.

Poses are `idle`, `run`, `jump`, `catch`, `cheer`, `worry`, `talk`, `hide`, and `dodge`. Call `setPose` for a held action, then `actor.update(dt, stage.camera)` every frame. If the actor's position is changing faster than a walk and the pose is not jump, catch, cheer, worry, hide, or dodge, `update` plays the run cycle itself: opposite legs and arms, a body bob, a forward lean, a squash on each footfall, and a turn into the direction of travel. Side and back art are used when those views exist; a kid who only has a front view stays camera-facing so the plane never turns edge-on. `planted` is true for the landing frame. It is optional on `Actor`. `setFootfalls(fn)` in `src/render/companion.ts` receives every landing; the director points it at `dust`.

`kick(amount)` is an extra squash. `setBadge(label)` prints the choice in the shirt's own ink, parented to the torso, so it rides the rig. There is no card behind it. Do not badge the alien. He is the listener. A kid who is not a choice that round cheers with a plain shirt. While only letter a is taught, the badge can spell that one call. Once a second letter is taught, the badge is the letter (`A` / `a`), not the spelling of the prompt (`Sat`), so the child has to listen. Each choice is spelled once, in Fredoka (SIL Open Font License, `public/fonts/`). A round never shows both cases of the same letter. The slideshow board shows both cases on purpose: the big one is the capital, and the small one is the form the child will see most. `letterDisc` keeps that spelling. `spellChoice` is what picks it. Hopscotch chalk uses the same face, on the ground. `KIDS` is Amy, Ben, Mia, and Sam, in that order. Tag lays out all four every round: the choices run, and the rest cheer from the side. Dodgeball and Simon use at least three, and each of those kids wears a choice.

Arrow keys, WASD, and the on-screen stick walk the alien on the ground. Up and down move into and out of the scene. The camera stays behind him, so depth changes his size. Space, or the round pad button, jumps in Dodgeball. A click or tap on the ground walks there. In Tag, Hide, and Simon he can walk up to every kid. In Dodgeball he stays on his own half of the gym and catches or dodges the balls that cross the center line. Hopscotch still hops onto the labelled square.

`trotZoey(zoey, x, z, dt, t)` walks Zoey after an anchor, with a tail wag, a sniff, and a hop. Games that want her parked simply skip the call. She still wags, and on `cueZoey("happy")` she spins. Hide and Hopscotch call `trotZoey` and do not bounce the root to fake a run.

Hide marks forest trees, the big trunks, and the ship with `userData.occlude`. Each frame it fades any of those that sit between the camera and the alien, Zoey, or a peeking or revealed kid. A hiding kid's shirt ink stays hidden until that kid peeks or steps out. Other games ignore the flag.

The director's `spawn(who, x, y, z, pose)` is the same actor, tracked so the next mode can clear it. Feet sit on the ground at `y`. A character about 1.7 m tall reads as roughly a third of the screen when the camera is about 5 m away at fov 40, looking at chest height (`y` about 1).

## Camera, juice, and transitions

`stage.aim({ pos, look, fov })` sets the desired camera. The stage lerps there. Do not write `camera.position` yourself. `stage.kick(amount)` is a trauma shake. `stage.punch()` kicks the fov. Both decay on their own.

`confetti(stage.fx, x, y, z, n)` and `dust(stage.fx, x, y, z, n)` burst pooled particles. `juice` is original synthesis: `tap`, `correct(streak)`, `wrong`, `whoosh`, `land`, `step`, `cheer`. `juice.duck(true)` dips the music while a line plays. Phonics stay on the audio bus, not on juice.

Mode changes go through `go(name)`. `go` clears the world first, so a round must not assume it survives a transition. Skip and keyboard advance are handled once per frame. Do not also advance from `keydown`.

## Lesson flow

Normal play never shows a game menu. The opening shots s01–s13, including s09b, play once at the start and can be skipped. Then the current letter runs by itself: slideshow, rap, Dodgeball, Tag, Simon, Hide, Hopscotch, then the mini-test. Each practice game is preceded by its shout-out. Finishing a letter group plays that group's two shots. After q, the ending shots s00–s05 play. The next game starts on its own. A miss never ends the level. There is no timer, score, lives, or buzzer. A practice game ends after 8 correct answers. With no earlier letter, all 8 are the new letter. Once an earlier letter exists, 6 of those corrects are the new letter and 2 are review (about one item in three). From group 3 (`e u r h b f`) onward, the mix is one in two, so the 8 corrects are 4 and 4. Review uses every earlier letter, including letters whose mini-test was already passed. The spoken prompt is a later syllable from the syllabus (`it`, `ot`, `et`, `us`, and the letter's other calls) once one of those leaves a real distractor; it is not always the first prompt. The mini-test is 4 items on the first letter (pass is 3 of 4) and 6 once review exists (4 on the new letter plus 2 review, pass is 5 of 6). Lookalike pairs (`b/d`, `m/n`, `e/i`, `p/q`) may appear in that newer letter's mini-test, and the partner is preferred after the mini-test is passed. The next letter stays locked until that pass. A failed mini-test is played again. Group stories and the ending still play after a pass, then the lesson continues. Teacher mode still opens every letter.

`enterPick` is only the teacher Game cards button. It builds one card per game from `src/render/pick-cards.ts`. Each card is a framed picture of that place, a small prop, and one of the cast standing on the lip. The card bobs. Zoey stands in front. When the mini-test is ready, a Go card is added.

## Teacher

Hold `#teacher-zone` or the gear button `#teacher-gear` for three seconds. `?teacher=1` skips sign-in and the opening story and opens the panel immediately. The gear then opens the panel on a click, with no hold. The panel is a grid of 26 letters by eight steps (slideshow, rap, dodgeball, tag, simon, hide, hopscotch, mini-test). One cell is one jump: the button carries both `data-letter` and `data-step`. Under that grid, every story video has its own button (`data-video`, not a letter step). `#teacher-back` sits on the screen in every teacher step and opens the panel again. A link `?teacher=1&letter=m&step=dodgeball` opens that cell once the cut-outs are ready. A link `?teacher=1&video=at_vid_opening_s01` plays that one shot. Unlock everything opens every letter. Reset clears the save and returns to the title. A teacher step stays where it was opened: the slideshow and the rap wait until you skip, then the panel comes back, and a practice game keeps dealing the same game after its eight corrects. A child who is not in teacher mode still moves on to the next step, and only after the mini-test is passed.

## Smoke screenshots

Build and serve the production bundle:

```
npm test
npm run build
npx vite preview --host 127.0.0.1 --port 4173 --strictPort
```

Open `http://127.0.0.1:4173/alien-talk/?debug=1&tts=0&guest=1` at 1280×720. Headless Chromium with WebGL (ANGLE or SwiftShader) is the shot that counts. `?gl=soft` is the canvas fallback and must show the same painted characters.

Open `?teacher=1` (add `&debug=1` when you need `window.__AT`). The panel is already open. One click on a cell starts that letter and step. Game buttons start `1. Catch the ball with your sound` and the same pattern for the other four. Wait until `window.__AT.mode` is `play` and `__AT.question.target` is the letter. `#teacher-back` or the gear brings the panel back with one click. Hide `#debug` with `style.display = "none"` before the shot. Save under `docs/screens/`.

`window.__AT.probe` is the round's positions (`kind`, `x`, `y`, `z`, `targets`). With `?debug=1`, `__AT.follow(id)` holds the camera on that target for a close look; `__AT.follow(null)` lets the game camera go back. A keydown and keyup in the same turn never counts as a press; hold the key across a frame. Guest progress sticks in one browser profile. The teacher Reset button (confirm it) returns to the title with a fresh save. Up walks into the scene. In Dodgeball, Space jumps.
