import Phaser from "phaser";

/** Soft fade so a scene change does not pop. Drop any scene that failed to stop, after this frame. */
export function arrive(scene: Phaser.Scene): void {
  scene.cameras.main.fadeIn(200, 232, 244, 248);
  const key = scene.scene.key;
  window.setTimeout(() => {
    if (!scene.sys.isActive()) return;
    const live = scene.scene.manager.getScenes(true);
    for (const other of live) {
      if (other.scene.key !== key) other.scene.stop();
    }
  }, 0);
}

/** Load one letter's pictures. Audio stays on demand, one id at a time. */
export function loadLetterPictures(
  scene: Phaser.Scene,
  jobs: { id: string; url: string }[],
): Promise<void> {
  const pending = jobs.filter((job) => job.url && !scene.textures.exists(job.id));
  if (!pending.length) return Promise.resolve();
  return new Promise((resolve) => {
    scene.load.once(Phaser.Loader.Events.COMPLETE, () => resolve());
    for (const job of pending) scene.load.image(job.id, job.url);
    scene.load.start();
  });
}

/**
 * Scene changes fade in on arrival. A fade-out that delays `scene.start` is not
 * used: Phaser ignores a stop while a scene is mid-transition, so a wrapped
 * start can leave the old scene running under the new one.
 */
export function installTransitions(): void {
  /* arrival fades are applied by arrive() */
}
