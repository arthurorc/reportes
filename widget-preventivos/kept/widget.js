// Widget "Preventivos del mes". DATOS DE EJEMPLO FIJOS: no lee la base ni usa llaves.
// Cuando se apruebe una fuente real (vista publica solo con numeros), solo cambia DEMO.
const DEMO = { done: 12, total: 20, overdue: 3, weeks: [4, 3, 3, 2], perWeek: 5 };
const FULL = { maxWidth: "infinity", maxHeight: "infinity" };
const system = ({ ground = { light: "#FFFFFF", dark: "#1F1F1F" }, well = { light: "#F4F4F4", dark: "#2C2C2C" }, ink = { light: "#1A1A1A", dark: "#EFEFEF" }, gray = { light: "#1A1A1AB3", dark: "#EFEFEFB3" }, accent = ink, muted = { light: "#1A1A1A9E", dark: "#EFEFEF8C" } } = {}) => {
  const t = (s, font, weight, o = {}) => Text(String(s), { font, weight, color: ink, lineLimit: 1, ...o });
  return { ground, well, ink, gray, accent, muted, t, second: (s, font = 15, o = {}) => t(s, font, "regular", { color: gray, ...o }),
    hero: (label, value, font = 34, o = {}) => VStack({ align: "leading", spacing: 2 }, t(label, 15, "regular", { color: gray, minScale: 0.8 }), t(value, font, "bold", { contentTransition: "numericText", accentable: true, ...o })),
    root: { containerBackground: { linear: [ground, ground] }, tint: accent, color: ink, lineGap: 3, padding: 4, ...FULL } }; };
const P = (light, dark) => ({ light, dark });
const BLUE = P("#1B6E8C", "#5BB8D6"), RED = P("#C62828", "#FF8A80"), TRACK = P("#15181C26", "#FFFFFF26");
const { t, second, hero, root } = system({ ground: P("#FFFFFF", "#15181C"), well: P("#F2F5F7", "#232830"), accent: BLUE });
const LEFT = { maxWidth: "infinity", frameAlign: "leading" };
const DAY = 86400000;
const midnights = (now, n = 3) => Array.from({ length: n }, (_, i) => { const d = new Date(now); return { at: new Date(d.getFullYear(), d.getMonth(), d.getDate() + i + 1).getTime() + 1000, state: {} }; });
const todo = DEMO.total - DEMO.done, pending = todo - DEMO.overdue;

widget = {
  layout: 2,
  initialState: {}, refreshMinutes: 720,
  timeline(ctx) { return midnights(ctx.now); },
  render(ctx) {
    const f = ctx.family, W = ctx.width, H = ctx.height, col = { ...root, align: "leading", spacing: 0 };
    const month = new Intl.DateTimeFormat(ctx.locale, { month: "long", timeZone: ctx.timeZone }).format(new Date(ctx.now));
    const title = "Preventivos de " + month;
    const bar = (w, h) => ZStack({ align: "leading", width: w, height: h, label: "Avance del mes" }, Capsule({ fill: TRACK, width: w, height: h }), Capsule({ fill: BLUE, width: Math.max(h, w * DEMO.done / DEMO.total), height: h, accentable: true }));
    const late = font => HStack({ spacing: 4 }, Icon("warning", { font: 17, style: "fill", color: RED }), t(DEMO.overdue + (DEMO.overdue === 1 ? " vencido" : " vencidos"), font, "semibold", { color: RED }));
    const made = font => second(DEMO.done + " de " + DEMO.total + " hechos", font);
    const dots = (w, h, cols) => Dots({ data: [...Array(DEMO.done).fill(1), ...Array(DEMO.overdue).fill(0.45), ...Array(pending).fill(0)], columns: cols, gap: 0.3, color: BLUE, width: w, height: h, label: "Un punto por preventivo" });
    const legendRow = (icon, color, name, n, h) => HStack({ spacing: 8, height: h, maxWidth: "infinity" }, Icon(icon, { font: 17, style: "fill", color }), t(name, 15, "regular", LEFT), t(n, 15, "semibold", { monospacedDigit: true }));
    const legend = h => VStack({ spacing: 0, maxWidth: "infinity" }, legendRow("check-circle", BLUE, "Hechos", DEMO.done, h), legendRow("circle", { light: "#15181C99", dark: "#FFFFFF99" }, "Pendientes", pending, h), legendRow("warning", RED, "Vencidos", DEMO.overdue, h));
    const weeks = h => Chart({ type: "bar", data: DEMO.weeks.map((y, i) => ({ x: "S" + (i + 1), y })), color: BLUE, goal: DEMO.perWeek, barRadius: "capsule", yAxis: false, domain: [0, DEMO.perWeek], height: h, maxWidth: "infinity" });
    const gap = Spacer({ minLength: 0 });
    if (f === "small") return VStack(col, hero("Preventivos", todo + " faltan", 28, { minScale: 0.7 }), gap, bar(W - 40, 10), gap, VStack({ align: "leading", spacing: 4 }, made(13), late(13)));
    const head = hero(title, todo + " faltan");
    if (f === "medium") return VStack(col, head, gap, bar(W - 40, 12), gap, HStack({ maxWidth: "infinity" }, made(15), Spacer(), late(15)));
    if (f === "large") return VStack(col, head, gap, bar(W - 40, 12), gap, dots(W - 40, 64, 10), gap, legend(32));
    if (f === "extraLarge") {
      const rest = H - 40 - 61 - 12 - 64 - 96 - 4 * 14 - 24;
      return VStack(col, head, gap, bar(W - 40, 12), gap, dots(W - 40, 64, 10), gap, legend(32), gap, second("Hechos por semana, meta " + DEMO.perWeek, 13, { height: 24, ...LEFT }), weeks(Math.max(60, rest)));
    }
    // extraWide (iPad): dos columnas iguales
    const cw = (W - 40 - 32) / 2;
    return HStack({ ...root, spacing: 32, align: "top" },
      VStack({ align: "leading", spacing: 0, width: cw, height: 318 }, head, gap, bar(cw, 12), gap, HStack({ maxWidth: "infinity" }, made(15), Spacer(), late(15)), gap, second("Hechos por semana, meta " + DEMO.perWeek, 13, { height: 24, ...LEFT }), weeks(110)),
      VStack({ align: "leading", spacing: 0, width: cw, height: 318 }, dots(cw, 120, 10), gap, legend(40)));
  },
  extraWide: ctx => widget.render(ctx),
  lockScreen: {
    circular: ctx => Gauge({ value: DEMO.done, max: DEMO.total, valueLabel: String(todo), label: "faltan", style: "circularCapacity" }),
    rectangular: ctx => VStack({ align: "leading", spacing: 0, maxWidth: "infinity", frameAlign: "leading" },
      HStack({ spacing: 4 }, Icon("wrench", { font: 14, style: "fill" }), Text("Preventivos", { font: 15, weight: "semibold", lineLimit: 1 })),
      Text(todo + " faltan · " + DEMO.overdue + " vencidos", { font: 15, lineLimit: 1 }),
      Progress({ value: DEMO.done, total: DEMO.total })),
    inline: ctx => Text("Preventivos: " + todo + " faltan", { lineLimit: 1 }),
  },
};
