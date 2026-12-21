//! The hubs layer (`forge nav layers hubs`): parity with the JS layer (tools/lib/nav/layers/hubs.js) on the
//! nav-layers golden's synthetic spawns over the nav-grid golden's grid, and its rules on their own (ported
//! from tests/nav-hubs.test.js).

use super::golden_dir;
use forge_nav::grid::{cell_of, Grid};
use forge_nav::hubs::{add_forever, build_hubs, csv_rows, forever_flags, forever_sides, guard_name, hubs_doc, passages, road_crosses, role_of, Hostility, HubsIn};
use forge_nav::pack::layers::Frames;
use serde_json::{json, Value};

fn read(p: &std::path::Path) -> String {
	std::fs::read_to_string(p).unwrap_or_else(|e| panic!("{}: {e}", p.display()))
}

#[test]
fn hubs_layer_matches_the_js() {
	let g = golden_dir();
	let inp = g.join("nav-layers/hubs-in");
	let data = g.join("nav-pack/data");
	let spawns: Value = serde_json::from_str(&read(&inp.join("spawns.json"))).unwrap();
	let templates: Value = serde_json::from_str(&read(&inp.join("creature_template.json"))).unwrap();
	let factions = csv_rows(&read(&inp.join("FactionTemplate.csv")));
	let areas = csv_rows(&read(&data.join("AreaTable.csv")));
	let frames = Frames::new(&serde_json::from_str(&read(&data.join("map-frames.json"))).unwrap(), serde_json::from_str(&read(&data.join("zones.json"))).unwrap());
	let grid = Grid::open(&g.join("nav-grid/nav4"), 64).unwrap();
	let area_at = |c: u32, x: f64, y: f64| {
		let (col, row, i, j) = cell_of(x, y);
		grid.tile(c, col, row).map_or(0, |t| t.areas[((j >> 4) * 16 + (i >> 4)) as usize] as u32)
	};
	let zone_at = |c: u32, x: f64, y: f64| frames.zone_area_at(c, x, y);
	let maps = [0, 1, 2991];
	let out =
		build_hubs(&HubsIn { spawns: &spawns, templates: &templates, moves: None, faction_templates: &factions, area_table: &areas, area_at: &area_at, zone_at: Some(&zone_at), maps: &maps }).unwrap();
	let doc = hubs_doc(&out, "1.60.0.99999", "22b51464f1625f6ef6275771de1f5466c6f5d19e", &maps);
	assert_eq!(doc, read(&g.join("nav-layers/hubs.json")));
}

fn hostility() -> Hostility {
	let head = "ID,Faction,FactionGroup,EnemyGroup,Enemies_0,Friend_0\n";
	let rows = "1,1,3,12,0,0\n3,3,3,12,0,0\n4,4,3,12,0,0\n115,115,3,12,0,0\n2,2,5,10,0,0\n5,5,5,10,0,0\n6,6,5,10,0,0\n116,116,5,10,0,0\n11,72,2,4,0,0\n85,76,4,2,0,0\n120,21,0,0,0,0\n130,80,0,0,2,0\n140,81,2,4,0,2\n";
	Hostility::new(&csv_rows(&format!("{head}{rows}"))).unwrap()
}

#[test]
fn hostility_from_group_masks_and_enemy_and_friend_factions() {
	let h = hostility();
	assert_eq!(h.of(11), Some((false, true)), "Stormwind attacks Horde players");
	assert_eq!(h.of(85), Some((true, false)));
	assert_eq!(h.of(120), Some((false, false)), "a goblin town attacks no one");
	assert_eq!(h.of(130), Some((false, true)), "an enemy faction entry");
	assert_eq!(h.of(140), Some((false, true)), "a friend entry spares that faction only, the enemy group the rest");
	assert_eq!(h.of(999), None);
	assert!(Hostility::new(&csv_rows("ID,Faction\n1,1\n")).is_err(), "the player templates are required");
}

#[test]
fn guards_by_flag_from_level_10_by_name_from_level_20_and_service_npcs_by_flags() {
	let h = hostility();
	let t = |name: &str, faction: u32, npc: u32, extra: u32, min: u32| json!({ "name": name, "faction": faction, "npcFlags": npc, "extraFlags": extra, "rank": 0, "minLevel": min });
	assert_eq!(role_of(&t("Stormwind Guard", 11, 0, 0x400, 55), &h), Some(("Alliance", true)));
	assert_eq!(role_of(&t("Kul Tiras Marine", 11, 0, 0x400, 6), &h), None, "the flag below level 10");
	assert_eq!(role_of(&t("Southshore Guard", 11, 0, 0, 25), &h), Some(("Alliance", true)));
	assert_eq!(role_of(&t("Pyrewood Watcher", 11, 0, 0, 15), &h), None, "a guard's name below level 20");
	assert_eq!(role_of(&t("Hammerfall Grunt", 85, 0, 0, 30), &h), Some(("Horde", true)));
	assert_eq!(role_of(&t("Innkeeper Gryshka", 85, 0x80, 0, 30), &h), Some(("Horde", false)));
	assert_eq!(role_of(&t("Goblin Guard", 120, 0, 0x400, 60), &h), None, "neutral");
	assert_eq!(role_of(&t("Hidden", 11, 0, 0x480, 60), &h), None, "invisible");
	assert_eq!(role_of(&t("Wanderer", 11, 0x1, 0, 30), &h), None, "no service flag");
	assert!(guard_name("Stormwind City Guard") && guard_name("Deathguard Bartholomew") && !guard_name("Guardian of Blizzard") && !guard_name("Bodyguards"));
}

// #1961: Forever's Dalaran, its Kirin Tor guards hostile to the Horde, was no hub: the layer read classic-db alone.
// Forever's own NPCs (forever-db's npc and spawn tables) join it: a guard by its name, a service NPC by its codex roles
// or quests; an NPC classic-db has keeps its own template and spawns.
#[test]
fn issue_1961_forever_npcs_classic_db_lacks_join_the_hubs_kirin_tor_guards_make_dalaran_an_alliance_hub() {
	let head = "ID,Faction,FactionGroup,EnemyGroup,Enemies_0,Friend_0\n";
	let rows = "1,1,3,12,0,0\n3,3,3,12,0,0\n4,4,3,12,0,0\n115,115,3,12,0,0\n2,2,5,10,0,0\n5,5,5,10,0,0\n6,6,5,10,0,0\n116,116,5,10,0,0\n3681,2740,3,12,0,0\n85,76,4,2,0,0\n";
	let factions = csv_rows(&format!("{head}{rows}"));
	let areas = csv_rows("ID,AreaName_lang,ParentAreaID,Flags_0\n36,Alterac Mountains,0,0\n279,Dalaran,36,0\n");
	let npcs: Vec<Value> = [
		json!({ "id": 246848, "name": "Kirin Tor Guard", "level_min": 55, "faction_template": 3681, "rank": 0 }),
		json!({ "id": 275164, "name": "Arcane Sentry", "level_min": 30, "faction_template": 3681, "rank": 1 }),
		json!({ "id": 900001, "name": "Camp Cook", "level_min": 30, "faction_template": 85 }),
		json!({ "id": 900002, "name": "Camp Smith", "level_min": 30, "faction_template": 85 }),
		json!({ "id": 900003, "name": "Camp Trainer", "level_min": 30, "faction_template": 85 }),
		json!({ "id": 900004, "name": "Camp Scout", "level_min": 30, "faction_template": 85 }),
		json!({ "id": 2, "name": "Classic Guard", "level_min": 60, "faction_template": 85 }),
		json!({ "id": 900009, "name": "Nameless" }),
	]
	.into();
	let spawn = |id: u64, x: f64, y: f64| json!({ "id": id, "kind": "npc", "map": 0, "x": x, "y": y });
	let spawn_rows = vec![
		spawn(246848, -27.5, 33.0),
		spawn(246848, -12.0, 80.0),
		spawn(275164, -13.5, -12.0),
		spawn(900001, 2000.0, 2000.0),
		spawn(900002, 2010.0, 2000.0),
		spawn(900003, 2000.0, 2010.0),
		spawn(900004, 2010.0, 2010.0),
		spawn(2, 5000.0, 5000.0),
		json!({ "id": 246848, "kind": "object", "map": 0, "x": 4000.0, "y": 4000.0 }),
	];
	let codex = json!({ "900001": { "roles": ["vendor"] }, "900002": { "roles": ["repair", "vendor"] }, "900003": { "roles": ["trainer"] } });
	let quests = json!({ "1": { "start": { "npc": [900004] }, "end": { "npc": [900001] } } });
	let flags = forever_flags(&codex, &quests);
	assert_eq!((flags[&900001], flags[&900002], flags[&900003], flags[&900004]), (0x4 | 0x2, 0x4 | 0x4000, 0x10, 0x2), "roles and quests as NpcFlags");
	let mut templates = json!({ "2": { "name": "Classic Guard", "faction": 85, "npcFlags": 0, "extraFlags": 0x400, "rank": 0, "minLevel": 60 } });
	let mut spawns = json!({ "2": [[1, 100.0, 100.0, 5.0]] });
	assert_eq!(
		add_forever(&mut templates, &mut spawns, &npcs, &spawn_rows, &flags, &Default::default()),
		6,
		"the two Kirin Tor NPCs and the camp's four; not the one classic-db has, nor one without a faction"
	);
	assert_eq!(templates["246848"], json!({ "name": "Kirin Tor Guard", "faction": 3681, "npcFlags": 0, "extraFlags": 0, "rank": 0, "minLevel": 55 }));
	assert_eq!(spawns["246848"], json!([[0, -27.5, 33.0], [0, -12.0, 80.0]]), "its NPC spawns, not an object's");
	assert_eq!(spawns["2"], json!([[1, 100.0, 100.0, 5.0]]), "classic-db's own spawns stay");
	let area_at = |_: u32, _: f64, _: f64| 279;
	let out = build_hubs(&HubsIn { spawns: &spawns, templates: &templates, moves: None, faction_templates: &factions, area_table: &areas, area_at: &area_at, zone_at: None, maps: &[0] }).unwrap();
	let hubs = &out[0].1;
	let dalaran: Vec<&Value> = hubs.iter().filter(|h| h["side"] == "Alliance").collect();
	assert_eq!(dalaran.len(), 1, "{hubs:?}");
	assert_eq!(
		(dalaran[0]["name"].as_str(), dalaran[0]["guards"].as_u64(), dalaran[0]["services"].as_u64()),
		(Some("Dalaran"), Some(2), Some(0)),
		"the Kirin Tor Guards; the Arcane Sentry is no guard by name"
	);
	assert_eq!(dalaran[0]["disks"], json!([[-27.5, 33, 50], [-12, 80, 50]]));
	let camp: Vec<&Value> = hubs.iter().filter(|h| h["side"] == "Horde" && h["disks"][0][0] == 2000).collect();
	assert_eq!(camp.len(), 1, "four Forever service NPCs of the Horde are a hub: {hubs:?}");
	assert_eq!(camp[0]["services"], 4);
}

// #3830: Riverglades' Rog'mar (Horde) and Farholde Keep (Alliance) were no hubs: their NPCs have no faction template in
// forever-db. The codex's friendliness (npcs.json `faction`, one side only) gives their side; friendly to both or
// neither stays out.
#[test]
fn issue_3830_forever_npcs_without_a_faction_template_take_the_codex_side_rogmar_and_farholde_keep_are_hubs() {
	let head = "ID,Faction,FactionGroup,EnemyGroup,Enemies_0,Friend_0\n";
	let rows = "1,1,3,12,0,0\n3,3,3,12,0,0\n4,4,3,12,0,0\n115,115,3,12,0,0\n2,2,5,10,0,0\n5,5,5,10,0,0\n6,6,5,10,0,0\n116,116,5,10,0,0\n";
	let factions = csv_rows(&format!("{head}{rows}"));
	let areas = csv_rows("ID,AreaName_lang,ParentAreaID,Flags_0\n16591,Riverglades,0,0\n16600,Rog'mar,16591,0\n16601,Farholde Keep,16591,0\n");
	let npcs: Vec<Value> = [
		json!({ "id": 255996, "name": "Rog'mar Grunt", "level_min": 55, "rank": 0 }),
		json!({ "id": 257080, "name": "Cavalry Guard", "level_min": 42, "rank": 0 }),
		json!({ "id": 255894, "name": "Innkeeper Zizplink", "level_min": 40, "rank": 0 }),
		json!({ "id": 900010, "name": "Neutral Guard", "level_min": 40, "rank": 0 }),
	]
	.into();
	let spawn = |id: u64, x: f64, y: f64| json!({ "id": id, "kind": "npc", "map": 0, "x": x, "y": y });
	let spawn_rows = vec![spawn(255996, -8087.0, -4805.0), spawn(257080, -9090.0, -4897.0), spawn(255894, -8212.0, -5712.0), spawn(900010, -8500.0, -5000.0)];
	let codex = json!({ "255996": { "faction": "H" }, "257080": { "faction": "A" }, "255894": { "faction": "AH", "roles": ["innkeeper"] }, "900010": {} });
	let sides = forever_sides(&codex);
	assert_eq!((sides.get(&255996), sides.get(&257080), sides.get(&255894), sides.get(&900010)), (Some(&"Horde"), Some(&"Alliance"), None, None));
	let (mut templates, mut spawns) = (json!({}), json!({}));
	assert_eq!(add_forever(&mut templates, &mut spawns, &npcs, &spawn_rows, &forever_flags(&codex, &json!({})), &sides), 2, "the two one-sided NPCs; not the goblin innkeeper nor one with no side");
	assert_eq!(templates["255996"]["side"], "Horde");
	let area_at = |_: u32, x: f64, _: f64| if x > -8500.0 { 16600 } else { 16601 };
	let out = build_hubs(&HubsIn { spawns: &spawns, templates: &templates, moves: None, faction_templates: &factions, area_table: &areas, area_at: &area_at, zone_at: None, maps: &[0] }).unwrap();
	let hubs: Vec<(&str, &str, u64)> = out[0].1.iter().map(|h| (h["side"].as_str().unwrap(), h["name"].as_str().unwrap(), h["guards"].as_u64().unwrap())).collect();
	assert_eq!(hubs, [("Alliance", "Farholde Keep", 1), ("Horde", "Rog'mar", 1)]);
}

// #7021: roaming road patrols (classic-db long patrol radius or Forever wide-spread guard sightings), dynamic
// town-raid response guards and civilian quest givers with guard words in their names must not invent static
// hostile-town bubbles, while fixed town/camp guards stay intact and kited outliers past a city core are trimmed.
#[test]
fn issue_7021_roaming_patrols_reactive_guards_and_civilians_make_no_hostile_hubs() {
	let head = "ID,Faction,FactionGroup,EnemyGroup,Enemies_0,Friend_0\n";
	let rows = "1,1,3,12,0,0\n3,3,3,12,0,0\n4,4,3,12,0,0\n115,115,3,12,0,0\n2,2,5,10,0,0\n5,5,5,10,0,0\n6,6,5,10,0,0\n116,116,5,10,0,0\n11,72,2,4,0,0\n85,76,4,2,0,0\n3681,2740,3,12,0,0\n";
	let factions = csv_rows(&format!("{head}{rows}"));
	let areas = csv_rows("ID,AreaName_lang,ParentAreaID,Flags_0\n1,Zone,0,0\n10,Fixed Camp,1,0\n11,Dalaran,1,0\n12,Terral's Watch,1,0\n");

	// Classic-db: stationary guard stays, patrolling spawn of the same template (r >= 120) is skipped, civilian
	// quest-giver/trainer (ExtraFlags & 0x2) is a service NPC rather than a guard.
	let mut templates = json!({
		"1423": { "name": "Stormwind Guard", "faction": 11, "npcFlags": 1, "extraFlags": 0x400, "rank": 0, "minLevel": 25 },
		"5476": { "name": "Watcher Biggs", "faction": 11, "npcFlags": 2, "extraFlags": 0x10002, "rank": 0, "minLevel": 33 },
		"5690": { "name": "Clyde Kellen", "faction": 85, "npcFlags": 0x13, "extraFlags": 0x10402, "rank": 0, "minLevel": 16 }
	});
	let mut spawns = json!({
		"1423": [[0, 100.0, 100.0, 0.0], [0, 2000.0, 2000.0, 0.0]],
		"5476": [[0, 3000.0, 3000.0, 0.0]],
		"5690": [[0, 4000.0, 4000.0, 0.0]]
	});
	let moves = json!({
		"1423": [[0, 2000.0, 2000.0, 2050.0, 2000.0, 238.1]]
	});

	// Forever-db: roaming Cavalry Guard patrol (median radius >= 200) omitted; reactive Furious guard omitted;
	// Forever quest-giver Watcher Cornelius treated as civilian service NPC; compact Rog'mar Grunt kept;
	// Kirin Tor Enforcer keeps its city core and trims a kited road outlier past 250 yd.
	let npcs: Vec<Value> = [
		json!({ "id": 257080, "name": "Cavalry Guard", "level_min": 42, "rank": 0 }),
		json!({ "id": 259352, "name": "Watcher Cornelius", "level_min": 40, "rank": 0 }),
		json!({ "id": 275022, "name": "Furious Astranaar Sentinel", "level_min": 40, "rank": 0 }),
		json!({ "id": 255996, "name": "Rog'mar Grunt", "level_min": 55, "rank": 0 }),
		json!({ "id": 276215, "name": "Kirin Tor Enforcer", "level_min": 55, "faction_template": 3681, "rank": 0 }),
	]
	.into();
	let sp = |id: u64, x: f64, y: f64| json!({ "id": id, "kind": "npc", "map": 0, "x": x, "y": y });
	let spawn_rows = vec![
		// Cavalry Guard stretched 900 yd down the road (median radius ~300 yd)
		sp(257080, -8200.0, -4600.0),
		sp(257080, -8450.0, -4600.0),
		sp(257080, -8750.0, -4600.0),
		sp(257080, -9100.0, -4600.0),
		// Watcher Cornelius quest giver alone at Terral's Watch
		sp(259352, -8535.0, -4779.0),
		// Reactive town-raid guard
		sp(275022, -6000.0, -6000.0),
		// Compact fixed Rog'mar Grunt camp
		sp(255996, -8080.0, -4800.0),
		sp(255996, -8100.0, -4820.0),
		sp(255996, -8060.0, -4780.0),
		// Fixed Dalaran city guard with one kited road outlier 600 yd away
		sp(276215, -20.0, 30.0),
		sp(276215, -40.0, 50.0),
		sp(276215, 0.0, 20.0),
		sp(276215, -30.0, 40.0),
		sp(276215, 550.0, 440.0),
	];
	let codex = json!({
		"257080": { "faction": "A" },
		"259352": { "faction": "A" },
		"275022": { "faction": "A" },
		"255996": { "faction": "H" },
		"276215": { "faction": "A" }
	});
	let quests = json!({ "9001": { "start": { "npc": [259352] }, "end": { "npc": [] } } });
	add_forever(&mut templates, &mut spawns, &npcs, &spawn_rows, &forever_flags(&codex, &quests), &forever_sides(&codex));

	let area_at = |_: u32, x: f64, _: f64| {
		if x < -8150.0 {
			12
		} else if x < -7000.0 {
			10
		} else if x < 50.0 {
			11
		} else {
			10
		}
	};
	let out =
		build_hubs(&HubsIn { spawns: &spawns, templates: &templates, moves: Some(&moves), faction_templates: &factions, area_table: &areas, area_at: &area_at, zone_at: None, maps: &[0] }).unwrap();
	let hubs = &out[0].1;
	let has_near = |x: f64, y: f64| hubs.iter().any(|h| h["disks"].as_array().unwrap().iter().any(|d| (d[0].as_f64().unwrap() - x).hypot(d[1].as_f64().unwrap() - y) <= 50.0));
	assert!(has_near(100.0, 100.0), "stationary Stormwind Guard stays a hub");
	assert!(!has_near(2000.0, 2000.0), "roaming Stormwind Guard spawn (r=238 yd) is skipped");
	assert!(!has_near(3000.0, 3000.0), "civilian quest giver Watcher Biggs makes no hub");
	assert!(!has_near(4000.0, 4000.0), "civilian trainer Clyde Kellen makes no hub");
	assert!(!has_near(-8450.0, -4600.0), "roaming Cavalry Guard road patrol makes no hub");
	assert!(!has_near(-8535.0, -4779.0), "lone Forever quest giver Watcher Cornelius makes no hub");
	assert!(!has_near(-6000.0, -6000.0), "reactive Furious guard makes no hub");
	assert!(has_near(-8080.0, -4800.0), "compact fixed Rog'mar Grunt camp stays a hub");
	assert!(has_near(-20.0, 30.0), "Kirin Tor Enforcer city core stays a hub");
	assert!(!has_near(550.0, 440.0), "kited Kirin Tor Enforcer road outlier is trimmed");
}

/// The hubs layer built for this checkout (<repo>/data/local/nav-layers/hubs.json), when there is one.
#[test]
fn the_built_layer_alliance_and_horde_towns_are_hubs_of_their_side_goblin_towns_are_none() {
	let file = golden_dir().join("../../../data/local/nav-layers/hubs.json");
	let Ok(text) = std::fs::read_to_string(&file) else {
		eprintln!("skipped: no hubs layer (forge nav layers hubs)");
		return;
	};
	let hubs: Value = serde_json::from_str(&text).unwrap();
	let named = |c: &str, name: &str| -> Vec<Value> { hubs[c].as_array().into_iter().flatten().filter(|h| h["name"] == name).cloned().collect() };
	let disks = |h: &Value| -> Vec<(f64, f64, f64)> { h["disks"].as_array().unwrap().iter().map(|d| (d[0].as_f64().unwrap(), d[1].as_f64().unwrap(), d[2].as_f64().unwrap())).collect() };
	for (c, name, side) in [
		("0", "Southshore", "Alliance"),
		("1", "Astranaar", "Alliance"),
		("1", "Auberdine", "Alliance"),
		("1", "The Crossroads", "Horde"),
		("0", "Tarren Mill", "Horde"),
		("1", "Splintertree Post", "Horde"),
	] {
		let found = named(c, name);
		assert!(!found.is_empty(), "{name} is a hub");
		assert!(found.iter().all(|h| h["side"] == side), "{name} is {side}");
	}
	let brackenwall: Vec<&Value> = hubs["1"].as_array().unwrap().iter().filter(|h| disks(h).iter().any(|&(x, y, _)| (-3149.0 - x).hypot(-2842.0 - y) <= 100.0)).collect();
	assert!(!brackenwall.is_empty() && brackenwall.iter().all(|h| h["side"] == "Horde"), "Brackenwall Village is a Horde hub");
	for (c, name) in [("0", "Stormwind City"), ("0", "Ironforge"), ("0", "Undercity"), ("1", "Orgrimmar"), ("1", "Thunder Bluff"), ("1", "Darnassus")] {
		assert!(!named(c, name).is_empty(), "{name} is a hub");
	}
	for (c, name) in [("0", "Gates of Ironforge"), ("0", "Ruins of Lordaeron")] {
		assert!(named(c, name).is_empty(), "no hub named {name}");
	}
	// #1961: Forever's Dalaran, at its Kirin Tor guards (forever-db spawns) and where the report stood.
	for (x, y) in [(-27.5, 33.0), (-12.0, 199.0), (-11.8, 9.4)] {
		let over: Vec<&Value> = hubs["0"].as_array().unwrap().iter().filter(|h| disks(h).iter().any(|&(hx, hy, r)| (x - hx).hypot(y - hy) <= r)).collect();
		assert!(!over.is_empty() && over.iter().all(|h| h["side"] == "Alliance"), "Forever's Dalaran at ({x}, {y}) is an Alliance hub");
	}
	for (c, name, x, y) in [("0", "Booty Bay", -14297.0, 530.0), ("1", "Ratchet", -956.0, -3754.0), ("1", "Gadgetzan", -7150.0, -3785.0), ("1", "Everlook", 6724.0, -4610.0)] {
		assert!(named(c, name).is_empty(), "{name} is no hub");
		let over: Vec<&Value> = hubs[c].as_array().unwrap().iter().filter(|h| disks(h).iter().any(|&(hx, hy, r)| (x - hx).hypot(y - hy) <= r + 100.0)).collect();
		assert!(over.is_empty(), "no hub within 100 yd of {name}");
	}
}

// A road passage (hub-passages.json): the only road through a hostile post. Its hubs stay listed, and are written with
// passage true when the road crosses one of their disks; the pack marks no cell for them (Hub.passage).
#[test]
fn road_passages_flag_the_hubs_their_road_crosses_and_the_pack_reads_the_flag() {
	let all = passages();
	let algaz = all.iter().find(|p| p.id == "dun-algaz").expect("the Dun Algaz pass is a road passage");
	assert_eq!((algaz.side.as_str(), algaz.map), ("Alliance", 0));
	assert!(algaz.road.len() >= 2);
	let road = [[0.0, 0.0], [100.0, 0.0]];
	assert!(road_crosses(&road, &[50.0, 40.0, 50.0]), "a disk the road runs through");
	assert!(road_crosses(&road, &[130.0, 0.0, 50.0]), "a disk past the road's end that reaches it");
	assert!(!road_crosses(&road, &[50.0, 60.0, 50.0]), "a disk beside the road");
	let hub = |passage: Option<bool>| {
		let mut v = json!({ "id": "alliance-x", "side": "Alliance", "name": "X", "areaId": 1, "disks": [[0, 0, 50]] });
		if let Some(p) = passage {
			v["passage"] = json!(p);
		}
		forge_nav::pack::Hub::from_json(&v).passage
	};
	assert_eq!((hub(Some(true)), hub(None), hub(Some(false))), (true, false, false));
}
