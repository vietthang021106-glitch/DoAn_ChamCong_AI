# PBL4 fine-tuned clone — review snapshot

This branch contains source and documentation copied from the separate fine-tuned test clone for architecture review. It contains no production runtime data.

## Intentionally excluded

- `.env` values and credentials; `.env.example` contains variable names only.
- Face photos, embeddings, galleries, datasets, database dumps, logs, caches, virtual environments, and generated build output.
- ONNX model binaries and PyTorch checkpoints. Model profile metadata remains for review; obtain artifacts through the approved local handoff.
- Account seeding helpers and SQL migrations that insert, drop, or modify account data.
- Bootstrap SQL seed rows; only schema-only DDL extracts are under `schema/`.

The two fine-tuned integration reports are included. Absolute local user paths in those copies were replaced with placeholders. The source clone itself was not modified.
