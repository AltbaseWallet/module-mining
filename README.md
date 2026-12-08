# Altbase Mining Module

This optional module owns mining jobs, miner adapters, pool configuration,
artifact verification, process supervision, logs, and the Mining UI. It does
not contain coin wallet code or bundled miner executables.

## Security boundary

- The wallet host may provide a selected public payout address.
- Seed phrases, private keys, transaction signing, and wallet database access
  are outside the module capability set.
- Miner packages require an explicit user action and are stored outside the
  base wallet installation.
- The bundled catalog is covered by the trusted wallet package manifest.
  Remotely supplied module catalogs require an Ed25519 signature.
- Miner releases are deliberately independent of the module signature and can
  be downloaded from their configured upstream HTTPS source without a
  publisher checksum gate. The module records a local fingerprint after
  installation only to detect later on-disk modification.
- Processes are launched directly as an executable plus an argument array.
  Shells, PowerShell, `cmd.exe`, startup persistence, and catalog-supplied
  executable paths are rejected.
- Pool passwords and API tokens are secret references. They are resolved by a
  host-provided encrypted secret store only at process launch time.

## Configuration

Every mining job has an `Altbase Mining Job JSON v1` source config. A
versioned adapter validates it and renders either a native miner config file or
a managed process argument array. The UI exposes Basic, Advanced, and Raw
views over the same normalized config.

## Pool library

- The signed catalog contains verified, directly selectable pool presets.
- The research directory is parsed into a searchable list of pool candidates.
  Candidate hostnames are never treated as executable presets because pool
  ports, transport, fees, payout modes, and login formats can change.
- A user can convert a research candidate into a local custom pool, or create,
  edit, and delete a custom pool directly.
- Custom pool records contain only the coin, algorithm, endpoint, payout mode,
  public username template, region, and payout notes. Pool fees are deliberately
  not user-editable because the remote pool controls the real fee. URL credentials,
  passwords, wallet secrets, unknown template placeholders, and unsafe
  transports are rejected.
- Custom pools are stored atomically in the module data directory and remain
  separate from wallet seed and transaction storage.

The Mining module has its own GitHub release channel and can advance
independently while the host wallet remains on the same release.

## Altbase Coin mining

Choose SHA-256d, Scrypt or KawPoW on the **Altbase Coin** mining screen.
The official Altbase pool is selected by default. Choose **Custom pool** to
enter another Stratum endpoint or **Solo via your node** to use a node with
Stratum enabled. The solo defaults are TCP ports 3335 for SHA-256d, 3334 for
Scrypt and 3333 for KawPoW. Override the URL if your node uses different ports.

The built-in CPU miner supports SHA-256d, Scrypt and KawPoW. KawPoW CPU
workers use the Altbase Core proof-of-work implementation in WebAssembly.
KawPoW GPU jobs use a compatible Rigel or SRBMiner-MULTI release on Windows or Linux. Select an
external miner to see the endpoint, worker and password settings for an ASIC
or another Stratum client. The wallet validates each managed miner download
and starts it only when requested.

Building the module from source requires Go 1.24 or newer to build the
[KawPoW WebAssembly worker](src/kawpow/README.md).

## Release contract

- Repository: `AltbaseWallet/module-mining`
- Stable tag: `v0.1.20`
- Automatic-update archive: `altbase-mining-module-0.1.20.tar.gz`
- Manifest: `altbase-mining-module-0.1.20.manifest.json`
- Windows, Linux, and macOS use the same module archive. The module downloads
  miner executables separately for the active host platform.

The user starts installation or an update from the wallet. The wallet checks
the latest stable GitHub release, downloads the versioned archive, checks the
manifest and each file's hash, and installs the module into the per-user data
directory. A package signature is optional.

## Desktop platform matrix

| Miner | Windows x64 | Linux x64 | macOS x64 | macOS arm64 |
| --- | --- | --- | --- | --- |
| XMRig | Yes | Yes | Yes | Yes |
| Rigel | Yes | Yes | No upstream package | No upstream package |
| SRBMiner-Multi | Yes | Yes | No upstream package | No upstream package |
| QLI Client | Yes | Yes | No upstream package | No upstream package |
| Nonsense CPU | Yes | Yes | No upstream package | No upstream package |

The module selects an artifact using the host platform reported by Electron.
Miner and coin choices without a matching artifact are hidden before a job can
be created. Unsupported binaries are never substituted across operating
systems.

The wallet and module UI run natively on Apple Silicon. XMRig uses its native
macOS arm64 release there. A miner without a matching package remains
unavailable instead of silently falling back to an Intel executable that
requires Rosetta.

Build and test on Linux from the wallet repository root.

```bash
npm run test:mining
```

Package the built module on Linux.

```bash
npm run release:mining
```

The command writes the manifest, module archive, and SHA-256 checksums to
`artifacts/mining-0.1.19/`.

The frontend vendors Lucide `0.468.0` locally under `frontend/vendor` so an
installed module never executes UI code from a CDN. The upstream ISC license is
stored beside the vendored source.

## Nonsense (NNN) CPU workers

Open NNN in the wallet, choose Mining, install/update this optional module, and
press Start. The existing installer downloads the official `nonsenseminer`
ZIP for Windows x64 or Linux x64 from `nonsense-project/nonsense`. The miner
is not bundled into the wallet or the module archive. Existing installed
miners are reused, and all other coin/miner entries remain available.

Choose **Altbase NNN Solo** for the configured remote node or **Local NNN node**
for an already synchronized node on `127.0.0.1:39110`. The payout is supplied by
the selected wallet. No SSH credentials, wallet seed or private key are needed.
The remote gateway permits mining RPC methods and keeps the node's general
RPC endpoint local. Operators can inspect `tools/nonsense-rpc-gateway/`.

The official miner uses one CPU worker per process and NonsenseHashV2 /
FishHashPlus. The CPU slider selects how many official miner processes run
as one managed job, up to the detected logical CPU count. All workers use
the same selected payout address and RPC endpoint. Their current hashrates
are added together; stale samples expire. Stop ends every worker. If a worker
fails, the group is stopped so the normal host can restart the whole job.
Stop a running job before changing its CPU count. More workers consume
additional CPU and memory; one worker remains the default.

The official miner has no GPU backend, macOS package or HTTP statistics API.
The adapter selects the light dataset and normalizes its hashrate output for
existing wallet hosts. The native log's `Submitting block` line is not an
acceptance acknowledgement; acceptance counters are shown as unavailable.
Use the node or explorer to verify submitted blocks and matured rewards.

Individual miner packages use their configured upstream downloads and a local
integrity record.
