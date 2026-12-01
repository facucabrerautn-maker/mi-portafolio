/* ==========================================================================
   Sonidos de la interfaz.
   - Todo se sintetiza con Web Audio: no hay archivos de audio que descargar.
   - Apagado por defecto: solo suena si la persona activa el botón de sonido de la cabecera.
   - Desde HTML:  data-sound="creamy"       → suena al hacer clic
                  data-sound-hover="blop"   → suena al pasar el cursor (nunca en pantallas táctiles)
   - Desde JS:    Sound.play('switch-on')
   - Nombres: creamy · switch-on · switch-off · on · off · blop · card
   - Los enlaces con data-sound esperan un instante antes de cambiar de página (si el sonido está activo),
     para que se alcance a escuchar antes de que el navegador cargue la otra página.
   ========================================================================== */
(function () {
  'use strict';

  var enabled = false;
  var ctx = null;
  var master = null;
  var noiseBuf = null;
  var lastHover = 0;

  function rand(a, b) { return a + Math.random() * (b - a); }

  /* ---------- Piezas básicas ---------- */
  function makeNoise(c) {
    var len = Math.floor(c.sampleRate * 0.5);
    var b = c.createBuffer(1, len, c.sampleRate);
    var d = b.getChannelData(0);
    for (var i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return b;
  }

  // Tono con barrido de frecuencia y caída exponencial
  function tone(c, out, o) {
    var osc = c.createOscillator();
    var g = c.createGain();
    osc.type = o.type || 'sine';
    osc.frequency.setValueAtTime(o.from, o.t);
    if (o.to) osc.frequency.exponentialRampToValueAtTime(o.to, o.t + (o.sweep || o.dur * 0.5));
    g.gain.setValueAtTime(0.0001, o.t);
    g.gain.linearRampToValueAtTime(o.gain, o.t + (o.attack || 0.003));
    g.gain.exponentialRampToValueAtTime(0.0001, o.t + o.dur);
    osc.connect(g); g.connect(out);
    osc.start(o.t); osc.stop(o.t + o.dur + 0.02);
  }

  // Ráfaga de ruido filtrada (el "golpe" de un plástico o una tecla)
  function burst(c, out, noise, o) {
    var src = c.createBufferSource();
    var f = c.createBiquadFilter();
    var g = c.createGain();
    src.buffer = noise;
    f.type = o.filter || 'bandpass';
    f.frequency.value = o.freq;
    f.Q.value = o.q || 0.8;
    g.gain.setValueAtTime(o.gain, o.t);
    g.gain.exponentialRampToValueAtTime(0.0001, o.t + o.dur);
    src.connect(f); f.connect(g); g.connect(out);
    src.start(o.t, Math.random() * 0.1); src.stop(o.t + o.dur + 0.02);
  }

  /* ---------- Sonidos sintetizados ---------- */
  var SYNTH = {
    // Cabecera, "creamy": una tecla de teclado mecánico al tipear. Un "tok" corto y delicado en frecuencias medias
    // (sin graves ni golpe), un destello mínimo del plástico al hundirse y un "tik" más suave al volver a subir.
    creamy: function (c, out, n, t) {
      var k = rand(0.97, 1.03);
      var hp = c.createBiquadFilter();            // nada por debajo de ~300 Hz: cero "thud"
      hp.type = 'highpass'; hp.frequency.value = 300; hp.Q.value = 0.5;
      hp.connect(out);
      // Al hundir la tecla
      tone(c, hp, { t: t, from: 650 * k, to: 520 * k, sweep: 0.02, dur: 0.075, gain: 0.45, attack: 0.003 });
      tone(c, hp, { t: t, from: 1250 * k, to: 1050 * k, sweep: 0.02, dur: 0.04, gain: 0.07, attack: 0.002 });
      burst(c, hp, n, { t: t, filter: 'bandpass', freq: 2200 * k, q: 1.5, dur: 0.012, gain: 0.05 });
      // Al soltarla: más suave y un poco más agudo
      var t2 = t + 0.065;
      tone(c, hp, { t: t2, from: 840 * k, to: 700 * k, sweep: 0.015, dur: 0.045, gain: 0.14, attack: 0.002 });
      burst(c, hp, n, { t: t2, filter: 'bandpass', freq: 2800 * k, q: 1.5, dur: 0.01, gain: 0.03 });
    },

    // Interruptor de luz: dos "clacs" de plástico, el segundo más suave (resorte). Subir = más agudo.
    'switch-on': function (c, out, n, t) { lightSwitch(c, out, n, t, 1); },
    'switch-off': function (c, out, n, t) { lightSwitch(c, out, n, t, 0); },

    // Altavoz activado / silenciado
    on:  function (c, out, n, t) { speaker(c, out, true)(t); },
    off: function (c, out, n, t) { speaker(c, out, false)(t); },

    // Burbuja: un "blop" corto con la altura subiendo rápido
    blop: function (c, out, n, t) {
      var base = rand(330, 430);
      tone(c, out, { t: t, from: base, to: base * 2.3, sweep: 0.07, dur: 0.17, gain: 0.3, attack: 0.008 });
      tone(c, out, { t: t, from: base * 2, to: base * 4.2, sweep: 0.06, dur: 0.07, gain: 0.05, attack: 0.006 });
    },

    // Tarjetas: una burbuja más grave y lenta, con una pequeña onda detrás. Acompaña al "blop" de las burbujas.
    card: function (c, out, n, t) {
      var base = rand(190, 230);
      tone(c, out, { t: t, from: base, to: base * 1.9, sweep: 0.11, dur: 0.24, gain: 0.22, attack: 0.012 });
      var b2 = base * 2.4 * rand(0.95, 1.05);
      tone(c, out, { t: t + 0.11, from: b2, to: b2 * 1.5, sweep: 0.06, dur: 0.12, gain: 0.07, attack: 0.008 });
    }
  };

  // Interruptor de luz, suave: dos "tacs" redondos y cortos (el segundo, el resorte, más bajo) filtrados
  // para que no tengan agudos. Prender suena un poco más agudo que apagar.
  function lightSwitch(c, out, n, t, up) {
    var f = up ? 1 : 0.8;
    var soft = c.createBiquadFilter();
    soft.type = 'lowpass'; soft.frequency.value = 2600; soft.Q.value = 0.5;
    soft.connect(out);
    burst(c, soft, n, { t: t, freq: 1500 * f, q: 0.8, dur: 0.012, gain: 0.3 });
    tone(c, soft, { t: t, from: 900 * f, to: 540 * f, sweep: 0.02, dur: 0.05, gain: 0.3, attack: 0.002 });
    var t2 = t + 0.05;
    burst(c, soft, n, { t: t2, freq: 1100 * f, q: 0.8, dur: 0.012, gain: 0.18 });
    tone(c, soft, { t: t2, from: 640 * f, to: 400 * f, sweep: 0.02, dur: 0.045, gain: 0.2, attack: 0.002 });
  }

  // Altavoz: dos notas suaves y apagadas (sube al activar, baja al silenciar), sin ataque
  function speaker(c, out, up) {
    var soft = c.createBiquadFilter();
    soft.type = 'lowpass'; soft.frequency.value = 1800; soft.Q.value = 0.3;
    soft.connect(out);
    return function (t) {
      var notes = up ? [440, 587] : [587, 440];
      for (var i = 0; i < 2; i++) {
        tone(c, soft, { t: t + i * 0.09, from: notes[i], dur: 0.2, gain: 0.14, attack: 0.025 });
      }
    };
  }

  /* ---------- Reproducción ---------- */
  function audioCtx() {
    if (!ctx) {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0.5;
      var comp = ctx.createDynamicsCompressor();   // evita picos si suenan varios a la vez
      master.connect(comp); comp.connect(ctx.destination);
      noiseBuf = makeNoise(ctx);
    }
    if (ctx.state === 'suspended' && ctx.resume) ctx.resume();
    return ctx;
  }

  // options.force: suena aunque el sonido esté silenciado (para despedir el sonido con su "off")
  function play(name, options) {
    if (!(enabled || (options && options.force))) return;
    try {
      var fn = SYNTH[name];
      var c = fn && audioCtx();
      if (c) fn(c, master, noiseBuf, c.currentTime + 0.005, options && options.variant);
    } catch (e) { /* sin audio: el sitio funciona igual */ }
  }

  /* ---------- Eventos por atributo ---------- */
  // Cuánto espera un enlace que cambia de página antes de navegar, para que su sonido se escuche entero
  var NAV_DELAY = { creamy: 140 };

  function changesPage(a, e) {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return false;
    if (a.target && a.target !== '_self') return false;
    if (a.origin !== location.origin) return false;
    return !(a.pathname === location.pathname && a.hash);   // un ancla en la misma página no recarga
  }

  document.addEventListener('click', function (e) {
    var el = e.target.closest && e.target.closest('[data-sound]');
    if (!el) return;
    var name = el.getAttribute('data-sound');
    play(name);
    var a = el.closest('a[href]');
    if (enabled && a && changesPage(a, e)) {
      e.preventDefault();
      setTimeout(function () { location.href = a.href; }, NAV_DELAY[name] || 170);
    }
  });

  // Hover: solo con mouse, una vez al entrar al elemento y con un pequeño límite de frecuencia
  document.addEventListener('pointerover', function (e) {
    if (e.pointerType && e.pointerType !== 'mouse') return;
    var el = e.target.closest && e.target.closest('[data-sound-hover]');
    if (!el || (e.relatedTarget && el.contains(e.relatedTarget))) return;
    var now = performance.now();
    if (now - lastHover < 90) return;
    lastHover = now;
    play(el.getAttribute('data-sound-hover'));
  });

  window.Sound = {
    play: play,
    isEnabled: function () { return enabled; },
    setEnabled: function (on) {
      enabled = !!on;
    },
    // Solo para pruebas: renderiza un sonido sintetizado sin reproducirlo
    _render: function (name, variant) {
      var c = new OfflineAudioContext(1, 44100, 44100);
      var g = c.createGain(); g.gain.value = 0.5; g.connect(c.destination);
      SYNTH[name](c, g, makeNoise(c), 0.005, variant);
      return c.startRendering();
    }
  };
})();
