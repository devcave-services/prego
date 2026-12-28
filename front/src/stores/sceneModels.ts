import type { SceneModel, SceneModelInput } from '@/types'
import { defineStore } from 'pinia'
import { api } from '@/api'
import { models } from '@/three/models'
import { ResourceCollection } from './ResourceCollection'

/** The user's imported 3D models ("modelos 3D"). Scenes find the files of their objects through it. */
export const useSceneModelsStore = defineStore('sceneModels', () => {
  const collection = new ResourceCollection<SceneModel, SceneModelInput>(api.sceneModels, (a, b) => a.name.localeCompare(b.name, 'pt-BR'))
  models.connect((id) => {
    const model = collection.find(id)
    return model ? api.sceneModels.fileUrl(model.file) : null
  })

  return { ...collection.expose() }
})
