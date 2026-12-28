/* Small WebGL viewer for the keychain part (no library).
   var v = KeychainViewer(canvas);  v.draw({ rx, ry, x, y, size, cut, finish, box })
   size: part height as a share of the canvas height. cut: 0 to 1, how much is printed.
   finish: 0 steel, 1 copper, 2 printed plastic (or a blend between them as [from, to, mix]).
   box: opacity of the bounding box. Returns null if the browser has no WebGL. */
(function () {
  var VS = "attribute vec3 p;attribute vec3 n;uniform mat3 R;uniform vec4 T;uniform float asp;varying vec3 vN;varying vec3 vW;varying float vY;" +
    "void main(){vec3 w=R*p;vN=R*n;vW=w;vY=p.y;float z=6.0-w.z;" +
    "gl_Position=vec4((w.x*T.z*6.0/asp)+T.x*z,(w.y*T.z*6.0)+T.y*z,(z-6.0)*z*0.2,z);}";
  var FS = "precision highp float;varying vec3 vN;varying vec3 vW;varying float vY;uniform mat3 R;uniform float cut;uniform float line;uniform vec4 box;" +
    "uniform vec3 colA,colB;uniform vec3 matA,matB;uniform float mx;" +
    "float soft(float e,float w,float x){return smoothstep(e-w,e+w,x);}" +
    /* a photo studio: dark room, one big overhead softbox, two side strips, warm floor */
    "vec3 env(vec3 r,float g){vec3 c=mix(vec3(.16,.15,.14),vec3(.05,.06,.065),soft(0.,.5,r.y));" +
    "c+=vec3(1.55,1.5,1.38)*soft(.62,.05+g*.5,r.y)*(1.-soft(.75,.1+g*.4,abs(r.x)));" +
    "c+=vec3(.75,.88,.86)*soft(.72,.05+g*.4,-r.x)*(1.-soft(.62,.12+g*.3,abs(r.y)));" +
    "c+=vec3(.8,.62,.5)*soft(.84,.05+g*.4,r.x)*(1.-soft(.5,.12+g*.3,abs(r.y)));c+=vec3(.2,.2,.19)*soft(.3,.7,r.z);return c;}" +
    "void main(){if(line>.5){gl_FragColor=box;return;}if(vY>cut)discard;" +
    "vec3 cam=vec3(0.,0.,6.);vec3 d=normalize(vW-cam);" +
    "vec3 base=mix(colA,colB,mx);vec3 m=mix(matA,matB,mx);" +
    "if(!gl_FrontFacing){" + /* looking into the cut: draw a flat infill pattern on the cutting plane */
      "vec3 mc=cam*R;vec3 md=d*R;float t=(cut-mc.y)/md.y;vec3 q=mc+md*t;" +
      "vec2 u=vec2(q.x+q.z,q.x-q.z)*9.;vec2 a=abs(fract(u)-.5);float g=1.-smoothstep(.06,.13,min(a.x,a.y));" +
      "gl_FragColor=vec4(mix(base*.34,base*1.05,g),1.);return;}" +
    "vec3 N=normalize(vN);float lay=m.z;N=normalize(N+R*vec3(0.,1.,0.)*sin(vY*190.)*.16*lay);" +
    "vec3 r=reflect(d,N);float f=pow(1.-max(dot(-d,N),0.),5.);" +
    "vec3 dif=env(N,1.)*base*(1.-m.x)*1.15+base*.12*(1.-m.x);" +
    "vec3 spec=env(r,m.y)*mix(vec3(.045),base,m.x);spec+=env(r,m.y)*f*.5*(1.-m.y);" +
    "vec3 c=dif+spec;float edge=smoothstep(.035,0.,cut-vY)*step(cut,.985);c=mix(c,vec3(1.,.72,.3),edge*.85);" +
    "c=c/(1.+c*.28);gl_FragColor=vec4(pow(c,vec3(1./1.9)),1.);}";
  var FIN = [
    { c: [.58, .585, .57], m: [1, .12, 0] },
    { c: [.93, .47, .27], m: [1, .15, 0] },
    { c: [.86, .74, .53], m: [0, .75, 1] }
  ];
  var mesh;
  function unpack() {
    if (mesh) return mesh;
    var M = window.KEYCHAIN_MESH, s = atob(M.data), b = new Uint8Array(s.length), i;
    for (i = 0; i < s.length; i++) b[i] = s.charCodeAt(i);
    var V = M.verts, P = new Int16Array(b.buffer.slice(0, V * 6)), N = new Int8Array(b.buffer.slice(V * 6, V * 9));
    var pos = new Float32Array(V * 6);
    for (i = 0; i < V; i++) for (var k = 0; k < 3; k++) { pos[i * 6 + k] = P[i * 3 + k] / 32767; pos[i * 6 + 3 + k] = N[i * 3 + k] / 127; }
    mesh = { pos: pos, idx: new Uint16Array(b.buffer.slice(V * 9)), n: M.indices };
    return mesh;
  }
  window.KeychainViewer = function (canvas) {
    if (!window.KEYCHAIN_MESH) return null;
    var gl = canvas.getContext("webgl", { antialias: true, alpha: true, premultipliedAlpha: true });
    if (!gl) return null;
    function sh(t, s) { var o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); return o; }
    var pr, U, A, vb, ib, lb, m = unpack();
    function setup() {
      pr = gl.createProgram();
      gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(pr);
      if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) return false;
      gl.useProgram(pr); U = {};
      ["R", "T", "asp", "cut", "line", "box", "colA", "colB", "matA", "matB", "mx"].forEach(function (k) { U[k] = gl.getUniformLocation(pr, k); });
      A = [gl.getAttribLocation(pr, "p"), gl.getAttribLocation(pr, "n")];
      vb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, m.pos, gl.STATIC_DRAW);
      ib = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, m.idx, gl.STATIC_DRAW);
      var X = .677, Y = 1, L = [], c = [[-X, -X], [X, -X], [X, X], [-X, X]];
      for (var i = 0; i < 4; i++) { var a = c[i], b = c[(i + 1) % 4]; [[a, -Y, b, -Y], [a, Y, b, Y], [a, -Y, a, Y]].forEach(function (e) { L.push(e[0][0], e[1], e[0][1], 0, 0, 0, e[2][0], e[3], e[2][1], 0, 0, 0); }); }
      lb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, lb); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(L), gl.STATIC_DRAW);
      gl.enable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      return true;
    }
    if (!setup()) return null;
    var last = null, api;
    canvas.addEventListener("webglcontextlost", function (e) { e.preventDefault(); });
    canvas.addEventListener("webglcontextrestored", function () { setup(); if (last) api.draw(last); });
    function bind(buf) {
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      for (var i = 0; i < 2; i++) { gl.enableVertexAttribArray(A[i]); gl.vertexAttribPointer(A[i], 3, gl.FLOAT, false, 24, i * 12); }
    }
    api = { draw: function (o) {
      last = o;
      var dpr = Math.min(window.devicePixelRatio || 1, 2), w = Math.round(canvas.clientWidth * dpr), h = Math.round(canvas.clientHeight * dpr);
      if (!w || !h) return;
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
      gl.viewport(0, 0, w, h); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      var cx = Math.cos(o.rx), sx = Math.sin(o.rx), cy = Math.cos(o.ry), sy = Math.sin(o.ry);
      gl.uniformMatrix3fv(U.R, false, [cy, sx * sy, -cx * sy, 0, cx, sx, sy, -sx * cy, cx * cy]);
      gl.uniform4f(U.T, o.x || 0, o.y || 0, o.size, 0); gl.uniform1f(U.asp, w / h);
      gl.uniform1f(U.cut, o.cut == null ? 2 : -1.001 + o.cut * 2.01);
      var f = Array.isArray(o.finish) ? o.finish : [o.finish, o.finish, 0], a = FIN[f[0]], b = FIN[f[1]];
      gl.uniform3fv(U.colA, a.c); gl.uniform3fv(U.colB, b.c); gl.uniform3fv(U.matA, a.m); gl.uniform3fv(U.matB, b.m); gl.uniform1f(U.mx, f[2]);
      gl.uniform1f(U.line, 0); bind(vb); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
      gl.drawElements(gl.TRIANGLES, m.n, gl.UNSIGNED_SHORT, 0);
      if (o.box > .01) { gl.uniform1f(U.line, 1); gl.uniform4f(U.box, .94, .82, .46, o.box); bind(lb); gl.drawArrays(gl.LINES, 0, 24); }
    } };
    return api;
  };
})();
