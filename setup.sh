#!/usr/bin/env bash
# Setup virtual environment and verify both MuJoCo simulators (macOS / Linux).
# Usage: bash setup.sh
set -euo pipefail
cd "$(dirname "$0")"

PY=${PYTHON:-python3}
echo ">> Python: $($PY --version)"

if [ ! -d .venv ]; then
  $PY -m venv .venv
fi
.venv/bin/pip install -q --upgrade pip
.venv/bin/pip install -q -r requirements.txt

.venv/bin/python ai_rover_sim.py --headless | tail -1
.venv/bin/python front_steer_sim.py --headless | tail -1
echo ">> Done."
