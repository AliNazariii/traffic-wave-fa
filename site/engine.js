export const DEFAULTS = Object.freeze({
  length: 230,
  carLength: 4.5,
  desiredSpeed: 12,
  stoppedGap: 2,
  acceleration: 0.7,
  comfortableDeceleration: 2,
  dt: 0.05,
  trackedId: 0,
});

export const PRESETS = Object.freeze({
  sparse: Object.freeze({ count: 8, timeGap: 0.8 }),
  dense: Object.freeze({ count: 22, timeGap: 0.8 }),
});

export const BRAKE = Object.freeze({ delay: 5, duration: 1, acceleration: -2 });

const MIN_MODEL_GAP = 1e-3;
const MIN_CLEARANCE = 1e-6;

export function forwardDistance(from, to, length = DEFAULTS.length) {
  return (to - from + length) % length;
}

function idmAcceleration(v, deltaV, gap, config) {
  const { desiredSpeed, stoppedGap, timeGap, acceleration, comfortableDeceleration } = config;
  const closingDistance = v * deltaV / (2 * Math.sqrt(acceleration * comfortableDeceleration));
  const desiredGap = stoppedGap + Math.max(0, v * timeGap + closingDistance);
  return acceleration * (1 - (v / desiredSpeed) ** 4 - (desiredGap / Math.max(gap, MIN_MODEL_GAP)) ** 2);
}

function equilibriumSpeed(gap, config) {
  let lower = 0;
  let upper = config.desiredSpeed;
  for (let iteration = 0; iteration < 48; iteration += 1) {
    const speed = (lower + upper) / 2;
    if (idmAcceleration(speed, 0, gap, config) > 0) {
      lower = speed;
    } else {
      upper = speed;
    }
  }
  return (lower + upper) / 2;
}

export class TrafficEngine {
  #gaps;
  #displacements;
  #nextSpeeds;
  #brakeEndTick = 0;

  constructor({ count = PRESETS.dense.count, timeGap = PRESETS.dense.timeGap } = {}) {
    if (!Number.isInteger(count) || count < 6 || count > 26) {
      throw new RangeError("Car count must be an integer from 6 to 26.");
    }
    if (!Number.isFinite(timeGap) || timeGap < 0.55 || timeGap > 1.4) {
      throw new RangeError("Time gap must be from 0.55 to 1.4 seconds.");
    }

    this.config = Object.freeze({ ...DEFAULTS, count, timeGap });
    this.tick = 0;
    this.lastBrakeTime = null;

    const spacing = this.config.length / count;
    this.initialSpeed = equilibriumSpeed(spacing - this.config.carLength, this.config);
    this.cars = Array.from({ length: count }, (_, id) => ({ id, x: id * spacing, v: this.initialSpeed }));
    this.#gaps = new Float64Array(count);
    this.#displacements = new Float64Array(count);
    this.#nextSpeeds = new Float64Array(count);
  }

  get time() {
    return this.tick * this.config.dt;
  }

  get braking() {
    return this.tick < this.#brakeEndTick;
  }

  get meanSpeed() {
    return this.cars.reduce((sum, car) => sum + car.v, 0) / this.cars.length;
  }

  get speedDeviation() {
    const mean = this.meanSpeed;
    const squaredDistance = this.cars.reduce((sum, car) => sum + (car.v - mean) ** 2, 0);
    return Math.sqrt(squaredDistance / this.cars.length);
  }

  brake({ restart = false } = {}) {
    if (this.braking && !restart) {
      return false;
    }
    this.lastBrakeTime = this.time;
    this.#brakeEndTick = this.tick + Math.round(BRAKE.duration / this.config.dt);
    return true;
  }

  step() {
    const { carLength, count, dt, length, trackedId } = this.config;
    const braking = this.braking;
    let leastDisplacementIndex = 0;

    // Read the current fleet unchanged until every vehicle has a candidate next state.
    for (let index = 0; index < count; index += 1) {
      const car = this.cars[index];
      const lead = this.cars[(index + 1) % count];
      const gap = forwardDistance(car.x, lead.x, length) - carLength;
      const model = idmAcceleration(car.v, car.v - lead.v, gap, this.config);
      const acceleration = braking && car.id === trackedId ? Math.min(BRAKE.acceleration, model) : model;
      const newSpeed = car.v + acceleration * dt;
      const movingTime = newSpeed < 0 ? -car.v / acceleration : dt;
      const distance = (car.v + acceleration * movingTime / 2) * movingTime;

      this.#gaps[index] = gap;
      this.#displacements[index] = distance;
      this.#nextSpeeds[index] = Math.max(0, newSpeed);
      if (distance < this.#displacements[leastDisplacementIndex]) {
        leastDisplacementIndex = index;
      }
    }

    // The least-moving car can keep its candidate. Work backward from it so each
    // follower is limited against the lead car's final displacement.
    let leadIndex = leastDisplacementIndex;
    for (let visited = 1; visited < count; visited += 1) {
      const follower = (leadIndex + count - 1) % count;
      const clearance = Math.max(0, this.#gaps[follower] - MIN_CLEARANCE);
      const maximumDistance = this.#displacements[leadIndex] + clearance;
      if (this.#displacements[follower] > maximumDistance) {
        this.#displacements[follower] = maximumDistance;
        this.#nextSpeeds[follower] = Math.min(this.#nextSpeeds[follower], this.#nextSpeeds[leadIndex]);
      }
      leadIndex = follower;
    }

    for (let index = 0; index < count; index += 1) {
      this.cars[index].x = (this.cars[index].x + this.#displacements[index]) % length;
      this.cars[index].v = this.#nextSpeeds[index];
    }
    this.tick += 1;
  }
}
