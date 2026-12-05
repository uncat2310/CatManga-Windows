import { NativeDialog } from "../ui/Controls";

interface ShortcutsModalProps {
  open: boolean;
  onClose: () => void;
}

const SHORTCUT_GROUPS: { title: string; items: { keys: string; desc: string }[] }[] = [
  {
    title: "翻页与跳转",
    items: [
      { keys: "← / →", desc: "上一页 / 下一页（随日漫方向自动适配）" },
      { keys: "Space / PageDown", desc: "下一页" },
      { keys: "PageUp", desc: "上一页" },
      { keys: "Home / End", desc: "跳转到首页 / 末页" },
      { keys: "T", desc: "展开或收起页面缩略图" },
    ],
  },
  {
    title: "排版与缩放",
    items: [
      { keys: "D", desc: "切换阅读模式（单页 / 双页 / 条漫）" },
      { keys: "Shift + D", desc: "双页模式跨页偏移（修正跨页错位）" },
      { keys: "M", desc: "切换翻页方向（从左到右 / 从右到左）" },
      { keys: "+ / - 或 Ctrl + 滚轮", desc: "放大 / 缩小页面" },
      { keys: "双击画面", desc: "快速放大或复位 100%" },
      { keys: "按住左键拖动", desc: "放大后平移画面细节" },
      { keys: "0 / 1 / 2", desc: "适合页面 / 适合宽度 / 适合高度" },
    ],
  },
  {
    title: "界面与窗口",
    items: [
      { keys: "B 或点击画面中部", desc: "显示或收起阅读工具栏" },
      { keys: "F / F11", desc: "进入或退出全屏" },
      { keys: "Esc", desc: "退出全屏 / 恢复工具栏 / 返回书架" },
      { keys: "Ctrl + ,", desc: "打开设置面板" },
      { keys: "?", desc: "打开快捷键说明" },
    ],
  },
];

export function ShortcutsModal({ open, onClose }: ShortcutsModalProps) {
  return (
    <NativeDialog
      open={open}
      onClose={onClose}
      title="阅读器快捷键"
      titleId="reader-shortcuts-title"
    >
      <div className="grid gap-4">
        {SHORTCUT_GROUPS.map((group) => (
          <section key={group.title} className="grid gap-1.5">
            <h2 className="text-xs font-bold uppercase tracking-[0.12em] text-muted-foreground">
              {group.title}
            </h2>
            <div className="divide-y divide-border rounded-lg border border-border bg-background/50">
              {group.items.map((item) => (
                <div
                  key={item.keys}
                  className="flex items-center justify-between gap-4 px-3 py-2 text-[13px]"
                >
                  <span className="text-foreground">{item.desc}</span>
                  <kbd className="shrink-0 rounded-md border border-border bg-card px-2 py-0.5 font-mono text-xs text-muted-foreground">
                    {item.keys}
                  </kbd>
                </div>
              ))}
            </div>
          </section>
        ))}
      </div>
    </NativeDialog>
  );
}
