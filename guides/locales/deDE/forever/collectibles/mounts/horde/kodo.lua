-- German (deDE): the guide forever/collectibles/mounts/horde/kodo (forever/collectibles/mounts/horde/kodo.guide).
-- Written by `forge i18n guides sync deDE`, which keeps every translation (docs/TRANSLATING.md, "Guide texts").
-- Translate the right-hand sides; "" shows the English. Keep each {kind:id} as it is: the game shows its
-- name there in German (the English is listed above the line). A name the English has in the plural, as words,
-- may be written with the singular's token from its "plural, as words" line: "Bandidos ({npc:251918})", "{npc:251918} ×8".
-- A token marked "no name in this language" would show in English: write that name in German words instead.
-- The comments are rewritten by sync.
return {
	-- Guide
	["Kodo"] = "Kodo",

	-- Step 1: Learn to ride
	["Learn to ride"] = "Reiten lernen",
	-- {npc:3690} Kar Stormsinger · {npc:3685} Harb Clawhoof · {area:222} Bloodhoof Village · {zone:1412} Mulgore · {skill:762} Riding · {faction:81} Thunder Bluff · {quest:97204} Learning to Ride
	["{npc:3690} and {npc:3685}'s kodos are in {area:222}, {zone:1412}. At 40 {npc:3690} teaches {skill:762} to Tauren for 100g (10% less at Honored with {faction:81}). Take {npc:3690}'s quest, {quest:97204}, as you train: it sends you to {npc:3685} for your free first kodo. Other races learn {skill:762}, and get their own free first mount, at their own race's riding trainer."] = "{npc:3690} und die Kodos von {npc:3685} stehen in {area:222}, {zone:1412}. Auf Stufe 40 lehrt {npc:3690} Tauren {skill:762} für 100g (10% weniger bei Wohlwollend mit {faction:81}). Nimm die Quest von {npc:3690}, {quest:97204}, beim Training an: Sie schickt dich zu {npc:3685} für deinen kostenlosen ersten Kodo. Andere Rassen lernen {skill:762} und bekommen ihr eigenes kostenloses erstes Reittier beim Reitlehrer ihrer eigenen Rasse.",
	-- {npc:3690} Kar Stormsinger
	["{npc:3690}, riding trainer"] = "{npc:3690}, Reitlehrer",

	-- Step 2: Learning to Ride to Harb Clawhoof
	-- {quest:97204} Learning to Ride · {npc:3685} Harb Clawhoof
	["{quest:97204} to {npc:3685}"] = "{quest:97204} zu {npc:3685}",
	-- {npc:3685} Harb Clawhoof · {quest:97204} Learning to Ride
	["{npc:3685} takes {quest:97204} and then gives you your first kodo for free through his quest."] = "",

	-- Step 3: Your free kodo
	["Your free kodo"] = "Dein kostenloser Kodo",
	-- {npc:3685} Harb Clawhoof · {quest:96982} Your First Riding Kodo · {item:277960} Lavender Kodo · {npc:269152} Tylana Clawhoof · {zone:1442} Stonetalon Mountains
	["{npc:3685} offers {quest:96982}: talk to each kodo beside him, then go back to {npc:3685} and pick the one you like as your reward. It's one free mount per character. Want the {item:277960}? It isn't one of his: skip this step and take {npc:269152}'s {quest:96982} in {zone:1442} instead."] = "",
	["pick your kodo"] = "wähle deinen Kodo aus",

	-- Step 4: Kodo Riding for other races
	-- {spell:18995} Kodo Riding
	["{spell:18995} for other races"] = "{spell:18995} für andere Rassen",
	-- {spell:18995} Kodo Riding · {skill:762} Riding · {npc:3690} Kar Stormsinger · {faction:81} Thunder Bluff
	["Any Horde race can buy these kodos, but riding one also takes {spell:18995}, which only Tauren get with {skill:762}. {npc:3690} teaches it to other races once they are Exalted with {faction:81} (the Thunder Bluff Reputation guide shows the way). Until then, don't buy a kodo for this character."] = "Jede Hordenrasse kann diese Kodos kaufen, aber um einen zu reiten, braucht man auch {spell:18995}, das nur Tauren mit {skill:762} bekommen. {npc:3690} lehrt es andere Rassen, sobald sie bei {faction:81} Ehrfürchtig sind (der Ruf-Guide für Thunder Bluff zeigt den Weg). Bis dahin kaufe für diesen Charakter keinen Kodo.",

	-- Step 5: Pick a colour
	["Pick a colour"] = "Wähle eine Farbe",
	-- {npc:3685} Harb Clawhoof
	["Your first kodo is free through the quest above. {npc:3685} sells the other colours (20g each in the Forever client): buy any you want, or none."] = "Dein erster Kodo ist kostenlos über die Quest oben. {npc:3685} verkauft die anderen Farben (je 20g im Forever-Client): Kauf, welche du willst, oder keine.",
	-- {item:15277} Gray Kodo
	["{item:15277}, 20g"] = "{item:15277}, 20g",
	-- {item:15290} Brown Kodo
	["{item:15290}, 20g"] = "{item:15290}, 20g",
	["new in Forever, 20g; beta players found it here"] = "neu in Forever, 20g; Beta-Spieler fanden es hier",
	-- {item:277960} Lavender Kodo · {npc:269152} Tylana Clawhoof · {quest:96982} Your First Riding Kodo · {zone:1442} Stonetalon Mountains
	["{item:277960} is one of the free choices on {npc:269152}'s {quest:96982} in {zone:1442} below (whether she also sells it for 20g is not confirmed in the data yet)."] = "",

	-- Step 6: Your free Lavender Kodo
	-- {item:277960} Lavender Kodo
	["Your free {item:277960}"] = "",
	-- {npc:269152} Tylana Clawhoof · {area:460} Sun Rock Retreat · {zone:1442} Stonetalon Mountains · {quest:97446} Your First Riding Kodo · {item:277960} Lavender Kodo · {npc:3685} Harb Clawhoof
	["{npc:269152} in {area:460}, {zone:1442}, gives her own {quest:97446} with the {item:277960} among the choices: inspect each of her four kodos, then go back to her and pick it. It's the same one free mount per character, so only if you skipped {npc:3685}'s."] = "",
	-- {item:277960} Lavender Kodo
	["pick the {item:277960}"] = "",

	-- No longer in the guide (its English changed or it went away): reuse or delete.
	-- ["Any Horde race can buy these kodos, but riding one also takes Kodo Riding, which only Tauren get with {skill:762}. {npc:3690} teaches it to other races once they are Exalted with {faction:81} (the Thunder Bluff Reputation guide shows the way). Until then, don't buy a kodo for this character."] = "Jede Hordenrasse kann diese Kodos kaufen, aber um einen zu reiten, braucht man auch Kodoreiten, das nur Tauren mit {skill:762} bekommen. {npc:3690} lehrt es andere Rassen, sobald sie bei {faction:81} Ehrfürchtig sind (der Ruf-Guide für Donnerfels zeigt den Weg). Bis dahin kaufe für diesen Charakter keinen Kodo.",
	-- ["Kodo {skill:762} for other races"] = "Kodo-{skill:762} für andere Rassen",
	-- ["{item:275993} and {item:277960} are new Forever kodos (level 40, 20g in the client) whose source is not known yet."] = "{item:275993} und {item:277960} sind neue Forever-Kodos (Stufe 40, 20g im Client), deren Quelle noch unbekannt ist.",
	-- ["{item:277960} is a new Forever kodo (level 40, 20g in the client) whose source is not known yet."] = "{item:277960} ist ein neuer Forever-Kodo (Stufe 40, 20g im Client), dessen Quelle noch nicht bekannt ist.",
	-- ["{npc:3685} sells the other colours (20g each in the Forever client). Buy any you want, or none if the mount you were given is the one you like."] = "{npc:3685} verkauft die anderen Farben (je 20g im Forever-Client). Kauf, welche du willst, oder keine, wenn dir das erhaltene Reittier gefällt.",
	-- ["{npc:3685} takes {quest:97204} and offers {quest:96982}: talk to each kodo beside him, then go back to {npc:3685} and pick the one you like as your reward. It's one free mount per character."] = "{npc:3685} nimmt {quest:97204} an und bietet {quest:96982} an: Sprich mit jedem Kodo neben ihm, geh dann zu {npc:3685} zurück und wähle den aus, der dir als Belohnung gefällt. Es ist ein kostenloses Reittier pro Charakter.",
	-- ["{npc:3690} and {npc:3685}'s kodos are in {area:222}, {zone:1412}. At 40 {npc:3690} teaches {skill:762} (100g per Blizzard's designers), and learning it gives you a mount. The Forever client lets every Horde race ride these."] = "{npc:3690} und die Kodos von {npc:3685} sind in {area:222}, {zone:1412}. Auf Stufe 40 lehrt {npc:3690} {skill:762} (100g laut Blizzards Designern), und dabei erhältst du ein Reittier. Im Forever-Client können alle Hordenvölker diese reiten.",
	-- ["{npc:3690} and {npc:3685}'s kodos are in {area:222}, {zone:1412}. At 40 {npc:3690} teaches {skill:762} to Tauren for 100g (10% less at Honored with {faction:81}), and it comes with a kodo. Other races learn {skill:762}, with their own first mount, at their own race's riding trainer."] = "{npc:3690} und die Kodos von {npc:3685} stehen in {area:222}, {zone:1412}. Auf Stufe 40 lehrt {npc:3690} Tauren {skill:762} für 100g (10% weniger bei Wohlwollend mit {faction:81}), und ein Kodo gehört dazu. Andere Rassen lernen {skill:762}, mit ihrem eigenen ersten Reittier, beim Reitlehrer ihrer eigenen Rasse.",
	-- ["{npc:3690}, Kodo Riding"] = "{npc:3690}, Kodoreiten",
}
