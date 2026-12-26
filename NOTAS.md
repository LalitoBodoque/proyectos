# Notas del sistema del tablero Proyectos

Para el chat que cambie el tablero o aplique el buzón. Se mudó del artifact de Claude a esta app el 13 dic 2026.

## Piezas

1. **App** (este repo, `LalitoBodoque/proyectos`). Se ve en https://lalitobodoque.github.io/proyectos/ y se instala en cel y PC.
   - `index.html`: todo (estilos, armado, búsqueda, favoritos, buzón, red). Sin librerías.
   - `sw.js`: guarda la app en el aparato. **Cada cambio en el repo sube `VERSION`** (`proyectos-v2`, `-v3`...). La versión nueva se baja sola y entra la siguiente vez que Lalo abre la app.
   - `manifest.json` e iconos (`icono-192.png`, `icono-512.png`, `icono-maskable-512.png`, `apple-touch-icon.png`).
   - `iconos/`: copia exacta del icono de 192 px de cada app de Lalo (desde `proyectos-v7`).
   - `sistema/vigilante.gs`: copia del código vigente del vigilante.
2. **Vigilante**: proyecto de Apps Script "Vigilante tablero" en lalitobodoque@gmail.com. App web (Ejecutar como: Yo; acceso: Cualquiera). URL: https://script.google.com/macros/s/AKfycbzqrXXU16i-ejgVkZWKuEHHaNjfrl-Tq7OYTL_E2wjF2Why6GsZiaCW3T3Vltn9BTkWiw/exec . Disparador cada hora (`vigilar`). Propiedades del script: `CLAVE`, `TELEGRAM_TOKEN`, `TELEGRAM_CHAT_ID`, `TRELLO_KEY`, `TRELLO_TOKEN`; además guarda solo `TRELLO_HUELLA` y `TRELLO_OK`. Función `probar()` para revisar propiedades, pestañas y Trello desde el editor.
3. **Hoja "Tablero Proyectos"** (`1stP4imrB4z7u-l4zhNHvcdcrVO9tESzjXxwdKGg4ej0`). Todo es texto (formato @). Fechas en ISO UTC.
   - `Proyectos Claude`: A id, B nombre, C url, D actualizado. La llena el vigilante con lo que manda Tampermonkey.
   - `Sync`: fila 2 tampermonkey, fila 3 tarea. B ultima_ok, C ultimo_error, D mensaje, E avisado_error, F avisado_viejo.
   - `Artifacts`: A id, B titulo, C url, D actualizado. La llena la tarea de las 4:40.
   - `Trello`: A clave (shortLink), B nombre, C url, D espacio, E grupo, F ultima (día aaaa-mm-dd), G imagen (fondo del tablero, tamaño chico; vacía si es color liso o degradado; desde el vigilante versión 3). Copia de la última lectura buena de Trello; si Trello falla, la foto usa esta.
   - `Tarjetas`: A clave, B fav (TRUE/FALSE), C fav_en, D usos, E ultimo, F etiquetas (separadas por coma). Claves: `app-<x>`, `art-<id>`, `proy-<id>`, `trello-<shortLink>`. Lalo puede editar etiquetas aquí a mano.
   - `Buzón`: A id, B creado, C texto, D estado (pendiente o hecho), E nota.
4. **Tampermonkey** "Proyectos de Claude -> DEP 3.0" en el Chrome de la PC: manda los proyectos al vigilante. No se tocó en la mudanza. Su código trae la clave, así que **no va en este repo** (público). Respaldo: la sincronización de Tampermonkey con Google Drive y el archivo privado "Tampermonkey - Proyectos de Claude al vigilante.txt" en el Drive de Lalo (id 1je2Z_qT6XGrW3Z108ZnBk7NvnHVFVMrq).
5. **Tarea programada** "Sincronizar tablero Proyectos" (`trig_01YDCbMV3S8smGBBrVSpw5Ko`), diario 4:40 am America/Mexico_City: escribe los artifacts en la pestaña `Artifacts` y su estado en `Sync` fila 3. Tope reportado: 3 corridas de tareas al día; no lances tareas a mano.

El artifact viejo "Proyectos" (bcbdecd5-...) se borró el 13 dic 2026 a pedido de Lalo, ya con la app funcionando.

Hoja vieja: el DEP 3.0 (`1CL6RYyW0V0MCGk7Xf6ASw2FyuF9Qi6V6ZHnfN_0UEzY`) ya no se usa para el tablero; sus pestañas `Proyectos Claude` y `Sync` quedaron de respaldo.

## Cómo funciona

- **Foto**: la app guarda en el aparato (localStorage `proyectos_foto`) los datos de la última respuesta del vigilante. Al abrir, dibuja la foto al instante (sin señal también).
- **Revisión silenciosa**: después de dibujar, y al regresar a la app si pasó más de 1 min, manda `{tipo: 'foto', huella, ops}`. El vigilante aplica los cambios pendientes, arma los datos, saca su huella (MD5) y, si es la misma que trae la app, contesta `igual`. Si cambió, manda los datos; la app guarda la foto nueva y solo reemplaza las listas cuyo HTML salió distinto (ni parpadea lo demás).
- **Seguro**: no redibuja con el dedo o el mouse presionado, 1.5 s después de una tecla en la búsqueda, ni con el aviso de pulsación larga a la vista. Espera a que sueltes.
- **Sincronizar ahora**: la misma pregunta pero forzada (trae todo aunque la huella sea igual).
- **Cambios** (favorito, clic, buzón): entran a la cola local `proyectos_cola`, se ven al instante y se mandan por detrás. Al salir de la app se manda lo que falte. El vigilante no repite un cambio que ya aplicó (CacheService 6 h).
- **Candado**: la app pide la clave una vez por aparato (localStorage `proyectos_clave`). Sin clave el vigilante no da nada. Si la clave cambia, la app la vuelve a pedir.
- **Trello** ya no es en vivo (decisión de Lalo, 13 dic 2026): se lee en cada revisión. En la foto solo va el día de última actividad, para que mover tarjetas no cambie la huella cada rato.
- La huella no incluye `sync` (avisos de última sincronización): esos viajan siempre y solo cambian su renglón.

## Reglas al cambiar

- Entrega código completo. Cambios a la app: commit directo a `main` de este repo y **sube `VERSION` en `sw.js`**. Pide a Lalo cerrar y abrir la app dos veces para ver la versión nueva.
- **Nunca** pongas claves en el repo (es público): ni la `CLAVE`, ni Trello, ni Telegram.
- Si cambias `doPost` o algo que use (foto, aplicarCambios, guardarProyectos, marcarError, leerTrello...), Lalo debe crear versión nueva: Implementar > Administrar las implementaciones > lápiz > Versión: Nueva versión > Implementar (la URL no cambia). Si solo cambias `vigilar`, basta con guardar. Después actualiza `sistema/vigilante.gs` aquí.
- Si Lalo dice que cambió algo a mano en el Apps Script, pídele el código actual antes de modificar.
- El shell de las sesiones de Claude no llega a script.google.com: el vigilante no se puede probar desde ahí.

## Decisiones que siguen vigentes (del tablero viejo)

- Secciones: Favoritos (abierta), Apps y Artifacts, Claude, Trello (abierta; sus subsecciones Activos, Otros, En espera, Archivados arrancan cerradas desde el 13 dic, en ese orden fijo) y Buzón. El grupo de Trello sale del número con que empieza el nombre del espacio de trabajo (sin número = Otros).
- Orden alfabético en todo (función `comparar`: sin emojis ni símbolos del principio, sin acentos ni mayúsculas, números en orden natural). No regreses orden por usos ni propongas Frecuentes (se quitó el 25 nov porque reacomodaba tarjetas).
- Favoritos: pulsación larga en la tarjeta (vibra y muestra el nombre), raya dorada, sin estrella, tope de 8 (`MAX_FAVS`). Se eligen los 8 más antiguos por `fav_en` y se muestran por nombre.
- Ranking: botón en el título de Favoritos, capa encima, las 10 con más usos (empate: la más reciente). Cuenta desde el 25 nov.
- Totales: numerito en cada sección y subsección de Trello; total de tarjetas en el título de Favoritos (las copias de Favoritos no suman).
- Búsqueda tolerante: puntaje 3 tal cual (nombre, tipo, espacio de Trello, etiquetas), 2 iniciales (ReviPlan diario = rpd), 1 errores de dedo; Enter abre la mejor; Esc en cualquier parte limpia; el cursor queda en la caja al abrir. Si el cursor anda fuera y se teclea una letra, número o símbolo, regresa solo a la caja y lo nuevo reemplaza lo que hubiera (desde `proyectos-v4`); no aplica en el Buzón, el candado, el Ranking abierto ni con atajos.
- Iconos por tema: lista `ICONOS` (regex sobre el nombre sin acentos). Para una tarjeta nueva sin icono, agrega su palabra clave. Los eligió Lalo el 26 dic 2026: ReviPlan anual 🗃️ (desde `proyectos-v10`), ReviPlan semanal el número 7 y proyecto de Claude ReviPlanes 🔎 (desde `proyectos-v11`).
- Las apps de Lalo llevan su propio icono, el mismo con el que se instalan (campo `img` de `APPS`, desde `proyectos-v7`); el emoji de `icono` queda de respaldo si la imagen no carga. Si una app cambia de icono o se agrega una app: copia su PNG de 192 px a `iconos/`, ponlo en `ARCHIVOS` de `sw.js` y sube `VERSION`. Calendario sigue con emoji porque no es app de Lalo.
- Las tarjetas de Trello llevan la imagen de fondo de su tablero en una franja a la izquierda (desde `proyectos-v8`, pedido de Lalo del 21 dic 2026). La dirección la manda el vigilante (`imagenDe`, de `prefs` de Trello) y la imagen se baja directo de Trello: se actualiza sola si cambia el fondo. Color liso, degradado o imagen que no carga: emoji del tema. Las imágenes no van en este repo porque es público y los tableros son privados.
- Siempre al menos dos tarjetas por renglón, también en la columna angosta de la PC (desde `proyectos-v9`). Lalo pidió guardar la v8 por si decide regresar: rama `respaldo-v8` (commit e801ff0). Para regresar, copia de ahí `index.html` a `main` y sube `VERSION` a un número nuevo; nunca lo bajes.
- Nombres completos: si una palabra no cabe, se achica la letra hasta 72%.
- En la PC las tarjetas van sin href visible (reciben el href al presionar). En el cel son enlaces normales.
- Pulsación larga en el título de Apps y Artifacts, Claude o Trello abre su página (`LIGAS_SECCION`).
- Atajos de teclado con números: quitados el 22 nov. No los propongas otra vez.
- Artifact que se vuelve app: agrégalo a `APPS` con su campo `artifact` (ya no sale en Artifacts) y pasa su fila de `Tarjetas` a la clave `app-` nueva.

## CalenGoo y Trello en Android (resuelto 13 dic 2026)

- Se probó abrirlas directo con `intent:` desde la app: no abrió; Chrome cayó a la página puente, que mandó a Tasker, y quedaba una pestaña blanca `127.0.0.1:1821/...` encima.
- Ahora (versión `proyectos-v2`): la tarjeta Calendario en Android y la pulsación larga en el título de Trello hacen `fetch` con `mode: 'no-cors'` a la ruta de Tasker (`http://127.0.0.1:1821/calengoo` y `/trello`), igual que el botón CalenGoo de EvaDí. No se abre ninguna página. Si Tasker no contesta en 4 s, sale el aviso "Tasker no respondió". Función `abrirConTasker`; tarjetas con `data-tasker`; secciones en `TASKER_SECCION`.
- En la PC, Calendario sigue abriendo Google Calendar.

## Buzón: cómo aplicar los pedidos

1. Lee los pedidos con estado `pendiente` en la pestaña `Buzón` de la hoja (conector de Google Sheets).
2. Cambia la app en este repo (y el vigilante si hace falta). Sube `VERSION` en `sw.js`.
3. En la hoja, pon `hecho` en la columna D y una nota corta en la E. Si era una pregunta, la respuesta va en la nota.
