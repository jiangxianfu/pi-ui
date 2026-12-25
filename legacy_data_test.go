package main

import (
	"os"
	"path/filepath"
	"testing"
)

func TestMigrateLegacyUserData(t *testing.T) {
	root := t.TempDir()
	legacy := filepath.Join(root, "Pi")
	current := filepath.Join(root, "pi-ui")
	if err := os.MkdirAll(legacy, 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.MkdirAll(current, 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(legacy, "desktop-state.json"), []byte("sessions"), 0o600); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(legacy, "updater.json"), []byte("updates"), 0o600); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(current, "desktop-state.json"), []byte("current"), 0o600); err != nil {
		t.Fatal(err)
	}
	if err := migrateLegacyUserData(current); err != nil {
		t.Fatal(err)
	}
	data, err := os.ReadFile(filepath.Join(current, "desktop-state.json"))
	if err != nil || string(data) != "current" {
		t.Fatalf("existing data was overwritten: %q, %v", data, err)
	}
	data, err = os.ReadFile(filepath.Join(current, "updater.json"))
	if err != nil || string(data) != "updates" {
		t.Fatalf("legacy updater data was not migrated: %q, %v", data, err)
	}
	data, err = os.ReadFile(filepath.Join(legacy, "desktop-state.json"))
	if err != nil || string(data) != "sessions" {
		t.Fatalf("legacy data was changed: %q, %v", data, err)
	}
}
