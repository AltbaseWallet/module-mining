# Mining 0.1.10 verification

This update changes the optional Mining module. It does not change the wallet,
the official miner binaries or the node-side gateway.

## CPU selection and worker lifecycle

The official Nonsense 2.3.0 executable has one hashing worker and no threads
option. Mining 0.1.10 launches one official process for each CPU thread selected
in the GUI. Each process has GOMAXPROCS=1. All processes remain part of one
managed job, using the selected RPC endpoint and public payout address.

The job log prefixes each worker's output. Hashrates are added together and
samples older than 30 seconds are excluded. Stop ends all workers. A failed
worker stops the group so the existing host's restart policy applies to the
complete job. Partial startup and a worker arriving during cleanup are also
handled. No shell, replacement miner or bundled executable is introduced.

## Completed checks

- All 23 module tests passed. They cover the existing miner adapters and
  configurations, four-worker compilation, aggregate hashrate, stale samples,
  complete Stop, worker failure and partial-start cleanup.
- The Linux GUI test used the published
  `Altbase-Wallet-Linux-x86_64-v0.1.8.AppImage`, extracted without recompilation.
  Its embedded package metadata was verified as 0.1.8.
- Quick Start's CPU slider had a maximum of 8 on the test machine. Selecting
  2 produced two processes of the unchanged official Nonsense 2.3.0 miner.
  Both reported hashrates. The wallet displayed their aggregate, reaching
  250 H/s during the bounded run. Process CPU-time sampling over 20 seconds
  measured approximately two cores in use.
- Stop from the GUI completed, and neither test miner remained running.
  The saved job's slider was then changed from 2 to 3; the new value persisted.
- The same two-worker GUI check also passed with Wallet 0.1.7.
- All previous coin, miner and pool definitions are preserved. The module
  continues downloading the official NNN miner from its existing GitHub URL.
- Compilation was pinned to CPU 0 with one build worker. The one-core build
  limit does not limit the CPU count selected for mining.

Tests used a separate profile containing public address fixtures and no seed
or wallet vault. GUI windows ran on a separate virtual display and were closed
afterward. No wallet transaction was signed, sent or confirmed.

## Platform and upstream limits

The official NNN miner is available for Windows x64 and Linux x64. It has no
GPU backend or macOS package. The Mining module itself still has Windows,
Linux, macOS Intel and macOS Apple Silicon packages.

The Windows runtime check could not proceed: the SSH relay reset the
connection before sending its SSH protocol banner. Windows launch arguments
are covered by adapter tests; its existing process-tree stop mechanism is
used for every worker. A native Windows multi-worker run is not claimed.

More workers require more CPU, memory and RPC connections. A running job must
be stopped before its CPU count can be changed. The official miner's native
log files can contain interleaved worker output; the module's job log labels
workers separately. The upstream shutdown-logger issue and lack of explicit
block-acceptance acknowledgements described for 0.1.9 still apply.

## Correction to the 0.1.9 test-host identification

The cached Linux test payload previously described as Wallet 0.1.8 actually
contains package metadata version 0.1.7. Its Mining host manager and trust
configuration are byte-identical to the published 0.1.8 AppImage. This update
checks the actual 0.1.8 AppImage directly and records the two GUI runs
separately. Previous 0.1.9 test outcomes remain recorded, with this correction
to the identity of the cached test application.
