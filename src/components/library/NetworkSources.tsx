import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Globe, Clock } from "lucide-react";
import { Action, Choice, NativeDialog } from "../ui/Controls";

type Card = { id: number; title: string; format: string };
type SavedSource = { kind: "smb" | "dav"; address: string; username?: string };

const STORAGE_KEY = "catmanga.network.recentSources.v1";

function loadSavedSources(): SavedSource[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is SavedSource =>
          item &&
          (item.kind === "smb" || item.kind === "dav") &&
          typeof item.address === "string" &&
          item.address.trim().length > 0
      )
      .slice(0, 6);
  } catch {
    return [];
  }
}

function saveSourceHistory(entry: SavedSource): SavedSource[] {
  const current = loadSavedSources().filter(
    (item) => !(item.kind === entry.kind && item.address === entry.address)
  );
  const next = [entry, ...current].slice(0, 6);
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
  return next;
}

export function NetworkSources({
  importPaths,
  collectionId,
  onImported,
}: {
  importPaths: (paths: string[]) => Promise<void>;
  collectionId?: number;
  onImported: () => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<"smb" | "dav">("smb");
  const [address, setAddress] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [cards, setCards] = useState<Card[]>([]);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [recent, setRecent] = useState<SavedSource[]>([]);

  useEffect(() => {
    if (open) setRecent(loadSavedSources());
  }, [open]);

  async function scan(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setNote("");
    setCards([]);
    try {
      const trimmed = address.trim();
      if (kind === "smb") {
        const path = trimmed.replace(/^smb:\/\//i, "//").split("/").join("\\");
        if (!/^\\\\[^\\]+\\[^\\]+/.test(path)) {
          throw "请输入 Windows 共享路径，包含服务器和共享名。";
        }
        const paths = await invoke<string[]>("scan_source", { path });
        if (!paths.length) throw "这个共享路径没有识别到漫画。";
        setRecent(saveSourceHistory({ kind: "smb", address: path }));
        await importPaths(paths);
        setOpen(false);
      } else {
        if (
          /^http:\/\//i.test(trimmed) &&
          password &&
          !window.confirm("HTTP 不会加密密码。确认这是你信任的局域网，再继续？")
        ) {
          return;
        }
        const next = await invoke<Card[]>("scan_dav_source", {
          address: trimmed,
          username,
          password,
        });
        setRecent(
          saveSourceHistory({
            kind: "dav",
            address: trimmed,
            username: username.trim() || undefined,
          })
        );
        setCards(next);
        if (!next.length) setNote("没有找到可读漫画。");
      }
    } catch (err) {
      setNote(String(err));
    } finally {
      setBusy(false);
      setPassword("");
    }
  }

  async function download(card: Card) {
    setBusy(true);
    setNote("正在把这一本保存到本地离线书库…");
    try {
      await invoke<number>("import_dav_book", { id: card.id, collectionId });
      setCards((list) => list.filter((c) => c.id !== card.id));
      setNote("下载完成，已添加到书架。");
      await onImported();
    } catch (err) {
      setNote("导入失败，可再次点击下载重试：" + String(err));
    } finally {
      setBusy(false);
    }
  }

  const recentForKind = recent.filter((item) => item.kind === kind);

  return (
    <>
      <Action onClick={() => setOpen(true)} title="网络书库（SMB / WebDAV）" aria-label="网络书库">
        <Globe aria-hidden="true" />
        <span className="header-action-label">网络书库</span>
      </Action>
      <NativeDialog
        open={open}
        onClose={() => setOpen(false)}
        title="网络书库"
        titleId="network-sources-title"
      >
        <form className="cat-network" onSubmit={scan}>
          <label>
            协议
            <Choice
              inline
              label="协议"
              value={kind}
              items={[
                { value: "smb", label: "SMB 局域网共享" },
                { value: "dav", label: "WebDAV" },
              ]}
              onChange={(nextKind) => {
                setKind(nextKind as "smb" | "dav");
                setAddress("");
                setNote("");
                setCards([]);
              }}
            />
          </label>
          <label>
            地址
            <input
              className="cm-input"
              required
              autoComplete="off"
              placeholder={kind === "smb" ? "\\\\NAS\\漫画" : "https://nas.example/dav/"}
              value={address}
              onChange={(e) => setAddress(e.target.value)}
            />
          </label>
          {recentForKind.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
              <Clock className="h-3.5 w-3.5" aria-hidden="true" />
              <span>常用地址：</span>
              {recentForKind.map((item) => (
                <button
                  key={`${item.kind}:${item.address}`}
                  type="button"
                  className="max-w-[220px] truncate rounded-md border border-border bg-secondary/70 px-2 py-0.5 text-xs text-foreground hover:bg-accent"
                  onClick={() => {
                    setAddress(item.address);
                    if (item.username) setUsername(item.username);
                  }}
                  title={item.address}
                >
                  {item.address}
                </button>
              ))}
            </div>
          )}
          {kind === "dav" ? (
            <>
              <label>
                用户名
                <input
                  className="cm-input"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                />
              </label>
              <label>
                密码
                <input
                  className="cm-input"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </label>
              <small className="text-muted-foreground">
                选一本下载到本地离线书库后阅读。密码不会被保存，仅用于本次连接。
              </small>
            </>
          ) : (
            <small className="text-muted-foreground">
              使用 Windows 已登录的共享账号，无需在此输入密码。
            </small>
          )}
          <Action type="submit" tone="primary" disabled={busy}>
            {busy ? "处理中…" : "扫描书库"}
          </Action>
          {note && (
            <p role="status" className="text-xs text-muted-foreground">
              {note}
            </p>
          )}
        </form>
        {cards.length > 0 && (
          <ul className="cat-network-list">
            {cards.map((card) => (
              <li key={card.id}>
                <span title={card.title}>{card.title}</span>
                <Action disabled={busy} onClick={() => void download(card)}>
                  下载到书架
                </Action>
              </li>
            ))}
          </ul>
        )}
      </NativeDialog>
    </>
  );
}
