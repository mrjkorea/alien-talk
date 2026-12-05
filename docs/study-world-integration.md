# Study World sign-in

Alien Talk is meant to live inside the owner's Study World site, which already signs students in. This game does not change `mrj-signin`, `mrjkorea.github.io`, Word Master, Sound Invaders, or Leap Frog. It copies the same door and the same save shape behind `src/studyworld/adapter.ts`.

## What the other programs do

Word Master (`mrjkorea/word-master`) and Leap Frog (`mrjkorea/leap-frog`) load, from `https://mrjkorea.github.io/mrj-signin/`:

- `mrj-auth.css`
- `mrj-auth.js`
- `mrj-auth-boot.js` with `data-mrj-app` set to the program id (`word-master`, `leap-frog`)

`mrj-auth-boot.js` locks the page until the student signs in, then fires `mrj-auth-ready`. The session sits in `localStorage` under `mrj.auth.session`. `MRJ_AUTH.student()` is the student id. `MRJ_AUTH.isTeacher()` is in memory only and is not stored.

Resume data uses `MRJ_AUTH.loadPack(program)` and `MRJ_AUTH.savePack(program, json)`. Word Master stores the whole progress blob that way, and also keeps a local copy at `mrj.word_factory.state.<student id>`. The chosen language is `locale` plus `localeAt` inside that JSON, not a separate global key. A save that returns `pack_not_loaded` loads the pack once and saves again.

Leap Frog also posts score rows through `mrj-scores.js` (`MRJ_SCORES.post`) to the classroom Apps Script receiver. Sound Invaders does not load the auth scripts.

The 15 UI languages, in Word Master's `js/i18n.js` `LANGS` order, are:

`en`, `ko`, `zh-Hans`, `ja`, `es`, `hi`, `de`, `vi`, `pt-BR`, `id`, `fr`, `ar`, `tr`, `it`, `pl`

`zh-Hans` maps to `html lang="zh-CN"`. Arabic sets `dir="rtl"`. Word Master has no string tables for `zh-Hans` or `pt-BR`; those codes fall back to English there. Alien Talk does the same for any string flagged `needs_translation`.

## What Alien Talk does

Program id: `alien-talk`. App name: `Alien Talk`.

On GitHub Pages the adapter loads the three auth files above with `data-mrj-app="alien-talk"`, then `vendor/mrj-scores.js` (a copy of Word Master's file, so this repo does not depend on editing Word Master). It waits for `mrj-auth-ready`.

- Signed in: progress is saved to `mrj.alien-talk.progress.<normalized student id>` and posted with `savePack("alien-talk", json)`. Debounced 500ms. If the server says `pack_not_loaded`, it loads then saves again.
- Not signed in: localhost, `127.0.0.1`, `file:`, or `?guest=1` never loads the door. Progress stays in `localStorage` key `alien-talk-progress-v1`. If the auth scripts fail to load, the page falls back to that device save instead of staying locked.
- A mini-test posts one score row through `MRJ_SCORES.post` (same endpoint as Word Master). The total is 4 on the first letter and 6 once two review items are added. The child UI does not show the number, a clock, stars, or lives. The next letter's unlock is posted only when that mini-test is passed.
- `locale` and `localeAt` live inside the progress JSON, same as Word Master. Merging two saves never downgrades a passed mini-test, keeps the higher unlock, and keeps the newer locale.

All spoken audio stays English. Translated strings are navigation and helper captions only. They live in `public/i18n/at_ui_strings_to_translate.json`: every key has a slot for each of the 15 languages, English is filled, and an empty string means that language still needs a translation. The game loads this file at startup and shows English when a slot is empty.

## Changes that would belong in other repos

None of these are required for play or for `savePack` to accept `alien-talk` (the receiver does not allowlist program ids). They are recorded here so a later edit can do them in those repos:

1. **Dashboard label.** `mrj-signin` `Code.gs` `programDisplayNameDash_` labels unknown program ids with the raw id. A friendly "Alien Talk" label would be a one-line addition there.
2. **Embedding inside `mrjkorea.github.io`.** The site can link to `https://mrjkorea.github.io/alien-talk/` the same way it links to the other games. No change is required in this repo for that link.
3. **Shared sign-in script.** If `mrj-auth-boot.js` later grows a program allowlist, add `alien-talk` next to `word-master` and `leap-frog`.
