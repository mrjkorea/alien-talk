# Character views v2 (generated poses)

Full-body views and poses for Amy, Ben, Mia, Sam, the alien and Zoey. They were made with Grok Bot's image generator, using the approved reference sheet (`01_art/at_img_ref_sheet.png`) as the reference. The backgrounds were keyed to transparent, and every frame was normalised to one scale (2.5 px per game unit) and one foot baseline.

- Frames: `public/assets/img/views_v2/frames/<who>/at_img_v2_<who>_<pose>.png`
- Sheets: `public/assets/img/views_v2/sheets/at_img_v2_<who>_sheet.png`. Each is one uniform grid per character, so it loads with `this.load.spritesheet(key, url, { frameWidth, frameHeight })`.
- Manifest: `data/at_views_v2_manifest.json`

Manifest schema is `at_views_v2/2` (second pass; schema 1 had 4-frame runs and walks).

For each character the manifest gives `frameWidth`, `frameHeight`, `columns` and `origin_in_cell` (the feet ground point, the same for every cell). `frames[]` lists the index, the pose, the single-frame file, its size and its `origin` (the Phaser setOrigin; above 1 when the figure is airborne) and its facing. `anims{}` lists the frame names, a suggested fps and loop.

The side, walk, run and throw frames face screen-right; use flipX for left. The 3/4 views also turn to screen-right. Shirts carry no letters.

The repo copies are 256-colour PNGs. The full-colour masters and the contact sheets are in Drive `01_art/sprites/views_v2`.

## Second pass (schema 2)

- Run cycles: `run_1..run_8` for the four kids and the alien (contact, down, push-off, flight, landing, passing, high-knee). Frames with `lift_px > 0` are airborne (the origin Y is above 1, so the feet float over the ground line). The anim `run` plays them at 14 fps.
- Walk cycles: `walk_1..walk_6` with a visible stride change (contact, recoil, passing, high point and the opposite side). The anim `walk` plays at 9 fps.
- Throw: `throw_ready`, `throw_windup` (arm cocked back with the ball in the hand), `throw_stride`, `throw_release` (the ball is in the frame, leaving the hand) and `throw_follow` (empty hand). The ball is a plain solid colour (Amy red, Ben blue, Mia yellow, Sam orange, alien blue). The throw origin is the stance midpoint, not the figure centre.
- Zoey: `run_1..run_6` is a real gallop (gather, push-off, full extension, front landing, gathered flight, back landing), plus `back34` and `back34_walk` (three-quarter back views). Her walk is unchanged.
- Alien: the orange mark on the boots in the back views was off-model and is recoloured to the teal of the boot band.
- Plain shirts: `characters.mia.variants.plain_shirt` (no star) and `characters.ben.variants.plain_shirt` (no stripe). Same cells and origins as the main sheet, so only the texture needs swapping. They were made by inpainting the white mark on every frame, not by regenerating. Frames where the mark is hidden are identical to the main frame.
- Sheets are 8 columns wide. Frame meta has `cell: [col,row]`.
- Frames are scaled per frame to a constant head size (eye area measured against the walk strip), so the head does not pulse while a cycle plays. Run frames are about 10 percent smaller in height than standing, as a runner is.
- GIF previews and side-by-side frame checks are in Drive `01_art/sprites/views_v2` (`at_prev_v2_<who>_<run|walk|throw>.gif` and `_frames.png`).
