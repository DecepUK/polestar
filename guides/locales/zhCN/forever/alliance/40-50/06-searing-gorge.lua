-- Chinese (simplified) (zhCN): the guide forever/alliance/40-50/06-searing-gorge (forever/alliance/40-50/06-searing-gorge.guide).
-- Written by `forge i18n guides sync zhCN`, which keeps every translation (docs/TRANSLATING.md, "Guide texts").
-- Translate the right-hand sides; "" shows the English. Keep each {kind:id} as it is: the game shows its
-- name there in Chinese (simplified) (the English is listed above the line). A name the English has in the plural, as words,
-- may be written with the singular's token from its "plural, as words" line: "Bandidos ({npc:251918})", "{npc:251918} ×8".
-- A token marked "no name in this language" would show in English: write that name in Chinese (simplified) words instead.
-- The comments are rewritten by sync.
return {
	-- Step 1: To Ironforge
	-- {zone:1455} Ironforge
	["To {zone:1455}"] = "前往{zone:1455}",
	-- {zone:1455} Ironforge · {zone:1425} Hinterlands · {area:144} Thelsamar
	["Your Hearthstone is set at {zone:1455} (the {zone:1425} guide binds it there): hearth back to the inn for the short gryphon flight to {area:144}."] = "按{zone:1425}指南走时，你已将炉石绑定在{zone:1455}。用炉石回到旅店，再乘狮鹫飞一小段就到{area:144}。",
	-- {zone:1455} Ironforge
	["{zone:1455} inn"] = "{zone:1455}旅店",

	-- Step 2: Fly to Thelsamar
	-- {area:144} Thelsamar
	["Fly to {area:144}"] = "飞往{area:144}",

	-- Step 3: Into Searing Gorge
	-- {zone:1427} Searing Gorge
	["Into {zone:1427}"] = "进入{zone:1427}",

	-- Step 4: Searing Gorge
	["The Grimesilt outhouse"] = "格里塞特厕所",

	-- Step 5: The Grimesilt outhouse
	-- {area:144} Thelsamar · {zone:1418} Badlands · {area:340} Kargath · {zone:1427} Searing Gorge · {area:247} Grimesilt Dig Site · {item:4306} Silk Cloth
	-- plural, as words: Dark Iron Geologists = {npc:5839} Dark Iron Geologist
	["From {area:144} ride south into the {zone:1418}, then west past the Horde town of {area:340} (give it room) and up the trail into {zone:1427}: the {area:247} is just inside, in the south-east. The prisoner in the wooden outhouse wants 15 {item:4306} and eight dead Dark Iron Geologists from the dig site around it. The outhouse also opens with the key, if you found one."] = "从{area:144}向南骑行进入{zone:1418}，再向西经过部落城镇{area:340}（绕远些），沿小径上行进入{zone:1427}：刚进去的东南边就是{area:247}。木制厕所里的囚犯要15块{item:4306}，并要求击杀周围挖掘场的八名黑铁地质学家。如果找到钥匙，也可以用钥匙打开厕所。",

	-- Step 6: The Grimesilt outhouse
	-- {quest:4450} Ledger from Tanaris · {item:11727} Goodsteel Ledger
	["{quest:4450}: {item:11727} right beside the outhouse"] = "{quest:4450}：{item:11727}就在厕所旁边",

	-- Step 7: Glassweb Spiders
	-- plural, as words: Glassweb Spiders = {npc:5856} Glassweb Spider
	["Glassweb Spiders"] = "晶网蜘蛛",
	-- {area:247} Grimesilt Dig Site
	-- plural, as words: Glassweb Spiders = {npc:5856} Glassweb Spider · Solid Crystal Leg Shafts = {item:11725} Solid Crystal Leg Shaft
	["Sweep the south-eastern hills just outside the {area:247} for Glassweb Spiders (43-45) until you have 20 Solid Crystal Leg Shafts."] = "在{area:247}外东南边的山丘上击杀晶网蜘蛛（43-45级），直到收集到20条水晶蜘蛛腿。",

	-- Step 8: Dorius Stonetender
	-- {area:247} Grimesilt Dig Site · {area:1959} Dustfire Valley · {object:175704} Singed Letter
	["Dorius stands by the road beside the {area:247}. The escort runs north-east to {area:1959}, and the {object:175704} he leaves on the road takes the hand-in."] = "杜里奥斯·裂石站在{area:247}旁的路边。一路向东北护送他去{area:1959}。他会在路上留下{object:175704}，用它交任务。",
	-- {npc:8256} Curator Thorius · {zone:1455} Ironforge
	["For {npc:8256} in {zone:1455}, at the end of this guide"] = "在本指南结尾交给{zone:1455}的{npc:8256}",

	-- Step 9: Thorium Point
	-- {area:1446} Thorium Point
	["Ride west along the north of the Gorge to {area:1446}, the scaffolded camp on the north-west rim."] = "沿灼热峡谷北侧向西骑行，到达{area:1446}，即西北边缘搭着脚手架的营地。",
	-- {object:179827} Wanted/Missing/Lost & Found
	["The {object:179827} board"] = "{object:179827}布告板",

	-- Step 11: Zamael Lunthistle
	-- {npc:8436} Zamael Lunthistle · {area:1442} Firewatch Ridge · {area:1446} Thorium Point · {npc:8282} Highlord Mastrogonde · {quest:3377} Prayer to Elune
	-- plural, as words: Twilight Fire Guards = {npc:5861} Twilight Fire Guard
	["These are elite mobs: grouping up is encouraged, look for people to do it with. {npc:8436} stands inside the Twilight camp at {area:1442}, west of {area:1446}, among Twilight Fire Guards, Idolaters and Geomancers (level 48-49 elites), with {npc:8282} (level 51, rare elite) beside him: {quest:3377} needs a group of 4. Skip it if you are alone."] = "这些是精英敌人，建议寻找其他玩家组队完成。{npc:8436}站在{area:1446}西边{area:1442}的暮光营地里，周围是暮光火焰卫士、暮光崇拜者和暮光地占师（48-49 级精英），旁边还有{npc:8282}（51 级稀有精英）：{quest:3377}需要 4 人小队。独自一人时可跳过。",

	-- Step 14: Prayer to Elune: the page
	-- {quest:3378} Prayer to Elune
	["{quest:3378}: the page"] = "《{quest:3378}》的书页",
	-- {npc:8436} Zamael Lunthistle · {quest:3378} Prayer to Elune
	["The Twilight elites of {npc:8436}'s camp drop the {quest:3378} page, about one in five: keep the group together here until one drops."] = "{npc:8436}营地里的暮光精英约有五分之一的概率掉落{quest:3378}需要的书页。小队在这里一起打，直到刷出书页。",

	-- Step 15: Velarok Windblade
	-- {npc:8479} Velarok Windblade · {area:1446} Thorium Point
	["{npc:8479} stands on the rim of the Cauldron, south of {area:1446}. Listen to his story."] = "{npc:8479}站在{area:1446}南边的大熔炉边缘。听他讲述他的故事。",

	-- Step 18: Heavy War Golems: Cauldron rim
	-- plural, as words: Heavy War Golems = {npc:5854} Heavy War Golem
	["Heavy War Golems: Cauldron rim"] = "大熔炉边缘的重型作战傀儡",
	-- {npc:8479} Velarok Windblade · {item:10511} Golem Oil · {npc:8283} Slave Master Blackheart
	-- plural, as words: Heavy War Golems = {npc:5854} Heavy War Golem
	["Heavy War Golems patrol the upper Cauldron rim below {npc:8479} along this four-point loop and drop {item:10511} too — pull the level 49 golems one at a time and watch for {npc:8283} (rare, 50) patrolling the rim. If the rim is contested, you can optionally ride down the Cauldron ramp for extra golems on the floor, staying clear of Dark Iron Sentries and Scald (rare, 49)."] = "沿这四个点绕一圈，在{npc:8479}下方的大熔炉上沿找巡逻的重型作战傀儡，它们也掉落{item:10511}。这些傀儡有49级，一次只引一个，留意同样在边缘巡逻的{npc:8283}（50级稀有）。如果上面有人抢怪，也可以沿大熔炉的斜坡下到底部多打几个，避开黑铁斥候和斯卡尔德（49级稀有）。",

	-- Step 19: Magma and Blazing Elementals
	-- plural, as words: Blazing Elementals = {npc:5850} Blazing Elemental
	["Magma and Blazing Elementals"] = "熔岩元素和炽热元素",
	-- {area:1443} Slag Pit
	-- plural, as words: Blazing Elementals = {npc:5850} Blazing Elemental · Infernus Siege Giants = {npc:228722} Infernus Siege Giant
	["Magma and Blazing Elementals roam the open lava floor east of the Cauldron along this loop and drop Hearts of Flame, staying away from the {area:1443} elites and patrolling Infernus Siege Giants."] = "沿这条路线在大熔炉东边开阔的熔岩地带绕一圈，击杀游荡的熔岩元素和炽热元素，收集烈焰之心。避开{area:1443}的精英怪和巡逻的炼狱攻城巨人。",

	-- Step 21: Dark Iron Taskmasters
	-- plural, as words: Dark Iron Taskmasters = {npc:5846} Dark Iron Taskmaster
	["Dark Iron Taskmasters"] = "黑铁工头",
	-- {area:1443} Slag Pit
	["Pull Taskmasters (46-47) singly on the open ledges around the Cauldron first; if you still need a few, take the lift (the scaffold cars) down into the {area:1443} below, where four more stand."] = "先在大熔炉周围开阔的岩架上逐个引出黑铁工头（46-47级）击杀。还差几个的话，就乘脚手架上的升降梯下到{area:1443}，下面还有四个。",

	-- Step 22: Dark Iron Slavers
	-- plural, as words: Dark Iron Slavers = {npc:5844} Dark Iron Slaver
	["Dark Iron Slavers"] = "黑铁奴隶贩子",
	["Careful: Slavers (44-45) can net you and call allies within 15 yards. A Taskmaster or Steamsmith may stand beside one: wait for a clean solo pull from the outer edges."] = "小心！黑铁奴隶贩子（44-45级）会撒网困住你，还会呼叫15码内的同伴。旁边可能有黑铁工头或黑铁锻造师，等能从外围单独引出一个时再动手。",

	-- Step 23: The furnaces and southern ridges
	["The furnaces and southern ridges"] = "熔炉与南侧山脊",
	-- {item:18959} Smithing Tuyere · {item:11818} Grimesilt Outhouse Key
	["The Steamsmiths at the furnaces carry the {item:18959}; the Lookouts on the south-eastern ridge around 52.5,58.4 carry the Spyglass (keep clear of the level 48 elite Dark Iron Sentries by the four sentry towers and any patrolling siege giant). Keep the {item:11818} if a dwarf drops it."] = "熔炉旁的黑铁锻造师掉落{item:18959}，东南方山脊（52.5,58.4）附近的黑铁哨兵掉落侦查员的望远镜。避开四座哨塔旁的48级精英黑铁斥候，以及所有巡逻的攻城巨人。矮人要是掉了{item:11818}，记得留着。",

	-- Step 24: Thorium Plated Daggers
	-- plural, as words: Thorium Plated Daggers = {item:10551} Thorium Plated Dagger
	["Thorium Plated Daggers"] = "瑟银匕首",
	-- {item:18959} Smithing Tuyere
	-- plural, as words: Dark Iron Steamsmiths = {npc:5840} Dark Iron Steamsmith · Thorium Plated Daggers = {item:10551} Thorium Plated Dagger
	["Dark Iron Steamsmiths at the surface furnaces carry Thorium Plated Daggers as well as the {item:18959}. Pull from the outside of the camp."] = "地面熔炉旁的黑铁锻造师会掉落瑟银匕首和{item:18959}。从营地外围拉怪。",

	-- Step 26: Searing Lava Spiders
	-- plural, as words: Searing Lava Spiders = {npc:5858} Searing Lava Spider
	["Searing Lava Spiders"] = "巨型熔岩蜘蛛",
	-- plural, as words: Searing Lava Spiders = {npc:5858} Searing Lava Spider
	["Ride south-west onto the lava plateaus for the Searing Lava Spiders (47-49). Pull them one at a time, staying along this western stretch away from the Anvilrage elites to the east and Smoldar (rare, 50) to the north-east."] = "向西南前往熔岩高地，击杀灼热熔岩蜘蛛（47-49级，指南中也称巨型熔岩蜘蛛）。只在西边这一带打，一次引一只，避开东边的铁怒精英怪和东北边的斯莫达尔（50级稀有）。",

	-- Step 27: Weathered Etching
	-- {object:441061} Weathered Etching (no name in this language: may be words) · {npc:7506} Bloodmage Lynnore · {area:1438} Nethergarde Keep · {npc:8282} Highlord Mastrogonde · {area:1442} Firewatch Ridge
	-- plural, as words: Twilight Geomancers = {npc:5862} Twilight Geomancer
	["Just west of the lava plateaus, examine the {object:441061} on the western slope: its note hands in to {npc:7506} on the road out of {area:1438} at the end of this guide.\nCareful: Twilight Geomancers (49-50, elite) and {npc:8282} (51, rare elite) hold {area:1442} just north-east of the etching: approach from the lava slope and pull back west if a patrol nears."] = "往熔岩高地西边走一小段，在西坡上查看风蚀雕刻。本篇指南快结束时，把上面的字条交给{npc:7506}，她就在离开{area:1438}的路边。\n小心！刻文东北边不远处的{area:1442}有暮光地占师（49-50级精英）和{npc:8282}（51级稀有精英）把守。从熔岩斜坡靠近，若有巡逻怪接近就往西撤。",

	-- Step 30: Searing Gorge: kill these as you meet them
	-- {zone:1427} Searing Gorge
	["{zone:1427}: kill these as you meet them"] = "{zone:1427}：沿途击杀以下目标",
	-- {area:1443} Slag Pit · {npc:14621} Overseer Maltorius
	-- plural, as words: Incendosaurs = {npc:9318} Incendosaur
	["{area:1443} opens in the north of the Cauldron. The Secret Plans lie on its upper ledge; Incendosaurs swim in the lava pools further in, so pull them to the edge. Stay clear of {npc:14621} and his elite guards deep inside."] = "{area:1443}的入口在大熔炉北部。秘密设计图在上层岩架上；{npc:9318}在更深处的熔岩池里游动，把它们拉到池边。远离深处的{npc:14621}和他的精英卫兵。",
	-- {item:18922} Secret Plans: Fiery Flux
	["{item:18922}; below ground"] = "{item:18922}：在地下",

	-- Step 31: Searing Gorge: kill these as you meet them
	-- {npc:14621} Overseer Maltorius
	["These are elite mobs: grouping up is encouraged, look for people to do it with. {npc:14621} is a level 50 elite: most classes solo it at level 52, but you may need help. Skip it if you are alone: the route has you grind the XP back."] = "这些是精英敌人，建议寻找其他玩家组队完成。{npc:14621}是 50 级精英，多数职业到 52 级可以尝试单独击败，但可能仍需帮助。独自一人时可跳过，路线会安排刷怪补回经验。",

	-- Step 34: The Flame's Casing
	-- {npc:5860} Twilight Dark Shaman
	["These are elite mobs: grouping up is encouraged, look for people to do it with. {npc:5860} (level 50 elite) needs a group of 3. Skip it if you are alone: the route has you grind the XP back."] = "这些是精英敌人，建议寻找其他玩家组队完成。{npc:5860}（50 级精英）需要 3 人小队。独自一人时可跳过，路线会安排刷怪补回经验。",

	-- Step 36: The Torch of Retribution
	-- {npc:8479} Velarok Windblade
	["Listen to {npc:8479}'s story once more."] = "再听一次{npc:8479}讲述他的故事。",

	-- Step 37: Velarok Windblade
	-- {quest:3453} The Torch of Retribution · {npc:8479} Velarok Windblade · {quest:3462} Squire Maltrake
	["{quest:3453} lies on the ground at {npc:8479}'s feet; {quest:3462} stands beside him."] = "{quest:3453}就放在{npc:8479}脚边的地上；{quest:3462}站在他身旁。",
	-- {quest:3462} Squire Maltrake · {area:1446} Thorium Point
	["{quest:3462}: hand it in on the way back to {area:1446}"] = "{quest:3462}：在返回{area:1446}的路上交付",

	-- Step 38: Sentry Braziers
	-- plural, as words: Sentry Braziers = {object:149025} Sentry Brazier
	["Sentry Braziers"] = "哨兵火盆",
	-- plural, as words: Sentry Braziers = {object:149025} Sentry Brazier
	["The four Sentry Braziers sit along the rim of the Cauldron, from the south-west round to the south-east."] = "四个哨岗火盆沿大熔炉的边缘分布，从西南一路绕到东南。",

	-- Step 39: Margol's Horn
	-- {quest:3181} The Horn of the Beast
	["These are elite mobs: grouping up is encouraged, look for people to do it with. {quest:3181} needs a group of 2. Skip it if you are alone: the route has you grind the XP back."] = "这些是精英敌人，建议寻找其他玩家组队完成。{quest:3181}需要 2 人小队。独自一人时可跳过，路线会安排刷怪补回经验。",
	["Below ground"] = "在地下",

	-- Step 41: Squire Maltrake
	-- {npc:8509} Squire Maltrake · {npc:8479} Velarok Windblade · {area:1446} Thorium Point
	["{npc:8509} and the dragonflight's hoard are beside {npc:8479}, on the rim south of {area:1446}."] = "{npc:8509}和黑龙军团的宝藏就在{npc:8479}旁边，位于{area:1446}南边的边缘上。",
	-- {object:149502} Hoard of the Black Dragonflight · {item:10575} Black Dragonflight Molt · {npc:9459} Cyrus Therepentous · {zone:1428} Burning Steppes
	["The {object:149502} it gives holds a {item:10575}: keep it for {npc:9459} in the {zone:1428}"] = "它给出的{object:149502}里有一件{item:10575}：留着交给{zone:1428}的{npc:9459}",

	-- Step 43: Fly to Ironforge
	-- {area:1537} Ironforge
	["Fly to {area:1537}"] = "飞往{area:1537}",
	-- {area:1446} Thorium Point
	["{area:1446} flight master"] = "{area:1446}的飞行管理员",

	-- Step 44: Hall of Explorers
	-- {npc:8256} Curator Thorius · {area:1443} Slag Pit
	["{npc:8256} (skip Dwarven Justice back into the {area:1443})"] = "{npc:8256}（跳过让你返回{area:1443}的“矮人的正义”）",
	-- {npc:9616} Laris Geardawdle · {zone:1448} Felwood
	["{npc:9616}: the oozes are in {zone:1448}, keep it"] = "{npc:9616}：软泥怪在{zone:1448}，留着它",

	-- Step 45: Mystic Ward
	-- {zone:1447} Azshara
	["Four rune rubbings in {zone:1447}: keep it"] = "{zone:1447}的四份符文拓印：留着它",

	-- Step 46: Mystic Ward: Azshara class errands
	-- {object:32362} Mystic Ward · {zone:1447} Azshara
	["{object:32362}: {zone:1447} class errands"] = "{object:32362}：前往{zone:1447}的职业任务",
	-- {npc:11406} High Priest Rohan · {zone:1447} Azshara
	["{npc:11406}: for Ogtinc in {zone:1447}, keep it"] = "{npc:11406}：交给{zone:1447}的奥汀克，留着",
	-- {npc:7312} Dink · {npc:8395} Sanath Lim-yo · {zone:1447} Azshara
	["{npc:7312}, the mage trainer: for {npc:8395} in {zone:1447}, keep it"] = "法师训练师{npc:7312}：带给{zone:1447}的{npc:8395}，先留着",

	-- Step 47: Class trainer
	["Class trainer"] = "职业训练师",

	-- Step 48: Xiggs Fuselighter
	-- {object:32359} Military Ward
	["Xiggs waits in the {object:32359}."] = "希克斯在{object:32359}等候。",

	-- Step 49: Fly to Nethergarde Keep
	-- {area:1438} Nethergarde Keep
	["Fly to {area:1438}"] = "飞往{area:1438}",
	-- {zone:1455} Ironforge · {area:1438} Nethergarde Keep · {zone:1419} Blasted Lands · {zone:1435} Swamp of Sorrows
	["Fly straight down from {zone:1455} to {area:1438} for the {zone:1419} hand-ins and {zone:1435} on your way to Kalimdor."] = "前往卡利姆多途中，从{zone:1455}直接向南飞到{area:1438}，交还{zone:1419}的任务，再去{zone:1435}。",
	-- {zone:1455} Ironforge
	["{zone:1455} flight master"] = "{zone:1455}飞行管理员",

	-- Step 50: Lieutenant Connar
	-- {npc:266524} Lieutenant Connar · {area:1438} Nethergarde Keep · {area:1440} Serpent's Coil · {zone:1419} Blasted Lands
	["{npc:266524} stands inside {area:1438} where the gryphon lands (leave his {area:1440} follow-up for the later {zone:1419} pass at 55+)."] = "{npc:266524}就在{area:1438}内的狮鹫降落点。他让你去{area:1440}的后续任务，留到55级以上再来{zone:1419}时做。",

	-- Step 51: Bloodmage Lynnore
	-- {area:1438} Nethergarde Keep · {zone:1435} Swamp of Sorrows · {npc:7506} Bloodmage Lynnore · {zone:1419} Blasted Lands
	["On the ride north out of {area:1438} toward the {zone:1435}, stop by {npc:7506} at the camp beside the northern road (leave Chains That Bind for the later {zone:1419} pass)."] = "从{area:1438}向北出发，前往{zone:1435}，途中顺道去北边路旁的营地找{npc:7506}。“囚缚链环”留到下次来{zone:1419}时再做。",

	-- Step 52: Jarquia
	-- {zone:1419} Blasted Lands · {zone:1435} Swamp of Sorrows · {npc:9916} Jarquia · {item:11723} Goodsteel's Balanced Flameberge
	["Ride north out of {zone:1419} and east to the {zone:1435} coast around 91.2,65.4: kill {npc:9916} (level 46) for {item:11723}."] = "向北离开{zone:1419}，再向东前往{zone:1435}海岸（91.2,65.4）附近，击杀{npc:9916}（46级），拾取{item:11723}。",

	-- Step 53: A Soggy Scroll
	-- {zone:1435} Swamp of Sorrows · {object:2553} A Soggy Scroll
	["Ride west across the {zone:1435} to the bridge at the western border (22.7,48.1): {object:2553} sits under the bridge."] = "向西穿过{zone:1435}，前往西部边界的桥（22.7,48.1）。{object:2553}就在桥下。",

	-- Step 54: A Soggy Scroll
	-- {quest:624} Cortello's Riddle · {object:2555} Musty Scroll · {zone:1445} Dustwallow Marsh
	["{quest:624}: {object:2555} in {zone:1445}, next guide"] = "{quest:624}：{object:2555}在{zone:1445}，下一篇指南再去找",

	-- Step 55: Darkshire
	-- {zone:1430} Deadwind Pass · {area:42} Darkshire · {area:150} Menethil Harbor
	["Ride west through {zone:1430} to {area:42} for the flight to {area:150}."] = "向西穿过{zone:1430}，前往{area:42}，再飞往{area:150}。",
	-- {area:42} Darkshire
	["{area:42} flight master"] = "{area:42}的飞行管理员",

	-- No longer in the guide (its English changed or it went away): reuse or delete.
	-- ["Back at the {area:247}: Dorius stands by the road. Escort him north-east to {area:1959} and keep him alive; when it is over, read the {object:175704} he leaves on the road."] = "返回{area:247}，杜里奥斯·裂石在道路旁等候。向东北护送他到{area:1959}，确保他存活；结束后阅读他留在道路上的{object:175704}。",
	-- ["Careful: Slavers can net you and call allies within 15 yards. A Taskmaster or Steamsmith may be standing beside one. Wait for a clear pull or leave the pack; don't descend into the Cauldron for this bounty."] = "注意：黑铁奴隶贩子会用网困住你，还会呼叫15码内的同伴。旁边可能站着黑铁工头或黑铁锻造师。等能安全拉怪时再动手，否则就绕开。做这项悬赏时别下到大熔炉。",
	-- ["Carry the {object:149047} south along the rim of the Cauldron and light the four Sentry Braziers, from the south-west round to the south-east."] = "带着{object:149047}沿大熔炉边缘向南走，从西南绕到东南，点燃四个哨兵火盆。",
	-- ["Culling the Competition"] = "工作机会：肃清竞争对手",
	-- ["Dark Iron dwarves: kill these as you meet them"] = "黑铁矮人：沿途击杀",
	-- ["Dorius stands by the road beside the {area:247}. Escort him north-east to {area:1959} and keep him alive; when it is over, read the {object:175704} he leaves on the road."] = "杜里奥斯·裂石在{area:247}旁的路边。向东北护送他到{area:1959}，确保他存活；结束后阅读他留在路上的{object:175704}。",
	-- ["Drop into the northern {area:1443} entrance and speak with the {npc:8417} at 41.0,25.7 (skip his group follow-up Release Them)."] = "从{area:1443}北边的入口跳下去，在（41.0,25.7）与{npc:8417}交谈。跳过他的后续组队任务“释放他们”。",
	-- ["Fly back to {area:1446} for the quick hand-in to the {npc:8417} in the {area:1443} before heading south to {area:1438}."] = "飞回{area:1446}，先去{area:1443}找{npc:8417}交个任务，再往南去{area:1438}。",
	-- ["Fly down to {area:1438} for the {zone:1419} hand-ins and {zone:1435} on your way to Kalimdor."] = "向南飞往{area:1438}，交掉{zone:1419}的任务，再经{zone:1435}前往卡利姆多。",
	-- ["Fly to {area:1446}"] = "飞往{area:1446}",
	-- ["For {npc:8256} in {area:1537}, later"] = "之后交给{area:1537}的{npc:8256}",
	-- ["From {area:144} ride south into the {zone:1418}, then west past the Horde town of {area:340} (give it room) and up the trail into {zone:1427}. {area:1446} is the scaffolded camp on the north-west rim."] = "从{area:144}向南骑进{zone:1418}，然后向西经过部落城镇{area:340}（离远点），沿小路上到{zone:1427}。{area:1446}是西北边缘搭着脚手架的营地。",
	-- ["Golems and elementals"] = "傀儡和元素",
	-- ["Greater Lava Spiders"] = "{npc:5858}",
	-- ["Heavy War Golems patrol the floor of the Cauldron below Kalaran; Magma Elementals drift among them. Golems and elementals drop the oil, elementals the hearts."] = "{npc:5854}在卡拉然·温布雷下方的大熔炉底部巡逻；{npc:5855}在它们之间飘荡。傀儡和元素掉落油，元素掉落核心。",
	-- ["Heavy War Golems patrol the floor of the Cauldron below Kalaran; Magma Elementals drift among them. Golems and elementals drop the oil, elementals the hearts.\nTaskmasters and Slavers drive the slaves all over the Cauldron, and any of them can carry a {item:10551}. The Steamsmiths work at the furnaces in the middle (the {item:18959}), the Lookouts stand on the southern ridges (the Spyglass). Any {object:147516} may drop the {item:11818}: keep it.\nCareful: Dark Iron Slavers (level 45-46) call for help from allies within 15 yd when pulled, cast Net from up to 15 yd, and use Rend in melee."] = "重型作战傀儡在卡拉然·温布雷下方的大熔炉底部巡逻，熔岩元素也在其中游荡。傀儡和元素都会掉落油，元素还会掉落心脏。\n工头和奴隶贩子在大熔炉各处驱赶奴隶，都有几率携带{item:10551}。铸造师在中央熔炉处工作，掉落{item:18959}；斥候位于南侧山脊，掉落望远镜。任意{object:147516}均有几率掉落{item:11818}，请保留。\n注意：45–46 级的黑铁奴隶贩子被拉到时，会召唤 15 码内盟友支援，最远可在 15 码处投网，并在近战使用撕裂。",
	-- ["Heavy War Golems patrol the floor of the Cauldron below Velarok; Magma Elementals drift among them. Golems and elementals drop the oil, elementals the hearts."] = "重型作战傀儡在Velarok下方的大熔炉底部巡逻，熔岩元素也在其中游荡。傀儡和元素都会掉落油，只有元素掉落心脏。",
	-- ["Heavy War Golems patrol the floor of the Cauldron below {npc:8479}; Magma Elementals drift among them. Golems and elementals drop the oil, elementals the hearts."] = "重型作战傀儡在{npc:8479}下方的大熔炉底部巡逻，熔岩元素也在其中游荡。傀儡和元素都会掉落油，只有元素掉落心脏。",
	-- ["If you skipped The {item:3985} or Facing Negolash, grind here to level 48.27 to stay on the route's plan."] = "如果跳过了{item:3985}或《挑战奈古拉什》，在这里刷怪补到48.27级，以跟上路线进度。",
	-- ["If you skipped {quest:3452}, grind here to level 48.98 to stay on the route's plan."] = "如果跳过了{quest:3452}，在这里刷怪补到48.98级，以跟上路线进度。",
	-- ["If you skipped {quest:7701}, grind here to level 48.66 to stay on the route's plan."] = "如果跳过了{quest:7701}，在这里刷怪补到48.66级，以跟上路线进度。",
	-- ["Kalaran Windblade"] = "卡拉然·温布雷",
	-- ["Kalaran stands on the rim of the Cauldron, south of {area:1446}. Listen to his story."] = "卡拉然·温布雷站在{area:1446}南边的大熔炉边缘。听他讲述他的故事。",
	-- ["Level 48.27"] = "等级 48.27",
	-- ["Level 48.66"] = "等级 48.66",
	-- ["Level 48.98"] = "等级 48.98",
	-- ["Listen to Velarok's story once more."] = "再听一次Velarok讲述他的故事。",
	-- ["Ride east across the Cauldron to the {area:247} in the south-east. The prisoner in the wooden outhouse wants 15 {item:4306} and eight dead Dark Iron Geologists from the dig site around it. The outhouse also opens with the key, if you found one."] = "向东骑过大熔炉到东南方的{area:247}。木头厕所里的囚犯想要15块{item:4306}，并要你杀死周围挖掘场的八名{npc:5839}。如果你找到了钥匙，也能用它打开厕所。",
	-- ["Ride north-west across the Cauldron to {area:1446}, the scaffolded camp on the north-west rim."] = "向西北骑行穿过大熔炉，到达{area:1446}，即西北边缘搭着脚手架的营地。",
	-- ["Still under level 48.66 after the {area:1443} (a solo player usually is; a group's Culling the Competition or {quest:7701} covers it)? Top up on the Incendosaurs (47) in the {area:1443}'s lava pools, pulled to the edge.\nCareful: {npc:14621} (50, elite) and his elite guards hold the {area:1443}'s depths: keep to the pools near the entrance and don't follow the tunnels in."] = "走完{area:1443}还没到48.66级？单人通常还差一点，组队完成「工作机会：肃清竞争对手」或{quest:7701}就能补足。在{area:1443}的熔岩池边把47级的熏火龙拉到岸上打，补足经验。\n小心{npc:14621}（50级精英）和他的精英守卫，他们守在{area:1443}深处。留在入口附近的熔岩池，别沿隧道往里走。",
	-- ["Still under level 48.98 (a solo player usually is; a group's {quest:3452} covers it)? Top up on the Searing Lava Spiders (47-48) of the western plateaus, away from the {object:147516} camps.\nCareful: Magma Elementals (46-48) drift among the spiders: pull one at a time. Keep south of the Twilight camp at {area:1442}, whose cultists are elites."] = "还没到48.98级？单人通常还差一点，组队完成{quest:3452}就能补足。去西部高地打巨型熔岩蜘蛛（47-48级）补经验，避开{object:147516}营地。\n小心46-48级的熔岩元素，它们在蜘蛛之间游荡，一次只拉一只。待在{area:1442}的暮光营地以南，营地里的教徒都是精英。",
	-- ["Take the bounty from the board only if you want to hunt the linked dwarf packs with a group."] = "打算组队对付这些会一起引到的矮人时，才从告示牌接下这项悬赏。",
	-- ["Taskmasters and Slavers drive the slaves all over the Cauldron, and any of them can carry a {item:10551}. The Steamsmiths work at the furnaces in the middle (the {item:18959}), the Lookouts stand on the southern ridges (the Spyglass). Any {object:147516} may drop the {item:11818}: keep it."] = "黑铁工头和黑铁奴隶贩子在大熔炉各处驱使奴隶，任何一个都可能带着{item:10551}。黑铁锻造师在中间的熔炉旁干活（{item:18959}），黑铁哨兵站在南边的山脊上（侦查员的望远镜）。任何{object:147516}都可能掉落{item:11818}：留着它。",
	-- ["Taskmasters and Slavers drive the slaves all over the Cauldron, and any of them can carry a {item:10551}. The Steamsmiths work at the furnaces in the middle (the {item:18959}), the Lookouts stand on the southern ridges (the Spyglass). Any {object:147516} may drop the {item:11818}: keep it.\nCareful: Dark Iron Slavers (level 45-46) call for help from allies within 15 yd when pulled, cast Net from up to 15 yd, and use Rend in melee."] = "黑铁工头和黑铁奴隶贩子在大熔炉各处驱赶奴隶，都可能携带{item:10551}。黑铁锻造师在中央的熔炉处工作（掉落{item:18959}），黑铁哨兵站在南侧山脊上（掉落侦查员的望远镜）。任何{object:147516}矮人都可能掉落{item:11818}：留着。\n小心：黑铁奴隶贩子（45-46级）被引到时会向15码内的同伴求援，投网射程最远为15码，近战时会使用撕裂。",
	-- ["The Steamsmiths at the furnaces carry the {item:18959}; the Lookouts on the southern ridges carry the Spyglass. Keep the {item:11818} if a dwarf drops it."] = "熔炉旁的黑铁锻造师带着{item:18959}，南侧山脊的黑铁哨兵带着侦查员的望远镜。如果矮人掉了{item:11818}，记得留着。",
	-- ["The dwarf stands by the road at the dig site. Follow him north along the road and fight off the {object:147516} ambushes. When it is over, read the {object:175704} he leaves on the road in {area:1959}."] = "那个矮人站在挖掘场的路旁。跟着他沿道路向北，击退{object:147516}的伏击。结束后，阅读他留在{area:1959}路上的{object:175704}。",
	-- ["The night elf stands alone west of {area:1446}. Hear his story."] = "那个暗夜精灵独自站在{area:1446}西边。听他讲述他的故事。",
	-- ["The prisoner's next task, Ledger from {zone:1446}, sends you to the {zone:1435} and {zone:1445}: skip it."] = "囚犯的下一个任务“{zone:1446}的账本”会让你去{zone:1435}和{zone:1445}：跳过。",
	-- ["The spiders roam the plateaus and lava pools in the south-west of the gorge."] = "蜘蛛在峡谷西南部的高地和熔岩池中游荡。",
	-- ["The spiders roam the plateaus and lava pools south of {npc:8436}, on the way to Kalaran."] = "蜘蛛在{npc:8436}南面的高地和熔岩池一带游荡，前往卡拉然的路上会经过。",
	-- ["The spiders roam the plateaus and lava pools south of {npc:8436}, on the way to Velarok."] = "蜘蛛在{npc:8436}南边的平台和熔岩池周围活动，前往Velarok时会经过。",
	-- ["The spiders roam the plateaus and lava pools south of {npc:8436}, on the way to {npc:8479}."] = "蜘蛛在{npc:8436}南面的高地和熔岩池一带游荡，前往{npc:8479}的路上会经过。",
	-- ["To {zone:1455}"] = "前往{zone:1455}",
	-- ["Velarok Windblade"] = "Velarok Windblade",
	-- ["Velarok stands on the rim of the Cauldron, south of {area:1446}. Listen to his story."] = "Velarok站在{area:1446}南边的大熔炉边缘。听他讲述故事。",
	-- ["With your group, look for Taskmasters on the open ledges first. Last stop, if you still need some: take the lift (the scaffold cars) down into the {area:1443} below, where four more stand."] = "和队友先在露天岩架上找黑铁工头。如果数量还不够，最后乘脚手架上的升降平台下到{area:1443}，那里还有四个。",
	-- ["grind on {npc:5839}"] = "反复击杀{npc:5839}补足经验",
	-- ["grind on {npc:5844}"] = "反复击杀{npc:5844}补足经验",
	-- ["grind on {npc:5858}"] = "击杀{npc:5858}补经验",
	-- ["grind on {npc:9318}"] = "反复击杀{npc:9318}补足经验",
	-- ["{area:1442}: kill these as you meet them"] = "{area:1442}：沿途击杀以下目标",
	-- ["{npc:6734}: the last guide hearths you here, so this usually ticks at once"] = "{npc:6734}：上一份指南用炉石把你送到这里，所以这一步通常会立即完成",
	-- ["{npc:8256}: {quest:3371}, for the {npc:8417} in the {area:1443}"] = "{npc:8256}：接取“{quest:3371}”，交给{area:1443}的{npc:8417}",
	-- ["{npc:8417}, below ground"] = "{npc:8417}，在地下",
	-- ["{npc:8509} and the dragonflight's hoard are beside Velarok, on the rim south of {area:1446}."] = "{npc:8509}和黑龙军团的宝藏就在Velarok旁边，位于{area:1446}南边的边缘上。",
	-- ["{object:147516} dwarves"] = "{object:147516}矮人",
	-- ["{quest:3453} lies on the ground at Velarok's feet; {quest:3462} stands beside him."] = "{quest:3453}就放在Velarok脚边的地上；{quest:3462}站在他身旁。",
	-- ["{zone:1455} flight master"] = "{zone:1455}飞行管理员",
}
