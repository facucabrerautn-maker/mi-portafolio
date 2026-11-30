/* ==========================================================================
   Sonidos de la interfaz.
   - Casi todo se sintetiza con Web Audio: no hay archivos que descargar.
     (Solo "on" y "off", el sonido del botón de altavoz, vienen de assets/sounds/.)
   - Apagado por defecto: solo suena si la persona activa el botón de sonido de la cabecera.
   - Desde HTML:  data-sound="creamy"       → suena al hacer clic
                  data-sound-hover="blop"   → suena al pasar el cursor (nunca en pantallas táctiles)
   - Desde JS:    Sound.play('switch-on')
   - Nombres: creamy · switch-on · switch-off · lang · blop · card · on · off
   - Los enlaces con data-sound esperan un instante antes de cambiar de página (si el sonido está activo),
     para que se alcance a escuchar antes de que el navegador cargue la otra página.
   ========================================================================== */
(function () {
  'use strict';

  var FILES = {
    on:  { src: 'assets/sounds/on.mp3',  volume: 0.8 },
    off: { src: 'assets/sounds/off.mp3', volume: 0.8 }
  };

  var enabled = false;
  var ctx = null;
  var master = null;
  var noiseBuf = null;
  var cache = {};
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
    // Cabecera, "creamy": un deslizamiento suave y redondeado, como pasar la mano sobre algo blando.
    // Ruido muy filtrado que sube y baja de brillo con entrada lenta (sin golpe), más un tono bajo que se desliza.
    creamy: function (c, out, n, t) {
      var k = rand(0.96, 1.05);
      var dur = 0.26;
      // Estela de aire suave
      var src = c.createBufferSource();
      var bp = c.createBiquadFilter();
      var g = c.createGain();
      src.buffer = n; src.loop = true;
      bp.type = 'bandpass'; bp.Q.value = 0.9;
      bp.frequency.setValueAtTime(420 * k, t);
      bp.frequency.exponentialRampToValueAtTime(1050 * k, t + 0.1);
      bp.frequency.exponentialRampToValueAtTime(520 * k, t + dur);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(1.3, t + 0.05);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      var soft = c.createBiquadFilter();           // redondea: sin nada de agudos
      soft.type = 'lowpass'; soft.frequency.value = 1300; soft.Q.value = 0.4;
      src.connect(bp); bp.connect(soft); soft.connect(g); g.connect(out);
      src.start(t, Math.random() * 0.1); src.stop(t + dur + 0.02);
      // Cuerpo: un tono grave y redondo que sube y baja despacio
      var o = c.createOscillator();
      var og = c.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(230 * k, t);
      o.frequency.exponentialRampToValueAtTime(330 * k, t + 0.09);
      o.frequency.exponentialRampToValueAtTime(250 * k, t + dur);
      og.gain.setValueAtTime(0.0001, t);
      og.gain.linearRampToValueAtTime(0.3, t + 0.06);
      og.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(og); og.connect(out);
      o.start(t); o.stop(t + dur + 0.02);
    },

    // Interruptor de luz: dos "clacs" de plástico, el segundo más suave (resorte). Subir = más agudo.
    'switch-on': function (c, out, n, t) { lightSwitch(c, out, n, t, 1); },
    'switch-off': function (c, out, n, t) { lightSwitch(c, out, n, t, 0); },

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
    },

    // Idioma: dos notas suaves; ES suena más grave, EN más aguda
    lang: function (c, out, n, t, v) {
      var notes = v === 'en' ? [659, 880] : [523, 698];
      for (var i = 0; i < 2; i++) {
        tone(c, out, { t: t + i * 0.085, from: notes[i], dur: 0.2, gain: 0.32, attack: 0.006 });
        tone(c, out, { t: t + i * 0.085, from: notes[i] * 2, dur: 0.08, gain: 0.04, attack: 0.006 });
      }
    }
  };

  function lightSwitch(c, out, n, t, up) {
    var a = up ? 1900 : 1500;
    var b = up ? 1150 : 880;
    // Primer clac: seco y agudo
    burst(c, out, n, { t: t, filter: 'bandpass', freq: 2200, q: 0.6, dur: 0.012, gain: 0.45 });
    tone(c, out, { t: t, from: a, to: a * 0.6, sweep: 0.012, dur: 0.03, gain: 0.3, type: 'square', attack: 0.001 });
    tone(c, out, { t: t, from: 260, to: 150, sweep: 0.03, dur: 0.06, gain: 0.35 });
    // Segundo clac: el resorte, un poco más tarde y más grave
    var t2 = t + 0.05;
    burst(c, out, n, { t: t2, filter: 'bandpass', freq: 1800, q: 1, dur: 0.014, gain: 0.35 });
    tone(c, out, { t: t2, from: b, to: b * 0.65, sweep: 0.014, dur: 0.035, gain: 0.22, type: 'square', attack: 0.001 });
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

  function playFile(def) {
    var a = cache[def.src] || (cache[def.src] = new Audio(def.src));
    var node = a.cloneNode();
    node.volume = def.volume;
    var p = node.play();
    if (p && p.catch) p.catch(function () { /* el navegador aún no permite audio */ });
  }

  // options.force: suena aunque el sonido esté silenciado (para despedir el sonido con su "off")
  // options.variant: variante del sonido (p. ej. 'es' / 'en' en "lang")
  function play(name, options) {
    if (!(enabled || (options && options.force))) return;
    try {
      if (FILES[name]) return playFile(FILES[name]);
      var fn = SYNTH[name];
      var c = fn && audioCtx();
      if (c) fn(c, master, noiseBuf, c.currentTime + 0.005, options && options.variant);
    } catch (e) { /* sin audio: el sitio funciona igual */ }
  }

  /* ---------- Eventos por atributo ---------- */
  // Cuánto espera un enlace que cambia de página antes de navegar, para que su sonido se escuche entero
  var NAV_DELAY = { creamy: 200 };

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
      if (enabled) {
        Object.keys(FILES).forEach(function (k) {
          if (!cache[FILES[k].src]) cache[FILES[k].src] = new Audio(FILES[k].src);
        });
      }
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
