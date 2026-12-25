package main

import (
	"errors"
	"os"
	"path/filepath"
)

func migrateLegacyUserData(dataDir string) error {
	legacyDir := filepath.Join(filepath.Dir(dataDir), "Pi")
	if legacyDir == dataDir {
		return nil
	}
	for _, name := range []string{"desktop-state.json", "updater.json", "window-state.json"} {
		source := filepath.Join(legacyDir, name)
		destination := filepath.Join(dataDir, name)
		if _, err := os.Stat(destination); err == nil {
			continue
		} else if !errors.Is(err, os.ErrNotExist) {
			return err
		}
		data, err := os.ReadFile(source)
		if errors.Is(err, os.ErrNotExist) {
			continue
		}
		if err != nil {
			return err
		}
		if err := os.MkdirAll(dataDir, 0o755); err != nil {
			return err
		}
		tmp := destination + ".migrate.tmp"
		if err := os.WriteFile(tmp, data, 0o600); err != nil {
			return err
		}
		if err := os.Rename(tmp, destination); err != nil {
			return err
		}
	}
	return nil
}
