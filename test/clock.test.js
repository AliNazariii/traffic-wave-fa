import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FixedStepClock } from '../site/clock.js';
import { BRAKE, DEFAULTS, TrafficEngine } from '../site/engine.js';

function simulate(frameRate, playbackRate) {
  const engine = new TrafficEngine();
  const clock = new FixedStepClock(DEFAULTS.dt, () => {
    engine.step();
    if (engine.tick === Math.round(BRAKE.delay / DEFAULTS.dt)) engine.brake();
  });
  clock.setSpeed(playbackRate, 0);
  clock.setRunning(true, 0);
  const end = 60_000 / playbackRate;

  for (let frame = 1; frame * 1_000 / frameRate < end; frame += 1) {
    clock.advance(frame * 1_000 / frameRate);
  }
  clock.advance(end);
  return { cars: engine.cars, time: engine.time, lastBrakeTime: engine.lastBrakeTime };
}

test('fixed steps give the same braked run at different frame and playback rates', () => {
  const baseline = simulate(60, 1);
  assert.equal(baseline.time, 60);
  assert.equal(baseline.lastBrakeTime, BRAKE.delay);
  assert.deepEqual(simulate(30, 1), baseline);
  assert.deepEqual(simulate(144, 1), baseline);
  assert.deepEqual(simulate(60, 0.5), baseline);
  assert.deepEqual(simulate(60, 4), baseline);
});

test('pausing preserves the unfinished step and ignores elapsed paused time', () => {
  const clock = new FixedStepClock(0.05, () => {});
  clock.setRunning(true, 0);
  assert.equal(clock.advance(125), 2);
  clock.setRunning(false, 130);
  assert.equal(clock.advance(1_000), 0);
  clock.setRunning(true, 10_000);
  assert.equal(clock.advance(10_019), 0);
  assert.equal(clock.advance(10_020), 1);
});

test('a rate change applies at its event timestamp', () => {
  let steps = 0;
  const clock = new FixedStepClock(0.05, () => steps += 1);
  clock.setRunning(true, 0);
  assert.equal(clock.advance(75), 1);
  clock.setSpeed(2, 100);
  assert.equal(steps, 2);
  assert.equal(clock.advance(124), 0);
  assert.equal(clock.advance(125), 1);
});

test('returning to the visible tab keeps the carry without replaying the hidden interval', () => {
  const clock = new FixedStepClock(0.05, () => {});
  clock.setRunning(true, 0);
  assert.equal(clock.advance(125), 2);
  clock.setVisible(false, 130);
  assert.equal(clock.advance(9_000), 0);
  clock.setVisible(true, 10_000);
  assert.equal(clock.advance(10_025), 1);
});

test('repeated resets pause and clear the carry while preserving the playback rate', () => {
  const clock = new FixedStepClock(0.05, () => {});
  clock.setSpeed(2, 0);
  clock.setRunning(true, 0);
  assert.equal(clock.advance(24), 0);
  clock.reset();
  clock.reset();
  assert.equal(clock.running, false);
  assert.equal(clock.advance(1_000), 0);
  clock.setRunning(true, 1_000);
  assert.equal(clock.advance(1_001), 0);
  assert.equal(clock.advance(1_025), 1);
});
