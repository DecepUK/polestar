-- Spanish (Spain) (esES): the guide forever/horde/40-50/01-stranglethorn-vale (forever/horde/40-50/01-stranglethorn-vale.guide).
-- Written by `forge i18n guides sync esES`, which keeps every translation (docs/TRANSLATING.md, "Guide texts").
-- Translate the right-hand sides; "" shows the English. Keep each {kind:id} as it is: the game shows its
-- name there in Spanish (Spain) (the English is listed above the line). A name the English has in the plural, as words,
-- may be written with the singular's token from its "plural, as words" line: "Bandidos ({npc:251918})", "{npc:251918} ×8".
-- A token marked "no name in this language" would show in English: write that name in Spanish (Spain) words instead.
-- The comments are rewritten by sync.
return {
	-- Step 1: Fly to Grom'gol
	-- {object:3202} Grom'gol (no name in this language: may be words)
	["Fly to {object:3202}"] = "Vuela a {object:3202}",

	-- Step 2: Grom'gol Base Camp
	-- {npc:5814} Innkeeper Thulbek
	["{npc:5814}, by the flight master: hearth back here after the trainer trip at 40"] = "",
	-- {object:2076} Bubbling Cauldron · {npc:2519} Kin'weelay · {quest:1261} Marg Speaks · {npc:4791} Nazeer Bloodpike · {area:496} Brackenwall Village
	["the {object:2076} beside {npc:2519}: {quest:1261}, for {npc:4791} in {area:496} on the Dustwallow guide, where the crabs drop the pendant"] = "",
	-- {npc:2464} Commander Aggro'gosh
	-- plural, as words: Lashtail Raptors = {npc:686} Lashtail Raptor
	["{npc:2464}: Lashtail Raptors"] = "",
	-- {npc:2465} Far Seer Mok'thardin · {quest:570} Mok'thardin's Enchantment
	["{npc:2465}: {quest:570} (deferred from 30-40/03 to run on-level)"] = "",
	-- {npc:2519} Kin'weelay · {quest:596} Bloody Bone Necklaces
	["{npc:2519}: {quest:596} (deferred from 30-40/03 to run on-level)"] = "",
	-- {npc:1148} Nerrist · {quest:97453} Weed Whacked
	["{npc:1148}: {quest:97453} (deferred from 30-40/03 to run on-level)"] = "",

	-- Step 3: Kin'weelay: The Gurubashi Legends of Old
	-- {npc:2519} Kin'weelay · {quest:95748} The Gurubashi Legends of Old
	["{npc:2519}: {quest:95748}, in Zul'Kunda"] = "",

	-- Step 4: Lashtail Raptors
	-- plural, as words: Lashtail Raptors = {npc:686} Lashtail Raptor
	["Lashtail Raptors"] = "Raptores colazote",
	-- {object:3202} Grom'gol (no name in this language: may be words) · {npc:2464} Commander Aggro'gosh · {npc:715} Hemet Nesingwary
	-- plural, as words: Lashtail Raptors = {npc:686} Lashtail Raptor
	["Just north of {object:3202}: Lashtail Raptors (35-36) hunt the jungle clearings and count for both {npc:2464} and {npc:715}."] = "",

	-- Step 5: Nesingwary's camp: Raptor Mastery
	-- {quest:195} Raptor Mastery
	["Nesingwary's camp: {quest:195}"] = "",
	["Head north up the road; the hunters camp on the hill above the river."] = "Ve al norte por el camino; los cazadores acampan en la colina sobre el río.",

	-- Step 6: Nesingwary's camp
	["Nesingwary's camp"] = "Campamento de Hemet Decautela",
	-- {object:3202} Grom'gol (no name in this language: may be words)
	-- plural, as words: Jungle Stalkers = {npc:687} Jungle Stalker
	["Take Hemet's next raptor hunt for the Jungle Stalkers south of {object:3202} later on this loop."] = "",

	-- Step 7: Sir S. J. Erlgadin
	-- {npc:718} Sir S. J. Erlgadin · {object:3202} Grom'gol (no name in this language: may be words)
	-- plural, as words: Shadowmaw Panthers = {npc:684} Shadowmaw Panther
	["{npc:718}: Shadowmaw Panthers (37-38) east of {object:3202}"] = "",

	-- Step 8: Ajeck Rouack
	-- {npc:717} Ajeck Rouack · {npc:729} Sin'Dall
	["{npc:717}: {npc:729} (37) on the hilltop just south-west of camp"] = "",

	-- Step 9: Nesingwary's camp
	["You missed this on the route's earlier visit here: it comes first now. It is quick and opens the quests after it."] = "Te perdiste esto en la visita anterior de la ruta a esta zona: ahora va primero. Es rápido y abre las misiones que le siguen.",

	-- Step 10: The Green Hills of Stranglethorn
	-- {npc:716} Barnil Stonepot · {quest:338} The Green Hills of Stranglethorn
	["{npc:716} collects the pages of {quest:338}: the trolls of the vale drop them now and then. Take his quest; each chapter he takes once you have all its pages."] = "{npc:716} colecciona las páginas de {quest:338}: los trols del valle las sueltan de vez en cuando. Acepta su misión; cada capítulo te lo recoge cuando tengas todas sus páginas.",

	-- Step 11: Chapter I
	-- {npc:716} Barnil Stonepot
	["{npc:716}: every page of chapter I is in your bags"] = "{npc:716}: todas las páginas del capítulo I están en tus bolsas",

	-- Step 12: Chapter II
	-- {npc:716} Barnil Stonepot
	["{npc:716}: every page of chapter II is in your bags"] = "{npc:716}: todas las páginas del capítulo II están en tus bolsas",

	-- Step 13: Chapter III
	-- {npc:716} Barnil Stonepot
	["{npc:716}: every page of chapter III is in your bags"] = "{npc:716}: todas las páginas del capítulo III están en tus bolsas",

	-- Step 14: Chapter IV
	-- {npc:716} Barnil Stonepot
	["{npc:716}: every page of chapter IV is in your bags"] = "{npc:716}: todas las páginas del capítulo IV están en tus bolsas",

	-- Step 15: The Green Hills of Stranglethorn
	-- {npc:716} Barnil Stonepot
	["{npc:716}: the four chapters"] = "{npc:716}: los cuatro capítulos",

	-- Step 16: Wendel Mathers
	-- {npc:218230} Wendel Mathers
	["Head east from Nesingwary's camp into the north-east Kurzen Compound: {npc:218230} sits in a cage at 44.2,8.0."] = "",
	-- {npc:218230} Wendel Mathers
	["{npc:218230}, caged in Kurzen Compound"] = "",

	-- Step 17: Kurzen Compound: Compound Cage Key
	-- {item:216616} Compound Cage Key
	["Kurzen Compound: {item:216616}"] = "",
	-- {npc:218230} Wendel Mathers · {item:216616} Compound Cage Key
	-- plural, as words: Kurzen Subchiefs = {npc:978} Kurzen Subchief
	["Work the Kurzen Subchiefs and Elites (35-38) along the outer eastern edge of the compound (48.5,4.0 to 48.5,6.5) for {npc:218230}'s {item:216616}, pulling one at a time."] = "",
	-- {item:216616} Compound Cage Key
	-- plural, as words: Kurzen Subchiefs = {npc:978} Kurzen Subchief
	["{item:216616}, from Kurzen Subchiefs and Elites"] = "",

	-- Step 18: Kurzen Compound: Fighter's Uniform
	["Kurzen Compound: Fighter's Uniform"] = "",
	-- {npc:218230} Wendel Mathers · {item:216617} Kurzen Fighter's Uniform · {item:4629} Supply Crate
	["Loot {npc:218230}'s {item:216617} from the {item:4629} at 49.5,7.8, then bring both back to his cage."] = "",
	-- {item:216617} Kurzen Fighter's Uniform · {object:424002} Kurzen Supply Crate (no name in this language: may be words)
	["{item:216617}, from {object:424002}"] = "",
	-- {npc:218230} Wendel Mathers · {quest:97048} Returning to Port · {npc:218229} Captain Aransas · {area:35} Booty Bay
	["{npc:218230}: {quest:97048}, for {npc:218229} in {area:35}"] = "",

	-- Step 19: Sin'Dall
	-- {npc:729} Sin'Dall
	["West past Nesingwary's camp: {npc:729} prowls the hilltop just south-west of the camp."] = "",

	-- Step 21: Zul'Kunda: Fall of Gurubashi
	-- {object:52} Fall of Gurubashi
	["Zul'Kunda: {object:52}"] = "",
	-- {object:52} Fall of Gurubashi
	["Head west to the southern edge of Zul'Kunda (22.9,12.1) for the {object:52} tablet, clear of the deeper temple."] = "",
	-- {object:52} Fall of Gurubashi
	["from the {object:52}, in the ruins"] = "",

	-- Step 22: Grom'gol: Lashtail Raptors
	-- {object:3202} Grom'gol (no name in this language: may be words)
	-- plural, as words: Lashtail Raptors = {npc:686} Lashtail Raptor
	["{object:3202}: Lashtail Raptors"] = "",
	-- {object:3202} Grom'gol (no name in this language: may be words)
	-- plural, as words: Shadowmaw Panthers = {npc:684} Shadowmaw Panther
	["Back south to {object:3202} for the Lashtail and Gurubashi tablet hand-ins, then head out for the reef, Mosh'Ogg and Shadowmaw Panthers."] = "",
	-- {npc:2464} Commander Aggro'gosh · {object:3202} Grom'gol (no name in this language: may be words)
	["{npc:2464}: Mosh'Ogg camp east of {object:3202}"] = "",

	-- Step 24: Kin'weelay: Locating the Lost City
	-- {npc:2519} Kin'weelay · {area:104} Vile Reef · {object:3202} Grom'gol (no name in this language: may be words)
	-- was: ["{npc:2519}: the cavern entrance under the {area:104}, west of the camp"] = "{npc:2519}: la entrada de la caverna bajo {area:104}, al oeste del campamento"
	["{npc:2519}: the cavern entrance under the {area:104}, west of {object:3202}"] = "",

	-- Step 25: Commander Aggro'gosh: Enemies in the Water
	-- {npc:2464} Commander Aggro'gosh · {quest:95773} Enemies in the Water
	["{npc:2464}: {quest:95773}, Brinescale naga just off the coast"] = "",

	-- Step 26: The Vile Reef
	-- {quest:95770} Locating the Lost City · {object:3202} Grom'gol (no name in this language: may be words) · {area:104} Vile Reef
	-- was: ["{quest:95770}: west of {object:3202}, swim out over the {area:104} and dive to the cavern entrance in the reef; the quest completes as you find it. Leave the cavern for now: the jungle stalkers are south along the coast."] = "{quest:95770}: al oeste de {object:3202}, nada sobre {area:104} y bucea hasta la entrada de la caverna en el arrecife; la misión se completa al encontrarla. Deja la caverna por ahora: los acechadores de la selva están al sur, a lo largo de la costa."
	["{quest:95770}: west of {object:3202}, swim out over the {area:104} and dive to the cavern entrance in the reef; the quest completes as you find it. Leave the cavern for now."] = "",
	-- {area:16550} Drowned City
	["the {area:16550}'s entrance, underwater"] = "la entrada de {area:16550}, bajo el agua",

	-- Step 27: Enemies in the Water
	-- {area:104} Vile Reef · {object:3202} Grom'gol (no name in this language: may be words)
	-- plural, as words: Brinescale Skirmishers = {npc:262397} Brinescale Skirmisher · Brinescale Tridents = {item:270305} Brinescale Trident
	["Just north of the {area:104} off the {object:3202} shore: Brinescale Skirmishers (36-38) patrol the outer water around the reef and drop Brinescale Tridents. Stay on the outer northern/western edge, clear of the elite Saltscale murlocs further south-east."] = "",

	-- Step 28: Snapjaw Crocolisks
	-- plural, as words: Snapjaw Crocolisks = {npc:1152} Snapjaw Crocolisk
	["Snapjaw Crocolisks"] = "Crocoliscos Quijaforte",
	-- {npc:2495} Drizzlik
	-- plural, as words: Snapjaw Crocolisks = {npc:1152} Snapjaw Crocolisk
	["East of Grom'gol, Snapjaw Crocolisks (35-36) line the river below the Mosh'Ogg hills; keep their skins for {npc:2495}."] = "",

	-- Step 29: Mosh'Ogg camp, Weeds and Tigresses
	["Mosh'Ogg camp, Weeds and Tigresses"] = "",
	-- {object:3202} Grom'gol (no name in this language: may be words)
	-- plural, as words: Carnivorous Weeds = {npc:269175} Carnivorous Weed · Mosh'Ogg Brutes = {npc:1142} Mosh'Ogg Brute · Shadowmaw Panthers = {npc:684} Shadowmaw Panther
	["Clear the eastern {object:3202} hills in one loop: Carnivorous Weeds west of Mosh'Ogg, Mosh'Ogg Brutes and Witch Doctors along the outer eastern and southern edges (38.2,30.1 to 36.7,31.9), and Shadowmaw Panthers and Tigresses south-east of {object:3202}."] = "",

	-- Step 30: Shadowmaw Panthers
	-- plural, as words: Shadowmaw Panthers = {npc:684} Shadowmaw Panther
	["Shadowmaw Panthers"] = "",
	-- {object:3202} Grom'gol (no name in this language: may be words)
	-- plural, as words: Shadowmaw Panthers = {npc:684} Shadowmaw Panther · Elder Shadowmaw Panthers = {npc:1713} Elder Shadowmaw Panther
	["Finish the Shadowmaw Panthers (37-38) in the same hills south-east of {object:3202}. They use Sneak, so they show only when you are close: pull them one at a time, and leave the Elder Shadowmaw Panthers (42-43) alone."] = "",

	-- Step 31: Grom'gol: Mosh'Ogg and Mok'thardin
	-- {object:3202} Grom'gol (no name in this language: may be words)
	["{object:3202}: Mosh'Ogg and Mok'thardin"] = "",
	-- {object:3202} Grom'gol (no name in this language: may be words) · {quest:97453} Weed Whacked · {quest:582} Headhunting
	["Back to {object:3202} to turn in Mosh'Ogg, {quest:97453} and Mok'thardin, then grab {quest:582} for Zul'Kunda."] = "",
	-- {npc:2465} Far Seer Mok'thardin · {area:35} Booty Bay
	-- plural, as words: Jungle Stalkers = {npc:687} Jungle Stalker
	["{npc:2465}: Jungle Stalkers after {area:35}"] = "",

	-- Step 34: Zul'Kunda: Bloodscalp Headhunters
	-- plural, as words: Bloodscalp Headhunters = {npc:671} Bloodscalp Headhunter
	["Zul'Kunda: Bloodscalp Headhunters"] = "",
	-- {quest:596} Bloody Bone Necklaces
	-- plural, as words: Bloodscalp Headhunters = {npc:671} Bloodscalp Headhunter
	["North-west to the southern edge of Zul'Kunda for Bloodscalp Headhunters and {quest:596}."] = "",

	-- Step 35: Nesingwary's camp: Panther Mastery
	-- {quest:192} Panther Mastery
	["Nesingwary's camp: {quest:192}"] = "",
	-- {npc:718} Sir S. J. Erlgadin
	-- plural, as words: Shadowmaw Panthers = {npc:684} Shadowmaw Panther
	["Quick stop east at Nesingwary's camp to hand in Shadowmaw Panthers to {npc:718}."] = "",

	-- Step 36: Nesingwary's camp: Bhag'thera
	-- {npc:728} Bhag'thera
	["Nesingwary's camp: {npc:728}"] = "",
	-- {npc:718} Sir S. J. Erlgadin · {npc:728} Bhag'thera
	["{npc:718}: {npc:728} (group)"] = "",

	-- Step 37: Grom'gol Base Camp: Headhunting
	-- {npc:2497} Nimboya · {quest:584} Bloodscalp Clan Heads · {npc:1061} Gan'zulah · {object:3202} Grom'gol (no name in this language: may be words)
	["{npc:2497}: {quest:584} ({npc:1061} 41 waits for 40-50/02's {object:3202} landing at 42.5+)"] = "",
	-- {npc:2519} Kin'weelay · {quest:598} Split Bone Necklace
	["{npc:2519}: {quest:598}, the northern Skullsplitter ruins later in this guide"] = "",

	-- Step 38: Fly to Booty Bay
	-- {area:35} Booty Bay
	["Fly to {area:35}"] = "Vuela a {area:35}",
	-- {object:3202} Grom'gol (no name in this language: may be words)
	["{object:3202} flight master"] = "Maestro de vuelo de {object:3202}",

	-- Step 39: Captain Aransas
	-- {npc:218229} Captain Aransas · {area:35} Booty Bay
	["{npc:218229} stands on the {area:35} docks."] = "",
	-- {npc:218229} Captain Aransas · {area:35} Booty Bay
	["{npc:218229}, {area:35} docks"] = "",

	-- Step 40: Drizzlik
	-- {npc:2495} Drizzlik
	["{npc:2495}'s shop is in the building east of the inn."] = "La tienda de {npc:2495} está en el edificio al este de la posada.",
	-- {npc:2495} Drizzlik
	["{npc:2495}: the Snapjaw skins gathered earlier; inside"] = "",

	-- Step 41: Booty Bay
	-- {area:35} Booty Bay
	["Gringer, the flight master, waits on {area:35}'s upper deck. The quest givers stand on the boardwalks around the harbour and in the inn."] = "Gringer, el maestro de vuelo, espera en la cubierta superior de {area:35}. Los que dan misiones están en las pasarelas alrededor del puerto y en la posada.",
	-- {npc:2495} Drizzlik · {npc:2635} Elder Saltwater Crocolisk · {object:3202} Grom'gol (no name in this language: may be words)
	["{npc:2495}: the {npc:2635} suns on the coast north of {object:3202} (optional)"] = "",

	-- Step 42: Kebok
	-- {npc:737} Kebok
	["{npc:737} stands upstairs, beside the flight master."] = "{npc:737} está en el piso de arriba, junto al maestro de vuelo.",
	-- {npc:737} Kebok
	-- plural, as words: Tumbled Crystals = {item:4106} Tumbled Crystal
	["{npc:737}: the Tumbled Crystals from the earlier Stranglethorn guide"] = "{npc:737}: los cristales rodados ({item:4106}) de la guía anterior de Tuercespina",

	-- Step 43: Kebok
	-- {npc:737} Kebok
	["{npc:737}, upstairs, has his next errand now: the Skullsplitter tusks come from the trolls of Zul'Mamwe, later on this loop."] = "{npc:737}, en el piso de arriba, ya tiene su siguiente encargo: los colmillos Machacacráneos los sueltan los trols de Zul'Mamwe, más adelante en este recorrido.",
	-- {npc:737} Kebok
	["{npc:737}, upstairs"] = "{npc:737}, en el piso de arriba",

	-- Step 44: Krazek: Dream Dust in the Swamp
	-- {npc:773} Krazek · {item:11176} Dream Dust · {zone:1435} Swamp of Sorrows
	["{npc:773}, upstairs in the inn, takes Kravel's rumor and wants {item:11176} from the whelps on your way into the {zone:1435}."] = "",
	-- {npc:773} Krazek · {quest:1115} The Rumormonger
	["{npc:773}, upstairs in the inn: {quest:1115}"] = "",
	-- {npc:773} Krazek · {quest:1116} Dream Dust in the Swamp · {zone:1435} Swamp of Sorrows
	["{npc:773}: {quest:1116}, from whelps in western {zone:1435}"] = "",

	-- Step 45: Krazek: Dream Dust in the Swamp
	-- {npc:773} Krazek
	["{npc:773}: catch-up if 1115 was handed in before this guide"] = "",

	-- Step 46: Krazek: Rumors for Kravel
	-- {npc:773} Krazek · {npc:4452} Kravel Koalbeard · {area:2240} Mirage Raceway · {zone:1444} Feralas · {zone:1446} Tanaris
	["{npc:773}, upstairs in the inn, sends word back to {npc:4452} at the {area:2240} (handed in on the {zone:1444} & {zone:1446} guide's raceway stop)."] = "",

	-- Step 47: Booty Bay
	-- {npc:4631} Wharfmaster Lozgil
	["{npc:4631}, on the docks: Gazlowe's letter, if you carry it"] = "{npc:4631}, en los muelles: la carta de Gazlowe, si la llevas",
	-- {npc:4631} Wharfmaster Lozgil · {quest:97332} Twice Misplaced Trust · {npc:259961} Wharfmaster Whizzbuzz · {area:16727} Powderfuse Port · {zone:2548} Riverglades
	["{npc:4631}: {quest:97332}, after Zimmix's rescue; the package goes to {npc:259961} at {area:16727}, in the {zone:2548} guide"] = "{npc:4631}: {quest:97332}, tras el rescate de Zimmix; el paquete va para {npc:259961} en {area:16727}, en la guía de {zone:2548}",
	["\"Sea Wolf\" MacKinley, on the top floor"] = "MacKinley «Lobo de Mar», en el piso superior",
	-- {npc:2496} Baron Revilgaz
	["{npc:2496}, on the balcony beside MacKinley"] = "{npc:2496}, en el balcón junto a MacKinley",
	-- {npc:2496} Baron Revilgaz · {area:37} Lake Nazferiti
	["{npc:2496}: Cozzle's footlocker is in his house by {area:37}, on your way north to Nesingwary"] = "",
	["Inside"] = "Dentro",

	-- Step 48: Bloodsail Correspondence
	-- {area:35} Booty Bay
	["Leave town by the tunnel; the note lies in the pirates' cove just north of {area:35}."] = "Sal del pueblo por el túnel; la nota está en la cala pirata justo al norte de {area:35}.",

	-- Step 50: Jungle Stalkers
	-- plural, as words: Jungle Stalkers = {npc:687} Jungle Stalker
	["Jungle Stalkers"] = "Acechadores de la selva",
	-- {area:35} Booty Bay · {object:3202} Grom'gol (no name in this language: may be words) · {npc:715} Hemet Nesingwary · {npc:730} Tethis · {quest:196} Raptor Mastery
	-- plural, as words: Jungle Stalkers = {npc:687} Jungle Stalker
	["North out of {area:35} and west of the road, the Jungle Stalkers (40-41) hunt the coast south of {object:3202}: take them for both Mok'thardin and {npc:715} in one pass. Pull one at a time and rest between fights.\nCareful: {npc:730}, a level 43 elite raptor, roams among the stalkers: leave him for {quest:196}'s group step."] = "",
	-- was: ["The naga explorers on the coast south of here (43-44) are for Bloads and Mok'thardin: keep both quests for your Stranglethorn stop at about 45."] = "Los exploradores naga de la costa al sur de aquí (43-44) son para Bloads y Mok'thardin: guarda ambas misiones para tu parada en Tuercespina sobre el nivel 45."
	["The naga explorers on the coast south of here (42-43) are for Bloads and Mok'thardin: keep both quests for your Stranglethorn stop at about 43."] = "",

	-- Step 52: Venture Co. mine
	["Venture Co. mine"] = "Mina de Ventura y Cía.",
	-- plural, as words: Shadowmaw Panthers = {npc:684} Shadowmaw Panther
	["East of the road, the goblins of the Venture Co. dig at the mine; work the Strip Miners (40-41) on the western slope and leave the level 42 Foremen and Surveyors further inside.\nCareful: Stealthed Shadowmaw Panthers and Stranglethorn Tigresses roam the area around the camp."] = "",

	-- Step 53: Foreman Cozzle's house
	-- {npc:4723} Foreman Cozzle
	["{npc:4723}'s house"] = "",
	-- {npc:4723} Foreman Cozzle · {area:37} Lake Nazferiti
	-- plural, as words: Venture Co. Agents = {npc:260429} Venture Co. Agent
	["North-east of Grom'gol: {npc:4723}'s house stands on the north shore of {area:37}. {npc:4723} (38) carries the key to his footlocker, inside the house; the Venture Co. Agents (39) stand in and around it: pull them one at a time."] = "",
	-- {object:20691} Cozzle's Footlocker
	["{object:20691}, inside the house"] = "",

	-- Step 54: Mistvale gorillas
	["Mistvale gorillas"] = "Gorilas de Velo de Bruma",
	-- {area:1737} Mistvale Valley · {quest:348} Stranglethorn Fever · {zone:2548} Riverglades
	-- plural, as words: Elder Mistvale Gorillas = {npc:1557} Elder Mistvale Gorilla
	["South of Grom'gol into {area:1737}: the Elder Mistvale Gorillas (40-41) roam around Unbagwa and drop both the sinew and the giblets. Any of them can drop a fang: if you will take {quest:348} with a group, keep ten for Unbagwa, whose Mokk (44) waits for your Stranglethorn stop after the {zone:2548}.\nCareful: the Elder Mistvale Gorillas (40-41) stand close together in the valley: pull one at a time."] = "",
	-- {quest:348} Stranglethorn Fever
	["Keep fangs from these same elders for Unbagwa ({quest:348}, with a group)."] = "Guarda colmillos de estos mismos ancianos para Unbagwa ({quest:348}, en grupo).",

	-- Step 55: Booty Bay
	-- {area:35} Booty Bay
	["Head south to {area:35}. Shaky Phillipe waits on the docks."] = "Ve al sur hasta {area:35}. \"Trémulo\" Phillipe espera en los muelles.",
	-- {npc:2496} Baron Revilgaz
	["{npc:2496}, on the balcony"] = "",
	-- {npc:2496} Baron Revilgaz · {area:2240} Mirage Raceway · {zone:1444} Feralas · {zone:1446} Tanaris
	["{npc:2496}: for Pozzik at the {area:2240}, on the {zone:1444} & {zone:1446} guide's way"] = "",
	-- {npc:737} Kebok
	["{npc:737}, upstairs: the tusks come from the Skullsplitters, later on this loop"] = "",
	-- {zone:2548} Riverglades
	-- was: ["MacKinley: keep it, the ghost pirates (43-44) wait for your Stranglethorn stop at about 45"] = "MacKinley: guárdala, los piratas fantasma (43-44) esperan a tu parada en Tuercespina sobre el nivel 45"
	["MacKinley: keep it, the ghost pirates (43-44) wait for your Stranglethorn stop after the {zone:2548}"] = "",
	-- {npc:2493} Dizzy One-Eye · {area:43} Wild Shore · {zone:2548} Riverglades
	["{npc:2493}: keep it for the {area:43} after the {zone:2548}"] = "",
	-- {npc:2487} Fleet Master Seahorn · {area:43} Wild Shore · {zone:2548} Riverglades
	["{npc:2487}: keep it for the {area:43} after the {zone:2548}"] = "",
	-- {npc:2488} Deeg · {area:43} Wild Shore · {zone:2548} Riverglades
	["{npc:2488}, on the top floor: keep it for the {area:43} after the {zone:2548}"] = "",

	-- Step 56: "Sea Wolf" MacKinley
	["\"Sea Wolf\" MacKinley"] = "",
	-- {quest:2872} Stoley's Debt · {npc:2491} Whiskey Slim · {area:35} Booty Bay
	["\"Sea Wolf\" MacKinley, on the top floor, offers {quest:2872} from level 40: pick it up now ({npc:2491}'s Lost Grog waits for your next {area:35} stop on 40-50/02)."] = "",
	-- {quest:2872} Stoley's Debt · {zone:1446} Tanaris
	["MacKinley, on the top floor: {quest:2872}, for Stoley in {zone:1446}"] = "",

	-- Step 57: Fin Fizracket
	-- {quest:348} Stranglethorn Fever · {npc:1449} Witch Doctor Unbagwa · {npc:1514} Mokk the Savage
	["Group quest: {quest:348} ends at {npc:1449} in Mistvale. Hand him ten gorilla fangs and he calls three waves of gorillas (41-42), one after another, then {npc:1514} (44). In players' recordings, 12 of the 27 people who started it died there. Take it if you have a friend or two along."] = "Misión de grupo: {quest:348} termina con {npc:1449} en el Valle del Velo de Bruma. Dale diez colmillos de gorila y llama a tres oleadas de gorilas (41-42), una tras otra, y luego a {npc:1514} (44). En las grabaciones de los jugadores, 12 de las 27 personas que la empezaron murieron allí. Acéptala si vas con un amigo o dos.",
	-- {npc:2486} Fin Fizracket · {zone:1444} Feralas · {object:3202} Grom'gol (no name in this language: may be words)
	["{npc:2486}, beside the inn: Unbagwa's part on the {zone:1444} guide's {object:3202} stop"] = "{npc:2486}, junto a la posada: la parte de Unbagwa, en la parada de {object:3202} de la guía de {zone:1444}",

	-- Step 58: The Bloodsail ships
	["The Bloodsail ships"] = "Los barcos Velasangre",
	-- {quest:624} Cortello's Riddle · {area:43} Wild Shore · {zone:1435} Swamp of Sorrows · {zone:1445} Dustwallow Marsh · {zone:1425} Hinterlands
	["The scroll, {quest:624}, lies on the decks of the three ships off the {area:43}, crewed by pirates of 42-45 who come in pairs, with captains of 45-48: take it with a group. Its chain runs on through the {zone:1435}, {zone:1445} and the {zone:1425}."] = "El pergamino, {quest:624}, está en las cubiertas de los tres barcos frente a {area:43}, tripulados por piratas de nivel 42-45 que van en parejas, con capitanes de 45-48: hazlo en grupo. Su cadena continúa por {zone:1435}, {zone:1445} y {zone:1425}.",
	-- {zone:1435} Swamp of Sorrows
	["for a later stop in the {zone:1435}"] = "para una parada posterior en {zone:1435}",

	-- Step 59: Fly to Grom'gol
	-- {object:3202} Grom'gol (no name in this language: may be words)
	["Fly back to {object:3202}: Zul'Mamwe's Skullsplitters are just east of it."] = "Vuela de vuelta a {object:3202}: los Machacacráneos de Zul'Mamwe están justo al este.",
	-- {area:35} Booty Bay
	["{area:35} flight master"] = "Maestro de vuelo de {area:35}",

	-- Step 61: Zul'Mamwe
	["Zul'Mamwe"] = "Zul'Mamwe",
	["The warriors in the northern ruins (39-40) drop both tusks and necklaces. Pull from the edge; leave the chief and his two guards to the south alone."] = "",

	-- Step 62: Kin'weelay
	-- {object:3202} Grom'gol (no name in this language: may be words)
	["Head west to {object:3202}."] = "Ve al oeste hasta {object:3202}.",

	-- Step 63: Grom'gol Base Camp
	-- {npc:2464} Commander Aggro'gosh · {npc:256418} Krom'rosh · {area:16743} Rog'mar · {zone:2548} Riverglades
	["{npc:2464}: for {npc:256418} in {area:16743}, the {zone:2548}' Horde fort, in the next guide"] = "{npc:2464}: para {npc:256418} en {area:16743}, el fuerte de la Horda en {zone:2548}, en la siguiente guía",
	-- {quest:584} Bloodscalp Clan Heads · {quest:570} Mok'thardin's Enchantment · {quest:621} Zanzil's Secret · {npc:737} Kebok · {area:35} Booty Bay · {zone:2548} Riverglades
	["Keep {quest:584} (584), {quest:570}, {quest:621} and {npc:737}'s tusks: Zul'Kunda's chiefs (41), Zanzil's camps, the naga coast and {area:35} come on your Stranglethorn stop after the {zone:2548}."] = "",

	-- Step 64: Riding at 40
	["Riding at 40"] = "Equitación a nivel 40",
	-- {zone:2548} Riverglades · {quest:97194} Learning to Ride · {object:3202} Grom'gol (no name in this language: may be words) · {zone:1454} Orgrimmar · {npc:4752} Kildar · {object:172958} Valley of Honor · {npc:3362} Ogunaro Wolfrunner · {zone:1444} Feralas
	["Riding needs level 40 and costs 100 gold, and the {zone:2548} after Stranglethorn are a long walk without it. Your first mount is free: take the trainer's quest, {quest:97194}, as you train, then the mount quest at the stables beside the trainer. Take the zeppelin from {object:3202}'s tower to {zone:1454}: {npc:4752} teaches Orcs in the {object:172958}, by {npc:3362}'s kennel (more wolves 20 gold each). Then hearth back to {object:3202}, or take the zeppelin if your hearthstone is cooling down. Short of gold? Skip this step: the {zone:1444} guide passes {zone:1454} again at about 45."] = "",
	-- {quest:97194} Learning to Ride
	["{quest:97194}: take it as you train"] = "",
	-- {npc:4752} Kildar
	["{npc:4752}, riding trainer"] = "{npc:4752}, instructor de equitación",

	-- Step 65: Learning to Ride to Ogunaro Wolfrunner
	-- {quest:97194} Learning to Ride · {npc:3362} Ogunaro Wolfrunner
	["{quest:97194} to {npc:3362}"] = "",
	-- {npc:3362} Ogunaro Wolfrunner · {quest:97194} Learning to Ride
	["{npc:3362} takes {quest:97194} once you have trained, then gives you your first wolf for free through the next quest."] = "",

	-- Step 66: Your free wolf
	["Your free wolf"] = "",
	-- {npc:3362} Ogunaro Wolfrunner · {quest:96994} Your First Riding Wolf
	["{npc:3362}'s {quest:96994}: talk to each wolf on show, then go back to {npc:3362} and pick the one you like as your reward. It's free, one first mount per character."] = "",
	["pick your wolf"] = "",

	-- Step 67: Riding at 40
	-- {zone:2548} Riverglades · {quest:97200} Learning to Ride · {object:3202} Grom'gol (no name in this language: may be words) · {zone:1454} Orgrimmar · {zone:1411} Durotar · {area:367} Sen'jin Village · {npc:7953} Xar'Ti · {npc:7952} Zjolnir · {zone:1444} Feralas
	["Riding needs level 40 and costs 100 gold, and the {zone:2548} after Stranglethorn are a long walk without it. Your first mount is free: take the trainer's quest, {quest:97200}, as you train, then the mount quest at the stables beside the trainer. Take the zeppelin from {object:3202}'s tower to {zone:1454} and go south down the {zone:1411} road to {area:367}: {npc:7953} teaches Trolls there, with {npc:7952}'s raptors (more colours 20 gold each). Then hearth back to {object:3202}, or take the zeppelin from {zone:1454} if your hearthstone is cooling down. Short of gold? Skip this step: the {zone:1444} guide passes {zone:1454} again at about 45."] = "",
	-- {quest:97200} Learning to Ride
	["{quest:97200}: take it as you train"] = "",
	-- {npc:7953} Xar'Ti
	["{npc:7953}, riding trainer"] = "{npc:7953}, instructor de equitación",

	-- Step 68: Learning to Ride to Zjolnir
	-- {quest:97200} Learning to Ride · {npc:7952} Zjolnir
	["{quest:97200} to {npc:7952}"] = "",
	-- {npc:7952} Zjolnir · {quest:97200} Learning to Ride
	["{npc:7952} takes {quest:97200} once you have trained, then gives you your first raptor for free through the next quest."] = "",

	-- Step 69: Your free raptor
	["Your free raptor"] = "",
	-- {npc:7952} Zjolnir · {quest:96989} Your First Riding Raptor
	["{npc:7952}'s {quest:96989}: talk to each raptor on show, then go back to {npc:7952} and pick the one you like as your reward. It's free, one first mount per character."] = "",
	["pick your raptor"] = "",

	-- Step 70: Riding at 40
	-- {zone:2548} Riverglades · {quest:97204} Learning to Ride · {object:3202} Grom'gol (no name in this language: may be words) · {zone:1454} Orgrimmar · {zone:1456} Thunder Bluff · {area:222} Bloodhoof Village · {npc:3690} Kar Stormsinger · {npc:3685} Harb Clawhoof · {zone:1444} Feralas
	["Riding needs level 40 and costs 100 gold, and the {zone:2548} after Stranglethorn are a long walk without it. Your first mount is free: take the trainer's quest, {quest:97204}, as you train, then the mount quest at the stables beside the trainer. Take the zeppelin from {object:3202}'s tower to {zone:1454}, fly to {zone:1456} and ride down to {area:222}: {npc:3690} teaches Tauren there, with {npc:3685}'s kodos (more colours 20 gold each). Then hearth back to {object:3202}, or fly back to {zone:1454} for the {object:3202} zeppelin if your hearthstone is cooling down. Short of gold? Skip this step: the {zone:1444} guide passes {zone:1456} again at about 45."] = "",
	-- {quest:97204} Learning to Ride
	["{quest:97204}: take it as you train"] = "",
	-- {npc:3690} Kar Stormsinger
	["{npc:3690}, riding trainer"] = "{npc:3690}, instructor de equitación",

	-- Step 71: Learning to Ride to Harb Clawhoof
	-- {quest:97204} Learning to Ride · {npc:3685} Harb Clawhoof
	["{quest:97204} to {npc:3685}"] = "",
	-- {npc:3685} Harb Clawhoof · {quest:97204} Learning to Ride
	["{npc:3685} takes {quest:97204} once you have trained, then gives you your first kodo for free through the next quest."] = "",

	-- Step 72: Your free kodo
	["Your free kodo"] = "",
	-- {npc:3685} Harb Clawhoof · {quest:96982} Your First Riding Kodo
	["{npc:3685}'s {quest:96982}: talk to each kodo on show, then go back to {npc:3685} and pick the one you like as your reward. It's free, one first mount per character."] = "",
	["pick your kodo"] = "",

	-- Step 73: Riding at 40
	-- {zone:2548} Riverglades · {npc:265756} Genn Fairweather · {quest:97018} Learning to Ride · {object:3202} Grom'gol (no name in this language: may be words) · {zone:1454} Orgrimmar · {zone:1456} Thunder Bluff · {zone:2521} Zephras Isle · {area:17045} Skywatcher Plateau · {area:17684} Fairweather Stables · {area:16638} Valanaar · {zone:1444} Feralas
	["Riding needs level 40 and costs 100 gold, and the {zone:2548} after Stranglethorn are a long walk without it. Your first Galestrider is free: take {npc:265756}'s quest, {quest:97018}, as you train, then his mount quest. Take the zeppelin from {object:3202}'s tower to {zone:1454} and fly to {zone:1456}: the skyboat to {zone:2521} leaves the cliffs south of {area:17045}, north of {zone:1456}, about every five minutes, and {npc:265756} teaches Skyborne at the {area:17684} in {area:16638}. Then hearth back to {object:3202}, or go back to {zone:1454} for the {object:3202} zeppelin if your hearthstone is cooling down. Short of gold? Skip this step: the {zone:1444} guide passes {zone:1454} again at about 45."] = "",
	-- {npc:265756} Genn Fairweather · {area:17684} Fairweather Stables · {area:16638} Valanaar
	["{npc:265756}, riding trainer, at the {area:17684} in {area:16638}"] = "{npc:265756}, instructor de equitación, en {area:17684}, en {area:16638}",

	-- Step 74: Riding at 40
	-- {zone:2548} Riverglades · {quest:97203} Learning to Ride · {object:3202} Grom'gol (no name in this language: may be words) · {zone:1458} Undercity · {npc:4773} Velma Warnam · {area:159} Brill · {npc:4731} Zachariah Post · {zone:1444} Feralas · {zone:1446} Tanaris
	["Riding needs level 40 and costs 100 gold, and the {zone:2548} after Stranglethorn are a long walk without it. Your first mount is free: take the trainer's quest, {quest:97203}, as you train, then the mount quest at the stables beside the trainer. Take the zeppelin from {object:3202}'s tower to the {zone:1458}'s towers: {npc:4773} teaches the Forsaken in {area:159}, a short ride north, with {npc:4731}'s skeletal horses (more colours 20 gold each). Then hearth back to {object:3202}, or take the zeppelin if your hearthstone is cooling down. Short of gold? Skip this step: the {zone:1444} & {zone:1446} guide passes the {zone:1458} again at about 45."] = "",
	-- {quest:97203} Learning to Ride
	["{quest:97203}: take it as you train"] = "",
	-- {npc:4773} Velma Warnam
	["{npc:4773}, riding trainer"] = "{npc:4773}, instructora de equitación",

	-- Step 75: Learning to Ride to Zachariah Post
	-- {quest:97203} Learning to Ride · {npc:4731} Zachariah Post
	["{quest:97203} to {npc:4731}"] = "",
	-- {npc:4731} Zachariah Post · {quest:97203} Learning to Ride
	["{npc:4731} takes {quest:97203} once you have trained, then gives you your first skeletal horse for free through the next quest."] = "",

	-- Step 76: Your free skeletal horse
	["Your free skeletal horse"] = "",
	-- {npc:4731} Zachariah Post · {quest:96997} A Steed in Death as They Were in Life
	["{npc:4731}'s {quest:96997}: talk to each skeletal horse on show, then go back to {npc:4731} and pick the one you like as your reward. It's free, one first mount per character."] = "",
	["pick your skeletal horse"] = "",

	-- Step 77: Your mount at 40
	["Your mount at 40"] = "Tu montura a nivel 40",
	-- {zone:1454} Orgrimmar · {object:172960} Cleft of Shadow · {npc:6251} Strahad Farsan · {area:392} Ratchet · {zone:1444} Feralas
	["Warlocks don't buy riding: your mount is the Felsteed, from your class quest. Zevrost in {zone:1454}'s {object:172960} starts it and {npc:6251} in {area:392} teaches it, both on the {zone:1444} guide's {zone:1454} stop at about 45."] = "Los brujos no compran equitación: su montura es el Corcel vil, de la misión de clase. Zevrost, en el {object:172960} de {zone:1454}, la inicia y {npc:6251}, en {area:392}, la enseña; ambos están en la parada de {zone:1454} de la guía de {zone:1444}, sobre el nivel 45.",
	-- {zone:1454} Orgrimmar · {npc:6251} Strahad Farsan · {area:392} Ratchet · {zone:1444} Feralas
	["Felsteed: Zevrost in {zone:1454}, then {npc:6251} in {area:392}, on the {zone:1444} guide's {zone:1454} stop."] = "Corcel vil: Zevrost en {zone:1454}, luego {npc:6251} en {area:392}, en la parada de {zone:1454} de la guía de {zone:1444}.",

	-- Step 79: Nesingwary's Expedition
	["Head north up the road to the hunters' camp."] = "Ve al norte por el camino hasta el campamento de los cazadores.",

	-- Step 81: Raptor Mastery
	-- {npc:730} Tethis
	["These are elite mobs: grouping up is encouraged, look for people to do it with. {npc:730} is a level 43 elite: most classes solo it at level 45, but you may need help. Skip it if you are alone."] = "Son enemigos élite: se recomienda ir en grupo, busca gente con quien hacerlo. {npc:730} es un élite de nivel 43: la mayoría de clases lo hacen solas a nivel 45, pero puede que necesites ayuda. Sáltalo si vas solo.",

	-- Step 82: Panther Mastery
	-- {npc:728} Bhag'thera
	["These are elite mobs: grouping up is encouraged, look for people to do it with. {npc:728} is a level 40 elite: most classes solo it at level 42, but you may need help. Skip it if you are alone."] = "Son enemigos élite: se recomienda ir en grupo, busca gente con quien hacerlo. {npc:728} es un élite de nivel 40: la mayoría de clases lo hacen solas a nivel 42, pero puede que necesites ayuda. Sáltalo si vas solo.",

	-- Step 86: Big Game Hunter
	-- {npc:731} King Bangalash
	["These are elite mobs: grouping up is encouraged, look for people to do it with. {npc:731} is a level 43 elite: most classes solo it at level 45, but you may need help. Skip it if you are alone.\nCareful: Tigers and stealthed shadowmaw panthers roam close to him. Clear them before you pull him. When he is pulled, {npc:731} calls for help from creatures within 20 yd."] = "Son enemigos élite: se recomienda ir en grupo, busca gente con quien hacerlo. {npc:731} es un élite de nivel 43: la mayoría de clases lo hacen solas a nivel 45, pero puede que necesites ayuda. Sáltalo si vas solo.\nCuidado: tigres y panteras Faucesombría en sigilo rondan cerca de él. Límpialos antes de atraerlo. Al atraerlo, {npc:731} pide ayuda a las criaturas a menos de 20 m.",

	-- Step 90: Western swamp: Dream Dust in the Swamp
	-- {quest:1116} Dream Dust in the Swamp
	["Western swamp: {quest:1116}"] = "",
	-- {zone:1431} Duskwood · {zone:1430} Deadwind Pass · {zone:1435} Swamp of Sorrows
	-- plural, as words: Dreaming Whelps = {npc:741} Dreaming Whelp
	["Follow the road east from {zone:1431} through {zone:1430} into the {zone:1435}, and dip south of the road (12.9,66.8 to 11.4,57.3) to kill Adolescent and Dreaming Whelps (34-36) for ten Specks of Dream Dust."] = "",
	-- {item:5803} Speck of Dream Dust
	-- plural, as words: Dreaming Whelps = {npc:741} Dreaming Whelp
	["{item:5803}, from Adolescent and Dreaming Whelps"] = "",

	-- Step 92: Into the Swamp of Sorrows
	-- {zone:1435} Swamp of Sorrows
	["Into the {zone:1435}"] = "Hacia {zone:1435}",
	-- {area:657} Harborage · {zone:1430} Deadwind Pass · {npc:254775} Karana · {npc:254770} Pelluk · {npc:1776} Magtoor
	["Head north-east to the {area:657}, the draenei camp just off the road where it comes in from {zone:1430}: {npc:254775}, {npc:254770} and {npc:1776} stand here."] = "",
	-- {npc:254775} Karana · {quest:93429} Blood of My Blood
	-- plural, as words: Lost Ones = {npc:254797} Lost One
	["{npc:254775}: {quest:93429}, Lost Ones to the east"] = "",
	-- {npc:254770} Pelluk · {quest:93430} Taking the Bait Back
	["{npc:254770}: {quest:93430}, Lost One Fishermen to the east"] = "",

	-- Step 94: Stonard
	-- {area:75} Stonard
	["Head east to {area:75}, in the reeds south of the road."] = "Ve al este hasta {area:75}, entre los juncos al sur del camino.",
	-- {npc:5591} Dar
	["{npc:5591}, inside"] = "{npc:5591}, dentro",
	-- {npc:1442} Helgrum the Swift
	["{npc:1442}, upstairs"] = "{npc:1442}, en el piso de arriba",
	-- {npc:1443} Fel'zerul
	["{npc:1443}, on the top floor"] = "",

	-- Step 95: Sawtooth crocolisks
	["Sawtooth crocolisks"] = "Crocoliscos Denteserra",
	-- {npc:5391} Galen Goodward · {area:75} Stonard
	["The crocolisks wallow in the pools around {npc:5391}'s camp and south towards {area:75}; about one in four drops a flank."] = "Los crocoliscos se revuelcan en las charcas alrededor del campamento de {npc:5391} y hacia el sur hasta {area:75}; uno de cada cuatro, más o menos, suelta un flanco.",

	-- Step 96: Noboru the Cudgel
	-- {area:76} Fallow Sanctuary
	["Noboru wanders the clearing south-west of the {area:76}; his cudgel starts a quest."] = "Noboru el Garrote deambula por el claro al suroeste de {area:76}; su garrote inicia una misión.",

	-- Step 97: Northern swamp: Lost Ones and Draenethyst Crystals
	-- {quest:1389} Draenethyst Crystals
	-- plural, as words: Lost Ones = {npc:254797} Lost One
	["Northern swamp: Lost Ones and {quest:1389}"] = "",
	-- {area:76} Fallow Sanctuary · {npc:254770} Pelluk · {item:258530} Lucky Lure · {npc:254775} Karana · {quest:1389} Draenethyst Crystals · {npc:5391} Galen Goodward
	-- plural, as words: Lost One Hunters = {npc:759} Lost One Hunter
	["Head north-east into the {area:76} and the northern marsh around 55.8,29.1: kill Lost One Fishermen (35-36) for {npc:254770}'s {item:258530}, Lost One Hunters and Muckdwellers (36-37) for {npc:254775}, and gather six {quest:1389} along the way up to {npc:5391}'s cage."] = "",
	-- {item:258530} Lucky Lure
	["{item:258530}, from Lost One Fishermen"] = "",
	-- plural, as words: Lost One Hunters = {npc:759} Lost One Hunter
	["Lost One Hunters, Muckdwellers, Seers or Riftseekers"] = "",

	-- Step 98: Galen's Escape
	-- {npc:5391} Galen Goodward · {area:76} Fallow Sanctuary
	["{npc:5391} is held in the {area:76} in the swamp's north-east. Free him and follow him out, fighting off the swamp creatures that chase him."] = "{npc:5391} está preso en {area:76}, al noreste del pantano. Libéralo y síguelo, defendiéndolo de las criaturas del pantano que lo persiguen.",

	-- Step 99: Galen's Strongbox
	-- {area:75} Stonard
	["His strongbox waits at his old camp north of {area:75}, on the way back west."] = "Su caja fuerte espera en su antiguo campamento al norte de {area:75}, de camino de vuelta al oeste.",

	-- Step 100: Harborage
	-- {area:657} Harborage · {zone:1430} Deadwind Pass
	["Head west along the road to the draenei camp at the {area:657}, near the way in from {zone:1430}."] = "",

	-- Step 104: Pool of Tears
	-- {area:75} Stonard · {quest:1424} Pool of Tears
	["Back east along the road, past {area:75}: the Atal'ai artifacts lie in the water and on the banks of the {quest:1424}. Only Sawfin Frenzies (38-40) swim there."] = "",

	-- Step 105: Misty Reed Post
	-- {npc:5592} Tok'Kar
	-- plural, as words: Sawtooth Snappers = {npc:1087} Sawtooth Snapper
	["Follow the road south-east to the small Horde post on the shore: {npc:5592} takes the crocolisk flanks. The Sawtooth Snappers (41-42) and Katar's murlocs wait for your next swamp visit."] = "",
	-- {npc:5592} Tok'Kar
	-- plural, as words: Sawtooth Snappers = {npc:1087} Sawtooth Snapper
	["{npc:5592}: the Sawtooth Snappers (41-42) wait for your next swamp visit"] = "",

	-- Step 106: Stonard
	-- {area:75} Stonard · {npc:1443} Fel'zerul · {quest:698} Lack of Surplus · {quest:1430} Fresh Meat
	["Back north-west along the road to {area:75}: {npc:1443}, on the top floor, takes the artifacts. {quest:698}' snappers, {quest:1430}'s crawlers and Katar's murlocs wait for your next swamp visit."] = "",

	-- No longer in the guide (its English changed or it went away): reuse or delete.
	-- ["Below ground"] = "Bajo tierra",
	-- ["Boat to {area:35}"] = "Barco a {area:35}",
	-- ["Draenethyst crystals"] = "Cristales de draenetista",
	-- ["Fly to the {area:1497}"] = "Vuela a {area:1497}",
	-- ["Fly to {area:392}"] = "Vuela a {area:392}",
	-- ["Follow the coast south. The naga explorers wade along the shore and carry the reed bundles; the {object:759} bubbles in the hills just east of them."] = "Sigue la costa hacia el sur. Los exploradores naga vadean la orilla y llevan los fardos de juncos; {object:759} burbujea en las colinas justo al este.",
	-- ["Follow the road east from {zone:1431} through {zone:1430} into the swamp. {npc:1776} waits at the {area:657}, the draenei camp just off the road where it comes in from {zone:1430}."] = "Sigue el camino al este desde {zone:1431} a través de {zone:1430} hasta el pantano. {npc:1776} espera en {area:657}, el campamento draenei justo al lado del camino, donde entra desde {zone:1430}.",
	-- ["From {area:2408} fly to {area:392}."] = "Desde {area:2408}, vuela a {area:392}.",
	-- ["From {object:3202} head east to the Skullsplitter ruins east of the Venture Co. mine; pull the headhunters and berserkers one at a time. One pile of trophy skulls stands on the ruins' north side. Every Skullsplitter can drop a tusk or a necklace: the necklaces are the slow part, so keep killing in the warriors' camp north of the ruins until you have them all. Careful: {npc:1059} (45) walks the south-western ruins with two guards; Speaking with {npc:1061}'s last piece, his Broken Armor, waits for your Stranglethorn stop at about 45."] = "Desde {object:3202} ve al este hasta las ruinas Partecráneos, al este de la mina de Ventura y Cía.; atrae a los cazacabezas y rabiosos de uno en uno. Un montón de cráneos trofeo está en el lado norte de las ruinas. Cualquier Partecráneos puede soltar un colmillo o un collar: los collares son lo lento, así que sigue matando en el campamento de guerreros al norte de las ruinas hasta tenerlos todos. Cuidado: {npc:1059} (45) patrulla las ruinas del suroeste con dos guardias; la última pieza de {npc:1061}, su Armadura rota, espera a tu parada en Tuercespina sobre el nivel 45.",
	-- ["Further north, the goblins of the Venture Co. dig at the mine east of the road; miners, foremen, surveyors and tinkerers all drop the crystals.\nCareful: Stealthed Shadowmaw Panthers and Stranglethorn Tigresses roam the area around the camp."] = "Más al norte, los goblins de Ventura y Cía. excavan en la mina al este del camino; mineros, supervisores, peritos y manitas sueltan los cristales.\nCuidado: Panteras Faucesombría y Tigresas de Tuercespina en sigilo rondan la zona alrededor del campamento.",
	-- ["Hand Unbagwa the fangs and stay by him: he calls three waves of gorillas, then {npc:1514}. Fight them one at a time."] = "Dale los colmillos a Unbagwa y quédate a su lado: llama a tres oleadas de gorilas y luego a {npc:1514}. Lucha contra ellos de uno en uno.",
	-- ["Head north to the Skullsplitter ruins east of the Venture Co. mine; pull the headhunters and berserkers one at a time. {npc:1059} guards the south-western ruins, and one pile of trophy skulls stands on the ruins' north side. Every Skullsplitter can drop a tusk or a necklace: the necklaces are the slow part, so keep killing in the warriors' camp north of the ruins until you have them all."] = "Ve al norte hasta las Ruinas de Zul'Mamwe, de los Machacacráneos, al este de la mina de Ventura y Cía.; atrae a los rebanacabezas y rabiosos de uno en uno. {npc:1059} guarda las ruinas del suroeste, y una pila de cráneos trofeo está en el lado norte de las ruinas. Cualquier Machacacráneos puede soltar un colmillo o un collar: los collares son lo lento, así que sigue matando en el campamento de guerreros al norte de las ruinas hasta tenerlos todos.",
	-- ["Head north-east to the {area:76}. The crystals stand along the way up to {npc:5391}'s cage."] = "Ve al noreste hasta {area:76}. Los cristales están a lo largo de la subida hasta la jaula de {npc:5391}.",
	-- ["Head west along the road to the draenei camp at the {area:657}, near the way in from {zone:1430}. {quest:698} goes to {npc:5592} at {area:1978} on the next swamp visit: keep the flanks."] = "Ve al oeste por el camino hasta el campamento draenei de {area:657}, cerca de la entrada desde {zone:1430}. {quest:698} va para {npc:5592} en {area:1978} en la próxima visita al pantano: guarda los flancos.",
	-- ["Hearth to {area:35}"] = "Piedra de hogar a {area:35}",
	-- ["Hearth to {object:3202}"] = "Piedra de hogar a {object:3202}",
	-- ["Into the {area:8}"] = "Hacia {area:8}",
	-- ["Ironjaw Basilisks"] = "Basiliscos Quijahierro",
	-- ["Jungle stalkers"] = "Acechadores de la selva",
	-- ["Keep {quest:571}, {quest:621} and {npc:737}'s tusks: the Skullsplitter chief, Zanzil's camps, the naga coast and {area:35} come on your Stranglethorn stop at about 45, after the {zone:2548}."] = "Guarda {quest:571}, {quest:621} y los colmillos de {npc:737}: el jefe Machacacráneos, los campamentos de Zanzil, la costa naga y {area:35} llegan en tu parada en Tuercespina sobre el nivel 45, después de {zone:2548}.",
	-- ["MacKinley: keep it, the ghost pirates (43-44) wait for your Stranglethorn stop at about 45"] = "MacKinley: guárdala, los piratas fantasma (43-44) esperan a tu parada en Tuercespina sobre el nivel 45",
	-- ["Naga shore and the {object:759}"] = "Costa de los naga y {object:759}",
	-- ["North-east of Mistvale, Zanzil's followers camp in the jungle; every one of them can carry the mixture."] = "Al noreste de Velo de Bruma, los seguidores de Zanzil acampan en la jungla; cualquiera de ellos puede llevar la mezcla.",
	-- ["Pirate ghosts"] = "Fantasmas piratas",
	-- ["Ride back east past {area:75} and follow the road south-east to the small Horde post on the shore."] = "Vuelve al este pasando {area:75} y sigue el camino al sureste hasta el pequeño puesto de la Horda en la orilla.",
	-- ["Ride north-east to the {area:76}. The crystals stand along the way up to {npc:5391}'s cage."] = "Cabalga al noreste hasta {area:76}. Los cristales están a lo largo de la subida hasta la jaula de {npc:5391}.",
	-- ["Ride on north to {object:3202}."] = "Sigue cabalgando al norte hasta {object:3202}.",
	-- ["Ride west along the road to the draenei camp at the {area:657}, near the way in from {zone:1430}. {quest:698} goes to {npc:5592} at {area:1978} on the next swamp visit: keep the flanks."] = "Cabalga al oeste por el camino hasta el campamento draenei de {area:657}, cerca de la entrada desde {zone:1430}. {quest:698} va para {npc:5592} en {area:1978} en la próxima visita al pantano: guarda los flancos.",
	-- ["Riding needs level 40 and costs 100 gold; learning it gives you a Galestrider, and the {zone:2548} after Stranglethorn are a long walk without one. Take the zeppelin from {object:3202}'s tower to {zone:1454} and fly to {zone:1456}: the skyboat to {zone:2521} leaves the cliffs south of {area:17045}, north of {zone:1456}, about every five minutes, and {npc:265756} teaches Skyborne at the {area:17684} in {area:16638}. Then back to {zone:1454} for the {object:3202} zeppelin. Short of gold? Skip this step: the {zone:1444} guide passes {zone:1454} again at about 45."] = "Equitación requiere nivel 40 y cuesta 100 de oro; al aprenderla obtienes un Galestrider, y {zone:2548} después de Tuercespina se hacen muy largas a pie. Toma el zepelín de la torre de {object:3202} hasta {zone:1454} y vuela a {zone:1456}: la aeronave a {zone:2521} sale de los acantilados al sur de {area:17045}, al norte de {zone:1456}, cada cinco minutos más o menos, y {npc:265756} enseña a los Skyborne en {area:17684}, en {area:16638}. Luego vuelve a {zone:1454} para el zepelín de {object:3202}. ¿Te falta oro? Salta este paso: la guía de {zone:1444} vuelve a pasar por {zone:1454} hacia el nivel 45.",
	-- ["Riding needs level 40 and costs 100 gold; learning it gives you a mount, and the {zone:2548} after Stranglethorn are a long walk without one. Take the zeppelin from {object:3202}'s tower to the {area:1497}'s towers: {npc:4773} teaches the Forsaken in {area:159}, a short ride north, with {npc:4731}'s skeletal horses (20 gold each). Then the zeppelin back to {object:3202}. Short of gold? Skip this step: the {zone:1435} guide passes the {area:1497} again at about 47."] = "Equitación requiere nivel 40 y cuesta 100 de oro; al aprenderla obtienes una montura, y {zone:2548} después de Tuercespina se hacen muy largas a pie. Toma el zepelín de la torre de {object:3202} hasta las torres de {area:1497}: {npc:4773} enseña a los Renegados en {area:159}, a poca distancia al norte, con los caballos esqueléticos de {npc:4731} (20 de oro cada uno). Luego vuelve en zepelín a {object:3202}. ¿Te falta oro? Salta este paso: la guía de {zone:1435} vuelve a pasar por {area:1497} hacia el nivel 47.",
	-- ["Riding needs level 40 and costs 100 gold; learning it gives you a mount, and the {zone:2548} after Stranglethorn are a long walk without one. Take the zeppelin from {object:3202}'s tower to {zone:1454} and go south down the {zone:1411} road to {area:367}: {npc:7953} teaches Trolls there, with Zjolnir's raptors (20 gold each). Then back to the zeppelin for {object:3202}. Short of gold? Skip this step: the {zone:1444} guide passes {zone:1454} again at about 45."] = "Equitación requiere nivel 40 y cuesta 100 de oro; al aprenderla obtienes una montura, y {zone:2548} después de Tuercespina se hacen muy largas a pie. Toma el zepelín de la torre de {object:3202} hasta {zone:1454} y baja al sur por el camino de {zone:1411} hasta {area:367}: allí {npc:7953} enseña a los trols, con los raptores de Zjolnir (20 de oro cada uno). Luego vuelve al zepelín hacia {object:3202}. ¿Te falta oro? Salta este paso: la guía de {zone:1444} vuelve a pasar por {zone:1454} hacia el nivel 45.",
	-- ["Riding needs level 40 and costs 100 gold; learning it gives you a mount, and the {zone:2548} after Stranglethorn are a long walk without one. Take the zeppelin from {object:3202}'s tower to {zone:1454}, fly to {zone:1456} and ride down to {area:222}: {npc:3690} teaches Tauren there, with {npc:3685}'s kodos (20 gold each). Then fly back to {zone:1454} for the {object:3202} zeppelin. Short of gold? Skip this step: the {zone:1444} guide passes {zone:1456} again at about 45."] = "Equitación requiere nivel 40 y cuesta 100 de oro; al aprenderla obtienes una montura, y {zone:2548} después de Tuercespina se hacen muy largas a pie. Toma el zepelín de la torre de {object:3202} hasta {zone:1454}, vuela a {zone:1456} y baja hasta {area:222}: allí {npc:3690} enseña a los tauren, con los kodos de {npc:3685} (20 de oro cada uno). Luego vuela de vuelta a {zone:1454} para el zepelín de {object:3202}. ¿Te falta oro? Salta este paso: la guía de {zone:1444} vuelve a pasar por {zone:1456} hacia el nivel 45.",
	-- ["Riding needs level 40 and costs 100 gold; learning it gives you a mount, and the {zone:2548} after Stranglethorn are a long walk without one. Take the zeppelin from {object:3202}'s tower to {zone:1454}: {npc:4752} teaches Orcs in the {object:172958}, by {npc:3362}'s kennel (wolves 20 gold each). Then the zeppelin back to {object:3202}. Short of gold? Skip this step: the {zone:1444} guide passes {zone:1454} again at about 45."] = "Equitación requiere nivel 40 y cuesta 100 de oro; al aprenderla obtienes una montura, y {zone:2548} después de Tuercespina se hacen muy largas a pie. Toma el zepelín de la torre de {object:3202} hasta {zone:1454}: {npc:4752} enseña a los orcos en {object:172958}, junto a la perrera de {npc:3362} (lobos a 20 de oro cada uno). Luego vuelve en zepelín a {object:3202}. ¿Te falta oro? Salta este paso: la guía de {zone:1444} vuelve a pasar por {zone:1454} hacia el nivel 45.",
	-- ["Riding needs level 40 and costs 100 gold; learning it gives you a mount. Each race learns it from its own race's trainer: yours is {npc:4773} in {area:159}, a short ride north of the zeppelin towers, with {npc:4731}'s skeletal horses (20 gold each) beside her. Ride back to the towers for the {object:3202} zeppelin."] = "La equitación requiere nivel 40 y cuesta 100 de oro; al aprenderla recibes una montura. Cada raza la aprende con el instructor de su propia raza: el tuyo es {npc:4773} en {area:159}, a poca distancia al norte de las torres de zepelín, con los caballos esqueléticos de {npc:4731} (20 de oro cada uno) a su lado. Vuelve a las torres para el zepelín a {object:3202}.",
	-- ["Sawtooth snappers"] = "Sacudidores Denteserra",
	-- ["Skeletal horses: {npc:4731}, beside {npc:4773} in {area:159}."] = "Caballos esqueléticos: {npc:4731}, junto a {npc:4773} en {area:159}.",
	-- ["Skullsplitter warriors"] = "Guerreros Machacacráneos",
	-- ["South of Booty Bay the Bloodsail swashbucklers camp on the {area:43}; the charts and the orders lie in their tents and in the rowboat beside the larger camp. Any Bloodsail can carry snuff and {npc:2493}'s eye, so keep killing until you have both."] = "Al sur de Bahía del Botín, los aventureros Velasangre acampan en {area:43}; las cartas y las órdenes están en sus tiendas y en el bote de remos junto al campamento más grande. Cualquier Velasangre puede llevar tabaco y el Ojo de {npc:2493}, así que sigue matando hasta tener ambos.",
	-- ["Take the road north out of {area:35}; Unbagwa sits on a hill in {area:1737}, east of the road."] = "Toma el camino al norte desde {area:35}; Unbagwa está sentado en una colina en {area:1737}, al este del camino.",
	-- ["The Jungle Stalkers (40-41) hunt the coast south of {object:3202}. They are well above you: pull one at a time and rest between fights."] = "Los acechadores de la selva (40-41) cazan en la costa al sur de {object:3202}. Están muy por encima de ti: atráelos de uno en uno y descansa entre combates.",
	-- ["The Jungle Stalkers (40-41) hunt the coast south of {object:3202}. They are well above you: pull one at a time and rest between fights.\nCareful: {npc:730}, a level 43 elite raptor, roams among the stalkers: leave him for {quest:195}'s group step."] = "Los Acechadores de la selva (40-41) cazan en la costa al sur de {object:3202}. Están muy por encima de ti: atráelos de uno en uno y descansa entre combates.\nCuidado: {npc:730}, un raptor élite de nivel 43, ronda entre los acechadores: déjalo para el paso de grupo de {quest:195}.",
	-- ["The boat to {area:35} docks at the end of {area:392}'s pier."] = "El barco a {area:35} atraca al final del muelle de {area:392}.",
	-- ["The gorillas roam the valley around Unbagwa. The elders drop the giblets; any of them can drop a fang."] = "Los gorilas deambulan por el valle alrededor de Unbagwa. Los ancianos sueltan las tripas; cualquiera puede soltar un colmillo.",
	-- ["The gorillas roam the valley around Unbagwa. The elders drop the giblets; any of them can drop a fang: if you will take {quest:348} with a group, keep ten for Unbagwa, whose Mokk (44) waits for your Stranglethorn stop at about 45.\nCareful: the Elder Mistvale Gorillas (40-41) stand close together in the valley: pull one at a time."] = "Los gorilas recorren el valle alrededor de Unbagwa. Los ancianos sueltan las asaduras; cualquiera puede soltar un colmillo: si vas a aceptar {quest:348} con un grupo, guarda diez para Unbagwa, cuyo Mokk (44) espera tu parada en Tuercespina hacia el nivel 45.\nCuidado: los gorilas ancianos del Velo de Bruma (40-41) están muy juntos en el valle: atráelos de uno en uno.",
	-- ["The gorillas roam the valley around Unbagwa. The elders drop the giblets; any of them can drop a fang: keep ten for Unbagwa, whose Mokk (44) waits for your Stranglethorn stop at about 45.\nCareful: the Elder Mistvale Gorillas (40-41) stand close together in the valley: pull one at a time."] = "Los gorilas recorren el valle alrededor de Unbagwa. Los ancianos sueltan las asaduras; cualquiera puede soltar un colmillo: guarda diez para Unbagwa, cuyo Mokk (44) espera a tu parada en Tuercespina hacia el nivel 45.\nCuidado: los Gorilas Velo de Bruma ancianos (40-41) están muy juntos en el valle: atráelos de uno en uno.",
	-- ["The last skulls are in the ruins a short ride west, on the way back to {object:3202}."] = "Los últimos cráneos están en las ruinas a poca distancia al oeste, de camino de vuelta a {object:3202}.",
	-- ["The naga explorers on the coast south of here (43-44) are for Bloads and Mok'thardin: keep both quests for your Stranglethorn stop at about 45."] = "Los exploradores naga de la costa al sur de aquí (43-44) son para Bloads y Mok'thardin: guarda ambas misiones para tu parada en Tuercespina sobre el nivel 45.",
	-- ["The next guide starts here and takes you to {zone:1446}."] = "La siguiente guía empieza aquí y te lleva a {zone:1446}.",
	-- ["The next trophy skulls stand in the small ruins just north of the warriors' camp.\nThe last skulls are in the ruins a short walk west, on the way back to {object:3202}."] = "Los siguientes cráneos trofeo están en las pequeñas ruinas justo al norte del campamento de guerreros.\nLos últimos cráneos están en las ruinas a poca distancia al oeste, de camino de vuelta a {object:3202}.",
	-- ["The snappers line the strand south of the post."] = "Los sacudidores recorren la playa al sur del puesto.",
	-- ["The stalker raptors hunt the jungle south of {object:3202}, out towards the west coast."] = "Los acechadores de la selva cazan en la jungla al sur de {object:3202}, hacia la costa oeste.",
	-- ["The stalker raptors hunt the jungle south of {object:3202}, out towards the west coast.\nCareful: the Jungle Stalkers (40-41) are thick here: pull one at a time and rest between fights."] = "Los acechadores de la selva cazan en la jungla al sur de {object:3202}, hacia la costa oeste.\nCuidado: aquí hay muchos Acechadores de la selva (40-41): atráelos de uno en uno y descansa entre combates.",
	-- ["The three ghostly pirates haunt the jungle north of {area:35}, near Zanzil's camps: {npc:2535} and {npc:2536} stand together, {npc:2537} further east."] = "Los tres piratas fantasmales rondan la jungla al norte de {area:35}, cerca de los campamentos de Zanzil: {npc:2535} y {npc:2536} están juntos, {npc:2537} más al este.",
	-- ["The three ships lie off the {area:43}. The crews are 42-45, Stillwater 45, Keelhaul 46 and {npc:2546} 48: at 41 this is a fight for a group, or for the end of the guide. If you go, swim out and pull the crew to the rail one at a time. A scroll, {quest:624}, lies on the ships' decks: take it."] = "Los tres barcos están frente a {area:43}. Las tripulaciones son de nivel 42-45, Aguasmansas 45, Sinquilla 46 y {npc:2546} 48: a nivel 41 es un combate para grupo o para el final de la guía. Si vas, nada hasta ellos y atrae a la tripulación a la borda de uno en uno. Un pergamino, {quest:624}, está en la cubierta de los barcos: cógelo.",
	-- ["The {area:43}"] = "{area:43}",
	-- ["The {area:657}"] = "{area:657}",
	-- ["West of the expedition, the Bloodscalp chiefs {npc:1061} and {npc:1062} stand together in the ruins of Zul'Kunda. Clear their guards first, then pull them."] = "Al oeste de la expedición, los jefes Cabellesangre {npc:1061} y {npc:1062} están juntos en las Ruinas de Zul'Kunda. Limpia antes a sus guardias y luego atráelos.",
	-- ["West of the expedition, the Bloodscalp chiefs {npc:1061} and {npc:1062} stand together in the ruins of Zul'Kunda. Clear their guards first, then pull them.\nOn the coast between Zul'Kunda and {object:3202} an {npc:2635} (level 38 elite) shares the spawns of the ordinary crocolisks: kill it if it is up and take its skin for {npc:2495}."] = "Al oeste de la expedición, los jefes Cabellesangre {npc:1061} y {npc:1062} están juntos en las Ruinas de Zul'Kunda. Limpia antes a sus guardias y luego atráelos.\nEn la costa entre Zul'Kunda y {object:3202}, un {npc:2635} (élite de nivel 38) comparte los puntos de aparición de los crocoliscos normales: mátalo si está y coge su piel para {npc:2495}.",
	-- ["West of the expedition, the Bloodscalp chiefs {npc:1061} and {npc:1062} stand together in the ruins of Zul'Kunda. Clear their guards first, then pull them. Stay on the Bloodscalps here until level 41: {quest:586}, at the cauldron next, sends you to Skullsplitters of 41-43.\nOn the coast between Zul'Kunda and {object:3202} an {npc:2635} (level 38 elite) shares the spawns of the ordinary crocolisks: kill it if it is up and take its skin for {npc:2495}."] = "Al oeste de la expedición, los jefes Cabellesangre {npc:1061} y {npc:1062} están juntos en las Ruinas de Zul'Kunda. Limpia antes a sus guardias y luego atráelos. Quédate con los Cabellesangre aquí hasta el nivel 41: {quest:586}, en el caldero a continuación, te envía a por Machacacráneos de nivel 41-43.\nEn la costa entre Zul'Kunda y {object:3202}, un {npc:2635} (élite de nivel 38) comparte los puntos de aparición de los crocoliscos normales: mátalo si está y coge su piel para {npc:2495}.",
	-- ["Your level 40 training is in the {area:1497}: fly there from {area:340}, train, and take the zeppelin from the towers outside the city to {object:3202}."] = "Tu entrenamiento de nivel 40 está en {area:1497}: vuela allí desde {area:340}, entrena y toma el zepelín de las torres de fuera de la ciudad hasta {object:3202}.",
	-- ["Zanzil's camps"] = "Campamentos de Zanzil",
	-- ["Zeppelin to {object:3202}"] = "Zepelín a {object:3202}",
	-- ["Zul'Kunda"] = "Zul'Kunda",
	-- ["for Stoley in {zone:1446}"] = "para Stoley en {zone:1446}",
	-- ["for a later stop in the {area:8}"] = "para una parada posterior en {area:8}",
	-- ["the {object:2076}"] = "{object:2076}",
	-- ["the {object:2076}, beside {npc:2497}"] = "{object:2076}, junto a {npc:2497}",
	-- ["{area:127}: kill these as you meet them"] = "{area:127}: mátalos según te los encuentres",
	-- ["{area:1497} trainers"] = "Instructores de {area:1497}",
	-- ["{area:340} flight master"] = "Maestro de vuelo de {area:340}",
	-- ["{area:392} pier"] = "Muelle de {area:392}",
	-- ["{npc:2486}: {quest:348} (offered from 40), Unbagwa's part on the {zone:1444} guide's {object:3202} stop"] = "{npc:2486}: {quest:348} (disponible desde 40), la parte de Unbagwa en la parada de {object:3202} de la guía de {zone:1444}",
	-- ["{npc:2487}: keep it for the {area:43} at about 45"] = "{npc:2487}: guárdala para {area:43} sobre el nivel 45",
	-- ["{npc:2488}, on the top floor: keep it for the {area:43} at about 45"] = "{npc:2488}, en el piso superior: guárdala para {area:43} sobre el nivel 45",
	-- ["{npc:2491}, in the inn, and \"Sea Wolf\" MacKinley, on the top floor, offer these quests from level 40: pick them up now. Under 40, the {zone:1444} & {zone:1446} guide's {area:35} stop offers them again."] = "{npc:2491}, en la posada, y MacKinley «Lobo de Mar», en el piso de arriba, ofrecen estas misiones desde el nivel 40: acéptalas ahora. Por debajo de 40, la parada de {area:35} de la guía de {zone:1444} y {zone:1446} las vuelve a ofrecer.",
	-- ["{npc:2493}: keep it for the {area:43} at about 45"] = "{npc:2493}: guárdala para {area:43} sobre el nivel 45",
	-- ["{npc:2495}, inside: the {item:4105}"] = "{npc:2495}, dentro: {item:4105}",
	-- ["{npc:2495}: the {npc:2635} suns on the coast between Zul'Kunda and {object:3202}, later on this loop"] = "{npc:2495}: {npc:2635} toma el sol en la costa entre Zul'Kunda y {object:3202}, más adelante en este recorrido",
	-- ["{npc:2496}, on the balcony beside MacKinley, has one more errand: the fuel regulator blueprints from Cozzle's footlocker go to Pozzik at the {area:2240}, on the way to {zone:1446} around level 43."] = "{npc:2496}, en el balcón junto a MacKinley, tiene un encargo más: los planos del regulador de combustible del baúl de Cozzle van para Pozzik en {area:2240}, de camino a {zone:1446} hacia el nivel 43.",
	-- ["{npc:2497}: for the {zone:1425}, around level 48"] = "{npc:2497}: para {zone:1425}, alrededor del nivel 48",
	-- ["{npc:2519}: the cavern entrance under the {area:104}, west of the camp"] = "{npc:2519}: la entrada de la caverna bajo {area:104}, al oeste del campamento",
	-- ["{npc:729}, the tiger {npc:717} sent you after on your last visit, prowls the hilltop just south-west of the camp."] = "{npc:729}, el tigre tras el que te envió {npc:717} en tu última visita, ronda la cima de la colina justo al suroeste del campamento.",
	-- ["{npc:773}, upstairs: for {quest:2864} in {area:976}"] = "{npc:773}, en el piso de arriba: para {quest:2864} en {area:976}",
	-- ["{quest:95770}: west of {object:3202}, swim out over the {area:104} and dive to the cavern entrance in the reef; the quest completes as you find it. Leave the cavern for now: the jungle stalkers are south along the coast."] = "{quest:95770}: al oeste de {object:3202}, nada sobre {area:104} y bucea hasta la entrada de la caverna en el arrecife; la misión se completa al encontrarla. Deja la caverna por ahora: los acechadores de la selva están al sur, a lo largo de la costa.",
	-- ["{zone:1434} and the {zone:1435} at 40-43: {object:3202}, {area:35}'s pirates, Nesingwary's hunts and {area:75}."] = "{zone:1434} y {zone:1435} a nivel 40-43: {object:3202}, los piratas de {area:35}, las cacerías de Nesingwary y {area:75}.",
	-- ["{zone:1458} trainers"] = "Instructores de {zone:1458}",
}
