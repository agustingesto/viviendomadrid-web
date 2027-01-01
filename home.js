/* Home de Viviendo Madrid: los 131 barrios como piezas 3D movidas por el scroll (WebGL sin librerías).
   Cada escena del HTML (data-escena) tiene en ESCENAS su cámara de inicio y de fin. Distancias en km. */
(async () => {
  const raiz = document.documentElement, lienzo = document.getElementById('mapa');
  const quieto = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const gl = lienzo.getContext('webgl', { antialias: true, alpha: true, premultipliedAlpha: true });
  const secciones = [...document.querySelectorAll('[data-escena]')];
  const sinMapa = () => {
    raiz.classList.add('plano');
    secciones.forEach(s => { s.style.setProperty('--v', 1); s.style.setProperty('--r', 1); });
  };
  if (!gl) return sinMapa();
  let barrios;
  try { barrios = await (await fetch('/barrios.json')).json(); } catch (e) { return sinMapa(); }

  // ---------- geometría ----------
  let semilla = 7;
  const azar = () => (semilla = (semilla * 16807) % 2147483647) / 2147483647;
  const vertical = () => innerWidth / innerHeight < 1;
  const eraVertical = vertical();
  const PASO = 14, datos = [];
  const PIEZA = 'Los Jerónimos';
  for (const b of barrios) {
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
    for (const p of b.p) for (let i = 0; i < p[0].length; i += 2) {
      x0 = Math.min(x0, p[0][i]); x1 = Math.max(x1, p[0][i]); y0 = Math.min(y0, p[0][i + 1]); y1 = Math.max(y1, p[0][i + 1]);
    }
    const c = b.c = [(x0 + x1) / 2000, (y0 + y1) / 2000], tam = Math.max(x1 - x0, y1 - y0) / 1000;
    if (b.n === PIEZA) b.g = 4;
    // sitio de la pieza suelta, dejando libre el título
    let ex, ey, n = 0;
    do { ex = azar() * 2 - 1; ey = azar() * 2 - 1; }
    while (n++ < 40 && (eraVertical ? ey < .24 && azar() < .93 : ex < .2 && ey < .74 && azar() < .95));
    const comun = [c[0], c[1], ex, ey, azar(), Math.min(3, Math.max(.16, 3.3 / tam)) * (eraVertical ? .62 : 1), b.d, b.g];
    const v = (x, y, alto, nx, ny) => datos.push(x / 1000, y / 1000, alto, nx, ny, ...comun, 0);
    for (const poli of b.p) {
      const plano = [], huecos = [];
      poli.forEach((anillo, k) => {
        if (k) huecos.push(plano.length / 2);
        for (const q of anillo) plano.push(q);
        let area = 0; const m = anillo.length;
        for (let i = 0; i < m; i += 2) area += anillo[i] * anillo[(i + 3) % m] - anillo[(i + 2) % m] * anillo[i + 1];
        const s = (area > 0) === (k === 0) ? 1 : -1;
        for (let i = 0; i < m; i += 2) {
          const ax = anillo[i], ay = anillo[i + 1], bx = anillo[(i + 2) % m], by = anillo[(i + 3) % m];
          const l = Math.hypot(bx - ax, by - ay) || 1, nx = s * (by - ay) / l, ny = -s * (bx - ax) / l;
          v(ax, ay, 0, nx, ny); v(bx, by, 0, nx, ny); v(bx, by, 1, nx, ny);
          v(ax, ay, 0, nx, ny); v(bx, by, 1, nx, ny); v(ax, ay, 1, nx, ny);
        }
      });
      const tri = (earcut.default || earcut)(plano, huecos);
      for (const i of tri) v(plano[2 * i], plano[2 * i + 1], 1, 0, 0);
    }
  }
  const total = datos.length / PASO;

  // ---------- programa ----------
  const VS = `
  attribute vec3 aP; attribute vec2 aN; attribute vec4 aC; attribute vec4 aR;
  uniform mat4 uVP; uniform vec2 uDes, uAmp; uniform vec3 uCam; uniform float uEx, uSube, uT, uSombra, uCae;
  uniform vec4 uG; uniform vec3 uTapa, uLado, uMarca, uSuelta;
  varying vec3 vCol;
  mat2 giro(float a){ float c=cos(a), s=sin(a); return mat2(c,s,-s,c); }
  void main(){
    float az=aR.x, g=aR.w;
    float e = clamp(uEx*1.7 - az*.7, 0., 1.); e = e*e*(3.-2.*e);
    float marca = g==1. ? uG.x : g==2. ? uG.y : g==3. ? uG.z : 0.;
    float pieza = g==4. ? 1. : 0.;
    float esc = mix(1., aR.y, e);
    float alto = mix(.26, .7, e) + aR.z*.0072*uSube + marca*.35;
    vec3 p = vec3((aP.xy-aC.xy)*esc, aP.z*alto);
    vec3 n = aN==vec2(0.) ? vec3(0.,0.,1.) : vec3(aN,0.);
    float a = e*((az-.5)*5. + uT*(az-.5)*.5) + pieza*uCae*1.1;
    float b = e*(sin(az*40.)*.75 + sin(uT*.6+az*20.)*.12) + pieza*uCae*.35;
    p.xy = giro(a)*p.xy; n.xy = giro(a)*n.xy;
    p.yz = giro(b)*p.yz; n.yz = giro(b)*n.yz;
    vec2 centro = mix(aC.xy, uCam.xy + aC.zw*uAmp, e);
    p.xy += centro;
    p.z += e*(1.5 + az*4. + sin(uT*.8+az*30.)*.35) + pieza*uCae*6.;
    if (uSombra>.5) { p.xy += vec2(.55,.38)*max(p.z,0.); p.z = 0.; }
    vec4 q = uVP*vec4(p,1.);
    q.xy += uDes*q.w;
    gl_Position = q;
    float luz = clamp(dot(n, normalize(vec3(-.5,-.62,.9))), 0., 1.);
    vec3 tapa = mix(mix(uTapa, uLado, .5*fract(az*17.)*fract(az*17.)), uMarca, marca);
    vec3 lado = mix(uLado, uMarca*.72, marca);
    tapa = mix(tapa, uSuelta, pieza*step(.001,uG.w)*uG.w);
    lado = mix(lado, uSuelta*.74, pieza*uG.w);
    vCol = mix(lado*(.72+.5*luz), tapa*(.72+.37*luz), smoothstep(.35,.75,abs(n.z)*step(aN.x*aN.x+aN.y*aN.y,.5)+.0));
  }`;
  const FS = `precision highp float; varying vec3 vCol; uniform float uSombra, uOp, uVelo; uniform vec3 uRes, uFondo;
  void main(){ float s = uRes.z>.5 ? smoothstep(.53,.68,gl_FragCoord.y/uRes.y) : smoothstep(.3,.52,gl_FragCoord.x/uRes.x); float o = uOp*mix(1.,s,uVelo); gl_FragColor = uSombra>.5 ? vec4(uFondo*(1.-.15*o), 1.) : vec4(mix(uFondo, vCol, o), 1.); }`;
  const prog = gl.createProgram();
  for (const [t, s] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, FS]]) {
    const h = gl.createShader(t); gl.shaderSource(h, s); gl.compileShader(h);
    if (!gl.getShaderParameter(h, gl.COMPILE_STATUS)) { console.error(gl.getShaderInfoLog(h)); return sinMapa(); }
    gl.attachShader(prog, h);
  }
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { console.error(gl.getProgramInfoLog(prog)); return sinMapa(); }
  gl.useProgram(prog);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(datos), gl.STATIC_DRAW);
  [['aP', 3, 0], ['aN', 2, 3], ['aC', 4, 5], ['aR', 4, 9]].forEach(([n, t, d]) => {
    const l = gl.getAttribLocation(prog, n); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, t, gl.FLOAT, false, PASO * 4, d * 4);
  });
  const U = {}; 'uVP uDes uAmp uCam uEx uSube uT uSombra uCae uG uTapa uLado uMarca uSuelta uOp uVelo uRes uFondo'.split(' ').forEach(n => U[n] = gl.getUniformLocation(prog, n));

  // ---------- escenas ----------
  const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255);
  const de = n => barrios.find(b => b.n === n).c;
  const AM = hex('#FFC629'), CR = hex('#F6F1E9'), NE = hex('#1E1E1E');
  const claro = { fondo: CR, tapa: hex('#FFFDF7'), lado: hex('#CDBFA8') };
  const base = { x: 0, y: 1, d: 60, inc: 60, rum: 0, ex: 0, sube: 0, g1: 0, g2: 0, g3: 0, g4: 0, cae: 0, sx: .42, velo: 1, op: 1, ...claro, suelta: AM };
  const E = (a, b) => [{ ...base, ...a }, { ...base, ...a, ...b }];
  const amarillo = { fondo: AM, tapa: hex('#FFF9EA'), lado: hex('#E3A500') };
  const [ax, ay] = de('Acacias'), [hx, hy] = de('Hispanoamérica'), [jx, jy] = de(PIEZA);
  const sal = ['Recoletos', 'Goya', 'Lista', 'Castellana'].map(de), sx = (sal[0][0] + sal[1][0] + sal[2][0] + sal[3][0]) / 4, sy = (sal[0][1] + sal[1][1] + sal[2][1] + sal[3][1]) / 4;
  const ESCENAS = {
    inicio: E({ ...amarillo, velo: 0, ex: 1, sx: 0, d: 60, inc: 72 }, {}),
    puzle: E({ velo: 0, ex: .92, y: 5.5, d: 84, inc: 74 }, { velo: 1, ex: 0, inc: 66 }),
    altura: E({ y: 2, d: 62, inc: 50, rum: -12 }, { sube: 1, y: -.2, d: 40, inc: 34, rum: 22 }),
    acacias: E({ x: ax, y: ay, d: 13, inc: 48, rum: 14, sube: .3, g1: 1 }, { rum: -12, d: 11 }),
    salamanca: E({ x: sx, y: sy, d: 17, inc: 46, rum: -16, sube: .3, g2: 1 }, { rum: 12, d: 15 }),
    hispano: E({ x: hx, y: hy, d: 14, inc: 48, rum: 16, sube: .3, g3: 1 }, { rum: -12, d: 12 }),
    balanza: E({ fondo: NE, tapa: hex('#343434'), lado: hex('#262626'), velo: 0, sx: 0, y: 1, d: 46, inc: 78 }, { rum: 14, d: 42 }),
    maleta: E({ op: 0, sx: 0, d: 40, inc: 80 }, {}),
    final: E({ ...amarillo, tapa: hex('#2A2A2A'), lado: hex('#141414'), suelta: CR, g4: 1, cae: 1, x: jx, y: jy, d: 30, inc: 58, rum: -18 }, { cae: 0, x: jx - 1.5, y: 2.6, d: 52, inc: 62, rum: 6, velo: 0, sx: .5 }),
  };
  if (eraVertical) Object.assign(ESCENAS.final[1], { d: 46, y: 0, velo: 1 });
  const ETIQ = [['San Diego', 'altura', 1], ['Acacias', 'acacias'], ['Hispanoamérica', 'hispano'], ['Recoletos', 'salamanca'], ['Goya', 'salamanca'], ['Lista', 'salamanca'], ['Castellana', 'salamanca']].filter(e => !eraVertical || e[1] !== 'salamanca')
    .map(([n, e, tarde]) => {
      const el = document.createElement('span'), b = barrios.find(q => q.n === n);
      el.textContent = e === 'salamanca' ? n : `${n}: ${b.d} ${raiz.dataset.densidad}`;
      document.getElementById('etiquetas').append(el);
      return { el, b, e, tarde };
    });

  // ---------- scroll → estado ----------
  const lim = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const suave = t => t * t * (3 - 2 * t);
  const mezcla = (a, b, t) => { const o = {}; for (const k in a) o[k] = Array.isArray(a[k]) ? a[k].map((v, i) => v + (b[k][i] - v) * t) : a[k] + (b[k] - a[k]) * t; return o; };
  let tramos = [], W = 0, H = 0, hasta = 1;
  function medir() {
    W = innerWidth; H = innerHeight;
    const dpr = Math.min(devicePixelRatio || 1, 2), r = lienzo.getBoundingClientRect();
    lienzo.width = Math.round(r.width * dpr); lienzo.height = Math.round(r.height * dpr);
    gl.viewport(0, 0, lienzo.width, lienzo.height);
    tramos = secciones.map(s => {
      const t = s.getBoundingClientRect().top + scrollY;
      return { s, n: s.dataset.escena, a: t, b: Math.max(t + 1, t + s.offsetHeight - H) };
    });
    hasta = document.documentElement.scrollHeight - H;
  }
  function estado(y) {
    for (let i = 0; i < tramos.length; i++) {
      const t = tramos[i], K = ESCENAS[t.n];
      if (y <= t.b || i === tramos.length - 1) return mezcla(K[0], K[1], suave(lim((y - t.a) / (t.b - t.a))));
      const s = tramos[i + 1];
      if (y < s.a) return mezcla(K[1], ESCENAS[s.n][0], suave((y - t.b) / (s.a - t.b)));
    }
  }
  function textos(y) {
    for (const t of tramos) {
      if (y < t.a - H * 1.2 || y > t.b + H * 1.2) continue;
      const p = (y - t.a) / (t.b - t.a), ultimo = t.n === 'final';
      const v = lim((y - t.a + H * .3) / (H * .4)) * (ultimo ? 1 : lim((t.b + H * .3 - y) / (H * .35)));
      t.s.style.setProperty('--v', suave(v).toFixed(3));
      const r = t.n === 'inicio' ? 1 : t.n === 'maleta' ? (y - t.a + H * .55) / (H * .4) : (y - t.a) / (H * .35);
      t.s.style.setProperty('--r', suave(lim(r)).toFixed(3));
      if (t.n === 'balanza') t.s.style.setProperty('--g', (-.16 + .32 * suave(lim((p - .25) / .5))).toFixed(4));
    }
  }

  // ---------- dibujo ----------
  const rad = Math.PI / 180;
  function camara(c, alt) {
    const asp = W / H, d = c.d * (asp < 1 ? Math.min(1.75, 1 / (asp * 1.25)) : 1);
    const p = c.inc * rad, r = c.rum * rad;
    const D = [Math.sin(r) * Math.cos(p), -Math.cos(r) * Math.cos(p), Math.sin(p)], R = [Math.cos(r), Math.sin(r), 0];
    const A = [D[1] * R[2] - D[2] * R[1], D[2] * R[0] - D[0] * R[2], D[0] * R[1] - D[1] * R[0]];
    const ojo = [c.x + D[0] * d, c.y + D[1] * d, D[2] * d], pt = (v) => -(v[0] * ojo[0] + v[1] * ojo[1] + v[2] * ojo[2]);
    const f = 1 / Math.tan(15 * rad), n = d * .15, l = d * 3, k = (l + n) / (n - l), q = 2 * l * n / (n - l);
    const fx = f / asp, tR = pt(R), tA = pt(A), tD = pt(D);
    return { d, asp, m: new Float32Array([fx * R[0], f * A[0], k * D[0], -D[0], fx * R[1], f * A[1], k * D[1], -D[1], fx * R[2], f * A[2], k * D[2], -D[2], fx * tR, f * tA, k * tD + q, -tD]) };
  }
  function dibujar(c, t) {
    const v = camara(c), alto = vertical();
    const des = alto ? [0, c.sx ? .42 : 0] : [c.sx, 0];
    document.body.style.backgroundColor = `rgb(${c.fondo.map(q => Math.round(q * 255))})`;
    gl.clearColor(...c.fondo, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    if (c.op > .004) {
      const mh = v.d * Math.tan(15 * rad);
      gl.uniformMatrix4fv(U.uVP, false, v.m); gl.uniform2fv(U.uDes, des);
      gl.uniform2f(U.uAmp, mh * v.asp * 1.02, mh * 1.05); gl.uniform3f(U.uCam, c.x - des[0] * mh * v.asp * c.ex, c.y - des[1] * mh * c.ex, 0);
      gl.uniform1f(U.uEx, c.ex); gl.uniform1f(U.uSube, c.sube); gl.uniform1f(U.uT, t); gl.uniform1f(U.uCae, c.cae); gl.uniform1f(U.uOp, c.op); gl.uniform1f(U.uVelo, c.velo); gl.uniform3fv(U.uFondo, c.fondo); gl.uniform3f(U.uRes, lienzo.width, lienzo.height, alto ? 1 : 0);
      gl.uniform4f(U.uG, c.g1, c.g2, c.g3, c.g4);
      gl.uniform3fv(U.uTapa, c.tapa); gl.uniform3fv(U.uLado, c.lado); gl.uniform3fv(U.uMarca, AM); gl.uniform3fv(U.uSuelta, c.suelta);
      gl.disable(gl.DEPTH_TEST); gl.uniform1f(U.uSombra, 1); gl.drawArrays(gl.TRIANGLES, 0, total);
      gl.enable(gl.DEPTH_TEST); gl.uniform1f(U.uSombra, 0); gl.drawArrays(gl.TRIANGLES, 0, total);
    }
    for (const e of ETIQ) {
      const f = { altura: c.sube > .6 && c.d > 30 ? lim((c.sube - .6) * 4) : 0, acacias: c.g1, salamanca: c.g2, hispano: c.g3 }[e.e], o = lim(f * 4 - 3);
      e.el.style.opacity = o;
      if (!o) continue;
      const z = .12 + e.b.d * .0072 * c.sube + (e.e === 'altura' ? 0 : .35), m = v.m, [x, y] = e.b.c;
      const w = m[3] * x + m[7] * y + m[11] * z + m[15];
      const px = ((m[0] * x + m[4] * y + m[8] * z + m[12]) / w + des[0] + 1) / 2 * W, py = (1 - (m[1] * x + m[5] * y + m[9] * z + m[13]) / w - des[1]) / 2 * lienzo.clientHeight;
      const an = e.el.offsetWidth, ix = lim(px - an / 2, 8, W - an - 8);
      e.el.style.transform = `translate(${ix.toFixed(1)}px, ${(py - e.el.offsetHeight - 26).toFixed(1)}px)`;
    }
  }

  // ---------- bucle: solo dibuja si algo se mueve ----------
  // al cambiar de idioma se sigue en el mismo punto de la página
  const guardado = sessionStorage.getItem('punto');
  if (guardado) { sessionStorage.removeItem('punto'); scrollTo(0, guardado * (raiz.scrollHeight - innerHeight)); }
  document.querySelectorAll('.idiomas a').forEach(a => a.addEventListener('click', () => sessionStorage.setItem('punto', scrollY / (raiz.scrollHeight - innerHeight))));
  let y = scrollY, pedido = 0, antes = 0;
  function paso(ahora) {
    pedido = 0;
    const dt = Math.min(.05, (ahora - antes) / 1000 || .016); antes = ahora;
    const meta = scrollY;
    y = quieto ? meta : y + (meta - y) * (1 - Math.exp(-dt * 9));
    if (Math.abs(meta - y) < .4) y = meta;
    let c = estado(y);
    if (quieto) c = { ...c, ex: 0, sube: 0, cae: 0, rum: 0, inc: 60, d: Math.max(c.d, 20) };
    textos(y); dibujar(c, quieto ? 0 : ahora / 1000);
    if (!quieto && (y !== meta || c.ex > .01)) pedir();
  }
  const pedir = () => { if (!pedido) pedido = requestAnimationFrame(paso); };
  addEventListener('scroll', pedir, { passive: true });
  addEventListener('resize', () => { if (vertical() !== eraVertical && innerWidth !== W) return location.reload(); medir(); pedir(); });
  addEventListener('load', () => { medir(); pedir(); });
  lienzo.addEventListener('webglcontextlost', sinMapa);
  medir(); pedir();
})().catch(e => {
  console.error(e);
  document.documentElement.classList.add('plano');
  document.querySelectorAll('[data-escena]').forEach(s => s.style.setProperty('--v', 1));
});
