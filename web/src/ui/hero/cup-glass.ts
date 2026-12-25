import * as THREE from 'three'
import { optical, wallVertex, type DrinkUniforms } from './cup-material'

const radiusAt = (y: number) => 1.115 + 0.093 * y

function shellProfile() {
  const points: THREE.Vector2[] = []
  const point = (y: number, extra = 0) => points.push(new THREE.Vector2(radiusAt(y) + extra, y))
  point(-1.925, -0.036)
  point(-1.92, -0.013)
  point(-1.9)
  point(-1.86, 0.008)
  point(-1.825)
  point(-1.79, -0.004)
  point(-1.755)
  for (const y of [1.12, 1.19, 1.56, 1.63]) {
    point(y - 0.025)
    point(y - 0.016, 0.002)
    point(y, 0.009)
    point(y + 0.014, 0.006)
    point(y + 0.024)
  }
  point(1.86)
  point(1.9, 0.015)
  point(1.92, 0.034)
  return new THREE.LatheGeometry(points, 112)
}

export function makeGlass(cup: THREE.Group, uniforms: DrinkUniforms) {
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: wallVertex,
    transparent: true,
    depthWrite: false,
    fragmentShader:
      optical +
      `
      // Titik embun melekat pada sisi gelas dan ikut berputar.
      vec2 beads(vec2 coord,float density) {
        vec2 tile=floor(coord);
        vec4 rnd=texture2D(grain,(tile+.5)/128.);
        vec2 pos=fract(coord)-.5-(rnd.xy-.5)*.64;
        pos.y*=.86;
        float r=.04+.14*rnd.b*rnd.b;
        float d=length(pos)/r;
        float mask=step(rnd.a,density)*(1.-smoothstep(.81,1.12,d));
        vec2 dir=pos/r;
        float light=band(length(dir-vec2(-.35,.36)),0.,.22);
        light+=.49*band(length(dir-vec2(.15,-.57)),.0,.31);
        return vec2(mask,mask*light);
      }
      void main(){
        vec3 N=normalize(n);
        vec2 coord=vec2(st.x*7.,p.y);
        float micro=noiseAt(coord*179.);
        float stripe=noiseAt(coord*vec2(35.,2.));
        float wrinkle=noiseAt(coord*vec2(8.,38.));
        float fog=noiseAt(coord*3.)+.33*wrinkle;
        vec2 fine=beads(coord*17.,.25);
        vec2 drops=beads(coord*6.5,.32);
        float x=N.x+.006*stripe+.002*wrinkle;
        float edge=1.-max(0.,N.z);
        float y=N.y+.025*stripe+.012*wrinkle;
        float fresnel=pow(edge,3.);
        float softbox=band(x,-.64,.098)*(.56+.23*sin(1.3*p.y));
        softbox+=band(x,-.72,.018)*.25+band(x,.77,.042)*.25;
        softbox+=band(x,.68,.015)*.055+band(x,.08,.27)*.04;
        float shadow=band(x,-.80,.05)+band(x,.88,.033)+.47*band(x,-.43,.11);
        float seam=band(p.y,1.12,.025)+band(p.y,1.58,.034);
        float base=1.-smoothstep(-1.86,-1.78,p.y);
        float ridge=abs(y+.10);
        float specular=band(y,.062,.039)*.22+band(y,-.295,.05)*.08;
        float bead=drops.x+.49*fine.x;
        float sun=drops.y+.77*fine.y;
        float reflection=.405*softbox+.016+fog*.019+.040*micro+.018*stripe+.012*wrinkle;
        reflection+=specular+fresnel*.57+sun*.94;
        reflection+=base*.28+.035*seam;
        float dark=.19*shadow+seam*.19+ridge*.40+.46*base+.32*bead;
        float opacity=min(.96,reflection+dark);
        vec3 tint=vec3(.97,.95,.89)*reflection+vec3(.077,.040,.02)*dark;
        gl_FragColor=vec4(tint/max(.01,opacity),opacity);
      }
    `,
  })
  const wall = new THREE.Mesh(shellProfile(), material)
  wall.renderOrder = 5
  cup.add(wall)
  // Bibir dan alas gelas memantulkan cahaya studio.
  const edge = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: wallVertex,
    transparent: true,
    depthWrite: false,
    fragmentShader:
      optical +
      `
      void main(){
        vec3 N=normalize(n);
        vec3 r=reflect(vec3(0.,0.,-1.),N);
        float a=noiseAt(st*vec2(280.,3.));
        float stripe=.5+.5*sin(11.*N.y+.09*a);
        vec3 c=mix(brew*.39,vec3(.86,.82,.76),.29+.48*stripe);
        c+=.52*lightBox(r)+.33*band(N.y,.33,.1)+.1*a;
        gl_FragColor=vec4(c,.86);
      }
    `,
  })
  for (const [y, radius, width] of [
    [1.93, 1.327, 0.037],
    [-1.898, 0.918, 0.026],
  ] as const) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(radius, width, 16, 112), edge)
    ring.position.y = y
    ring.rotation.x = Math.PI / 2
    ring.renderOrder = 6
    cup.add(ring)
  }
}

export function makeLabel(cup: THREE.Group) {
  const image = document.createElement('canvas')
  image.width = 512
  image.height = 768
  const ctx = image.getContext('2d')
  if (!ctx) throw new Error('Label gelas tidak tersedia.')
  const texture = new THREE.CanvasTexture(image)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 4
  const band = new THREE.Mesh(
    new THREE.CylinderGeometry(
      radiusAt(0.835) + 0.005,
      radiusAt(-1.54) + 0.005,
      2.375,
      72,
      1,
      true,
      -0.745,
      1.49,
    ),
    new THREE.MeshBasicMaterial({
      map: texture,
      transparent: true,
      depthWrite: false,
      toneMapped: false,
    }),
  )
  band.position.y = -0.3525
  band.renderOrder = 4
  cup.add(band)
  let previousName = ''
  let previousShop = ''
  return (name: string, shop: string) => {
    if (name === previousName && shop === previousShop) return
    previousName = name
    previousShop = shop
    ctx.clearRect(0, 0, 512, 768)
    // Daun hijau dan huruf serif mengikuti cetakan pada kemasan menu.
    ctx.fillStyle = '#337239'
    const leaf = new Path2D(
      'M100 154 C149 74 231 29 312 97 C270 89 205 138 162 149 C148 142 125 141 100 154 Z M107 167 C218 174 246 74 386 109 C388 192 330 254 240 253 Q156 248 118 196 C160 195 182 178 210 154 C174 165 137 178 107 167 Z',
    )
    ctx.fill(leaf)
    ctx.fillStyle = '#fff9ed'
    ctx.textAlign = 'center'
    ctx.font = 'normal 106px Georgia, "Times New Roman", serif'
    ctx.fillText('Es Teh', 256, 368, 423)
    ctx.font = 'normal 78px Georgia, "Times New Roman", serif'
    ctx.fillText('Kemuning', 256, 442, 430)
    ctx.font = '600 23px Inter,Arial,sans-serif'
    ctx.letterSpacing = '2px'
    ctx.fillText(shop.toLocaleUpperCase('id'), 256, 643, 373)
    ctx.letterSpacing = '0px'
    ctx.font = '500 22px Inter,Arial,sans-serif'
    ctx.fillText(name.replace(/^Es Teh /i, ''), 256, 675, 353)
    texture.needsUpdate = true
  }
}
