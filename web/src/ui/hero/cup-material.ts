import * as THREE from 'three'

// Tekstur periodik bersama. Tiap kanal menyimpan variasi berbeda untuk es,
// cairan dan permukaan PET. Hasilnya tetap stabil saat kamera bergerak.
export function grainMap() {
  const pixels = new Uint8Array(128 * 128 * 4)
  let seed = 7141
  for (let i = 0; i < pixels.length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    pixels[i] = seed >>> 24
  }
  const texture = new THREE.DataTexture(pixels, 128, 128)
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  texture.magFilter = texture.minFilter = THREE.LinearFilter
  texture.needsUpdate = true
  return texture
}

export function drinkUniforms() {
  return {
    grain: { value: grainMap() },
    brew: { value: new THREE.Color() },
    slope: { value: new THREE.Vector2() },
    ripple: { value: 0 },
  }
}
export type DrinkUniforms = ReturnType<typeof drinkUniforms>

// Warna palet dan sorotan studio di bawah ini dinyatakan dalam sRGB.
// Material prosedural menulis langsung ke kanvas, tanpa tone mapping kedua.
export const optical = `
  uniform sampler2D grain;
  uniform vec3 brew;
  varying vec3 p;
  varying vec3 n;
  varying vec2 st;
  float noiseAt(vec2 coord){return texture2D(grain,coord/128.).r-.5;}
  float band(float x, float center, float spread) {
    float d=(x-center)/spread;
    return 1./(1.+d*d);
  }
  vec3 lightBox(vec3 ray) {
    float window=band(ray.x,-.84,.11)*smoothstep(-.45,.25,ray.z);
    float edge=band(ray.x,.78,.12)*(1.-smoothstep(-.25,.1,ray.z));
    float strip=band(ray.x,.35,.025)*smoothstep(.2,.42,ray.z);
    float overhead=smoothstep(.2,.6,ray.y)*(.35+.65*band(ray.z,-.25,.42));
    return vec3(1.,.97,.90)*(window+strip+overhead)+vec3(.83,.92,1.)*edge;
  }
`

export const wallVertex = `
  varying vec3 p;
  varying vec3 n;
  varying vec2 st;
  uniform vec2 slope;
  uniform float ripple;
  void main(){
    p=position;
    st=uv;
    n=normalMatrix*normal;
    vec3 surface=p;
    #ifdef LIQUID
      float wave=dot(slope,p.xz)+ripple*(p.x*p.x-p.z*p.z);
      surface.y+=wave*smoothstep(.75,1.75,p.y);
      surface.xz*=1.+.07*(surface.y-p.y);
    #endif
    gl_Position=projectionMatrix*modelViewMatrix*vec4(surface,1.);
  }
`

export function teaLayers(parent: THREE.Group, uniforms: DrinkUniforms) {
  const geo = new THREE.CylinderGeometry(1.268, 0.929, 3.56, 96, 14)
  geo.translate(0, -0.025, 0)
  // Sisi belakang menutup volume. Sisi depan memperlihatkan es di bawah
  // permukaan, dengan penyerapan warna yang bertambah seiring kedalaman.
  for (const back of [true, false]) {
    const material = new THREE.ShaderMaterial({
      uniforms,
      defines: back ? { LIQUID: 1, REAR: 1 } : { LIQUID: 1 },
      transparent: !back,
      depthWrite: back,
      side: back ? THREE.BackSide : THREE.FrontSide,
      vertexShader: wallVertex,
      fragmentShader:
        optical +
        `
        void main(){
          vec3 N=normalize(n);
          vec2 coord=vec2(st.x*7.,p.y);
          float body=smoothstep(-1.8,1.72,p.y);
          float high=smoothstep(.35,1.65,p.y);
          float grainy=noiseAt(coord*165.);
          float wisps=noiseAt(coord*vec2(6.,9.))+.4*noiseAt(coord*25.);
          float ripple=noiseAt(coord*vec2(4.,30.)+wisps*.35);
          float dist=clamp(1.65-p.y,0.,3.5);
          float path=abs(N.z);
          float side=1.-path;
          float glow=band(N.x,-.40,.48);
          float backlight=.25*glow+.12*band(N.x,.60,.32);
          float density=.39+.37*body+.11*high+backlight;
          vec3 color=brew*density;
          color*=vec3(1.,.74+.28*body,.68+.29*body);
          color+=brew*(high*.21+wisps*(.10+high*.15)+ripple*.105*high);
          color+=grainy*.048;
          color*=1.-.24*side-.1*band(N.x,.77,.12);
          color+=vec3(.90,.62,.28)*side*side*.17;
          color+=vec3(.9,.50,.11)*(.25*glow+.042)*high;
          color*=1.-.21*band(p.y,-1.77,.05);
          color+=brew*.19*band(p.y,-1.69,.04);
          #ifdef REAR
            gl_FragColor=vec4(color*.93,1.);
          #else
            float alpha=mix(.18,1.,smoothstep(.0,1.36,dist+.10*wisps));
            if (N.y>.8) {
              color=brew*(.93+.25*wisps)+vec3(.22,.15,.065);
              color+=.18*band(length(p.xz),1.245,.015);
              alpha=.42;
            }else{
              float ring=band(p.y,1.738,.013);
              float edge=band(p.y,1.665+.017*ripple,.027);
              color+=.43*ring-.27*edge;
              alpha+=.4*(edge+ring);
            }
            gl_FragColor=vec4(max(vec3(.015),color),min(1.,alpha));
          #endif
        }
      `,
    })
    const layer = new THREE.Mesh(geo, material)
    layer.renderOrder = 1
    parent.add(layer)
  }
}
