"use strict";
// Vuelve a generar reportes que ya existen y compara el registro contra el guardado. Solo lee la base.
// Uso: node pruebas/regresion.js [A|B|D] [folio]
const { leer, cargar, lit } = require("../lib/base"), { App } = require("../lib/app");
const igual = (a, b) => JSON.stringify(a) === JSON.stringify(b);
// campos que la app empezó a guardar después: los reportes viejos no los traen
const NUEVOS = ["ub", "te", "su", "an", "ae", "enc", "en", "es"];
const orden = o => Object.fromEntries(Object.entries(o || {}).sort());
(async () => {
  const [f, folio] = process.argv.slice(2);
  const R = leer("select * from public.reportes where borrado is null" + (f ? ` and formato=${lit(f)}` : "") + (folio ? ` and folio=${lit(folio)}` : "") + " order by formato,creado");
  const C = cargar(), app = await new App(C).abrir(), res = {};
  try {
    const uno = async r => {
      const d = r.datos, k = r.formato + " · " + r.tipo_servicio, t = res[k] = res[k] || { bien: 0, dif: [] };
      const p = r.formato.toLowerCase() + "_", enBase = C.base["db_" + r.formato.toLowerCase()].e.some(x => x[0] === d.i[2] && x[2] === d.i[1] && String(x[3]).toUpperCase().replace(/\s+/g, "") === String(d.v[p + "q"]).toUpperCase().replace(/\s+/g, ""));
      const nz = s => String(s).toUpperCase().replace(/\s+/g, ""), movido = !enBase && C.base["db_" + r.formato.toLowerCase()].e.find(x => nz(x[3]) === nz(d.v[p + "q"]) && x[2] === d.i[1]);
      const manual = !enBase && !movido, v = { ...d.v }; if (manual) { v[p + "mq"] = v[p + "mq"] || d.i[1]; v[p + "mh"] = v[p + "mh"] || d.i[2]; v[p + "ma"] = v[p + "ma"] || d.i[3]; }
      if (!manual) ["mq", "mh", "ma"].forEach(c => { if (v[p + c] === "") delete v[p + c]; }); // con serie de la base los pone la app
      try {
        const g = await app.generar({ formato: r.formato, eq: movido || [d.i[2], d.i[3], d.i[1], d.i[0]], hospitalActual: movido && d.i[2], manual, v, rows: d.rows || [], r: d.r, mpr: d.mpr }), n = g.registro, D = [];
        for (const c of ["formato", "folio", "serie", "equipo", "hospital", "tipo_servicio", "fecha", "version_formato"]) if (String(n[c] ?? "") !== String(r[c] ?? "")) D.push(c);
        const vv = { ...n.datos.v }; if (manual) ["mq", "mh", "ma"].forEach(c => { vv[p + c] = d.v[p + c]; });
        for (const c of new Set([...Object.keys(vv), ...Object.keys(d.v)])) if (c in d.v ? (vv[c] ?? null) !== (d.v[c] ?? null) : !NUEVOS.includes(c.slice(2)) && (vv[c] ?? null) !== null) D.push("v." + c);
        for (const c of ["i", "rows"]) if (!igual(n.datos[c], d[c])) D.push(c);
        for (const c of ["c", "r"]) if (!igual(orden(n.datos[c]), orden(d[c]))) D.push(c);
        const kn = Object.keys(n.datos).sort().join(), ko = Object.keys(d).filter(x => x !== "sig").sort().join(); if (kn !== ko) D.push("claves: " + kn + " / " + ko);
        D.length ? t.dif.push((r.folio || "s/f") + ": " + D.join(", ")) : t.bien++;
      } catch (e) { t.dif.push((r.folio || "s/f") + ": ERROR " + e.message.split("\n")[0]); }
    };
    const cola = R.slice(); await Promise.all([1, 2, 3, 4].map(async () => { while (cola.length) await uno(cola.shift()); }));
  } finally { await app.cerrar(); }
  let mal = 0; Object.entries(res).forEach(([k, t]) => { mal += t.dif.length; console.log(`${k}: ${t.bien} iguales, ${t.dif.length} con diferencias`); t.dif.forEach(x => console.log("   " + x)); });
  process.exit(mal ? 1 : 0);
})();
