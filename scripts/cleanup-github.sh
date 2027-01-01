#!/usr/bin/env bash
# 过渡固件、双启动 U-Boot、GPT 分区各保留最新一条 Release/Tag，并清理其余和工作流旧运行。
set -euo pipefail

: "${GITHUB_REPOSITORY:?GITHUB_REPOSITORY 未设置}"
: "${GITHUB_RUN_ID:?GITHUB_RUN_ID 未设置}"
API="repos/${GITHUB_REPOSITORY}"
WORKFLOW_FILE="${GITHUB_WORKFLOW_REF#*/.github/workflows/}"
WORKFLOW_FILE="${WORKFLOW_FILE%%@*}"
RUNS_API="${API}/actions/workflows/${WORKFLOW_FILE}/runs"
log() { echo "[cleanup] $*"; }

retry() {
	local n=1
	while [ "$n" -le 3 ]; do
		if "$@" >/dev/null 2>&1; then return 0; fi
		sleep 2
		n=$((n + 1))
	done
	return 1
}

# 1) 发布页：按家族各保留最新一条 Release（过渡固件 / 双启动 U-Boot），删除其余 Release（连带删除其 tag）
get_latest_release() {
	local prefix="$1"
	gh api --paginate "${API}/releases?per_page=100" \
		--jq ".[] | select(.tag_name | startswith(\"${prefix}\")) | .tag_name" \
		2>/dev/null | head -1 || true
}

KEEP_TRANSITION="$(get_latest_release "transition-ax1800pro-")"
KEEP_UBOOT="$(get_latest_release "uboot-ax1800pro-dualboot-")"
KEEP_GPT="$(get_latest_release "gpt-ax1800pro-")"
KEEP_TAGS=""
[ -n "$KEEP_TRANSITION" ] && KEEP_TAGS="$KEEP_TAGS $KEEP_TRANSITION"
[ -n "$KEEP_UBOOT" ] && KEEP_TAGS="$KEEP_TAGS $KEEP_UBOOT"
[ -n "$KEEP_GPT" ] && KEEP_TAGS="$KEEP_TAGS $KEEP_GPT"
log "保留 Release 家族: transition=${KEEP_TRANSITION:-none} uboot=${KEEP_UBOOT:-none} gpt=${KEEP_GPT:-none}"

while IFS= read -r tag; do
	[ -n "$tag" ] || continue
	case " $KEEP_TAGS " in
		*" $tag "*) continue ;;
	esac
	log "删除旧 Release: ${tag}"
	if ! retry gh release delete "$tag" --repo "$GITHUB_REPOSITORY" --yes --cleanup-tag; then
		log "WARN: 删除 Release 失败: ${tag}"
	fi
done < <(gh api --paginate "${API}/releases?per_page=100" --jq '.[].tag_name // empty' 2>/dev/null || true)

# 2) Tags：只保留各 Release 家族最新 Release 对应的 tag
while IFS= read -r tag; do
	[ -n "$tag" ] || continue
	case " $KEEP_TAGS " in
		*" $tag "*) continue ;;
	esac
	enc="$(printf '%s' "$tag" | jq -sRr @uri)"
	log "删除旧 Tag: ${tag}"
	if ! retry gh api -X DELETE "${API}/git/refs/tags/${enc}"; then
		log "WARN: 删除 Tag 失败: ${tag}"
	fi
done < <(gh api --paginate "${API}/tags?per_page=100" --jq '.[].name // empty' 2>/dev/null || true)

# 3) 工作流运行记录：仅保留当前工作流的本次运行，删除该工作流更早的运行。
while IFS=' ' read -r rid status; do
	[ -n "${rid:-}" ] || continue
	[ "$rid" -lt "$GITHUB_RUN_ID" ] || continue
	if [ "${status:-}" != "completed" ]; then
		log "取消旧工作流运行: ${rid} (${status:-unknown})"
		gh api -X POST "${API}/actions/runs/${rid}/cancel" >/dev/null 2>&1 || true
		for _ in $(seq 1 30); do
			st="$(gh api "${API}/actions/runs/${rid}" --jq '.status // empty' 2>/dev/null || true)"
			[ "$st" = "completed" ] && break
			sleep 2
		done
	fi
	log "删除旧工作流运行: ${rid}"
	ok=0
	for _ in $(seq 1 6); do
		if gh api -X DELETE "${API}/actions/runs/${rid}" >/dev/null 2>&1; then
			ok=1
			break
		fi
		sleep 3
	done
	[ "$ok" = 1 ] || log "WARN: 删除工作流运行失败: ${rid}"
done < <(gh api --paginate "${RUNS_API}?per_page=100" --jq '.workflow_runs[] | "\(.id) \(.status)"' 2>/dev/null || true)

# 4) 终检：Release / Tag 各最多 3 条（过渡固件 + U-Boot + GPT），当前工作流不残留比本次更早的运行
sleep 2
REL_COUNT="$(gh api --paginate "${API}/releases?per_page=100" --jq '.[].id' 2>/dev/null | grep -c . || true)"
TAG_COUNT="$(gh api --paginate "${API}/tags?per_page=100" --jq '.[].name' 2>/dev/null | grep -c . || true)"
REL_COUNT="${REL_COUNT:-0}"; TAG_COUNT="${TAG_COUNT:-0}"
OLD_RUN="$(gh api --paginate "${RUNS_API}?per_page=100" --jq ".workflow_runs[] | select(.id < ${GITHUB_RUN_ID}) | .id" 2>/dev/null | head -1 || true)"
log "清理完成：releases=${REL_COUNT} tags=${TAG_COUNT} older_runs=${OLD_RUN:-none}"
[ "$REL_COUNT" -le 3 ] || { log "ERROR: Release 数量异常: ${REL_COUNT}"; exit 1; }
[ "$TAG_COUNT" -le 3 ] || { log "ERROR: Tag 数量异常: ${TAG_COUNT}"; exit 1; }
[ -z "$OLD_RUN" ] || { log "ERROR: 仍有旧工作流运行: ${OLD_RUN}"; exit 1; }
