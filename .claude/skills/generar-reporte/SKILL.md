---
name: generar-reporte
description: Genera reportes de servicio (Biodist, Dicipa, IMSS) en PDF igual al de la app para firmar en papel y, con el OK de Arturo, los registra en la app. Usar cuando pida un reporte, un preventivo, un correctivo, folios, o registrar servicios anteriores.
---

# Generar reportes por chat

Herramienta: `herramientas/generar-reporte/reporte.js`. Llena el formulario real de `index.html` en un navegador aislado y captura el PDF y el registro que la app mandaría.

## Flujo (un paso a la vez)
1. **Consultar** cada serie: `node reporte.js consultar SERIE`. Muestra equipo, hospital, contacto, preventivos y procedimientos usados antes.
2. **Preguntar lo que falte**: fecha real, folio, qué se hizo, refacciones, quién reporta y quién recibe. Lo que sale de otros reportes es solo propuesta: Arturo confirma.
3. **Escribir el pedido** (`pedido.json`) en la carpeta temporal, nunca en el repo.
4. `node reporte.js revisar pedido.json` y resolver todo lo que diga FALTA. Las decisiones son de Arturo.
5. `node reporte.js generar pedido.json CARPETA` (fuera del repo). Mirar el PDF, enviárselo y decirle qué preventivo se marcará y quién aparece en «Reporta» y «Recibe».
6. Él imprime y le firman en papel. **Esperar a que diga que está firmado.**
7. Pedir el OK para registrar ese lote, nombrando los folios. Solo con ese OK: `node reporte.js insertar CARPETA --ok=FOLIO,FOLIO` (sin folio se escribe `sf` y el número de reporte, por ejemplo `sf2`). Inserta y verifica.
8. Decirle qué quedó y qué preventivo se marcó. `node reporte.js verificar CARPETA` lo vuelve a comprobar.

Si cambia un dato después de generar, se genera otra vez en otra carpeta y se vuelve a imprimir.

## Pedido
Lista de objetos:
```json
[{"formato":"Biodist","serie":"SERIE","fecha":"AAAA-MM-DD","folio":"000000","tipo":"MANTENIMIENTO PREVENTIVO",
  "procedimiento":["FRASE 1","FRASE 2"],"refacciones":[["CODIGO",1,"DESCRIPCION"]]}]
```
- `formato`: Biodist, Dicipa o IMSS. `tipo`: MANTENIMIENTO PREVENTIVO, MANTENIMIENTO CORRECTIVO, INSTALACION, DESINSTALACION, CORTESIA, CAPACITACION, SEGUIMIENTO.
- Explícitos aunque vayan vacíos: `folio` (`""` = sin folio) y `refacciones` (`[]` = ninguna).
- Opcionales: `reportadoPor`, `recibe`, `motivo` (obligatorio en correctivo y seguimiento), `comentarios`, `horas` `["traslado","inicio","final","regreso"]`, `hospital` (si la serie está en varios), `hospitalActual` (equipo movido), `equipo` y `area` (con `hospital`, si la serie no está en la base), `campos` (`{"d_ct":"..."}`: otros campos del formulario).
- Si no se da `reportadoPor` o `recibe`, la app pone el contacto del hospital. Confirmar con Arturo que fue esa persona; `""` lo deja vacío para llenarlo a mano.
- IMSS (solo correctivo): en vez de `procedimiento` usa `falla`; además `horaReporte`, `fechaAtencion`, `fechaCierre`.
- `preventivo`: `"AAAA-MM"` elige el periodo que se marca o se liga. `software`: true o false, cuando la serie tiene actualización pendiente.
- `folioRepetidoOk` y `duplicadoOk`: solo si Arturo dice que la repetición es correcta.

## Preventivos
La base marca sola el pendiente más antiguo de la serie, que puede no ser el del servicio. La herramienta se detiene si el mes no coincide o si ya está marcado a mano, y pide `preventivo`. Con ese dato liga el periodo correcto y no toca otro. El lote entra completo o no entra.

## Reglas
- Solo servicios que sí se hicieron, con su fecha real (México). No inventar procedimientos, refacciones, folios, horas ni firmas.
- Nada se inserta, cambia ni borra sin el OK de Arturo para ese lote. Un OK no vale para el siguiente.
- El repo es público: no subir PDF, pedidos, lotes, nombres, teléfonos, series ni uuid.
- No probar `insertar` contra la base real; para eso están las pruebas locales.

## Pruebas
- `node pruebas/simuladas.js`: validaciones, inserción y preventivos en un Postgres local con datos inventados.
- `node pruebas/regresion.js`: regenera los reportes reales y compara el registro con el guardado (solo lee). Correrla cuando cambie `index.html`.

Estado al 22 dic 2026:
- Comparado contra reportes reales: Biodist preventivo, correctivo, cortesía, seguimiento y desinstalación; IMSS correctivo; Dicipa preventivo (solo había 2).
- Solo generación, sin reporte real con qué comparar: Biodist instalación y capacitación; Dicipa en los demás tipos.
- Pendiente: la primera inserción real con esta herramienta.
- Lo registrado así no entra en «Por cerrar» (foto de la hoja y correo de evidencias).

## Datos del proyecto «preventivos» de Arturo (21 dic 2026)
- Buscar aquí y en la app antes de preguntar; preguntar solo lo que no esté en ningún lado, de una en una.
- Preventivos: `"reportadoPor":""` y `"recibe":""` (se llenan en papel); horas solo si las da.
- Folios consecutivos: proponer el siguiente al último registrado y confirmarlo con Arturo.
- CM 250, CM 260 y CM 320 (lista aprobada por Arturo): `SE REALIZA MANTENIMIENTO PREVENTIVO CONFORME A MANUAL DE SERVICIO`, `SE REALIZAN PRUEBAS`, `EL EQUIPO QUEDA FUNCIONANDO CORRECTAMENTE`.
- XP-300, solo si se cambió el kit: `03166562001` x1 `FITTING NO. 9-A (44234608)` y `12214873001` x1 `SCS-1000 HAEMATOLOGY CALIBRATOR`; si cambió el calibrador, agregar `SE REALIZA CALIBRACIÓN`.
- Las listas y kits son un punto de partida: el PDF debe quedar con lo que de verdad se hizo.
- Ese proyecto fecha los vencidos con el último día hábil de su mes. Aquí NO: va el día real, o esa fecha con nota de que el reporte se elaboró después.

## Flujo aprobado por Arturo (simulado con datos inventados, 21 dic 2026)
1. Arturo dice el hospital (él decide cuál y en qué orden; no proponerlo). Mostrar la lista corta: equipo, serie, mes que le tocaba, fecha y folio.
2. Preguntar **equipo por equipo, en una tarjeta (AskUserQuestion)** y solo lo que falte; si no falta nada, no preguntar.
   - Con kit: sí completo / solo una parte / no se cambió / omitir. Sin confirmar, no se pone.
   - Vencido: «sé el día» (sin nota) / «no sé el día» (último día hábil del mes con la nota) / «se hace hoy» / «aún no se hace».
3. Generar y enviar los PDF en un solo archivo, y preguntar en tarjeta si están bien.
4. Firman en papel. Solo con «ya están firmados, regístralos» y su OK del lote se insertan y se verifican.
- La fecha de hoy es la de México (`TZ=America/Mexico_City date +%F`), no la del contenedor.
- El nombre sale con «ING» al inicio en el PDF; lo pone la herramienta, sin cambiar el perfil de la app.

## Actualización de software EXIAS E1 (plantilla dictada por Arturo)
- `tipo` SEGUIMIENTO, `motivo` ACTUALIZACIÓN DE SOFTWARE, `software`: true, sin refacciones, fecha = día en que se hizo.
- Procedimiento: `SE REALIZA ACTUALIZACIÓN DE SOFTWARE`, `SE INICIALIZA EL ANALIZADOR`, `SE REALIZAN PRUEBAS`, `EL EQUIPO QUEDA FUNCIONANDO CORRECTAMENTE`.
- Es un reporte aparte del preventivo, con su propio folio. En la tarjeta del EXIAS preguntar si se hizo preventivo, actualización o ambos.
- Un pendiente de software sin serie en `claves` no se puede ligar por serie: avisar a Arturo.
