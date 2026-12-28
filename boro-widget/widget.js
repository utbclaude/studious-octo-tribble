// Middlesbrough FC: next match on the white band, league place, form, results, fixtures, headlines.
const FULL = { maxWidth: "infinity", maxHeight: "infinity" };
const DAY = 86400000;
const dayAt = (year, month, day) => Date.UTC(year, month - 1, day) / DAY;
const FORMATS = new Map(), formatOf = (locale, options) => { const key = locale + JSON.stringify(options); if (!FORMATS.has(key)) FORMATS.set(key, new Intl.DateTimeFormat(locale, options)); return FORMATS.get(key); };
const dayOf = (when, zone) => {
  if (typeof when === "string" && /^\d{4}-\d{2}-\d{2}([T ][\d:.]+)?$/.test(when)) return dayAt(+when.slice(0, 4), +when.slice(5, 7), +when.slice(8, 10));
  if (typeof when === "number" && Math.abs(when) < 1e7) return when;
  const date = new Date(typeof when === "number" && when >= 1e9 && when < 4e9 ? when * 1000 : when ?? NaN), p = {};
  if (isNaN(date)) return NaN;
  for (const { type, value } of formatOf("en-US", { timeZone: zone, year: "numeric", month: "numeric", day: "numeric" }).formatToParts(date)) p[type] = +value;
  return dayAt(p.year, p.month, p.day);
};
const sayDay = (day, locale, options = { weekday: "short", month: "short", day: "numeric" }) => formatOf(locale, { ...options, timeZone: "UTC" }).format(new Date(day * DAY));
const daysUntil = (when, now, zone) => dayOf(when, zone) - dayOf(now, zone);
const midnights = (now, n = 3) => Array.from({ length: n }, (_, i) => { const d = new Date(now); return { at: new Date(d.getFullYear(), d.getMonth(), d.getDate() + i + 1).getTime() + 1000, state: {} }; });

// DATA: matches and table from ESPN, headlines from BBC Sport's Middlesbrough feed.
const TEAM = "369", API = "https://site.api.espn.com/apis", SCHEDULE = API + "/site/v2/sports/soccer/all/teams/" + TEAM + "/schedule";
const NEWS = "https://feeds.bbci.co.uk/sport/football/teams/middlesbrough/rss.xml";
const LEAGUES = { "eng.1": "Premier League", "eng.2": "Championship", "eng.3": "League One" };
const CUPS = { "eng.fa": "FA Cup", "eng.league_cup": "Carabao Cup" };
const PLAY = 150 * 60000, VIEWS = ["Fixtures", "Results", "News", "Table"];
const get = async (name, url, asText) => { const r = await fetch(url); if (!r.ok) throw new Error("HTTP " + r.status + " for " + name + ": " + (await r.text()).slice(0, 200)); return asText ? r.text() : r.json(); };
const safe = url => (/^https:\/\/[^\/?#]/.test(url ?? "") ? url : null);
const plain = s => s.replace(/<!\[CDATA\[|\]\]>/g, "").replace(/&quot;/g, "\"").replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&").trim();
const field = (item, tag) => plain(item.match(new RegExp("<" + tag + ">([\\s\\S]*?)</" + tag + ">"))?.[1] ?? "");
const goalsOf = s => { const n = Number(s?.displayValue ?? s?.value ?? s ?? NaN); return Number.isFinite(n) ? n : null; };
const matchOf = e => {
  const c = e?.competitions?.[0], us = c?.competitors?.find(x => String(x.team?.id ?? x.id) === TEAM), them = c?.competitors?.find(x => x !== us);
  const type = c?.status?.type ?? {}, t = new Date(c?.date ?? e?.date ?? NaN).getTime(), slug = e?.league?.slug ?? "";
  if (!us || !them?.team || isNaN(t) || /POSTPONED|CANCEL|ABANDON/.test(type.name ?? "") || /friendly/.test(slug)) return null;
  const state = type.completed ? "post" : type.state ?? "pre", gf = goalsOf(us.score), ga = goalsOf(them.score);
  if (state === "post" && (gf === null || ga === null)) return null;
  return { id: String(e.id), t, state, slug, comp: LEAGUES[slug] ?? CUPS[slug] ?? e.league?.shortName ?? e.league?.name ?? "", home: us.homeAway === "home", opp: them.team.shortDisplayName ?? them.team.displayName ?? "TBC",
    gf, ga, clock: c.status?.displayClock ?? "", timed: e.timeValid !== false, url: safe(e.links?.[0]?.href) ?? "https://www.espn.co.uk/football/match/_/gameId/" + e.id };
};

// WORDS
const pairOf = (m, mid) => (m.home ? "Boro" + mid + m.opp : m.opp + mid + "Boro");
const versus = m => pairOf(m, " v ");
const scored = m => pairOf(m, m.home ? " " + m.gf + "–" + m.ga + " " : " " + m.ga + "–" + m.gf + " ");
const outcome = m => (m.gf > m.ga ? "W" : m.gf < m.ga ? "L" : "D");
const SAID = { W: "Won", D: "Drew", L: "Lost" };
const ordinal = n => n + (n % 100 > 10 && n % 100 < 14 ? "th" : ["th", "st", "nd", "rd"][n % 10] ?? "th");
const clockOf = (ctx, m) => (m.timed ? formatOf(ctx.locale, { hour: "numeric", minute: "2-digit", hour12: ctx.units?.hours === 12, timeZone: ctx.timeZone }).format(new Date(m.t)) : "TBC");
const dayText = (ctx, m, options) => sayDay(dayOf(m.t, ctx.timeZone), ctx.locale, options);
// brief: "Tue, 19:45" within a week, else only the date.
const whenOf = (ctx, m, brief) => {
  const n = daysUntil(m.t, ctx.now, ctx.timeZone);
  if (brief && n > 6) return dayText(ctx, m, { month: "short", day: "numeric" });
  return (n === 0 ? "Today" : brief ? dayText(ctx, m, { weekday: "short" }) : n === 1 ? "Tomorrow" : dayText(ctx, m)) + ", " + clockOf(ctx, m);
};
const withComp = (day, m) => day + (m.comp ? ", " + m.comp : "");
const nextOf = ctx => ctx.state.fixtures.find(m => ctx.now < m.t + PLAY);
const laterOf = ctx => { const next = nextOf(ctx); return ctx.state.fixtures.filter(m => m.t > (next?.t ?? ctx.now)); };
const formOf = ctx => ctx.state.results.slice(0, 5).map(outcome).reverse();
const formSaid = ctx => "Form, latest last: " + formOf(ctx).map(r => SAID[r]).join(", ");
const place = ctx => (ctx.state.place ? ordinal(ctx.state.place) : "");
// The match on the band: the one being played, else the next one, else the last one.
const lead = (ctx, brief) => {
  const m = nextOf(ctx), last = ctx.state.results[0];
  if (m?.state === "in" && m.gf !== null) return { m, title: scored(m), line: m.clock ? "After " + m.clock : "In play", side: "Live" };
  if (m && ctx.now >= m.t) return { m, title: versus(m), line: "From " + clockOf(ctx, m), side: "On now" };
  if (m) { const n = daysUntil(m.t, ctx.now, ctx.timeZone); return { m, title: versus(m), line: whenOf(ctx, m, brief) + (brief || m.comp === ctx.state.league || !m.comp ? "" : ", " + m.comp), side: n > 1 ? "In " + n + " days" : "Next" }; }
  if (last) return { m: last, title: scored(last), line: dayText(ctx, last), side: SAID[outcome(last)] };
  return null;
};

// LOOK: the red shirt with its white chest band.
const RED = { light: "#B90E2A", dark: "#5C0918" }, BAND = { light: "#FFFFFF", dark: "#EFEBEC" }, WHITE = "#FFFFFF", SOFT = "#FFFFFFD9", INK = "#1F1214", DIM = "#1F1214B8", HOT = "#B90E2A";
const ROOT = { fullBleed: true, padding: 0, containerBackground: { linear: [RED, RED] }, tint: WHITE, color: WHITE, lineGap: 3, align: "topLeading", ...FULL };
const LEFT = { maxWidth: "infinity", frameAlign: "leading", textAlign: "leading" };
const t = (s, font, weight = "regular", color = WHITE, o = {}) => Text(String(s), { font, weight, color, lineLimit: 1, ...o });
const corner = ZStack({ padding: { top: 16, trailing: 20 }, ...FULL, frameAlign: "topTrailing" }, Button({ action: "refresh" }, Icon("arrow-clockwise", { label: "Refresh", font: 17, color: SOFT, width: 32, height: 32, frameAlign: "trailing" })));
const disc = r => ZStack({ width: 20, height: 20, label: SAID[r] }, Circle({ fill: r === "W" ? WHITE : r === "D" ? "#FFFFFF38" : "clear", width: 20, height: 20 }), t(r, 13, "bold", r === "W" ? HOT : WHITE));
const viewOf = ctx => (ctx.family === "extraLarge" || ctx.family === "extraWide") && ctx.state.view === "Table" && ctx.state.near.length ? "Fixtures" : ctx.state.view;
// The one key that turns the list: Fixtures, Results, News, Table.
const turn = ctx => Button({ action: "turn", label: viewOf(ctx) + ", show the next list" }, HStack({ spacing: 4, width: ctx.family === "small" ? 68 : 100, height: 32, background: "#FFFFFF33", cornerRadius: 10 },
  t(viewOf(ctx), 13, "semibold"), ctx.family === "small" ? null : Icon("caret-down", { font: 17, color: WHITE })));
// Rows stand on the band (dark ink) or on the red (white ink).
const inks = on => (on ? [INK, DIM, HOT] : [WHITE, SOFT, WHITE]);
const row = (url, h, title, line, side, on) => { const [ink, soft, hot] = inks(on); return Link(url, HStack({ spacing: 12, height: h, maxWidth: "infinity" },
  VStack({ align: "leading", spacing: 4, ...LEFT }, t(title, 13, "semibold", ink, { ...LEFT, lineLimit: line ? 1 : 2 }), line ? t(line, 13, "regular", soft, LEFT) : null),
  typeof side === "string" ? (side ? t(side, 13, "semibold", hot, { fixedSize: true }) : null) : side)); };
const tableRow = (r, h, on) => { const [ink, soft] = inks(on), look = [13, r.us ? "bold" : "regular", r.us ? ink : soft]; return HStack({ height: h, maxWidth: "infinity" }, t(r.rank, ...look, { width: 24, frameAlign: "leading", monospacedDigit: true }), t(r.name, ...look, LEFT), t(r.points, ...look, { width: 28, frameAlign: "trailing", monospacedDigit: true })); };
const tile = (h, title, line, extra, o) => VStack({ align: "leading", spacing: 4, height: h, ...LEFT }, t(title, 17, "bold", INK, { ...LEFT, lineLimit: 2, accentable: true }), t(line, 15, "regular", DIM), extra ? t(extra, 15, "semibold", HOT, o) : null);

// The rows of the chosen view. h: the height for them.
const rowsOf = (ctx, h, on) => {
  const view = viewOf(ctx), s = ctx.state, small = ctx.family === "small", two = Math.max(1, Math.floor(h / 47)), rh = h / two, l = lead(ctx, small);
  if (view === "Table" && small) return s.near.map(r => VStack({ align: "leading", spacing: 4, height: h / 2, ...LEFT }, t(r.rank + ". " + r.name, 13, r.us ? "bold" : "regular", INK, LEFT), t(r.points + " points", 13, "regular", DIM)));
  if (view === "Table") { const n = Math.min(5, Math.floor(h / 36)); return s.near.map(r => tableRow(r, h / n, on)); }
  if (view === "News") return s.news.map(a => (small ? t(a.title, 13, "semibold", INK, { height: h, lineLimit: 5, ...LEFT }) : row(a.url, rh, a.title, "", "", on)));
  if (view === "Results") return s.results.map(m => (small ? tile(h, scored(m), dayText(ctx, m), SAID[outcome(m)]) : row(m.url, rh, scored(m), withComp(dayText(ctx, m), m), SAID[outcome(m)], on)));
  const later = laterOf(ctx).map(m => (small ? tile(h, versus(m), dayText(ctx, m), clockOf(ctx, m)) : row(m.url, rh, versus(m), withComp(dayText(ctx, m), m), clockOf(ctx, m), on)));
  if (!on) return later;   // large shows the next match on its band
  const form = formOf(ctx).join(" ");
  return [small ? tile(h, l.title, l.line, [place(ctx), form].filter(Boolean).join("  "), { label: place(ctx) + ". " + formSaid(ctx) })
    : row(l.m.url, rh, l.title, l.line, VStack({ align: "trailing", spacing: 4 }, t(place(ctx) || "Form", 13, "bold", HOT), t(form, 13, "semibold", INK, { label: formSaid(ctx) })), on), ...later];
};
const lists = (ctx, h, pad, on) => {
  const rows = rowsOf(ctx, h - pad.top - 32 - pad.bottom, on), box = { padding: { horizontal: 20, ...pad }, ...FULL };
  if (rows.length) return List({ id: "list-" + viewOf(ctx), spacing: 0, ...box }, Header({ height: 32, padding: { trailing: ctx.family === "medium" ? 32 : 0 } }, turn(ctx), Spacer({ minLength: 0 })), rows);
  return VStack({ align: "leading", spacing: 0, ...box, frameAlign: "topLeading" }, HStack({ height: 32 }, turn(ctx)), t("Nothing yet", 15, "regular", on ? DIM : SOFT, { ...FULL, frameAlign: "center" }));
};
const table = (ctx, rh, o = {}) => VStack({ align: "leading", spacing: 0, padding: { horizontal: 20, top: 8 }, maxWidth: "infinity", ...o },
  HStack({ height: 20, maxWidth: "infinity" }, t(ctx.state.league, 13, "regular", SOFT, LEFT), t("Points", 13, "regular", SOFT)), ctx.state.near.map(r => tableRow(r, rh, false)));

widget = {
  layout: 2,
  initialState: { results: [], fixtures: [], news: [], near: [], place: null, league: "", view: "Fixtures" },
  refreshMinutes: 30,
  async load(ctx) {
    const [past, coming] = await Promise.all([get("results", SCHEDULE), get("fixtures", SCHEDULE + "?fixture=true")]);
    if (!Array.isArray(past.events) && !Array.isArray(coming.events)) throw new Error("No matches in the reply");
    const byId = new Map();
    for (const m of [...(past.events ?? []), ...(coming.events ?? [])].map(matchOf)) if (m) byId.set(m.id, m);
    const all = [...byId.values()].sort((a, b) => a.t - b.t), slug = all.findLast(m => LEAGUES[m.slug])?.slug ?? "eng.2";
    ctx.state.results = all.filter(m => m.state === "post").slice(-8).reverse();
    ctx.state.fixtures = all.filter(m => m.state !== "post").slice(0, 8);
    ctx.state.league = LEAGUES[slug];
    // The table and the headlines are extras: without them the matches still show.
    const [standings, news] = await Promise.all([get("table", API + "/v2/sports/soccer/" + slug + "/standings").catch(() => null), get("news", NEWS, true).catch(() => "")]);
    const stat = (e, name) => e.stats?.find(s => s.name === name)?.value ?? 0;
    const rows = (standings?.children?.[0]?.standings?.entries ?? []).map(e => ({ rank: stat(e, "rank"), points: stat(e, "points"), us: String(e.team?.id) === TEAM, name: e.team?.shortDisplayName ?? e.team?.displayName ?? "" })).sort((a, b) => a.rank - b.rank);
    const at = rows.findIndex(r => r.us);
    if (at >= 0) { const from = Math.max(0, Math.min(at - 2, rows.length - 5)); ctx.state.place = rows[at].rank; ctx.state.near = rows.slice(from, from + 5); }
    // Headlines over 60 letters do not fit whole in the small size, so they are skipped.
    const items = news.split("<item>").slice(1).map(item => ({ title: field(item, "title"), url: field(item, "link") })).filter(a => a.title && a.title.length <= 60 && safe(a.url));
    if (items.length) ctx.state.news = items.slice(0, 8);
  },
  timeline(ctx) {
    const m = nextOf(ctx), marks = m ? [m.t - 2 * 3600000, m.t, m.t + PLAY].filter(at => at > ctx.now && at < ctx.now + 3 * DAY).map(at => ({ at, state: {} })) : [];
    return [...midnights(ctx.now), ...marks].sort((a, b) => a.at - b.at);
  },
  relevantNow(ctx) { const m = nextOf(ctx); return !!m && ctx.now >= m.t - 2 * 3600000; },
  leftOut: { small: ["refresh"] },
  actions: {
    async refresh(ctx) { await widget.load(ctx); },
    turn(ctx) { const wide = ctx.family === "extraLarge" || ctx.family === "extraWide", views = wide && ctx.state.near.length ? VIEWS.slice(0, 3) : VIEWS; ctx.state.view = views[(views.indexOf(viewOf(ctx)) + 1) % views.length]; },
  },
  extraWide: ctx => widget.render(ctx),
  lockScreen: {
    circular: ctx => VStack({ spacing: 0 }, t("Boro", 13, "semibold", "primary"), t(place(ctx) || "–", 20, "bold", "primary", { minScale: 0.6 })),
    rectangular: ctx => { const l = lead(ctx); return VStack({ align: "leading", spacing: 0, ...LEFT }, t(l ? l.title : "Middlesbrough", 15, "semibold", "primary", { minScale: 0.7 }), t(l ? l.line : "Fixtures soon", 15, "regular", "primary", { minScale: 0.7 }), l ? t([place(ctx), formOf(ctx).join(" ")].filter(Boolean).join("  "), 15, "regular", "secondary") : null); },
    // "Bolton (H) Tue 19:45": the longest of these that fits in 24 letters.
    inline: ctx => {
      const l = lead(ctx, true), next = nextOf(ctx), when = l?.line.replace(",", "");
      if (!l) return Text("Boro fixtures");
      const opp = l.m.opp + (l.m.home ? " (H)" : " (A)"), tries = next && ctx.now < next.t ? [opp + " " + when, opp + " " + when.split(" ")[0], opp] : [l.title];
      return Text(tries.find(s => s.length <= 24) ?? "Boro " + l.side);
    },
  },
  render(ctx) {
    const W = ctx.width, H = ctx.height, f = ctx.family, small = f === "small", l = lead(ctx);
    if (!l) {
      const tall = f === "large" || f === "extraLarge", ball = Icon("soccer-ball", { font: small ? 28 : f === "medium" ? 56 : f === "extraLarge" ? 220 : 120, color: HOT, style: "duotone" });
      const words = VStack({ align: "leading", spacing: 4, ...LEFT }, t(ctx.loadError ? "No scores now" : "Boro fixtures", small ? 15 : f === "medium" ? 20 : 28, "bold", INK, LEFT), t(ctx.loadError ? "Again soon" : "One moment", small ? 13 : 15, "regular", DIM), small ? null : t("Form, table, results, news", 15, "regular", DIM));
      const o = { spacing: 12, height: H - 68, padding: { horizontal: 20 }, background: BAND, ...LEFT };
      return ZStack(ROOT, VStack({ align: "leading", spacing: 0, ...FULL }, t("Middlesbrough", small ? 15 : 17, "semibold", WHITE, { height: 48, padding: { horizontal: 20, top: 16 }, ...LEFT }),
        small || tall ? VStack({ align: "leading", ...o, spacing: small ? 6 : 16 }, ball, words) : HStack(o, ball, words)), small ? null : corner);
    }
    // small and medium: the list itself stands on the band.
    if (small || f === "medium") return ZStack(ROOT, Rectangle({ fill: BAND, width: W, height: H - 68, offset: { x: 0, y: 52 } }),
      small ? lists(ctx, H, { top: 16, bottom: 16 }, true) : ZStack({ ...FULL }, lists(ctx, H, { top: 16, bottom: 16 }, true), corner));
    // large and up: name, place and form, the next match on the band, then the list on the red.
    const head = HStack({ spacing: 2, height: 48, padding: { leading: 20, trailing: 56, top: 16 }, maxWidth: "infinity" }, t(["Middlesbrough", place(ctx)].filter(Boolean).join(", "), 15, "semibold", WHITE, { ...LEFT, minScale: 0.9 }), formOf(ctx).map(disc));
    const band = VStack({ height: 68, padding: { horizontal: 20 }, background: BAND, ...LEFT }, Link(l.m.url, VStack({ align: "leading", spacing: 2, ...LEFT }, t(l.title, 28, "bold", INK, { ...LEFT, minScale: 0.7, accentable: true }),
      HStack({ spacing: 12, maxWidth: "infinity" }, t(l.line, 15, "regular", DIM, LEFT), t(l.side, 15, "semibold", HOT, { fixedSize: true })))));
    const has = ctx.state.near.length > 0, below = H - 116, pad = { top: 6, bottom: 12 };
    const rest = f === "large" || !has ? lists(ctx, below, pad, false)
      : f === "extraWide" ? HStack({ align: "top", spacing: 0, height: below, maxWidth: "infinity" }, table(ctx, 38, { width: W / 2 }), VStack({ width: W / 2, height: below }, lists(ctx, below, pad, false)))
      : [table(ctx, 24, { height: 148 }), lists(ctx, below - 148, pad, false)];
    return ZStack(ROOT, VStack({ align: "leading", spacing: 0, ...FULL }, head, band, rest), corner);
  },
};
