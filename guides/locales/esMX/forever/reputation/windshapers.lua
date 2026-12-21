-- Spanish (Latin America) (esMX): the guide forever/reputation/windshapers (forever/reputation/windshapers.guide).
-- Written by `forge i18n guides sync esMX`, which keeps every translation (docs/TRANSLATING.md, "Guide texts").
-- Translate the right-hand sides; "" shows the English. Keep each {kind:id} as it is: the game shows its
-- name there in Spanish (Latin America) (the English is listed above the line). A name the English has in the plural, as words,
-- may be written with the singular's token from its "plural, as words" line: "Bandidos ({npc:251918})", "{npc:251918} ×8".
-- A token marked "no name in this language" would show in English: write that name in Spanish (Latin America) words instead.
-- The comments are rewritten by sync.
return {
	-- Guide
	["Windshapers Reputation"] = "",
	-- {npc:276171} Oura Stormspinner · {area:17045} Skywatcher Plateau · {zone:2521} Zephras Isle
	["Cloth donations at {npc:276171} on {area:17045} and the optional {zone:2521} quest hubs, all paying full reputation at any level in Forever."] = "",
	-- {faction:2778} Windshapers
	["Exalted with the {faction:2778} (Horde Skyborne faction)"] = "",
	-- {faction:2778} Windshapers · {zone:2521} Zephras Isle
	["About 2,500 {faction:2778} reputation from optional {zone:2521} quests (open to all Horde races)"] = "",

	-- Step 1: Oura Stormspinner, the cloth quartermaster
	-- {npc:276171} Oura Stormspinner
	["{npc:276171}, the cloth quartermaster"] = "",
	-- {npc:276171} Oura Stormspinner · {faction:2778} Windshapers · {area:17045} Skywatcher Plateau · {zone:1412} Mulgore · {zone:1456} Thunder Bluff · {item:14047} Runecloth · {zone:1454} Orgrimmar · {zone:1458} Undercity · {zone:2521} Zephras Isle
	["{npc:276171} takes cloth for the {faction:2778}; she stands on {area:17045} in northern {zone:1412}, north-west of {zone:1456}. Each first donation of 60 Wool, Silk, Mageweave and {item:14047} pays 150 reputation once; after the {item:14047} one, Additional Runecloth pays 50 for every 20 {item:14047}, as often as you like. The Auction House is the quickest source of cloth. {faction:2778} is not linked to the four classic Horde cities, so {zone:1454}, {zone:1456}, {zone:1458} and Darkspear gains do not spill over to it. Forever pays low-level quests in full at any level, so the optional {zone:2521} hubs after Wool pay full reputation whenever you visit (about 2,500 reputation in all), followed by Silk, Mageweave, {item:14047} and Additional Runecloth to Exalted. Legacy Diplomat adds up to 10% to every gain."] = "",
	-- {item:2592} Wool Cloth · {zone:1440} Ashenvale · {zone:1413} Barrens · {area:287} Hillsbrad
	["{item:2592}: Thistlefur furbolgs in {zone:1440}, or humanoids in the {zone:1413} and {area:287}"] = "",

	-- Step 2: Skyboat from Thunder Bluff (optional Zephras Isle hubs)
	-- {zone:1456} Thunder Bluff · {zone:2521} Zephras Isle
	["Skyboat from {zone:1456} (optional {zone:2521} hubs)"] = "",
	-- {zone:2521} Zephras Isle · {faction:2778} Windshapers · {area:17045} Skywatcher Plateau · {zone:1456} Thunder Bluff
	["Optional: {zone:2521} is the Skyborne starting island, open to every Horde race, and its quests pay about 2,500 {faction:2778} reputation in full at any level. A skyboat leaves the cliffs south of {area:17045}, north of {zone:1456}, about every five minutes. Skip this step and the hubs below if you prefer to climb with cloth alone."] = "",
	-- {zone:2521} Zephras Isle
	["Skyboat to {zone:2521}"] = "Barco celeste a {zone:2521}",

	-- Step 3: Thendal Grove
	-- {zone:2521} Zephras Isle · {faction:2778} Windshapers · {npc:251362} Ailee Farheart · {npc:251361} Rorian the Dayseeker · {npc:251368} Elatrell Featherlight
	["Optional: the north end of {zone:2521}, about 550 {faction:2778} reputation in 25 minutes. {npc:251362}, {npc:251361} and {npc:251368} stand in the grove. Forever pays these low-level quests in full at any level. Skip this step to skip the hub."] = "",
	-- {npc:257554} Halaan Hawk-Eye
	["{npc:257554}, top of the watchtower: +10"] = "",
	-- {npc:257554} Halaan Hawk-Eye
	["Listen to {npc:257554}"] = "Escucha a {npc:257554}",

	-- Step 4: Thendal Grove: meadow and windstones
	-- {area:16622} Thendal Grove
	["{area:16622}: meadow and windstones"] = "",
	-- {npc:250873} Juvenile Vuldren · {npc:249363} Yala Windwatcher · {npc:251143} Roiling Winds
	-- plural, as words: Al'Aketh Converts = {npc:251160} Al'Aketh Convert
	["{npc:250873} and Pesky Cirrusflies roam south-east of the grove; {npc:249363} stands east of it, with {npc:251143} and Al'Aketh Converts just north of her."] = "",
	-- plural, as words: Raw Windstones = {object:613286} Raw Windstone
	["Raw Windstones, south of the grove"] = "",

	-- Step 5: Thendal Grove: the Ursera den and Hanaa Nightwind
	-- {area:16622} Thendal Grove · {npc:252095} Hanaa Nightwind
	["{area:16622}: the Ursera den and {npc:252095}"] = "",
	-- {npc:251115} Urs'anah · {npc:252095} Hanaa Nightwind · {area:16624} Shen'dar Village
	["The Ursera den lies west of the grove; {npc:251115} waits at the back. {npc:252095} camps south-west on the road to {area:16624}, with the Al'Aketh thugs just beyond her."] = "",
	-- {npc:251523} Constable Aonda · {area:16624} Shen'dar Village
	["to {npc:251523} in {area:16624}"] = "",

	-- Step 7: Shen'dar Village
	-- {zone:2521} Zephras Isle · {faction:2778} Windshapers · {npc:251523} Constable Aonda · {npc:251902} Illaya Amberwind · {area:16624} Shen'dar Village
	["Optional: central {zone:2521}, about 850 {faction:2778} reputation in 30 minutes. {npc:251523} and {npc:251902} stand in the middle of {area:16624}. Forever pays these quests in full at any level. Skip this step to skip the hub."] = "",
	-- {quest:93318} WANTED: Vulgara the Insatiable
	["Bounty Board: {quest:93318}, +50"] = "",

	-- Step 8: Shen'dar Highlands: bandits and wildlife
	-- {area:16623} Shen'dar Highlands
	["{area:16623}: bandits and wildlife"] = "",
	-- plural, as words: Prideclaws = {npc:251245} Prideclaw · High Order Apprentices = {npc:257521} High Order Apprentice · Highlands Bandits = {npc:251918} Highlands Bandit
	["Galestriders and Prideclaws roam around the village; High Order Apprentices and Highlands Bandits camp north-east of it (Badwind Bennic at the far end)."] = "",

	-- Step 9: Falaath Village and the Western Watch
	-- {quest:92529} Falaath Village
	["{quest:92529} and the Western Watch"] = "",
	-- {npc:257065} Missionary Jasaan · {quest:92529} Falaath Village · {npc:252155} Peacekeeper Vaaniel
	["{npc:257065} waits at the edge of {quest:92529}, south of Shen'dar; {npc:252155} holds the watchtower south-west of it. Hippogryph nests sit on the western cliffs."] = "",
	["Search the wardrobe"] = "Registra el ropero",
	-- {item:257942} Vulgara's Head
	["{item:257942}, south of village"] = "",

	-- Step 10: Shen'dar Village: hand in and Fendaal
	-- {area:16624} Shen'dar Village
	["{area:16624}: hand in and Fendaal"] = "",
	-- {area:16624} Shen'dar Village · {npc:273017} Fendaal Windstone · {area:16638} Valanaar
	["Hand everything in at {area:16624}, then meet {npc:273017} on the road south-east to {area:16638}."] = "",

	-- Step 11: Valanaar: Shen'dar hand-ins
	-- {area:16638} Valanaar
	["{area:16638}: Shen'dar hand-ins"] = "",
	-- {npc:252476} Talaanis Shadowsong
	["{npc:252476}, upstairs"] = "{npc:252476}, en el piso de arriba",
	-- {npc:252383} Valennia Stormfist
	["{npc:252383}, upstairs"] = "{npc:252383}, en el piso de arriba",

	-- Step 12: Valanaar and the Windshapers chain
	-- {area:16638} Valanaar · {faction:2778} Windshapers
	["{area:16638} and the {faction:2778} chain"] = "",
	-- {area:16638} Valanaar · {area:16626} Gustberry Lowlands · {area:16629} Shrine of Akir · {faction:2778} Windshapers · {area:16624} Shen'dar Village · {quest:92579} To Valanaar
	["Optional: {area:16638}, the {area:16626} and the {area:16629}, about 1,150 {faction:2778} reputation in 35 minutes. Continues from {area:16624}'s {quest:92579} (92579). Skip this step to skip the hub."] = "",
	-- {npc:251968} Ayessa Dawnsinger
	["talk to {npc:251968}"] = "habla con {npc:251968}",

	-- Step 13: The Broken Construct and Belathaan Brightwish
	-- {quest:93735} The Broken Construct · {npc:256247} Belathaan Brightwish
	["{quest:93735} and {npc:256247}"] = "",
	-- {npc:256083} Riaani Nightwind · {area:16638} Valanaar · {item:260880} Air Construct Core · {item:260881} Crystallized Lightning · {item:260883} Enchanted Gyrozephyr · {area:16625} Windsong Lake · {npc:256247} Belathaan Brightwish
	["{npc:256083} stands north-west of {area:16638}: collect the {item:260880} in the lowlands, {item:260881} in the cave north-west of {npc:256083} and the {item:260883} underwater near {area:16625}. {npc:256247} waits on the road north of {area:16638}."] = "",
	-- {npc:256083} Riaani Nightwind
	["Listen to {npc:256083}"] = "Escucha a {npc:256083}",

	-- Step 14: Eastern Watchtower and the Turncoat
	["Eastern Watchtower and the Turncoat"] = "",
	-- {npc:252378} Yorana Windyreed · {area:16638} Valanaar · {npc:273017} Fendaal Windstone
	["{npc:252378} holds the watchtower north of {area:16638}; the Al'Aketh camp sits just west of it. The dead cultist lies in the secluded house north-west of {area:16638}, just past {npc:273017}."] = "",
	["Windstone Charms"] = "",
	["Search the dead cultist"] = "Registra al cultista muerto",

	-- Step 15: Desperate Times and the Shrine of Akir
	-- {quest:92640} Desperate Times · {area:16629} Shrine of Akir
	["{quest:92640} and the {area:16629}"] = "",
	-- {quest:92640} Desperate Times · {npc:251968} Ayessa Dawnsinger · {npc:252475} Elaadrin Evengale · {area:16625} Windsong Lake · {quest:93736} Unwelcome Spirits · {area:16630} Rohashi Spires
	-- plural, as words: Wind Hollows = {npc:251676} Wind Hollow · Wind Hollow Essences = {item:262357} Wind Hollow Essence
	["For {quest:92640}, speak to both {npc:251968} and {npc:252475} ({npc:252475}'s name is red, but he still speaks with you). Wind Hollows east of {area:16625} drop the Wind Hollow Essences for {quest:93736}. Take the Portal to {area:16630} inside the inner sanctum to confront Lorthuna."] = "",
	["Meet Valennia at the gate"] = "Reúnete con Valennia en la puerta",
	-- {npc:252383} Valennia Stormfist
	["{npc:252383}, inside the sanctum"] = "",
	-- {area:16630} Rohashi Spires
	["Portal to {area:16630}"] = "Portal a {area:16630}",
	-- {npc:251968} Ayessa Dawnsinger · {area:16638} Valanaar
	["{npc:251968}, back in {area:16638}"] = "",

	-- Step 16: A Donation of Silk
	-- {npc:276171} Oura Stormspinner · {area:17045} Skywatcher Plateau · {zone:1412} Mulgore · {area:16638} Valanaar · {zone:2521} Zephras Isle · {item:4306} Silk Cloth · {area:287} Hillsbrad · {zone:1440} Ashenvale
	["Return to {npc:276171} on {area:17045} in northern {zone:1412} (take the skycutter from the south-west dock in {area:16638} if you are on {zone:2521}). {item:4306} drops from humanoids level 23 to 40: Syndicate in {area:287} and Alterac, Stranglethorn's trolls, Dustwallow and {zone:1440} humanoids."] = "",

	-- Step 17: A Donation of Mageweave
	-- {item:4338} Mageweave Cloth · {zone:1448} Felwood · {zone:1446} Tanaris · {zone:1444} Feralas
	["{item:4338} drops from humanoids level 35 to 50: Jadefire satyrs in southern {zone:1448}, Dunemaul ogres in {zone:1446}, Gordunni ogres in {zone:1444}."] = "",

	-- Step 18: A Donation of Runecloth
	["A Donation of Runecloth"] = "",
	-- {item:14047} Runecloth · {area:2577} Dire Maul · {zone:1451} Silithus
	["{item:14047} drops from humanoids level 50 and up: Scarlet Crusade and Scourge cultists in the Plaguelands, Gordok ogres outside {area:2577}, Twilight camps in {zone:1451}. Keep any {item:14047} past the first 60 for Additional Runecloth."] = "",
	-- {npc:276171} Oura Stormspinner
	["{npc:276171}: A Donation of Runecloth, +150"] = "",

	-- Step 19: Additional Runecloth to Honored
	-- {item:14047} Runecloth
	["Additional {item:14047} to Honored"] = "",
	-- {item:14047} Runecloth · {zone:2521} Zephras Isle
	["Additional {item:14047}: 50 reputation for 20 {item:14047}, as often as you like. Horde Skyborne start at Friendly 100 of 6,000, so after the four first donations (600) Honored is 5,300 away: 106 turn-ins, 2,120 {item:14047} (minus your {zone:2521} quests). Orc, Undead, Tauren and Troll characters start at Neutral 0: after the four donations Friendly is 2,400 away (48 turn-ins, 960 {item:14047}) and Honored is 8,400 away (168 turn-ins, 3,360 {item:14047}); doing the optional {zone:2521} hubs above takes about 50 turn-ins (1,000 {item:14047}) off. Hand in all your {item:14047} at once."] = "",
	-- {npc:276171} Oura Stormspinner · {item:14047} Runecloth
	["{npc:276171}: Additional {item:14047}, +50"] = "",

	-- Step 20: Additional Runecloth to Revered
	-- {item:14047} Runecloth
	["Additional {item:14047} to Revered"] = "",
	-- {item:14047} Runecloth
	["Honored to Revered is 12,000 reputation: 240 turn-ins, 4,800 {item:14047}."] = "",

	-- Step 21: Additional Runecloth to Exalted
	-- {item:14047} Runecloth
	["Additional {item:14047} to Exalted"] = "",
	-- {item:14047} Runecloth · {npc:265756} Genn Fairweather · {area:17684} Fairweather Stables · {area:16638} Valanaar · {zone:2521} Zephras Isle
	["Revered to Exalted is 21,000 reputation: 420 turn-ins, 8,400 {item:14047}. {npc:265756} at the {area:17684} in {area:16638} on {zone:2521} sells Galestriders (20g) and Swift Galestriders (200g); see the Galestrider and Swift Galestrider guides for riding requirements."] = "",
}
