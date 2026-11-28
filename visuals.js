const TAU = Math.PI * 2;
const FONT = 'Vazirmatn, Tahoma, Arial, sans-serif';
const COLOR = {
  surface: '#eff3f6',
  road: '#3a465b',
  roadEdge: '#627089',
  text: '#253348',
  secondaryText: '#56677c',
  grid: '#d6e0e8',
  gridDot: '#c9d6e0',
  trail: '#62949c',
  tracked: '#5145c8',
  slow: '#ad471c',
  brake: '#b63132',
};
const FLEET = ['#8dc8ca', '#c5d8da', '#a4b9dd', '#76aeaf'];
const wholeNumber = new Intl.NumberFormat('fa-IR');
const decimalNumber = new Intl.NumberFormat('fa-IR', { maximumFractionDigits: 2 });

export const CHART_WINDOW = 60;

export function isSlow(speed, equilibriumSpeed) {
  return speed < equilibriumSpeed * 0.85;
}

function prepareCanvas(canvas) {
  const { width, height } = canvas.getBoundingClientRect();
  if (width < 1 || height < 1) return null;

  const ratio = Math.min(devicePixelRatio || 1, 3);
  const pixelWidth = Math.round(width * ratio);
  const pixelHeight = Math.round(height * ratio);
  if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
  if (canvas.height !== pixelHeight) canvas.height = pixelHeight;

  const ctx = canvas.getContext('2d', { alpha: false });
  ctx.setTransform(pixelWidth / width, 0, 0, pixelHeight / height, 0, 0);
  ctx.fillStyle = COLOR.surface;
  ctx.fillRect(0, 0, width, height);
  ctx.direction = 'rtl';
  return { ctx, width, height };
}

function label(ctx, value, x, y, { color = COLOR.text, size = 13, weight = 500, align = 'center' } = {}) {
  ctx.fillStyle = color;
  ctx.font = `${weight} ${size}px ${FONT}`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillText(value, x, y);
}

function circle(ctx, x, y, radius, fill) {
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, TAU);
  if (fill) ctx.fill();
  else ctx.stroke();
}

function drawDirectionArrow(ctx, cx, cy, radius, angle) {
  ctx.save();
  ctx.translate(cx + radius * Math.cos(angle), cy + radius * Math.sin(angle));
  ctx.rotate(angle + Math.PI / 2);
  ctx.strokeStyle = COLOR.secondaryText;
  ctx.lineWidth = 1.4;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(-7, 0);
  ctx.lineTo(6, 0);
  ctx.moveTo(2, -3.5);
  ctx.lineTo(6, 0);
  ctx.lineTo(2, 3.5);
  ctx.stroke();
  ctx.restore();
}

function drawCar(ctx, car, state, cx, cy, radius) {
  const position = car.x - state.carLength / 2;
  const angle = position / state.length * TAU - Math.PI / 2;
  const length = state.carLength / state.length * TAU * radius;
  const width = Math.max(4.6, length * 0.41);
  const tracked = car.id === state.trackedId;
  const braking = tracked && state.braking;
  const slow = isSlow(car.v, state.equilibriumSpeed);
  const halfLength = length / 2;
  const halfWidth = width / 2;

  ctx.save();
  ctx.translate(cx + radius * Math.cos(angle), cy + radius * Math.sin(angle));
  ctx.rotate(angle + Math.PI / 2);

  if (tracked) {
    ctx.fillStyle = braking ? '#ffe5dc' : '#eeebff';
    ctx.strokeStyle = braking ? '#f17b66' : '#a99ff7';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.roundRect(-halfLength - 3.1, -halfWidth - 3, length + 6.2, width + 6, 4);
    ctx.fill();
    ctx.stroke();
  }

  ctx.fillStyle = braking ? COLOR.brake : tracked ? COLOR.tracked : slow ? '#e59167' : FLEET[car.id % FLEET.length];
  ctx.beginPath();
  ctx.roundRect(-halfLength, -halfWidth, length, width, Math.min(2.5, halfWidth));
  ctx.fill();

  ctx.fillStyle = tracked ? '#f8f6ff' : '#344b61';
  ctx.beginPath();
  ctx.roundRect(length * 0.04, -width * 0.34, Math.max(1.7, length * 0.22), width * 0.68, 1);
  ctx.fill();

  if (slow || braking) {
    ctx.fillStyle = tracked ? '#fff4ec' : '#68301c';
    ctx.fillRect(-halfLength + 1.3, -halfWidth + 0.85, 1.35, Math.max(1.5, width - 1.7));
  }

  ctx.restore();
}

export function drawRoad(canvas, state) {
  const surface = prepareCanvas(canvas);
  if (!surface) return;
  const { ctx, width, height } = surface;
  const cx = width / 2;
  const cy = height / 2 + 6;
  const radius = Math.min(width * 0.355, height * 0.342);
  const lane = Math.max(18, radius * 0.245);
  const edge = lane / 2;

  ctx.fillStyle = COLOR.gridDot;
  const gridPitch = 16;
  for (let y = cy % gridPitch; y < height; y += gridPitch) {
    for (let x = cx % gridPitch; x < width; x += gridPitch) {
      ctx.fillRect(x - 0.55, y - 0.55, 1.1, 1.1);
    }
  }

  ctx.fillStyle = '#e7edf2';
  circle(ctx, cx, cy, radius, true);
  ctx.strokeStyle = '#d5dfe8';
  ctx.lineWidth = lane + 9;
  circle(ctx, cx, cy, radius);
  ctx.strokeStyle = COLOR.roadEdge;
  ctx.lineWidth = lane + 2;
  circle(ctx, cx, cy, radius);
  ctx.strokeStyle = COLOR.road;
  ctx.lineWidth = lane;
  circle(ctx, cx, cy, radius);

  ctx.save();
  ctx.strokeStyle = '#edf2f6';
  ctx.lineWidth = 1;
  ctx.setLineDash([6, 5]);
  circle(ctx, cx, cy, radius - edge + 4);
  circle(ctx, cx, cy, radius + edge - 4);
  ctx.restore();

  for (const turn of [0.125, 0.375, 0.625, 0.875]) {
    drawDirectionArrow(ctx, cx, cy, radius + edge + 17, (turn - 0.25) * TAU);
  }

  const seamTop = cy - radius - edge;
  ctx.strokeStyle = '#f2f6fa';
  ctx.lineWidth = 1.7;
  ctx.setLineDash([3, 3]);
  ctx.beginPath();
  ctx.moveTo(cx, seamTop);
  ctx.lineTo(cx, seamTop + lane);
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.strokeStyle = COLOR.secondaryText;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(cx, seamTop - 2);
  ctx.lineTo(cx, seamTop - 11);
  ctx.stroke();
  const seam = `${wholeNumber.format(0)} / ${wholeNumber.format(state.length)}`;
  ctx.direction = 'ltr';
  label(ctx, seam, cx, seamTop - 20, { size: 12, weight: 650 });
  ctx.direction = 'rtl';

  const compact = width < 430;
  label(ctx, 'جادهٔ تک‌خطه', cx, cy - 12, { color: COLOR.secondaryText, size: 14 });
  label(ctx, `${wholeNumber.format(state.length)} متر`, cx, cy + 16, { size: compact ? 24 : 28, weight: 750 });

  for (const car of state.cars) {
    if (car.id !== state.trackedId) drawCar(ctx, car, state, cx, cy, radius);
  }
  const tracked = state.cars.find(car => car.id === state.trackedId);
  if (tracked) drawCar(ctx, tracked, state, cx, cy, radius);
}

function traceCars(ctx, samples, length, x, y, include) {
  ctx.beginPath();
  const count = samples[0]?.cars.length ?? 0;
  for (let id = 0; id < count; id++) {
    let connected = false;
    for (let i = 1; i < samples.length; i++) {
      const before = samples[i - 1];
      const after = samples[i];
      const first = before.cars[id];
      const second = after.cars[id];
      if (!include(first, second)) {
        connected = false;
        continue;
      }

      if (!connected) ctx.moveTo(x(before.time), y(first.x));
      if (first.x - second.x > length / 2) {
        const distanceToSeam = length - first.x;
        const fraction = distanceToSeam / (distanceToSeam + second.x);
        const crossing = x(before.time + (after.time - before.time) * fraction);
        ctx.lineTo(crossing, y(length));
        ctx.moveTo(crossing, y(0));
      }
      ctx.lineTo(x(after.time), y(second.x));
      connected = true;
    }
  }
  ctx.stroke();
}

function drawBrakeMarks(ctx, events, x, plot) {
  ctx.strokeStyle = COLOR.brake;
  ctx.fillStyle = COLOR.brake;
  ctx.lineWidth = 1.05;
  ctx.setLineDash([5, 4]);
  for (const event of events) {
    const position = x(event);
    ctx.beginPath();
    ctx.moveTo(position, plot.top);
    ctx.lineTo(position, plot.bottom);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(position, plot.top - 4.5);
    ctx.lineTo(position + 4, plot.top);
    ctx.lineTo(position, plot.top + 4.5);
    ctx.lineTo(position - 4, plot.top);
    ctx.closePath();
    ctx.fill();
  }
  ctx.setLineDash([]);
}

function drawBrakeLabel(ctx, event, x, plot) {
  const title = `ترمز کوتاه · ${decimalNumber.format(event)} ث`;
  ctx.font = `650 12px ${FONT}`;
  const width = ctx.measureText(title).width + 16;
  const left = Math.min(plot.right - width - 5, x(event) + 7);
  const top = plot.top + 7;
  ctx.fillStyle = '#fbe9e4';
  ctx.beginPath();
  ctx.roundRect(left, top, width, 22, 5);
  ctx.fill();
  label(ctx, title, left + width / 2, top + 11, { color: '#972b2a', size: 12, weight: 650 });
}

export function drawChart(canvas, state) {
  const surface = prepareCanvas(canvas);
  if (!surface) return;
  const { ctx, width, height } = surface;
  const { samples, length, time, trackedId, equilibriumSpeed, brakeEvents } = state;
  const plot = { left: 43, top: 33, right: width - 16, bottom: height - 48 };
  const plotWidth = plot.right - plot.left;
  const plotHeight = plot.bottom - plot.top;
  if (plotWidth < 1 || plotHeight < 1) return;

  const end = Math.max(CHART_WINDOW, time);
  const start = end - CHART_WINDOW;
  const x = seconds => plot.left + (seconds - start) / CHART_WINDOW * plotWidth;
  const y = meters => plot.bottom - meters / length * plotHeight;

  ctx.fillStyle = '#fbfcfe';
  ctx.fillRect(plot.left, plot.top, plotWidth, plotHeight);
  ctx.strokeStyle = COLOR.grid;
  ctx.lineWidth = 1;
  ctx.beginPath();
  const distanceIncrement = width < 470 ? 60 : 50;
  const distanceTicks = [0];
  for (let meters = distanceIncrement; meters < length - 18; meters += distanceIncrement) {
    distanceTicks.push(meters);
  }
  distanceTicks.push(length);
  const tickStyle = { color: COLOR.secondaryText, size: 12 };
  for (const meters of distanceTicks) {
    const position = y(meters);
    ctx.moveTo(plot.left, position);
    ctx.lineTo(plot.right, position);
    label(ctx, wholeNumber.format(meters), plot.left - 8, position, { ...tickStyle, align: 'right' });
  }

  const timeIncrement = width < 470 ? 15 : 10;
  for (let seconds = Math.ceil(start / timeIncrement) * timeIncrement; seconds <= end; seconds += timeIncrement) {
    const position = x(seconds);
    ctx.moveTo(position, plot.top);
    ctx.lineTo(position, plot.bottom);
    label(ctx, wholeNumber.format(seconds), position, plot.bottom + 15, tickStyle);
  }
  ctx.stroke();

  ctx.strokeStyle = '#8394a7';
  ctx.beginPath();
  ctx.moveTo(plot.left, plot.top);
  ctx.lineTo(plot.left, plot.bottom);
  ctx.lineTo(plot.right, plot.bottom);
  ctx.stroke();
  label(ctx, 'موقعیت روی حلقه (متر)', plot.left, 16, { ...tickStyle, align: 'left', weight: 650 });
  label(ctx, 'زمان شبیه‌سازی (ثانیه)', plot.left + plotWidth / 2, height - 13, { ...tickStyle, weight: 650 });

  ctx.save();
  ctx.beginPath();
  ctx.rect(plot.left, plot.top, plotWidth, plotHeight);
  ctx.clip();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  ctx.strokeStyle = COLOR.trail;
  ctx.lineWidth = 1.05;
  traceCars(ctx, samples, length, x, y, first => first.id !== trackedId);

  ctx.strokeStyle = COLOR.slow;
  ctx.lineWidth = 2.8;
  ctx.setLineDash([2, 2.2]);
  traceCars(ctx, samples, length, x, y, (first, second) => isSlow((first.v + second.v) / 2, equilibriumSpeed));
  ctx.setLineDash([]);

  ctx.strokeStyle = COLOR.tracked;
  ctx.lineWidth = 1.65;
  ctx.setLineDash([4, 2]);
  traceCars(ctx, samples, length, x, y, first => first.id === trackedId);
  ctx.setLineDash([]);

  const latestSample = samples.at(-1);
  if (latestSample) {
    for (const car of latestSample.cars) {
      const tracked = car.id === trackedId;
      ctx.fillStyle = tracked ? COLOR.tracked : isSlow(car.v, equilibriumSpeed) ? COLOR.slow : COLOR.trail;
      circle(ctx, x(latestSample.time), y(car.x), tracked ? 2.75 : 1.45, true);
    }
  }
  ctx.restore();

  const events = brakeEvents.filter(event => event >= start && event <= end);
  drawBrakeMarks(ctx, events, x, plot);
  if (events.length) drawBrakeLabel(ctx, events.at(-1), x, plot);
}
