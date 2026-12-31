# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project follows [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.1.0] - 2026-12-31

### Added

- `/default-model` command that opens a searchable model list and writes the picked model as the startup default.
- Direct `provider/model` argument, `show` status output, and `--session` to switch the running session too.
- Fuzzy search over provider, model id, and display name, with the session model and configured default marked.
- Persisted defaults written through Pi's settings manager, verified by reading the file back.
- Unit coverage for filtering, ordering, resolution, settings writes, and command behavior.
- Package validation and GitHub Actions CI.

[0.1.0]: https://github.com/jparr721/pi-default-model/releases/tag/v0.1.0
