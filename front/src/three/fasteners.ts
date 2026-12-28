import type { FastenerKind, FastenerMarker } from '@/engine'
import * as THREE from 'three'
import { mm } from './units'

export const FASTENER_COLORS: Record<FastenerKind, string> = {
  screw: '#2563eb',
  nail: '#64748b',
  dowel: '#d97706',
  minifix: '#0d9488',
  bolt: '#475569',
  nut: '#475569',
  rivet: '#a16207',
  weld: '#f97316',
  pin: '#0891b2',
  hinge: '#7c3aed',
  slide: '#059669',
  bracket: '#ea580c',
  wall_anchor: '#dc2626',
  stay: '#db2777',
}

const cylinder = new THREE.CylinderGeometry(1, 1, 1, 12)
cylinder.userData.shared = true

const up = new THREE.Vector3(0, 1, 0)

/**
 * One instanced mesh per fastener kind. Markers are drawn on top of the parts
 * (no depth test) so screws inside the panels stay visible.
 */
export function buildFastenerMarkers(markers: FastenerMarker[], options: { emphasis?: boolean, dimmed?: boolean } = {}): THREE.Group {
  const group = new THREE.Group()
  group.name = 'fasteners'
  const byKind = new Map<FastenerKind, FastenerMarker[]>()

  for (const marker of markers)
    byKind.set(marker.kind, [...(byKind.get(marker.kind) ?? []), marker])

  const matrix = new THREE.Matrix4()
  const head = new THREE.Vector3()
  const tip = new THREE.Vector3()
  const direction = new THREE.Vector3()
  const quaternion = new THREE.Quaternion()
  const scale = new THREE.Vector3()

  for (const [kind, list] of byKind) {
    const material = new THREE.MeshBasicMaterial({
      color: FASTENER_COLORS[kind],
      depthTest: false,
      transparent: true,
      opacity: options.dimmed ? 0.25 : 0.95,
    })
    const mesh = new THREE.InstancedMesh(cylinder, material, list.length)
    mesh.renderOrder = options.emphasis ? 30 : 20

    list.forEach((marker, i) => {
      head.set(mm(marker.head[0]), mm(marker.head[1]), mm(marker.head[2]))
      tip.set(mm(marker.tip[0]), mm(marker.tip[1]), mm(marker.tip[2]))
      direction.subVectors(tip, head)

      const length = Math.max(direction.length(), 0.002)
      // Thin screws would vanish at furniture scale; emphasised ones grow a bit more...
      const radius = Math.max(mm(marker.radius), 0.0025) * (options.emphasis ? 1.8 : 1)

      quaternion.setFromUnitVectors(up, direction.normalize())
      scale.set(radius, length, radius)
      matrix.compose(head.clone().add(tip).multiplyScalar(0.5), quaternion, scale)
      mesh.setMatrixAt(i, matrix)
    })

    group.add(mesh)
  }

  return group
}
