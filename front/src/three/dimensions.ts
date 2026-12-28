import type { ViewportPalette } from './theme'
import * as THREE from 'three'
import { createLabel, labelColors } from './scene'
import { LIGHT_PALETTE } from './theme'

/** Overall width, height and depth dimension lines around a box (scene units, metres). */
export function buildDimensions(box: THREE.Box3, labels: { width: string, height: string, depth: string }, palette: ViewportPalette = LIGHT_PALETTE): THREE.Group {
  const lineMaterial = new THREE.LineBasicMaterial({ color: palette.dimension, depthTest: false, transparent: true })
  const group = new THREE.Group()
  group.name = 'dimensions'
  if (box.isEmpty())
    return group

  const size = box.getSize(new THREE.Vector3())
  const offset = Math.max(0.06, Math.max(size.x, size.y, size.z) * 0.06)
  const tick = offset * 0.35
  const labelWidth = Math.max(0.1, Math.max(size.x, size.y, size.z) * 0.16)
  const { max } = box
  const min = box.min.clone().setY(box.min.y + 0.002)

  const add = (from: THREE.Vector3, to: THREE.Vector3, tickDirection: THREE.Vector3, text: string) => {
    const t = tickDirection.clone().multiplyScalar(tick)
    const points = [
      from, to,
      from.clone().sub(t), from.clone().add(t),
      to.clone().sub(t), to.clone().add(t),
    ]
    const lines = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(points), lineMaterial)
    lines.renderOrder = 15

    const label = createLabel([text], labelWidth, labelColors(palette))
    // Labels on the floor would be half hidden by the grid...
    ;(label.material as THREE.SpriteMaterial).depthTest = false
    label.renderOrder = 16
    label.position.copy(from).add(to).multiplyScalar(0.5).add(tickDirection.clone().multiplyScalar(tick * 2.2))

    group.add(lines, label)
  }

  add(new THREE.Vector3(min.x, min.y, max.z + offset), new THREE.Vector3(max.x, min.y, max.z + offset), new THREE.Vector3(0, 0, 1), labels.width)
  add(new THREE.Vector3(min.x - offset, min.y, max.z), new THREE.Vector3(min.x - offset, max.y, max.z), new THREE.Vector3(-1, 0, 0), labels.height)
  add(new THREE.Vector3(max.x + offset, min.y, min.z), new THREE.Vector3(max.x + offset, min.y, max.z), new THREE.Vector3(1, 0, 0), labels.depth)

  return group
}
