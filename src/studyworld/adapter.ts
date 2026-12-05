import { freshProgress, mergeProgress, normalizeProgress, type SavedProgress } from "../curriculum/progress";

/** App id passed to mrj-auth-boot as data-mrj-app. Same slot other games use. */
export const PROGRAM = "alien-talk";
export const APP_NAME = "Alien Talk";

const GUEST_KEY = "alien-talk-progress-v1";
const STUDENT_PREFIX = "mrj.alien-talk.progress.";

/**
 * Classroom metrics receiver used by mrj-scores.js (Word Master, Leap Frog).
 * Kept here so a signed-in save still posts if that file has not loaded yet.
 */
const SCORES_ENDPOINT =
  "https://script.google.com/macros/s/AKfycbx677Fg8Q0GpH13Fcrw9aRqsKt7Eo5i29dZRh5goDbTM3KpyYfs6HMJiIMYRx3sjvVG4A/exec";

const AUTH_JS = "https://mrjkorea.github.io/mrj-signin/mrj-auth.js";
const AUTH_CSS = "https://mrjkorea.github.io/mrj-signin/mrj-auth.css";
const AUTH_BOOT = "https://mrjkorea.github.io/mrj-signin/mrj-auth-boot.js";

interface AuthApi {
  student?: () => string;
  token?: () => string;
  isTeacher?: () => boolean;
  loadPack?: (program: string) => Promise<{ ok?: boolean; progress_json?: string; error?: string }>;
  savePack?: (program: string, progressJson: string) => Promise<{ ok?: boolean; error?: string }>;
  noteScore?: (fields: Record<string, unknown>) => Promise<unknown>;
  ENDPOINT?: string;
}

interface ScoresApi {
  post: (opts: Record<string, unknown>) => Promise<unknown>;
}

declare global {
  interface Window {
    MRJ_AUTH?: AuthApi;
    MRJ_SCORES?: ScoresApi;
  }
}

export interface StudySession {
  /** Account when MRJ sign-in has a student; device on local dev or when sign-in is absent. */
  mode: "account" | "device";
  studentId: string;
  teacher: boolean;
}

export function isLocalGuest(): boolean {
  const params = new URLSearchParams(window.location.search);
  if (params.has("guest")) return true;
  const host = window.location.hostname;
  return host === "localhost" || host === "127.0.0.1" || host === "" || window.location.protocol === "file:";
}

function studentKey(id: string): string {
  return STUDENT_PREFIX + String(id || "").trim().toLowerCase().replace(/\s+/g, " ");
}

function storageKey(session: StudySession): string {
  if (session.mode === "account" && session.studentId) return studentKey(session.studentId);
  return GUEST_KEY;
}

export function readStoredProgress(session: StudySession): SavedProgress {
  try {
    const raw = localStorage.getItem(storageKey(session));
    if (!raw) return freshProgress();
    return normalizeProgress(JSON.parse(raw));
  } catch {
    return freshProgress();
  }
}

export function writeStoredProgress(session: StudySession, progress: SavedProgress): void {
  try {
    localStorage.setItem(storageKey(session), JSON.stringify(progress));
  } catch {
    /* private mode or a full disk: the in-memory game still runs */
  }
}

function loadStyle(href: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = href;
    link.onload = () => resolve();
    link.onerror = () => reject(new Error(href));
    document.head.appendChild(link);
  });
}

function loadScript(src: string, attrs?: Record<string, string>): Promise<void> {
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = src;
    script.async = false;
    if (attrs) {
      for (const name of Object.keys(attrs)) script.setAttribute(name, attrs[name]);
    }
    script.onload = () => resolve();
    script.onerror = () => reject(new Error(src));
    document.body.appendChild(script);
  });
}

/**
 * Pages builds load the same sign-in door as Leap Frog.
 * Local dev (and ?guest=1) skips it and keeps progress on the device.
 * If the sign-in scripts fail to load, play continues on localStorage.
 */
export async function bootStudyWorld(): Promise<StudySession> {
  if (new URLSearchParams(window.location.search).get("teacher") === "1") {
    return { mode: "device", studentId: "", teacher: true };
  }
  if (isLocalGuest()) return { mode: "device", studentId: "", teacher: false };
  try {
    const ready = new Promise<void>((resolve) => {
      window.addEventListener("mrj-auth-ready", () => resolve(), { once: true });
    });
    await loadStyle(AUTH_CSS);
    await loadScript(AUTH_JS);
    await loadScript(AUTH_BOOT, { "data-mrj-app": PROGRAM });
    const base = import.meta.env.BASE_URL;
    await loadScript(base + "vendor/mrj-scores.js").catch(() => undefined);
    await ready;
  } catch {
    return { mode: "device", studentId: "", teacher: false };
  }
  const auth = window.MRJ_AUTH;
  const studentId = String(auth?.student?.() || "").trim();
  if (!studentId) return { mode: "device", studentId: "", teacher: false };
  let teacher = false;
  try {
    teacher = !!auth?.isTeacher?.();
  } catch {
    teacher = false;
  }
  return { mode: "account", studentId, teacher };
}

export async function pullAccountProgress(session: StudySession, local: SavedProgress): Promise<SavedProgress> {
  if (session.mode !== "account") return local;
  const auth = window.MRJ_AUTH;
  if (!auth?.loadPack) return local;
  try {
    const res = await auth.loadPack(PROGRAM);
    if (!res?.ok || !res.progress_json) return local;
    const remote = normalizeProgress(JSON.parse(res.progress_json));
    return mergeProgress(local, remote);
  } catch {
    return local;
  }
}

let saveTimer = 0;

export function persistProgress(session: StudySession, progress: SavedProgress): void {
  writeStoredProgress(session, progress);
  if (session.mode !== "account") return;
  window.clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => {
    void pushAccountProgress(progress);
  }, 500);
}

export async function pushAccountProgress(progress: SavedProgress): Promise<void> {
  const auth = window.MRJ_AUTH;
  if (!auth?.savePack || !auth.student?.()) return;
  const json = JSON.stringify(progress);
  try {
    let res = await auth.savePack(PROGRAM, json);
    if (res && res.error === "pack_not_loaded" && auth.loadPack) {
      await auth.loadPack(PROGRAM);
      res = await auth.savePack(PROGRAM, json);
    }
  } catch {
    /* localStorage already has the save; the next change tries again */
  }
}

function localDate(): string {
  const d = new Date();
  const p = (n: number) => (n < 10 ? "0" : "") + n;
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export interface Milestone {
  itemId: string;
  scoreValue: number;
  scoreMax: number;
  correctness: "correct" | "incorrect";
  unitId?: string;
  lessonId?: string;
  metadata?: Record<string, unknown>;
}

/** Same score row the other games send. The child never sees this number. */
export function postMilestone(milestone: Milestone): void {
  const auth = window.MRJ_AUTH;
  if (!auth?.student?.()) return;
  const pct = milestone.scoreMax ? Math.round((milestone.scoreValue / milestone.scoreMax) * 100) : 0;
  const scores = window.MRJ_SCORES;
  if (scores?.post) {
    void scores.post({
      program: PROGRAM,
      appName: APP_NAME,
      courseName: APP_NAME,
      unitId: milestone.unitId || "",
      lessonId: milestone.lessonId || "",
      itemId: milestone.itemId,
      itemType: "mini-test",
      scoreValue: milestone.scoreValue,
      scoreMax: milestone.scoreMax,
      correctness: milestone.correctness,
      metadata: milestone.metadata || {},
    });
    return;
  }
  try {
    void auth.noteScore?.({
      program: PROGRAM,
      itemId: milestone.itemId,
      scoreValue: milestone.scoreValue,
      scoreMax: milestone.scoreMax,
      scorePct: pct,
      localDate: localDate(),
    });
  } catch {
    /* the pack save is the resume path */
  }
  const student = String(auth.student() || "");
  const body = {
    student_email: student,
    student_name: student,
    session_id: [PROGRAM, student, localDate()].join("-"),
    events: [
      {
        event_id: PROGRAM + "-" + Date.now().toString(36),
        event_kind: "learning_result",
        source: "mrj-web",
        curriculum_program: PROGRAM,
        app_name: APP_NAME,
        course_name: APP_NAME,
        unit_id: milestone.unitId || "",
        lesson_id: milestone.lessonId || "",
        item_id: milestone.itemId,
        item_type: "mini-test",
        score_value: milestone.scoreValue,
        score_max: milestone.scoreMax,
        score_pct: pct,
        correctness: milestone.correctness,
        completed: true,
        local_date: localDate(),
        identity_method: "mrj_signin",
        identity_confidence: "high",
        metadata_json: JSON.stringify(milestone.metadata || {}),
      },
    ],
  };
  void fetch(SCORES_ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "text/plain;charset=utf-8" },
    body: JSON.stringify(body),
    redirect: "follow",
  }).catch(() => undefined);
}
