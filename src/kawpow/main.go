// SPDX-License-Identifier: LGPL-3.0-or-later

package main

import (
	"bytes"
	"encoding/hex"
	"strconv"
	"syscall/js"
)

func main() {
	var height, cachedEpoch uint64
	var cache, cDag []uint32

	prepare := js.FuncOf(func(_ js.Value, args []js.Value) any {
		if len(args) != 2 || args[0].Type() != js.TypeNumber || args[1].Type() != js.TypeString {
			return "Invalid KawPoW job"
		}
		number := args[0].Float()
		if number < 0 || number > maxDonorHeight || float64(uint64(number)) != number {
			return "KawPoW donor height is outside the consensus range"
		}
		nextHeight := uint64(number)
		epoch := nextHeight / epochLength
		seed := seedHash(epoch)
		claimed, err := hex.DecodeString(args[1].String())
		if err != nil || !bytes.Equal(seed, claimed) {
			return "KawPoW seed does not match the donor height"
		}
		size := cacheSize(epoch)
		if size > maxCacheBytes {
			return "KawPoW cache exceeds the consensus limit"
		}
		if len(cache) == 0 || cachedEpoch != epoch {
			if cap(cache) < int(size/4) {
				cache = make([]uint32, size/4)
			} else {
				cache = cache[:size/4]
			}
			generateCache(cache, seed)
			cDag = generateCDag(cache)
			cachedEpoch = epoch
		}
		height = nextHeight
		return nil
	})
	hash := js.FuncOf(func(_ js.Value, args []js.Value) any {
		if len(args) != 2 || len(cache) == 0 {
			return nil
		}
		header, err := hex.DecodeString(args[0].String())
		nonce, nonceErr := strconv.ParseUint(args[1].String(), 16, 64)
		if err != nil || len(header) != 32 || nonceErr != nil {
			return nil
		}
		mix, digest := kawpowLight(datasetSize(cachedEpoch), cache, header, nonce, height, cDag)
		return js.ValueOf([]any{hex.EncodeToString(mix), hex.EncodeToString(digest)})
	})
	js.Global().Set("altbaseKawpow", map[string]any{"prepare": prepare, "hash": hash})
	select {}
}
