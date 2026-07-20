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

The Mining module has its own signed GitHub release channel and can advance
independently while the host wallet remains on the same release. Version
`0.1.6` is the first public stable release of the module and is compatible
with Altbase Wallet `0.1.6`.

## Release contract

- Repository: `AltbaseWallet/module-mining`
- Stable tag for this release: `v0.1.6`
- Automatic-update archive: `altbase-mining-module-0.1.6.tar.gz`
- Windows x64: `altbase-mining-module-0.1.6-windows-x64.tar.gz`
- Linux x64: `altbase-mining-module-0.1.6-linux-x64.tar.gz`
- macOS Intel: `altbase-mining-module-0.1.6-macos-x64.tar.gz`
- macOS Apple Silicon: `altbase-mining-module-0.1.6-macos-arm64.tar.gz`
- Signed manifest: `altbase-mining-module-0.1.6.manifest.json`
- Signature: Ed25519 with the Altbase Mining release key embedded in the wallet
- Package format: signed OS-neutral module code published under explicit
  platform names; miner executables are selected and downloaded separately for
  the active host platform

The user starts installation from the wallet. The wallet reads the latest
stable GitHub release, validates the signed manifest, downloads the exact
versioned archive, verifies every packaged module file, and installs it into
the per-user data directory. The private signing key remains outside every
source repository and release asset.

## Desktop platform matrix

| Miner | Windows x64 | Linux x64 | macOS x64 | macOS arm64 |
| --- | --- | --- | --- | --- |
| XMRig | Yes | Yes | Yes | Yes |
| Rigel | Yes | Yes | No upstream package | No upstream package |
| SRBMiner-Multi | Yes | Yes | No upstream package | No upstream package |
| QLI Client | Yes | Yes | No upstream package | No upstream package |

The module selects an artifact using the host platform reported by Electron.
Miner and coin choices without a matching artifact are hidden before a job can
be created. Unsupported binaries are never substituted across operating
systems.

The wallet and module UI run natively on Apple Silicon. XMRig uses its native
macOS arm64 release there. A miner without a matching package remains
unavailable instead of silently falling back to an Intel executable that
requires Rosetta.

Build and test from the wallet repository root:

```powershell
node_modules\.bin\tsc.cmd -p modules\mining\tsconfig.json
node --test modules\mining\dist\tests\*.test.js
```

Create the signed GitHub release assets from any supported development host:

```bash
npm run release:mining
```

The command writes the signed manifest, the backward-compatible automatic-update
archive, and four platform-labelled archives to `release/mining-module/`.

The frontend vendors Lucide `0.468.0` locally under `frontend/vendor` so an
installed module never executes UI code from a CDN. The upstream ISC license is
stored beside the vendored source.
