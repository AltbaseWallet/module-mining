# NNN mining RPC gateway

This optional node-side service forwards GetCurrentNetwork, GetInfo,
GetBlockDagInfo, GetBlockTemplate, NotifyNewBlockTemplate and SubmitBlock
requests to an existing local Nonsense RPC endpoint. Other request types,
multiple payloads and malformed protobuf framing are rejected. It holds no
wallet or SSH credentials. It is not installed on wallet clients.

Build from this directory with Go 1.24 or newer. Dependencies are pinned in
`go.mod` and `go.sum`. On Linux, compile on one CPU:

```sh
GOMAXPROCS=1 taskset -c 0 go test -p 1 ./...
GOMAXPROCS=1 CGO_ENABLED=0 taskset -c 0 go build -p 1 -trimpath -o gateway .
```

Example: `gateway --listen=0.0.0.0:39112 --upstream=127.0.0.1:39110`.
The default listener is loopback. Node operators decide which listener to
publish. This endpoint uses ordinary gRPC over TCP and no wallet-side TLS
certificate or login. The local node still enforces block consensus rules.
