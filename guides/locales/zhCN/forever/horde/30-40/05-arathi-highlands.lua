-- Chinese (simplified) (zhCN): the guide forever/horde/30-40/05-arathi-highlands (forever/horde/30-40/05-arathi-highlands.guide).
-- Written by `forge i18n guides sync zhCN`, which keeps every translation (docs/TRANSLATING.md, "Guide texts").
-- Translate the right-hand sides; "" shows the English. Keep each {kind:id} as it is: the game shows its
-- name there in Chinese (simplified) (the English is listed above the line). A name the English has in the plural, as words,
-- may be written with the singular's token from its "plural, as words" line: "Bandidos ({npc:251918})", "{npc:251918} ×8".
-- A token marked "no name in this language" would show in English: write that name in Chinese (simplified) words instead.
-- The comments are rewritten by sync.
return {
	-- Guide
	-- {object:1661} The Undercity · {zone:1424} Hillsbrad Foothills · {zone:1416} Alterac Mountains · {zone:1417} Arathi Highlands
	["{object:1661}, {zone:1424}, {zone:1416} and {zone:1417}."] = "{object:1661}、{zone:1424}、{zone:1416}和{zone:1417}。",

	-- Step 1: Zeppelin to Undercity
	-- {zone:1458} Undercity
	["Zeppelin to {zone:1458}"] = "乘飞艇前往{zone:1458}",
	-- {zone:1458} Undercity · {zone:1454} Orgrimmar
	["Take the {zone:1458} zeppelin from the tower outside {zone:1454}."] = "在{zone:1454}城外的飞艇塔上，乘坐前往{zone:1458}的飞艇。",

	-- Step 2: Undercity trainers
	-- {zone:1458} Undercity
	["{zone:1458} trainers"] = "{zone:1458}的训练师",
	-- {zone:1458} Undercity · {object:36070} War Quarter · {object:36073} Rogues' Quarter · {object:36082} Magic Quarter · {npc:260093} Garen Largo
	["Train while you are in the {zone:1458}: the trainers stand in the {object:36070}, the {object:36073} and the {object:36082} (Paladins: {npc:260093})."] = "趁在{zone:1458}时训练：训练师在{object:36070}、{object:36073}和{object:36082}（圣骑士：{npc:260093}）。",

	-- Step 3: Calder Gray
	-- {npc:270038} Calder Gray
	["{npc:270038} stands in the Apothecarium."] = "{npc:270038}站在炼金房里。",
	-- {npc:270038} Calder Gray · {zone:1441} Thousand Needles
	["{npc:270038}: Stormheart's heart from {zone:1441}"] = "{npc:270038}：前往{zone:1441}击败风暴之心，拾取心脏",

	-- Step 4: Undercity errands
	-- {zone:1458} Undercity
	["{zone:1458} errands"] = "{zone:1458}的几件差事",
	-- {npc:2227} Sharlindra · {npc:5819} Mirelle Tremayne · {object:36070} War Quarter · {npc:4486} Genavie Callow · {area:272} Tarren Mill
	["{npc:2227} stands in the Apothecarium (outer ring); {npc:5819} stands in the {object:36070}; {npc:4486} stands right beside the bat handler on the way to fly to {area:272}."] = "{npc:2227}在外环的炼金房，{npc:5819}在{object:36070}。准备飞往{area:272}时，顺路找蝙蝠管理员身旁的{npc:4486}。",
	-- {npc:2227} Sharlindra · {quest:495} The Crown of Will · {npc:2278} Melisara · {area:272} Tarren Mill
	["{npc:2227}: {quest:495}, for {npc:2278} in {area:272}"] = "找{npc:2227}接“{quest:495}”，去{area:272}交给{npc:2278}",
	-- {npc:4486} Genavie Callow · {quest:1164} To Steal From Thieves · {area:315} Dabyrie's Farmstead
	["{npc:4486}: {quest:1164}, worked at {area:315} in Arathi"] = "找{npc:4486}接“{quest:1164}”，去阿拉希高地的{area:315}做",

	-- Step 5: Mirelle Tremayne
	-- {object:36070} War Quarter · {npc:5819} Mirelle Tremayne · {area:16723} Sunnyglade · {zone:2548} Riverglades
	["In the {object:36070}: {npc:5819} sends you to {area:16723} in the {zone:2548} for her family's blacksmithing book (40-50/01b)."] = "到{object:36070}找{npc:5819}。她要你去{zone:2548}的{area:16723}取回家传的锻造书，等走到40-42级《河林》这一篇时再去。",

	-- Step 6: Fly to Tarren Mill
	-- {area:272} Tarren Mill
	["Fly to {area:272}"] = "飞往{area:272}",
	-- {zone:1458} Undercity
	["{zone:1458} flight master"] = "{zone:1458}飞行管理员",

	-- Step 7: Tarren Mill
	-- {npc:2278} Melisara · {npc:2229} Krusk · {npc:2410} Magus Wordeen Voidglare · {npc:2770} Tallow
	["{npc:2278} stands outside in town; {npc:2229} and {npc:2410} are inside the inn, {npc:2770} just outside it."] = "{npc:2278}在镇上，站在屋外，{npc:2229}和{npc:2410}在旅店里，{npc:2770}就在旅店门外。",
	-- {npc:2229} Krusk
	["{npc:2229}, inside (catch-up if not done on 30-40/01)"] = "{npc:2229}在旅店里。若之前做29-31级《希尔斯布莱德丘陵》时漏了这个任务，现在补接",
	-- {npc:2410} Magus Wordeen Voidglare
	["{npc:2410}, inside"] = "{npc:2410}：在屋内",
	-- {npc:2410} Magus Wordeen Voidglare · {quest:93680} Key to the City · {item:279469} Grimy Key
	["{npc:2410}: {quest:93680}, the {item:279469} is by the traitors"] = "{npc:2410}：{quest:93680}，{item:279469}在叛徒附近",
	-- {npc:2770} Tallow · {npc:2771} Drum Fel · {area:321} Hammerfall
	["{npc:2770}: for {npc:2771} in {area:321}, later in this guide"] = "{npc:2770}：交给{area:321}的{npc:2771}，本指南稍后再做",

	-- Step 8: Southshore Stout
	-- {item:3703} Southshore Stout · {npc:2333} Henchman Valik
	["{item:3703}, for {npc:2333} (only if Infiltration is still open)"] = "仅在“秘密潜入”尚未完成时，给{npc:2333}买{item:3703}",

	-- Step 9: Henchman Valik
	-- {quest:535} Valik · {area:272} Tarren Mill · {item:3601} Syndicate Missive
	["Only if Infiltration is still open: {quest:535} waits north of {area:272} by the Syndicate camp and trades the stout for a {item:3601}; with a missive already in your bags the guide passes {quest:535}."] = "仅在“秘密潜入”还没完成时做这一步。{quest:535}在{area:272}北边的辛迪加营地旁，用烈酒可以向他换取{item:3601}。如果背包里已有信件，指南会跳过“{quest:535}”。",

	-- Step 10: Syndicate missives
	["Syndicate missives"] = "辛迪加信件",
	-- {quest:535} Valik
	-- plural, as words: Syndicate Footpads = {npc:2240} Syndicate Footpad
	["Only if Infiltration is still open and {quest:535}'s missive didn't come your way: the Syndicate Footpads and Thieves (32-34) west of the road carry missives too."] = "仅在“秘密潜入”还没完成、也没从{quest:535}那里拿到信件时做这一步。大路西边的辛迪加劫匪和辛迪加窃贼（32-34级）也会掉落信件。",

	-- Step 11: Novice Thaivand
	-- {npc:2429} Novice Thaivand · {area:272} Tarren Mill · {quest:552} Helcular's Revenge · {item:3708} Helcular's Rod
	["{npc:2429} stands outside in {area:272} and offers the second half of {quest:552} once {item:3708} is handed in."] = "{npc:2429}在{area:272}的屋外。交出{item:3708}后，就能找他接“{quest:552}”的后半段。",
	-- {npc:2429} Novice Thaivand · {quest:552} Helcular's Revenge
	["{npc:2429}: {quest:552} (at 37+, the yetis are well below you)"] = "找{npc:2429}接“{quest:552}”（你已到37级以上，雪人的等级比你低很多）",

	-- Step 12: Foothill Caverns: Flames of Azel and Veraz
	-- {area:277} Foothill Caverns
	["{area:277}: Flames of Azel and Veraz"] = "{area:277}：埃希尔之焰和沃拉兹之焰",
	-- {area:279} Dalaran · {area:277} Foothill Caverns · {item:3708} Helcular's Rod · {object:1768} Flame of Azel · {object:1769} Flame of Veraz
	["On the way west towards the {area:279} crater, dip into {area:277} to charge {item:3708} at the {object:1768} and {object:1769} (the yetis here are 30-32, well under you now)."] = "向西前往{area:279}巨坑时，顺路进入{area:277}，用{object:1768}和{object:1769}为{item:3708}充能。这里的雪人只有30-32级，已远低于你的等级。",

	-- Step 13: Alterac Mountains
	-- {npc:246848} Kirin Tor Guard
	["West along the foot of the hills, south of the road: a {npc:246848} (55) walks that road from the north-east down into the traitors' camp."] = "沿山脚、道路以南向西走：有一名{npc:246848}（55级）沿那条路从东北方一直走进叛徒营地。",
	-- {area:279} Dalaran
	["South of the {area:279} crater's camp"] = "{area:279}陨坑营地以南",

	-- Step 14: The Dalaran crater: Prison Break In
	-- {area:279} Dalaran · {quest:544} Prison Break In
	["The {area:279} crater: {quest:544}"] = "{area:279}巨坑：“{quest:544}”",
	-- {area:279} Dalaran · {npc:2411} Ricter · {npc:2412} Alina · {npc:2413} Dermot · {npc:2414} Kegan Darkmar
	-- plural, as words: Kirin Tor Guards = {npc:246848} Kirin Tor Guard · Kirin Tor Enforcers = {npc:276215} Kirin Tor Enforcer
	["From the south, walk up into the camp below the violet dome of {area:279}. {npc:2411}, {npc:2412} and {npc:2413} (33-34) stand together in the camp, {npc:2414} (35) a little west of them; each carries one Bloodstone piece.\nCareful: Kirin Tor Guards (55) attack the Horde on sight, and one of them patrols the road that comes down into the camp from the north-east and walks right up to the traitors. Watch for him, let him walk back up the road, then pull the traitors. Arcane Sentries (55, elite) and Kirin Tor Enforcers (55) stand around the violet dome itself: keep to the southern camp below the rim."] = "从南侧上坡，进入{area:279}紫色穹顶下方的营地。{npc:2411}、{npc:2412}和{npc:2413}（33-34级）站在一起，{npc:2414}（35级）在他们西边不远处，每人身上都有一块血石碎片。\n小心！肯瑞托卫兵（55级）一见部落玩家就会攻击。其中一名会沿东北边的路巡逻下坡，一直走到叛徒身边。盯紧他，等他沿原路走回坡上再拉叛徒。紫色穹顶周围还有奥术哨兵（55级精英）和肯瑞托执法者（55级），只在巨坑边缘下方的南侧营地活动。",
	-- {npc:2411} Ricter
	["{npc:2411}, pulled from the southern camp clear of the dome's Arcane Sentries"] = "在南侧营地把{npc:2411}引出来打，远离穹顶旁的奥术哨兵",
	-- {item:279469} Grimy Key
	["{item:279469}: an object to loot, by the traitors"] = "{item:279469}：在叛徒旁边的可拾取物体中",

	-- Step 16: Tarren Mill: Infiltration
	-- {area:272} Tarren Mill
	["{area:272}: Infiltration"] = "{area:272}：“秘密潜入”",
	-- {item:3601} Syndicate Missive · {npc:2229} Krusk
	["Only if Infiltration was still open: hand the {item:3601} to {npc:2229} inside the inn."] = "如果“秘密潜入”还在任务日志里，就把{item:3601}交给旅店里的{npc:2229}。",
	-- {npc:2229} Krusk
	["{npc:2229}, inside"] = "{npc:2229}：在屋内",

	-- Step 17: Tarren Mill
	-- {area:272} Tarren Mill · {quest:544} Prison Break In · {quest:93680} Key to the City · {quest:503} Gol'dir · {quest:545} Dalaran Patrols · {quest:557} Bracers of Binding
	["Back east along the foothills to {area:272}: hand in {quest:544} and {quest:93680} inside the inn, and take {quest:503}, {quest:545} and {quest:557}."] = "沿山脚向东返回{area:272}，进旅店交“{quest:544}”和“{quest:93680}”，再接“{quest:503}”“{quest:545}”和“{quest:557}”。",
	-- {npc:2229} Krusk
	["{npc:2229}, inside (offered once Infiltration is handed in)"] = "{npc:2229}在旅店里，交完“秘密潜入”后可接",
	-- {npc:2437} Keeper Bel'varil · {quest:556} Stone Tokens
	["{npc:2437}, inside (offered once {quest:556} is handed in)"] = "{npc:2437}在旅店里，交完“{quest:556}”后可接",

	-- Step 19: Gol'dir
	-- {quest:535} Valik · {area:280} Strahnbrad · {npc:2431} Jailor Borhuin · {item:3704} Rusted Iron Key · {quest:503} Gol'dir
	["Head north up the road past {quest:535}'s camp to {area:280}, the Syndicate-held village (35-37). {npc:2431} carries the {item:3704}; {quest:503} sits in a cage in the house on the north side.\nCareful: Stealthed Syndicate spies roam {area:280}, and the buildings hold many Syndicate mobs, mages among them."] = "沿道路向北经过{quest:535}的营地，前往被辛迪加占据的村庄{area:280}（35-37级）。{npc:2431}携带{item:3704}；{quest:503}被关在北侧房屋的笼子里。\n小心：潜行的辛迪加密探在{area:280}游荡，房屋里也有许多辛迪加怪物，包括法师。",
	["Inside"] = "在里面",
	-- {quest:503} Gol'dir
	["Find where {quest:503} is held, on the top floor"] = "到顶层找到关押{quest:503}的地方",
	-- {quest:503} Gol'dir
	["{quest:503}, on the top floor"] = "{quest:503}，位于顶层",
	-- {npc:2229} Krusk · {npc:2423} Lord Aliden Perenolde · {area:1339} Lordamere Lake
	["{npc:2229} will offer {npc:2423} (41, in his manor far up {area:1339}) for this: leave it, he is over your level."] = "{npc:2229}会因此给你击杀{npc:2423}的任务（41级，在{area:1339}远处的庄园里）：别接，他等级高于你。",

	-- Step 20: Old Dalaran Ruins: kill these as you meet them
	-- {area:17707} Old Dalaran Ruins
	["{area:17707}: kill these as you meet them"] = "{area:17707}：沿途遇到就击杀",
	-- {area:280} Strahnbrad · {area:1357} Gallows' Corner · {area:279} Dalaran
	-- plural, as words: Dalaran Summoners = {npc:2358} Dalaran Summoner · Elemental Slaves = {npc:2359} Elemental Slave · Kirin Tor Guards = {npc:246848} Kirin Tor Guard
	["From {area:280} follow the road south-west to {area:1357} and on west to the ruins north of the {area:279} crater, along the lake shore. The Dalaran Summoners lead Elemental Slaves; the bracers drop from the slaves. Careful: Arcane Sentries (55, elite) and Kirin Tor Guards (55) guard the dome itself and attack the Horde: work the ruins' outer edge and don't go up to the dome."] = "从{area:280}沿路向西南前往{area:1357}，再继续向西，沿湖岸前往{area:279}巨坑北面的废墟。达拉然召唤师带着元素奴仆；护腕由奴仆掉落。小心：奥术哨兵（55级，精英）和肯瑞托卫兵（55级）守卫着穹顶本身，并会攻击部落：在废墟外缘活动，不要靠近穹顶。",

	-- Step 21: Flame of Uzel
	-- {area:279} Dalaran · {area:1683} Growless Cave · {item:3708} Helcular's Rod · {object:1770} Flame of Uzel
	-- plural, as words: Giant Yetis = {npc:2251} Giant Yeti
	["East from the {area:279} ruins into the {area:1683} (Mountain and Giant Yetis 32-34, well under you now) to charge {item:3708} at the {object:1770} inside."] = "从{area:279}废墟向东进入{area:1683}，用洞里的{object:1770}为{item:3708}充能。这里的山岭雪人和巨型雪人只有32-34级，已远低于你的等级。",

	-- Step 22: Frostmaw
	-- {area:1683} Growless Cave · {quest:1136} Frostmaw · {npc:3441} Melor Stonehoof · {zone:1456} Thunder Bluff
	["Inside the same {area:1683}: kill {quest:1136} (37) for {npc:3441} in {zone:1456}."] = "仍在{area:1683}内，为{zone:1456}的{npc:3441}击杀{quest:1136}（37级）。",
	-- {item:5811} Frostmaw's Mane · {area:1683} Growless Cave
	["{item:5811}, inside {area:1683}"] = "{item:5811}在{area:1683}内",

	-- Step 23: Back to Tarren Mill
	-- {area:272} Tarren Mill
	["Back to {area:272}"] = "返回{area:272}",
	-- {area:272} Tarren Mill
	["Hearth back to {area:272} (your hearthstone is bound there), or walk back south-east along the road out of Alterac."] = "用炉石返回{area:272}（你的炉石绑定在那里），或沿路向东南走出奥特兰克返回。",

	-- Step 24: Tarren Mill
	-- {area:272} Tarren Mill
	["Hearth back to {area:272}: your hearthstone is bound there."] = "用炉石返回{area:272}：你的炉石绑定在那里。",
	-- {npc:2437} Keeper Bel'varil
	["{npc:2437}, inside"] = "{npc:2437}：在屋内",
	["The magus offers a dungeon errand next: leave it."] = "那位魔导师接下来提供的是一个地下城差事：别接。",

	-- Step 25: Helcular's Grave
	-- {area:272} Tarren Mill · {area:271} Southshore · {object:1767} Helcular's Grave · {area:1057} Thoradin's Wall
	["Head south-west from {area:272} towards the graveyard on the north-east edge of {area:271}. Approach the cemetery wall from the north-east well clear of {area:271}'s level 55 guards, click {object:1767}, and head straight back north-east towards {area:1057}."] = "从{area:272}向西南前往{area:271}东北边的墓地。从东北侧靠近墓地围墙，远离{area:271}的55级卫兵。点击{object:1767}后，立即原路向东北撤回，朝{area:1057}走。",
	-- {object:1767} Helcular's Grave · {area:271} Southshore
	["{object:1767}, north-east edge of {area:271} cemetery"] = "{object:1767}在{area:271}墓地的东北角",

	-- Step 26: Thoradin's Wall
	-- {area:1057} Thoradin's Wall
	["The road east through {area:1057}"] = "向东穿过{area:1057}的道路",

	-- Step 27: Boulderfist camp
	["Boulderfist camp"] = "石拳营地",
	-- {area:272} Tarren Mill · {area:1057} Thoradin's Wall · {area:313} Northfold Manor · {item:213422} Illegible Recipe · {npc:217300} Skonk
	-- plural, as words: Boulderfist Ogres = {npc:2562} Boulderfist Ogre
	["Head east out of {area:272} through {area:1057} and follow the road east. The Boulderfist Ogres and Enforcers (32-34) camp north of the road, south of {area:313}; the Enforcers stay in the cave there. Any Boulderfist ogre can drop an {item:213422} for {npc:217300}: take it if one drops, never farm for it."] = "从{area:272}向东出发，穿过{area:1057}后继续沿路向东。石拳食人魔和石拳执行者（32-34级）扎营在大路以北、{area:313}以南，执行者都在营地的洞里。所有石拳食人魔都有可能掉落{npc:217300}要的{item:213422}，掉了就捡，别专门刷。",
	["Below ground"] = "在地下",

	-- Step 28: The Shards of Myzrael
	-- {object:138492} Shards of Myzrael
	["The {object:138492}"] = "{object:138492}",
	-- {area:321} Hammerfall
	["Follow the road east. The violet shards glow just off the road a short way west of {area:321}."] = "沿路向东。在{area:321}以西不远的路旁，能看到发光的紫色碎片。",

	-- Step 29: Hammerfall
	-- {npc:2851} Urda · {npc:15126} Rutherford Twing · {quest:8263} Defiler's Basic Care Package · {zone:1461} Arathi Basin
	["The orc stronghold at the eastern end of the road. {npc:2851}, the wind rider master, stands by the gate.\n{npc:15126} offers the {quest:8263} only once you are Friendly with the Defilers ({zone:1461}): skip it if he doesn't offer it."] = "道路东端的兽人要塞。双足飞龙管理员 {npc:2851} 站在大门旁。\n只有你在 污染者（{zone:1461}）的声望达到友善，{npc:15126} 才会提供 {quest:8263}：若他没有提供，就跳过。",
	-- {npc:2792} Gor'mul
	["{npc:2792}, by the gate (if not already done)"] = "{npc:2792}在大门旁，之前没做过才接",
	-- {npc:2706} Tor'gan · {area:287} Hillsbrad
	["{npc:2706} (if not already done in {area:287} 29-31)"] = "若在29-31级跑{area:287}路线时没做过，就找{npc:2706}接任务",
	-- {npc:2706} Tor'gan · {quest:672} Raising Spirits
	["{npc:2706} (if {quest:672} is already handed in)"] = "若已交“{quest:672}”，就找{npc:2706}接任务",
	-- {npc:12920} Doctor Gregory Victor · {skill:129} First Aid
	["{npc:12920}, at the south gate. If {npc:12920} offers nothing, another player may be running his {skill:129} quest Triage: he can be busy for a few minutes. Wait, then talk to him again."] = "{npc:12920}在南门。如果{npc:12920}没有提供任何东西，可能是其他玩家正在做他的{skill:129}任务“紧急救护”：他会忙上几分钟。稍等后再和他对话。",

	-- Step 30: Stromgarde quests for a group
	["Stromgarde quests for a group"] = "激流堡组队任务",
	-- {npc:2703} Zengu · {quest:639} Sigil of Strom
	["{npc:2703}'s {quest:639} drops from the elite Syndicate (35-38) in Stromgarde's ruins, the west of the highlands. Great XP if you have a group for it: the route passes Stromgarde on its way to the inner circle."] = "{npc:2703}的{quest:639}由高地西部激流堡废墟中的精英辛迪加（35-38级）掉落。有队伍就很值得做，经验丰厚：这条路线前往内禁锢法阵时会经过激流堡。",

	-- Step 31: Drywhisker Gorge
	["North-east of Hammerfall the Drywhisker kobolds mine the gorge; the Kobolds at the mouth and the Diggers and Surveyors deeper in all drop the Motes of Myzrael.\nCareful: Every kobold type runs off for help when low on health (Kobolds at 30%, Surveyors and Diggers at 15%), which can pull more of them."] = "落锤镇东北面的枯须狗头人在峡谷采矿；洞口的狗头人以及深处的掘地工和勘探员都掉落密斯莱尔的碎片。\n小心：所有类型的狗头人都会在低血量时逃跑求援（狗头人为30%，勘探员和掘地工为15%），可能引来更多敌人。",

	-- Step 32: Iridescent Shards
	-- {object:2701} Iridescent Shards
	["The {object:2701} lie at the far end of the gorge."] = "{object:2701}在峡谷最深处。",

	-- Step 33: The Stone of East Binding
	-- {object:2691} Stone of East Binding
	["The {object:2691}"] = "{object:2691}",
	-- {object:180105} Circle of Binding · {area:321} Hammerfall
	-- plural, as words: Burning Exiles = {npc:2760} Burning Exile · Thundering Exiles = {npc:2762} Thundering Exile · Cresting Exiles = {npc:2761} Cresting Exile
	["Each {object:180105} is a ring of standing stones; the key sits on the stone at its heart. The eastern circle is on the hills north-west of {area:321}.\nCareful: Each center stone is guarded by around three elementals near level 39 that attack together if you click the stone without clearing them: Burning Exiles at West, Thundering Exiles at Outer, Cresting Exiles at East."] = "每个{object:180105}都是一圈竖石；钥匙就在中央的石头上。东部法阵位于{area:321}西北面的山丘上。\n小心：每块中央石头都由约3只接近39级的元素守卫，若不先清怪就点击石头，它们会一起攻击：西部是烈焰流放者，外部是雷霆流放者，东部是水浪流放者。",

	-- Step 34: Witherbark Village
	["South of Hammerfall, the Witherbark trolls hold the village in the hills. Axe Throwers guard the outer huts; the Witch Doctors and Headhunters hold the heart of the village. Careful: All three troll types flee for help at 15% health, which can pull more trolls from the nearby camps."] = "落锤镇南边，枯木巨魔占据山中的村庄。枯木掷斧者守在外围小屋，枯木巫医和枯木猎头者守在村庄深处。小心：这三种巨魔都会在生命值降到15%时逃跑求援，可能引来附近营地的更多巨魔。",

	-- Step 35: Skonk
	-- {item:213422} Illegible Recipe · {npc:217300} Skonk · {area:317} Witherbark Village
	["Only if an {item:213422} dropped from the Boulderfist ogres: {npc:217300} stands on the hill south-west of {area:317} and opens an optional follow-up for the loop ahead."] = "只有从石拳食人魔身上捡到{item:213422}才做这一步。{npc:217300}在{area:317}西南边的山丘上，他给的可选后续任务可以顺路完成。",
	-- {npc:217300} Skonk · {item:213526} Hybrid Haunch · {item:213527} Smuggler's Spice Blend · {area:327} Faldir's Cove
	["{npc:217300}: {item:213526} north of West Binding and {item:213527} at {area:327}"] = "{npc:217300}要的{item:213526}在西禁锢法阵北边，{item:213527}在{area:327}",

	-- Step 36: Skonk: A Quick Grocery Run
	-- {item:213422} Illegible Recipe · {npc:217300} Skonk
	["If you already handed the {item:213422} to {npc:217300}, pick up his optional shopping list for the loop ahead."] = "如果已把{item:213422}交给{npc:217300}，可以接下他收集食材的任务，接下来顺路做。",

	-- Step 37: Highland raptors and Plains Creepers
	-- plural, as words: Plains Creepers = {npc:2563} Plains Creeper
	["Highland raptors and Plains Creepers"] = "高地迅猛龙和平原狼蛛",
	-- {area:321} Hammerfall
	-- plural, as words: Highland Striders = {npc:2559} Highland Strider · Plains Creepers = {npc:2563} Plains Creeper
	["On the way back north, Highland Striders roam the hills all around {area:321} and drop the eyes, and south of it the Plains Creepers (32-33) spin their webs in the grass; they carry the spidersilk."] = "向北返回的路上，高地阔步龙在 {area:321} 周围的山间游荡，会掉落眼球；南侧的平原狼蛛（32-33 级）在草地间结网，会掉落蛛丝。",
	-- {item:278225} Surgical Spidersilk
	-- plural, as words: Plains Creepers = {npc:2563} Plains Creeper
	["{item:278225}, from Plains Creepers"] = "{item:278225}，由平原狼蛛掉落",

	-- Step 38: Hammerfall
	-- {area:321} Hammerfall
	["Back north to {area:321}: the doctor stands at the south gate."] = "向北返回{area:321}：医生站在南门。",
	-- {npc:12920} Doctor Gregory Victor
	["{npc:12920}, at the south gate"] = "{npc:12920}，在南门",
	-- {npc:2706} Tor'gan · {area:313} Northfold Manor
	["{npc:2706}: {area:313} sits right beside the western circle on the loop ahead"] = "{npc:2706}：{area:313}就在接下来要去的西禁锢法阵旁",

	-- Step 39: The Stone of Outer Binding
	-- {object:2690} Stone of Outer Binding
	["The {object:2690}"] = "{object:2690}",
	["Head west; the outer circle stands in the middle of the highlands."] = "向西走；外禁锢法阵位于高地中央。",

	-- Step 40: Circle of West Binding
	-- {area:1057} Thoradin's Wall
	["The western circle is near {area:1057}, north-west of the outer one."] = "西禁锢法阵在{area:1057}附近，位于外禁锢法阵的西北面。",

	-- Step 41: Wild Gryphon
	-- {area:1057} Thoradin's Wall · {npc:2347} Wild Gryphon · {npc:217300} Skonk · {item:213526} Hybrid Haunch
	["Optional: just north of the western circle on the ridge above {area:1057}, kill a {npc:2347} (40) for {npc:217300}'s {item:213526}."] = "可选：在西禁锢法阵以北、{area:1057}上方的山脊上，击杀一只{npc:2347}（40级），取得{npc:217300}要的{item:213526}。",
	-- {item:213526} Hybrid Haunch · {npc:2347} Wild Gryphon
	["{item:213526}, from {npc:2347}"] = "{item:213526}由{npc:2347}掉落",

	-- Step 42: Northfold Manor
	-- {area:313} Northfold Manor · {npc:2706} Tor'gan
	-- plural, as words: Bloodstone Amulets = {item:4495} Bloodstone Amulet
	["Just east of the western circle, Syndicate Highwaymen and Mercenaries (30-33) hold {area:313}: loot ten Bloodstone Amulets for {npc:2706} before heading south to the inner circle."] = "西禁锢法阵东边的{area:313}被辛迪加路霸和辛迪加雇佣兵（30-33级）占据。先为{npc:2706}收集10枚血石护符，再向南前往内禁锢法阵。",
	-- {item:4495} Bloodstone Amulet
	["{item:4495}, from Northfold Manor Syndicate"] = "{item:4495}由诺斯弗德农场的辛迪加成员掉落",

	-- Step 43: The Stone of Inner Binding
	-- {object:2702} Stone of Inner Binding
	["The {object:2702}"] = "{object:2702}",
	-- {area:313} Northfold Manor
	["The inner circle lies south of {area:313}, east of Stromgarde."] = "内禁锢法阵在{area:313}以南、激流堡以东。",
	-- {area:321} Hammerfall
	["The stone's next task needs Fozruk, a level 42 elite who roams west of {area:321}: leave it."] = "石头的下一步任务需要击败弗兹鲁克，一只在{area:321}以西游荡的42级精英：先别做。",

	-- Step 44: Boulderfist Hall
	-- {area:316} Boulderfist Hall
	["South-east to {area:316}: the Brutes camp outside and the Magus stand among them. Pull them one at a time."] = "向东南前往{area:316}。石拳蛮兵在外面扎营，石拳法师混在其中，一次只引一只来打。",

	-- Step 45: Fleshstalker raptors
	["Fleshstalker raptors"] = "猎兽龙",
	-- {area:316} Boulderfist Hall
	-- plural, as words: Highland Fleshstalkers = {npc:2561} Highland Fleshstalker
	["Highland Fleshstalkers (36-37) hunt the southern highlands, a pack north of {area:316} and another on the plain to its west. Pull them one at a time."] = "高地猎兽龙（36-37级）在南部高地狩猎，一群在{area:316}北边，另一群在其西边的平原上。一次拉一只。",

	-- Step 46: Go'shek Farm
	["Go'shek Farm"] = "格沙克农场",
	-- {npc:2733} Apothecary Jorell · {npc:217300} Skonk · {area:321} Hammerfall · {item:278462} Packaged Tonics
	["{npc:2733}'s lab shack stands at Go'shek Farm, north-east of {npc:217300} on the way back to {area:321}; the case of {item:278462} is inside."] = "返回{area:321}途中会经过{npc:217300}东北边的格沙克农场。{npc:2733}用作实验室的小屋就在农场里，装着{item:278462}的箱子在屋内。",

	-- Step 47: Dabyrie's Farmstead
	-- {area:321} Hammerfall · {npc:4480} Kenata Dabyrie · {npc:4481} Marcel Dabyrie · {npc:4479} Fardel Dabyrie · {area:315} Dabyrie's Farmstead · {npc:4486} Genavie Callow · {zone:1458} Undercity
	["Just north of Go'shek Farm along the road back to {area:321}, kill {npc:4480} (35), {npc:4481} (34) and {npc:4479} (33) at {area:315} for {npc:4486} in the {zone:1458}."] = "沿路返回{area:321}时，去格沙克农场北边不远的{area:315}，为{zone:1458}的{npc:4486}击杀{npc:4480}（35级）、{npc:4481}（34级）和{npc:4479}（33级）。",

	-- Step 48: Back to Hammerfall
	-- {area:321} Hammerfall
	["Back to {area:321}"] = "回到{area:321}",
	-- {area:321} Hammerfall · {npc:4486} Genavie Callow · {zone:1458} Undercity
	["Back north-east to {area:321}. Keep the Dabyrie heads for {npc:4486} on your next {zone:1458} stop (40-50/02)."] = "往东北回到{area:321}。留着达比雷一家的头颅，下次去{zone:1458}时再交给{npc:4486}（40-50/02）。",
	-- {npc:2706} Tor'gan · {quest:671} Foul Magics · {area:313} Northfold Manor
	["{npc:2706}: {quest:671} from {area:313}"] = "找{npc:2706}交在{area:313}完成的“{quest:671}”",
	-- {npc:2792} Gor'mul
	["{npc:2792}, by the gate"] = "{npc:2792}，在大门旁",

	-- Step 49: No Honor Among Thieves
	-- {npc:215655} Illari Duskfeather · {object:423569} Dropped Pouch (no name in this language: may be words) · {item:212347} Illari's Key · {object:418855} Illari's Loot Cache (no name in this language: may be words)
	["South-east of Hammerfall on the eastern coast, speak with {npc:215655} (40) by the small farm to fight her for her {object:423569} and {item:212347}, then open {object:418855} right beside her."] = "前往落锤镇东南方的东海岸，在小农场旁和{npc:215655}（40级）对话触发战斗。击败她，从丢下的袋子中取出{item:212347}，再打开旁边的“伊莱丽的战利品箱”。",
	-- {item:212347} Illari's Key · {npc:215655} Illari Duskfeather · {object:423569} Dropped Pouch (no name in this language: may be words)
	["{item:212347}, from {npc:215655}'s {object:423569}"] = "从{npc:215655}的丢下的袋子中取出{item:212347}",

	-- Step 50: Boulderfist quests for a group
	["Boulderfist quests for a group"] = "石拳组队任务",
	-- {npc:2771} Drum Fel · {quest:678} Call to Arms · {npc:2772} Korin Fel · {quest:680} The Real Threat
	["{npc:2771}'s next {quest:678} and {npc:2772}'s {quest:680} are the elite ogres (38-40) in Stromgarde's ogre quarter, on the same group trip as the Sigil."] = "{npc:2771}下一步的{quest:678}和{npc:2772}的{quest:680}，目标都是激流堡食人魔区域内的精英食人魔（38-40级），可与符印任务在同一次组队行程中完成。",
	-- {npc:2772} Korin Fel
	["{npc:2772}, beside him"] = "{npc:2772}，在他旁边",

	-- Step 51: Stromgarde: Sigil of Strom
	-- {quest:639} Sigil of Strom
	["Stromgarde: {quest:639}"] = "激流堡：“{quest:639}”",
	["West of the inner circle, Stromgarde's ruins: the Syndicate hold the east half (the Sigil drops from their Conjurors, Prowlers and Magi)."] = "内禁锢法阵西边就是激流堡废墟。辛迪加占据了废墟东半部，辛迪咒术师、辛迪加潜伏者和辛迪加占星师都会掉落符印。",

	-- Step 52: Stromgarde: Boulderfist
	["Stromgarde: Boulderfist"] = "激流堡：石拳食人魔",
	-- {area:325} Tower of Arathor · {npc:2773} Or'Kalar
	-- plural, as words: Boulderfist Lords = {npc:2571} Boulderfist Lord
	["In Stromgarde's western ogre quarter by the {area:325}: kill Boulderfist Lords and Magi (38-40, elite) and {npc:2773} in one of the roofless houses beside the tower. Skip solo."] = "前往激流堡西部、{area:325}旁的食人魔区。击杀石拳领主和石拳萨满祭司（38-40级精英），再到塔旁一间没有屋顶的房子里击杀{npc:2773}。单人请跳过。",

	-- Step 53: Faldir's Cove
	-- {npc:2766} Lolo the Lookout
	["Head south to the goblins' cove on the southern coast. {npc:2766} keeps watch on the cliff above it."] = "向南前往南部海岸的地精海湾。{npc:2766}在海湾上方的悬崖放哨。",
	-- {npc:2779} Prince Nazjak
	["Deep Sea Salvage and Drowned Sorrows (level 39-41 naga and {npc:2779} around the wrecks) are skipped here so the route stays on-level without grinding."] = "跳过“深海打捞”和“船长的复仇”。沉船周围有39-41级的纳迦和{npc:2779}，跳过这两个任务就能按当前等级继续走，不用额外刷怪练级。",

	-- Step 54: Professor Phizzlethorpe
	["Escort the professor up the hill to the cave above the cove and guard him while he works. Two level 40 water elementals ambush him there, and they are immune to frost. Hold them at the cave mouth, away from him: if the fight happens inside the cave, he joins in instead of working and more elementals keep coming."] = "护送教授上山，前往海湾上方的洞穴，并在他工作时保护他。两只40级水元素会在那里伏击，而且免疫冰霜。将它们挡在洞口，远离教授：如果在洞内战斗，他就会参战而停止工作，水元素也会不断出现。",

	-- Step 56: The Drowned Reef: Elven Gems
	-- {item:4493} Elven Gems · {npc:2779} Prince Nazjak
	["Swim west past the wrecks to the outer western sea floor (17.5,88.7 to 17.0,88.5) to gather ten {item:4493} clear of {npc:2779}'s patrol."] = "向西游过沉船，到西侧外围的海底（17.5,88.7 至 17.0,88.5）收集10颗{item:4493}，避开{npc:2779}的巡逻路线。",
	-- {item:4491} Goggles of Gem Hunting
	["Underwater. Wear the {item:4491} to see the gems on the minimap."] = "",

	-- Step 57: Faldir's Cove
	-- {npc:2487} Fleet Master Seahorn · {area:35} Booty Bay
	["for {npc:2487} in {area:35}, around level 41"] = "交给{area:35}的{npc:2487}，约41级时完成",
	-- {area:880} Thandol Span · {zone:1437} Wetlands · {zone:1418} Badlands
	["The next guide crosses the {area:880} into the {zone:1437} and heads for the {zone:1418}."] = "下一个指南会穿过{area:880}进入{zone:1437}，再前往{zone:1418}。",

	-- Step 58: The Drowned Reef: Smuggler's Spice Blend
	-- {npc:2779} Prince Nazjak · {npc:217300} Skonk · {item:213527} Smuggler's Spice Blend
	["Optional: approach from the western reef edge clear of {npc:2779}'s patrol, then swim down among the sunken wrecks for {npc:217300}'s {item:213527}. Careful: watch your breath while diving in the wrecks."] = "可选：从礁石西缘靠近，避开{npc:2779}的巡逻路线，再潜入沉船之间，取回{npc:217300}要的{item:213527}。小心！在沉船里潜水时注意剩余的呼吸时间。",

	-- Step 59: Skonk: Taste Testing
	-- {area:327} Faldir's Cove · {npc:217300} Skonk · {area:880} Thandol Span
	["Optional: head north-east out of {area:327} to {npc:217300}'s hill to hand in his ingredients and taste his stew before heading south-west to the {area:880}."] = "可选：从{area:327}向东北走，到{npc:217300}所在的山丘上交食材，尝尝他做的炖肉，再向西南前往{area:880}。",

	-- Step 61: Back to Hammerfall: Sigil of Strom
	-- {area:321} Hammerfall · {quest:639} Sigil of Strom
	["Back to {area:321}: {quest:639}"] = "返回{area:321}交“{quest:639}”",
	-- {area:321} Hammerfall · {area:880} Thandol Span
	["Only if you ran Stromgarde with a group: back to {area:321} for its hand-ins, then on to the {area:880}."] = "仅在组队做过激流堡任务时：返回{area:321}交任务，然后前往{area:880}。",

	-- Step 62: Back to Hammerfall: Call to Arms
	-- {area:321} Hammerfall · {quest:679} Call to Arms
	["Back to {area:321}: {quest:679}"] = "返回{area:321}交“{quest:679}”",

	-- Step 63: Back to Hammerfall: The Real Threat
	-- {area:321} Hammerfall · {quest:680} The Real Threat
	["Back to {area:321}: {quest:680}"] = "返回{area:321}交“{quest:680}”",

	-- No longer in the guide (its English changed or it went away): reuse or delete.
	-- ["Back east along the foothills to {area:272}: everything from the first loop is handed in inside the inn."] = "沿山麓向东返回{area:272}：第一轮的任务都在旅店里交还。",
	-- ["Back north-east to {area:321}."] = "向东北返回{area:321}。",
	-- ["Back to {object:3202} for the Lashtail and Gurubashi tablet hand-ins, then grab {quest:95773} and Mosh'Ogg."] = "返回{object:3202}，交完鞭尾迅猛龙和古拉巴什石板的任务，再接“{quest:95773}”和对付莫什奥格食人魔的任务。",
	-- ["Back to {object:3202} to hand in the Mosh'Ogg ogres before heading north-east past Nesingwary's camp to {npc:218230} in the Kurzen Compound."] = "返回{object:3202}交莫什奥格食人魔的任务，再向东北走，经过奈辛瓦里的营地，去库尔森的营地找{npc:218230}。",
	-- ["Bind your Hearthstone at {object:3202} for the loop ahead, take {npc:2464}'s Defense of Grom'gol, and pick up {npc:2519}'s Gurubashi Legends of Old (available now that {quest:629} is turned in)."] = "把炉石绑定在{object:3202}，方便稍后返回。找{npc:2464}接“格罗姆高保卫战”，再找{npc:2519}接“古老的古拉巴什传说”（交完“{quest:629}”后就能接）。",
	-- ["Careful: west of the cove the Daggerspine Raiders and Sorceresses (38-40) stand close together on the shore: pull them one at a time. The two wrecks lie in the shallows off it, the charts and logs inside them; the gems lie on the sea floor around the wrecks.\nCareful: the charts and logs lie deep inside the wrecks: watch your breath bar and come up between them; a water breathing potion makes it easy."] = "小心，小海湾西侧的岸边，刺脊袭击者和刺脊巫师（38-40级）站得很近，一次只拉一只。两艘沉船都在岸外的浅水中，海图和航海日志在船里，宝石在沉船周围的海底。\n小心，海图和航海日志在船舱深处。留意呼吸条，两艘船之间先浮出水面换气，带一瓶水下呼吸药剂会轻松些。",
	-- ["East of Grom'gol, Snapjaw Crocolisks (35-36) line the river below the Mosh'Ogg hills; keep their skins for {npc:2495}."] = "格罗姆高东边，莫什奥格山下的河岸两侧有钳嘴鳄鱼（35-36级）出没。把鳄鱼皮留给{npc:2495}。",
	-- ["East of the river, the Mosh'Ogg ogres (35-37) hold the eastern camp: pull Brutes and Witch Doctors one at a time along the outer eastern and southern edges (38.2,30.1 to 36.7,31.9), well clear of the Carnivorous Weeds further west."] = "河东的营地由莫什奥格食人魔（35-37级）占据。沿营地东侧和南侧外围（38.2,30.1 至 36.7,31.9）把莫什奥格蛮兵和莫什奥格巫医一只只引出来打，远离西边的食肉杂草。",
	-- ["Fly from {area:75} to {area:35} to turn in {quest:1116} to {npc:773} upstairs in the inn, then fly north to {object:3202} for the {zone:1458} zeppelin."] = "从{area:75}飞往{area:35}，到旅店楼上找{npc:773}交“{quest:1116}”，再向北飞往{object:3202}，转乘前往{zone:1458}的飞艇。",
	-- ["Fly to Grom'gol for the {zone:1458} zeppelin"] = "飞往格罗姆高，转乘前往{zone:1458}的飞艇",
	-- ["Fly to {area:35}"] = "飞往{area:35}",
	-- ["Fly to {object:3202}"] = "飞往{object:3202}",
	-- ["Follow the road east to {area:75}: learn its flight path (which saves a walk later) and take {npc:1442}'s errand for {quest:1418} in {area:340} (30-40/06)."] = "沿路向东前往{area:75}，开通飞行点，之后能少跑一段路。找{npc:1442}接“{quest:1418}”，等按37-38级《荒芜之地》指南到{area:340}时再交。",
	-- ["Follow the road north out of {area:272} into the Alterac foothills: {quest:535} waits by the Syndicate camp. He offers his errand only while you carry {npc:2229}'s Infiltration: hand him the stout at once, and his reward is the Syndicate Missive Krusk wants. A missive from the Syndicate here does the same: with one in your bags the guide passes {quest:535}."] = "沿道路从{area:272}向北进入奥特兰克山麓：{quest:535}在辛迪加营地旁等候。只有当你身上有{npc:2229}的渗透任务时，他才会给你差事：立即把烈性黑啤酒交给他，他的奖励就是克鲁斯克要的辛迪加信件。这里辛迪加掉落的信件效果相同：背包里有一封时，指南会跳过{quest:535}。",
	-- ["From the south, walk up into the camp below the violet dome of {area:279}. {npc:2411}, {npc:2412} and {npc:2413} (33-34) stand together in the camp, {npc:2414} (35) a little west of them; each carries one Bloodstone piece. The Shield Guards and Theurgists (31-33) around them drop the Worn Stone Tokens: the ones on the camp's west side are furthest from the Guard's road.\nCareful: Kirin Tor Guards (55) attack the Horde on sight, and one of them patrols the road that comes down into the camp from the north-east and walks right up to the traitors: he has killed many players here. Watch for him, let him walk back up the road, then pull the traitors. Many of the camp's guards stand in linked pairs and others patrol alone. Arcane Sentries (55, elite) and Kirin Tor Enforcers (55) stand around the violet dome itself: keep to the camp below the rim."] = "从南边走上{area:279}紫色穹顶下方的营地。{npc:2411}、{npc:2412}和{npc:2413}（33-34级）一起站在营地里，{npc:2414}（35级）在他们稍西边；每人都带着一块血石碎片。他们周围的盾卫和法术师（31-33级）掉落用旧的石雕：营地西侧的离卫兵的路线最远。\n小心：肯瑞托卫兵（55级）见到部落就会攻击，其中一名沿东北方进入营地的道路巡逻，一直走到叛徒身边：他在这里杀过很多玩家。留意他，等他沿路走回去，再去拉叛徒。营地里许多守卫成对关联站立，其他则独自巡逻。奥术哨兵（55级，精英）和肯瑞托执法者（55级）守在紫色穹顶周围：待在边缘下方的营地里。",
	-- ["Hand in {quest:1393} at his strongbox north of {area:75} on the way back west to the {area:657}."] = "向西返回{area:657}时，顺路在{area:75}北边找到他的保险箱，交“{quest:1393}”。",
	-- ["Hand in {quest:97048} to {npc:218229} on the docks, your Snapjaw skins to {npc:2495} east of the inn, and Kravel's rumor to {npc:773} upstairs in the inn for {quest:1116}, then fly back to {object:3202} for the {zone:1435}."] = "先在码头找{npc:218229}交“{quest:97048}”，再把钳嘴鳄鱼皮交给旅店东边的{npc:2495}。到旅店楼上，把克拉维尔的传闻告诉{npc:773}，接下“{quest:1116}”，然后飞回{object:3202}，准备去{zone:1435}。",
	-- ["Head back east to {area:272}."] = "向东返回{area:272}。",
	-- ["Head back west to the {area:657} for all three hand-ins, then head east along the road to {area:75}."] = "向西返回{area:657}交完这3个任务，再沿路向东前往{area:75}。",
	-- ["Head east across the northern marsh to the {npc:254797} camp around 55.8,29.1: kill Lost One Fishermen (35-36) for {npc:254770}'s {item:258530}, Lost One Hunters and Muckdwellers (36-37) for {npc:254775}, and gather six {quest:1389} from the marsh floor around the camp."] = "向东穿过北部沼泽，前往（55.8,29.1）附近的{npc:254797}营地。击杀失落者渔夫（35-36级），为{npc:254770}找回{item:258530}。同时为{npc:254775}击杀失落者猎人和泥泞失落者（36-37级），并在营地周围的沼泽地上捡齐6块{quest:1389}。",
	-- ["Head east out of {area:272} through {area:1057} and follow the road east. The Boulderfist Ogres and Enforcers (32-34) camp north of the road, south of {area:313}; the Enforcers stay in the cave there."] = "从{area:272}向东出发，穿过{area:1057}后沿路继续向东。石拳食人魔和石拳执行者（32-34级）的营地在路北、{area:313}以南；石拳执行者待在那里的洞穴中。",
	-- ["Head east out of {area:272} through {area:1057} and follow the road east. The Boulderfist Ogres and Enforcers (32-34) camp south of the road, south of {area:313}; the Enforcers stay in the cave there."] = "从{area:272}向东出发，穿过{area:1057}后沿路继续向东。石拳食人魔和石拳执行者（32-34级）的营地在路南、{area:313}以南；石拳执行者待在那里的洞穴中。",
	-- ["Head east out of {area:272} through {area:1057}. The Syndicate hold the walled manor and its farm north of the road; their Highwaymen, Mercenaries and Pathstalkers carry the Bloodstone Amulets.\nCareful: Highwaymen (level 30-31) can be in Sneak, so they may be hidden when you approach."] = "从{area:272}向东穿过{area:1057}。辛迪加占据道路北面的围墙庄园及农场；辛迪加路霸、辛迪加雇佣兵和辛迪加巡路者携带血石护符。\n小心：辛迪加路霸（30-31级）可能处于潜行状态，靠近时未必能看到。",
	-- ["Head east past Nesingwary's camp into the north-east Kurzen Compound: {npc:218230} sits in a cage at 44.2,8.0."] = "向东经过奈辛瓦里的营地，进入东北部的库尔森营地。{npc:218230}被关在（44.2,8.0）的笼子里。",
	-- ["Head north past Valik's camp to {area:280}, the Syndicate-held village (35-37). {npc:2431} carries the {item:3704}; {quest:503} sits in a cage in the house on the north side.\nCareful: Stealthed Syndicate spies roam {area:280}, and the buildings hold many Syndicate mobs, mages among them."] = "向北经过瓦里克的营地，前往被辛迪加占据的村庄{area:280}（35-37级）。{npc:2431}携带{item:3704}；{quest:503}被关在北侧房屋的笼子里。\n小心：潜行的辛迪加密探在{area:280}游荡，房屋里也有许多辛迪加怪物，包括法师。",
	-- ["Head north up the Stranglethorn road into {zone:1431}, follow the road east past {area:42} through {zone:1430} into the {zone:1435}, and dip south of the road (12.9,66.8 to 11.4,57.3) to kill Adolescent and Dreaming Whelps (34-36) for ten Specks of Dream Dust."] = "沿荆棘谷的大路向北进入{zone:1431}，再沿路向东经过{area:42}，穿过{zone:1430}进入{zone:1435}。转到路南侧（12.9,66.8 至 11.4,57.3），击杀翠绿幼龙和睡梦雏龙（34-36级），收集10份梦境之尘。",
	-- ["Head north-east to the {area:657} north-west of the road (24.8,32.6) for {npc:254775}, {npc:254770} and {npc:1776}."] = "向东北前往大路西北侧的{area:657}（24.8,32.6），找{npc:254775}、{npc:254770}和{npc:1776}。",
	-- ["Head north-west from the raptors to the southern edge of Zul'Kunda (22.9,12.1) for the {object:52} tablet, clear of the deeper temple."] = "从迅猛龙出没的地方往西北走，到祖昆达废墟南缘（22.9,12.1）取走“{object:52}”石板，别深入神庙。",
	-- ["Head north-west through the mountains to the Perenolde manor on the northern shore of {area:1339}. {quest:507} (41) waits in a room upstairs: he shields himself, puts you to sleep and heals below half health. {npc:2317} stands beside him."] = "向西北穿过群山，前往{area:1339}北岸的匹瑞诺德庄园。{quest:507}（41级）在楼上一个房间里：他会给自己套盾、使你沉睡，并在生命值低于一半时治疗自己。{npc:2317}站在他旁边。",
	-- ["Hearth back to {area:117} (bound earlier), or head south-west, and fly south to {area:35}."] = "用之前绑定的炉石回{area:117}，也可以往西南走过去，再向南飞往{area:35}。",
	-- ["Just north of {object:3202}: Lashtail Raptors (35-36) hunt the jungle clearings and count for both {npc:715} and {npc:2464}."] = "{object:3202}北边不远的丛林空地上有鞭尾迅猛龙（35-36级）出没。击杀它们同时计入{npc:715}和{npc:2464}的任务进度。",
	-- ["Just north-east in {area:76} (65.3,18.3), free {npc:5391} from his cage and escort him out past the Lost Ones."] = "向东北走一小段，到{area:76}（65.3,18.3）把{npc:5391}从笼子里救出来，护送他穿过失落者的营地。",
	-- ["Kurzen Compound: Fighter's Uniform"] = "库尔森的营地：库尔森斗士制服",
	-- ["Kurzen Compound: {item:216616}"] = "库尔森的营地：{item:216616}",
	-- ["Lashtail Raptors"] = "鞭尾迅猛龙",
	-- ["Loot {npc:218230}'s {item:216617} from the {item:4629} at 49.5,7.8, then bring both back to his cage."] = "从（49.5,7.8）的{item:4629}中取出{npc:218230}要的{item:216617}，再把两件物品都带回关押他的笼子旁。",
	-- ["Lost One Hunters, Muckdwellers, Seers or Riftseekers"] = "失落者猎人、泥泞失落者、失落者先知或失落寻隙者",
	-- ["Mosh'Ogg camp"] = "莫什奥格营地",
	-- ["Nesingwary's camp: {quest:195}"] = "奈辛瓦里营地：“{quest:195}”",
	-- ["Northern swamp: Lost Ones and {quest:1389}"] = "沼泽北部：失落者和{quest:1389}",
	-- ["On along the road east: the Dabyrie farm lies just north of it. {npc:4481} (34) and {npc:4479} (33) Dabyrie walk the farm's western yard among their Laborers and Militia (30-32); {npc:4480} (35) stands at the farm's north-eastern edge."] = "继续沿路向东，达比雷家的农场就在路北不远处。{npc:4481}（34级）和{npc:4479}（33级）在农场西边的院子里走动，周围是达比雷劳工和达比雷民兵（30-32级）。{npc:4480}（35级）在农场东北边缘。",
	-- ["On the way east past Nesingwary's camp, hand in your Lashtail Raptors to {npc:715}."] = "向东经过奈辛瓦里的营地时，找{npc:715}交鞭尾迅猛龙的任务。",
	-- ["Only if {quest:535}'s missive didn't come your way: the Syndicate Footpads and Thieves (32-34) around the camps west of the road carry missives too; about one in three drops one."] = "仅当没能从{quest:535}那里拿到信件时：道路以西营地周围的辛迪加劫匪和盗贼（32-34级）也带着信件，大约三只掉一封。",
	-- ["Perenolde manor"] = "匹瑞诺德庄园",
	-- ["Quick flight to {area:1497} to turn in the Dabyrie heads to {npc:4486} right beside the bat handler while the quest still pays full XP, then fly straight back to {area:321}."] = "趁任务还能拿全额经验，赶紧飞往{area:1497}，把达比雷一家的人头交给蝙蝠管理员身旁的{npc:4486}，然后直接飞回{area:321}。",
	-- ["Snapjaw Crocolisks"] = "钳嘴鳄鱼",
	-- ["South along the lake shore to the ruins around the {area:279} crater. The Dalaran Summoners lead Elemental Slaves; the bracers drop from the slaves. Careful: Arcane Sentries (55, elite) and Kirin Tor Guards (55) guard the dome itself and attack the Horde: work the ruins' outer edge and don't go up to the dome."] = "沿湖岸向南，前往{area:279}巨坑周围的废墟。达拉然召唤师带着元素奴仆；护腕由奴仆掉落。小心：奥术哨兵（55级，精英）和肯瑞托卫兵（55级）守卫着穹顶本身，并会攻击部落：在废墟外缘活动，不要靠近穹顶。",
	-- ["Stromgarde"] = "激流堡",
	-- ["Swim just north-west off the {object:3202} shore: Brinescale Skirmishers (36-38) patrol the outer water around the reef and drop Brinescale Tridents. Stay on the outer northern/western edge, clear of the elite Saltscale murlocs further south-east."] = "从{object:3202}岸边往西北游一小段。盐鳞游击者（36-38级）在礁石外围的水域巡逻，会掉落盐鳞三叉戟。只在礁石北侧和西侧外围活动，避开东南边的精英盐鳞鱼人。",
	-- ["Take the {object:3202} zeppelin from outside {zone:1454} to finish the 35-37 Stranglethorn and {zone:1435} loops on-level before heading north to {zone:1458} and Arathi."] = "在{zone:1454}城外搭乘前往{object:3202}的飞艇，先跑完适合35-37级的荆棘谷和{zone:1435}路线，再北上前往{zone:1458}和阿拉希高地。",
	-- ["Take the {zone:1458} zeppelin from the tower north of {object:3202}."] = "到{object:3202}北边的飞艇塔，搭乘前往{zone:1458}的飞艇。",
	-- ["The Boulderfist Brutes camp outside the ogres' hall south of {area:321}; the Magus stand among them. Pull them one at a time."] = "石拳蛮兵在{area:321}南边食人魔大厅外扎营；石拳法师站在它们中间。一次拉一个。",
	-- ["The Boulderfist Brutes camp outside the ogres' hall, far south-west of {area:321}; the Magus stand among them. Pull them one at a time."] = "石拳蛮兵在{area:321}西南方远处的食人魔大厅外扎营，石拳法师站在它们中间。一次引一个。",
	-- ["The inner circle lies south of the western circle, east of Stromgarde."] = "内部法阵在西部法阵南边、激流堡东边。",
	-- ["The {area:279} crater"] = "{area:279} 巨坑",
	-- ["The {object:1763} poster by the inn"] = "旅店旁的{object:1763}告示",
	-- ["Underwater"] = "在水下",
	-- ["Underwater, outer western sea floor clear of {npc:2779}"] = "潜到西侧外围的海底，远离{npc:2779}",
	-- ["Warriors, Paladins, Rogues, Priests, Mages and Warlocks (not Hunters, Shamans or Druids): {npc:4486} stands beside the flight master. The Dabyrie family's farm lies on the road east through Arathi later in this guide, and your level 40 training brings you back to this flight master from {area:340}: she takes the heads then."] = "战士、圣骑士、潜行者、牧师、法师和术士（猎人、萨满祭司或德鲁伊跳过）找飞行管理员旁的{npc:4486}。按本指南稍后沿路向东穿过阿拉希高地时，会经过达比雷家的农场。到40级从{area:340}回来训练时，会再到这个飞行点，到时把头颅交给她。",
	-- ["West of the cove the Daggerspine Raiders and Sorceresses (38-40) hold the shore: pull them one at a time. The two wrecks lie in the shallows off it, the charts and logs inside them; the gems lie on the sea floor around the wrecks."] = "海湾西边，刺脊袭击者和刺脊巫师（38-40级）占据海岸：一次拉一个。两艘沉船在近海浅水中，海图和日志在船里；宝石在沉船周围的海底。",
	-- ["West of the inner circle, Stromgarde's ruins: the Syndicate hold the east half (the Sigil drops from their Conjurors, Prowlers and Magi), the Boulderfist the west half by the {area:325} ({npc:2773} waits in one of the roofless houses beside it)."] = "内禁锢法阵西面是激流堡废墟：辛迪加占据东半边（符印由他们的辛迪咒术师、辛迪加潜伏者和辛迪加占星师掉落）；石拳食人魔占据{area:325}旁的西半边（{npc:2773}在塔旁一间没有屋顶的房子里）。",
	-- ["West of the inner circle, Stromgarde's ruins: the Syndicate hold the east half (the Sigil drops from their Conjurors, Prowlers and Magi; {npc:2783} is among them), the Boulderfist the west half by the {area:325} ({npc:2773} waits in one of the roofless houses beside it)."] = "内禁锢法阵西面是激流堡废墟：辛迪加占据东半边（符印由他们的辛迪咒术师、辛迪加潜伏者和辛迪加占星师掉落，{npc:2783}也在其中）；石拳食人魔占据{area:325}旁的西半边（{npc:2773}在塔旁一间没有屋顶的房子里）。",
	-- ["Western swamp: {quest:1116}"] = "沼泽西部：“{quest:1116}”",
	-- ["Work the Kurzen Subchiefs and Elites (35-38) along the outer eastern edge of the compound (48.5,4.0 to 48.5,6.5) for {npc:218230}'s {item:216616}, pulling one at a time."] = "沿营地东侧外围（48.5,4.0 至 48.5,6.5）把库尔森副首领和库尔森精英（35-38级）一只只引出来打，为{npc:218230}取得{item:216616}。",
	-- ["Worn Stone Tokens, from the Shield Guards and Theurgists on the camp's west side"] = "用旧的石雕，从营地西侧的盾卫和法术师身上获得",
	-- ["Zeppelin to {object:3202}"] = "乘飞艇前往{object:3202}",
	-- ["{area:321} flight master"] = "{area:321}的飞行管理员",
	-- ["{area:328}: kill these as you meet them"] = "{area:328}：沿途击杀以下目标",
	-- ["{area:35} flight master"] = "{area:35}的飞行管理员",
	-- ["{area:75} flight master"] = "{area:75}的飞行管理员",
	-- ["{item:216616}, from Kurzen Subchiefs and Elites"] = "{item:216616}由库尔森副首领和库尔森精英掉落",
	-- ["{item:216617}, from {object:424002}"] = "从库尔森补给箱中取出{item:216617}",
	-- ["{item:258530}, from Lost One Fishermen"] = "{item:258530}由失落者渔夫掉落",
	-- ["{item:3703}, for {npc:2333}"] = "{item:3703}，交给{npc:2333}",
	-- ["{item:5803}, from Adolescent and Dreaming Whelps"] = "{item:5803}由翠绿幼龙和睡梦雏龙掉落",
	-- ["{item:5830}, from {npc:4480}"] = "{item:5830}由{npc:4480}掉落",
	-- ["{item:5831}, from {npc:4479}"] = "{item:5831}由{npc:4479}掉落",
	-- ["{item:5832}, from {npc:4481}"] = "{item:5832}由{npc:4481}掉落",
	-- ["{npc:12920}, at the south gate. If he won't take the silk, another player may be running Triage: wait a few minutes and talk to him again."] = "{npc:12920}在南门。如果他不收丝绸，可能是其他玩家正在做“紧急救护”：等几分钟再和他对话。",
	-- ["{npc:1442}: {quest:1418}, handed in at {area:340} in 30-40/06"] = "找{npc:1442}接“{quest:1418}”，按37-38级《荒芜之地》指南到{area:340}时交任务",
	-- ["{npc:1776}: {quest:1389}, scattered around the same northern camp"] = "找{npc:1776}接“{quest:1389}”，水晶就散落在北边同一座营地周围",
	-- ["{npc:218229}, {area:35} docks"] = "{npc:218229}在{area:35}的码头上",
	-- ["{npc:218230}, caged in Kurzen Compound"] = "{npc:218230}被关在库尔森营地的笼子里",
	-- ["{npc:218230}: {quest:97048}, for {npc:218229} in {area:35}"] = "找{npc:218230}接“{quest:97048}”，去{area:35}交给{npc:218229}",
	-- ["{npc:2229} waits inside the inn at {area:272}, back south down the road."] = "沿路向南返回{area:272}，{npc:2229}在旅店内。",
	-- ["{npc:2229}, inside the inn"] = "{npc:2229}，在旅店内",
	-- ["{npc:2229}, {npc:2410} and {npc:2437} are inside the inn; {npc:2770} stands outside it."] = "{npc:2229}、{npc:2410}和{npc:2437}在旅店里；{npc:2770}站在旅店外。",
	-- ["{npc:2306} (40) carries the head. He turns up in one spot at a time: the cellar of {area:280}'s inn, or one of the Syndicate tent camps in the uplands north and north-west of the village, which lie on your way to the Perenolde manor. If you already met him while freeing {quest:503}, this step is done."] = "{npc:2306}（40级）身上有需要的头颅。他一次只出现在一处：{area:280}旅店的地窖，或村子北边及西北边高地上的某个辛迪加帐篷营地，前往匹瑞诺德庄园时会经过。如果解救{quest:503}时已经遇到过他，这一步就已完成。",
	-- ["{npc:2464}: Lashtail Raptors"] = "{npc:2464}：击杀鞭尾迅猛龙",
	-- ["{npc:2464}: Mosh'Ogg camp east of {object:3202}"] = "{npc:2464}：前往{object:3202}东边的莫什奥格营地",
	-- ["{npc:2464}: {quest:95773}, Brinescale naga just off the coast"] = "找{npc:2464}接“{quest:95773}”，目标是近海的盐鳞纳迦",
	-- ["{npc:2495}, inside his shop east of the inn"] = "{npc:2495}在自己的店里，店铺就在旅店东边",
	-- ["{npc:2519}: {quest:95748}, in Zul'Kunda"] = "找{npc:2519}接“{quest:95748}”，去祖昆达废墟做",
	-- ["{npc:254770}: {quest:93430}, Lost One Fishermen to the east"] = "找{npc:254770}接“{quest:93430}”，目标是东边的失落者渔夫",
	-- ["{npc:254775}: {quest:93429}, Lost Ones to the east"] = "找{npc:254775}接“{quest:93429}”，目标是东边的失落者",
	-- ["{npc:2706}'s next {quest:671} is {npc:2783}, a level 40 elite warlock in Stromgarde's Syndicate quarter."] = "{npc:2706}下一步的{quest:671}目标是{npc:2783}，她是激流堡辛迪加区域内的一名40级精英术士。",
	-- ["{npc:2733}'s lab shack stands at Go'shek Farm, north-east of the raptors' plain on the way back to {area:321}; the case of {item:278462} is inside."] = "{npc:2733}的实验室小屋在格沙克农场，位于迅猛龙平原东北边，返回{area:321}时会经过；装有{item:278462}的箱子就在屋里。",
	-- ["{npc:2733}'s lab shack stands at Go'shek Farm, south-west of the raptors' plain; the case of {item:278462} is inside."] = "{npc:2733}的实验棚屋在迅猛龙平原西南的Go'shek Farm；{item:278462}的箱子就在里面。",
	-- ["{npc:4486}, beside the flight master"] = "{npc:4486}在飞行管理员旁",
	-- ["{npc:4486}, right beside the bat handler"] = "{npc:4486}就在蝙蝠管理员身旁",
	-- ["{npc:5814}, by the flight master"] = "{npc:5814}在飞行管理员旁边",
	-- ["{npc:773}'s Rumors for Kravel (1117) returns to {area:2240} on the {zone:1446} trip later."] = "{npc:773}的“地精的谣言”（1117）留到之后去{zone:1446}时，顺路回{area:2240}交。",
	-- ["{npc:773}, upstairs in the inn"] = "{npc:773}在旅店楼上",
	-- ["{npc:773}, upstairs in the inn: {quest:1115}"] = "在旅店楼上找{npc:773}交“{quest:1115}”",
	-- ["{npc:773}: {quest:1116}, from whelps in western {zone:1435}"] = "找{npc:773}接“{quest:1116}”，去{zone:1435}西部击杀幼龙收集任务物品",
	-- ["{object:3202} flight master"] = "{object:3202} 的飞行管理员。",
	-- ["{object:52} tablet"] = "“{object:52}”石板",
	-- ["{quest:1389}, around the northern camp"] = "{quest:1389}散落在北边的营地周围",
	-- ["{quest:671} with a group"] = "组队做{quest:671}",
	-- ["{zone:1434} and the {zone:1435} first, then the {zone:1458}, {area:287}, {zone:1416} and {zone:1417}."] = "先去{zone:1434}和{zone:1435}，再依次前往{zone:1458}、{area:287}、{zone:1416}和{zone:1417}。",
}
