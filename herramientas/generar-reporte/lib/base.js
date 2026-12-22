"use strict";
// Lectura y escritura de la base. La credencial la pone el proxy de la sesión: aquí no hay secretos.
const { execFileSync } = require("child_process");
const PROY = "jpbuagozepojxyovlihn";
const API = `https://api.supabase.com/v1/projects/${PROY}/database/query`;
const RELLENO = "sbp_" + "0".repeat(40); // valor de relleno, el proxy lo sustituye

function pedir(url, query) {
  const out = execFileSync("curl", ["-sS", "-m", "60", url, "-H", "Content-Type: application/json",
    "-H", "Authorization: Bearer " + RELLENO, "-d", "@-"],
    { input: JSON.stringify({ query }), maxBuffer: 1 << 28, encoding: "utf8" });
  let r; try { r = JSON.parse(out); } catch (e) { throw new Error("La base no respondió JSON: " + out.slice(0, 300)); }
  if (!Array.isArray(r)) throw new Error("Error de la base: " + (r.message || out.slice(0, 500)));
  return r;
}
// leer() usa la ruta de solo lectura de Supabase: aunque la consulta tuviera un INSERT, la base lo rechaza.
const leer = q => pedir(API + "/read-only", q);
const escribir = q => pedir(API, q);
const lit = v => v == null ? "null" : "'" + String(v).replace(/'/g, "''") + "'";
const norm = s => String(s || "").toUpperCase().replace(/[^A-Z0-9]/g, ""); // igual que public.norm_serie

function cargar() {
  const base = {};
  leer("select clave, contenido from public.base_datos").forEach(x => { base[x.clave] = x.contenido; });
  const cambios = leer("select id,tipo,hospital,area,equipo,serie,creado from public.base_cambios where estado='aprobado' order by creado,id");
  const adm = leer("select id,email,nombre,no_empleado,sucursal,zona,rol from public.perfiles where rol='admin'");
  if (adm.length !== 1) throw new Error("Se esperaba un solo perfil admin y hay " + adm.length);
  if (!base.db_a || !base.cont) throw new Error("Falta db_a o cont en base_datos");
  return { base, cambios, perfil: adm[0] };
}
module.exports = { leer, escribir, lit, norm, cargar };
