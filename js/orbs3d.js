// Blue / Red / Purple for the Honored One section, in three.js (WebGL).
// Planet-like spheres: cloudy fbm surface with dark continents, light ribbons sweeping
// across, rim light and film grain; a soft halo, ribbons trailing out behind each one,
// and a cloud of dust orbiting and streaming off it.
// finale.js owns the motion (where each orb is, how big, how visible) and calls
// window.HoOrbs3D.render(state) every frame; this file only draws. If three.js fails to
// load, finale.js keeps drawing its 2D spheres.
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js';

const canvas = document.getElementById('hoGL');
if (canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance' });
  renderer.setClearColor(0x000000, 1);          // black + CSS screen blend = pure light over the page
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, -5000, 5000);
  let W = 0, H = 0;
  function size() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (w === W && h === H) return;
    W = w; H = h;
    renderer.setPixelRatio(Math.min(2, devicePixelRatio || 1));
    renderer.setSize(W, H, false);
    camera.left = -W / 2; camera.right = W / 2; camera.top = H / 2; camera.bottom = -H / 2;
    camera.updateProjectionMatrix();
  }

  const NOISE = /* glsl */`
    vec3 mod289(vec3 x){return x-floor(x*(1./289.))*289.;}
    vec4 mod289(vec4 x){return x-floor(x*(1./289.))*289.;}
    vec4 permute(vec4 x){return mod289(((x*34.)+1.)*x);}
    vec4 taylorInvSqrt(vec4 r){return 1.79284291400159-.85373472095314*r;}
    float snoise(vec3 v){
      const vec2 C=vec2(1./6.,1./3.); const vec4 D=vec4(0.,.5,1.,2.);
      vec3 i=floor(v+dot(v,C.yyy)); vec3 x0=v-i+dot(i,C.xxx);
      vec3 g=step(x0.yzx,x0.xyz); vec3 l=1.-g; vec3 i1=min(g.xyz,l.zxy); vec3 i2=max(g.xyz,l.zxy);
      vec3 x1=x0-i1+C.xxx; vec3 x2=x0-i2+C.yyy; vec3 x3=x0-D.yyy;
      i=mod289(i);
      vec4 p=permute(permute(permute(i.z+vec4(0.,i1.z,i2.z,1.))+i.y+vec4(0.,i1.y,i2.y,1.))+i.x+vec4(0.,i1.x,i2.x,1.));
      float n_=.142857142857; vec3 ns=n_*D.wyz-D.xzx;
      vec4 j=p-49.*floor(p*ns.z*ns.z); vec4 x_=floor(j*ns.z); vec4 y_=floor(j-7.*x_);
      vec4 x=x_*ns.x+ns.yyyy; vec4 y=y_*ns.x+ns.yyyy; vec4 h=1.-abs(x)-abs(y);
      vec4 b0=vec4(x.xy,y.xy); vec4 b1=vec4(x.zw,y.zw);
      vec4 s0=floor(b0)*2.+1.; vec4 s1=floor(b1)*2.+1.; vec4 sh=-step(h,vec4(0.));
      vec4 a0=b0.xzyw+s0.xzyw*sh.xxyy; vec4 a1=b1.xzyw+s1.xzyw*sh.zzww;
      vec3 p0=vec3(a0.xy,h.x); vec3 p1=vec3(a0.zw,h.y); vec3 p2=vec3(a1.xy,h.z); vec3 p3=vec3(a1.zw,h.w);
      vec4 norm=taylorInvSqrt(vec4(dot(p0,p0),dot(p1,p1),dot(p2,p2),dot(p3,p3)));
      p0*=norm.x; p1*=norm.y; p2*=norm.z; p3*=norm.w;
      vec4 m=max(.6-vec4(dot(x0,x0),dot(x1,x1),dot(x2,x2),dot(x3,x3)),0.); m=m*m;
      return 42.*dot(m*m,vec4(dot(p0,x0),dot(p1,x1),dot(p2,x2),dot(p3,x3)));
    }
    float fbm(vec3 p){ float a=.5, s=0.; for(int i=0;i<5;i++){ s+=a*snoise(p); p=p*2.03+vec3(1.7,9.2,3.1); a*=.5; } return s; }
    float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
  `;

  const PAL = {
    blue:   { dark: '#0a1650', base: '#2f6fe6', light: '#a8e6ff', band: '#5cc8ff', dust: '#9fe2ff' },
    red:    { dark: '#3a0414', base: '#c81f55', light: '#ff9cc0', band: '#ff4f9a', dust: '#ff8fb8' },
    purple: { dark: '#1c0640', base: '#7a3bea', light: '#e6d2ff', band: '#b685ff', dust: '#d9c2ff' },
  };
  const col = (h) => new THREE.Color(h);

  // ---------- sphere ----------
  const sphereGeo = new THREE.SphereGeometry(1, 160, 96);
  function sphereMat(p, seed, dir) {
    return new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, depthTest: false,
      uniforms: {
        uTime: { value: 0 }, uAlpha: { value: 1 }, uSeed: { value: seed }, uDir: { value: dir },
        cDark: { value: col(p.dark) }, cBase: { value: col(p.base) }, cLight: { value: col(p.light) }, cBand: { value: col(p.band) },
      },
      vertexShader: /* glsl */`
        varying vec3 vN; varying vec3 vP;
        void main(){ vP = position; vN = normalize(normalMatrix * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
      fragmentShader: /* glsl */`
        uniform float uTime, uAlpha, uSeed, uDir; uniform vec3 cDark, cBase, cLight, cBand;
        varying vec3 vN; varying vec3 vP;
        ${NOISE}
        void main(){
          vec3 p = vP;
          float n  = fbm(p * 1.5 + uSeed);                                   // continents
          float n2 = fbm(p * 4.2 + vec3(0., uTime * .04, uSeed * 2.));        // clouds
          float n3 = snoise(p * 18. + uSeed);                                  // fine texture
          vec3 c = mix(cBase, cDark, smoothstep(-.05, .45, n) * .9);
          c = mix(c, cLight, smoothstep(.15, .75, n2) * .6);
          c *= .88 + .12 * n3;
          // ribbons of light sweeping across the surface
          float warp = fbm(vec3(p.x * 1.3 - uTime * .22 * uDir, p.y * 1.8, p.z + uSeed));
          float b = sin((p.y + warp * .38) * 8.5 + uTime * .7 * uDir);
          float band = smoothstep(.45, 1., b);
          c += cBand * band * .85 + cLight * pow(band, 6.) * .5;
          // light from the top left, soft terminator
          vec3 L = normalize(vec3(-.55, .6, .6));
          c *= .32 + .9 * clamp(dot(vN, L) * .7 + .4, 0., 1.);
          // rim glow
          float fr = pow(1. - clamp(vN.z, 0., 1.), 2.4);
          c += cLight * fr * 1.1;
          // film grain like the anime frame
          c += (hash(gl_FragCoord.xy + fract(uTime * 7.) * 91.) - .5) * .16;
          gl_FragColor = vec4(c * uAlpha, 1.);
        }`,
    });
  }

  // ---------- halo (a quad facing the camera) ----------
  const quad = new THREE.PlaneGeometry(1, 1);
  function haloMat(p) {
    return new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending,
      uniforms: { uAlpha: { value: 1 }, cBand: { value: col(p.band) } },
      vertexShader: /* glsl */`varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
      fragmentShader: /* glsl */`
        uniform float uAlpha; uniform vec3 cBand; varying vec2 vUv;
        void main(){
          float d = length(vUv - .5) * 2.;                 // 0 centre, 1 edge of quad; sphere edge at .44
          float g = exp(-pow(max(d - .4, 0.) * 3.2, 1.4)) * smoothstep(1., .8, d);
          gl_FragColor = vec4(cBand * g * .36 * uAlpha, 1.);
        }`,
    });
  }

  // ---------- ribbons trailing out behind each sphere ----------
  function ribbonMat(p, seed, dir) {
    return new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending,
      uniforms: { uTime: { value: 0 }, uAlpha: { value: 1 }, uSeed: { value: seed }, uDir: { value: dir }, cBand: { value: col(p.band) }, cLight: { value: col(p.light) } },
      vertexShader: /* glsl */`varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
      fragmentShader: /* glsl */`
        uniform float uTime, uAlpha, uSeed, uDir; uniform vec3 cBand, cLight; varying vec2 vUv;
        ${NOISE}
        void main(){
          float x = vUv.x, y = vUv.y - .5;               // x: 0 at the sphere, 1 far out
          float warp = fbm(vec3(x * 2.2 - uTime * .35, y * 2., uSeed)) * .22;
          float b = sin((y + warp) * 15. + uTime * .9 * uDir + x * 2.);
          float band = smoothstep(.35, 1., b);
          float fade = pow(1. - x, 1.6) * smoothstep(0., .08, x) * smoothstep(.5, .3, abs(y));
          vec3 c = cBand * band * .55 + cLight * pow(band, 5.) * .35;
          c += (hash(gl_FragCoord.xy + fract(uTime * 5.) * 37.) - .5) * .05;
          gl_FragColor = vec4(max(c, 0.) * fade * uAlpha, 1.);
        }`,
    });
  }

  // ---------- dust: orbiting shell + a stream blowing off the outer side ----------
  function dust(p, n, dir) {
    const g = new THREE.BufferGeometry();
    const pos = new Float32Array(n * 3), seed = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      const u = Math.random() * 2 - 1, a = Math.random() * Math.PI * 2, s = Math.sqrt(1 - u * u);
      pos.set([s * Math.cos(a), u, s * Math.sin(a)], i * 3);          // a direction on the sphere
      seed.set([Math.random(), Math.random(), Math.random(), Math.random()], i * 4);
    }
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 4));
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending,
      uniforms: { uTime: { value: 0 }, uAlpha: { value: 1 }, uR: { value: 100 }, uPx: { value: 1 }, uDir: { value: dir }, uPull: { value: 0 }, cDust: { value: col(p.dust) } },
      vertexShader: /* glsl */`
        attribute vec4 aSeed; uniform float uTime, uR, uPx, uDir, uPull; varying float vA; varying float vW;
        void main(){
          vec3 d = position;
          float stream = step(.62, aSeed.x);                         // ~38% blow off the outer side
          float t = fract(aSeed.y + uTime * (.05 + .08 * aSeed.z));
          // orbiters: a shell from 1.05 to 1.9 radii, turning around the vertical axis
          float ang = uTime * (.25 + .5 * aSeed.z) * uDir + aSeed.w * 6.283;
          float ca = cos(ang), sa = sin(ang);
          vec3 orbit = vec3(d.x * ca - d.z * sa, d.y * .85, d.x * sa + d.z * ca) * (1.05 + .85 * aSeed.y);
          // stream: leaves the surface and drifts outward (away from the centre of the screen)
          vec3 s = vec3(d.x * .9 + uDir * (1. + t * 3.2), d.y * (.8 + t * .9), d.z);
          vec3 q = mix(orbit, s, stream);
          q *= 1. - .35 * uPull;                                    // pulled in as they fuse
          vec4 mv = modelViewMatrix * vec4(q * uR, 1.);
          gl_Position = projectionMatrix * mv;
          vW = step(.93, aSeed.w);                                  // a few bright white specks (debris)
          float tw = .55 + .45 * sin(uTime * (2. + 4. * aSeed.z) + aSeed.w * 30.);
          vA = tw * mix(1., (1. - t) * smoothstep(0., .1, t), stream);
          gl_PointSize = uPx * (1. + 2.2 * aSeed.z * aSeed.z + 2.5 * vW);
        }`,
      fragmentShader: /* glsl */`
        uniform float uAlpha; uniform vec3 cDust; varying float vA; varying float vW;
        void main(){
          float r = length(gl_PointCoord - .5) * 2.;
          float a = smoothstep(1., 0., r); a *= a;
          vec3 c = mix(cDust, vec3(1.), .35 + .65 * vW);
          gl_FragColor = vec4(c * a * vA * uAlpha * 1.4, 1.);
        }`,
    });
    return new THREE.Points(g, m);
  }

  function makeOrb(key, seed, dir, nDust) {
    const p = PAL[key], grp = new THREE.Group();
    const halo = new THREE.Mesh(quad, haloMat(p)); halo.renderOrder = 0;
    const rib = new THREE.Mesh(quad, ribbonMat(p, seed, dir)); rib.renderOrder = 1;
    const ball = new THREE.Mesh(sphereGeo, sphereMat(p, seed, dir)); ball.renderOrder = 2;
    const dst = dust(p, nDust, dir); dst.renderOrder = 3;
    grp.add(halo, rib, ball, dst);
    scene.add(grp);
    return { grp, halo, rib, ball, dst, dir, mats: [halo.material, rib.material, ball.material, dst.material] };
  }
  const orbs = {
    b: makeOrb('blue', 3.1, -1, 2600),     // blue trails off to the left
    r: makeOrb('red', 11.7, 1, 2600),      // red trails off to the right
    p: makeOrb('purple', 21.3, 1, 3200),
  };

  function place(o, s, t, ribbons) {
    const vis = s && s.a > 0.004 && s.r > 0.5;
    o.grp.visible = !!vis;
    if (!vis) return;
    const x = s.x - W / 2, y = H / 2 - s.y, R = s.r;
    o.grp.position.set(x, y, 0);
    o.ball.scale.setScalar(R);
    o.ball.rotation.set(0.25, t * 0.12 * o.dir, -0.18 * o.dir);
    o.halo.scale.setScalar(R * 3.8);
    // ribbons: from the centre outward, as long as the screen allows
    const len = R * 1.3 + W * 0.5;
    o.rib.visible = ribbons && R > 14;
    o.rib.scale.set(len * o.dir, R * 2.3, 1);     // mirrored for blue, so uv.x = 0 sits at the sphere
    o.rib.position.set(o.dir * len / 2, 0, 0);
    o.dst.material.uniforms.uR.value = R;
    o.dst.material.uniforms.uPx.value = Math.min(2, devicePixelRatio || 1) * (0.9 + R / 260);
    o.dst.material.uniforms.uPull.value = s.pull || 0;
    o.mats.forEach((m) => { m.uniforms.uAlpha.value = s.a; if (m.uniforms.uTime) m.uniforms.uTime.value = t; });
  }

  window.HoOrbs3D = {
    ready: true,
    // state: { b:{x,y,r,a}, r:{...}, p:{...,pull}, t } in CSS px of the canvas
    render(state) {
      size();
      if (!W || !H) return;
      place(orbs.b, state.b, state.t, true);
      place(orbs.r, state.r, state.t, true);
      place(orbs.p, state.p, state.t, false);
      renderer.render(scene, camera);
    },
  };
  canvas.classList.add('on');
}
