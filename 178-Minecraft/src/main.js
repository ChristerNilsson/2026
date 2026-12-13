import './style.css'
import * as THREE from 'three'

const app = document.querySelector('#app')
app.innerHTML = `
  <canvas id="world"></canvas>
  <div id="crosshair"></div>
  <div id="hud"><span id="coords">X 0&nbsp;&nbsp; Y 0&nbsp;&nbsp; Z 0</span><span id="mode">ÖVERLEVNAD</span></div>
  <div id="hotbar">
    <button class="slot active" data-block="grass"><b>1</b><i class="block grass"></i><span>Gräs</span></button>
    <button class="slot" data-block="dirt"><b>2</b><i class="block dirt"></i><span>Jord</span></button>
    <button class="slot" data-block="stone"><b>3</b><i class="block stone"></i><span>Sten</span></button>
    <button class="slot" data-block="wood"><b>4</b><i class="block wood"></i><span>Trä</span></button>
    <button class="slot" data-block="brick"><b>5</b><i class="block brick"></i><span>Tegel</span></button>
  </div>
  <section id="start">
    <div class="title"><span>BLOCK</span><strong>VÄRLD</strong></div>
    <p>Utforska. Bygg. Skapa.</p>
    <button id="play">Börja spela</button>
    <div class="controls"><span><kbd>W A S D</kbd> Rörelse</span><span><kbd>SPACe</kbd> Hoppa</span><span><kbd>MUS</kbd> Titta</span></div>
  </section>
  <div id="pause"><span>Esc för att pausa</span></div>
`

const canvas = document.querySelector('#world')
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true })
renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
renderer.setSize(innerWidth, innerHeight)
renderer.shadowMap.enabled = true
renderer.shadowMap.type = THREE.PCFSoftShadowMap

const scene = new THREE.Scene()
scene.background = new THREE.Color('#87baf0')
scene.fog = new THREE.Fog('#87baf0', 24, 52)
const camera = new THREE.PerspectiveCamera(70, innerWidth / innerHeight, 0.1, 100)

scene.add(new THREE.HemisphereLight('#dff2ff', '#66804a', 2.2))
const sun = new THREE.DirectionalLight('#fff4cf', 2.5)
sun.position.set(-18, 28, 12)
sun.castShadow = true
sun.shadow.mapSize.set(1024, 1024)
sun.shadow.camera.left = -24; sun.shadow.camera.right = 24
sun.shadow.camera.top = 24; sun.shadow.camera.bottom = -24
scene.add(sun)

const colors = { grass:'#70b84a', dirt:'#8a6038', stone:'#878d8d', wood:'#805337', brick:'#b85d43', leaf:'#4b9a42' }
const geometry = new THREE.BoxGeometry(1, 1, 1)
const materials = Object.fromEntries(Object.entries(colors).map(([name, color]) => [name, new THREE.MeshStandardMaterial({ color, roughness: 0.9 })]))
const blocks = new Map()
const terrainSize = 24

function terrainHeight(x, z) {
  return Math.floor(2 + Math.sin(x * 0.45) * 1.2 + Math.cos(z * 0.38) * 1.1 + Math.sin((x + z) * 0.22) * 0.8)
}

function key(x, y, z) { return `${x},${y},${z}` }

function addBlock(x, y, z, type) {
  if (blocks.has(key(x,y,z))) return
  const mesh = new THREE.Mesh(geometry, materials[type])
  mesh.position.set(x, y, z)
  mesh.castShadow = true
  mesh.receiveShadow = true
  mesh.userData = { type, block: true }
  scene.add(mesh)
  blocks.set(key(x,y,z), mesh)
}

for (let x = -terrainSize/2; x < terrainSize/2; x++) {
  for (let z = -terrainSize/2; z < terrainSize/2; z++) {
    const h = terrainHeight(x, z)
    for (let y = 0; y <= h; y++) {
      const type = y === h ? 'grass' : y < h - 2 ? 'stone' : 'dirt'
      addBlock(x, y, z, type)
    }
  }
}

// A few simple trees
for (const [tx, tz] of [[-7,-4],[6,-7],[8,5],[-8,7]]) {
  const base = terrainHeight(tx, tz) + 1
  for (let y = 0; y < 4; y++) addBlock(tx, base + y, tz, 'wood')
  for (let x = tx-2; x <= tx+2; x++) for (let z = tz-2; z <= tz+2; z++) {
    const dx = x-tx, dz = z-tz
    if (Math.abs(dx)+Math.abs(dz) < 4) addBlock(x, base+3, z, 'leaf')
  }
  addBlock(tx, base+5, tz, 'leaf')
}

camera.position.set(0, terrainHeight(0,0) + 3.2, 9)
let yaw = 0, pitch = 0
let vy = 0, grounded = false, playing = false
const keys = {}
let selected = 'grass'

function groundHeightAt(x, z) {
  let top = -10
  for (const [k, mesh] of blocks) {
    const [bx, by, bz] = k.split(',').map(Number)
    if (Math.abs(bx-x) < 0.6 && Math.abs(bz-z) < 0.6 && by > top) top = by
  }
  return top
}

function playerBlocked(x, y, z) {
  for (let dy = 0; dy <= 1.7; dy += 0.85) {
    if (blocks.has(key(Math.round(x), Math.floor(y+dy), Math.round(z)))) return true
  }
  return false
}

canvas.addEventListener('click', () => { if (playing) canvas.requestPointerLock() })
document.querySelector('#play').addEventListener('click', () => {
  playing = true
  document.querySelector('#start').classList.add('hidden')
  canvas.requestPointerLock()
})
document.addEventListener('pointerlockchange', () => {
  document.querySelector('#pause').classList.toggle('visible', playing && document.pointerLockElement !== canvas)
})
document.addEventListener('mousemove', (e) => {
  if (document.pointerLockElement !== canvas) return
  yaw -= e.movementX * 0.002
  pitch -= e.movementY * 0.002
  pitch = Math.max(-Math.PI/2 + 0.1, Math.min(Math.PI/2 - 0.1, pitch))
})
window.addEventListener('keydown', (e) => {
  keys[e.code] = true
  if (/^Digit[1-5]$/.test(e.code)) {
    const slot = document.querySelectorAll('.slot')[Number(e.code.at(-1))-1]
    slot?.click()
  }
})
window.addEventListener('keyup', (e) => { keys[e.code] = false })

document.querySelectorAll('.slot').forEach(slot => slot.addEventListener('click', () => {
  document.querySelector('.slot.active')?.classList.remove('active')
  slot.classList.add('active')
  selected = slot.dataset.block
}))

const raycaster = new THREE.Raycaster()
raycaster.far = 7
canvas.addEventListener('mousedown', (e) => {
  if (!playing || document.pointerLockElement !== canvas) return
  raycaster.setFromCamera(new THREE.Vector2(0,0), camera)
  const hits = raycaster.intersectObjects([...blocks.values()], false)
  if (!hits.length) return
  const hit = hits[0]
  if (e.button === 0) {
    scene.remove(hit.object)
    blocks.delete(key(Math.round(hit.object.position.x), Math.round(hit.object.position.y), Math.round(hit.object.position.z)))
  } else if (e.button === 2) {
    const p = hit.object.position.clone().add(hit.face.normal)
    addBlock(Math.round(p.x), Math.round(p.y), Math.round(p.z), selected)
  }
})
canvas.addEventListener('contextmenu', e => e.preventEvent?.() || e.preventDefault())

let last = performance.now()
function animate(now) {
  requestAnimationFrame(animate)
  const dt = Math.min((now-last)/1000, 0.05)
  last = now

  camera.rotation.order = 'YXZ'
  camera.rotation.y = yaw
  camera.rotation.x = pitch

  if (playing) {
    const forward = new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw))
    const right = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw))
    const move = new THREE.Vector3()
    if (keys.KeyW) move.add(forward)
    if (keys.KeyS) move.sub(forward)
    if (keys.KeyD) move.add(right)
    if (keys.KeyA) move.sub(right)
    if (move.lengthSq()) move.normalize().multiplyScalar(5.2 * dt)

    const nx = camera.position.x + move.x
    const nz = camera.position.z + move.z
    if (!playerBlocked(nx, camera.position.y-2.2, camera.position.z)) camera.position.x = nx
    if (!playerBlocked(camera.position.x, camera.position.y-2.2, nz)) camera.position.z = nz

    if (keys.Space && grounded) { vy = 7.2; grounded = false }
    vy -= 17 * dt
    camera.position.y += vy * dt

    const floor = groundHeightAt(camera.position.x, camera.position.z) + 2.2
    if (camera.position.y <= floor) {
      camera.position.y = floor
      vy = 0
      grounded = true
    }

    if (camera.position.y < -8) camera.position.set(0, 8, 9)
    document.querySelector('#coords').innerHTML = `X ${camera.position.x.toFixed(0)}&nbsp;&nbsp; Y ${camera.position.y.toFixed(0)}&nbsp;&nbsp; Z ${camera.position.z.toFixed(0)}`
  }
  renderer.render(scene, camera)
}
requestAnimationFrame(animate)

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight
  camera.updateProjectionMatrix()
  renderer.setSize(innerWidth, innerHeight)
})
