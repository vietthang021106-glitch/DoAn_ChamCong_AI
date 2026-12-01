# GitHub review upload audit

- Repository: `https://github.com/vietthang021106-glitch/DoAn_ChamCong_AI`
- Branch: `snapshot/finetuned-clone-review-20261201`
- Base: remote `main` at `5e8d9561433b8499d0a116dd071dcb08712dc854` (verified before branch creation).
- Source: sanitized source copied from the separate fine-tuned test clone. The source clone and production directory were not edited by this packaging step.

## Included

Application PHP/Python source, AI1 and face-engine integration, frontend templates/styles/scripts, model profile metadata, tests, startup/stop scripts, selected project documentation, the two fine-tuned integration reports, and schema-only SQL extracts.

## Excluded

- `.env` and credentials; only `.env.example` with blank secret values is included.
- Face images, embeddings, gallery, DigiFace dataset, database dumps, logs, runtime/cache/build output, and virtual environments.
- ONNX binaries and PyTorch checkpoints. The source test that requires those binaries consequently cannot pass in this source-only branch.
- Account seed/demo-data helpers; SQL bootstrap INSERT rows; destructive/data-changing account migrations.
- A dummy URL in one negative test was changed only in this review copy to remove a credential-looking string while retaining its user-info rejection case.

## Verification

- `python -m compileall -q .`: PASS.
- Full `python -m pytest -q`: 76 passed, 1 failed. The sole failure checks that model-profile ONNX paths exist; those binary artifacts are intentionally excluded from this source review branch.
- Regression suite excluding only that artifact-presence test: 76 passed, 1 deselected.
- Focused sanitized URL regression test: 12 passed.
- PHP lint: NOT RUN (PHP CLI is not installed in this environment).
- Security scan: no embedded credential assignments, credential URLs, private-key blocks, email addresses, local user paths, face images, model/checkpoint binaries, database dumps, or SQL INSERT statements found in the snapshot. Startup/stop scripts read the test DB secret from a local external secret file; that secret file is not included.
- SQL Server schema extract: 12 CREATE TABLE definitions. MariaDB schema extract: 15 CREATE TABLE definitions. No seed/data statements are present.

This branch is for source review and is not a runnable deployment bundle without separately supplied model binaries and local credentials.
