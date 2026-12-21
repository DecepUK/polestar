-- Chinese (simplified) (zhCN): the guide forever/class/rogue/the-talisman-of-kazdor (forever/class/rogue/the-talisman-of-kazdor.guide).
-- Written by `forge i18n guides sync zhCN`, which keeps every translation (docs/TRANSLATING.md, "Guide texts").
-- Translate the right-hand sides; "" shows the English. Keep each {kind:id} as it is: the game shows its
-- name there in Chinese (simplified) (the English is listed above the line). A name the English has in the plural, as words,
-- may be written with the singular's token from its "plural, as words" line: "Bandidos ({npc:251918})", "{npc:251918} ×8".
-- A token marked "no name in this language" would show in English: write that name in Chinese (simplified) words instead.
-- The comments are rewritten by sync.
return {
	-- Guide
	-- {item:219343} Filcher's Cowl · {npc:6707} Fahrad · {area:978} Zul'Farrak
	["{item:219343} and experience from {npc:6707}'s solo {area:978} job (49-50), following C's earlier jobs."] = "完成“C”先前交给你的委托后，独自前往{area:978}完成{npc:6707}的任务（49-50级），可获得{item:219343}和经验值。",

	-- Step 1: Prerequisite: The Eye of Bhossca
	-- {quest:78699} The Eye of Bhossca
	["Prerequisite: {quest:78699}"] = "前置任务：{quest:78699}",
	-- {npc:6707} Fahrad · {quest:78699} The Eye of Bhossca · {object:410369} Dead Drop · {area:204} Pyrewood Village
	["{npc:6707}'s job only unlocks after you finish {quest:78699} and hand in its payment at the {object:410369} near {area:204}. Open the \"{quest:78699}\" class guide first."] = "完成“{quest:78699}”并到{area:204}附近的{object:410369}交付报酬后，才能接取{npc:6707}的任务。请先打开“{quest:78699}”职业指南。",
	-- {quest:78699} The Eye of Bhossca
	["Finish {quest:78699} first"] = "先完成“{quest:78699}”",

	-- Step 2: Fahrad at Ravenholdt Manor
	-- {npc:6707} Fahrad · {area:3486} Ravenholdt Manor
	["{npc:6707} at {area:3486}"] = "{area:3486}的{npc:6707}",
	-- {quest:80526} Fool Me Twice · {item:210183} Horn of Xelthos · {quest:78699} The Eye of Bhossca · {area:272} Tarren Mill · {area:271} Southshore · {area:3486} Ravenholdt Manor · {area:275} Durnholde Keep · {zone:1416} Alterac Mountains · {npc:6707} Fahrad
	["{quest:80526} opens after a letter arrives in a capital city's mailbox once you have finished C's earlier jobs (The {item:210183} and {quest:78699}): check a capital mailbox before making the trip. Horde fly to {area:272}, Alliance to {area:271}; the trail to {area:3486} starts behind the plateau north of {area:275} and climbs through a small tunnel into {zone:1416}. Do not attack anyone at the manor. {npc:6707} stands upstairs inside."] = "完成“C”先前交给你的两份委托（“{item:210183}”和“{quest:78699}”）后，等信寄到主城邮箱才能接取“{quest:80526}”。出发前先查收主城邮箱里的信。部落飞往{area:272}，联盟飞往{area:271}。通往{area:3486}的小路从{area:275}以北的高地背面开始，沿路上山，穿过一条短隧道进入{zone:1416}。别攻击庄园里的任何人。{npc:6707}在屋内楼上。",
	-- {npc:6707} Fahrad
	["{npc:6707}, after the letter arrives in a capital mailbox"] = "等主城邮箱收到信后再去找{npc:6707}",

	-- Step 3: Zul'Farrak: Talisman of Kazdor
	-- {area:978} Zul'Farrak · {zone:1446} Tanaris · {area:976} Gadgetzan · {object:433596} Spellbound War Chest (no name in this language: may be words) · {item:217609} Talisman of Kazdor · {item:5140} Flash Powder
	["{area:978} lies in north-western {zone:1446} (fly to {area:976} and ride north-west). This job must be completed alone, out of any group: stealth inside the dungeon to the {object:433596} and loot the {item:217609}. Bring Vanish and {item:5140} in case a pull goes wrong."] = "{area:978}位于{zone:1446}西北部。先飞到{area:976}，再向西北走。这份委托必须独自完成，进副本前先退组。潜行到{object:433596}旁，取出{item:217609}。带好{item:5140}，确保不慎引怪时能用“消失”脱身。",
	-- {item:217609} Talisman of Kazdor · {object:433596} Spellbound War Chest (no name in this language: may be words) · {area:978} Zul'Farrak
	["{item:217609}, from the {object:433596} inside {area:978}"] = "从{area:978}内的{object:433596}中取出{item:217609}",

	-- Step 4: Ravenholdt Manor: Best Laid Plans
	-- {npc:6707} Fahrad · {area:3486} Ravenholdt Manor · {item:217609} Talisman of Kazdor · {npc:6777} Zan Shivsproket · {item:217737} Modified Talisman
	["Return to {npc:6707} upstairs at {area:3486}, then carry the {item:217609} down to {npc:6777} in the basement. Zan hands you the {item:217737} for Caius' dead drop."] = "回到{area:3486}，先上楼找{npc:6707}，再把{item:217609}带到地下室交给{npc:6777}。萨恩会给你{item:217737}，让你送到凯乌斯的接头点。",
	-- {npc:6777} Zan Shivsproket
	["{npc:6777}, basement"] = "地下室的{npc:6777}",

	-- Step 5: Caius' dead drop
	["Caius' dead drop"] = "凯乌斯的接头点",
	-- {item:217737} Modified Talisman · {object:410369} Dead Drop · {area:204} Pyrewood Village · {zone:1421} Silverpine Forest · {area:236} Shadowfang Keep · {quest:80454} One Last Drop · {quest:80455} Biding Our Time
	["Take the {item:217737} to the {object:410369} chest near {area:204} in southern {zone:1421}, just south of {area:236}. Hand in {quest:80454} there, then take {quest:80455} from the same chest."] = "把{item:217737}带到{zone:1421}南部、{area:204}附近的{object:410369}。箱子就在{area:236}南边。先在这里交还“{quest:80454}”，再从同一个箱子接取“{quest:80455}”。",

	-- Step 6: Report to Fahrad
	-- {npc:6707} Fahrad
	["Report to {npc:6707}"] = "向{npc:6707}复命",
	-- {npc:6707} Fahrad · {area:3486} Ravenholdt Manor
	["Return to {npc:6707} upstairs at {area:3486} to finish the job and claim your reward."] = "回到{area:3486}，上楼找{npc:6707}交任务并领取奖励。",
}
