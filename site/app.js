import { FixedStepClock } from './clock.js';
import { BRAKE, DEFAULTS, PRESETS, TrafficEngine } from './engine.js';
import { CHART_WINDOW, drawChart, drawRoad, isSlow } from './visuals.js';

const get = (id) => document.getElementById(id);
const road = get('road');
const chart = get('chart');
const run = get('run-experiment');
const toggle = get('toggle-play');
const toggleLabel = toggle.querySelector('.button-label');
const reset = get('reset');
const manualBrake = get('manual-brake');
const playback = get('playback');
const presets = { sparse: get('preset-sparse'), dense: get('preset-dense') };
const count = get('car-count');
const timeGap = get('time-gap');
const countValue = get('car-count-value');
const gapValue = get('time-gap-value');
const statCount = get('stat-count');
const statSpeed = get('stat-speed');
const statTime = get('stat-time');
const roadStatus = get('road-status');
const finding = get('run-finding');
const liveStatus = get('live-status');

const integer = new Intl.NumberFormat('fa-IR');
const decimal = new Intl.NumberFormat('fa-IR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const hundredths = new Intl.NumberFormat('fa-IR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const sampleTicks = Math.round(0.25 / DEFAULTS.dt);
const autoBrakeTick = Math.round(BRAKE.delay / DEFAULTS.dt);
const historySeconds = CHART_WINDOW + 0.5;

let engine;
let selectedPreset = 'dense';
let autoBrake = false;
let observation = null;
let samples = [];
let brakeEvents = [];
let roadDirty = true;
let chartDirty = true;
let frame = null;
let readyLabel = 'آمادهٔ شروع';

const clock = new FixedStepClock(DEFAULTS.dt, stepSimulation);

function setText(element, text) {
  if (element.textContent !== text) element.textContent = text;
}

function announce(message) {
  setText(liveStatus, message);
}

function capture() {
  const { cars, time } = engine;
  samples.push({ time, cars: cars.map(({ id, x, v }) => ({ id, x, v })) });
  while (samples[0].time < time - historySeconds) samples.shift();
  while (brakeEvents.length && brakeEvents[0] < time - historySeconds) brakeEvents.shift();
  chartDirty = true;
}

function ringDelta(distance, length) {
  return ((distance + 1.5 * length) % length) - length / 2;
}

function slowRegion() {
  const { cars, initialSpeed, config } = engine;
  const slowCars = cars.filter(({ v }) => isSlow(v, initialSpeed));
  let horizontal = 0;
  let vertical = 0;
  let totalWeight = 0;

  // A circular centroid can follow one concentrated patch across the 0/L cut.
  for (const { x, v } of slowCars) {
    const weight = (initialSpeed - v) ** 2;
    const angle = x * 2 * Math.PI / config.length;
    horizontal += weight * Math.cos(angle);
    vertical += weight * Math.sin(angle);
    totalWeight += weight;
  }

  if (totalWeight === 0 || Math.hypot(horizontal, vertical) / totalWeight < 0.7) return null;
  const position = (Math.atan2(vertical, horizontal) / (2 * Math.PI) + 1) * config.length % config.length;
  return { position, ids: slowCars.map(({ id }) => id) };
}

function observeRun() {
  if (!observation) return;

  observation.peakDeviation = Math.max(observation.peakDeviation, engine.speedDeviation);
  const region = slowRegion();
  if (!region) {
    observation.trace = [];
    return;
  }

  observation.lastSlowTime = engine.time;
  const { length, trackedId } = engine.config;
  const { trace } = observation;
  const previous = trace.at(-1);
  const shift = previous ? ringDelta(region.position - previous.position, length) : 0;
  if (Math.abs(shift) > length / engine.cars.length) trace.length = 0;
  const tracked = engine.cars[trackedId];
  trace.push({ ...region, trackedPosition: tracked.x, time: engine.time });
  while (trace[0].time < engine.time - 7) trace.shift();
  if (engine.time - trace[0].time < 6 || observation.backwardSeen) return;

  const affected = new Set(trace.flatMap(({ ids }) => ids));
  let backward = 0;
  let forward = 0;
  for (let index = 1; index < trace.length; index += 1) {
    const distance = ringDelta(trace[index].position - trace[index - 1].position, length);
    backward += Math.max(0, -distance);
    forward += Math.max(0, distance);
  }

  const trackedTravel = (tracked.x - trace[0].trackedPosition + length) % length;
  observation.backwardSeen = affected.size >= 3 && trackedTravel > 3 && backward - forward > 8 && backward > 2 * forward;
}

function brake(options) {
  if (!engine.brake(options)) return;
  brakeEvents.push(engine.lastBrakeTime);
  observation = {
    time: engine.lastBrakeTime,
    peakDeviation: 0,
    lastSlowTime: engine.lastBrakeTime,
    backwardSeen: false,
    trace: [],
  };
  roadDirty = true;
  chartDirty = true;
  announce(`خودروی نشانه‌دار در ثانیهٔ ${decimal.format(engine.lastBrakeTime)} ترمز کرد.`);
}

function stepSimulation() {
  engine.step();
  if (autoBrake && engine.tick === autoBrakeTick) {
    autoBrake = false;
    brake({ restart: true });
  }
  if (engine.tick % sampleTicks === 0) {
    capture();
    observeRun();
  }
}

function updateFinding() {
  if (!observation) {
    if (autoBrake) {
      setText(finding, 'خودروها از وضعیت یکنواخت شروع کردند. خودروی نشانه‌دار در ثانیهٔ ۵ ترمز می‌کند.');
    } else if (engine.time >= 1 && engine.speedDeviation < 0.01) {
      setText(finding, 'خودروها در این اجرا با سرعت‌های تقریباً برابر در حرکت‌اند.');
    } else {
      setText(finding, 'آزمایش را اجرا کن و ببین بعد از ترمز، سرعت خودروهای پشت سر چطور تغییر می‌کند.');
    }
    return;
  }

  const duration = engine.time - observation.time;
  const cooled = engine.time - observation.lastSlowTime >= 3;
  const declining = engine.speedDeviation <= Math.max(0.025, observation.peakDeviation * 0.6);
  if (duration < 2) {
    setText(finding, 'بعد از ترمز، به مسیر خودروهای پشت سر در نمودار نگاه کن.');
  } else if (duration >= 7 && cooled && declining) {
    setText(finding, 'اختلاف سرعت خودروها پس از ترمز کمتر شد و جریان دوباره به حرکت یکنواخت نزدیک شد.');
  } else if (observation.backwardSeen) {
    setText(finding, 'در این اجرا خودروها رو به جلو رفتند و محل کندی به خودروهای عقب‌تر منتقل شد.');
  } else if (cooled) {
    setText(finding, 'اختلاف سرعت خودروها کم است و حرکت آن‌ها به جریان یکنواخت نزدیک است.');
  } else {
    setText(finding, 'بخش‌های پررنگ نمودار محل کندی را نشان می‌دهند. مسیر آن‌ها را دنبال کن.');
  }
}

function renderInfo() {
  const { cars, meanSpeed, time } = engine;
  setText(statCount, integer.format(cars.length));
  setText(statSpeed, decimal.format(meanSpeed * 3.6));
  setText(statTime, decimal.format(Math.floor(time * 10 + 1e-9) / 10));

  setText(toggleLabel, clock.running ? 'مکث' : 'شروع');
  manualBrake.disabled = !clock.running || engine.braking;

  let label = readyLabel;
  let state = 'ready';
  if (clock.running) {
    label = 'در حال اجرا';
    state = 'running';
    if (autoBrake) {
      label = 'ترمز در ثانیهٔ ۵';
      state = 'scheduled';
    }
    if (engine.braking) {
      label = 'ترمز کوتاه';
      state = 'braking';
    }
  } else if (time > 0) {
    label = 'مکث شده';
    state = 'paused';
  }
  roadStatus.dataset.state = state;
  setText(roadStatus, label);
  updateFinding();
}

function renderControls() {
  const formattedCount = integer.format(engine.cars.length);
  const formattedGap = hundredths.format(engine.config.timeGap);
  setText(countValue, formattedCount);
  setText(gapValue, formattedGap);
  count.setAttribute('aria-valuetext', `${formattedCount} خودرو`);
  timeGap.setAttribute('aria-valuetext', `${formattedGap} ثانیه`);
  for (const [name, button] of Object.entries(presets)) {
    button.setAttribute('aria-pressed', String(name === selectedPreset));
  }
}

function requestFrame() {
  if (frame === null && !document.hidden) frame = requestAnimationFrame(drawFrame);
}

function drawFrame(timestamp) {
  frame = null;
  if (document.hidden) return;
  const steps = clock.advance(timestamp);
  if (steps) renderInfo();

  const { cars, time, config, braking, initialSpeed } = engine;
  const { length, carLength, trackedId } = config;
  const state = { cars, time, length, carLength, trackedId, braking, samples, brakeEvents, equilibriumSpeed: initialSpeed };
  if (steps || roadDirty) drawRoad(road, state);
  if (chartDirty) drawChart(chart, state);
  roadDirty = false;
  chartDirty = false;
  if (clock.running) requestFrame();
}

function invalidateCanvases() {
  roadDirty = true;
  chartDirty = true;
  requestFrame();
}

function startFromBeginning({ experiment = false, label = 'آمادهٔ شروع' } = {}) {
  clock.reset();
  engine = new TrafficEngine({ count: Number(count.value), timeGap: Number(timeGap.value) });
  autoBrake = experiment;
  observation = null;
  readyLabel = label;
  samples = [];
  brakeEvents = [];
  capture();
  if (experiment) clock.setRunning(true, performance.now());
  renderControls();
  renderInfo();
  invalidateCanvases();
}

function usePreset(name, experiment) {
  selectedPreset = name;
  count.value = PRESETS[name].count;
  timeGap.value = PRESETS[name].timeGap;
  startFromBeginning({ experiment });
}

run.addEventListener('click', () => {
  startFromBeginning({ experiment: true });
  announce('آزمایش از ابتدا شروع شد. ترمز در ثانیهٔ ۵ اعمال می‌شود.');
});

toggle.addEventListener('click', () => {
  clock.setRunning(!clock.running, performance.now());
  renderInfo();
  invalidateCanvases();
  announce(clock.running ? 'شبیه‌سازی در حال اجراست.' : 'شبیه‌سازی مکث شد.');
});

reset.addEventListener('click', () => {
  startFromBeginning({ label: 'بازنشانی شد' });
  announce('شبیه‌سازی و نمودار از نو آماده شدند.');
});

manualBrake.addEventListener('click', () => {
  if (!clock.running || document.hidden) return;
  clock.advance(performance.now());
  brake();
  renderInfo();
  requestFrame();
});

playback.addEventListener('change', () => {
  clock.setSpeed(Number(playback.value), performance.now());
  renderInfo();
  invalidateCanvases();
});

for (const [name, button] of Object.entries(presets)) {
  button.addEventListener('click', () => {
    usePreset(name, true);
    announce(`آزمایش ${name === 'dense' ? 'پرتراکم' : 'خلوت'} از ابتدا شروع شد.`);
  });
}

for (const slider of [count, timeGap]) {
  slider.addEventListener('input', () => {
    const match = Object.entries(PRESETS).find(([, preset]) => (
      preset.count === Number(count.value) && preset.timeGap === Number(timeGap.value)
    ));
    selectedPreset = match?.[0] ?? null;
    startFromBeginning({ label: 'تنظیمات اعمال شد' });
    announce('تنظیمات تغییر کرد و زمان و نمودار از صفر آمادهٔ اجرا شدند.');
  });
}

document.addEventListener('visibilitychange', () => {
  clock.setVisible(!document.hidden, performance.now());
  if (document.hidden && frame !== null) {
    cancelAnimationFrame(frame);
    frame = null;
  } else {
    invalidateCanvases();
  }
});

const resizeObserver = new ResizeObserver(invalidateCanvases);
resizeObserver.observe(road);
resizeObserver.observe(chart);
document.fonts?.ready.then(invalidateCanvases);
clock.setVisible(!document.hidden, performance.now());
clock.setSpeed(Number(playback.value), performance.now());
usePreset('dense', false);
