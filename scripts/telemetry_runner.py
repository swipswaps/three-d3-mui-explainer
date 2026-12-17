"""Executes commands via subprocess.Popen and emits verbatim telemetry on stalls >2s.
Zero subprocess.run usage."""

from pathlib import Path
import os
import subprocess
import sys
import threading
import time


def _popen_capture(cmd: list[str], timeout: float) -> str:
    try:
        proc = subprocess.Popen(
            cmd,
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            text=True,
            bufsize=1,
        )
    except FileNotFoundError as exc:
        return f"[NPM-DIAG] command not found: {cmd[0]} ({exc})\n"
    try:
        out, _ = proc.communicate(timeout=timeout)
        return out or ""
    except subprocess.TimeoutExpired:
        proc.kill()
        out, _ = proc.communicate()
        return (out or "") + f"\n[NPM-DIAG] {cmd[0]} timed out after {timeout}s\n"


def capture_npm_diag() -> None:
    sys.stderr.write("[NPM-DIAG] === npm config ls -l ===\n")
    sys.stderr.write(_popen_capture(["npm", "config", "ls", "-l"], 10.0))
    sys.stderr.write("\n[NPM-DIAG] === proxy env ===\n")
    any_env = False
    for k, v in os.environ.items():
        if "proxy" in k.lower() or "npm_config" in k.lower():
            sys.stderr.write(f"{k}={v}\n")
            any_env = True
    if not any_env:
        sys.stderr.write("(none)\n")
    sys.stderr.write("[NPM-DIAG] === npm ping --verbose ===\n")
    sys.stderr.write(_popen_capture(["npm", "ping", "--verbose"], 15.0))
    sys.stderr.flush()


def run_monitored(cmd: list[str], cwd: Path, stall_sec: float = 2.0, emit_npm_diag: bool = False) -> int:
    proc = subprocess.Popen(
        cmd,
        cwd=str(cwd),
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        text=True,
        bufsize=1,
    )
    last_output_time = time.monotonic()
    start_time = time.monotonic()
    last_line = "<no output yet>"
    lock = threading.Lock()
    stop_event = threading.Event()
    diag_emitted = False

    def reader() -> None:
        nonlocal last_output_time, last_line
        if proc.stdout is None:
            return
        for line in proc.stdout:
            sys.stdout.write(line)
            sys.stdout.flush()
            with lock:
                last_output_time = time.monotonic()
                stripped = line.rstrip("\r\n")
                if stripped:
                    last_line = stripped

    def heartbeat() -> None:
        nonlocal diag_emitted
        while not stop_event.is_set() and proc.poll() is None:
            time.sleep(stall_sec)
            if stop_event.is_set() or proc.poll() is not None:
                break
            now = time.monotonic()
            with lock:
                idle_for = now - last_output_time
                total_for = now - start_time
                snap_line = last_line
            if idle_for >= stall_sec:
                sys.stderr.write(
                    f"[STALL-TELEMETRY >2s] cmd={' '.join(cmd)} pid={proc.pid} "
                    f"total={total_for:.1f}s idle={idle_for:.1f}s last_line={snap_line}\n"
                )
                sys.stderr.flush()
                if emit_npm_diag and not diag_emitted:
                    sys.stderr.write("[STALL-DIAG] First stall; capturing npm diagnostics...\n")
                    sys.stderr.flush()
                    capture_npm_diag()
                    diag_emitted = True

    t_read = threading.Thread(target=reader, daemon=True)
    t_hb = threading.Thread(target=heartbeat, daemon=True)
    t_read.start()
    t_hb.start()

    rc = proc.wait()
    stop_event.set()
    t_read.join(timeout=2.0)
    t_hb.join(timeout=2.0)
    return rc


def main() -> int:
    root = Path(__file__).resolve().parent.parent
    mode = sys.argv[1] if len(sys.argv) > 1 else "verify"

    if mode in ("install", "verify"):
        if not (root / "node_modules").is_dir():
            rc_install = run_monitored(
                ["npm", "install", "--no-audit", "--no-fund",
                 "--fetch-timeout=60000", "--fetch-retries=2"],
                root,
                emit_npm_diag=True,
            )
            if rc_install != 0:
                sys.stderr.write(f"[ERROR] npm install failed with exit code {rc_install}\n")
                return 3

    if mode in ("build", "verify"):
        rc_build = run_monitored(["npm", "run", "build"], root)
        if rc_build != 0:
            sys.stderr.write(f"[ERROR] npm run build failed with exit code {rc_build}\n")
            return 3
        index_html = root / "dist" / "index.html"
        assets_dir = root / "dist" / "assets"
        if not index_html.is_file() or not assets_dir.is_dir():
            sys.stderr.write("[ERROR] Build artifact check failed: missing dist/index.html or dist/assets/\n")
            return 3
        sys.stdout.write(f"[VERIFIED] Built {index_html} and {assets_dir}\n")
        return 0

    if mode == "preview":
        port = sys.argv[2] if len(sys.argv) > 2 else "4173"
        rc_prev = run_monitored(
            ["npm", "run", "preview", "--", "--port", port, "--host", "127.0.0.1"],
            root,
        )
        if rc_prev != 0:
            sys.stderr.write(f"[ERROR] npm run preview exited with status {rc_prev}\n")
            return 3
        return 0

    sys.stderr.write(f"[ERROR] Unsupported mode: {mode}\n")
    return 2


if __name__ == "__main__":
    raise SystemExit(main())
