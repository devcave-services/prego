import type { PartTemplateEntry, PartTemplateInput } from '@/types'
import { defineStore } from 'pinia'
import { api } from '@/api'
import { CatalogCollection } from './CatalogCollection'

/** The pieces ("peças") of the designer's palette: the shared ones and the tenant's own. */
export const usePartTemplatesStore = defineStore('partTemplates', () => {
  const collection = new CatalogCollection<PartTemplateEntry, PartTemplateInput>(api.partTemplates, (a, b) => a.position - b.position || a.name.localeCompare(b.name, 'pt-BR'))

  return { ...collection.expose() }
})
