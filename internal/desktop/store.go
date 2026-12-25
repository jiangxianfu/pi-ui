package desktop

import (
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"sort"
	"sync"
)

type storeData struct {
	Threads  []Thread `json:"threads"`
	Settings Settings `json:"settings"`
}

type store struct {
	mu       sync.RWMutex
	path     string
	threads  map[string]Thread
	settings Settings
}

func openStore(dir string) (*store, error) {
	if dir == "" {
		return nil, errors.New("user data directory is unavailable")
	}
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return nil, err
	}
	s := &store{
		path:     filepath.Join(dir, "desktop-state.json"),
		threads:  make(map[string]Thread),
		settings: Settings{Theme: "dark"},
	}
	data, err := os.ReadFile(s.path)
	if err != nil {
		if os.IsNotExist(err) {
			return s, nil
		}
		return nil, err
	}
	var saved storeData
	if err := json.Unmarshal(data, &saved); err != nil {
		return nil, err
	}
	for _, thread := range saved.Threads {
		s.threads[thread.ID] = thread
	}
	if saved.Settings.Theme != "" {
		s.settings = saved.Settings
	}
	return s, nil
}

func (s *store) listThreads() []Thread {
	s.mu.RLock()
	defer s.mu.RUnlock()
	threads := make([]Thread, 0, len(s.threads))
	for _, thread := range s.threads {
		threads = append(threads, thread)
	}
	sort.Slice(threads, func(i, j int) bool {
		return threads[i].UpdatedAt > threads[j].UpdatedAt
	})
	return threads
}

func (s *store) getThread(id string) (Thread, bool) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	thread, ok := s.threads[id]
	return thread, ok
}

func (s *store) putThread(thread Thread) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.threads[thread.ID] = thread
	return s.saveLocked()
}

func (s *store) deleteThread(id string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	delete(s.threads, id)
	return s.saveLocked()
}

func (s *store) updateThread(id string, update func(*Thread)) (Thread, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	thread := s.threads[id]
	update(&thread)
	s.threads[id] = thread
	return thread, s.saveLocked()
}

func (s *store) getSettings() Settings {
	s.mu.RLock()
	defer s.mu.RUnlock()
	return s.settings
}

func (s *store) putSettings(settings Settings) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if settings.Theme == "" {
		settings.Theme = "dark"
	}
	s.settings = settings
	return s.saveLocked()
}

func (s *store) saveLocked() error {
	data := storeData{
		Threads:  make([]Thread, 0, len(s.threads)),
		Settings: s.settings,
	}
	for _, thread := range s.threads {
		data.Threads = append(data.Threads, thread)
	}
	sort.Slice(data.Threads, func(i, j int) bool {
		return data.Threads[i].UpdatedAt > data.Threads[j].UpdatedAt
	})
	encoded, err := json.MarshalIndent(data, "", "  ")
	if err != nil {
		return err
	}
	tmp := s.path + ".tmp"
	if err := os.WriteFile(tmp, encoded, 0o600); err != nil {
		return err
	}
	return os.Rename(tmp, s.path)
}
