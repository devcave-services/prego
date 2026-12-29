export type ProblemLevel = 'warning' | 'error'

/** Worst problem of each thing (a part, a piece of furniture in the house), to tint it. */
export function worstLevels(problems: Array<{ level: ProblemLevel | 'info', uids: string[] }>): Map<string, ProblemLevel> {
  const levels = new Map<string, ProblemLevel>()

  for (const { level, uids } of problems) {
    if (level === 'info')
      continue
    for (const uid of uids) {
      if (levels.get(uid) !== 'error')
        levels.set(uid, level)
    }
  }

  return levels
}
