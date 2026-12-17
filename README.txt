how we got here
Built a single-shot, idempotent generator for a Three.js, D3.js, and Material UI interactive explainer with dependency management, >2s stall telemetry, GitHub Pages provisioning/monitoring, legacy issue inspection, git identity auto-configuration, credential helper canonicalization, and xdg-open launch support.

where we are
Includes a React + Vite + Three.js + D3.js + @mui/material application, a Popen-based telemetry runner, a GitHub Actions Pages workflow, and automated gh / gh api checks with credential helper canonicalization, git identity auto-config from gh api user, GraphQL repo-missing detection, artifact presence verification, non-fast-forward push recovery, and deployment status matching.

how to use
1. Run: bash ship_explainer_pages_v16.sh [repo-name] [--public|--private] [--local-only] [--no-open]
2. Local build check: python3 scripts/telemetry_runner.py verify
3. Local preview: python3 scripts/telemetry_runner.py preview 4173
