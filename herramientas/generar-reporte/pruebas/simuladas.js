"use strict";
// Pruebas con datos inventados en un Postgres local desechable. De la base real solo LEE la definición de los disparadores.
const fs = require("fs"), os = require("os"), path = require("path"), assert = require("assert"), { execFileSync } = require("child_process");
const base = require("../lib/base"), real = base.leer;
const BIN = "/usr/lib/postgresql/16/bin/", dir = fs.mkdtempSync(path.join(os.tmpdir(), "pgrep-")), PG = ["-h", dir, "-p", "5499", "-U", "postgres", "-d", "postgres"];
const soy = process.getuid() === 0 ? ["runuser", "-u", "postgres", "--"] : [];
const como = (...a) => { const c = [...soy, ...a]; return execFileSync(c[0], c.slice(1), { encoding: "utf8", stdio: ["pipe", "pipe", "pipe"], cwd: "/" }); };
const psql = q => execFileSync("psql", [...PG, "-qAt", "-v", "ON_ERROR_STOP=1", "-f", "-"], { input: q, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"] });
base.leer = q => JSON.parse(psql(`select coalesce(json_agg(x),'[]') from (${q}) x`));

base.escribir = q => { psql(q); return []; };

const T = "11111111-1111-1111-1111-111111111111", uid = n => "22222222-2222-2222-2222-" + String(n).padStart(12, "0");
const sal = fs.mkdtempSync(path.join(os.tmpdir(), "loterep-")), pruebas = []; const prueba = (n, f) => pruebas.push([n, f]);
const limpia = () => psql("truncate public.reportes, public.preventivos, public.prev_bitacora, public.por_cerrar");
const prev = (id, serie, mes, o = {}) => psql(`insert into public.preventivos(id,serie,claves,periodo,mes,hecho_fecha,origen,tipo,hecho_por) values ('${id}','${serie}',array['${base.norm(serie)}'],${o.per || 1},'${mes}',${base.lit(o.hecho)},${base.lit(o.origen)},'${o.tipo || "prev"}',${o.hecho ? `'${T}'` : "null"})`);
const est = id => base.leer(`select hecho_fecha,reporte_id,origen,hecho_email from public.preventivos where id='${id}'`)[0];

(async () => {
  const defs = real("select pg_get_functiondef(p.oid) d from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and proname in ('marcar_preventivo','norm_serie','prev_poner_email','prev_registrar')").map(x => x.d);
  assert.strictEqual(defs.length, 4);
  if (soy.length) execFileSync("chown", ["postgres", dir]);
  try {
    como(BIN + "initdb", "-D", dir + "/d", "-A", "trust", "-U", "postgres"); como(BIN + "pg_ctl", "-D", dir + "/d", "-o", `-p 5499 -k ${dir} -c listen_addresses=''`, "-l", dir + "/log", "-w", "start");
    psql(`create schema auth; create function auth.jwt() returns jsonb language sql as $$ select null::jsonb $$;
      create table public.perfiles(id uuid primary key,email text); insert into public.perfiles values ('${T}','prueba@ejemplo.test');
      create table public.reportes(id uuid primary key,tecnico uuid not null,formato text not null check (formato in ('A','B','D')),folio text,serie text,equipo text,hospital text,tipo_servicio text,fecha date,version_formato text not null,datos jsonb not null,creado timestamptz not null default now(),actualizado timestamptz not null default now(),borrado timestamptz);
      create table public.preventivos(id text primary key,serie text,hospital text,equipo text,claves text[] not null default '{}',periodo smallint not null,mes text,hecho_fecha date,hecho_por uuid,reporte_id uuid,origen text,actualizado timestamptz not null default now(),tipo text not null default 'prev',hecho_email text);
      create table public.por_cerrar(id text primary key,tecnico uuid not null,item jsonb not null,creado timestamptz not null default now(),actualizado timestamptz not null default now(),cerrado timestamptz,motivo text);
      create table public.prev_bitacora(n bigserial,llave text,accion text,antes jsonb,despues jsonb,quien text,cuando timestamptz default now());
      ${defs.join(";\n")};
      create trigger a after insert or update on public.reportes for each row execute function public.marcar_preventivo();
      create trigger b before update on public.preventivos for each row execute function public.prev_poner_email();
      create trigger c after update on public.preventivos for each row execute function public.prev_registrar();`);
    const { preparar } = require("../lib/pedido"), { sqlLote, sqlVerificar, comprobar } = require("../lib/registro");
    const H = "HOSPITAL DE PRUEBA", C = { base: { db_a: { h: { [H]: ["CALLE 1", "CIUDAD", "00000"], "HOSPITAL DOS": ["", "", ""] }, e: [[H, "LAB", "EQUIPO X", "AB-100"], [H, "LAB", "EQUIPO Y", "AB-200"], ["HOSPITAL DOS", "LAB", "EQUIPO Y", "AB-200"]] }, db_b: { h: {}, e: [[H, "LAB", "EQUIPO X", "AB-100"]] }, db_d: { h: {}, e: [] }, cont: {} } };
    const P = o => ({ formato: "Biodist", serie: "AB-100", fecha: "2026-09-10", folio: "F1", tipo: "MANTENIMIENTO PREVENTIVO", procedimiento: ["HIZO ALGO"], refacciones: [], ...o });
    const item = (r, i = 1) => ({ n: r.n, marca: r.marca || null, registro: { id: uid(i), tecnico: T, formato: r.formato, folio: r.folio, serie: r.eq[3], equipo: r.eq[2], hospital: r.eq[0], tipo_servicio: r.tipo, fecha: r.fecha, version_formato: 1, datos: { v: { a_pr: "IT'S 100% $lote$ \\ ñ\nb" }, rows: [] } } });
    const err = (o, re) => { const [r] = preparar([P(o)], C); assert.match(r.errores.join("\n"), re); };
    const mete = R => { R.forEach(r => assert.deepStrictEqual(r.errores, [])); const I = R.map((r, i) => item(r, i + 1)); psql(sqlLote(I)); assert.deepStrictEqual(comprobar(I, base.leer(sqlVerificar(I))), []); return I; };

    prueba("pide lo que falta y rechaza lo inválido", () => {
      err({ serie: "ZZ9" }, /No encontré/); err({ serie: "AB-10" }, /parecidas: AB-100/); err({ serie: "AB-200" }, /varios lugares/); err({ fecha: "2099-01-01" }, /futura/); err({ fecha: "2026-02-30" }, /Falta la fecha/);
      err({ folio: undefined }, /Falta el folio/); err({ procedimiento: "" }, /procedimiento/); err({ refacciones: undefined }, /refacciones/); err({ tipo: "OTRO" }, /tipo/); err({ tipo: "SEGUIMIENTO" }, /motivo/); err({ prosedimiento: 1 }, /desconocido/);
      err({ formato: "IMSS" }, /solo sirve para correctivos/); err({ formato: "IMSS", tipo: undefined, procedimiento: undefined, refacciones: undefined }, /falla[\s\S]*fechaAtencion/); err({ refacciones: Array(7).fill(["1", 1, "a"]) }, /Caben 6/); err({ equipo: "EQUIPO Y" }, /está en la base como/); });
    prueba("folio repetido en la base y en el lote", () => {
      psql(`insert into public.reportes(id,tecnico,formato,folio,serie,tipo_servicio,fecha,version_formato,datos) values ('${uid(99)}','${T}','A','F1','OTRA','CORTESIA','2026-01-01','1','{}')`);
      err({}, /ya está en la app/); assert.match(preparar([P({ folio: "G" }), P({ folio: "G", fecha: "2026-08-01" })], C)[0].errores.join(), /se repite/); });
    prueba("mismo equipo y tipo en fechas cercanas", () => { mete(preparar([P({ folio: "F1" })], C)); err({ folio: "F2", fecha: "2026-09-12" }, /Ya hay un reporte/); });
    prueba("marca el periodo del mes sin intervención", () => { prev("p9", "AB-100", "2026-09"); prev("p12", "AB-100", "2026-12", { per: 2 }); const I = mete(preparar([P()], C)); assert.strictEqual(est("p9").reporte_id, I[0].registro.id); assert.strictEqual(est("p9").hecho_email, "prueba@ejemplo.test"); assert.strictEqual(est("p12").hecho_fecha, null); });
    prueba("si la base marcaría otro mes, se detiene; con el mes indicado liga el correcto", () => {
      prev("p7", "AB-100", "2026-07"); prev("p9", "AB-100", "2026-09", { per: 2 }); err({}, /marcaría 2026-07/);
      mete(preparar([P({ preventivo: "2026-09" })], C)); assert.strictEqual(est("p9").hecho_fecha, "2026-09-10"); assert.strictEqual(est("p7").hecho_fecha, null); });
    prueba("marcado a mano: se detiene; al ligarlo no toca otro periodo", () => {
      prev("p9", "AB-100", "2026-09", { hecho: "2026-09-08", origen: "manual" }); prev("p10", "AB-100", "2026-10", { per: 2 }); err({}, /marcado a mano/);
      const I = mete(preparar([P({ preventivo: "2026-09" })], C)); assert.deepStrictEqual([est("p9").reporte_id, est("p9").hecho_fecha, est("p9").origen], [I[0].registro.id, "2026-09-08", "manual"]); assert.strictEqual(est("p10").hecho_fecha, null); });
    prueba("dos preventivos de la misma serie en un lote", () => { prev("p7", "AB-100", "2026-07"); prev("p9", "AB-100", "2026-09", { per: 2 }); mete(preparar([P({ folio: "A", fecha: "2026-07-05" }), P({ folio: "B" })], C)); assert.deepStrictEqual([est("p7").hecho_fecha, est("p9").hecho_fecha], ["2026-07-05", "2026-09-10"]); });
    prueba("todo o nada: si algo cambió después de generar, no entra ninguno", () => {
      prev("p9", "AB-100", "2026-09"); const R = preparar([P({ tipo: "CORTESIA", folio: "A" }), P({ folio: "B" })], C), I = R.map((r, i) => item(r, i + 1));
      psql("update public.preventivos set hecho_fecha='2026-09-01' where id='p9'"); assert.throws(() => psql(sqlLote(I)), /LOTE CANCELADO/); assert.strictEqual(base.leer("select count(*) n from public.reportes")[0].n, 0); });
    prueba("entra a «Por cerrar» junto con el reporte, y si falla no queda ninguno", () => {
      const R = preparar([P({ folio: "A" }), P({ folio: "B", tipo: "CORTESIA" })], C), I = R.map((r, i) => ({ ...item(r, i + 1), cerrar: { id: "pc" + i, item: { id: "pc" + i, folio: r.folio, s: "AB-100", h: "O'HARA \"X\"\nY" } } })), n = () => base.leer("select (select count(*) from public.reportes) r,(select count(*) from public.por_cerrar) c")[0];
      psql("insert into public.por_cerrar(id,tecnico,item) values ('pc1','" + T + "','{}')"); assert.throws(() => psql(sqlLote(I)), /por_cerrar/); assert.deepStrictEqual(n(), { r: 0, c: 1 });
      psql("truncate public.por_cerrar"); psql(sqlLote(I)); assert.deepStrictEqual(n(), { r: 2, c: 2 }); assert.deepStrictEqual(comprobar(I, base.leer(sqlVerificar(I))), []);
      assert.deepStrictEqual(base.leer("select item,tecnico,cerrado from public.por_cerrar where id='pc0'")[0], { item: I[0].cerrar.item, tecnico: T, cerrado: null });
      psql("delete from public.por_cerrar where id='pc0'"); assert.match(comprobar(I, base.leer(sqlVerificar(I))).join(), /Por cerrar/); });
    prueba("insertar dos veces no duplica", () => { const I = mete(preparar([P()], C)); assert.throws(() => psql(sqlLote(I)), /ya estaba registrado/); });
    prueba("borrar el reporte regresa el preventivo a pendiente", () => { prev("p9", "AB-100", "2026-09"); const I = mete(preparar([P({ preventivo: "2026-09" })], C)); psql(`update public.reportes set borrado=now() where id='${I[0].registro.id}'`); assert.strictEqual(est("p9").hecho_fecha, null); });
    prueba("correctivo no marca preventivos", () => { prev("p9", "AB-100", "2026-09"); mete(preparar([P({ tipo: "MANTENIMIENTO CORRECTIVO", motivo: "X" })], C)); assert.strictEqual(est("p9").hecho_fecha, null); });
    prueba("actualización de software: pregunta, y liga solo si se confirma", () => { prev("s", "AB-100", "2026-09", { tipo: "software" }); err({ tipo: "SEGUIMIENTO", motivo: "X" }, /actualización de software/);
      mete(preparar([P({ tipo: "SEGUIMIENTO", motivo: "X", software: false, folio: "A" })], C)); assert.strictEqual(est("s").hecho_fecha, null); psql("truncate public.reportes"); mete(preparar([P({ tipo: "CORTESIA", software: true })], C)); assert.strictEqual(est("s").hecho_fecha, "2026-09-10"); });
    prueba("serie con y sin ceros iniciales es el mismo equipo", () => {
      const D = { base: { ...C.base, db_a: { ...C.base.db_a, e: [[H, "LAB", "EQUIPO Z", "3474"]] } } }; prev("z", "03474", "2026-09"); psql("update public.preventivos set claves=array['03474','3474'] where id='z'");
      const R = preparar([P({ serie: "03474" })], D); assert.strictEqual(R[0].eq[3], "3474"); mete(R); assert.strictEqual(est("z").hecho_fecha, "2026-09-10");
      assert.match(preparar([P({ serie: "003474", folio: "F2" })], D)[0].errores.join(), /Ya hay un reporte/); });
    prueba("último día hábil de un mes pasado: exige día confirmado o la nota", () => {
      const { ultimoHabil } = require("../lib/pedido"); assert.deepStrictEqual(["2026-09", "2026-10", "2026-05", "2026-02"].map(ultimoHabil), ["2026-09-30", "2026-10-30", "2026-05-29", "2026-02-27"]);
      const o = { fecha: "2026-09-30" }; err(o, /fechaReal/); err({ ...o, comentarios: "OTRA COSA" }, /fechaReal/);
      for (const x of [{ fechaReal: true }, { comentarios: "REPORTE ELABORADO EN DICIEMBRE DE 2026" }, { fecha: "2026-09-18" }]) assert.deepStrictEqual(preparar([P({ ...o, ...x })], C)[0].errores, []); });
    prueba("lista por hospital: dice qué falta y avisa si no es suyo o la serie no cuadra", () => {
      const { buscar } = require("../lib/hospital"), D = { ...C, perfil: { id: T, email: "yo@x.test" } }; psql("alter table public.preventivos add column if not exists area text, add column if not exists ing text, add column if not exists email text");
      prev("a", "AB-100", "2026-09"); prev("b", "ZZ-1", "2026-10"); prev("c", "AB-200", "2026-11"); psql(`update public.preventivos set hospital='${H}',equipo='EQUIPO X',email='yo@x.test',ing='Yo'; update public.preventivos set email='otro@x.test',ing='Otro' where id='b'; update public.preventivos set equipo='SIN LISTA' where id='c'`);
      const r = buscar("prueba", D, { EQUIPOX: ["SE CAMBIA KIT"] }, "2026-10-15"); assert.strictEqual(r.filas.length, 2); const [x, y] = r.filas;
      assert.match(x.falta.join(), /kit[\s\S]*2026-09-30/); assert.deepStrictEqual(x.avisos, []); assert.match(y.falta.join(), /etiqueta \(la app tiene AB-100\)/); assert.match(y.avisos.join(), /Otro/);
      assert.match(buscar("prueba", D, {}, "2026-11-05").filas[2].falta.join(), /sin lista/); assert.deepStrictEqual(buscar("nada", D, {}).hospitales, []); });
    prueba("insertar exige el OK de los folios exactos (contra la base local)", async () => {
      const { main } = require("../reporte"), av = process.argv, log = console.log, I = preparar([P({ folio: "A" }), P({ folio: "B", tipo: "CORTESIA" })], C).map((r, i) => item(r, i + 1));
      fs.writeFileSync(path.join(sal, "lote.json"), JSON.stringify(I)); const corre = async (...x) => { process.argv = ["", "", "insertar", sal, ...x]; console.log = () => { }; try { return await main(); } finally { process.argv = av; console.log = log; } };
      const n = () => base.leer("select count(*) n from public.reportes")[0].n;
      for (const x of [[], ["--ok=A"], ["--ok=A,B,C"]]) await assert.rejects(corre(...x), /Falta el OK/); assert.strictEqual(n(), 0); assert.strictEqual(await corre("--ok=B,A"), 0); assert.strictEqual(n(), 2); });

    let mal = 0; for (const [n, f] of pruebas) { limpia(); try { await f(); console.log("bien  " + n); } catch (e) { mal++; console.log("MAL   " + n + "\n      " + String(e.stderr || e.message).slice(0, 700)); } }
    console.log(`${pruebas.length - mal} de ${pruebas.length} pruebas bien`); process.exitCode = mal ? 1 : 0;
  } finally { try { como(BIN + "pg_ctl", "-D", dir + "/d", "-m", "immediate", "stop"); } catch (e) { } fs.rmSync(dir, { recursive: true, force: true }); fs.rmSync(sal, { recursive: true, force: true }); }
})().catch(e => { console.error(String(e.stderr || "") + e.stack); process.exitCode = 1; });
