package desktop

import (
	"encoding/json"
	"os"
	"path/filepath"
	"testing"
)

func newResourceTestService(t *testing.T) (*Service, string, string) {
	t.Helper()
	root := t.TempDir()
	agentDir := filepath.Join(root, "agent")
	project := filepath.Join(root, "project")
	if err := os.MkdirAll(project, 0o755); err != nil {
		t.Fatal(err)
	}
	t.Setenv("PI_CODING_AGENT_DIR", agentDir)
	service := NewService()
	if err := service.Configure(filepath.Join(root, "data"), project); err != nil {
		t.Fatal(err)
	}
	return service, project, agentDir
}

func TestSkillLifecycle(t *testing.T) {
	service, project, agentDir := newResourceTestService(t)
	item, err := service.SaveResource(ResourceSaveInput{
		Cwd: project, Kind: "skills", Scope: "user", Name: "demo-skill",
		Description: "用于测试资源管理",
	})
	if err != nil {
		t.Fatal(err)
	}
	if item.Name != "demo-skill" || item.Description != "用于测试资源管理" {
		t.Fatalf("unexpected item: %#v", item)
	}
	t.Logf("saved skill path: %s", item.Path)
	if _, err := os.Stat(item.Path); err != nil {
		t.Fatal(err)
	}
	content, err := service.ReadResource(project, "skills", "user", item.Path)
	if err != nil || content == "" {
		t.Fatalf("ReadResource = %q, %v", content, err)
	}
	if err := service.SetResourceEnabled(project, "skills", "user", item.Path, false); err != nil {
		t.Fatal(err)
	}
	overview, err := service.GetResources(project)
	if err != nil {
		t.Fatal(err)
	}
	var saved *ResourceItem
	for index := range overview.Skills {
		if overview.Skills[index].Path == item.Path {
			saved = &overview.Skills[index]
		}
	}
	if saved == nil || saved.Enabled {
		t.Fatalf("skill was not disabled: %#v", saved)
	}
	settings := readJSONObject(filepath.Join(agentDir, "settings.json"))
	var patterns []string
	_ = json.Unmarshal(settings["skills"], &patterns)
	if len(patterns) != 1 || patterns[0] != "-skills/demo-skill/SKILL.md" {
		t.Fatalf("unexpected settings: %#v", patterns)
	}
	if err := service.DeleteResource(project, "skills", "user", item.Path); err != nil {
		t.Fatal(err)
	}
	if _, err := os.Stat(filepath.Dir(item.Path)); !os.IsNotExist(err) {
		t.Fatalf("skill directory still exists: %v", err)
	}
}

func TestMCPConfigurationPreservesCredentials(t *testing.T) {
	service, project, agentDir := newResourceTestService(t)
	mcpPath := filepath.Join(agentDir, "mcp.json")
	initial := `{"mcpServers":{"docs":{"url":"https://old.example.com/mcp","headers":{"Authorization":"secret"},"oauth":{"clientId":"keep"}}}}`
	if err := os.MkdirAll(agentDir, 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(mcpPath, []byte(initial), 0o600); err != nil {
		t.Fatal(err)
	}
	if err := service.SaveMCPServer(MCPServerInput{
		Cwd: project, Scope: "user", Name: "docs", Kind: "http",
		URL: "https://example.com/mcp", Description: "Documentation", Enabled: true,
	}); err != nil {
		t.Fatal(err)
	}
	root := readJSONObject(mcpPath)
	servers := rawObject(root["mcpServers"])
	entry := rawObject(servers["docs"])
	if entry["headers"] == nil || entry["oauth"] == nil {
		t.Fatalf("credentials were discarded: %#v", entry)
	}
	if err := service.SetMCPEnabled(project, "user", "docs", false); err != nil {
		t.Fatal(err)
	}
	overview, err := service.GetResources(project)
	if err != nil {
		t.Fatal(err)
	}
	if len(overview.MCP) != 1 || overview.MCP[0].Enabled {
		t.Fatalf("MCP was not disabled: %#v", overview.MCP)
	}
	if err := service.RemoveMCPServer(project, "user", "docs"); err != nil {
		t.Fatal(err)
	}
}

func TestResourceDeletionRejectsOutsidePath(t *testing.T) {
	service, project, _ := newResourceTestService(t)
	outside := filepath.Join(t.TempDir(), "outside.md")
	if err := os.WriteFile(outside, []byte("keep"), 0o600); err != nil {
		t.Fatal(err)
	}
	if err := service.DeleteResource(project, "prompts", "user", outside); err == nil {
		t.Fatal("expected outside resource to be rejected")
	}
	if _, err := os.Stat(outside); err != nil {
		t.Fatalf("outside file was removed: %v", err)
	}
}
