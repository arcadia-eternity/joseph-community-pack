import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import {
  AttackTargetOpinion,
  cancelled,
  nextTurn,
  prepareContentPack,
  setGlobalLogger,
} from '@arcadia-eternity/content-sdk/testing'

const ns = 'joseph-community:'
const skill = name => ns + 'skill_' + name
const mark = name => ns + 'mark_' + name
let project
before(
  async () => {
    project = await prepareContentPack()
  },
  { timeout: 90000 },
)
after(async () => {
  await project?.dispose()
})
setGlobalLogger({ debug() {}, info() {}, warn() {}, error() {} })

async function scenario(t, moves, opponent = 'joseph', extra = false) {
  const players = project.defaultPlayers()
  const joe = players[0].team[0]
  joe.skills = moves.map(skill)
  if (extra) players[0].team.push({ ...players[1].team[0], id: undefined })
  if (opponent === 'xiuxiu') {
    const rival = players[1].team[0]
    Object.assign(rival, {
      name: '休咻',
      species: 'pet_xiuxiu',
      skills: ['skill_qili', 'skill_lizhua'],
      ability: 'mark_ability_yanhuo',
      emblem: 'mark_emblem_nuhuo',
    })
  }
  const battle = await project.createBattle('joseph-scenario', { players, runtimeIds: true })
  const failures = []
  battle.registerListener(event => {
    if (['EFFECT_APPLY_FAIL', 'ERROR'].includes(event.type)) failures.push(event)
  })
  const running = battle.startBattle().catch(cancelled)
  await battle.waitForInputReady()
  t.after(async () => {
    await battle.cleanup()
    await running
    assert.deepEqual(failures, [])
  })
  const { playerA: a, playerB: b } = battle
  function select(player, name) {
    if (name === undefined) {
      // Hold the other side idle in this scenario; the normal selector only offers a pass
      // when no skill is available. Restrict this selection window, then clear it.
      player.setDisabledSelections(player.getAvailableSkills())
      return { type: 'do-nothing', player: player.id }
    }
    if (name === 'switch') {
      const replacement = player.team.find(pet => pet !== player.activePet && pet.isAlive)
      assert.ok(replacement)
      return { type: 'switch-pet', player: player.id, pet: replacement.id }
    }
    const move = player.activePet.skills.find(s => s.baseId === name)
    assert.ok(move, name)
    return {
      type: 'use-skill',
      player: player.id,
      skill: move.id,
      target: move.base.target ?? AttackTargetOpinion.opponent,
    }
  }
  async function round(left, right) {
    const next = nextTurn(battle)
    for (const [player, name] of [
      [a, left],
      [b, right],
    ]) {
      const action = select(player, name)
      assert.equal(battle.setSelection(action), true, JSON.stringify(action))
      if (name === undefined) player.setDisabledSelections([])
    }
    await next
  }
  return { a, b, battle, round }
}
const has = (pet, id) => pet.marks.some(m => m.baseId === id && m.isActive)

test('the installed archive contains every local media binding and all four hidden skills', () => {
  const view = project.environment.presentation.find(p => p.namespace === 'joseph-community')
  for (const resource of view.manifest.resources) assert.ok(project.files.includes(resource.source), resource.source)
  const species = project.environment.data.species.find(s => s.id === ns + 'pet_yuese')
  assert.equal(species.num, 1000)
  assert.deepEqual(
    species.learnable_skills.filter(s => s.hidden).map(s => [s.skill_id, s.level]),
    ['nishixingzhen', 'qingtianxiuluo', 'shenglingmieshi', 'jinglingwangzhinu'].map(s => [skill(s), 60]),
  )
  assert.ok(project.files.includes('dist/arcadia-effects.json'))
})

test('擎天修罗 clears a real opposing boost using the base effect', async t => {
  const { a, b, round } = await scenario(t, ['qingtianxiuluo'], 'xiuxiu')
  await round(undefined, 'skill_qili')
  assert.ok(has(b.activePet, 'stat_stage_atk_up'))
  await round(skill('qingtianxiuluo'))
  assert.equal(has(b.activePet, 'stat_stage_atk_up'), false)
  assert.ok(a.currentRage >= 30)
})

test('银月印记 combines base healing and a community mark on the same hit', async t => {
  const { a, round } = await scenario(t, ['yinyueyinji'], 'joseph', true)
  const pet = a.activePet
  pet.currentHp = 100
  await round(skill('yinyueyinji'))
  assert.equal(pet.currentHp, 100 + Math.floor(pet.stat.maxHp / 4))
  assert.ok(has(pet, mark('yinyueyinji')))
  assert.ok(has(a.team[1], mark('ability_wangzhe')))
  await round('switch')
  assert.equal(has(a.activePet, mark('yinyueyinji')), false, 'entry round has now ended')
})

test('血衣 uses current HP and can be removed by the next cast', async t => {
  const { a, round } = await scenario(t, ['wangzhexueyi'], 'joseph', true)
  const pet = a.activePet
  pet.currentHp = 340
  await round(skill('wangzhexueyi'))
  assert.equal(pet.marks.find(m => m.baseId === mark('xueyi'))?.stack, 340)
  await round('switch')
  assert.equal(pet.currentHp, 340)
  assert.equal(has(a.activePet, mark('xueyi')), false)
  await round('switch')
  assert.equal(a.activePet, pet)
  assert.equal(pet.marks.find(m => m.baseId === mark('xueyi') && m.isActive)?.stack, 340)
  await round(skill('wangzhexueyi'))
  assert.equal(pet.currentHp, 1)
  assert.equal(has(pet, mark('xueyi')), false)
})

test('空步 protects the next round and consecutive use cannot renew it', async t => {
  const { a, round } = await scenario(t, ['lingyikongbu'])
  const pet = a.activePet
  await round(skill('lingyikongbu'), skill('shenglingmieshi'))
  const afterFirst = pet.currentHp
  assert.ok(afterFirst < pet.stat.maxHp)
  assert.ok(has(pet, mark('kongbu')))
  await round(skill('lingyikongbu'), skill('shenglingmieshi'))
  assert.equal(pet.currentHp, afterFirst)
  assert.equal(has(pet, mark('kongbu')), false)
})

test('王者 blocks an opposing mark but allows self-applied marks', async t => {
  const { a, b, round } = await scenario(t, ['wangzhelunxian', 'wangzhexueyi'])
  await round(skill('wangzhelunxian'))
  assert.equal(has(b.activePet, mark('dixian')), false)
  await round(skill('wangzhexueyi'))
  assert.ok(has(a.activePet, mark('xueyi')))
})

test('地陷 affects exactly the next round against a nonimmune target', async t => {
  const { a, b, round } = await scenario(t, ['wangzhelunxian'], 'xiuxiu')
  await round(skill('wangzhelunxian'))
  assert.ok(has(b.activePet, mark('dixian')))
  const hp = a.activePet.currentHp
  await round(undefined, 'skill_lizhua')
  assert.equal(a.activePet.currentHp, hp)
  assert.equal(has(b.activePet, mark('dixian')), false)
})

test('生命通道 heals from the target HP at the start of the hit', async t => {
  const { a, b, round } = await scenario(t, ['shengmingtongdao'])
  a.activePet.currentHp = 100
  b.activePet.currentHp = 401
  await round(skill('shengmingtongdao'))
  assert.equal(a.activePet.currentHp, 152)
  assert.ok(b.activePet.currentHp < 401 - 52)
})

test('回归原点 heals each active pet relative to its own maximum', async t => {
  const { a, b, round } = await scenario(t, ['huiguiyuandian'], 'xiuxiu')
  a.currentRage = 80
  a.activePet.currentHp = b.activePet.currentHp = 1
  await round(skill('huiguiyuandian'))
  for (const player of [a, b]) assert.equal(player.activePet.currentHp, 1 + Math.floor(player.activePet.stat.maxHp / 2))
})

test('王者血逆 pays only the rage actually restored after the 30-point floor', async t => {
  const { a, round } = await scenario(t, ['wangzhexueni'])
  a.currentRage = 35
  const hp = a.activePet.currentHp
  await round(skill('wangzhexueni'))
  assert.equal(a.currentRage, a.maxRage)
  assert.equal(hp - a.activePet.currentHp, a.maxRage - 30)
})

test('逆世星阵 applies different status marks with 王者纹章', async t => {
  const { a, b, battle } = await scenario(t, ['nishixingzhen'], 'xiuxiu')
  const { attack, EffectTrigger } = await import('@arcadia-eternity/content-sdk/testing')
  const statuses = () => b.activePet.marks.filter(m => m.base.tags.includes('status')).map(m => m.baseId)
  battle.applyEffects(attack(battle), EffectTrigger.OnHit)
  assert.equal(statuses().length, 1)
  battle.applyEffects(attack(battle), EffectTrigger.OnHit)
  assert.equal(new Set(statuses()).size, 2)
  assert.ok(has(a.activePet, mark('emblem_wangzhe')))
})

test('焚灵天躯按扣费后实际消耗的剩余怒气附伤，保留王者的30怒', async t => {
  const { a, b, battle, round } = await scenario(t, ['fenlingtianqu'])
  const move = project.environment.data.skills.find(s => s.id === skill('fenlingtianqu'))
  assert.equal(move.power, 95)
  assert.equal(move.rage, 20)
  assert.equal(move.accuracy, 100)
  assert.equal(move.sureHit, false)
  const bonuses = []
  battle.registerListener(event => {
    if (event.type === 'DAMAGE' && event.data.target === b.activePet.id) {
      const { modifiedDamage, originalDamage } = event.data.result
      bonuses.push(modifiedDamage - originalDamage)
    }
  })
  for (const rage of [30, 50, 51, 100]) {
    b.activePet.currentHp = b.activePet.stat.maxHp
    a.currentRage = rage
    await round(skill('fenlingtianqu'))
    assert.equal(a.currentRage, 60)
  }
  // A miss pays the base cost only. The normal end-of-turn gain restores 15.
  b.activePet.attributeSystem.updateBaseValue('evasion', 100)
  const hp = b.activePet.currentHp
  a.currentRage = 100
  await round(skill('fenlingtianqu'))
  assert.equal(b.activePet.currentHp, hp)
  assert.equal(a.currentRage, 95)
  assert.deepEqual(bonuses, [0, 0, 1, 50])
})
