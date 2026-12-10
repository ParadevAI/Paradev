#!/usr/bin/env bash
# setup.sh for a cloud workspace: the variables arrive in this process's own
# environment rather than a checkout's .env, and there is no machine state to
# copy. Runs from the start hook on every boot and does nothing after the
# first — a workspace's database and .env are ours to set up, not something
# the platform should carry a phase for.
set -uo pipefail

PARADEV_SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "$PARADEV_SCRIPT_DIR/.." && pwd)"
# shellcheck source=/dev/null
source "$PARADEV_SCRIPT_DIR/lib/common.sh"
# shellcheck source=/dev/null
source "$PARADEV_SCRIPT_DIR/lib/setup/steps.sh"
# shellcheck source=/dev/null
source "$PARADEV_SCRIPT_DIR/lib/admin.sh"
cd "$ROOT_DIR" || exit 1

# The environment's variables, as a file, because step_write_env copies one.
# install -m 600 and the trap because that file holds every secret the
# environment carries.
cloud_write_environment_env() {
  local out="$1"
  local tmp
  tmp="$(mktemp)"
  # shellcheck disable=SC2064
  trap "rm -f '$tmp'" RETURN
  while IFS= read -r -d '' entry; do
    local key="${entry%%=*}"
    local value="${entry#*=}"
    case "$key" in
      E2E_VERCEL_SANDBOX_TOKEN|E2E_VERCEL_SANDBOX_TEAM_ID|E2E_VERCEL_SANDBOX_PROJECT_ID) key="${key#E2E_}" ;;
      SUPERSET_*|PARADEV_TERMINAL_ID|PARADEV_PANE_ID|PARADEV_TAB_ID|PARADEV_ORGANIZATION_ID|PARADEV_WORKSPACE_ID|PARADEV_WORKSPACE_NAME|PARADEV_WORKSPACE_PATH|PARADEV_ROOT_PATH|PARADEV_SANDBOX_WORKSPACE_ID|PARADEV_ENV|PARADEV_HOST_AGENT_HOOK_URL|PARADEV_HOME_DIR|HOST_SERVICE_*|VERCEL_*|IS_SANDBOX|PATH|HOME|PWD|OLDPWD|SHLVL|_|DISPLAY|TERM|SHELL|HOSTNAME|LANG|LC_*|NODE_ENV|PORT|TMUX*|USER|LOGNAME|MAIL|DEBIAN_FRONTEND) continue ;;
    esac
    [[ "$key" =~ ^[A-Za-z_][A-Za-z0-9_]*$ ]] || continue
    if [[ "$value" == *$'\n'* ]]; then
      local escaped="${value//\\/\\\\}"
      escaped="${escaped//\"/\\\"}"; escaped="${escaped//\$/\\\$}"; escaped="${escaped//\`/\\\`}"
      escaped="${escaped//$'\n'/\\n}"
      printf '%s="%s"\n' "$key" "$escaped" >> "$tmp"
    elif [[ "$value" != *"'"* ]]; then
      printf "%s='%s'\n" "$key" "$value" >> "$tmp"
    else
      local escaped="${value//\\/\\\\}"
      escaped="${escaped//\"/\\\"}"; escaped="${escaped//\$/\\\$}"; escaped="${escaped//\`/\\\`}"
      printf '%s="%s"\n' "$key" "$escaped" >> "$tmp"
    fi
  done < <(env -0)
  install -m 600 "$tmp" "$out"
}

# The branch name is derived, so this is how the script knows it already ran:
# the workspace's .env names its own database.
already_set_up() {
  [ -f "$ROOT_DIR/.env" ] || return 1
  grep -q "cloud-${SUPERSET_SANDBOX_WORKSPACE_ID}" "$ROOT_DIR/.env"
}

# Every boot renews the branch's lease, including a boot that sets up nothing.
# Returns 1 when the branch is gone ([archive] deleted it, or it expired), so
# setup runs again instead of keeping a .env for a deleted database.
renew_cloud_branch_lease() {
  local branches branch_id
  branches="$(neonctl branches list --project-id "${NEON_PROJECT_ID:-}" --output json)" || {
    warn "Could not list Neon branches to renew the lease"
    return 0
  }
  branch_id="$(echo "$branches" | jq -r ".[] | select(.name == \"$SUPERSET_WORKSPACE_NAME\") | .id // empty")"
  if [ -z "$branch_id" ]; then
    warn "No Neon branch named $SUPERSET_WORKSPACE_NAME; setting up again"
    return 1
  fi
  renew_neon_branch_lease "$branch_id" "${NEON_PROJECT_ID:-}"
}

cloud_setup_main() {
  # Cloud workspaces share a display name, so the branch is named after the id.
  # The whole id: the first block alone is 8 hex characters, and two
  # workspaces that collided would silently share one database.
  export SUPERSET_WORKSPACE_NAME="cloud-${SUPERSET_SANDBOX_WORKSPACE_ID}"
  # A cloud workspace's branch expires unless a boot renews it, so a box that
  # is archived or abandoned releases its branch without running any hook.
  export NEON_BRANCH_LEASE_DAYS=7

  FAILED_STEPS=()
  SKIPPED_STEPS=()

  # The ParadevAI/admin checkout, when the environment has that repository too.
  local admin_dir=""
  admin_dir="$(admin_checkout_dir)" || admin_dir=""

  if already_set_up && renew_cloud_branch_lease; then
    echo "This workspace already has its database and .env"
    [ -n "$admin_dir" ] || return 0
    step_setup_admin_checkout "$admin_dir" || step_failed "Set up admin checkout"
    print_summary "Cloud setup (admin checkout)"
    return
  fi

  # The environment's variables land in .env beside the checkout either way —
  # step_write_env copies this file there. What this keeps out of the checkout
  # is the intermediate, and its mode.
  local env_source
  env_source="$(mktemp -d)"
  # shellcheck disable=SC2064
  trap "rm -rf '$env_source'" EXIT
  export SUPERSET_ROOT_PATH="$env_source"
  cloud_write_environment_env "$env_source/.env" || step_failed "Read the environment"
  set -a
  # shellcheck source=/dev/null
  . "$env_source/.env"
  set +a

  step_install_dependencies || step_failed "Install dependencies"
  step_setup_neon_branch || step_failed "Set up Neon branch"
  allocate_port_base || step_failed "Allocate port base"
  step_write_env || step_failed "Write .env file"
  step_seed_env_placeholders || step_failed "Seed .env placeholders"
  ( set -a; . "$ROOT_DIR/.env"; set +a; NODE_ENV=development bun run db:seed-dev ) ||
    step_failed "Seed dev account"
  ( set -a; . "$ROOT_DIR/.env"; set +a; bun run db:seed-cloud-auth-token ) ||
    step_failed "Seed personal auth token"
  ( set -a; . "$ROOT_DIR/.env"; set +a; bun run db:seed-cloud-mobile-token ) ||
    step_failed "Seed mobile dev token"
  if [ -n "$admin_dir" ]; then
    step_setup_admin_checkout "$admin_dir" || step_failed "Set up admin checkout"
  fi

  print_summary "Cloud setup"
}

cloud_setup_main "$@"
