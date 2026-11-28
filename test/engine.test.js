import assert from "node:assert/strict";
import test from "node:test";
import { BRAKE, DEFAULTS, forwardDistance, PRESETS, TrafficEngine } from "../site/engine.js";

function stepTo(engine, time, withScheduledBrake = false) {
  const target = Math.round(time / engine.config.dt);
  const brakeTick = Math.round(BRAKE.delay / engine.config.dt);
  while (engine.tick < target) {
    if (withScheduledBrake && engine.tick === brakeTick) {
      assert.equal(engine.brake(), true);
    }
    engine.step();
  }
}

test("uniform traffic stays at numerical equilibrium before any disturbance", () => {
  for (const config of Object.values(PRESETS)) {
    const engine = new TrafficEngine(config);
    assert.ok(engine.initialSpeed > 0 && engine.initialSpeed < DEFAULTS.desiredSpeed);
    stepTo(engine, 90);
    assert.ok(engine.speedDeviation < 1e-10);
    assert.ok(Math.abs(engine.meanSpeed - engine.initialSpeed) < 1e-10);
    for (const [index, car] of engine.cars.entries()) {
      const expected = (index * DEFAULTS.length / config.count + engine.initialSpeed * engine.time) % DEFAULTS.length;
      assert.ok(Math.abs(expected - car.x) < 1e-9);
    }
  }
});

test("identical braking fades at low density and grows to stop-and-go at high density", () => {
  const sparse = new TrafficEngine(PRESETS.sparse);
  const dense = new TrafficEngine(PRESETS.dense);
  stepTo(sparse, 15, true);
  stepTo(dense, 15, true);
  const sparse15 = sparse.speedDeviation;
  const dense15 = dense.speedDeviation;
  assert.ok(dense15 > sparse15 * 3);
  assert.equal(sparse.lastBrakeTime, 5);
  assert.equal(dense.lastBrakeTime, 5);

  stepTo(sparse, 60, true);
  stepTo(dense, 60, true);
  assert.ok(sparse.speedDeviation < sparse15 / 2);
  assert.ok(dense.speedDeviation > dense15 * 4);
  assert.ok(dense.speedDeviation > sparse.speedDeviation * 20);
  assert.ok(dense.cars.some(({ v }) => v === 0) && dense.cars.some(({ v }) => v > dense.initialSpeed));
});

function slowRegion(engine) {
  const { length } = engine.config;
  let xComponent = 0;
  let yComponent = 0;
  let totalWeight = 0;
  for (const { x, v } of engine.cars) {
    const weight = Math.max(0, engine.initialSpeed - v - 0.35) ** 2;
    const angle = x / length * 2 * Math.PI;
    xComponent += weight * Math.cos(angle);
    yComponent += weight * Math.sin(angle);
    totalWeight += weight;
  }
  return {
    position: (Math.atan2(yComponent, xComponent) / (2 * Math.PI) * length + length) % length,
    concentration: Math.hypot(xComponent, yComponent) / totalWeight,
  };
}

test("one concentrated slow region travels backward across the ring cut as the tracked car advances", () => {
  const engine = new TrafficEngine(PRESETS.dense);
  const { length, trackedId } = engine.config;
  stepTo(engine, 8, true);
  let lastRegion = slowRegion(engine).position;
  let lastCar = engine.cars[trackedId].x;
  let regionTravel = 0;
  let carTravel = 0;
  let crossedCut = false;

  for (let time = 9; time <= 56; time += 1) {
    stepTo(engine, time, true);
    const { position, concentration } = slowRegion(engine);
    const car = engine.cars[trackedId].x;
    const regionForward = forwardDistance(lastRegion, position, length);
    const regionDelta = regionForward > length / 2 ? regionForward - length : regionForward;
    const carDelta = forwardDistance(lastCar, car, length);

    assert.ok(concentration > 0.85, `Slow region is dispersed at ${time} s`);
    assert.ok(regionDelta < 0 && regionDelta > -8, `Slow region jumps or moves forward at ${time} s`);
    assert.ok(carDelta > 0 && carDelta < DEFAULTS.desiredSpeed);
    crossedCut ||= position > lastRegion + length / 2;
    regionTravel += regionDelta;
    carTravel += carDelta;
    lastRegion = position;
    lastCar = car;
  }

  assert.equal(crossedCut, true);
  assert.ok(regionTravel < -180);
  assert.ok(carTravel > 180);
});

test("a manual brake applies on the next step, lasts one simulated second, and can be repeated", () => {
  const engine = new TrafficEngine();
  stepTo(engine, 2.15);
  const { dt, trackedId } = engine.config;
  const before = engine.cars[trackedId].v;
  assert.equal(engine.brake(), true);
  assert.equal(engine.braking, true);
  assert.equal(engine.lastBrakeTime, engine.time);
  assert.equal(engine.brake(), false);
  engine.step();
  assert.ok(Math.abs(engine.cars[trackedId].v - (before + BRAKE.acceleration * dt)) < 1e-10);
  stepTo(engine, 3.1);
  assert.equal(engine.braking, true);
  engine.step();
  assert.equal(engine.braking, false);
  const afterBrake = engine.cars[trackedId].v;
  engine.step();
  assert.ok(engine.cars[trackedId].v > afterBrake);
  assert.equal(engine.brake(), true);
  assert.equal(engine.lastBrakeTime, engine.time);
});

test("ballistic stopping uses only the time to stop and keeps stronger IDM braking", () => {
  const engine = new TrafficEngine({ count: 6 });
  const { carLength, timeGap, comfortableDeceleration, acceleration, stoppedGap, desiredSpeed } = engine.config;
  const speed = 0.2;
  const gap = 0.5;
  const follower = engine.cars[0];
  const lead = engine.cars[1];
  follower.v = speed;
  lead.v = 0;
  lead.x = carLength + gap;

  const desiredGap = stoppedGap + speed * timeGap
    + speed ** 2 / (2 * Math.sqrt(acceleration * comfortableDeceleration));
  const model = acceleration * (1 - (speed / desiredSpeed) ** 4 - (desiredGap / gap) ** 2);
  const stoppedDisplacement = -(speed ** 2) / (2 * model);
  assert.ok(model < BRAKE.acceleration && -speed / model < engine.config.dt);
  engine.brake();
  engine.step();

  assert.equal(follower.v, 0);
  assert.ok(Math.abs(follower.x - stoppedDisplacement) < 1e-12);
});

test("a leader stopping inside the step cannot be overtaken at a near-zero gap", () => {
  const engine = new TrafficEngine({ count: 6 });
  const { carLength, length } = engine.config;
  const [follower, leader, obstacle] = engine.cars;
  const initialGap = 0.1;

  follower.v = 20;
  leader.v = 25;
  leader.x = carLength + initialGap;
  obstacle.v = 0;
  obstacle.x = leader.x + carLength + 1e-7;
  engine.step();

  assert.ok(follower.x > 0 && follower.x < initialGap * 1.01);
  assert.equal(follower.v, 0);
  assert.equal(leader.v, 0);
  assert.ok(forwardDistance(follower.x, leader.x, length) - carLength > 0);
  assert.ok(forwardDistance(leader.x, obstacle.x, length) - carLength > 0);
});

test("the supported control extremes conserve ring length, preserve order, and stay finite under repeated braking", () => {
  for (const [count, timeGap] of [[6, 0.55], [6, 1.4], [22, 0.8], [26, 0.55], [26, 1.4]]) {
    const engine = new TrafficEngine({ count, timeGap });
    const { length, carLength } = engine.config;
    let cutCrossings = 0;
    for (let tick = 0; tick < 3_600; tick += 1) {
      if (tick >= 100 && tick % 53 === 0) {
        engine.brake();
      }
      const positions = engine.cars.map(({ x }) => x);
      engine.step();
      let sum = 0;
      for (const [index, { x, v, id }] of engine.cars.entries()) {
        const leader = engine.cars[(index + 1) % count];
        const headway = forwardDistance(x, leader.x, length);
        assert.equal(id, index);
        assert.ok(Number.isFinite(v) && v >= 0);
        assert.ok(Number.isFinite(x) && x >= 0 && x < length);
        assert.ok(headway >= carLength);
        assert.ok(forwardDistance(positions[index], x, length) <= 1, "Car advanced more than one meter");
        cutCrossings += Number(x < positions[index] - length / 2);
        sum += headway;
      }
      assert.ok(Math.abs(length - sum) < 1e-9);
    }
    assert.ok(cutCrossings > 0);
  }
});

test("new runs after repeated resets and changing fleet size give the same initial and final states", () => {
  const fleetSizes = [22, 26, 6, 8, 22];
  const results = fleetSizes.map((count) => {
    const engine = new TrafficEngine({ count });
    assert.equal(engine.cars.length, count);
    assert.equal(engine.time, 0);
    assert.equal(engine.lastBrakeTime, null);
    assert.equal(engine.braking, false);
    stepTo(engine, 60, true);
    return engine.cars;
  });
  assert.deepEqual(results[0], results.at(-1));
});

test("the scheduled pulse can restart a brake that overlaps the scheduled time", () => {
  const engine = new TrafficEngine(PRESETS.dense);

  for (let tick = 0; tick < 90; tick += 1) engine.step();
  assert.equal(engine.brake(), true);
  for (let tick = 90; tick < 100; tick += 1) engine.step();
  assert.equal(engine.braking, true);
  assert.equal(engine.brake({ restart: true }), true);
  assert.equal(engine.lastBrakeTime, 5);

  for (let tick = 100; tick < 119; tick += 1) engine.step();
  assert.equal(engine.braking, true);
  engine.step();
  assert.equal(engine.braking, false);
});
