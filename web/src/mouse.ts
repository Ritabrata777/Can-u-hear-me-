import * as T from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'

export function createMouse(canvas: HTMLCanvasElement) {
  const gl = canvas.getContext('webgl2', {
    alpha: true,
    antialias: true,
    powerPreference: 'low-power',
  })
  if (!gl) throw Error('No WebGL')
  const renderer = new T.WebGLRenderer({
    canvas,
    context: gl,
    alpha: true,
    antialias: true,
  })
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(32, 1, 0.008, 60)
  const body = new T.Group()
  scene.add(body)
  const PI = Math.PI
  // Molded shell. Each patch shares the same longitudinal profile.
  const skin = (color: number, roughness = 0.53, metalness = 0.2) => {
    const m = new T.MeshStandardMaterial({
      color,
      roughness,
      metalness,
      side: T.DoubleSide,
    })
    m.onBeforeCompile = (s) => {
      s.fragmentShader = s.fragmentShader.replace(
        '#include <dithering_fragment>',
        `
 float grain=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
 gl_FragColor.rgb+= (grain-.5)*min(.066,gl_FragColor.r*.33);
 `,
      )
    }
    return m
  }
  const graphite = skin(0x37393c),
    dark = skin(0x121315),
    rubber = skin(0x202123, 0.84),
    black = skin(0x050507),
    alloy = skin(0x626469, 0.32, 0.65)
  const amber = new T.MeshBasicMaterial({ color: 0xff6127 })
  const mesh = (
    geo: T.BufferGeometry,
    mat: T.Material,
    x = 0,
    y = 0,
    z = 0,
  ) => {
    const obj = new T.Mesh(geo, mat)
    obj.position.set(x, y, z)
    body.add(obj)
    return obj
  }
  function patch(
    uN: number,
    vN: number,
    mat: T.Material,
    f: (u: number, v: number) => number[],
  ) {
    const points: number[] = [],
      indices: number[] = []
    for (let i = 0; i <= uN; i++)
      for (let j = 0; j <= vN; j++) {
        points.push(...f(i / uN, j / vN))
        const k = i * (vN + 1) + j
        if (i && j)
          indices.push(k - vN - 2, k - 1, k, k, k - vN - 1, k - vN - 2)
      }
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(points, 3))
    g.setIndex(indices)
    g.computeVertexNormals()
    return mesh(g, mat)
  }
  const W = (t: number) =>
    1.02 *
    Math.pow(Math.max(0, 1 - t ** 4), 0.31) *
    (1 + 0.068 * t - 0.075 * Math.cos((t + 0.27) * 4))
  const H = (t: number) => 0.45 + 0.34 * Math.cos((t - 0.28) * 1.98)
  const top = (t: number, q: number) =>
    H(t) * (0.48 + 0.52 * Math.pow(Math.max(0, 1 - q * q), 0.54)) -
    0.065 * q * q
  const base = -0.53
  for (const side of [-1, 1]) {
    // Separate click plates, rear arch, recessed carrier, sidewall and sole.
    for (let part = 0; part < 3; part++)
      patch(100, 36, part === 2 ? black : graphite, (u, v) => {
        const q0 = Math.sin((v * PI) / 2),
          seam = -0.04 - 0.165 * q0 ** 2
        const t =
          part === 0
            ? -0.9999 + u * (seam + 0.9999)
            : part === 1
              ? seam + 0.013 + u * (0.9999 - seam - 0.013)
              : 2 * u - 1
        const gap =
          part === 0
            ? Math.min(
                0.94,
                (0.014 +
                  0.134 *
                    Math.pow(
                      Math.max(0, 1 - ((t + 0.56) / 0.277) ** 6),
                      0.32,
                    )) /
                  Math.max(0.001, W(t)),
              )
            : 0
        const q = gap + (1 - gap) * q0
        return [side * W(t) * q, top(t, q) - (part === 2 ? 0.034 : 0), 2 * t]
      })
    patch(160, 20, dark, (u, v) => {
      const t = 2 * u - 1
      return [
        side * W(t) * (1 - 0.06 * v + 0.021 * Math.sin(PI * v)),
        top(t, 1) * (1 - v) + (base + 0.075) * v,
        2 * t * (1 - 0.026 * v),
      ]
    })
    patch(160, 10, black, (u, v) => {
      const t = 2 * u - 1
      return [
        side * W(t) * (0.94 - 0.044 * v),
        base + 0.075 * (1 - v),
        2 * t * (0.974 - 0.027 * v),
      ]
    })
    patch(140, 4, rubber, (u, v) => [
      side * W(2 * u - 1) * 0.896 * v,
      base,
      3.788 * (u - 0.5),
    ])
  }
  const box = (
    w: number,
    h: number,
    d: number,
    r: number,
    m: T.Material,
    x: number,
    y: number,
    z: number,
  ) => mesh(new RoundedBoxGeometry(w, h, d, 4, r), m, x, y, z)
  // Ribbed wheel and recessed thumb switches
  const cyl = (
    r: number,
    h: number,
    m: T.Material,
    x: number,
    y: number,
    z: number,
  ) => mesh(new T.CylinderGeometry(r, r, h, 72), m, x, y, z)
  for (const [r, w, m] of [
    [0.328, 0.228, rubber],
    [0.311, 0.249, amber],
    [0.28, 0.264, black],
  ] as const)
    cyl(r, w, m, 0, 0.25, -1.12).rotation.z = PI / 2
  for (let i = 0; i < 42; i++) {
    const a = (i * PI) / 21
    box(
      0.212,
      0.019,
      0.024,
      0.008,
      dark,
      0,
      0.329 * Math.cos(a) + 0.25,
      -1.12 + 0.329 * Math.sin(a),
    ).rotation.x = a
  }
  for (const z of [-0.63, 0.01])
    box(0.094, 0.134, 0.565, 0.044, alloy, -W(z / 2), 0.017, z).rotation.y =
      z < 0 ? 0.037 : -0.14
  box(
    0.066,
    0.012,
    0.15,
    0.005,
    amber,
    0,
    H(-0.195) - 0.003,
    -0.39,
  ).rotation.x = -0.32
  // Low friction skates and concentric optical assembly
  for (const z of [-1.42, 1.42])
    box(1.31, 0.055, 0.45, 0.027, alloy, 0, base - 0.018, z)
  box(0.8, 0.045, 0.94, 0.022, black, 0, base - 0.015, 0)
  for (const [r, y, m] of [
    [0.36, -0.561, alloy],
    [0.343, -0.57, black],
    [0.244, -0.578, graphite],
    [0.207, -0.585, amber],
    [0.198, -0.591, black],
    [0.147, -0.598, alloy],
    [0.139, -0.605, black],
    [0.07, -0.615, amber],
  ] as const)
    cyl(r, 0.018, m, 0, y, 0)
  for (let i = 0; i < 48; i++) {
    const a = (i * PI) / 24
    box(
      0.006,
      0.006,
      i % 4 ? 0.025 : 0.05,
      0.002,
      alloy,
      0.294 * Math.sin(a),
      -0.582,
      0.294 * Math.cos(a),
    ).rotation.y = a
  }
  const lens = mesh(
    new T.SphereGeometry(0.133, 48, 24),
    new T.MeshPhysicalMaterial({
      color: 0x4b1708,
      transparent: true,
      opacity: 0.55,
      roughness: 0.13,
      clearcoat: 1,
    }),
    0,
    -0.612,
  )
  lens.scale.y = 0.34
  const light = (
    color: number,
    power: number,
    ...pos: [number, number, number]
  ) => {
    const l = new T.DirectionalLight(color, power)
    l.position.set(...pos)
    scene.add(l)
  }
  light(0xfff7eb, 4, 3, 4, -3)
  light(0xd5e3ff, 2, -3, 1, 4)
  light(0xff641c, 4, -1, -2, 3)
  light(0xffebd9, 1.35, 2, -3, -1)
  scene.add(new T.AmbientLight(0xffffff, 0.24))
  const glow = new T.PointLight(0xff4400, 0.16, 1.2)
  glow.position.set(0.05, -0.84, 0.08)
  body.add(glow)
  let aspect = 1
  function resize() {
    const w = canvas.clientWidth,
      h = canvas.clientHeight
    aspect = w / h
    renderer.setPixelRatio(Math.min(devicePixelRatio, 1.6, 1900 / w))
    renderer.setSize(w, h, false)
    camera.aspect = aspect
    camera.updateProjectionMatrix()
  }
  function draw(p: number) {
    const step = (a: number, b: number) => T.MathUtils.smoothstep(p, a, b)
    const angle = 0.65 - 2.22 * step(0.04, 0.467),
      az = -0.83 + 0.83 * step(0.035, 0.47)
    const dist =
      Math.max(12, 7.3 / aspect) ** (1 - step(0, 0.49)) *
        1.22 ** step(0, 0.49) -
      0.54 * step(0.48, 0.645)
    const y = -0.55 * step(0.13, 0.45)
    camera.position.set(
      dist * Math.cos(angle) * Math.sin(az),
      y + dist * Math.sin(angle),
      -dist * Math.cos(angle) * Math.cos(az),
    )
    camera.lookAt(0, y, 0)
    camera.rotateZ(0.15 - 0.25 * step(0, 0.43))
    camera.setViewOffset(
      canvas.width,
      canvas.height,
      0,
      -canvas.height * (aspect < 0.9 ? 0.035 : 0.065) * (1 - step(0, 0.3)),
      canvas.width,
      canvas.height,
    )
    glow.intensity = 0.16 + 0.4 * step(0.42, 0.6)
    renderer.render(scene, camera)
  }
  return {
    resize,
    draw,
    dispose() {
      body.traverse((o) => {
        if (o instanceof T.Mesh) {
          o.geometry.dispose()
          o.material.dispose()
        }
      })
      renderer.dispose()
    },
  }
}
