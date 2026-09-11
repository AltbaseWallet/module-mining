# Mining 0.1.12 verification

## Reproduced failure

The wallet adds a module version query to its runtime entry import. Node does
not propagate that query to relative ESM dependencies. Updating the files and
importing the new entry can therefore retain adapters and process supervision
loaded from an earlier release.

With the unchanged host extracted from Wallet 0.1.8, a signed Mining 0.1.9
frontend was opened and upgraded to signed 0.1.11 without restarting the host.
The 0.1.11 manifest and files verified, but the loaded Nonsense adapter still
contained 0.1.9's one-worker restriction. This explains the observed error.
The previous update test verified installation and catalog access, but did
not compile or start a multiple-worker job afterward. Its earlier success
must not be interpreted as proof that a running process refreshed all code.

## Correction

The module build produces `dist/src/runtime-bundle.js`, a single ESM entry
containing all module implementation code, with only Node built-ins imported.
The wallet's existing versioned entry URL now identifies the complete runtime.
No relative adapter or launcher import can reuse the old dependency cache.
`module.json` selects this entry. The wallet host and its update API are unchanged.

The module-owned builder uses Rolldown from the wallet build toolchain. The
wallet's Mining packaging script invokes it after TypeScript compilation and
before signing. This build-script adjustment does not change wallet binaries.
Standalone module builds use `npm run build` as before. TypeScript output is
retained for declarations and development tests; the installed runtime uses
the single bundled entry.

## Regression checks

- All 23 existing runtime/adapter tests pass.
- A cache regression first demonstrates that a versioned index can retain the
  legacy one-worker adapter, then loads the bundled entry in the same process
  and compiles three workers for both Linux x64 and Windows x64.
- The public runtime exports match the previous entry. A subsequent synthetic
  bundle revision also loads freshly through the versioned entry URL.
- The packaged entry launches three local fixture executables, reports their
  aggregate hashrate and stops all three processes. Fixtures do not connect
  to a blockchain or perform mining.

Run `npm test` for the 25 runtime and update tests. The separate browser
notification tests from 0.1.11 remain available in `tests/update-ui.test.cjs`.
The exact signed-package GUI upgrade and official-miner checks are recorded
in the release notes and local evidence after packaging.

Compilation and packaging are restricted to one CPU. Runtime tests may launch
the three requested mining workers. User wallets and secret source are not
needed for the tests. No wallet transaction is signed or sent.

## Scope and limits

This update changes module packaging and the entry descriptor. Nonsense's
adapter, worker implementation, miner binary, catalog and node gateway are
unchanged from 0.1.11. Module notifications remain unchanged as well.
Platform archives retain the existing signed module format. Native Windows
and macOS runtime checks are not implied by platform-independent validation;
the official NNN miner remains available only for Windows/Linux CPU mining.
