"use strict";
// Abre el index.html real en un navegador aislado, llena el formulario y captura el PDF y el
// registro que la app mandaría a la nube. Nada sale a internet: todo se responde aquí.
const fs = require("fs"), path = require("path"), { chromium } = require("playwright");
const { execFileSync } = require("child_process");
const RAIZ = path.resolve(__dirname, "../../..");

// Arturo pidió su nombre con «ING» en el PDF; el perfil de la app no se toca.
const conTitulo = n => /^ING\b/i.test(n || "") ? n : "ING " + (n || "");

// Se usa la app publicada (origin/main), no la copia de esta rama, que se queda atrás.
function appPublicada() {
  const git = (...a) => execFileSync("git", ["-C", RAIZ, ...a], { maxBuffer: 1 << 26, timeout: 30000, stdio: ["ignore", "pipe", "ignore"] });
  try { git("fetch", "-q", "origin", "main"); return git("show", "FETCH_HEAD:index.html"); }
  catch (e) { throw new Error("No pude leer la app publicada (origin/main). Reintenta; no se usa una copia vieja"); }
}

class App {
  constructor(C) { this.C = C; this.alCerrar = new WeakMap(); this.html = appPublicada(); }
  async abrir() { this.nav = await chromium.launch(); return this; }
  async cerrar() { if (this.nav) await this.nav.close(); }

  async pagina(captura, extra) {
    const { base, cambios, perfil } = this.C, exp = Math.floor(Date.now() / 1000) + 86400;
    const user = { id: perfil.id, email: perfil.email, aud: "authenticated", role: "authenticated", app_metadata: {}, user_metadata: {}, created_at: "2026-01-01T00:00:00Z" };
    const b64 = o => Buffer.from(JSON.stringify(o)).toString("base64url");
    const sesion = { access_token: `${b64({ alg: "none" })}.${b64({ sub: user.id, exp })}.local`, refresh_token: "local", token_type: "bearer", expires_in: 86400, expires_at: exp, user };
    const pf = { email: perfil.email, nombre: conTitulo(perfil.nombre), no_empleado: perfil.no_empleado, sucursal: perfil.sucursal, zona: perfil.zona || "", rol: perfil.rol || "" };
    const ls = { "nb-auth": sesion, nb_perfil: pf, nb_base: base, nb_base_t: Date.now(), nb_camb: cambios, nb_camb_t: Date.now(), ...extra };
    const ctx = await this.nav.newContext({ serviceWorkers: "block", timezoneId: "America/Mexico_City", locale: "es-MX", viewport: { width: 430, height: 900 } });
    this.alCerrar.set(ctx, () => { });
    await ctx.addInitScript(o => {
      if (location.origin !== "http://demo.test") return;
      Object.keys(o).forEach(k => localStorage.setItem(k.startsWith("rp:") ? k : "rp:" + k, JSON.stringify(o[k]))); // la app antepone "rp:"
      window.__pdf = [];
      const f = URL.createObjectURL; URL.createObjectURL = function (b) { if (b && b.type === "application/pdf") window.__pdf.push(b); return f.call(URL, b); };
    }, ls);
    await ctx.route("**/*", route => {
      const q = route.request(), u = new URL(q.url()), json = (b, status = 200) => route.fulfill({ status, contentType: "application/json", headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" }, body: JSON.stringify(b) });
      if (u.origin === "http://demo.test") return u.pathname === "/" ? route.fulfill({ contentType: "text/html; charset=utf-8", body: this.html }) : route.fulfill({ status: 404, body: "" });
      if (!u.hostname.endsWith(".supabase.co")) return route.abort();
      if (q.method() === "OPTIONS") return json({});
      const uno = /vnd\.pgrst\.object/.test(q.headers().accept || "");
      if (u.pathname === "/auth/v1/user") return json(user);
      if (u.pathname.startsWith("/auth/v1/token")) return json(sesion);
      if (u.pathname.endsWith("/rpc/es_activo")) return json(true);
      if (u.pathname.endsWith("/perfiles")) { const p = { id: perfil.id, ...pf, firma: null, favoritos: null }; return json(uno ? p : [p]); }
      if (u.pathname.endsWith("/base_datos")) return json(Object.entries(base).map(([clave, contenido]) => ({ clave, contenido })));
      if (u.pathname.endsWith("/base_cambios") && q.method() === "GET") return json(cambios.map(x => ({ ...x, estado: "aprobado" })));
      if (u.pathname.endsWith("/reportes") && q.method() === "POST") { captura(q.postDataJSON()); return json([], 201); }
      if (u.pathname.endsWith("/por_cerrar") && q.method() === "POST") { [].concat(q.postDataJSON()).forEach(x => this.alCerrar.get(ctx)(x)); return json([], 201); }
      return json([]);
    });
    const pg = await ctx.newPage(); pg.setDefaultTimeout(15000);
    await pg.goto("http://demo.test/");
    await pg.waitForFunction(() => window.rdApi && window.NBC && window.NBC.uid() && window.NB_BASE.ok);
    return { ctx, pg };
  }

  async listas() { const { ctx, pg } = await this.pagina(() => { }, {}); try { return await pg.evaluate(() => window.MPP || {}); } finally { await ctx.close(); } }

  // d: {formato, eq:[hospital,área,equipo,serie], manual, hospitalActual, v, rows}
  async generar(d) {
    const cap = [], { ctx, pg } = await this.pagina(r => cap.push(Array.isArray(r) ? r[0] : r),
      // equipo que está temporalmente en otro hospital: lo mismo que guarda «Cambiar hospital»
      d.hospitalActual ? { bio_mv: { [String(d.eq[3]).toUpperCase().replace(/\s+/g, "") + "|" + d.eq[0]]: d.hospitalActual } } : {});
    const pc = []; this.alCerrar.set(ctx, r => pc.push(r));
    const x = "#" + d.formato.toLowerCase() + "_";
    try {
      await pg.evaluate(d => { const p = d.formato.toLowerCase() + "_";
        rdApi.go(d.formato);
        const o = { v: d.v, rows: d.rows, c: {}, r: d.r || {} };
        if (!d.manual) o.hp = d.eq[0] + " · " + d.eq[2];
        if (d.mpr) o.mpr = d.mpr;
        rdApi.restore(d.formato, o);
        if (d.v[p + "ti"] !== undefined) document.getElementById(p + "ti").dispatchEvent(new Event("change", { bubbles: true }));
      }, d);
      await pg.waitForTimeout(400);
      // lo que se pidió vacío a propósito y la app rellenó con el contacto del hospital
      await pg.evaluate(v => ["a_rp", "a_cn", "d_jl", "d_cn", "b_rp", "b_jn"].forEach(k => { const e = v[k] === "" && document.getElementById(k); if (e && e.value) { e.value = ""; e.dispatchEvent(new Event("input", { bubbles: true })); } }), d.v);
      await pg.waitForTimeout(100);
      // los campos que otro script de la app pudo rellenar solo (motivo, procedimiento sugerido)
      const mal = await pg.evaluate(v => Object.keys(v).filter(k => { const e = document.getElementById(k); return !e || (e.value !== v[k] && e.value.trim() !== v[k].trim()); }).map(k => k + " = " + (document.getElementById(k) || {}).value), d.v);
      if (mal.length) throw new Error("El formulario no aceptó: " + mal.join("; "));
      const go = pg.locator(x + "go"), falta = await go.isDisabled();
      if (falta) { // solo se fuerza si el dato vacío se pidió a propósito
        const rp = d.v[d.formato.toLowerCase() + "_rp"];
        if (rp !== "") throw new Error("La app no deja generar. " + await go.textContent());
        await pg.evaluate(s => { document.querySelector(s).disabled = false; }, x + "go");
      }
      await pg.evaluate(s => document.querySelector(s).click(), x + "go");
      await pg.waitForFunction(s => document.querySelector("#rd_rev") || document.querySelector(s + "m.er"), x);
      const err = await pg.evaluate(s => document.querySelector("#rd_rev") ? "" : document.querySelector(s + "m").textContent, x);
      if (err) throw new Error(err);
      const nombre = await pg.locator("#rd_rev .rdvt small").textContent();
      const pdf = Buffer.from(await pg.evaluate(async () => { const b = new Uint8Array(await window.__pdf[0].arrayBuffer()); let s = ""; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); return btoa(s); }), "base64");
      await pg.locator("#rd_rev .rdvb .pri").click();
      for (let i = 0; i < 100 && !cap.length; i++) await pg.waitForTimeout(100);
      if (cap.length !== 1) throw new Error("La app mandó " + cap.length + " registros, se esperaba 1");
      if (!d.cerrar) return { nombre, pdf, registro: cap[0] };
      for (let i = 0; i < 100 && !pc.length; i++) await pg.waitForTimeout(100); // lo que la app sube a «Por cerrar»
      if (!pc.length) throw new Error("La app no mandó el reporte a «Por cerrar»");
      return { nombre, pdf, registro: cap[0], cerrar: { id: pc[0].id, item: pc[0].item } };
    } finally { await ctx.close(); }
  }
}
const textoPdf = f => execFileSync("pdftotext", ["-layout", f, "-"], { encoding: "utf8" });
module.exports = { App, textoPdf, RAIZ };
