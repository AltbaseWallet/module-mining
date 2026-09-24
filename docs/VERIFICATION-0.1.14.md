# Mining 0.1.14 verification

The publisher's QLI Client 3.8.10 Windows download can omit Content-Length. The wallet correctly receives the archive, but Mining 0.1.13 converted an unknown total into a permanent 0% display. Mining 0.1.14 shows received bytes and an indeterminate progress bar until a total is available. Quick Start and its action button use the same rule. Known-size and resumed downloads continue to show percentages.

On 2026-09-24, the installed Windows Wallet 0.1.9 / Electron 43.1.1 downloaded and installed QLI Client 3.8.10 through its real renderer IPC bridge in an isolated test profile. The first recorded event reported 905 received bytes with total=0; subsequent events continued increasing with total=0. Completion reported 20,955,944 received/total bytes. Installation finished at 19:09:38 UTC. The miner remained stopped.

Observed archive SHA-256: `b4bf0bcd1f2b190a8228663c7a35bb72520c0a8b919fae8017284c16f1bfe800`. This is the digest of the downloaded publisher artifact, not an independently published upstream signature. The existing publisher-download trust model is unchanged.

Seven browser tests pass in `tests/update-ui.test.cjs`, including unknown totals before and after bytes arrive, kilobyte/megabyte labels, indeterminate progress, resumed 50% progress, completion at 100%, and resetting a new download after completion. Existing update-notification and retry checks also pass. Tests use synthetic public data and mocked host responses; they do not start a miner.

The module remains compatible with wallet API 1.x. No wallet executable, miner executable, pool preset, saved job or user wallet profile is changed by this fix. All builds and automated browser tests were run on Linux pinned to one CPU. The Windows check used the already installed wallet; it did not compile code or perform transactions.
