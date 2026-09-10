# Mining 0.1.9 verification

This document records the checks completed before publication on 2026-09-11.
It distinguishes local update fixtures from live upstream miner and node checks.

## Scope and results

- The standard released Linux Wallet 0.1.8 was used without changing its
  Mining host implementation. Tests used a separate, seed-free QA profile.
- Its module installer upgraded the bundled 0.1.6 module to signed 0.1.9
  using local fixtures for the GitHub metadata and archive responses.
  All packaged file hashes and the module signature were verified. No
  miner executable was installed as part of the module installation.
- The existing NNN coin-page Mining button selected the wallet's public
  payout address and the Altbase NNN Solo endpoint. Start downloaded the
  official upstream Linux 2.3.0 ZIP and installed the miner through the
  existing wallet installer. The UI displayed a positive hashrate, and
  Stop ended the managed job without restarting it.
- The live GUI run completed at 2026-09-10T23:33:07Z. Read-only verification
  at 2026-09-10T23:36:08Z found the submitted block on both synchronized
  NNN nodes. Both reported it as a chain block. Its payout script matched
  the selected public address, and child coinbase outputs were found.
- All 16 module tests passed, including all 40 declared combinations of
  coin, algorithm, miner and platform. All 24 prior coin entries remain
  unchanged; NNN brings the catalog to 25 coins.
- Both gateway tests passed: the request whitelist and a compressed gRPC
  round trip with rejection of a subsequent non-mining request. The live
  remote gateway also returned a synchronized node status and forwarded
  the block mined during the GUI check.
- Compilation was restricted to CPU 0 with one build worker.

## Exact upstream artifacts

Official release: https://github.com/nonsense-project/nonsense/releases/tag/v2.3.0

| Platform | ZIP SHA-256 |
| --- | --- |
| Linux x64 | `c207fcf0e0fc746ec4b88bb225142afc7ba3345d685eb9cf5c005c7402595301` |
| Windows x64 | `d552b51e05b5416a19ddef9c566952e3bbd2dc7d547fc2dfdd67f4d6670da786` |

Both archives were downloaded and inspected; their hashes matched the
upstream release evidence. These archives are downloaded separately from
the official project and are not included in the Altbase module package.

## Limits

- Before publication, the Altbase module download was tested with the exact
  local release assets and the original wallet's installer using mocked
  HTTP responses. Post-publication download checks are recorded separately
  in the GitHub release notes.
- Windows adapter arguments and archive layout were checked; the current
  module was not run on Windows. NNN has no official macOS binary or GPU
  backend. The platform-labelled module archives contain the same portable
  module code and do not add unsupported miner platforms.
- The official miner logs block submission but not acceptance responses.
  NNN acceptance/rejection counters remain unavailable; submitted blocks
  need independent node or explorer verification.
- Nonsense 2.3.0 can print a logger shutdown panic after SIGTERM. Stop still
  completes and the host does not restart a job stopped by the user.
- The QA profile's portfolio used fixtures with balance refresh disabled;
  its Syncing labels were not observations of user-wallet balances. The
  QA window was closed after testing and the regular wallet profile was
  reopened. The Mining test is not a fresh all-coin balance audit.

No wallet transactions were signed or broadcast. Mining submitted a newly
mined block. Wallet profiles, secret material and local logs are not included
in this source export.
