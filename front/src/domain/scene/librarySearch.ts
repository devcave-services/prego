import type { LibraryModel } from '@/types'
import { normalize } from '@/lib/text'

/** Groups of the library's categories, as shown to the user. */
export const LIBRARY_GROUPS: Array<{ value: string, label: string, categories: string[] }> = [
  { value: 'seating', label: 'Cadeiras e sofás', categories: ['seating'] },
  { value: 'table', label: 'Mesas', categories: ['table'] },
  { value: 'storage', label: 'Estantes', categories: ['shelves'] },
  { value: 'bed', label: 'Camas', categories: ['bed'] },
  { value: 'furniture', label: 'Todos os móveis', categories: ['furniture', 'seating', 'table', 'shelves', 'bed', 'office'] },
  { value: 'lighting', label: 'Luminárias', categories: ['lighting'] },
  { value: 'plants', label: 'Plantas e vasos', categories: ['potted plants', 'vases'] },
  { value: 'decor', label: 'Decoração', categories: ['decorative', 'wall decoration', 'books'] },
  { value: 'appliances', label: 'Aparelhos', categories: ['appliances', 'electronics'] },
  { value: 'kitchen', label: 'Louças e comida', categories: ['dishes', 'food'] },
]

/** The catalogue is in English, so common words are looked up in both languages. */
const WORDS: Record<string, string[]> = {
  abajur: ['lamp'], armario: ['cabinet', 'wardrobe', 'cupboard'], banco: ['bench', 'stool'], banqueta: ['stool'],
  cadeira: ['chair'], cama: ['bed'], comoda: ['drawer', 'commode', 'dresser'], cozinha: ['kitchen'], criado: ['nightstand'],
  escrivaninha: ['desk'], espelho: ['mirror'], estante: ['shelf', 'shelves', 'bookshelf'], flor: ['flower'], fogao: ['stove'],
  geladeira: ['fridge', 'refrigerator'], livro: ['book'], luminaria: ['lamp', 'light', 'chandelier'], lustre: ['chandelier'],
  madeira: ['wood'], mesa: ['table', 'desk'], moldura: ['frame'], planta: ['plant'], poltrona: ['armchair', 'arm chair'], prateleira: ['shelf', 'shelves'],
  quadro: ['painting', 'picture', 'frame'], relogio: ['clock'], sofa: ['sofa', 'couch'], televisao: ['television', 'tv'], tv: ['television', 'tv'],
  vaso: ['vase', 'pot', 'planter'], ventilador: ['fan'],
}

/** Models in the group whose name, tags or categories have every word typed, in Portuguese or English. */
export function searchLibrary(models: LibraryModel[], query: string, group: string | null): LibraryModel[] {
  const categories = LIBRARY_GROUPS.find(g => g.value === group)?.categories
  const terms = normalize(query).split(/\s+/).filter(word => word.length > 1).map(word => [word, ...WORDS[word] ?? WORDS[word.replace(/s$/, '')] ?? []])

  return models.filter((model) => {
    if (categories && !model.categories.some(c => categories.includes(c)))
      return false
    const words = normalize([model.name, ...model.tags, ...model.categories].join(' ')).split(/[\s_-]+/).join(' ')

    return terms.every(options => options.some(option => ` ${words}`.includes(` ${option}`)))
  })
}
