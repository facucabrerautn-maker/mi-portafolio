/* ==========================================================================
   Sonidos de la interfaz.
   - Apagado por defecto: solo suena si la persona activa el botón de sonido de la cabecera
     (los navegadores igual exigen un gesto del usuario antes de reproducir audio).
   - Uso desde JS:   Sound.play('on')   ·   Sound.play('halo')
   - Uso desde HTML: <a data-sound="halo">  → suena al hacer clic.
   - Para sumar un sonido: guardá el archivo en assets/sounds/ y agregalo en SOUNDS.
     Si un nombre tiene varios archivos, se elige uno distinto en cada reproducción.
   ========================================================================== */
(function () {
  'use strict';

  var BASE = 'assets/sounds/';
  var SOUNDS = {
    on:   { files: ['on.mp3'],  volume: 0.8 },   // modo claro y sonido activado
    off:  { files: ['off.mp3'], volume: 0.8 },   // modo oscuro y sonido silenciado
    halo: { files: ['halo-1.mp3', 'halo-2.mp3', 'halo-3.mp3', 'halo-4.mp3', 'halo-5.mp3', 'halo-6.mp3'], volume: 0.7 }
  };

  var enabled = false;
  var cache = {};       // archivo → <audio> precargado
  var lastIndex = {};   // nombre → último archivo usado (para no repetir seguido)

  function load(file) {
    if (!cache[file]) {
      var a = new Audio(BASE + file);
      a.preload = 'auto';
      cache[file] = a;
    }
    return cache[file];
  }

  function pick(name, def) {
    var n = def.files.length;
    if (n === 1) return def.files[0];
    var i;
    do { i = Math.floor(Math.random() * n); } while (i === lastIndex[name]);
    lastIndex[name] = i;
    return def.files[i];
  }

  // options.force: suena aunque el sonido esté silenciado (se usa al apagarlo, para despedirlo con su sonido)
  function play(name, options) {
    var def = SOUNDS[name];
    if (!def || !(enabled || (options && options.force))) return;
    try {
      // Se clona para que clics seguidos se superpongan en vez de cortarse
      var node = load(pick(name, def)).cloneNode();
      node.volume = def.volume;
      var p = node.play();
      if (p && p.catch) p.catch(function () { /* el navegador aún no permite audio */ });
    } catch (e) { /* sin audio: el sitio funciona igual */ }
  }

  function preload() {
    Object.keys(SOUNDS).forEach(function (n) { SOUNDS[n].files.forEach(load); });
  }

  // Clics en cualquier elemento marcado con data-sound
  document.addEventListener('click', function (e) {
    var el = e.target.closest && e.target.closest('[data-sound]');
    if (el) play(el.getAttribute('data-sound'));
  });

  window.Sound = {
    play: play,
    isEnabled: function () { return enabled; },
    setEnabled: function (on) {
      enabled = !!on;
      if (enabled) preload();
    }
  };
})();
