#!/bin/sh
# Semgrep, for the AI-DLC security check (PRD 19.9), in a Python environment of its own: every package pinned by version and hash
# in semgrep.txt beside this file. Used by apps/api/Dockerfile and docker-compose.dev.yml.
set -e
apt-get update
apt-get install -y --no-install-recommends python3-venv
rm -rf /var/lib/apt/lists/*
python3 -m venv /opt/semgrep
/opt/semgrep/bin/pip install --no-cache-dir --require-hashes --only-binary :all: -r "$(dirname "$0")/semgrep.txt"
ln -s /opt/semgrep/bin/semgrep /opt/semgrep/bin/pysemgrep /usr/local/bin/
