'use strict';
// Painted zone headers in addon/Polestar/Media/Zones (UI.ZoneArt.Banner):
// every shipped .blp is a valid 512x256 opaque DXT1 BLP2 with a full mipmap
// chain, every file is referenced by BANNER_SLUG in UI/ZoneArt.lua (no dead
// textures), and every shipped leveling guide's zone resolves to a banner.

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { decodeBlp } = require('../tools/lib/planner/art/blp');
const { TextureCache } = require('../tools/preview/render');

const ROOT = path.join(__dirname, '..');
const ADDON = path.join(ROOT, 'addon');
const ZONES_DIR = path.join(ADDON, 'Polestar', 'Media', 'Zones');

function bannerSlugs() {
	const src = fs.readFileSync(path.join(ADDON, 'Polestar', 'UI', 'ZoneArt.lua'), 'utf8');
	const block = /local BANNER_SLUG = \{([\s\S]*?)\n\}/.exec(src);
	assert.ok(block, 'ZoneArt.lua defines BANNER_SLUG');
	const map = new Map();
	for (const m of block[1].matchAll(/\[(\d+)\]\s*=\s*"([a-z0-9-]+)"/g)) {
		map.set(Number(m[1]), m[2]);
	}
	return map;
}

function shippedGuides() {
	const out = [];
	for (const dir of fs.readdirSync(ADDON).filter((d) => /^Polestar_(Guides|Experimental)/.test(d))) {
		const file = path.join(ADDON, dir, 'Guides.lua');
		if (!fs.existsSync(file)) continue;
		for (const block of fs.readFileSync(file, 'utf8').split('RegisterGuide({').slice(1)) {
			const head = block.slice(0, block.indexOf('steps = '));
			const id = (/\bid = "([^"]+)"/.exec(head) || [])[1];
			const cat = (/\bcategory = "([^"]+)"/.exec(head) || [])[1];
			const zone = /\bzone = (\d+),/.exec(head);
			out.push({ file: dir, id, cat, zone: zone ? Number(zone[1]) : null });
		}
	}
	return out;
}

test('every shipped zone banner is a valid 512x256 opaque DXT1 BLP2 with 10 mip levels and is referenced in ZoneArt.lua', () => {
	const slugs = bannerSlugs();
	const used = new Set(slugs.values());
	const files = fs.readdirSync(ZONES_DIR).filter((f) => f.endsWith('.blp')).sort();
	assert.ok(files.length >= 46, `expected at least 46 zone banners, found ${files.length}`);

	const onDisk = new Set();
	for (const f of files) {
		const slug = f.replace(/\.blp$/, '');
		onDisk.add(slug);
		assert.ok(used.has(slug), `${f} is unreferenced in ZoneArt.lua BANNER_SLUG`);
		const b = decodeBlp(fs.readFileSync(path.join(ZONES_DIR, f)));
		assert.equal(b.width, 512, `${f} width`);
		assert.equal(b.height, 256, `${f} height`);
		assert.equal(b.format, 'dxt1', `${f} format`);
		assert.equal(b.alphaDepth, 0, `${f} opaque DXT1`);
		assert.equal(b.hasMips, true, `${f} hasMips`);
		assert.equal(b.mips.length, 10, `${f} 10 mip levels`);
		assert.equal(b.mips[0].rgba.length, 512 * 256 * 4, `${f} mip 0 decoded RGBA`);
	}

	const missing = [...used].filter((slug) => !onDisk.has(slug));
	assert.deepEqual(missing, [], 'every BANNER_SLUG entry has a shipped .blp file');
});

test('every shipped leveling guide and every non-continent guide resolves to a painted zone banner', () => {
	const slugs = bannerSlugs();
	const CONTINENTS = new Set([947, 1414, 1415]);
	const guides = shippedGuides();
	const leveling = guides.filter((g) => g.cat === 'Leveling');
	assert.ok(leveling.length >= 60, `expected leveling guides, found ${leveling.length}`);
	const missingLeveling = leveling.filter((g) => !slugs.has(g.zone)).map((g) => `${g.id}: zone ${g.zone}`);
	assert.deepEqual(missingLeveling, []);
	const missingOther = guides.filter((g) => !CONTINENTS.has(g.zone) && !slugs.has(g.zone)).map((g) => `${g.id}: zone ${g.zone}`);
	assert.deepEqual(missingOther, []);
});

test('preview TextureCache decodes shipped BLP2 zone banners', () => {
	const cache = new TextureCache(path.join(ADDON, 'Polestar', 'Media', 'UI'));
	const tex = cache.load('Zones/mulgore');
	assert.ok(tex, 'Zones/mulgore loaded');
	assert.equal(tex.w, 512);
	assert.equal(tex.h, 256);
	assert.equal(tex.px.length, 512 * 256 * 4);
});
