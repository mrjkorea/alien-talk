import Phaser from "phaser";
import { BonusScene, CelebrateScene, MapScene, PickScene, RapScene, ShoutScene, SlidesScene, StoryScene, TapScene } from "./flow-scenes";
import { PlayScene } from "./play-scene";
import { installTransitions } from "./transition";

/** Phaser and the scenes load in their own chunk, after the curriculum JSON. */
export function startGame(): Phaser.Game {
  installTransitions();
  return new Phaser.Game({
    type: Phaser.AUTO,
    parent: "game",
    backgroundColor: "#8ecae6",
    scale: {
      mode: Phaser.Scale.FIT,
      autoCenter: Phaser.Scale.CENTER_BOTH,
      width: 1920,
      height: 1080,
    },
    fps: { target: 60, forceSetTimeOut: false },
    input: { keyboard: true, mouse: true, touch: true },
    scene: [TapScene, MapScene, SlidesScene, RapScene, PickScene, ShoutScene, PlayScene, CelebrateScene, StoryScene, BonusScene],
    audio: { noAudio: true },
    banner: false,
  });
}
