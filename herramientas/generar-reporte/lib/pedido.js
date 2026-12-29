"use strict";
// Traduce un pedido simple a los campos del formulario y lo valida contra la base.
const { leer, lit, norm, mismaSerie } = require("./base");
const TIPOS = ["MANTENIMIENTO PREVENTIVO", "MANTENIMIENTO CORRECTIVO", "INSTALACION", "DESINSTALACION", "CORTESIA", "CAPACITACION", "SEGUIMIENTO"];
const ALIAS = { BIODIST: "A", IMSS: "B", DICIPA: "D", A: "A", B: "B", D: "D" };
const NOMBRE = { A: "Biodist", B: "Correctivo IMSS", D: "Dicipa" };
const CLAVES = ["formato", "serie", "equipo", "area", "hospital", "hospitalActual", "fecha", "folio", "tipo", "procedimiento", "refacciones", "motivo", "reportadoPor", "recibe", "comentarios", "horas", "falla", "horaReporte", "fechaAtencion", "fechaCierre", "campos", "preventivo", "software", "folioRepetidoOk", "duplicadoOk", "fechaReal"];
const sinAcento = s => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().trim();
const nz = s => String(s).toUpperCase().replace(/\s+/g, ""); // como busca la serie el formulario
const hoyMx = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Mexico_City" }).format(new Date());
const esFecha = s => /^\d{4}-\d{2}-\d{2}$/.test(s || "") && !isNaN(Date.parse(s)) && new Date(s + "T00:00:00Z").toISOString().slice(0, 10) === s;
const masUnMes = f => { // to_char(fecha + interval '1 month','YYYY-MM')
  let [a, m] = f.split("-").map(Number); m++; if (m > 12) { m = 1; a++; } return a + "-" + String(m).padStart(2, "0"); };
// último día hábil (lunes a viernes) de un mes AAAA-MM
const ultimoHabil = mes => { const [a, m] = mes.split("-").map(Number), d = new Date(Date.UTC(a, m, 0)); while ([0, 6].includes(d.getUTCDay())) d.setUTCDate(d.getUTCDate() - 1); return d.toISOString().slice(0, 10); };

function resolver(p, i, C) {
  const E = [], A = [], r = { n: i + 1, pedido: p, errores: E, avisos: A };
  Object.keys(p).filter(k => !CLAVES.includes(k)).forEach(k => E.push(`Dato desconocido en el pedido: «${k}»`));
  const f = r.formato = ALIAS[sinAcento(p.formato)];
  if (!f) { E.push("Falta el formato (Biodist, Dicipa o IMSS)"); return r; }
  if (!p.serie) { E.push("Falta la serie"); return r; }
  const tipo = r.tipo = f === "B" ? "MANTENIMIENTO CORRECTIVO" : sinAcento(p.tipo);
  if (f === "B" && p.tipo && sinAcento(p.tipo) !== tipo) E.push("El formato IMSS solo sirve para correctivos");
  if (!TIPOS.includes(tipo)) E.push("Falta el tipo de servicio o no existe: " + (p.tipo || "(vacío)"));
  if (!esFecha(p.fecha)) E.push("Falta la fecha del servicio (AAAA-MM-DD)");
  else if (p.fecha > hoyMx()) E.push(`La fecha ${p.fecha} es futura (hoy en México: ${hoyMx()})`);
  r.fecha = p.fecha;

  // equipo
  const D = C.base["db_" + f.toLowerCase()] || { e: [], h: {} };
  let L = D.e.filter(x => nz(x[3]) === nz(p.serie));
  if (!L.length) { L = D.e.filter(x => mismaSerie(x[3], p.serie)); if (L.length) A.push(`La app escribe la serie como ${L[0][3]}`); }
  if (p.hospital) { const h = sinAcento(p.hospital), ex = L.filter(x => sinAcento(x[0]) === h); L = ex.length ? ex : L.filter(x => sinAcento(x[0]).includes(h)); }
  if (p.equipo) { const e = norm(p.equipo), m = L.filter(x => norm(x[2]) === e); if (m.length) L = m; else if (L.length) E.push(`La serie ${p.serie} está en la base como ${L[0][2]}, no como ${p.equipo}`); }
  if (L.length > 1) E.push("La serie está en varios lugares, indica hospital y equipo: " + L.map(x => x[0] + " · " + x[2]).join(" | "));
  else if (L.length === 1) r.eq = L[0];
  else if (p.equipo && p.hospital && !D.e.some(x => mismaSerie(x[3], p.serie))) { r.eq = [Object.keys(D.h || {}).find(h => sinAcento(h) === sinAcento(p.hospital)) || p.hospital.toUpperCase(), (p.area || "").toUpperCase(), p.equipo.toUpperCase(), p.serie.toUpperCase()]; r.manual = true; A.push("La serie no está en la base de este formato: se captura a mano"); }
  else {
    const cerca = D.e.filter(x => norm(x[3]).includes(norm(p.serie)) || (norm(x[3]).length > 4 && norm(p.serie).includes(norm(x[3])))).slice(0, 5);
    E.push("No encontré esa serie" + (p.hospital ? " en ese hospital" : "") + (cerca.length ? "; parecidas: " + cerca.map(x => `${x[3]} (${x[2]}, ${x[0]})`).join(" | ") : ""));
  }

  if (p.hospitalActual) {
    if (f === "D") E.push("El formato Dicipa no permite cambiar de hospital");
    const h = sinAcento(p.hospitalActual), ex = Object.keys(D.h).find(k => sinAcento(k) === h), pr = Object.keys(D.h).filter(k => sinAcento(k).includes(h));
    r.hospitalActual = ex || (pr.length === 1 ? pr[0] : null);
    if (!r.hospitalActual) E.push("No identifico el hospital actual" + (pr.length ? ", puede ser: " + pr.slice(0, 6).join(" | ") : ": " + p.hospitalActual));
  }

  // campos del formulario
  const x = f.toLowerCase() + "_", v = {}, lineas = t => Array.isArray(t) ? t.join("\n") : t;
  const pon = (k, val) => { if (val !== undefined && val !== null) v[x + k] = String(val); };
  if (tipo === "MANTENIMIENTO PREVENTIVO" && esFecha(p.fecha) && p.fecha.slice(0, 7) < hoyMx().slice(0, 7) && p.fecha === ultimoHabil(p.fecha.slice(0, 7)) && !p.fechaReal && !/ELABORADO/.test(sinAcento([].concat(p.comentarios || "").join(" "))))
    E.push("La fecha es el último día hábil de un mes pasado: pon «fechaReal»: true si Arturo dijo que se hizo ese día, o la nota de REPORTE ELABORADO en «comentarios»");
  pon("q", r.eq ? r.eq[3] : p.serie); pon("fe", p.fecha);
  if (f === "B") {
    if (!p.falla) E.push("Falta la descripción de la falla y lo que se hizo («falla»)");
    if (!p.fechaAtencion) E.push("Falta la fecha de atención («fechaAtencion»)");
    if (p.horaReporte === undefined) E.push("Falta la hora del reporte («horaReporte»; usa \"\" para dejarla vacía)");
    pon("ds", lineas(p.falla)); pon("nf", p.folio); pon("rp", p.reportadoPor); pon("jn", p.recibe); pon("ho", p.horaReporte); pon("fa", p.fechaAtencion); pon("fc", p.fechaCierre || "");
    for (const k of ["fechaAtencion", "fechaCierre"]) if (p[k] && (!esFecha(p[k]) || p[k] > hoyMx())) E.push("Fecha no válida: " + k);
    if (p.refacciones && p.refacciones.length) E.push("El formato IMSS no lleva refacciones: escríbelas en la descripción");
    if (p.procedimiento || p.motivo || p.horas || p.comentarios) E.push("El formato IMSS no tiene procedimiento, motivo, horas ni comentarios: usa «falla» y «horaReporte»");
  } else {
    if (!p.procedimiento || !lineas(p.procedimiento).trim()) E.push("Falta el procedimiento: qué se hizo");
    if (f === "A" && (tipo === "MANTENIMIENTO CORRECTIVO" || tipo === "SEGUIMIENTO") && !p.motivo) E.push("Falta el motivo de visita (obligatorio en " + tipo.toLowerCase() + ")");
    if (f === "D" && ["MANTENIMIENTO CORRECTIVO", "SEGUIMIENTO"].includes(tipo) && !p.motivo) E.push("Falta el motivo o descripción de la incidencia");
    if (p.refacciones === undefined) E.push("Falta decir las refacciones (usa [] si no hubo)");
    pon("ti", tipo); pon("pr", lineas(p.procedimiento)); pon("nr", p.folio); pon("mo", p.motivo); pon("co", lineas(p.comentarios)); pon("cn", p.recibe);
    if (f === "A") pon("rp", p.reportadoPor); else pon("jl", p.reportadoPor);
    if (p.horas) {
      const K = f === "A" ? ["h1", "h2", "h3", "h4"] : ["hv", "h1", "h2", "h3"];
      if (!Array.isArray(p.horas) || p.horas.length !== 4 || p.horas.some(h => h && !/^([01]\d|2[0-3]):[0-5]0$/.test(h))) E.push("Las horas van como [traslado, inicio, final, regreso] en HH:MM, de 10 en 10 minutos (así las acepta la app)");
      else K.forEach((k, j) => pon(k, p.horas[j] || ""));
    }
  }
  Object.entries(p.campos || {}).forEach(([k, val]) => { if (!k.startsWith(x)) E.push("Campo ajeno al formato: " + k); else v[k] = String(val); });
  r.rows = (p.refacciones || []).map(q => {
    if (!Array.isArray(q) || q.length !== 3) { E.push("Cada refacción va como [código, cantidad, descripción]"); return ["", "", ""]; }
    const [c, n, d] = q.map(String); return f === "D" ? [n, c, d] : [c, n, d]; });
  if (r.rows.length > 6) E.push("Caben 6 refacciones y hay " + r.rows.length);
  if (r.manual) { v[x + "mq"] = r.eq[2]; v[x + "mh"] = r.eq[0]; v[x + "ma"] = r.eq[1]; }
  r.v = v; r.folio = String(p.folio || "").trim();
  if (p.folio === undefined) E.push("Falta el folio (usa \"\" si va sin folio)"); 
  return r;
}

// Qué preventivo marcaría la base, simulando los reportes en orden.
function preventivos(R) {
  const S = [...new Set(R.filter(r => r.eq).map(r => norm(r.eq[3])))].filter(Boolean);
  if (!S.length) return;
  const P = leer(`select id,tipo,hospital,equipo,serie,claves,periodo,mes,hecho_fecha,origen,reporte_id from public.preventivos where claves && array[${S.map(lit).join(",")}]::text[] order by periodo,id`);
  R.forEach(r => {
    if (!r.eq || !r.fecha || !r.tipo) return;
    const k = norm(r.eq[3]), pr = r.pedido, mios = P.filter(x => x.claves.includes(k));
    if (/SEGUIMIENTO|CORTES/.test(r.tipo)) {
      const s = mios.find(x => x.tipo === "software" && !x.hecho_fecha);
      if (s && pr.software === undefined) r.errores.push("Esta serie tiene pendiente la actualización de software: indica «software»: true si este servicio es esa actualización, o false si no");
      if (s && pr.software) { r.marca = { accion: "marcar", id: s.id, mes: s.mes, tipo: "software" }; s.hecho_fecha = r.fecha; }
      if (!s && pr.software) r.errores.push("No hay actualización de software pendiente para esta serie");
      return;
    }
    if (!r.tipo.includes("PREVENTIVO")) { if (pr.preventivo) r.errores.push("«preventivo» solo va en mantenimientos preventivos"); return; }
    const T = mios.filter(x => x.tipo === "prev"), mesF = r.fecha.slice(0, 7);
    r.periodos = T.map(x => ({ mes: x.mes, hecho: x.hecho_fecha, origen: x.origen, conReporte: !!x.reporte_id }));
    // la misma regla del disparador marcar_preventivo
    const auto = r.fecha < "2026-07-01" ? null : T.filter(x => !x.hecho_fecha && x.mes && x.mes <= masUnMes(r.fecha))[0] || null;
    const usa = x => { r.marca = { accion: x.hecho_fecha ? "ligar" : "marcar", id: x.id, mes: x.mes, tipo: "prev", hechoAntes: x.hecho_fecha, auto: auto && auto.id === x.id }; x.hecho_fecha = x.hecho_fecha || r.fecha; x.reporte_id = "este lote"; };
    if (pr.preventivo === "ninguno") {
      if (auto) r.errores.push(`No se puede dejar sin marcar: la base marcaría ${auto.mes}`);
      return; }
    if (pr.preventivo) {
      const x = T.filter(y => y.mes === pr.preventivo);
      if (x.length !== 1) { r.errores.push(`Hay ${x.length} preventivos de ${pr.preventivo} para esta serie`); return; }
      if (x[0].reporte_id) { r.errores.push(`El preventivo de ${pr.preventivo} ya tiene un reporte ligado`); return; }
      usa(x[0]); return; }
    const manual = T.filter(x => x.hecho_fecha && !x.reporte_id && (x.mes === mesF || Math.abs(new Date(x.hecho_fecha) - new Date(r.fecha)) <= 31 * 864e5));
    if (manual.length) { r.errores.push(`El preventivo de ${manual.map(x => x.mes + " ya está marcado a mano (" + x.hecho_fecha + ")").join(", ")}. Pregunta a Arturo y pon «preventivo»: "${manual[0].mes}" para ligarlo` + (auto ? `; sin eso la base marcaría ${auto.mes}` : "")); return; }
    if (!auto) { r.avisos.push(T.length ? "No marcaría ningún preventivo (no hay pendiente hasta un mes después de la fecha)" : "Esta serie no tiene preventivos programados"); return; }
    if (auto.mes !== mesF) { r.errores.push(`El servicio es de ${mesF} pero la base marcaría ${auto.mes}. Pregunta a Arturo y pon «preventivo»: "AAAA-MM" con el periodo correcto (pendientes: ${T.filter(x => !x.hecho_fecha).map(x => x.mes).join(", ")})`); return; }
    usa(auto);
  });
}

function repetidos(R) {
  const fol = [...new Set(R.map(r => r.folio).filter(Boolean))];
  const ya = fol.length ? leer(`select folio,serie,equipo,fecha from public.reportes where borrado is null and trim(folio) in (${fol.map(lit).join(",")})`) : [];
  R.forEach((r, i) => {
    if (r.folio) {
      const m = [...ya.filter(x => x.folio.trim() === r.folio).map(x => `ya está en la app (${x.equipo}, serie ${x.serie}, ${x.fecha})`),
        ...R.filter((x, j) => j !== i && x.folio === r.folio).map(x => "se repite en el reporte " + x.n + " de este lote")];
      if (m.length) (r.pedido.folioRepetidoOk ? r.avisos : r.errores).push(`Folio ${r.folio}: ` + m.join("; "));
    } else if (r.pedido.folio === "") r.avisos.push("Va sin folio");
    if (!r.eq || !esFecha(r.fecha) || !r.tipo) return;
    const d = leer(`select folio,fecha from public.reportes where borrado is null and ltrim(public.norm_serie(serie),'0')=ltrim(${lit(norm(r.eq[3]))},'0') and tipo_servicio=${lit(r.tipo)} and fecha between date ${lit(r.fecha)}-3 and date ${lit(r.fecha)}+3`);
    if (d.length) (r.pedido.duplicadoOk ? r.avisos : r.errores).push("Ya hay un reporte del mismo equipo y tipo en esas fechas: " + d.map(x => `folio ${x.folio || "s/f"} del ${x.fecha}`).join(", "));
    if (R.some((x, j) => j < i && x.eq && norm(x.eq[3]) === norm(r.eq[3]) && x.tipo === r.tipo && x.fecha === r.fecha)) r.errores.push("El mismo servicio viene dos veces en el lote");
  });
}
function preparar(lista, C) {
  if (!Array.isArray(lista) || !lista.length) throw new Error("El pedido debe ser una lista de reportes");
  const R = lista.map((p, i) => resolver(p, i, C));
  repetidos(R); preventivos(R); return R;
}
module.exports = { preparar, resolver, NOMBRE, hoyMx, sinAcento, ultimoHabil };
