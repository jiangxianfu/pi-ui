package desktop

// PackageInfo describes a configured Pi package.
type PackageInfo struct {
	Source   string   `json:"source"`
	Scope    string   `json:"scope"`
	Autoload *bool    `json:"autoload,omitempty"`
	Filters  []string `json:"filters,omitempty"`
}

// ResourceItem describes one extension, skill, prompt, or theme.
type ResourceItem struct {
	Kind        string `json:"kind"`
	Name        string `json:"name"`
	Description string `json:"description,omitempty"`
	Path        string `json:"path"`
	Scope       string `json:"scope"`
	Enabled     bool   `json:"enabled"`
	ManualOnly  bool   `json:"manualOnly,omitempty"`
	BaseDir     string `json:"-"`
}

// MCPServerInfo is a safe view of an MCP entry without headers or env values.
type MCPServerInfo struct {
	Name        string   `json:"name"`
	Scope       string   `json:"scope"`
	Kind        string   `json:"kind"`
	Command     string   `json:"command,omitempty"`
	Args        []string `json:"args,omitempty"`
	URL         string   `json:"url,omitempty"`
	Description string   `json:"description,omitempty"`
	Exposure    string   `json:"exposure,omitempty"`
	Enabled     bool     `json:"enabled"`
	Overridden  bool     `json:"overridden,omitempty"`
}

// ResourceOverview contains every manageable Pi extension resource.
type ResourceOverview struct {
	Packages   []PackageInfo   `json:"packages"`
	Extensions []ResourceItem  `json:"extensions"`
	Skills     []ResourceItem  `json:"skills"`
	Prompts    []ResourceItem  `json:"prompts"`
	Themes     []ResourceItem  `json:"themes"`
	MCP        []MCPServerInfo `json:"mcp"`
	AgentDir   string          `json:"agentDir"`
	ProjectDir string          `json:"projectDir"`
}

// ResourceSaveInput creates or edits a conventional resource.
type ResourceSaveInput struct {
	Cwd         string `json:"cwd"`
	Kind        string `json:"kind"`
	Scope       string `json:"scope"`
	Name        string `json:"name"`
	Description string `json:"description,omitempty"`
	Path        string `json:"path,omitempty"`
	Content     string `json:"content"`
}

// MCPServerInput creates or replaces an MCP entry.
type MCPServerInput struct {
	Cwd         string   `json:"cwd"`
	Scope       string   `json:"scope"`
	Name        string   `json:"name"`
	Kind        string   `json:"kind"`
	Command     string   `json:"command,omitempty"`
	Args        []string `json:"args,omitempty"`
	URL         string   `json:"url,omitempty"`
	Description string   `json:"description,omitempty"`
	Exposure    string   `json:"exposure,omitempty"`
	Enabled     bool     `json:"enabled"`
}
