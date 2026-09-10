# Changelog

## 0.1.9 — Nonsense CPU solo mining

- Add a separate Nonsense adapter and coin entry to the existing optional
  Mining module. Retain all 24 previous coin entries and their miners.
- Download the official Nonsense 2.3.0 CPU miner from
  `nonsense-project/nonsense` for Windows x64 or Linux x64 when the user starts
  a job. Reuse installed miners on subsequent starts; include no miner
  executables in the module or wallet packages.
- Add remote Altbase NNN Solo and local-node RPC presets. Use the selected
  wallet's public payout address without SSH credentials or wallet secrets.
- Support the official miner's one CPU worker and light dataset. Normalize
  its hashrate output for existing wallet hosts and preserve the original log.
- Keep connecting jobs stoppable. Display NNN block acceptance counters as
  unavailable because the upstream miner does not log acceptance responses.
- Include the optional mining-only node gateway source, with pinned Go
  dependencies, compressed gRPC support and request-filter tests.
- Keep the normal signed module update contract in
  `AltbaseWallet/module-mining`; the host wallet remains on version 0.1.8.

The official NNN miner has no GPU backend or macOS release package. Linux GUI
start, upstream download, hashrate and Stop were tested; a submitted block was
independently found on two synchronized nodes. Windows adapter arguments and
the official Windows archive were checked, but this version was
not run on Windows or macOS. Nonsense 2.3.0 can log a shutdown panic after
SIGTERM; the wallet still completes Stop without restarting the stopped job.
