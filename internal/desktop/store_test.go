package desktop

import (
	"os"
	"path/filepath"
	"testing"
)

func TestStorePersistsThreadsAndSettings(t *testing.T) {
	dir := t.TempDir()
	store, err := openStore(dir)
	if err != nil {
		t.Fatal(err)
	}
	thread := Thread{ID: "one", Title: "会话", Cwd: dir, CreatedAt: 1, UpdatedAt: 2}
	if err := store.putThread(thread); err != nil {
		t.Fatal(err)
	}
	if err := store.putSettings(Settings{Theme: "light", LastCwd: dir}); err != nil {
		t.Fatal(err)
	}
	reopened, err := openStore(dir)
	if err != nil {
		t.Fatal(err)
	}
	threads := reopened.listThreads()
	if len(threads) != 1 || threads[0].Title != "会话" {
		t.Fatalf("unexpected threads: %#v", threads)
	}
	if reopened.getSettings().Theme != "light" {
		t.Fatalf("settings were not persisted: %#v", reopened.getSettings())
	}
	if _, err := os.Stat(filepath.Join(dir, "desktop-state.json")); err != nil {
		t.Fatal(err)
	}
}

func TestShortTitleUsesRunes(t *testing.T) {
	title := shortTitle("  你好\n Pi  ")
	if title != "你好 Pi" {
		t.Fatalf("unexpected title %q", title)
	}
}
