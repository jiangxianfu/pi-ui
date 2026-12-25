package desktop

import (
	"os"
	"path/filepath"
	"runtime"
	"testing"
)

func TestManagedPiCLI(t *testing.T) {
	home := t.TempDir()
	if runtime.GOOS == "windows" {
		t.Setenv("USERPROFILE", home)
	} else {
		t.Setenv("HOME", home)
	}
	root := filepath.Join(home, ".pi", "agent", "install")
	if err := os.MkdirAll(root, 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(root, "current-version"), []byte("1.11.0\n"), 0o600); err != nil {
		t.Fatal(err)
	}
	cli := filepath.Join(root, "releases", "1.11.0", "node_modules", "@earendil-works", "pi-coding-agent", "dist", "bundle", "cli.js")
	if err := os.MkdirAll(filepath.Dir(cli), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(cli, []byte("// cli"), 0o600); err != nil {
		t.Fatal(err)
	}
	if got := managedPiCLI(home); got != cli {
		t.Fatalf("managedPiCLI = %q, want %q", got, cli)
	}
	nodeName := "node"
	if runtime.GOOS == "windows" {
		nodeName = "node.exe"
	}
	node := filepath.Join(home, nodeName)
	if err := os.WriteFile(node, []byte("node"), 0o600); err != nil {
		t.Fatal(err)
	}
	spec := resolveLauncher(Settings{NodePath: node})
	if spec.name != node || len(spec.args) == 0 || spec.args[len(spec.args)-1] != cli {
		t.Fatalf("unexpected launch spec: %#v", spec)
	}
}
