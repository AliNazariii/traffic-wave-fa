const MAX_FRAME_MS = 1_000;
const STEP_TOLERANCE = 1e-9;

// Browser time is measured in milliseconds and physics time in seconds.
// This clock owns only the conversion and the carry between fixed steps.
export class FixedStepClock {
  #stepSeconds;
  #step;
  #lastTimestamp = null;
  #carry = 0;
  #speed = 1;
  #visible = true;
  #running = false;

  constructor(stepSeconds, step) {
    this.#stepSeconds = stepSeconds;
    this.#step = step;
  }

  get running() {
    return this.#running;
  }

  reset() {
    this.#running = false;
    this.#lastTimestamp = null;
    this.#carry = 0;
  }

  setRunning(running, timestamp) {
    if (this.#running === running) return;
    this.advance(timestamp);
    this.#running = running;
    this.#lastTimestamp = running && this.#visible ? timestamp : null;
  }

  setSpeed(speed, timestamp) {
    this.advance(timestamp);
    this.#speed = speed;
  }

  setVisible(visible, timestamp) {
    if (this.#visible === visible) return;
    this.#visible = visible;
    this.#lastTimestamp = visible && this.#running ? timestamp : null;
  }

  advance(timestamp) {
    if (!this.#running || !this.#visible || timestamp <= this.#lastTimestamp) return 0;

    // A foreground stall or system sleep should not cause unbounded catch-up.
    const elapsed = Math.min(timestamp - this.#lastTimestamp, MAX_FRAME_MS);
    this.#lastTimestamp = timestamp;
    this.#carry += elapsed * this.#speed / 1_000;

    const steps = Math.floor((this.#carry + STEP_TOLERANCE) / this.#stepSeconds);
    this.#carry = Math.max(0, this.#carry - steps * this.#stepSeconds);
    for (let index = 0; index < steps; index += 1) this.#step();
    return steps;
  }
}
