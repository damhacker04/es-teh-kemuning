import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { optical, type DrinkUniforms } from './cup-material'

// Posisi, panjang sisi, dan orientasi. Es di dekat dinding harus selalu
// mengikuti profil tirus gelas, juga ketika permukaan teh sedang berayun.
const cubes = [
  [0.45, 1.91, -0.16, 0.82, 0.37, 0.41, 0.55],
  [-0.37, 1.79, -0.38, 0.82, 0.42, -0.29, -0.31],
  [0.26, 1.72, 0.64, 0.75, -0.1, 0.32, -0.24],
  [-0.62, 1.68, 0.31, 0.65, 0.26, 0.5, 0.18],
  [0.12, 1.58, -0.82, 0.6, 0.08, -0.21, 0.14],
  [-0.7, 1.16, -0.47, 0.71, 0.26, 0.71, 0.55],
  [0.08, 1.02, -0.78, 0.81, 0.54, -0.27, -0.22],
  [0.69, 1.21, -0.35, 0.73, 0.63, 0.3, -0.5],
  [0.69, 1.12, 0.44, 0.74, -0.2, 0.3, 0.3],
  [0.02, 0.96, 0.77, 0.79, 0.43, 0.37, 0.23],
  [-0.66, 1.04, 0.51, 0.74, -0.29, 0.48, -0.34],
  [-0.37, 0.49, -0.54, 0.71, 0.57, 0.45, 0.4],
  [0.38, 0.42, 0.59, 0.67, 0.12, -0.03, 0.29],
] as const

export function makeIce(parent: THREE.Group, uniforms: DrinkUniforms) {
  const geometry = new RoundedBoxGeometry(1, 1, 1, 4, 0.13)
  const grid = geometry.getAttribute('position')
  for (let i = 0; i < grid.count; i++) {
    const x = grid.getX(i),
      y = grid.getY(i),
      z = grid.getZ(i)
    const bulge =
      0.99 +
      0.026 * Math.sin(7 * x + 5 * z) * Math.cos(11 * y - 3 * z) +
      0.019 * Math.sin(8 * z + 3 * y)
    grid.setXYZ(i, x * bulge, y * bulge, z * bulge)
  }
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: `
      varying vec3 p;
      varying vec3 n;
      varying vec2 st;
      varying vec3 local;
      varying vec3 eye;
      varying float index;
      uniform vec2 slope;
      uniform float ripple;
      void main(){
        index=float(gl_InstanceID);
        local=position;
        st=uv;
        mat3 axis=normalMatrix*mat3(instanceMatrix);
        n=normalize(axis*normal);
        eye=normalize(vec3(0.,0.,1.)*axis);
        vec3 core=instanceMatrix[3].xyz;
        p=(instanceMatrix*vec4(position,1.)).xyz;
        float bob=dot(core.xz,slope)+ripple*sin(index*3.);
        p.y+=bob*1.15;
        p.xz+=bob*.09*vec2(cos(index),sin(index));
        p.xz*=min(1.,(1.075+.094*p.y)/max(.001,length(p.xz)));
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
      }
    `,
    fragmentShader:
      optical +
      `
      varying vec3 local;
      varying vec3 eye;
      varying float index;
      void main(){
        vec2 at=local.xy+vec2(local.z*.62,local.z*.82)+index*1.39;
        vec3 frost=texture2D(grain,at*.047).rgb-.5;
        vec3 chips=texture2D(grain,at*.23).rgb-.5;
        float grit=noiseAt(at*95.);
        vec3 N=normalize(n+frost*.39+chips*.13+grit*.039);
        vec3 view=vec3(0.,0.,1.);
        vec3 ray=reflect(-view,N);
        vec3 localNormal=normalize(sign(local)*pow(abs(local)*2.,vec3(7.))+.15*frost);
        vec3 path=refract(-eye,localNormal,1./1.31);
        vec3 depth=(.5-sign(path)*local)/max(abs(path),vec3(.0001));
        float nearFace=min(min(depth.x,depth.y),depth.z);
        vec3 exitPoint=local+path*nearFace;
        vec3 farNormal=normalize(sign(exitPoint)*pow(abs(exitPoint)*2.,vec3(10.))+.12*chips);
        float bounce=1.-smoothstep(.58,.73,abs(dot(path,farNormal)));
        float edge=1.-min(1.,abs(N.z));
        float bubbles=smoothstep(.36,.47,noiseAt(85.*at));
        float crystal=smoothstep(.13,.38,frost.g+.12*chips.g);
        float submerge=smoothstep(1.28,1.96,p.y+frost.g*.085);
        float lum=.55+.25*submerge+.49*frost.x+.24*chips.r+.09*grit;
        vec3 tea=brew*vec3(1.22,1.06,.9);
        vec3 background=mix(tea,vec3(.96,.91,.86),smoothstep(.03,.96,ray.y+.25*frost.y));
        vec3 ice=mix(tea,background,.25+.64*submerge);
        ice=mix(ice,vec3(.97,.94,.87),.095+crystal*.37);
        ice*=lum*(1.04-.39*bounce-.14*nearFace);
        ice+=lightBox(ray)*(.15+.14*submerge)+.22*pow(edge,2.);
        ice+=.19*bubbles+.23*band(local.y,.44,.018);
        ice-=.10*band(nearFace,.25,.09);
        ice+=pow(max(dot(ray,normalize(vec3(-.4,.78,.48))),0.),64.)*.85;
        ice=mix(tea*.80,ice,.63+.37*submerge);
        // Batasi sorotan tanpa meratakan detail retakan pada es.
        ice=min(ice,vec3(.75))+.25*(1.-exp(-max(ice-.75,vec3(0.))*4.));
        gl_FragColor=vec4(ice,1.);
      }
    `,
  })
  const ice = new THREE.InstancedMesh(geometry, material, cubes.length)
  const piece = new THREE.Object3D()
  cubes.forEach(([x, y, z, size, rx, ry, rz], i) => {
    piece.position.set(x, y, z)
    piece.rotation.set(rx, ry, rz)
    piece.scale.set(size, size * 0.89, size * 0.91)
    piece.updateMatrix()
    ice.setMatrixAt(i, piece.matrix)
  })
  parent.add(ice)
}
