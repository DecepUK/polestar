-- Chinese (simplified) (zhCN): the guide forever/reputation/high-order (forever/reputation/high-order.guide).
-- Written by `forge i18n guides sync zhCN`, which keeps every translation (docs/TRANSLATING.md, "Guide texts").
-- Translate the right-hand sides; "" shows the English. Keep each {kind:id} as it is: the game shows its
-- name there in Chinese (simplified) (the English is listed above the line). A name the English has in the plural, as words,
-- may be written with the singular's token from its "plural, as words" line: "Bandidos ({npc:251918})", "{npc:251918} ×8".
-- A token marked "no name in this language" would show in English: write that name in Chinese (simplified) words instead.
-- The comments are rewritten by sync.
return {
	-- Guide
	["High Order Reputation"] = "高阶会声望",
	-- {npc:276170} Belanaa Windveil · {area:279} Dalaran · {zone:2521} Zephras Isle
	["Cloth donations at {npc:276170} outside {area:279} and the optional {zone:2521} quest hubs, all paying full reputation at any level in Forever."] = "在{area:279}城外找{npc:276170}捐布，也可以去{zone:2521}的几处任务点做任务。无限服不论等级高低都给全额声望。",
	-- {faction:2779} High Order
	["Exalted with the {faction:2779} (Alliance Skyborne faction)"] = "将{faction:2779}（联盟天裔阵营）的声望提升至崇拜",
	-- {faction:2779} High Order · {zone:2521} Zephras Isle
	["About 2,500 {faction:2779} reputation from optional {zone:2521} quests (open to all Alliance races)"] = "完成{zone:2521}的可选任务可获得约2,500点{faction:2779}声望（所有联盟种族均可参与）",

	-- Step 1: Belanaa Windveil, the cloth quartermaster
	-- {npc:276170} Belanaa Windveil
	["{npc:276170}, the cloth quartermaster"] = "布匹军需官{npc:276170}",
	-- {npc:276170} Belanaa Windveil · {faction:2779} High Order · {area:279} Dalaran · {zone:1416} Alterac Mountains · {item:14047} Runecloth · {quest:99195} Additional Runecloth · {zone:1453} Stormwind · {zone:1455} Ironforge · {zone:1457} Darnassus · {area:133} Gnomeregan · {zone:2521} Zephras Isle
	["{npc:276170} takes cloth for the {faction:2779}; she stands outside {area:279} in the {zone:1416}, beside the Sky Enclave. Each first donation of 60 Wool, Silk, Mageweave and {item:14047} pays 150 reputation once; after the {item:14047} one, {quest:99195} pays 50 for every 20 {item:14047}, as often as you like. The Auction House is the quickest source of cloth. {faction:2779} is not linked to the four classic Alliance cities, so {zone:1453}, {zone:1455}, {zone:1457} and {area:133} gains do not spill over to it. Forever pays low-level quests in full at any level, so the optional {zone:2521} hubs after Wool pay full reputation whenever you visit (about 2,500 reputation in all), followed by Silk, Mageweave, {item:14047} and {quest:99195} to Exalted. Legacy Diplomat adds up to 10% to every gain."] = "{npc:276170}在{zone:1416}的{area:279}城外、苍穹领地旁，负责为{faction:2779}收取布料。首次捐献毛料、丝绸、魔纹布和{item:14047}各需60块，每种奖励150点声望，仅限一次。捐完{item:14047}后，可反复交“{quest:99195}”，每交20块{item:14047}获得50点声望。备齐布料最快的办法是去拍卖行买。{faction:2779}与联盟原有的四座主城不共享声望，提升{zone:1453}、{zone:1455}、{zone:1457}或{area:133}的声望都不会增加这里的声望。无限服做低等级任务也能拿到全额声望。捐完毛料后，可以随时去{zone:2521}做下列可选任务，共约2,500点声望。接着捐丝绸、魔纹布和{item:14047}，再反复交“{quest:99195}”直到崇拜。传承天赋“外交家”可使每次获得的声望最多提高10%。",
	-- {item:2592} Wool Cloth · {zone:1436} Westfall · {zone:1432} Loch Modan
	["{item:2592}: Defias, gnolls and kobolds in {zone:1436}, Redridge and {zone:1432}"] = "{item:2592}：在{zone:1436}、赤脊山和{zone:1432}击杀迪菲亚成员、豺狼人和狗头人",

	-- Step 2: Skyboat from Dalaran (optional Zephras Isle hubs)
	-- {area:279} Dalaran · {zone:2521} Zephras Isle
	["Skyboat from {area:279} (optional {zone:2521} hubs)"] = "从{area:279}乘天空飞船出发（可选：{zone:2521}任务点）",
	-- {zone:2521} Zephras Isle · {faction:2779} High Order · {area:279} Dalaran
	["Optional: {zone:2521} is the Skyborne starting island, open to every Alliance race, and its quests pay about 2,500 {faction:2779} reputation in full at any level. A skyboat leaves the north side of {area:279} about every five minutes. Skip this step and the hubs below if you prefer to climb with cloth alone."] = "可选：{zone:2521}是天裔的新手岛，所有联盟种族都能前往。岛上的任务共奖励约2,500点{faction:2779}声望，任何等级都能拿全。天空飞船约每5分钟从{area:279}北侧出发一班。只想靠捐布冲声望的话，跳过这一步和下方的任务点即可。",
	-- {zone:2521} Zephras Isle
	["Skyboat to {zone:2521}"] = "乘天空飞船前往{zone:2521}",

	-- Step 3: Thendal Grove
	-- {zone:2521} Zephras Isle · {faction:2779} High Order · {npc:251362} Ailee Farheart · {npc:251361} Rorian the Dayseeker · {npc:251368} Elatrell Featherlight
	["Optional: the north end of {zone:2521}, about 550 {faction:2779} reputation in 25 minutes. {npc:251362}, {npc:251361} and {npc:251368} stand in the grove. Forever pays these low-level quests in full at any level. Skip this step to skip the hub."] = "可选：在{zone:2521}北端花约25分钟，可获得约550点{faction:2779}声望。{npc:251362}、{npc:251361}和{npc:251368}都在林地里。无限服做这些低等级任务时，不论你多少级都能拿到全额声望。跳过这一步，指南就会略过这里的所有任务。",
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
	-- {zone:2521} Zephras Isle · {faction:2779} High Order · {npc:251523} Constable Aonda · {npc:251903} Rathiril Sunlance · {area:16624} Shen'dar Village
	["Optional: central {zone:2521}, about 800 {faction:2779} reputation in 30 minutes. {npc:251523} and {npc:251903} stand in the middle of {area:16624}. Forever pays these quests in full at any level. Skip this step to skip the hub."] = "可选：在{zone:2521}中部花约30分钟，可获得约800点{faction:2779}声望。{npc:251523}和{npc:251903}都在{area:16624}中央。在无限服，无论多少级来做这些任务，都能拿到全额声望。跳过这一步，指南就会略过这里的所有任务。",
	-- {quest:93318} WANTED: Vulgara the Insatiable
	["Bounty Board: {quest:93318}, +50"] = "在悬赏板接“{quest:93318}”，声望+50",

	-- Step 8: Shen'dar Highlands: bandits and wildlife
	-- {area:16623} Shen'dar Highlands
	["{area:16623}: bandits and wildlife"] = "{area:16623}：强盗与野兽",
	-- plural, as words: Prideclaws = {npc:251245} Prideclaw · Highlands Bandits = {npc:251918} Highlands Bandit
	["Galestriders and Prideclaws roam around the village; the Highlands Bandits camp north-east of it (Badwind Bennic at the far end)."] = "疾风陆行鸟和傲爪在村子周围出没。高地强盗在村子东北边扎营，“恶风”本尼克就在营地最深处。",

	-- Step 9: Falaath Village and the Western Watch
	-- {quest:92529} Falaath Village
	["{quest:92529} and the Western Watch"] = "{quest:92529}和西部瞭望塔",
	-- {npc:257065} Missionary Jasaan · {quest:92529} Falaath Village · {npc:252155} Peacekeeper Vaaniel
	["{npc:257065} waits at the edge of {quest:92529}, south of Shen'dar; {npc:252155} holds the watchtower south-west of it. Hippogryph nests sit on the western cliffs and Novice Seers practise west of Shen'dar."] = "{quest:92529}在申达尔村南边，{npc:257065}就在村边等你。{npc:252155}驻守在该村西南边的瞭望塔。角鹰兽的巢在西边的悬崖上，塑风者见习先知在申达尔村西边练习。",
	["Search the wardrobe"] = "搜查衣柜",
	-- {item:257942} Vulgara's Head
	["{item:257942}, south-west of village"] = "{item:257942}在村子西南边",
	["Novice Seers"] = "塑风者见习先知",

	-- Step 10: Shen'dar Village: hand in and Fendaal
	-- {area:16624} Shen'dar Village
	["{area:16624}: hand in and Fendaal"] = "{area:16624}：交任务，去找芬达尔",
	-- {area:16624} Shen'dar Village · {npc:273017} Fendaal Windstone · {area:16638} Valanaar
	["Hand everything in at {area:16624}, then meet {npc:273017} on the road south-east to {area:16638}."] = "在{area:16624}交完所有任务，再沿路向东南前往{area:16638}，途中与{npc:273017}会合。",
	-- {npc:252383} Valennia Stormfist · {area:16638} Valanaar
	["to {npc:252383} in {area:16638}"] = "交给{area:16638}的{npc:252383}",

	-- Step 11: Valanaar: Shen'dar hand-ins
	-- {area:16638} Valanaar
	["{area:16638}: Shen'dar hand-ins"] = "{area:16638}：交任务（来自申达尔村）",
	-- {npc:252476} Talaanis Shadowsong
	["{npc:252476}, upstairs"] = "{npc:252476}：在楼上",
	-- {npc:252383} Valennia Stormfist
	["{npc:252383}, upstairs"] = "{npc:252383}：在楼上",

	-- Step 12: Valanaar and the High Order chain
	-- {area:16638} Valanaar · {faction:2779} High Order
	["{area:16638} and the {faction:2779} chain"] = "{area:16638}和{faction:2779}系列任务",
	-- {area:16638} Valanaar · {area:16626} Gustberry Lowlands · {area:16629} Shrine of Akir · {faction:2779} High Order · {area:16624} Shen'dar Village · {quest:92701} To Valanaar
	["Optional: {area:16638}, the {area:16626} and the {area:16629}, about 1,150 {faction:2779} reputation in 35 minutes. Continues from {area:16624}'s {quest:92701} (92701). Skip this step to skip the hub."] = "可选：在{area:16638}、{area:16626}和{area:16629}花约35分钟，可获得约1,150点{faction:2779}声望。接着做你在{area:16624}接到的“{quest:92701}”（92701）的后续任务。跳过这一步，指南就会略过这里的所有任务。",

	-- Step 13: The Missing Scholar
	-- {area:16638} Valanaar · {object:581822} Bloodstained Satchel
	["Follow the path west of {area:16638} to the {object:581822}, then north-west to Fillion's camp."] = "沿{area:16638}西边的小路前往{object:581822}所在处，再向西北前往菲里昂的营地。",
	-- {npc:253002} Fillion Flamebreeze · {area:16638} Valanaar
	["{npc:253002}, back in {area:16638}"] = "返回{area:16638}找{npc:253002}",

	-- Step 14: Catching Wind
	-- {npc:252475} Elaadrin Evengale · {area:16638} Valanaar
	-- plural, as words: Windstone Formations = {object:697118} Windstone Formation
	["Report back to {npc:252475} in {area:16638}, then click the Windstone Formations north-west of town."] = "返回{area:16638}向{npc:252475}复命，再去点击镇子西北边的风石阵。",
	-- plural, as words: Windstone Formations = {object:697118} Windstone Formation
	["Windstone Formations"] = "风石阵",

	-- Step 15: Eastern Watchtower and the Turncoat
	["Eastern Watchtower and the Turncoat"] = "东部瞭望塔与叛徒",
	-- {npc:252378} Yorana Windyreed · {area:16638} Valanaar · {npc:273017} Fendaal Windstone
	["{npc:252378} holds the watchtower north of {area:16638}; the Al'Aketh camp sits just west of it. The dead cultist lies in the secluded house north-west of {area:16638}, just past {npc:273017}."] = "{npc:252378}驻守在{area:16638}北边的瞭望塔，奥拉凯斯营地就在塔的西边。死去的教徒躺在{area:16638}西北边的一间偏僻小屋里，经过{npc:273017}再走几步就到。",
	["Windstone Charms"] = "奥拉凯斯风石护符",
	["Search the dead cultist"] = "搜查死去的邪教徒",

	-- Step 16: Desperate Times and the Shrine of Akir
	-- {quest:92640} Desperate Times · {area:16629} Shrine of Akir
	["{quest:92640} and the {area:16629}"] = "“{quest:92640}”和{area:16629}",
	-- {quest:92640} Desperate Times · {npc:252475} Elaadrin Evengale · {npc:251968} Ayessa Dawnsinger · {area:16631} Shadowgale Forest · {quest:92741} Unwelcome Visitors · {area:16629} Shrine of Akir · {area:16630} Rohashi Spires
	["For {quest:92640}, speak to both {npc:252475} and {npc:251968} ({npc:251968}'s name is red, but she still speaks with you). Shrieklings in {area:16631} drop the talons for {quest:92741} on the way to the {area:16629}. Take the Portal to {area:16630} inside the inner sanctum to confront Lorthuna."] = "做“{quest:92640}”时，要分别与{npc:252475}和{npc:251968}交谈。虽然{npc:251968}是红名，仍然可以和她对话。前往{area:16629}途中，在{area:16631}击杀尖啸幼兽，收集“{quest:92741}”所需的利爪。进入内殿，通过传送门前往{area:16630}，直面洛苏娜。",
	["Meet Valennia at the gate"] = "在大门与瓦伦妮亚会合",
	-- {npc:252383} Valennia Stormfist
	["{npc:252383}, inside the sanctum"] = "{npc:252383}在圣殿内",
	-- {area:16630} Rohashi Spires
	["Portal to {area:16630}"] = "传送至{area:16630}",
	-- {npc:252475} Elaadrin Evengale · {area:16638} Valanaar
	["{npc:252475}, back in {area:16638}"] = "返回{area:16638}找{npc:252475}",

	-- Step 17: A Donation of Silk
	-- {npc:276170} Belanaa Windveil · {area:279} Dalaran · {area:16638} Valanaar · {zone:2521} Zephras Isle · {item:4306} Silk Cloth · {area:94} Raven Hill
	["Return to {npc:276170} outside {area:279} (take the skycutter from the dock south of {area:16638} if you are on {zone:2521}). {item:4306} drops from humanoids level 23 to 40: Syndicate in Alterac and Arathi, Defias at {area:94}, Stranglethorn's trolls."] = "回到{area:279}城外找{npc:276170}。如果还在{zone:2521}，就从{area:16638}南边的码头乘天空快船返回。23-40级的人型生物会掉落{item:4306}，可以打奥特兰克和阿拉希高地的辛迪加成员、{area:94}的迪菲亚成员或荆棘谷的巨魔。",

	-- Step 18: A Donation of Mageweave
	-- {item:4338} Mageweave Cloth · {zone:1446} Tanaris · {zone:1444} Feralas · {zone:1418} Badlands
	["{item:4338} drops from humanoids level 35 to 50: Dunemaul ogres in {zone:1446}, Hatecrest naga in {zone:1444}, Shadowforge dwarves in the {zone:1418}."] = "35-50级的人型生物会掉落{item:4338}，可以打{zone:1446}的砂槌食人魔、{zone:1444}的憎世纳迦或{zone:1418}的暗炉矮人。",

	-- Step 19: A Donation of Runecloth
	-- {item:14047} Runecloth · {zone:1448} Felwood · {zone:1452} Winterspring · {quest:99195} Additional Runecloth
	["{item:14047} drops from humanoids level 50 and up: Scourge cultists and Scarlet Crusade in the Plaguelands, Deadwood furbolgs in {zone:1448}, Winterfall furbolgs in {zone:1452}. Keep any {item:14047} past the first 60 for {quest:99195}."] = "50级及以上的人型生物会掉落{item:14047}，可以打瘟疫之地的天灾教徒和血色十字军、{zone:1448}的死木熊怪或{zone:1452}的冬泉熊怪。首次捐献60块后，多余的{item:14047}留着交“{quest:99195}”。",

	-- Step 20: Additional Runecloth to Honored
	-- {quest:99195} Additional Runecloth
	["{quest:99195} to Honored"] = "反复交“{quest:99195}”直到尊敬",
	-- {quest:99195} Additional Runecloth · {item:14047} Runecloth · {zone:2521} Zephras Isle
	["{quest:99195}: 50 reputation for 20 {item:14047}, as often as you like. Alliance Skyborne start at Friendly 100 of 6,000, so after the four first donations (600) Honored is 5,300 away: 106 turn-ins, 2,120 {item:14047} (minus your {zone:2521} quests). Human, Dwarf, Night Elf and Gnome characters start at Neutral 0: after the four donations Friendly is 2,400 away (48 turn-ins, 960 {item:14047}) and Honored is 8,400 away (168 turn-ins, 3,360 {item:14047}); doing the optional {zone:2521} hubs above takes about 50 turn-ins (1,000 {item:14047}) off. Hand in all your {item:14047} at once."] = "“{quest:99195}”可无限重复，每交20块{item:14047}获得50点声望。联盟天裔的初始声望为友善100/6,000。首次捐完四种布（共600点）后，距尊敬还差5,300点，需再交106次，共2,120块{item:14047}。在{zone:2521}做任务获得的声望可从中扣除。人类、矮人、暗夜精灵和侏儒的初始声望为中立0点。首次捐完四种布后，距友善还差2,400点（48次，共960块{item:14047}），距尊敬还差8,400点（共168次，3,360块{item:14047}）。做完上面{zone:2521}的可选任务，约可少交50次，省下1,000块{item:14047}。把身上的{item:14047}一次交完即可。",

	-- Step 21: Additional Runecloth to Revered
	-- {quest:99195} Additional Runecloth
	["{quest:99195} to Revered"] = "反复交“{quest:99195}”直到崇敬",
	-- {item:14047} Runecloth
	["Honored to Revered is 12,000 reputation: 240 turn-ins, 4,800 {item:14047}."] = "从尊敬到崇敬需要12,000点声望，需交240次，共4,800块{item:14047}。",

	-- Step 22: Additional Runecloth to Exalted
	-- {quest:99195} Additional Runecloth
	["{quest:99195} to Exalted"] = "反复交“{quest:99195}”直到崇拜",
	-- {item:14047} Runecloth · {npc:265756} Genn Fairweather · {area:17684} Fairweather Stables · {area:16638} Valanaar · {zone:2521} Zephras Isle
	["Revered to Exalted is 21,000 reputation: 420 turn-ins, 8,400 {item:14047}. {npc:265756} at the {area:17684} in {area:16638} on {zone:2521} sells Galestriders (20g) and Swift Galestriders (200g); see the Galestrider and Swift Galestrider guides for riding requirements."] = "从崇敬到崇拜需要21,000点声望，需交420次，共8,400块{item:14047}。在{zone:2521}的{area:16638}，去{area:17684}找{npc:265756}，可购买疾风陆行鸟（20金币）和迅捷疾风陆行鸟（200金币）。骑乘要求见《疾风陆行鸟》和《迅捷疾风陆行鸟》指南。",
}
