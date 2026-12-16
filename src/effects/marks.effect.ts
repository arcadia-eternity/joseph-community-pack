import {
  conditions,
  contexts,
  defineCodeEffect,
  defineEffectState,
  effect,
  ops,
  targets,
  EffectTrigger as T,
  type EffectModuleContext,
  type NativeEffectContext as Frame,
} from '@arcadia-eternity/content-sdk'

@effect({ id: 'minimum-rage', sourceKind: 'petMark' })
export class MinimumRage {
  static create({ id }: EffectModuleContext) {
    return defineCodeEffect({
      id: id('minimum-rage'),
      sourceKind: 'petMark',
      triggers: [T.OnBattleStart, T.OnOwnerSwitchIn, T.BeforeRageGain, T.BeforeRageLoss, T.BeforeRageSet],
      operations: [{ operation: 'setRage', target: 'self' }, 'setMinimumRageBalance'],
      apply(ctx) {
        if (!conditions.ownerIsActive(ctx)) return
        if (ctx.trigger === T.OnBattleStart || ctx.trigger === T.OnOwnerSwitchIn) {
          const pet = ctx.read(targets.ownerPet.first())
          if (pet && pet.currentRage < 30) ops.setRage(30)(ctx, [pet])
        } else if (conditions.ownerReceivesRage(ctx)) {
          ops.setMinimumRageBalance(30)(ctx, [ctx.parent])
        }
      },
    })
  }
}

@effect({ id: 'block-opposing-marks', sourceKind: 'petMark' })
export class BlockOpposingMarks {
  static create(content: EffectModuleContext) {
    return defineCodeEffect({
      id: content.id('block-opposing-marks'),
      sourceKind: 'petMark',
      triggers: [T.OnBeforeAddMark],
      operations: ['disableContext'],
      apply(ctx) {
        const opponent = ctx.read(targets.opponentPlayer.first())
        if (
          opponent &&
          conditions.ownerReceivesMark(ctx) &&
          opponent.team.some(pet => pet === ctx.parent.parent.source.owner)
        )
          ops.disableContext()(ctx, [ctx.parent])
      },
    })
  }
}

@effect({ id: 'one-hp-on-shield-loss', sourceKind: 'petMark' })
export class OneHpOnShieldLoss {
  static create(content: EffectModuleContext) {
    return defineCodeEffect({
      id: content.id('one-hp-on-shield-loss'),
      sourceKind: 'petMark',
      triggers: [T.OnMarkDestroy],
      operations: ['assign'],
      apply(ctx) {
        const pet = ctx.read(targets.ownerPet.first())
        if (pet && pet.currentHp > 1) targets.ownerPet.property('currentHp').apply(ops.assign(1))(ctx)
      },
    })
  }
}

@effect({ id: 'next-hit-critical', sourceKind: 'petMark' })
export class NextHitCritical {
  static create(content: EffectModuleContext) {
    return defineCodeEffect({
      id: content.id('next-hit-critical'),
      sourceKind: 'petMark',
      triggers: [T.AfterUseSkillCheck],
      operations: ['setSureHit', 'setSureCrit', { operation: 'removeMark', target: 'self' }],
      apply(ctx) {
        if (!conditions.ownerUsesSkill(ctx)) return
        ops.setSureHit(1)(ctx, [ctx.parent])
        if (ctx.parent.category !== 'Status') ops.setSureCrit(1)(ctx, [ctx.parent])
        targets.sourceMark.apply(ops.removeMark())(ctx)
      },
    })
  }
}

const moonTurn = defineEffectState({ id: 'joseph-community:moon-entry-turn', type: 'number', default: -1 })

@effect({ id: 'evasion-on-transfer', sourceKind: 'petMark' })
export class EvasionOnTransfer {
  static create(content: EffectModuleContext) {
    return defineCodeEffect({
      id: content.id('evasion-on-transfer'),
      sourceKind: 'petMark',
      triggers: [T.OnOwnerSwitchIn, T.AfterUseSkillCheck, T.TurnEnd],
      operations: ['add', { operation: 'removeMark', target: 'self' }],
      apply(ctx) {
        if (ctx.trigger === T.OnOwnerSwitchIn) return EvasionOnTransfer.enter(ctx)
        if (ctx.trigger === T.AfterUseSkillCheck) return EvasionOnTransfer.evade(ctx)
        if (ctx.trigger === T.TurnEnd) return EvasionOnTransfer.expire(ctx)
      },
    })
  }

  static enter(ctx: Frame<T.OnOwnerSwitchIn>) {
    ctx.ops.setEffectState(moonTurn, ctx.parent.battle.currentTurn)
  }
  static evade(ctx: Frame<T.AfterUseSkillCheck>) {
    if (conditions.ownerIsSkillTarget(ctx) && ctx.getEffectState(moonTurn) === ctx.parent.battle.currentTurn)
      contexts.skillUse.property('evasion').apply(ops.add(70))(ctx)
  }
  static expire(ctx: Frame<T.TurnEnd>) {
    if (ctx.getEffectState(moonTurn) >= 0) targets.sourceMark.apply(ops.removeMark())(ctx)
  }
}

@effect({ id: 'prevent-and-reflect-next-round', sourceKind: 'petMark' })
export class PreventAndReflectNextRound {
  static create(content: EffectModuleContext) {
    return defineCodeEffect({
      id: content.id('prevent-and-reflect-next-round'),
      sourceKind: 'petMark',
      triggers: [T.OnDamageReplacement, T.OnDamagePrevented],
      operations: ['preventDamage', 'dealDamage'],
      apply(ctx) {
        if (ctx.trigger === T.OnDamageReplacement) return PreventAndReflectNextRound.prevent(ctx)
        if (ctx.trigger === T.OnDamagePrevented) return PreventAndReflectNextRound.reflect(ctx)
      },
    })
  }

  static prevent(ctx: Frame<T.OnDamageReplacement>) {
    if (conditions.selfBeDamaged(ctx) && conditions.markInCountingRound(ctx) && ctx.parent.origin.trigger !== 'effect')
      ops.preventDamage()(ctx, [ctx.parent])
  }
  static reflect(ctx: Frame<T.OnDamagePrevented>) {
    const mark = ctx.read(targets.sourceMark.first())
    if (!mark || !conditions.selfBeDamaged(ctx)) return
    const ids = mark.effects.map(e => JSON.stringify([mark.id, e.id]))
    const prevented = (ctx.parent.result?.trace ?? []).reduce(
      (sum, step) => (step.kind === 'prevent' && ids.includes(step.id) ? sum + step.before - step.after : sum),
      0,
    )
    if (prevented > 0 && conditions.chance(35)(ctx)) targets.damageOriginPet.apply(ops.dealDamage(prevented))(ctx)
  }
}

@effect({ id: 'disable-attacks-next-round', sourceKind: 'petMark' })
export class DisableAttacksNextRound {
  static create(content: EffectModuleContext) {
    return defineCodeEffect({
      id: content.id('disable-attacks-next-round'),
      sourceKind: 'petMark',
      triggers: [T.BeforeUseSkillCheck],
      operations: ['disableContext'],
      apply(ctx) {
        if (conditions.ownerUsesSkill(ctx) && conditions.markInCountingRound(ctx) && ctx.parent.category !== 'Status')
          ops.disableContext()(ctx, [ctx.parent])
      },
    })
  }
}
