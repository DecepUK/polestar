-- Chinese (simplified) (zhCN): the guide forever/collectibles/mounts/horde/paladin-charger (forever/collectibles/mounts/horde/paladin-charger.guide).
-- Written by `forge i18n guides sync zhCN`, which keeps every translation (docs/TRANSLATING.md, "Guide texts").
-- Translate the right-hand sides; "" shows the English. Keep each {kind:id} as it is: the game shows its
-- name there in Chinese (simplified) (the English is listed above the line). A name the English has in the plural, as words,
-- may be written with the singular's token from its "plural, as words" line: "Bandidos ({npc:251918})", "{npc:251918} ×8".
-- A token marked "no name in this language" would show in English: write that name in Chinese (simplified) words instead.
-- The comments are rewritten by sync.
return {
	-- Guide
	["Paladin Charger (Forsaken)"] = "圣骑士军马（被遗忘者）",
	["Your epic mount at 60, summoned at will: the faster step up from the Warhorse."] = "60级的史诗坐骑，可随时召唤：比战马更快的升级。",

	-- Step 1: A Worthy Endeavor
	-- {npc:260093} Garen Largo · {zone:1458} Undercity · {npc:246378} Danitha Morr · {area:16602} Bandarion Keep · {npc:246344} Alodan the Hopeful · {zone:1456} Thunder Bluff · {npc:246349} Breton Samuels · {spell:1296534} Summon Forsaken Charger · {area:2279} Stratholme · {area:2057} Scholomance · {item:14047} Runecloth · {item:8836} Arthas' Tears
	-- plural, as words: Arcanite Bars = {item:12360} Arcanite Bar
	["At 60 {npc:260093} in the {zone:1458} sends you to {npc:246378} at {area:16602} ({npc:246344} in {zone:1456} and {npc:246349} at {area:16602} offer this hand-off too). The {spell:1296534} chain is long: {area:2279}, Dire Maul West and {area:2057} with a group of five, 350 gold in donations, and materials worth several hundred more (6 Arcanite Bars, 40 {item:14047}, 10 {item:8836}, two diamonds). Start saving early."] = "60级时，{zone:1458}的{npc:260093}会让你去{area:16602}找{npc:246378}。也可以找{zone:1456}的{npc:246344}或{area:16602}的{npc:246349}接这个引导任务。{spell:1296534}的任务线很长，需要组5人小队去{area:2279}、厄运之槌西区和{area:2057}，捐献350金币，还要准备价值数百金币的材料（6块奥金锭、40块{item:14047}、10株{item:8836}和2颗钻石）。尽早开始攒钱。",

	-- Step 2: Danitha Morr
	-- {area:16602} Bandarion Keep · {zone:1420} Tirisfal Glades · {area:156} Solliden Farmstead · {npc:246378} Danitha Morr
	["{area:16602} stands on the bluffs in western {zone:1420}, north-west of the {area:156}. {npc:246378} stands upstairs inside the keep."] = "{area:16602}坐落在{zone:1420}西部的峭壁上，位于{area:156}西北方。进城堡上楼就能找到{npc:246378}。",

	-- Step 3: High Priest Zayus
	["High Priest Zayus"] = "高阶祭司萨尤斯",
	-- {object:172961} Valley of Spirits · {zone:1454} Orgrimmar
	["High Priest Zayus stands in the {object:172961} in {zone:1454}. He hands over his censer for a donation of 150 gold, taken at the hand-in. Keep the censer."] = "高阶祭司萨尤斯在{zone:1454}的{object:172961}。捐献150金币就能拿到他的香炉，金币在交任务时扣除。留好香炉。",
	-- {npc:5994} Zayus
	["{npc:5994}: 150 gold"] = "{npc:5994}：150金币",

	-- Step 4: Back to Danitha Morr
	-- {npc:246378} Danitha Morr
	["Back to {npc:246378}"] = "回去找{npc:246378}",
	-- {npc:246378} Danitha Morr · {item:18752} Exorcism Censer · {area:2627} Terrordale
	["{npc:246378} blesses the censer into the {item:18752} for {area:2627}."] = "{npc:246378}会为香炉祝福，使其变成{item:18752}，到{area:2627}时要用。",

	-- Step 5: Exorcising Terrordale
	-- {area:2627} Terrordale · {zone:1423} Eastern Plaguelands · {area:2279} Stratholme · {object:179747} Terrordale Haunting Spirit · {item:18752} Exorcism Censer · {spell:7713} Wailing Dead · {spell:2878} Turn Undead
	-- plural, as words: Terrordale Spirits = {npc:14564} Terrordale Spirit
	["{area:2627} lies in the far north-west of the {zone:1423}, west of the {area:2279} gates. Stand inside a green glowing patch on the ground (a {object:179747}; some are inside the ruined houses) when activating the {item:18752}: up to three Terrordale Spirits (level 59-60) rise and attack. Their {spell:7713} lowers all your stats by 30%: fight them one at a time and cast {spell:2878}. The patches come back quickly; several paladins can work side by side."] = "{area:2627}在{zone:1423}最西北端，位于{area:2279}大门以西。站到地面发绿光的地方（即{object:179747}，有些在废屋里），再使用{item:18752}，最多会出现3个恐惧谷的灵魂（59-60级）攻击你。它们的{spell:7713}会使你的所有属性降低30%。一次只对付一个，并施放{spell:2878}。绿光很快就会刷新，几名圣骑士可以在附近一起做任务。",
	-- {item:18752} Exorcism Censer
	["{item:18752}, inside a green patch"] = "{item:18752}，在一片绿色区域内",
	-- plural, as words: Terrordale Spirits = {npc:14564} Terrordale Spirit
	["Terrordale Spirits x25"] = "恐惧谷的灵魂 x25",

	-- Step 6: Danitha Morr: Ott of Tarren Mill
	-- {npc:246378} Danitha Morr · {npc:3539} Ott · {area:272} Tarren Mill
	["{npc:246378} takes the censer back and sends you to {npc:3539} in {area:272}."] = "{npc:246378}收回香炉后，会让你去{area:272}找{npc:3539}。",

	-- Step 7: Ott
	-- {npc:3539} Ott · {area:272} Tarren Mill · {zone:1424} Hillsbrad Foothills · {item:18753} Arcanite Barding
	["{npc:3539} works in {area:272} in northern {zone:1424}. He forges the {item:18753} from your materials and 150 gold."] = "{npc:3539}在{zone:1424}北部的{area:272}。给他备齐材料和150金币，他就能为你打造{item:18753}。",

	-- Step 8: Ott's materials
	-- {npc:3539} Ott
	["{npc:3539}'s materials"] = "{npc:3539}需要的材料",
	-- {item:14047} Runecloth · {area:2255} Everlook · {area:2577} Dire Maul · {item:8836} Arthas' Tears · {skill:182} Herbalism · {item:12360} Arcanite Bar · {item:12359} Thorium Bar · {item:12363} Arcane Crystal
	["{item:14047} drops from humanoids of level 50 and up ({area:2255}'s Bruisers, the Scarlet Crusade in the Plaguelands, the {area:2577} ogres). {item:8836} is a Plaguelands herb ({skill:182} 220). An {item:12360} is an alchemist's transmute from a {item:12359} and an {item:12363}, once every two days per alchemist: ask a guild alchemist early, or buy the bars. The Auction House sells all three."] = "50级及以上的人型生物会掉落{item:14047}，比如{area:2255}卫兵、瘟疫之地的血色十字军和{area:2577}的食人魔。{item:8836}可在瘟疫之地采集，需要{skill:182}达到220点。炼金师可用1块{item:12359}和1颗{item:12363}转化出1块{item:12360}，每名炼金师每2天只能转化一次。尽早找公会里的炼金师帮忙，或直接买成品。这三种材料都能在拍卖行买到。",
	-- {item:14047} Runecloth · {object:173222} Orgrimmar Auction House (no name in this language: may be words)
	["{item:14047} x40: {object:173222}"] = "{item:14047}×40：在{object:173222}购买",
	-- {item:8836} Arthas' Tears
	["{item:8836} x10"] = "{item:8836} × 10",
	-- plural, as words: Arcanite Bars = {item:12360} Arcanite Bar
	["Arcanite Bars x6: an alchemist, or the Auction House"] = "奥金锭×6：找炼金师转化，或去拍卖行购买",

	-- Step 9: Stratholme Holy Water
	-- {area:2279} Stratholme · {zone:1423} Eastern Plaguelands
	-- plural, as words: Stratholme Supply Crates = {object:181085} Stratholme Supply Crate
	["{area:2279} is a dungeon for a group of five at 58-60, at the north end of the {zone:1423}. Stratholme Supply Crates along the streets of both halves hold the Holy Water, one to three each; they come back after three minutes. Some crates let out a swarm of plagued rats or maggots: be ready. The main gate (the Scarlet half) needs no key."] = "{area:2279} 是适合 58-60 级五人小队的地下城，位于 {zone:1423} 最北端。两侧区域街道上的斯坦索姆物资箱都可能装有圣水，每箱一至三瓶；箱子每三分钟刷新。有些箱子会放出一群染疫老鼠或蛆虫：做好准备。正门（血色区一侧）不需要钥匙。",
	-- plural, as words: Stratholme Supply Crates = {object:181085} Stratholme Supply Crate
	["Stratholme Supply Crates, inside"] = "斯坦索姆物资箱，在内部",

	-- Step 10: Ott: Arcanite Barding
	-- {npc:3539} Ott · {item:18753} Arcanite Barding · {npc:246378} Danitha Morr
	["Bring the materials and 150 gold, taken at the hand-in. {npc:3539} forges the {item:18753} for {npc:246378}."] = "带齐材料和150金币，交任务时会一并扣除。{npc:3539}会打造{item:18753}，让你带给{npc:246378}。",
	-- {npc:3539} Ott
	["{npc:3539}: 150 gold"] = "{npc:3539}：150金币",

	-- Step 11: Danitha Morr: An Offering of Vengeance
	-- {npc:246378} Danitha Morr · {item:18753} Arcanite Barding · {npc:11878} Nathanos Blightcaller
	["{npc:246378} inspects the {item:18753} and sends you to {npc:11878} and Dire Maul West to have it blessed."] = "{npc:246378}检查过{item:18753}后，会让你先去找{npc:11878}，再去厄运之槌西区为马铠祈求祝福。",

	-- Step 12: Enriched Manna Biscuits
	-- plural, as words: Enriched Manna Biscuits = {item:13724} Enriched Manna Biscuit
	["Enriched Manna Biscuits"] = "可口的魔法点心",
	-- {object:2160} The Argent Dawn · {object:92525} Argent Dawn · {npc:10856} Argent Quartermaster Hasana · {area:152} The Bulwark · {zone:1420} Tirisfal Glades · {npc:11536} Quartermaster Miranda Breechlock · {area:2268} Light's Hope Chapel
	-- plural, as words: Enriched Manna Biscuits = {item:13724} Enriched Manna Biscuit
	["{object:2160} quartermasters sell Enriched Manna Biscuits, five for 60 silver, once the {object:92525} is Friendly with you: {npc:10856} at {area:152} on the eastern edge of {zone:1420}, or {npc:11536} at {area:2268}. Scourgestones and the Plaguelands quests raise your standing."] = "{object:92525}声望达到友善后，就能向{object:2160}军需官购买可口的魔法点心，每5块60银币。可以去{zone:1420}东缘的{area:152}找{npc:10856}，也可以去{area:2268}找{npc:11536}。上交天灾石和完成瘟疫之地的任务都能提升声望。",
	-- {npc:10856} Argent Quartermaster Hasana · {area:152} The Bulwark
	-- plural, as words: Enriched Manna Biscuits = {item:13724} Enriched Manna Biscuit
	["Enriched Manna Biscuits: {npc:10856}, {area:152}"] = "可口的魔法点心：在{area:152}找{npc:10856}购买",

	-- Step 13: Nathanos Blightcaller
	-- {npc:11878} Nathanos Blightcaller · {area:2260} Marris Stead · {zone:1423} Eastern Plaguelands · {item:18775} Manna-Enriched Horse Feed · {npc:10856} Argent Quartermaster Hasana · {area:152} The Bulwark
	-- plural, as words: Enriched Manna Biscuits = {item:13724} Enriched Manna Biscuit
	["{npc:11878} stands at the {area:2260} in western {zone:1423}. He makes the {item:18775} from the 20 Enriched Manna Biscuits (buy them from {npc:10856} at {area:152} if you haven't yet) and 50 gold, taken at the hand-in."] = "{npc:11878}在{zone:1423}西部的{area:2260}。他能用20块可口的魔法点心制作{item:18775}，交任务时会收走点心和50金币。还没买点心的话，去{area:152}找{npc:10856}购买。",

	-- Step 14: Dire Maul: Tendris Warpwood
	-- {area:2577} Dire Maul · {zone:1444} Feralas · {item:18249} Crescent Key · {npc:11489} Tendris Warpwood · {npc:11459} Ironbark Protector · {npc:14566} Ancient Equine Spirit · {item:18753} Arcanite Barding
	["{area:2577} lies in central {zone:1444}. From the gate at the foot of the ruins, walk up through the outer courtyards to the West wing's door at their north-west end; it needs a {item:18249} (from Pusillin in Dire Maul East) or a rogue's lockpicking. {npc:11489} (level 60 elite) stands at the far end of the West wing's first courtyard. Once attacked he calls every {npc:11459} still alive in the courtyard: kill them first. His death frees the {npc:14566}: speak to it with the horse feed and the {item:18753} so it blesses the barding. A group of five at 60."] = "{area:2577}位于{zone:1444}中部，需要5名60级玩家组队。从废墟下方的大门进去，往上穿过外围庭院，西区大门就在庭院西北端。开门需要{item:18249}（厄运之槌东区的普希林掉落），也可以让潜行者开锁。{npc:11489}（60级精英）在西区第一个庭院的尽头。开战后他会召来院内所有活着的{npc:11459}，先清掉它们。击杀他后，{npc:14566}就会获释。带着魔法粮草和{item:18753}与它交谈，请它为马铠祝福。",
	["Dire Maul West's door"] = "厄运之槌西区的大门",
	-- {npc:11489} Tendris Warpwood
	["{npc:11489}, inside the West wing"] = "{npc:11489}，在西区内",

	-- Step 16: Two diamonds
	["Two diamonds"] = "两颗钻石",
	-- {item:12800} Azerothian Diamond · {item:18335} Pristine Black Diamond
	["An {item:12800} comes from Thorium veins and obsidian, about one vein in a hundred; a {item:18335} drops rarely from elites of level 59 and up. The Auction House is the usual source of both."] = "开采瑟银矿脉和黑曜石矿脉时有机会获得{item:12800}，平均约每100处矿脉出1颗。59级及以上的精英怪有很低的几率掉落{item:18335}。这两种钻石通常都去拍卖行买。",

	-- Step 17: Danitha Morr: Justice and Retribution
	-- {npc:246378} Danitha Morr · {item:276785} Danitha's Satchel · {item:18746} Divination Scryer · {item:18792} Blessed Arcanite Barding
	["{npc:246378} hands you {item:276785}, which holds the {item:18746} and the {item:18792}. Keep both."] = "{npc:246378}会给你{item:276785}，里面装着{item:18746}和{item:18792}。两样都要留好。",
	-- {item:18792} Blessed Arcanite Barding
	["{item:18792}, from the satchel"] = "{item:18792}，来自挎包",

	-- Step 18: The Great Ossuary
	-- {area:2057} Scholomance · {area:2298} Caer Darrow · {zone:1422} Western Plaguelands · {item:13704} Skeleton Key · {object:179746} The Great Ossuary (no name in this language: may be words) · {item:18746} Divination Scryer · {spell:1105} Seal of Wisdom · {npc:14516} Death Knight Darkreaver · {item:276784} Charger's Lost Soul · {item:276783} Spirit of Retribution · {item:18792} Blessed Arcanite Barding · {npc:14568} Darkreaver's Fallen Charger · {npc:246378} Danitha Morr
	["{area:2057} lies under {area:2298}, the island town in the south-east of the {zone:1422}; the door needs the {item:13704} (The Key to {area:2057}). Clear the {object:179746}, Rattlegore's room in the basement, before triggering the {item:18746} at its centre. Four waves of spirits come, each ending with an Aspect: paladins judge them with {spell:1105}, Justice, Righteousness and then Light, which stuns them. {npc:14516} (level 62 elite) comes after the last; he mind-controls players. Loot {item:276784} from him, redeem it inside the Ossuary into the {item:276783}, and hand it with the {item:18792} to {npc:14568}. If the group wipes, the gates lock and the scryer is gone: abandon the quest and take it again from {npc:246378} for a new satchel. A group of five at 60."] = "{area:2057}在{zone:1422}东南部的岛上小镇{area:2298}下方，开门需要{item:13704}（任务“{area:2057}的钥匙”）。组满5名60级玩家，先清空地下室里血骨傀儡所在的{object:179746}，再到房间中央使用{item:18746}。随后会出现4波幽魂，每波最后都会出现一个名字以“之貌”结尾的幽魂。圣骑士按波次分别用{spell:1105}、公正圣印、正义圣印和光明圣印进行审判，击晕对应的幽魂。最后一波结束后，{npc:14516}（62级精英）会现身，他会对玩家施放心灵控制。击杀后拾取{item:276784}，在尸骨储藏所内救赎它，得到{item:276783}，再连同{item:18792}一起交给{npc:14568}。如果灭团，大门会锁上，预言水晶球也会消失。放弃任务，再找{npc:246378}重新接取，领取新的背包。",
	-- {item:276784} Charger's Lost Soul · {object:179746} The Great Ossuary (no name in this language: may be words)
	["{item:276784}, inside the {object:179746}"] = "在{object:179746}内使用{item:276784}",
}
