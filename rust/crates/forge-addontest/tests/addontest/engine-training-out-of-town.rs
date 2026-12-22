//! Class trainers out of the capitals. #1507 listed sixteen of them by id, so that training with them counts;
//! Core/ClassTrainers.lua places them too, so that a `train class` step, the training reminder and Nearby
//! Services name the trainer of the town the character stands in, not one a continent away (#6115: Kragg in
//! Grom'gol; here the others with a town of their own). Real Core manifest and Nav, stub world.

use forge_addontest::{emitted, Addon, RunAddon};
use serde_json::Value;

// (map, name, c, left, right, top, bottom): the Era frames of the maps they stand on (data/forever/map-frames.json).
const MAPS: [(i64, &str, i32, f64, f64, f64, f64); 8] = [
	(1416, "Alterac Mountains", 0, 783.333, -2016.667, 1500.0, -366.667),
	(1432, "Loch Modan", 0, -1993.75, -4752.083, -4487.5, -6327.083),
	(1435, "Swamp of Sorrows", 0, -2222.917, -4516.667, -9620.833, -11150.0),
	(1440, "Ashenvale", 1, 1700.0, -4066.667, 4672.917, 829.167),
	(1442, "Stonetalon Mountains", 1, 3245.833, -1637.5, 2916.667, -339.583),
	(1444, "Feralas", 1, 5441.667, -1508.333, -2366.667, -7000.0),
	(1445, "Dustwallow Marsh", 1, -975.0, -6225.0, -2033.333, -5533.333),
	(1448, "Felwood", 1, 1641.667, -4108.333, 7133.333, 3300.0),
];

// (npc, name, class, side, race, level, map, x, y): each trainer's own spot, with a character of the class
// standing there, at home in the zone's levels.
const OUT_OF_TOWN: [(i64, &str, &str, &str, &str, i32, i64, f64, f64); 13] = [
	(985, "Malosh", "WARRIOR", "Horde", "Orc", 42, 1435, 44.89, 57.62),
	(986, "Haromm", "SHAMAN", "Horde", "Orc", 42, 1435, 48.19, 57.94),
	(987, "Ogromm", "HUNTER", "Horde", "Orc", 42, 1435, 47.26, 53.43),
	(988, "Kartosh", "WARLOCK", "Horde", "Orc", 42, 1435, 48.65, 55.64),
	(3963, "Danlaar Nightstride", "HUNTER", "Alliance", "Night Elf", 24, 1440, 50.14, 67.95),
	(5501, "Kaerbrus", "HUNTER", "Alliance", "Night Elf", 50, 1448, 61.89, 23.58),
	(8140, "Brother Karman", "PALADIN", "Alliance", "Human", 40, 1445, 67.4, 47.41),
	(8141, "Captain Evencane", "WARRIOR", "Alliance", "Human", 40, 1445, 67.88, 48.41),
	(8142, "Jannos Lighthoof", "DRUID", "Horde", "Tauren", 45, 1444, 75.99, 42.28),
	(8308, "Alenndaar Lapidaar", "HUNTER", "Alliance", "Night Elf", 24, 1442, 52.9, 16.7),
	(9465, "Golhine the Hooded", "DRUID", "Alliance", "Night Elf", 50, 1448, 61.93, 24.54),
	(10930, "Dargh Trueaim", "HUNTER", "Alliance", "Dwarf", 18, 1432, 82.39, 62.4),
	(270459, "Alfina Nightgaze", "DRUID", "Alliance", "Night Elf", 35, 1416, 11.79, 56.59),
];

const SCRIPT: &str = r#"stub.login()
local t = Polestar.Engine.NearestClassTrainer()
local place = Polestar.Nav and Polestar.Nav.nearby and Polestar.Nav.nearby.Find("class")
emit({ trainer = t and t.npc or false, trainerName = t and t.npcName or false, nearby = place and place.id or false, nearbyName = place and place.name or false })"#;

type Zone = (i64, &'static str, i32, f64, f64, f64, f64);

fn frame(&(id, name, c, left, right, top, bottom): &Zone) -> String {
	format!("w.addMap({id}, {{ name = {name:?}, c = {c}, left = {left}, right = {right}, top = {top}, bottom = {bottom} }})")
}

fn name_of(map: i64) -> &'static str {
	MAPS.iter().find(|m| m.0 == map).map(|m| m.1).unwrap()
}

fn run(before: String, script: &str) -> Value {
	emitted(&RunAddon { stubs: vec!["stub_world.lua"], before, addons: vec![Addon::name("Polestar")], script: script.to_string(), ..Default::default() }).remove(0)
}

// #6115's family, the thirteen trainers after Kragg with a town of their own: a character of the class
// standing at the trainer's own spot is sent to that trainer, by the step's and the reminder's pick and by
// Nearby Services alike.
#[test]
fn the_trainers_out_of_the_capitals_are_named_for_a_character_at_their_own_spot_6115() {
	let mut sent_elsewhere = Vec::new();
	for &(npc, name, class, side, race, level, map, x, y) in OUT_OF_TOWN.iter() {
		let before = format!(
			"local w = stub.world\n{}\nw.race, w.raceName, w.faction, w.class = {race:?}, {race:?}, {side:?}, {class:?}\nw.level = {level}\nw.moveTo({map}, {x}, {y}); w.setZone({:?}, \"\")",
			MAPS.iter().map(frame).collect::<Vec<_>>().join("\n"),
			name_of(map)
		);
		let out = run(before, SCRIPT);
		if out["trainer"] != npc || out["nearby"] != npc {
			sent_elsewhere.push(format!("{name} ({npc}): the pick {}/{:?}, Nearby Services {}/{:?}", out["trainer"], out["trainerName"], out["nearby"], out["nearbyName"]));
		}
	}
	assert!(sent_elsewhere.is_empty(), "sent elsewhere:\n{}", sent_elsewhere.join("\n"));
}
