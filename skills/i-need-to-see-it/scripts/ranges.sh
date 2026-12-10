#!/usr/bin/env bash
# Print several pieces of several files at one ref in a single call, with line numbers.
#
#   ranges.sh <repo> <ref> <piece>...
#
# A piece is   <path>:<from>-<to>[,<from>-<to>...]   those lines
#         or   <path>:/<regex>/                      the whole function around each match
#
# Example: ranges.sh . v1.8.4 pkg/a.go:120-180,300-340 'pkg/b.go:/^func \(m \*mounter\) Unmount\(/'
set -euo pipefail

repo=$1 ref=$2
shift 2

lines() {       # <path> <from>-<to>
  local path=$1 from=${2%-*} to=${2#*-}
  echo "== $path:$2 @ $ref"
  git -C "$repo" show "$ref:$path" |
    awk -v from="$from" -v to="$to" 'NR >= from && NR <= to { printf "%d\t%s\n", NR, $0 }'
}

functions() {   # <path> <regex>
  local path=$1 regex=$2
  echo "== $path /$regex/ @ $ref"
  git -C "$repo" grep -n --function-context -E -e "$regex" "$ref" -- "$path" |
    sed "s|^$ref:$path[:-]||" || echo "(no match)"
}

for piece in "$@"; do
  path=${piece%%:*} what=${piece#*:}
  if [[ $what == /*/ ]]; then
    what=${what#/}
    functions "$path" "${what%/}"
  else
    for range in ${what//,/ }; do lines "$path" "$range"; done
  fi
done
