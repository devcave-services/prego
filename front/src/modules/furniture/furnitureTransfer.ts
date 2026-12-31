import type { FurnitureInput } from '@/types'
import { api } from '@/api'
import { saveFile } from '@/lib/saveFile'
import { slug } from '@/lib/text'
import { useFurnitureStore, useMaterialsStore, useSceneModelsStore } from '@/stores'
import { FURNITURE_EXTENSION, FurnitureFile } from './FurnitureFile'
import { FurnitureImport } from './FurnitureImport'

/** Downloads the furniture as one file, with the materials and 3D models it needs. */
export async function exportFurniture(furniture: FurnitureInput[], name: string): Promise<void> {
  const content = await FurnitureFile.pack(furniture, {
    material: useMaterialsStore().find,
    model: useSceneModelsStore().find,
    texture: image => api.textures.download(image),
    modelFile: file => api.sceneModels.download(file),
  })

  // As a ZIP, some browsers would give it that extension...
  saveFile(new Blob([content], { type: 'application/octet-stream' }), `${slug(name) || 'movel'}${FURNITURE_EXTENSION}`)
}

/** Reads such a file. Nothing is created before `save()`. */
export async function openFurnitureFile(content: Blob): Promise<FurnitureImport> {
  const materials = useMaterialsStore()
  const models = useSceneModelsStore()

  return new FurnitureImport(await FurnitureFile.open(content), {
    materials: () => materials.items,
    models: () => models.items,
    createMaterial: materials.create,
    uploadTexture: (image, name) => api.textures.upload(image, name),
    createModel: models.create,
    createFurniture: useFurnitureStore().create,
  })
}
