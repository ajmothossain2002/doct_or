#!/usr/bin/env python3
"""Cross-platform task runner for Doctor ERP.

Usage:
    python tasks.py                 # list available tasks
    python tasks.py <task> [args]   # run a task
"""
from __future__ import annotations

import argparse
import http.client
import json
import os
import shutil
import subprocess
import sys
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent
ENV_FILE = ROOT / ".env"
ENV_EXAMPLE = ROOT / ".env.example"

COMPOSE_PROD = ["docker", "compose", "-f", "docker-compose.yml"]
COMPOSE_DEV = ["docker", "compose", "-f", "docker-compose.yml", "-f", "docker-compose.dev.yml"]


def load_env_map() -> dict[str, str]:
    values: dict[str, str] = {}
    if not ENV_FILE.exists():
        return values
    for raw_line in ENV_FILE.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, val = line.split("=", 1)
        values[key.strip()] = val.strip().strip('"').strip("'")
    return values


def run(cmd: list[str], cwd: Path = ROOT) -> int:
    print(f"\n$ {' '.join(cmd)}\n", flush=True)
    try:
        return subprocess.run(cmd, cwd=cwd).returncode
    except FileNotFoundError as exc:
        print(f"ERROR: Command not found ({exc.filename}). Is it installed and on PATH?", file=sys.stderr)
        return 1


def ensure_docker_ready() -> bool:
    result = subprocess.run(
        ["docker", "info", "--format", "{{.ServerVersion}}"],
        cwd=ROOT,
        capture_output=True,
        text=True,
    )
    if result.returncode != 0:
        print(
            "ERROR: Docker Engine is not reachable. Start Docker Desktop / Docker Engine and retry.",
            file=sys.stderr,
        )
        return False
    return True


def ensure_env_file(check_placeholders: bool = False) -> bool:
    if not ENV_FILE.exists():
        print(
            "ERROR: .env file is missing. Run 'python tasks.py bootstrap' first and configure secrets.",
            file=sys.stderr,
        )
        return False

    if check_placeholders:
        env_map = load_env_map()
        placeholder_keys = [
            key
            for key in ("POSTGRES_PASSWORD", "JWT_ACCESS_SECRET", "BOOTSTRAP_ADMIN_PASSWORD")
            if "change_me" in env_map.get(key, "").lower()
            or env_map.get(key, "") in ("", "ChangeMe@12345")
        ]
        if placeholder_keys:
            print(
                f"WARNING: Placeholder/default credentials detected in .env for: {', '.join(placeholder_keys)}.\n"
                "         Update these before exposing this deployment outside localhost.",
                file=sys.stderr,
            )
    return True


# ─── Tasks ───────────────────────────────────────────────────────────────────

def t_bootstrap(_args: argparse.Namespace) -> int:
    """Copy .env.example to .env if .env does not already exist."""
    if ENV_FILE.exists():
        print(f".env already exists at {ENV_FILE} — leaving untouched.")
        return 0
    if not ENV_EXAMPLE.exists():
        print("ERROR: .env.example not found.", file=sys.stderr)
        return 1
    shutil.copyfile(ENV_EXAMPLE, ENV_FILE)
    print(f"Created {ENV_FILE} from .env.example. Update secrets before deploying.")
    return 0


def t_dev(args: argparse.Namespace) -> int:
    """Start development stack with Vite HMR, backend watch, and DB port 5432."""
    if not ensure_docker_ready() or not ensure_env_file():
        return 1
    cmd = COMPOSE_DEV + ["up"]
    if not args.no_build:
        cmd.append("--build")
    if args.detach:
        cmd.extend(["-d", "--wait"])
        rc = run(cmd)
        if rc == 0:
            port = load_env_map().get("FRONTEND_PORT", "8080")
            print(
                f"\nDev stack running in background -> http://localhost:{port}\n"
                "Tip: Run 'python tasks.py logs' to tail live logs, or run 'python tasks.py dev' (without -d) for foreground terminal logs."
            )
        return rc
    return run(cmd)


def t_dev_down(_args: argparse.Namespace) -> int:
    """Stop development stack containers (preserves database volume)."""
    if not ensure_docker_ready():
        return 1
    return run(COMPOSE_DEV + ["down"])


def t_prod(args: argparse.Namespace) -> int:
    """Build and start production stack detached (Nginx on 8080, DB private)."""
    if not ensure_docker_ready() or not ensure_env_file(check_placeholders=True):
        return 1
    cmd = COMPOSE_PROD + ["up", "-d"]
    if not args.no_build:
        cmd.append("--build")
    return run(cmd)


def t_deploy(args: argparse.Namespace) -> int:
    """Alias for 'prod' — deploy production Docker Compose stack."""
    return t_prod(args)


def t_build(_args: argparse.Namespace) -> int:
    """Build production Docker images for backend and frontend."""
    if not ensure_docker_ready() or not ensure_env_file():
        return 1
    return run(COMPOSE_PROD + ["build"])


def t_down(_args: argparse.Namespace) -> int:
    """Stop and remove containers (preserves database volume)."""
    if not ensure_docker_ready():
        return 1
    return run(COMPOSE_PROD + ["down"])


def t_restart(args: argparse.Namespace) -> int:
    """Restart running services (optionally pass service names)."""
    if not ensure_docker_ready():
        return 1
    return run(COMPOSE_PROD + ["restart", *args.services])


def t_ps(_args: argparse.Namespace) -> int:
    """Show container status and health checks."""
    if not ensure_docker_ready():
        return 1
    return run(COMPOSE_PROD + ["ps"])


def t_logs(args: argparse.Namespace) -> int:
    """Tail container logs (optionally pass service names: db, backend, frontend)."""
    if not ensure_docker_ready():
        return 1
    return run(COMPOSE_PROD + ["logs", "-f", *args.services])


def t_health(_args: argparse.Namespace) -> int:
    """Check Docker service status and probe /api/v1/health via Nginx."""
    if not ensure_docker_ready():
        return 1
    ps_rc = run(COMPOSE_PROD + ["ps"])
    env_map = load_env_map()
    port = env_map.get("FRONTEND_PORT", "8080")
    url = f"http://localhost:{port}/api/v1/health"
    print(f"Probing {url} ...")
    try:
        with urllib.request.urlopen(url, timeout=5) as resp:
            payload = json.loads(resp.read().decode("utf-8"))
            print(f"HTTP {resp.status}: {json.dumps(payload)}")
            return 0 if ps_rc == 0 and payload.get("success") else 1
    except (http.client.HTTPException, urllib.error.URLError, TimeoutError, json.JSONDecodeError) as exc:
        print(f"ERROR: Health probe failed: {exc}", file=sys.stderr)
        return 1


def t_migrate(_args: argparse.Namespace) -> int:
    """Run pending SQL migrations inside the backend container."""
    if not ensure_docker_ready():
        return 1
    return run(COMPOSE_PROD + ["exec", "-T", "backend", "node", "dist/database/migrate.js"])


def t_seed(_args: argparse.Namespace) -> int:
    """Run idempotent role, permission, and Super Admin seeds in backend container."""
    if not ensure_docker_ready():
        return 1
    return run(COMPOSE_PROD + ["exec", "-T", "backend", "node", "dist/database/seed.js"])


def t_test(_args: argparse.Namespace) -> int:
    """Run backend typecheck and Vitest suite against PostgreSQL."""
    if not ensure_docker_ready() or not ensure_env_file():
        return 1
    if run(COMPOSE_DEV + ["up", "-d", "--wait", "db"]) != 0:
        return 1
    npm_cmd = "npm.cmd" if os.name == "nt" else "npm"
    if run([npm_cmd, "run", "typecheck"], cwd=ROOT / "backend") != 0:
        return 1
    return run([npm_cmd, "test"], cwd=ROOT / "backend")


def t_clean(args: argparse.Namespace) -> int:
    """DANGER: Stop containers AND delete the pgdata volume (drops all DB data)."""
    if not ensure_docker_ready():
        return 1
    if not args.yes:
        reply = input("This will DELETE all PostgreSQL data in volume 'pgdata'. Type 'yes' to continue: ")
        if reply.strip().lower() != "yes":
            print("Aborted.")
            return 1
    return run(COMPOSE_PROD + ["down", "-v"])


# ─── CLI Parser ──────────────────────────────────────────────────────────────

def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description="Doctor ERP cross-platform task runner",
        formatter_class=argparse.RawDescriptionHelpFormatter,
    )
    sub = parser.add_subparsers(dest="command", metavar="<task>")

    sub.add_parser("bootstrap", help=t_bootstrap.__doc__)

    p_dev = sub.add_parser("dev", help=t_dev.__doc__)
    p_dev.add_argument("-d", "--detach", action="store_true", help="Run dev stack in background")
    p_dev.add_argument("--no-build", action="store_true", help="Skip image rebuild (useful offline)")

    sub.add_parser("dev-down", help=t_dev_down.__doc__)

    p_prod = sub.add_parser("prod", help=t_prod.__doc__)
    p_prod.add_argument("--no-build", action="store_true", help="Skip image rebuild")

    p_deploy = sub.add_parser("deploy", help=t_deploy.__doc__)
    p_deploy.add_argument("--no-build", action="store_true", help="Skip image rebuild")

    sub.add_parser("build", help=t_build.__doc__)
    sub.add_parser("down", help=t_down.__doc__)

    p_restart = sub.add_parser("restart", help=t_restart.__doc__)
    p_restart.add_argument("services", nargs="*", help="Optional service names")

    sub.add_parser("ps", help=t_ps.__doc__)

    p_logs = sub.add_parser("logs", help=t_logs.__doc__)
    p_logs.add_argument("services", nargs="*", help="Optional service names")

    sub.add_parser("health", help=t_health.__doc__)
    sub.add_parser("migrate", help=t_migrate.__doc__)
    sub.add_parser("seed", help=t_seed.__doc__)
    sub.add_parser("test", help=t_test.__doc__)

    p_clean = sub.add_parser("clean", help=t_clean.__doc__)
    p_clean.add_argument("-y", "--yes", action="store_true", help="Skip confirmation prompt")

    return parser


def main() -> int:
    parser = build_parser()
    args = parser.parse_args()
    if not args.command:
        parser.print_help()
        return 0

    handlers = {
        "bootstrap": t_bootstrap,
        "dev": t_dev,
        "dev-down": t_dev_down,
        "prod": t_prod,
        "deploy": t_deploy,
        "build": t_build,
        "down": t_down,
        "restart": t_restart,
        "ps": t_ps,
        "logs": t_logs,
        "health": t_health,
        "migrate": t_migrate,
        "seed": t_seed,
        "test": t_test,
        "clean": t_clean,
    }
    return handlers[args.command](args)


if __name__ == "__main__":
    sys.exit(main())
