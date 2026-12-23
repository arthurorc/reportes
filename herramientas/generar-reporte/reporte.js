#!/usr/bin/env node
"use strict";
const fs = require("fs"), path = require("path");
const { leer, escribir, cargar, lit, norm, mismaSerie } = require("./lib/base");
const { preparar, NOMBRE } = require("./lib/pedido"), { App, textoPdf, RAIZ } = require("./lib/app");
const { sqlLote, sqlVerificar, comprobar } = require("./lib/registro");
const AYUDA = `Uso:
  node reporte.js hospital "NOMBRE"            pendientes del hospital y qué preguntar de cada equipo (solo lee)
  node reporte.js consultar SERIE              equipo, contacto, preventivos y últimos reportes (solo lee)
  node reporte.js revisar  pedido.json         valida sin generar (solo lee)
  node reporte.js generar  pedido.json CARPETA PDF + lote.json, fuera del repo (solo lee)
  node reporte.js insertar CARPETA --ok=FOLIO,FOLIO   SOLO con el OK explícito de Arturo para ese lote
  node reporte.js verificar CARPETA            compara la base contra el lote (solo lee)`;

const plano = s => String(s).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/[^A-Z0-9]+/g, " ").trim();
function revisarPdf(r, g, txt) { // que nada se haya perdido entre el pedido, el registro y el papel
  const mal = [], T = " " + plano(txt) + " ", x = r.formato.toLowerCase() + "_", d = g.registro;
  const main = r.formato === "B" ? "ds" : "pr";
  if (d.serie !== r.eq[3].toUpperCase().trim()) mal.push("serie del registro");
  if (d.hospital !== (r.hospitalActual || r.eq[0])) mal.push("hospital del registro");
  if (d.equipo !== r.eq[2]) mal.push("equipo del registro");
  if (d.fecha !== r.fecha) mal.push("fecha del registro"); if (d.folio !== r.folio) mal.push("folio del registro"); if (d.tipo_servicio !== r.tipo) mal.push("tipo del registro");
  const c = g.cerrar.item, cr = (c.reps || [])[0] || {}; if (c.folio !== r.folio || c.s !== d.serie || c.h !== d.hospital || cr.eq !== d.equipo || /* la app agrupa los módulos en «COBAS PURE» */ !d.equipo.startsWith(c.eq) || c.reps.length !== 1 || cr.folio !== r.folio || cr.s !== d.serie) mal.push("la ficha de «Por cerrar»");
  if (JSON.stringify(d.datos.rows) !== JSON.stringify(r.rows)) mal.push("refacciones del registro");
  const busca = [["folio", r.folio], ["serie", r.eq[3]], ["equipo", r.eq[2]], ["texto", r.v[x + main]], ["refacciones", r.rows.flat().join(" ")], ["motivo", r.formato === "B" ? "" : r.v[x + "mo"]], ["comentarios", r.v[x + "co"]],
    ["quien reporta", d.datos.v[x + (r.formato === "D" ? "jl" : "rp")]], ["teléfono del hospital", r.formato === "A" ? ((r.cont || {})[d.hospital] || [])[1] : d.datos.v.d_te], ["quien recibe", d.datos.v[x + (r.formato === "B" ? "jn" : "cn")]]];
  busca.forEach(([n, s]) => { const f = plano(s || "").split(" ").filter(w => w && !T.includes(" " + w + " ")); if (f.length) mal.push(`${n} en el PDF (falta: ${[...new Set(f)].slice(0, 5).join(", ")})`); });
  return mal;
}
function resumen(r, g) {
  const v = g ? g.registro.datos.v : r.v, x = r.formato ? r.formato.toLowerCase() + "_" : "", o = [`\n${r.n}. ${NOMBRE[r.formato] || "?"} · folio ${r.folio || "s/f"} · ${r.tipo || "?"} · ${r.fecha || "?"}`];
  if (r.eq) o.push(`   ${r.eq[2]} · serie ${r.eq[3]} · ${r.hospitalActual || r.eq[0]}`);
  if (g) o.push(`   Reporta: ${v[x + (r.formato === "D" ? "jl" : "rp")] || "(vacío)"} · Recibe: ${v[x + (r.formato === "B" ? "jn" : "cn")] || "(vacío)"}`);
  if (r.marca) o.push(`   Preventivo: ${r.marca.accion === "ligar" ? "liga el que ya estaba marcado de" : "marca"} ${r.marca.mes}${r.marca.tipo === "software" ? " (software)" : ""}`);
  r.avisos.forEach(a => o.push("   Aviso: " + a)); r.errores.forEach(e => o.push("   FALTA: " + e));
  return o.join("\n");
}
const lote = d => JSON.parse(fs.readFileSync(path.join(d, "lote.json"), "utf8"));
const dentro = d => { let p = path.resolve(d); while (!fs.existsSync(p)) p = path.dirname(p); return (fs.realpathSync(p) + path.sep).startsWith(fs.realpathSync(RAIZ) + path.sep); };

async function main() {
  const [cmd, a, ...resto] = process.argv.slice(2);
  if (!cmd || !a) { console.log(AYUDA); return 2; }
  if (cmd === "hospital") {
    const { buscar, texto } = require("./lib/hospital"), C = cargar(), app = await new App(C).abrir();
    try { const r = buscar([a, ...resto].join(" "), C, await app.listas()); console.log(texto(r)); return r.hospitales.length === 1 ? 0 : 1; } finally { await app.cerrar(); }
  }
  if (cmd === "consultar") {
    const { base } = cargar(), k = norm(a);
    for (const f of ["a", "b", "d"]) base["db_" + f].e.filter(x => mismaSerie(x[3], a)).forEach(x => console.log(`${NOMBRE[f.toUpperCase()]}: ${x[2]} · serie ${x[3]} · ${x[0]} · ${x[1]} · contacto: ${((base.cont || {})[x[0]] || []).join(" / ") || "(sin contacto)"}`));
    console.log("\nPreventivos:"); leer(`select tipo,mes,ing,hecho_fecha,origen,reporte_id is not null r from public.preventivos where ${lit(k)}=any(claves) order by tipo,periodo,id`).forEach(x => console.log(`  ${x.tipo} ${x.mes} · ${x.ing} · ${x.hecho_fecha ? `hecho ${x.hecho_fecha} (${x.origen}${x.r ? ", con reporte" : ""})` : "pendiente"}`));
    const R = leer(`select formato,folio,serie,equipo,tipo_servicio,fecha,coalesce(datos->'v'->>'a_pr',datos->'v'->>'d_pr',datos->'v'->>'b_ds') pr,datos->'rows' filas from public.reportes where borrado is null and (ltrim(public.norm_serie(serie),'0')=ltrim(${lit(k)},'0') or equipo = any(${lit("{" + [...new Set(["a", "b", "d"].flatMap(f => base["db_" + f].e.filter(x => norm(x[3]) === k).map(x => '"' + x[2].replace(/["\\]/g, "\\$&") + '"')))].join(",") + "}")}::text[])) order by (ltrim(public.norm_serie(serie),'0')=ltrim(${lit(k)},'0')) desc, fecha desc limit 6`);
    console.log("\nReportes de esta serie o del mismo modelo (propuesta, NO prueba de lo que se hizo):");
    R.forEach(x => console.log(`  ${x.fecha} · ${x.formato} · ${x.tipo_servicio} · serie ${x.serie} · folio ${x.folio || "s/f"}\n    ${String(x.pr).split("\n").join("\n    ")}${(x.filas || []).map(q => "\n    refacción: " + q.join(" | ")).join("")}`));
    return 0;
  }
  if (cmd === "revisar" || cmd === "generar") {
    const C = cargar(), R = preparar(JSON.parse(fs.readFileSync(a, "utf8")), C), mal = R.some(r => r.errores.length);
    if (cmd === "revisar" || mal) { R.forEach(r => console.log(resumen(r))); console.log(mal ? "\nNo se generó nada: falta corregir lo de arriba." : "\nTodo listo para generar."); return mal ? 1 : 0; }
    const dir = resto[0]; if (!dir) throw new Error("Falta la CARPETA de salida");
    if (dentro(dir)) throw new Error("La carpeta de salida no puede estar dentro del repo (es público)");
    if (fs.existsSync(path.join(dir, "lote.json"))) throw new Error("Esa carpeta ya tiene un lote; usa otra");
    fs.mkdirSync(dir, { recursive: true });
    const app = await new App(C).abrir(), items = []; let fallo = false;
    try {
      const cola = R.slice();
      await Promise.all([1, 2, 3, 4].map(async () => { while (cola.length) { const r = cola.shift(); r.cont = C.base.cont; r.cerrar = true;
        try {
          const g = await app.generar(r), f = path.join(dir, String(r.n).padStart(2, "0") + "_" + path.basename(g.nombre)); fs.writeFileSync(f, g.pdf);
          const m = revisarPdf(r, g, textoPdf(f)); if (m.length) throw new Error("No cuadra " + m.join("; "));
          g.registro.tecnico = C.perfil.id; r.g = g; items.push({ n: r.n, pdf: path.basename(f), folioRepetidoOk: !!r.pedido.folioRepetidoOk, marca: r.marca || null, registro: g.registro, cerrar: g.cerrar });
        } catch (e) { fallo = true; r.errores.push(e.message.split("\n")[0]); } } }));
    } finally { await app.cerrar(); }
    R.forEach(r => console.log(resumen(r, r.g)));
    if (fallo) { console.log("\nHubo errores: no se preparó el lote."); return 1; }
    items.sort((p, q) => p.n - q.n);
    fs.writeFileSync(path.join(dir, "lote.json"), JSON.stringify(items, null, 1)); fs.writeFileSync(path.join(dir, "insertar.sql"), sqlLote(items));
    console.log(`\n${items.length} PDF en ${path.resolve(dir)}. NADA se registró todavía.`); return 0;
  }
  const items = lote(a);
  if (cmd === "insertar") {
    const ok = (resto.find(x => x.startsWith("--ok=")) || "").slice(5).split(",").map(s => s.trim()).filter(Boolean).sort(), son = items.map(i => i.registro.folio || "sf" + i.n).sort();
    if (JSON.stringify(ok) !== JSON.stringify(son)) throw new Error(`Falta el OK de este lote exacto. Con el permiso explícito de Arturo: --ok=${son.join(",")}`);
    escribir(sqlLote(items));
  } else if (cmd !== "verificar") { console.log(AYUDA); return 2; }
  const filas = leer(sqlVerificar(items)), mal = comprobar(items, filas);
  filas.forEach(f => console.log(`${f.folio || "s/f"} · ${f.equipo} · ${f.serie} · ${f.fecha} · preventivo: ${f.prev_mes ? f.prev_mes + " hecho " + f.prev_fecha : "ninguno"} · Por cerrar: ${f.pc_id ? "sí" : "no"}`));
  console.log(mal.length ? "PROBLEMAS:\n  " + mal.join("\n  ") : `Los ${items.length} reportes están en la app y coinciden con el lote.`);
  return mal.length ? 1 : 0;
}
if (require.main !== module) module.exports = { main }; else main().then(c => { process.exitCode = c; }).catch(e => { console.error("Error: " + e.message); process.exitCode = 1; });
