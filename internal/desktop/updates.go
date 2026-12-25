package desktop

import (
	"time"

	"github.com/egoist/mygo"
	"github.com/egoist/mygo/plugins/updater"
)

// UpdateStatus is the current state of full-package auto-updates.
type UpdateStatus struct {
	Enabled            bool   `json:"enabled"`
	AutomaticChecks    bool   `json:"automaticChecks"`
	AutomaticDownloads bool   `json:"automaticDownloads"`
	LastCheck          string `json:"lastCheck,omitempty"`
	AvailableVersion   string `json:"availableVersion,omitempty"`
	CurrentVersion     string `json:"currentVersion"`
}

// UpdateStatusChanged notifies the settings page of updater changes.
var UpdateStatusChanged = mygo.NewEvent[UpdateStatus]("updates:changed")

// GetUpdateStatus returns update preferences and the latest result.
func (s *Service) GetUpdateStatus() (UpdateStatus, error) {
	return CurrentUpdateStatus(), nil
}

// CheckForUpdates opens MyGo's signed update window immediately.
func (s *Service) CheckForUpdates() error {
	updater.CheckForUpdates()
	return nil
}

// SetUpdateAutomaticChecks enables or disables daily background checks.
func (s *Service) SetUpdateAutomaticChecks(enabled bool) (UpdateStatus, error) {
	updater.SetAutomaticChecks(enabled)
	return CurrentUpdateStatus(), nil
}

// SetUpdateAutomaticDownloads controls background installation of full packages.
func (s *Service) SetUpdateAutomaticDownloads(enabled bool) (UpdateStatus, error) {
	updater.SetAutomaticDownloads(enabled)
	return CurrentUpdateStatus(), nil
}

// CurrentUpdateStatus reads MyGo's updater without changing its state.
func CurrentUpdateStatus() UpdateStatus {
	version := mygo.App.Version()
	if version == "" {
		version = "dev"
	}
	status := UpdateStatus{
		Enabled:            mygo.Updater.Enabled(),
		AutomaticChecks:    updater.AutomaticChecks(),
		AutomaticDownloads: updater.AutomaticDownloads(),
		AvailableVersion:   updater.AvailableVersion(),
		CurrentVersion:     version,
	}
	if checked := updater.LastCheck(); !checked.IsZero() {
		status.LastCheck = checked.Format(time.RFC3339)
	}
	return status
}
