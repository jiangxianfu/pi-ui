import { ExternalLink, Folder, MessageSquare, X } from "lucide-react";
import type { Thread } from "../mygo";

export function DetailsPanel({ thread, onClose, onOpenProject }: {
  thread: Thread;
  onClose: () => void;
  onOpenProject: () => void;
}) {
  return (
    <aside className="details-panel">
      <div className="details-header"><strong>会话详情</strong><button className="icon-button" onClick={onClose}><X size={16} /></button></div>
      <div className="details-body">
        <div className="detail-item"><MessageSquare size={16} /><div><label>标题</label><span>{thread.title}</span></div></div>
        <div className="detail-item"><Folder size={16} /><div><label>项目目录</label><span className="path-value">{thread.cwd}</span></div></div>
        <button className="secondary-button full-width" onClick={onOpenProject}><ExternalLink size={14} />打开项目文件夹</button>
        <dl className="detail-list">
          <div><dt>模型</dt><dd>{thread.provider ? `${thread.provider}/` : ""}{thread.modelId || "默认"}</dd></div>
          <div><dt>思考等级</dt><dd>{thread.thinkingLevel || "medium"}</dd></div>
          <div><dt>会话 ID</dt><dd>{thread.sessionId || thread.id}</dd></div>
          <div><dt>创建时间</dt><dd>{new Date(thread.createdAt).toLocaleString("zh-CN")}</dd></div>
          <div><dt>更新时间</dt><dd>{new Date(thread.updatedAt).toLocaleString("zh-CN")}</dd></div>
        </dl>
        {thread.sessionFile && <div className="session-file"><label>Pi 会话文件</label><span>{thread.sessionFile}</span></div>}
      </div>
    </aside>
  );
}

