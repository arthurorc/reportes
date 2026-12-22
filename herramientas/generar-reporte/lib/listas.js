"use strict";
// Lo que la app no trae: listas aprobadas por Arturo y equipos cuyo kit se debe preguntar.
const CM = ["SE REALIZA MANTENIMIENTO PREVENTIVO CONFORME A MANUAL DE SERVICIO", "SE REALIZAN PRUEBAS", "EL EQUIPO QUEDA FUNCIONANDO CORRECTAMENTE"];
// Arturo usa la lista del CM 320 para estos modelos (confirmado el 22 dic 2026).
const PROPIAS = Object.fromEntries(["CM250", "CM260", "CM320", "VITEK2COMPACT", "VITEKCOMPACTPRO", "VITEK2XL", "BACTALERT3D", "BACTALERT3D120", "VIDASKUBE", "STARMAX", "ACLTOP350", "COBASE411"].map(k => [k, CM]));
// El calendario y la app nombran distinto el mismo modelo.
const ALIAS = { COBASC303: "COBASPUREC303" };
const SOFTWARE = ["SE REALIZA ACTUALIZACIÓN DE SOFTWARE", "SE INICIALIZA EL ANALIZADOR", "SE REALIZAN PRUEBAS", "EL EQUIPO QUEDA FUNCIONANDO CORRECTAMENTE"];
module.exports = { PROPIAS, SOFTWARE, ALIAS };
