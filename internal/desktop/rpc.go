package desktop

import (
	"bufio"
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os/exec"
	"strings"
	"sync"
	"sync/atomic"
	"time"
)

type rpcResponse struct {
	ID      string          `json:"id"`
	Type    string          `json:"type"`
	Command string          `json:"command"`
	Success bool            `json:"success"`
	Data    json.RawMessage `json:"data"`
	Error   string          `json:"error"`
}

type rpcClient struct {
	cmd       *exec.Cmd
	stdin     io.WriteCloser
	writeMu   sync.Mutex
	pendingMu sync.Mutex
	pending   map[string]chan rpcResponse
	sequence  atomic.Uint64
	streaming atomic.Bool
	onEvent   func(json.RawMessage)
	done      chan struct{}
	closeOnce sync.Once
	stderrMu  sync.RWMutex
	stderr    []string
}

func startRPCClient(cmd *exec.Cmd, onEvent func(json.RawMessage)) (*rpcClient, error) {
	stdin, err := cmd.StdinPipe()
	if err != nil {
		return nil, err
	}
	stdout, err := cmd.StdoutPipe()
	if err != nil {
		return nil, err
	}
	stderr, err := cmd.StderrPipe()
	if err != nil {
		return nil, err
	}
	if err := cmd.Start(); err != nil {
		return nil, fmt.Errorf("start Pi: %w", err)
	}
	client := &rpcClient{
		cmd:     cmd,
		stdin:   stdin,
		pending: make(map[string]chan rpcResponse),
		onEvent: onEvent,
		done:    make(chan struct{}),
	}
	go client.readStdout(stdout)
	go client.readStderr(stderr)
	go func() {
		_ = cmd.Wait()
		client.failPending()
		close(client.done)
	}()
	return client, nil
}

func (c *rpcClient) readStdout(stdout io.Reader) {
	reader := bufio.NewReader(stdout)
	for {
		line, err := reader.ReadBytes('\n')
		line = bytes.TrimSuffix(line, []byte{'\n'})
		line = bytes.TrimSuffix(line, []byte{'\r'})
		if len(line) > 0 {
			c.handleRecord(line)
		}
		if err != nil {
			return
		}
	}
}

func (c *rpcClient) handleRecord(line []byte) {
	var header struct {
		ID   string `json:"id"`
		Type string `json:"type"`
	}
	if err := json.Unmarshal(line, &header); err != nil {
		return
	}
	if header.Type == "response" {
		var response rpcResponse
		if err := json.Unmarshal(line, &response); err == nil {
			c.pendingMu.Lock()
			waiter := c.pending[response.ID]
			delete(c.pending, response.ID)
			c.pendingMu.Unlock()
			if waiter != nil {
				waiter <- response
			}
		}
		return
	}
	switch header.Type {
	case "agent_start":
		c.streaming.Store(true)
	case "agent_settled":
		c.streaming.Store(false)
	}
	if c.onEvent != nil {
		c.onEvent(append(json.RawMessage(nil), line...))
	}
}

func (c *rpcClient) readStderr(stderr io.Reader) {
	scanner := bufio.NewScanner(stderr)
	for scanner.Scan() {
		c.stderrMu.Lock()
		c.stderr = append(c.stderr, scanner.Text())
		if len(c.stderr) > 30 {
			c.stderr = c.stderr[len(c.stderr)-30:]
		}
		c.stderrMu.Unlock()
	}
}

func (c *rpcClient) call(ctx context.Context, command map[string]any) (json.RawMessage, error) {
	id := fmt.Sprintf("desktop-%d", c.sequence.Add(1))
	command["id"] = id
	encoded, err := json.Marshal(command)
	if err != nil {
		return nil, err
	}
	waiter := make(chan rpcResponse, 1)
	c.pendingMu.Lock()
	c.pending[id] = waiter
	c.pendingMu.Unlock()
	c.writeMu.Lock()
	_, err = c.stdin.Write(append(encoded, '\n'))
	c.writeMu.Unlock()
	if err != nil {
		c.pendingMu.Lock()
		delete(c.pending, id)
		c.pendingMu.Unlock()
		return nil, err
	}
	select {
	case <-ctx.Done():
		c.pendingMu.Lock()
		delete(c.pending, id)
		c.pendingMu.Unlock()
		return nil, ctx.Err()
	case <-c.done:
		return nil, c.exitError()
	case response := <-waiter:
		if !response.Success {
			if response.Error == "" {
				response.Error = "Pi command failed: " + response.Command
			}
			return nil, errors.New(response.Error)
		}
		return response.Data, nil
	}
}

func (c *rpcClient) send(command map[string]any) error {
	encoded, err := json.Marshal(command)
	if err != nil {
		return err
	}
	c.writeMu.Lock()
	defer c.writeMu.Unlock()
	_, err = c.stdin.Write(append(encoded, '\n'))
	return err
}

func (c *rpcClient) failPending() {
	c.pendingMu.Lock()
	defer c.pendingMu.Unlock()
	for id := range c.pending {
		delete(c.pending, id)
	}
}

func (c *rpcClient) exitError() error {
	c.stderrMu.RLock()
	defer c.stderrMu.RUnlock()
	if len(c.stderr) == 0 {
		return errors.New("Pi process exited")
	}
	return fmt.Errorf("Pi process exited: %s", strings.Join(c.stderr, "\n"))
}

func (c *rpcClient) close() {
	c.closeOnce.Do(func() {
		_ = c.stdin.Close()
		select {
		case <-c.done:
		case <-time.After(3 * time.Second):
			_ = c.cmd.Process.Kill()
			<-c.done
		}
	})
}
