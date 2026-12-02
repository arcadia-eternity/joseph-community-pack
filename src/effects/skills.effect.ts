import {
  conditions,
  contexts,
  effect,
  on,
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
} from '@arcadia-eternity/content-sdk'

function localMark(content: EffectModuleContext, id: string): BaseMark {
  const prototype = content.marks.get(content.id(id) as baseMarkId)
  if (!prototype) throw new Error('Missing mark: ' + id)
  return prototype
}

@effect({ id: 'drain-current-hp', sourceKind: 'skill' })
export class DrainCurrentHp {
  @on(T.BeforeHit)
  static apply(ctx: Frame<T.BeforeHit>) {
    if (!conditions.selfUsesSkill(ctx) || !ctx.parent.actualTarget) return
    const amount = Math.min(100, Math.floor((ctx.parent.actualTarget.currentHp * 13) / 100))
    // Modify the direct hit so the ordinary damage and the bonus share the same origin.
    ctx.ops.setEffectState(drainAmount, amount)
  }

  @on(T.OnBeforeCalculateDamage)
  static addDamage(ctx: Frame<T.OnBeforeCalculateDamage>) {
    if (conditions.selfUsesSkill(ctx) && ctx.parent.origin.trigger !== 'effect')
      ops.modifyDamage({ percent: 0, delta: ctx.getEffectState(drainAmount) })(ctx, [ctx.parent])
  }

  @on(T.OnHit)
  static heal(ctx: Frame<T.OnHit>) {
    if (conditions.selfUsesSkill(ctx)) ops.heal(ctx.getEffectState(drainAmount))(ctx, [ctx.parent.pet])
  }
}
const drainAmount = defineEffectState({ id: 'joseph-community:drain-amount', type: 'number', default: 0 })

@effect({ id: 'heal-both-half', sourceKind: 'skill' })
export class HealBothHalf {
  @on(T.OnHit)
  static heal(ctx: Frame<T.OnHit>) {
    if (!conditions.selfUsesSkill(ctx)) return
    for (const pet of [ctx.parent.pet, ctx.read(targets.opponentActive.first())])
      if (pet) ops.heal(Math.floor(pet.stat.maxHp / 2))(ctx, [pet])
  }
}

@effect({ id: 'toggle-blood-shield', sourceKind: 'skill' })
export class ToggleBloodShield {
  @on(T.OnHit)
  static toggle(ctx: Frame<T.OnHit>, content: EffectModuleContext) {
    if (!conditions.selfUsesSkill(ctx)) return
    const pet = ctx.parent.pet
    const shield = localMark(content, 'mark_xueyi')
    const existing = pet.marks.find(mark => mark.baseId === shield.id && mark.isActive)
    if (existing) ops.removeMark()(ctx, [existing])
    else ops.addMark(shield, { stack: pet.currentHp })(ctx, [pet])
  }
}

@effect({ id: 'fill-rage-pay-hp', sourceKind: 'skill' })
export class FillRagePayHp {
  @on(T.OnHit)
  static pay(ctx: Frame<T.OnHit>) {
    if (!conditions.selfUsesSkill(ctx)) return
    const player = ctx.parent.origin
    const before = player.currentRage
    ops.addRage(player.maxRage - before)(ctx, [player])
    const gained = player.currentRage - before
    if (gained > 0) ops.dealDamage(gained)(ctx, [ctx.parent.pet])
  }
}

@effect({ id: 'power-above-fifty', sourceKind: 'skill' })
export class PowerAboveFifty {
  @on(T.BeforeHit)
  static apply(ctx: Frame<T.BeforeHit>) {
    if (conditions.selfUsesSkill(ctx) && ctx.parent.origin.currentRage > 50) ops.addPower(50)(ctx, [ctx.parent])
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
  @on(T.OnBeforeCalculateDamage)
  static boost(ctx: Frame<T.OnBeforeCalculateDamage>) {
    if (conditions.selfUsesSkill(ctx) && ctx.parent.origin.trigger !== 'effect' && stages(ctx.parent.target, 'down'))
      ops.modifyDamage({ percent: 50, delta: 0 })(ctx, [ctx.parent])
  }
}

@effect({ id: 'crit-per-positive-stage', sourceKind: 'skill' })
export class CritPerPositiveStage {
  @on(T.AfterUseSkillCheck)
  static apply(ctx: Frame<T.AfterUseSkillCheck>) {
    if (conditions.selfUsesSkill(ctx)) ops.addCritRate(20 * stages(ctx.parent.actualTarget, 'up'))(ctx, [ctx.parent])
  }
}

@effect({ id: 'gain-sand-soul', sourceKind: 'skill' })
export class GainSandSoul {
  @on(T.OnDefeat)
  static gain(ctx: Frame<T.OnDefeat>, content: EffectModuleContext) {
    const skill = ctx.read(targets.sourceSkill.first())
    if (skill && ctx.parent.skill === skill && ctx.parent.killer && ctx.parent.target !== ctx.parent.killer)
      ops.addMark(localMark(content, 'mark_shapo'))(ctx, [ctx.parent.killer])
  }
}

@effect({ id: 'grant-silver-moon', sourceKind: 'skill' })
export class GrantSilverMoon {
  @on(T.OnHit)
  static grant(ctx: Frame<T.OnHit>, content: EffectModuleContext) {
    if (conditions.selfUsesSkill(ctx)) ops.addMark(localMark(content, 'mark_yinyueyinji'))(ctx, [ctx.parent.pet])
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
  @on(T.OnSkillAttempt)
  static record(ctx: Frame<T.OnSkillAttempt>) {
    recordAttempt(ctx)
  }

  @on(T.OnHit)
  static grant(ctx: Frame<T.OnHit>, content: EffectModuleContext) {
    if (conditions.selfUsesSkill(ctx) && ctx.getEffectState(consecutive) === 1)
      ops.addMark(localMark(content, 'mark_kongbu'))(ctx, [ctx.parent.pet])
  }
}

@effect({ id: 'grant-ground-collapse', sourceKind: 'skill' })
export class GrantGroundCollapse {
  @on(T.OnSkillAttempt)
  static record(ctx: Frame<T.OnSkillAttempt>) {
    recordAttempt(ctx)
  }

  @on(T.OnHit)
  static grant(ctx: Frame<T.OnHit>, content: EffectModuleContext) {
    if (conditions.selfUsesSkill(ctx) && ctx.getEffectState(consecutive) === 1 && ctx.parent.actualTarget)
      ops.addMark(localMark(content, 'mark_dixian'))(ctx, [ctx.parent.actualTarget])
  }
}

@effect({ id: 'random-status', sourceKind: 'skill' })
export class RandomStatus {
  @on(T.OnHit)
  static grant(ctx: Frame<T.OnHit>, content: EffectModuleContext) {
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
  }
}

@effect({ id: 'damage-floor-at-power', sourceKind: 'skill' })
export class DamageFloorAtPower {
  @on(T.OnBeforeCalculateDamage)
  static apply(ctx: Frame<T.OnBeforeCalculateDamage>) {
    const cast = contexts.nearestSkillUse(ctx)
    if (cast && conditions.selfUsesSkill(ctx) && ctx.parent.origin.trigger !== 'effect')
      ops.setDamageThreshold({ min: cast.power })(ctx, [ctx.parent])
  }
}
