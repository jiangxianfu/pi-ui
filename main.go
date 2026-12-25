package main

import (
	"log"
	"os"
	"runtime"

	"github.com/egoist/mygo"
	"github.com/egoist/mygo/plugins/updater"

	"pi-ui/internal/desktop"
)

func main() {
	service := desktop.NewService()
	mygo.BindAs("Pi", service)
	mygo.App.SetName("pi-ui")
	var dataDir string
	if os.Getenv("MYGO_GENERATE") == "" {
		var err error
		dataDir, err = mygo.App.Path(mygo.PathUserData)
		if err != nil {
			log.Printf("resolve user data directory: %v", err)
		} else if err := migrateLegacyUserData(dataDir); err != nil {
			log.Printf("migrate previous application data: %v", err)
		}
	}
	mygo.Use(updater.Plugin)
	mygo.Theme.SetSource(mygo.ThemeDark)
	if runtime.GOOS == "darwin" {
		mygo.App.SetMenu(mygo.NewMenu([]*mygo.MenuItem{
			{Label: "pi-ui", Submenu: []*mygo.MenuItem{
				{Role: mygo.RoleAbout},
				updater.MenuItem(),
				mygo.Separator(),
				{Role: mygo.RoleServices},
				mygo.Separator(),
				{Role: mygo.RoleHide},
				{Role: mygo.RoleHideOthers},
				{Role: mygo.RoleUnhide},
				mygo.Separator(),
				{Role: mygo.RoleQuit},
			}},
			{Role: mygo.RoleEditMenu},
			{Role: mygo.RoleViewMenu},
			{Role: mygo.RoleWindowMenu},
		}))
	}
	updater.OnChange(func() {
		desktop.UpdateStatusChanged.Broadcast(desktop.CurrentUpdateStatus())
	})
	updater.OnInstalled(func() {
		service.Close()
	})
	mygo.App.WhenReady(func() {
		cwd, _ := os.Getwd()
		if err := service.Configure(dataDir, cwd); err != nil {
			log.Printf("configure Pi service: %v", err)
		}
		titleBarStyle := mygo.TitleBarHidden
		if runtime.GOOS == "darwin" {
			titleBarStyle = mygo.TitleBarHiddenInset
		}
		window := mygo.NewWindow(mygo.WindowOptions{
			Title:           "pi-ui",
			URL:             "/",
			Width:           1440,
			Height:          920,
			MinWidth:        940,
			MinHeight:       640,
			TitleBarStyle:   titleBarStyle,
			TitleBarHeight:  36,
			BackgroundColor: "light-dark(#f5f4f2, #24252b)",
			StateKey:        "main",
			Page: mygo.PageOptions{
				DevTools: mygo.DevToolsAuto,
			},
		})
		window.SetWindowButtonsTheme(mygo.ThemeSystem)
	})
	mygo.App.OnBeforeQuit(func(*mygo.QuitEvent) {
		service.Close()
	})
	if err := mygo.App.Run(); err != nil {
		log.Fatal(err)
	}
}
