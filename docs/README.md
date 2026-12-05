# Dropping in real Alien Talk assets

The play view is a three.js world (Vite, three r162) with paper-craft cut-out characters. How a scene, a place, and the camera fit together is in `docs/scenes.md`. `?quality=low`, `?quality=ultra`, and `?gl=soft` match the shared WebGL guard: weak GPUs drop detail on their own, and a lost WebGL context falls back to the software canvas. Music, game sound effects, and Zoey's yip and whine are original synthesis generated in the browser (no recorded dog sample). Letter discs and chalk squares use Fredoka, a SIL Open Font License face in `public/fonts/`. A real `at_sound_` or `at_syl_` file is played when it is present. Until then the game plays a stand-in clip in `public/audio/standin/`, spoken by eSpeak NG from the manifest IPA (GPL-3 tool, en-us voice; the clips are not OpenBot or Drive recordings). Spoken lines still come only from asset ids. Drive and OpenBot recordings are not shipped.

The game never hardcodes letter content. It reads `data/at_manifest.json` (an index of rules and part files) and `data/at_syllables.json` at runtime. The 1,056 asset rows live in `at_manifest_shared.json`, `at_manifest_g1.json` through `at_manifest_g5.json`, and `at_manifest_final.json`. Shared lines load at startup. Each letter group loads when that group is opened, and the names, songs, and ending load with the bonus. The game asks for files by **asset id**. A missing file stays a placeholder (drawn shape, tone, or English `speechSynthesis` for spoken lines) and is logged once. Add `?debug=1` to list every id the running session has asked for and which ones are still missing.

Put files under `public/assets/`. The Vite build writes `public/asset-index.json` by scanning that folder, so a new file is found on the next `npm run dev` or `npm run build`. No code change is required when the id matches.

## Id conventions

| Kind | Id | Folder |
| --- | --- | --- |
| Letter sound | `at_sound_<letter>.wav` | `public/assets/audio/` |
| Syllable | `at_syl_<syllable>.wav` | `public/assets/audio/` |
| Spoken line | `at_line_<id>.wav` | `public/assets/audio/` |
| Letter name (bonus) | `at_name_<letter>.wav` | `public/assets/audio/` |
| Rap | `at_rap_<letter>.mp3` | `public/assets/audio/` |
| Rap intro | `at_line_rapintro_<letter>.wav` | `public/assets/audio/` |
| Song | `at_song_<style>.mp3` | `public/assets/audio/` |
| Video | `at_vid_<stage>.mp4` | `public/assets/video/` |
| Picture | `at_img_<id>.png` | `public/assets/img/` |

`<letter>` is one of `a`–`z`. Song styles are in `data/songs.json`: rap, opera, kpop, country, rock, reggae, jazzswing, disco, marchingband, lullaby. The syllable spelled `as` is banned, so `at_syl_as` is never generated. The `s` call is `sas` (`at_syl_sas`).

After Group 5 the game plays `at_vid_g5`, holds its last frame (the cast looking at Zoey), plays `at_line_g5_meaning` then `at_line_g5_reaction` over that frame, then `at_vid_ending`, and opens the names pass (`at_name_a` through `at_name_z`) with the ten `at_song_` ids.

UI copy for all 15 languages lives in `public/i18n/at_ui_strings_to_translate.json`. An empty string means that language still needs a translation. The game loads this file at startup.

Web copies may use the same base id with `.m4a`, `.mp3`, `.webm`, or `.ogg` for audio, `.webm` for video, and `.webp` or `.jpg` for pictures. The loader tries those extensions in that order after the preferred one.

## What must stay a tone, not speech

Phonics audio is never text-to-speech letter names. If `at_sound_*`, `at_syl_*`, or `at_name_*` is missing, the game plays a stable tone for that id. `at_line_alien_*` and `at_line_zoey_*` are synthesized character noises, not speech (including `at_line_alien_g1` and `at_line_alien_beep`).

Spoken lines (`game_line`, slide lines, rap intros, video scripts) may use English `speechSynthesis` when the file is missing. Add `?tts=0` to turn that off.

## Names that must not appear

Do not put the words key, keys, or lock — or substrings such as block, clock, or locker — in any art file or asset id.

## Reference sheet

`assets/img/at_img_ref_sheet.png` is the approved cast (Amy, Ben, Mia, Sam, the alien, Zoey, and the ship). It is about 3 MB, so it lives outside `public/` and is not copied into the Pages bundle. The in-game stand-ins follow that sheet. Real cut-out parts still go in `public/assets/img/` using the ids in [rig.md](rig.md).

## Sprite parts

Cut-out character parts swap in by id. See [rig.md](rig.md). Until every part for a view exists, that character is drawn as a colored stand-in.

## Query flags

- `?debug=1` — missing-asset overlay.
- `?tts=0` — no speech synthesis.
- `?guest=1` — skip Study World sign-in and keep progress in `localStorage`. Localhost already does this. See [study-world-integration.md](study-world-integration.md).

## Local play

```bash
npm install
npm test
npm run dev
```

Open `http://127.0.0.1:5173/alien-talk/`. Arrow keys and Space, or click the ground to move. Touch buttons stay on screen. The teacher menu is a 3-second press in the top-left corner.
