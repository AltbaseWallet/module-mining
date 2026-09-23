# Mining 0.1.13 verification

Checked on 2026-09-23 UTC against GrandPool's public blockchain, pool and endpoint APIs.

The catalog contains all nine pool coins, 54 region/mode presets and the exact TCP/TLS ports returned by GrandPool. Regular France presets are recommended for new jobs. Existing jobs retain their stored endpoints. GrandPool reports 0% regular pool fees and 1% solo fees in its API; the catalog follows that API.

The isolated Electron GUI opened BTC, BCH, ZEC, PPC, DGB, MWC, PRL, XEL and NEXA individually. All nine selected the GrandPool France regular preset. ASIC coins displayed external-device settings and a synthetic wallet payout address; PRL, XEL and NEXA used the local-miner setup. Every requested icon loaded. No miner was installed or started by this test.

Runtime fixtures cover Rigel algorithm/fee configuration, saved job endpoint preservation, signed updates and Nonsense multi-worker startup/stop with fixture executables. TLS connections to all nine France pool endpoints succeeded with certificate verification enabled. No mining share or wallet transaction was submitted.

Rigel requires supported NVIDIA hardware on Windows or Linux. External ASICs must be configured on the device using the displayed settings. macOS has no supported local GPU miner for the three GrandPool GPU algorithms in this release. No physical ASIC, NVIDIA mining run, Windows desktop runtime or macOS desktop runtime was available for this check. These are configuration/protocol and fixture checks, not proof of payout or share acceptance.

Wallet 0.1.9 adds the seven new wallet coins. Older wallets can install this signed Mining module, but cannot supply identities for coins absent from their wallet registry. Nonsense solo operation remains available through its existing adapter.
