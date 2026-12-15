#!/usr/bin/env bash
# Fetches the HL7 FHIR validator and the pinned ABDM package into frontend/vendor/.
set -euo pipefail
cd "$(dirname "$0")/../vendor"
[ -f validator_cli.jar ] || curl -L --fail -o validator_cli.jar https://github.com/hapifhir/org.hl7.fhir.core/releases/latest/download/validator_cli.jar
[ -f ndhm.in-6.5.0.tgz ] || curl -L --fail -o ndhm.in-6.5.0.tgz https://packages-cdn.fhir.org/web/ndhm.in-6.5.0.tgz
echo "c12c399cc99edc74d7fb6ea98fe28f91b71145a0  ndhm.in-6.5.0.tgz" | shasum -c -
command -v java >/dev/null 2>&1 && java -version 2>&1 | head -1 || echo "Java 17+ is also required, e.g. brew install openjdk@21"
