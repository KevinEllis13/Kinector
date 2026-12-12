#!/usr/bin/env bash
# Runs the database privacy tests against a throwaway Postgres database.
# Needs a local Postgres. Set PGHOST/PGPORT/PGUSER if yours is not the default.
set -euo pipefail
DB="kinector_test_$$"
createdb "$DB"
trap 'dropdb "$DB"' EXIT
psql -X -q -v ON_ERROR_STOP=1 -d "$DB" -f "$(dirname "$0")/../supabase/tests/rls_test.sql"
