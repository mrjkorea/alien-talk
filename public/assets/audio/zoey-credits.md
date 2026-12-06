# Zoey dog sounds — credits and licences

Seven official Alien Talk Zoey sound effects, made on 6 December 2026 (Asia/Seoul) for the list in the prompt pack (PP-E4) and `at_game_lines.md` / `at_manifest_shared.json`.

Official filenames and descriptions:

| File | What it is | When it plays | Length (WAV, including 100 ms head and 200 ms tail silence) |
|---|---|---|---|
| `at_line_zoey_bark_happy` | One happy medium bark, "woof!" | Correct tap or a celebration | 0.59 s (0.28 s of sound) |
| `at_line_zoey_bark_big` | Two excited barks, "woof! woof!" | Mini-test pass celebration | 0.88 s (0.58 s of sound) |
| `at_line_zoey_yip` | One short playful yip, "yip!" | Small reaction, e.g. dodging a ball | 0.51 s (0.20 s of sound) |
| `at_line_zoey_pant` | Happy panting, about 2 seconds, with a tiny contented huff at the end | Idle / mini-test results screen | 2.89 s (2.59 s of sound) |
| `at_line_zoey_sniff` | Curious sniffing, about 1.5 seconds | Hide and Seek flavor | 1.69 s (1.39 s of sound) |
| `at_line_zoey_whine_soft` | One soft, gentle, curious whine that ends on a hopeful note (never sad, never alarming) | Mini-test, fewer than 3 of 4: Zoey nuzzles up | 0.66 s (0.36 s of sound) |
| `at_line_zoey_celebrate` | Three happy barks with a joyful "arf-arf-arf" rhythm and a pant | Biggest celebration | 1.83 s (1.53 s of sound) |

Each sound is delivered as:

- WAV PCM 16-bit mono 48 kHz (the official `audio_spec` in `at_manifest.json`), peak about −1 dBFS, with 100 ms of silence at the head and 200 ms at the tail
- MP3 44.1 kHz mono 192 kbps

`zoey_seven_preview.mp3` (and `.wav`) plays all seven in the table order, with a short gap between them.

These were not taken from OpenBot's audio folder. OpenBot's existing voice clips in `02_audio` were not downloaded, opened, or wired in.

## Sources and licences

### Barks, yip, and the three "arf" barks in the celebration

Cut from **Small dog barking** (sound number 612), a studio recording of a Mudi, by **Joseph Sardin**, published on BigSoundBank / La Sonothèque.

- Page: https://bigsoundbank.com/small-dog-barking-s0612.html
- Direct file used: https://bigsoundbank.com/UPLOAD/mp3/0612.mp3 (320 kbps, 48 kHz mono MP3; the WAV download was blocked from this machine, the MP3 was not)
- Licence: [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) (public-domain equivalent). Attribution is not required; it is given here anyway.
- Edits: individual barks were cut from the 47-second recording, pitched up 3 semitones (the yip 6 semitones; the three celebration barks 3, 3.2 and 3.5 semitones) with formant-preserving pitch shift so they sound more like a small puppy, then high- and low-pass filtered, faded, padded, and loudness-matched. No other animals or music were in the source; the studio floor between barks is effectively silent.

Zoey in the brief is a medium-small wheat-gold soft-coated wheaten terrier (the game art is wheat-gold and shaggy). A Mudi is also a medium-small dog; the pitch-up is to make the barks read as a cute puppy rather than an adult. These are not recordings of a golden retriever.

### Pant, sniff, and the soft hopeful whine (and the pant at the end of the celebration)

Audio extracted from short clips made with **Grok Bot's native GenerateVideo** (Grok Imagine), then edited. No paid service and no third-party stock library was used for these three.

| Sound | Source clip (kept under `raw_video/`) | What was generated | Edits |
|---|---|---|---|
| `at_line_zoey_pant` and the celebration pant | `raw_video/zoey_pant_src.mp4` | A golden retriever puppy, no collar, sitting indoors and panting, then a contented huff | Trim, light denoise, low-pass, mild compression, a few click transients ducked, padded, loudness-matched quieter than the barks |
| `at_line_zoey_sniff` | `raw_video/zoey_sniff_src2.mp4` | A golden retriever puppy, no collar, sniffing a wooden floor | Clean snuffle bursts were cut and sequenced into about 1.4 s of curious sniffing; a clicky burst was discarded; faded, padded, quieter than the barks |
| `at_line_zoey_whine_soft` | `raw_video/zoey_whine_src2.mp4` | A golden retriever puppy, no collar, head tilt, one soft whine | A phrase that ends on a slight rise was used (a falling/sad contour was avoided); pitched up 2 semitones plus a small upward lift at the tail so it ends hopeful; denoised and faded |

An earlier sniff clip generated a lion cub instead of a dog; that picture and its audio were discarded and are not in these files. An earlier whine clip fell in pitch and sounded sad; it was not used for the official file.

Generated video audio has a light noise floor typical of the generator. It was reduced with filtering and denoise. No music and no people are in the finished files.

### Format and loudness

- Official WAV: PCM 16-bit mono 48 kHz, peak −1 dBFS, no clipping.
- The short barks sit around −16 to −19 LUFS integrated once the required silence pads are included (a very short woof cannot reach −16 LUFS integrated without going over −1 dBFS peak). That also matches the project's official "about −18 LUFS" audio spec.
- The yip and celebration are about −16 LUFS. The soft whine is about −18 LUFS. The pant and sniff are about −22 LUFS, quieter as requested.

## Other recordings checked but not used in the official files

These were downloaded only as CC0/public-domain candidates and were not used, because they were too big, too noisy, too sad, outdoor with a noise bed, or the wrong kind of sound (howl rather than a hopeful puppy whine):

- Joseph Sardin, BigSoundBank, CC0: Dogs Breathing (1547), Dogs barking and crying #1–3 (1544, 1545, 1546), Barking of a Spitz (0682), 2 small dogs bark and growl (1060), Barking dog #1 (0916), Barking Dog #2 (2954), Dog singing #1 and #2 (2450, 2451)
- Brandon Morris / HaelDB, [Dog barking mono](https://opengameart.org/content/dog-barking-mono), CC0
- pauliuw, [Dog sounds](https://opengameart.org/content/dog-sounds), CC0 (including "Sad Dog", which the brief says the soft whine must never be)
- Technopeasant, [Baby Animals - Sounds Pack](https://opengameart.org/content/baby-animals-sounds-pack), CC0 (the short `Bark.ogg` was inspected and not used)

