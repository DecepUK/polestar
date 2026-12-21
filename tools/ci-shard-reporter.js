'use strict';
// Node 24 emits a completion for each isolated file, including files
// with no registered tests. Keep these records out of the public baseline.
const path = require('node:path');
const { fileURLToPath } = require('node:url');
const relative = (file) => path.relative(process.cwd(), file.startsWith('file:') ? fileURLToPath(file) : file).split(path.sep).join('/');

module.exports = async function* (source) {
	let seq = 0;
	for await (const { type, data } of source) {
		let row;
		if (type === 'test:complete' && !data.entryFile && data.file && relative(data.name) === relative(data.file)) {
			const error = data.details.error;
			if (error && error.failureType !== 'subtestsFailed') throw error;
			row = { kind: 'file', file: relative(data.file), ms: data.details.duration_ms };
		} else if (type === 'test:pass' || type === 'test:fail') {
			row = { seq: seq++, entry: relative(data.entryFile || data.file), file: relative(data.file), name: data.name, ok: type === 'test:pass', todo: !!data.todo };
		} else if (type === 'test:summary' && !data.file) {
			row = { kind: 'summary', ...data.counts, digest: process.env.CI_INPUT_DIGEST, success: data.success, ms: data.duration_ms, status: data.counts.cancelled ? 1 : 0 };
		} else continue;
		yield JSON.stringify(row) + '\n';
	}
};
