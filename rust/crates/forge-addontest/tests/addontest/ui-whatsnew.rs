//! What's new (addon/Polestar/UI/WhatsNew.lua) against the real Core + Theme + UI manifests and the fake Engine of
//! tests/lua/stub_ui.lua: once per account on the first login after an update (PolestarDB.whatsNewSeen older than
//! the newest notes, or missing on an account from before the window), never on a fresh install (the welcome
//! instead), not again once seen; held back in combat, in an instance and while the welcome is up; reopened by
//! /polestar whatsnew; "Open the guide list" opens the guide list on its home view. The newest notes are never
//! behind the release the TOC carries, and every note's setting is one the settings have.

use forge_addontest::{emitted, Addon, RunAddon};
use serde_json::{json, Value};

const FILES: [&str; 3] = ["Core/Core.xml", "Theme/Theme.xml", "UI/UI.xml"];

// An account that saw the 0.5.0 notes, updated to 0.5.1.
const UPDATED: &str = "PolestarDB = { schema = 1, settings = {}, welcomeSeen = 1, whatsNewSeen = \"0.5.0\" }";
// An account from before the window: no flag at all.
const OLD_ACCOUNT: &str = "PolestarDB = { schema = 1, settings = {}, welcomeSeen = 1 }";
const CHAR_SEEN: &str = "PolestarCharDB = { schema = 1, welcomeSeen = 1 }";

// uistub.install marks the welcome and the notes seen for every other UI test; here the account and the
// character keep what their saved variables (and the addon loading) made of them.
const HEAD: &str = r#"local savedSeen = PolestarDB and PolestarDB.welcomeSeen
local savedChar = PolestarCharDB and PolestarCharDB.welcomeSeen
local savedNew = PolestarDB and PolestarDB.whatsNewSeen
uistub.install()
Polestar.DB().welcomeSeen = savedSeen
Polestar.CharState().welcomeSeen = savedChar
Polestar.DB().whatsNewSeen = savedNew"#;

const TAIL: &str = r#"stub.login()
local WN = Polestar.UI.WhatsNew
function shown() return PolestarWhatsNew ~= nil and PolestarWhatsNew:IsShown() end
function welcome() return PolestarWelcome ~= nil and PolestarWelcome:IsShown() end
function plain(s) return (s:gsub("|c%x%x%x%x%x%x%x%x", ""):gsub("|r", "")) end"#;

fn run_with(script: &str, saved: Option<String>, before: &str) -> Value {
	emitted(&RunAddon {
		stubs: vec!["stub_ui.lua"],
		addons: vec![Addon::files("Polestar", &FILES)],
		saved: saved.map(|s| ("Polestar".to_string(), s)).into_iter().collect(),
		script: format!("{HEAD}\n{before}\n{TAIL}\n{script}"),
		..Default::default()
	})
	.remove(0)
}

fn updated() -> Option<String> {
	Some(format!("{UPDATED}\n{CHAR_SEEN}"))
}

#[test]
fn after_an_update_it_shows_once_a_few_seconds_after_login_and_got_it_closes_it_for_good() {
	let out = run_with(
		r#"
		local atLogin = shown()
		stub.advance(4)
		local after = shown()
		local title = PolestarWhatsNew.Hero.Title:GetText()
		local flag = PolestarDB.whatsNewSeen
		PolestarWhatsNew.GotIt:Click()
		emit({ atLogin = atLogin, after = after, title = title, flag = flag, closed = not shown(), latest = WN.LATEST,
			welcome = welcome() })"#,
		updated(),
		"",
	);
	assert_eq!(
		out,
		json!({ "atLogin": false, "after": true, "title": "What's new in Polestar 0.5.1", "flag": "0.5.1", "closed": true,
			"latest": "0.5.1", "welcome": false }),
		"opening it marks the account, so a reload or logout with it up does not repeat it"
	);
	// The next login, with what the first one saved.
	let again = run_with(
		"stub.advance(10)\nemit({ shown = shown() })",
		Some(format!("PolestarDB = {{ schema = 1, settings = {{}}, welcomeSeen = 1, whatsNewSeen = \"{}\" }}\n{CHAR_SEEN}", out["flag"].as_str().unwrap())),
		"",
	);
	assert_eq!(again["shown"], false, "not again after Got it");
}

#[test]
fn an_account_from_before_the_window_has_updated_so_it_shows() {
	let out = run_with("stub.advance(4)\nemit({ shown = shown(), flag = PolestarDB.whatsNewSeen })", Some(format!("{OLD_ACCOUNT}\n{CHAR_SEEN}")), "");
	assert_eq!(out, json!({ "shown": true, "flag": "0.5.1" }));
}

#[test]
fn the_newest_notes_are_0_5_1_and_an_account_that_saw_0_5_0_gets_them_at_login_not_0_5_0_s_again() {
	let out = run_with(
		r#"
		local versions = {}
		for i, entry in ipairs(WN.NOTES) do versions[i] = entry.version end
		local atLogin = { shown = shown(), flag = PolestarDB.whatsNewSeen }
		stub.advance(4)
		emit({ versions = versions, latest = WN.LATEST, atLogin = atLogin, shown = shown(),
			title = PolestarWhatsNew.Hero.Title:GetText(), flag = PolestarDB.whatsNewSeen })"#,
		updated(),
		"",
	);
	assert_eq!(out["versions"][0], "0.5.1", "0.5.1's notes come first, the newest: {}", out["versions"]);
	assert_eq!(out["versions"][1], "0.5.0", "0.5.0's stay behind them");
	assert_eq!(out["versions"][2], "0.4.5");
	assert_eq!(out["versions"][3], "0.4.4");
	assert_eq!(out["latest"], "0.5.1");
	assert_eq!(out["atLogin"], json!({ "shown": false, "flag": "0.5.0" }), "not before its few seconds");
	assert_eq!(out["shown"], true, "an account that read 0.5.0's notes gets 0.5.1's at login");
	assert_eq!(out["title"], "What's new in Polestar 0.5.1", "not 0.5.0's title and notes again");
	assert_eq!(out["flag"], "0.5.1", "and is marked as having seen them");
}

// Fitz on 0.4.4-rc2.4: "there is no Polestar whatsnew for 0.4.4". The release sets every TOC's `## Version`
// (`forge release version`, a candidate's `x.y.z-rcN` too); the newest notes must be that release's x.y.z or
// newer, or players updating to it get no What's new. A hotfix (x.y.z.N) shows its x.y.z's notes.
#[test]
fn the_newest_notes_are_not_behind_the_release_the_toc_carries() {
	let toc = std::fs::read_to_string(forge_addontest::run::root().join("addon/Polestar/Polestar.toc")).unwrap();
	let version = toc.lines().find_map(|l| l.strip_prefix("## Version:")).map(str::trim).expect("## Version line");
	let release: Vec<u32> = version.split('-').next().unwrap().split('.').take(3).map(|n| n.parse().unwrap()).collect();
	let out = run_with("emit({ latest = WN.LATEST })", updated(), "");
	let latest: Vec<u32> = out["latest"].as_str().unwrap().split('.').map(|n| n.parse().unwrap()).collect();
	assert!(latest >= release, "the TOC says {version}: What's new's newest notes ({}) are older, so players updating see none", out["latest"]);
}

// A note's `setting` opens the settings on that setting's row: each one, in every release's notes, is a key the
// settings show, on a row of its own or (the window's mode, ui.compact and ui.minimal) on the cards row that sets it.
// The whole addon on the world stub (as settings-coverage.rs runs it), so every page registers its rows.
#[test]
fn every_notes_setting_is_a_setting_with_a_row() {
	let out = emitted(&RunAddon {
		stubs: vec!["stub_world.lua"],
		addons: vec![Addon::name("Polestar")],
		login: true,
		script: r#"stub.advance(1)
		assert(Polestar.UI.LoadOptions())
		local O, missing, keys = Polestar.UI.Options, {}, 0
		local function cardsRow(key)
			for _, c in ipairs(O.AllControls()) do if c.kind == "cards" and c.watch and c.watch[key] then return c end end
		end
		for _, entry in ipairs(Polestar.UI.WhatsNew.NOTES) do
			for _, note in ipairs(entry.notes) do
				if note.setting then
					keys = keys + 1
					if not (O.HomeControl(note.setting) or cardsRow(note.setting)) then missing[#missing + 1] = entry.version .. " " .. note.setting end
				end
			end
		end
		emit({ missing = table.concat(missing, ", "), keys = keys })"#
			.to_string(),
		..Default::default()
	})
	.remove(0);
	assert_eq!(out["missing"], "", "notes whose setting the settings don't have");
	assert!(out["keys"].as_u64().unwrap() >= 8, "the notes' settings were all checked: {}", out["keys"]);
}

#[test]
fn a_fresh_install_gets_the_welcome_not_whats_new_even_after_the_welcome_closes() {
	let out = run_with(
		r#"
		stub.advance(4)
		local during = { welcome = welcome(), shown = shown() }
		PolestarWelcome.Skip:Click()
		stub.advance(10)
		emit({ during = during, after = shown(), flag = PolestarDB.whatsNewSeen })"#,
		None,
		"",
	);
	assert_eq!(out, json!({ "during": { "welcome": true, "shown": false }, "after": false, "flag": "0.5.1" }));
}

#[test]
fn in_combat_it_waits_for_the_fight_to_end() {
	let out = run_with(
		r#"
		stub.advance(4)
		local during = { shown = shown(), flag = PolestarDB.whatsNewSeen }
		stub.inCombat = false
		stub.fire("PLAYER_REGEN_ENABLED")
		emit({ during = during, after = shown(), flag = PolestarDB.whatsNewSeen })"#,
		updated(),
		"stub.inCombat = true",
	);
	assert_eq!(out, json!({ "during": { "shown": false, "flag": "0.5.0" }, "after": true, "flag": "0.5.1" }));
}

#[test]
fn a_new_character_on_an_updated_account_gets_the_welcome_first_and_whats_new_once_it_closes() {
	let out = run_with(
		r#"
		stub.advance(4)
		local during = { welcome = welcome(), shown = shown() }
		stub.advance(10)
		local still = shown()
		PolestarWelcome.Skip:Click()
		emit({ during = during, still = still, after = shown(), welcome = welcome() })"#,
		Some(UPDATED.to_string()),
		"",
	);
	assert_eq!(out, json!({ "during": { "welcome": true, "shown": false }, "still": false, "after": true, "welcome": false }));
}

#[test]
fn in_an_instance_or_battleground_it_waits_until_the_player_is_back_in_the_world() {
	let out = run_with(
		r#"
		stub.advance(4)
		local during = shown()
		uistub.instance = nil
		stub.fire("PLAYER_ENTERING_WORLD")
		stub.advance(4)
		emit({ during = during, after = shown() })"#,
		updated(),
		"uistub.instance = \"pvp\"",
	);
	assert_eq!(out, json!({ "during": false, "after": true }));
}

#[test]
fn polestar_whatsnew_and_about_reopen_it_once_seen() {
	let out = run_with(
		r#"
		stub.advance(10)
		local atLogin = shown()
		SlashCmdList.POLESTAR("whatsnew")
		local slash = shown()
		PolestarWhatsNew:Hide()
		Polestar.Fire("SHOW_WHATSNEW")
		emit({ atLogin = atLogin, slash = slash, event = shown() })"#,
		Some(format!("PolestarDB = {{ schema = 1, settings = {{}}, welcomeSeen = 1, whatsNewSeen = \"0.5.1\" }}\n{CHAR_SEEN}")),
		"",
	);
	assert_eq!(out, json!({ "atLogin": false, "slash": true, "event": true }));
}

#[test]
fn open_the_guide_list_keeps_whats_new_open_and_opens_the_guide_list_on_its_home_view_with_suggested_for_you() {
	let out = run_with(
		r#"
		Polestar.UI.Picker.SetView("browse")
		stub.advance(4)
		local before = shown()
		PolestarWhatsNew.GuideList:Click()
		emit({ before = before, stillOpen = shown(), picker = PolestarPicker ~= nil and PolestarPicker:IsShown(),
			view = Polestar.UI.Picker.View() })"#,
		updated(),
		"",
	);
	assert_eq!(out, json!({ "before": true, "stillOpen": true, "picker": true, "view": "home" }));
}

#[test]
fn it_says_what_changed_in_six_notes_in_order_and_keeps_the_window_within_one_screen() {
	let out = run_with(
		r#"
		WN.Show()
		WN.SetTab("highlights")
		local F = PolestarWhatsNew
		local notes = {}
		for i, n in ipairs(F.Body.Notes) do
			if n.Head:IsShown() then notes[i] = { head = n.Head:GetText(), text = plain(n.Text:GetText()) } end
		end
		local escape = false
		for _, n in ipairs(UISpecialFrames) do if n == "PolestarWhatsNew" then escape = true end end
		local sf = F.Scroll
		local view, content, top = sf.psView, sf.psContent, sf:GetVerticalScroll()
		emit({ notes = notes, site = F.Site:GetText(), gotIt = F.GotIt.Label:GetText(), list = F.GuideList.Label:GetText(),
			escape = escape, height = F:GetHeight(), view = view, content = content, top = top })"#,
		updated(),
		"",
	);
	let heads: Vec<&str> = out["notes"].as_array().unwrap().iter().map(|n| n["head"].as_str().unwrap()).collect();
	assert_eq!(heads, ["3D walking routes", "Group Finder", "Compact mode", "Super compact", "Smoother play", "Fixes from your reports"], "0.5.1's six notes, in order");
	assert_eq!(out["notes"][0]["text"], "The arrow follows caves under hills, leads you through doors and finds a way back up after a drop.");
	assert_eq!(out["notes"][5]["text"], "Repeatable reputation quests reset each round. Report a guide problem with /polestar report.");
	assert_eq!(out["escape"], true, "Escape closes it");
	let h = out["height"].as_f64().unwrap();
	assert!(h > 300.0 && h <= 636.0, "the window keeps within one screen: {h}");
	assert_eq!(out["top"], 0.0, "it opens at the top");
}

// A note about a setting leads to it: the whole note answers the pointer (a chevron on its heading's line, its text
// clear of it) and a click opens the settings on that setting's row, lit, while keeping What's new open behind it
// (only Got it or the X closes What's new). A note with no setting stays text: no click, no chevron.
#[test]
fn a_note_about_a_setting_opens_the_settings_on_its_row_and_the_others_stay_text() {
	let out = run_with(
		r#"
		WN.Show()
		WN.SetTab("highlights")
		local linked, plainNotes, note = {}, {}, nil
		for _, n in ipairs(PolestarWhatsNew.Body.Notes) do
			if n.Head:IsShown() then
				local head = n.Head:GetText()
				if rawget(n, "Hit") and n.Hit:IsShown() then linked[#linked + 1] = head else plainNotes[#plainNotes + 1] = head end
				if head == "Super compact" then note = n end
			end
		end
		local chevron = { note.Chevron:IsShown(), note.Text:GetWidth() < PolestarWhatsNew.Body:GetWidth() - 28 }
		note.Hit:Click()
		local O = Polestar.UI.Options
		local c = O.ControlByKey("ui.minimal")
		-- Super compact has no row of its own: its home is the Mode cards that set it.
		if not c then for _, x in ipairs(O.AllControls()) do if x.kind == "cards" and x.watch and x.watch["ui.minimal"] then c = x end end end
		local pill = rawget(O.view, "psPills") and O.view.psPills[c]
		local w = O.view.cache[c] or (pill and pill:GetParent():GetParent()) or (O.view.extras[c] and O.view.extras[c]:GetParent())
		emit({ linked = linked, plain = plainNotes, chevron = chevron, stillOpen = shown(), settings = PolestarOptions:IsShown(),
			lit = w ~= nil and rawget(w, "psFlash") ~= nil and w.psFlash:IsShown() })"#,
		updated(),
		"",
	);
	assert_eq!(out["linked"], json!(["Group Finder", "Super compact"]), "the notes linked to settings");
	assert_eq!(out["plain"].as_array().unwrap().len(), 4, "the other four stay text");
	assert_eq!(out["chevron"], json!([true, true]), "a chevron, the text clear of it");
	assert_eq!(out["stillOpen"], true, "What's new stays open until Got it or X");
	assert_eq!(out["settings"], true, "the settings open");
	assert_eq!(out["lit"], true, "on the setting's row, lit");
}
