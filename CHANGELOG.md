# Changelog

## 0.1.14 — Accurate progress for downloads without a known size

- Fix downloads such as QLI Client 3.8.10 appearing stuck at 0% when the publisher omits Content-Length.
- Show received bytes and an indeterminate progress bar until the total size is known; keep percentages for known-size downloads.
- Apply the same progress display to Quick Start, its action button, miner downloads and module downloads.
- Show the connection phase before the first bytes arrive, and reset progress correctly between downloads.
- Add browser regression checks for missing sizes, byte counts, resumed downloads and completion.
- Preserve wallet API compatibility, miner binaries, pool settings and saved jobs. No wallet binary update is required.

## 0.1.13 — GrandPool defaults and new mining coins

- Add GrandPool presets for BTC, BCH, DGB, PPC, ZEC, MWC, PRL, XEL and NEXA: regular and solo endpoints in France, Kazakhstan and the United States.
- Prefer the GrandPool France regular pool for new jobs while preserving saved job endpoints.
- Add Rigel 1.23.2 support for XelisHash v3 and NexaPow on supported NVIDIA Windows/Linux systems; show its 2% developer fee.
- Display external ASIC configuration with the active wallet payout address, TLS/TCP endpoints and worker username. ASIC coin entry no longer opens the installation screen or substitutes another coin.
- Keep Nonsense solo mining and configurable official CPU worker processes.
- Verify all nine GrandPool defaults in an isolated Electron GUI and test all nine France TLS endpoints without submitting shares.

See [verification and platform limits](docs/VERIFICATION-0.1.13.md).

## 0.1.12 — Reload all runtime code after a module update

- Fix the stale one-worker restriction after updating a running wallet from Mining 0.1.9.
- Package the runtime as one ESM entry with only Node built-in imports. The existing wallet's versioned entry URL now refreshes adapters, validation and process supervision together.
- Keep the signed installer and wallet API unchanged. No wallet binary update is required.
- Add a regression test that reproduces cached transitive imports, upgrades without restarting Node and validates three CPU workers on Linux and Windows.
- Exercise three fixture processes and complete group Stop through the packaged runtime.

The prior 0.1.10/0.1.11 checks covered fresh-runtime mining and package installation,
but missed multi-worker compilation immediately after an in-process upgrade.
This release adds that missing check. Mining notifications and CPU controls remain
as in 0.1.11. See [verification](docs/VERIFICATION-0.1.12.md).

## 0.1.11 — Mining update notifications

- Show available module updates on the Mining dashboard and in coin Quick Start.
- Open module update settings directly from the notification.
- Refresh update availability while Mining stays open and after returning to a hidden view.
- Retry failed checks after five minutes without reusing the host's cached error; coalesce overlapping requests.
- Report HTTP and host errors instead of incorrectly announcing that the module is up to date.
- Make dashboard Refresh request a fresh module update check.
- Preserve the existing signed installer, Nonsense CPU worker controls, other miners and coin catalog.
- Add browser regression coverage for notifications, explicit installation, failures and update timing.

Only the optional Mining module changes. Wallet binaries and the mining gateway are unchanged.
For an existing 0.1.9/0.1.10 installation, use Mining > Advanced mining tools > Module > Check for updates.
See [verification and limits](docs/VERIFICATION-0.1.11.md).

## 0.1.10 — configurable Nonsense CPU workers

- Remove the NNN CPU slider's fixed maximum of one. Quick Start, the expert
  editor and saved jobs now use the detected logical CPU count.
- Run one unmodified official Nonsense 2.3.0 miner process per selected CPU
  thread, with one Go execution thread per process. The miner still downloads
  from its official GitHub release; no miner executable is bundled.
- Aggregate hashrates across workers, exclude stale readings and label each
  worker's output in the existing job log.
- Stop every worker together. Clean up partial startup and failed workers;
  the existing wallet host manages the group as one mining job.
- Preserve one-worker jobs and all other coin/miner definitions. Wallet 0.1.8
  remains compatible and does not require a wallet update.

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
