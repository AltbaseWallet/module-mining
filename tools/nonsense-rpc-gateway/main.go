// A mining-only gRPC entrance to a local Nonsense node. Wallets need no SSH login.
package main

import (
	"context"
	"flag"
	"fmt"
	"google.golang.org/grpc"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/credentials/insecure"
	_ "google.golang.org/grpc/encoding/gzip"
	"google.golang.org/grpc/status"
	"google.golang.org/protobuf/encoding/protowire"
	"io"
	"log"
	"net"
)

type rawCodec struct{}

func (rawCodec) Name() string                          { return "proto" }
func (rawCodec) Marshal(v interface{}) ([]byte, error) { return *v.(*[]byte), nil }
func (rawCodec) Unmarshal(data []byte, v interface{}) error {
	*v.(*[]byte) = append([]byte(nil), data...)
	return nil
}

// NonsensedMessage oneof tags from the published messages.proto.
func allowed(data []byte) bool {
	n, typ, used := protowire.ConsumeTag(data)
	if used < 0 || typ != protowire.BytesType {
		return false
	}
	switch n {
	case 1001, 1003, 1005, 1035, 1063, 1081:
	default:
		return false
	}
	_, usedValue := protowire.ConsumeBytes(data[used:])
	return usedValue >= 0 && used+usedValue == len(data)
}

type gateway struct {
	upstream string
	slots    chan struct{}
}

func (g *gateway) handle(_ interface{}, down grpc.ServerStream) error {
	method, _ := grpc.MethodFromServerStream(down)
	if method != "/protowire.RPC/MessageStream" {
		return status.Error(codes.Unimplemented, "mining RPC only")
	}
	select {
	case g.slots <- struct{}{}:
		defer func() { <-g.slots }()
	default:
		return status.Error(codes.ResourceExhausted, "mining connection limit")
	}
	ctx, cancel := context.WithCancel(down.Context())
	defer cancel()
	conn, err := grpc.NewClient(g.upstream, grpc.WithTransportCredentials(insecure.NewCredentials()))
	if err != nil {
		return err
	}
	defer conn.Close()
	up, err := conn.NewStream(ctx, &grpc.StreamDesc{ClientStreams: true, ServerStreams: true}, method,
		grpc.ForceCodec(rawCodec{}), grpc.MaxCallRecvMsgSize(12<<20), grpc.MaxCallSendMsgSize(4<<20))
	if err != nil {
		return err
	}
	done := make(chan error, 2)
	go func() {
		for {
			var data []byte
			if err := down.RecvMsg(&data); err != nil {
				done <- err
				return
			}
			if !allowed(data) {
				tag, kind, _ := protowire.ConsumeTag(data)
				log.Printf("Blocked request tag=%d wire=%d length=%d", tag, kind, len(data))
				done <- status.Error(codes.PermissionDenied, "only mining RPC requests are allowed")
				return
			}
			if err := up.SendMsg(&data); err != nil {
				done <- err
				return
			}
		}
	}()
	go func() {
		for {
			var data []byte
			if err := up.RecvMsg(&data); err != nil {
				done <- err
				return
			}
			if err := down.SendMsg(&data); err != nil {
				done <- err
				return
			}
		}
	}()
	err = <-done
	if err == io.EOF {
		return nil
	}
	log.Printf("RPC stream closed: %v", err)
	return err
}
func main() {
	listen := flag.String("listen", "127.0.0.1:39112", "Mining RPC listen address")
	upstream := flag.String("upstream", "127.0.0.1:39110", "Local Nonsense node RPC")
	flag.Parse()
	listener, err := net.Listen("tcp", *listen)
	if err != nil {
		log.Fatal(err)
	}
	g := &gateway{upstream: *upstream, slots: make(chan struct{}, 64)}
	server := grpc.NewServer(grpc.ForceServerCodec(rawCodec{}), grpc.MaxRecvMsgSize(4<<20), grpc.MaxSendMsgSize(12<<20), grpc.MaxConcurrentStreams(2), grpc.UnknownServiceHandler(g.handle))
	fmt.Printf("NNN mining gateway listening on %s\n", listener.Addr())
	if err := server.Serve(listener); err != nil {
		log.Fatal(err)
	}
}
