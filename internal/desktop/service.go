package desktop

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"
	"unicode/utf8"

	"github.com/egoist/mygo"
)

// PiEvents streams raw Pi session events to the frontend.
var PiEvents = mygo.NewEvent[EventEnvelope]("pi:event")

// ThreadChanged tells the frontend to refresh one sidebar item.
var ThreadChanged = mygo.NewEvent[Thread]("threads:changed")

// Service owns Pi subprocesses and the desktop's persisted session index.
type Service struct {
	store      *store
	defaultCwd string
	resourceMu sync.Mutex
	clientMu   sync.Mutex
	clients    map[string]*rpcClient
}

// NewService creates an unconfigured service.
func NewService() *Service {
	return &Service{clients: make(map[string]*rpcClient)}
}

// Configure loads persisted state after MyGo is ready.
func (s *Service) Configure(dataDir, cwd string) error {
	store, err := openStore(dataDir)
	if err != nil {
		return err
	}
	s.store = store
	s.defaultCwd = cwd
	applyMyGoTheme(store.getSettings().Theme)
	return nil
}

// ThemeSource maps the persisted appearance to MyGo's native theme.
func ThemeSource(theme string) mygo.ThemeSource {
	switch theme {
	case "light":
		return mygo.ThemeLight
	case "system":
		return mygo.ThemeSystem
	default:
		return mygo.ThemeDark
	}
}

// GetBootstrap returns the sidebar and initial workspace.
func (s *Service) GetBootstrap() (Bootstrap, error) {
	if s.store == nil {
		return Bootstrap{}, errors.New("Pi desktop storage is not configured")
	}
	settings := s.store.getSettings()
	cwd := settings.LastCwd
	if cwd == "" {
		cwd = s.defaultCwd
	}
	return Bootstrap{Threads: s.store.listThreads(), Cwd: cwd, Settings: settings}, nil
}

// ListThreads returns all conversations, newest first.
func (s *Service) ListThreads() ([]Thread, error) {
	if s.store == nil {
		return nil, errors.New("Pi desktop storage is not configured")
	}
	return s.store.listThreads(), nil
}

// CreateThread starts a persisted Pi session in cwd.
func (s *Service) CreateThread(cwd string) (ThreadSnapshot, error) {
	cwd, err := s.resolveCwd(cwd)
	if err != nil {
		return ThreadSnapshot{}, err
	}
	now := time.Now().UnixMilli()
	thread := Thread{
		ID:        newID(),
		Title:     "新聊天",
		Cwd:       cwd,
		CreatedAt: now,
		UpdatedAt: now,
	}
	if err := s.store.putThread(thread); err != nil {
		return ThreadSnapshot{}, err
	}
	settings := s.store.getSettings()
	settings.LastCwd = cwd
	_ = s.store.putSettings(settings)
	snapshot, err := s.snapshot(thread.ID)
	if err != nil {
		s.closeClient(thread.ID)
		_ = s.store.deleteThread(thread.ID)
		return ThreadSnapshot{}, err
	}
	ThreadChanged.Broadcast(snapshot.Thread)
	return snapshot, nil
}

// OpenThread resumes a conversation and returns its complete state.
func (s *Service) OpenThread(id string) (ThreadSnapshot, error) {
	return s.snapshot(id)
}

// SendPrompt sends text and optional images to Pi.
func (s *Service) SendPrompt(id, message string, images []PromptImage) error {
	if strings.TrimSpace(message) == "" && len(images) == 0 {
		return errors.New("请输入消息")
	}
	client, err := s.clientFor(id)
	if err != nil {
		return err
	}
	command := map[string]any{"type": "prompt", "message": message}
	if len(images) > 0 {
		command["images"] = images
	}
	if client.streaming.Load() {
		command["streamingBehavior"] = "followUp"
	}
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	data, err := client.call(ctx, command)
	if err != nil {
		return err
	}
	var disposition struct {
		Disposition string `json:"disposition"`
	}
	_ = json.Unmarshal(data, &disposition)
	if disposition.Disposition == "handled" {
		s.handleEvent(id, json.RawMessage(`{"type":"agent_settled","aborted":false}`))
	}
	thread, _ := s.store.getThread(id)
	isFirst := thread.Title == "新聊天" || thread.Title == ""
	updated, err := s.store.updateThread(id, func(thread *Thread) {
		if isFirst {
			thread.Title = shortTitle(message)
		}
		thread.Preview = shortPreview(message)
		thread.UpdatedAt = time.Now().UnixMilli()
	})
	if err != nil {
		return err
	}
	if isFirst {
		ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		_, _ = client.call(ctx, map[string]any{"type": "set_session_name", "name": updated.Title})
	}
	ThreadChanged.Broadcast(updated)
	return nil
}

// RespondExtensionUI answers a select, confirm, input, or editor request.
func (s *Service) RespondExtensionUI(threadID, requestID string, response ExtensionResponse) error {
	client, err := s.clientFor(threadID)
	if err != nil {
		return err
	}
	command := map[string]any{
		"type": "extension_ui_response", "id": requestID,
	}
	if response.Value != nil {
		command["value"] = *response.Value
	}
	if response.Confirmed != nil {
		command["confirmed"] = *response.Confirmed
	}
	if response.Cancelled {
		command["cancelled"] = true
	}
	return client.send(command)
}

// Abort stops the active run and its queued work.
func (s *Service) Abort(id string) error {
	client, err := s.clientFor(id)
	if err != nil {
		return err
	}
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	_, _ = client.call(ctx, map[string]any{"type": "clear_queue"})
	_, err = client.call(ctx, map[string]any{"type": "abort"})
	return err
}

// SetModel changes the model of one conversation.
func (s *Service) SetModel(id, provider, modelID string) (Model, error) {
	client, err := s.clientFor(id)
	if err != nil {
		return Model{}, err
	}
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	data, err := client.call(ctx, map[string]any{
		"type": "set_model", "provider": provider, "modelId": modelID,
	})
	if err != nil {
		return Model{}, err
	}
	var model Model
	if err := json.Unmarshal(data, &model); err != nil {
		return Model{}, err
	}
	thread, err := s.store.updateThread(id, func(thread *Thread) {
		thread.Provider = model.Provider
		thread.ModelID = model.ID
		thread.UpdatedAt = time.Now().UnixMilli()
	})
	if err == nil {
		ThreadChanged.Broadcast(thread)
	}
	return model, nil
}

// SetThinkingLevel changes Pi's reasoning effort.
func (s *Service) SetThinkingLevel(id, level string) error {
	client, err := s.clientFor(id)
	if err != nil {
		return err
	}
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	if _, err := client.call(ctx, map[string]any{
		"type": "set_thinking_level", "level": level,
	}); err != nil {
		return err
	}
	thread, err := s.store.updateThread(id, func(thread *Thread) {
		thread.ThinkingLevel = level
	})
	if err == nil {
		ThreadChanged.Broadcast(thread)
	}
	return nil
}

// ChooseDirectory opens the native directory picker.
func (s *Service) ChooseDirectory(ctx context.Context) (string, error) {
	paths, err := mygo.Dialog.Open(mygo.OpenDialogOptions{
		Parent:      mygo.CallerWindow(ctx),
		Title:       "选择项目文件夹",
		Directory:   true,
		DefaultPath: s.store.getSettings().LastCwd,
	})
	if err != nil || len(paths) == 0 {
		return "", err
	}
	settings := s.store.getSettings()
	settings.LastCwd = paths[0]
	return paths[0], s.store.putSettings(settings)
}

// OpenProject opens the current project in the system file manager.
func (s *Service) OpenProject(path string) error {
	if path == "" {
		return errors.New("project path is empty")
	}
	return mygo.Shell.OpenPath(path)
}

// GetSettings returns runtime and appearance settings.
func (s *Service) GetSettings() (Settings, error) {
	if s.store == nil {
		return Settings{}, errors.New("Pi desktop storage is not configured")
	}
	return s.store.getSettings(), nil
}

// SaveSettings persists settings and restarts future Pi processes.
func (s *Service) SaveSettings(settings Settings) (Settings, error) {
	s.restartClients()
	if settings.Theme != "light" && settings.Theme != "system" {
		settings.Theme = "dark"
	}
	if err := s.store.putSettings(settings); err != nil {
		return settings, err
	}
	applyMyGoTheme(settings.Theme)
	return settings, nil
}

func (s *Service) restartClients() {
	s.clientMu.Lock()
	ids := make([]string, 0, len(s.clients))
	for id := range s.clients {
		ids = append(ids, id)
	}
	s.clientMu.Unlock()
	for _, id := range ids {
		s.handleEvent(id, json.RawMessage(`{"type":"agent_settled","aborted":true}`))
		s.closeClient(id)
	}
}

// SetTheme changes native and page appearance without restarting sessions.
func (s *Service) SetTheme(theme string) (Settings, error) {
	settings := s.store.getSettings()
	settings.Theme = theme
	if settings.Theme != "light" && settings.Theme != "system" {
		settings.Theme = "dark"
	}
	if err := s.store.putSettings(settings); err != nil {
		return settings, err
	}
	applyMyGoTheme(settings.Theme)
	return settings, nil
}

func applyMyGoTheme(theme string) {
	if mygo.App.IsReady() {
		mygo.Theme.SetSource(ThemeSource(theme))
	}
}

// GetRuntimeInfo checks the configured Pi executable.
func (s *Service) GetRuntimeInfo() (RuntimeInfo, error) {
	if s.store == nil {
		return RuntimeInfo{}, errors.New("Pi desktop storage is not configured")
	}
	return checkRuntime(s.store.getSettings()), nil
}

// Close gracefully shuts down all Pi subprocesses.
func (s *Service) Close() {
	s.clientMu.Lock()
	defer s.clientMu.Unlock()
	for id, client := range s.clients {
		client.close()
		delete(s.clients, id)
	}
}

func (s *Service) resolveCwd(cwd string) (string, error) {
	if s.store == nil {
		return "", errors.New("Pi desktop storage is not configured")
	}
	if cwd == "" {
		cwd = s.store.getSettings().LastCwd
	}
	if cwd == "" {
		cwd = s.defaultCwd
	}
	absolute, err := filepath.Abs(cwd)
	if err != nil {
		return "", err
	}
	info, err := os.Stat(absolute)
	if err != nil {
		return "", fmt.Errorf("项目目录不可用: %w", err)
	}
	if !info.IsDir() {
		return "", errors.New("项目路径不是文件夹")
	}
	return absolute, nil
}

func (s *Service) clientFor(id string) (*rpcClient, error) {
	s.clientMu.Lock()
	defer s.clientMu.Unlock()
	if client := s.clients[id]; client != nil {
		select {
		case <-client.done:
			delete(s.clients, id)
		default:
			return client, nil
		}
	}
	thread, ok := s.store.getThread(id)
	if !ok {
		return nil, errors.New("conversation not found")
	}
	args := []string{"--mode", "rpc"}
	if thread.SessionFile != "" {
		args = append(args, "--session", thread.SessionFile)
	} else {
		args = append(args, "--session-id", thread.ID, "--name", thread.Title)
	}
	spec := resolveLauncher(s.store.getSettings())
	cmd := commandFor(spec, thread.Cwd, args...)
	client, err := startRPCClient(cmd, func(event json.RawMessage) {
		s.handleEvent(id, event)
	})
	if err != nil {
		return nil, fmt.Errorf("无法启动 Pi（%s）: %w", spec.description, err)
	}
	s.clients[id] = client
	return client, nil
}

func (s *Service) snapshot(id string) (ThreadSnapshot, error) {
	client, err := s.clientFor(id)
	if err != nil {
		return ThreadSnapshot{}, err
	}
	ctx, cancel := context.WithTimeout(context.Background(), 60*time.Second)
	defer cancel()
	stateData, err := client.call(ctx, map[string]any{"type": "get_state"})
	if err != nil {
		return ThreadSnapshot{}, err
	}
	messageData, err := client.call(ctx, map[string]any{"type": "get_messages"})
	if err != nil {
		return ThreadSnapshot{}, err
	}
	modelData, err := client.call(ctx, map[string]any{"type": "get_available_models"})
	if err != nil {
		return ThreadSnapshot{}, err
	}
	var state struct {
		SessionFile   string `json:"sessionFile"`
		SessionID     string `json:"sessionId"`
		ThinkingLevel string `json:"thinkingLevel"`
		Model         Model  `json:"model"`
	}
	if err := json.Unmarshal(stateData, &state); err != nil {
		return ThreadSnapshot{}, err
	}
	var messages struct {
		Messages []json.RawMessage `json:"messages"`
	}
	if err := json.Unmarshal(messageData, &messages); err != nil {
		return ThreadSnapshot{}, err
	}
	var models struct {
		Models []Model `json:"models"`
	}
	if err := json.Unmarshal(modelData, &models); err != nil {
		return ThreadSnapshot{}, err
	}
	thread, err := s.store.updateThread(id, func(thread *Thread) {
		thread.SessionFile = state.SessionFile
		thread.SessionID = state.SessionID
		thread.ThinkingLevel = state.ThinkingLevel
		thread.Provider = state.Model.Provider
		thread.ModelID = state.Model.ID
	})
	if err != nil {
		return ThreadSnapshot{}, err
	}
	ThreadChanged.Broadcast(thread)
	return ThreadSnapshot{
		Thread: thread, Messages: messages.Messages, State: stateData, Models: models.Models,
	}, nil
}

func (s *Service) handleEvent(id string, event json.RawMessage) {
	PiEvents.Broadcast(EventEnvelope{ThreadID: id, Event: event})
	var header struct {
		Type    string `json:"type"`
		Name    string `json:"name"`
		Message struct {
			Role      string          `json:"role"`
			Content   json.RawMessage `json:"content"`
			Timestamp int64           `json:"timestamp"`
		} `json:"message"`
	}
	if json.Unmarshal(event, &header) != nil {
		return
	}
	if header.Type == "session_info_changed" && header.Name != "" {
		if thread, err := s.store.updateThread(id, func(thread *Thread) {
			thread.Title = header.Name
		}); err == nil {
			ThreadChanged.Broadcast(thread)
		}
	}
	if header.Type != "message_end" || header.Message.Role != "assistant" {
		return
	}
	text := messageText(header.Message.Content)
	if text == "" {
		return
	}
	if thread, err := s.store.updateThread(id, func(thread *Thread) {
		thread.Preview = shortPreview(text)
		thread.UpdatedAt = time.Now().UnixMilli()
	}); err == nil {
		ThreadChanged.Broadcast(thread)
	}
}

func messageText(raw json.RawMessage) string {
	var text string
	if json.Unmarshal(raw, &text) == nil {
		return text
	}
	var blocks []struct {
		Type string `json:"type"`
		Text string `json:"text"`
	}
	if json.Unmarshal(raw, &blocks) != nil {
		return ""
	}
	var parts []string
	for _, block := range blocks {
		if block.Type == "text" {
			parts = append(parts, block.Text)
		}
	}
	return strings.Join(parts, "\n")
}

func (s *Service) closeClient(id string) {
	s.clientMu.Lock()
	defer s.clientMu.Unlock()
	if client := s.clients[id]; client != nil {
		client.close()
		delete(s.clients, id)
	}
}

func newID() string {
	bytes := make([]byte, 16)
	if _, err := rand.Read(bytes); err != nil {
		return fmt.Sprintf("%d", time.Now().UnixNano())
	}
	return hex.EncodeToString(bytes)
}

func shortTitle(message string) string {
	message = strings.Join(strings.Fields(message), " ")
	if message == "" {
		return "图片对话"
	}
	runes := []rune(message)
	if len(runes) > 48 {
		return string(runes[:48]) + "…"
	}
	return message
}

func shortPreview(message string) string {
	message = strings.Join(strings.Fields(message), " ")
	if utf8.RuneCountInString(message) > 100 {
		return string([]rune(message)[:100]) + "…"
	}
	return message
}
