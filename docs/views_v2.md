# Character views v2 (generated poses)

Full-body views and poses for Amy, Ben, Mia, Sam, the alien and Zoey. They were made with Grok Bot's image generator, using the approved reference sheet (`01_art/at_img_ref_sheet.png`) as the reference. The backgrounds were keyed to transparent, and every frame was normalised to one scale (2.5 px per game unit) and one foot baseline.

- Frames: `public/assets/img/views_v2/frames/<who>/at_img_v2_<who>_<pose>.png`
- Sheets: `public/assets/img/views_v2/sheets/at_img_v2_<who>_sheet.png`. Each is one uniform grid per character, so it loads with `this.load.spritesheet(key, url, { frameWidth, frameHeight })`.
- Manifest: `data/at_views_v2_manifest.json`

For each character the manifest gives `frameWidth`, `frameHeight`, `columns` and `origin_in_cell` (the feet ground point, the same for every cell). `frames[]` lists the index, the pose, the single-frame file, its size and its `origin` (the Phaser setOrigin; above 1 when the figure is airborne) and its facing. `anims{}` lists the frame names, a suggested fps and loop.

The side, walk, run and throw frames face screen-right; use flipX for left. The 3/4 views also turn to screen-right. Shirts carry no letters.

The repo copies are 256-colour PNGs. The full-colour masters and the contact sheets are in Drive `01_art/sprites/views_v2`.
