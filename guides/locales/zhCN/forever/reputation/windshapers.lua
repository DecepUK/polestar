-- Chinese (simplified) (zhCN): the guide forever/reputation/windshapers (forever/reputation/windshapers.guide).
-- Written by `forge i18n guides sync zhCN`, which keeps every translation (docs/TRANSLATING.md, "Guide texts").
-- Translate the right-hand sides; "" shows the English. Keep each {kind:id} as it is: the game shows its
-- name there in Chinese (simplified) (the English is listed above the line). A name the English has in the plural, as words,
-- may be written with the singular's token from its "plural, as words" line: "Bandidos ({npc:251918})", "{npc:251918} ×8".
-- A token marked "no name in this language" would show in English: write that name in Chinese (simplified) words instead.
-- The comments are rewritten by sync.
return {
	-- Guide
	["Windshapers Reputation"] = "塑风者声望",
	-- {npc:276171} Oura Stormspinner · {area:17045} Skywatcher Plateau · {zone:2521} Zephras Isle
	["Cloth donations at {npc:276171} on {area:17045} and the optional {zone:2521} quest hubs, all paying full reputation at any level in Forever."] = "在{area:17045}找{npc:276171}捐布，也可以去{zone:2521}的几处任务点做任务。无限服不论等级高低都给全额声望。",
	-- {faction:2778} Windshapers
	["Exalted with the {faction:2778} (Horde Skyborne faction)"] = "将{faction:2778}（部落天裔阵营）的声望提升至崇拜",
	-- {faction:2778} Windshapers · {zone:2521} Zephras Isle
	["About 2,500 {faction:2778} reputation from optional {zone:2521} quests (open to all Horde races)"] = "完成{zone:2521}的可选任务可获得约2,500点{faction:2778}声望（所有部落种族均可参与）",

	-- Step 1: Oura Stormspinner, the cloth quartermaster
	-- {npc:276171} Oura Stormspinner
	["{npc:276171}, the cloth quartermaster"] = "布匹军需官{npc:276171}",
	-- {npc:276171} Oura Stormspinner · {faction:2778} Windshapers · {area:17045} Skywatcher Plateau · {zone:1412} Mulgore · {zone:1456} Thunder Bluff · {item:14047} Runecloth · {zone:1454} Orgrimmar · {zone:1458} Undercity · {zone:2521} Zephras Isle
	["{npc:276171} takes cloth for the {faction:2778}; she stands on {area:17045} in northern {zone:1412}, north-west of {zone:1456}. Each first donation of 60 Wool, Silk, Mageweave and {item:14047} pays 150 reputation once; after the {item:14047} one, Additional Runecloth pays 50 for every 20 {item:14047}, as often as you like. The Auction House is the quickest source of cloth. {faction:2778} is not linked to the four classic Horde cities, so {zone:1454}, {zone:1456}, {zone:1458} and Darkspear gains do not spill over to it. Forever pays low-level quests in full at any level, so the optional {zone:2521} hubs after Wool pay full reputation whenever you visit (about 2,500 reputation in all), followed by Silk, Mageweave, {item:14047} and Additional Runecloth to Exalted. Legacy Diplomat adds up to 10% to every gain."] = "{npc:276171}在{zone:1412}北部的{area:17045}，位于{zone:1456}西北方，负责为{faction:2778}收取布料。首次捐献毛料、丝绸、魔纹布和{item:14047}各需60块，每种奖励150点声望，仅限一次。捐完{item:14047}后，可反复交“更多的符文布”，每交20块{item:14047}获得50点声望。备齐布料最快的办法是去拍卖行买。{faction:2778}与部落原有的四个主城阵营不共享声望，提升{zone:1454}、{zone:1456}、{zone:1458}或暗矛巨魔的声望都不会增加这里的声望。无限服做低等级任务也能拿到全额声望。捐完毛料后，可以随时去{zone:2521}做下列可选任务，共约2,500点声望。接着捐丝绸、魔纹布和{item:14047}，再反复交“更多的符文布”直到崇拜。传承天赋“外交家”可使每次获得的声望最多提高10%。",
	-- {item:2592} Wool Cloth · {zone:1440} Ashenvale · {zone:1413} Barrens · {area:287} Hillsbrad
	["{item:2592}: Thistlefur furbolgs in {zone:1440}, or humanoids in the {zone:1413} and {area:287}"] = "{item:2592}：击杀{zone:1440}的蓟皮熊怪，或{zone:1413}和{area:287}的人型生物",

	-- Step 2: Skyboat from Thunder Bluff (optional Zephras Isle hubs)
	-- {zone:1456} Thunder Bluff · {zone:2521} Zephras Isle
	["Skyboat from {zone:1456} (optional {zone:2521} hubs)"] = "从{zone:1456}乘天空飞船出发（可选：{zone:2521}任务点）",
	-- {zone:2521} Zephras Isle · {faction:2778} Windshapers · {area:17045} Skywatcher Plateau · {zone:1456} Thunder Bluff
	["Optional: {zone:2521} is the Skyborne starting island, open to every Horde race, and its quests pay about 2,500 {faction:2778} reputation in full at any level. A skyboat leaves the cliffs south of {area:17045}, north of {zone:1456}, about every five minutes. Skip this step and the hubs below if you prefer to climb with cloth alone."] = "可选：{zone:2521}是天裔的新手岛，所有部落种族都能前往。岛上的任务共奖励约2,500点{faction:2778}声望，任何等级都能拿全。天空飞船约每5分钟出发一班，乘船点在{zone:1456}以北、{area:17045}南侧的悬崖上。只想靠捐布冲声望的话，跳过这一步和下方的任务点即可。",
	-- {zone:2521} Zephras Isle
	["Skyboat to {zone:2521}"] = "乘天空飞船前往{zone:2521}",

	-- Step 3: Thendal Grove
	-- {zone:2521} Zephras Isle · {faction:2778} Windshapers · {npc:251362} Ailee Farheart · {npc:251361} Rorian the Dayseeker · {npc:251368} Elatrell Featherlight
	["Optional: the north end of {zone:2521}, about 550 {faction:2778} reputation in 25 minutes. {npc:251362}, {npc:251361} and {npc:251368} stand in the grove. Forever pays these low-level quests in full at any level. Skip this step to skip the hub."] = "可选：在{zone:2521}北端花约25分钟，可获得约550点{faction:2778}声望。{npc:251362}、{npc:251361}和{npc:251368}都在林地里。无限服做这些低等级任务时，不论你多少级都能拿到全额声望。跳过这一步，指南就会略过这里的所有任务。",
	-- {npc:257554} Halaan Hawk-Eye
	["{npc:257554}, top of the watchtower: +10"] = "{npc:257554}在瞭望塔顶，声望+10",
	-- {npc:257554} Halaan Hawk-Eye
	["Listen to {npc:257554}"] = "聆听{npc:257554}",

	-- Step 4: Thendal Grove: meadow and windstones
	-- {area:16622} Thendal Grove
	["{area:16622}: meadow and windstones"] = "{area:16622}：草地与风石",
	-- {npc:250873} Juvenile Vuldren · {npc:249363} Yala Windwatcher · {npc:251143} Roiling Winds
	-- plural, as words: Al'Aketh Converts = {npc:251160} Al'Aketh Convert
	["{npc:250873} and Pesky Cirrusflies roam south-east of the grove; {npc:249363} stands east of it, with {npc:251143} and Al'Aketh Converts just north of her."] = "{npc:250873}和烦人的卷云蝇在林地东南边出没。{npc:249363}站在林地东边，{npc:251143}和奥拉凯斯信徒就在她北边不远处。",
	-- plural, as words: Raw Windstones = {object:613286} Raw Windstone
	["Raw Windstones, south of the grove"] = "原始风石在林地南边",

	-- Step 5: Thendal Grove: the Ursera den and Hanaa Nightwind
	-- {area:16622} Thendal Grove · {npc:252095} Hanaa Nightwind
	["{area:16622}: the Ursera den and {npc:252095}"] = "{area:16622}：乌萨拉巢穴和{npc:252095}",
	-- {npc:251115} Urs'anah · {npc:252095} Hanaa Nightwind · {area:16624} Shen'dar Village
	["The Ursera den lies west of the grove; {npc:251115} waits at the back. {npc:252095} camps south-west on the road to {area:16624}, with the Al'Aketh thugs just beyond her."] = "乌萨拉巢穴在林地西边，{npc:251115}在巢穴深处等你。往西南走，{npc:252095}在通往{area:16624}的路旁扎营，再往前走一点就是奥拉凯斯暴徒。",
	-- {npc:251523} Constable Aonda · {area:16624} Shen'dar Village
	["to {npc:251523} in {area:16624}"] = "交给{area:16624}的{npc:251523}",

	-- Step 7: Shen'dar Village
	-- {zone:2521} Zephras Isle · {faction:2778} Windshapers · {npc:251523} Constable Aonda · {npc:251902} Illaya Amberwind · {area:16624} Shen'dar Village
	["Optional: central {zone:2521}, about 850 {faction:2778} reputation in 30 minutes. {npc:251523} and {npc:251902} stand in the middle of {area:16624}. Forever pays these quests in full at any level. Skip this step to skip the hub."] = "可选：在{zone:2521}中部花约30分钟，可获得约850点{faction:2778}声望。{npc:251523}和{npc:251902}都在{area:16624}中央。在无限服，无论多少级来做这些任务，都能拿到全额声望。跳过这一步，指南就会略过这里的所有任务。",
	-- {quest:93318} WANTED: Vulgara the Insatiable
	["Bounty Board: {quest:93318}, +50"] = "在悬赏板接“{quest:93318}”，声望+50",

	-- Step 8: Shen'dar Highlands: bandits and wildlife
	-- {area:16623} Shen'dar Highlands
	["{area:16623}: bandits and wildlife"] = "{area:16623}：强盗与野兽",
	-- plural, as words: Prideclaws = {npc:251245} Prideclaw · High Order Apprentices = {npc:257521} High Order Apprentice · Highlands Bandits = {npc:251918} Highlands Bandit
	["Galestriders and Prideclaws roam around the village; High Order Apprentices and Highlands Bandits camp north-east of it (Badwind Bennic at the far end)."] = "疾风陆行鸟和傲爪在村子周围出没。高阶会学徒和高地强盗在村子东北边扎营，“恶风”本尼克就在营地最深处。",

	-- Step 9: Falaath Village and the Western Watch
	-- {quest:92529} Falaath Village
	["{quest:92529} and the Western Watch"] = "{quest:92529}和西部瞭望塔",
	-- {npc:257065} Missionary Jasaan · {quest:92529} Falaath Village · {npc:252155} Peacekeeper Vaaniel
	["{npc:257065} waits at the edge of {quest:92529}, south of Shen'dar; {npc:252155} holds the watchtower south-west of it. Hippogryph nests sit on the western cliffs."] = "{quest:92529}在申达尔村南边，{npc:257065}就在村边等你。{npc:252155}驻守在该村西南边的瞭望塔。角鹰兽的巢在西边的悬崖上。",
	["Search the wardrobe"] = "搜查衣柜",
	-- {item:257942} Vulgara's Head
	["{item:257942}, south of village"] = "{item:257942}在村子南边",

	-- Step 10: Shen'dar Village: hand in and Fendaal
	-- {area:16624} Shen'dar Village
	["{area:16624}: hand in and Fendaal"] = "{area:16624}：交任务，去找芬达尔",
	-- {area:16624} Shen'dar Village · {npc:273017} Fendaal Windstone · {area:16638} Valanaar
	["Hand everything in at {area:16624}, then meet {npc:273017} on the road south-east to {area:16638}."] = "在{area:16624}交完所有任务，再沿路向东南前往{area:16638}，途中与{npc:273017}会合。",

	-- Step 11: Valanaar: Shen'dar hand-ins
	-- {area:16638} Valanaar
	["{area:16638}: Shen'dar hand-ins"] = "{area:16638}：交任务（来自申达尔村）",
	-- {npc:252476} Talaanis Shadowsong
	["{npc:252476}, upstairs"] = "{npc:252476}：在楼上",
	-- {npc:252383} Valennia Stormfist
	["{npc:252383}, upstairs"] = "{npc:252383}：在楼上",

	-- Step 12: Valanaar and the Windshapers chain
	-- {area:16638} Valanaar · {faction:2778} Windshapers
	["{area:16638} and the {faction:2778} chain"] = "{area:16638}和{faction:2778}系列任务",
	-- {area:16638} Valanaar · {area:16626} Gustberry Lowlands · {area:16629} Shrine of Akir · {faction:2778} Windshapers · {area:16624} Shen'dar Village · {quest:92579} To Valanaar
	["Optional: {area:16638}, the {area:16626} and the {area:16629}, about 1,150 {faction:2778} reputation in 35 minutes. Continues from {area:16624}'s {quest:92579} (92579). Skip this step to skip the hub."] = "可选：在{area:16638}、{area:16626}和{area:16629}花约35分钟，可获得约1,150点{faction:2778}声望。接着做你在{area:16624}接到的“{quest:92579}”（92579）的后续任务。跳过这一步，指南就会略过这里的所有任务。",
	-- {npc:251968} Ayessa Dawnsinger
	["talk to {npc:251968}"] = "与{npc:251968}交谈",

	-- Step 13: The Broken Construct and Belathaan Brightwish
	-- {quest:93735} The Broken Construct · {npc:256247} Belathaan Brightwish
	["{quest:93735} and {npc:256247}"] = "“{quest:93735}”和{npc:256247}",
	-- {npc:256083} Riaani Nightwind · {area:16638} Valanaar · {item:260880} Air Construct Core · {item:260881} Crystallized Lightning · {item:260883} Enchanted Gyrozephyr · {area:16625} Windsong Lake · {npc:256247} Belathaan Brightwish
	["{npc:256083} stands north-west of {area:16638}: collect the {item:260880} in the lowlands, {item:260881} in the cave north-west of {npc:256083} and the {item:260883} underwater near {area:16625}. {npc:256247} waits on the road north of {area:16638}."] = "{npc:256083}在{area:16638}西北边。去低地收集{item:260880}，在{npc:256083}西北边的山洞里取得{item:260881}，再潜入{area:16625}附近的水下取得{item:260883}。{npc:256247}在{area:16638}北边的路上等你。",
	-- {npc:256083} Riaani Nightwind
	["Listen to {npc:256083}"] = "听{npc:256083}说话",

	-- Step 14: Eastern Watchtower and the Turncoat
	["Eastern Watchtower and the Turncoat"] = "东部瞭望塔与叛徒",
	-- {npc:252378} Yorana Windyreed · {area:16638} Valanaar · {npc:273017} Fendaal Windstone
	["{npc:252378} holds the watchtower north of {area:16638}; the Al'Aketh camp sits just west of it. The dead cultist lies in the secluded house north-west of {area:16638}, just past {npc:273017}."] = "{npc:252378}驻守在{area:16638}北边的瞭望塔，奥拉凯斯营地就在塔的西边。死去的教徒躺在{area:16638}西北边的一间偏僻小屋里，经过{npc:273017}再走几步就到。",
	["Windstone Charms"] = "奥拉凯斯风石护符",
	["Search the dead cultist"] = "搜查死去的邪教徒",

	-- Step 15: Desperate Times and the Shrine of Akir
	-- {quest:92640} Desperate Times · {area:16629} Shrine of Akir
	["{quest:92640} and the {area:16629}"] = "“{quest:92640}”和{area:16629}",
	-- {quest:92640} Desperate Times · {npc:251968} Ayessa Dawnsinger · {npc:252475} Elaadrin Evengale · {area:16625} Windsong Lake · {quest:93736} Unwelcome Spirits · {area:16630} Rohashi Spires
	-- plural, as words: Wind Hollows = {npc:251676} Wind Hollow · Wind Hollow Essences = {item:262357} Wind Hollow Essence
	["For {quest:92640}, speak to both {npc:251968} and {npc:252475} ({npc:252475}'s name is red, but he still speaks with you). Wind Hollows east of {area:16625} drop the Wind Hollow Essences for {quest:93736}. Take the Portal to {area:16630} inside the inner sanctum to confront Lorthuna."] = "做“{quest:92640}”时，要分别与{npc:251968}和{npc:252475}交谈。虽然{npc:252475}是红名，仍然可以和他对话。击杀{area:16625}东边的空洞风灵，收集“{quest:93736}”所需的空洞风灵精华。进入内殿，通过传送门前往{area:16630}，直面洛苏娜。",
	["Meet Valennia at the gate"] = "在大门与瓦伦妮亚会合",
	-- {npc:252383} Valennia Stormfist
	["{npc:252383}, inside the sanctum"] = "{npc:252383}在圣殿内",
	-- {area:16630} Rohashi Spires
	["Portal to {area:16630}"] = "传送至{area:16630}",
	-- {npc:251968} Ayessa Dawnsinger · {area:16638} Valanaar
	["{npc:251968}, back in {area:16638}"] = "返回{area:16638}找{npc:251968}",

	-- Step 16: A Donation of Silk
	-- {npc:276171} Oura Stormspinner · {area:17045} Skywatcher Plateau · {zone:1412} Mulgore · {area:16638} Valanaar · {zone:2521} Zephras Isle · {item:4306} Silk Cloth · {area:287} Hillsbrad · {zone:1440} Ashenvale
	["Return to {npc:276171} on {area:17045} in northern {zone:1412} (take the skycutter from the south-west dock in {area:16638} if you are on {zone:2521}). {item:4306} drops from humanoids level 23 to 40: Syndicate in {area:287} and Alterac, Stranglethorn's trolls, Dustwallow and {zone:1440} humanoids."] = "返回{zone:1412}北部的{area:17045}找{npc:276171}。如果还在{zone:2521}，就从{area:16638}西南边的码头乘天空快船返回。23-40级的人型生物会掉落{item:4306}，可以打{area:287}和奥特兰克的辛迪加成员、荆棘谷的巨魔，或尘泥沼泽和{zone:1440}的人型生物。",

	-- Step 17: A Donation of Mageweave
	-- {item:4338} Mageweave Cloth · {zone:1448} Felwood · {zone:1446} Tanaris · {zone:1444} Feralas
	["{item:4338} drops from humanoids level 35 to 50: Jadefire satyrs in southern {zone:1448}, Dunemaul ogres in {zone:1446}, Gordunni ogres in {zone:1444}."] = "35-50级的人型生物会掉落{item:4338}，可以打{zone:1448}南部的碧火萨特、{zone:1446}的砂槌食人魔或{zone:1444}的戈杜尼食人魔。",

	-- Step 18: A Donation of Runecloth
	["A Donation of Runecloth"] = "捐献符文布",
	-- {item:14047} Runecloth · {area:2577} Dire Maul · {zone:1451} Silithus
	["{item:14047} drops from humanoids level 50 and up: Scarlet Crusade and Scourge cultists in the Plaguelands, Gordok ogres outside {area:2577}, Twilight camps in {zone:1451}. Keep any {item:14047} past the first 60 for Additional Runecloth."] = "50级及以上的人型生物会掉落{item:14047}，可以打瘟疫之地的血色十字军和天灾教徒、{area:2577}外的戈多克食人魔或{zone:1451}暮光营地里的敌人。首次捐献60块后，多余的{item:14047}留着交“更多的符文布”。",
	-- {npc:276171} Oura Stormspinner
	["{npc:276171}: A Donation of Runecloth, +150"] = "找{npc:276171}交“捐献符文布”，声望+150",

	-- Step 19: Additional Runecloth to Honored
	-- {item:14047} Runecloth
	["Additional {item:14047} to Honored"] = "反复交“更多的{item:14047}”直到尊敬",
	-- {item:14047} Runecloth · {zone:2521} Zephras Isle
	["Additional {item:14047}: 50 reputation for 20 {item:14047}, as often as you like. Horde Skyborne start at Friendly 100 of 6,000, so after the four first donations (600) Honored is 5,300 away: 106 turn-ins, 2,120 {item:14047} (minus your {zone:2521} quests). Orc, Undead, Tauren and Troll characters start at Neutral 0: after the four donations Friendly is 2,400 away (48 turn-ins, 960 {item:14047}) and Honored is 8,400 away (168 turn-ins, 3,360 {item:14047}); doing the optional {zone:2521} hubs above takes about 50 turn-ins (1,000 {item:14047}) off. Hand in all your {item:14047} at once."] = "“更多的{item:14047}”可无限重复，每交20块{item:14047}获得50点声望。部落天裔的初始声望为友善100/6,000。首次捐完四种布（共600点）后，距尊敬还差5,300点，需再交106次，共2,120块{item:14047}。在{zone:2521}做任务获得的声望可从中扣除。兽人、亡灵、牛头人和巨魔的初始声望为中立0点。首次捐完四种布后，距友善还差2,400点（48次，共960块{item:14047}），距尊敬还差8,400点（共168次，3,360块{item:14047}）。做完上面{zone:2521}的可选任务，约可少交50次，省下1,000块{item:14047}。把身上的{item:14047}一次交完即可。",
	-- {npc:276171} Oura Stormspinner · {item:14047} Runecloth
	["{npc:276171}: Additional {item:14047}, +50"] = "找{npc:276171}交“更多的{item:14047}”，声望+50",

	-- Step 20: Additional Runecloth to Revered
	-- {item:14047} Runecloth
	["Additional {item:14047} to Revered"] = "反复交“更多的{item:14047}”直到崇敬",
	-- {item:14047} Runecloth
	["Honored to Revered is 12,000 reputation: 240 turn-ins, 4,800 {item:14047}."] = "从尊敬到崇敬需要12,000点声望，需交240次，共4,800块{item:14047}。",

	-- Step 21: Additional Runecloth to Exalted
	-- {item:14047} Runecloth
	["Additional {item:14047} to Exalted"] = "反复交“更多的{item:14047}”直到崇拜",
	-- {item:14047} Runecloth · {npc:265756} Genn Fairweather · {area:17684} Fairweather Stables · {area:16638} Valanaar · {zone:2521} Zephras Isle
	["Revered to Exalted is 21,000 reputation: 420 turn-ins, 8,400 {item:14047}. {npc:265756} at the {area:17684} in {area:16638} on {zone:2521} sells Galestriders (20g) and Swift Galestriders (200g); see the Galestrider and Swift Galestrider guides for riding requirements."] = "从崇敬到崇拜需要21,000点声望，需交420次，共8,400块{item:14047}。在{zone:2521}的{area:16638}，去{area:17684}找{npc:265756}，可购买疾风陆行鸟（20金币）和迅捷疾风陆行鸟（200金币）。骑乘要求见《疾风陆行鸟》和《迅捷疾风陆行鸟》指南。",
}
