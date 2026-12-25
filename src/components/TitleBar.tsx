import { useState } from "react";
import type { ReactNode } from "react";
import { Check, PanelLeft } from "lucide-react";
import { currentWindow, isMyGo } from "mygo-runtime";

type MenuName = "file" | "edit" | "view" | "help";

interface TitleBarProps {
  onNewChat: () => void;
  onOpenProject: () => void;
  onOpenExtensions: () => void;
  onOpenSettings: () => void;
  onCheckUpdates: () => void;
  onToggleSidebar: () => void;
  onToggleDetails: () => void;
  onSetTheme: (theme: string) => void;
  sidebarOpen: boolean;
  detailsOpen: boolean;
  theme?: string;
  notify: (message: string) => void;
}

function Item({ label, shortcut, checked, onClick, disabled = false }: {
  label: string;
  shortcut?: string;
  checked?: boolean;
  onClick: () => void;
  disabled?: boolean;
}) {
  return <button className="title-dropdown-item" onClick={onClick} disabled={disabled}><span className="menu-check">{checked ? <Check size={13} /> : null}</span><span>{label}</span>{shortcut && <kbd>{shortcut}</kbd>}</button>;
}

function Separator() {
  return <div className="title-dropdown-separator" />;
}

export function TitleBar(props: TitleBarProps) {
  const [menu, setMenu] = useState<MenuName>();

  function action(callback: () => void) {
    setMenu(undefined);
    callback();
  }

  function edit(command: string) {
    action(() => document.execCommand(command));
  }

  async function paste() {
    setMenu(undefined);
    try {
      const text = await navigator.clipboard.readText();
      document.execCommand("insertText", false, text);
    } catch {
      props.notify("无法读取剪贴板，请在输入框中使用 Ctrl+V");
    }
  }

  function openDocs(url: string) {
    action(() => window.open(url, "_blank", "noopener,noreferrer"));
  }

  function menuButton(name: MenuName, label: string, content: ReactNode) {
    return (
      <div className="title-menu-wrap">
        <button className={`title-menu ${menu === name ? "active" : ""}`} onClick={() => setMenu(menu === name ? undefined : name)}>{label}</button>
        {menu === name && <div className={`title-dropdown title-dropdown-${name}`}>{content}</div>}
      </div>
    );
  }

  return (
    <div className="title-bar">
      {menu && <button className="title-menu-dismiss" aria-label="关闭菜单" onClick={() => setMenu(undefined)} />}
      <div className="title-bar-left">
        <button className="title-icon" onClick={props.onToggleSidebar} title="切换侧边栏 (Ctrl+B)"><PanelLeft size={15} /></button>
        {menuButton("file", "文件", <>
          <Item label="新建会话" shortcut="Ctrl+N" onClick={() => action(props.onNewChat)} />
          <Item label="打开项目…" shortcut="Ctrl+O" onClick={() => action(props.onOpenProject)} />
          <Separator />
          <Item label="扩展中心" shortcut="Ctrl+Shift+X" onClick={() => action(props.onOpenExtensions)} />
          <Item label="设置…" shortcut="Ctrl+," onClick={() => action(props.onOpenSettings)} />
          <Separator />
          <Item label="退出 pi-ui" onClick={() => action(() => { if (isMyGo()) void currentWindow.close(); else window.close(); })} />
        </>)}
        {menuButton("edit", "编辑", <>
          <Item label="撤销" shortcut="Ctrl+Z" onClick={() => edit("undo")} />
          <Item label="重做" shortcut="Ctrl+Y" onClick={() => edit("redo")} />
          <Separator />
          <Item label="剪切" shortcut="Ctrl+X" onClick={() => edit("cut")} />
          <Item label="复制" shortcut="Ctrl+C" onClick={() => edit("copy")} />
          <Item label="粘贴" shortcut="Ctrl+V" onClick={() => void paste()} />
          <Separator />
          <Item label="全选" shortcut="Ctrl+A" onClick={() => edit("selectAll")} />
        </>)}
        {menuButton("view", "视图", <>
          <Item label="显示侧边栏" shortcut="Ctrl+B" checked={props.sidebarOpen} onClick={() => action(props.onToggleSidebar)} />
          <Item label="会话详情" shortcut="Ctrl+Shift+D" checked={props.detailsOpen} onClick={() => action(props.onToggleDetails)} />
          <Item label="扩展中心" shortcut="Ctrl+Shift+X" onClick={() => action(props.onOpenExtensions)} />
          <Separator />
          <Item label="深色外观" checked={props.theme === "dark"} onClick={() => action(() => props.onSetTheme("dark"))} />
          <Item label="浅色外观" checked={props.theme === "light"} onClick={() => action(() => props.onSetTheme("light"))} />
          <Item label="跟随系统" checked={props.theme === "system"} onClick={() => action(() => props.onSetTheme("system"))} />
          <Separator />
          <Item label="重新加载界面" shortcut="F5" onClick={() => action(() => window.location.reload())} />
        </>)}
        {menuButton("help", "帮助", <>
          <Item label="检查更新…" onClick={() => action(props.onCheckUpdates)} />
          <Separator />
          <Item label="Pi 使用文档" onClick={() => openDocs("https://pi.dev/docs/latest")} />
          <Item label="Packages 与扩展" onClick={() => openDocs("https://github.com/earendil-works/pi/blob/main/packages/coding-agent/docs/packages.md")} />
          <Item label="Skills 指南" onClick={() => openDocs("https://github.com/earendil-works/pi/blob/main/packages/coding-agent/docs/skills.md")} />
          <Separator />
          <Item label="MyGo 框架" onClick={() => openDocs("https://mygo.egoist.dev")} />
        </>)}
      </div>
      <div className="title-bar-drag" />
      <div className="title-bar-right" />
    </div>
  );
}

