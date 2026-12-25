package desktop

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"time"

	"github.com/egoist/mygo"
)

var resourceNamePattern = regexp.MustCompile(`^[a-z0-9][a-z0-9-]{0,63}$`)
var mcpNamePattern = regexp.MustCompile(`^[A-Za-z0-9_-]+$`)

type resourceRoot struct {
	root  string
	base  string
	scope string
}

// ReadResource returns a conventional resource's source text.
func (s *Service) ReadResource(cwd, kind, scope, path string) (string, error) {
	s.resourceMu.Lock()
	defer s.resourceMu.Unlock()
	path, _, _, err := s.validateResourcePath(cwd, kind, scope, path)
	if err != nil {
		return "", err
	}
	info, err := os.Stat(path)
	if err != nil {
		return "", err
	}
	if info.Size() > 2<<20 {
		return "", errors.New("resource is larger than 2 MiB")
	}
	data, err := os.ReadFile(path)
	return string(data), err
}

// SaveResource creates or edits a skill, extension, prompt, or theme.
func (s *Service) SaveResource(input ResourceSaveInput) (ResourceItem, error) {
	s.resourceMu.Lock()
	defer s.resourceMu.Unlock()
	cwd, err := s.resolveCwd(input.Cwd)
	if err != nil {
		return ResourceItem{}, err
	}
	if !validResourceKind(input.Kind) {
		return ResourceItem{}, errors.New("unknown resource kind")
	}
	base, err := resourceBase(cwd, input.Scope)
	if err != nil {
		return ResourceItem{}, err
	}
	path := input.Path
	if path == "" {
		if !resourceNamePattern.MatchString(input.Name) {
			return ResourceItem{}, errors.New("名称需使用小写字母、数字和连字符")
		}
		switch input.Kind {
		case "skills":
			path = filepath.Join(base, "skills", input.Name, "SKILL.md")
		case "extensions":
			path = filepath.Join(base, "extensions", input.Name+".ts")
		case "prompts":
			path = filepath.Join(base, "prompts", input.Name+".md")
		case "themes":
			path = filepath.Join(base, "themes", input.Name+".json")
		}
		if _, err := os.Stat(path); err == nil {
			return ResourceItem{}, errors.New("同名资源已存在")
		}
		if strings.TrimSpace(input.Content) == "" {
			input.Content = defaultResourceContent(input.Kind, input.Name, input.Description)
		}
	} else {
		path, base, _, err = s.validateResourcePath(cwd, input.Kind, input.Scope, path)
		if err != nil {
			return ResourceItem{}, err
		}
	}
	if len(input.Content) > 2<<20 {
		return ResourceItem{}, errors.New("resource content is larger than 2 MiB")
	}
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		return ResourceItem{}, err
	}
	if err := os.WriteFile(path, []byte(input.Content), 0o600); err != nil {
		return ResourceItem{}, err
	}
	s.restartClients()
	item := describeResource(input.Kind, input.Scope, base, path)
	item.Enabled = true
	return item, nil
}

// DeleteResource removes a conventional resource after path validation.
func (s *Service) DeleteResource(cwd, kind, scope, path string) error {
	s.resourceMu.Lock()
	defer s.resourceMu.Unlock()
	path, patternBase, _, err := s.validateResourcePath(cwd, kind, scope, path)
	if err != nil {
		return err
	}
	if kind == "skills" {
		err = os.RemoveAll(filepath.Dir(path))
	} else {
		err = os.Remove(path)
	}
	if err != nil {
		return err
	}
	if err := clearResourceSettings(cwd, kind, scope, patternBase, path); err != nil {
		return err
	}
	s.restartClients()
	return nil
}

func clearResourceSettings(cwd, kind, scope, patternBase, path string) error {
	settingsBase, err := resourceBase(cwd, scope)
	if err != nil {
		return err
	}
	settingsPath := filepath.Join(settingsBase, "settings.json")
	settings, err := loadJSONObject(settingsPath)
	if err != nil {
		return err
	}
	var entries []string
	if raw := settings[kind]; raw != nil {
		if err := json.Unmarshal(raw, &entries); err != nil {
			return err
		}
	}
	pattern := resourcePattern(patternBase, path)
	alternate := resourcePattern(settingsBase, path)
	absolute := filepath.ToSlash(path)
	updated := entries[:0]
	for _, entry := range entries {
		target := entry
		if strings.HasPrefix(target, "+") || strings.HasPrefix(target, "-") || strings.HasPrefix(target, "!") {
			target = target[1:]
		}
		target = filepath.ToSlash(target)
		if target != pattern && target != alternate && target != absolute {
			updated = append(updated, entry)
		}
	}
	encoded, _ := json.Marshal(updated)
	settings[kind] = encoded
	return writeJSONObject(settingsPath, settings)
}

// SetResourceEnabled writes Pi's +path/-path resource setting.
func (s *Service) SetResourceEnabled(cwd, kind, scope, path string, enabled bool) error {
	s.resourceMu.Lock()
	defer s.resourceMu.Unlock()
	cwd, err := s.resolveCwd(cwd)
	if err != nil {
		return err
	}
	path, patternBase, _, err := s.validateResourcePath(cwd, kind, scope, path)
	if err != nil {
		return err
	}
	settingsBase, err := resourceBase(cwd, scope)
	if err != nil {
		return err
	}
	settingsPath := filepath.Join(settingsBase, "settings.json")
	settings, err := loadJSONObject(settingsPath)
	if err != nil {
		return err
	}
	var entries []string
	if raw := settings[kind]; raw != nil {
		if err := json.Unmarshal(raw, &entries); err != nil {
			return fmt.Errorf("read %s: %w", settingsPath, err)
		}
	}
	pattern := resourcePattern(patternBase, path)
	alternate := resourcePattern(settingsBase, path)
	absolute := filepath.ToSlash(path)
	updated := entries[:0]
	for _, entry := range entries {
		if entry == "" {
			continue
		}
		target := entry
		if strings.HasPrefix(target, "+") || strings.HasPrefix(target, "-") || strings.HasPrefix(target, "!") {
			target = target[1:]
		}
		target = filepath.ToSlash(target)
		if target == pattern || target == alternate || target == absolute {
			continue
		}
		updated = append(updated, entry)
	}
	prefix := "-"
	if enabled {
		prefix = "+"
	}
	updated = append(updated, prefix+pattern)
	encoded, _ := json.Marshal(updated)
	settings[kind] = encoded
	if err := writeJSONObject(settingsPath, settings); err != nil {
		return err
	}
	s.restartClients()
	return nil
}

// InstallPackage installs a Pi package through the official CLI.
func (s *Service) InstallPackage(ctx context.Context, cwd, source string, local bool) (string, error) {
	s.resourceMu.Lock()
	defer s.resourceMu.Unlock()
	if strings.TrimSpace(source) == "" {
		return "", errors.New("package source is required")
	}
	args := []string{"install", source}
	if local {
		args = append(args, "--local")
	}
	return s.runResourceCommand(ctx, cwd, true, args...)
}

// RemovePackage removes a Pi package through the official CLI.
func (s *Service) RemovePackage(ctx context.Context, cwd, source string, local bool) (string, error) {
	s.resourceMu.Lock()
	defer s.resourceMu.Unlock()
	if strings.TrimSpace(source) == "" {
		return "", errors.New("package source is required")
	}
	args := []string{"remove", source}
	if local {
		args = append(args, "--local")
	}
	return s.runResourceCommand(ctx, cwd, true, args...)
}

// UpdatePackage updates one package, or all packages when source is empty.
func (s *Service) UpdatePackage(ctx context.Context, cwd, source string) (string, error) {
	s.resourceMu.Lock()
	defer s.resourceMu.Unlock()
	args := []string{"update"}
	if source == "" {
		args = append(args, "--extensions")
	} else {
		args = append(args, source)
	}
	return s.runResourceCommand(ctx, cwd, true, args...)
}

// SaveMCPServer creates or replaces an MCP entry without discarding auth fields.
func (s *Service) SaveMCPServer(input MCPServerInput) error {
	s.resourceMu.Lock()
	defer s.resourceMu.Unlock()
	cwd, err := s.resolveCwd(input.Cwd)
	if err != nil {
		return err
	}
	if !mcpNamePattern.MatchString(input.Name) {
		return errors.New("MCP 名称只能包含字母、数字、下划线和连字符")
	}
	base, err := resourceBase(cwd, input.Scope)
	if err != nil {
		return err
	}
	if input.Kind != "stdio" && input.Kind != "http" {
		return errors.New("MCP kind must be stdio or http")
	}
	if input.Kind == "stdio" && strings.TrimSpace(input.Command) == "" {
		return errors.New("stdio MCP requires a command")
	}
	if input.Kind == "http" {
		parsed, err := url.Parse(input.URL)
		if err != nil || parsed.Hostname() == "" || (parsed.Scheme != "https" && parsed.Scheme != "http") {
			return errors.New("MCP URL must be a valid HTTP(S) URL")
		}
		if parsed.Scheme == "http" && parsed.Hostname() != "localhost" && parsed.Hostname() != "127.0.0.1" && parsed.Hostname() != "::1" {
			return errors.New("plain HTTP MCP URLs are allowed only on localhost")
		}
	}
	path := filepath.Join(base, "mcp.json")
	root, err := loadJSONObject(path)
	if err != nil {
		return err
	}
	servers := rawObject(root["mcpServers"])
	entry := rawObject(servers[input.Name])
	if input.Kind == "stdio" {
		entry["command"], _ = json.Marshal(input.Command)
		entry["args"], _ = json.Marshal(input.Args)
		delete(entry, "url")
		if entry["type"] != nil {
			entry["type"], _ = json.Marshal("stdio")
		}
	} else {
		entry["url"], _ = json.Marshal(input.URL)
		delete(entry, "command")
		delete(entry, "args")
		if entry["type"] != nil {
			entry["type"], _ = json.Marshal("streamable-http")
		}
	}
	setRawString(entry, "description", input.Description)
	setRawString(entry, "exposure", input.Exposure)
	entry["enabled"], _ = json.Marshal(input.Enabled)
	servers[input.Name], _ = json.Marshal(entry)
	root["mcpServers"], _ = json.Marshal(servers)
	if err := writeJSONObject(path, root); err != nil {
		return err
	}
	s.restartClients()
	return nil
}

// SetMCPEnabled changes an MCP entry's enabled field.
func (s *Service) SetMCPEnabled(cwd, scope, name string, enabled bool) error {
	s.resourceMu.Lock()
	defer s.resourceMu.Unlock()
	cwd, err := s.resolveCwd(cwd)
	if err != nil {
		return err
	}
	base, err := resourceBase(cwd, scope)
	if err != nil {
		return err
	}
	path := filepath.Join(base, "mcp.json")
	root, err := loadJSONObject(path)
	if err != nil {
		return err
	}
	servers := rawObject(root["mcpServers"])
	entry := rawObject(servers[name])
	if entry == nil {
		return errors.New("MCP server not found")
	}
	entry["enabled"], _ = json.Marshal(enabled)
	servers[name], _ = json.Marshal(entry)
	root["mcpServers"], _ = json.Marshal(servers)
	if err := writeJSONObject(path, root); err != nil {
		return err
	}
	s.restartClients()
	return nil
}

// RemoveMCPServer deletes an MCP entry.
func (s *Service) RemoveMCPServer(cwd, scope, name string) error {
	s.resourceMu.Lock()
	defer s.resourceMu.Unlock()
	cwd, err := s.resolveCwd(cwd)
	if err != nil {
		return err
	}
	base, err := resourceBase(cwd, scope)
	if err != nil {
		return err
	}
	path := filepath.Join(base, "mcp.json")
	root, err := loadJSONObject(path)
	if err != nil {
		return err
	}
	servers := rawObject(root["mcpServers"])
	if servers[name] == nil {
		return errors.New("MCP server not found")
	}
	delete(servers, name)
	root["mcpServers"], _ = json.Marshal(servers)
	if err := writeJSONObject(path, root); err != nil {
		return err
	}
	s.restartClients()
	return nil
}

// CheckMCP connects to configured MCP servers and returns Pi's diagnostics.
func (s *Service) CheckMCP(ctx context.Context, cwd string) (string, error) {
	ctx, cancel := context.WithTimeout(ctx, 90*time.Second)
	defer cancel()
	return s.runResourceCommand(ctx, cwd, false, "mcp", "list", "--json")
}

func (s *Service) runResourceCommand(ctx context.Context, cwd string, restart bool, args ...string) (string, error) {
	if _, hasDeadline := ctx.Deadline(); !hasDeadline {
		var cancel context.CancelFunc
		ctx, cancel = context.WithTimeout(ctx, 10*time.Minute)
		defer cancel()
	}
	cwd, err := s.resolveCwd(cwd)
	if err != nil {
		return "", err
	}
	spec := resolveLauncher(s.store.getSettings())
	cmd := commandForContext(ctx, spec, cwd, args...)
	output, err := cmd.CombinedOutput()
	text := strings.TrimSpace(string(output))
	if err != nil {
		if !restart && text != "" {
			return text, nil
		}
		if text != "" {
			return text, errors.New(text)
		}
		return "", err
	}
	if err == nil && restart {
		s.restartClients()
	}
	if text == "" {
		text = "命令执行完成"
	}
	return text, nil
}

func (s *Service) validateResourcePath(cwd, kind, scope, path string) (string, string, string, error) {
	cwd, err := s.resolveCwd(cwd)
	if err != nil {
		return "", "", "", err
	}
	if !validResourceKind(kind) {
		return "", "", "", errors.New("unknown resource kind")
	}
	evaluated, err := resolvedExistingPath(path)
	if err != nil {
		return "", "", "", fmt.Errorf("解析资源路径失败: %w", err)
	}
	if !resourceFileMatches(kind, evaluated) {
		return "", "", "", errors.New("path is not a supported resource file")
	}
	for _, root := range conventionalResourceRoots(cwd, kind, scope) {
		rootEval, err := resolvedExistingPath(root.root)
		if err != nil {
			continue
		}
		if pathWithin(rootEval, evaluated) {
			return evaluated, root.base, root.scope, nil
		}
	}
	return "", "", "", errors.New("仅支持标准 Pi 资源目录中的文件")
}

func resolvedExistingPath(path string) (string, error) {
	absolute, err := filepath.Abs(path)
	if err != nil {
		return "", err
	}
	evaluated, evalErr := filepath.EvalSymlinks(absolute)
	if evalErr == nil {
		return evaluated, nil
	}
	if _, statErr := os.Stat(absolute); statErr != nil {
		return "", evalErr
	}
	return absolute, nil
}

func conventionalResourceRoots(cwd, kind, scope string) []resourceRoot {
	var roots []resourceRoot
	for _, currentScope := range []string{"user", "project"} {
		if scope != "" && scope != currentScope {
			continue
		}
		base, err := resourceBase(cwd, currentScope)
		if err != nil {
			continue
		}
		roots = append(roots, resourceRoot{root: filepath.Join(base, kind), base: base, scope: currentScope})
		if kind == "skills" {
			if currentScope == "user" {
				home, _ := os.UserHomeDir()
				agentBase := filepath.Join(home, ".agents")
				roots = append(roots, resourceRoot{root: filepath.Join(agentBase, "skills"), base: agentBase, scope: currentScope})
			} else {
				agentBase := filepath.Join(cwd, ".agents")
				roots = append(roots, resourceRoot{root: filepath.Join(agentBase, "skills"), base: agentBase, scope: currentScope})
			}
		}
	}
	return roots
}

func pathWithin(root, path string) bool {
	relative, err := filepath.Rel(root, path)
	return err == nil && relative != "." && relative != ".." && !strings.HasPrefix(relative, ".."+string(filepath.Separator))
}

func rawObject(raw json.RawMessage) map[string]json.RawMessage {
	if raw == nil {
		return map[string]json.RawMessage{}
	}
	var object map[string]json.RawMessage
	if json.Unmarshal(raw, &object) != nil || object == nil {
		return map[string]json.RawMessage{}
	}
	return object
}

func setRawString(object map[string]json.RawMessage, key, value string) {
	if value == "" {
		delete(object, key)
		return
	}
	object[key], _ = json.Marshal(value)
}

func writeJSONObject(path string, object map[string]json.RawMessage) error {
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		return err
	}
	data, err := json.MarshalIndent(object, "", "  ")
	if err != nil {
		return err
	}
	data = append(data, '\n')
	tmp := path + ".desktop.tmp"
	if err := os.WriteFile(tmp, data, 0o600); err != nil {
		return err
	}
	return os.Rename(tmp, path)
}

func loadJSONObject(path string) (map[string]json.RawMessage, error) {
	object := map[string]json.RawMessage{}
	data, err := os.ReadFile(path)
	if os.IsNotExist(err) {
		return object, nil
	}
	if err != nil {
		return nil, err
	}
	if err := json.Unmarshal(data, &object); err != nil {
		return nil, fmt.Errorf("解析配置 %s 失败: %w", path, err)
	}
	return object, nil
}

func defaultResourceContent(kind, name, description string) string {
	switch kind {
	case "skills":
		return fmt.Sprintf("---\nname: %s\ndescription: %s\n---\n\n# %s\n\n在这里编写使用场景、执行步骤和注意事项。\n", name, description, name)
	case "extensions":
		return fmt.Sprintf("import type { ExtensionAPI } from \"@earendil-works/pi-coding-agent\";\n\nexport default function (pi: ExtensionAPI) {\n  pi.on(\"session_start\", async (_event, ctx) => {\n    ctx.ui.notify(%q, \"info\");\n  });\n}\n", name+" 已加载")
	case "prompts":
		return fmt.Sprintf("---\ndescription: %s\nargument-hint: \"[输入]\"\n---\n\n请完成以下任务：\n\n$ARGUMENTS\n", description)
	case "themes":
		var theme map[string]any
		_ = json.Unmarshal([]byte(defaultThemeJSON), &theme)
		theme["name"] = name
		data, _ := json.MarshalIndent(theme, "", "  ")
		return string(data) + "\n"
	}
	return ""
}

const defaultThemeJSON = `{
  "$schema": "https://pi.dev/schemas/theme.schema.json",
  "name": "custom",
  "appearance": "dark",
  "vars": {
    "text": "okhsl(234 3% 89%)",
    "muted": "okhsl(229 6% 67%)",
    "violet": "okhsl(295 50% 67%)",
    "blue": "okhsl(232 54% 67%)",
    "green": "okhsl(159 59% 67%)",
    "red": "okhsl(20 72% 67%)",
    "yellow": "okhsl(83 88% 67%)",
    "blueBg": "okhsl(233 41% 24%)"
  },
  "colors": {
    "accent": "violet", "border": "okhsl(231 57% 65%)", "borderAccent": "okhsl(295 53% 64%)",
    "borderMuted": "okhsl(229 8% 53%)", "success": "green", "error": "red", "warning": "yellow",
    "muted": "muted", "dim": "okhsl(229 8% 56%)", "text": "text", "thinkingText": "okhsl(226 7% 65%)",
    "selectedBg": "blueBg", "scrollbarTrack": "okhsl(237 7% 33%)", "scrollbarThumb": "okhsl(232 7% 65%)",
    "searchMatchBg": "okhsl(53 51% 24%)", "searchMatchText": "muted", "userMessageBg": "blueBg",
    "userMessageText": "text", "customMessageBg": "okhsl(295 42% 24%)", "customMessageText": "muted",
    "customMessageLabel": "violet", "toolPendingBg": "okhsl(229 5% 24%)", "toolSuccessBg": "okhsl(158 46% 25%)",
    "toolErrorBg": "okhsl(19 54% 25%)", "toolTitle": "text", "toolOutput": "muted", "mdHeading": "yellow",
    "mdLink": "blue", "mdLinkUrl": "muted", "mdCode": "violet", "mdCodeBlock": "green",
    "mdCodeBlockBorder": "muted", "mdQuote": "muted", "mdQuoteBorder": "muted", "mdHr": "muted",
    "mdListBullet": "violet", "toolDiffAdded": "green", "toolDiffRemoved": "red", "toolDiffContext": "muted",
    "syntaxComment": "muted", "syntaxKeyword": "blue", "syntaxFunction": "yellow",
    "syntaxVariable": "okhsl(202 58% 67%)", "syntaxString": "okhsl(52 67% 67%)", "syntaxNumber": "green",
    "syntaxType": "violet", "syntaxOperator": "muted", "syntaxPunctuation": "muted",
    "thinkingOff": "okhsl(229 8% 49%)", "thinkingMinimal": "okhsl(232 20% 52%)",
    "thinkingLow": "okhsl(232 45% 54%)", "thinkingMedium": "okhsl(263 59% 56%)",
    "thinkingHigh": "okhsl(295 73% 59%)", "thinkingXhigh": "okhsl(337 81% 61%)",
    "thinkingMax": "okhsl(20 99% 63%)", "bashMode": "okhsl(159 64% 65%)"
  }
}`

func mygoOpenPath(path string) error {
	return mygo.Shell.OpenPath(path)
}
