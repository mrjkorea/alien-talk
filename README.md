# Alien Talk

Children's phonics game. Static Phaser build, deployed to GitHub Pages at <https://mrjkorea.github.io/alien-talk/>.

One child plays as the alien. Arrow keys and Space, or click / tap the ground to move. Touch buttons stay on screen. Spoken audio is English. The language menu covers the same 15 Study World languages as Word Master; see `docs/study-world-integration.md`.

```bash
npm install
npm test
npm run dev
```

Open `http://127.0.0.1:5173/alien-talk/`.

- How to drop in real art, voice, and video: [docs/README.md](docs/README.md)
- Sprite part ids: [docs/rig.md](docs/rig.md)
- Study World sign-in and progress: [docs/study-world-integration.md](docs/study-world-integration.md)

Letter content comes from `data/at_syllables.json` and the split manifest (`data/at_manifest.json` plus `at_manifest_shared.json`, `at_manifest_g1.json`–`at_manifest_g5.json`, and `at_manifest_final.json`). Missing media is a placeholder until the real file is added under `public/assets/`.
