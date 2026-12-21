#!/usr/bin/env bash
# Independent checks on one hosted runner. Wait for every child even when
# an earlier check fails. Small partial lanes run their Node suite here too.
set -eu
declare -A jobs
start() {
	local name=$1
	shift
	"$@" > "$RUNNER_TEMP/$name.log" 2>&1 &
	jobs[$name]=$!
}
start Changelog "$FORGE" changelog check --root .
start Translations "$FORGE" i18n check --root .
if [[ "$LANE" = full || "$AREAS" = *guides* ]]; then
	start "Generated guides" "$FORGE" guide check-generated --checkout .
fi
if [[ -n "$LOCALES" && -n "${BASELINE:-}" ]]; then
	start "Guide texts" tools/ci-guide-texts.sh "$CI_BASE" "$LOCALES"
fi
if [[ "$LANE" = full || "$AREAS" = *lua* ]]; then
	start "Previews build clean" node tools/polestar.js preview
fi
if [[ ${1:-} = single ]]; then
	start Node node tools/ci-shards.js single
fi
rc=0
for name in "${!jobs[@]}"; do
	echo "::group::$name"
	wait "${jobs[$name]}" || { echo "::error::$name failed"; rc=1; }
	cat "$RUNNER_TEMP/$name.log"
	echo "::endgroup::"
done
exit "$rc"
