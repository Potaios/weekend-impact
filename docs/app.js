"use strict";

// Fills the page from data/results.json. No result is typed in this file or in index.html.
// Drawing is in charts.js. Layout and rules: spec/ARCHITECTURE.md. Wording of the conclusion: spec/METHODS.md.

const RESULTS = "data/results.json";
const REPOSITORY = "https://github.com/Potaios/weekend-impact";
const PLANNED_TEST_END = "2027-11";   // the planned test is read once, at this month (spec/METHODS.md)

let samples = [];
let coin = null;         // the symbol shown in the detailed charts
let sizeGroup = null;    // the size group picked with the slider


// ---------- Small helpers ----------

const byId = (id) => document.getElementById(id);
const setText = (id, text) => { byId(id).textContent = unbroken(text); };
const setAll = (selector, text) => document.querySelectorAll(selector).forEach((node) => { node.textContent = unbroken(text); });
const coinName = (symbol) => ({ BTCUSDT: "Bitcoin", ETHUSDT: "Ether" }[symbol] ?? symbol.replace(/USDT$/, ""));
const find = (id, symbol) => samples.find((s) => s.id === id && s.symbol === symbol);
const symbols = () => [...new Set(samples.map((s) => s.symbol))];
const yearsOf = (symbol) => ["primary", "confirmation"].map((id) => find(id, symbol)).filter(Boolean);
const check = (list, id) => list.find((c) => c.id === id);
const capital = (text) => text.charAt(0).toUpperCase() + text.slice(1);

function element(tag, attributes = {}, ...children) {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
  node.append(...children.filter((c) => c !== null && c !== undefined));
  return node;
}

// Keeps an interval such as "(0.78 to 0.93)", and what is on each side of a \u00f7, on one line.
function unbroken(text) {
  return text.replace(/[\d.\u2212]+ to [\d.\u2212]+\)| \u00f7 /g, (part) => part.replace(/ /g, "\u00a0"));
}

function listWords(words) {
  return words.length < 2 ? words.join("") : `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`;
}

// A paragraph or list item that starts with a strong phrase.
const pointed = (tag, [title, text]) => element(tag, {}, element("strong", {}, title), ` ${unbroken(text)}`);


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
const plainText = (part) => `${number(part.estimate)} (${interval(part, null)})`;
const ratioText = (part) => `${number(part.estimate, 1)} (${interval(part, 1)})`;
const differenceText = (part) => `${number(part.estimate, 0)} (${interval(part, 0)})`;
const count = (value) => value.toLocaleString("en-US");

function monthName(month) {
  const [year, number] = month.split("-").map(Number);
  return new Date(Date.UTC(year, number - 1, 1))
    .toLocaleDateString("en-US", { month: "short", year: "numeric", timeZone: "UTC" });
}

const period = (s) => s.start === s.end ? monthName(s.start) : `${monthName(s.start)} to ${monthName(s.end)}`;
const YEAR = { primary: "latest year", confirmation: "earlier year", ongoing: "new months" };
const DOT = { primary: "filled", confirmation: "open", ongoing: "triangle" };


// ---------- Reading a comparison ----------

// Same rule as the headline: does the 95% interval for the difference leave out zero?
function reading(result) {
  const { ci_low: low, ci_high: high } = result.difference;
  if (low === null || high === null) return "none";
  return low > 0 ? "higher" : high < 0 ? "lower" : "unclear";
}

const isClear = (result) => ["higher", "lower"].includes(reading(result));

// Only a choice of words: the interval leaves out zero by less than a twentieth of its width.
function borderline(result) {
  const { ci_low: low, ci_high: high } = result.difference;
  return isClear(result) && Math.min(Math.abs(low), Math.abs(high)) < (high - low) / 20;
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
  return element(tag, { class: "lines" }, element("strong", {}, unbroken(content[0])), ...content.slice(1).map((t) => element("span", {}, unbroken(t))));
}

function table(headers, rows, caption) {
  const head = element("tr", {}, ...headers.map((h) => h ? element("th", { scope: "col" }, h) : element("td")));
  const body = rows.map((row) => {
    const first = cell(row[0], "th");
    first.setAttribute("scope", "row");
    return element("tr", {}, first, ...row.slice(1).map((c) => cell(c)));
  });
  return element("div", { class: "table-wrap", tabindex: "0", role: "region", "aria-label": caption },
    element("table", {}, element("caption", {}, caption), element("thead", {}, head), element("tbody", {}, ...body)));
}

const show = (id, ...nodes) => byId(id).replaceChildren(...nodes);

function showFolded(id, ...nodes) {
  const open = byId(id).querySelector("details")?.open;   // stays open when the coin changes
  const details = element("details", { class: "numbers" }, element("summary", {}, "Show these numbers"), ...nodes);
  if (open) details.open = true;
  show(id, details);
}


// ---------- 1. The finding ----------

function answerSentence(s) {
  const name = coinName(s.symbol), start = "For the same net buying or selling, ";
  switch (s.conclusion) {
    case "higher": return `${start}${name} moved more on weekends.`;
    case "higher_small": return `${start}${name} moved slightly more on weekends.`;
    case "lower": return `${start}${name} moved less on weekends.`;
    case "unclear": return `${start}${name} showed no clear weekend difference.`;
    default: return `${name}'s weekend difference could not be estimated.`;
  }
}

// Sits directly below the headline, with the ratio, its interval and the original hypothesis.
function ratioSentence(s) {
  const ratio = s.main.ratio, name = coinName(s.symbol);
  if (ratio.estimate === null) return "There is not enough data for a ratio. I expected larger moves on weekends.";
  const start = `On weekends, ${name} moved ${number(ratio.estimate, 1)} times as much as on weekdays (95% interval ${interval(ratio, 1)}).`;
  const expected = {
    higher: "That is what I expected.",
    higher_small: "I expected more, and this difference is detectable but small.",
    lower: "I expected the opposite.",
    unclear: "The interval includes 1.0, which means no difference. I expected larger moves on weekends.",
  }[s.conclusion] ?? "I expected larger moves on weekends.";
  return `${start} ${expected}`;
}

function drawHero(s) {
  const { weekday, weekend, difference } = s.main;
  if (weekday.estimate === null || weekend.estimate === null) { show("hero-chart"); return; }
  const bar = (kind, part) => ({ kind, name: capital(kind), estimate: part.estimate, low: part.ci_low, high: part.ci_high, text: number(part.estimate) });
  const gap = isClear(s.main) ? `${number(Math.abs(difference.estimate), 0)} less` : "";
  barChart("hero-chart", [bar("weekday", weekday), bar("weekend", weekend)], gap,
    `${coinName(s.symbol)}'s average move at matched flow sizes, in basis points: ${plainText(weekday)} on weekdays and ${plainText(weekend)} on weekends, with 95% intervals.`);
}

function drawFinding(s) {
  const m = s.main;
  setText("answer", answerSentence(s));
  setText("answer-ratio", ratioSentence(s));
  const all = samples.filter((x) => ["primary", "confirmation"].includes(x.id));
  setText("byline-data", `Binance spot data for ${listWords(symbols().map(coinName))}, ${monthName(all.map((x) => x.start).sort()[0])} to ${monthName(all.map((x) => x.end).sort().at(-1))}`);
  byId("hero-caption").replaceChildren(element("strong", {}, "Basis points."), unbroken(` ${coinName(s.symbol)}'s average five-minute price move in the direction of the flow, at matched flow sizes, ${period(s)}. ` +
    `One basis point is 0.01%. Both bars start at zero. The difference is ${differenceText(m.difference)}.`));
  setText("twist-short", matchedTitle(s));
  setText("twist-agree", lookbacksAgree(s));
}


// ---------- 2. The question ----------

function drawQuestion(s) {
  setText("versus-found", {
    higher: "That is what the data showed.",
    higher_small: "The data pointed that way, but the difference was small.",
    lower: "The data showed the opposite.",
    unclear: "The data did not support it.",
  }[s.conclusion] ?? "The data could not settle it.");
}


// ---------- 4. Approach ----------

function drawApproach(s) {
  const volume = s.context.median_daily_volume_musd;
  const money = (v) => v === null ? "n/a" : `$${count(Math.round(v))} million`;
  setText("quiet", `${coinName(s.symbol)}'s median trading volume was ${money(volume.weekend)} on weekend days and ${money(volume.weekday)} on weekdays (${period(s)}).`);
  setAll("[data-groups]", String(s.flow_bins.length));
}


// ---------- 5. What I found ----------

const dollars = (v) => v >= 1 ? `$${v.toFixed(2)} million` : `$${Math.round(v * 1000)} thousand`;
const flowRange = (b) => `${dollars(b.flow_low_musd)} to ${dollars(b.flow_high_musd)}`;

// Describes the chart, for the heading only. "Nearly overlap": the average gap in the lower half of the
// size groups is under a quarter of the gap in the upper half. It is not a test and never changes the conclusion.
function sizePattern(s) {
  const mean = (list) => list.reduce((a, b) => a + b, 0) / list.length;
  const bins = s.flow_bins.filter((b) => b.weekday_return_bps !== null && b.weekend_return_bps !== null);
  const half = Math.floor(bins.length / 2);
  if (half < 2) return false;
  const gap = (list) => Math.abs(mean(list.map((b) => b.weekend_return_bps - b.weekday_return_bps)));
  const upper = bins.slice(half);
  return gap(bins.slice(0, half)) < gap(upper) / 4 && gap(upper) > Math.abs(mean(upper.map((b) => b.weekday_return_bps))) / 20;
}

function curve(id, s, onPick = null) {
  const points = s.flow_bins.map((b) => ({ x: (b.flow_low_musd + b.flow_high_musd) / 2, weekday: b.weekday_return_bps, weekend: b.weekend_return_bps }));
  return curveChart(id, points, {
    x: "Net flow in five minutes", y: "Basis points, in the direction of the flow",
    description: `${coinName(s.symbol)}, ${period(s)}: average price move by size of net flow, weekday and weekend. The same numbers are in a table on this page.`,
  }, onPick);
}

const sizeTable = (s) => table(["Net flow", "Weekday, bps", "Weekend, bps", "Bars"],
  s.flow_bins.map((b) => [flowRange(b), number(b.weekday_return_bps), number(b.weekend_return_bps),
    `${count(b.n_weekday)} weekday, ${count(b.n_weekend)} weekend`]), `${coinName(s.symbol)}, ${period(s)}`);

function drawSizes(years) {
  const s = years[0], name = coinName(s.symbol), m = s.main, bins = s.flow_bins;
  setText("results-title", sizePattern(s) ? "The two lines nearly overlap for small flows and separate for larger ones"
    : "How far the price moved at each size of flow");
  setText("results-lead", `Each pair of points compares flows of the same size. Averaged over all ${bins.length} size groups with equal weight, ${name} moved ` +
    `${number(m.weekend.estimate)} basis points on weekends and ${number(m.weekday.estimate)} on weekdays.`);
  setText("curve-title", period(s));

  const slider = byId("size-slider");
  slider.max = bins.length - 1;
  sizeGroup = Math.min(sizeGroup ?? Math.floor(bins.length * 0.85), bins.length - 1);
  const pick = (i) => {
    const b = bins[i];
    sizeGroup = i;
    slider.value = i;
    slider.setAttribute("aria-valuetext", `Group ${i + 1} of ${bins.length}, ${flowRange(b)}`);
    mark(i);
    byId("size-output").replaceChildren(element("strong", {}, `${flowRange(b)}: `),
      `${number(b.weekday_return_bps)} basis points on weekdays and ${number(b.weekend_return_bps)} on weekends.`);
  };
  const mark = curve("curve-chart", s, pick);
  slider.oninput = () => pick(Number(slider.value));
  pick(sizeGroup);
  showFolded("curve-table", sizeTable(s));
}

// The headline ratio for each coin and year. It does not change with the coin switch.
function drawFour() {
  const all = symbols().flatMap(yearsOf), readings = new Set(all.map((s) => reading(s.main)));
  const full = symbols().length === 2 && all.length === 4;
  setText("four-title", readings.size > 1 ? "The coins and years do not all agree"
    : reading(all[0].main) === "none" ? "The gap could not be estimated"
    : isClear(all[0].main) ? `The gap points the same way ${full ? "for both coins, in both years" : "in every comparison"}`
    : `There is no clear gap ${full ? "for either coin, in either year" : "in any comparison"}`);
  intervalChart("four-chart", symbols().map((symbol) => ({ title: coinName(symbol), rows: yearsOf(symbol).map((s) => ratioRow(s, s.main)) })),
    ratioRange(all.map((s) => s.main.ratio)), "No difference",
    "Weekend move divided by weekday move, for each coin and year, with 95% intervals. The same numbers are in the table below.");
  showFolded("four-table", headlineTable(all));
  const notes = [["How to read it.", "Each dot is an estimate and the line is its 95% interval. Filled dots are the latest year."]];
  all.filter((s) => borderline(s.main)).forEach((s) => notes.push(["The closest call.",
    `${coinName(s.symbol)}, ${period(s)}, is borderline. The interval for the difference only just excludes zero: ${interval(s.main.difference, 0)} basis points.`]));
  show("four-notes", ...notes.map((n) => pointed("p", n)));
}

const ratioRow = (s, result, name = period(s)) => ({
  name, ratio: result.ratio, kind: DOT[s.id], text: result.ratio.estimate === null ? "not estimated" : ratioText(result.ratio),
});

const headlineTable = (list) => table(["", "Weekday, bps", "Weekend, bps", "Difference, bps", "Weekend \u00f7 weekday"],
  list.map((s) => [[coinName(s.symbol), period(s)], plainText(s.main.weekday), plainText(s.main.weekend), differenceText(s.main.difference),
    [ratioText(s.main.ratio), readingText(s.main)]]), "Average move at matched flow sizes, with 95% intervals");

// "Confirmed" needs an interval that leaves out zero on the same side in both years.
function confirmedSentence() {
  const pairs = symbols().map(yearsOf).filter((years) => years.length === 2);
  const meets = ([first, second]) => isClear(first.main) && reading(first.main) === reading(second.main);
  const names = (list) => listWords(list.map(([first]) => coinName(first.symbol)));
  const yes = pairs.filter(meets), no = pairs.filter((pair) => !meets(pair));
  return [
    yes.length ? `${names(yes)} ${yes.length > 1 ? "both meet" : "meets"} the rule I set in advance for "confirmed": the earlier year also excludes zero, on the same side.` : "",
    no.length ? `${names(no)} ${no.length > 1 ? "do not meet" : "does not meet"} the rule I set in advance for "confirmed".` : "",
  ].filter(Boolean).join(" ");
}

function drawStraightLine(years) {
  const name = coinName(coin), texts = years.map((s) => readingText(s.straight_line).toLowerCase());
  const summary = texts.every((t) => t === texts[0]) ? `${texts[0]} in ${years.length > 1 ? "either year" : "this year"}`
    : listWords(years.map((s, i) => `${texts[i]} in the ${YEAR[s.id]}`));
  setText("line-text", `A straight line fitted to all ${name} bars shows ${summary}. Weekend \u00f7 weekday is ` +
    `${listWords(years.map((s) => `${ratioText(s.straight_line.ratio)} in the ${YEAR[s.id]}`))}. ` +
    "This can mislead: each extra dollar usually moves the price less, and weekend flows are usually smaller, so the line can look steeper on weekends even when nothing else differs.");
  const row = (title, text) => [title, ...years.map((s) => text(s.straight_line))];
  showFolded("line-table", table(["", ...years.map(period)], [
    row("Weekday", (r) => plainText(r.weekday)), row("Weekend", (r) => plainText(r.weekend)),
    row("Difference", (r) => differenceText(r.difference)), row("Weekend \u00f7 weekday", (r) => ratioText(r.ratio)),
  ], `${name}, straight line, basis points per $1 million, with 95% intervals`));
}


// ---------- 6. The twist ----------

function matchedTitle(s) {
  const one = check(s.exploratory, "prior_volatility_1h");
  const before = s.main.ratio.estimate, after = one.ratio.estimate;
  if (before === null || after === null) return "Matching on volatility could not be estimated";
  if (!isClear(s.main)) return "There was no clear gap for volatility to explain";
  const direction = reading(one);
  if (direction === reading(s.main)) return "The gap is still there when volatility over the prior hour is matched";
  if (direction !== "unclear") return "The gap reverses when volatility over the prior hour is matched";
  // "Mostly" means that more than half of the distance from 1.0 is gone.
  return Math.abs(after - 1) < Math.abs(before - 1) / 2
    ? "The gap mostly disappears when volatility over the prior hour is matched"
    : "The gap is no longer clear when volatility over the prior hour is matched";
}

function lookbacksAgree(s) {
  const readings = new Set(yearsOf(s.symbol).flatMap((y) => y.exploratory.map(reading)));
  return readings.size > 1 ? "But the three look-backs disagree." : "I tried three look-backs.";
}

const hours = (c) => c.lookback_hours === 1 ? "Prior 1 hour" : `Prior ${c.lookback_hours} hours`;

function plannedLabel(s) {
  return s.end < PLANNED_TEST_END ? "Planned test, interim"
    : s.end === PLANNED_TEST_END ? "Planned test, final reading" : "Planned test, later update";
}

// The parts of the section that always describe the headline coin.
function drawTwistStory(s) {
  const name = coinName(s.symbol), v = s.context.median_daily_volatility_bps, one = check(s.exploratory, "prior_volatility_1h");
  const calmer = v.weekend !== null && v.weekend < v.weekday;
  setText("twist-title", matchedTitle(s));
  const known = s.main.ratio.estimate !== null && one.ratio.estimate !== null;
  setText("twist-lead", !known ? "There is not enough data to compare the ratio before and after matching volatility." : `${calmer ? "Weekends were also calmer. " : ""}With flow size matched, ${name}'s ratio was ${number(s.main.ratio.estimate, 1)}. ` +
    `With the prior hour's volatility matched too, it is ${ratioText(one.ratio)}.`);
  setText("calm-title", `${name}'s median daily volatility, in basis points per five-minute bar, ${period(s)}`);
  const widest = Math.max(v.weekday, v.weekend) || 1;
  show("calm-bars", ...["weekday", "weekend"].flatMap((kind) => [element("span", {}, capital(kind)),
    element("span", { class: "track" }, element("i", { class: kind === "weekend" ? "end" : "", style: `width: ${80 * v[kind] / widest}%` }), element("b", {}, number(v[kind], null, 1)))]));

  setText("twist-agree-long", symbols().map((symbol) => {
    const clear = yearsOf(symbol).flatMap((y) => y.exploratory.filter(isClear)
      .map((c) => `the ${c.lookback_hours}-hour version is clearly ${reading(c)} on weekends in the ${YEAR[y.id]}`));
    return clear.length ? `For ${coinName(symbol)}, ${listWords(clear)}. The rest show no clear difference.`
      : `${coinName(symbol)} shows no clear weekend difference at any look-back.`;
  }).join(" "));
  const gone = isClear(s.main) && reading(one) === "unclear";
  setText("twist-meaning", calmer && gone && s.conclusion === "lower" ? "Calmer markets are a likely explanation for the gap, not a proven one. The same data suggested the idea, so it cannot also test it."
    : "This comparison does not settle whether volatility explains the result.");

  const every = symbols().flatMap(yearsOf).flatMap((y) => y.exploratory), clear = every.filter(isClear);
  const opposite = new Set(clear.map(reading)).size > 1 ? ", in opposite directions" : "";
  byId("twist-count").replaceChildren(element("strong", {}, "I made several comparisons."),
    ` There are ${every.length} across both coins and years, and ${clear.length} show a clear difference${opposite}. The intervals are not adjusted for looking this many times.`);
}

function drawTwistChart(years) {
  const name = coinName(coin), shown = [...years, find("ongoing", coin)].filter(Boolean), lookbacks = years[0].exploratory;
  const planned = (s, c) => c.status === "planned_test" ? plannedLabel(s) : null;
  intervalChart("twist-chart", [
    { title: "Flow size only (the headline)", rows: shown.map((s) => ratioRow(s, s.main)) },
    ...lookbacks.map((c) => ({ title: `Flow size and volatility, ${hours(c).toLowerCase()}`, rows: shown.map((s) => ratioRow(s, check(s.exploratory, c.id))) })),
  ], ratioRange(shown.flatMap((s) => [s.main, ...s.exploratory].map((c) => c.ratio))), "No difference",
  `${name}: weekend move divided by weekday move, for the headline and after also matching on prior volatility over each look-back. The same numbers are in the table below.`);
  showFolded("twist-table", table(["Look-back", ...shown.map(period)], lookbacks.map((c) => [hours(c), ...shown.map((s) => {
    const r = check(s.exploratory, c.id), share = r.weekend_share_matched;
    return [planned(s, r) ?? readingText(r), ratioText(r.ratio), `${differenceText(r.difference)} bps`,
            `${number(share === null ? null : share * 100, null, 0)}% of weekend bars matched`];
  })]), `${name}: reading, weekend \u00f7 weekday, and difference, with 95% intervals`));

  const test = shown.find((s) => s.exploratory.some((c) => c.status === "planned_test"));
  byId("twist-planned").hidden = !test;
  if (test) setText("twist-planned", `${plannedLabel(test)}: the one-hour result for new months (${period(test)}), shown as a triangle.`);
}


// ---------- 7. How sure am I? ----------

function checkTitle(c) {
  const groups = samples[0].flow_bins.length;
  return { weekend_alternate: "Weekend in New York time", bins_10: `10 size groups instead of ${groups}`, bins_40: `40 size groups instead of ${groups}`,
           weekly_bootstrap: "Resampling whole weeks" }[c.id] ?? c.label;
}

const HOURS_BELOW = (h) => h.ratio.ci_high !== null && h.ratio.ci_high < 1;
const HOURS_ABOVE = (h) => h.ratio.ci_low !== null && h.ratio.ci_low > 1;

// Sorts every check, for both coins and years, into what supports the headline and what weakens it.
function evidence() {
  const all = symbols().flatMap(yearsOf), supports = [], weakens = [], first = all[0];

  // Compares one check with the headline of the same coin and year.
  const compare = (title, get, ending = "", showRange = false) => {
    const parts = all.map((s) => ({ s, part: get(s) }));
    if (parts.every((x) => reading(x.part) === reading(x.s.main))) {
      const close = parts.filter((x) => borderline(x.part)).map((x) => `${coinName(x.s.symbol)}'s ${YEAR[x.s.id]}`);
      supports.push([title, `All ${parts.length} results read the same way as the headline${close.length ? `, although ${listWords(close)} is borderline` : ""}.`]);
      return;
    }
    const ratios = parts.map((x) => x.part.ratio.estimate).filter((v) => v !== null);
    const range = showRange && ratios.length ? ` Ratios run from ${number(Math.min(...ratios), 1)} to ${number(Math.max(...ratios), 1)}.` : "";
    const clear = parts.filter((x) => isClear(x.part));
    const sameSide = parts.filter((x) => Math.sign(x.part.difference.estimate) === Math.sign(x.s.main.difference.estimate)).length;
    const zero = clear.length === 0 ? "none is clearly different from zero"
      : `${parts.length - clear.length} of ${parts.length} are not clearly different from zero`;
    // With no clear headline there is no "same way" to compare with.
    const finding = !parts.every((x) => isClear(x.s.main)) ? capital(`${zero}.`)
      : sameSide === 0 ? `No result points the same way as the headline, and ${zero}.`
      : sameSide === parts.length ? `All results point the same way as the headline, but ${zero}.`
      : `${sameSide} of ${parts.length} results ${sameSide === 1 ? "points" : "point"} the same way as the headline, and ${zero}.`;
    const exception = clear.length !== 1 ? "" : ` The exception is ${coinName(clear[0].s.symbol)} in the ${YEAR[clear[0].s.id]}` +
      `${borderline(clear[0].part) ? ", which is itself borderline" : ""}: ${differenceText(clear[0].part.difference)} basis points.`;
    weakens.push([title, `${finding}${exception}${range}${ending}`]);
  };

  const confirmed = confirmedSentence();
  if (confirmed) (confirmed.includes("not meet") ? weakens : supports).push(["The earlier year.", confirmed]);
  // The two checks on the number of groups are one line when both agree with the headline everywhere.
  const groups = ["bins_10", "bins_40"], agrees = (id) => all.every((s) => reading(check(s.robustness, id)) === reading(s.main));
  const together = groups.every(agrees);
  if (together) supports.push([`10 or 40 size groups instead of ${first.flow_bins.length}.`, `All ${all.length * 2} results read the same way as the headline${all.some((s) => groups.some((id) => borderline(check(s.robustness, id)))) ? ", some only just" : ""}.`]);
  first.robustness.filter((c) => c.id !== "volatility_volume" && !(together && groups.includes(c.id)))
    .forEach((c) => compare(`${checkTitle(c)}.`, (s) => check(s.robustness, c.id)));
  all.filter((s) => s.id === "confirmation" && borderline(s.main)).forEach((s) => weakens.push([`${coinName(s.symbol)}'s earlier year.`,
    `It only just excludes zero, with a ratio of ${ratioText(s.main.ratio)}.`]));
  compare("The straight-line model.", (s) => s.straight_line, " It can mislead, for the reason given earlier.", true);
  compare("Matching volatility over the prior hour.", (s) => check(s.exploratory, "prior_volatility_1h"), " Exploratory, with its own section above.");
  const against = { lower: HOURS_ABOVE, higher: HOURS_BELOW }[reading(first.main)];
  const odd = against ? first.by_hour.filter(against) : [];
  if (odd.length) weakens.push(["Hour of day (exploratory).", `In the ${YEAR[first.id]}, ${coinName(first.symbol)} clearly goes the other way at ${listWords(odd.map((h) => `${h.hour_utc}:00 UTC`))}. ` +
    `With ${first.by_hour.length} comparisons, some will stand out by chance.`]);
  return { supports, weakens };
}

function drawEvidence() {
  const { supports, weakens } = evidence();
  setText("confidence-title", supports.length && weakens.length ? "Some checks support the finding and some weaken it"
    : supports.length ? "Every check reads the same way as the headline" : "The checks do not support the headline");
  show("supports", ...(supports.length ? supports : [["Nothing to report.", "No check reads the same way as the headline in every case."]]).map((p) => pointed("li", p)));
  show("weakens", ...(weakens.length ? weakens : [["Nothing to report.", "Every check reads the same way as the headline."]]).map((p) => pointed("li", p)));
}

function drawChecks(years) {
  const name = coinName(coin), others = years[0].robustness.filter((c) => c.id !== "volatility_volume");
  const rows = [["Headline", (s) => s.main], ...others.map((c) => [checkTitle(c), (s) => check(s.robustness, c.id)])];
  const apart = (s) => check(s.robustness, "volatility_volume");
  const range = ratioRange(years.flatMap((s) => [s.main, ...s.robustness].map((c) => c.ratio)));   // one scale for both charts
  intervalChart("checks-chart", rows.map(([title, get]) => ({ title, rows: years.map((s) => ratioRow(s, get(s))) })), range, "No difference",
    `${name}: weekend move divided by weekday move, for the headline and each check. The same numbers are in the table below.`);
  intervalChart("apart-chart", [{ title: "Weekend \u00f7 weekday, adjusted units", rows: years.map((s) => ratioRow(s, apart(s))) }], range, "1.0",
    `${name}: ratio after adjusting for daily volatility and volume. The line at 1.0 does not mean equal impact per dollar here.`);
  const row = (title, get, unit) => [title, ...years.map((s) => [readingText(get(s)), ratioText(get(s).ratio), `${differenceText(get(s).difference)} ${unit}`])];
  showFolded("checks-table", table(["Check", ...years.map(period)], [...rows.map(([title, get]) => row(title, get, "bps")),
    row("Adjusted for daily volatility and volume (a different question)", apart, "daily standard deviations")],
  `${name}: reading, weekend \u00f7 weekday, and difference, with 95% intervals`));
}


// ---------- New months ----------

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
  byId("new-months").hidden = byId("nav-new").hidden = ongoing.length === 0;
  if (!ongoing.length) { setText("next-status", "No new months are in yet. They will appear here in their own section."); return; }
  const s = ongoing[0];
  setText("next-status", `New data so far: ${period(s)}. See the next section.`);
  const rows = [...ongoing, ...samples.filter((x) => x.id.startsWith("month-"))].map((x) => [
    [`${coinName(x.symbol)}${x.id === "ongoing" ? ", all new months" : ""}`, period(x)],
    ratioText(x.main.ratio), differenceText(x.main.difference), String(x.n_weekend_days)]);
  show("new-table", table(["Coin and period", "Weekend \u00f7 weekday", "Difference, bps", "Weekend days"], rows,
    "Headline comparison on new data, with 95% intervals"));

  const tests = ongoing.map((o) => [o, o.exploratory.find((c) => c.status === "planned_test")]).filter(([, c]) => c);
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


// ---------- 9. Full results and method ----------

function drawDetails(years) {
  const name = coinName(coin);
  show("main-table", headlineTable(years));

  const hourRange = ratioRange(years.flatMap((s) => s.by_hour.map((h) => h.ratio)));
  years.forEach((s) => {
    setText(`size-${s.id}-title`, `${name}, ${period(s)}`);
    curve(`size-${s.id}`, s);
    setText(`hour-${s.id}-title`, `${name}, ${period(s)}`);
    hourChart(`hour-${s.id}`, s.by_hour, hourRange, DOT[s.id], `${name}, ${period(s)}: weekend move divided by weekday move for each UTC hour, with 95% intervals. The numbers are in the table below.`);
  });
  showFolded("size-table", ...years.map(sizeTable));
  const counts = years.map((s) => `In the ${YEAR[s.id]}, the ratio is clearly below 1.0 in ${s.by_hour.filter(HOURS_BELOW).length} of ${s.by_hour.length} hours and clearly above in ${s.by_hour.filter(HOURS_ABOVE).length}.`);
  setText("hour-text", `${name}'s weekend \u00f7 weekday ratio for each hour of the day. ${counts.join(" ")} ` +
    `With ${years[0].by_hour.length} comparisons in each year, some would stand out by chance alone.`);
  showFolded("hour-table", table(["Hour, UTC", ...years.map(period)],
    years[0].by_hour.map((h, i) => [`${h.hour_utc}:00`, ...years.map((s) => ratioText(s.by_hour[i].ratio))]),
    `${name}, weekend \u00f7 weekday by UTC hour, with 95% intervals`));

  const volume = (v) => v === null ? "n/a" : `$${count(Math.round(v))} million`;
  const rows = (title, key, text) => ["weekday", "weekend"].map((group) => [`${title}, ${group}`, ...years.map((s) => text(s.context[key][group]))]);
  show("context-table", table(["Median day", ...years.map(period)], [
    ...rows("Trading volume", "median_daily_volume_musd", volume),
    ...rows("Volatility", "median_daily_volatility_bps", (v) => `${number(v, null, 1)} bps`),
  ], `${name}. Volatility is the standard deviation of five-minute returns within the day. "$" means USDT, treated as approximately one US dollar.`));
}

// The share of bars outside the size groups, as a range over both coins and both years.
function leftOutSentence() {
  const shares = (group) => symbols().flatMap(yearsOf).map((s) => {
    const weekendBars = s.n_bars * s.n_weekend_days / s.n_days;
    const bars = group === "weekend" ? weekendBars : s.n_bars - weekendBars;
    return Math.round(100 * (1 - s.flow_bins.reduce((sum, b) => sum + b[`n_${group}`], 0) / bars));
  });
  const range = (values) => {
    const low = Math.min(...values), high = Math.max(...values);
    return low === high ? `${low}%` : `${low} to ${high}%`;
  };
  return "Bars with net flow above the 95th percentile of weekend flow are not used. " +
    `That is about ${range(shares("weekday"))} of weekday bars and ${range(shares("weekend"))} of weekend bars, so the result does not cover the largest flows.`;
}

function drawProvenance(results) {
  setAll("[data-left-out]", leftOutSentence());
  show("sample-table", table(["Sample", "Bars", "Dropped", "Days", "Weekend days"],
    samples.map((s) => [[coinName(s.symbol), period(s)], count(s.n_bars), count(s.n_bars_dropped), String(s.n_days), String(s.n_weekend_days)]),
    "Five-minute bars in each sample"));
  const commit = results.code_commit;
  byId("provenance").replaceChildren(`Results generated ${results.generated_at.slice(0, 10)} (UTC), `,
    commit ? element("a", { href: `${REPOSITORY}/tree/${commit}` }, `from code version ${commit.slice(0, 7)}`) : "from code that was not committed", ".");
}


// ---------- Start ----------

// Everything that follows the Bitcoin/Ether switch.
function drawCoin() {
  document.querySelectorAll("[data-coins] button").forEach((b) => b.setAttribute("aria-pressed", String(b.value === coin)));
  const years = yearsOf(coin);
  drawSizes(years);
  drawStraightLine(years);
  drawTwistChart(years);
  drawChecks(years);
  drawDetails(years);
}

function drawAll() {
  const headline = find("primary", symbols()[0]);
  drawFinding(headline);
  drawHero(headline);
  drawQuestion(headline);
  drawApproach(headline);
  lineIllustration("line-demo");
  drawFour();
  drawTwistStory(headline);
  drawEvidence();
  drawCoin();
  drawNewMonths();
}

function buildControls() {
  byId("ticks").replaceChildren(...Array.from({ length: 100 }, () => element("i")));
  document.querySelectorAll("[data-coins]").forEach((box) => {
    box.setAttribute("role", "group");
    box.setAttribute("aria-label", "Coin shown in the detailed charts");
    box.replaceChildren(...symbols().map((symbol) => {
      const button = element("button", { type: "button", value: symbol }, coinName(symbol));
      button.addEventListener("click", () => { coin = symbol; drawCoin(); });
      return button;
    }));
  });
  // Charts inside a closed part have no width, so they are drawn when it opens.
  document.querySelectorAll("[data-redraw]").forEach((part) => part.addEventListener("toggle", () => { if (part.open) drawDetails(yearsOf(coin)); }));

  const button = byId("nav-button");
  const open = (yes) => button.setAttribute("aria-expanded", String(yes));
  button.addEventListener("click", () => open(button.getAttribute("aria-expanded") !== "true"));
  byId("nav-list").addEventListener("click", (event) => { if (event.target.closest("a")) open(false); });
  document.addEventListener("keydown", (event) => { if (event.key === "Escape" && button.getAttribute("aria-expanded") === "true") { open(false); button.focus(); } });

  // Marks the section being read: the last one whose top has passed the upper third of the screen.
  const links = [...document.querySelectorAll("#nav-list a")];
  const update = () => {
    const passed = links.filter((a) => { const s = byId(a.hash.slice(1)); return !s.hidden && s.getBoundingClientRect().top < innerHeight / 3; });
    const atEnd = innerHeight + scrollY >= document.documentElement.scrollHeight - 4;
    const now = atEnd ? links.at(-1) : passed.at(-1) ?? links[0];
    links.forEach((a) => a === now ? a.setAttribute("aria-current", "true") : a.removeAttribute("aria-current"));
    byId("nav-current").textContent = now.textContent;
  };
  addEventListener("scroll", update, { passive: true });
  update();

  // Charts are drawn to fit, so they are drawn again when the width changes.
  let width = innerWidth, timer = null;
  addEventListener("resize", () => {
    if (innerWidth === width) return;
    width = innerWidth;
    clearTimeout(timer);
    timer = setTimeout(drawAll, 120);
  });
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
    buildControls();
    drawAll();
    drawProvenance(results);
    if (location.hash.length > 1) document.getElementById(location.hash.slice(1))?.scrollIntoView({ behavior: "instant" });
  } catch (error) {
    console.error(error);
    showError(`The file ${RESULTS} was loaded, but its contents are not in the expected format (${error.message}).`);
  }
}

start();
