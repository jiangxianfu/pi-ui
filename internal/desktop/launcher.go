package desktop

import (
	"context"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"sort"
	"strings"
	"time"
)

type launchSpec struct {
	name        string
	args        []string
	env         []string
	description string
}

func resolveLauncher(settings Settings) launchSpec {
	node := findNode(settings.NodePath)
	if settings.PiPath != "" {
		if strings.HasSuffix(strings.ToLower(settings.PiPath), ".js") && node != "" {
			return nodeLauncher(node, settings.PiPath)
		}
		return launchSpec{name: settings.PiPath, env: os.Environ(), description: settings.PiPath}
	}
	home, _ := os.UserHomeDir()
	managed := filepath.Join(home, ".pi", "agent", "bin", "pi-launcher.js")
	if node != "" {
		if cli := managedPiCLI(home); cli != "" {
			return nodeLauncher(node, cli)
		}
	}
	if node != "" && fileExists(managed) {
		return nodeLauncher(node, managed)
	}
	if path, err := exec.LookPath("pi"); err == nil {
		return launchSpec{name: path, env: environmentWithNode(node), description: path}
	}
	return launchSpec{name: "pi", env: os.Environ(), description: "pi (PATH)"}
}

func managedPiCLI(home string) string {
	installRoot := filepath.Join(home, ".pi", "agent", "install")
	versionData, err := os.ReadFile(filepath.Join(installRoot, "current-version"))
	if err != nil {
		return ""
	}
	version := strings.TrimSpace(string(versionData))
	if version == "" || version == "." || version == ".." || strings.ContainsAny(version, `/\\`) {
		return ""
	}
	cli := filepath.Join(installRoot, "releases", version, "node_modules", "@earendil-works", "pi-coding-agent", "dist", "bundle", "cli.js")
	if fileExists(cli) {
		return cli
	}
	return ""
}

func nodeLauncher(node, script string) launchSpec {
	env := environmentWithNode(node)
	args := []string{}
	if runtime.GOOS == "windows" {
		args = append(args, "--use-system-ca")
	}
	args = append(args, script)
	return launchSpec{
		name:        node,
		args:        args,
		env:         env,
		description: node + " " + script,
	}
}

func environmentWithNode(node string) []string {
	env := os.Environ()
	if node != "" {
		env = append(env, "PATH="+filepath.Dir(node)+string(os.PathListSeparator)+os.Getenv("PATH"))
	}
	return env
}

func findNode(configured string) string {
	if configured != "" && fileExists(configured) {
		return configured
	}
	if path, err := exec.LookPath("node"); err == nil {
		return path
	}
	candidates := []string{
		filepath.Join(os.Getenv("ProgramFiles"), "nodejs", "node.exe"),
	}
	if runtime.GOOS != "windows" {
		candidates = append(candidates,
			"/opt/homebrew/bin/node",
			"/usr/local/bin/node",
			"/usr/bin/node",
			"/snap/bin/node",
		)
	}
	home, _ := os.UserHomeDir()
	if runtime.GOOS != "windows" {
		candidates = append(candidates,
			filepath.Join(home, ".volta", "bin", "node"),
			filepath.Join(home, ".asdf", "shims", "node"),
			filepath.Join(home, ".local", "share", "mise", "shims", "node"),
			filepath.Join(home, ".local", "bin", "node"),
		)
	}
	for _, root := range []string{
		filepath.Join(os.Getenv("LOCALAPPDATA"), "Author Software", "nvm", "installs"),
		filepath.Join(os.Getenv("APPDATA"), "nvm"),
		filepath.Join(home, ".nvm", "versions", "node"),
	} {
		entries, _ := os.ReadDir(root)
		names := []string{}
		for _, entry := range entries {
			if entry.IsDir() {
				names = append(names, entry.Name())
			}
		}
		sort.Sort(sort.Reverse(sort.StringSlice(names)))
		for _, name := range names {
			if runtime.GOOS == "windows" {
				candidates = append(candidates, filepath.Join(root, name, "node.exe"))
			} else {
				candidates = append(candidates, filepath.Join(root, name, "bin", "node"))
			}
		}
	}
	for _, candidate := range candidates {
		if fileExists(candidate) {
			return candidate
		}
	}
	return ""
}

func fileExists(path string) bool {
	info, err := os.Stat(path)
	return err == nil && !info.IsDir()
}

func commandFor(spec launchSpec, cwd string, args ...string) *exec.Cmd {
	return commandForContext(context.Background(), spec, cwd, args...)
}

func commandForContext(ctx context.Context, spec launchSpec, cwd string, args ...string) *exec.Cmd {
	allArgs := append(append([]string{}, spec.args...), args...)
	cmd := exec.CommandContext(ctx, spec.name, allArgs...)
	cmd.Dir = cwd
	cmd.Env = spec.env
	configureCommand(cmd)
	return cmd
}

func checkRuntime(settings Settings) RuntimeInfo {
	spec := resolveLauncher(settings)
	ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
	defer cancel()
	cmd := commandForContext(ctx, spec, "", "--version")
	output, err := cmd.Output()
	info := RuntimeInfo{Command: spec.description}
	if err != nil {
		info.Error = fmt.Sprintf("%v: %s", err, strings.TrimSpace(string(output)))
		return info
	}
	info.Version = strings.TrimSpace(string(output))
	return info
}
