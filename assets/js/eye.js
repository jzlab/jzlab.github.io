/* The jZ eye.
   - The iris follows the pointer.
   - Clicking anywhere fires a laser from the iris; the hit leaves a scorch mark,
     sparks and a puff of smoke. Scorch marks stay until the page is left.
   - Clicking the eye itself five times in a row makes it blink.
   - "laser: on/off" toggles are remembered per browser. Off by default for
     visitors who ask for reduced motion. */
(function () {
  var eye = document.querySelector('.eye');
  if (!eye) return;
  var iris = eye.querySelector('.iris');
  var toggles = Array.prototype.slice.call(document.querySelectorAll('.laser-toggle'));
  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ---------- Settings ----------
  var KEY = 'jz-laser';
  var laserOn = !reduce;
  try {
    var saved = localStorage.getItem(KEY);
    if (saved === 'on') laserOn = true;
    if (saved === 'off') laserOn = false;
  } catch (e) {}

  function syncToggles() {
    toggles.forEach(function (t) {
      t.setAttribute('aria-pressed', laserOn ? 'true' : 'false');
      t.textContent = 'laser: ' + (laserOn ? 'on' : 'off');
    });
    document.querySelectorAll('.laser-hint').forEach(function (h) { h.hidden = !laserOn; });
  }
  toggles.forEach(function (t) {
    t.addEventListener('click', function (e) {
      e.stopPropagation();
      laserOn = !laserOn;
      try { localStorage.setItem(KEY, laserOn ? 'on' : 'off'); } catch (err) {}
      syncToggles();
    });
  });
  syncToggles();

  // ---------- Gaze ----------
  var lastX = innerWidth / 2, lastY = innerHeight / 2;
  function look(x, y) {
    lastX = x; lastY = y;
    if (reduce) return;
    var r = eye.getBoundingClientRect();
    var dx = x - (r.left + r.width / 2), dy = y - (r.top + r.height / 2);
    var d = Math.sqrt(dx * dx + dy * dy) || 1;
    var k = Math.min(r.width * 0.2, d / 6) / d;
    iris.style.transform = 'translate(' + (dx * k).toFixed(1) + 'px,' + (dy * k).toFixed(1) + 'px)';
  }
  addEventListener('pointermove', function (e) { look(e.clientX, e.clientY); }, { passive: true });
  addEventListener('scroll', function () { look(lastX, lastY); }, { passive: true });

  // ---------- Blink easter egg ----------
  var pokes = 0, pokeTimer;
  eye.addEventListener('click', function (e) {
    e.stopPropagation(); // poking the eye never fires the laser
    pokes++;
    clearTimeout(pokeTimer);
    pokeTimer = setTimeout(function () { pokes = 0; }, 1200);
    if (pokes >= 5) {
      pokes = 0;
      eye.classList.remove('blink');
      void eye.offsetWidth;
      eye.classList.add('blink');
    }
  });

  // ---------- Laser ----------
  var canvas = document.createElement('canvas');
  canvas.className = 'laser-canvas';
  canvas.setAttribute('aria-hidden', 'true');
  document.body.appendChild(canvas);
  var ctx = canvas.getContext('2d');

  var burns = document.createElement('div');
  burns.className = 'burns';
  burns.setAttribute('aria-hidden', 'true');
  document.body.appendChild(burns);

  function resize() {
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(innerWidth * dpr);
    canvas.height = Math.round(innerHeight * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  resize();
  addEventListener('resize', resize);

  // Everything is stored in page coordinates so effects stay put while scrolling.
  var beams = [], sparks = [], smoke = [];
  var running = false, lastT = 0;
  var MAX_BURNS = 60;

  function fire(px, py) {
    var r = iris.getBoundingClientRect();
    beams.push({ sx: r.left + r.width / 2 + scrollX, sy: r.top + r.height / 2 + scrollY, tx: px, ty: py, t: 0 });
    eye.classList.add('firing');
    clearTimeout(fire.timer);
    fire.timer = setTimeout(function () { eye.classList.remove('firing'); }, 280);
    setTimeout(function () { impact(px, py); }, 70);
    start();
  }

  function impact(x, y) {
    var s = 26 + Math.random() * 20;
    var mark = document.createElement('div');
    mark.className = 'scorch';
    mark.style.cssText = 'left:' + x + 'px;top:' + y + 'px;width:' + s + 'px;height:' + s +
      'px;transform:translate(-50%,-50%) rotate(' + Math.round(Math.random() * 360) + 'deg)';
    if (!reduce) mark.appendChild(document.createElement('i'));
    burns.appendChild(mark);
    while (burns.children.length > MAX_BURNS) burns.removeChild(burns.firstChild);

    for (var i = 0; i < 16; i++) {
      var a = Math.random() * Math.PI * 2, v = 1.5 + Math.random() * 4.5;
      sparks.push({ x: x, y: y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 2.5, life: 1, size: 1 + Math.random() * 1.8 });
    }
    for (var j = 0; j < 9; j++) {
      smoke.push({ x: x + (Math.random() - 0.5) * 10, y: y, vx: (Math.random() - 0.5) * 0.5, vy: -0.5 - Math.random() * 0.7,
                   r: 4 + Math.random() * 5, life: 1, delay: j * 0.07 });
    }
    start();
  }

  function start() {
    if (running) return;
    running = true;
    lastT = performance.now();
    requestAnimationFrame(frame);
  }

  var BEAM_GROW = 0.07, BEAM_HOLD = 0.1, BEAM_FADE = 0.2;

  function frame(now) {
    var dt = Math.min(0.05, (now - lastT) / 1000);
    lastT = now;
    var ox = scrollX, oy = scrollY;
    ctx.clearRect(0, 0, innerWidth, innerHeight);

    // Beams
    ctx.lineCap = 'round';
    for (var b = beams.length - 1; b >= 0; b--) {
      var beam = beams[b];
      beam.t += dt;
      var p = Math.min(1, beam.t / BEAM_GROW);
      var alpha = beam.t < BEAM_GROW + BEAM_HOLD ? 1 : 1 - (beam.t - BEAM_GROW - BEAM_HOLD) / BEAM_FADE;
      if (alpha <= 0) { beams.splice(b, 1); continue; }
      var x1 = beam.sx - ox, y1 = beam.sy - oy;
      var x2 = x1 + (beam.tx - beam.sx) * p, y2 = y1 + (beam.ty - beam.sy) * p;
      var flicker = 0.85 + Math.random() * 0.15;
      ctx.save();
      ctx.shadowColor = 'rgba(255,30,20,' + alpha + ')';
      ctx.shadowBlur = 22;
      ctx.strokeStyle = 'rgba(255,40,25,' + (0.45 * alpha * flicker) + ')';
      ctx.lineWidth = 11;
      line(x1, y1, x2, y2);
      ctx.shadowBlur = 8;
      ctx.strokeStyle = 'rgba(255,90,70,' + (0.9 * alpha) + ')';
      ctx.lineWidth = 4.5;
      line(x1, y1, x2, y2);
      ctx.shadowBlur = 0;
      ctx.strokeStyle = 'rgba(255,240,235,' + alpha + ')';
      ctx.lineWidth = 1.6;
      line(x1, y1, x2, y2);
      if (p === 1) { // impact flash
        var g = ctx.createRadialGradient(x2, y2, 0, x2, y2, 26);
        g.addColorStop(0, 'rgba(255,255,230,' + alpha + ')');
        g.addColorStop(0.35, 'rgba(255,140,40,' + (0.7 * alpha) + ')');
        g.addColorStop(1, 'rgba(255,60,0,0)');
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(x2, y2, 26, 0, Math.PI * 2); ctx.fill();
      }
      ctx.restore();
    }

    // Smoke (drawn under sparks)
    for (var s = smoke.length - 1; s >= 0; s--) {
      var m = smoke[s];
      if (m.delay > 0) { m.delay -= dt; continue; }
      m.x += m.vx * 60 * dt; m.y += m.vy * 60 * dt;
      m.vx += (Math.random() - 0.5) * 0.04;
      m.r += 16 * dt;
      m.life -= 0.45 * dt;
      if (m.life <= 0) { smoke.splice(s, 1); continue; }
      var sx = m.x - ox, sy = m.y - oy;
      var sg = ctx.createRadialGradient(sx, sy, 0, sx, sy, m.r);
      sg.addColorStop(0, 'rgba(85,85,92,' + (0.32 * m.life) + ')');
      sg.addColorStop(1, 'rgba(85,85,92,0)');
      ctx.fillStyle = sg;
      ctx.beginPath(); ctx.arc(sx, sy, m.r, 0, Math.PI * 2); ctx.fill();
    }

    // Sparks
    for (var k = sparks.length - 1; k >= 0; k--) {
      var sp = sparks[k];
      sp.vy += 14 * dt;
      sp.x += sp.vx * 60 * dt; sp.y += sp.vy * 60 * dt;
      sp.life -= 2 * dt;
      if (sp.life <= 0) { sparks.splice(k, 1); continue; }
      ctx.fillStyle = 'rgba(255,' + Math.round(150 + 90 * sp.life) + ',60,' + sp.life + ')';
      ctx.beginPath(); ctx.arc(sp.x - ox, sp.y - oy, sp.size, 0, Math.PI * 2); ctx.fill();
    }

    if (beams.length || sparks.length || smoke.length) {
      requestAnimationFrame(frame);
    } else {
      ctx.clearRect(0, 0, innerWidth, innerHeight);
      running = false;
    }
  }

  function line(x1, y1, x2, y2) {
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
  }

  document.addEventListener('click', function (e) {
    if (!laserOn || e.button !== 0 || e.defaultPrevented) return;
    var t = e.target;
    if (t.closest('input, textarea, select, label, button, .menu-btn, .laser-toggle')) return;
    var sel = window.getSelection && String(window.getSelection());
    if (sel) return;

    fire(e.pageX, e.pageY);

    // Let the shot land before following a link on this site.
    var a = t.closest('a[href]');
    if (a && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && !a.target && !a.hasAttribute('download')) {
      var url = new URL(a.href, location.href);
      var samePage = url.origin === location.origin && url.pathname === location.pathname && url.hash;
      if (url.origin === location.origin && !samePage) {
        e.preventDefault();
        setTimeout(function () { location.href = a.href; }, 260);
      }
    }
  });
})();
