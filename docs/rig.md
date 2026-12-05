# Character rig

The approved cast is `assets/img/at_img_ref_sheet.png` (3840×2160, about 3 MB). That file stays out of `public/` so the Pages bundle does not ship it. Cut-out parts still drop into `public/assets/img/` by the ids below. Until every part for a view is present, the game draws a vector stand-in in these colors and proportions: Ben a little taller, Mia a little smaller, feet on the same ground line.

| Who | Stand-in |
| --- | --- |
| Amy | Warm tan skin, black side ponytail with a yellow tie, yellow shirt, teal shorts, white shoes with teal soles |
| Ben | Peach skin, messy auburn hair, green eyes, red shirt with one white stripe, denim shorts, orange shoes |
| Mia | Deep brown skin, two puff buns with pink ties, pink shirt with a white star, purple leggings, pink shoes |
| Sam | Tan skin, short black hair with a cowlick, green shirt, light gray shorts, blue shoes |
| Alien | Mint skin, teal hair, two antennae with yellow tips, silver jumpsuit with teal stripes and a yellow chest light, silver boots with teal soles |
| Zoey | Cream wheaten coat, folded ears, black nose, tail curved up. No collar, nothing in the mouth |
| Ship | Silver-blue saucer, teal rim, round window, two fins, three teal legs |

Each kid, the alien, and Zoey are a stack of cut-out parts. `src/characters/rig.ts` lists the part ids and the anchor of each part inside a container whose origin is the feet (kids and the alien) or the ground line (Zoey). Drop a PNG (or WebP/JPG) with that id into `public/assets/img/`. When every part for that character and view is present, the procedural drawing is hidden and the images are shown.

Views: `side`, `front`, `back`, `top`.

Coordinates are pixels, origin at the part center, positive x to the right, positive y down. `w` and `h` are the display size.

## Kids and the alien (`side`, `front`, `back`)

Replace `<who>` with `amy`, `ben`, `mia`, `sam`, or `alien`, and `<view>` with `side`, `front`, or `back`.

| Part id | x | y | w | h |
| --- | ---: | ---: | ---: | ---: |
| `at_img_spr_<who>_<view>_leg_upper` | -14 | -52 | 22 | 36 |
| `at_img_spr_<who>_<view>_leg_lower` | -14 | -22 | 20 | 28 |
| `at_img_spr_<who>_<view>_torso` | 0 | -92 | 70 | 64 |
| `at_img_spr_<who>_<view>_arm_upper` | 28 | -100 | 18 | 32 |
| `at_img_spr_<who>_<view>_arm_lower` | 30 | -72 | 16 | 28 |
| `at_img_spr_<who>_<view>_head` | 0 | -142 | 64 | 64 |
| `at_img_spr_<who>_<view>_eyes_open` | 0 | -146 | 36 | 14 |
| `at_img_spr_<who>_<view>_mouth_smile` | 0 | -124 | 22 | 10 |

The alien also has antenna parts, drawn above the head:

| Part id | x | y | w | h |
| --- | ---: | ---: | ---: | ---: |
| `at_img_spr_alien_front_antenna_left` | -16 | -168 | 10 | 28 |
| `at_img_spr_alien_front_antenna_right` | 16 | -168 | 10 | 28 |
| `at_img_spr_alien_side_antenna` | 0 | -168 | 12 | 30 |
| `at_img_spr_alien_back_antenna` | 0 | -168 | 12 | 30 |

Antenna tips are yellow (`#ffe66d`). Alien eyes are violet. The body is mint.

## Top view

One piece, used in Hide and Seek:

`at_img_spr_<who>_top_whole` at `(0, -30)`, size `120×160`.

## Zoey

Wheaten terrier. Bare neck: no collar, nothing in the mouth. Same anchors for `side`, `front`, and `back`.

| Part id | x | y | w | h |
| --- | ---: | ---: | ---: | ---: |
| `at_img_spr_zoey_<view>_leg_back_upper` | -18 | -28 | 22 | 36 |
| `at_img_spr_zoey_<view>_leg_front_upper` | 16 | -28 | 22 | 36 |
| `at_img_spr_zoey_<view>_body` | 0 | -48 | 92 | 48 |
| `at_img_spr_zoey_<view>_tail_base` | -48 | -58 | 28 | 16 |
| `at_img_spr_zoey_<view>_tail_tip` | -64 | -70 | 18 | 14 |
| `at_img_spr_zoey_<view>_head` | 36 | -70 | 46 | 40 |
| `at_img_spr_zoey_<view>_ear` | 28 | -92 | 16 | 18 |
| `at_img_spr_zoey_<view>_eyes_open` | 42 | -74 | 22 | 10 |
| `at_img_spr_zoey_<view>_mouth_closed` | 50 | -62 | 14 | 8 |

Top view: `at_img_spr_zoey_top_whole`.

## Paint stand-in (until the parts exist)

| Who | Notes |
| --- | --- |
| Amy | Yellow shirt, teal pants, dark hair |
| Ben | Red shirt with a white stripe, denim pants, orange shoes |
| Mia | Pink shirt with a white star, purple pants |
| Sam | Green shirt, gray pants, blue shoes |
| Alien | Mint body, violet eyes, yellow antenna tips |
| Zoey | Wheat coat, dark nose, no collar |

Letters on shirts, balls, and backs are drawn by the game from the question, not baked into the sprite.
