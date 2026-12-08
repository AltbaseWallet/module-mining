// Copyright 2017 The go-ethereum Authors
// Adapted from Altbase Core consensus/kawpow/algorithm.go.
// SPDX-License-Identifier: LGPL-3.0-or-later

package main

import (
	"encoding/binary"
	"hash"
	"math/big"
	"unsafe"

	"golang.org/x/crypto/sha3"
)

const (
	datasetInitBytes   = 1 << 30
	datasetGrowthBytes = 1 << 23
	cacheInitBytes     = 1 << 24
	cacheGrowthBytes   = 1 << 17
	mixBytes           = 128
	hashBytes          = 64
	hashWords          = 16
	datasetParents     = 512
	cacheRounds        = 3
	epochLength        = 7500
	maxDonorHeight     = 14_000_000
	maxCacheBytes      = 256 * 1024 * 1024
)

func epochSize(epoch uint64, table []uint64, base, growth, stride uint64) uint64 {
	if epoch < uint64(len(table)) {
		return table[epoch]
	}
	size := base + growth*epoch - stride
	for !new(big.Int).SetUint64(size / stride).ProbablyPrime(1) {
		size -= 2 * stride
	}
	return size
}

func cacheSize(epoch uint64) uint64 {
	return epochSize(epoch, cacheSizes[:], cacheInitBytes, cacheGrowthBytes, hashBytes)
}

func datasetSize(epoch uint64) uint64 {
	return epochSize(epoch, datasetSizes[:], datasetInitBytes, datasetGrowthBytes, mixBytes)
}

type hasher func(dest, data []byte)

func makeHasher(h hash.Hash) hasher {
	readable := h.(interface {
		hash.Hash
		Read([]byte) (int, error)
	})
	return func(dest, data []byte) {
		readable.Reset()
		readable.Write(data)
		readable.Read(dest[:h.Size()])
	}
}

func seedHash(epoch uint64) []byte {
	seed := make([]byte, 32)
	keccak := makeHasher(sha3.NewLegacyKeccak256())
	for i := uint64(0); i < epoch; i++ {
		keccak(seed, seed)
	}
	return seed
}

// WebAssembly memory is little-endian. Reuse the same backing array for
// cache generation and hashing to avoid keeping two copies per CPU thread.
func generateCache(words []uint32, seed []byte) {
	cache := unsafe.Slice((*byte)(unsafe.Pointer(&words[0])), len(words)*4)
	rows := len(cache) / hashBytes
	keccak := makeHasher(sha3.NewLegacyKeccak512())
	keccak(cache, seed)
	for offset := hashBytes; offset < len(cache); offset += hashBytes {
		keccak(cache[offset:], cache[offset-hashBytes:offset])
	}
	var mixed [hashBytes]byte
	for round := 0; round < cacheRounds; round++ {
		for row := 0; row < rows; row++ {
			before := ((row - 1 + rows) % rows) * hashBytes
			destination := row * hashBytes
			selected := int(binary.LittleEndian.Uint32(cache[destination:])%uint32(rows)) * hashBytes
			for i := range mixed {
				mixed[i] = cache[before+i] ^ cache[selected+i]
			}
			keccak(cache[destination:], mixed[:])
		}
	}
}

func generateCDag(cache []uint32) []uint32 {
	cDag := make([]uint32, kawpowCacheWords)
	keccak := makeHasher(sha3.NewLegacyKeccak512())
	for i := uint32(0); i < kawpowCacheWords/hashWords; i++ {
		data := generateDatasetItem(cache, i, keccak)
		for j := uint32(0); j < hashWords; j++ {
			cDag[i*hashWords+j] = binary.LittleEndian.Uint32(data[4*j:])
		}
	}
	return cDag
}

func isLittleEndian() bool { return true }

// fnv is an algorithm inspired by the FNV hash, which in some cases is used as
// a non-associative substitute for XOR. Note that we multiply the prime with
// the full 32-bit input, in contrast with the FNV-1 spec which multiplies the
// prime with one byte (octet) in turn.
func fnv(a, b uint32) uint32 {
	return a*0x01000193 ^ b
}

// fnvHash mixes in data into mix using the ethash fnv method.
func fnvHash(mix []uint32, data []uint32) {
	for i := 0; i < len(mix); i++ {
		mix[i] = mix[i]*0x01000193 ^ data[i]
	}
}

// generateDatasetItem combines data from 256 pseudorandomly selected cache nodes,
// and hashes that to compute a single dataset node.
func generateDatasetItem(cache []uint32, index uint32, keccak512 hasher) []byte {
	// Calculate the number of theoretical rows (we use one buffer nonetheless)
	rows := uint32(len(cache) / hashWords)

	// Initialize the mix
	mix := make([]byte, hashBytes)

	binary.LittleEndian.PutUint32(mix, cache[(index%rows)*hashWords]^index)
	for i := 1; i < hashWords; i++ {
		binary.LittleEndian.PutUint32(mix[i*4:], cache[(index%rows)*hashWords+uint32(i)])
	}
	keccak512(mix, mix)

	// Convert the mix to uint32s to avoid constant bit shifting
	intMix := make([]uint32, hashWords)
	for i := 0; i < len(intMix); i++ {
		intMix[i] = binary.LittleEndian.Uint32(mix[i*4:])
	}
	// fnv it with a lot of random cache nodes based on index
	for i := uint32(0); i < datasetParents; i++ {
		parent := fnv(index^i, intMix[i%16]) % rows
		fnvHash(intMix, cache[parent*hashWords:])
	}
	// Flatten the uint32 mix into a binary one and return
	for i, val := range intMix {
		binary.LittleEndian.PutUint32(mix[i*4:], val)
	}
	keccak512(mix, mix)
	return mix
}

var cacheSizes = [...]uint64{
	16776896, 16907456, 17039296, 17170112, 17301056, 17432512, 17563072, 17693888, 17824192, 17955904,
	18087488, 18218176, 18349504, 18481088, 18611392, 18742336, 18874304, 19004224, 19135936, 19267264,
	19398208, 19529408, 19660096, 19791424, 19922752, 20053952, 20184896, 20315968, 20446912, 20576576,
	20709184, 20840384, 20971072, 21102272, 21233216, 21364544, 21494848, 21626816, 21757376, 21887552,
	22019392, 22151104, 22281536, 22412224, 22543936, 22675264, 22806464, 22935872, 23068096, 23198272,
	23330752, 23459008, 23592512, 23723968, 23854912, 23986112, 24116672, 24247616, 24378688, 24509504,
	24640832, 24772544, 24903488, 25034432, 25165376, 25296704, 25427392, 25558592, 25690048, 25820096,
	25951936, 26081728, 26214208, 26345024, 26476096, 26606656, 26737472, 26869184, 26998208, 27131584,
	27262528, 27393728, 27523904, 27655744, 27786688, 27917888, 28049344, 28179904, 28311488, 28441792,
	28573504, 28700864, 28835648, 28966208, 29096768, 29228608, 29359808, 29490752, 29621824, 29752256,
}

var datasetSizes = [...]uint64{
	1073739904, 1082130304, 1090514816, 1098906752, 1107293056, 1115684224, 1124070016, 1132461952, 1140849536, 1149232768,
	1157627776, 1166013824, 1174404736, 1182786944, 1191180416, 1199568512, 1207958912, 1216345216, 1224732032, 1233124736,
	1241513344, 1249902464, 1258290304, 1266673792, 1275067264, 1283453312, 1291844992, 1300234112, 1308619904, 1317010048,
	1325397376, 1333787776, 1342176128, 1350561664, 1358954368, 1367339392, 1375731584, 1384118144, 1392507008, 1400897408,
	1409284736, 1417673344, 1426062464, 1434451072, 1442839168, 1451229056, 1459615616, 1468006016, 1476394112, 1484782976,
	1493171584, 1501559168, 1509948032, 1518337664, 1526726528, 1535114624, 1543503488, 1551892096, 1560278656, 1568669056,
	1577056384, 1585446272, 1593831296, 1602219392, 1610610304, 1619000192, 1627386752, 1635773824, 1644164224, 1652555648,
	1660943488, 1669332608, 1677721216, 1686109312, 1694497664, 1702886272, 1711274624, 1719661184, 1728047744, 1736434816,
	1744829056, 1753218944, 1761606272, 1769995904, 1778382464, 1786772864, 1795157888, 1803550592, 1811937664, 1820327552,
	1828711552, 1837102976, 1845488768, 1853879936, 1862269312, 1870656896, 1879048064, 1887431552, 1895825024, 1904212096,
}

var ravencoinKawpow [15]uint32 = [15]uint32{
	0x00000072, //R
	0x00000041, //A
	0x00000056, //V
	0x00000045, //E
	0x0000004E, //N
	0x00000043, //C
	0x0000004F, //O
	0x00000049, //I
	0x0000004E, //N
	0x0000004B, //K
	0x00000041, //A
	0x00000057, //W
	0x00000050, //P
	0x0000004F, //O
	0x00000057, //W
}
