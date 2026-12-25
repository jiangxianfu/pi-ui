package desktop

import (
	"bufio"
	"context"
	"encoding/json"
	"fmt"
	"os"
	"os/exec"
	"testing"
	"time"
)

func TestRPCClientCorrelatesResponsesAndStreamsEvents(t *testing.T) {
	cmd := exec.Command(os.Args[0], "-test.run=TestRPCHelperProcess")
	cmd.Env = append(os.Environ(), "PI_DESKTOP_RPC_HELPER=1")
	events := make(chan json.RawMessage, 1)
	client, err := startRPCClient(cmd, func(event json.RawMessage) { events <- event })
	if err != nil {
		t.Fatal(err)
	}
	defer client.close()
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	data, err := client.call(ctx, map[string]any{"type": "get_state"})
	if err != nil {
		t.Fatal(err)
	}
	var state struct {
		SessionID string `json:"sessionId"`
	}
	if err := json.Unmarshal(data, &state); err != nil {
		t.Fatal(err)
	}
	if state.SessionID != "rpc-test" {
		t.Fatalf("unexpected response: %s", data)
	}
	select {
	case event := <-events:
		var header struct {
			Type string `json:"type"`
		}
		if err := json.Unmarshal(event, &header); err != nil || header.Type != "agent_start" {
			t.Fatalf("unexpected event %s: %v", event, err)
		}
	case <-ctx.Done():
		t.Fatal("timed out waiting for event")
	}
	if !client.streaming.Load() {
		t.Fatal("agent_start did not mark the client as streaming")
	}
}

func TestRPCHelperProcess(t *testing.T) {
	if os.Getenv("PI_DESKTOP_RPC_HELPER") != "1" {
		return
	}
	scanner := bufio.NewScanner(os.Stdin)
	for scanner.Scan() {
		var command map[string]any
		if json.Unmarshal(scanner.Bytes(), &command) != nil {
			os.Exit(2)
		}
		fmt.Fprintln(os.Stdout, `{"type":"agent_start"}`)
		response := map[string]any{
			"id": command["id"], "type": "response", "command": command["type"],
			"success": true, "data": map[string]any{"sessionId": "rpc-test"},
		}
		encoded, _ := json.Marshal(response)
		fmt.Fprintln(os.Stdout, string(encoded))
	}
	os.Exit(0)
}
