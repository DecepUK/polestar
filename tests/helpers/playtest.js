'use strict';
const path = require('node:path');
const { needs } = require('./data');
const { findLua } = require('../../tools/lib/lua');

const PACKS = path.join(__dirname, '..', 'fixtures', 'packs');
const hasLua = (() => {
	try {
		return !!findLua();
	} catch {
		return false;
	}
})();
const skip = needs('quests.json') || (!hasLua && 'no Lua 5.1');

const lines = (out) => out.split('\n').filter(Boolean);

module.exports = { PACKS, hasLua, skip, lines };
