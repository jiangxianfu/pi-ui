import { useMemo, useRef, useState } from "react";
import {
  Bot,
  Blocks,
  ChevronDown,
  ChevronRight,
  Folder,
  FolderOpen,
  Home,
  MessageSquarePlus,
  Plus,
  Search,
  Settings,
} from "lucide-react";
import type { Thread } from "../mygo";

interface SidebarProps {
  open: boolean;
  threads: Thread[];
  activeId?: string;
  search: string;
  onSearch: (value: string) => void;
  onOpen: (id: string) => void;
  onCreate: (cwd?: string) => void;
  onChooseDirectory: () => void;
  onOpenSettings: () => void;
  onOpenExtensions: () => void;
}

function projectName(cwd: string) {
  return cwd.split(/[\\/]/).filter(Boolean).at(-1) || cwd;
}

export function Sidebar(props: SidebarProps) {
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const searchRef = useRef<HTMLInputElement>(null);
  const groups = useMemo(() => {
    const map = new Map<string, Thread[]>();
    for (const thread of props.threads) {
      const items = map.get(thread.cwd) ?? [];
      items.push(thread);
      map.set(thread.cwd, items);
    }
    return [...map.entries()];
  }, [props.threads]);
  const filtered = useMemo(() => {
    const query = props.search.trim().toLowerCase();
    if (!query) return props.threads;
    return props.threads.filter((thread) =>
      `${thread.title} ${thread.preview ?? ""} ${thread.cwd}`.toLowerCase().includes(query));
  }, [props.threads, props.search]);

  function toggle(cwd: string) {
    setCollapsed((current) => {
      const next = new Set(current);
      if (next.has(cwd)) next.delete(cwd);
      else next.add(cwd);
      return next;
    });
  }

  function threadRow(thread: Thread, nested = false) {
    return (
      <button
        key={thread.id}
        className={`thread-row ${nested ? "nested" : ""} ${props.activeId === thread.id ? "active" : ""}`}
        onClick={() => props.onOpen(thread.id)}
        title={thread.title}
      >
        <span>{thread.title}</span>
        {props.activeId === thread.id && <span className="thread-running" />}
      </button>
    );
  }

  return (
    <aside className={`sidebar-shell ${props.open ? "open" : "closed"}`}>
      <nav className="app-rail">
        <div className="rail-logo" role="img" aria-label="pi-ui">π</div>
        <button className="rail-button" onClick={props.onChooseDirectory} title="打开项目"><FolderOpen size={18} /></button>
        <button className="rail-button" onClick={props.onOpenExtensions} title="扩展中心"><Blocks size={18} /></button>
        <div className="rail-spacer" />
        <button className="rail-button" onClick={props.onOpenSettings} title="设置"><Settings size={18} /></button>
      </nav>
      {props.open && (
        <div className="sidebar">
          <div className="sidebar-brand">
            <button className="brand-button"><Home size={15} /><strong>pi-ui</strong></button>
          </div>
          <button className="new-chat" onClick={() => props.onCreate()}><MessageSquarePlus size={16} />新聊天</button>
          <button className="new-chat extensions-entry" onClick={props.onOpenExtensions}><Blocks size={16} />扩展中心</button>
          <div className="sidebar-search">
            <Search size={14} />
            <input
              ref={searchRef}
              value={props.search}
              onChange={(event) => props.onSearch(event.target.value)}
              placeholder="搜索会话"
            />
          </div>
          <div className="sidebar-scroll">
            {props.search ? (
              <section className="sidebar-section">
                <div className="section-label">搜索结果</div>
                {filtered.map((thread) => threadRow(thread))}
                {filtered.length === 0 && <div className="empty-sidebar">没有匹配的会话</div>}
              </section>
            ) : (
              <>
                <section className="sidebar-section">
                  <div className="section-heading">
                    <span>项目</span>
                    <button onClick={props.onChooseDirectory} title="添加项目"><Plus size={14} /></button>
                  </div>
                  {groups.map(([groupCwd, items]) => {
                    const isCollapsed = collapsed.has(groupCwd);
                    return (
                      <div className="project-group" key={groupCwd}>
                        <div className="project-row">
                          <button className="project-toggle" onClick={() => toggle(groupCwd)}>
                            {isCollapsed ? <ChevronRight size={13} /> : <ChevronDown size={13} />}
                            {isCollapsed ? <Folder size={15} /> : <FolderOpen size={15} />}
                            <span>{projectName(groupCwd)}</span>
                          </button>
                          <button className="project-add" onClick={() => props.onCreate(groupCwd)} title="在此项目新建聊天"><Plus size={13} /></button>
                        </div>
                        {!isCollapsed && items.slice(0, 6).map((thread) => threadRow(thread, true))}
                      </div>
                    );
                  })}
                </section>
                <section className="sidebar-section recent-section">
                  <div className="section-label">最近</div>
                  {props.threads.slice(0, 12).map((thread) => threadRow(thread))}
                </section>
              </>
            )}
          </div>
          <button className="sidebar-footer" onClick={props.onOpenSettings}>
            <Bot size={16} />
            <span>Desktop for pi</span>
            <span className="version-tag">0.1</span>
          </button>
        </div>
      )}
    </aside>
  );
}

