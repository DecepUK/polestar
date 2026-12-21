'use strict';
const { test } = require('node:test');
const { check, groups, skip } = require('./helpers/skin-audit');

for (const group of groups('default', 2)) {
	test(`skin audit: ${group.tabStyle || group.layout || 'default'} · ${group.looks.map((l) => l.id).join(', ')}`, { timeout: 15 * 60 * 1000, skip }, () => check(group));
}
