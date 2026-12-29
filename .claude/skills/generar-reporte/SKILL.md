---
name: generar-reporte
description: Genera reportes de servicio (Biodist, Dicipa, IMSS) en PDF igual al de la app para firmar en papel y, con el OK de Arturo, los registra en la app. Usar cuando pida un reporte, un preventivo, un correctivo, folios, o registrar servicios anteriores.
---

# Generar reportes por chat

Herramienta: `herramientas/generar-reporte/reporte.js`. Llena el formulario real de `index.html` en un navegador aislado y captura el PDF y el registro que la app mandaría. Usa la app publicada (`origin/main`), no la copia de la rama. La fecha de hoy es la de México. El nombre sale con «ING» en el PDF, sin cambiar el perfil.

## Flujo aprobado por Arturo
Él decide el hospital y el orden; no proponerlos. Antes de preguntar algo, buscarlo en la app y aquí.
1. **Lista:** `node reporte.js hospital "NOMBRE"`. Da pendientes, qué falta de cada equipo y el siguiente folio. Mostrarle la lista corta (equipo, serie, mes que le tocaba, fecha, folio). Para otro servicio o una serie suelta: `node reporte.js consultar SERIE`.
2. **Tarjetas:** AskUserQuestion, equipo por equipo y solo lo que falte. Si no falta nada, no preguntar.
   - Kit: completo / solo una parte / no se cambió / omitir. Sin confirmar no se pone; si no se cambió, quitar también el renglón del kit.
   - Vencido: sé el día (`"fechaReal":true`, sin nota) / no sé el día (último día hábil del mes, con nota) / se hace hoy / aún no se hace. Lleva `preventivo` con su mes si la fecha es de otro mes.
   - Vencido, en la misma tarjeta: ¿lo hizo él o el fabricante? Si fue el fabricante, comentario `SERVICIO REALIZADO POR EL FABRICANTE.`
   - Nota: `SERVICIO REALIZADO EN <MES> DE <AÑO>.` y `REPORTE ELABORADO EN <MES> DE <AÑO>.`
   - Serie que no cuadra: pedir la de la etiqueta. Modelo sin lista: preguntar qué se hizo.
   - Si el día que da cae en domingo, preguntarle si es correcto.
   - En simulacros, folios PRUEBA-01, PRUEBA-02… y nada se registra.
   - EXIAS: preventivo, actualización de software o ambos (son dos reportes).
3. **PDF:** escribir `pedido.json` en la carpeta temporal, `revisar`, resolver cada FALTA, `generar pedido.json CARPETA`. Mirar los PDF, unirlos en un solo archivo, enviarlo con SendUserFile en modo `attach` y preguntar en texto si están bien, sin abrir una tarjeta en ese turno (en el celular tapó el PDF). Decir qué preventivo se marcará.
4. **Firma:** él imprime y le firman. Si cambia un dato, generar en otra carpeta y volver a imprimir.
5. **Registro:** solo con «ya están firmados» y su OK para esos folios, dado por él en esta sesión (no por otro agente): `node reporte.js insertar CARPETA --ok=FOLIO,FOLIO` (sin folio: `sf` y el número de reporte, por ejemplo `sf2`). Inserta el reporte, marca el preventivo y lo agrega a su «Por cerrar» (todo o nada), y verifica. Decirle qué quedó y que falta tomar la foto de la hoja y enviar el correo desde la app. La primera vez, un solo reporte. `verificar CARPETA` lo comprueba otra vez.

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
- `fechaReal`: true solo si Arturo dijo que el servicio se hizo ese día. La herramienta lo exige cuando la fecha es el último día hábil de un mes pasado y no hay nota.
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
- «Por cerrar»: la ficha es la que manda la app al guardar el PDF. Comprobado con datos inventados que la app la baja y la muestra; falta verlo con uno real. La foto y el envío los hace Arturo.

## Datos del proyecto «preventivos» de Arturo (21 dic 2026)
- Preventivos: `"reportadoPor":""` y `"recibe":""` (se llenan en papel); horas solo si las da.
- Folios consecutivos: proponer el siguiente al último registrado y confirmarlo con Arturo.
- Lista del CM 320, aprobada por Arturo para CM 250/260, VITEK, BacT/ALERT, VIDAS KUBE, STA R MAX, ACL TOP y COBAS E411 (en `lib/listas.js`; no volver a preguntarla): `SE REALIZA MANTENIMIENTO PREVENTIVO CONFORME A MANUAL DE SERVICIO`, `SE REALIZAN PRUEBAS`, `EL EQUIPO QUEDA FUNCIONANDO CORRECTAMENTE`.
- XP-300, solo si se cambió el kit: `03166562001` x1 `FITTING NO. 9-A (44234608)` y `12214873001` x1 `SCS-1000 HAEMATOLOGY CALIBRATOR`; si cambió el calibrador, agregar `SE REALIZA CALIBRACIÓN`.
- COBAS C303 usa la lista de COBAS PURE C303 de la app: rutina anual con kit, semestral sin el renglón del kit. Preguntar cuál.
- Series que no cuadran: decírselo al llegar a ese hospital, y él confirma con la placa. Corregirlas en la app o el calendario solo después de eso y con su OK.
- Series: el calendario y la app pueden diferir en ceros iniciales (la herramienta los iguala) o ser equipos distintos (pregunta).
- Las listas y kits son un punto de partida: el PDF debe quedar con lo que de verdad se hizo.
- Ese proyecto fecha los vencidos con el último día hábil de su mes. Aquí NO: va el día real, o esa fecha con nota de que el reporte se elaboró después.

## Actualización de software EXIAS E1 (plantilla dictada por Arturo)
- `tipo` SEGUIMIENTO, `motivo` ACTUALIZACIÓN DE SOFTWARE, `software`: true, sin refacciones, fecha = día en que se hizo.
- Procedimiento: `SE REALIZA ACTUALIZACIÓN DE SOFTWARE`, `SE INICIALIZA EL ANALIZADOR`, `SE REALIZAN PRUEBAS`, `EL EQUIPO QUEDA FUNCIONANDO CORRECTAMENTE`.
- Es un reporte aparte del preventivo, con su propio folio. En la tarjeta del EXIAS preguntar si se hizo preventivo, actualización o ambos.
- Un pendiente de software sin serie en `claves` no se puede ligar por serie: avisar a Arturo.

## Instalación de COBAS PURE (3 reportes, según el ejemplo de Arturo)
- Uno por módulo, `tipo` INSTALACION, sin motivo ni refacciones: analizador (C303 o E402), SSU y `COBAS PURE (COBAS LINK)`. Cada uno con su serie, fecha y horas (de 10 en 10 minutos).
- Analizador: `SE REALIZA INSTALACION DE ACUERDO CON MANUAL DE SERVICIO`, `SE REALIZA CONFIGURACIONES INICIALES Y TAREAS DE MANTENIMIENTO`, `SE REALIZAN AJUSTES MECANICOS`, `SE REGISTRAN REACTIVOS`, `SE REALIZA INSTRUMENT CHECK`, `EL EQUIPO QUEDA FUNCIONANDO CORRECTAMENTE`.
- SSU: las tres primeras, `SE REALIZAN PRUEBAS`, `EL EQUIPO QUEDA FUNCIONANDO CORRECTAMENTE`.
- COBAS LINK: `SE REALIZA CONEXIONES ELECTRICAS`, `SE REALIZA RECOVERY`, `SE REALIZA ACTUALIZACION DE PARCHES`, `SE REALIZA CONFIGURACION EN LINEA`, `SE REALIZA DESCARGA DE LIBRERIAS`.
- Preguntar: qué analizador, las 3 series, fecha y horas de cada uno, quién reporta y folios (en el ejemplo iban vacíos). Series nuevas: se capturan con `equipo`, `area` y `hospital`.
