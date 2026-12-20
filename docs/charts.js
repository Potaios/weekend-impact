"use strict";

// Draws the charts as SVG. Nothing here knows about results: app.js passes in the values and the words.
// Every chart is drawn at the real width of its box, so text stays the same size on a phone.
// Weekdays are black with solid lines and dots. Weekends are blue with dashed lines and diamonds.

const WEEKDAY = "#141414", WEEKEND = "#1a56c4", RULE = "#d2d2d2", PAGE = "#ffffff", INK = "#141414";
const SMALL = 15, NORMAL = 16;   // text sizes in pixels


// ---------- Building blocks ----------

function shape(tag, attributes = {}, text = null) {
  const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
  if (text !== null) node.textContent = text;
  return node;
}

// Empties the box and starts a new drawing. Returns null while the box is hidden.
function startChart(id, height, description) {
  const box = document.getElementById(id), width = Math.floor(box.clientWidth);
  box.replaceChildren();
  if (!width) return null;
  const svg = shape("svg", { width, height, viewBox: `0 0 ${width} ${height}`, role: "img", "aria-label": description });
  box.append(svg);
  return { svg, width, height };
}

const line = (x1, y1, x2, y2, color, width = 1, dash = "") =>
  shape("line", { x1, y1, x2, y2, stroke: color, "stroke-width": width, "stroke-dasharray": dash });

const label = (x, y, text, { anchor = "start", size = NORMAL, style = "" } = {}) =>
  shape("text", { x, y, "text-anchor": anchor, "font-size": size, class: style }, text);

function dot(x, y, kind, size = 6) {
  if (kind === "weekend") return shape("path", { d: `M${x} ${y - size - 1}l${size + 1} ${size + 1}l${-size - 1} ${size + 1}l${-size - 1} ${-size - 1}z`, fill: PAGE, stroke: WEEKEND, "stroke-width": 2 });
  if (kind === "triangle") return shape("path", { d: `M${x} ${y - size - 1}l${size + 2} ${2 * size}h${-2 * size - 4}z`, fill: INK });
  return shape("circle", { cx: x, cy: y, r: size, fill: kind === "open" ? PAGE : INK, stroke: kind === "weekday" ? PAGE : INK, "stroke-width": kind === "weekday" ? 1.5 : 2.5 });
}

// A round step that gives at most `most` gaps.
function niceStep(range, most) {
  const base = 10 ** Math.floor(Math.log10(range / most));
  return [1, 2, 5, 10].map((m) => m * base).find((step) => range / step <= most);
}

function steps(low, high, step) {
  const list = [];
  for (let i = Math.ceil(low / step - 1e-9); i * step <= high + 1e-9; i += 1) list.push(i * step);
  return list;
}

// Whole steps around every interval and 1.0.
function ratioRange(ratios) {
  const values = ratios.flatMap((r) => [r.ci_low, r.ci_high, r.estimate]).filter((v) => v !== null).concat(1);
  const low = Math.min(...values), high = Math.max(...values);
  const step = Math.max(0.1, niceStep(high - low + 0.04, 6));
  return { low: Math.floor((low - 0.01) / step) * step, high: Math.ceil((high + 0.01) / step) * step, step };
}


// ---------- Two bars of the same width, from zero ----------

// bars: [{ kind, name, unit, estimate, low, high, text }], gapText: words for the space above the shorter bar.
function barChart(id, bars, gapText, description) {
  const small = document.getElementById(id).clientWidth < 560;
  const tall = small ? 170 : 225, top = 30;
  const chart = startChart(id, top + tall + 2, description);
  if (!chart) return;
  const { svg, width } = chart, space = small ? 8 : 12, barWidth = (width - space) / 2;
  const highest = Math.max(...bars.flatMap((b) => [b.estimate, b.high ?? 0]), 1e-9);
  const y = (v) => top + tall * (1 - Math.max(v, 0) / highest);
  const peak = y(Math.max(...bars.map((b) => b.estimate)));

  bars.forEach((b, i) => {
    const x = i * (barWidth + space), edge = y(b.estimate), color = b.kind === "weekend" ? WEEKEND : WEEKDAY;
    svg.append(shape("rect", { x, y: edge, width: barWidth, height: top + tall - edge, fill: color }));
    if (edge - peak > 1) {   // the shorter bar: outline what is missing
      svg.append(shape("path", { d: `M${x + 1} ${edge}V${peak + 1}H${x + barWidth - 1}V${edge}`, fill: "none", stroke: INK, "stroke-width": 1.5, "stroke-dasharray": "6 4" }));
      if (gapText && edge - peak > 20) svg.append(label(x + (small ? 8 : 16), (edge + peak) / 2 + 5.5, gapText, { size: small ? SMALL : NORMAL, style: "strong" }));
    }
    const inside = top + tall - edge > 90;
    const size = small ? 50 : 92, left = x + (small ? 10 : 18), style = inside ? "on-bar" : "";
    const base = inside ? top + tall - (small ? 14 : 20) : edge - 10;
    svg.append(label(left, base, small ? b.name : `${b.name}, basis points`, { size: small ? SMALL : 18, style: `${style} strong` }));
    svg.append(label(left - 3, base - (small ? 22 : 28), b.text, { size: inside ? size : 28, style: `${style} hero` }));
    if (b.low !== null) {
      const at = x + barWidth - (small ? 14 : 30), middle = edge;
      svg.append(line(at, y(b.high), at, middle, INK, 2), line(at - 6, y(b.high), at + 6, y(b.high), INK, 2));
      svg.append(line(at, middle, at, y(b.low), PAGE, 2), line(at - 6, y(b.low), at + 6, y(b.low), PAGE, 2));
      if (i === 0) svg.append(label(at - 14, y(b.high) + 2, "95% interval", { anchor: "end", size: SMALL }));
    }
  });
  svg.append(line(0, top + tall + 1, width, top + tall + 1, INK, 2));
}


// ---------- Ratios with intervals ----------

// On a phone the row names move into a key above the chart, so each row stays on one line.
// groups: [{ title, rows: [{ name, ratio, text, kind }] }], range from ratioRange, oneText: words above the line at 1.0.
function intervalChart(id, groups, range, oneText, description) {
  const wide = document.getElementById(id).clientWidth >= 600;
  const top = wide ? 34 : 64, titleHeight = wide ? 30 : 27, rowHeight = wide ? 34 : 26, gap = wide ? 16 : 11;
  const heights = groups.map((g) => titleHeight + g.rows.length * rowHeight + gap);
  const bottom = top + heights.reduce((a, b) => a + b, 0);
  const chart = startChart(id, bottom + 30, description);
  if (!chart) return;
  const { svg, width } = chart;
  const left = wide ? 190 : 12, right = width - (wide ? 190 : 150);
  const x = (v) => left + (v - range.low) / (range.high - range.low) * (right - left);

  for (const v of steps(range.low, range.high, range.step)) {
    if (Math.abs(v - 1) > 1e-6) svg.append(line(x(v), top, x(v), bottom, RULE));
    svg.append(label(x(v), bottom + 22, v.toFixed(range.step < 0.1 ? 2 : 1), { anchor: "middle", size: SMALL, style: "quiet" }));
  }
  // On a phone the titles reach this line, so there it is drawn beside the rows only.
  svg.append(line(x(1), top - 6, x(1), wide ? bottom : top + 4, INK, 1.5, "6 4"));
  if (!wide) groups[0].rows.forEach((row, i) => {   // the key, two names to a line
    const at = i % 2 * Math.max(width / 2, 166), y = 12 + Math.floor(i / 2) * 20;
    svg.append(dot(at + 8, y, row.kind, 5.5), label(at + 20, y + 5, row.name, { size: 14 }));
  });
  const room = Math.min(Math.max(x(1), 55), width - 55);
  svg.append(label(room, top - 14, oneText, { anchor: "middle", size: SMALL, style: "strong" }));

  let y = top;
  groups.forEach((g, i) => {
    if (i) svg.append(line(0, y + 2, width, y + 2, RULE));
    svg.append(label(0, y + 24, g.title, { size: 17, style: "strong halo" }));
    if (!wide) svg.append(line(x(1), y + titleHeight + 1, x(1), y + heights[i], INK, 1.5, "6 4"));
    g.rows.forEach((row, n) => {
      const start = y + titleHeight + n * rowHeight, at = start + (wide ? 18 : 12), r = row.ratio;
      if (wide) svg.append(label(0, at + 5.5, row.name, { size: SMALL, style: "halo" }));
      svg.append(label(width, at + 5.5, row.text, { anchor: "end", size: wide ? NORMAL : SMALL, style: "strong" }));
      if (r.estimate === null) return;
      if (r.ci_low !== null) svg.append(line(x(r.ci_low), at, x(r.ci_high), at, INK, 2.5));
      svg.append(dot(x(r.estimate), at, row.kind, 6.5));
    });
    y += heights[i];
  });
}


// ---------- Price move by size of flow ----------

// points: [{ x, weekday, weekend }]. onPick(i) runs when the reader points at a group. Returns a function that marks a group.
function curveChart(id, points, words, onPick = null) {
  const narrow = document.getElementById(id).clientWidth < 520;
  const height = narrow ? 310 : 440;
  const chart = startChart(id, height, words.description);
  if (!chart) return () => {};
  const { svg, width } = chart, top = 40, bottom = height - 58, right = width - 78;
  const values = points.flatMap((p) => [p.weekday, p.weekend]).filter((v) => v !== null);
  const step = niceStep(Math.max(...values) - Math.min(0, ...values), 7);
  const high = Math.ceil(Math.max(...values) / step) * step;
  const low = Math.min(...values) < -0.1 * step ? Math.floor(Math.min(...values) / step) * step : 0;
  const left = 34, widest = points.at(-1).x * 1.04;
  const x = (v) => left + v / widest * (right - left), y = (v) => bottom - (v - low) / (high - low) * (bottom - top);

  svg.append(label(0, 16, words.y, { size: SMALL, style: "quiet" }));
  for (const v of steps(low, high, step)) {
    svg.append(line(left, y(v), right, y(v), v === 0 ? INK : RULE));
    svg.append(label(left - 9, y(v) + 5, String(Number(v.toFixed(2))).replace("-", "\u2212"), { anchor: "end", size: SMALL, style: "quiet" }));
  }
  const across = niceStep(widest, narrow ? 3 : 4);
  for (const v of steps(0, widest, across)) {
    svg.append(label(x(v), bottom + 23, v === 0 ? "0" : `$${Number(v.toFixed(2))} million`, { anchor: v === 0 ? "start" : "middle", size: SMALL, style: "quiet" }));
  }
  svg.append(label(right, bottom + 48, words.x, { anchor: "end", size: SMALL, style: "quiet" }));

  const marked = shape("g");
  svg.append(marked);
  for (const [kind, color, dash] of [["weekday", WEEKDAY, ""], ["weekend", WEEKEND, "7 4"]]) {
    const known = points.filter((p) => p[kind] !== null);
    svg.append(shape("polyline", { points: known.map((p) => `${x(p.x)},${y(p[kind])}`).join(" "), fill: "none", stroke: color, "stroke-width": 2.5, "stroke-dasharray": dash }));
  }
  for (const kind of ["weekday", "weekend"]) points.forEach((p) => { if (p[kind] !== null) svg.append(dot(x(p.x), y(p[kind]), kind, narrow ? 3.5 : 5)); });

  // Names at the ends of the lines, pushed apart if they would touch.
  const last = points.at(-1);
  let day = y(last.weekday ?? 0), end = y(last.weekend ?? 0);
  if (Math.abs(day - end) < 20) { const middle = (day + end) / 2, up = day <= end ? -10 : 10; day = middle + up; end = middle - up; }
  svg.append(label(x(last.x) + 11, day + 5, "Weekday", { size: NORMAL, style: "strong" }), label(x(last.x) + 11, end + 5, "Weekend", { size: NORMAL, style: "strong" }));

  if (onPick) {
    const nearest = (event) => {
      const at = event.clientX - svg.getBoundingClientRect().left;
      return points.reduce((best, p, i) => Math.abs(x(p.x) - at) < Math.abs(x(points[best].x) - at) ? i : best, 0);
    };
    svg.addEventListener("pointermove", (event) => onPick(nearest(event)));
    svg.addEventListener("pointerdown", (event) => onPick(nearest(event)));
  }
  return (i) => {
    const p = points[i];
    marked.replaceChildren(line(x(p.x), top - 8, x(p.x), bottom, "#8c8c8c", 1.5));
    for (const kind of ["weekday", "weekend"]) if (p[kind] !== null) marked.append(shape("circle", { cx: x(p.x), cy: y(p[kind]), r: 12, fill: "none", stroke: kind === "weekend" ? WEEKEND : WEEKDAY, "stroke-width": 1.5 }));
  };
}


// ---------- Ratio by hour ----------

function hourChart(id, hours, range, kind, description) {
  const chart = startChart(id, 330, description);
  if (!chart) return;
  const { svg, width } = chart, left = 34, top = 40, bottom = 276;
  const x = (h) => left + 12 + h / 23 * (width - left - 24), y = (v) => bottom - (v - range.low) / (range.high - range.low) * (bottom - top);
  svg.append(label(0, 16, "Weekend \u00f7 weekday", { size: SMALL, style: "quiet" }));
  for (const v of steps(range.low, range.high, range.step)) {
    if (Math.abs(v - 1) > 1e-6) svg.append(line(left, y(v), width, y(v), RULE));
    svg.append(label(left - 8, y(v) + 5, v.toFixed(1), { anchor: "end", size: SMALL, style: "quiet" }));
  }
  svg.append(line(left, y(1), width, y(1), INK, 1.5, "6 4"));
  for (const h of [0, 6, 12, 18, 23]) svg.append(label(x(h), bottom + 22, String(h), { anchor: "middle", size: SMALL, style: "quiet" }));
  svg.append(label(width, bottom + 46, "Hour, UTC", { anchor: "end", size: SMALL, style: "quiet" }));
  hours.forEach((h) => {
    if (h.ratio.estimate === null) return;
    if (h.ratio.ci_low !== null) svg.append(line(x(h.hour_utc), y(h.ratio.ci_low), x(h.hour_utc), y(h.ratio.ci_high), INK, 2));
    svg.append(dot(x(h.hour_utc), y(h.ratio.estimate), kind, 4));
  });
}


// ---------- Illustration: one curve, two straight lines ----------

// Made-up data. Impact is the same square-root curve on all days; weekend flows are only smaller.
function lineIllustration(id) {
  const narrow = document.getElementById(id).clientWidth < 520;
  const height = narrow ? 270 : 380;
  const chart = startChart(id, height, "Made-up data. Weekday and weekend points lie on the same curve. The straight line through the weekend points, which are all small flows, is steeper than the line through the weekday points.");
  if (!chart) return;
  const { svg, width } = chart, top = 34, bottom = height - 34;
  const impact = (flow) => 3 * Math.sqrt(flow);
  const x = (v) => v / 10.4 * (width - 8) + 4, y = (v) => bottom - v / 11 * (bottom - top);
  const fit = (flows) => {   // ordinary least squares
    const mean = (list) => list.reduce((a, b) => a + b, 0) / list.length;
    const mx = mean(flows), my = mean(flows.map(impact));
    const slope = flows.reduce((sum, f) => sum + (f - mx) * (impact(f) - my), 0) / flows.reduce((sum, f) => sum + (f - mx) ** 2, 0);
    return (f) => my + slope * (f - mx);
  };
  const weekday = Array.from({ length: 14 }, (_, i) => 0.35 + i * 0.72), weekend = Array.from({ length: 8 }, (_, i) => 0.15 + i * 0.36);
  const day = fit(weekday), end = fit(weekend);

  svg.append(label(0, 16, "Price move", { size: SMALL, style: "quiet" }), label(width, height - 8, "Size of net flow", { anchor: "end", size: SMALL, style: "quiet" }));
  svg.append(line(0, bottom, width, bottom, INK));
  const path = Array.from({ length: 101 }, (_, i) => `${x(i / 10)},${y(impact(i / 10))}`).join(" ");
  svg.append(shape("polyline", { points: path, fill: "none", stroke: "#b5b5b5", "stroke-width": 9, "stroke-linecap": "round" }));
  svg.append(line(x(0), y(day(0)), x(10), y(day(10)), WEEKDAY, 2.5), line(x(0), y(end(0)), x(5), y(end(5)), WEEKEND, 2.5, "7 4"));
  weekday.forEach((f) => svg.append(dot(x(f), y(impact(f)), "weekday", 5)));
  weekend.forEach((f) => svg.append(dot(x(f), y(impact(f)), "weekend", 4.5)));
  svg.append(label(x(5) - 12, y(end(5)) + 2, narrow ? "Weekend line" : "Straight line through weekends: steeper", { anchor: "end", style: "strong halo" }));
  svg.append(label(x(9.9), y(day(7.1)) + 34, narrow ? "Weekday line" : "Straight line through weekdays", { anchor: "end", style: "strong halo" }));
  svg.append(label(x(9.9), y(day(7.1)) + 58, narrow ? "Gray: the true curve" : "Gray: the true curve, identical every day", { anchor: "end", style: "halo" }));
}
