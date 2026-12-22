# 精灵王约瑟

Arcadia Eternity 独立社区资料包。桌面「创作」可以打开本目录，修改约瑟的技能、印记、中文文本和战斗表现。蓝队携带擎天修罗，橙队携带圣灵瀎世，可直接开始镜像对战。

## 从源码到试玩

使用 Node.js 24。下列命令在项目根目录执行。首次安装需要访问 npm 注册表。

```sh
npm ci --ignore-scripts
npm run check
npm test
npm run demo -- --seed joseph-first
npm exec -- arcadia-content workspace . release --execute
```

在 GitHub Actions 中手动运行「Release content pack」。当前版本已发布时，工作流会把补丁版本和锁文件一起提交到源码分支，再验证归档并创建新标签。发行检查会生成 `arcadia-eternity-joseph-community-<版本>.tgz`，并在独立安装目录用该归档运行场景测试。桌面端可用「调试试玩」运行当前源码，也可从资料包库安装归档，再将它加入自己的对战环境。

## 复用主包效果

| 技能 | 在本包的写法 | 可观察的结果 |
| --- | --- | --- |
| 擎天修罗 | 在技能 YAML 的 `effect` 数组填入 `effect_skill_opponent_clear_stage` | 命中后，在本击计算伤害前清除目标强化。测试先让休咻用气力强化，再用擎天修罗清掉。 |
| 银月印记 | 同一技能的 `effect` 引用 `effect_skill_heal_self_quarter`，`behaviors` 引用本包的 `grant-silver-moon` | 一次命中同时触发主包的四分之一回血与社区包的换场印记。 |
| 空步、王者等专属机制 | 从 `@arcadia-eternity/content-sdk` 导入 `ops`、`conditions`、`targets`、`contexts`、`defineEffectState`。用 `@effect` 和 `@on` 注册，需要跨阶段处理时可用 `defineCodeEffect`。 | SDK 将专属效果编译成随包安装的工件。空步的计数保存在技能实例上。 |

基础包运行依赖为 `^6.2.0`，支持从 6.2.0 起的 6.x 稳定版。开发用 SDK 固定到 6.3.0，这个版本公开了 `OnSkillAttempt` 和按当前来源读写状态的 API。基础包源码里的 `@effectGroup` 属于另一条注册入口，`src/effects/shared` 下的内部函数也没有作为基础包的 npm 子路径导出。独立资料包能直接引用已注册效果的 ID。

## 复刻口径

玩家形态 1000，对应图鉴 355。头像取自原客户端 `res/pet/icon/1000.swf` 导出的 `item` 符号。原表没有前置进化，共 17 招。65、70、75、80 级分别对应四个隐藏技能，在本项目统一为 60 级隐藏技能。王者纹章参与逆世星阵的抽选。历史获取活动、纹章解锁任务和约瑟王的第二纹章不在本包内。

形态、学习表、纹章、表演资源编号来自原客户端的精灵、技能、图鉴、道具和印记表。所用 ClientAppDLL.swf 的 SHA-256 为 `555d465fa2ab0b4d59bc0d0c69b641aaa0174af6a5083af7180ad6be2535cf83`。种族值按项目规则换算，体力保留 250，物攻／特攻 190，物防／特防 170，速度 175。

- 生命通道采用修复服的 13%，上限 100。圣灵瀎世采用修复服的先制 +4。以上数值的原服实测来源未核实。
- 焚灵天躯（14324）原表为 175 威力、100 怒气，消耗储存怒气附加固定伤害。约瑟没有原生储怒来源，本包采用 95 威力、20 怒、100 命中（非必中），复用斗战之魂的结算。首次命中时，额外扣除的每点怒气附加 1 点固定伤害。王者保留的 30 怒不参与换算。
- 王者沦陷存在历史版本差异。本包按旧技能表和可见印记 3620 实现下回合攻击无效，连续施放不能续期。2014 年的玩家解析记录过削弱版本，修复服页面也区分地陷的设计效果与实际效果。
- 震世逆空波采用原表记载的先制 +4、无视防御强化与穿盾。逆世星阵从当前环境带 `status` 标签的印记中随机选择，佩戴王者纹章时排除已有印记。原服的完整抽选名单与概率分布仍待考证。
- 技能特效按本形态的 EffectID 绑定。银月印记、灵翼空步共用的 SoundID `01_4_001` 在所查备份中缺失，保留无音效绑定。包内素材来自原游戏，模板的 MIT 许可适用于模板代码。

资料见[原客户端备份](https://github.com/arcadia-star/seer2-origin-client/tree/a4e87859ef94e2bed73e166c2f3115184cfa7c98)、[约瑟图鉴与版本对照](https://wiki.biligame.com/seer2/约瑟)及[2014 年玩家实战解析](https://news.4399.com/gonglue/seer2/jinglingfenxi/201410-09-436186.html)。
