package desktop

import (
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"sort"
	"strings"
)

var resourceKinds = []string{"extensions", "skills", "prompts", "themes"}

// GetResources lists packages, conventional resources, and MCP configuration.
func (s *Service) GetResources(cwd string) (ResourceOverview, error) {
	cwd, err := s.resolveCwd(cwd)
	if err != nil {
		return ResourceOverview{}, err
	}
	agentDir := piAgentDir()
	projectDir := filepath.Join(cwd, ".pi")
	globalSettings := readJSONObject(filepath.Join(agentDir, "settings.json"))
	projectSettings := readJSONObject(filepath.Join(projectDir, "settings.json"))
	overview := ResourceOverview{
		Packages:   configuredPackages(globalSettings, projectSettings),
		Extensions: []ResourceItem{},
		Skills:     []ResourceItem{},
		Prompts:    []ResourceItem{},
		Themes:     []ResourceItem{},
		MCP:        []MCPServerInfo{},
		AgentDir:   agentDir,
		ProjectDir: projectDir,
	}
	for _, kind := range resourceKinds {
		items := scanResources(kind, "user", agentDir, globalSettings)
		items = append(items, scanResources(kind, "project", projectDir, projectSettings)...)
		if kind == "skills" {
			home, _ := os.UserHomeDir()
			items = append(items, scanResources(kind, "user", filepath.Join(home, ".agents"), globalSettings)...)
			items = append(items, scanResources(kind, "project", filepath.Join(cwd, ".agents"), projectSettings)...)
		}
		sort.Slice(items, func(i, j int) bool {
			if items[i].Name == items[j].Name {
				return items[i].Path < items[j].Path
			}
			return items[i].Name < items[j].Name
		})
		switch kind {
		case "extensions":
			overview.Extensions = items
		case "skills":
			overview.Skills = items
		case "prompts":
			overview.Prompts = items
		case "themes":
			overview.Themes = items
		}
	}
	overview.MCP = configuredMCPServers(agentDir, projectDir)
	return overview, nil
}

// OpenResource opens a resource with its system default application.
func (s *Service) OpenResource(path string) error {
	if strings.TrimSpace(path) == "" {
		return errors.New("resource path is empty")
	}
	return mygoOpenPath(path)
}

// OpenResourceDirectory opens a conventional resource directory.
func (s *Service) OpenResourceDirectory(cwd, kind, scope string) error {
	cwd, err := s.resolveCwd(cwd)
	if err != nil {
		return err
	}
	base, err := resourceBase(cwd, scope)
	if err != nil {
		return err
	}
	if !validResourceKind(kind) {
		return errors.New("unknown resource kind")
	}
	dir := filepath.Join(base, kind)
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return err
	}
	return mygoOpenPath(dir)
}

func configuredPackages(global, project map[string]json.RawMessage) []PackageInfo {
	var packages []PackageInfo
	for _, entry := range []struct {
		settings map[string]json.RawMessage
		scope    string
	}{{global, "user"}, {project, "project"}} {
		var rawPackages []json.RawMessage
		if raw := entry.settings["packages"]; raw != nil {
			_ = json.Unmarshal(raw, &rawPackages)
		}
		for _, raw := range rawPackages {
			var pkg PackageInfo
			pkg.Scope = entry.scope
			if json.Unmarshal(raw, &pkg.Source) != nil {
				var object struct {
					Source     string   `json:"source"`
					Autoload   *bool    `json:"autoload"`
					Extensions []string `json:"extensions"`
					Skills     []string `json:"skills"`
					Prompts    []string `json:"prompts"`
					Themes     []string `json:"themes"`
				}
				if json.Unmarshal(raw, &object) != nil {
					continue
				}
				pkg.Source = object.Source
				pkg.Autoload = object.Autoload
				for _, entry := range []struct {
					kind  string
					items []string
				}{{"extensions", object.Extensions}, {"skills", object.Skills}, {"prompts", object.Prompts}, {"themes", object.Themes}} {
					if entry.items != nil {
						pkg.Filters = append(pkg.Filters, fmt.Sprintf("%s: %d", entry.kind, len(entry.items)))
					}
				}
			}
			if pkg.Source != "" {
				packages = append(packages, pkg)
			}
		}
	}
	return packages
}

func scanResources(kind, scope, base string, settings map[string]json.RawMessage) []ResourceItem {
	if settings == nil {
		settings = map[string]json.RawMessage{}
	}
	seen := map[string]bool{}
	var items []ResourceItem
	for _, root := range resourceScanRoots(kind, base, settings) {
		_ = filepath.WalkDir(root, func(path string, entry fs.DirEntry, walkErr error) error {
			if walkErr != nil {
				return nil
			}
			if entry.IsDir() {
				if path != root && (entry.Name() == "node_modules" || entry.Name() == ".git") {
					return filepath.SkipDir
				}
				if kind == "prompts" || kind == "themes" {
					if path == root {
						return nil
					}
					return filepath.SkipDir
				}
				return nil
			}
			if !resourceFileMatches(kind, path) {
				return nil
			}
			absolute, _ := filepath.Abs(path)
			if seen[absolute] {
				return nil
			}
			seen[absolute] = true
			item := describeResource(kind, scope, base, absolute)
			item.Enabled = resourceEnabled(settings, kind, base, absolute)
			items = append(items, item)
			return nil
		})
	}
	return items
}

func resourceScanRoots(kind, base string, settings map[string]json.RawMessage) []string {
	roots := []string{filepath.Join(base, kind)}
	var entries []string
	if raw := settings[kind]; raw != nil {
		_ = json.Unmarshal(raw, &entries)
	}
	for _, entry := range entries {
		if entry == "" || strings.HasPrefix(entry, "+") || strings.HasPrefix(entry, "-") || strings.HasPrefix(entry, "!") {
			continue
		}
		if strings.HasPrefix(entry, "builtin:") {
			continue
		}
		path := entry
		if !filepath.IsAbs(path) {
			path = filepath.Join(base, path)
		}
		roots = append(roots, path)
	}
	return roots
}

func resourceFileMatches(kind, path string) bool {
	name := strings.ToLower(filepath.Base(path))
	switch kind {
	case "extensions":
		extension := filepath.Ext(name)
		return extension == ".ts" || extension == ".js" || extension == ".mjs" || extension == ".cjs"
	case "skills":
		return name == "skill.md"
	case "prompts":
		return filepath.Ext(name) == ".md"
	case "themes":
		return filepath.Ext(name) == ".json"
	}
	return false
}

func describeResource(kind, scope, base, path string) ResourceItem {
	item := ResourceItem{Kind: kind, Scope: scope, Path: path, BaseDir: base, Enabled: true}
	data, _ := os.ReadFile(path)
	text := string(data)
	frontmatter := parseFrontmatter(text)
	switch kind {
	case "skills":
		item.Name = frontmatter["name"]
		if item.Name == "" {
			item.Name = filepath.Base(filepath.Dir(path))
		}
		item.Description = frontmatter["description"]
		item.ManualOnly = frontmatter["disable-model-invocation"] == "true"
	case "prompts":
		item.Name = strings.TrimSuffix(filepath.Base(path), filepath.Ext(path))
		item.Description = frontmatter["description"]
		if item.Description == "" {
			item.Description = firstContentLine(text)
		}
	case "themes":
		item.Name = strings.TrimSuffix(filepath.Base(path), filepath.Ext(path))
		var theme struct {
			Name       string `json:"name"`
			Appearance string `json:"appearance"`
		}
		if json.Unmarshal(data, &theme) == nil {
			if theme.Name != "" {
				item.Name = theme.Name
			}
			item.Description = theme.Appearance
		}
	default:
		item.Name = strings.TrimSuffix(filepath.Base(path), filepath.Ext(path))
		item.Description = "Pi Extension"
	}
	return item
}

func resourceEnabled(settings map[string]json.RawMessage, kind, base, path string) bool {
	var entries []string
	if raw := settings[kind]; raw != nil {
		_ = json.Unmarshal(raw, &entries)
	}
	relative := resourcePattern(base, path)
	absolute := filepath.ToSlash(path)
	enabled := true
	for _, entry := range entries {
		if entry == "" {
			continue
		}
		prefix := entry[:1]
		if prefix != "+" && prefix != "-" && prefix != "!" {
			continue
		}
		target := filepath.ToSlash(strings.TrimPrefix(entry, prefix))
		if target != relative && target != absolute {
			continue
		}
		enabled = prefix == "+"
	}
	return enabled
}

func configuredMCPServers(agentDir, projectDir string) []MCPServerInfo {
	global := readMCPServers(filepath.Join(agentDir, "mcp.json"), "user")
	project := readMCPServers(filepath.Join(projectDir, "mcp.json"), "project")
	projectNames := map[string]bool{}
	for _, server := range project {
		projectNames[server.Name] = true
	}
	for index := range global {
		global[index].Overridden = projectNames[global[index].Name]
	}
	servers := append(global, project...)
	sort.Slice(servers, func(i, j int) bool { return servers[i].Name < servers[j].Name })
	return servers
}

func readMCPServers(path, scope string) []MCPServerInfo {
	root := readJSONObject(path)
	var rawServers map[string]json.RawMessage
	if raw := root["mcpServers"]; raw != nil {
		_ = json.Unmarshal(raw, &rawServers)
	}
	var servers []MCPServerInfo
	for name, raw := range rawServers {
		var config struct {
			Command     string   `json:"command"`
			Args        []string `json:"args"`
			URL         string   `json:"url"`
			Description string   `json:"description"`
			Exposure    string   `json:"exposure"`
			Enabled     *bool    `json:"enabled"`
		}
		if json.Unmarshal(raw, &config) != nil {
			continue
		}
		server := MCPServerInfo{
			Name: name, Scope: scope, Kind: "stdio", Command: config.Command,
			Args: config.Args, URL: config.URL, Description: config.Description,
			Exposure: config.Exposure, Enabled: config.Enabled == nil || *config.Enabled,
		}
		if config.URL != "" {
			server.Kind = "http"
		}
		servers = append(servers, server)
	}
	return servers
}

func readJSONObject(path string) map[string]json.RawMessage {
	object := map[string]json.RawMessage{}
	data, err := os.ReadFile(path)
	if err == nil {
		_ = json.Unmarshal(data, &object)
	}
	return object
}

func piAgentDir() string {
	if dir := os.Getenv("PI_CODING_AGENT_DIR"); dir != "" {
		return dir
	}
	home, _ := os.UserHomeDir()
	return filepath.Join(home, ".pi", "agent")
}

func resourceBase(cwd, scope string) (string, error) {
	switch scope {
	case "user":
		return piAgentDir(), nil
	case "project":
		if cwd == "" {
			return "", errors.New("project directory is required")
		}
		return filepath.Join(cwd, ".pi"), nil
	default:
		return "", errors.New("scope must be user or project")
	}
}

func validResourceKind(kind string) bool {
	for _, candidate := range resourceKinds {
		if kind == candidate {
			return true
		}
	}
	return false
}

func resourcePattern(base, path string) string {
	relative, err := filepath.Rel(base, path)
	if err != nil || relative == ".." || strings.HasPrefix(relative, ".."+string(filepath.Separator)) {
		return filepath.ToSlash(path)
	}
	return filepath.ToSlash(relative)
}

func parseFrontmatter(text string) map[string]string {
	values := map[string]string{}
	text = strings.TrimPrefix(text, "\ufeff")
	lines := strings.Split(strings.ReplaceAll(text, "\r\n", "\n"), "\n")
	if len(lines) == 0 || strings.TrimSpace(lines[0]) != "---" {
		return values
	}
	for _, line := range lines[1:] {
		if strings.TrimSpace(line) == "---" {
			break
		}
		key, value, found := strings.Cut(line, ":")
		if found {
			values[strings.TrimSpace(key)] = strings.Trim(strings.TrimSpace(value), "\"'")
		}
	}
	return values
}

func firstContentLine(text string) string {
	lines := strings.Split(strings.ReplaceAll(text, "\r\n", "\n"), "\n")
	inFrontmatter := len(lines) > 0 && strings.TrimSpace(lines[0]) == "---"
	for index, line := range lines {
		if inFrontmatter {
			if index > 0 && strings.TrimSpace(line) == "---" {
				inFrontmatter = false
			}
			continue
		}
		line = strings.TrimSpace(strings.TrimPrefix(strings.TrimSpace(line), "#"))
		if line != "" {
			return line
		}
	}
	return ""
}
