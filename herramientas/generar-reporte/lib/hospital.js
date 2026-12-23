"use strict";
// Lista de pendientes de un hospital: lo que se sabe y lo que hay que preguntar. Solo lee.
const { leer, lit, norm, mismaSerie } = require("./base"), { hoyMx, sinAcento, ultimoHabil } = require("./pedido"), { PROPIAS, SOFTWARE, ALIAS } = require("./listas");

const clave = m => ALIAS[norm(m)] || norm(m);

function buscar(texto, C, mpp, hoy = hoyMx()) {
  const T = leer(`select tipo,hospital,area,equipo,serie,mes,ing,email from public.preventivos where hecho_fecha is null and mes<=${lit(hoy.slice(0, 7))} order by hospital,mes,equipo`);
  const pal = sinAcento(texto).split(/\s+/).filter(Boolean), H = [...new Set(T.map(x => x.hospital))].filter(h => pal.every(p => sinAcento(h).split(/[^A-Z0-9]+/).some(w => w.startsWith(p))));
  if (H.length !== 1) return { hospitales: H, filas: [] };
  const E = C.base.db_a.e, filas = T.filter(x => x.hospital === H[0]).map(x => {
    const soft = x.tipo === "software", modelo = x.equipo.split(" · ")[0], falta = [], avisos = [];
    const pr = soft ? SOFTWARE : mpp[clave(modelo)] || PROPIAS[clave(modelo)] || null;
    if (!pr) falta.push("qué se hizo (modelo sin lista)");
    else if (pr.some(l => /KIT/.test(l))) falta.push("¿se cambió el kit?");
    if (x.mes < hoy.slice(0, 7)) falta.push(`qué día se hizo (si no lo sabe: ${ultimoHabil(x.mes)} con nota)`);
    if (!x.serie) falta.push("la serie (el control no la trae)");
    else if (!E.some(e => mismaSerie(e[3], x.serie))) {
      const otra = E.filter(e => sinAcento(e[0]) === sinAcento(x.hospital) && clave(e[2]) === clave(modelo)).map(e => e[3]);
      falta.push("la serie de la etiqueta" + (otra.length ? ` (la app tiene ${otra.join(", ")})` : " (no está en la app)")); }
    if ((x.email || "").toLowerCase() !== (C.perfil.email || "").toLowerCase()) avisos.push("asignado a " + (x.ing || "").replace(/^sw:/, ""));
    return { ...x, modelo, soft, procedimiento: pr, falta, avisos }; });
  const u = leer(`select folio from public.reportes where borrado is null and tecnico=${lit(C.perfil.id)} and folio ~ '^[0-9]{6}$' order by creado::date desc, folio::int desc limit 1`)[0];
  return { hospitales: H, filas, folio: u ? String(+u.folio + 1) : null };
}
function texto(r, hoy = hoyMx()) {
  if (!r.hospitales.length) return "Ningún hospital con pendientes coincide.";
  if (r.hospitales.length > 1) return "¿Cuál?\n" + r.hospitales.map(h => "  " + h).join("\n");
  return [r.hospitales[0] + " · hoy en México: " + hoy, ...r.filas.map((x, i) => `${i + 1}. ${x.equipo} · serie ${x.serie || "?"} · le tocaba ${x.mes}${x.mes < hoy.slice(0, 7) ? " (vencido)" : ""}${x.avisos.length ? " · " + x.avisos.join(" · ") : ""}\n   ${x.falta.length ? "PREGUNTAR: " + x.falta.join("; ") : "nada que preguntar si se hizo hoy"}`), `Siguiente folio propuesto: ${r.folio || "?"} (confirmar con Arturo)`].join("\n");
}
module.exports = { buscar, texto };
