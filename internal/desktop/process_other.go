//go:build !windows

package desktop

import "os/exec"

func configureCommand(cmd *exec.Cmd) {}
