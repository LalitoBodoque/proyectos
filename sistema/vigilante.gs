/**
 * Vigilante del tablero Proyectos (versión 3, 21 dic 2026: imagen de fondo de cada tablero de Trello)
 *
 * Qué hace:
 * - Recibe de Tampermonkey la lista de tus proyectos de Claude y la guarda en la hoja "Tablero Proyectos".
 * - Le da a la app del tablero (GitHub Pages) su "foto": artifacts, proyectos, tableros de Trello,
 *   favoritos, usos, etiquetas y buzón. Si la app ya tiene la foto más nueva, solo contesta "igual".
 * - Guarda lo que la app cambia: favoritos, clics (usos) y pedidos del buzón.
 * - Cada hora revisa la pestaña "Sync" y te avisa por Telegram si algo se rompió o se quedó callado.
 *
 * Propiedades del script (Configuración del proyecto > Propiedades del script):
 *   CLAVE             la misma clave que lleva el script de Tampermonkey (la app te la pide una vez)
 *   TELEGRAM_TOKEN    token del bot @MonitorCasaLalo_bot
 *   TELEGRAM_CHAT_ID  tu chat de Telegram
 *   TRELLO_KEY        API key de tu Power-Up "Tablero Proyectos"
 *   TRELLO_TOKEN      token de Trello (empieza con ATTA)
 * Ninguna clave va escrita en este archivo: este código vive también en un repo público.
 *
 * Si cambias doPost o algo que use (foto, aplicarCambios, guardarProyectos, marcarError, leerTrello...),
 * crea versión nueva: Implementar > Administrar las implementaciones > lápiz > Versión: Nueva versión > Implementar.
 * La URL no cambia. Si solo cambias vigilar, basta con guardar.
 */

// ===== Configuración =====
const HOJA_ID = '1stP4imrB4z7u-l4zhNHvcdcrVO9tESzjXxwdKGg4ej0'; // hoja "Tablero Proyectos"
const HOJAS = {
  proy: 'Proyectos Claude', // A id | B nombre | C url | D actualizado (la llena Tampermonkey)
  sync: 'Sync',             // fila 2 tampermonkey, fila 3 tarea
  art: 'Artifacts',         // A id | B titulo | C url | D actualizado (la llena la tarea de las 4:40)
  trello: 'Trello',         // A clave | B nombre | C url | D espacio | E grupo | F ultima | G imagen (copia de la última lectura buena)
  tarjetas: 'Tarjetas',     // A clave | B fav | C fav_en | D usos | E ultimo | F etiquetas
  buzon: 'Buzón'            // A id | B creado | C texto | D estado | E nota
};
const LIMITE_HORAS = { tampermonkey: 48, tarea: 26 };  // horas sin noticias antes de avisar
const REPETIR_AVISO_HORAS = 24;                         // no repetir el mismo aviso antes de esto
const ZONA = 'America/Mexico_City';
const SILENCIO = { desde: 22, hasta: 7 };               // de 10 pm a 7 am no manda avisos; se guardan para después
const COLS_TRELLO = 7;                                  // columnas de la pestaña Trello
const LADO_IMAGEN = 120;                                // la imagen de Trello más chica que mida al menos esto por lado
const HECHOS_EN_FOTO = 20;                              // pedidos hechos del buzón que viajan en la foto (los pendientes van todos)

// Columnas de "Sync": A clave | B ultima_ok | C ultimo_error | D mensaje | E avisado_error | F avisado_viejo
const COL = { clave: 1, ok: 2, error: 3, mensaje: 4, avisadoError: 5, avisadoViejo: 6 };
const FILAS_SYNC = { tampermonkey: 2, tarea: 3 };

// ===== Para probar desde el editor (Ejecutar > probar) =====
// Revisa que las propiedades estén y que Trello conteste. El resultado sale en el registro de ejecución.
function probar() {
  const p = PropertiesService.getScriptProperties();
  ['CLAVE', 'TELEGRAM_TOKEN', 'TELEGRAM_CHAT_ID', 'TRELLO_KEY', 'TRELLO_TOKEN'].forEach((k) => {
    Logger.log(k + ': ' + (p.getProperty(k) ? 'sí está' : 'FALTA'));
  });
  const ss = SpreadsheetApp.openById(HOJA_ID);
  Object.keys(HOJAS).forEach((k) => Logger.log('Pestaña ' + HOJAS[k] + ': ' + (ss.getSheetByName(HOJAS[k]) ? 'ok' : 'FALTA')));
  try {
    const t = leerTrello();
    Logger.log('Trello: ' + t.length + ' tableros abiertos. Primero: ' + (t[0] ? t[0].nombre : '-'));
    const con = t.filter((b) => b.imagen);
    Logger.log('Con imagen de fondo: ' + con.length + '. De color liso: ' + (t.length - con.length));
    if (con.length) {
      // Sin clave ni token, igual que la va a pedir la app
      const r = UrlFetchApp.fetch(con[0].imagen, { muteHttpExceptions: true });
      Logger.log('Imagen de prueba (' + con[0].nombre + '): ' + (r.getResponseCode() === 200 ? 'ok' : 'FALLA, respondió ' + r.getResponseCode()));
    }
  } catch (e) {
    Logger.log('Trello falló: ' + e.message);
  }
}

// ===== Entrada de datos (Tampermonkey y la app) =====
function doPost(e) {
  try {
    const datos = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    const clave = PropertiesService.getScriptProperties().getProperty('CLAVE');
    if (!clave) return responder({ ok: false, error: 'Falta CLAVE en las Propiedades del script.' });
    if (datos.clave !== clave) return responder({ ok: false, error: 'clave' });

    if (datos.tipo === 'foto') return responder(foto(datos));
    if (datos.tipo === 'proyectos') return responder(recibirProyectos(datos));
    if (datos.tipo === 'error') {
      conCandado(() => marcarError('tampermonkey', String(datos.mensaje || 'sin detalle').slice(0, 300)));
      return responder({ ok: true });
    }
    return responder({ ok: false, error: 'tipo' });
  } catch (err) {
    return responder({ ok: false, error: String(err && err.message || err).slice(0, 200) });
  }
}

// Para probar en el navegador que la app web responde
function doGet() {
  return responder({ ok: true, vigilante: 'activo', version: 3 });
}

function responder(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function conCandado(fn) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try { return fn(); } finally { try { lock.releaseLock(); } catch (x) {} }
}

function hoja(nombre) {
  const h = SpreadsheetApp.openById(HOJA_ID).getSheetByName(nombre);
  if (!h) throw new Error('No existe la pestaña ' + nombre + ' en la hoja Tablero Proyectos.');
  return h;
}

// Agrega renglones al final si la pestaña no alcanza para escribir hasta la fila 'hasta'
function asegurarFilas(h, hasta) {
  const max = h.getMaxRows();
  if (hasta > max) h.insertRowsAfter(max, hasta - max + 50);
}

// Agrega columnas al final si la pestaña tiene menos de 'n'
function asegurarColumnas(h, n) {
  const max = h.getMaxColumns();
  if (n > max) h.insertColumnsAfter(max, n - max);
}

// Filas de una pestaña como texto, sin el encabezado
function filas(h, columnas) {
  const ultima = h.getLastRow();
  if (ultima < 2) return [];
  return h.getRange(2, 1, ultima - 1, columnas).getDisplayValues().filter((f) => String(f[0]).trim() !== '');
}

// ===== Proyectos de Claude (los manda Tampermonkey) =====
function recibirProyectos(datos) {
  const lista = Array.isArray(datos.proyectos) ? datos.proyectos : [];
  return conCandado(() => {
    // Una lista vacía casi siempre es un error de lectura: no borra nada
    if (!lista.length) {
      marcarError('tampermonkey', 'Tampermonkey mandó la lista de proyectos vacía.');
      return { ok: false, error: 'vacia' };
    }
    guardarProyectos(lista);
    marcarOk('tampermonkey');
    return { ok: true, guardados: lista.length };
  });
}

function guardarProyectos(lista) {
  const hp = hoja(HOJAS.proy);
  const nuevas = lista
    .filter((p) => p && p.id && p.nombre)
    .map((p) => [String(p.id), String(p.nombre), String(p.url || ('https://claude.ai/project/' + p.id)), String(p.actualizado || '')]);
  const ultima = hp.getLastRow();
  if (ultima > 1) hp.getRange(2, 1, ultima - 1, 4).clearContent();
  if (nuevas.length) { asegurarFilas(hp, nuevas.length + 1); hp.getRange(2, 1, nuevas.length, 4).setNumberFormat('@').setValues(nuevas); }
}

// ===== Foto para la app =====
// La app manda la huella de la foto que ya tiene y sus cambios pendientes (ops).
// Respuesta: { ok, huella, igual (si no cambió nada), datos (solo si cambió), sync, aplicados }
function foto(pedido) {
  const aplicados = Array.isArray(pedido.ops) && pedido.ops.length ? conCandado(() => aplicarCambios(pedido.ops)) : [];
  const ss = SpreadsheetApp.openById(HOJA_ID);
  const trello = trelloParaFoto(ss);

  const datos = {
    artifacts: filas(ss.getSheetByName(HOJAS.art), 3).map((f) => ({ id: f[0], titulo: f[1], url: f[2] })),
    proyectos: filas(ss.getSheetByName(HOJAS.proy), 3).map((f) => ({ id: f[0], nombre: f[1], url: f[2] })),
    trello: trello.lista,
    tarjetas: filas(ss.getSheetByName(HOJAS.tarjetas), 6).map((f) => ({
      clave: f[0],
      fav: String(f[1]).toUpperCase() === 'TRUE',
      favEn: f[2] || null,
      usos: Number(f[3]) || 0,
      ultimo: f[4] || null,
      etiquetas: String(f[5] || '').split(',').map((x) => x.trim()).filter(Boolean)
    })),
    buzon: buzonParaFoto(filas(ss.getSheetByName(HOJAS.buzon), 5))
  };

  const sync = syncParaFoto(ss, trello);
  const huella = md5(JSON.stringify(datos));
  const r = { ok: true, huella: huella, sync: sync, aplicados: aplicados, ahora: new Date().toISOString() };
  if (pedido.huella && pedido.huella === huella) r.igual = true;
  else r.datos = datos;
  return r;
}

function buzonParaFoto(fs) {
  const todos = fs.map((f) => ({ id: f[0], creado: f[1], texto: f[2], estado: f[3] || 'pendiente', nota: f[4] || '' }));
  const pend = todos.filter((p) => p.estado !== 'hecho');
  const hechos = todos.filter((p) => p.estado === 'hecho')
    .sort((a, b) => String(b.creado).localeCompare(String(a.creado))).slice(0, HECHOS_EN_FOTO);
  return pend.concat(hechos);
}

// Estado de cada pieza para los avisos de la app (no entra en la huella)
function syncParaFoto(ss, trello) {
  const v = ss.getSheetByName(HOJAS.sync).getRange(2, 1, 2, 4).getDisplayValues();
  const pieza = (f) => {
    const ok = Date.parse(f[1]) || 0, err = Date.parse(f[2]) || 0;
    return { at: f[1] || null, estado: err > ok ? 'error' : 'ok', mensaje: err > ok ? String(f[3] || '').slice(0, 150) : '' };
  };
  return {
    proyectos: pieza(v[0]),
    artifacts: pieza(v[1]),
    trello: { at: trello.at, estado: trello.error ? 'error' : 'ok', mensaje: trello.error || '' }
  };
}

// Lee Trello en vivo; si falla, usa la última lectura buena guardada en la pestaña Trello
function trelloParaFoto(ss) {
  const props = PropertiesService.getScriptProperties();
  const h = ss.getSheetByName(HOJAS.trello);
  try {
    const lista = leerTrello();
    const huella = md5(JSON.stringify(lista));
    if (huella !== props.getProperty('TRELLO_HUELLA')) {
      conCandado(() => {
        asegurarColumnas(h, COLS_TRELLO);
        h.getRange(1, COLS_TRELLO).setValue('imagen');
        const ultima = h.getLastRow();
        if (ultima > 1) h.getRange(2, 1, ultima - 1, COLS_TRELLO).clearContent();
        if (lista.length) {
          asegurarFilas(h, lista.length + 1);
          h.getRange(2, 1, lista.length, COLS_TRELLO).setNumberFormat('@')
            .setValues(lista.map((t) => [t.clave, t.nombre, t.url, t.espacio, t.grupo, t.ultima, t.imagen]));
        }
      });
      props.setProperty('TRELLO_HUELLA', huella);
    }
    const at = new Date().toISOString();
    props.setProperty('TRELLO_OK', at);
    return { lista: lista, at: at, error: '' };
  } catch (e) {
    const lista = filas(h, Math.min(COLS_TRELLO, h.getMaxColumns())).map((f) => ({ clave: f[0], nombre: f[1], url: f[2], espacio: f[3], grupo: f[4] || '1', ultima: diaDe(f[5]), imagen: f[6] || '' }));
    return { lista: lista, at: props.getProperty('TRELLO_OK'), error: String(e && e.message || e).slice(0, 150) };
  }
}

// Tableros abiertos con su espacio de trabajo. El grupo es el número con que empieza el espacio (2 = Activos...)
function leerTrello() {
  const p = PropertiesService.getScriptProperties();
  const key = p.getProperty('TRELLO_KEY'), token = p.getProperty('TRELLO_TOKEN');
  if (!key || !token) throw new Error('Faltan TRELLO_KEY o TRELLO_TOKEN en las Propiedades del script.');
  const q = 'key=' + encodeURIComponent(key) + '&token=' + encodeURIComponent(token);
  const rs = UrlFetchApp.fetchAll([
    { url: 'https://api.trello.com/1/members/me/boards?filter=open&fields=name,url,shortLink,dateLastActivity,idOrganization,prefs&' + q, muteHttpExceptions: true },
    { url: 'https://api.trello.com/1/members/me/organizations?fields=displayName&' + q, muteHttpExceptions: true }
  ]);
  rs.forEach((r) => {
    if (r.getResponseCode() !== 200) throw new Error('Trello respondió ' + r.getResponseCode() + ': ' + r.getContentText().slice(0, 80));
  });
  const boards = JSON.parse(rs[0].getContentText());
  const espacios = {};
  JSON.parse(rs[1].getContentText()).forEach((o) => { espacios[o.id] = o.displayName || ''; });
  return boards
    .filter((b) => b && b.shortLink && !b.closed)
    .map((b) => {
      const esp = espacios[b.idOrganization] || '';
      return {
        clave: b.shortLink,
        nombre: b.name,
        url: b.url,
        espacio: esp,
        grupo: (/^(\d)/.exec(esp) || [])[1] || '1',
        ultima: diaDe(b.dateLastActivity),
        imagen: imagenDe(b.prefs)
      };
    })
    .sort((a, b) => a.clave.localeCompare(b.clave));
}

// Dirección de la imagen de fondo de un tablero, en tamaño chico. Si el fondo es de color liso o degradado, va vacía
function imagenDe(prefs) {
  const p = prefs || {};
  const esUrl = (u) => /^https:\/\//.test(u || '');
  const lado = (i) => Math.min(Number(i.width) || 0, Number(i.height) || 0);
  const tamanos = (Array.isArray(p.backgroundImageScaled) ? p.backgroundImageScaled : [])
    .filter((i) => i && esUrl(i.url)).sort((a, b) => lado(a) - lado(b));
  if (tamanos.length) return (tamanos.find((i) => lado(i) >= LADO_IMAGEN) || tamanos[tamanos.length - 1]).url;
  return esUrl(p.backgroundImage) && !/\.svg(\?|$)/i.test(p.backgroundImage) ? p.backgroundImage : ''; // los degradados son .svg
}

// Solo el día (aaaa-mm-dd, hora de Jalisco): así mover una tarjeta de Trello no cambia la foto si el día es el mismo
function diaDe(v) {
  if (!v) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return v;
  const d = new Date(v);
  return isNaN(d) ? '' : Utilities.formatDate(d, ZONA, 'yyyy-MM-dd');
}

function md5(texto) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, texto, Utilities.Charset.UTF_8)
    .map((b) => ('0' + (b & 255).toString(16)).slice(-2)).join('');
}

// ===== Cambios que manda la app =====
// ops: [{id, tipo: 'fav'|'uso'|'buzon_nuevo'|'buzon_quitar', ...}]. Devuelve los id aplicados (o ya aplicados antes).
function aplicarCambios(ops) {
  const cache = CacheService.getScriptCache();
  const ht = hoja(HOJAS.tarjetas);
  const hb = hoja(HOJAS.buzon);
  const aplicados = [];

  // Tarjetas en memoria: se escriben de un jalón al final
  const ultimaT = ht.getLastRow();
  const tabla = ultimaT > 1 ? ht.getRange(2, 1, ultimaT - 1, 6).getDisplayValues() : [];
  const fila = (clave) => {
    let i = tabla.findIndex((f) => f[0] === clave);
    if (i < 0) { tabla.push([clave, 'FALSE', '', '0', '', '']); i = tabla.length - 1; }
    return tabla[i];
  };
  let tocoTarjetas = false;

  ops.slice(0, 200).forEach((op) => {
    if (!op || !op.id) return;
    if (cache.get('op_' + op.id)) { aplicados.push(op.id); return; } // ya se aplicó (reintento)
    const clave = String(op.clave || '').slice(0, 120);
    if (op.tipo === 'fav' && clave) {
      const f = fila(clave);
      f[1] = op.on ? 'TRUE' : 'FALSE';
      f[2] = op.on ? String(op.en || new Date().toISOString()) : '';
      tocoTarjetas = true;
    } else if (op.tipo === 'uso' && clave) {
      const f = fila(clave);
      f[3] = String((Number(f[3]) || 0) + 1);
      f[4] = String(op.en || new Date().toISOString());
      tocoTarjetas = true;
    } else if (op.tipo === 'buzon_nuevo' && op.texto) {
      const ids = filas(hb, 1).map((f) => f[0]);
      if (ids.indexOf(String(op.id)) < 0) {
        const r = hb.getLastRow() + 1;
        asegurarFilas(hb, r);
        hb.getRange(r, 1, 1, 5).setNumberFormat('@')
          .setValues([[String(op.id), String(op.creado || new Date().toISOString()), String(op.texto).slice(0, 2000), 'pendiente', '']]);
      }
    } else if (op.tipo === 'buzon_quitar' && op.pedido) {
      const fs = filas(hb, 1);
      const i = fs.findIndex((f) => f[0] === String(op.pedido));
      if (i >= 0) hb.deleteRow(i + 2);
    } else {
      return; // tipo desconocido: no se marca como aplicado
    }
    cache.put('op_' + op.id, '1', 21600);
    aplicados.push(op.id);
  });

  if (tocoTarjetas && tabla.length) {
    asegurarFilas(ht, tabla.length + 1);
    ht.getRange(2, 1, tabla.length, 6).setNumberFormat('@').setValues(tabla);
  }
  return aplicados;
}

// ===== Estado en la pestaña "Sync" =====
function hojaSync() {
  return hoja(HOJAS.sync);
}

function marcarOk(clave) {
  hojaSync().getRange(FILAS_SYNC[clave], COL.ok).setValue(new Date().toISOString());
}

function marcarError(clave, mensaje) {
  const hs = hojaSync();
  const f = FILAS_SYNC[clave];
  const ahora = new Date().toISOString();
  const anterior = hs.getRange(f, COL.mensaje).getDisplayValue();
  const avisado = Date.parse(hs.getRange(f, COL.avisadoError).getDisplayValue() || '') || 0;
  hs.getRange(f, COL.error).setValue(ahora);
  hs.getRange(f, COL.mensaje).setValue(mensaje);
  // Avisa al momento, salvo que sea el mismo error que ya avisó hace poco
  // En horas de silencio no manda nada: vigilar() lo avisa a partir de las 7 am
  const repetido = anterior === mensaje && (Date.now() - avisado) < REPETIR_AVISO_HORAS * 36e5;
  if (!repetido && !enSilencio() && telegram(nombreDe(clave) + ' falló: ' + mensaje)) {
    hs.getRange(f, COL.avisadoError).setValue(ahora);
  }
}

function nombreDe(clave) {
  return clave === 'tarea' ? 'La tarea programada del tablero' : 'El script de Tampermonkey';
}

// ===== Horas de silencio =====
function enSilencio() {
  const h = Number(Utilities.formatDate(new Date(), ZONA, 'H'));
  return SILENCIO.desde > SILENCIO.hasta
    ? (h >= SILENCIO.desde || h < SILENCIO.hasta)
    : (h >= SILENCIO.desde && h < SILENCIO.hasta);
}

// ===== Revisión de cada hora (disparador "vigilar") =====
function vigilar() {
  if (enSilencio()) return; // de noche no revisa; lo pendiente sale en la primera revisión después de las 7 am
  const hs = hojaSync();
  const ahora = Date.now();
  for (const clave of Object.keys(FILAS_SYNC)) {
    const f = FILAS_SYNC[clave];
    const v = hs.getRange(f, 1, 1, 6).getDisplayValues()[0];
    const ok = Date.parse(v[COL.ok - 1]) || 0;
    const error = Date.parse(v[COL.error - 1]) || 0;
    const mensaje = v[COL.mensaje - 1];
    const avisadoError = Date.parse(v[COL.avisadoError - 1]) || 0;
    const avisadoViejo = Date.parse(v[COL.avisadoViejo - 1]) || 0;

    // 1) Error nuevo que nadie ha avisado (la tarea programada deja sus errores aquí)
    if (error > ok && error > avisadoError) {
      if (telegram(nombreDe(clave) + ' falló: ' + (mensaje || 'sin detalle'))) {
        hs.getRange(f, COL.avisadoError).setValue(new Date().toISOString());
      }
    }

    // 2) Demasiadas horas sin noticias
    const horas = ok ? (ahora - ok) / 36e5 : Infinity;
    if (horas > LIMITE_HORAS[clave] && (ahora - avisadoViejo) > REPETIR_AVISO_HORAS * 36e5) {
      const cuando = ok ? Utilities.formatDate(new Date(ok), ZONA, "d/MM 'a las' H:mm") : 'nunca';
      const extra = clave === 'tampermonkey' ? ' ¿Abriste Claude en la PC estos días?' : '';
      if (telegram(nombreDe(clave) + ' lleva ' + Math.floor(horas) + ' horas sin reportarse. Último bien: ' + cuando + '.' + extra)) {
        hs.getRange(f, COL.avisadoViejo).setValue(new Date().toISOString());
      }
    }
  }
}

// ===== Telegram =====
function telegram(texto) {
  const props = PropertiesService.getScriptProperties();
  const token = props.getProperty('TELEGRAM_TOKEN');
  const chat = props.getProperty('TELEGRAM_CHAT_ID');
  if (!token || !chat) { Logger.log('Faltan TELEGRAM_TOKEN o TELEGRAM_CHAT_ID en las propiedades del script.'); return false; }
  const r = UrlFetchApp.fetch('https://api.telegram.org/bot' + token + '/sendMessage', {
    method: 'post',
    payload: { chat_id: chat, text: 'Tablero Proyectos: ' + texto },
    muteHttpExceptions: true
  });
  if (r.getResponseCode() !== 200) Logger.log('Telegram respondió ' + r.getResponseCode() + ': ' + r.getContentText());
  return r.getResponseCode() === 200;
}
