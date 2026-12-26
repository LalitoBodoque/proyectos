/**
 * SERVICE WORKER DEL TABLERO PROYECTOS
 * Guarda la app en el aparato para que abra al instante y sin señal.
 * Las preguntas al vigilante (Apps Script) no pasan por aquí: siempre van directo a la red.
 *
 * IMPORTANTE: cada vez que cambies cualquier archivo en GitHub, sube VERSION
 * (proyectos-v2, proyectos-v3...). La versión nueva se baja sola por detrás
 * y entra la siguiente vez que abras la app.
 */
var VERSION = 'proyectos-v10';

var ARCHIVOS = [
  './',
  './index.html',
  './manifest.json',
  './icono-192.png',
  './icono-512.png',
  './icono-maskable-512.png',
  './apple-touch-icon.png',
  './iconos/apuntador.png',
  './iconos/descansos.png',
  './iconos/evadi.png',
  './iconos/filtro.png',
  './iconos/panel.png'
];

var DIRECCIONES = ARCHIVOS.map(function (u) { return new URL(u, self.location).href; });
var BUSCAR = { ignoreSearch: true, ignoreVary: true };

function sinBusqueda(url) {
  var u = new URL(url);
  u.search = '';
  u.hash = '';
  return u.href;
}

// Baja todo fresco y entra en cuanto termina (la pantalla abierta sigue igual hasta la próxima vez)
self.addEventListener('install', function (e) {
  e.waitUntil(
    caches.open(VERSION).then(function (c) {
      return c.addAll(ARCHIVOS.map(function (u) { return new Request(u, { cache: 'reload' }); }));
    }).then(function () { return self.skipWaiting(); })
  );
});

// Borra versiones viejas y toma el control
self.addEventListener('activate', function (e) {
  e.waitUntil(
    caches.keys().then(function (claves) {
      return Promise.all(claves.filter(function (k) {
        return k.indexOf('proyectos-') === 0 && k !== VERSION;
      }).map(function (k) { return caches.delete(k); }));
    }).then(function () { return self.clients.claim(); })
  );
});

// Si algo borró lo guardado (un limpiador del cel), lo vuelve a bajar por detrás
var revisando = null;
function rellenar() {
  if (revisando) return revisando;
  revisando = caches.open(VERSION).then(function (c) {
    return Promise.all(ARCHIVOS.map(function (u) {
      return c.match(u, BUSCAR).then(function (r) {
        if (r) return;
        return fetch(new Request(u, { cache: 'reload' })).then(function (x) {
          if (!x || !x.ok || x.redirected) throw new Error('No se pudo bajar ' + u);
          return c.put(u, x);
        });
      });
    }));
  }).catch(function () { /* sin señal: se reintenta la próxima vez */ })
    .then(function () { revisando = null; });
  return revisando;
}

// Primero lo guardado; si no está, la red (y lo que llegue se guarda para la próxima)
function responder(req) {
  var nav = req.mode === 'navigate';
  return caches.open(VERSION).then(function (c) {
    return c.match(req, BUSCAR).then(function (r) {
      if (r) return r;
      if (nav) {
        return c.match('./index.html', BUSCAR).then(function (x) {
          return x || desdeRed(req, c);
        });
      }
      return desdeRed(req, c);
    });
  }, function () {
    return fetch(req);
  });
}

function desdeRed(req, c) {
  return fetch(req).then(function (r) {
    var clave = sinBusqueda(req.url);
    if (r && r.ok && !r.redirected && r.type === 'basic' && DIRECCIONES.indexOf(clave) !== -1) {
      c.put(clave, r.clone()).catch(function () {});
    }
    return r;
  });
}

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  if (new URL(req.url).origin !== self.location.origin) return; // Apps Script y otros: directo a la red
  var respuesta = responder(req);
  e.respondWith(respuesta);
  if (req.mode === 'navigate') e.waitUntil(respuesta.then(rellenar, rellenar));
});
