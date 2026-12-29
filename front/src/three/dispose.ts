import * as THREE from 'three'

/** Frees GPU resources of an object tree, skipping resources flagged as shared. */
export function disposeObject(root: THREE.Object3D) {
  root.traverse((object) => {
    if (object instanceof THREE.Light || object instanceof THREE.InstancedMesh)
      object.dispose()

    const { geometry, material } = object as THREE.Mesh

    if (geometry && !geometry.userData.shared)
      geometry.dispose()

    for (const m of Array.isArray(material) ? material : material ? [material] : []) {
      if (m.userData.shared)
        continue

      const textured = m as THREE.Material & { map?: THREE.Texture | null }
      if (!textured.map?.userData.shared)
        textured.map?.dispose()
      m.dispose()
    }
  })
}

export function clearGroup(group: THREE.Object3D) {
  for (const child of [...group.children]) {
    group.remove(child)
    disposeObject(child)
  }
}
