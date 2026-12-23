"use strict";
// Arma el SQL de un lote. Es un solo bloque: o entra todo y marca lo esperado, o no cambia nada.
const { lit } = require("./base");
const COL = ["id", "tecnico", "formato", "folio", "serie", "equipo", "hospital", "tipo_servicio", "fecha", "version_formato", "datos"];

function sqlLote(items) {
  const L = [];
  for (const it of items) {
    const g = it.registro, id = lit(g.id), quien = `${it.n} (folio ${g.folio || "s/f"})`, falla = t => `raise exception ${lit(`LOTE CANCELADO, reporte ${quien}: ${t}`.replace(/%/g, "%%"))};`;
    L.push(`-- ${quien}`.replace(/[\r\n]/g, " "));
    L.push(`if exists (select 1 from public.reportes where id=${id}) then ${falla("ya estaba registrado")} end if;`);
    if (g.folio && !it.folioRepetidoOk) L.push(`if exists (select 1 from public.reportes where borrado is null and trim(folio)=${lit(g.folio)}) then ${falla("el folio ya existe")} end if;`);
    const m = it.marca, previa = m && m.tipo === "prev" && !m.auto;
    // Ligar antes de insertar: el disparador no marca otro periodo si el reporte ya tiene preventivo.
    if (previa && m.accion === "ligar") L.push(`update public.preventivos set reporte_id=${id}, actualizado=now() where id=${lit(m.id)} and reporte_id is null and hecho_fecha=${lit(m.hechoAntes)};`, `if not found then ${falla("el preventivo ya cambió")} end if;`);
    if (previa && m.accion === "marcar") L.push(`update public.preventivos set hecho_fecha=${lit(g.fecha)}, hecho_por=${lit(g.tecnico)}, reporte_id=${id}, origen='reporte', actualizado=now() where id=${lit(m.id)} and reporte_id is null and hecho_fecha is null;`, `if not found then ${falla("el preventivo ya cambió")} end if;`);
    L.push(`insert into public.reportes (${COL.join(",")}) values (${COL.map(c => c === "datos" ? lit(JSON.stringify(g.datos)) + "::jsonb" : lit(g[c])).join(",")});`);
    if (m && m.tipo === "software") L.push(`update public.preventivos set hecho_fecha=${lit(g.fecha)}, hecho_por=${lit(g.tecnico)}, reporte_id=${id}, origen='reporte', actualizado=now() where id=${lit(m.id)} and tipo='software' and hecho_fecha is null;`);
    if (it.cerrar) L.push(`insert into public.por_cerrar (id,tecnico,item) values (${lit(it.cerrar.id)},${lit(g.tecnico)},${lit(JSON.stringify(it.cerrar.item))}::jsonb);`);
    L.push(`if (select coalesce(string_agg(id,',' order by id),'') from public.preventivos where reporte_id=${id}) <> ${lit(m ? m.id : "")} then ${falla("se marcaría un preventivo distinto al esperado")} end if;`);
  }
  const cuerpo = L.join("\n"); let tag = "lote"; while (cuerpo.includes(`$${tag}$`)) tag += "x";
  return `do $${tag}$ begin\n${cuerpo}\nend $${tag}$;`;
}
const sqlVerificar = items => `with c(rid,cid) as (values ${items.map(i => `(${lit(i.registro.id)},${lit(i.cerrar ? i.cerrar.id : "")})`).join(",")}) select r.id,r.folio,r.formato,r.serie,r.equipo,r.hospital,r.tipo_servicio,r.fecha,r.tecnico,r.datos,p.id prev_id,p.mes prev_mes,p.hecho_fecha prev_fecha,pc.id pc_id,pc.item pc_item,pc.tecnico pc_tecnico from public.reportes r join c on c.rid=r.id::text left join public.por_cerrar pc on pc.id=c.cid left join public.preventivos p on p.reporte_id=r.id where r.id in (${items.map(i => lit(i.registro.id)).join(",")}) and r.borrado is null`;

const canon = o => Array.isArray(o) ? o.map(canon) : o && typeof o === "object" ? Object.fromEntries(Object.keys(o).sort().map(k => [k, canon(o[k])])) : o;
function comprobar(items, filas) {
  const mal = [];
  for (const it of items) {
    const g = it.registro, f = filas.filter(x => x.id === g.id), q = `Reporte ${it.n} (folio ${g.folio || "s/f"})`;
    if (f.length !== 1) { mal.push(`${q}: se esperaba 1 registro y hay ${f.length}`); continue; }
    for (const c of COL) { const a = c === "datos" ? JSON.stringify(canon(f[0].datos)) : String(f[0][c] ?? ""), b = c === "datos" ? JSON.stringify(canon(g.datos)) : String(g[c] ?? ""); if (c !== "version_formato" && a !== b) mal.push(`${q}: no coincide ${c}`); }
    if (it.cerrar && (f[0].pc_id !== it.cerrar.id || f[0].pc_tecnico !== g.tecnico)) mal.push(`${q}: no está en «Por cerrar»`);
    if ((f[0].prev_id || null) !== (it.marca ? it.marca.id : null)) mal.push(`${q}: el preventivo ligado no es el esperado`);
  }
  return mal;
}
module.exports = { sqlLote, sqlVerificar, comprobar };
