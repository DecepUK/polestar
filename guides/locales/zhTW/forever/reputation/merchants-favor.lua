-- Chinese (traditional) (zhTW): the guide forever/reputation/merchants-favor (forever/reputation/merchants-favor.guide).
-- Written by `forge i18n guides sync zhTW`, which keeps every translation (docs/TRANSLATING.md, "Guide texts").
-- Translate the right-hand sides; "" shows the English. Keep each {kind:id} as it is: the game shows its
-- name there in Chinese (traditional) (the English is listed above the line). A name the English has in the plural, as words,
-- may be written with the singular's token from its "plural, as words" line: "Bandidos ({npc:251918})", "{npc:251918} ×8".
-- A token marked "no name in this language" would show in English: write that name in Chinese (traditional) words instead.
-- The comments are rewritten by sync.
return {
	-- Guide
	["Supply Factions Reputation"] = "補給陣營聲望",
	-- {npc:10636} Pack Kodo
	["Forever's trade camps: their best recipes, the Minimule and the {npc:10636} need standing, not only Merchant's Favor."] = "Forever的貿易營地：最好的配方、迷你騾子和{npc:10636}需要聲望等級，而不僅僅是Merchant's Favor。",
	["Profession recipes at Friendly and Honored"] = "友善和尊敬時的專業配方",

	-- Step 1: Reach level 10
	["Reach level 10"] = "",
	-- plural, as words: Waylaid Crates = {item:248549} Waylaid Crate
	["Waylaid Crates and writs open from level 10."] = "",

	-- Step 2: Buy a Waylaid Crate: Apprentice Textiles
	-- {item:248684} Waylaid Crate: Apprentice Textiles
	["Buy a {item:248684}"] = "",
	["Mobs drop crates from level 10 too; every crate fills the same way."] = "",

	-- Step 3: Get 40 Linen Cloth
	-- {item:2589} Linen Cloth
	["Get 40 {item:2589}"] = "",
	-- {item:2318} Light Leather
	["Humanoids drop it, or the Auction House. 20 {item:2318} fills this crate too."] = "",

	-- Step 4: Fill the Waylaid Crate
	-- {item:248549} Waylaid Crate
	["Fill the {item:248549}"] = "",
	-- {item:248765} Sealed Apprentice Crate
	["Right-clicking the crate turns it into a {item:248765}."] = "",

	-- Step 5: Start the Shipping Label quest · the label in your bags
	-- {quest:98247} Shipping Label
	["Start the {quest:98247} quest · the label in your bags"] = "",
	-- {quest:98247} Shipping Label
	["The first crate or writ comes with a {quest:98247}."] = "",

	-- Step 6: Hand in the Shipping Label · Marcy Baker, Three Corners, Redridge
	-- {quest:98247} Shipping Label · {npc:256390} Marcy Baker · {area:1002} Three Corners
	["Hand in the {quest:98247} · {npc:256390}, {area:1002}, Redridge"] = "",
	["It pays 2,000 reputation, two thirds of the way to Friendly."] = "",

	-- Step 7: Hand in the Shipping Label · Dokimi, outside the Crossroads, The Barrens
	-- {quest:98248} Shipping Label · {npc:256386} Dokimi · {zone:1413} The Barrens
	["Hand in the {quest:98248} · {npc:256386}, outside the Crossroads, {zone:1413}"] = "",

	-- Step 8: Hand in the Sealed Apprentice Crate · Marcy Baker, Three Corners, Redridge
	-- {item:248765} Sealed Apprentice Crate · {npc:256390} Marcy Baker · {area:1002} Three Corners
	["Hand in the {item:248765} · {npc:256390}, {area:1002}, Redridge"] = "",
	["Merchant's Favor and silver; crates give no reputation."] = "",

	-- Step 9: Hand in the Sealed Apprentice Crate · Dokimi, outside the Crossroads, The Barrens
	-- {item:248765} Sealed Apprentice Crate · {npc:256386} Dokimi · {zone:1413} The Barrens
	["Hand in the {item:248765} · {npc:256386}, outside the Crossroads, {zone:1413}"] = "",

	-- Step 10: Hand in the green Sealed Apprentice Crate · Marcy Baker, Three Corners, Redridge
	-- {item:248770} Sealed Apprentice Crate · {npc:256390} Marcy Baker · {area:1002} Three Corners
	["Hand in the green {item:248770} · {npc:256390}, {area:1002}, Redridge"] = "",
	["Merchant's Favor and silver (twice a white crate); crates give no reputation."] = "",

	-- Step 11: Hand in the green Sealed Apprentice Crate · Dokimi, outside the Crossroads, The Barrens
	-- {item:248770} Sealed Apprentice Crate · {npc:256386} Dokimi · {zone:1413} The Barrens
	["Hand in the green {item:248770} · {npc:256386}, outside the Crossroads, {zone:1413}"] = "",

	-- Step 12: Get a Sealed Journeyman's Writ
	-- {item:262888} Sealed Journeyman's Writ
	["Get a {item:262888}"] = "",
	["Mobs of about level 11 to 31 drop them; the Auction House sells writs too."] = "",

	-- Step 13: Open the Sealed Journeyman's Writ
	-- {item:262888} Sealed Journeyman's Writ
	["Open the {item:262888}"] = "",
	["Inside is one Craftsman's Writ for a crafted item."] = "",

	-- Step 14: Start the quest on your Craftsman's Writ
	["Start the quest on your Craftsman's Writ"] = "",
	["Each writ once a day; as many different writs a day as you like."] = "",
	["Right-click the Craftsman's Writ in your bags"] = "",

	-- Step 15: Bring your writ to Kzixx · north of Darkshire, Duskwood
	-- {npc:3134} Kzixx · {area:42} Darkshire · {zone:1431} Duskwood
	["Bring your writ to {npc:3134} · north of {area:42}, {zone:1431}"] = "",
	["No quest mark: right-click them."] = "",
	-- {item:6048} Shadow Protection Potion
	["{item:6048}, 75 reputation"] = "{item:6048}，75點聲望",
	-- {item:4381} Minor Recombobulator
	["{item:4381}, 75 reputation"] = "{item:4381}，75點聲望",
	-- {item:2317} Dark Leather Tunic
	["{item:2317}, 75 reputation"] = "{item:2317}，75點聲望",
	-- {item:4245} Small Silk Pack
	["{item:4245}, 75 reputation"] = "{item:4245}，75點聲望",

	-- Step 16: Bring your writ to the Battered Trunk · Duskwood
	-- {object:642320} Battered Trunk (no name in this language: may be words) · {zone:1431} Duskwood
	["Bring your writ to the {object:642320} · {zone:1431}"] = "",
	["No quest mark: hand in your writ here."] = "",
	-- {item:15869} Silver Skeleton Key
	["{item:15869}, 75 reputation"] = "",

	-- Step 17: Bring your writ to "Sea Wolf" MacKinley · Booty Bay inn, top floor
	-- {area:35} Booty Bay
	["Bring your writ to \"Sea Wolf\" MacKinley · {area:35} inn, top floor"] = "",
	["No quest mark: right-click them. MacKinley is on the top floor of the inn."] = "",
	-- {item:3485} Green Iron Gauntlets
	["{item:3485}, 75 reputation"] = "{item:3485}，75點聲望",

	-- Step 18: Bring your writ to Scooty · Booty Bay's goblin transporter
	-- {npc:7853} Scooty · {area:35} Booty Bay
	["Bring your writ to {npc:7853} · {area:35}'s goblin transporter"] = "",
	-- {item:7506} Gnomish Universal Remote
	["{item:7506}, 75 reputation"] = "{item:7506}，75點聲望",

	-- Step 19: Bring your writ to Narkk · Booty Bay
	-- {npc:2663} Narkk · {area:35} Booty Bay
	["Bring your writ to {npc:2663} · {area:35}"] = "",
	-- {item:4252} Dark Leather Shoulders
	["{item:4252}, 75 reputation"] = "{item:4252}，75點聲望",

	-- Step 20: Bring your writ to Short John Mithril · Gurubashi Arena, Stranglethorn Vale
	-- {npc:14508} Short John Mithril · {area:1741} Gurubashi Arena · {zone:1434} Stranglethorn Vale
	["Bring your writ to {npc:14508} · {area:1741}, {zone:1434}"] = "",
	-- {item:3388} Lesser Troll's Blood Elixir
	["{item:3388}, 75 reputation"] = "{item:3388}，75點聲望",

	-- Step 21: Bring your writ to Hekshi · northern Stranglethorn Vale
	-- {npc:261961} Hekshi · {zone:1434} Stranglethorn Vale
	["Bring your writ to {npc:261961} · northern {zone:1434}"] = "",
	-- {item:10048} Colorful Kilt
	["{item:10048}, 75 reputation"] = "{item:10048}，75點聲望",

	-- Step 22: Bring your writ to Kixxle · south of Dun Modr, Wetlands
	-- {npc:8305} Kixxle · {area:205} Dun Modr · {zone:1437} Wetlands
	["Bring your writ to {npc:8305} · south of {area:205}, {zone:1437}"] = "",
	-- {item:5996} Draught of Water Breathing
	["{item:5996}, 75 reputation"] = "{item:5996}，75點聲望",
	-- {item:3484} Green Iron Boots
	["{item:3484}, 75 reputation"] = "{item:3484}，75點聲望",
	-- {item:8069} Crafted Solid Shot
	["{item:8069}, 75 reputation"] = "{item:8069}，75點聲望",
	-- {item:7284} Red Whelp Gloves
	["{item:7284}, 75 reputation"] = "{item:7284}，75點聲望",
	-- {item:4321} Spider Silk Slippers
	["{item:4321}, 75 reputation"] = "{item:4321}，75點聲望",

	-- Step 23: Bring your writ to Muggol Breezebeard · south of Refuge Pointe, Arathi Highlands
	-- {npc:257296} Muggol Breezebeard · {area:320} Refuge Pointe · {zone:1417} Arathi Highlands
	["Bring your writ to {npc:257296} · south of {area:320}, {zone:1417}"] = "",
	-- {item:3383} Elixir of Wisdom
	["{item:3383}, 75 reputation"] = "{item:3383}，75點聲望",
	-- {item:11128} Golden Rod
	["{item:11128}, 75 reputation"] = "{item:11128}，75點聲望",

	-- Step 24: Get the Explosive Sheep for your writ
	-- {item:4384} Explosive Sheep
	["Get the {item:4384} for your writ"] = "",
	["Any player's craft counts, so the Auction House works; you need not know the profession."] = "",

	-- Step 25: Bring your writ to Alyce · north-west of Refuge Pointe, Arathi Highlands
	-- {npc:257304} Alyce · {area:320} Refuge Pointe · {zone:1417} Arathi Highlands
	["Bring your writ to {npc:257304} · north-west of {area:320}, {zone:1417}"] = "",
	-- {item:4384} Explosive Sheep
	["{item:4384}, 75 reputation"] = "{item:4384}，75點聲望",
	-- {item:5958} Fine Leather Pants
	["{item:5958}, 75 reputation"] = "{item:5958}，75點聲望",
	-- {item:6263} Blue Overalls
	["{item:6263}, 75 reputation"] = "{item:6263}，75點聲望",

	-- Step 26: Get the Practice Lock for your writ
	-- {item:6712} Practice Lock
	["Get the {item:6712} for your writ"] = "",

	-- Step 27: Bring your writ to Gorgrash · eastern Hillsbrad Foothills
	-- {npc:261932} Gorgrash · {zone:1424} Hillsbrad Foothills
	["Bring your writ to {npc:261932} · eastern {zone:1424}"] = "",
	-- {item:3491} Heavy Bronze Mace
	["{item:3491}, 75 reputation"] = "{item:3491}，75點聲望",
	-- {item:6712} Practice Lock
	["{item:6712}, 75 reputation"] = "{item:6712}，75點聲望",

	-- Step 28: Bring your writ to Kris Legace · eastern Hillsbrad Foothills
	-- {npc:3536} Kris Legace · {zone:1424} Hillsbrad Foothills
	["Bring your writ to {npc:3536} · eastern {zone:1424}"] = "",
	-- {item:7358} Pilferer's Gloves
	["{item:7358}, 75 reputation"] = "{item:7358}，75點聲望",

	-- Step 29: Bring your writ to Webbed Mudsnout Gnoll · a spider cocoon south-east of Southshore
	-- {npc:261928} Webbed Mudsnout Gnoll · {area:271} Southshore
	["Bring your writ to {npc:261928} · a spider cocoon south-east of {area:271}"] = "",
	-- {item:5634} Free Action Potion
	["{item:5634}, 75 reputation"] = "{item:5634}，75點聲望",

	-- Step 30: Get the Heavy Leather Ball for your writ
	-- {item:18662} Heavy Leather Ball
	["Get the {item:18662} for your writ"] = "",

	-- Step 31: Bring your writ to Sos'mol · south-west Alterac Mountains
	-- {npc:257281} Sos'mol · {zone:1416} Alterac Mountains
	["Bring your writ to {npc:257281} · south-west {zone:1416}"] = "",
	-- {item:3391} Elixir of Ogre Strength
	["{item:3391}, 75 reputation"] = "{item:3391}，75點聲望",
	-- {item:18662} Heavy Leather Ball
	["{item:18662}, 75 reputation"] = "{item:18662}，75點聲望",

	-- Step 32: Bring your writ to Alan Sneeks · south-west Alterac Mountains
	-- {npc:257282} Alan Sneeks · {zone:1416} Alterac Mountains
	["Bring your writ to {npc:257282} · south-west {zone:1416}"] = "",
	["No quest mark: right-click them. Syndicate thugs roam around him."] = "",
	-- {item:5540} Pearl-handled Dagger
	["{item:5540}, 75 reputation"] = "{item:5540}，75點聲望",
	-- {item:5507} Ornate Spyglass
	["{item:5507}, 75 reputation"] = "{item:5507}，75點聲望",
	-- {item:5766} Lesser Wizard's Robe
	["{item:5766}, 75 reputation"] = "{item:5766}，75點聲望",

	-- Step 33: Bring your writ to Bath'rah the Windwatcher · above Tarren Mill, Alterac Mountains
	-- {npc:6176} Bath'rah the Windwatcher · {area:272} Tarren Mill · {zone:1416} Alterac Mountains
	["Bring your writ to {npc:6176} · above {area:272}, {zone:1416}"] = "",
	-- {item:4317} Phoenix Pants
	["{item:4317}, 75 reputation"] = "{item:4317}，75點聲望",

	-- Step 34: Get the Lesser Mana Potion for your writ
	-- {item:3385} Lesser Mana Potion
	["Get the {item:3385} for your writ"] = "",

	-- Step 35: Bring your writ to Ash'alari · south-west of Splintertree Post, Ashenvale
	-- {npc:257315} Ash'alari · {area:431} Splintertree Post · {zone:1440} Ashenvale
	["Bring your writ to {npc:257315} · south-west of {area:431}, {zone:1440}"] = "",
	-- {item:3385} Lesser Mana Potion
	["{item:3385}, 75 reputation"] = "{item:3385}，75點聲望",

	-- Step 36: Bring your writ to Murache · south of Splintertree Post, Ashenvale
	-- {npc:257322} Murache · {area:431} Splintertree Post · {zone:1440} Ashenvale
	["Bring your writ to {npc:257322} · south of {area:431}, {zone:1440}"] = "",
	-- {item:7349} Herbalist's Gloves
	["{item:7349}, 75 reputation"] = "{item:7349}，75點聲望",

	-- Step 37: Bring your writ to Cowardly Peon · south-east of Splintertree Post, Ashenvale
	-- {npc:257316} Cowardly Peon · {area:431} Splintertree Post · {zone:1440} Ashenvale
	["Bring your writ to {npc:257316} · south-east of {area:431}, {zone:1440}"] = "",
	-- {item:5541} Iridescent Hammer
	["{item:5541}, 75 reputation"] = "{item:5541}，75點聲望",
	-- {item:7048} Azure Silk Hood
	["{item:7048}, 75 reputation"] = "{item:7048}，75點聲望",

	-- Step 38: Bring your writ to Grembly · north-east of Splintertree Post, Ashenvale
	-- {npc:257317} Grembly · {area:431} Splintertree Post · {zone:1440} Ashenvale
	["Bring your writ to {npc:257317} · north-east of {area:431}, {zone:1440}"] = "",
	-- {item:4383} Moonsight Rifle
	["{item:4383}, 75 reputation"] = "{item:4383}，75點聲望",

	-- Step 39: Buy the Heavy Quiver for your writ
	-- {item:7371} Heavy Quiver
	["Buy the {item:7371} for your writ"] = "",
	-- {zone:1453} Stormwind · {zone:1455} Ironforge · {zone:1458} Undercity
	["Vendors in {zone:1453}, {zone:1455} and the {zone:1458} sell it; leatherworkers make it; the Auction House has it."] = "",

	-- Step 40: Get the Heavy Quiver for your writ
	-- {item:7371} Heavy Quiver
	["Get the {item:7371} for your writ"] = "",

	-- Step 41: Bring your writ to Ziz Fizziks · east of Sun Rock Retreat, Stonetalon Mountains
	-- {npc:4201} Ziz Fizziks · {area:460} Sun Rock Retreat · {zone:1442} Stonetalon Mountains
	["Bring your writ to {npc:4201} · east of {area:460}, {zone:1442}"] = "",
	-- {item:3390} Elixir of Lesser Agility
	["{item:3390}, 75 reputation"] = "{item:3390}，75點聲望",
	-- {item:2865} Rough Bronze Leggings
	["{item:2865}, 75 reputation"] = "{item:2865}，75點聲望",
	-- {item:4373} Shadow Goggles
	["{item:4373}, 75 reputation"] = "{item:4373}，75點聲望",
	-- {item:7371} Heavy Quiver
	["{item:7371}, 75 reputation"] = "{item:7371}，75點聲望",
	-- {item:4313} Red Woolen Boots
	["{item:4313}, 75 reputation"] = "",

	-- Step 42: Get the Elixir of Defense for your writ
	-- {item:8951} Elixir of Defense
	["Get the {item:8951} for your writ"] = "",

	-- Step 43: Bring your writ to Rizzle Brassbolts · Mirage Raceway, Thousand Needles
	-- {npc:4720} Rizzle Brassbolts · {area:2240} Mirage Raceway · {zone:1441} Thousand Needles
	["Bring your writ to {npc:4720} · {area:2240}, {zone:1441}"] = "",
	-- {item:8951} Elixir of Defense
	["{item:8951}, 75 reputation"] = "{item:8951}，75點聲望",

	-- Step 44: Bring your writ to "Plucky" Johnson · Mirage Raceway, Thousand Needles
	-- {area:2240} Mirage Raceway · {zone:1441} Thousand Needles
	["Bring your writ to \"Plucky\" Johnson · {area:2240}, {zone:1441}"] = "",
	-- {item:3848} Big Bronze Knife
	["{item:3848}, 75 reputation"] = "{item:3848}，75點聲望",

	-- Step 45: Bring your writ to Razzeric · Mirage Raceway, Thousand Needles
	-- {npc:4706} Razzeric · {area:2240} Mirage Raceway · {zone:1441} Thousand Needles
	["Bring your writ to {npc:4706} · {area:2240}, {zone:1441}"] = "",
	-- {item:4380} Big Bronze Bomb
	["{item:4380}, 75 reputation"] = "{item:4380}，75點聲望",

	-- Step 46: Bring your writ to Goblin Pit Boss · Mirage Raceway, Thousand Needles
	-- {npc:4496} Goblin Pit Boss · {area:2240} Mirage Raceway · {zone:1441} Thousand Needles
	["Bring your writ to {npc:4496} · {area:2240}, {zone:1441}"] = "",
	-- {item:4254} Barbaric Gloves
	["{item:4254}, 75 reputation"] = "{item:4254}，75點聲望",

	-- Step 47: Bring your writ to Magus Tirth · Mirage Raceway, Thousand Needles
	-- {npc:6548} Magus Tirth · {area:2240} Mirage Raceway · {zone:1441} Thousand Needles
	["Bring your writ to {npc:6548} · {area:2240}, {zone:1441}"] = "",
	-- {item:6264} Greater Adept's Robe
	["{item:6264}, 75 reputation"] = "{item:6264}，75點聲望",

	-- Step 48: Reach Friendly
	["Reach Friendly"] = "",
	-- {quest:98247} Shipping Label
	["After the {quest:98247}, about 14 Journeyman writs, 8 Expert or 5 Artisan."] = "",

	-- Step 49: Buy a Forged Delivery Receipt · Dianne Softstep, Three Corners, Redridge
	-- {item:262902} Forged Delivery Receipt · {npc:256742} Dianne Softstep · {area:1002} Three Corners
	["Buy a {item:262902} · {npc:256742}, {area:1002}, Redridge"] = "",
	-- {item:248549} Waylaid Crate
	["15 Merchant's Favor. It turns an empty {item:248549} into 50 reputation."] = "",

	-- Step 50: Buy a Forged Delivery Receipt · Kurvelk Shadowhoof, outside the Crossroads, The Barrens
	-- {item:262902} Forged Delivery Receipt · {npc:256672} Kurvelk Shadowhoof · {zone:1413} The Barrens
	["Buy a {item:262902} · {npc:256672}, outside the Crossroads, {zone:1413}"] = "",

	-- Step 51: Buy a Waylaid Crate: Apprentice Textiles
	-- {item:248549} Waylaid Crate
	["The receipt works on any {item:248549}, so the cheapest will do."] = "",

	-- Step 52: Use the receipt on the crate
	["Use the receipt on the crate"] = "",
	-- {item:262917} Notarized Shipping Container
	["It makes a {item:262917}."] = "",

	-- Step 53: Hand in the Notarized Shipping Container · Marcy Baker, Three Corners, Redridge
	-- {item:262917} Notarized Shipping Container · {npc:256390} Marcy Baker · {area:1002} Three Corners
	["Hand in the {item:262917} · {npc:256390}, {area:1002}, Redridge"] = "",
	-- was: ["{quest:93862}: 50 reputation"] = "{quest:93862}：50點聲望"
	["50 reputation."] = "",

	-- Step 54: Hand in the Notarized Shipping Container · Dokimi, outside the Crossroads, The Barrens
	-- {item:262917} Notarized Shipping Container · {npc:256386} Dokimi · {zone:1413} The Barrens
	["Hand in the {item:262917} · {npc:256386}, outside the Crossroads, {zone:1413}"] = "",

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
	["{item:6050}, 125 reputation"] = "{item:6050}，125點聲望",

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
	["Reach Honored"] = "",
	-- {item:262896} Forger's Quill
	["Writs and crate returns, as before; Honored opens the {item:262896} and the last recipes."] = "",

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
	["Reach Revered"] = "",
	["Writs and crate returns, as before."] = "",

	-- Step 140: Buy the Packmule Treat · Tamelyn Aldridge, Three Corners, Redridge
	-- {item:284664} Packmule Treat · {npc:256389} Tamelyn Aldridge · {area:1002} Three Corners
	["Buy the {item:284664} · {npc:256389}, {area:1002}, Redridge"] = "",
	["1,500 Merchant's Favor: the Minimule pet."] = "",

	-- Step 141: Buy the Packmule Treat · Gishah, outside the Crossroads, The Barrens
	-- {item:284664} Packmule Treat · {npc:256384} Gishah · {zone:1413} The Barrens
	["Buy the {item:284664} · {npc:256384}, outside the Crossroads, {zone:1413}"] = "",

	-- Step 142: Reach Exalted
	["Reach Exalted"] = "",
	["21,000 more: about 105 Artisan writs, 168 Expert writs, 280 Journeyman writs or 420 crate returns."] = "",

	-- Step 143: Buy your camp's tabard · Tamelyn Aldridge, Three Corners, Redridge
	-- {npc:256389} Tamelyn Aldridge · {area:1002} Three Corners
	["Buy your camp's tabard · {npc:256389}, {area:1002}, Redridge"] = "",
	-- {npc:10636} Pack Kodo
	["200 Merchant's Favor. The {npc:10636} (6,000) has its own guide under Collectibles."] = "",

	-- Step 144: Buy your camp's tabard · Gishah, outside the Crossroads, The Barrens
	-- {npc:256384} Gishah · {zone:1413} The Barrens
	["Buy your camp's tabard · {npc:256384}, outside the Crossroads, {zone:1413}"] = "",

	-- No longer in the guide (its English changed or it went away): reuse or delete.
	-- ["A {item:7371} for the writ"] = "用{item:7371}交一份令狀",
	-- ["A {item:7371} for the writ again"] = "再用{item:7371}交一份令狀",
	-- ["After the {quest:98247}, Friendly is 1000 more: 14 Journeyman writs, 8 Expert or 5 Artisan. Expert and Artisan customers are mostly not in Polestar's data yet: follow the mark the quest puts on your map. Journeyman envelopes drop from mobs of about level 11 to 31; Expert and Artisan ones from higher mobs."] = "完成{quest:98247}後，到友善還需1000點：14份中級令狀、8份高階令狀或5份大師級令狀。高階和大師級顧客大多還不在 Polestar 的資料中：跟著任務在地圖上留下的標記走。中級信封由約11-31級的怪物掉落；高階和大師級信封來自更高階的怪物。",
	-- ["All five stand at the {area:2240} on the {area:439}, south-east of {area:484}: {npc:4720}, the chicken \"Plucky\" Johnson, {npc:4706}, the {npc:4496} and {npc:6548}. Customers show no quest mark: right-click them anyway."] = "五人都在{area:484}東南、{area:439}上的{area:2240}：{npc:4720}、名叫“普拉基”約翰遜的雞、{npc:4706}、{npc:4496}和{npc:6548}。顧客不顯示任務標記：照樣右鍵點選他們。",
	-- ["All four stand around {area:431}: {npc:257315} about 850 yards south-west of it, {npc:257322} to the south, the {npc:257316} about 350 yards south-east and {npc:257317} about 650 yards north-east. Customers show no quest mark: right-click them anyway."] = "四人都在{area:431}附近：{npc:257315}在其西南約850碼，{npc:257322}在南邊，{npc:257316}在東南約350碼，{npc:257317}在東北約650碼。顧客不顯示任務標記：照樣右鍵點選他們。",
	-- ["Craftsman's Writs are the camp's reputation: 75 for a Journeyman writ, 125 for an Expert, 200 for an Artisan. Each asks for one crafted item, the one its title names. Make it or buy it on the Auction House; you need not know the profession. Each writ can be done once a day, and any number of different ones. Take the quest only of writs whose item you have or will buy on the way (right-click the writ), keep the writ in your bags, then tick this: the next steps lead to each customer you hold a writ for."] = "工匠契書就是這裡的聲望：學徒契書75點，專家125點，大師200點。每張都要一件製作物品，就是它標題裡寫的那件。自己做或者去拍賣行買；不需要會這個專業。每張契書每天可做一次，不同種類不限數量。只接你手上已有、或者路上會去買的那些物品的契書任務（右鍵點契書），把契書留在包裡，然後勾選這一步：接下來的步驟會帶你去找每一個你持有契書的客戶。",
	-- ["Dokimi"] = "朵奇米",
	-- ["Exalted"] = "崇拜",
	-- ["Exalted opens the camp's tabard (200 Favor) at {npc:256389} or {npc:256384}, and the {item:262766} (6,000 Favor; the mount needs level 60 and Journeyman mount training) at {npc:256736} in {area:1002} or Okamache at the Crossroads camp. The {npc:10636} guide under Collectibles leads you there."] = "崇拜後可在{npc:256389}或{npc:256384}處購買營地戰袍（200點恩惠），並可在{area:1002}的{npc:256736}或十字路口營地的奧卡馬奇處購買{item:262766}（6,000點恩惠；坐騎需要60級和中級騎術）。收藏品分類下的{npc:10636}指南會帶你去那裡。",
	-- ["Friendly opens the first gated recipes at the camp's profession vendors ({skill:197} 25, {skill:165} 17, {skill:333} 13, {skill:164} 10, {skill:202} 10, {skill:171} 5, {skill:185} 2) and the Uncertified Scribe: {npc:256742} at {area:1002}, {npc:256672} at the south end of the Crossroads camp. The scribe's {item:262902} (15 Merchant's Favor) turns an empty {item:248549} into a {item:262917}; hand it to {npc:256390} or {npc:256386} for 50 reputation ({quest:93862}). Any crate works, so buy the cheapest one the Auction House has. Honored is 6000 more: 80 Journeyman writs, 48 Expert, 30 Artisan, or 120 crate returns (1,800 Favor and 120 crates). Mix both: every writ you can fill, returns with spare Favor. The Legacy perk Diplomat adds up to 10% to every gain."] = "友善解鎖營地專業供應商處的第一批門檻配方（{skill:197}25、{skill:165}17、{skill:333}13、{skill:164}10、{skill:202}10、{skill:171}5、{skill:185}2），以及無證抄寫員：{area:1002}的{npc:256742}、十字路口營地南端的{npc:256672}。抄寫員的{item:262902}（15點商人的恩惠）能把一個空的{item:248549}變成{item:262917}；把它交給{npc:256390}或{npc:256386}可得50點聲望（{quest:93862}）。任何板條箱都行，所以買拍賣行裡最便宜的那個。到尊敬還需6000點：80份中級令狀、48份高階令狀、30份大師級令狀，或交還120個板條箱（1800點恩惠和120個箱子）。兩者混合：能填的令狀都做，剩餘的恩惠用交箱補。傳承特長“外交家”可使每次獲取量最多提高10%。",
	-- ["Friendly to Honored"] = "友善到尊敬",
	-- ["From level 10, mobs anywhere drop Waylaid Crates and sealed writs (Journeyman's, Expert's and Artisan's). Fill a crate with one of the bundles it lists (right-click it), or open a sealed writ: by beta reports, the first time you do either you also get a {quest:98247}. Right-click the label to start its quest. Crates and writs can be traded, so the Auction House sells them too."] = "從10級起，任何地方的怪物都會掉落被劫的板條箱和密封令狀（中級、高階和大師級）。用它所列出的任意一種包裹（右鍵點選箱子）裝滿箱子，或開啟一份密封令狀：據測試服報告，第一次做其中任一件事時還會得到{quest:98247}。右鍵點選標籤即可接取它的任務。板條箱和令狀都能交易，所以拍賣行也有出售。",
	-- ["Gather your writs"] = "收集令狀",
	-- ["Gather your writs again"] = "再次收集令狀",
	-- ["Honored opens the rest of the gated recipes ({skill:165} 28, {skill:164} 21, {skill:333} 16, {skill:171} 15, {skill:202} 9, {skill:197} 6, {skill:185} 1), the {item:270887} (1,200 Favor from {npc:256389} or {npc:256384}: it starts the quest for a Tradeskill Sign toy) and the scribe's {item:262896} (15 Favor), which swaps a writ you cannot fill for a random one of the same rank. Revered is 12000 more: 160 Journeyman writs, 96 Expert, 60 Artisan, or 240 crate returns (3,600 Favor). Forever's quest data sets no standing limit on Journeyman writs: their customers are the ones in the zone steps above."] = "尊敬解鎖其餘的門檻配方（{skill:165}28、{skill:164}21、{skill:333}16、{skill:171}15、{skill:202}9、{skill:197}6、{skill:185}1）、{item:270887}（在{npc:256389}或{npc:256384}處以1200點恩惠購買：它會開啟專業技能招牌玩具的任務），以及抄寫員的{item:262896}（15點恩惠），可把你無法完成的令狀換成一份同等級的隨機令狀。到崇敬還需12000點：160份中級令狀、96份高階令狀、60份大師級令狀，或交還240個板條箱（3600點恩惠）。Forever 的任務資料對中級令狀沒有聲望限制：它們的顧客就是上面各區域步驟中的那些。",
	-- ["Honored to Revered"] = "尊敬到崇敬",
	-- ["Keep filling Waylaid Crates for Dokimi until Exalted."] = "繼續為朵奇米裝滿遭攔截的木箱，直到崇拜。",
	-- ["Keep filling Waylaid Crates for Dokimi."] = "繼續為朵奇米裝滿遭攔截的木箱。",
	-- ["Keep filling Waylaid Crates for {npc:214101} until Exalted."] = "繼續為{npc:214101}裝滿遭攔截的木箱，直到崇拜。",
	-- ["Keep filling Waylaid Crates for {npc:214101}."] = "繼續為{npc:214101}裝滿遭攔截的木箱。",
	-- ["Leatherworkers make the {item:7371}; the bow and gun vendors of {zone:1453}, {zone:1455} and the {zone:1458} sell it. Otherwise buy one at the Auction House."] = "{item:7371}由制皮製作；{zone:1453}、{zone:1455}和{zone:1458}的弓與槍供應商有售。否則就在拍賣行買一個。",
	-- ["Merchant's Favor Reputation"] = "商人貢獻點聲望",
	-- ["Neutral to Friendly"] = "中立到友善",
	-- ["Revered opens the {item:284664}, the Minimule pet (1,500 Favor from {npc:256389} or {npc:256384}). Exalted is 21000 more: 280 Journeyman writs, 168 Expert, 105 Artisan, or 420 crate returns (6,300 Favor). Keep 6,000 Favor for the {npc:10636} if you want it."] = "崇敬解鎖{item:284664}，即迷你騾寵物（在{npc:256389}或{npc:256384}處以1500點恩惠購買）。到崇拜還需21000點：280份中級令狀、168份高階令狀、105份大師級令狀，或交還420個板條箱（6300點恩惠）。如果想要{npc:10636}，請留出6000點恩惠。",
	-- ["Revered to Exalted"] = "崇敬到崇拜",
	-- ["Take the quests of the writs you can fill"] = "接取你能完成的令狀任務",
	-- ["The {faction:2586} camp is at {area:1002}, where the roads from {zone:1429}, {zone:1431} and {area:69} meet in western Redridge. The label pays 2000 reputation once (and, by beta reports, 50 Merchant's Favor): two thirds of the way to Friendly. Filled crates go to {npc:256390} too, but they pay only Merchant's Favor and silver, never reputation."] = "{faction:2586}的營地在{area:1002}，即赤脊山西部{zone:1429}、{zone:1431}和{area:69}的道路交匯處。該標籤一次性給2000點聲望（據測試服報告，還有50點商人的恩惠）：相當於到友善的三分之二。裝滿的板條箱也交給{npc:256390}，但只給商人的恩惠和銀幣，從不給聲望。",
	-- ["The {faction:2586} is the Alliance's tradeskill faction in Forever. Its camp is at {area:1002} in western {zone:1433}. From level 10 mobs drop Waylaid Crates: fill each with the goods its label asks for and hand the {object:1561} to {npc:214101} at the camp for reputation and Merchant's Favor. Forever's Legacy Diplomat perk increases reputation gains."] = "{faction:2586}是 Forever 中聯盟的專業技能陣營。它的營地在{zone:1433}西部的{area:1002}。從10級起，怪物會掉落遭攔截的木箱：依標籤要求裝滿貨物，然後把{object:1561}交給營地的{npc:214101}，換取聲望和 Merchant's Favor。Forever的傳承外交官天賦可提高聲望獲取。",
	-- ["The {faction:2587} camp stands just outside the west gate of the Crossroads. The label pays 2000 reputation once (and, by beta reports, 50 Merchant's Favor): two thirds of the way to Friendly. Filled crates go to {npc:256386} too, but they pay only Merchant's Favor and silver, never reputation."] = "{faction:2587}的營地就在十字路口西門外。該標籤一次性給2000點聲望（據測試服報告，還有50點商人的恩惠）：相當於到友善的三分之二。裝滿的板條箱也交給{npc:256386}，但只給商人的恩惠和銀幣，從不給聲望。",
	-- ["Your first {item:248549} or writ"] = "你的第一個{item:248549}或令狀",
	-- ["bring it: craft it or buy it at the Auction House"] = "帶上它：自己製作或在拍賣行購買",
	-- ["bring it: engineers make it; {npc:789} in {area:69} lists it (not yet seen in her window up to level 30), or the Auction House"] = "帶上它：工程學能做；{area:69}的{npc:789}有賣（30級前沒在她的列表裡見過），或者去拍賣行",
	-- ["bring it: leatherworkers make it, or buy it at the Auction House"] = "帶上它：制皮能做，或者去拍賣行買",
	-- ["{area:1002}: the {quest:98247}"] = "{area:1002}：{quest:98247}",
	-- ["{area:35} holds three customers: \"Sea Wolf\" MacKinley (on the inn's top floor), {npc:7853} at the zeppelin-style transporter pad and {npc:2663}. {npc:14508} stands about 800 yards south of {object:3202}, by the {area:1741}; {npc:261961} is in northern Stranglethorn. Customers show no quest mark: right-click them anyway."] = "{area:35}有三位顧客：旅店頂樓的“海狼”麥金利、飛艇式傳送平臺旁的{npc:7853}，以及{npc:2663}。{npc:14508}站在{object:3202}以南約800碼的{area:1741}旁；{npc:261961}在荊棘谷北部。顧客不顯示任務標記：照樣右鍵點選他們。",
	-- ["{area:35} holds three customers: \"Sea Wolf\" MacKinley (on the inn's top floor), {npc:7853}, the goblin transporter's engineer, and {npc:2663}. {npc:14508} stands at the {area:1741}, about 800 yards south of {object:3202}; {npc:261961} is in northern Stranglethorn. Customers show no quest mark: right-click them anyway."] = "{area:35}有三位顧客：旅店頂樓的“海狼”麥金利、哥布林傳送器的工程師{npc:7853}，以及{npc:2663}。{npc:14508}站在{area:1741}，位於{object:3202}以南約800碼；{npc:261961}在荊棘谷北部。顧客不顯示任務標記：照樣右鍵點選他們。",
	-- ["{area:380} camp: the {quest:98248}"] = "{area:380}營地：{quest:98248}",
	-- ["{faction:2586} to Exalted"] = "{faction:2586}到崇拜",
	-- ["{faction:2586} to Friendly"] = "{faction:2586}到友好",
	-- ["{faction:2586} to Honored"] = "{faction:2586}到尊敬",
	-- ["{faction:2586} to Revered"] = "{faction:2586}到崇敬",
	-- ["{faction:2587} is the Horde's tradeskill faction in Forever. Its camp is just outside the {area:380} in the {zone:1413}. From level 10 mobs drop Waylaid Crates: fill each with the goods its label asks for and hand the {object:1561} to Dokimi at the camp for reputation and Merchant's Favor. Forever's Legacy Diplomat perk increases reputation gains."] = "{faction:2587}是 Forever 中部落的專業技能陣營。它的營地就在{zone:1413}的{area:380}外面。從10級起，怪物會掉落遭攔截的木箱：依標籤要求裝滿貨物，然後把{object:1561}交給營地的朵奇米，換取聲望和 Merchant's Favor。Forever的傳承外交官天賦可提高聲望獲取。",
	-- ["{faction:2587} to Exalted"] = "{faction:2587}到崇拜",
	-- ["{faction:2587} to Friendly"] = "{faction:2587}到友好",
	-- ["{faction:2587} to Honored"] = "{faction:2587}到尊敬",
	-- ["{faction:2587} to Revered"] = "{faction:2587}到崇敬",
	-- ["{item:262764}, 200 Merchant's Favor"] = "{item:262764}，200點商人的恩惠",
	-- ["{item:262765}, 200 Merchant's Favor"] = "{item:262765}，200點商人的恩惠",
	-- ["{item:262902}, 15 Merchant's Favor"] = "{item:262902}，15點商人的恩惠",
	-- ["{item:270887}, 1,200 Merchant's Favor"] = "{item:270887}，1,200點商人的恩惠",
	-- ["{item:284664}, 1,500 Merchant's Favor"] = "{item:284664}，1,500點商人的恩惠",
	-- ["{npc:257281} and {npc:257282} are close together in the south-west of the mountains; Syndicate thugs roam around {npc:257282}. {npc:6176} stands on the eastern edge, above {area:272}. Customers show no quest mark: right-click them anyway."] = "{npc:257281}和{npc:257282}彼此靠近，位於山脈西南部；辛迪加暴徒在{npc:257282}周圍遊蕩。{npc:6176}站在東部邊緣、{area:272}上方。顧客不顯示任務標記：照樣右鍵點選他們。",
	-- ["{npc:257296} is about 250 yards south of {area:320}, {npc:257304} about 700 yards north-west of it. Customers show no quest mark: right-click them anyway."] = "{npc:257296}在{area:320}以南約250碼，{npc:257304}在其西北約700碼。顧客不顯示任務標記：照樣右鍵點選他們。",
	-- ["{npc:261932} and {npc:3536} are in the east of the foothills; the {npc:261928} hangs in a spider cocoon about 500 yards south-east of {area:271}. Customers show no quest mark: right-click them anyway."] = "{npc:261932}和{npc:3536}在山麓東部；{npc:261928}掛在{area:271}東南約500碼的蜘蛛繭裡。顧客不顯示任務標記：照樣右鍵點選他們。",
	-- ["{npc:2921} works about 550 yards east of {area:340}. He is the only Expert customer Polestar's data knows."] = "{npc:2921}在{area:340}以東約550碼工作。他是 Polestar 資料中唯一的高階顧客。",
	-- ["{npc:3134} stands about 450 yards north of {area:42}, by the road. Customers show no quest mark: right-click them anyway."] = "{npc:3134}站在{area:42}以北約450碼的路邊。顧客不顯示任務標記：照樣右鍵點選他們。",
	-- ["{npc:3134} stands about 450 yards north of {area:42}. Customers show no quest mark: right-click them anyway."] = "{npc:3134}站在{area:42}以北約450碼。顧客不顯示任務標記：照樣右鍵點選他們。",
	-- ["{npc:4201} has a small hut about 550 yards east of {area:460}. Four Journeyman writs go to him. Customers show no quest mark: right-click them anyway."] = "{npc:4201}在{area:460}以東約550碼處有一間小屋。有四份中級令狀要交給他。顧客不顯示任務標記：照樣右鍵點選他們。",
	-- ["{npc:8305} stands about 600 yards south of {area:205}. Five Journeyman writs go to him: the most of any customer. Customers show no quest mark: right-click them anyway."] = "{npc:8305}站在{area:205}以南約600碼。有五份中級令狀要交給他：是所有顧客中最多的。顧客不顯示任務標記：照樣右鍵點選他們。",
	-- ["{quest:93862}: 50 reputation"] = "{quest:93862}：50點聲望",
	-- ["{zone:1416} writ customers"] = "{zone:1416}令狀顧客",
	-- ["{zone:1416} writ customers again"] = "{zone:1416}令狀顧客（續）",
	-- ["{zone:1417} writ customers"] = "{zone:1417}令狀顧客",
	-- ["{zone:1417} writ customers again"] = "{zone:1417}令狀顧客（續）",
	-- ["{zone:1418} writ customer"] = "{zone:1418}令狀顧客",
	-- ["{zone:1424} writ customers"] = "{zone:1424}令狀顧客",
	-- ["{zone:1424} writ customers again"] = "{zone:1424}令狀顧客（續）",
	-- ["{zone:1431} writ customers"] = "{zone:1431}令狀顧客",
	-- ["{zone:1431} writ customers again"] = "{zone:1431}令狀顧客（續）",
	-- ["{zone:1434} writ customers"] = "{zone:1434}令狀顧客",
	-- ["{zone:1434} writ customers again"] = "{zone:1434}令狀顧客（續）",
	-- ["{zone:1437} writ customers"] = "{zone:1437}令狀顧客",
	-- ["{zone:1437} writ customers again"] = "{zone:1437}令狀顧客（續）",
	-- ["{zone:1440} writ customers"] = "{zone:1440}令狀顧客",
	-- ["{zone:1440} writ customers again"] = "{zone:1440}令狀顧客（續）",
	-- ["{zone:1441} writ customers"] = "{zone:1441}令狀顧客",
	-- ["{zone:1441} writ customers again"] = "{zone:1441}令狀顧客（續）",
	-- ["{zone:1442} writ customers"] = "{zone:1442}令狀顧客",
	-- ["{zone:1442} writ customers again"] = "{zone:1442}令狀顧客（續）",
}
