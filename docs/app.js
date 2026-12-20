"use strict";

// Builds the whole page from data/results.json. No result is typed in this file or in index.html.
// Layout and rules: spec/ARCHITECTURE.md. Wording of the conclusion: spec/METHODS.md.

const RESULTS = "data/results.json";
const REPOSITORY = "https://github.com/Potaios/weekend-impact";
const PLANNED_TEST_END = "2027-11";   // the planned test is read once, at this month (spec/METHODS.md)
const INK = "#17212b", MUTED = "#55626f", RULE = "#e1e6ea", PAGE = "#ffffff";
const WEEKDAY = "#1f5fa8", WEEKEND = "#c2570c";

let samples = [];
let coin = null;        // the symbol shown in the charts
let charts = [];        // charts on the page, so they can be removed before redrawing


// ---------- Small helpers ----------

const byId = (id) => document.getElementById(id);
const setText = (id, text) => { byId(id).textContent = unbroken(text); };
const coinName = (symbol) => symbol.replace(/USDT$/, "");
const find = (id, symbol) => samples.find((s) => s.id === id && s.symbol === symbol);
const check = (list, id) => list.find((c) => c.id === id);
const capital = (text) => text.charAt(0).toUpperCase() + text.slice(1);

function element(tag, attributes = {}, ...children) {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
  node.append(...children.filter((c) => c !== null && c !== undefined));
  return node;
}

// Keeps an interval such as "(0.78 to 0.93)" on one line.
function unbroken(text) {
  return text.replace(/\([\d.\u2212]+ to [\d.\u2212]+\)/g, (part) => part.replace(/ /g, "\u00a0"));
}

function listWords(words) {
  return words.length < 2 ? words.join("") : `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`;
}


// ---------- Numbers as text ----------

// Rounds for display. If rounding would land exactly on `reference` (the value that means
// "no difference"), it keeps more digits, so 0.998 is never shown as 1.00.
function number(value, reference = null, digits = 2) {
  if (value === null || value === undefined) return "n/a";
  while (reference !== null && value !== reference && digits < 6
         && Number(value.toFixed(digits)) === reference) digits += 1;
  return value.toFixed(digits).replace("-", "\u2212");
}

const interval = (part, reference) =>
  part.ci_low === null ? "no interval" : `${number(part.ci_low, reference)} to ${number(part.ci_high, reference)}`;
const ratioText = (part) => `${number(part.estimate, 1)} (${interval(part, 1)})`;
const differenceText = (part) => `${number(part.estimate, 0)} (${interval(part, 0)})`;

function monthName(month) {
  const [year, number] = month.split("-").map(Number);
  return new Date(Date.UTC(year, number - 1, 1))
    .toLocaleDateString("en-US", { month: "short", year: "numeric", timeZone: "UTC" });
}

const period = (s) => s.start === s.end ? monthName(s.start) : `${monthName(s.start)} to ${monthName(s.end)}`;
const YEAR = { primary: "Latest year", confirmation: "Earlier year", ongoing: "New months" };


// ---------- Reading a comparison ----------

// Same rule as the headline: does the 95% interval for the difference leave out zero?
function reading(result) {
  const { ci_low: low, ci_high: high } = result.difference;
  if (low === null || high === null) return "none";
  return low > 0 ? "higher" : high < 0 ? "lower" : "unclear";
}

// Only a choice of words: the interval leaves out zero by less than a twentieth of its width.
function borderline(result) {
  const { ci_low: low, ci_high: high } = result.difference;
  if (!["higher", "lower"].includes(reading(result))) return false;
  return Math.min(Math.abs(low), Math.abs(high)) < (high - low) / 20;
}

function readingText(result) {
  const text = { higher: "Higher on weekends", lower: "Lower on weekends",
                 unclear: "No clear difference", none: "Not estimated" }[reading(result)];
  return borderline(result) ? `${text}, borderline` : text;
}


// ---------- Tables ----------

// A cell is a string, or a list whose first item is strong and whose other items go on new lines.
function cell(content, tag = "td") {
  if (!Array.isArray(content)) return element(tag, {}, unbroken(content));
  return element(tag, {}, element("strong", {}, unbroken(content[0])), ...content.slice(1).map((t) => element("span", {}, unbroken(t))));
}

function table(headers, rows, caption = null) {
  const head = element("tr", {}, ...headers.map((h) => element("th", { scope: "col" }, h)));
  const body = rows.map((row) => {
    const first = cell(row[0], "th");
    first.setAttribute("scope", "row");
    return element("tr", {}, first, ...row.slice(1).map((c) => cell(c)));
  });
  return element("div", { class: "table-wrap" },
    element("table", {}, caption && element("caption", {}, caption),
      element("thead", {}, head), element("tbody", {}, ...body)));
}

const show = (id, node) => byId(id).replaceChildren(node);

function showFolded(id, title, node) {
  const open = byId(id).querySelector("details")?.open;   // stays open when the coin changes
  const details = element("details", {}, element("summary", {}, title), node);
  if (open) details.open = true;
  show(id, details);
}


// ---------- 1. The answer ----------

function answerSentence(s) {
  const name = coinName(s.symbol), ratio = s.main.ratio;
  const start = "For the same net buying or selling, ";
  const amount = `${number(ratio.estimate, 1)} times as much (95% interval ${interval(ratio, 1)})`;
  switch (s.conclusion) {
    case "higher": return `${start}${name} moved more on weekends than on weekdays: ${amount}.`;
    case "higher_small": return `${start}${name} moved slightly more on weekends than on weekdays: ${amount}. The difference is detectable but small.`;
    case "lower": return `${start}${name} moved less on weekends than on weekdays: ${amount}.`;
    case "unclear": return `${start}there was no clear difference between ${name}'s weekend and weekday moves: on weekends it moved ${amount}.`;
    default: return `The weekend difference for ${name} could not be estimated from this data.`;
  }
}

function hypothesisSentence(s) {
  const hypothesis = "My original hypothesis, written before any data was analyzed, was that prices would move more on weekends.";
  switch (s.conclusion) {
    case "higher": return `${hypothesis} This result points that way.`;
    case "higher_small": return `${hypothesis} This result points that way, but the difference is small.`;
    case "lower": return `${hypothesis} The result is the opposite.`;
    case "unclear": return `${hypothesis} This result does not support it.`;
    default: return hypothesis;
  }
}

// "Confirmed" needs an interval that leaves out zero on the same side in both years.
function confirmedSentence(symbols) {
  const pairs = symbols.map((symbol) => [find("primary", symbol), find("confirmation", symbol)]).filter(([, second]) => second);
  const confirmed = pairs.filter(([first, second]) =>
    ["higher", "lower"].includes(reading(first.main)) && reading(first.main) === reading(second.main));
  const names = (list) => listWords(list.map(([first]) => coinName(first.symbol)));
  const sentences = [];
  if (confirmed.length) sentences.push(`${names(confirmed)} ${confirmed.length > 1 ? "both meet" : "meets"} the rule set in advance for "confirmed": the interval for the earlier year also excludes zero, on the same side.`);
  const rest = pairs.filter((pair) => !confirmed.includes(pair));
  if (rest.length) sentences.push(`${names(rest)} ${rest.length > 1 ? "do not meet" : "does not meet"} the rule set in advance for "confirmed".`);
  pairs.filter(([, second]) => borderline(second.main)).forEach(([, second]) => sentences.push(
    `${coinName(second.symbol)}'s earlier year is borderline: the interval for the difference only just excludes zero (${interval(second.main.difference, 0)} basis points).`));
  return sentences.join(" ");
}

function drawAnswer() {
  const symbols = [...new Set(samples.map((s) => s.symbol))];
  const s = find("primary", symbols[0]), m = s.main;
  setText("answer", answerSentence(s));
  setText("answer-size", m.weekend.estimate === null ? "" :
    `At matched flow sizes, the average five-minute move in the direction of the flow was ${number(m.weekend.estimate)} basis points on weekends ` +
    `and ${number(m.weekday.estimate)} on weekdays, a difference of ${differenceText(m.difference)}. One basis point is 0.01%.`);
  setText("answer-hypothesis", hypothesisSentence(s));
  const years = ["primary", "confirmation"].filter((id) => find(id, s.symbol));
  show("answer-table", table(["", ...years.map((id) => `${YEAR[id]}, ${period(find(id, s.symbol))}`)],
    symbols.map((symbol) => [coinName(symbol), ...years.map((id) => {
      const result = find(id, symbol).main;
      return [readingText(result), ratioText(result.ratio), differenceText(result.difference)];
    })]), "Headline result: weekend \u00f7 weekday and difference in basis points, with 95% intervals"));
  setText("answer-confirmed", confirmedSentence(symbols));
  drawMatchedSummary(symbols, s);
}


// ---------- Directly below the answer: volatility matched ----------

function matchedTitle(s) {
  const one = check(s.exploratory, "prior_volatility_1h");
  const before = s.main.ratio.estimate, after = one.ratio.estimate;
  if (before === null || after === null) return "Matching on volatility could not be estimated";
  if (!["higher", "lower"].includes(reading(s.main))) return "There was no clear gap for volatility to explain";
  const direction = reading(one);
  if (direction === reading(s.main)) return "The gap is still there when volatility over the prior hour is matched";
  if (direction !== "unclear") return "The gap reverses when volatility over the prior hour is matched";
  // "Mostly" means that more than half of the distance from 1.0 is gone.
  return Math.abs(after - 1) < Math.abs(before - 1) / 2
    ? "The gap mostly disappears when volatility over the prior hour is matched"
    : "The gap is no longer clear when volatility over the prior hour is matched";
}

const hours = (c) => c.lookback_hours === 1 ? "Prior 1 hour" : `Prior ${c.lookback_hours} hours`;

function drawMatchedSummary(symbols, s) {
  const years = ["primary", "confirmation"].map((id) => find(id, s.symbol)).filter(Boolean);
  setText("matched-title", matchedTitle(s));
  const readings = new Set(years.flatMap((y) => y.exploratory.map(reading)));
  setText("matched-agree", readings.size > 1 ? "The look-backs disagree, so all three are shown." : "All three look-backs are shown.");

  const rows = s.exploratory.map((c) => [hours(c), ...years.map((y) => {
    const result = check(y.exploratory, c.id);
    return [readingText(result), ratioText(result.ratio), differenceText(result.difference)];
  })]);
  show("matched-table", table(["Look-back", ...years.map((y) => `${YEAR[y.id]}, ${period(y)}`)], rows,
    `${coinName(s.symbol)}, weekend \u00f7 weekday and difference in basis points, with 95% intervals`));

  setText("matched-eth", symbols.slice(1).map((symbol) => {
    const clear = ["primary", "confirmation"].map((id) => find(id, symbol)).filter(Boolean)
      .flatMap((y) => y.exploratory.filter((c) => reading(c) !== "unclear")
        .map((c) => `${readingText(c).toLowerCase()} for the ${hours(c).toLowerCase()} in the ${YEAR[y.id].toLowerCase()}`));
    return clear.length
      ? `${coinName(symbol)}: ${listWords(clear)}. No clear difference otherwise.`
      : `${coinName(symbol)} shows no clear weekend difference at any look-back, in either year.`;
  }).join(" "));

  const v = s.context.median_daily_volatility_bps;
  const calmer = v.weekend < v.weekday;
  const gone = ["higher", "lower"].includes(reading(s.main)) && reading(check(s.exploratory, "prior_volatility_1h")) === "unclear";
  setText("matched-meaning",
    `${coinName(s.symbol)}'s median daily volatility was ${number(v.weekend, null, 1)} basis points per five-minute bar on weekends and ${number(v.weekday, null, 1)} on weekdays. ` +
    (calmer && gone && s.conclusion === "lower" ? "Calmer markets are a likely explanation for the gap, not a proven one."
      : "This comparison does not settle whether volatility explains the result."));
}


// ---------- Charts ----------

// Draws the 95% intervals behind the markers. A point carries `low` and `high`.
const intervalLines = {
  id: "intervalLines",
  beforeDatasetsDraw(chart) {
    const { ctx, scales: { x, y } } = chart;
    chart.data.datasets.forEach((set) => set.data.forEach((p) => {
      if (p.low === undefined || p.low === null) return;
      const ends = chart.options.vertical
        ? [x.getPixelForValue(p.x), y.getPixelForValue(p.low), x.getPixelForValue(p.x), y.getPixelForValue(p.high)]
        : [x.getPixelForValue(p.low), y.getPixelForValue(p.y), x.getPixelForValue(p.high), y.getPixelForValue(p.y)];
      ctx.save();
      ctx.strokeStyle = set.borderColor;
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(ends[0], ends[1]); ctx.lineTo(ends[2], ends[3]); ctx.stroke();
      ctx.restore();
    }));
  },
};

// The dashed "no difference" line at 1.0.
const lineAtOne = {
  id: "lineAtOne",
  beforeDatasetsDraw(chart) {
    if (!chart.options.lineAtOne) return;
    const { ctx, chartArea: a, scales } = chart;
    const at = chart.options.vertical ? scales.y.getPixelForValue(1) : scales.x.getPixelForValue(1);
    ctx.save();
    ctx.strokeStyle = MUTED; ctx.lineWidth = 1.5; ctx.setLineDash([6, 4]);
    ctx.beginPath();
    if (chart.options.vertical) { ctx.moveTo(a.left, at); ctx.lineTo(a.right, at); }
    else { ctx.moveTo(at, a.top); ctx.lineTo(at, a.bottom); }
    ctx.stroke();
    ctx.restore();
  },
};

// Writes a point's `label` to the right of its interval.
const valueLabels = {
  id: "valueLabels",
  afterDatasetsDraw(chart) {
    const { ctx, scales: { x, y } } = chart;
    ctx.save();
    ctx.fillStyle = INK; ctx.textBaseline = "middle"; ctx.font = `600 14px ${Chart.defaults.font.family}`;
    chart.data.datasets.forEach((set) => set.data.forEach((p) => {
      if (p.label) ctx.fillText(p.label, x.getPixelForValue(p.high ?? p.x) + 8, y.getPixelForValue(p.y));
    }));
    ctx.restore();
  },
};

function draw(canvasId, description, config) {
  const canvas = byId(canvasId);
  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", description);
  if (window.Chart) charts.push(new Chart(canvas, config));
}

const marker = (color, filled, shape = "circle") => ({
  borderColor: color, backgroundColor: filled ? color : PAGE, pointStyle: shape,
  pointRadius: shape === "circle" ? 6 : 7, pointHoverRadius: 8, pointBorderWidth: 2, pointHitRadius: 14,
});

const tooltip = (lines) => ({
  displayColors: false, padding: 10,
  callbacks: { title: () => "", label: (item) => lines(item.raw) },
});

// A horizontal chart of estimates with intervals: one row per label.
function rowChart(canvasId, description, rowLabels, datasets, axis) {
  byId(canvasId).parentNode.style.height = `${rowLabels.length * (axis.rowHeight ?? 58) + 62}px`;
  draw(canvasId, description, {
    type: "scatter",
    data: { datasets },
    plugins: [lineAtOne, intervalLines, valueLabels],
    options: {
      animation: false, maintainAspectRatio: false, lineAtOne: axis.lineAtOne,
      plugins: { legend: { display: false }, tooltip: tooltip((p) => p.tip) },
      scales: {
        x: { min: axis.min, max: axis.max, grid: { color: RULE }, title: { display: true, text: axis.title },
             ticks: { stepSize: axis.step, maxRotation: 0, callback: (v) => number(v, null, axis.digits) } },
        y: { afterFit: (scale) => { scale.width = 106; },   // same width everywhere, so stacked charts line up
             min: -0.5, max: rowLabels.length - 0.5, reverse: true, grid: { display: false },
             afterBuildTicks: (scale) => { scale.ticks = rowLabels.map((_, i) => ({ value: i })); },
             ticks: { autoSkip: false, color: INK, callback: (v) => rowLabels[v] } },
      },
    },
  });
}

// Axis limits for ratio charts: whole steps around all intervals and 1.0.
function ratioLimits(ratios, step = 0.1) {
  const values = ratios.flatMap((r) => [r.ci_low, r.ci_high, r.estimate]).filter((v) => v !== null).concat(1);
  return { min: Math.floor((Math.min(...values) - 0.02) / step) * step, max: Math.ceil((Math.max(...values) + 0.02) / step) * step };
}

const ratioPoint = (ratio, y, title) => ({
  x: ratio.estimate, y, low: ratio.ci_low, high: ratio.ci_high, tip: [title, ratioText(ratio)],
});


// ---------- Legends ----------

function swatch(kind) {
  const shapes = {
    weekday: `<circle cx="12" cy="7" r="5" fill="${WEEKDAY}" stroke="${WEEKDAY}" stroke-width="2"/>`,
    weekend: `<path d="M12 1l6 6-6 6-6-6z" fill="${PAGE}" stroke="${WEEKEND}" stroke-width="2"/>`,
    weekdayLine: `<path d="M0 7h24" stroke="${WEEKDAY}" stroke-width="2"/><circle cx="12" cy="7" r="4" fill="${WEEKDAY}"/>`,
    weekendLine: `<path d="M0 7h24" stroke="${WEEKEND}" stroke-width="2" stroke-dasharray="5 3"/><path d="M12 2l5 5-5 5-5-5z" fill="${PAGE}" stroke="${WEEKEND}" stroke-width="2"/>`,
    primary: `<path d="M0 7h24" stroke="${INK}" stroke-width="2"/><circle cx="12" cy="7" r="5" fill="${INK}"/>`,
    confirmation: `<path d="M0 7h24" stroke="${INK}" stroke-width="2"/><circle cx="12" cy="7" r="5" fill="${PAGE}" stroke="${INK}" stroke-width="2"/>`,
    ongoing: `<path d="M0 7h24" stroke="${INK}" stroke-width="2"/><path d="M12 1l6 11H6z" fill="${INK}"/>`,
    one: `<path d="M0 7h24" stroke="${MUTED}" stroke-width="1.5" stroke-dasharray="6 4"/>`,
  };
  const holder = element("span");
  holder.innerHTML = `<svg width="24" height="14" aria-hidden="true">${shapes[kind]}</svg>`;   // fixed shapes only
  return holder.firstChild;
}

function drawLegends() {
  const year = (id) => find(id, coin) ? [[id, `${YEAR[id]}, ${period(find(id, coin))}`]] : [];
  const one = [["one", "1.0, no difference"]];
  const entries = {
    "days": [["weekday", "Weekday"], ["weekend", "Weekend"]],
    "lines": [["weekdayLine", "Weekday"], ["weekendLine", "Weekend"]],
    "years": [...year("primary"), ...year("confirmation"), ...one],
    "years-new": [...year("primary"), ...year("confirmation"), ...year("ongoing"), ...one],
  };
  document.querySelectorAll("[data-legend]").forEach((node) => node.replaceChildren(
    ...entries[node.dataset.legend].map(([kind, text]) => element("span", {}, swatch(kind), text))));
}


// ---------- 2. Main comparison ----------

function drawMain(years) {
  const name = coinName(coin);
  const points = (group) => years.map((s, i) => {
    const part = s.main[group];
    return { x: part.estimate, y: i + (group === "weekday" ? -0.18 : 0.18), low: part.ci_low, high: part.ci_high,
             label: number(part.estimate), tip: [`${capital(group)}, ${period(s)}`, `${number(part.estimate)} (${interval(part, null)}) basis points`] };
  });
  const highest = Math.max(...years.flatMap((s) => [s.main.weekday.ci_high, s.main.weekend.ci_high, s.main.weekday.estimate]));
  rowChart("main-chart", `${name}: weekday and weekend price moves at matched flow sizes. The same numbers are in the table below.`,
    years.map((s) => [YEAR[s.id], monthName(s.start), `to ${monthName(s.end)}`]),
    [{ ...marker(WEEKDAY, true), data: points("weekday") }, { ...marker(WEEKEND, false, "rectRot"), data: points("weekend") }],
    { min: 0, max: Math.ceil(highest * 1.15), step: 1, digits: 0, rowHeight: 76, title: "Basis points" });

  show("main-table", table(["", ...years.map((s) => period(s))], [
    ["Weekday, bps", ...years.map((s) => `${number(s.main.weekday.estimate)} (${interval(s.main.weekday, null)})`)],
    ["Weekend, bps", ...years.map((s) => `${number(s.main.weekend.estimate)} (${interval(s.main.weekend, null)})`)],
    ["Difference, bps", ...years.map((s) => differenceText(s.main.difference))],
    ["Weekend \u00f7 weekday", ...years.map((s) => ratioText(s.main.ratio))],
  ], `${name}, with 95% intervals`));

  const volume = (v) => v === null ? "n/a" : `$${Math.round(v).toLocaleString("en-US")} million`;
  const contextRows = (title, key, text) => ["weekday", "weekend"].map((group) =>
    [`${title}, ${group}`, ...years.map((s) => text(s.context[key][group]))]);
  show("context-table", table(["Median day", ...years.map((s) => period(s))], [
    ...contextRows("Trading volume", "median_daily_volume_musd", volume),
    ...contextRows("Volatility", "median_daily_volatility_bps", (v) => `${number(v, null, 1)} bps`),
  ], `${name}. Volatility is the standard deviation of five-minute returns within the day. "$" means USDT, treated as approximately one US dollar.`));
}


// ---------- 3. Does it hold up? ----------

// Lists, for both coins, what disagrees with the headline or only just agrees with it.
function weakerPoints() {
  const symbols = [...new Set(samples.map((s) => s.symbol))];
  const all = symbols.flatMap((symbol) => ["primary", "confirmation"].map((id) => find(id, symbol))).filter(Boolean);
  const points = [];

  // Compares one check with the headline of the same coin and year.
  const compare = (title, get, ending = "") => {
    const parts = all.map((s) => ({ s, part: get(s) }));
    if (parts.every((x) => reading(x.part) === reading(x.s.main))) return;   // agrees everywhere
    const ratios = parts.map((x) => x.part.ratio.estimate).filter((v) => v !== null);
    const range = ratios.length ? ` Ratios run from ${number(Math.min(...ratios), 1)} to ${number(Math.max(...ratios), 1)}.` : "";
    const clear = parts.filter((x) => reading(x.part) !== "unclear");
    const sameSide = parts.filter((x) => Math.sign(x.part.difference.estimate) === Math.sign(x.s.main.difference.estimate)).length;
    const zero = clear.length === 0 ? "none is clearly different from zero"
      : `${parts.length - clear.length} of ${parts.length} are not clearly different from zero`;
    // With no clear headline there is no "same way" to compare with.
    const directed = parts.every((x) => ["higher", "lower"].includes(reading(x.s.main)));
    const finding = !directed ? capital(`${zero}.`)
      : sameSide === 0 ? `No result points the same way as the headline, and ${zero}.`
      : sameSide === parts.length ? `All results point the same way as the headline, but ${zero}.`
      : `${sameSide} of ${parts.length} results ${sameSide === 1 ? "points" : "point"} the same way as the headline, and ${zero}.`;
    const exception = clear.length !== 1 ? "" : ` The exception is ${coinName(clear[0].s.symbol)} in the ${YEAR[clear[0].s.id].toLowerCase()}` +
      `${borderline(clear[0].part) ? ", which is itself borderline" : ""}: ${differenceText(clear[0].part.difference)} basis points.`;
    points.push([title, `${finding}${exception}${range}${ending}`]);
  };

  compare("Weekend in New York time.", (s) => check(s.robustness, "weekend_alternate"));
  all.filter((s) => s.id === "confirmation" && borderline(s.main)).forEach((s) => points.push([`${coinName(s.symbol)}'s earlier year.`,
    `The headline comparison is borderline: ${differenceText(s.main.difference)} basis points, a ratio of ${ratioText(s.main.ratio)}.`]));
  compare("The straight-line model.", (s) => s.straight_line, " It is shown further down, with the reason it can mislead.");
  compare("Matching on prior-hour volatility.", (s) => check(s.exploratory, "prior_volatility_1h"), " This is exploratory and has its own section below.");
  return points.length ? points : [["Nothing to report.", "Every check reads the same way as the headline."]];
}

function drawChecks(years) {
  const name = coinName(coin);
  byId("weaker").replaceChildren(...weakerPoints().map(([title, text]) =>
    element("li", {}, element("strong", {}, title), ` ${unbroken(text)}`)));

  const others = years[0].robustness.filter((c) => c.id !== "volatility_volume");
  const rows = [{ id: "main", label: "Headline" }, ...others];
  const result = (s, id) => id === "main" ? s.main : check(s.robustness, id);
  const sets = (ids) => years.map((s, n) => ({
    ...marker(INK, s.id === "primary"),
    data: ids.map((id, i) => ratioPoint(result(s, id).ratio, i + (n ? 0.18 : -0.18), `${YEAR[s.id]}, ${period(s)}`)),
  }));
  const limits = ratioLimits(years.flatMap((s) => [s.main, ...s.robustness].map((c) => c.ratio)));
  const axis = { ...limits, step: 0.1, digits: 1, lineAtOne: true, title: "Weekend \u00f7 weekday" };
  setText("checks-chart-title", `Every check, ${name}`);
  rowChart("checks-chart", `${name}: ratio for the headline and each check. The same numbers are in the table below.`,
    rows.map((c) => shortLabel(c.label)), sets(rows.map((c) => c.id)), axis);
  rowChart("apart-chart", `${name}: ratio after adjusting for daily volatility and volume. The line at 1.0 does not mean equal impact per dollar here.`,
    [shortLabel("Volatility and volume")], sets(["volatility_volume"]), { ...axis, title: "Weekend \u00f7 weekday, adjusted units" });

  const line = (title, get, unit) => [title, ...years.map((s) => {
    const r = get(s);
    return [ratioText(r.ratio), `${differenceText(r.difference)}${unit}`, readingText(r)];
  })];
  show("checks-table", table(["Check", ...years.map((s) => period(s))], [
    ...rows.map((c) => line(c.label, (s) => result(s, c.id), "")),
    line("Adjusted for daily volatility and volume (different question)", (s) => check(s.robustness, "volatility_volume"), " daily standard deviations"),
  ], `${name}: weekend \u00f7 weekday, difference in basis points, and reading, with 95% intervals`));
}

// Splits a label over lines, so that it fits beside a chart on a phone.
function shortLabel(text) {
  const lines = [""];
  text.split(" ").forEach((word) => {
    if (lines.at(-1) && `${lines.at(-1)} ${word}`.length > 13) lines.push(word);
    else lines[lines.length - 1] = `${lines.at(-1)} ${word}`.trim();
  });
  return lines;
}


// ---------- 4. Is it the weekend, or the calm? ----------

function plannedLabel(s) {
  return s.end < PLANNED_TEST_END ? "Planned test, interim"
    : s.end === PLANNED_TEST_END ? "Planned test, final reading" : "Planned test, later update";
}

function drawCalm(years) {
  const name = coinName(coin);
  const shown = [...years, find("ongoing", coin)].filter(Boolean);
  const lookbacks = years[0].exploratory;
  const step = shown.length === 3 ? 0.27 : 0.36;
  const sets = shown.map((s, n) => ({
    ...(s.id === "ongoing" ? marker(INK, true, "triangle") : marker(INK, s.id === "primary")),
    data: lookbacks.map((c, i) => {
      const result = check(s.exploratory, c.id);
      const planned = result.status === "planned_test" ? `, ${plannedLabel(s).toLowerCase()}` : "";
      return ratioPoint(result.ratio, i + (n - (shown.length - 1) / 2) * step, `${YEAR[s.id]}, ${period(s)}${planned}`);
    }),
  }));
  rowChart("calm-chart", `${name}: ratio after also matching on prior volatility, for each look-back. The same numbers are in the table below.`,
    lookbacks.map((c) => shortLabel(hours(c))), sets,
    { ...ratioLimits(shown.flatMap((s) => s.exploratory.map((c) => c.ratio))), step: 0.1, digits: 1, lineAtOne: true, title: "Weekend \u00f7 weekday" });

  show("calm-table", table(["Look-back", ...shown.map((s) => `${YEAR[s.id]}, ${period(s)}`)],
    lookbacks.map((c) => [hours(c), ...shown.map((s) => {
      const r = check(s.exploratory, c.id);
      const planned = r.status === "planned_test" ? [plannedLabel(s)] : [readingText(r)];
      return [...planned, ratioText(r.ratio), differenceText(r.difference),
              `${number(r.weekend_share_matched === null ? null : r.weekend_share_matched * 100, null, 0)}% of weekend bars matched`];
    })]), `${name}: reading, weekend \u00f7 weekday, and difference in basis points, with 95% intervals`));

  const planned = shown.find((s) => s.exploratory.some((c) => c.status === "planned_test"));
  byId("calm-planned").hidden = !planned;
  if (planned) setText("calm-planned", `${plannedLabel(planned)}: the one-hour result for new months (${period(planned)}).`);

  const every = samples.filter((s) => ["primary", "confirmation"].includes(s.id)).flatMap((s) => s.exploratory);
  const clear = every.map(reading).filter((r) => ["higher", "lower"].includes(r));
  const directions = new Set(clear).size > 1 ? ", in opposite directions" : "";
  byId("calm-count").replaceChildren(element("strong", {}, "Several comparisons were made."),
    ` Across both coins and both years there are ${every.length} here, and ${clear.length} show a clear difference${directions}. The intervals are not adjusted for looking this many times.`);
}


// ---------- 5. Same size, different day ----------

function drawSizes(years) {
  const name = coinName(coin);
  const dollars = (v) => v >= 1 ? `$${v.toFixed(2)} million` : `$${Math.round(v * 1000)} thousand`;
  const range = (b) => `${dollars(b.flow_low_musd)} to ${dollars(b.flow_high_musd)}`;
  const all = years.flatMap((s) => s.flow_bins.flatMap((b) => [b.weekday_return_bps, b.weekend_return_bps]));
  const step = Math.max(...all) > 16 ? 5 : 2;
  const top = Math.ceil((Math.max(...all) + 0.5) / step) * step;
  const bottom = Math.min(...all) < -0.5 ? Math.floor(Math.min(...all) / step) * step : 0;
  years.forEach((s) => {
    const where = s.id === "primary" ? "latest" : "earlier";
    const points = (group) => s.flow_bins.map((b) => ({
      x: (b.flow_low_musd + b.flow_high_musd) / 2, y: b[`${group}_return_bps`],
      tip: [`${capital(group)}: ${number(b[`${group}_return_bps`])} basis points`, range(b), `${b[`n_${group}`].toLocaleString("en-US")} bars`],
    }));
    setText(`size-${where}-title`, `${name}, ${period(s)}`);
    draw(`size-${where}`, `${name}, ${period(s)}: average directional return by flow size, weekday and weekend. The numbers are in the table below.`, {
      type: "scatter",
      data: { datasets: [
        { ...marker(WEEKDAY, true), pointRadius: 4, showLine: true, borderWidth: 2, data: points("weekday") },
        { ...marker(WEEKEND, false, "rectRot"), pointRadius: 5, showLine: true, borderWidth: 2, borderDash: [5, 3], data: points("weekend") }] },
      options: {
        animation: false, maintainAspectRatio: false, clip: false,
        plugins: { legend: { display: false }, tooltip: tooltip((p) => p.tip) },
        scales: {
          x: { min: 0, grid: { display: false }, title: { display: true, text: "Net flow, $ millions" } },
          y: { min: bottom, max: top, ticks: { stepSize: step }, grid: { color: RULE }, title: { display: true, text: "Basis points" } },
        },
      },
    });
  });
  const tables = years.map((s) => table(["Net flow", "Weekday, bps", "Weekend, bps", "Bars"],
    s.flow_bins.map((b) => [range(b), number(b.weekday_return_bps), number(b.weekend_return_bps),
      `${b.n_weekday.toLocaleString("en-US")} weekday, ${b.n_weekend.toLocaleString("en-US")} weekend`]), `${name}, ${period(s)}`));
  showFolded("size-table", "Show these numbers", element("div", {}, ...tables));

  const readings = years.map((s) => readingText(s.straight_line).toLowerCase());
  const summary = readings.every((t) => t === readings[0]) ? `${readings[0]} in ${years.length > 1 ? "either year" : "this year"}`
    : listWords(years.map((s, i) => `${readings[i]} in the ${YEAR[s.id].toLowerCase()}`));
  setText("line-text", `A straight line fitted to all ${name} bars shows ${summary}.`);
  show("line-table", table(["", ...years.map((s) => period(s))], [
    ["Weekday", ...years.map((s) => `${number(s.straight_line.weekday.estimate)} (${interval(s.straight_line.weekday, null)})`)],
    ["Weekend", ...years.map((s) => `${number(s.straight_line.weekend.estimate)} (${interval(s.straight_line.weekend, null)})`)],
    ["Difference", ...years.map((s) => differenceText(s.straight_line.difference))],
    ["Weekend \u00f7 weekday", ...years.map((s) => ratioText(s.straight_line.ratio))],
  ], `${name}, straight line, basis points per $1 million, with 95% intervals`));
}


// ---------- 6. Impact by hour ----------

function drawHours(years) {
  const name = coinName(coin);
  const below = (h) => h.ratio.ci_high !== null && h.ratio.ci_high < 1, above = (h) => h.ratio.ci_low !== null && h.ratio.ci_low > 1;
  const counts = years.map((s) => `In the ${YEAR[s.id].toLowerCase()}, the ratio is clearly below 1.0 in ${s.by_hour.filter(below).length} of ${s.by_hour.length} hours and clearly above in ${s.by_hour.filter(above).length}.`);
  setText("hour-text", `${name}'s weekend \u00f7 weekday ratio for each hour of the day. ${counts.join(" ")} ` +
    `With ${years[0].by_hour.length} comparisons in each year, some would stand out by chance alone.`);
  const limits = ratioLimits(years.flatMap((s) => s.by_hour.map((h) => h.ratio)), 0.2);
  years.forEach((s) => {
    const where = s.id === "primary" ? "latest" : "earlier";
    setText(`hour-${where}-title`, `${name}, ${period(s)}`);
    draw(`hour-${where}`, `${name}, ${period(s)}: ratio for each UTC hour. The numbers are in the table below.`, {
      type: "scatter",
      data: { datasets: [{ ...marker(INK, s.id === "primary"), pointRadius: 4, pointHitRadius: 8,
        data: s.by_hour.map((h) => ({ x: h.hour_utc, y: h.ratio.estimate, low: h.ratio.ci_low, high: h.ratio.ci_high,
                                      tip: [`${h.hour_utc}:00 UTC`, ratioText(h.ratio)] })) }] },
      plugins: [lineAtOne, intervalLines],
      options: {
        animation: false, maintainAspectRatio: false, vertical: true, lineAtOne: true,
        plugins: { legend: { display: false }, tooltip: tooltip((p) => p.tip) },
        scales: {
          x: { min: -0.7, max: 23.7, grid: { display: false }, title: { display: true, text: "Hour, UTC" },
               afterBuildTicks: (scale) => { scale.ticks = [0, 4, 8, 12, 16, 20, 23].map((value) => ({ value })); } },
          y: { ...limits, grid: { color: RULE }, title: { display: true, text: "Weekend \u00f7 weekday" }, ticks: { stepSize: 0.2, callback: (v) => number(v, null, 1) } },
        },
      },
    });
  });
  showFolded("hour-table", "Show these numbers", table(["Hour", ...years.map((s) => period(s))],
    years[0].by_hour.map((h, i) => [`${h.hour_utc}:00`, ...years.map((s) => ratioText(s.by_hour[i].ratio))]),
    `${name}, weekend \u00f7 weekday by UTC hour, with 95% intervals`));
}


// ---------- 7. New months ----------

// The three sentences fixed in spec/METHODS.md for the planned test.
function plannedSentence(c) {
  const sentence = { lower: "Lower weekend impact remains after matching on prior-hour volatility.",
                     higher: "Weekend impact is higher after matching on prior-hour volatility.",
                     unclear: "No clear difference after matching on prior-hour volatility. This does not show that the two are equal.",
                     none: "The planned test could not be estimated." }[reading(c)];
  const limit = reading(c) === "lower" && c.ratio.estimate >= 0.94
    ? " Matching is incomplete, so calmer weekends alone could produce a ratio this close to 1.0." : "";
  return `${sentence}${limit}`;
}

function drawNewMonths() {
  const ongoing = samples.filter((s) => s.id === "ongoing");
  byId("new-months").hidden = ongoing.length === 0;
  if (!ongoing.length) return;
  const rows = [...ongoing, ...samples.filter((s) => s.id.startsWith("month-"))].map((s) => [
    [`${coinName(s.symbol)}${s.id === "ongoing" ? ", all new months" : ""}`, period(s)],
    ratioText(s.main.ratio), differenceText(s.main.difference), String(s.n_weekend_days)]);
  show("new-table", table(["Coin and period", "Weekend \u00f7 weekday", "Difference, bps", "Weekend days"], rows,
    "Headline comparison on new data, with 95% intervals"));

  const s = ongoing[0], tests = ongoing.map((o) => [o, o.exploratory.find((c) => c.status === "planned_test")]).filter(([, c]) => c);
  setText("planned-title", plannedLabel(s));
  if (!tests.length) return;
  setText("planned-text", s.end < PLANNED_TEST_END
    ? `In new data, is there still a weekend difference after matching on flow size and prior-hour volatility? This will be read once, when data through ${monthName(PLANNED_TEST_END)} is in. Until then no conclusion is drawn from it.`
    : s.end === PLANNED_TEST_END ? `${coinName(s.symbol)}: ${plannedSentence(tests[0][1])} Read this next to the headline for the same months, above.`
    : `The planned test was read at ${monthName(PLANNED_TEST_END)}. These later numbers are updates and do not replace that reading.`);
  show("planned-table", table(["Coin", "Weekend \u00f7 weekday", "Difference, bps"],
    tests.map(([o, c]) => [coinName(o.symbol), ratioText(c.ratio), differenceText(c.difference)]),
    `${plannedLabel(s)}, ${period(s)}, with 95% intervals`));
}


// ---------- 8. Method and limits ----------

// The share of bars outside the flow groups, as a range over both coins and both years.
function leftOutSentence() {
  const shares = (group) => samples.filter((s) => ["primary", "confirmation"].includes(s.id)).map((s) => {
    const weekendBars = s.n_bars * s.n_weekend_days / s.n_days;
    const bars = group === "weekend" ? weekendBars : s.n_bars - weekendBars;
    return Math.round(100 * (1 - s.flow_bins.reduce((sum, b) => sum + b[`n_${group}`], 0) / bars));
  });
  const range = (values) => {
    const low = Math.min(...values), high = Math.max(...values);
    return low === high ? `${low}%` : `${low} to ${high}%`;
  };
  return "Bars with net flow above the 95th percentile of weekend flow are left out. " +
    `That is about ${range(shares("weekday"))} of weekday bars and ${range(shares("weekend"))} of weekend bars, so the result does not cover the largest flows.`;
}

function drawProvenance(results) {
  setText("left-out", leftOutSentence());
  const rows = samples.map((s) => [`${coinName(s.symbol)}, ${period(s)}`, s.n_bars.toLocaleString("en-US"),
    s.n_bars_dropped.toLocaleString("en-US"), String(s.n_days), String(s.n_weekend_days)]);
  show("sample-table", table(["Sample", "Bars", "Dropped", "Days", "Weekend days"], rows, "Data used"));
  const commit = results.code_commit;
  byId("provenance").replaceChildren(`Results generated ${results.generated_at.slice(0, 10)} (UTC), `,
    commit ? element("a", { href: `${REPOSITORY}/tree/${commit}` }, `from code version ${commit.slice(0, 7)}`) : "from code that was not committed",
    ".");
}


// ---------- Start ----------

function drawCoin() {
  charts.forEach((c) => c.destroy());
  charts = [];
  byId("coin-buttons").querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b.value === coin)));
  const years = ["primary", "confirmation"].map((id) => find(id, coin)).filter(Boolean);
  drawLegends();
  drawMain(years);
  drawChecks(years);
  drawCalm(years);
  drawSizes(years);
  drawHours(years);
}

function showError(detail) {
  byId("content").hidden = true;
  byId("error").hidden = false;
  setText("error-detail", detail);
}

async function start() {
  let results;
  try {
    const response = await fetch(RESULTS, { cache: "no-cache" });
    if (!response.ok) throw new Error(`the server answered ${response.status} for ${RESULTS}`);
    results = await response.json();
  } catch (error) {
    showError(`The file ${RESULTS} is missing or damaged (${error.message}).`);
    return;
  }
  if (results.is_synthetic !== false) {   // anything but a clear "false" gets the banner
    byId("synthetic-banner").hidden = false;
    document.body.classList.add("is-synthetic");
  }
  try {
    samples = results.samples;
    coin = samples[0].symbol;
    byId("content").hidden = false;   // charts need a visible page to measure their size
    if (window.Chart) {
      Chart.defaults.font.family = getComputedStyle(document.body).fontFamily;
      Chart.defaults.font.size = 13;
      Chart.defaults.color = MUTED;
    }
    byId("coin-buttons").replaceChildren(...[...new Set(samples.map((s) => s.symbol))].map((symbol) => {
      const button = element("button", { type: "button", value: symbol }, coinName(symbol));
      button.addEventListener("click", () => { coin = symbol; drawCoin(); });
      return button;
    }));
    drawAnswer();
    drawCoin();
    drawNewMonths();
    drawProvenance(results);
  } catch (error) {
    console.error(error);
    showError(`The file ${RESULTS} was loaded, but its contents are not in the expected format (${error.message}).`);
  }
}

start();
