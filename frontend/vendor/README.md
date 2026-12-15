# HL7 FHIR validator and ABDM package

Stage 1a of the gate runs the official HL7 FHIR validator with the ABDM implementation-guide package
`ndhm.in#6.5.0` (White Paper 3.2.2). The two files below are large, so they are not kept in version
control; run `npm run setup:validator` (from `frontend/`) to fetch them.

| File | Source | Check |
| --- | --- | --- |
| `validator_cli.jar` | https://github.com/hapifhir/org.hl7.fhir.core/releases (tested with 7.0.10) | pin a release for reproducible scores |
| `ndhm.in-6.5.0.tgz` | https://packages-cdn.fhir.org/web/ndhm.in-6.5.0.tgz | SHA-1 `c12c399cc99edc74d7fb6ea98fe28f91b71145a0` (matches the FHIR package registry) |

Requires Java 17 or newer (`brew install openjdk@21`). On first use the validator also downloads the
FHIR R4 core packages into `~/.fhir/packages`; after that it runs offline.
