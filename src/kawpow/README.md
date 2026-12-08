# Altbase KawPoW CPU worker

The WebAssembly worker uses the consensus algorithm from [Altbase Core v0.0.1](https://github.com/AltbaseWallet/Altbbase-core/tree/v0.0.1/consensus/kawpow), commit 97924c19df90a494de5a8675136b7c4162faf541. Algorithm constants, cache and dataset sizes, and the light proof-of-work calculation follow that source. The mining module supplies a small WebAssembly interface and maintains one verification cache per hashing worker.

The vendored code retains its upstream notices and the GNU LGPL-3.0-or-later license. The Go WebAssembly JavaScript runtime included in builds comes from the building Go distribution.
