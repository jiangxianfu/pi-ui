import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Blocks,
  BookOpenText,
  Bot,
  FileCode2,
  FolderOpen,
  LoaderCircle,
  Package,
  Palette,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Server,
  Trash2,
  X,
} from "lucide-react";
import { Pi } from "../mygo";
import type { MCPServerInfo, ResourceItem, ResourceOverview } from "../mygo";
import { ResourceEditor } from "./ResourceEditor";
import { MCPEditor } from "./MCPEditor";
import { ConfirmDialog } from "./ConfirmDialog";

type Tab = "packages" | "extensions" | "skills" | "prompts" | "themes" | "mcp";

const tabs: { id: Tab; label: string }[] = [
  { id: "packages", label: "Packages" },
  { id: "extensions", label: "Extensions" },
  { id: "skills", label: "Skills" },
  { id: "prompts", label: "Prompt Templates" },
  { id: "themes", label: "Themes" },
  { id: "mcp", label: "MCP Servers" },
];

function tabIcon(tab: Tab) {
  if (tab === "packages") return <Package size={17} />;
  if (tab === "extensions") return <Blocks size={17} />;
  if (tab === "skills") return <Bot size={17} />;
  if (tab === "prompts") return <BookOpenText size={17} />;
  if (tab === "themes") return <Palette size={17} />;
  return <Server size={17} />;
}

function scopeLabel(scope: string) {
  return scope === "project" ? "项目" : "用户";
}

export function ExtensionCenter({ cwd, onClose, notify }: {
  cwd: string;
  onClose: () => void;
  notify: (message: string) => void;
}) {
  const [overview, setOverview] = useState<ResourceOverview>();
  const [tab, setTab] = useState<Tab>("packages");
  const [scope, setScope] = useState("user");
  const [query, setQuery] = useState("");
  const [packageSource, setPackageSource] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [diagnostics, setDiagnostics] = useState("");
  const [resourceEditor, setResourceEditor] = useState<{ kind: string; scope: string; item?: ResourceItem }>();
  const [mcpEditor, setMCPEditor] = useState<{ scope: string; server?: MCPServerInfo }>();
  const [confirm, setConfirm] = useState<{ title: string; message: string; label: string; danger?: boolean; action: () => Promise<void> }>();

  const load = useCallback(async (showSpinner = true) => {
    if (showSpinner) setLoading(true);
    try {
      const resources = await Pi.getResources(cwd);
      setOverview(resources);
      setError("");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
      setConfirm(undefined);
    } finally {
      setLoading(false);
    }
  }, [cwd]);

  useEffect(() => { void load(); }, [load]);

  async function perform(action: () => Promise<string | void>, success: string) {
    setBusy(success);
    setError("");
    try {
      const output = await action();
      if (output) setDiagnostics(output);
      await load(false);
      notify(`${success}，下一条消息使用新配置`);
      setConfirm(undefined);
      setPackageSource("");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setBusy("");
    }
  }

  async function editorSaved() {
    setResourceEditor(undefined);
    setMCPEditor(undefined);
    await load(false);
    notify("配置已保存，下一条消息使用新配置");
  }

  const resourceItems = useMemo(() => {
    if (!overview || tab === "packages" || tab === "mcp") return [];
    return overview[tab].filter((item) =>
      `${item.name} ${item.description ?? ""} ${item.path}`.toLowerCase().includes(query.toLowerCase()));
  }, [overview, tab, query]);
  const filteredMCP = useMemo(() => (overview?.mcp ?? []).filter((server) =>
    `${server.name} ${server.description ?? ""} ${server.url ?? ""} ${server.command ?? ""}`.toLowerCase().includes(query.toLowerCase())),
  [overview, query]);
  const filteredPackages = useMemo(() => (overview?.packages ?? []).filter((pkg) =>
    pkg.source.toLowerCase().includes(query.toLowerCase())), [overview, query]);

  function installPackage() {
    const source = packageSource.trim();
    if (!source) return;
    setConfirm({
      title: "安装 Pi Package",
      message: `将从以下来源安装并允许 Pi 加载代码：\n\n${source}\n\n请只安装已审查且信任的包。`,
      label: "安装",
      action: () => perform(() => Pi.installPackage(cwd, source, scope === "project"), "Package 已安装"),
    });
  }

  function removePackage(source: string, packageScope: string) {
    setConfirm({
      title: "移除 Pi Package",
      message: `确定从${scopeLabel(packageScope)}级配置移除 ${source} 吗？`,
      label: "移除",
      danger: true,
      action: () => perform(() => Pi.removePackage(cwd, source, packageScope === "project"), "Package 已移除"),
    });
  }

  function updatePackage(source = "") {
    setConfirm({
      title: source ? "更新 Package" : "更新全部 Packages",
      message: "更新会下载并替换扩展代码。请确认来源仍然可信。",
      label: "更新",
      action: () => perform(() => Pi.updatePackage(cwd, source), source ? "Package 已更新" : "Packages 已更新"),
    });
  }

  function deleteResource(item: ResourceItem) {
    setConfirm({
      title: `删除 ${item.name}`,
      message: `将永久删除${item.kind === "skills" ? "整个 Skill 目录" : "该资源文件"}：\n\n${item.path}`,
      label: "删除",
      danger: true,
      action: () => perform(() => Pi.deleteResource(cwd, item.kind, item.scope, item.path), "资源已删除"),
    });
  }

  function removeMCP(server: MCPServerInfo) {
    setConfirm({
      title: `删除 MCP ${server.name}`,
      message: "只会删除 mcp.json 中的服务器配置，不会删除其他认证文件。",
      label: "删除",
      danger: true,
      action: () => perform(() => Pi.removeMCPServer(cwd, server.scope, server.name), "MCP 已删除"),
    });
  }

  return (
    <div className="modal-backdrop extension-center-layer">
      <section className="extension-center" role="dialog" aria-modal="true" aria-label="扩展中心">
        <header className="extension-center-header">
          <div><h2>扩展中心</h2><p>管理 Pi Packages、资源与 MCP · {cwd}</p></div>
          <button className="icon-button" onClick={onClose}><X size={19} /></button>
        </header>
        <div className="extension-center-layout">
          <nav className="extension-tabs">
            {tabs.map((item) => {
              const count = overview ? item.id === "mcp" ? overview.mcp.length : overview[item.id].length : 0;
              return <button key={item.id} className={tab === item.id ? "active" : ""} onClick={() => { setTab(item.id); setQuery(""); }}>{tabIcon(item.id)}<span>{item.label}</span><small>{count}</small></button>;
            })}
            <div className="extension-tab-note">用户级资源用于所有项目；项目级资源只在当前项目中加载。</div>
          </nav>
          <div className="extension-main">
            <div className="extension-toolbar">
              <div className="extension-search"><Search size={14} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={`搜索 ${tabs.find((item) => item.id === tab)?.label}`} /></div>
              <button className="icon-button" onClick={() => void load()} title="刷新"><RefreshCw size={16} /></button>
            </div>
            {tab === "packages" && (
              <div className="package-install-bar">
                <select value={scope} onChange={(event) => setScope(event.target.value)}><option value="user">用户级</option><option value="project">项目级</option></select>
                <input value={packageSource} onChange={(event) => setPackageSource(event.target.value)} placeholder="npm:@scope/package、git:… 或本地路径" />
                <button className="primary-button" onClick={installPackage} disabled={!packageSource.trim() || Boolean(busy)}><Plus size={14} />安装</button>
                <button className="secondary-button" onClick={() => updatePackage()} disabled={Boolean(busy)}>全部更新</button>
              </div>
            )}
            {tab !== "packages" && tab !== "mcp" && (
              <div className="resource-action-bar">
                <select value={scope} onChange={(event) => setScope(event.target.value)}><option value="user">用户级</option><option value="project">项目级</option></select>
                <button className="secondary-button" onClick={() => void Pi.openResourceDirectory(cwd, tab, scope).catch((reason) => setError(String(reason)))}><FolderOpen size={14} />打开目录</button>
                <button className="primary-button" onClick={() => setResourceEditor({ kind: tab, scope })}><Plus size={14} />新建</button>
              </div>
            )}
            {tab === "mcp" && (
              <div className="resource-action-bar">
                <select value={scope} onChange={(event) => setScope(event.target.value)}><option value="user">用户级</option><option value="project">项目级</option></select>
                <button className="secondary-button" onClick={() => void perform(() => Pi.checkMCP(cwd), "MCP 检查完成")} disabled={Boolean(busy)}><RefreshCw size={14} />检查连接</button>
                <button className="primary-button" onClick={() => setMCPEditor({ scope })}><Plus size={14} />添加服务器</button>
              </div>
            )}
            {error && <div className="extension-error"><span>{error}</span><button onClick={() => setError("")}><X size={14} /></button></div>}
            <div className="extension-list">
              {loading ? <div className="extension-empty"><LoaderCircle size={22} className="spin" />正在读取 Pi 配置…</div> : (
                <>
                  {tab === "packages" && (
                    filteredPackages.length ? filteredPackages.map((pkg) => (
                      <div className="extension-row" key={`${pkg.scope}/${pkg.source}`}>
                        <div className="extension-row-icon"><Package size={18} /></div>
                        <div className="extension-row-content"><strong>{pkg.source}</strong><span>{pkg.filters?.length ? pkg.filters.join(" · ") : "加载包中的全部资源"}</span></div>
                        <span className="scope-badge">{scopeLabel(pkg.scope)}</span>
                        {pkg.autoload === false && <span className="scope-badge">筛选模式</span>}
                        <button className="icon-button" title="更新" onClick={() => updatePackage(pkg.source)} disabled={Boolean(busy)}><RefreshCw size={15} /></button>
                        <button className="icon-button danger-icon" title="移除" onClick={() => removePackage(pkg.source, pkg.scope)} disabled={Boolean(busy)}><Trash2 size={15} /></button>
                      </div>
                    )) : <div className="extension-empty"><Package size={28} /><strong>还没有配置 Package</strong><span>可从 npm、Git 或本地路径安装扩展包。</span></div>
                  )}
                  {tab !== "packages" && tab !== "mcp" && (
                    resourceItems.length ? resourceItems.map((item) => (
                      <div className={`extension-row ${!item.enabled ? "disabled-resource" : ""}`} key={`${item.scope}/${item.path}`}>
                        <div className="extension-row-icon"><FileCode2 size={18} /></div>
                        <div className="extension-row-content">
                          <strong>{item.name}{item.manualOnly && <small className="inline-badge">仅手动调用</small>}</strong>
                          <span>{item.description || item.path}</span>
                          <code title={item.path}>{item.path}</code>
                        </div>
                        <span className="scope-badge">{scopeLabel(item.scope)}</span>
                        <button className={`switch ${item.enabled ? "on" : ""}`} role="switch" aria-checked={item.enabled} title={item.enabled ? "禁用" : "启用"} onClick={() => void perform(() => Pi.setResourceEnabled(cwd, item.kind, item.scope, item.path, !item.enabled), item.enabled ? "资源已禁用" : "资源已启用")} disabled={Boolean(busy)}><span /></button>
                        <button className="icon-button" title="打开文件" onClick={() => void Pi.openResource(item.path).catch((reason) => setError(String(reason)))}><FolderOpen size={15} /></button>
                        <button className="icon-button" title="编辑" onClick={() => setResourceEditor({ kind: item.kind, scope: item.scope, item })}><Pencil size={15} /></button>
                        <button className="icon-button danger-icon" title="删除" onClick={() => deleteResource(item)} disabled={Boolean(busy)}><Trash2 size={15} /></button>
                      </div>
                    )) : <div className="extension-empty"><FileCode2 size={28} /><strong>没有匹配的资源</strong><span>可新建资源，或切换其他分类查看。</span></div>
                  )}
                  {tab === "mcp" && (
                    filteredMCP.length ? filteredMCP.map((server) => (
                      <div className={`extension-row ${!server.enabled ? "disabled-resource" : ""}`} key={`${server.scope}/${server.name}`}>
                        <div className="extension-row-icon"><Server size={18} /></div>
                        <div className="extension-row-content">
                          <strong>{server.name}<small className="inline-badge">{server.kind}</small>{server.overridden && <small className="inline-badge">项目覆盖</small>}</strong>
                          <span>{server.description || (server.kind === "http" ? server.url : [server.command, ...(server.args ?? [])].join(" "))}</span>
                          <code>{server.exposure || "codemode"}</code>
                        </div>
                        <span className="scope-badge">{scopeLabel(server.scope)}</span>
                        <button className={`switch ${server.enabled ? "on" : ""}`} role="switch" aria-checked={server.enabled} onClick={() => void perform(() => Pi.setMCPEnabled(cwd, server.scope, server.name, !server.enabled), server.enabled ? "MCP 已禁用" : "MCP 已启用")} disabled={Boolean(busy)}><span /></button>
                        <button className="icon-button" title="编辑" onClick={() => setMCPEditor({ scope: server.scope, server })}><Pencil size={15} /></button>
                        <button className="icon-button danger-icon" title="删除" onClick={() => removeMCP(server)} disabled={Boolean(busy)}><Trash2 size={15} /></button>
                      </div>
                    )) : <div className="extension-empty"><Server size={28} /><strong>没有 MCP 服务器</strong><span>添加本地 stdio 或远程 HTTP 服务器。</span></div>
                  )}
                </>
              )}
            </div>
            {diagnostics && <div className="diagnostics"><button onClick={() => setDiagnostics("")}><X size={14} /></button><pre>{diagnostics}</pre></div>}
            <footer className="extension-footer"><span>{busy ? <><LoaderCircle size={13} className="spin" />{busy}…</> : "变更会重启 Pi RPC 会话，不会删除对话历史"}</span><span>{overview?.agentDir}</span></footer>
          </div>
        </div>
      </section>
      {resourceEditor && <ResourceEditor cwd={cwd} kind={resourceEditor.kind} scope={resourceEditor.scope} item={resourceEditor.item} onClose={() => setResourceEditor(undefined)} onSaved={() => void editorSaved()} />}
      {mcpEditor && <MCPEditor cwd={cwd} scope={mcpEditor.scope} server={mcpEditor.server} onClose={() => setMCPEditor(undefined)} onSaved={() => void editorSaved()} />}
      {confirm && <ConfirmDialog title={confirm.title} message={confirm.message} confirmLabel={confirm.label} danger={confirm.danger} busy={Boolean(busy)} onConfirm={() => void confirm.action()} onClose={() => setConfirm(undefined)} />}
    </div>
  );
}

