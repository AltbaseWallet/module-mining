# Altbase Wallet Mining Module Research Catalog

Research snapshot: 2026-07-15

This document inventories mining support for every coin currently declared in
`AltbaseWallet/src/coin-modules`. It is intended to become the source material
for a separately downloadable Mining module. It is not a recommendation to mine
any coin, use any pool, or trust any third-party binary.

## Quick navigation

- **Pool lists:** [complete pool lists by coin](#complete-pool-lists-by-coin)
- **Miner lists:** [miner software registry](#miner-software-registry)
- **Coin details:** [coin-by-coin catalog](#coin-by-coin-catalog)
- **Provider identities:** [market-provider and pool-directory map](#production-market-provider-and-pool-directory-identity-map)
- **Module design:** [recommended module catalog model](#recommended-module-catalog-model)

## Scope and completeness

Mining software and pool availability change continuously. In this catalog,
"full list" means every public miner and pool that could be found in official
project documentation, official/community repositories, pool websites, and
live pool directories on the research date. It does not mean that every listed
service is online, trustworthy, profitable, open to registration, or compatible
with every current network fork.

Entries are classified as follows:

- **Verified current**: documented by the coin project or visibly operating.
- **Current candidate**: advertises support, but must pass a real share/payout
  test before being enabled in the module.
- **Historical/legacy**: useful for reference but must not be offered by default.
- **Dynamic directory**: the authoritative list is too large or volatile to
  freeze safely; the module should refresh a signed catalog instead.

Pool fees, payout thresholds, ports, TLS support, regions, and payment methods
must be fetched from a signed remote manifest and health-checked at runtime.
Hard-coding those values in the desktop application would become stale quickly.

## Wallet inventory

| # | Wallet id | Display name | Wallet ticker | Mining algorithm | Practical hardware | Mining state |
|---:|---|---|---|---|---|---|
| 1 | `bitcoin` | Bitcoin | BTC | SHA-256d | ASIC | Active |
| 2 | `bitcoin2` | Bitcoin II | BC2 | SHA-256d | ASIC | Active, small network |
| 3 | `bitcoincashii` | Bitcoin Cash II | BCH2 | SHA-256d | ASIC | Active, small network |
| 4 | `btgs` | BTGS Coin | BTGS | SHA-256d | ASIC | Active, small network |
| 5 | `capstash` | CapStash | CAPS in wallet, CAP upstream | WhirlpoolX/Whirlpool-512 | GPU | Active, small network |
| 6 | `ckb` | Nervos CKB | CKB | Eaglesong | ASIC | Active |
| 7 | `epic` | Epic Cash | EPIC | RandomX + ProgPoW + Cuckatoo31+ | CPU, GPU, limited ASIC lane | Active |
| 8 | `firo` | Firo | FIRO | FiroPoW | GPU, 8 GB recommended | Active |
| 9 | `hypercoin` | Hypercoin | HRC | SHA-256d | ASIC | Active, small network |
| 10 | `junkcoin` | Junkcoin | JKC | Scrypt AuxPoW | Scrypt ASIC | Active |
| 11 | `kaspa` | Kaspa | KAS | kHeavyHash | ASIC | Active; GPU is historical |
| 12 | `kerrigan` | Kerrigan | KER in wallet, KRGN upstream | X11 + KawPoW + Equihash 200,9 + 192,7 | ASIC and GPU | Active, multi-algorithm |
| 13 | `litecoinii` | Litecoin II | LC2 | Scrypt | Scrypt ASIC | Active, small network |
| 14 | `mydogecoin` | MyDogecoin | MYDOGE | Scrypt AuxPoW | Scrypt ASIC | Active, small network |
| 15 | `neoxa` | Neoxa | NEOX | KawPoW | GPU | Active |
| 16 | `pearl` | Pearl | PRL | PearlHash / proof of useful work | GPU | Active, young network |
| 17 | `pepecoin` | Pepecoin | PEPE in wallet, PEP upstream | Scrypt AuxPoW | Scrypt ASIC | Active |
| 18 | `quai` | Quai | QUAI | KawPoW + SHA-256 + Scrypt workshares | GPU and ASIC | Active, multi-algorithm |
| 19 | `qubic` | Qubic | QUBIC | Useful proof of work / AI tasks | CPU and GPU | Active, pool-specific protocol |
| 20 | `raptoreum` | Raptoreum | RTM | GhostRider | CPU; GPU supported but weak | Active |
| 21 | `scash` | Scash / Satoshi Cash | SCASH | RandomSCASH (RandomX family) | CPU | Active, small network |
| 22 | `terracoin` | Terracoin | TRC | SHA-256d AuxPoW | SHA-256 ASIC | Active |
| 23 | `zano` | Zano | ZANO | ProgPoWZ | GPU | Active |

## Pool coverage summary

The detailed names and hosts are in [Complete Pool Lists By Coin](#complete-pool-lists-by-coin).
Counts below are the exact directory-row counts captured on 2026-07-15. Separate
PPLNS/PPS/SOLO records may point to the same host.

| Coin | Pool records found | Source/list |
|---|---:|---|
| Bitcoin | 144 | MiningPoolStats `bitcoin` |
| Bitcoin II | 37 | MiningPoolStats `bitcoinii` |
| Bitcoin Cash II | 27 | MiningPoolStats `bitcoincash2` |
| BTGS Coin | 21 | MiningPoolStats `btgscoin` |
| CapStash | 11 | MiningPoolStats `capstash` |
| Nervos CKB | 7 | MiningPoolStats `nervos` |
| Epic Cash | 2 RandomX + 2 ProgPoW + 2 Cuckoo | Three separate MiningPoolStats feeds |
| Firo | 9 | MiningPoolStats `firo` |
| Hypercoin | 16 | MiningPoolStats `hypercoin` |
| Junkcoin | 16 | MiningPoolStats `junkcoin` |
| Kaspa | 42 | MiningPoolStats `kaspa` |
| Kerrigan | 11 X11 + 12 KawPoW + 11 Eq200,9 + 10 Eq192,7 | Four separate feeds |
| Litecoin II | 12 | MiningPoolStats `litecoin2` |
| MyDogecoin | 14 | MiningPoolStats `mydogecoin` |
| Neoxa | 9 | MiningPoolStats `neoxa` |
| Pearl | 38 | MiningPoolStats `pearl` |
| Pepecoin | 32 | MiningPoolStats `pepecoin` |
| Quai | 10 | Official Quai documentation; no reliable MiningPoolStats feed |
| Qubic | 4 | MiningPoolStats `qubic` |
| Raptoreum | 25 | MiningPoolStats `raptoreum` |
| Scash | 11 | MiningPoolStats `satoshicash` |
| Terracoin | 9 | MiningPoolStats `terracoin` |
| Zano | 19 | MiningPoolStats `zano` |

### Identity hazards that must be fixed in module metadata

- `BTGS` is the SHA-256 **BTGS Coin**, not classic Bitcoin Gold (`BTG`), which
  uses Equihash-BTG. Never resolve miners or pools by display name alone.
- CapStash is `CAP` in upstream mining services but `CAPS` in the wallet.
- Kerrigan is `KRGN` upstream but `KER` in the wallet.
- Current Pepecoin uses `PEP` upstream while the wallet exposes `PEPE`.
- Every catalog record therefore needs a stable internal `coinId`, chain
  fingerprint, address validator, algorithm id, and upstream aliases.

## Production market-provider and pool-directory identity map

The production price configuration was inspected read-only on 2026-07-15 at
`/opt/altbase-api/lib/priceFeed.cjs`. The live
`https://api.altbase.io/api/v1/prices` response contained all 23 wallet coin ids.
This mapping is valuable identity evidence, but a market-data listing is never a
substitute for an official chain fingerprint or address test.

| Wallet coin id | Production market source and exact identifier | MiningPoolStats page/data slug | Identity note |
|---|---|---|---|
| `bitcoin` | LiveCoinWatch `BTC`; CoinGecko `bitcoin` fallback | `bitcoin` | Native Bitcoin, not a token using BTC as a ticker |
| `bitcoin2` | LiveCoinWatch `BC2` | `bitcoinii` | [LCW Bitcoin II](https://www.livecoinwatch.com/price/BitcoinII-BC2) |
| `bitcoincashii` | LiveCoinWatch `BCH2` | `bitcoincash2` | [LCW Bitcoin Cash II](https://www.livecoinwatch.com/price/BitcoinCashII-BCH2) |
| `btgs` | CoinPaprika `btgs-bitcoingold` | `btgscoin` | SHA-256 BTGS, not Equihash `BTG`; [LCW BTGS](https://www.livecoinwatch.com/price/BitcoinGold-BTGS) |
| `capstash` | NonKYC pair `CAP_USDT` | `capstash` | Wallet ticker is CAPS; exchange/mining ticker is CAP |
| `ckb` | CoinGecko `nervos-network` | `nervos` | Native Nervos CKB |
| `epic` | NonKYC pair `EPIC_USDT` | `epiccash-randomx`, `epiccash-progpow`, `epiccash-cuckoo` | Keep one pool record per algorithm lane |
| `firo` | LiveCoinWatch `FIRO` | `firo` | [LCW Firo](https://www.livecoinwatch.com/price/Firo-FIRO) |
| `hypercoin` | CoinPaprika `hrc-hypercoin` | `hypercoin` | Verified CoinPaprika name Hypercoin and symbol HRC |
| `junkcoin` | LiveCoinWatch `JKC` | `junkcoin` | [LCW Junkcoin](https://www.livecoinwatch.com/price/Junkcoin-JKC) |
| `kaspa` | CoinGecko `kaspa` | `kaspa` | Native Kaspa, symbol KAS |
| `kerrigan` | LiveCoinWatch `KRGN` | `kerrigan-x11`, `kerrigan-kawpow`, `kerrigan-equihash`, `kerrigan-equihash192` | Wallet ticker KER differs from upstream KRGN; [LCW Kerrigan](https://www.livecoinwatch.com/price/Kerrigan-KRGN) |
| `litecoinii` | NestEx pair `LC2_USDT` | `litecoin2` | Public ticker LC2 |
| `mydogecoin` | CoinPaprika `mydoge-mydogecoin` | `mydogecoin` | Verified CoinPaprika name Mydogecoin and symbol MYDOGE |
| `neoxa` | LiveCoinWatch `_NEOX` | `neoxa` | The underscore disambiguates Neoxa from an unrelated NEOX token; [LCW Neoxa](https://www.livecoinwatch.com/price/Neoxa-_NEOX) |
| `pearl` | SafeTrade `prlusdt`; CoinPaprika `prl-pearl-1`, exchange `safetrade`, pair `PRL/USDT` fallback | `pearl` | CoinPaprika entry links to pearlresearch.ai |
| `pepecoin` | LiveCoinWatch `_______________________________________PEPE` (39 underscores plus PEPE) | `pepecoin` | Listing states PEPE was rebranded to PEP; [correct LCW Pepecoin](https://www.livecoinwatch.com/price/Pepecoin-_______________________________________PEPE) |
| `quai` | CoinGecko `quai-network`; LiveCoinWatch code `QUAI` also configured | No reliable feed page; use the official Quai pool list | CoinGecko is the unambiguous source. LCW also has unrelated QUAI assets and its current Quai Network page uses `_QUAI`. |
| `qubic` | CoinGecko `qubic-network` | `qubic` | Native Qubic |
| `raptoreum` | LiveCoinWatch `RTM` | `raptoreum` | [LCW Raptoreum](https://www.livecoinwatch.com/price/Raptoreum-RTM) |
| `scash` | LiveCoinWatch `SCASH` | `satoshicash` | [LCW Scash](https://www.livecoinwatch.com/price/Scash-SCASH) |
| `terracoin` | LiveCoinWatch `TRC` | `terracoin` | Native Terracoin, not unrelated TRC tokens; [LCW Terracoin](https://www.livecoinwatch.com/price/Terracoin-TRC) |
| `zano` | NonKYC pair `ZANO_USDT` | `zano` | Native Zano |

Production currently refreshes LiveCoinWatch, NonKYC, NestEx, SafeTrade,
CoinPaprika and CoinGecko data on an approximately five-minute interval. The
secondary server copy at `/opt/altbase-api-node2/lib/priceFeed.cjs` was older
than production and omitted the current CoinPaprika ticker map and production
BTC mapping. It must not be used as the authority for the Mining module until it
is synchronized deliberately.

Important provider findings:

- LiveCoinWatch's unusual underscore-prefixed/suffixed codes are real listing
  identifiers, not formatting. Removing them can select an unrelated asset.
- The production Quai loop asks LiveCoinWatch for `QUAI`, but CoinGecko
  `quai-network` runs later and overwrites that value. The Mining catalog should
  use official Quai metadata and CoinGecko identity, not the ambiguous LCW code.
- CoinPaprika ids were queried directly and returned the expected names/symbols:
  `btgs-bitcoingold`/BTGS, `hrc-hypercoin`/HRC,
  `mydoge-mydogecoin`/MYDOGE and `prl-pearl-1`/PRL.
- CoinGecko ids were queried directly and returned native coins with no token
  platform: `bitcoin`, `quai-network`, `kaspa`, `qubic-network` and
  `nervos-network`.

## Miner software registry

The lists below are deliberately broader than the default choices that should
appear in the UI. A miner must have an official release URL, supported OS and
architecture, reproducible hash, license/dev-fee disclosure, and a successful
test share before it can be marked installable.

### GPU miners

| Miner | Typical algorithms in this wallet | GPU/OS notes | Status and source |
|---|---|---|---|
| SRBMiner-MULTI | ProgPoWZ, FiroPoW, KawPoW, RandomSCASH, PearlHash candidates | AMD/NVIDIA; Windows/Linux | Current; [official repository](https://github.com/doktor83/SRBMiner-Multi) |
| Rigel | ProgPoWZ, KawPoW and other NVIDIA algorithms | NVIDIA; Windows/Linux | Current; [official repository](https://github.com/rigelminer/rigel) |
| WildRig Multi | ProgPoWZ, KawPoW, GhostRider and many fork algorithms | Primarily AMD, some NVIDIA; Windows/Linux | Current; [official repository](https://github.com/andru-kun/wildrig-multi) |
| T-Rex | KawPoW, ProgPoW-family candidates | NVIDIA; Windows/Linux | Current/maintenance status must be checked per release; [official repository](https://github.com/trexminer/T-Rex) |
| GMiner | FiroPoW, KawPoW, Equihash variants | AMD/NVIDIA; Windows/Linux | Current candidate; [official releases](https://github.com/develsoftware/GMinerRelease) |
| lolMiner | KawPoW, Equihash variants, historical Kaspa | AMD/NVIDIA; Windows/Linux | Current; [official releases](https://github.com/Lolliedieb/lolMiner-releases) |
| TeamRedMiner | FiroPoW/KawPoW and other AMD algorithms | AMD; Windows/Linux | Current; [official repository](https://github.com/todxx/teamredminer) |
| Team Black Miner | FiroPoW/KawPoW candidates | AMD/NVIDIA; Windows/Linux | Current candidate; [official releases](https://github.com/sp-hash/TeamBlackMiner) |
| BzMiner | KawPoW, PearlHash candidates, historical Kaspa | AMD/NVIDIA/Intel depending on algorithm | Current; [official repository](https://github.com/bzminer/bzminer) |
| miniZ | Equihash 192,7 and 200,9; other Equihash variants | NVIDIA and selected AMD; Windows/Linux | Current candidate; [official site](https://miniz.ch/) |
| EWBF | Equihash variants | NVIDIA; Windows/Linux | Legacy; only keep for compatibility testing |
| NBMiner | KawPoW and historical Kaspa | AMD/NVIDIA; Windows/Linux | Legacy/unmaintained; [release archive](https://github.com/NebuTech/NBMiner) |
| Nanominer | KawPoW candidate | AMD/NVIDIA; Windows/Linux | Legacy/current status must be rechecked; [repository](https://github.com/nanopool/nanominer) |
| Firominer | FiroPoW reference implementation | AMD/NVIDIA depending on build | Verified for Firo; source is linked from the [Firo mining guide](https://firo.org/guide/how-to-mine-firo.html) |
| Epic Miner / Epic Miner OpenCL | Epic RandomX, ProgPoW, Cuckatoo31+ plugins | CPU/GPU; platform support depends on release | Primary Epic implementation; [Epic mining documentation](https://github-wiki-see.page/m/EpicCash/documentation/wiki/Epic-miner) |
| DankMiner | WhirlpoolX/Whirlpool-512 | GPU | CapStash candidate; release provenance must be checked before enablement |
| NPMiner | WhirlpoolX and PearlHash candidates | GPU | Coin-specific candidate; verify only from project/pool-published release |
| BaraCUDA/Barracuda | WhirlpoolX family | NVIDIA/AMD depending on build | CapStash candidate; provenance and dev fee require review |
| AlphaMiner | PearlHash | GPU | Pearl candidate; [official repository](https://github.com/AlphaMine-Tech/alpha-miner) |
| PeakMiner | PearlHash | GPU | Pearl candidate; pool protocol test required |
| ARCMiner | PearlHash | GPU | Pearl candidate; pool protocol test required |
| lpminer | PearlHash | GPU | Pearl candidate; pool protocol test required |
| KRig-Miner | PearlHash | AMD GPU | Pearl candidate; pool protocol test required |
| Ryvex | ProgPoWZ | NVIDIA | Zano commercial candidate; verify publisher, fee, signature and pool compatibility |

### CPU and chain-specific miners

| Miner | Coins/algorithms | Status and source |
|---|---|---|
| XMRig | Epic RandomX candidate and Raptoreum GhostRider builds | Current upstream: [xmrig/xmrig](https://github.com/xmrig/xmrig). Epic requires protocol testing; do not assume Monero RandomX compatibility. |
| XMRigCC | Raptoreum/GhostRider variants | Community candidate; verify current fork and source provenance |
| cpuminer-gr / cpuminer-gr-avx2 | Raptoreum GhostRider | Primary Raptoreum CPU miner; [WyvernTKC repository](https://github.com/WyvernTKC/cpuminer-gr-avx2) |
| cpuminer-scash | RandomSCASH | Primary Scash miner; repository is archived but releases support Windows, Linux and macOS: [scashnetwork/cpuminer-scash](https://github.com/scashnetwork/cpuminer-scash) |
| Qubic.li Client | Qubic useful PoW | Current pool-specific client; [qubic-li/client](https://github.com/qubic-li/client) |
| Qiner | Qubic useful PoW | Open reference CPU miner, AVX2, Windows/Linux; [qubic/Qiner](https://github.com/qubic/Qiner) |
| AlienMiner | Qubic useful PoW | Current pool-specific miner; verify download only through the pool/project catalog |
| rqiner | Qubic useful PoW | Community/legacy builds; [Qubic-Solutions/rqiner-builds](https://github.com/Qubic-Solutions/rqiner-builds) |
| Pearl vLLM worker | Pearl useful-work lane | Project implementation in [pearl-research-labs/pearl](https://github.com/pearl-research-labs/pearl) |

### ASIC firmware, controllers and legacy tools

These are not interchangeable desktop miners. Most modern ASICs are configured
through vendor firmware and a web/API endpoint. The Mining module should detect
or manage ASICs only through a separate adapter, never attempt to execute an
ASIC firmware image on the desktop.

- Stock firmware/controllers: Bitmain Antminer, MicroBT WhatsMiner, Canaan
  Avalon, Bitdeer SEALMINER, Goldshell, Elphapex, iBeLink, Innosilicon and other
  model-specific controllers.
- Third-party firmware where the exact device is supported: [Braiins OS](https://braiins.com/os),
  [LuxOS](https://luxor.tech/firmware), VNish, Hiveon ASIC firmware. Support,
  licensing, fee and secure-boot restrictions vary by model.
- Fleet managers, not hashing engines: Foreman, Awesome Miner, Hive OS, minerstat
  and vendor dashboards. They may be integrations but must not be labelled miners.
- [CGMiner](https://github.com/ckolivas/cgminer) and
  [BFGMiner](https://github.com/luke-jr/bfgminer) remain useful for legacy USB,
  FPGA and old ASIC devices, but are not default software for current farms.
- Historical Kaspa GPU software includes kaspa-miner, BzMiner, lolMiner,
  SRBMiner-MULTI, TeamRedMiner, GMiner and Rigel. The network is ASIC-dominated;
  these must be hidden behind a legacy/advanced switch.

## Coin-by-coin catalog

### 1. Bitcoin (BTC)

**Mining:** SHA-256d proof of work. Economically viable mining requires SHA-256
ASICs. Solo mining requires a fully validated Bitcoin node or a compatible solo
pool/Stratum gateway.

**Software:** stock ASIC firmware; Braiins OS; LuxOS; VNish/Hiveon on supported
models; CGMiner/BFGMiner for supported legacy hardware; Stratum V2 translator or
pool-specific proxy. Desktop CPU/GPU miners must not be presented as viable BTC
choices.

**Public pools discovered:** Foundry USA, AntPool, ViaBTC, F2Pool, SpiderPool,
MARA Pool, SECPOOL, Binance Pool, Braiins Pool, Luxor, OCEAN, SBI Crypto, Poolin,
BTC.com, CloverPool, EMCD, UltimusPool, WhitePool, NiceHash, KanoPool, CKPool,
Solo CKPool, Public Pool, DEMAND/DMND, Terra Pool, Rawpool and other regional or
private pools identified by coinbase tags.

Bitcoin has more than one hundred current and historical pool identities. The UI
must consume a maintained registry, not freeze every label as an install option.
Use the [mempool.space mining dashboard](https://mempool.space/mining), its
[REST API documentation](https://mempool.space/docs/api/rest), and the
[MiningPoolStats Bitcoin directory](https://miningpoolstats.stream/bitcoin) for
discovery. A coinbase label does not prove that a pool accepts public miners.

Primary protocol source: [Bitcoin developer mining guide](https://developer.bitcoin.org/devguide/mining.html).

### 2. Bitcoin II (BC2)

**Mining:** SHA-256d, practically ASIC-only. Use the same ASIC controller and
firmware families as BTC, with BC2-specific stratum endpoints and payout address
validation.

**Public pools discovered:** Kryptex, FirePool, NerdPool, 1Miner PPLNS, 1Miner
SOLO, SoloPool.org, SoloFury, MolePool, LetsMine.it, HashPoolPro, Mining-Dutch,
CapsPool PPS, CapsPool SOLO, JellyFC PPLNS, JellyFC SOLO, NitroPool, HashBay,
AxeHub SOLO, CyberPool SOLO, Hash-Hut, ZPool, Vexta PPLNS, Vexta SOLO, JackPool,
TheSatoshiPool PPLNS, TheSatoshiPool SOLO, BitOfSin, Radioactive, Mine4Coin,
HashForge, BowserLab, Homie Pool PPLNS, Homie Pool SOLO, KriptoKyng PPLNS,
KriptoKyng SOLO, PapasPool PPLNS, PapasPool SOLO, SmilingPool, PythonPool and
BC2-Solo.

Dynamic verification: [MiningPoolStats BC2](https://miningpoolstats.stream/bitcoinii),
[Kryptex BC2 setup](https://pool.kryptex.com/articles/bitcoin2-en),
[FirePool](https://firepool.ca/help.html), [CapsPool](https://capspool.io/), and
[AxeHub](https://axehub.app/). Several small pools frequently report zero
hashrate; default-enable only pools that return a valid endpoint and recent block.

### 3. Bitcoin Cash II (BCH2)

**Mining:** SHA-256d, ASIC. Same software families as BTC; BCH2-specific address
and replay-protection rules must be tested.

**Public pools discovered:** Forge/BCH2.org, Mining-Dutch, SoloPool.org,
MolePool, SoloPool.site, BowserLab, SoloFury, CyberPool.pro, PythonPool,
LetsMine.it, 1Miner PPLNS, 1Miner SOLO, PapasPool PPLNS, PapasPool SOLO, Vexta
PPLNS, Vexta SOLO, Crypto-Eire, RT-Pool, ZPool, LuckyDogPool, Go-PoolMining
PPLNS, Go-PoolMining SOLO, ArgfaMining PPLNS, ArgfaMining SOLO, Bitsolo,
Norhash, KriptoKyng, Koinium and BCH2-Solo.

Sources: [BCH2 project](https://bch2.org/), [Forge pool](https://pool.bch2.org/),
and [live BCH2 pool directory](https://miningpoolstats.stream/bitcoincash2).

### 4. BTGS Coin (BTGS)

**Mining:** SHA-256d, ASIC. This is not Bitcoin Gold (`BTG`). Never use BTG's
Equihash miner catalog for this wallet module.

**Public pools discovered:** ICMiners PPLNS, ICMiners SOLO, RT-Pool, FewBit,
MinorPool PPLNS, MinorPool SOLO, Mining4People, MCMPool, IMUPool, Go-PoolMining,
KriptoKyng SOLO, MiningCrypto.online, KlingEx, TPool, ZPool and other entries in
the dynamic directory. Some directory rows currently have no recent hashrate.

Source and current status: [MiningPoolStats BTGS](https://miningpoolstats.stream/btgscoin).
Use the same ASIC software registry as BTC, but validate BTGS stratum jobs and
the exact payout address prefix in an isolated worker.

### 5. CapStash (CAP/CAPS)

**Mining:** WhirlpoolX/Whirlpool-512 family, commonly exposed as WPX/WPXF.
GPU-oriented; exact algorithm spelling differs between miners and pools.

**Software discovered:** DankMiner, NPMiner, BaraCUDA/Barracuda, AxeHub Miner,
and the built-in/reference node miner for testing. No binary should be enabled
until a test job is accepted because several releases use similarly named but
incompatible Whirlpool variants.

**Public pools discovered:** CapsPool PPLNS, CapsPool SOLO, NushyPool PPS,
NushyPool SOLO, AxeHub SOLO, 1Miner PPLNS, 1Miner SOLO, HashNomletz SOLO,
HashForge SOLO, PapasPool PPLNS, PapasPool SOLO, ZPool, ICMiners PPLNS,
ICMiners SOLO, RabbitMiner and Blackshirt Crypto.

Sources: [MiningPoolStats CapStash](https://miningpoolstats.stream/capstash),
[CapsPool](https://capspool.io/), [AxeHub](https://axehub.app/),
[Hashrate.no CAP miner index](https://new.hashrate.no/coins/CAP/miners), and
[NushyPool CAP guide](https://nushypool.com/blog/howto-mine-cap.html?lang=en).

### 6. Nervos CKB (CKB)

**Mining:** Eaglesong. The production network is ASIC-dominated. The historical
`ckb-miner` CPU/GPU implementation is useful for protocol/reference testing but
must not be marketed as a profitable default.

**Software:** model-specific Eaglesong ASIC firmware/controllers. Historical
reference: [nervosnetwork/ckb-miner](https://github.com/nervosnetwork/ckb-miner).

**Public pools discovered:** F2Pool, AntPool, Binance Pool, 2Miners PPLNS,
2Miners SOLO, DxPool and Poolin. Poolin appeared stale in the research snapshot
and must be health-checked before display.

Sources: [Nervos mining page](https://www.nervos.org/mining) and
[MiningPoolStats Nervos](https://miningpoolstats.stream/nervos).

### 7. Epic Cash (EPIC)

**Mining:** three simultaneous proof-of-work lanes: RandomX for CPU, ProgPoW for
GPU, and Cuckatoo31+ for high-memory GPU/limited specialized hardware. Current
project material describes an approximate 48%/48%/4% allocation. The pool and
miner must agree on the exact Epic job/slate protocol; generic algorithm support
alone is insufficient.

**Software discovered:** Epic Miner/Epic Miner OpenCL and its RandomX, ProgPoW
and Cuckatoo31+ plugins are the primary supported implementation. XMRig,
SRBMiner-MULTI, T-Rex, GMiner and legacy Grin C31 miners are candidates only when
a specific Epic pool documents compatibility and a real share test passes.

**Public pools discovered by lane:**

- RandomX: EpicMine.io, iniaku.my.id.
- ProgPoW: EpicMine.io; 51Pool, IceMining and FastEpic are historical candidates
  unless a fresh endpoint/recent block is confirmed.
- Cuckatoo31+: EpicMine.io, iniaku.my.id.

Sources: [Epic proof-of-work overview](https://epiccash.com/epic-cash-proof-of-work-evolved/),
[Epic mining documentation](https://github-wiki-see.page/m/EpicCash/documentation/wiki/Mining),
[EpicMine](https://epicmine.io/),
[RandomX pool directory](https://miningpoolstats.stream/epiccash-randomx), and
[Cuckoo pool directory](https://miningpoolstats.stream/epiccash-cuckoo).

### 8. Firo (FIRO)

**Mining:** FiroPoW, a modified ProgPoW 0.9.4 design. The project currently
recommends GPUs with at least 8 GB because the DAG is over 6.7 GB.

**Project-documented miners:** TeamBlackMiner (AMD/NVIDIA), SRBMiner-MULTI
(AMD/NVIDIA), reference Firominer, GMiner (AMD/NVIDIA), and TeamRedMiner (AMD).
The project guide records the current developer fees; the module must fetch and
display them from the signed manifest rather than duplicate stale values.

**Public pools discovered:** Cedric-Crispin, EthCore PPLNS, EthCore SOLO,
RPlant, WoolyPooly, KriptoKyng, Pooly.ca, MeowPool and SmoozyPool. At the
snapshot date WoolyPooly, RPlant and Cedric-Crispin showed current activity;
several smaller entries showed zero hashrate.

Sources: [Firo mining guide](https://firo.org/guide/how-to-mine-firo.html),
[Firo FAQ](https://firo.org/about/faq/), and
[live Firo pool directory](https://miningpoolstats.stream/firo).

### 9. Hypercoin (HRC)

**Mining:** SHA-256d, ASIC. Use BTC-family ASIC controllers with HRC-specific
stratum configuration.

**Public pools discovered:** SoloPool.site, MinorPool PPLNS, MinorPool SOLO,
Mining4People, CyberPool SOLO, BitOfSin SOLO, Gatevia, Go-PoolMining PPLNS,
Go-PoolMining SOLO, KriptoKyng PPLNS, KriptoKyng SOLO, Hypercoin Network pool,
MCMPool and IMUPool.

Sources: [Hypercoin specification](https://whitepaper.hypercoin.network/started/specification)
and [live HRC pool directory](https://miningpoolstats.stream/hypercoin).

### 10. Junkcoin (JKC)

**Mining:** Scrypt AuxPoW/merged mining. Production mining is performed with
Scrypt ASICs. GPU/CPU Scrypt software is historical and should be hidden.

**Software/hardware:** stock firmware for Bitmain Antminer L-series, Elphapex
DG-series, Goldshell, Fluminer and other compatible Scrypt ASICs; third-party
firmware only where the exact model is supported; CGMiner/BFGMiner for legacy
devices.

**Public pools discovered:** F2Pool, AntPool, EMCD, Mining-Dutch, Kryptex,
LongPool, CloverPool, Binance Pool, OKMiner, ZPool, Hash-Hut, CMinors,
Premium CMinors, ZuluPool, AikaPool, SpiderPool, BowserLab and GrossCrypto.

Current directory: [MiningPoolStats Junkcoin](https://miningpoolstats.stream/junkcoin).

### 11. Kaspa (KAS)

**Mining:** kHeavyHash. ASIC mining has dominated economically since 2023.
Kaspa's own mining guide separates native node-protocol miners from Stratum
miners; most ASICs require a pool or compatible bridge.

**Current software/hardware:** model-specific Kaspa ASIC firmware/controllers.
The official/community `kaspa-miner` and BzMiner can speak the native node path;
pool/ASIC deployments use their pool's stratum protocol. Historical GPU miners:
kaspa-miner, BzMiner, SRBMiner-MULTI, lolMiner, TeamRedMiner, GMiner and Rigel.

**Project-listed pools:** Kaspa-pool.org, Acc-Pool, ViaBTC, WoolyPooly,
Hashpool.com, Humpool.com, K1Pool, 2Miners, Kryptex, F2Pool, Poolin,
HeroMiners, AntPool and KatPool, plus Stratum Bridge/SOLO options.

**Additional currently discoverable services:** WhalePool, EMCD and other
regional pools visible in the dynamic directory. Keep these server-driven
because the directory contains dozens of changing entries.

Sources: [Kaspa mining guide](https://wiki.kaspa.org/en/mining) and
[live Kaspa pool directory](https://miningpoolstats.stream/kaspa).

### 12. Kerrigan (KRGN/KER)

**Mining:** four algorithms run simultaneously:

- X11: ASIC; CGMiner-derived/vendor firmware.
- KawPoW: GPU; T-Rex, TeamRedMiner, Rigel, SRBMiner-MULTI, WildRig Multi,
  GMiner, lolMiner, BzMiner and compatible KawPoW implementations.
- Equihash 200,9: ASIC-dominated; Z9/Z11/Z15-family and other compatible
  Equihash ASIC firmware; miniZ/GMiner/lolMiner/EWBF are legacy GPU candidates.
- Equihash 192,7 with `kerrigan` personalization: GPU; miniZ, lolMiner, GMiner
  and EWBF candidates. The personalization string must be tested explicitly.

**Public pools discovered:** KerriganPool, Pooly, Mining-Dutch, Himpool,
NitoPool PPLNS, NitoPool SOLO, ZPool, RPlant, KriptoKyng, 1Miner PPLNS,
1Miner SOLO and EnchantedForestDeFi. Pool support varies by algorithm; the
module needs one pool record per `(pool, algorithm)` pair.

The original community pool redirects to KerriganPool after 2026-04-30 and must
be marked retired, not installed as a default endpoint.

Sources: [Kerrigan project and mining matrix](https://www.kerrigan.network/),
[KerriganPool](https://kerriganpool.com/),
[KawPoW directory](https://miningpoolstats.stream/kerrigan-kawpow),
[X11 directory](https://miningpoolstats.stream/kerrigan-x11),
[Equihash 200,9 directory](https://miningpoolstats.stream/kerrigan-equihash), and
[Equihash 192,7 directory](https://miningpoolstats.stream/kerrigan-equihash192).

### 13. Litecoin II (LC2)

**Mining:** Scrypt, practically Scrypt ASIC-only. Same device/controller family
as Litecoin/Dogecoin, but no AuxPoW assumption should be made without checking
the LC2 chain implementation.

**Public pools discovered:** Mining-Dutch, MiningCoin.online, ZPool,
KriptoKyng PPLNS, KriptoKyng SOLO, Vexta PPLNS, Vexta SOLO and other small
entries visible in the dynamic directory. Only Mining-Dutch showed material
activity in the research snapshot.

Sources: [Litecoin II project](https://litecoinii.org/) and
[live LC2 directory](https://miningpoolstats.stream/litecoin2).

### 14. MyDogecoin (MYDOGE)

**Mining:** Scrypt AuxPoW/merged mining, Scrypt ASIC.

**Project-listed and currently discovered pools:** MyDogecoin official/community
pool, Hash-Hut, Zalmex, MinorPool PPLNS, MinorPool SOLO, CaveMiner PPLNS,
CaveMiner SOLO, CMinors merged, Premium CMinors, LuckyDogPool, AikaPool,
BowserLab, KriptoKyng PPLNS, KriptoKyng SOLO, ZPool, MiningCoin.online,
CoinXPool, Gatevia, GrossCrypto and Mining4People.

Sources: [MyDogecoin pool page](https://mydogecoin.fun/mining-pool),
[MyDogecoin whitepaper](https://mydogecoin.gitbook.io/whitepaper/getting-started/publish-your-docs),
and [live MYDOGE directory](https://miningpoolstats.stream/mydogecoin).

### 15. Neoxa (NEOX)

**Mining:** KawPoW, GPU. The official project guide explicitly supports T-Rex
for NVIDIA and lolMiner/GMiner for AMD and NVIDIA; any standard KawPoW miner may
work after stratum testing.

**Software discovered:** T-Rex, lolMiner, GMiner, Rigel, SRBMiner-MULTI,
WildRig Multi, TeamRedMiner, TeamBlackMiner, BzMiner, NBMiner (legacy),
Nanominer (legacy/candidate) and compatible KawPoW implementations.

**Public pools discovered:** RPlant, Mining-Dutch, Neoxa official pool,
JackPool, FastPool, HeroMiners, ZergPool, Kryptex and 2Miners. Some entries were
stale or returned errors at the snapshot date; do not default-enable without a
current block and endpoint health check.

Sources: [Neoxa mining guide](https://neoxa.net/mining/),
[Neoxa learn page](https://www.neoxa.net/learn/), and
[live Neoxa pool directory](https://miningpoolstats.stream/neoxa).

### 16. Pearl (PRL)

**Mining:** PearlHash/proof of useful work, a young GPU-oriented network using
matrix/AI workloads. Miner and pool protocol releases are changing quickly.

**Software discovered:** SRBMiner-MULTI, BzMiner, AlphaMiner, PeakMiner,
ARCMiner, lpminer, NPMiner, KRig-Miner, pool-specific optimized workers and the
project's vLLM worker. Every candidate needs a release signature/hash and a real
accepted-share test because names and optimized forks change frequently.

**Public pools discovered:** PearlHash.xyz, PearlFortune, Kryptex, HeroMiners,
LuckyPool, AlphaPool, BaikalMine, F2Pool, 2Miners PPLNS, 2Miners SOLO, C3Pool,
K1Pool PPLNS, K1Pool SOLO, Suprnova, AkoyaPool, Himpool PPLNS, Himpool SOLO,
GrandPool, NushyPool PPLNS, NushyPool SOLO, RabbitMiner, H9, 1Miner PPLNS,
1Miner SOLO, WoolyPooly, PearlPool.cloud, Coin-Miners, PullSignal, RPlant,
ICMiners PPLNS, ICMiners SOLO, TWPool, JetSki, SnailMiner, PapasPool PPLNS and
PapasPool SOLO.

PearlHash, PearlFortune, Kryptex, HeroMiners, LuckyPool and AlphaPool showed
current network presence in explorer-oriented sources. MinePRL announced a
shutdown for 2026-06-23 and must be retained only as a retired record.

Sources: [Pearl project](https://pearlresearch.ai/),
[Pearl source repository](https://github.com/pearl-research-labs/pearl),
[PRLScan pool view](https://prlscan.com/pools),
[PearlSonar](https://www.pearlsonar.com/),
[live Pearl directory](https://miningpoolstats.stream/pearl), and
[MinePRL shutdown notice](https://www.mineprl.com/faq).

### 17. Pepecoin (PEP/PEPE)

**Mining:** Scrypt AuxPoW, normally merged with Litecoin/Dogecoin work. Use
Scrypt ASICs and pool-specific merged-mining configuration.

**Public pools discovered:** F2Pool, ViaBTC, AntPool, EMCD, TrustPool, TPool,
Mining-Dutch, LongPool, Kryptex, CloverPool, Binance Pool, OKMiner, Hash-Hut,
ZPool, HashPoolPro, Premium CMinors, CMinors, HitaBlock, ZuluPool, AikaPool,
SpiderPool, Mining4People, Pool4Ever PPLNS, Pool4Ever SOLO, DarkFiberMines,
BowserLab and GrossCrypto.

Sources: [Pepecoin project](https://pepecoin.org/) and
[live Pepecoin directory](https://miningpoolstats.stream/pepecoin).

### 18. Quai (QUAI)

**Mining:** current Quai supports three workshare lanes: KawPoW for GPUs,
SHA-256 for SHA-256 ASICs and Scrypt for Scrypt ASICs. Older ProgPoW/testnet
guides are historical and must not drive current configuration.

**Project-documented KawPoW miners:** SRBMiner-MULTI, Rigel and WildRig Multi.
Other KawPoW software is a candidate only after Quai-specific workshare and
stratum validation. SHA-256 and Scrypt lanes use model-specific ASIC firmware.

**Project-listed pools:** StratumX, AlphaPool, HeroMiners, K1Pool, Kryptex,
Hash-Hut, PowerPool, Mining-Dutch, Himpool and 2Miners. A pool record must state
which of the three algorithms and regions it actually serves.

Sources: [Quai pool/software guide](https://docs.qu.ai/guides/miner/pools-software),
[Quai ecosystem](https://www.qu.ai/ecosystem), and [Quai project](https://www.qu.ai/about).

### 19. Qubic (QUBIC)

**Mining:** useful proof of work/AI training. It is not a normal interchangeable
Stratum coin: pools distribute computational tasks to CPU/GPU workers and pay on
an epoch-based model. Candidate/computor and pool-miner roles are different.

**Software discovered:** Qubic.li Client, AlienMiner, Qiner, rqiner community
builds and pool-specific clients from MinerLab/APool/JetSki where offered. Some
pools may schedule auxiliary work such as RandomX; that does not make generic
XMRig a Qubic miner and must be represented as a pool-specific feature.

**Project-documented pools:** Qubic.li, MinerLab, APool and JetSki. Additional
community names such as Qubic Solutions/Nevermine must remain candidates until
their current official endpoint and payout model are verified.

Sources: [Qubic mining overview](https://qubic.org/mining),
[Qubic software catalog](https://docs.qubic.org/learn/sw/),
[Qubic pool lesson](https://qubic.org/academy/mining/module-3/lesson-6),
[Qubic pool documentation](https://docs.qubic.org/learn/pool/), and
[live Qubic directory](https://miningpoolstats.stream/qubic).

### 20. Raptoreum (RTM)

**Mining:** GhostRider. CPU is the practical default; GPU mining exists but is
usually less efficient.

**Project-listed miners:** Wyvern/cpuminer-gr, XMRig CPU, XMRigCC and WildRig
for GPU. Only project-tested GhostRider builds should be installable.

**Public pools discovered:** FlockPool, C3Pool, MoneroOcean, Raptoreum.zone,
RPlant, WoolyPooly, Suprnova, MinePoolis, KriptoKyng, PukkaPool PPLNS,
PukkaPool SOLO, ZPool, Mining-Dutch, RBMPool, XPoolX, MinorPool PPLNS,
MinorPool SOLO, FastPool PPLNS, FastPool SOLO, AikaPool and MiningBoard.

Sources: [Raptoreum downloads/miners](https://raptoreum.com/downloads/) and
[live RTM directory](https://miningpoolstats.stream/raptoreum).

### 21. Scash / Satoshi Cash (SCASH)

**Mining:** RandomSCASH, derived from RandomX 1.2.1; CPU-oriented.

**Software:** cpuminer-scash is the project implementation and includes Windows,
Linux, macOS, x86-64 and ARM64 release paths. SRBMiner-MULTI advertises
`randomscash` support and is a current candidate. Upstream XMRig does not list
RandomSCASH and must not be offered without a verified fork.

**Public pools discovered:** RPlant, Scash.work PPLNS, Scash.work SOLO,
Cedric-Crispin, RBMPool, ICMiners PPLNS, ICMiners SOLO, MagicalGirlsUnite,
TazMining PPLNS, TazMining SOLO and KCMiners.

Sources: [Scash mining documentation](https://docs.scashnetwork.org/scash/mining),
[Windows guide](https://docs.scashnetwork.org/tutorials/mining-on-windows),
[cpuminer-scash](https://github.com/scashnetwork/cpuminer-scash), and
[live SCASH directory](https://miningpoolstats.stream/satoshicash).

### 22. Terracoin (TRC)

**Mining:** SHA-256d AuxPoW/merged mining, SHA-256 ASIC. Use pool-specific
merged-mining configuration and BTC-family ASIC controllers.

**Public pools discovered:** Mining-Dutch, ZPool, Hash-Hut, BowserLab,
CMinors, Mining4People and TokenXPool.

Sources: [Terracoin specification](https://wiki.terracoin.io/view/Specifications)
and [live TRC directory](https://miningpoolstats.stream/terracoin).

### 23. Zano (ZANO)

**Mining:** ProgPoWZ, GPU-only by project design. CPU and ASIC entries must not
be offered.

**Software discovered:** Rigel, WildRig Multi, SRBMiner-MULTI, T-Rex,
TT-Miner and Ryvex. Rigel/WildRig/SRBMiner are the strongest default candidates;
the others require current release and pool validation.

**Public pools discovered:** HeroMiners, WoolyPooly, LuckyPool, K1Pool,
Cedric-Crispin, AlphaPool, ZanoPool, Lets Hash, Go-PoolMining, FastPool,
RabbitMiner, EthCore, PapasPool and other small/solo entries in the live
directory. Pool mode (PPLNS/PPS/SOLO), region and TLS must be separate fields.

Sources: [Zano mining overview](https://docs.zano.org/docs/mine/overview/),
[Zano AMD solo guide](https://docs.zano.org/docs/mine/solo-guides/solo_mining_amd/),
[live Zano directory](https://miningpoolstats.stream/zano),
[Hashrate.no Zano pools](https://www.hashrate.no/coins/ZANO/pools),
[AlphaPool Zano](https://zano.alphapool.tech/) and [ZanoPool](https://www.zanopool.com/).

## Recommended module catalog model

The module should not encode this research as UI conditionals. Use signed,
versioned data records so pools and miners can be changed without rebuilding the
base wallet.

```json
{
  "schemaVersion": 1,
  "catalogVersion": "2026-07-15.1",
  "coin": {
    "coinId": "zano",
    "walletTicker": "ZANO",
    "upstreamTickers": ["ZANO"],
    "chainFingerprint": "network-specific-value",
    "addressValidator": "zano-mainnet-v1"
  },
  "algorithms": [
    {
      "id": "progpowz",
      "hardware": ["nvidia-gpu", "amd-gpu"],
      "miners": ["rigel", "wildrig-multi", "srbminer-multi"]
    }
  ],
  "pools": [
    {
      "id": "example-pool-zano-pplns",
      "algorithm": "progpowz",
      "mode": "pplns",
      "regions": [],
      "endpoints": [],
      "lastVerifiedAt": null,
      "status": "candidate"
    }
  ]
}
```

Required miner artifact fields:

- stable miner id, publisher, exact version and release date;
- official homepage/repository and current HTTPS artifact URL;
- OS, architecture, GPU vendor, minimum driver and minimum VRAM;
- supported algorithm ids and coin-specific protocol adapters;
- command template expressed as structured arguments, never an arbitrary shell
  command downloaded from the server;
- archive format, expected files, executable path and clean uninstall manifest;
- optional publisher checksum/signature metadata for display and diagnostics,
  never as a download or installation requirement;
- license, source availability, developer fee and telemetry disclosure;
- VirusTotal result URL/time as informational metadata, never as the only trust
  decision;
- test vector and most recent successful pool-share test.

Required pool fields:

- pool id, legal/operator URL and support URL;
- coin id, chain fingerprint, algorithm and protocol (`stratum-v1`, Stratum V2,
  native node protocol, Qubic task API, etc.);
- payout mode, fee, minimum payout and confirmation/maturity policy;
- region-specific host/port/TLS endpoints;
- username/password/worker templates as structured fields;
- last endpoint check, last accepted share, last observed block and retirement
  date/status;
- explicit address-format compatibility and whether registration/API keys are
  required.

## Base-wallet reputation and security boundary

To preserve the clean reputation of the main wallet package:

1. The base wallet and installer must contain **no miner executable, miner DLL,
   kernel, firmware image or miner archive**.
2. Mining is a separately signed module downloaded only after an explicit user
   action. The module manager may be part of the wallet; hashing engines are not.
3. The catalog service returns metadata, never executable command lines. Local
   trusted adapters construct arguments and reject unknown flags/paths.
4. Miner downloads use HTTPS and remain independent from the signed module
   release. Missing or changed publisher checksums do not disable installation.
   The manager records a local post-install fingerprint only to detect later
   on-disk modification.
5. Archives are extracted into a per-module version directory with traversal,
   symlink, executable-count and size limits. Never extract over the wallet.
6. Miner processes run with least privilege, no seed/private-key access, no wallet
   data-directory access and no inherited wallet secrets/environment variables.
7. Mining payout configuration receives only a public address. The Mining module
   must never request or read a seed phrase/private key.
8. No autostart, background persistence, service installation, firewall change,
   Defender exclusion or silent update. Start/stop state is visible and audited.
9. CPU/GPU limits, temperature/fan guardrails, power warnings, logs and a hard
   emergency stop are required. Closing the wallet must follow an explicit user
   preference, not leave an invisible process by accident.
10. Removing the module terminates its processes and removes its binaries,
    configs and catalog state without touching wallet data.

This separation can keep miner detections out of the base wallet artifact, but no
engineering process can honestly guarantee a permanent `0/70` result from every
antivirus vendor. The enforceable target is: no mining payload in the base
wallet, reproducible/signable wallet builds, transparent optional download, and
independent scanning of each exact release artifact.

## Validation work before implementation

Before a miner or pool becomes `tested current`, automate the following matrix
for every `(coin, algorithm, miner, OS, architecture, pool)` combination:

- download from the configured official HTTPS release URL;
- unpack into a disposable sandbox and inventory all files;
- run `--help`/version without network, confirm publisher/version and capture
  supported algorithms;
- generate configuration from structured fields and reject shell metacharacters;
- connect using a test payout address, receive a job and submit at least one
  accepted share;
- confirm the pool dashboard attributes the worker to the correct coin/address;
- exercise start, stop, timeout, crash recovery, wallet shutdown and uninstall;
- repeat with no admin rights and with the wallet data directory denied;
- scan the base wallet, Mining module, and each optional miner artifact
  independently; never merge their results;
- record test timestamp, exact versions, pool endpoint, result and logs in the
  signed catalog pipeline.

## Complete Pool Lists By Coin

The following snapshot was extracted directly from the MiningPoolStats data feed
on 2026-07-15. The row count is preserved because a single host may have separate
PPLNS, PPS and SOLO records. The host list is de-duplicated only to keep the
document readable. A listed host is **discovered**, not automatically trusted or
healthy. Quai is absent from this feed, so its ten pools below come directly from
the official Quai documentation.

### Bitcoin / `bitcoin`

144 directory rows, 135 unique hosts:
  solo.ckpool.org, eusolo.ckpool.org, ausolo.ckpool.org, sgsolo.ckpool.org,
  braiins.com, sigmapool.com, emcd.io, foundrydigital.com, luxor.tech,
  sbicrypto.com, mara.com, kano.is, headframe.io, millpools.cc, nicehash.com,
  ocean.xyz, miningpool.ru, pool.satoshiradio.nl, solo.cat, frogpool.ae,
  neopool.com, whitebit.com, noderunners.network, 21pool.io, parasite.space,
  btc.solo-pool.org, bitfufu.com, pool.imine.com, findmyblock.xyz,
  chauffagistes-pool.fr, taohash.com, atlaspool.io, hiveon.net, rupool.pro,
  m45core.com, solopool.com, redrock.pro, usbpool.com, btc.xppool.in,
  poolbtc.io, k8x.com, hmpool.io, solopool.eu, downunderpool.xyz,
  basedmining.xyz, web.public-pool.io, pool.nerdminers.org, pool.nerdminer.io,
  pool.nerdminer.de, solobtc.nmminer.com, solofury.com, pool.bitcoinmerch.com,
  pool.solomining.de, solo.mineshop.eu, axeminer.com, pool.sunnydecree.de,
  solominingnode.de, solo100.org, ownblock.io, solopool.fr, hfpool.com.br,
  sololuck.io, mkpool.com, nexuspool.io, kardanpool.com, pool.binance.com,
  beta.zulupool.com, pool.melcrys.com, cloverpool.com, f2pool.com,
  antpool.com, zsolo.bid, cruxpool.com, luckymonster.pro, secpool.com,
  trustpool.cc, ultimuspool.com, solo-btc.2miners.com, zpool.ca,
  btc.lmwpool.com, k1pool.com, viabtc.com, bitmernsolo.com, okminer.com,
  btc.solomining.io, hashpoolpro.com, zenithpool.net, btc.molepool.com,
  grandpool.io, aikapool.com, poolin.com, mining4people.com, himpool.com,
  tpool.io, pool.bitcluster.com, mining-dutch.nl, 1miner.net, hashbay.io,
  hitablock.com, solo.pool-moscow.ru, crypto-eire.com, norhash.com,
  f2pool.kz, jackpool.ru, bitcoin.cedric-crispin.com, pool.kryptex.com,
  heliospool.com, solopool.site, minepoolis.com, hash-hut.net, minorpool.com,
  gokby.com, mining-pools.com, pool.mouse1.io, cryptominerpool.cloud,
  letsmine.it, btc.solopool.org, icminers.com, solohash.co.uk, spiderpool.com,
  firepool.io, bowserlab.ddns.net, kriptokyng.com, poolvari.com,
  pythonpool.dev, superblockchain.zapto.org, p2p-spb.xyz, pool.bitofsin.com,
  fenixpool.com, tokenxpool.online, pool4ever.com, hashforge.online,
  sha256-mining.go.ro, btc.jellyfc.com and cyberpool.io.

### Bitcoin II / `bitcoinii`

37 directory rows, 31 unique hosts:
  radioactive.sytes.net, sneakattack.se, capspool.io, solofury.com,
  hashnomletz.com, mkpool.com, zpool.ca, bc2pool.jellyfc.com,
  bitcoin2.jellyfc.com, cyberpool.pro, hashpoolpro.com, thesatoshipool.cloud,
  bc2.molepool.com, mining-dutch.nl, 1miner.net, hashbay.io, crypto-eire.com,
  jackpool.ru, pool.kryptex.com, hash-hut.net, homie-pool.xyz,
  pool.axehub.app, letsmine.it, bc2.solopool.org, solohash.co.uk,
  bowserlab.ddns.net, kriptokyng.com, nitropool.net, pool.bitofsin.com,
  vexta-pool.co.uk and hashforge.online.

### Bitcoin Cash II / `bitcoincash2`

27 directory rows, 22 unique hosts:
  pool.bch2.org, solofury.com, argfamining.com, zpool.ca, cyberpool.pro,
  solopool.site, bch2.molepool.com, rt-pool.cc, mining-dutch.nl, 1miner.net,
  bitsolo.me, crypto-eire.com, norhash.com, luckydogpool.com, letsmine.it,
  bch2.solopool.org, bowserlab.ddns.net, kriptokyng.com, amkira.network,
  pythonpool.dev, vexta-pool.co.uk and eu.go-poolmining.com.

### BTGS Coin / `btgscoin`

21 directory rows, 15 unique hosts:
  btgs.miningcrypto.online, zpool.ca, mining4people.com, rt-pool.cc,
  lucky-pool.co.uk, icminers.com, minorpool.online, luckydogpool.com,
  mcmpool.eu, imupool.nl, pool.fewbit.online, kriptokyng.com,
  pool.bitofsin.com, pool.nitopool.online and eu.go-poolmining.com.

### CapStash / `capstash`

11 directory rows, 8 unique hosts:
  capspool.io, rabbitminer.cc, hashnomletz.com, zpool.ca, 1miner.net,
  nushypool.com, pool.axehub.app and hashforge.online.

### Nervos CKB / `nervos`

7 directory rows, 7 unique hosts:
  pool.binance.com, ckb.2miners.com, solo-ckb.2miners.com, f2pool.com,
  poolin.com, dxpool.com and antpool.com.

### Epic RandomX / `epiccash-randomx`

2 directory rows, 2 unique hosts:
  epicmine.io and epic.iniaku.my.id.

### Epic ProgPoW / `epiccash-progpow`

2 directory rows, 2 unique hosts:
  epicmine.io and epic.iniaku.my.id.

### Epic Cuckoo / `epiccash-cuckoo`

2 directory rows, 2 unique hosts:
  epicmine.io and epic.iniaku.my.id.

### Firo / `firo`

9 directory rows, 8 unique hosts:
  pool.rplant.xyz, woolypooly.com, smoozypool.es, firo.cedric-crispin.com,
  pooly.ca, ethcore.ru, firo-pplns.techminehub.com and fenixpool.com.

### Hypercoin / `hypercoin`

16 directory rows, 13 unique hosts:
  hashnomletz.com, cyberpool.pro, solopool.site, miningpool.hypercoin.network,
  mining4people.com, gatevia.io, minorpool.online, mcmpool.eu, imupool.nl,
  kriptokyng.com, amkira.network, pool.bitofsin.com and eu.go-poolmining.com.

### Junkcoin / `junkcoin`

16 directory rows, 16 unique hosts:
  emcd.io, pool.binance.com, beta.zulupool.com, f2pool.com, longpool.org,
  cloverpool.com, zpool.ca, okminer.com, aikapool.com, mining-dutch.nl,
  pool.kryptex.com, catcoin.premium-cminors-pools.com,
  merged1.cminors-pool.com, spiderpool.com, bowserlab.ddns.net and hash-hut.net.

### Kaspa / `kaspa`

42 directory rows, 37 unique hosts:
  kaspa.acc-pool.pw, solo.kaspa.acc-pool.pw, kaspa-pool.org, kas.humpool.com,
  emcd.io, whalepool.com, katpool.com, kekpool.com,
  rkstratum.rustykaspa.org, jsmining.site, pool.binance.com, cloverpool.com,
  kas.2miners.com, solo-kas.2miners.com, f2pool.com, cruxpool.com,
  tazmining.ch, trustpool.cc, woolypooly.com, jjpool.fr, k1pool.com,
  viabtc.com, poolin.com, mining4people.com, tw-pool.com, nushypool.com,
  kaspa.cedric-crispin.com, pool.kryptex.com, gogpool.eu, minepoolis.com,
  kaspa.herominers.com, smoozypool.es, l6pool.com, antpool.com,
  baikalmine.com, hashbay.io and cyberpool.io.

### Kerrigan X11 / `kerrigan-x11`

11 directory rows, 8 unique hosts:
  kerriganpool.com, zpool.ca, himpool.com, mining-dutch.nl, 1miner.net,
  crypto-eire.com, pooly.ca and pool.nitopool.online.

### Kerrigan KawPoW / `kerrigan-kawpow`

12 directory rows, 9 unique hosts:
  kerriganpool.com, pool.rplant.xyz, zpool.ca, himpool.com, mining-dutch.nl,
  1miner.net, pooly.ca, baikalmine.com and pool.nitopool.online.

### Kerrigan Equihash 200,9 / `kerrigan-equihash`

11 directory rows, 8 unique hosts:
  kerriganpool.com, zpool.ca, krgn.pool.enchantedforestdefi.com, himpool.com,
  mining-dutch.nl, 1miner.net, pooly.ca and pool.nitopool.online.

### Kerrigan Equihash 192,7 / `kerrigan-equihash192`

10 directory rows, 7 unique hosts: pool.rplant.xyz, kerriganpool.com, zpool.ca, himpool.com,
  1miner.net, pooly.ca and pool.nitopool.online.

### Litecoin II / `litecoin2`

12 directory rows, 10 unique hosts:
  miningcoin.online, zpool.ca, aikapool.com, luckydogpool.com, altcoinspool.cc,
  bowserlab.ddns.net, kriptokyng.com, primehash.org, vexta-pool.co.uk and
  mining-dutch.nl.

### MyDogecoin / `mydogecoin`

14 directory rows, 13 unique hosts:
  zalmex.online, zpool.ca, miningcoin.online, aikapool.com,
  miningpool.mydogecoin.fun, mining4people.com, gatevia.io, mcmpool.eu,
  minorpool.com, catcoin.premium-cminors-pools.com, merged1.cminors-pool.com,
  coinxpool.com and hash-hut.net.

### Neoxa / `neoxa`

9 directory rows, 9 unique hosts:
  fastpool.xyz, pool.rplant.xyz, aikapool.com, mining-dutch.nl, jackpool.ru,
  pooly.ca, mine.neoxa.net, gamikpool.com and zpool.ca.

### Pearl / `pearl`

38 directory rows, 33 unique hosts:
  pearlhash.xyz, akoyapool.com, pearl.alphapool.tech, pearl.jetskipool.ai,
  pearlpool.cloud, pearlfortune.org, rabbitminer.cc, snailminer.com,
  pearl.c3pool.org, pearl.coin-miners.info, pearl.pullsignal.co,
  pool.meta2miner.xyz, pool.linkrra.com, prlforge.com, pool.pearlvolt.run,
  himpool.com, k1pool.com, woolypooly.com, grandpool.io, pool.rplant.xyz,
  tw-pool.com, h9.com, nushypool.com, prl.2miners.com, solo-prl.2miners.com,
  1miner.net, pool.kryptex.com, pearl.herominers.com, prl.suprnova.cc,
  pearl.luckypool.io, f2pool.com, icminers.com and baikalmine.com.

### Pepecoin / `pepecoin`

32 directory rows, 29 unique hosts:
  emcd.io, pool.binance.com, beta.zulupool.com, cloverpool.com, f2pool.com,
  antpool.com, longpool.org, zpool.ca, okminer.com, viabtc.com, trustpool.cc,
  hashpoolpro.com, aikapool.com, mining4people.com, tpool.io, mining-dutch.nl,
  hitablock.com, coins.darkfibermines.com, pool.kryptex.com, minepoolis.com,
  catcoin.premium-cminors-pools.com, merged1.cminors-pool.com, spiderpool.com,
  bowserlab.ddns.net, pool.bitofsin.com, tokenxpool.online, pool4ever.com,
  hash-hut.net and kriptokyng.com.

### Quai / official project list

10 project-listed pools: [StratumX](https://www.stratumx.org/),
[AlphaPool](https://alphapool.tech),
[HeroMiners](https://quai.herominers.com),
[K1Pool](https://k1pool.com/pool/quaikawpow),
[Kryptex](https://pool.kryptex.com/quai),
[Hash-Hut](https://hash-hut.net/),
[PowerPool](https://powerpool.io/),
[Mining Dutch](https://www.mining-dutch.nl/),
[HIMPOOL](https://himpool.com/) and [2Miners](https://2miners.com).
Each pool must be checked separately for KawPoW, SHA-256 and Scrypt lane support.

### Qubic / `qubic`

4 directory rows, 4 unique hosts:
  qubic.minerlab.io, apool.io, connect.jetskipool.ai and platform.qubic.li.

### Raptoreum / `raptoreum`

25 directory rows, 20 unique hosts:
  flockpool.com, raptoreum.zone, pool.rplant.xyz, fastpool.xyz, woolypooly.com,
  zpool.ca, xpoolx.com, rtm.pukkapool.com, aikapool.com, rbmpool.com,
  mining-dutch.nl, rtm.suprnova.cc, pool.miningboard.com, minorpool.online,
  minepoolis.com, gamikpool.com, ethcore.ru, kriptokyng.com, c3pool.com and
  moneroocean.stream.

### Scash / `satoshicash`

11 directory rows, 8 unique hosts:
  scash.work, pool.rplant.xyz, tazmining.ch, rbmpool.com,
  satoshicash.cedric-crispin.com, icminers.com, magicalgirlsunite.moe and
  kcminers.com.

### Terracoin / `terracoin`

9 directory rows, 8 unique hosts:
  zpool.ca, au-merged-mine.cminors-pool.com, mining4people.com,
  mining-dutch.nl, bowserlab.ddns.net, kriptokyng.com, tokenxpool.online and
  hash-hut.net.

### Zano / `zano`

19 directory rows, 16 unique hosts:
  fastpool.xyz, rabbitminer.cc, versapool.cc, zano.pullsignal.co,
  woolypooly.com, zano.luckypool.io, k1pool.com, 1miner.net, smoozypool.es,
  zano.cedric-crispin.com, minepoolis.com, zano.herominers.com,
  homie-pool.xyz, ethcore.ru, superblockchain.zapto.org and
  eu.go-poolmining.com.

## Source hierarchy for future refreshes

Refresh in this order:

1. Coin project's official mining documentation and source repository.
2. Miner's official repository/release page.
3. Pool's own help/API page and recent-block endpoint.
4. Chain explorer/block coinbase data.
5. Dynamic aggregators such as MiningPoolStats and Hashrate.no.
6. Forums/social posts only as discovery leads, never as trusted download URLs.

The catalog must be regenerated and revalidated immediately before module
development begins. Pool lists in particular should be treated as a dated
snapshot rather than permanent application code.
