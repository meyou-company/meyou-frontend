import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { useLunaStore } from "../../zustand/useLunaStore";
import { isLunaTurnStopped } from "../../zustand/lunaTurn";
import { LUNA_APPEARANCE, lunaRunnerSpriteSrc, normalizeLunaAppearance } from "../../utils/lunaAssets";
import { LUNA_RUNNER_CELLS, createLunaRunner, lunaStillPose } from "../../utils/lunaRunner";

const REDUCED_MOTION_MQ = "(prefers-reduced-motion: reduce)";
const EDGE_PX = 6;

function subscribeReducedMotion(onChange) {
  const mq = window.matchMedia?.(REDUCED_MOTION_MQ);
  mq?.addEventListener?.("change", onChange);
  return () => mq?.removeEventListener?.("change", onChange);
}
const readReducedMotion = () => Boolean(window.matchMedia?.(REDUCED_MOTION_MQ)?.matches);

/** Logout also ends the waiting, but there is nothing to be glad about; nor when the answer was stopped or cut off. */
const hasNewAnswer = ({ messages }) => {
  const last = messages.at(-1);
  return last?.role === "assistant" && last.outcome !== "stopped" && last.outcome !== "interrupted";
};

/**
 * Emotion of the character, taken only from the request state of the store.
 * The "joy" of an answer ends when the user opens another conversation or starts a new one.
 */
function useLunaMood() {
  const [mood, setMood] = useState(() => {
    const { sending, error } = useLunaStore.getState();
    if (sending) return "think";
    return error ? "sad" : "idle";
  });

  useEffect(
    () =>
      useLunaStore.subscribe((state, prev) => {
        if (state.sending) {
          if (!prev.sending) setMood("think");
          return;
        }
        if (isLunaTurnStopped(state.error)) setMood("idle"); // the user asked for it
        else if (state.error && state.error !== prev.error) setMood("sad");
        else if (prev.sending) setMood(hasNewAnswer(state) ? "joy" : "idle");
        else if (state.draftEpoch !== prev.draftEpoch || state.conversationId !== prev.conversationId) {
          setMood(state.error ? "sad" : "idle");
        } else if (prev.error && !state.error) setMood("idle");
      }),
    [],
  );
  return mood;
}

/**
 * Luna in its own strip between the messages and the composer. From the question until it is back on its place the
 * character is larger and the strip higher (`data-big`), so it never covers a message or the composer. The strip clips
 * the character and ignores the pointer.
 */
export default function LunaRunner({ appearance, paused }) {
  const mood = useLunaMood();
  const reduced = useSyncExternalStore(subscribeReducedMotion, readReducedMotion, () => false);
  const still = paused || reduced;
  const look = normalizeLunaAppearance(appearance) || LUNA_APPEARANCE.MOON;
  const cells = LUNA_RUNNER_CELLS[look];
  const robot = look === LUNA_APPEARANCE.ROBOT;
  const writing = useLunaStore((s) => Boolean(s.sending && s.live?.text));
  const stageRef = useRef(null);
  const actorRef = useRef(null);
  const turnRef = useRef(null);
  const poseRef = useRef(null);
  const faceRef = useRef(null);
  const runnerRef = useRef(null);
  const trackRef = useRef({ max: 0, home: 0, size: 0 });
  const wakeRef = useRef(null);
  runnerRef.current ??= createLunaRunner({ hover: robot });

  useLayoutEffect(() => {
    const stage = stageRef.current;
    const actor = actorRef.current;
    const runner = runnerRef.current;
    let frame = 0;
    let last = 0;

    const draw = (pose) => {
      const { size } = trackRef.current;
      actor.style.transform = `translate3d(${pose.x.toFixed(1)}px, 0, 0)`;
      if (!robot) {
        // Facing 0 is the middle of a turn: never fully flat, it would blink.
        const facing = Math.abs(pose.facing) < 0.15 ? 0.15 * (Math.sign(pose.facing) || 1) : pose.facing;
        turnRef.current.style.transform = `scaleX(${facing.toFixed(3)})`;
      }
      const style = poseRef.current.style;
      style.setProperty("--lift", `${(-pose.lift * size).toFixed(1)}px`);
      style.setProperty("--tilt", `${pose.tilt.toFixed(1)}deg`);
      style.setProperty("--squash", pose.squash.toFixed(3));
      style.setProperty("--hold", pose.hold.toFixed(3));
      style.setProperty("--wave", pose.wave.toFixed(3));
      style.setProperty("--stride", pose.stride.toFixed(3));
      if (robot) {
        // The Robot does not turn over: only its face moves to the side it looks at.
        style.setProperty("--look", Math.sin((pose.facing * Math.PI) / 2).toFixed(3));
        style.setProperty("--lids", pose.lids.toFixed(3));
      }
      style.setProperty("--air", clamp01(pose.lift / 0.26).toFixed(3));
      faceRef.current.style.setProperty("--cell", String(cells.indexOf(pose.face)));
      stage.dataset.face = pose.face;
      const done = still || runner.resting;
      if (runner.mode === "think") stage.dataset.big = "";
      else if (done) delete stage.dataset.big;
    };
    const measure = () => {
      const size = actor.offsetWidth;
      const max = Math.max(0, stage.clientWidth - size - EDGE_PX * 2);
      const rtl = getComputedStyle(stage).direction === "rtl";
      trackRef.current = { max, size, home: rtl ? max : 0 };
    };
    const tick = (now) => {
      const pose = runner.step(last ? (now - last) / 1000 : 0, trackRef.current);
      last = now;
      draw(pose);
      frame = runner.resting ? 0 : window.requestAnimationFrame(tick);
    };
    const wake = () => {
      if (still) {
        draw(lunaStillPose(runner.mode, trackRef.current));
        return;
      }
      if (frame) return;
      last = 0;
      frame = window.requestAnimationFrame(tick);
    };

    measure();
    wakeRef.current = wake;
    if (still) wake();
    else draw(runner.step(0, trackRef.current));
    if (!still && !runner.resting) wake();

    const observer =
      typeof ResizeObserver === "undefined"
        ? null
        : new ResizeObserver(() => {
            measure();
            runner.place(trackRef.current.home);
            wake();
          });
    observer?.observe(stage);
    return () => {
      window.cancelAnimationFrame(frame);
      observer?.disconnect();
      wakeRef.current = null;
    };
  }, [still, cells, robot]);

  useLayoutEffect(() => runnerRef.current.setWriting(writing), [writing]);
  useLayoutEffect(() => {
    runnerRef.current.setMode(mood);
    if (still || !runnerRef.current.resting) wakeRef.current?.();
  }, [mood, still]);

  const src = lunaRunnerSpriteSrc(look);
  const part = (name) => (
    <span
      key={name}
      className={`lunaActor__part lunaActor__part--${name}`}
      style={{ "--cell": cells.indexOf(name) }}
    />
  );

  return (
    <div
      ref={stageRef}
      className={`lunaStage lunaStage--${look.toLowerCase()}`}
      data-mood={mood}
      data-writing={writing || undefined}
      data-still={still || undefined}
      aria-hidden="true"
    >
      <div
        ref={actorRef}
        className="lunaActor"
        style={{ "--sprite": `url("${src}")`, "--cells": cells.length }}
      >
        <span className="lunaActor__shadow" />
        <div ref={turnRef} className="lunaActor__turn">
          <div ref={poseRef} className="lunaActor__pose">
            {cells.includes("disc") ? part("disc") : null}
            <div className="lunaActor__body">
              {cells.includes("footL") ? [part("footL"), part("footR")] : null}
              {robot ? (
                <>
                  <span className="lunaActor__halo">{part("glow")}</span>
                  {part("body")}
                  <span ref={faceRef} className="lunaActor__face">
                    <span className="lunaActor__blink">
                      <span className="lunaActor__part lunaActor__part--eyes" />
                    </span>
                    <span className="lunaActor__part lunaActor__part--mouth" />
                  </span>
                </>
              ) : (
                <span ref={faceRef} className="lunaActor__part" />
              )}
              {cells.includes("armL") ? [part("armL"), part("armR")] : null}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function clamp01(value) {
  return Math.min(1, Math.max(0, value));
}
