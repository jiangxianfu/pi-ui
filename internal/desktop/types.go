package desktop

import "encoding/json"

// Thread describes a persisted Pi conversation.
type Thread struct {
	ID            string `json:"id"`
	Title         string `json:"title"`
	Cwd           string `json:"cwd"`
	SessionFile   string `json:"sessionFile,omitempty"`
	SessionID     string `json:"sessionId,omitempty"`
	Preview       string `json:"preview,omitempty"`
	Provider      string `json:"provider,omitempty"`
	ModelID       string `json:"modelId,omitempty"`
	ThinkingLevel string `json:"thinkingLevel,omitempty"`
	CreatedAt     int64  `json:"createdAt"`
	UpdatedAt     int64  `json:"updatedAt"`
}

// Model is the subset of Pi's model metadata needed by the picker.
type Model struct {
	ID       string `json:"id"`
	Provider string `json:"provider"`
	Name     string `json:"name,omitempty"`
}

// ThreadSnapshot is the complete client-side state of one conversation.
type ThreadSnapshot struct {
	Thread   Thread            `json:"thread"`
	Messages []json.RawMessage `json:"messages"`
	State    json.RawMessage   `json:"state"`
	Models   []Model           `json:"models"`
}

// Bootstrap is returned once when the frontend starts.
type Bootstrap struct {
	Threads  []Thread `json:"threads"`
	Cwd      string   `json:"cwd"`
	Settings Settings `json:"settings"`
}

// Settings contains optional runtime overrides.
type Settings struct {
	PiPath   string `json:"piPath,omitempty"`
	NodePath string `json:"nodePath,omitempty"`
	LastCwd  string `json:"lastCwd,omitempty"`
	Theme    string `json:"theme,omitempty"`
}

// PromptImage is an image attached to a prompt.
type PromptImage struct {
	Type     string `json:"type"`
	Data     string `json:"data"`
	MimeType string `json:"mimeType"`
}

// ExtensionResponse answers a Pi extension dialog.
type ExtensionResponse struct {
	Value     *string `json:"value,omitempty"`
	Confirmed *bool   `json:"confirmed,omitempty"`
	Cancelled bool    `json:"cancelled,omitempty"`
}

// EventEnvelope associates a raw Pi RPC event with its conversation.
type EventEnvelope struct {
	ThreadID string          `json:"threadId"`
	Event    json.RawMessage `json:"event"`
}

// RuntimeInfo describes the resolved Pi runtime for diagnostics.
type RuntimeInfo struct {
	Command string `json:"command"`
	Version string `json:"version"`
	Error   string `json:"error,omitempty"`
}
