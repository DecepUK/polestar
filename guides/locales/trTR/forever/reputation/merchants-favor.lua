-- Turkish (trTR): the guide forever/reputation/merchants-favor (forever/reputation/merchants-favor.guide).
-- Written by `forge i18n guides sync trTR`, which keeps every translation (docs/TRANSLATING.md, "Guide texts").
-- Translate the right-hand sides; "" shows the English. Keep each {kind:id} as it is: the game shows its
-- name there in Turkish (the English is listed above the line). A name the English has in the plural, as words,
-- may be written with the singular's token from its "plural, as words" line: "Bandidos ({npc:251918})", "{npc:251918} ×8".
-- A token marked "no name in this language" would show in English: write that name in Turkish words instead.
-- The comments are rewritten by sync.
return {
	-- Guide
	["Supply Factions Reputation"] = "Tedarik fraksiyonları itibarı",
	-- {npc:10636} Pack Kodo
	["Forever's trade camps: their best recipes, the Minimule and the {npc:10636} need standing, not only Merchant's Favor."] = "Forever'ın ticaret kampları: en iyi tarifleri, Minimule ve {npc:10636} yalnızca Merchant's Favor değil, itibar seviyesi de ister.",
	["Profession recipes at Friendly and Honored"] = "Friendly ve Honored'da meslek tarifleri",

	-- Step 1: Reach level 10
	["Reach level 10"] = "10. seviyeye ulaş",
	-- plural, as words: Waylaid Crates = {item:248549} Waylaid Crate
	["Waylaid Crates and writs open from level 10."] = "Waylaid Crate'ler ve sipariş belgeleri 10. seviyeden itibaren açılır.",

	-- Step 2: Buy a Waylaid Crate: Apprentice Textiles
	-- {item:248684} Waylaid Crate: Apprentice Textiles
	["Buy a {item:248684}"] = "Bir {item:248684} satın al",
	["Mobs drop crates from level 10 too; every crate fills the same way."] = "Yaratıklar da 10. seviyeden itibaren sandık düşürür; her sandık aynı şekilde doldurulur.",

	-- Step 3: Get 40 Linen Cloth
	-- {item:2589} Linen Cloth
	["Get 40 {item:2589}"] = "40 {item:2589} edin",
	-- {item:2318} Light Leather
	["Humanoids drop it, or the Auction House. 20 {item:2318} fills this crate too."] = "İnsansı yaratıklar düşürür; Auction House'ta da bulunur. 20 {item:2318} da bu sandığı doldurur.",

	-- Step 4: Fill the Waylaid Crate
	-- {item:248549} Waylaid Crate
	["Fill the {item:248549}"] = "{item:248549} sandığını doldur",
	-- {item:248765} Sealed Apprentice Crate
	["Right-clicking the crate turns it into a {item:248765}."] = "Sandığa sağ tıklayınca {item:248765} olur.",

	-- Step 5: Start the Shipping Label quest · the label in your bags
	-- {quest:98247} Shipping Label
	["Start the {quest:98247} quest · the label in your bags"] = "{quest:98247} görevini başlat · çantandaki etiket",
	-- {quest:98247} Shipping Label
	["The first crate or writ comes with a {quest:98247}."] = "İlk sandık ya da sipariş belgesiyle birlikte bir {quest:98247} gelir.",

	-- Step 6: Hand in the Shipping Label · Marcy Baker, Three Corners, Redridge
	-- {quest:98247} Shipping Label · {npc:256390} Marcy Baker · {area:1002} Three Corners
	["Hand in the {quest:98247} · {npc:256390}, {area:1002}, Redridge"] = "{quest:98247} görevini teslim et · {npc:256390}, {area:1002}, Redridge",
	["It pays 2,000 reputation, two thirds of the way to Friendly."] = "2.000 itibar verir; Friendly'ye giden yolun üçte ikisi.",

	-- Step 7: Hand in the Shipping Label · Dokimi, outside the Crossroads, The Barrens
	-- {quest:98248} Shipping Label · {npc:256386} Dokimi · {zone:1413} The Barrens
	["Hand in the {quest:98248} · {npc:256386}, outside the Crossroads, {zone:1413}"] = "{quest:98248} görevini teslim et · {npc:256386}, Crossroads'un dışı, {zone:1413}",

	-- Step 8: Hand in the Sealed Apprentice Crate · Marcy Baker, Three Corners, Redridge
	-- {item:248765} Sealed Apprentice Crate · {npc:256390} Marcy Baker · {area:1002} Three Corners
	["Hand in the {item:248765} · {npc:256390}, {area:1002}, Redridge"] = "{item:248765} sandığını teslim et · {npc:256390}, {area:1002}, Redridge",
	["Merchant's Favor and silver; crates give no reputation."] = "Merchant's Favor ve gümüş verir; sandıklar itibar vermez.",

	-- Step 9: Hand in the Sealed Apprentice Crate · Dokimi, outside the Crossroads, The Barrens
	-- {item:248765} Sealed Apprentice Crate · {npc:256386} Dokimi · {zone:1413} The Barrens
	["Hand in the {item:248765} · {npc:256386}, outside the Crossroads, {zone:1413}"] = "{item:248765} sandığını teslim et · {npc:256386}, Crossroads'un dışı, {zone:1413}",

	-- Step 10: Hand in the green Sealed Apprentice Crate · Marcy Baker, Three Corners, Redridge
	-- {item:248770} Sealed Apprentice Crate · {npc:256390} Marcy Baker · {area:1002} Three Corners
	["Hand in the green {item:248770} · {npc:256390}, {area:1002}, Redridge"] = "",
	["Merchant's Favor and silver (twice a white crate); crates give no reputation."] = "",

	-- Step 11: Hand in the green Sealed Apprentice Crate · Dokimi, outside the Crossroads, The Barrens
	-- {item:248770} Sealed Apprentice Crate · {npc:256386} Dokimi · {zone:1413} The Barrens
	["Hand in the green {item:248770} · {npc:256386}, outside the Crossroads, {zone:1413}"] = "",

	-- Step 12: Get a Sealed Journeyman's Writ
	-- {item:262888} Sealed Journeyman's Writ
	["Get a {item:262888}"] = "Bir {item:262888} edin",
	["Mobs of about level 11 to 31 drop them; the Auction House sells writs too."] = "Yaklaşık 11 ile 31. seviye arası yaratıklar düşürür; Auction House'ta da sipariş belgesi satılır.",

	-- Step 13: Open the Sealed Journeyman's Writ
	-- {item:262888} Sealed Journeyman's Writ
	["Open the {item:262888}"] = "{item:262888}'ı aç",
	["Inside is one Craftsman's Writ for a crafted item."] = "İçinden üretilecek bir eşya için bir Craftsman's Writ çıkar.",

	-- Step 14: Start the quest on your Craftsman's Writ
	["Start the quest on your Craftsman's Writ"] = "Craftsman's Writ'indeki görevi başlat",
	["Each writ once a day; as many different writs a day as you like."] = "Her belge günde bir kez; günde istediğin kadar farklı belge yapabilirsin.",
	["Right-click the Craftsman's Writ in your bags"] = "Çantandaki Craftsman's Writ'e sağ tıkla",

	-- Step 15: Bring your writ to Kzixx · north of Darkshire, Duskwood
	-- {npc:3134} Kzixx · {area:42} Darkshire · {zone:1431} Duskwood
	["Bring your writ to {npc:3134} · north of {area:42}, {zone:1431}"] = "Sipariş belgeni götür: {npc:3134} · {area:42} kasabasının kuzeyi, {zone:1431}",
	["No quest mark: right-click them."] = "Görev işareti yok: onlara sağ tıkla.",
	-- {item:6048} Shadow Protection Potion
	["{item:6048}, 75 reputation"] = "{item:6048}, 75 itibar",
	-- {item:4381} Minor Recombobulator
	["{item:4381}, 75 reputation"] = "{item:4381}, 75 itibar",
	-- {item:2317} Dark Leather Tunic
	["{item:2317}, 75 reputation"] = "{item:2317}, 75 itibar",
	-- {item:4245} Small Silk Pack
	["{item:4245}, 75 reputation"] = "{item:4245}, 75 itibar",

	-- Step 16: Bring your writ to the Battered Trunk · Duskwood
	-- {object:642320} Battered Trunk · {zone:1431} Duskwood
	["Bring your writ to the {object:642320} · {zone:1431}"] = "",
	["No quest mark: hand in your writ here."] = "",
	-- {item:15869} Silver Skeleton Key
	["{item:15869}, 75 reputation"] = "",

	-- Step 17: Bring your writ to "Sea Wolf" MacKinley · Booty Bay inn, top floor
	-- {area:35} Booty Bay
	["Bring your writ to \"Sea Wolf\" MacKinley · {area:35} inn, top floor"] = "Sipariş belgeni götür: \"Sea Wolf\" MacKinley · {area:35} hanı, en üst kat",
	["No quest mark: right-click them. MacKinley is on the top floor of the inn."] = "Görev işareti yok: onlara sağ tıkla. MacKinley hanın en üst katında.",
	-- {item:3485} Green Iron Gauntlets
	["{item:3485}, 75 reputation"] = "{item:3485}, 75 itibar",

	-- Step 18: Bring your writ to Scooty · Booty Bay's goblin transporter
	-- {npc:7853} Scooty · {area:35} Booty Bay
	["Bring your writ to {npc:7853} · {area:35}'s goblin transporter"] = "Sipariş belgeni götür: {npc:7853} · {area:35} limanındaki goblin ışınlayıcısı",
	-- {item:7506} Gnomish Universal Remote
	["{item:7506}, 75 reputation"] = "{item:7506}, 75 itibar",

	-- Step 19: Bring your writ to Narkk · Booty Bay
	-- {npc:2663} Narkk · {area:35} Booty Bay
	["Bring your writ to {npc:2663} · {area:35}"] = "Sipariş belgeni götür: {npc:2663} · {area:35}",
	-- {item:4252} Dark Leather Shoulders
	["{item:4252}, 75 reputation"] = "{item:4252}, 75 itibar",

	-- Step 20: Bring your writ to Short John Mithril · Gurubashi Arena, Stranglethorn Vale
	-- {npc:14508} Short John Mithril · {area:1741} Gurubashi Arena · {zone:1434} Stranglethorn Vale
	["Bring your writ to {npc:14508} · {area:1741}, {zone:1434}"] = "Sipariş belgeni götür: {npc:14508} · {area:1741}, {zone:1434}",
	-- {item:3388} Lesser Troll's Blood Elixir
	["{item:3388}, 75 reputation"] = "{item:3388}, 75 itibar",

	-- Step 21: Bring your writ to Hekshi · northern Stranglethorn Vale
	-- {npc:261961} Hekshi · {zone:1434} Stranglethorn Vale
	["Bring your writ to {npc:261961} · northern {zone:1434}"] = "Sipariş belgeni götür: {npc:261961} · {zone:1434} bölgesinin kuzeyi",
	-- {item:10048} Colorful Kilt
	["{item:10048}, 75 reputation"] = "{item:10048}, 75 itibar",

	-- Step 22: Bring your writ to Kixxle · south of Dun Modr, Wetlands
	-- {npc:8305} Kixxle · {area:205} Dun Modr · {zone:1437} Wetlands
	["Bring your writ to {npc:8305} · south of {area:205}, {zone:1437}"] = "Sipariş belgeni götür: {npc:8305} · {area:205} harabelerinin güneyi, {zone:1437}",
	-- {item:5996} Draught of Water Breathing
	["{item:5996}, 75 reputation"] = "{item:5996}, 75 itibar",
	-- {item:3484} Green Iron Boots
	["{item:3484}, 75 reputation"] = "{item:3484}, 75 itibar",
	-- {item:8069} Crafted Solid Shot
	["{item:8069}, 75 reputation"] = "{item:8069}, 75 itibar",
	-- {item:7284} Red Whelp Gloves
	["{item:7284}, 75 reputation"] = "{item:7284}, 75 itibar",
	-- {item:4321} Spider Silk Slippers
	["{item:4321}, 75 reputation"] = "{item:4321}, 75 itibar",

	-- Step 23: Bring your writ to Muggol Breezebeard · south of Refuge Pointe, Arathi Highlands
	-- {npc:257296} Muggol Breezebeard · {area:320} Refuge Pointe · {zone:1417} Arathi Highlands
	["Bring your writ to {npc:257296} · south of {area:320}, {zone:1417}"] = "Sipariş belgeni götür: {npc:257296} · {area:320} karakolunun güneyi, {zone:1417}",
	-- {item:3383} Elixir of Wisdom
	["{item:3383}, 75 reputation"] = "{item:3383}, 75 itibar",
	-- {item:11128} Golden Rod
	["{item:11128}, 75 reputation"] = "{item:11128}, 75 itibar",

	-- Step 24: Get the Explosive Sheep for your writ
	-- {item:4384} Explosive Sheep
	["Get the {item:4384} for your writ"] = "Sipariş belgen için {item:4384} edin",
	["Any player's craft counts, so the Auction House works; you need not know the profession."] = "Herhangi bir oyuncunun ürettiği de sayılır, yani Auction House işini görür; mesleği bilmen gerekmez.",

	-- Step 25: Bring your writ to Alyce · north-west of Refuge Pointe, Arathi Highlands
	-- {npc:257304} Alyce · {area:320} Refuge Pointe · {zone:1417} Arathi Highlands
	["Bring your writ to {npc:257304} · north-west of {area:320}, {zone:1417}"] = "Sipariş belgeni götür: {npc:257304} · {area:320} karakolunun kuzeybatısı, {zone:1417}",
	-- {item:4384} Explosive Sheep
	["{item:4384}, 75 reputation"] = "{item:4384}, 75 itibar",
	-- {item:5958} Fine Leather Pants
	["{item:5958}, 75 reputation"] = "{item:5958}, 75 itibar",
	-- {item:6263} Blue Overalls
	["{item:6263}, 75 reputation"] = "{item:6263}, 75 itibar",

	-- Step 26: Get the Practice Lock for your writ
	-- {item:6712} Practice Lock
	["Get the {item:6712} for your writ"] = "Sipariş belgen için {item:6712} edin",

	-- Step 27: Bring your writ to Gorgrash · eastern Hillsbrad Foothills
	-- {npc:261932} Gorgrash · {zone:1424} Hillsbrad Foothills
	["Bring your writ to {npc:261932} · eastern {zone:1424}"] = "Sipariş belgeni götür: {npc:261932} · {zone:1424} bölgesinin doğusu",
	-- {item:3491} Heavy Bronze Mace
	["{item:3491}, 75 reputation"] = "{item:3491}, 75 itibar",
	-- {item:6712} Practice Lock
	["{item:6712}, 75 reputation"] = "{item:6712}, 75 itibar",

	-- Step 28: Bring your writ to Kris Legace · eastern Hillsbrad Foothills
	-- {npc:3536} Kris Legace · {zone:1424} Hillsbrad Foothills
	["Bring your writ to {npc:3536} · eastern {zone:1424}"] = "Sipariş belgeni götür: {npc:3536} · {zone:1424} bölgesinin doğusu",
	-- {item:7358} Pilferer's Gloves
	["{item:7358}, 75 reputation"] = "{item:7358}, 75 itibar",

	-- Step 29: Bring your writ to Webbed Mudsnout Gnoll · a spider cocoon south-east of Southshore
	-- {npc:261928} Webbed Mudsnout Gnoll · {area:271} Southshore
	["Bring your writ to {npc:261928} · a spider cocoon south-east of {area:271}"] = "Sipariş belgeni götür: {npc:261928} · {area:271} kasabasının güneydoğusundaki bir örümcek kozası",
	-- {item:5634} Free Action Potion
	["{item:5634}, 75 reputation"] = "{item:5634}, 75 itibar",

	-- Step 30: Get the Heavy Leather Ball for your writ
	-- {item:18662} Heavy Leather Ball
	["Get the {item:18662} for your writ"] = "Sipariş belgen için {item:18662} edin",

	-- Step 31: Bring your writ to Sos'mol · south-west Alterac Mountains
	-- {npc:257281} Sos'mol · {zone:1416} Alterac Mountains
	["Bring your writ to {npc:257281} · south-west {zone:1416}"] = "Sipariş belgeni götür: {npc:257281} · {zone:1416} bölgesinin güneybatısı",
	-- {item:3391} Elixir of Ogre Strength
	["{item:3391}, 75 reputation"] = "{item:3391}, 75 itibar",
	-- {item:18662} Heavy Leather Ball
	["{item:18662}, 75 reputation"] = "{item:18662}, 75 itibar",

	-- Step 32: Bring your writ to Alan Sneeks · south-west Alterac Mountains
	-- {npc:257282} Alan Sneeks · {zone:1416} Alterac Mountains
	["Bring your writ to {npc:257282} · south-west {zone:1416}"] = "Sipariş belgeni götür: {npc:257282} · {zone:1416} bölgesinin güneybatısı",
	["No quest mark: right-click them. Syndicate thugs roam around him."] = "Görev işareti yok: onlara sağ tıkla. Etrafında Syndicate haydutları dolaşır.",
	-- {item:5540} Pearl-handled Dagger
	["{item:5540}, 75 reputation"] = "{item:5540}, 75 itibar",
	-- {item:5507} Ornate Spyglass
	["{item:5507}, 75 reputation"] = "{item:5507}, 75 itibar",
	-- {item:5766} Lesser Wizard's Robe
	["{item:5766}, 75 reputation"] = "{item:5766}, 75 itibar",

	-- Step 33: Bring your writ to Bath'rah the Windwatcher · above Tarren Mill, Alterac Mountains
	-- {npc:6176} Bath'rah the Windwatcher · {area:272} Tarren Mill · {zone:1416} Alterac Mountains
	["Bring your writ to {npc:6176} · above {area:272}, {zone:1416}"] = "Sipariş belgeni götür: {npc:6176} · {area:272} kasabasının yukarısı, {zone:1416}",
	-- {item:4317} Phoenix Pants
	["{item:4317}, 75 reputation"] = "{item:4317}, 75 itibar",

	-- Step 34: Get the Lesser Mana Potion for your writ
	-- {item:3385} Lesser Mana Potion
	["Get the {item:3385} for your writ"] = "Sipariş belgen için {item:3385} edin",

	-- Step 35: Bring your writ to Ash'alari · south-west of Splintertree Post, Ashenvale
	-- {npc:257315} Ash'alari · {area:431} Splintertree Post · {zone:1440} Ashenvale
	["Bring your writ to {npc:257315} · south-west of {area:431}, {zone:1440}"] = "Sipariş belgeni götür: {npc:257315} · {area:431} karakolunun güneybatısı, {zone:1440}",
	-- {item:3385} Lesser Mana Potion
	["{item:3385}, 75 reputation"] = "{item:3385}, 75 itibar",

	-- Step 36: Bring your writ to Murache · south of Splintertree Post, Ashenvale
	-- {npc:257322} Murache · {area:431} Splintertree Post · {zone:1440} Ashenvale
	["Bring your writ to {npc:257322} · south of {area:431}, {zone:1440}"] = "Sipariş belgeni götür: {npc:257322} · {area:431} karakolunun güneyi, {zone:1440}",
	-- {item:7349} Herbalist's Gloves
	["{item:7349}, 75 reputation"] = "{item:7349}, 75 itibar",

	-- Step 37: Bring your writ to Cowardly Peon · south-east of Splintertree Post, Ashenvale
	-- {npc:257316} Cowardly Peon · {area:431} Splintertree Post · {zone:1440} Ashenvale
	["Bring your writ to {npc:257316} · south-east of {area:431}, {zone:1440}"] = "Sipariş belgeni götür: {npc:257316} · {area:431} karakolunun güneydoğusu, {zone:1440}",
	-- {item:5541} Iridescent Hammer
	["{item:5541}, 75 reputation"] = "{item:5541}, 75 itibar",
	-- {item:7048} Azure Silk Hood
	["{item:7048}, 75 reputation"] = "{item:7048}, 75 itibar",

	-- Step 38: Bring your writ to Grembly · north-east of Splintertree Post, Ashenvale
	-- {npc:257317} Grembly · {area:431} Splintertree Post · {zone:1440} Ashenvale
	["Bring your writ to {npc:257317} · north-east of {area:431}, {zone:1440}"] = "Sipariş belgeni götür: {npc:257317} · {area:431} karakolunun kuzeydoğusu, {zone:1440}",
	-- {item:4383} Moonsight Rifle
	["{item:4383}, 75 reputation"] = "{item:4383}, 75 itibar",

	-- Step 39: Buy the Heavy Quiver for your writ
	-- {item:7371} Heavy Quiver
	["Buy the {item:7371} for your writ"] = "Sipariş belgen için {item:7371} satın al",
	-- {zone:1453} Stormwind · {zone:1455} Ironforge · {zone:1458} Undercity
	["Vendors in {zone:1453}, {zone:1455} and the {zone:1458} sell it; leatherworkers make it; the Auction House has it."] = "{zone:1453}, {zone:1455} ve {zone:1458} şehirlerindeki satıcılar satar; Leatherworking yapanlar üretir; Auction House'ta da bulunur.",

	-- Step 40: Get the Heavy Quiver for your writ
	-- {item:7371} Heavy Quiver
	["Get the {item:7371} for your writ"] = "Sipariş belgen için {item:7371} edin",

	-- Step 41: Bring your writ to Ziz Fizziks · east of Sun Rock Retreat, Stonetalon Mountains
	-- {npc:4201} Ziz Fizziks · {area:460} Sun Rock Retreat · {zone:1442} Stonetalon Mountains
	["Bring your writ to {npc:4201} · east of {area:460}, {zone:1442}"] = "Sipariş belgeni götür: {npc:4201} · {area:460} kampının doğusu, {zone:1442}",
	-- {item:3390} Elixir of Lesser Agility
	["{item:3390}, 75 reputation"] = "{item:3390}, 75 itibar",
	-- {item:2865} Rough Bronze Leggings
	["{item:2865}, 75 reputation"] = "{item:2865}, 75 itibar",
	-- {item:4373} Shadow Goggles
	["{item:4373}, 75 reputation"] = "{item:4373}, 75 itibar",
	-- {item:7371} Heavy Quiver
	["{item:7371}, 75 reputation"] = "{item:7371}, 75 itibar",
	-- {item:4313} Red Woolen Boots
	["{item:4313}, 75 reputation"] = "",

	-- Step 42: Get the Elixir of Defense for your writ
	-- {item:8951} Elixir of Defense
	["Get the {item:8951} for your writ"] = "Sipariş belgen için {item:8951} edin",

	-- Step 43: Bring your writ to Rizzle Brassbolts · Mirage Raceway, Thousand Needles
	-- {npc:4720} Rizzle Brassbolts · {area:2240} Mirage Raceway · {zone:1441} Thousand Needles
	["Bring your writ to {npc:4720} · {area:2240}, {zone:1441}"] = "Sipariş belgeni götür: {npc:4720} · {area:2240}, {zone:1441}",
	-- {item:8951} Elixir of Defense
	["{item:8951}, 75 reputation"] = "{item:8951}, 75 itibar",

	-- Step 44: Bring your writ to "Plucky" Johnson · Mirage Raceway, Thousand Needles
	-- {area:2240} Mirage Raceway · {zone:1441} Thousand Needles
	["Bring your writ to \"Plucky\" Johnson · {area:2240}, {zone:1441}"] = "Sipariş belgeni götür: \"Plucky\" Johnson · {area:2240}, {zone:1441}",
	-- {item:3848} Big Bronze Knife
	["{item:3848}, 75 reputation"] = "{item:3848}, 75 itibar",

	-- Step 45: Bring your writ to Razzeric · Mirage Raceway, Thousand Needles
	-- {npc:4706} Razzeric · {area:2240} Mirage Raceway · {zone:1441} Thousand Needles
	["Bring your writ to {npc:4706} · {area:2240}, {zone:1441}"] = "Sipariş belgeni götür: {npc:4706} · {area:2240}, {zone:1441}",
	-- {item:4380} Big Bronze Bomb
	["{item:4380}, 75 reputation"] = "{item:4380}, 75 itibar",

	-- Step 46: Bring your writ to Goblin Pit Boss · Mirage Raceway, Thousand Needles
	-- {npc:4496} Goblin Pit Boss · {area:2240} Mirage Raceway · {zone:1441} Thousand Needles
	["Bring your writ to {npc:4496} · {area:2240}, {zone:1441}"] = "Sipariş belgeni götür: {npc:4496} · {area:2240}, {zone:1441}",
	-- {item:4254} Barbaric Gloves
	["{item:4254}, 75 reputation"] = "{item:4254}, 75 itibar",

	-- Step 47: Bring your writ to Magus Tirth · Mirage Raceway, Thousand Needles
	-- {npc:6548} Magus Tirth · {area:2240} Mirage Raceway · {zone:1441} Thousand Needles
	["Bring your writ to {npc:6548} · {area:2240}, {zone:1441}"] = "Sipariş belgeni götür: {npc:6548} · {area:2240}, {zone:1441}",
	-- {item:6264} Greater Adept's Robe
	["{item:6264}, 75 reputation"] = "{item:6264}, 75 itibar",

	-- Step 48: Reach Friendly
	["Reach Friendly"] = "Friendly'ye ulaş",
	-- {quest:98247} Shipping Label
	["After the {quest:98247}, about 14 Journeyman writs, 8 Expert or 5 Artisan."] = "{quest:98247} görevinden sonra yaklaşık 14 Journeyman, 8 Expert ya da 5 Artisan sipariş belgesi.",

	-- Step 49: Buy a Forged Delivery Receipt · Dianne Softstep, Three Corners, Redridge
	-- {item:262902} Forged Delivery Receipt · {npc:256742} Dianne Softstep · {area:1002} Three Corners
	["Buy a {item:262902} · {npc:256742}, {area:1002}, Redridge"] = "Bir {item:262902} satın al · {npc:256742}, {area:1002}, Redridge",
	-- {item:248549} Waylaid Crate
	["15 Merchant's Favor. It turns an empty {item:248549} into 50 reputation."] = "15 Merchant's Favor. Boş bir {item:248549} sandığını 50 itibara çevirir.",

	-- Step 50: Buy a Forged Delivery Receipt · Kurvelk Shadowhoof, outside the Crossroads, The Barrens
	-- {item:262902} Forged Delivery Receipt · {npc:256672} Kurvelk Shadowhoof · {zone:1413} The Barrens
	["Buy a {item:262902} · {npc:256672}, outside the Crossroads, {zone:1413}"] = "Bir {item:262902} satın al · {npc:256672}, Crossroads'un dışı, {zone:1413}",

	-- Step 51: Buy a Waylaid Crate: Apprentice Textiles
	-- {item:248549} Waylaid Crate
	["The receipt works on any {item:248549}, so the cheapest will do."] = "Makbuz her {item:248549} sandığında işe yarar, en ucuzu yeter.",

	-- Step 52: Use the receipt on the crate
	["Use the receipt on the crate"] = "Makbuzu sandığın üzerinde kullan",
	-- {item:262917} Notarized Shipping Container
	["It makes a {item:262917}."] = "Ortaya bir {item:262917} çıkar.",

	-- Step 53: Hand in the Notarized Shipping Container · Marcy Baker, Three Corners, Redridge
	-- {item:262917} Notarized Shipping Container · {npc:256390} Marcy Baker · {area:1002} Three Corners
	["Hand in the {item:262917} · {npc:256390}, {area:1002}, Redridge"] = "{item:262917}'ı teslim et · {npc:256390}, {area:1002}, Redridge",
	["50 reputation."] = "50 itibar.",

	-- Step 54: Hand in the Notarized Shipping Container · Dokimi, outside the Crossroads, The Barrens
	-- {item:262917} Notarized Shipping Container · {npc:256386} Dokimi · {zone:1413} The Barrens
	["Hand in the {item:262917} · {npc:256386}, outside the Crossroads, {zone:1413}"] = "{item:262917}'ı teslim et · {npc:256386}, Crossroads'un dışı, {zone:1413}",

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
	["{item:6050}, 125 reputation"] = "{item:6050}, 125 itibar",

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
	["Reach Honored"] = "Honored'a ulaş",
	-- {item:262896} Forger's Quill
	["Writs and crate returns, as before; Honored opens the {item:262896} and the last recipes."] = "Daha önceki gibi sipariş belgeleri ve sandık teslimleri; Honored, {item:262896} ve son tarifleri açar.",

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
	-- {object:642497} An Old Tombstone · {zone:1422} Western Plaguelands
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
	["Reach Revered"] = "Revered'a ulaş",
	["Writs and crate returns, as before."] = "Daha önceki gibi sipariş belgeleri ve sandık teslimleri.",

	-- Step 140: Buy the Packmule Treat · Tamelyn Aldridge, Three Corners, Redridge
	-- {item:284664} Packmule Treat · {npc:256389} Tamelyn Aldridge · {area:1002} Three Corners
	["Buy the {item:284664} · {npc:256389}, {area:1002}, Redridge"] = "{item:284664} satın al · {npc:256389}, {area:1002}, Redridge",
	["1,500 Merchant's Favor: the Minimule pet."] = "1.500 Merchant's Favor: Minimule evcil hayvanı.",

	-- Step 141: Buy the Packmule Treat · Gishah, outside the Crossroads, The Barrens
	-- {item:284664} Packmule Treat · {npc:256384} Gishah · {zone:1413} The Barrens
	["Buy the {item:284664} · {npc:256384}, outside the Crossroads, {zone:1413}"] = "{item:284664} satın al · {npc:256384}, Crossroads'un dışı, {zone:1413}",

	-- Step 142: Reach Exalted
	["Reach Exalted"] = "Exalted'a ulaş",
	["21,000 more: about 105 Artisan writs, 168 Expert writs, 280 Journeyman writs or 420 crate returns."] = "",

	-- Step 143: Buy your camp's tabard · Tamelyn Aldridge, Three Corners, Redridge
	-- {npc:256389} Tamelyn Aldridge · {area:1002} Three Corners
	["Buy your camp's tabard · {npc:256389}, {area:1002}, Redridge"] = "Kampının tabard'ını satın al · {npc:256389}, {area:1002}, Redridge",
	-- {npc:10636} Pack Kodo
	["200 Merchant's Favor. The {npc:10636} (6,000) has its own guide under Collectibles."] = "200 Merchant's Favor. {npc:10636} (6.000) için Collectibles altında ayrı bir rehber var.",

	-- Step 144: Buy your camp's tabard · Gishah, outside the Crossroads, The Barrens
	-- {npc:256384} Gishah · {zone:1413} The Barrens
	["Buy your camp's tabard · {npc:256384}, outside the Crossroads, {zone:1413}"] = "Kampının tabard'ını satın al · {npc:256384}, Crossroads'un dışı, {zone:1413}",

	-- No longer in the guide (its English changed or it went away): reuse or delete.
	-- ["21,000 more: about 280 Journeyman writs or 420 crate returns."] = "21.000 itibar daha: yaklaşık 280 Journeyman sipariş belgesi ya da 420 sandık teslimi.",
	-- ["Bring your writ to {npc:2921} · east of {area:340}, {zone:1418}"] = "Sipariş belgeni götür: {npc:2921} · {area:340} karakolunun doğusu, {zone:1418}",
	-- ["No quest mark: right-click them. The one Expert customer in the data."] = "Görev işareti yok: onlara sağ tıkla. Verilerdeki tek Expert müşteri bu.",
}
