import {
  conditions,
  contexts,
  effect,
  ops,
  targets,
  values,
  EffectTrigger as T,
  type NativeEffectContext as Frame,
  type EffectModuleContext,
  type Pet,
  type BaseMark,
  type baseMarkId,
  defineEffectState,
  defineCodeEffect,
  numberParam,
} from '@arcadia-eternity/content-sdk'

const combatStats = ['atk', 'def', 'spa', 'spd', 'spe'] as const
const boosts = combatStats.map(stat => 'stat_stage_' + stat + '_up')
const drops = combatStats.map(stat => 'stat_stage_' + stat + '_down')

function localMark(content: EffectModuleContext, id: string): BaseMark {
  const prototype = content.marks.get(content.id(id) as baseMarkId)
  if (!prototype) throw new Error('Missing mark: ' + id)
  return prototype
}

@effect({ id: 'drain-current-hp', sourceKind: 'skill' })
export class DrainCurrentHp {
  static create(content: EffectModuleContext) {
    return defineCodeEffect({
      id: content.id('drain-current-hp'),
      sourceKind: 'skill',
      triggers: [T.BeforeHit, T.OnBeforeCalculateDamage, T.OnHit],
      operations: ['modifyDamage', { operation: 'heal', target: 'self' }],
      apply(ctx) {
        if (ctx.trigger === T.BeforeHit) return DrainCurrentHp.apply(ctx)
        if (ctx.trigger === T.OnBeforeCalculateDamage) return DrainCurrentHp.addDamage(ctx)
        if (ctx.trigger === T.OnHit) return DrainCurrentHp.heal(ctx)
      },
    })
  }

  static apply(ctx: Frame<T.BeforeHit>) {
    if (!conditions.selfUsesSkill(ctx) || !ctx.parent.actualTarget) return
    const amount = Math.min(100, Math.floor((ctx.parent.actualTarget.currentHp * 13) / 100))
    // Modify the direct hit so the ordinary damage and the bonus share the same origin.
    ctx.ops.setEffectState(drainAmount, amount)
  }

  static addDamage(ctx: Frame<T.OnBeforeCalculateDamage>) {
    if (conditions.selfUsesSkill(ctx) && ctx.parent.origin.trigger !== 'effect')
      ops.modifyDamage({ percent: 0, delta: ctx.getEffectState(drainAmount) })(ctx, [ctx.parent])
  }

  static heal(ctx: Frame<T.OnHit>) {
    if (conditions.selfUsesSkill(ctx)) ops.heal(ctx.getEffectState(drainAmount))(ctx, [ctx.parent.pet])
  }
}
const drainAmount = defineEffectState({ id: 'joseph-community:drain-amount', type: 'number', default: 0 })

@effect({ id: 'heal-both-half', sourceKind: 'skill' })
export class HealBothHalf {
  static create(content: EffectModuleContext) {
    const healMaxHpPercent = numberParam({ default: 50, role: 'healMaxHpPercent' })
    return defineCodeEffect({
      parameters: { healMaxHpPercent },
      id: content.id('heal-both-half'),
      sourceKind: 'skill',
      triggers: [T.OnHit],
      operations: [
        { operation: 'healByMaxHp', target: 'self', parameters: { healMaxHpPercent } },
        { operation: 'healByMaxHp', target: 'opponent', parameters: { healMaxHpPercent } },
      ],
      apply(ctx) {
        if (!conditions.selfUsesSkill(ctx)) return
        for (const pet of [ctx.parent.pet, ctx.read(targets.opponentActive.first())])
          if (pet) ops.healByMaxHp(healMaxHpPercent)(ctx, [pet])
      },
    })
  }
}

@effect({ id: 'toggle-blood-shield', sourceKind: 'skill' })
export class ToggleBloodShield {
  static create(content: EffectModuleContext) {
    return defineCodeEffect({
      id: content.id('toggle-blood-shield'),
      sourceKind: 'skill',
      triggers: [T.OnHit],
      operations: [
        { operation: 'removeMark', target: 'self' },
        { operation: 'addMark', target: 'self' },
      ],
      markRelations: [
        { operation: 'check', target: 'self', markId: content.id('mark_xueyi') },
        { operation: 'add', target: 'self', markId: content.id('mark_xueyi') },
        { operation: 'remove', target: 'self', markId: content.id('mark_xueyi') },
      ],
      apply(ctx) {
        if (!conditions.selfUsesSkill(ctx)) return
        const pet = ctx.parent.pet
        const shield = localMark(content, 'mark_xueyi')
        const existing = pet.marks.find(mark => mark.baseId === shield.id && mark.isActive)
        if (existing) ops.removeMark()(ctx, [existing])
        else ops.addMark(shield, { stack: pet.currentHp })(ctx, [pet])
      },
    })
  }
}

@effect({ id: 'fill-rage-pay-hp', sourceKind: 'skill' })
export class FillRagePayHp {
  static create(content: EffectModuleContext) {
    return defineCodeEffect({
      id: content.id('fill-rage-pay-hp'),
      sourceKind: 'skill',
      triggers: [T.OnHit],
      operations: [
        { operation: 'addRage', target: 'self' },
        { operation: 'dealDamage', target: 'self' },
      ],
      apply(ctx) {
        if (!conditions.selfUsesSkill(ctx)) return
        const pet: Pet & { maxRage?: number } = ctx.parent.pet
        const before = pet.currentRage
        ops.addRage((pet.maxRage ?? ctx.parent.origin.maxRage) - before)(ctx, [pet])
        const gained = pet.currentRage - before
        if (gained > 0) ops.dealDamage(gained)(ctx, [pet])
      },
    })
  }
}

@effect({ id: 'power-above-fifty', sourceKind: 'skill' })
export class PowerAboveFifty {
  static create(content: EffectModuleContext) {
    return defineCodeEffect({
      id: content.id('power-above-fifty'),
      sourceKind: 'skill',
      triggers: [T.BeforeHit],
      when: ctx => conditions.selfUsesSkill(ctx) && ctx.parent.pet.currentRage > 50,
      apply: contexts.skillUse.apply(ops.addPower(50)),
    })
  }
}

function stages(pet: Pet | undefined, direction: 'up' | 'down') {
  return (
    pet?.marks.reduce(
      (sum, m) =>
        m.isActive && !m.isSuppressed && m.baseId.startsWith('stat_stage_') && m.baseId.endsWith('_' + direction)
          ? sum + m.stack
          : sum,
      0,
    ) ?? 0
  )
}

@effect({ id: 'bonus-against-weakened', sourceKind: 'skill' })
export class BonusAgainstWeakened {
  static create(content: EffectModuleContext) {
    return defineCodeEffect({
      id: content.id('bonus-against-weakened'),
      sourceKind: 'skill',
      triggers: [T.OnBeforeCalculateDamage],
      markRelations: [{ operation: 'check', target: 'skillTarget', markId: drops }],
      when: ctx =>
        Boolean(
          conditions.selfUsesSkill(ctx) && ctx.parent.origin.trigger !== 'effect' && stages(ctx.parent.target, 'down'),
        ),
      apply: contexts.damage.apply(ops.modifyDamage({ percent: 50, delta: 0 })),
    })
  }
}

@effect({ id: 'crit-per-positive-stage', sourceKind: 'skill' })
export class CritPerPositiveStage {
  static create(content: EffectModuleContext) {
    return defineCodeEffect({
      id: content.id('crit-per-positive-stage'),
      sourceKind: 'skill',
      triggers: [T.AfterUseSkillCheck],
      markRelations: [{ operation: 'check', target: 'skillTarget', markId: boosts }],
      operations: ['addCritRate'],
      apply(ctx) {
        if (conditions.selfUsesSkill(ctx))
          ops.addCritRate(20 * stages(ctx.parent.actualTarget, 'up'))(ctx, [ctx.parent])
      },
    })
  }
}

@effect({ id: 'gain-sand-soul', sourceKind: 'skill' })
export class GainSandSoul {
  static create(content: EffectModuleContext) {
    return defineCodeEffect({
      id: content.id('gain-sand-soul'),
      sourceKind: 'skill',
      triggers: [T.OnDefeat],
      operations: [{ operation: 'addMark', target: 'self' }],
      markRelations: [{ operation: 'add', target: 'self', markId: content.id('mark_shapo') }],
      apply(ctx) {
        const skill = ctx.read(targets.sourceSkill.first())
        if (skill && ctx.parent.skill === skill && ctx.parent.killer && ctx.parent.target.owner !== ctx.parent.killer.owner)
          ops.addMark(localMark(content, 'mark_shapo'))(ctx, [ctx.parent.killer])
      },
    })
  }
}

@effect({ id: 'grant-silver-moon', sourceKind: 'skill' })
export class GrantSilverMoon {
  static create(content: EffectModuleContext) {
    return defineCodeEffect({
      id: content.id('grant-silver-moon'),
      sourceKind: 'skill',
      triggers: [T.OnHit],
      when: conditions.selfUsesSkill,
      apply: targets.ownerPet.apply(ops.addMark(localMark(content, 'mark_yinyueyinji'))),
    })
  }
}

// Each use stores its own counter on its skill instance.
const consecutive = defineEffectState({ id: 'joseph-community:consecutive-attempts', type: 'number', default: 0 })

function recordAttempt(ctx: Frame<T.OnSkillAttempt>) {
  if (conditions.ownerUsesSkill(ctx))
    ctx.ops.setEffectState(consecutive, conditions.selfUsesSkill(ctx) ? ctx.getEffectState(consecutive) + 1 : 0)
}

@effect({ id: 'grant-air-step', sourceKind: 'skill' })
export class GrantAirStep {
  static create(content: EffectModuleContext) {
    return defineCodeEffect({
      id: content.id('grant-air-step'),
      sourceKind: 'skill',
      triggers: [T.OnSkillAttempt, T.OnHit],
      operations: [{ operation: 'addMark', target: 'self' }],
      markRelations: [{ operation: 'add', target: 'self', markId: content.id('mark_kongbu') }],
      apply(ctx) {
        if (ctx.trigger === T.OnSkillAttempt) return GrantAirStep.record(ctx)
        if (ctx.trigger === T.OnHit) return GrantAirStep.grant(ctx, content)
      },
    })
  }

  static record(ctx: Frame<T.OnSkillAttempt>) {
    recordAttempt(ctx)
  }

  static grant(ctx: Frame<T.OnHit>, content: EffectModuleContext) {
    if (conditions.selfUsesSkill(ctx) && ctx.getEffectState(consecutive) === 1)
      ops.addMark(localMark(content, 'mark_kongbu'))(ctx, [ctx.parent.pet])
  }
}

@effect({ id: 'grant-ground-collapse', sourceKind: 'skill' })
export class GrantGroundCollapse {
  static create(content: EffectModuleContext) {
    return defineCodeEffect({
      id: content.id('grant-ground-collapse'),
      sourceKind: 'skill',
      triggers: [T.OnSkillAttempt, T.OnHit],
      operations: [{ operation: 'addMark', target: 'skillTarget' }],
      markRelations: [{ operation: 'add', target: 'skillTarget', markId: content.id('mark_dixian') }],
      apply(ctx) {
        if (ctx.trigger === T.OnSkillAttempt) return GrantGroundCollapse.record(ctx)
        if (ctx.trigger === T.OnHit) return GrantGroundCollapse.grant(ctx, content)
      },
    })
  }

  static record(ctx: Frame<T.OnSkillAttempt>) {
    recordAttempt(ctx)
  }

  static grant(ctx: Frame<T.OnHit>, content: EffectModuleContext) {
    if (conditions.selfUsesSkill(ctx) && ctx.getEffectState(consecutive) === 1 && ctx.parent.actualTarget)
      ops.addMark(localMark(content, 'mark_dixian'))(ctx, [ctx.parent.actualTarget])
  }
}

@effect({ id: 'random-status', sourceKind: 'skill' })
export class RandomStatus {
  static create(content: EffectModuleContext) {
    return defineCodeEffect({
      id: content.id('random-status'),
      sourceKind: 'skill',
      triggers: [T.OnHit],
      operations: [{ operation: 'addMark', target: 'skillTarget' }],
      markRelations: [
        { operation: 'check', target: 'skillTarget', mark: { tag: 'status' } },
        { operation: 'check', target: 'self', markId: content.id('mark_emblem_wangzhe') },
        { operation: 'add', target: 'skillTarget', mark: { tag: 'status' } },
      ],
      apply(ctx) {
        const target = ctx.parent.actualTarget
        if (!conditions.selfUsesSkill(ctx) || !target) return
        const excludeExisting = ctx.parent.pet.marks.some(
          m => m.baseId === content.id('mark_emblem_wangzhe') && m.isActive && !m.isSuppressed,
        )
        const candidates = [...content.marks.values()].filter(
          m =>
            m.tags.includes('status') &&
            (!excludeExisting || !target.marks.some(existing => existing.isActive && existing.baseId === m.id)),
        )
        if (candidates.length) {
          const index = ctx.read(values.randomInt(0, candidates.length - 1))
          ops.addMark(candidates[index])(ctx, [target])
        }
      },
    })
  }
}

@effect({ id: 'damage-floor-at-power', sourceKind: 'skill' })
export class DamageFloorAtPower {
  static create(content: EffectModuleContext) {
    return defineCodeEffect({
      id: content.id('damage-floor-at-power'),
      sourceKind: 'skill',
      triggers: [T.OnBeforeCalculateDamage],
      operations: ['setDamageThreshold'],
      apply(ctx) {
        const cast = contexts.nearestSkillUse(ctx)
        if (cast && conditions.selfUsesSkill(ctx) && ctx.parent.origin.trigger !== 'effect')
          ops.setDamageThreshold({ min: cast.power })(ctx, [ctx.parent])
      },
    })
  }
}
