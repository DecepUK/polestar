-- German (deDE): the guide forever/reputation/merchants-favor (forever/reputation/merchants-favor.guide).
-- Written by `forge i18n guides sync deDE`, which keeps every translation (docs/TRANSLATING.md, "Guide texts").
-- Translate the right-hand sides; "" shows the English. Keep each {kind:id} as it is: the game shows its
-- name there in German (the English is listed above the line). A name the English has in the plural, as words,
-- may be written with the singular's token from its "plural, as words" line: "Bandidos ({npc:251918})", "{npc:251918} ×8".
-- A token marked "no name in this language" would show in English: write that name in German words instead.
-- The comments are rewritten by sync.
return {
	-- Guide
	["Supply Factions Reputation"] = "Ruf: Versorgungsfraktionen",
	-- {npc:10636} Pack Kodo
	["Forever's trade camps: their best recipes, the Minimule and the {npc:10636} need standing, not only Merchant's Favor."] = "Forevers Handelslager: Ihre besten Rezepte, das Minimule und das {npc:10636} brauchen Rufrang, nicht nur Merchant's Favor.",
	["Profession recipes at Friendly and Honored"] = "Berufsrezepte bei Freundlich und Wohlwollend",

	-- Step 1: Reach level 10
	["Reach level 10"] = "Erreiche Stufe 10",
	-- plural, as words: Waylaid Crates = {item:248549} Waylaid Crate
	["Waylaid Crates and writs open from level 10."] = "Abgefangene Kisten und Aufträge öffnen ab Stufe 10.",

	-- Step 2: Buy a Waylaid Crate: Apprentice Textiles
	-- {item:248684} Waylaid Crate: Apprentice Textiles
	["Buy a {item:248684}"] = "Kaufe {item:248684}",
	["Mobs drop crates from level 10 too; every crate fills the same way."] = "Ab Stufe 10 lassen auch Mobs Kisten fallen; jede Kiste füllt sich auf dieselbe Weise.",

	-- Step 3: Get 40 Linen Cloth
	-- {item:2589} Linen Cloth
	["Get 40 {item:2589}"] = "Besorge 40 {item:2589}",
	-- {item:2318} Light Leather
	["Humanoids drop it, or the Auction House. 20 {item:2318} fills this crate too."] = "Humanoiden lassen es fallen, oder das Auktionshaus verkauft es. 20 {item:2318} füllen diese Kiste ebenfalls.",

	-- Step 4: Fill the Waylaid Crate
	-- {item:248549} Waylaid Crate
	["Fill the {item:248549}"] = "Fülle {item:248549}",
	-- {item:248765} Sealed Apprentice Crate
	["Right-clicking the crate turns it into a {item:248765}."] = "Ein Rechtsklick auf die Kiste verwandelt sie in {item:248765}.",

	-- Step 5: Start the Shipping Label quest · the label in your bags
	-- {quest:98247} Shipping Label
	["Start the {quest:98247} quest · the label in your bags"] = "Starte die Quest {quest:98247} · das Etikett in deinen Taschen",
	-- {quest:98247} Shipping Label
	["The first crate or writ comes with a {quest:98247}."] = "Die erste Kiste oder der erste Auftrag kommt mit {quest:98247}.",

	-- Step 6: Hand in the Shipping Label · Marcy Baker, Three Corners, Redridge
	-- {quest:98247} Shipping Label · {npc:256390} Marcy Baker · {area:1002} Three Corners
	["Hand in the {quest:98247} · {npc:256390}, {area:1002}, Redridge"] = "Gib {quest:98247} ab · {npc:256390}, {area:1002}, Redridge",
	["It pays 2,000 reputation, two thirds of the way to Friendly."] = "Sie bringt 2.000 Ruf, zwei Drittel des Weges bis Freundlich.",

	-- Step 7: Hand in the Shipping Label · Dokimi, outside the Crossroads, The Barrens
	-- {quest:98248} Shipping Label · {npc:256386} Dokimi · {zone:1413} The Barrens
	["Hand in the {quest:98248} · {npc:256386}, outside the Crossroads, {zone:1413}"] = "Gib {quest:98248} ab · {npc:256386}, vor dem Crossroads, {zone:1413}",

	-- Step 8: Hand in the Sealed Apprentice Crate · Marcy Baker, Three Corners, Redridge
	-- {item:248765} Sealed Apprentice Crate · {npc:256390} Marcy Baker · {area:1002} Three Corners
	["Hand in the {item:248765} · {npc:256390}, {area:1002}, Redridge"] = "Gib {item:248765} ab · {npc:256390}, {area:1002}, Redridge",
	["Merchant's Favor and silver; crates give no reputation."] = "Merchant's Favor und Silber; Kisten geben keinen Ruf.",

	-- Step 9: Hand in the Sealed Apprentice Crate · Dokimi, outside the Crossroads, The Barrens
	-- {item:248765} Sealed Apprentice Crate · {npc:256386} Dokimi · {zone:1413} The Barrens
	["Hand in the {item:248765} · {npc:256386}, outside the Crossroads, {zone:1413}"] = "Gib {item:248765} ab · {npc:256386}, vor dem Crossroads, {zone:1413}",

	-- Step 10: Hand in the green Sealed Apprentice Crate · Marcy Baker, Three Corners, Redridge
	-- {item:248770} Sealed Apprentice Crate · {npc:256390} Marcy Baker · {area:1002} Three Corners
	["Hand in the green {item:248770} · {npc:256390}, {area:1002}, Redridge"] = "",
	["Merchant's Favor and silver (twice a white crate); crates give no reputation."] = "",

	-- Step 11: Hand in the green Sealed Apprentice Crate · Dokimi, outside the Crossroads, The Barrens
	-- {item:248770} Sealed Apprentice Crate · {npc:256386} Dokimi · {zone:1413} The Barrens
	["Hand in the green {item:248770} · {npc:256386}, outside the Crossroads, {zone:1413}"] = "",

	-- Step 12: Get a Sealed Journeyman's Writ
	-- {item:262888} Sealed Journeyman's Writ
	["Get a {item:262888}"] = "Besorge {item:262888}",
	["Mobs of about level 11 to 31 drop them; the Auction House sells writs too."] = "Mobs etwa der Stufen 11 bis 31 lassen sie fallen; das Auktionshaus verkauft Aufträge ebenfalls.",

	-- Step 13: Open the Sealed Journeyman's Writ
	-- {item:262888} Sealed Journeyman's Writ
	["Open the {item:262888}"] = "Öffne {item:262888}",
	["Inside is one Craftsman's Writ for a crafted item."] = "Darin ist ein Craftsman's Writ für einen gefertigten Gegenstand.",

	-- Step 14: Start the quest on your Craftsman's Writ
	["Start the quest on your Craftsman's Writ"] = "Starte die Quest deines Craftsman's Writ",
	["Each writ once a day; as many different writs a day as you like."] = "Jeder Auftrag einmal am Tag; beliebig viele verschiedene Aufträge am Tag.",
	["Right-click the Craftsman's Writ in your bags"] = "Rechtsklick auf den Craftsman's Writ in deinen Taschen",

	-- Step 15: Bring your writ to Kzixx · north of Darkshire, Duskwood
	-- {npc:3134} Kzixx · {area:42} Darkshire · {zone:1431} Duskwood
	["Bring your writ to {npc:3134} · north of {area:42}, {zone:1431}"] = "Bring deinen Auftrag zu {npc:3134} · nördlich von {area:42}, {zone:1431}",
	["No quest mark: right-click them."] = "Kein Questzeichen: Klick sie mit rechts an.",
	-- {item:6048} Shadow Protection Potion
	["{item:6048}, 75 reputation"] = "{item:6048}, 75 Ruf",
	-- {item:4381} Minor Recombobulator
	["{item:4381}, 75 reputation"] = "{item:4381}, 75 Ruf",
	-- {item:2317} Dark Leather Tunic
	["{item:2317}, 75 reputation"] = "{item:2317}, 75 Ruf",
	-- {item:4245} Small Silk Pack
	["{item:4245}, 75 reputation"] = "{item:4245}, 75 Ruf",

	-- Step 16: Bring your writ to the Battered Trunk · Duskwood
	-- {object:642320} Battered Trunk (no name in this language: may be words) · {zone:1431} Duskwood
	["Bring your writ to the {object:642320} · {zone:1431}"] = "",
	["No quest mark: hand in your writ here."] = "",
	-- {item:15869} Silver Skeleton Key
	["{item:15869}, 75 reputation"] = "",

	-- Step 17: Bring your writ to "Sea Wolf" MacKinley · Booty Bay inn, top floor
	-- {area:35} Booty Bay
	["Bring your writ to \"Sea Wolf\" MacKinley · {area:35} inn, top floor"] = "Bring deinen Auftrag zu „Sea Wolf“ MacKinley · Gasthaus in {area:35}, oberster Stock",
	["No quest mark: right-click them. MacKinley is on the top floor of the inn."] = "Kein Questzeichen: Klick sie mit rechts an. MacKinley ist im obersten Stock des Gasthauses.",
	-- {item:3485} Green Iron Gauntlets
	["{item:3485}, 75 reputation"] = "{item:3485}, 75 Ruf",

	-- Step 18: Bring your writ to Scooty · Booty Bay's goblin transporter
	-- {npc:7853} Scooty · {area:35} Booty Bay
	["Bring your writ to {npc:7853} · {area:35}'s goblin transporter"] = "Bring deinen Auftrag zu {npc:7853} · Goblin-Transporter in {area:35}",
	-- {item:7506} Gnomish Universal Remote
	["{item:7506}, 75 reputation"] = "{item:7506}, 75 Ruf",

	-- Step 19: Bring your writ to Narkk · Booty Bay
	-- {npc:2663} Narkk · {area:35} Booty Bay
	["Bring your writ to {npc:2663} · {area:35}"] = "Bring deinen Auftrag zu {npc:2663} · {area:35}",
	-- {item:4252} Dark Leather Shoulders
	["{item:4252}, 75 reputation"] = "{item:4252}, 75 Ruf",

	-- Step 20: Bring your writ to Short John Mithril · Gurubashi Arena, Stranglethorn Vale
	-- {npc:14508} Short John Mithril · {area:1741} Gurubashi Arena · {zone:1434} Stranglethorn Vale
	["Bring your writ to {npc:14508} · {area:1741}, {zone:1434}"] = "Bring deinen Auftrag zu {npc:14508} · {area:1741}, {zone:1434}",
	-- {item:3388} Lesser Troll's Blood Elixir
	["{item:3388}, 75 reputation"] = "{item:3388}, 75 Ruf",

	-- Step 21: Bring your writ to Hekshi · northern Stranglethorn Vale
	-- {npc:261961} Hekshi · {zone:1434} Stranglethorn Vale
	["Bring your writ to {npc:261961} · northern {zone:1434}"] = "Bring deinen Auftrag zu {npc:261961} · nördliches {zone:1434}",
	-- {item:10048} Colorful Kilt
	["{item:10048}, 75 reputation"] = "{item:10048}, 75 Ruf",

	-- Step 22: Bring your writ to Kixxle · south of Dun Modr, Wetlands
	-- {npc:8305} Kixxle · {area:205} Dun Modr · {zone:1437} Wetlands
	["Bring your writ to {npc:8305} · south of {area:205}, {zone:1437}"] = "Bring deinen Auftrag zu {npc:8305} · südlich von {area:205}, {zone:1437}",
	-- {item:5996} Draught of Water Breathing
	["{item:5996}, 75 reputation"] = "{item:5996}, 75 Ruf",
	-- {item:3484} Green Iron Boots
	["{item:3484}, 75 reputation"] = "{item:3484}, 75 Ruf",
	-- {item:8069} Crafted Solid Shot
	["{item:8069}, 75 reputation"] = "{item:8069}, 75 Ruf",
	-- {item:7284} Red Whelp Gloves
	["{item:7284}, 75 reputation"] = "{item:7284}, 75 Ruf",
	-- {item:4321} Spider Silk Slippers
	["{item:4321}, 75 reputation"] = "{item:4321}, 75 Ruf",

	-- Step 23: Bring your writ to Muggol Breezebeard · south of Refuge Pointe, Arathi Highlands
	-- {npc:257296} Muggol Breezebeard · {area:320} Refuge Pointe · {zone:1417} Arathi Highlands
	["Bring your writ to {npc:257296} · south of {area:320}, {zone:1417}"] = "Bring deinen Auftrag zu {npc:257296} · südlich von {area:320}, {zone:1417}",
	-- {item:3383} Elixir of Wisdom
	["{item:3383}, 75 reputation"] = "{item:3383}, 75 Ruf",
	-- {item:11128} Golden Rod
	["{item:11128}, 75 reputation"] = "{item:11128}, 75 Ruf",

	-- Step 24: Get the Explosive Sheep for your writ
	-- {item:4384} Explosive Sheep
	["Get the {item:4384} for your writ"] = "Besorge {item:4384} für deinen Auftrag",
	["Any player's craft counts, so the Auction House works; you need not know the profession."] = "Das Produkt jedes Spielers zählt, also reicht das Auktionshaus; du musst den Beruf nicht beherrschen.",

	-- Step 25: Bring your writ to Alyce · north-west of Refuge Pointe, Arathi Highlands
	-- {npc:257304} Alyce · {area:320} Refuge Pointe · {zone:1417} Arathi Highlands
	["Bring your writ to {npc:257304} · north-west of {area:320}, {zone:1417}"] = "Bring deinen Auftrag zu {npc:257304} · nordwestlich von {area:320}, {zone:1417}",
	-- {item:4384} Explosive Sheep
	["{item:4384}, 75 reputation"] = "{item:4384}, 75 Ruf",
	-- {item:5958} Fine Leather Pants
	["{item:5958}, 75 reputation"] = "{item:5958}, 75 Ruf",
	-- {item:6263} Blue Overalls
	["{item:6263}, 75 reputation"] = "{item:6263}, 75 Ruf",

	-- Step 26: Get the Practice Lock for your writ
	-- {item:6712} Practice Lock
	["Get the {item:6712} for your writ"] = "Besorge {item:6712} für deinen Auftrag",

	-- Step 27: Bring your writ to Gorgrash · eastern Hillsbrad Foothills
	-- {npc:261932} Gorgrash · {zone:1424} Hillsbrad Foothills
	["Bring your writ to {npc:261932} · eastern {zone:1424}"] = "Bring deinen Auftrag zu {npc:261932} · östliches {zone:1424}",
	-- {item:3491} Heavy Bronze Mace
	["{item:3491}, 75 reputation"] = "{item:3491}, 75 Ruf",
	-- {item:6712} Practice Lock
	["{item:6712}, 75 reputation"] = "{item:6712}, 75 Ruf",

	-- Step 28: Bring your writ to Kris Legace · eastern Hillsbrad Foothills
	-- {npc:3536} Kris Legace · {zone:1424} Hillsbrad Foothills
	["Bring your writ to {npc:3536} · eastern {zone:1424}"] = "Bring deinen Auftrag zu {npc:3536} · östliches {zone:1424}",
	-- {item:7358} Pilferer's Gloves
	["{item:7358}, 75 reputation"] = "{item:7358}, 75 Ruf",

	-- Step 29: Bring your writ to Webbed Mudsnout Gnoll · a spider cocoon south-east of Southshore
	-- {npc:261928} Webbed Mudsnout Gnoll · {area:271} Southshore
	["Bring your writ to {npc:261928} · a spider cocoon south-east of {area:271}"] = "Bring deinen Auftrag zu {npc:261928} · ein Spinnenkokon südöstlich von {area:271}",
	-- {item:5634} Free Action Potion
	["{item:5634}, 75 reputation"] = "{item:5634}, 75 Ruf",

	-- Step 30: Get the Heavy Leather Ball for your writ
	-- {item:18662} Heavy Leather Ball
	["Get the {item:18662} for your writ"] = "Besorge {item:18662} für deinen Auftrag",

	-- Step 31: Bring your writ to Sos'mol · south-west Alterac Mountains
	-- {npc:257281} Sos'mol · {zone:1416} Alterac Mountains
	["Bring your writ to {npc:257281} · south-west {zone:1416}"] = "Bring deinen Auftrag zu {npc:257281} · Südwesten von {zone:1416}",
	-- {item:3391} Elixir of Ogre Strength
	["{item:3391}, 75 reputation"] = "{item:3391}, 75 Ruf",
	-- {item:18662} Heavy Leather Ball
	["{item:18662}, 75 reputation"] = "{item:18662}, 75 Ruf",

	-- Step 32: Bring your writ to Alan Sneeks · south-west Alterac Mountains
	-- {npc:257282} Alan Sneeks · {zone:1416} Alterac Mountains
	["Bring your writ to {npc:257282} · south-west {zone:1416}"] = "Bring deinen Auftrag zu {npc:257282} · Südwesten von {zone:1416}",
	["No quest mark: right-click them. Syndicate thugs roam around him."] = "Kein Questzeichen: Klick sie mit rechts an. Schläger der Syndicate streifen um ihn herum.",
	-- {item:5540} Pearl-handled Dagger
	["{item:5540}, 75 reputation"] = "{item:5540}, 75 Ruf",
	-- {item:5507} Ornate Spyglass
	["{item:5507}, 75 reputation"] = "{item:5507}, 75 Ruf",
	-- {item:5766} Lesser Wizard's Robe
	["{item:5766}, 75 reputation"] = "{item:5766}, 75 Ruf",

	-- Step 33: Bring your writ to Bath'rah the Windwatcher · above Tarren Mill, Alterac Mountains
	-- {npc:6176} Bath'rah the Windwatcher · {area:272} Tarren Mill · {zone:1416} Alterac Mountains
	["Bring your writ to {npc:6176} · above {area:272}, {zone:1416}"] = "Bring deinen Auftrag zu {npc:6176} · oberhalb von {area:272}, {zone:1416}",
	-- {item:4317} Phoenix Pants
	["{item:4317}, 75 reputation"] = "{item:4317}, 75 Ruf",

	-- Step 34: Get the Lesser Mana Potion for your writ
	-- {item:3385} Lesser Mana Potion
	["Get the {item:3385} for your writ"] = "Besorge {item:3385} für deinen Auftrag",

	-- Step 35: Bring your writ to Ash'alari · south-west of Splintertree Post, Ashenvale
	-- {npc:257315} Ash'alari · {area:431} Splintertree Post · {zone:1440} Ashenvale
	["Bring your writ to {npc:257315} · south-west of {area:431}, {zone:1440}"] = "Bring deinen Auftrag zu {npc:257315} · südwestlich von {area:431}, {zone:1440}",
	-- {item:3385} Lesser Mana Potion
	["{item:3385}, 75 reputation"] = "{item:3385}, 75 Ruf",

	-- Step 36: Bring your writ to Murache · south of Splintertree Post, Ashenvale
	-- {npc:257322} Murache · {area:431} Splintertree Post · {zone:1440} Ashenvale
	["Bring your writ to {npc:257322} · south of {area:431}, {zone:1440}"] = "Bring deinen Auftrag zu {npc:257322} · südlich von {area:431}, {zone:1440}",
	-- {item:7349} Herbalist's Gloves
	["{item:7349}, 75 reputation"] = "{item:7349}, 75 Ruf",

	-- Step 37: Bring your writ to Cowardly Peon · south-east of Splintertree Post, Ashenvale
	-- {npc:257316} Cowardly Peon · {area:431} Splintertree Post · {zone:1440} Ashenvale
	["Bring your writ to {npc:257316} · south-east of {area:431}, {zone:1440}"] = "Bring deinen Auftrag zu {npc:257316} · südöstlich von {area:431}, {zone:1440}",
	-- {item:5541} Iridescent Hammer
	["{item:5541}, 75 reputation"] = "{item:5541}, 75 Ruf",
	-- {item:7048} Azure Silk Hood
	["{item:7048}, 75 reputation"] = "{item:7048}, 75 Ruf",

	-- Step 38: Bring your writ to Grembly · north-east of Splintertree Post, Ashenvale
	-- {npc:257317} Grembly · {area:431} Splintertree Post · {zone:1440} Ashenvale
	["Bring your writ to {npc:257317} · north-east of {area:431}, {zone:1440}"] = "Bring deinen Auftrag zu {npc:257317} · nordöstlich von {area:431}, {zone:1440}",
	-- {item:4383} Moonsight Rifle
	["{item:4383}, 75 reputation"] = "{item:4383}, 75 Ruf",

	-- Step 39: Buy the Heavy Quiver for your writ
	-- {item:7371} Heavy Quiver
	["Buy the {item:7371} for your writ"] = "Kaufe {item:7371} für deinen Auftrag",
	-- {zone:1453} Stormwind · {zone:1455} Ironforge · {zone:1458} Undercity
	["Vendors in {zone:1453}, {zone:1455} and the {zone:1458} sell it; leatherworkers make it; the Auction House has it."] = "Händler in {zone:1453}, {zone:1455} und der {zone:1458} verkaufen es; Lederer stellen es her; das Auktionshaus hat es.",

	-- Step 40: Get the Heavy Quiver for your writ
	-- {item:7371} Heavy Quiver
	["Get the {item:7371} for your writ"] = "Besorge {item:7371} für deinen Auftrag",

	-- Step 41: Bring your writ to Ziz Fizziks · east of Sun Rock Retreat, Stonetalon Mountains
	-- {npc:4201} Ziz Fizziks · {area:460} Sun Rock Retreat · {zone:1442} Stonetalon Mountains
	["Bring your writ to {npc:4201} · east of {area:460}, {zone:1442}"] = "Bring deinen Auftrag zu {npc:4201} · östlich von {area:460}, {zone:1442}",
	-- {item:3390} Elixir of Lesser Agility
	["{item:3390}, 75 reputation"] = "{item:3390}, 75 Ruf",
	-- {item:2865} Rough Bronze Leggings
	["{item:2865}, 75 reputation"] = "{item:2865}, 75 Ruf",
	-- {item:4373} Shadow Goggles
	["{item:4373}, 75 reputation"] = "{item:4373}, 75 Ruf",
	-- {item:7371} Heavy Quiver
	["{item:7371}, 75 reputation"] = "{item:7371}, 75 Ruf",
	-- {item:4313} Red Woolen Boots
	["{item:4313}, 75 reputation"] = "",

	-- Step 42: Get the Elixir of Defense for your writ
	-- {item:8951} Elixir of Defense
	["Get the {item:8951} for your writ"] = "Besorge {item:8951} für deinen Auftrag",

	-- Step 43: Bring your writ to Rizzle Brassbolts · Mirage Raceway, Thousand Needles
	-- {npc:4720} Rizzle Brassbolts · {area:2240} Mirage Raceway · {zone:1441} Thousand Needles
	["Bring your writ to {npc:4720} · {area:2240}, {zone:1441}"] = "Bring deinen Auftrag zu {npc:4720} · {area:2240}, {zone:1441}",
	-- {item:8951} Elixir of Defense
	["{item:8951}, 75 reputation"] = "{item:8951}, 75 Ruf",

	-- Step 44: Bring your writ to "Plucky" Johnson · Mirage Raceway, Thousand Needles
	-- {area:2240} Mirage Raceway · {zone:1441} Thousand Needles
	["Bring your writ to \"Plucky\" Johnson · {area:2240}, {zone:1441}"] = "Bring deinen Auftrag zu „Plucky“ Johnson · {area:2240}, {zone:1441}",
	-- {item:3848} Big Bronze Knife
	["{item:3848}, 75 reputation"] = "{item:3848}, 75 Ruf",

	-- Step 45: Bring your writ to Razzeric · Mirage Raceway, Thousand Needles
	-- {npc:4706} Razzeric · {area:2240} Mirage Raceway · {zone:1441} Thousand Needles
	["Bring your writ to {npc:4706} · {area:2240}, {zone:1441}"] = "Bring deinen Auftrag zu {npc:4706} · {area:2240}, {zone:1441}",
	-- {item:4380} Big Bronze Bomb
	["{item:4380}, 75 reputation"] = "{item:4380}, 75 Ruf",

	-- Step 46: Bring your writ to Goblin Pit Boss · Mirage Raceway, Thousand Needles
	-- {npc:4496} Goblin Pit Boss · {area:2240} Mirage Raceway · {zone:1441} Thousand Needles
	["Bring your writ to {npc:4496} · {area:2240}, {zone:1441}"] = "Bring deinen Auftrag zu {npc:4496} · {area:2240}, {zone:1441}",
	-- {item:4254} Barbaric Gloves
	["{item:4254}, 75 reputation"] = "{item:4254}, 75 Ruf",

	-- Step 47: Bring your writ to Magus Tirth · Mirage Raceway, Thousand Needles
	-- {npc:6548} Magus Tirth · {area:2240} Mirage Raceway · {zone:1441} Thousand Needles
	["Bring your writ to {npc:6548} · {area:2240}, {zone:1441}"] = "Bring deinen Auftrag zu {npc:6548} · {area:2240}, {zone:1441}",
	-- {item:6264} Greater Adept's Robe
	["{item:6264}, 75 reputation"] = "{item:6264}, 75 Ruf",

	-- Step 48: Reach Friendly
	["Reach Friendly"] = "Erreiche Freundlich",
	-- {quest:98247} Shipping Label
	["After the {quest:98247}, about 14 Journeyman writs, 8 Expert or 5 Artisan."] = "Nach {quest:98247} etwa 14 Journeyman-Aufträge, 8 Expert oder 5 Artisan.",

	-- Step 49: Buy a Forged Delivery Receipt · Dianne Softstep, Three Corners, Redridge
	-- {item:262902} Forged Delivery Receipt · {npc:256742} Dianne Softstep · {area:1002} Three Corners
	["Buy a {item:262902} · {npc:256742}, {area:1002}, Redridge"] = "Kaufe {item:262902} · {npc:256742}, {area:1002}, Redridge",
	-- {item:248549} Waylaid Crate
	["15 Merchant's Favor. It turns an empty {item:248549} into 50 reputation."] = "15 Merchant's Favor. Er verwandelt eine leere {item:248549} in 50 Ruf.",

	-- Step 50: Buy a Forged Delivery Receipt · Kurvelk Shadowhoof, outside the Crossroads, The Barrens
	-- {item:262902} Forged Delivery Receipt · {npc:256672} Kurvelk Shadowhoof · {zone:1413} The Barrens
	["Buy a {item:262902} · {npc:256672}, outside the Crossroads, {zone:1413}"] = "Kaufe {item:262902} · {npc:256672}, vor dem Crossroads, {zone:1413}",

	-- Step 51: Buy a Waylaid Crate: Apprentice Textiles
	-- {item:248549} Waylaid Crate
	["The receipt works on any {item:248549}, so the cheapest will do."] = "Die Quittung wirkt auf jede {item:248549}, also genügt die billigste.",

	-- Step 52: Use the receipt on the crate
	["Use the receipt on the crate"] = "Benutze die Quittung auf die Kiste",
	-- {item:262917} Notarized Shipping Container
	["It makes a {item:262917}."] = "Es entsteht {item:262917}.",

	-- Step 53: Hand in the Notarized Shipping Container · Marcy Baker, Three Corners, Redridge
	-- {item:262917} Notarized Shipping Container · {npc:256390} Marcy Baker · {area:1002} Three Corners
	["Hand in the {item:262917} · {npc:256390}, {area:1002}, Redridge"] = "Gib {item:262917} ab · {npc:256390}, {area:1002}, Redridge",
	["50 reputation."] = "50 Ruf.",

	-- Step 54: Hand in the Notarized Shipping Container · Dokimi, outside the Crossroads, The Barrens
	-- {item:262917} Notarized Shipping Container · {npc:256386} Dokimi · {zone:1413} The Barrens
	["Hand in the {item:262917} · {npc:256386}, outside the Crossroads, {zone:1413}"] = "Gib {item:262917} ab · {npc:256386}, vor dem Crossroads, {zone:1413}",

	-- Step 55: Get a Sealed Expert's Writ
	-- {item:262889} Sealed Expert's Writ
	["Get a {item:262889}"] = "",
	["Expert writs pay 125 reputation each (about 48 writs from Friendly to Honored). Mobs drop them from mid-level zones, or buy writs on the Auction House. Journeyman writs (75) and crate returns (50) also keep counting."] = "",

	-- Step 56: Open the Sealed Expert's Writ
	-- {item:262889} Sealed Expert's Writ
	["Open the {item:262889}"] = "",
	["Inside is one Expert Craftsman's Writ for a crafted item."] = "",

	-- Step 57: Start the quest on your Expert Craftsman's Writ
	["Start the quest on your Expert Craftsman's Writ"] = "",

	-- Step 58: Bring your writ to Furious Shadowforge Digger · Badlands
	-- {npc:257429} Furious Shadowforge Digger · {zone:1418} Badlands
	["Bring your writ to {npc:257429} · {zone:1418}"] = "",
	-- {item:7922} Steel Plate Helm
	["{item:7922}, 125 reputation"] = "",

	-- Step 59: Bring your writ to Garek · Badlands
	-- {npc:2888} Garek · {zone:1418} Badlands
	["Bring your writ to {npc:2888} · {zone:1418}"] = "",
	-- {item:8174} Comfortable Leather Hat
	["{item:8174}, 125 reputation"] = "",

	-- Step 60: Bring your writ to Garyanne Fleezlebop · Badlands
	-- {npc:257437} Garyanne Fleezlebop · {zone:1418} Badlands
	["Bring your writ to {npc:257437} · {zone:1418}"] = "",
	-- {item:4396} Mechanical Dragonling
	["{item:4396}, 125 reputation"] = "",

	-- Step 61: Bring your writ to Lotwil Veriatus · Badlands
	-- {npc:2921} Lotwil Veriatus · {zone:1418} Badlands
	["Bring your writ to {npc:2921} · {zone:1418}"] = "",
	-- {item:6050} Frost Protection Potion
	["{item:6050}, 125 reputation"] = "{item:6050}, 125 Ruf",

	-- Step 62: Bring your writ to Rigglefuzz · Badlands
	-- {npc:2817} Rigglefuzz · {zone:1418} Badlands
	["Bring your writ to {npc:2817} · {zone:1418}"] = "",
	-- {item:10050} Mageweave Bag
	["{item:10050}, 125 reputation"] = "",

	-- Step 63: Bring your writ to Azore Aldamort · Desolace
	-- {npc:11863} Azore Aldamort · {zone:1443} Desolace
	["Bring your writ to {npc:11863} · {zone:1443}"] = "",
	-- {item:5965} Guardian Cloak
	["{item:5965}, 125 reputation"] = "",

	-- Step 64: Get the Inlaid Mithril Cylinder for your writ
	-- {item:9060} Inlaid Mithril Cylinder
	["Get the {item:9060} for your writ"] = "",

	-- Step 65: Bring your writ to Bibbly F'utzbuckle · Desolace
	-- {npc:11438} Bibbly F'utzbuckle · {zone:1443} Desolace
	["Bring your writ to {npc:11438} · {zone:1443}"] = "",
	-- {item:9060} Inlaid Mithril Cylinder
	["{item:9060}, 125 reputation"] = "",
	-- {item:4392} Advanced Target Dummy
	["{item:4392}, 125 reputation"] = "",

	-- Step 66: Bring your writ to Centaur Pariah · Desolace
	-- {npc:13717} Centaur Pariah · {zone:1443} Desolace
	["Bring your writ to {npc:13717} · {zone:1443}"] = "",
	-- {item:3823} Lesser Invisibility Potion
	["{item:3823}, 125 reputation"] = "",

	-- Step 67: Bring your writ to Willow · Desolace
	-- {npc:13656} Willow · {zone:1443} Desolace
	["Bring your writ to {npc:13656} · {zone:1443}"] = "",
	-- {item:10023} Shadoweave Gloves
	["{item:10023}, 125 reputation"] = "",

	-- Step 68: Get the Lesser Stoneshield Potion for your writ
	-- {item:4623} Lesser Stoneshield Potion
	["Get the {item:4623} for your writ"] = "",

	-- Step 69: Bring your writ to Mudcrush Durtfeet · Dustwallow Marsh
	-- {npc:4503} Mudcrush Durtfeet · {zone:1445} Dustwallow Marsh
	["Bring your writ to {npc:4503} · {zone:1445}"] = "",
	-- {item:4623} Lesser Stoneshield Potion
	["{item:4623}, 125 reputation"] = "",

	-- Step 70: Bring your writ to Tabetha · Dustwallow Marsh
	-- {npc:6546} Tabetha · {zone:1445} Dustwallow Marsh
	["Bring your writ to {npc:6546} · {zone:1445}"] = "",
	-- {item:7063} Crimson Silk Robe
	["{item:7063}, 125 reputation"] = "",

	-- Step 71: Bring your writ to The Ravenous · Dustwallow Marsh
	-- {npc:262072} The Ravenous · {zone:1445} Dustwallow Marsh
	["Bring your writ to {npc:262072} · {zone:1445}"] = "",
	-- {item:4393} Craftsman's Monocle
	["{item:4393}, 125 reputation"] = "",
	-- {item:7378} Dusky Bracers
	["{item:7378}, 125 reputation"] = "",

	-- Step 72: Bring your writ to Ugbert · Dustwallow Marsh
	-- {npc:270919} Ugbert · {zone:1445} Dustwallow Marsh
	["Bring your writ to {npc:270919} · {zone:1445}"] = "",
	-- {item:6041} Steel Weapon Chain
	["{item:6041}, 125 reputation"] = "",

	-- Step 73: Bring your writ to Eridan Bluewind · Felwood
	-- {npc:9116} Eridan Bluewind · {zone:1448} Felwood
	["Bring your writ to {npc:9116} · {zone:1448}"] = "",
	-- {item:10004} Shadoweave Robe
	["{item:10004}, 125 reputation"] = "",

	-- Step 74: Bring your writ to Greta Mosshoof · Felwood
	-- {npc:10922} Greta Mosshoof · {zone:1448} Felwood
	["Bring your writ to {npc:10922} · {zone:1448}"] = "",
	-- {item:6052} Nature Protection Potion
	["{item:6052}, 125 reputation"] = "",

	-- Step 75: Bring your writ to Impsy · Felwood
	-- {npc:14470} Impsy · {zone:1448} Felwood
	["Bring your writ to {npc:14470} · {zone:1448}"] = "",
	-- {item:22246} Enchanted Mageweave Pouch
	["{item:22246}, 125 reputation"] = "",

	-- Step 76: Bring your writ to Ivy Leafrunner · Felwood
	-- {npc:10924} Ivy Leafrunner · {zone:1448} Felwood
	["Bring your writ to {npc:10924} · {zone:1448}"] = "",
	-- {item:8214} Wild Leather Helmet
	["{item:8214}, 125 reputation"] = "",

	-- Step 77: Bring your writ to Jessir Moonbow · Felwood
	-- {npc:11019} Jessir Moonbow · {zone:1448} Felwood
	["Bring your writ to {npc:11019} · {zone:1448}"] = "",
	-- {item:4395} Goblin Land Mine
	["{item:4395}, 125 reputation"] = "",

	-- Step 78: Bring your writ to Taronn Redfeather · Felwood
	-- {npc:10921} Taronn Redfeather · {zone:1448} Felwood
	["Bring your writ to {npc:10921} · {zone:1448}"] = "",
	-- {item:7928} Ornate Mithril Shoulders
	["{item:7928}, 125 reputation"] = "",

	-- Step 79: Get the Catseye Draught for your writ
	-- {item:10592} Catseye Draught
	["Get the {item:10592} for your writ"] = "",

	-- Step 80: Bring your writ to Scout Raroul · Feralas
	-- {npc:262143} Scout Raroul · {zone:1444} Feralas
	["Bring your writ to {npc:262143} · {zone:1444}"] = "",
	-- {item:10592} Catseye Draught
	["{item:10592}, 125 reputation"] = "",
	-- {item:7942} Blue Glittering Axe
	["{item:7942}, 125 reputation"] = "",
	-- {item:10501} Catseye Ultra Goggles
	["{item:10501}, 125 reputation"] = "",
	-- {item:8210} Wild Leather Shoulders
	["{item:8210}, 125 reputation"] = "",

	-- Step 81: Bring your writ to Dendrite Starblaze · Moonglade
	-- {npc:11802} Dendrite Starblaze · {zone:1450} Moonglade
	["Bring your writ to {npc:11802} · {zone:1450}"] = "",
	-- {npc:11802} Dendrite Starblaze · {area:2361} Nighthaven
	["{npc:11802} stands upstairs in {area:2361}. No quest mark: right-click them."] = "",
	-- {item:5633} Great Rage Potion
	["{item:5633}, 125 reputation"] = "",

	-- Step 82: Bring your writ to Meliri · Moonglade
	-- {npc:12024} Meliri · {zone:1450} Moonglade
	["Bring your writ to {npc:12024} · {zone:1450}"] = "",
	-- {item:3853} Moonsteel Broadsword
	["{item:3853}, 125 reputation"] = "",

	-- Step 83: Bring your writ to Mylentha Riverbend · Moonglade
	-- {npc:11795} Mylentha Riverbend · {zone:1450} Moonglade
	["Bring your writ to {npc:11795} · {zone:1450}"] = "",
	-- {item:4329} Star Belt
	["{item:4329}, 125 reputation"] = "",

	-- Step 84: Get the Unstable Trigger for your writ
	-- {item:10560} Unstable Trigger
	["Get the {item:10560} for your writ"] = "",

	-- Step 85: Bring your writ to Narianna · Moonglade
	-- {npc:12029} Narianna · {zone:1450} Moonglade
	["Bring your writ to {npc:12029} · {zone:1450}"] = "",
	-- {item:10560} Unstable Trigger
	["{item:10560}, 125 reputation"] = "",
	-- {item:8217} Quickdraw Quiver
	["{item:8217}, 125 reputation"] = "",

	-- Step 86: Get the Mana Potion for your writ
	-- {item:3827} Mana Potion
	["Get the {item:3827} for your writ"] = "",

	-- Step 87: Bring your writ to Spek · Riverglades
	-- {npc:262284} Spek · {zone:2548} Riverglades
	["Bring your writ to {npc:262284} · {zone:2548}"] = "",
	-- {item:3827} Mana Potion
	["{item:3827}, 125 reputation"] = "",
	-- {item:3837} Golden Scale Coif
	["{item:3837}, 125 reputation"] = "",
	-- {item:4852} Flash Bomb
	["{item:4852}, 125 reputation"] = "",
	-- {item:7391} Swift Boots
	["{item:7391}, 125 reputation"] = "",
	-- {item:9998} Black Mageweave Vest
	["{item:9998}, 125 reputation"] = "",

	-- Step 88: Bring your writ to Durganon · Searing Gorge
	-- {npc:262294} Durganon · {zone:1427} Searing Gorge
	["Bring your writ to {npc:262294} · {zone:1427}"] = "",
	-- {item:6049} Fire Protection Potion
	["{item:6049}, 125 reputation"] = "",
	-- {item:10500} Fire Goggles
	["{item:10500}, 125 reputation"] = "",

	-- Step 89: Bring your writ to Evonice Sootsmoker · Searing Gorge
	-- {npc:14628} Evonice Sootsmoker · {zone:1427} Searing Gorge
	["Bring your writ to {npc:14628} · {zone:1427}"] = "",
	-- {item:8192} Nightscape Shoulders
	["{item:8192}, 125 reputation"] = "",

	-- Step 90: Bring your writ to Lookout Captain Lolo Longstriker · Searing Gorge
	-- {npc:14634} Lookout Captain Lolo Longstriker · {zone:1427} Searing Gorge
	["Bring your writ to {npc:14634} · {zone:1427}"] = "",
	-- {item:10009} Red Mageweave Pants
	["{item:10009}, 125 reputation"] = "",

	-- Step 91: Bring your writ to Master Smith Burninate · Searing Gorge
	-- {npc:14624} Master Smith Burninate · {zone:1427} Searing Gorge
	["Bring your writ to {npc:14624} · {zone:1427}"] = "",
	-- {item:7964} Solid Sharpening Stone
	["{item:7964}, 125 reputation"] = "",

	-- Step 92: Get the Mithril Frag Bomb for your writ
	-- {item:10514} Mithril Frag Bomb
	["Get the {item:10514} for your writ"] = "",

	-- Step 93: Bring your writ to Bullets Bigblast · Swamp of Sorrows
	-- {npc:262379} Bullets Bigblast · {zone:1435} Swamp of Sorrows
	["Bring your writ to {npc:262379} · {zone:1435}"] = "",
	-- {item:10514} Mithril Frag Bomb
	["{item:10514}, 125 reputation"] = "",
	-- {item:10052} Orange Martial Shirt
	["{item:10052}, 125 reputation"] = "",

	-- Step 94: Bring your writ to Mukomonji · Swamp of Sorrows
	-- {npc:262306} Mukomonji · {zone:1435} Swamp of Sorrows
	["Bring your writ to {npc:262306} · {zone:1435}"] = "",
	-- {item:3824} Shadow Oil
	["{item:3824}, 125 reputation"] = "",
	-- {item:7943} Wicked Mithril Blade
	["{item:7943}, 125 reputation"] = "",
	-- {item:8201} Big Voodoo Mask
	["{item:8201}, 125 reputation"] = "",

	-- Step 95: Get the Goblin Rocket Fuel for your writ
	-- {item:9061} Goblin Rocket Fuel
	["Get the {item:9061} for your writ"] = "",

	-- Step 96: Bring your writ to Alchemist Pestlezugg · Tanaris
	-- {npc:5594} Alchemist Pestlezugg · {zone:1446} Tanaris
	["Bring your writ to {npc:5594} · {zone:1446}"] = "",
	-- {item:9061} Goblin Rocket Fuel
	["{item:9061}, 125 reputation"] = "",

	-- Step 97: Bring your writ to Jhordy Lapforge · Tanaris
	-- {npc:14743} Jhordy Lapforge · {zone:1446} Tanaris
	["Bring your writ to {npc:14743} · {zone:1446}"] = "",
	-- {item:10498} Gyromatic Micro-Adjustor
	["{item:10498}, 125 reputation"] = "",

	-- Step 98: Bring your writ to Spigot Operator Luglunket · Tanaris
	-- {npc:7408} Spigot Operator Luglunket · {zone:1446} Tanaris
	["Bring your writ to {npc:7408} · {zone:1446}"] = "",
	-- {item:11144} Truesilver Rod
	["{item:11144}, 125 reputation"] = "",

	-- Step 99: Bring your writ to Vizzklick · Tanaris
	-- {npc:6568} Vizzklick · {zone:1446} Tanaris
	["Bring your writ to {npc:6568} · {zone:1446}"] = "",
	-- {item:10008} White Bandit Mask
	["{item:10008}, 125 reputation"] = "",

	-- Step 100: Bring your writ to Yeh'kinya · Tanaris
	-- {npc:8579} Yeh'kinya · {zone:1446} Tanaris
	["Bring your writ to {npc:8579} · {zone:1446}"] = "",
	-- {item:8200} Big Voodoo Robe
	["{item:8200}, 125 reputation"] = "",

	-- Step 101: Bring your writ to Atal'ai Exile · The Hinterlands
	-- {npc:5598} Atal'ai Exile · {zone:1425} The Hinterlands
	["Bring your writ to {npc:5598} · {zone:1425}"] = "",
	-- {item:10042} Cindercloth Robe
	["{item:10042}, 125 reputation"] = "",

	-- Step 102: Bring your writ to Gilveradin Sunchaser · The Hinterlands
	-- {npc:7801} Gilveradin Sunchaser · {zone:1425} The Hinterlands
	["Bring your writ to {npc:7801} · {zone:1425}"] = "",
	-- {item:9366} Golden Scale Gauntlets
	["{item:9366}, 125 reputation"] = "",

	-- Step 103: Bring your writ to Juo · The Hinterlands
	-- {npc:262388} Juo · {zone:1425} The Hinterlands
	["Bring your writ to {npc:262388} · {zone:1425}"] = "",
	-- {item:8949} Elixir of Agility
	["{item:8949}, 125 reputation"] = "",
	-- {item:8189} Turtle Scale Breastplate
	["{item:8189}, 125 reputation"] = "",

	-- Step 104: Bring your writ to Rhapsody Shindigger · The Hinterlands
	-- {npc:5634} Rhapsody Shindigger · {zone:1425} The Hinterlands
	["Bring your writ to {npc:5634} · {zone:1425}"] = "",
	-- {item:11590} Mechanical Repair Kit
	["{item:11590}, 125 reputation"] = "",

	-- Step 105: Bring your writ to Gibbert · Un'Goro Crater
	-- {npc:3000} Gibbert · {zone:1449} Un'Goro Crater
	["Bring your writ to {npc:3000} · {zone:1449}"] = "",
	-- {item:16005} Dark Iron Bomb
	["{item:16005}, 125 reputation"] = "",

	-- Step 106: Bring your writ to Nergal · Un'Goro Crater
	-- {npc:12959} Nergal · {zone:1449} Un'Goro Crater
	["Bring your writ to {npc:12959} · {zone:1449}"] = "",
	-- {item:8218} Thick Leather Ammo Pouch
	["{item:8218}, 125 reputation"] = "",

	-- Step 107: Bring your writ to Petra Grossen · Un'Goro Crater
	-- {npc:9273} Petra Grossen · {zone:1449} Un'Goro Crater
	["Bring your writ to {npc:9273} · {zone:1449}"] = "",
	-- {item:7061} Earthen Silk Belt
	["{item:7061}, 125 reputation"] = "",

	-- Step 108: Get the Wildvine Potion for your writ
	-- {item:9144} Wildvine Potion
	["Get the {item:9144} for your writ"] = "",

	-- Step 109: Bring your writ to Spark Nilminer · Un'Goro Crater
	-- {npc:9272} Spark Nilminer · {zone:1449} Un'Goro Crater
	["Bring your writ to {npc:9272} · {zone:1449}"] = "",
	-- {item:9144} Wildvine Potion
	["{item:9144}, 125 reputation"] = "",

	-- Step 110: Bring your writ to Torwa Pathfinder · Un'Goro Crater
	-- {npc:9619} Torwa Pathfinder · {zone:1449} Un'Goro Crater
	["Bring your writ to {npc:9619} · {zone:1449}"] = "",
	-- {item:7941} Heavy Mithril Axe
	["{item:7941}, 125 reputation"] = "",

	-- Step 111: Reach Honored
	["Reach Honored"] = "Erreiche Wohlwollend",
	-- {item:262896} Forger's Quill
	["Writs and crate returns, as before; Honored opens the {item:262896} and the last recipes."] = "Aufträge und Kistenrückgaben wie zuvor; Wohlwollend schaltet {item:262896} und die letzten Rezepte frei.",

	-- Step 112: Get a Sealed Artisan's Writ
	-- {item:262890} Sealed Artisan's Writ
	["Get a {item:262890}"] = "",
	["Artisan writs pay 200 reputation each (about 60 writs from Honored to Revered, or 105 from Revered to Exalted). Mobs in level 50-60 zones drop them, or buy writs on the Auction House. Journeyman (75), Expert (125) and crate returns (50) also keep counting."] = "",

	-- Step 113: Open the Sealed Artisan's Writ
	-- {item:262890} Sealed Artisan's Writ
	["Open the {item:262890}"] = "",
	["Inside is one Artisan Craftsman's Writ for a crafted item."] = "",

	-- Step 114: Start the quest on your Artisan Craftsman's Writ
	["Start the quest on your Artisan Craftsman's Writ"] = "",

	-- Step 115: Get the Potion of Demon Slaying for your writ
	-- {item:9224} Potion of Demon Slaying
	["Get the {item:9224} for your writ"] = "",

	-- Step 116: Bring your writ to Archmage Xylem · Azshara
	-- {npc:8379} Archmage Xylem · {zone:1447} Azshara
	["Bring your writ to {npc:8379} · {zone:1447}"] = "",
	-- {item:9224} Potion of Demon Slaying
	["{item:9224}, 200 reputation"] = "",

	-- Step 117: Bring your writ to Rayan Dawnrisen · Azshara
	-- {npc:11705} Rayan Dawnrisen · {zone:1447} Azshara
	["Bring your writ to {npc:11705} · {zone:1447}"] = "",
	-- {item:16023} Masterwork Target Dummy
	["{item:16023}, 200 reputation"] = "",

	-- Step 118: Bring your writ to Kum'isha the Collector · Blasted Lands
	-- {npc:7363} Kum'isha the Collector · {zone:1419} Blasted Lands
	["Bring your writ to {npc:7363} · {zone:1419}"] = "",
	-- {item:12190} Dreamless Sleep Potion
	["{item:12190}, 200 reputation"] = "",
	-- {item:12416} Radiant Belt
	["{item:12416}, 200 reputation"] = "",
	-- {item:10504} Green Lens
	["{item:10504}, 200 reputation"] = "",
	-- {item:14046} Runecloth Bag
	["{item:14046}, 200 reputation"] = "",

	-- Step 119: Get the Greater Fire Protection Potion for your writ
	-- {item:13457} Greater Fire Protection Potion
	["Get the {item:13457} for your writ"] = "",

	-- Step 120: Bring your writ to Gorzeeki Wildeyes · Burning Steppes
	-- {npc:14437} Gorzeeki Wildeyes · {zone:1428} Burning Steppes
	["Bring your writ to {npc:14437} · {zone:1428}"] = "",
	-- {item:13457} Greater Fire Protection Potion
	["{item:13457}, 200 reputation"] = "",
	-- {item:13864} Runecloth Boots
	["{item:13864}, 200 reputation"] = "",

	-- Step 121: Bring your writ to Ugkragg · Burning Steppes
	-- {npc:257673} Ugkragg · {zone:1428} Burning Steppes
	["Bring your writ to {npc:257673} · {zone:1428}"] = "",
	-- {item:15996} Lifelike Mechanical Toad
	["{item:15996}, 200 reputation"] = "",

	-- Step 122: Bring your writ to Calliard · Deadwind Pass
	-- {npc:257750} Calliard · {zone:1430} Deadwind Pass
	["Bring your writ to {npc:257750} · {zone:1430}"] = "",
	-- {item:7969} Mithril Spurs
	["{item:7969}, 200 reputation"] = "",

	-- Step 123: Bring your writ to Hastings · Deadwind Pass
	-- {npc:257743} Hastings · {zone:1430} Deadwind Pass
	["Bring your writ to {npc:257743} · {zone:1430}"] = "",
	-- {item:9233} Draught of Detect Demon
	["{item:9233}, 200 reputation"] = "",
	-- {item:18645} Gnomish Alarm-O-Bot
	["{item:18645}, 200 reputation"] = "",
	-- {item:15094} Runic Leather Headband
	["{item:15094}, 200 reputation"] = "",
	-- {item:10036} Tuxedo Jacket
	["{item:10036}, 200 reputation"] = "",

	-- Step 124: Bring your writ to Adon · Eastern Plaguelands
	-- {npc:11706} Adon · {zone:1423} Eastern Plaguelands
	["Bring your writ to {npc:11706} · {zone:1423}"] = "",
	-- {item:9088} Gift of Arthas
	["{item:9088}, 200 reputation"] = "",

	-- Step 125: Bring your writ to Quartermaster Miranda Breechlock · Eastern Plaguelands
	-- {npc:11536} Quartermaster Miranda Breechlock · {zone:1423} Eastern Plaguelands
	["Bring your writ to {npc:11536} · {zone:1423}"] = "",
	-- {item:15084} Wicked Leather Bracers
	["{item:15084}, 200 reputation"] = "",

	-- Step 126: Bring your writ to Hermit Ortell · Silithus
	-- {npc:15194} Hermit Ortell · {zone:1451} Silithus
	["Bring your writ to {npc:15194} · {zone:1451}"] = "",
	-- {item:10025} Shadoweave Mask
	["{item:10025}, 200 reputation"] = "",

	-- Step 127: Bring your writ to Jarund Stoutstrider · Silithus
	-- {npc:11805} Jarund Stoutstrider · {zone:1451} Silithus
	["Bring your writ to {npc:11805} · {zone:1451}"] = "",
	-- {item:3387} Limited Invulnerability Potion
	["{item:3387}, 200 reputation"] = "",

	-- Step 128: Get the Truesilver Transformer for your writ
	-- {item:18631} Truesilver Transformer
	["Get the {item:18631} for your writ"] = "",

	-- Step 129: Bring your writ to Khur Hornstriker · Silithus
	-- {npc:15175} Khur Hornstriker · {zone:1451} Silithus
	["Bring your writ to {npc:15175} · {zone:1451}"] = "",
	-- {item:18631} Truesilver Transformer
	["{item:18631}, 200 reputation"] = "",

	-- Step 130: Bring your writ to the An Old Tombstone · Western Plaguelands
	-- {object:642497} An Old Tombstone (no name in this language: may be words) · {zone:1422} Western Plaguelands
	["Bring your writ to the {object:642497} · {zone:1422}"] = "",
	-- {item:14141} Ghostweave Vest
	["{item:14141}, 200 reputation"] = "",

	-- Step 131: Bring your writ to Fallen Adventurer · Western Plaguelands
	-- {npc:262016} Fallen Adventurer · {zone:1422} Western Plaguelands
	["Bring your writ to {npc:262016} · {zone:1422}"] = "",
	-- {item:15092} Runic Leather Bracers
	["{item:15092}, 200 reputation"] = "",

	-- Step 132: Bring your writ to Kirala Fairgrass · Western Plaguelands
	-- {npc:262024} Kirala Fairgrass · {zone:1422} Western Plaguelands
	["Bring your writ to {npc:262024} · {zone:1422}"] = "",
	-- {item:18253} Major Rejuvenation Potion
	["{item:18253}, 200 reputation"] = "",

	-- Step 133: Bring your writ to Suspicious Adventurer · Western Plaguelands
	-- {npc:262033} Suspicious Adventurer · {zone:1422} Western Plaguelands
	["Bring your writ to {npc:262033} · {zone:1422}"] = "",
	-- {item:10548} Sniper Scope
	["{item:10548}, 200 reputation"] = "",

	-- Step 134: Bring your writ to Blixxrak · Winterspring
	-- {npc:11183} Blixxrak · {zone:1452} Winterspring
	["Bring your writ to {npc:11183} · {zone:1452}"] = "",
	-- {item:15071} Frostsaber Boots
	["{item:15071}, 200 reputation"] = "",

	-- Step 135: Bring your writ to Bor'dorc · Winterspring
	-- {npc:262041} Bor'dorc · {zone:1452} Winterspring
	["Bring your writ to {npc:262041} · {zone:1452}"] = "",
	-- {item:246948} Distilled Firewater
	["{item:246948}, 200 reputation"] = "",

	-- Step 136: Bring your writ to Earthcaller Franzahl · Winterspring
	-- {npc:14348} Earthcaller Franzahl · {zone:1452} Winterspring
	["Bring your writ to {npc:14348} · {zone:1452}"] = "",
	-- {item:15075} Chimeric Vest
	["{item:15075}, 200 reputation"] = "",

	-- Step 137: Bring your writ to Xizzer Fizzbolt · Winterspring
	-- {npc:11185} Xizzer Fizzbolt · {zone:1452} Winterspring
	["Bring your writ to {npc:11185} · {zone:1452}"] = "",
	-- {item:7947} Ebon Shiv
	["{item:7947}, 200 reputation"] = "",

	-- Step 138: Bring your writ to Zelizax · Winterspring
	-- {npc:262044} Zelizax · {zone:1452} Winterspring
	["Bring your writ to {npc:262044} · {zone:1452}"] = "",
	-- {item:21340} Soul Pouch
	["{item:21340}, 200 reputation"] = "",

	-- Step 139: Reach Revered
	["Reach Revered"] = "Erreiche Respektvoll",
	["Writs and crate returns, as before."] = "Aufträge und Kistenrückgaben wie zuvor.",

	-- Step 140: Buy the Packmule Treat · Tamelyn Aldridge, Three Corners, Redridge
	-- {item:284664} Packmule Treat · {npc:256389} Tamelyn Aldridge · {area:1002} Three Corners
	["Buy the {item:284664} · {npc:256389}, {area:1002}, Redridge"] = "Kaufe {item:284664} · {npc:256389}, {area:1002}, Redridge",
	["1,500 Merchant's Favor: the Minimule pet."] = "1.500 Merchant's Favor: das Minimule-Haustier.",

	-- Step 141: Buy the Packmule Treat · Gishah, outside the Crossroads, The Barrens
	-- {item:284664} Packmule Treat · {npc:256384} Gishah · {zone:1413} The Barrens
	["Buy the {item:284664} · {npc:256384}, outside the Crossroads, {zone:1413}"] = "Kaufe {item:284664} · {npc:256384}, vor dem Crossroads, {zone:1413}",

	-- Step 142: Reach Exalted
	["Reach Exalted"] = "Erreiche Ehrfürchtig",
	["21,000 more: about 105 Artisan writs, 168 Expert writs, 280 Journeyman writs or 420 crate returns."] = "",

	-- Step 143: Buy your camp's tabard · Tamelyn Aldridge, Three Corners, Redridge
	-- {npc:256389} Tamelyn Aldridge · {area:1002} Three Corners
	["Buy your camp's tabard · {npc:256389}, {area:1002}, Redridge"] = "Kauf den Wappenrock deines Lagers · {npc:256389}, {area:1002}, Redridge",
	-- {npc:10636} Pack Kodo
	["200 Merchant's Favor. The {npc:10636} (6,000) has its own guide under Collectibles."] = "200 Merchant's Favor. Der {npc:10636} (6.000) hat einen eigenen Guide unter Sammlungen.",

	-- Step 144: Buy your camp's tabard · Gishah, outside the Crossroads, The Barrens
	-- {npc:256384} Gishah · {zone:1413} The Barrens
	["Buy your camp's tabard · {npc:256384}, outside the Crossroads, {zone:1413}"] = "Kauf den Wappenrock deines Lagers · {npc:256384}, vor dem Crossroads, {zone:1413}",

	-- No longer in the guide (its English changed or it went away): reuse or delete.
	-- ["21,000 more: about 280 Journeyman writs or 420 crate returns."] = "21.000 mehr: etwa 280 Journeyman-Aufträge oder 420 Kistenrückgaben.",
	-- ["A {item:7371} for the writ"] = "Ein {item:7371} für den Auftrag",
	-- ["A {item:7371} for the writ again"] = "Ein {item:7371} für den Auftrag erneut",
	-- ["After the {quest:98247}, Friendly is 1000 more: 14 Journeyman writs, 8 Expert or 5 Artisan. Expert and Artisan customers are mostly not in Polestar's data yet: follow the mark the quest puts on your map. Journeyman envelopes drop from mobs of about level 11 to 31; Expert and Artisan ones from higher mobs."] = "Nach dem {quest:98247} sind es bis Freundlich noch 1000: 14 Journeyman-Aufträge, 8 Expert oder 5 Artisan. Die Expert- und Artisan-Kunden fehlen meist noch in Polestars Daten: Folge der Markierung, die die Quest auf deiner Karte setzt. Journeyman-Umschläge fallen von Mobs etwa der Stufen 11 bis 31; Expert- und Artisan-Umschläge von höheren Mobs.",
	-- ["All five stand at the {area:2240} on the {area:439}, south-east of {area:484}: {npc:4720}, the chicken \"Plucky\" Johnson, {npc:4706}, the {npc:4496} and {npc:6548}. Customers show no quest mark: right-click them anyway."] = "Alle fünf stehen an der {area:2240} auf den {area:439}, südöstlich von {area:484}: {npc:4720}, das Huhn „Plucky“ Johnson, {npc:4706}, der {npc:4496} und {npc:6548}. Kunden zeigen kein Questzeichen: Klick sie trotzdem mit rechts an.",
	-- ["All four stand around {area:431}: {npc:257315} about 850 yards south-west of it, {npc:257322} to the south, the {npc:257316} about 350 yards south-east and {npc:257317} about 650 yards north-east. Customers show no quest mark: right-click them anyway."] = "Alle vier stehen rund um {area:431}: {npc:257315} etwa 850 Meter südwestlich davon, {npc:257322} im Süden, der {npc:257316} etwa 350 Meter südöstlich und {npc:257317} etwa 650 Meter nordöstlich. Kunden zeigen kein Questzeichen: Klick sie trotzdem mit rechts an.",
	-- ["Bring your writ to {npc:2921} · east of {area:340}, {zone:1418}"] = "Bring deinen Auftrag zu {npc:2921} · östlich von {area:340}, {zone:1418}",
	-- ["Craftsman's Writs are the camp's reputation: 75 for a Journeyman writ, 125 for an Expert, 200 for an Artisan. Each asks for one crafted item, the one its title names. Make it or buy it on the Auction House; you need not know the profession. Each writ can be done once a day, and any number of different ones. Take the quest only of writs whose item you have or will buy on the way (right-click the writ), keep the writ in your bags, then tick this: the next steps lead to each customer you hold a writ for."] = "Craftsman's Writs sind der Ruf des Lagers: 75 für einen Journeyman-Auftrag, 125 für einen Expert, 200 für einen Artisan. Jeder verlangt einen gefertigten Gegenstand, den sein Titel nennt. Stell ihn selbst her oder kauf ihn im Auktionshaus; du musst den Beruf nicht beherrschen. Jeder Auftrag kann einmal am Tag erledigt werden, und beliebig viele verschiedene. Nimm nur die Quests der Aufträge an, deren Gegenstand du hast oder unterwegs kaufst (Rechtsklick auf den Auftrag), behalte den Auftrag in deinen Taschen und hake dann dies ab: Die nächsten Schritte führen dich zu jedem Kunden, für den du einen Auftrag hast.",
	-- ["Dokimi"] = "Dokimi",
	-- ["Draught of Water Breathing, 75 reputation"] = "Draught of Water Breathing, 75 Ruf",
	-- ["Elixir of Ogre Strength, 75 reputation"] = "Elixir of Ogre Strength, 75 Ruf",
	-- ["Exalted"] = "Ehrfürchtig",
	-- ["Exalted opens the camp's tabard (200 Favor) at {npc:256389} or {npc:256384}, and the {item:262766} (6,000 Favor; the mount needs level 60 and Journeyman mount training) at {npc:256736} in {area:1002} or Okamache at the Crossroads camp. The {npc:10636} guide under Collectibles leads you there."] = "Ehrfürchtig schaltet bei {npc:256389} oder {npc:256384} den Wappenrock des Lagers (200 Favor) frei und das {item:262766} (6.000 Favor; das Reittier braucht Stufe 60 und die Reitausbildung Geselle) bei {npc:256736} in {area:1002} oder Okamache im Lager am Crossroads. Der Guide zum {npc:10636} unter Sammlungen führt dich dorthin.",
	-- ["Friendly opens the first gated recipes at the camp's profession vendors ({skill:197} 25, {skill:165} 17, {skill:333} 13, {skill:164} 10, {skill:202} 10, {skill:171} 5, {skill:185} 2) and the Uncertified Scribe: {npc:256742} at {area:1002}, {npc:256672} at the south end of the Crossroads camp. The scribe's {item:262902} (15 Merchant's Favor) turns an empty {item:248549} into a {item:262917}; hand it to {npc:256390} or {npc:256386} for 50 reputation ({quest:93862}). Any crate works, so buy the cheapest one the Auction House has. Honored is 6000 more: 80 Journeyman writs, 48 Expert, 30 Artisan, or 120 crate returns (1,800 Favor and 120 crates). Mix both: every writ you can fill, returns with spare Favor. The Legacy perk Diplomat adds up to 10% to every gain."] = "Freundlich schaltet bei den Berufshändlern des Lagers die ersten gesperrten Rezepte frei ({skill:197} 25, {skill:165} 17, {skill:333} 13, {skill:164} 10, {skill:202} 10, {skill:171} 5, {skill:185} 2) sowie die Uncertified Scribe: {npc:256742} bei {area:1002}, {npc:256672} am Südende des Lagers am Crossroads. Die {item:262902} der Schreiberin (15 Merchant's Favor) macht aus einer leeren {item:248549} einen {item:262917}; gib ihn bei {npc:256390} oder {npc:256386} für 50 Ruf ab ({quest:93862}). Jede Kiste geht, kauf also die billigste, die das Auktionshaus hat. Wohlwollend ist weitere 6000 entfernt: 80 Journeyman-Aufträge, 48 Expert, 30 Artisan oder 120 Kistenrückgaben (1.800 Favor und 120 Kisten). Mische beides: jeden Auftrag, den du erfüllen kannst, Rückgaben mit überschüssigem Favor. Der Vermächtnis-Vorteil „Diplomat“ gibt bis zu 10 % auf jeden Zugewinn.",
	-- ["Friendly to Honored"] = "Freundlich bis Wohlwollend",
	-- ["From level 10, mobs anywhere drop Waylaid Crates and sealed writs (Journeyman's, Expert's and Artisan's). Fill a crate with one of the bundles it lists (right-click it), or open a sealed writ: by beta reports, the first time you do either you also get a {quest:98247}. Right-click the label to start its quest. Crates and writs can be traded, so the Auction House sells them too."] = "Ab Stufe 10 lassen Mobs überall Waylaid Crates und versiegelte Aufträge (Journeyman's, Expert's und Artisan's) fallen. Fülle eine Kiste mit einem der aufgelisteten Bündel (Rechtsklick) oder öffne einen versiegelten Auftrag: Laut Beta-Berichten erhältst du beim ersten Mal, wenn du eines von beidem tust, auch ein {quest:98247}. Rechtsklick auf das Etikett startet seine Quest. Kisten und Aufträge sind handelbar, das Auktionshaus verkauft sie also auch.",
	-- ["Gather your writs"] = "Sammle deine Aufträge",
	-- ["Gather your writs again"] = "Sammle deine Aufträge erneut",
	-- ["Honored opens the rest of the gated recipes ({skill:165} 28, {skill:164} 21, {skill:333} 16, {skill:171} 15, {skill:202} 9, {skill:197} 6, {skill:185} 1), the {item:270887} (1,200 Favor from {npc:256389} or {npc:256384}: it starts the quest for a Tradeskill Sign toy) and the scribe's {item:262896} (15 Favor), which swaps a writ you cannot fill for a random one of the same rank. Revered is 12000 more: 160 Journeyman writs, 96 Expert, 60 Artisan, or 240 crate returns (3,600 Favor). Forever's quest data sets no standing limit on Journeyman writs: their customers are the ones in the zone steps above."] = "Wohlwollend schaltet den Rest der gesperrten Rezepte frei ({skill:165} 28, {skill:164} 21, {skill:333} 16, {skill:171} 15, {skill:202} 9, {skill:197} 6, {skill:185} 1), die {item:270887} (1.200 Favor bei {npc:256389} oder {npc:256384}: Sie startet die Quest für ein Tradeskill-Sign-Spielzeug) und die {item:262896} der Schreiberin (15 Favor), die einen Auftrag, den du nicht erfüllen kannst, gegen einen zufälligen desselben Rangs tauscht. Respektvoll ist weitere 12000 entfernt: 160 Journeyman-Aufträge, 96 Expert, 60 Artisan oder 240 Kistenrückgaben (3.600 Favor). Forevers Questdaten setzen keine Rufgrenze für Journeyman-Aufträge: Ihre Kunden sind die in den Gebietsschritten oben.",
	-- ["Honored to Revered"] = "Von Wohlwollend bis Respektvoll",
	-- ["Keep filling Waylaid Crates for Dokimi until Exalted."] = "Füll weiter Abgefangene Kisten für Dokimi, bis du Ehrfürchtig bist.",
	-- ["Keep filling Waylaid Crates for Dokimi."] = "Füll weiter Abgefangene Kisten für Dokimi.",
	-- ["Keep filling Waylaid Crates for {npc:214101} until Exalted."] = "Füll weiter Abgefangene Kisten für {npc:214101}, bis du Ehrfürchtig bist.",
	-- ["Keep filling Waylaid Crates for {npc:214101}."] = "Füll weiter Abgefangene Kisten für {npc:214101}.",
	-- ["Leatherworkers make the {item:7371}; the bow and gun vendors of {zone:1453}, {zone:1455} and the {zone:1458} sell it. Otherwise buy one at the Auction House."] = "Lederer stellen den {item:7371} her; die Bogen- und Schusswaffenhändler in {zone:1453}, {zone:1455} und der {zone:1458} verkaufen ihn. Sonst kauf einen im Auktionshaus.",
	-- ["Lesser Troll's Blood Elixir, 75 reputation"] = "Lesser Troll's Blood Elixir, 75 Ruf",
	-- ["Merchant's Favor Reputation"] = "Ruf: Händlergunst",
	-- ["Neutral to Friendly"] = "Neutral bis Freundlich",
	-- ["No quest mark: right-click them. The one Expert customer in the data."] = "Kein Questzeichen: Klick sie mit rechts an. Der einzige Expert-Kunde in den Daten.",
	-- ["Revered opens the {item:284664}, the Minimule pet (1,500 Favor from {npc:256389} or {npc:256384}). Exalted is 21000 more: 280 Journeyman writs, 168 Expert, 105 Artisan, or 420 crate returns (6,300 Favor). Keep 6,000 Favor for the {npc:10636} if you want it."] = "Respektvoll schaltet das {item:284664} frei, das Minimule-Haustier (1.500 Favor bei {npc:256389} oder {npc:256384}). Ehrfürchtig ist weitere 21000 entfernt: 280 Journeyman-Aufträge, 168 Expert, 105 Artisan oder 420 Kistenrückgaben (6.300 Favor). Behalte 6.000 Favor für das {npc:10636}, wenn du es willst.",
	-- ["Revered to Exalted"] = "Von Respektvoll bis Ehrfürchtig",
	-- ["Take the quests of the writs you can fill"] = "Nimm die Quests der Aufträge an, die du erfüllen kannst",
	-- ["The {faction:2586} camp is at {area:1002}, where the roads from {zone:1429}, {zone:1431} and {area:69} meet in western Redridge. The label pays 2000 reputation once (and, by beta reports, 50 Merchant's Favor): two thirds of the way to Friendly. Filled crates go to {npc:256390} too, but they pay only Merchant's Favor and silver, never reputation."] = "Das Lager der {faction:2586} ist bei {area:1002}, wo sich die Straßen aus {zone:1429}, {zone:1431} und {area:69} im westlichen Redridge treffen. Das Etikett bringt einmalig 2000 Ruf (und laut Beta-Berichten 50 Merchant's Favor): zwei Drittel des Weges bis Freundlich. Gefüllte Kisten gehen ebenfalls an {npc:256390}, bringen aber nur Merchant's Favor und Silber, nie Ruf.",
	-- ["The {faction:2586} is the Alliance's tradeskill faction in Forever. Its camp is at {area:1002} in western {zone:1433}. From level 10 mobs drop Waylaid Crates: fill each with the goods its label asks for and hand the {object:1561} to {npc:214101} at the camp for reputation and Merchant's Favor. Forever's Legacy Diplomat perk increases reputation gains."] = "Die {faction:2586} ist in Forever die Berufsfraktion der Allianz. Ihr Lager ist bei {area:1002} im westlichen {zone:1433}. Ab Stufe 10 lassen Gegner Abgefangene Kisten fallen: Füll jede mit den Waren, die ihr Etikett verlangt, und gib die {object:1561} bei {npc:214101} im Lager ab für Ruf und Merchant's Favor. Forevers Vermächtnis-Vorteil „Diplomat“ erhöht den Rufgewinn.",
	-- ["The {faction:2587} camp stands just outside the west gate of the Crossroads. The label pays 2000 reputation once (and, by beta reports, 50 Merchant's Favor): two thirds of the way to Friendly. Filled crates go to {npc:256386} too, but they pay only Merchant's Favor and silver, never reputation."] = "Das Lager der {faction:2587} steht gleich vor dem Westtor des Crossroads. Das Etikett bringt einmalig 2000 Ruf (und laut Beta-Berichten 50 Merchant's Favor): zwei Drittel des Weges bis Freundlich. Gefüllte Kisten gehen ebenfalls an {npc:256386}, bringen aber nur Merchant's Favor und Silber, nie Ruf.",
	-- ["Your first {item:248549} or writ"] = "Deine erste {item:248549} oder Schriftrolle",
	-- ["bring it: craft it or buy it at the Auction House"] = "bring ihn mit: stell ihn her oder kauf ihn im Auktionshaus",
	-- ["bring it: engineers make it; {npc:789} in {area:69} lists it (not yet seen in her window up to level 30), or the Auction House"] = "bring ihn mit: Ingenieure stellen ihn her; {npc:789} in {area:69} führt ihn (in ihrem Fenster bis Stufe 30 noch nicht gesehen), oder das Auktionshaus",
	-- ["bring it: leatherworkers make it, or buy it at the Auction House"] = "bring ihn mit: Lederer stellen ihn her, oder kauf ihn im Auktionshaus",
	-- ["{area:1002}: the {quest:98247}"] = "{area:1002}: das {quest:98247}",
	-- ["{area:35} holds three customers: \"Sea Wolf\" MacKinley (on the inn's top floor), {npc:7853} at the zeppelin-style transporter pad and {npc:2663}. {npc:14508} stands about 800 yards south of {object:3202}, by the {area:1741}; {npc:261961} is in northern Stranglethorn. Customers show no quest mark: right-click them anyway."] = "In {area:35} gibt es drei Kunden: „Sea Wolf“ MacKinley (im obersten Stock des Gasthauses), {npc:7853} an der zeppelinartigen Transporterplattform und {npc:2663}. {npc:14508} steht etwa 800 Meter südlich von {object:3202}, bei der {area:1741}; {npc:261961} ist im nördlichen Stranglethorn. Kunden zeigen kein Questzeichen: Klick sie trotzdem mit rechts an.",
	-- ["{area:35} holds three customers: \"Sea Wolf\" MacKinley (on the inn's top floor), {npc:7853}, the goblin transporter's engineer, and {npc:2663}. {npc:14508} stands at the {area:1741}, about 800 yards south of {object:3202}; {npc:261961} is in northern Stranglethorn. Customers show no quest mark: right-click them anyway."] = "In {area:35} gibt es drei Kunden: „Sea Wolf“ MacKinley (im obersten Stock des Gasthauses), {npc:7853}, der Ingenieur des Goblin-Transporters, und {npc:2663}. {npc:14508} steht an der {area:1741}, etwa 800 Meter südlich von {object:3202}; {npc:261961} ist im nördlichen Stranglethorn. Kunden zeigen kein Questzeichen: Klick sie trotzdem mit rechts an.",
	-- ["{area:380} camp: the {quest:98248}"] = "Lager {area:380}: das {quest:98248}",
	-- ["{faction:2586} to Exalted"] = "{faction:2586} auf Ehrfürchtig",
	-- ["{faction:2586} to Friendly"] = "{faction:2586} auf Freundlich",
	-- ["{faction:2586} to Honored"] = "{faction:2586} auf Wohlwollend",
	-- ["{faction:2586} to Revered"] = "{faction:2586} auf Respektvoll",
	-- ["{faction:2587} is the Horde's tradeskill faction in Forever. Its camp is just outside the {area:380} in the {zone:1413}. From level 10 mobs drop Waylaid Crates: fill each with the goods its label asks for and hand the {object:1561} to Dokimi at the camp for reputation and Merchant's Favor. Forever's Legacy Diplomat perk increases reputation gains."] = "{faction:2587} ist in Forever die Berufsfraktion der Horde. Ihr Lager liegt gleich außerhalb von {area:380} im {zone:1413}. Ab Stufe 10 lassen Gegner Abgefangene Kisten fallen: Füll jede mit den Waren, die ihr Etikett verlangt, und gib die {object:1561} bei Dokimi im Lager ab für Ruf und Merchant's Favor. Forevers Vermächtnis-Vorteil „Diplomat“ erhöht den Rufgewinn.",
	-- ["{faction:2587} to Exalted"] = "{faction:2587} auf Ehrfürchtig",
	-- ["{faction:2587} to Friendly"] = "{faction:2587} auf Freundlich",
	-- ["{faction:2587} to Honored"] = "{faction:2587} auf Wohlwollend",
	-- ["{faction:2587} to Revered"] = "{faction:2587} auf Respektvoll",
	-- ["{item:262764}, 200 Merchant's Favor"] = "{item:262764} für 200 Merchant's Favor",
	-- ["{item:262765}, 200 Merchant's Favor"] = "{item:262765} für 200 Merchant's Favor",
	-- ["{item:262902}, 15 Merchant's Favor"] = "{item:262902} für 15 Merchant's Favor",
	-- ["{item:270887}, 1,200 Merchant's Favor"] = "{item:270887}, 1.200 Merchant's Favor",
	-- ["{item:284664}, 1,500 Merchant's Favor"] = "{item:284664}, 1.500 Merchant's Favor",
	-- ["{item:3389}, 75 reputation"] = "{item:3389}, 75 Ruf",
	-- ["{npc:257281} and {npc:257282} are close together in the south-west of the mountains; Syndicate thugs roam around {npc:257282}. {npc:6176} stands on the eastern edge, above {area:272}. Customers show no quest mark: right-click them anyway."] = "{npc:257281} und {npc:257282} stehen dicht beieinander im Südwesten des Gebirges; Schläger der Syndicate streifen um {npc:257282} herum. {npc:6176} steht am Ostrand, oberhalb von {area:272}. Kunden zeigen kein Questzeichen: Klick sie trotzdem mit rechts an.",
	-- ["{npc:257296} is about 250 yards south of {area:320}, {npc:257304} about 700 yards north-west of it. Customers show no quest mark: right-click them anyway."] = "{npc:257296} ist etwa 250 Meter südlich von {area:320}, {npc:257304} etwa 700 Meter nordwestlich davon. Kunden zeigen kein Questzeichen: Klick sie trotzdem mit rechts an.",
	-- ["{npc:261932} and {npc:3536} are in the east of the foothills; the {npc:261928} hangs in a spider cocoon about 500 yards south-east of {area:271}. Customers show no quest mark: right-click them anyway."] = "{npc:261932} und {npc:3536} sind im Osten des Vorgebirges; der {npc:261928} hängt in einem Spinnenkokon etwa 500 Meter südöstlich von {area:271}. Kunden zeigen kein Questzeichen: Klick sie trotzdem mit rechts an.",
	-- ["{npc:2921} works about 550 yards east of {area:340}. He is the only Expert customer Polestar's data knows."] = "{npc:2921} arbeitet etwa 550 Meter östlich von {area:340}. Er ist der einzige Expert-Kunde, den Polestars Daten kennen.",
	-- ["{npc:3134} stands about 450 yards north of {area:42}, by the road. Customers show no quest mark: right-click them anyway."] = "{npc:3134} steht etwa 450 Meter nördlich von {area:42}, an der Straße. Kunden zeigen kein Questzeichen: Klick sie trotzdem mit rechts an.",
	-- ["{npc:3134} stands about 450 yards north of {area:42}. Customers show no quest mark: right-click them anyway."] = "{npc:3134} steht etwa 450 Meter nördlich von {area:42}. Kunden zeigen kein Questzeichen: Klick sie trotzdem mit rechts an.",
	-- ["{npc:4201} has a small hut about 550 yards east of {area:460}. Four Journeyman writs go to him. Customers show no quest mark: right-click them anyway."] = "{npc:4201} hat eine kleine Hütte etwa 550 Meter östlich von {area:460}. Vier Journeyman-Aufträge gehen an ihn. Kunden zeigen kein Questzeichen: Klick sie trotzdem mit rechts an.",
	-- ["{npc:8305} stands about 600 yards south of {area:205}. Five Journeyman writs go to him: the most of any customer. Customers show no quest mark: right-click them anyway."] = "{npc:8305} steht etwa 600 Meter südlich von {area:205}. Fünf Journeyman-Aufträge gehen an ihn: die meisten aller Kunden. Kunden zeigen kein Questzeichen: Klick sie trotzdem mit rechts an.",
	-- ["{quest:93862}: 50 reputation"] = "{quest:93862}: 50 Ruf",
	-- ["{zone:1416} writ customers"] = "Auftragskunden in {zone:1416}",
	-- ["{zone:1416} writ customers again"] = "Auftragskunden in {zone:1416} erneut",
	-- ["{zone:1417} writ customers"] = "Auftragskunden in {zone:1417}",
	-- ["{zone:1417} writ customers again"] = "Auftragskunden in {zone:1417} erneut",
	-- ["{zone:1418} writ customer"] = "Auftragskunde in {zone:1418}",
	-- ["{zone:1424} writ customers"] = "Auftragskunden in {zone:1424}",
	-- ["{zone:1424} writ customers again"] = "Auftragskunden in {zone:1424} erneut",
	-- ["{zone:1431} writ customers"] = "Auftragskunden in {zone:1431}",
	-- ["{zone:1431} writ customers again"] = "Auftragskunden in {zone:1431} erneut",
	-- ["{zone:1434} writ customers"] = "Auftragskunden in {zone:1434}",
	-- ["{zone:1434} writ customers again"] = "Auftragskunden in {zone:1434} erneut",
	-- ["{zone:1437} writ customers"] = "Auftragskunden in {zone:1437}",
	-- ["{zone:1437} writ customers again"] = "Auftragskunden in {zone:1437} erneut",
	-- ["{zone:1440} writ customers"] = "Auftragskunden in {zone:1440}",
	-- ["{zone:1440} writ customers again"] = "Auftragskunden in {zone:1440} erneut",
	-- ["{zone:1441} writ customers"] = "Auftragskunden in {zone:1441}",
	-- ["{zone:1441} writ customers again"] = "Auftragskunden in {zone:1441} erneut",
	-- ["{zone:1442} writ customers"] = "Auftragskunden in {zone:1442}",
	-- ["{zone:1442} writ customers again"] = "Auftragskunden in {zone:1442} erneut",
}
