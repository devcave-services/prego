import type { FurniturePart } from '@/types'

const NUMBER = / (\d+)$/

/** Numbers the new parts after the ones already there: "Porta 3" and "Porta 4", or just "Rodabanca" for the first one. */
export function numberedAfter(existing: FurniturePart[], added: FurniturePart[]): FurniturePart[] {
  const baseOf = (name: string) => name.replace(NUMBER, '')
  const alike = (parts: FurniturePart[], base: string) => parts.filter(p => baseOf(p.name) === base)
  // One may have been deleted from the middle, so counting them isn't enough...
  const lastOf = (parts: FurniturePart[]) => Math.max(parts.length, ...parts.map(p => Number(NUMBER.exec(p.name)?.[1] ?? 0)))
  const last = new Map<string, number>()

  return added.map((part) => {
    const base = baseOf(part.name)
    const taken = lastOf(alike(existing, base))
    if (!taken && alike(added, base).length === 1)
      return part

    const n = (last.get(base) ?? taken) + 1
    last.set(base, n)

    return { ...part, name: `${base} ${n}` }
  })
}

/** "Módulo inferior 2" when there's one already. */
export function numberedName(name: string, taken: Iterable<string>): string {
  const names = new Set(taken)
  if (!names.has(name))
    return name

  let n = 2
  while (names.has(`${name} ${n}`))
    n++

  return `${name} ${n}`
}
