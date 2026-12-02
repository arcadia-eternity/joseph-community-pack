import {
  conditions,
  contexts,
  defineCodeEffect,
  defineEffectState,
  effect,
  on,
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
  @on(T.OnBeforeAddMark)
  static block(ctx: Frame<T.OnBeforeAddMark>) {
    const opponent = ctx.read(targets.opponentPlayer.first())
    if (
      opponent &&
      conditions.ownerReceivesMark(ctx) &&
      opponent.team.some(pet => pet === ctx.parent.parent.source.owner)
    )
      ops.disableContext()(ctx, [ctx.parent])
  }
}

@effect({ id: 'one-hp-on-shield-loss', sourceKind: 'petMark' })
export class OneHpOnShieldLoss {
  @on(T.OnMarkDestroy)
  static settle(ctx: Frame<T.OnMarkDestroy>) {
    const pet = ctx.read(targets.ownerPet.first())
    if (pet && pet.currentHp > 1) targets.ownerPet.property('currentHp').apply(ops.assign(1))(ctx)
  }
}

@effect({ id: 'next-hit-critical', sourceKind: 'petMark' })
export class NextHitCritical {
  @on(T.AfterUseSkillCheck)
  static apply(ctx: Frame<T.AfterUseSkillCheck>) {
    if (!conditions.ownerUsesSkill(ctx)) return
    ops.setSureHit(1)(ctx, [ctx.parent])
    if (ctx.parent.category !== 'Status') ops.setSureCrit(1)(ctx, [ctx.parent])
    targets.sourceMark.apply(ops.removeMark())(ctx)
  }
}

const moonTurn = defineEffectState({ id: 'joseph-community:moon-entry-turn', type: 'number', default: -1 })

@effect({ id: 'evasion-on-transfer', sourceKind: 'petMark' })
export class EvasionOnTransfer {
  @on(T.OnOwnerSwitchIn)
  static enter(ctx: Frame<T.OnOwnerSwitchIn>) {
    ctx.ops.setEffectState(moonTurn, ctx.parent.battle.currentTurn)
  }
  @on(T.AfterUseSkillCheck)
  static evade(ctx: Frame<T.AfterUseSkillCheck>) {
    if (conditions.ownerIsSkillTarget(ctx) && ctx.getEffectState(moonTurn) === ctx.parent.battle.currentTurn)
      contexts.skillUse.property('evasion').apply(ops.add(70))(ctx)
  }
  @on(T.TurnEnd)
  static expire(ctx: Frame<T.TurnEnd>) {
    if (ctx.getEffectState(moonTurn) >= 0) targets.sourceMark.apply(ops.removeMark())(ctx)
  }
}

@effect({ id: 'prevent-and-reflect-next-round', sourceKind: 'petMark' })
export class PreventAndReflectNextRound {
  @on(T.OnDamageReplacement)
  static prevent(ctx: Frame<T.OnDamageReplacement>) {
    if (conditions.selfBeDamaged(ctx) && conditions.markInCountingRound(ctx) && ctx.parent.origin.trigger !== 'effect')
      ops.preventDamage()(ctx, [ctx.parent])
  }
  @on(T.OnDamagePrevented)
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
  @on(T.BeforeUseSkillCheck)
  static prevent(ctx: Frame<T.BeforeUseSkillCheck>) {
    if (conditions.ownerUsesSkill(ctx) && conditions.markInCountingRound(ctx) && ctx.parent.category !== 'Status')
      ops.disableContext()(ctx, [ctx.parent])
  }
}
