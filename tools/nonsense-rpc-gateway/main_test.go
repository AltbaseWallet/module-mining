package main

import (
	"bytes"
	"context"
	"net"
	"testing"
	"time"

	"google.golang.org/grpc"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/credentials/insecure"
	"google.golang.org/grpc/status"
	"google.golang.org/protobuf/encoding/protowire"
)

func request(n protowire.Number) []byte {
	return protowire.AppendBytes(protowire.AppendTag(nil, n, protowire.BytesType), nil)
}

func serveFixture(t *testing.T, handler grpc.StreamHandler) string {
	t.Helper()
	listener, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	server := grpc.NewServer(grpc.ForceServerCodec(rawCodec{}), grpc.UnknownServiceHandler(handler))
	t.Cleanup(server.Stop)
	go server.Serve(listener)
	return listener.Addr().String()
}

func TestCompressedMiningStreamAndDeniedRequest(t *testing.T) {
	upstream := serveFixture(t, func(_ interface{}, stream grpc.ServerStream) error {
		if err := grpc.SetSendCompressor(stream.Context(), "gzip"); err != nil {
			return err
		}
		for {
			var data []byte
			if err := stream.RecvMsg(&data); err != nil {
				return err
			}
			if err := stream.SendMsg(&data); err != nil {
				return err
			}
		}
	})
	g := &gateway{upstream: upstream, slots: make(chan struct{}, 1)}
	endpoint := serveFixture(t, g.handle)
	conn, err := grpc.NewClient(endpoint, grpc.WithTransportCredentials(insecure.NewCredentials()))
	if err != nil {
		t.Fatal(err)
	}
	defer conn.Close()
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	stream, err := conn.NewStream(ctx, &grpc.StreamDesc{ClientStreams: true, ServerStreams: true},
		"/protowire.RPC/MessageStream", grpc.ForceCodec(rawCodec{}), grpc.UseCompressor("gzip"))
	if err != nil {
		t.Fatal(err)
	}
	data := request(1063)
	if err := stream.SendMsg(&data); err != nil {
		t.Fatal(err)
	}
	var reply []byte
	if err := stream.RecvMsg(&reply); err != nil {
		t.Fatal(err)
	}
	if !bytes.Equal(data, reply) {
		t.Fatal("compressed RPC payload changed in transit")
	}
	denied := request(1051)
	if err := stream.SendMsg(&denied); err != nil {
		t.Fatal(err)
	}
	if err := stream.RecvMsg(&reply); status.Code(err) != codes.PermissionDenied {
		t.Fatalf("non-mining RPC should be denied, got %v", err)
	}
}
func TestMiningWhitelist(t *testing.T) {
	for _, n := range []protowire.Number{1001, 1003, 1005, 1035, 1063, 1081} {
		if !allowed(request(n)) {
			t.Fatalf("mining method %d denied", n)
		}
	}
	for _, n := range []protowire.Number{1, 2, 3, 1020, 1051, 1069, 1101, 9999} {
		if allowed(request(n)) {
			t.Fatalf("non-mining method %d allowed", n)
		}
	}
	for _, data := range [][]byte{nil, {0xff}, append(request(1063), request(1051)...), append(request(1051), request(1063)...), protowire.AppendTag(nil, 1063, protowire.VarintType)} {
		if allowed(data) {
			t.Fatal("malformed or multiple requests allowed")
		}
	}
}
