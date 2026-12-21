//! Another race's starting zone on the character's side (Guides.OtherStart): a Night Elf may load the Human
//! start. Polestar does not guide them there: while they are outside its zone and none of it is played, the guide
//! window shows a notice instead of the steps and the arrow points nowhere; arriving lifts it. In the guide,
//! steps for the guide's race only and quests the character can never take (the quest database), with the travel
//! and item goals that only serve them, do not block, and the hand-off goes on to the shared route. The whole
//! addon, the stub world, synthetic guides.

use forge_addontest::{emitted, questdb::ADD_RECORDS_LUA, RunAddon, TEST_PACK, TEST_SOURCE};
use serde_json::{json, Value};

const WORLD: &str = r#"
local w = stub.world
w.addMap(1429, { name = "Elwynn Forest", c = 0, left = 1500, right = -1500, top = 500, bottom = -1500 })
w.addMap(1438, { name = "Teldrassil", c = 1, left = 3000, right = 1000, top = 11000, bottom = 9000 })
w.moveTo(1438, 58, 40)
w.zone, w.subzone = "Teldrassil", "Shadowglen"
w.race, w.raceName, w.raceID, w.faction = "NightElf", "Night Elf", 4, "Alliance"
w.class, w.className, w.level = "WARRIOR", "Warrior", 1
w.titles[7001] = "Kobold Camp Cleanup"; w.titles[3100] = "Simple Letter"; w.titles[7003] = "Human Errand"
"#;

// 7001: any Alliance race. 3100 (Simple Letter): Human Warriors only, by the quest database; its step is the
// Warriors' (`only Warrior`). 7003: a step for Humans only (`only Human`). Layout: title, level, minLevel, races.
const GUIDES: &str = r#"
AddRecords("quests", {
	[3100] = { "Simple Letter", 1, 1, 1 },
	[7001] = { "Kobold Camp Cleanup", 2, 1 },
})
Polestar.QuestDB.SetMeta({})
Polestar.RegisterGuide({ id = "test/elwynn", pack = "test", title = "Elwynn Forest", faction = "Alliance", races = { "Human" },
	minLevel = 1, maxLevel = 12, category = "Leveling", zone = 1429, zoneName = "Elwynn Forest", next = "test/westfall", steps = {
	{ title = "Marshal McBride", goals = { { t = "accept", quest = 7001, title = "Kobold Camp Cleanup", npc = 197, npcName = "Marshal McBride", map = 1429, x = 48, y = 42 } } },
	{ title = "Llane Beshere", only = { classes = { "WARRIOR" } }, goals = {
		{ t = "accept", quest = 3100, title = "Simple Letter", npc = 197, npcName = "Marshal McBride", map = 1429, x = 48, y = 42 },
		{ t = "turnin", quest = 3100, title = "Simple Letter", npc = 911, npcName = "Llane Beshere", map = 1429, x = 50, y = 42 },
	} },
	{ title = "Human errand", only = { races = { "Human" } }, goals = { { t = "accept", quest = 7003, title = "Human Errand", npc = 198, npcName = "Someone", map = 1429, x = 49, y = 41 } } },
	{ title = "Back to McBride", goals = { { t = "turnin", quest = 7001, title = "Kobold Camp Cleanup", npc = 197, npcName = "Marshal McBride", map = 1429, x = 48, y = 42 } } },
} })
Polestar.RegisterGuide({ id = "test/westfall", pack = "test", title = "Westfall", faction = "Alliance", minLevel = 10, maxLevel = 15, category = "Leveling",
	zone = 1436, zoneName = "Westfall", steps = {
	{ title = "Gryan", goals = { { t = "level", level = 15 } } },
} })
"#;

const HELPERS: &str = r#"
			E, w = Polestar.Engine, stub.world
			local p = Polestar.UI.GuideFrame.parts
			function shown()
				local wp = E.GetWaypoint()
				return { step = E.GetStepIndex() or false, notice = p.empty:IsShown() and p.empty.Title:GetText() or false,
					text = p.empty:IsShown() and p.empty.Text:GetText() or false, card = p.card:IsShown(), wp = wp and wp.goalIndex or false }
			end
			stub.login()
			stub.fire("QUEST_LOG_UPDATE")
			Polestar.Set("behavior.autoAccept", false)
			Polestar.Set("behavior.guideEnd", "continue") -- the hand-off by itself
"#;

fn run(before: &str, script: &str) -> Value {
	emitted(&RunAddon {
		stubs: vec!["stub_world.lua"],
		before: format!("{WORLD}{before}"),
		addons: vec!["Polestar".into()],
		script: [TEST_PACK, TEST_SOURCE, ADD_RECORDS_LUA, GUIDES, HELPERS, script].join("\n"),
		..Default::default()
	})
	.remove(0)
}

#[test]
fn outside_the_zone_a_night_elf_gets_the_notice_and_no_arrow_arriving_lifts_it() {
	let out = run(
		"",
		r#"
		E.SetGuide("test/elwynn"); stub.advance(0.6)
		local r = { away = shown(), api = E.AwayStart("test/elwynn") }
		w.moveTo(1429, 47, 43); w.setZone("Elwynn Forest", "Northshire Valley"); stub.advance(0.6)
		r.there = shown()
		r.apiThere = E.AwayStart("test/elwynn") or false
		emit(r)"#,
	);
	assert_eq!(
		out["away"],
		json!({
			"step": 1,
			"notice": "Another race's starting zone",
			"text": "This is the Human starting zone. Polestar won't guide you there: make your own way to Elwynn Forest, and the guide picks up when you arrive.\nYour class trainer may be elsewhere (check your capital).",
			"card": false,
			"wp": false,
		})
	);
	assert_eq!(out["api"], json!({ "races": ["Human"], "zone": 1429, "zoneName": "Elwynn Forest" }));
	assert_eq!(out["there"], json!({ "step": 1, "notice": false, "text": false, "card": true, "wp": 1 }));
	assert_eq!(out["apiThere"], false);
}

#[test]
fn once_a_quest_of_it_is_taken_leaving_the_zone_brings_no_notice_back_and_a_human_never_gets_one() {
	let out = run(
		"",
		r#"
		E.SetGuide("test/elwynn"); stub.advance(0.6)
		w.moveTo(1429, 47, 43); w.setZone("Elwynn Forest", "Northshire Valley"); stub.advance(0.6)
		w.accept(7001); stub.advance(0.6)
		w.moveTo(1438, 58, 40); w.setZone("Teldrassil", "Shadowglen"); stub.advance(0.6)
		emit({ left = shown().notice, api = E.AwayStart("test/elwynn") or false })"#,
	);
	assert_eq!(out, json!({ "left": false, "api": false }));
	let human =
		run(r#"w.race, w.raceName, w.raceID = "Human", "Human", 1"#, r#"E.SetGuide("test/elwynn"); stub.advance(0.6); emit({ notice = shown().notice, api = E.AwayStart("test/elwynn") or false })"#);
	assert_eq!(human, json!({ "notice": false, "api": false }));
}

#[test]
fn race_only_steps_and_quests_the_race_cannot_take_do_not_block_and_the_hand_off_reaches_the_shared_route() {
	let out = run(
		"",
		r#"
		E.SetGuide("test/elwynn"); stub.advance(0.6)
		w.moveTo(1429, 47, 43); w.setZone("Elwynn Forest", "Northshire Valley"); stub.advance(0.6)
		w.accept(7001); stub.advance(0.6)
		local r = { afterAccept = E.GetStepIndex(), next = E.NextGuide("test/elwynn") }
		w.turnIn(7001); stub.advance(0.6)
		r.guide = E.GetGuide().id
		r.elwynn = E.GetGuideState("test/elwynn")
		emit(r)"#,
	);
	// Step 2 (Simple Letter: Human Warriors only) and step 3 (only Human) are passed: step 4 is next.
	assert_eq!(out["afterAccept"], 4);
	assert_eq!(out["next"], "test/westfall");
	assert_eq!(out["guide"], "test/westfall");
	assert_eq!(out["elwynn"], "done");
}

#[test]
fn a_human_warrior_in_their_own_start_still_gets_the_letter() {
	let out = run(
		r#"w.race, w.raceName, w.raceID = "Human", "Human", 1; w.moveTo(1429, 47, 43); w.zone, w.subzone = "Elwynn Forest", "Northshire Valley""#,
		r#"
		E.SetGuide("test/elwynn"); stub.advance(0.6)
		w.accept(7001); stub.advance(0.6)
		emit(E.GetStepIndex())"#,
	);
	assert_eq!(out, json!(2));
}

// The Night Elf start's druid steps (Teldrassil's Body and Heart chain: the Moonkin Stone by Auberdine) for a
// Skyborne druid, who follows another race's start zone too: 7010 is a Night Elf druids' quest by the quest
// database (race mask 8, no Skyborne bit), 7011 one Skyborne Alliance druids take too (raceHigh 1). Layout of a
// record: title, level, minLevel, races, classes, faction, then raceHigh as field 18.
const DRUID_GUIDE: &str = r#"
AddRecords("quests", {
	[7001] = { "Kobold Camp Cleanup", 2, 1 },
	[7010] = { "Body and Heart", 10, 10, 8, 1024, 1, nil, nil, nil, nil, nil, nil, nil, nil, nil, nil, nil, 0 },
	[7011] = { "The Great Cat Spirit", 12, 10, 8, 1024, 1, nil, nil, nil, nil, nil, nil, nil, nil, nil, nil, nil, 1 },
})
Polestar.QuestDB.SetMeta({})
Polestar.RegisterGuide({ id = "test/teldrassil", pack = "test", title = "Teldrassil", faction = "Alliance", races = { "NightElf" },
	minLevel = 1, maxLevel = 13, category = "Leveling", zone = 1438, zoneName = "Teldrassil", steps = {
	{ title = "Aldrassil", goals = { { t = "accept", quest = 7001, title = "Kobold Camp Cleanup", npc = 197, npcName = "Someone", map = 1438, x = 58, y = 40 } } },
	{ title = "Back to Darnassus", only = { classes = { "DRUID" } }, goals = {
		{ t = "accept", quest = 7010, title = "Body and Heart", npc = 4217, npcName = "Mathrengyl Bearwalker", map = 1438, x = 56, y = 40 } } },
	{ title = "The Moonkin Stone", only = { classes = { "DRUID" } }, goals = {
		{ t = "goto", text = "Auberdine", map = 1438, x = 40, y = 40 },
		{ t = "use", item = 15208, itemName = "Cenarion Moondust", map = 1438, x = 43.5, y = 46 },
		{ t = "complete", quest = 7010, title = "Body and Heart", startItem = 15208, startItemName = "Cenarion Moondust" } } },
	{ title = "Body and Heart", only = { classes = { "DRUID" } }, goals = {
		{ t = "goto", text = "Cenarion Enclave", map = 1438, x = 35.8, y = 11.6 },
		{ t = "turnin", quest = 7010, title = "Body and Heart", npc = 4217, npcName = "Mathrengyl Bearwalker", map = 1438, x = 56, y = 40 } } },
	{ title = "The Great Cat Spirit", only = { classes = { "DRUID" } }, goals = {
		{ t = "goto", text = "Moonglade", map = 1438, x = 45, y = 45 },
		{ t = "accept", quest = 7011, title = "The Great Cat Spirit", npc = 4217, npcName = "Mathrengyl Bearwalker", map = 1438, x = 56, y = 40 } } },
	{ title = "Mathrengyl", only = { classes = { "DRUID" } }, goals = {
		{ t = "turnin", quest = 7010, title = "Body and Heart", npc = 4217, npcName = "Mathrengyl Bearwalker", map = 1438, x = 56, y = 40 },
		{ t = "vendor", npc = 911, npcName = "Vendor", map = 1438, x = 57, y = 41 } } },
	{ title = "Back to Aldrassil", goals = { { t = "turnin", quest = 7001, title = "Kobold Camp Cleanup", npc = 197, npcName = "Someone", map = 1438, x = 58, y = 40 } } },
} })
"#;

fn run_druid(race: &str, script: &str) -> Value {
	let before = format!(r#"w.race, w.raceName, w.faction, w.class, w.className, w.level = "{race}", "{race}", "Alliance", "DRUID", "Druid", 10"#);
	emitted(&RunAddon {
		stubs: vec!["stub_world.lua"],
		before: format!("{WORLD}{before}"),
		addons: vec!["Polestar".into()],
		script: [TEST_PACK, TEST_SOURCE, ADD_RECORDS_LUA, DRUID_GUIDE, HELPERS, script].join("\n"),
		..Default::default()
	})
	.remove(0)
}

const DRUID_PLAY: &str = r#"
	E.SetGuide("test/teldrassil"); stub.advance(0.6)
	w.accept(7001); stub.advance(0.6)
	local status = function(s)
		local out = {}
		for gi, g in ipairs(E.GetStepView(s).goals) do out[gi] = g.t .. ":" .. g.status end
		return out
	end
	emit({ step = E.GetStepIndex(), moonkin = status(3), turnin = status(4), cat = status(5), mathrengyl = status(6) })"#;

#[test]
fn a_skyborne_druid_in_the_night_elf_start_skips_the_body_and_heart_steps_travel_and_item_use_with_them() {
	let out = run_druid("Skyborne", DRUID_PLAY);
	// Body and Heart (7010) is a Night Elf druids' quest: its accept, its Moonkin Stone step (the walk to Auberdine,
	// the Cenarion Moondust, the quest's own goal) and its hand-in step are none of the Skyborne's, so the guide
	// goes on to the step they can do: the Great Cat Spirit, whose walk stays with its quest.
	assert_eq!(out["step"], 5);
	assert_eq!(out["moonkin"], json!(["goto:na", "use:na", "complete:na"]));
	assert_eq!(out["turnin"], json!(["goto:na", "turnin:na"]));
	assert_eq!(out["cat"], json!(["goto:active", "accept:active"]));
	// A goal that stands alone (a vendor) stays beside a hand-in they cannot make.
	assert_eq!(out["mathrengyl"], json!(["turnin:na", "vendor:pending"]));
}

#[test]
fn a_night_elf_druid_in_their_own_start_keeps_every_step_of_the_chain() {
	let out = run_druid("NightElf", DRUID_PLAY);
	assert_eq!(out["step"], 2);
	assert_eq!(out["moonkin"], json!(["goto:pending", "use:pending", "complete:pending"]));
	assert_eq!(out["turnin"], json!(["goto:pending", "turnin:pending"]));
}

// #6587 (Diskmaster, an Undead Priest in Mulgore): the well chain is the Taurens' by the quest database (Poison
// Water 748 and Wildmane Cleansing 760: race mask 32), and Thunderhorn's Report (98435) is open to every Horde race
// by its own mask but offered only after Wildmane Cleansing. 99001 needs one of Wildmane Cleansing and Dangers of
// the Windfury (743, every Horde race). Layout of a record: title, level, minLevel, races, classes, faction, then
// pre (one of) as field 10 and raceHigh as field 18.
const MULGORE: &str = r#"
AddRecords("quests", {
	[743] = { "Dangers of the Windfury", 8, 5, 178, nil, 2, nil, nil, nil, nil, nil, nil, nil, nil, nil, nil, nil, 2 },
	[748] = { "Poison Water", 5, 4, 32, nil, 2, nil, nil, nil, nil, nil, nil, nil, nil, nil, nil, nil, 0 },
	[760] = { "Wildmane Cleansing", 10, 4, 32, nil, 2, nil, nil, nil, 748, nil, nil, nil, nil, nil, nil, nil, 0 },
	[98435] = { "Thunderhorn's Report", 10, 4, 178, nil, 2, nil, nil, nil, 760, nil, nil, nil, nil, nil, nil, nil, 2 },
	[99001] = { "Either Way", 10, 4, 178, nil, 2, nil, nil, nil, { 760, 743 }, nil, nil, nil, nil, nil, nil, nil, 2 },
})
Polestar.QuestDB.SetMeta({})
Polestar.RegisterGuide({ id = "test/mulgore", pack = "test", title = "Mulgore", faction = "Horde", races = { "Tauren" },
	minLevel = 1, maxLevel = 13, category = "Leveling", zone = 1412, zoneName = "Mulgore", steps = {
	{ title = "Bloodhoof Village", goals = {
		{ t = "accept", quest = 743, title = "Dangers of the Windfury", npc = 2985, npcName = "Ruul Eagletalon", map = 1412, x = 47, y = 62 },
		{ t = "accept", quest = 748, title = "Poison Water", npc = 2948, npcName = "Mull Thunderhorn", map = 1412, x = 47.4, y = 63.6 } } },
	{ title = "Bloodhoof Village", goals = {
		{ t = "turnin", quest = 760, title = "Wildmane Cleansing", npc = 2948, npcName = "Mull Thunderhorn", map = 1412, x = 47.4, y = 63.6 },
		{ t = "accept", quest = 98435, title = "Thunderhorn's Report", npc = 2948, npcName = "Mull Thunderhorn", pre = { 760 }, preTitles = { [760] = "Wildmane Cleansing" }, map = 1412, x = 47.4, y = 63.6 },
		{ t = "accept", quest = 99001, title = "Either Way", npc = 2948, npcName = "Mull Thunderhorn", map = 1412, x = 47.4, y = 63.6 } } },
	{ title = "Elder Rise", goals = {
		{ t = "goto", text = "Elder Rise", map = 1412, x = 40, y = 20 },
		{ t = "turnin", quest = 98435, title = "Thunderhorn's Report", npc = 5769, npcName = "Arch Druid Hamuul Runetotem", map = 1412, x = 40, y = 20 } } },
} })
"#;

fn run_mulgore(race: &str, script: &str) -> Value {
	let before = format!(
		r#"w.addMap(1412, {{ name = "Mulgore", c = 1, left = 2000, right = -2000, top = 500, bottom = -3000 }})
w.race, w.raceName, w.faction, w.class, w.className, w.level = "{race}", "{race}", "Horde", "WARRIOR", "Warrior", 10
w.moveTo(1412, 47, 62); w.zone, w.subzone = "Mulgore", "Bloodhoof Village""#
	);
	emitted(&RunAddon {
		stubs: vec!["stub_world.lua"],
		before: format!("{WORLD}{before}"),
		addons: vec!["Polestar".into()],
		script: [TEST_PACK, TEST_SOURCE, ADD_RECORDS_LUA, MULGORE, HELPERS, script].join("\n"),
		..Default::default()
	})
	.remove(0)
}

const MULGORE_PLAY: &str = r#"
	E.SetGuide("test/mulgore"); stub.advance(0.6)
	local status = function(s)
		local out = {}
		for gi, g in ipairs(E.GetStepView(s).goals) do out[gi] = g.t .. ":" .. g.status end
		return out
	end
	emit({ first = status(1), mull = status(2), elder = status(3) })"#;

#[test]
fn t_6587_a_quest_behind_a_chain_the_race_cannot_take_is_not_theirs_either() {
	let out = run_mulgore("Scourge", MULGORE_PLAY);
	assert_eq!(out["first"], json!(["accept:active", "accept:na"]));
	// Thunderhorn's Report follows Wildmane Cleansing alone: its accept, its hand-in and the walk that only serves
	// it are none of an Undead's. A quest with another way in (Dangers of the Windfury) stays.
	assert_eq!(out["mull"], json!(["turnin:na", "accept:na", "accept:pending"]));
	assert_eq!(out["elder"], json!(["goto:na", "turnin:na"]));
}

#[test]
fn t_6587_once_the_prerequisite_is_done_the_quest_behind_it_stays() {
	// The data can be wrong about who takes a quest: a hand-in the game recorded opens the next one.
	let out = run_mulgore("Scourge", &format!("w.complete({{ 760 }}); stub.advance(0.6)\n{MULGORE_PLAY}"));
	assert_eq!(out["mull"][1], "accept:pending");
	assert_eq!(out["elder"], json!(["goto:pending", "turnin:pending"]));
	// So does the quest itself in the log: its hand-in is theirs.
	let held = run_mulgore("Scourge", &format!("w.onQuest(98435, {{}}); stub.advance(0.6)\n{MULGORE_PLAY}"));
	assert_ne!(held["elder"][1], "turnin:na", "{held}");
}

#[test]
fn t_6587_a_tauren_keeps_the_whole_chain() {
	let out = run_mulgore("Tauren", MULGORE_PLAY);
	assert_eq!(out["first"], json!(["accept:active", "accept:active"]));
	// Wildmane Cleansing is not in the log yet, so the report waits for it: struck, with its reason, not gone.
	assert_eq!(out["mull"], json!(["turnin:na", "accept:skipped", "accept:pending"]));
	assert_eq!(out["elder"], json!(["goto:pending", "turnin:skipped"]));
}

#[test]
fn a_shared_stormwind_quest_does_not_send_a_gnome_to_zephras_isle_5340() {
	for progress in ["w.onQuest(399)", "w.complete({399})"] {
		let out = run(
			&format!(
				r#"w.race, w.raceName, w.raceID = "Gnome", "Gnome", 7
			w.class, w.className, w.level = "MAGE", "Mage", 13
			{progress}"#
			),
			r#"
			Polestar.RegisterGuide({ id = "test/zephras", pack = "test", title = "Zephras Isle", faction = "Alliance", races = { "Skyborne" },
				minLevel = 1, maxLevel = 15, category = "Leveling", zone = 2521, zoneName = "Zephras Isle", steps = {
				{ title = "Thendal Grove", goals = { { t = "accept", quest = 92460, title = "Coming of Age", npc = 251362, map = 2521, x = 42.76, y = 23.46 } } },
				{ title = "Baros Alexston", goals = { { t = "accept", quest = 399, title = "Humble Beginnings", npc = 1646, map = 1453, x = 57.73, y = 47.71 } } },
			} })
			E.SetGuide("test/zephras"); stub.advance(0.6)
			emit(shown())"#,
		);
		assert_eq!(out["notice"], "Another race's starting zone", "{progress}: {out}");
		assert_eq!(out["wp"], false);
	}
}
