-- Chinese (simplified) (zhCN): the guide forever/horde/50-60/04-azshara (forever/horde/50-60/04-azshara.guide).
-- Written by `forge i18n guides sync zhCN`, which keeps every translation (docs/TRANSLATING.md, "Guide texts").
-- Translate the right-hand sides; "" shows the English. Keep each {kind:id} as it is: the game shows its
-- name there in Chinese (simplified) (the English is listed above the line). A name the English has in the plural, as words,
-- may be written with the singular's token from its "plural, as words" line: "Bandidos ({npc:251918})", "{npc:251918} ×8".
-- A token marked "no name in this language" would show in English: write that name in Chinese (simplified) words instead.
-- The comments are rewritten by sync.
return {
	-- Guide
	-- {area:1237} Valormok · {zone:1448} Felwood · {area:340} Kargath · {zone:1427} Searing Gorge · {zone:1428} Burning Steppes · {zone:1435} Swamp of Sorrows · {zone:1419} Blasted Lands · {zone:1458} Undercity · {area:199} Felstone Field
	["{area:1237} and {zone:1448} first, then {area:340} and one south-to-north Eastern Kingdoms sweep through {zone:1427}, {zone:1428}, {zone:1435}, {zone:1419}, {zone:1458} and {area:199}."] = "先去{area:1237}和{zone:1448}，再到{area:340}，从南到北一趟跑完东部王国的{zone:1427}、{zone:1428}、{zone:1435}、{zone:1419}、{zone:1458}和{area:199}。",

	-- Step 1: Fly to Orgrimmar
	-- {area:1637} Orgrimmar
	["Fly to {area:1637}"] = "飞往{area:1637}",

	-- Step 2: Belgrom Rockmaul
	-- {area:1637} Orgrimmar · {zone:1448} Felwood · {zone:1456} Thunder Bluff · {npc:3326} Zevrost · {object:172960} Cleft of Shadow · {npc:8659} Jes'rimon · {object:172959} The Drag
	["Hearth back to {area:1637} (bound on the {zone:1448} guide), or fly from {zone:1456} if your Hearthstone is cooling down. {npc:3326} stands in the {object:172960} and {npc:8659} upstairs in {object:172959}."] = "用炉石返回{area:1637}（在{zone:1448}指南中绑定）。如果炉石还在冷却，就从{zone:1456}飞过去。{npc:3326}在{object:172960}，{npc:8659}在{object:172959}的楼上。",
	-- {npc:3326} Zevrost · {object:172960} Cleft of Shadow
	["{npc:3326}, the {object:172960}"] = "{npc:3326}，在{object:172960}",
	-- {npc:8659} Jes'rimon · {object:172959} The Drag
	["{npc:8659}, upstairs in {object:172959}"] = "{npc:8659}在{object:172959}一栋建筑的楼上",
	-- {npc:8659} Jes'rimon · {quest:3563} Jes'rimon's Payment to Jediga · {area:1237} Valormok
	["{npc:8659}: {quest:3563}, turned in on this guide's {area:1237} stop"] = "找{npc:8659}接取“{quest:3563}”，本篇指南到达{area:1237}时再交还",

	-- Step 3: Jes'rimon: Payment
	-- {npc:8659} Jes'rimon
	["{npc:8659}: Payment"] = "{npc:8659}：接取“杰斯雷蒙的报酬”",

	-- Step 6: Zilzibin Drumlore
	-- {npc:7010} Zilzibin Drumlore
	["{npc:7010} works in the Drag."] = "{npc:7010}在暗巷工作。",

	-- Step 7: Zilzibin Drumlore
	-- {quest:4494} March of the Silithid · {npc:7010} Zilzibin Drumlore · {area:976} Gadgetzan · {zone:1451} Silithus
	["Only if {quest:4494} isn't done yet: {npc:7010} works in the Drag. Pestlezugg takes it in {area:976} on the {zone:1451} guide's first stop."] = "只有尚未完成“{quest:4494}”时才做这一步。{npc:7010}在暗巷区。按{zone:1451}指南到达第一站{area:976}时，找匹斯特苏格交还任务。",

	-- Step 8: Vehena
	-- {object:172961} Valley of Spirits
	["In the {object:172961}. Each donation takes sixty Wool, Silk or Mageweave from your bags: hand in what you carry, skip the rest."] = "在 {object:172961} 内。每次捐赠会收取背包中的六十块毛料、丝绸或魔纹布：交还随身带的，其余跳过。",

	-- Step 9: Rashona Straglash
	-- {object:172958} Valley of Honor
	["In the {object:172958}."] = "在{object:172958}。",
	-- {item:14047} Runecloth
	["Both {item:14047} donations are handed in later in the route: save sixty {item:14047} for each if you want them."] = "两项 {item:14047} 捐献都安排在路线后面交还：如果打算完成，每项各留六十块 {item:14047}。",

	-- Step 10: Paladin trainer
	["Paladin trainer"] = "圣骑士训练师",
	-- {npc:246344} Alodan the Hopeful · {zone:1456} Thunder Bluff · {zone:1454} Orgrimmar
	["{npc:246344} in {zone:1456}; {zone:1454} has no paladin trainer"] = "{zone:1456}的{npc:246344}；{zone:1454}没有圣骑士训练师",

	-- Step 11: Fly to Valormok
	-- {area:1237} Valormok
	["Fly to {area:1237}"] = "飞往{area:1237}",
	-- {area:1237} Valormok · {npc:8587} Jediga · {object:3202} Grom'gol
	["Fly north to {area:1237} for {npc:8587}'s payments and the level 54-55 Kalimdor loop before taking the {object:3202} zeppelin, so Eastern Kingdoms and the Plaguelands run cleanly on-level."] = "向北飞往{area:1237}，把报酬交给{npc:8587}。先跑完卡利姆多的54-55级路线，再搭乘前往{object:3202}的飞艇，这样去东部王国和瘟疫之地时等级正合适。",
	-- {zone:1454} Orgrimmar
	["{zone:1454} flight master"] = "{zone:1454}飞行管理员",

	-- Step 12: Jediga: Payments
	-- {npc:8587} Jediga
	["{npc:8587}: Payments"] = "{npc:8587}：交付报酬",
	-- {npc:8659} Jes'rimon · {npc:8587} Jediga · {area:1237} Valormok · {npc:8578} Magus Rimtori · {area:1220} Thalassian Base Camp · {zone:1448} Felwood
	["Hand Magatha's and {npc:8659}'s payments back to {npc:8587} in {area:1237}, then finish {npc:8578} east at {area:1220} before riding west into {zone:1448}."] = "回到{area:1237}，把玛加萨和{npc:8659}的报酬交给{npc:8587}，再向东去{area:1220}击杀{npc:8578}，然后向西骑往{zone:1448}。",
	-- {npc:8587} Jediga
	["{npc:8587}: Magatha's Payment"] = "{npc:8587}：交还“玛加萨的报酬”",
	-- {npc:8587} Jediga · {npc:8659} Jes'rimon
	["{npc:8587}: {npc:8659}'s Payment"] = "{npc:8587}：交还“{npc:8659}的报酬”",

	-- Step 13: Magus Rimtori
	-- {area:1220} Thalassian Base Camp · {item:249390} Seals of the Sin'dorei · {npc:8578} Magus Rimtori · {npc:250023} Blackmaw Thrall
	["Ride east to {area:1220} now that you are 54+. The {item:249390} at one of the camp's tall crystals on the eastern side draw {npc:8578} (55), well clear of the {npc:250023} to the west. Which crystal is linked to her is random: each of the other two summons a hostile infernal instead."] = "现在已达到54级，向东前往{area:1220}。在营地东侧的高大水晶旁使用{item:249390}，其中一座能引来{npc:8578}（55级），这里离西边的{npc:250023}很远。能引来她的水晶是随机的，另外两座各会召出一个敌对的地狱火。",
	-- {npc:8578} Magus Rimtori
	["{npc:8578} (55) comes to the explosion and drops her head"] = "爆炸会引来{npc:8578}（55级），击杀后拾取她的首级",

	-- Step 14: Ag'tor Bloodfist
	-- {area:1237} Valormok · {zone:1448} Felwood
	["Ride west back to {area:1237} to turn in Rimtori's head, then ride west into {zone:1448}."] = "向西骑回{area:1237}，交还雷姆托里的头颅，再继续向西骑往{zone:1448}。",

	-- Step 15: Ag'tor Bloodfist: Revenge Exacted
	-- {npc:8576} Ag'tor Bloodfist · {quest:91531} Revenge Exacted · {npc:4485} Belgrom Rockmaul · {zone:1454} Orgrimmar
	["{npc:8576}: {quest:91531}, for {npc:4485} in {zone:1454}"] = "{npc:8576}：{quest:91531}，交给{zone:1454}的{npc:4485}",

	-- Step 16: The Emerald Sanctuary
	-- {area:2479} Emerald Sanctuary
	["The {area:2479}"] = "{area:2479}",
	-- {zone:1447} Azshara · {zone:1440} Ashenvale · {zone:1448} Felwood · {area:2479} Emerald Sanctuary
	["Ride west out of {zone:1447} through northern {zone:1440} and up into {zone:1448}. The {area:2479} is the druids' camp just past the border."] = "向西离开{zone:1447}，穿过{zone:1440}北部，再向北进入{zone:1448}。刚过边界的德鲁伊营地就是{area:2479}。",
	-- {npc:10922} Greta Mosshoof · {zone:1413} Barrens
	["{npc:10922}: the Cleansed Water from Islen in the {zone:1413}"] = "找{npc:10922}交净化过的水，水是从{zone:1413}的伊斯伦那里拿的",

	-- Step 17: Greta Mosshoof: Dousing the Flames
	-- {npc:10922} Greta Mosshoof
	["{npc:10922}: Dousing the Flames"] = "{npc:10922}：接取“熄灭火焰”",
	-- {npc:10922} Greta Mosshoof
	["{npc:10922}: catch-up if 5159 was handed in earlier"] = "如果之前已交还“净化过的水”（5159），就在{npc:10922}处补接后续任务",

	-- Step 18: Dousing the Flames of Protection
	-- {area:1770} Shadow Hold · {item:12906} Purified Moonwell Water
	["{area:1770} is full of level 53-55 Shadow Council mobs, often in linked groups, and many of them can stun. The braziers take Greta's {item:12906}."] = "{area:1770} 到处都是 53-55 级的暗影议会怪物，经常成群联动，其中不少会击晕你。用格雷塔·苔蹄给的 {item:12906} 熄灭火盆。",
	["Below ground"] = "在地下",

	-- Step 19: Greta Mosshoof
	-- {quest:5242} A Final Blow · {area:1770} Shadow Hold
	["Back south to the Sanctuary, a short ride; keep {quest:5242} for the next guide's {area:1770} clear at 56+."] = "向南走一小段就回到翡翠圣地了。先留着“{quest:5242}”，下一篇指南达到56级后清理{area:1770}时再做。",

	-- Step 20: Dreka'Sur
	-- {area:1997} Bloodvenom Post · {npc:9464} Overlord Ror · {npc:9620} Dreka'Sur · {area:493} Moonglade · {zone:1452} Winterspring
	["Ride north past {area:1997}: hand {npc:9464}'s tusks to {npc:9620} before continuing to {area:493} and {zone:1452}."] = "向北骑过{area:1997}，把{npc:9464}的獠牙交给{npc:9620}，再继续前往{area:493}和{zone:1452}。",
	-- {npc:9620} Dreka'Sur · {npc:9464} Overlord Ror
	["{npc:9620}: {npc:9464}'s tusks"] = "找{npc:9620}交付{npc:9464}的爪子",

	-- Step 21: Fly to Moonglade
	-- {area:493} Moonglade
	["Fly to {area:493}"] = "飞往{area:493}",
	-- {area:493} Moonglade · {area:1997} Bloodvenom Post · {zone:1448} Felwood · {area:1769} Timbermaw Hold
	["You have the {area:493} flight path: fly straight north from {area:1997} instead of riding back up {zone:1448} through {area:1769}."] = "你已经开通了{area:493}的飞行点。从{area:1997}直接往北飞，省得再沿{zone:1448}向北骑，穿过{area:1769}。",

	-- Step 23: Rabine Saturna
	-- {area:493} Moonglade · {area:1769} Timbermaw Hold · {npc:11801} Rabine Saturna · {area:2361} Nighthaven · {quest:5527} A Reliquary of Purity · {area:2577} Dire Maul · {zone:2482} Mount Hyjal
	["Take the {area:493} branch of {area:1769}. {npc:11801} is in {area:2361}.\n{npc:11801} offers {quest:5527} from level 56 only after you have been inside {area:2577} once: if she does not offer it, carry on without it (you also pass her again at 58+ on {zone:2482}'s {area:493} stop)."] = "在{area:1769}走通往{area:493}的岔路。{npc:11801}在{area:2361}。\n达到56级且至少进过一次{area:2577}，才能找{npc:11801}接取“{quest:5527}”。如果她没给任务，就先继续走。达到58级后，按{zone:2482}指南到达{area:493}时还会经过她那里。",

	-- Step 24: Rabine Saturna
	-- {zone:1451} Silithus
	["Both quests lead to {zone:1451}: keep them."] = "两个任务都通往{zone:1451}：留着它们。",

	-- Step 25: Rabine Saturna: Wasteland
	-- {quest:1123} Rabine Saturna
	["{quest:1123}: catch-up if 1123 was handed in earlier"] = "如果之前已交还“{quest:1123}”（1123），就在这里补接“废土”",

	-- Step 26: Faustron
	-- {area:493} Moonglade · {area:656} Lake Elune'ara · {npc:12740} Faustron · {zone:2482} Mount Hyjal
	["Before leaving {area:493}, ride to the south-western edge of {area:656} and learn the flight path from {npc:12740} so {zone:2482} can fly straight back here."] = "离开{area:493}前，先前往{area:656}西南岸，找{npc:12740}开通飞行点，这样走{zone:2482}路线时就能直接飞回来。",

	-- Step 28: Donova Snowden
	-- {zone:1452} Winterspring · {area:2246} Frostfire Hot Springs · {npc:9298} Donova Snowden · {zone:1451} Silithus
	["From the tunnel's {zone:1452} exit, ride south to {area:2246}. Leave Meet at the Grave for your return to {npc:9298} right before {zone:1451}."] = "从隧道的{zone:1452}出口向南骑到{area:2246}。“墓地相见”留到去{zone:1451}之前回去找{npc:9298}时再接。",

	-- Step 29: Frostfire Hot Springs: kill these as you meet them
	-- {area:2246} Frostfire Hot Springs
	["{area:2246}: kill these as you meet them"] = "{area:2246}：沿途击杀以下目标",
	-- {item:14047} Runecloth
	["Pathfinders and Totemics share the furbolg camps around the hot springs. Kill Totemics first and save every {item:14047} you loot for Meilosh."] = "温泉周围的熊怪营地里既有冬泉探路者，也有冬泉图腾师。先杀图腾师，捡到的{item:14047}全部留给梅罗什。",
	-- {item:12771} Empty Firewater Flask · {area:2246} Frostfire Hot Springs
	["{item:12771}: about one Winterfall furbolg in ten at {area:2246} carries one; keep killing Pathfinders and Totemics until it drops"] = "{area:2246}的冬泉熊怪平均每10只约有1只带着{item:12771}。继续击杀冬泉探路者和冬泉图腾师，直到掉落为止",
	-- {quest:8471} Winterfall Ritual Totem
	["{quest:8471}, a rare drop from the Winterfall furbolgs"] = "{quest:8471}，冬泉熊怪的稀有掉落",

	-- Step 30: Donova Snowden: Winterfall Firewater
	-- {item:12771} Empty Firewater Flask · {npc:9298} Donova Snowden · {area:1769} Timbermaw Hold · {object:176091} Deadwood Cauldron
	["Hand the {item:12771} to {npc:9298} right beside the hot springs, then dip through {area:1769} to the {object:176091} before tackling the level 55-56 Den Watchers at 54+."] = "把{item:12771}交给温泉旁的{npc:9298}，再穿过{area:1769}去找{object:176091}。达到54级后再打55-56级的冬泉巢穴守卫。",

	-- Step 31: Deadwood Cauldron
	-- {area:1769} Timbermaw Hold · {object:176091} Deadwood Cauldron · {area:1762} Felpaw Village · {zone:1448} Felwood
	["Quick dip west through {area:1769} to the {object:176091} in {area:1762}, just outside the {zone:1448} mouth; the Deadwood furbolgs around the cauldron are hostile."] = "向西穿过{area:1769}，从{zone:1448}一侧出隧道，到洞口外的{area:1762}找{object:176091}。小心，锅边的死木熊怪会主动攻击。",

	-- Step 32: Kernda
	-- {quest:8471} Winterfall Ritual Totem · {npc:11558} Kernda · {zone:1448} Felwood · {area:1769} Timbermaw Hold
	["Only if a {quest:8471} dropped for you and you are Neutral with the Timbermaw: {npc:11558} waits at the {zone:1448} entrance of {area:1769}."] = "只有捡到{quest:8471}且木喉要塞声望达到中立时才做：{npc:11558}在{zone:1448}一侧通往{area:1769}的入口等着。",
	-- {npc:11558} Kernda
	["{npc:11558} walks around here: look inside the circle on the map"] = "{npc:11558}在附近巡逻，请在地图标示的圆圈内寻找",

	-- Step 33: Gorn One Eye
	-- {area:1769} Timbermaw Hold · {npc:11555} Gorn One Eye · {quest:87346} Chieftain Bloodmaw · {zone:1448} Felwood
	["Inside {area:1769}, hand Rageroar's letter to {npc:11555} and take {quest:87346}, right outside the {zone:1448} tunnel mouth."] = "在{area:1769}里把拉格罗尔的信交给{npc:11555}，接下“{quest:87346}”。目标就在隧道通往{zone:1448}的洞口外。",

	-- Step 34: Gorn One Eye: Chieftain Bloodmaw
	-- {npc:11555} Gorn One Eye
	["{npc:11555}: catch-up if 86798 was handed in earlier"] = "如果之前已交还“木喉的增援”（86798），就在{npc:11555}处补接后续任务",

	-- Step 35: Chieftain Bloodmaw
	-- {npc:9462} Chieftain Bloodmaw · {area:1762} Felpaw Village · {zone:1448} Felwood
	["{npc:9462} (55-56) stands just north of {area:1762} right outside the {zone:1448} tunnel mouth."] = "{npc:9462}（55-56级）就在隧道通往{zone:1448}的洞口外，{area:1762}北边不远处。",

	-- Step 36: Timbermaw Hold
	-- {area:1769} Timbermaw Hold · {npc:9298} Donova Snowden
	["Step back into {area:1769} to hand Gorn One Eye Bloodmaw's head before crossing east to {npc:9298}."] = "回到{area:1769}，把血喉酋长的钉锤“血喉粉碎者”交给独眼高恩，再向东去找{npc:9298}。",
	-- {npc:11555} Gorn One Eye · {area:1769} Timbermaw Hold
	["{npc:11555}, inside {area:1769}"] = "{npc:11555}，在{area:1769}内",

	-- Step 37: Donova Snowden: Mystery Goo
	-- {npc:9298} Donova Snowden · {area:2246} Frostfire Hot Springs
	["Back through the tunnel to {npc:9298} at {area:2246}."] = "原路穿过隧道，回{area:2246}找{npc:9298}。",
	-- {quest:5086} Toxic Horrors · {zone:1448} Felwood
	["{quest:5086} are in {zone:1448}, on a later trip: keep it."] = "{quest:5086}在{zone:1448}，以后才会去，先保留任务。",

	-- Step 38: Frostfire Hot Springs: Den Watchers
	-- {area:2246} Frostfire Hot Springs
	["{area:2246}: Den Watchers"] = "{area:2246}：冬泉巢穴守卫",
	-- plural, as words: Winterfall Den Watchers = {npc:7440} Winterfall Den Watcher · Winterfall Shamans = {npc:7439} Winterfall Shaman
	["Work the Winterfall Den Watchers (55-56) along the western edge of the hot springs camp now that you are 54+, staying clear of the higher-level Winterfall Shamans further east."] = "现在已达到54级，沿温泉营地西缘击杀冬泉巢穴守卫（55-56级），避开东边等级较高的冬泉萨满祭司。",

	-- Step 39: Donova Snowden: Winterfall
	-- {npc:9298} Donova Snowden
	["{npc:9298}: Winterfall"] = "{npc:9298}：交还“冬泉熊怪的威胁”",

	-- Step 40: Return to Orgrimmar
	-- {zone:1454} Orgrimmar
	["Return to {zone:1454}"] = "返回{zone:1454}",
	-- {zone:1454} Orgrimmar · {area:1237} Valormok · {area:2255} Everlook · {area:1997} Bloodvenom Post
	["Hearth back to {zone:1454} (bound at the start of this guide), or fly to {zone:1454} from {area:1237}, {area:2255} or {area:1997} if your Hearthstone is cooling down."] = "用炉石返回{zone:1454}（本篇指南开头已绑定）。如果炉石还在冷却，就从{area:1237}、{area:2255}或{area:1997}飞回{zone:1454}。",

	-- Step 41: Belgrom Rockmaul: Return to Orgrimmar
	-- {npc:4485} Belgrom Rockmaul · {zone:1454} Orgrimmar
	["{npc:4485}: Return to {zone:1454}"] = "返回{zone:1454}找{npc:4485}",
	-- {quest:91531} Revenge Exacted · {npc:4485} Belgrom Rockmaul · {object:172958} Valley of Honor · {object:3202} Grom'gol
	["Turn in {quest:91531} to {npc:4485} in the {object:172958} before taking the {object:3202} zeppelin."] = "先到{object:172958}找{npc:4485}交“{quest:91531}”，再乘飞艇前往{object:3202}。",

	-- Step 42: Into Durotar
	-- {zone:1411} Durotar
	["Into {zone:1411}"] = "进入{zone:1411}",

	-- Step 43: Zeppelin to Grom'gol
	-- {object:3202} Grom'gol
	["Zeppelin to {object:3202}"] = "乘飞艇前往{object:3202}",

	-- Step 44: Fly to Kargath
	-- {area:340} Kargath
	["Fly to {area:340}"] = "飞往{area:340}",
	-- {object:3202} Grom'gol
	["{object:3202} flight master"] = "{object:3202} 的飞行管理员。",

	-- Step 45: Kargath
	-- {area:340} Kargath · {zone:1418} Badlands · {npc:9082} Thal'trak Proudtusk · {npc:9079} Hierophant Theodora Mulvadania · {quest:4061} The Rise of the Machines · {zone:1428} Burning Steppes
	["{area:340} is built into the cliffs on the {zone:1418}' west edge. Take {npc:9082}'s quest and {npc:9079}'s {quest:4061} for {zone:1428}."] = "{area:340}依山而建，就在{zone:1418}西缘的峭壁上。接下{npc:9082}的任务，再找{npc:9079}接“{quest:4061}”，这两个任务都要去{zone:1428}做。",
	-- {npc:9079} Hierophant Theodora Mulvadania · {zone:1428} Burning Steppes
	-- plural, as words: War Reavers = {npc:7039} War Reaver
	["{npc:9079}: War Reavers in {zone:1428}"] = "在{npc:9079}处接任务，去{zone:1428}击杀战争掠夺者",

	-- Step 46: Kargath's poster
	-- {area:340} Kargath
	["{area:340}'s poster"] = "{area:340}的通缉告示",
	-- {area:1584} Blackrock Depths · {area:254} Blackrock Mountain · {area:340} Kargath
	["For your {area:1584} run, next, on the way through {area:254}: the WANTED poster in {area:340} wants the Anvilrage dwarves inside thinned out."] = "接下来打{area:1584}时会经过{area:254}。{area:340}的通缉告示要求击杀副本里的铁怒矮人。",

	-- Step 47: Thunderheart
	-- {npc:9084} Thunderheart · {area:340} Kargath · {npc:9079} Hierophant Theodora Mulvadania · {quest:3906} Disharmony of Flame · {npc:9026} Overmaster Pyron · {area:1584} Blackrock Depths · {area:254} Blackrock Mountain
	["{npc:9084} stands in {area:340} beside the {npc:9079}. His {quest:3906} is {npc:9026} (52, elite), at the {area:1584} portal inside {area:254}, on the way through the mountain: a fight for a group."] = "{npc:9084}在{area:340}，就站在{npc:9079}旁边。他给的任务“{quest:3906}”要击杀{npc:9026}（52级精英）。穿过{area:254}时会经过{area:1584}的副本入口，目标就在那里，需要组队打。",

	-- Step 48: Into the Searing Gorge
	-- {zone:1427} Searing Gorge
	["Into the {zone:1427}"] = "进入{zone:1427}",
	-- {area:340} Kargath · {zone:1427} Searing Gorge · {npc:8479} Velarok Windblade
	["Take the pass out of {area:340}'s west side into the {zone:1427} and ride west toward {npc:8479} and the western ridge."] = "从{area:340}西侧的山口进入{zone:1427}，继续向西，朝{npc:8479}和西边的山脊前进。",

	-- Step 50: The Flame's Casing
	-- plural, as words: Twilight Fire Guards = {npc:5861} Twilight Fire Guard
	["Work the Twilight Fire Guards (48-49) and Geomancers (49-50) at the north-eastern edge of the Twilight camps, well under you now and clear of the higher-level Flamebringer elites further west."] = "在暮光营地东北边缘击杀暮光火焰卫士（48-49级）和暮光地占师（49-50级）。它们的等级已经比你低很多，在这里打也能避开更西边等级较高的烈焰使者精英怪。",

	-- Step 51: Weathered Etching
	-- {object:441061} Weathered Etching (no name in this language: may be words) · {npc:7506} Bloodmage Lynnore · {zone:1419} Blasted Lands · {zone:1428} Burning Steppes
	["On the western ridge past the Twilight camp, check the {object:441061} for {npc:7506} in the {zone:1419}, visited right after {zone:1428}."] = "穿过暮光营地，在西侧山脊上查看风蚀雕刻接任务。离开{zone:1428}后就会去{zone:1419}，到时交给{npc:7506}。",

	-- Step 53: The Torch of Retribution
	-- {npc:8479} Velarok Windblade
	["Listen to {npc:8479}'s story once more."] = "再听一次{npc:8479}讲述他的故事。",

	-- Step 54: Velarok Windblade
	-- {quest:3453} The Torch of Retribution · {npc:8479} Velarok Windblade · {quest:3462} Squire Maltrake
	["{quest:3453} lies on the ground at {npc:8479}'s feet; {quest:3462} stands beside him."] = "{quest:3453}就放在{npc:8479}脚边的地上；{quest:3462}站在他身旁。",

	-- Step 55: Sentry Braziers
	-- plural, as words: Sentry Braziers = {object:149025} Sentry Brazier
	["Sentry Braziers"] = "哨兵火盆",

	-- Step 56: Squire Maltrake
	-- {npc:8509} Squire Maltrake · {npc:8479} Velarok Windblade
	["Back north to {npc:8509} beside {npc:8479}."] = "向北回去找{npc:8509}，他在{npc:8479}旁边。",
	-- {object:149502} Hoard of the Black Dragonflight · {item:10575} Black Dragonflight Molt · {npc:9459} Cyrus Therepentous · {zone:1428} Burning Steppes
	["The {object:149502} holds a {item:10575}: keep it for {npc:9459} in the {zone:1428}"] = "{object:149502}里有一张{item:10575}，留着交给{npc:9459}，他在{zone:1428}",

	-- Step 57: Into Blackrock Mountain
	-- {area:254} Blackrock Mountain
	["Into {area:254}"] = "进入{area:254}",
	-- {area:254} Blackrock Mountain
	["Ride south across the gorge to the long bridge into {area:254}. Inside, follow the chain walkways down and leave through the southern exit; stay off the paths to the dungeon portals."] = "向南骑行穿过峡谷，走上通往{area:254}的长桥。进去后沿铁链走道向下，从南边的出口离开。别走通往副本入口的岔路。",
	-- {area:254} Blackrock Mountain
	["Bridge into {area:254}"] = "通往{area:254}的桥",

	-- Step 58: Overmaster Pyron
	-- {npc:9026} Overmaster Pyron · {area:1584} Blackrock Depths
	["With your group: {npc:9026} (52, elite) guards the way to the {area:1584} portal, down the walkways inside the mountain."] = "和队友沿山内的走道往下走。{npc:9026}（52级精英）守在通往{area:1584}入口的路上。",

	-- Step 59: Blackrock Depths
	-- {area:1584} Blackrock Depths · {zone:1428} Burning Steppes
	["{area:1584} is a dungeon for a group of five from about level 48, the biggest in the mountain: its Anvilrage dwarves are this quest's, and you need not go further in than they are. Its portal is deep inside the mountain, down the chain walkways from the bridge.\nInside: the Anvilrage Guardsmen, Wardens and Footmen. Then back out of the portal and on through the mountain's southern exit to the {zone:1428}."] = "{area:1584}是适合48级左右起五人小队的地下城，也是这座山里最大的一个：本任务要的是里面的铁怒矮人，你不必深入到比它们更远的地方。传送门在山体深处，从桥上沿锁链走道下去。\n副本内：铁怒卫兵、铁怒看守者和铁怒步兵。然后从传送门出来，穿过山的南出口前往{zone:1428}。",
	-- {quest:4081} KILL ON SIGHT: Dark Iron Dwarves
	["{quest:4081}: the Anvilrage dwarves, inside"] = "{quest:4081}：铁怒矮人，在副本内",

	-- Step 60: Flame Crest
	-- {area:252} Blackrock Stronghold · {area:251} Flame Crest
	["The mountain lets you out beside {area:252}, full of 55-57 orcs. Follow the road east along the northern cliffs to the Horde camp at {area:251}."] = "从山里出来就在{area:252}旁边，那里满是55-57级的兽人。沿北边悬崖的道路向东，前往部落营地{area:251}。",

	-- Step 61: Sha'ni Proudtusk
	-- {quest:3821} Dreadmaul Rock · {npc:9136} Sha'ni Proudtusk
	["Follow the cliffs south to {quest:3821}, the Firegut ogres' hill. {npc:9136}'s remains lie at its foot."] = "沿悬崖向南前往火腹食人魔的山丘{quest:3821}。{npc:9136}的遗骸在山脚下。",

	-- Step 62: Krom'Grul
	-- {quest:3822} Krom'Grul · {quest:3821} Dreadmaul Rock
	["{quest:3822} (54) walks the caves and mine tunnels of {quest:3821}, not the hill above them: enter through the north-east cave mouth (82.7, 38.9) or the south-west mouth (75.5, 48.0), which lead into the same tunnels. If he isn't home, clear the ogres around the entrances until he comes back."] = "{quest:3822}（54级）在{quest:3821}的洞穴和矿道里走动，别到山顶去找。从东北洞口（82.7,38.9）或西南洞口（75.5,48.0）进去都能到达同一片矿道。如果没找到他，就先清理洞口附近的食人魔，等他回来。",
	-- {quest:3821} Dreadmaul Rock
	["{quest:3821} cave"] = "{quest:3821}洞穴",

	-- Step 63: Cyrus Therepentous
	-- {quest:3821} Dreadmaul Rock · {zone:1428} Burning Steppes · {npc:9459} Cyrus Therepentous · {object:149502} Hoard of the Black Dragonflight · {zone:1427} Searing Gorge · {item:10575} Black Dragonflight Molt
	["Ride north-east from {quest:3821} to the small cave in the far east of the {zone:1428}. Slip inside {npc:9459}'s cave, open the {object:149502} from the {zone:1427} for its {item:10575}, and tell {npc:9459} you bring proof of your deeds: no drake to fight.\nCareful: Volchan (60, a rare fire elemental) roams the hills around {npc:9459}'s cave: if he is about, wait for him to pass."] = "从{quest:3821}向东北前往{zone:1428}最东边的小洞穴。悄悄进入{npc:9459}的洞穴，打开在{zone:1427}拿到的{object:149502}，取出{item:10575}，再告诉{npc:9459}你带来了功绩的证明，无需击杀幼龙。\n小心，沃尔查（60级稀有火元素）会在{npc:9459}洞穴周围的山丘上游荡。如果它就在附近，等它走远再行动。",
	-- {item:10575} Black Dragonflight Molt · {npc:9459} Cyrus Therepentous
	["{item:10575}, from the hoard inside {npc:9459}'s cave"] = "在{npc:9459}的洞里打开宝藏，取出{item:10575}",
	-- {npc:9459} Cyrus Therepentous · {area:1584} Blackrock Depths
	["{npc:9459}' next errand is in {area:1584}: leave it."] = "{npc:9459}的下一个任务要去{area:1584}，跳过。",

	-- Step 64: Black Broodlings
	-- plural, as words: Black Broodlings = {npc:7047} Black Broodling
	["Black Broodlings"] = "黑色小龙",
	-- {npc:9459} Cyrus Therepentous · {npc:10267} Tinkee Steamboil · {npc:7040} Black Dragonspawn · {npc:7044} Black Drake
	-- plural, as words: Black Broodlings = {npc:7047} Black Broodling
	["Black Broodlings nest along the eastern hills south of {npc:9459}'s cave (89.5,43.9 to 90.6,47.4), clear of Volchan's northern route. Bring each broodling low before capturing its essence with {npc:10267}'s device.\nCareful: a {npc:7040} and a {npc:7044} (elites 50-53) wander the hills: pull the broodlings away from them."] = "黑色小龙在{npc:9459}洞穴以南的东部山丘一带筑巢（89.5,43.9至90.6,47.4），这里远离沃尔查在北边的巡逻路线。先把每只小龙打到残血，再用{npc:10267}的装置收集它的精华。\n小心，山丘间有一只{npc:7040}和一只{npc:7044}（均为50-53级精英）游荡。把小龙引到远离它们的地方打。",

	-- Step 65: War Reavers
	-- plural, as words: War Reavers = {npc:7039} War Reaver
	["War Reavers"] = "战争掠夺者",
	-- {area:250} Ruins of Thaurissan · {npc:8978} Thauris Balgarr
	-- plural, as words: War Reavers = {npc:7039} War Reaver
	["Ride west to the flats east of the {area:250} (65.9,36.6 to 66.7,36.3): work the War Reavers (53-55) here clear of {npc:8978} to the west."] = "向西前往{area:250}东边的平地（65.9,36.6至66.7,36.3），在这里击杀战争掠夺者（53-55级），避开西边的{npc:8978}。",

	-- Step 66: Tablet of the Seven
	-- {area:250} Ruins of Thaurissan · {quest:4296} Tablet of the Seven
	["Ride west into the {area:250} for the {quest:4296}."] = "向西进入{area:250}，为“{quest:4296}”取得石板拓文。",

	-- Step 67: Flame Crest
	-- {area:251} Flame Crest
	["Back north-east to {area:251}."] = "向东北回到{area:251}。",
	-- {npc:10267} Tinkee Steamboil · {quest:4808} Felnok Steelspring · {area:2255} Everlook
	["{npc:10267}: {quest:4808} in {area:2255}, turned in on 50-60/05's {area:2255} stop"] = "找{npc:10267}接“{quest:4808}”，目标在{area:2255}。按《西瘟疫之地、东瘟疫之地和费伍德森林》指南到达{area:2255}时再交",

	-- Step 70: Hierophant Theodora Mulvadania
	-- {npc:9079} Hierophant Theodora Mulvadania · {npc:2921} Lotwil Veriatus
	["{npc:9079}: quick delivery east to {npc:2921}"] = "找{npc:9079}接任务，把样本送给东边不远处的{npc:2921}",

	-- Step 71: Lotwil Veriatus
	-- {area:340} Kargath · {npc:2921} Lotwil Veriatus
	["Quick ride east from {area:340} to {npc:2921}'s camp, then ride back to the {area:340} flight master."] = "从{area:340}向东走不远就到{npc:2921}的营地，交完任务再回{area:340}找飞行管理员。",

	-- Step 73: Warlord Goretooth
	-- {area:1584} Blackrock Depths · {npc:9077} Warlord Goretooth · {area:340} Kargath
	["The Anvilrage dwarves of your {area:1584} run: {npc:9077}, in {area:340}."] = "{area:1584}之行中的铁怒矮人：{npc:9077}，在{area:340}。",

	-- Step 74: Fly to Stonard
	-- {area:75} Stonard
	["Fly to {area:75}"] = "飞往{area:75}",
	-- {area:340} Kargath
	["{area:340} flight master"] = "{area:340}的飞行管理员",

	-- Step 75: To Stonard
	-- {area:75} Stonard
	["To {area:75}"] = "前往{area:75}",
	-- {area:75} Stonard · {object:3202} Grom'gol · {zone:1431} Duskwood · {zone:1430} Deadwind Pass
	["No flight path to {area:75} yet: take the {object:3202} flight and ride east through {zone:1431} and {zone:1430}. Learn {area:75}'s flight path when you arrive."] = "还没开通前往{area:75}的航线，先飞到{object:3202}，再向东穿过{zone:1431}和{zone:1430}。抵达后记得开通{area:75}的飞行点。",

	-- Step 76: Fel'zerul
	["On the top floor"] = "在最顶层",

	-- Step 77: Fallen Hero of the Horde
	-- {zone:1419} Blasted Lands
	["The ghostly orc stands by the road where the swamp meets the canyon into the {zone:1419}. Listen to his story."] = "兽人幽灵在沼泽与通往{zone:1419}的峡谷交界处的路旁。听他讲述往事。",

	-- Step 79: Fallen Hero of the Horde
	-- {npc:7623} Dispatch Commander Ruag · {area:75} Stonard
	["for {npc:7623} in {area:75}"] = "交给{area:75}的{npc:7623}",

	-- Step 80: Stonard
	-- {area:75} Stonard · {npc:7643} Bengor · {quest:2623} The Swamp Talker
	["Ride back east to {area:75}: Ruag and {npc:7643} open {quest:2623} (level 50, non-elite) in the south-eastern swamp."] = "向东返回{area:75}，依次找鲁尔格和{npc:7643}交接任务，接到“{quest:2623}”。目标在沼泽东南部（50级，非精英）。",

	-- Step 81: The Swamp Talker
	-- {npc:950} Swamp Talker · {item:8463} Warchief's Orders
	["Ride south-east into the swamp to find {npc:950} (level 50, non-elite) and take back the {item:8463}."] = "向东南深入沼泽，找到{npc:950}（50级，非精英），夺回{item:8463}。",

	-- Step 82: Fallen Hero of the Horde
	-- {npc:10996} Fallen Hero · {zone:1419} Blasted Lands
	["Ride back west to the {npc:10996} by the {zone:1419} canyon and hear the rest of his tale."] = "向西返回{zone:1419}峡谷旁，找{npc:10996}听他讲完余下的故事。",

	-- Step 83: Bloodmage Lynnore
	-- {zone:1419} Blasted Lands · {npc:7506} Bloodmage Lynnore
	["Ride south through the canyon into the {zone:1419}: {npc:7506} stands by the road just inside."] = "向南穿过峡谷进入{zone:1419}，刚进去就能在路旁看到{npc:7506}。",
	-- {quest:81917} Chains That Bind
	["{quest:81917}: Shadowsworn cultists at the eastern camp"] = "{quest:81917}：东边营地的魔誓祭司",

	-- Step 85: The bloodmages
	["The bloodmages"] = "血法师",
	-- {npc:7505} Bloodmage Drazial · {npc:7506} Bloodmage Lynnore
	["Take the five beast-part quests from {npc:7505} and {npc:7506}: at 54-55+ every beast here is at or below your level."] = "找{npc:7505}和{npc:7506}接下5个收集野兽部位的任务。到了54-55级或更高等级，这里的野兽等级都不会超过你。",

	-- Step 86: Serpent's Coil: kill these as you meet them
	-- {area:1440} Serpent's Coil
	["{area:1440}: kill these as you meet them"] = "{area:1440}：沿途遇到就击杀",
	-- {zone:1419} Blasted Lands · {area:1440} Serpent's Coil
	["Work the basilisks and vultures in the northern {zone:1419} around {area:1440}."] = "在{zone:1419}北部的{area:1440}周围猎杀石化蜥蜴和秃鹫。",

	-- Step 87: Blasted Lands: Ashmane Boars
	-- {zone:1419} Blasted Lands
	-- plural, as words: Ashmane Boars = {npc:5992} Ashmane Boar
	["{zone:1419}: Ashmane Boars"] = "{zone:1419}的灰鬃野猪",
	-- plural, as words: Ashmane Boars = {npc:5992} Ashmane Boar · Blasted Boar Lungs = {item:8392} Blasted Boar Lung · Snickerfang Matriarchs = {npc:272386} Snickerfang Matriarch
	["Work the Ashmane Boars (48-49) across the north-eastern ridge (58.2,27.3 to 62.9,27.8) for Blasted Boar Lungs, staying well north of the level-60 Snickerfang Matriarchs to the south. Watch for rare spawns Grunter (50) and Spiteflayer (52) along this ridge."] = "沿东北山脊（58.2,27.3至62.9,27.8）猎杀灰鬃野猪（48-49级），收集诅咒之地的野猪肺。尽量靠北走，远离南边的60级弯牙土狼族母。留意山脊上出没的稀有怪格朗特（50级）和斯比弗雷尔（52级）。",

	-- Step 88: Shadowsworn Cultists: Chains That Bind
	-- {quest:81917} Chains That Bind
	-- plural, as words: Shadowsworn Cultists = {npc:6004} Shadowsworn Cultist
	["Shadowsworn Cultists: {quest:81917}"] = "魔誓祭司：{quest:81917}",
	-- plural, as words: Shadowsworn Cultists = {npc:6004} Shadowsworn Cultist · Ashmane Boars = {npc:5992} Ashmane Boar
	["The Shadowsworn Cultists, Thugs and Adepts (51-53) camp in the eastern hills south of the Ashmane Boars."] = "魔誓祭司、魔誓暴徒和魔誓专家（51-53级）在东部山丘上扎营，就在灰鬃野猪出没地的南边。",

	-- Step 89: Blasted Lands: Scorpok Stingers
	-- {zone:1419} Blasted Lands
	-- plural, as words: Scorpok Stingers = {npc:5988} Scorpok Stinger
	["{zone:1419}: Scorpok Stingers"] = "{zone:1419}的厚甲毒刺蝎",
	-- plural, as words: Scorpok Stingers = {npc:5988} Scorpok Stinger · Snickerfang Matriarchs = {npc:272386} Snickerfang Matriarch
	["Work the Scorpok Stingers (50-51) across the western flats (44.2,19.8 to 48.8,23.8), staying west of the level-60 Snickerfang Matriarchs to the east."] = "在西部平地（44.2,19.8至48.8,23.8）击杀厚甲毒刺蝎（50-51级）。靠西打，避开东边的60级弯牙土狼族母。",

	-- Step 90: Blasted Lands: Snickerfang Hyenas
	-- {zone:1419} Blasted Lands
	-- plural, as words: Snickerfang Hyenas = {npc:5985} Snickerfang Hyena
	["{zone:1419}: Snickerfang Hyenas"] = "{zone:1419}的弯牙土狼",
	-- plural, as words: Snickerfang Hyenas = {npc:5985} Snickerfang Hyena · Snickerfang Matriarchs = {npc:272386} Snickerfang Matriarch
	["Work the Snickerfang Hyenas (49-50) across the central flats west of the road (49.1,36.6 to 51.0,36.5), staying west of the level-60 Snickerfang Matriarchs to the north-east."] = "在中部大路以西的平地（49.1,36.6至51.0,36.5）猎杀弯牙土狼（49-50级）。靠西打，避开东北边的60级弯牙土狼族母。",

	-- Step 92: Bloodmage Lynnore: Chains That Bind hand-in
	-- {npc:7506} Bloodmage Lynnore · {quest:81917} Chains That Bind
	["{npc:7506}: {quest:81917} hand-in"] = "向{npc:7506}交付{quest:81917}",

	-- Step 93: Fly to Undercity
	-- {area:1497} Undercity
	["Fly to {area:1497}"] = "飞往{area:1497}",
	-- {area:75} Stonard
	["{area:75} flight master"] = "{area:75}的飞行管理员",

	-- Step 94: Harbinger Balthazad
	-- {npc:10879} Harbinger Balthazad · {object:36078} Trade Quarter
	["{npc:10879}, the {object:36078}, beside the bat master"] = "{npc:10879}，在{object:36078}的蝙蝠管理员旁边",

	-- Step 95: Genavie Callow
	-- {quest:1164} To Steal From Thieves · {npc:4486} Genavie Callow
	["Only if you still carry {quest:1164} from Arathi: {npc:4486} stands beside the flight master."] = "仅在还带着从阿拉希高地接来的“{quest:1164}”时才做这一步。{npc:4486}就在飞行管理员旁边。",

	-- Step 96: Oran Snakewrithe
	-- {quest:2782} Rin'ji's Secret · {zone:1425} Hinterlands · {npc:7825} Oran Snakewrithe · {object:36082} Magic Quarter
	["Only if you still carry {quest:2782} from the {zone:1425}: {npc:7825} stands in the {object:36082}."] = "如果任务日志里还有{zone:1425}的“{quest:2782}”，就去{object:36082}找{npc:7825}。",

	-- Step 97: Oran Snakewrithe
	-- {npc:7825} Oran Snakewrithe · {object:36082} Magic Quarter · {zone:1425} Hinterlands
	["{npc:7825}, {object:36082} (Highvale objectives in the {zone:1425} guide)"] = "到{object:36082}找{npc:7825}交任务（高原精灵相关目标见{zone:1425}指南）",

	-- Step 98: Apothecary Zinge
	-- {quest:864} Return to Apothecary Zinge
	["Only if you carry {quest:864} from Tanaris Field Sampling."] = "只有做完“塔纳利斯的样本”并且还带着后续任务“{quest:864}”时，才需要做这一步。",
	-- {npc:5204} Apothecary Zinge
	["{npc:5204}, the Apothecarium"] = "{npc:5204}在炼金房",

	-- Step 99: Chemist Cuely
	-- {quest:3568} Seeping Corruption · {npc:8390} Chemist Cuely · {npc:8393} Thersa Windsong
	["Turn in {quest:3568} to {npc:8390} in the Apothecarium and hand the follow-up right beside him to {npc:8393}."] = "到炼金房找{npc:8390}交“{quest:3568}”，接下后续任务后直接交给他身旁的{npc:8393}。",
	-- {npc:8390} Chemist Cuely
	["{npc:8390}, the Apothecarium"] = "{npc:8390}在炼金房",

	-- Step 100: Thersa Windsong
	-- {npc:8393} Thersa Windsong
	["{npc:8393}, beside him"] = "{npc:8393}，在他旁边",

	-- Step 101: Andron Gant
	-- {npc:6522} Andron Gant · {object:36126} Royal Quarter · {npc:8587} Jediga · {zone:1447} Azshara · {area:1237} Valormok
	["{npc:6522} stands just outside the Apothecarium, on the way to the {object:36126}: take his payment back to {npc:8587} in {zone:1447} (turned in on 50-60/05's {area:1237} stop)."] = "{npc:6522}就在炼金房外，去{object:36126}时会经过。把他的报酬带回{zone:1447}交给{npc:8587}（按《西瘟疫之地、东瘟疫之地和费伍德森林》指南到达{area:1237}时再交）。",

	-- Step 102: Andron Gant: Payment
	-- {npc:6522} Andron Gant
	["{npc:6522}: Payment"] = "{npc:6522}的报酬",

	-- Step 103: Chemist Fuely
	-- {zone:1448} Felwood · {object:174848} Testing Equipment · {npc:10136} Chemist Fuely
	-- plural, as words: Un'Goro Slime Samples = {item:12235} Un'Goro Slime Sample · Corrupted Felwood Samples = {item:12234} Corrupted Felwood Sample · Pure Un'Goro Samples = {item:12236} Pure Un'Goro Sample
	["Inside the Apothecarium: test your {zone:1448} and Un'Goro Slime Samples at the {object:174848} right beside {npc:10136} for five Corrupted Felwood Samples and five Pure Un'Goro Samples, then turn both quests in."] = "在炼金房里，用{npc:10136}身旁的{object:174848}化验{zone:1448}的软泥怪样本和安戈洛泥浆怪样本。集齐5份被腐化的费伍德样本和5份纯净的安戈洛样本后，交掉这两个任务。",
	-- {npc:10136} Chemist Fuely
	["{npc:10136}: ... and a Batch of Ooze"] = "找{npc:10136}交“一大堆软泥怪”",

	-- Step 104: The Undercity
	-- {object:36126} Royal Quarter
	["Lady Sylvanas holds the {object:36126}."] = "希尔瓦娜斯女士在{object:36126}。",

	-- Step 105: The Undercity: training
	-- {object:1661} The Undercity
	["{object:1661}: training"] = "在{object:1661}学习技能",

	-- Step 107: The Bulwark
	-- {zone:1458} Undercity · {zone:1420} Tirisfal Glades · {area:152} The Bulwark
	["Leave the {zone:1458} and ride east along the road through {zone:1420} to the {area:152}, the Forsaken fort on the border."] = "离开{zone:1458}，沿道路向东穿过{zone:1420}，前往边境上的被遗忘者要塞{area:152}。",
	-- {quest:5405} Argent Dawn Commission
	["Equip the {quest:5405}: Scourgestones only drop while you wear it."] = "装备{quest:5405}：只有佩戴它时才会掉落天灾石。",
	-- {item:12814} Flame in a Bottle · {object:176092} Box of Incendiaries · {quest:5096} Scarlet Diversions
	["{item:12814}, from the {object:176092} next to Derrington: {quest:5096}, done on the way back"] = "{item:12814}，来自德灵顿旁边的{object:176092}：{quest:5096}，在回程路上完成",
	-- {npc:11615} Mickey Levine · {area:2627} Terrordale
	["{npc:11615}: the termites are in {area:2627}, on the next guide"] = "{npc:11615}：白蚁在{area:2627}，属于下一个指南",

	-- Step 108: Scarlet forward camp
	["Scarlet forward camp"] = "血色十字军前线营地",
	["The Scarlets around the tents reach level 54, and the Invokers are casters."] = "帐篷周围的血色十字军最高54级，血色祈求者会施法。",

	-- Step 109: Janice Felstone
	-- {npc:10778} Janice Felstone
	["Back a few steps west to Felstone Farm, the first farm along the road; {npc:10778} waits in the house."] = "向西退回几步到费尔斯通农场，沿途第一座农场；{npc:10778}在房子里等候。",
	["Upstairs"] = "在楼上",
	-- {object:175894} Janice's Parcel
	["{object:175894}, beside the house; inside"] = "{object:175894}，在房屋旁；位于内部",

	-- Step 110: Mulgris Deepriver
	-- {area:200} Dalson's Tears · {area:202} Writhing Haunt · {npc:10739} Mulgris Deepriver
	["Ride east past {area:200} to the {area:202}: {npc:10739} camps inside the farmhouse."] = "向东经过{area:200}，前往{area:202}。{npc:10739}就在农舍里。",
	["Inside"] = "在里面",

	-- Step 111: Diseased Wolves
	["Diseased Wolves"] = "生病的狼",
	-- {area:200} Dalson's Tears · {area:202} Writhing Haunt
	["The wolves roam the fields between Andorhal, {area:200} and the {area:202}."] = "狼群在安多哈尔、{area:200}和{area:202}之间的田野上游荡。",

	-- Step 112: Mulgris Deepriver
	["His next hunt, the Diseased Grizzlies (55-56), runs in the next guide."] = "他的下一个狩猎任务要猎杀生病的灰熊（55-56级），留到下一篇指南再做。",

	-- Step 113: The Bulwark
	-- {area:152} The Bulwark · {quest:5096} Scarlet Diversions
	["Ride west back to the {area:152} to turn in {quest:5096} and pick up the watchtowers and first cauldron."] = "向西返回{area:152}，交“{quest:5096}”，再接下哨塔和第一口瘟疫之锅的任务。",

	-- Step 114: Royal Quarter
	-- {zone:1458} Undercity · {object:175894} Janice's Parcel · {npc:10781} Royal Overseer Bauhaus · {object:36078} Trade Quarter · {npc:8403} Jeremiah Payson
	["Short ride west to the {zone:1458} for {object:175894}: {npc:10781} stands in the {object:36078}, beside the guild and tabard registrars near the bank, and {npc:8403} stands nearby."] = "向西走一小段，到{zone:1458}询问{object:175894}的事。{npc:10781}在{object:36078}银行附近，就在公会注册员和战袍注册员旁边，{npc:8403}也在附近。",
	-- {npc:8403} Jeremiah Payson
	["{npc:8403}, nearby"] = "{npc:8403}，在附近",
	-- {quest:79095} The Apothecary's Metaphysical Primer · {area:159} Brill
	-- plural, as words: Library Books = {object:386759} Library Book
	["Only with {quest:79095} from {area:159}'s alchemy shop in your bags (the Library Books guide)"] = "仅在背包中带有从{area:159}炼金店取得的书籍《{quest:79095}》时进行，详见《图书馆藏书》指南",

	-- Step 115: Felstone Field
	-- {area:152} The Bulwark · {npc:11075} Cauldron Lord Bilemaw
	["Ride back east past the {area:152} to Felstone Farm. {npc:11075} guards the cauldron in the field. Careful: one or two undead usually fight alongside him, and more cauldron lords can attack after you use the cauldron."] = "向东返回，经过{area:152}前往费尔斯通农场。{npc:11075}守着田里的瘟疫之锅。小心，通常还有一两个亡灵会和他一起参战，使用瘟疫之锅后还可能有其他护锅者来袭。",

	-- Step 117: Good Luck Other-Half-Charm
	-- {item:12722} Good Luck Other-Half-Charm · {npc:10778} Janice Felstone
	-- plural, as words: Jabbering Ghouls = {npc:10801} Jabbering Ghoul
	["Jabbering Ghouls on Felstone Farm carry the {item:12722}. {npc:10778} is upstairs."] = "费尔斯通农场的喋喋不休的食尸鬼会掉落 {item:12722}。{npc:10778} 在楼上。",

	-- No longer in the guide (its English changed or it went away): reuse or delete.
	-- ["Back north to {npc:8420} with the rune, then south-west along the road."] = "带着符文向北回到{npc:8420}处，然后沿道路向西南走。",
	-- ["Back north-west to {npc:8420}."] = "向西北回到{npc:8420}处。",
	-- ["Back to the Sin'dorei Tome: hand in the seals, then use it to call {npc:8578}.\nCareful: Which crystal is linked to Rimtori is random. Each of the other two summons a hostile infernal instead."] = "回到辛多雷宝典：交上印记，然后用它召唤{npc:8578}。\n小心：哪块水晶与雷姆托里相连是随机的。另外两块各会召唤出一只敌对的地狱火。",
	-- ["Both {item:14047} donations are handed in later in the route: start saving {item:14047}."] = "两次{item:14047}捐献都在路线后面交还：开始攒{item:14047}。",
	-- ["Cleansed Water goes to the {area:2479} in {zone:1448}: keep it for later."] = "净化后的水要送到{zone:1448}的{area:2479}：留到之后。",
	-- ["Crossroads flight master"] = "十字路口飞行管理员",
	-- ["Each of the camp's three officers (53) carries a seal: {npc:247006} in the middle of the camp, {npc:247013} at its eastern end, and {npc:246991}, who walks its western half: take him on the east side of his walk, where the arrow points.\nCareful: the {npc:250023}, a level 55-57 elite, stands at the camp's western edge, close to the far end of Hawkhelm's walk: wait for Hawkhelm to come back east."] = "营地的三名军官（53级）各带一枚印记：{npc:247006}在营地中央，{npc:247013}在营地东端，{npc:246991}在营地西半边巡逻：在他巡逻路线的东侧、箭头所指处对付他。\n小心：{npc:250023}（55-57级精英）站在营地西缘，靠近鹰盔巡逻路线的尽头：等鹰盔走回东边再动手。",
	-- ["Fly to the {area:380}"] = "飞往{area:380}",
	-- ["Fly to {area:1237}"] = "飞往{area:1237}",
	-- ["Fly to {area:1237} for {npc:8578}"] = "飞往{area:1237}，准备击杀{npc:8578}",
	-- ["Fly to {area:392}"] = "飞往{area:392}",
	-- ["Fly to {zone:1454} and train."] = "飞往 {zone:1454} 学习技能。",
	-- ["Fly to {zone:1454}; {npc:4485} is in the {object:172958}, {npc:3326} and {npc:8659} in the {object:172960}."] = "飞往{zone:1454}；{npc:4485}在{object:172958}，{npc:3326}和{npc:8659}在{object:172960}。",
	-- ["Fly to {zone:1454}; {npc:4485} is in the {object:172958}."] = "飞往{zone:1454}；{npc:4485}在{object:172958}。",
	-- ["From the tunnel's {zone:1452} exit, ride south to {area:2246}."] = "从隧道的{zone:1452}出口向南骑往{area:2246}。",
	-- ["Hand Magatha's and {npc:8659}'s payments back to {npc:8587} in {area:1237}, then ride west into {zone:1448}."] = "在{area:1237}把玛加萨和{npc:8659}的报酬交给{npc:8587}，再向西进入{zone:1448}。",
	-- ["In the {object:172961}. Have the Wool, Silk and Mageweave in your bags."] = "在{object:172961}。把毛料、丝绸和魔纹布带在背包里。",
	-- ["Inside {area:1769}, hand Rageroar's letter to {npc:11555} and take {quest:87346} (killed right after Den Watchers)."] = "在{area:1769}内把拉格罗尔的信交给{npc:11555}，再接取“{quest:87346}”。打完冬泉巢穴守卫就去击杀任务目标。",
	-- ["Jabbering Ghouls on Felstone Farm carry the {item:12722}: kill them until one drops it, then right-click the halves in your bags to join them into the {item:12723}, and take it to {npc:10778} upstairs."] = "在费尔斯通农场打喋喋不休的食尸鬼，直到掉落{item:12722}。在背包里右键合并两半护符，得到{item:12723}，再上楼交给{npc:10778}。",
	-- ["Keep the deliveries for {npc:8659}, {npc:6522}, {npc:4485} and {npc:3326}: you pass {zone:1454} and the {zone:1458} next. Magatha's, in {zone:1456}, is off this route: leave it."] = "留着交给{npc:8659}、{npc:6522}、{npc:4485}和{npc:3326}的任务：接下来会经过{zone:1454}和{zone:1458}。{zone:1456}的玛加萨的任务不在这条路线上：先放着。",
	-- ["Liv's workshop is at the north end of {area:392}'s docks; {object:149036} stands inside it."] = "莉芙的工作室在{area:392}码头北端；{object:149036}就在里面。",
	-- ["Makrinni Burrowers"] = "马克林尼掘地者",
	-- ["On north-east across the middle of {zone:1447}: {npc:235903} camps by the road."] = "继续向东北穿过{zone:1447}中部：{npc:235903}在路旁扎营。",
	-- ["Only if {quest:4494} isn't done yet: {npc:7010} works in the Drag. Pestlezugg takes it in {area:976} on the {zone:1423} guide's way to Un'Goro."] = "仅当{quest:4494}尚未完成时：{npc:7010}在暗巷区工作。{zone:1423}指南前往安戈洛的途中，会在{area:976}向炼金师匹斯特苏格交还。",
	-- ["Only if {quest:4494} isn't done yet: {npc:7010} works in the Drag. Pestlezugg takes it in {area:976} on the {zone:1451} guide's first stop, after {zone:2482}."] = "仅在{quest:4494}尚未完成时做这步。{npc:7010}在暗巷区。离开{zone:2482}后，{zone:1451}指南的第一站是{area:976}，到时交给匹斯特苏格。",
	-- ["Open {object:149036} for the {item:10556}"] = "打开{object:149036}拿取{item:10556}",
	-- ["Ride back west to {area:1237}."] = "向西骑回{area:1237}。",
	-- ["Ride east out of the {zone:1458} along the road; the {area:152} guards the way into the {zone:1422}."] = "沿道路向东骑出{zone:1458}；{area:152}扼守着进入{zone:1422}的道路。",
	-- ["Ride east to the ruins on the coast. Fill Cuely's four vials at the tide pools along the shore; Spitelash naga patrol between them."] = "向东骑往海岸边的废墟。在沿岸的海潮之池装满科雷的四个瓶子；恶鞭纳迦在海潮之池之间巡逻。",
	-- ["Ride east to the ruins on the coast. The four tablets lie among the ruins, guarded by Spitelash naga (52-55): pull them one at a time."] = "向东骑到海岸边的废墟。四块石板散落在废墟中，由恶鞭纳迦（52-55级）守卫：一次引一只。",
	-- ["Ride east to {area:2255} and fly south to {area:1237} to finish {npc:8578} at 54+."] = "向东前往{area:2255}，再向南飞往{area:1237}。达到54级后去击杀{npc:8578}。",
	-- ["Ride north past {area:1997}: hand {npc:9464}'s tusks to {npc:9620} before continuing through {area:1769} to {area:493} and {zone:1452}."] = "向北经过{area:1997}时，先把{npc:9464}的爪子交给{npc:9620}，再继续穿过{area:1769}，前往{area:493}和{zone:1452}。",
	-- ["Ride north up the road to the Crossroads; {npc:256386} stands there. Open each crate she hands you and bring back what is inside. Fly on to {area:1237} from the Crossroads."] = "沿路骑马向北前往十字路口；{npc:256386}就在那里。逐个打开她给你的箱子，将里面的东西交回。从十字路口继续飞往{area:1237}。",
	-- ["Ride north up the road to the {area:380}; {npc:256386} stands there. Open each crate she hands you and bring back what is inside. Fly on to {zone:1454} from the {area:380}."] = "沿大路向北骑往{area:380}；{npc:256386}站在那里。打开她交给你的每一个箱子，把里面的东西带回来。然后从{area:380}飞往{zone:1454}。",
	-- ["Ride north-east to the goblin's camp on the cliffs above the {area:1227}, just north of the blood elves."] = "向东北骑到{area:1227}上方悬崖上的地精营地，就在血精灵营地北边。",
	-- ["Ride south to the northern edge of the {area:1221}. The Spitelash Sirens and Myrmidons (50-52) there carry {npc:8420}'s rune; it doesn't drop often, so work your way along the edge until it does."] = "向南骑到{area:1221}的北缘。那里的恶鞭海妖和恶鞭侍从（50-52级）携带{npc:8420}的符文；掉率不高，沿着边缘一路刷到掉落为止。",
	-- ["Ride west back to {area:1237} to turn in Rimtori's head, then hearth back to {zone:1454} for {npc:4485} and the {object:3202} zeppelin."] = "向西返回{area:1237}，交上雷姆托里的首级，再用炉石返回{zone:1454}找{npc:4485}，然后搭乘前往{object:3202}的飞艇。",
	-- ["Rimtori's camp is at the east end of the base camp. Read the {object:151286} there, then kill the Magus."] = "雷姆托里的营地在萨拉斯营地东端。在那里阅读{object:151286}，然后杀死这位大法师。",
	-- ["Rimtori's camp is at the east end of the base camp. Read the {object:151286} there, then kill the Magus.\nCareful: Which crystal is linked to Rimtori is random. Each of the other two summons a hostile infernal instead."] = "大法师雷姆托里的营地在基地营地东端。阅读那里的{object:151286}，然后击杀魔导师。\n小心：与大法师雷姆托里相连的水晶是随机的。另外两块水晶都会改为召唤一只敌对地狱火。",
	-- ["Rimtori's camp is at the east end of the base camp. Read the {object:151286} there: on Forever the Sin'dorei Tome beside it then asks for the seals of the camp's three officers."] = "雷姆托里的营地在营地东端。在那里阅读{object:151286}：在无限服，旁边的辛多雷宝典随后会要求营地三名军官的印记。",
	-- ["South-west along the road: {npc:235903} takes the satyrs."] = "沿道路向西南：向{npc:235903}交还萨特任务。",
	-- ["Step back into {area:1769} to hand Gorn One Eye Bloodmaw's head before riding east to {area:2255}."] = "回到{area:1769}，把血喉酋长的钉锤“血喉粉碎者”交给独眼高恩，再向东前往{area:2255}。",
	-- ["Take the zeppelin from the tower outside {zone:1454} to {zone:1420} and ride into the {zone:1458}. Lady Sylvanas holds the {object:36126}."] = "从{zone:1454}城外的塔楼乘飞艇前往{zone:1420}，再骑马进入{zone:1458}。希尔瓦娜斯女士坐镇{object:36126}。",
	-- ["The Legashi satyrs"] = "雷加希萨特",
	-- ["The Legashi satyrs (51-52) hold the hills north of the blood elves' camp: {npc:235903} wants five of each kind."] = "雷加希萨特（51-52级）占据着血精灵营地以北的山丘：{npc:235903}要每种各五只。",
	-- ["The Makrinni Burrowers (50-51) dig in the sands just east of the ruins, on the way north-east; they and the buried caches there give up the Highborne Treasure Fragments."] = "马克林尼掘地者（50-51级）在废墟东边不远的沙地里挖掘，正好在往东北的路上；它们和那里埋藏的宝箱会给出上层精灵财宝碎片。",
	-- ["The blood elves camp on the cliffs in the north-east, by the {area:1227}.\nCareful: a {npc:250023}, a level 55-57 elite, stands at the west edge of the camp: work the blood elves from its east side."] = "血精灵在东北的悬崖上扎营，就在{area:1227}旁边。\n小心：一个{npc:250023}（55-57级精英）站在营地西缘：从营地东侧对付血精灵。",
	-- ["The blood elves camp on the cliffs in the north-east, by the {area:1227}. {npc:8420}'s four pieces of equipment lie in the crates around the camp; the Blood Elf Arcanists carry {npc:247473}'s wand.\nCareful: a {npc:250023}, a level 55-57 elite, stands at the west edge of the camp: work the blood elves from its east side."] = "血精灵在东北的悬崖上扎营，就在{area:1227}旁边。{npc:8420}的四件装备在营地周围的箱子里；血精灵奥术师身上带着{npc:247473}要的魔杖。\n小心：一个{npc:250023}（55-57级精英）站在营地西缘：从营地东侧对付血精灵。",
	-- ["The zeppelin tower stands just north-east of {zone:1454}'s main gate; take the {zone:1458} zeppelin."] = "飞艇塔就在{zone:1454}正门东北不远；乘坐前往{zone:1458}的飞艇。",
	-- ["Xylem's tower stands on the cliff just north of {area:1237}: {npc:8395}, in {area:1237}, teleports you up for free (talk to him); otherwise the path winds up its north side."] = "塞勒姆的法师塔位于{area:1237}正北的悬崖上：{area:1237}的{npc:8395}可以免费把你传送上去（与他对话）；否则沿北侧的小路盘旋而上。",
	-- ["Zeppelin to the {zone:1458}"] = "乘飞艇前往{zone:1458}",
	-- ["Zeppelin to {zone:1458}"] = "乘飞艇前往{zone:1458}",
	-- ["Zeppelin tower"] = "飞艇塔",
	-- ["{area:1221}: kill these as you meet them"] = "{area:1221}：沿途遇到就击杀",
	-- ["{area:1237} flight master"] = "{area:1237}的飞行管理员",
	-- ["{area:2255} flight master"] = "{area:2255}的飞行管理员",
	-- ["{area:392} flight master"] = "{area:392}的飞行管理员",
	-- ["{area:392}, {zone:1454} and the {zone:1458}, then into the Plaguelands."] = "{area:392}、{zone:1454}和{zone:1458}，然后前往瘟疫之地。",
	-- ["{item:12771}: about one Winterfall furbolg in ten carries one; keep killing them until it drops"] = "{item:12771}：冬泉熊怪约每十只掉一个，继续击杀直到掉落",
	-- ["{item:246680}, from the Blood Elf Arcanists"] = "{item:246680}，来自血精灵奥术师",
	-- ["{item:246721}, from {npc:246991}"] = "{item:246721}，来自{npc:246991}",
	-- ["{item:246722}, from {npc:247013}"] = "{item:246722}，来自{npc:247013}",
	-- ["{item:246725}, from {npc:247006}"] = "{item:246725}，来自{npc:247006}",
	-- ["{npc:10778}'s farm is the first one east of the {area:152}. Jabbering Ghouls on the farm carry the other half of her charm; {npc:11075} guards the cauldron in the field.\nCareful: One or two undead usually fight alongside him, and more cauldron lords can attack after you use the cauldron."] = "{npc:10778}的农场是{area:152}以东第一座农场。农场里的喋喋不休的食尸鬼携带她护符的另一半；{npc:11075}守着田里的大锅。\n小心：通常有一两只亡灵与他并肩战斗，使用大锅后还可能有更多护锅者来袭。",
	-- ["{npc:10778}'s farm is the first one east of the {area:152}. {npc:11075} guards the cauldron in the field. Careful: one or two undead usually fight alongside him, and more cauldron lords can attack after you use the cauldron."] = "从{area:152}往东，第一座农场就是{npc:10778}的。{npc:11075}守着田里的大锅。小心，通常有一两只亡灵会和他一起参战，使用大锅后还可能有更多护锅者来袭。",
	-- ["{npc:10781} keeps the census in the {object:36078}, beside the guild and tabard registrars near the bank."] = "{npc:10781}在{object:36078}管理人口名册，就在银行附近的公会和战袍登记员旁。",
	-- ["{npc:11044}, in the Apothecarium"] = "{npc:11044}，在炼金房",
	-- ["{npc:15188}, {object:172957}: keep it for {zone:1451}"] = "{npc:15188}，在{object:172957}：留着它去{zone:1451}",
	-- ["{npc:15188}, {object:172982}: keep it for {zone:1451}"] = "找{object:172982}的{npc:15188}接，先留着，去{zone:1451}时再做",
	-- ["{npc:235903}: {quest:86746}, the satyrs north of the blood elves' camp"] = "{npc:235903}：{quest:86746}，血精灵营地北边的萨特",
	-- ["{npc:247473}: {quest:91569}, a wand from the blood elves' arcanists"] = "{npc:247473}：{quest:91569}，从血精灵奥术师身上获取一根魔杖",
	-- ["{npc:256386} stands in the {area:380}. Open each crate she hands you and bring back what is inside."] = "{npc:256386}站在{area:380}。打开她交给你的每一个箱子，把里面的东西带回来。",
	-- ["{npc:256386}'s crates"] = "{npc:256386}的箱子",
	-- ["{npc:3326}, the {object:172960}"] = "{npc:3326}，在{object:172960}",
	-- ["{npc:4485}, {object:172958}: carried from the first {zone:1447} visit, else take it here for {npc:8576} in {area:1237}"] = "{npc:4485}在{object:172958}：首次去{zone:1447}时应已接取并保留；否则在这里接取，带给{area:1237}的{npc:8576}",
	-- ["{npc:5901} camps on the shore just north of {area:392}."] = "{npc:5901}在{area:392}正北的海岸上扎营。",
	-- ["{npc:5901} camps on the shore just south of {area:392}, at the water's edge."] = "{npc:5901}在{area:392}南边不远的水边扎营。",
	-- ["{npc:6522} stands in the {object:36073}."] = "{npc:6522}站在{object:36073}。",
	-- ["{npc:6522} stands just outside the Apothecarium, on the way to the {object:36126}."] = "{npc:6522}就在炼金房外，去{object:36126}时会经过。",
	-- ["{npc:7825} stands in the {object:36082}."] = "{npc:7825}站在{object:36082}。",
	-- ["{npc:8390} and {npc:8393} work in the Apothecarium."] = "{npc:8390}和{npc:8393}在炼金房工作。",
	-- ["{npc:8390} works in the Apothecarium."] = "{npc:8390}在炼金房工作。",
	-- ["{npc:8576}: {quest:91531}, for {npc:4485} in {zone:1454}"] = "{npc:8576}：{quest:91531}，交给{zone:1454}的{npc:4485}",
	-- ["{npc:8578}'s camp"] = "{npc:8578}的营地",
	-- ["{npc:8587}: the tome goes to {npc:3326} in {zone:1454}"] = "{npc:8587}：宝典要交给{zone:1454}的{npc:3326}",
	-- ["{npc:8659}, the {object:172960}"] = "{npc:8659}，在{object:172960}",
	-- ["{npc:9462} (55-56) stands just north of {area:1762} outside the tunnel."] = "{npc:9462}（55-56级）在隧道外，就站在{area:1762}北边不远处。",
	-- ["{quest:3822} (54) walks the caves and mine tunnels of {quest:3821}, not the hill above them: go in at the cave mouth on its north side. If he isn't home, clear the ogres around the entrances until he comes back."] = "{quest:3822}（54级）在{quest:3821}的洞穴和矿道里来回走动，别在上面的山坡上找。从北侧洞口进去。如果没见到他，就先清掉各个洞口附近的食人魔，等他回来。",
	-- ["{quest:5050} goes back to {npc:10778} in the {area:28}: keep it."] = "{quest:5050}要交还给{area:28}的{npc:10778}：留着它。",
	-- ["{quest:5050} goes back to {npc:10778} in the {zone:1422}: keep it."] = "{quest:5050}要交还给{zone:1422}的{npc:10778}：留着它。",
	-- ["{quest:91538}: for {npc:8587} in {area:1237}"] = "{quest:91538}：交给{area:1237}的{npc:8587}",
	-- ["{zone:1454} flight master"] = "{zone:1454}飞行管理员",
	-- ["{zone:1456} flight master"] = "{zone:1456}飞行管理员",
}
