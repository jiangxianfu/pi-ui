package desktop

import (
	"testing"

	"github.com/egoist/mygo"
)

func TestThemeSource(t *testing.T) {
	tests := map[string]mygo.ThemeSource{
		"dark":   mygo.ThemeDark,
		"light":  mygo.ThemeLight,
		"system": mygo.ThemeSystem,
		"":       mygo.ThemeDark,
	}
	for input, want := range tests {
		if got := ThemeSource(input); got != want {
			t.Errorf("ThemeSource(%q) = %q, want %q", input, got, want)
		}
	}
}
