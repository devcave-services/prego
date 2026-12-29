import type { FloorPlan } from './FloorPlan'
import type { HouseIssue, HouseRule } from './rules'
import type { ProblemLevel } from '@/lib/problems'
import { worstLevels } from '@/lib/problems'
import { CeilingRule, CollisionRule, FrontClearanceRule, InsideRoomRule, MountingRule, OpeningsRule } from './rules'

export interface HouseAnalysis {
  issues: HouseIssue[]
  /** Worst problem per placement, to tint it on the plan. */
  levels: Map<string, ProblemLevel>
  /** Openings something is in the way of. */
  blockedOpenings: Set<string>
  errors: number
  warnings: number
}

const ORDER = { error: 0, warning: 1, info: 2 } as const

/** Runs every floor-plan rule (or the ones given) and sums up the result. */
export class HouseAnalyzer {
  private readonly rules: HouseRule[]

  constructor(rules: HouseRule[] = [
    new InsideRoomRule(),
    new CollisionRule(),
    new CeilingRule(),
    new MountingRule(),
    new OpeningsRule(),
    new FrontClearanceRule(),
  ]) {
    this.rules = rules
  }

  analyze(plan: FloorPlan): HouseAnalysis {
    const issues = this.rules.flatMap(rule => rule.check(plan)).sort((a, b) => ORDER[a.level] - ORDER[b.level])

    return {
      issues,
      levels: worstLevels(issues.map(i => ({ level: i.level, uids: i.placement_uids }))),
      blockedOpenings: new Set(issues.flatMap(i => (i.opening_uid ? [i.opening_uid] : []))),
      errors: issues.filter(i => i.level === 'error').length,
      warnings: issues.filter(i => i.level === 'warning').length,
    }
  }
}
