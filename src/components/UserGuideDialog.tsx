import { useEffect, useState, type ReactNode } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { isSymbolKey, shortcutRowsByGroup } from "@/lib/shortcuts";
import {
  BookOpen,
  Layers,
  ListTree,
  Keyboard,
  Users,
  Share2,
  Settings,
  MousePointer,
  MoveVertical,
  Undo2,
  Star,
  Link,
  RefreshCw,
  CheckCircle2,
  Clock,
  Moon,
  Tag,
  Search,
  SlidersHorizontal,
  Archive,
  Eye,
  Shield,
  TrendingUp,
  LayoutGrid,
  Github,
  MessageCircle,
  Download,
  CreditCard,
  ExternalLink,
  BarChart3,
  Mail,
  MoveRight,
  Lock,
  ArrowLeftRight,
  Briefcase,
} from "lucide-react";

interface UserGuideDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

interface Section {
  id: string;
  icon: React.ReactNode;
  label: string;
  content: React.ReactNode;
}

const StatusBadge = ({ color, label }: { color: string; label: string }) => (
  <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium ${color}`}>
    {label}
  </span>
);

const KbdKey = ({ children }: { children: React.ReactNode }) => (
  <kbd
    className={`px-1.5 py-0.5 rounded border bg-muted font-mono shadow-sm min-w-[24px] text-center inline-block ${
      typeof children === "string" && isSymbolKey(children) ? "text-sm leading-[15px]" : "text-[10px]"
    }`}
  >
    {children}
  </kbd>
);

const ShortcutRow = ({ keys, description }: { keys: string[]; description: string }) => (
  <div className="flex items-center justify-between py-1.5 border-b border-border/50 last:border-0">
    <span className="text-sm text-muted-foreground mr-2">{description}</span>
    <div className="flex items-center gap-1 shrink-0">
      {keys.map((k, i) => (
        <span key={i} className="flex items-center gap-1">
          {i > 0 && <span className="text-muted-foreground/50 text-xs">+</span>}
          <KbdKey>{k}</KbdKey>
        </span>
      ))}
    </div>
  </div>
);

const ActionRow = ({ action, how, labelWidth = "sm:w-36" }: { action: string; how: React.ReactNode; labelWidth?: string }) => (
  <div className="flex flex-col sm:flex-row gap-0.5 sm:gap-2 text-sm border-b border-border/40 pb-2 last:border-0">
    <span className={`font-medium text-foreground sm:shrink-0 ${labelWidth}`}>{action}</span>
    <span className="text-muted-foreground">{how}</span>
  </div>
);

const Tip = ({ children }: { children: React.ReactNode }) => (
  <div className="flex gap-2 p-3 rounded-lg bg-primary/5 border border-primary/10 text-sm text-muted-foreground">
    <Star className="w-4 h-4 text-primary shrink-0 mt-0.5" />
    <span>{children}</span>
  </div>
);

function buildSections(): Section[] {
  return [
    {
      id: "overview",
      icon: <BookOpen className="w-4 h-4" />,
      label: "Overview",
      content: (
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground leading-relaxed">
            <strong className="text-foreground">Agilefant²</strong> is a free, simple and powerful tool for list and
            work item management. It scales from the individual to the enterprise. Organise your work into nested
            lists, track item status, collaborate across organisations, and move fast with keyboard-first
            interactions.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {[
              {
                icon: <ListTree className="w-4 h-4 text-primary" />,
                title: "Trees",
                body: "Organise work into hierarchical trees shown in the left panel.",
              },
              {
                icon: <Layers className="w-4 h-4 text-primary" />,
                title: "Work Items",
                body: "Create and manage work items within any list node in the right panel.",
              },
              {
                icon: <Keyboard className="w-4 h-4 text-primary" />,
                title: "Keyboard-first",
                body: "Almost every action has a keyboard shortcut. Press ? to see the list.",
              },
              {
                icon: <Users className="w-4 h-4 text-primary" />,
                title: "Team Collaboration",
                body: "Assign team members to items, share trees across organisations.",
              },
            ].map((card) => (
              <div key={card.title} className="flex gap-3 p-3 rounded-lg border bg-card">
                <div className="mt-0.5 shrink-0">{card.icon}</div>
                <div>
                  <p className="text-sm font-medium">{card.title}</p>
                  <p className="text-xs text-muted-foreground mt-0.5">{card.body}</p>
                </div>
              </div>
            ))}
          </div>
          <Tip>
            New here? Start by creating a <strong>tree</strong> in the left panel, then add a{" "}
            <strong>work item</strong> by selecting a list node and pressing <KbdKey>Enter</KbdKey>.
          </Tip>
        </div>
      ),
    },
    {
      id: "backlogs",
      icon: <ListTree className="w-4 h-4" />,
      label: "Trees",
      content: (
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground leading-relaxed">
            The <strong className="text-foreground">left panel</strong> contains your trees — hierarchical
            containers that organise work. Each tree can have multiple nested list nodes.
          </p>
          <div className="space-y-2">
            {[
              { action: "Create a tree", how: 'Click the "+" button at the top of the left panel.' },
              {
                action: "Add a list node",
                how: "Select an existing node and press Shift+Enter, or hover the node row and click the + icon.",
              },
              {
                action: "Rename a node",
                how: "Double-click the node name to edit it in-place. Tree headers can also be renamed by double-clicking their name.",
              },
              {
                action: "Select a list",
                how: "Click anywhere on a list row to select it and load its work items in the right panel. Or, from the keyboard, use ↑ ↓ to step through the lists.",
              },
              {
                action: "Find a list by typing",
                how: "With a list selected and no item, type any part of another list's name: the best match is selected as you type — a name that starts with it first, then one with a word that does, then one that has it anywhere. Lists in folded branches are found too, and their branch opens. Once a name has begun, every key you type is part of it, digits and spaces included; Backspace takes back a letter without deleting the list, and taking back the last one returns to the list you started from. A pause of a second and a half, Esc, a click or any other key ends the name. Shift+O, Shift+U and Shift+L do not start a name — they keep their shortcuts.",
              },
              { action: "Delete a node", how: "Select the node and press Delete / Backspace." },
              {
                action: "Reorder nodes",
                how: "Drag and drop nodes within the tree to reorder them, or select a list (with no item selected) and press Shift+U to move it up or Shift+O to move it down among its siblings.",
              },
              { action: "Expand / collapse", how: "Click the expand arrow or press → to open a branch." },
            ].map((row) => (
              <ActionRow key={row.action} action={row.action} how={row.how} />
            ))}
          </div>
          <Tip>
            You can have multiple top-level trees. Use them to separate unrelated workstreams (e.g. "Product",
            "Engineering", "Marketing").
          </Tip>
        </div>
      ),
    },
    {
      id: "workitems",
      icon: <Layers className="w-4 h-4" />,
      label: "Work Items",
      content: (
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground leading-relaxed">
            The <strong className="text-foreground">right panel</strong> shows work items for the selected list.
            Items can be nested into child items for fine-grained breakdown.
          </p>
          <div className="space-y-2">
            {[
              {
                action: "New root item",
                how: "Select a list and press Enter, or click the + button in the panel header.",
              },
              {
                action: "New child item",
                how: "Select a parent item and press Shift+Enter, or click the + icon on the item row.",
              },
              {
                action: "Select an item",
                how: "Click anywhere on the item row to select it, or type the number the row shows: each digit selects at once, so 1 then 2 passes row 1 on the way to row 12. Backspace corrects the number while you type it. ↑ ↓ step to the next and previous item.",
              },
              { action: "Rename an item", how: "Double-click the item title to edit it directly in-place. A scrambled name cannot be renamed until it is unscrambled." },
              {
                action: "Scramble a name",
                how: "Scrambling is switched on for an organisation under Bells & Whistles; until it is, none of this is offered. Right-click an item and choose Scramble name (on mobile, open the attributes sheet and tap Scramble on the Name row). The name is replaced by Moomin words for everyone in the organisation, and a padlock marks the row. Select several items first to scramble them together.",
              },
              {
                action: "Scramble a list",
                how: "Right-click a list and choose Scramble list. Its name, the lists under it and every item in them are replaced by Moomin words for everyone, and a padlock marks the list. Whatever is put into a scrambled list afterwards — typed in, moved in, imported, by anyone — is scrambled as it arrives, and so is a new list made under it; those names too belong to the person who scrambled the list, so the one who added an item cannot read it back. Show real name and Unscramble list are in the same menu, for that person; unscrambling the list also brings back what was scrambled with it and has since been moved to another list. Should the menu offer Scramble what was added, something got in unscrambled — a whole list moved under this one, for instance — and that takes it in.",
              },
              {
                action: "Read a scrambled name",
                how: "Only the person who scrambled it can. Choose Show real name and enter your PIN: the name is shown to you and stays scrambled for everyone. Unscramble name puts it back for good.",
              },
              {
                action: "Toggle done",
                how: "Double-click (desktop) or double-tap (mobile) the empty space on an item row — anywhere that is not the title text — to toggle its status to Done.",
              },
              {
                action: "Delete item(s)",
                how: "Select item(s) and press Delete or Backspace, or click the trash icon on the row.",
              },
              {
                action: "Multi-select",
                how: "Shift+Click to select a range, or Ctrl+Click (Cmd+Click on Mac) to toggle individual items.",
              },
              { action: "Set story points", how: "Click the story-points value on the item row, or select item(s) and press + for one point more or − for one less (down to none) — on every selected item at once, as one undo step. When an item has children its points badge shows completed/total (e.g. 3/8) — the total rolls up from child items automatically. Offered where the organisation has points on and the tree has not turned them off." },
              { action: "Estimate a whole list", how: "Right-click a list in the tree and choose Set points…, or select the list with no item selected and press + or −, to give a release or a sprint an estimate before its work is broken into items. The list then counts as the larger of that estimate and what its contents add up to — in its own total, in its parents' roll-ups, and in its burnup, where the estimate becomes the target line and the contents a dashed scope line. Hover the list's points to see both numbers." },
              { action: "Rate an item", how: "Click a star on the item row to rate it one to five; click the star it already ends on to make it unrated again. Rating several selected items at once sets them all. A list can then be sorted by Rating ★ best first, which puts the unrated last — or, where deadlines are on too, by Deadline, then rating ★: what is due first, and of the things due the same day the best rated first. Offered only when the organisation has ratings on." },
              {
                action: "Paste items",
                how: "Copy a list of titles (one per line) then click the clipboard icon in the panel header to bulk-add.",
              },
              { action: "Add hyperlinks", how: "Press H or Ctrl/Cmd+K to open the hyperlinks dialog." },
              {
                action: "Sort the list",
                how: "Click the sort icon in the list header and choose Rank, Name A→Z, Name Z→A, Status or Team A→Z. Status puts the items in the order In progress, Pending, Blocked, Not started, Done; statuses of the list's own come between Blocked and Not started, or after Done if the list has them there. When you change the selected item's status and it moves to another place, it stays selected and the list scrolls to it. Only the top-level items are resorted; children stay in rank order. Any order other than Rank is a view: it is remembered for that list in this browser, changes nothing for anyone else, and the icon shows which order is on. To keep it, choose Save current order as rank (Ctrl+Z undoes it).",
              },
              {
                action: "Move items in a sorted list",
                how: "Moving a top-level item while the list is sorted by anything but Rank — by dragging, U, O, T, Shift+B or Rank to top — first asks whether to save the current order. Yes saves the order shown as rank, makes the move, and switches the list back to Rank. Children can always be moved without being asked.",
              },
              {
                action: "Set recurring",
                how: "Click the settings icon on the item row to open respawn settings and configure the schedule.",
              },
              {
                action: "Reparent item(s)",
                how: "Select item(s) and press R, or right-click and choose Reparent, to open the Move to Parent dialog. Search for a new parent item or choose \"Move to root (no parent)\".",
              },
              {
                action: "Move to list",
                how: "Select item(s) and press M, or right-click and choose Move to List, to move items to a different list within the same tree.",
              },
              {
                action: "Indent (make child)",
                how: "Select an item and press Tab to make it a child of the item directly above it.",
              },
              {
                action: "Outdent (elevate)",
                how: "Select an item and press Shift+Tab to move it up to its parent's level (becomes a sibling of its current parent).",
              },
              {
                action: "Duplicate item(s)",
                how: "Right-click any work item and choose Duplicate (or Duplicate on the mobile attributes sheet). Creates a deep copy including all child items, hyperlinks, labels, team assignments, financials, and respawn settings. The new copy is inserted directly below the original.",
              },
            ].map((row) => (
              <ActionRow key={row.action} action={row.action} how={row.how} />
            ))}
          </div>
          <div>
            <p className="text-sm font-medium mb-2">Item Statuses</p>
            <div className="flex flex-wrap gap-2">
              <StatusBadge color="bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-300" label="Not Started" />
              <StatusBadge
                color="bg-orange-100 text-orange-700 dark:bg-orange-900/40 dark:text-orange-300"
                label="In Progress"
              />
              <StatusBadge
                color="bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300"
                label="Pending"
              />
              <StatusBadge color="bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300" label="Blocked" />
              <StatusBadge color="bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-300" label="Done" />
            </div>
            <p className="text-xs text-muted-foreground mt-2">
              When a child item transitions away from <strong>Not Started</strong> (to In Progress, Pending,
              Blocked, or Done), any ancestor that is still <strong>Not Started</strong> is automatically
              promoted to <strong>In Progress</strong> (or the nearest equivalent intermediate status in
              that ancestor's list). Propagation walks up the full ancestry chain. If an intermediate
              ancestor belongs to a list without any intermediate statuses, it stays Not Started but
              the promotion continues upward to the next ancestor whose list supports one.
            </p>
          </div>
          <Tip>
            Select multiple items then press a status key (<KbdKey>D</KbdKey>, <KbdKey>I</KbdKey>, …) to bulk-update
            their status in one keystroke.
          </Tip>
          <div className="flex gap-3 p-3 rounded-lg border bg-card text-sm">
            <Lock className="w-4 h-4 text-primary shrink-0 mt-0.5" />
            <div>
              <p className="font-medium">The scramble PIN</p>
              <p className="text-xs text-muted-foreground mt-0.5">
                You choose a four-digit PIN the first time you scramble something in an organisation. After that,
                scrambling more names does not ask for it — only reading one back does. When you unscramble the last
                thing you scrambled the PIN is forgotten, and the next scramble asks for a new one. It cannot be recovered, and nobody
                else can read your scrambled names, not even an owner.
              </p>
            </div>
          </div>
        </div>
      ),
    },
    {
      id: "keyboard",
      icon: <Keyboard className="w-4 h-4" />,
      label: "Keyboard Shortcuts",
      content: (
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">
            Agilefant² is designed to be controlled entirely from the keyboard. Shortcuts only fire when no text input
            is focused.
          </p>
          <Tip>
            What a key does depends on what is selected. With <strong>items</strong> selected, the letters are
            their shortcuts — status, move, reparent and so on. With a <strong>list</strong> selected and no item,
            letters type a list's name to find it (only <KbdKey>Shift</KbdKey>+<KbdKey>O</KbdKey>,{" "}
            <KbdKey>Shift</KbdKey>+<KbdKey>U</KbdKey> and <KbdKey>Shift</KbdKey>+<KbdKey>L</KbdKey> keep their
            shortcuts), and digits type a row's number to select that item. While a name is being typed every key
            belongs to it; press <KbdKey>Esc</KbdKey> or pause briefly before using a shortcut.
          </Tip>
          {/* From the shortcuts themselves (lib/shortcuts.ts), so the guide says what the keys do. */}
          {shortcutRowsByGroup().map(({ group, rows }) => (
            <div key={group} className="space-y-1">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-2">{group}</p>
              {rows.map((row, i) => (
                <ShortcutRow key={i} keys={row.keys} description={row.description} />
              ))}
            </div>
          ))}
        </div>
      ),
    },
    {
      id: "boardview",
      icon: <LayoutGrid className="w-4 h-4" />,
      label: "Board View",
      content: (
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground leading-relaxed">
            The <strong className="text-foreground">Board View</strong> shows leaf (non-parent) work items as
            cards grouped by status columns. Each status is a column — they are one and the same. Only items
            without children appear on the board; parent items remain visible only in the list view.
          </p>
          <div className="space-y-2">
            {[
              {
                action: "Enable Board View",
                how: 'A superuser opens Settings and toggles the "Boards" switch on. Once enabled, a List / Board toggle appears in the work items panel toolbar. The setting is per-organisation.',
              },
              {
                action: "Switch to Board",
                how: 'Click "Board" in the List / Board toggle in the work items panel header. Your choice is remembered per list and shared with everyone viewing that list.',
              },
              {
                action: "Switch back to List",
                how: 'Click "List" in the same toggle, or right-click any board card and choose "View in list" to switch and select that item.',
              },
              {
                action: "Change item status",
                how: (
                  <>
                    Drag a card from one column to another to change its status instantly, or right-click the
                    card and choose <strong>Status</strong> → pick a status.
                  </>
                ),
              },
              {
                action: "Add item to a column",
                how: 'Click the "+" button in any column header to add a new item directly with that status. You can also press Enter with a card selected to add an item after it.',
              },
              {
                action: "Reorder within a column",
                how: "Drag a card up or down within a column to reorder it. Glowing drop zones appear between cards during dragging.",
              },
              {
                action: "Board cards show",
                how: "Each card shows the item title, a left-side status color accent bar, story points (if enabled), assigned labels, team badges, and a snooze indicator when snoozed. Right-click any card for the full context menu — Status, Rename, Duplicate, Move, Reparent, Labels, Teams, Time Log, Snooze, Respawn, Hyperlinks, and more.",
              },
              {
                action: "Add a column",
                how: 'Click the "+ Add Column" button at the right end of the board. A new column is also a new status — give it a name and it appears immediately. Use the custom color picker or presets in the column context menu.',
              },
              {
                action: "Rename a column",
                how: "Double-click the column header label to edit it inline, or right-click the header and choose Rename.",
              },
              {
                action: "Recolor a column",
                how: "Right-click the column header and choose Colour. Pick from 10 presets or use the custom color picker at the bottom.",
              },
              {
                action: "Reorder columns",
                how: "Drag a column header by its grip handle to reorder columns left or right. Drop indicators (glowing bars) appear on either side of the target column.",
              },
              {
                action: "Remove a column",
                how: "Right-click the column header and choose Remove column. Items in that status are reassigned to Not Started. Pinned columns (Not Started and Done) cannot be removed.",
              },
              {
                action: "Arrow-key navigation",
                how: "Use ← → to move between columns, ↑ ↓ to move up and down within a column. The selected card scrolls into view automatically.",
              },
            ].map((row) => (
              <ActionRow key={row.action} action={row.action} how={row.how} labelWidth="sm:w-40" />
            ))}
          </div>
          <Tip>
            Board view is ideal for kanban-style workflows — drag an item from "Not Started" to "In Progress"
            to "Done" as it moves through your pipeline. Columns and statuses are the same thing, so adding a
            column also creates a new status available everywhere in that tree.
          </Tip>
        </div>
      ),
    },
    {
      id: "dragdrop",
      icon: <MousePointer className="w-4 h-4" />,
      label: "Drag & Drop",
      content: (
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground leading-relaxed">
            Drag and drop lets you restructure your lists and work items without leaving the mouse.
          </p>
          <div className="space-y-3">
            {[
              {
                icon: <MoveVertical className="w-4 h-4 text-primary" />,
                title: "Reorder work items",
                body: "Grab any work item row and drag it up or down to reorder within the same list.",
              },
              {
                icon: <ListTree className="w-4 h-4 text-primary" />,
                title: "Reorder list nodes",
                body: "Drag list nodes in the left panel to reorder siblings, change hierarchy, or move them to another tree. Ctrl/Cmd-click to select several lists, then drag any one of them to move them all together.",
              },
              {
                icon: <Share2 className="w-4 h-4 text-primary" />,
                title: "Reparent by dropping on an item",
                body: "Drag a work item and drop it directly onto another work item to make it a child of that item.",
              },
              {
                icon: <Share2 className="w-4 h-4 text-primary" />,
                title: "Move items across trees",
                body: "Drag a work item from one tree and drop it onto a node in a different tree. A prompt will ask whether to Move or Mirror the item.",
              },
              {
                icon: <Share2 className="w-4 h-4 text-primary" />,
                title: "Move to root",
                body: "Drag a work item and drop it onto a list node (in the left panel) to move it to root level in that list.",
              },
            ].map((card) => (
              <div key={card.title} className="flex gap-3 p-3 rounded-lg border bg-card">
                <div className="mt-0.5 shrink-0">{card.icon}</div>
                <div>
                  <p className="text-sm font-medium">{card.title}</p>
                  <p className="text-xs text-muted-foreground mt-0.5">{card.body}</p>
                </div>
              </div>
            ))}
          </div>
          <Tip>
            On mobile, press and hold an item briefly to start dragging it. Long-press any item to move it to the top of
            its list. Swipe left to deselect, swipe right to expand the selected branch.
          </Tip>
        </div>
      ),
    },
    {
      id: "team",
      icon: <Users className="w-4 h-4" />,
      label: "Team & Orgs",
      content: (
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground leading-relaxed">
            Agilefant² is multi-tenant. Each <strong className="text-foreground">organisation</strong> has its own
            trees, work items, and team members. You can belong to multiple organisations.
          </p>
          <div className="space-y-2">
            {[
              {
                action: "Switch organisation",
                how: "Click the organisation name next to the logo to open the switcher.",
              },
              { action: "Create organisation", how: 'Open the org switcher and choose "New Organisation".' },
              { action: "Invite team members", how: "Go to Settings → Team and use the invite field." },
              {
                action: "Assign item to member",
                how: "Click the avatar slot on a work item row to pick a team member.",
              },
              { action: "Manage roles", how: "Owners can manage member roles from the Team Settings page." },
            ].map((row) => (
              <ActionRow key={row.action} action={row.action} how={row.how} labelWidth="sm:w-44" />
            ))}
          </div>
          <Tip>Team members must accept an invitation before they appear as assignable in your workspace.</Tip>
        </div>
      ),
    },
    {
      id: "sharing",
      icon: <Share2 className="w-4 h-4" />,
      label: "Sharing",
      content: (
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground leading-relaxed">
            Trees can be shared with other organisations so multiple teams can view and work with the same
            structure.
          </p>
          <div className="space-y-2">
            {[
              {
                action: "Share a tree",
                how: "Hover the tree header in the left panel to reveal the share icon (↗), then enter the other organisation's slug. You need not belong to it: its owners and admins find the slug in Organization Settings, under its name. Only owners and admins of the organisation that owns the tree can share it.",
              },
              {
                action: "Mirror work items",
                how: "When drag-dropping across trees, choose Mirror to keep the item visible in both views.",
              },
              {
                action: "Revoke access",
                how: "Return to the Share dialog and remove the organisation from the list. Choose whether it keeps a copy of the tree's lists and items, or keeps nothing — for a share made by mistake.",
              },
              {
                action: "Remove a tree shared with you",
                how: "Owners and admins of the organisation a tree was shared with can remove it too: open the tree's Share dialog and remove your organisation. Keep a copy of its lists and items as your own, with their deadlines, dates, ratings and links and the time your organisation logged on them, or remove it without one. The organisation that shared it keeps the tree.",
              },
              {
                action: "Publish a public link",
                how: "Right-click a list and choose Public link… (on mobile, open its attributes sheet and tap Public link). For a whole tree, open the tree's Share dialog — the public link sits below organisation sharing. Anyone with the link can view it without signing in, and with nothing published yet, Enter creates the link. Public links are off unless an owner or admin turns on Public links in organisation settings; turning them off again stops every existing link working, without deleting any.",
              },
              {
                action: "Choose what a link shows",
                how: "Tick or untick statuses, descriptions, points, teams, labels, links and logged time in the link dialog. Everything is shown by default; points, labels and time are offered only when the organisation has those features on. Titles and the structure are always shown.",
              },
              {
                action: "See what is published",
                how: "A globe marks a published list in the left panel, and a tree header carries one with a count when anything inside it is published. The markers update as soon as anyone publishes or stops.",
              },
              {
                action: "Stop publishing",
                how: "Stop publishing in the same dialog. The link stops working immediately, and publishing again mints a new one — so an old link that has spread stays dead.",
              },
            ].map((row) => (
              <ActionRow key={row.action} action={row.action} how={row.how} />
            ))}
          </div>
          <div className="flex gap-3 p-3 rounded-lg border bg-card text-sm">
            <Link className="w-4 h-4 text-primary shrink-0 mt-0.5" />
            <div>
              <p className="font-medium">Hyperlinks on work items</p>
              <p className="text-xs text-muted-foreground mt-0.5">
                Attach external URLs (tickets, docs, PRs) to any work item with the <strong>H</strong> shortcut or the
                link icon on the row. Links open in a new tab.
              </p>
            </div>
          </div>
        </div>
      ),
    },
    {
      id: "timelogging",
      icon: <Clock className="w-4 h-4" />,
      label: "Time Logging",
      content: (
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground leading-relaxed">
            <strong className="text-foreground">Time logging</strong> lets team members record time spent on work items.
            The feature is off by default and must be enabled by a superuser in{" "}
            <strong className="text-foreground">Settings → Time Logging</strong>.
          </p>
          <div className="space-y-2">
            {[
              {
                action: "Enable time logging",
                how: "A superuser opens Settings and toggles the Time Logging switch on. The setting is per-organisation.",
              },
              {
                action: "Log time on an item",
                how: "Hover a work item row and click the clock icon (🕐) to open the Time Log dialog, then enter duration, date, and an optional note.",
              },
              {
                action: "Duration format",
                how: 'A whole number is minutes ("45"), a decimal is hours ("1.5" or "1,5" is 1h 30m), and "30m", "1h" or "1h 30m" say it outright. The field shows how it read what you typed before you save.',
              },
              {
                action: "View logged time",
                how: "Open the Time Log dialog on any item to see all entries, their dates, durations, notes, and who logged them.",
              },
              {
                action: "See who spent time on what",
                how: "Click Logged time in the header (in the ⋮ menu on a phone), or press Shift+L. It opens on this month, totalled by person and then by work item; change the period, pick one person, or group by list, tree or date instead. Export the result as CSV.",
              },
              {
                action: "Delete an entry",
                how: "Hover an entry you created and click the trash icon. Only the person who logged the entry can delete it.",
              },
            ].map((row) => (
              <ActionRow key={row.action} action={row.action} how={row.how} labelWidth="sm:w-44" />
            ))}
          </div>
          <Tip>Time entries are synced in real time — your teammates will see logged time as soon as it is saved.</Tip>
          <div className="pt-3 border-t">
            <p className="text-sm font-medium mb-2">Transfer Time Entries</p>
            <div className="space-y-2">
              {[
                {
                  action: "Move time to another item",
                  how: "Right-click a work item with time entries and choose \"Transfer time entries…\" to open the Move Time dialog. Search for a target list or work item, select it, and click Transfer. All selected time entries are reassigned to the new target.",
                },
                {
                  action: "When it's useful",
                  how: "Use this when you've logged time on the wrong item, or when a work item is split into smaller tasks and the time needs to follow the new structure.",
                },
              ].map((row) => (
                <ActionRow key={row.action} action={row.action} how={row.how} labelWidth="sm:w-44" />
              ))}
            </div>
          </div>
        </div>
      ),
    },
    {
      id: "timesheet",
      icon: <Download className="w-4 h-4" />,
      label: "Timesheet Browser",
      content: (
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground leading-relaxed">
            The <strong className="text-foreground">Timesheet Browser</strong> lets you view, filter, group, and
            export all time entries across the organisation. Open it from{" "}
            <strong className="text-foreground">Settings → Time Logging → Browse</strong> (only visible when
            time logging is enabled).
          </p>
          <div className="space-y-2">
            {[
              {
                action: "Open the browser",
                how: "Go to Settings, enable Time Logging, then click the Browse button that appears below the toggle.",
              },
              {
                action: "Filter entries",
                how: "Use the period presets (Today, This Week, This Month, All Time) or set custom From / To dates. Filter by user with the User dropdown.",
              },
              {
                action: "Entries tab",
                how: "Lists every time entry in a scrollable table showing duration, date, user, work item/list, and note. Click any row you own to edit the duration, date, or note inline. Press Enter to save, Escape to cancel.",
              },
              {
                action: "Summary tab",
                how: "Group entries hierarchically by any combination of Tree, List, Work Item, Person, and Date. Click dimension pills to toggle them — the numbered badges show nesting order. Expand/collapse group rows to drill down.",
              },
              {
                action: "Export as CSV",
                how: "Click the Export CSV button to download the currently filtered entries as a UTF-8 CSV file with columns for Date, User, Work Item / List, Duration (minutes), Duration (formatted), and Note.",
              },
              {
                action: "Delete an entry",
                how: "Hover any row you own and click the trash icon. Only the person who logged the entry can delete it.",
              },
            ].map((row) => (
              <ActionRow key={row.action} action={row.action} how={row.how} labelWidth="sm:w-40" />
            ))}
          </div>
          <Tip>
            Use the Summary tab with "Person" and "Date" groups to quickly see who logged what each day — great
            for sprint retrospectives and client billing.
          </Tip>
        </div>
      ),
    },
    {
      id: "snooze",
      icon: <Moon className="w-4 h-4" />,
      label: "Snooze",
      content: (
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground leading-relaxed">
            <strong className="text-foreground">Snooze</strong> temporarily hides a work item until a future date and
            time. Snoozed items disappear from the list view and automatically reappear when the snooze expires.
            Snoozes are per-user — your teammates see items at all times.
          </p>
          <div className="space-y-2">
            {[
              {
                action: "Snooze an item",
                how: "Right-click the item row to open the context menu, hover Snooze, then pick a quick option or choose \"More options\u2026\" to open the full snooze dialog.",
              },
              {
                action: "Quick options",
                how: "Later Today (3 hrs), Tomorrow Morning (7 AM), This Weekend (Sat 7 AM), Next Week (Mon 7 AM), One Week from Now (7 days), Next Month, Next Year.",
              },
              {
                action: "Custom date / time",
                how: "Open \"More options\u2026\" from the context menu or click \"Snooze\" on an item to open the dialog, then use the date-time picker and click \"Snooze until selected time\".",
              },
              {
                action: "Unsnooze early",
                how: "Click the snooze indicator (moon badge) shown on the item row, or right-click the item and choose Unsnooze.",
              },
              {
                action: "Unsnooze All",
                how: "When there are snoozed items in the current list a bell-off badge appears in the work items panel header showing the count. Click it to instantly wake all snoozed items in that list.",
              },
              {
                action: "Automatic wake-up",
                how: "When the snooze time passes the item reappears automatically without any action needed.",
              },
            ].map((row) => (
              <ActionRow key={row.action} action={row.action} how={row.how} labelWidth="sm:w-40" />
            ))}
          </div>
          <Tip>
            Snooze is useful for items you cannot act on right now but don't want to lose — for example, items blocked
            by an external dependency that resolves next week.
          </Tip>
        </div>
      ),
    },
    {
      id: "labels",
      icon: <Tag className="w-4 h-4" />,
      label: "Labels",
      content: (
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground leading-relaxed">
            <strong className="text-foreground">Labels</strong> let you tag work items with colored badges for
            categorization and filtering. The feature is off by default and must be enabled by a superuser in{" "}
            <strong className="text-foreground">Settings → Labels</strong>.
          </p>
          <div className="space-y-2">
            {[
              {
                action: "Enable labels",
                how: "A superuser opens Settings and toggles the Labels switch on. The setting is per-organisation.",
              },
              {
                action: "Create a label",
                how: "Go to Settings → Labels and click Add, or right-click any work item → Labels → New label to create one on the fly.",
              },
              {
                action: "Edit / delete a label",
                how: "In Settings → Labels, click the pencil icon to rename or recolor a label, or the trash icon to remove it. You can also delete a label from the right-click context menu → Labels by clicking the trash icon next to any label.",
              },
              {
                action: "Assign a label",
                how: "Right-click any work item and choose Labels, then click the label to toggle it on the item. On mobile, open the attributes sheet and tap the Labels row.",
              },
              {
                action: "Bulk assign",
                how: "Select multiple items, then right-click and choose Labels. Each label shows how many selected items already have it.",
              },
              {
                action: "Filter by label",
                how: "When labels are enabled a chip bar appears above the work item list. Click a label chip to filter the list to only items with that label (ancestors are shown for context).",
              },
              {
                action: "Clear label filter",
                how: "Click the × button at the right of the chip bar, or click the active chip again to deselect it.",
              },
            ].map((row) => (
              <ActionRow key={row.action} action={row.action} how={row.how} labelWidth="sm:w-40" />
            ))}
          </div>
          <Tip>
            Label chips in the filter bar are only shown for labels that appear on at least one item in the currently
            selected list, keeping the bar compact.
          </Tip>
        </div>
      ),
    },
    {
      id: "search",
      icon: <Search className="w-4 h-4" />,
      label: "Search",
      content: (
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground leading-relaxed">
            The <strong className="text-foreground">search bar</strong> above the list finds work
            items and lists across all trees in your organisation. Results are shown in the right panel with full
            context so you can navigate directly to any item.
          </p>
          <div className="space-y-2">
            {[
              {
                action: "Open search",
                how: 'Click inside the search bar above the list, or press "/" from anywhere (when no text input is focused) to jump to it and see the filters you can use.',
              },
              {
                action: "Find items",
                how: "Type words from the item. Every word has to be found, in any order: \"jira release\" finds \"Release notes for Jira\". Capitals and accents do not matter (\"tyopaikka\" finds \"työpaikka\"), and a word of four letters or more is found in a name with a letter wrong, missing, extra or swapped.",
              },
              {
                action: "Where it looks",
                how: "Names first, then Jira keys, labels, descriptions and links. A result found anywhere but its name says where, with the text around the match.",
              },
              {
                action: "Best matches first",
                how: "An item named exactly what you typed comes first, then names starting with it, then the rest. Open items come before done ones, and items changed today, this week or this month get a lift; among equally good matches the most recently changed comes first. Fifty results are shown at a time; Show more lists the next fifty.",
              },
              {
                action: "Sort the results",
                how: "The sort button beside Search results orders them by best match, by status (In progress, Pending, Blocked, Not started, Done), by deadline, soonest first, or by created date, newest or oldest first; deadline and created date where your organization uses them. Sorted by created date, each result shows its date. The choice stays for every search in this browser, and the label and team filter results take it too (by name when nothing else is chosen).",
              },
              {
                action: "Show only leaf items",
                how: "The leaf button beside Search results leaves only the items that have no child items, and hides lists found by name. It works on the label and team filter results too, and stays on until you click it again or reload the page.",
              },
              {
                action: "Edit several results at once",
                how: "Tick results with the box at the start of each, Ctrl-click (⌘-click on a Mac) to pick one more and Shift-click to pick a run, or choose Select all above the results. Edit selected…, or right-clicking a picked result, opens the item menu for all of them: status, deadline, labels, teams, snooze, duplicate, delete, and moving and reparenting while they are all in one tree. Status offers only the statuses all their lists have. The label and team filter results work the same way.",
              },
              {
                action: "Keyboard",
                how: "Up and Down move through the results, Enter opens the chosen one (or the first), and Escape clears the search.",
              },
              {
                action: "Commands",
                how: 'Press or type "/" for the list of commands, which filter the items; Tab completes the first. "/due today", "/due this week", "/overdue", "/open", "/done", "/label name", "/team name", "/rated 4+" (or "/rated 4" for exactly 4), "/status name" (the start of the status name the item’s list uses: "/status in progress", "/status blocked") and "/scrambled". Commands combine with each other and with words: "/open /label urgent api". Put a label or team name with spaces in quotes: /label "very urgent".',
              },
              {
                action: "Find what is scrambled",
                how: 'Type "/scrambled" to list every item whose name is scrambled, in any tree — a scrambled item cannot be found by the name it had.',
              },
              {
                action: "Result context",
                how: "Each result shows the matching title with the words found highlighted, the tree and full list hierarchy path, and any parent work item ancestors — so you can tell apart items with the same name.",
              },
              {
                action: "Navigate to an item",
                how: "Click a search result to navigate directly to it: the left panel expands to the correct list, the right panel opens and selects the matching item.",
              },
              {
                action: "Clear search",
                how: 'Press Escape, click the × button in the search bar, or click a result — the search field clears and the normal list view returns.',
              },
            ].map((row) => (
              <ActionRow key={row.action} action={row.action} how={row.how} labelWidth="sm:w-40" />
            ))}
          </div>
          <Tip>
            Search is scoped to the current organisation. Switching organisations clears the search.
          </Tip>
        </div>
      ),
    },
    {
      id: "statuses",
      icon: <SlidersHorizontal className="w-4 h-4" />,
      label: "Custom Statuses",
      content: (
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground leading-relaxed">
            <strong className="text-foreground">Custom statuses</strong> let each tree define its own set of
            colored work item statuses, replacing the default Not Started / In Progress / Pending / Blocked / Done
            labels with names and colors that match your team's workflow. The feature is enabled by a superuser in{" "}
            <strong className="text-foreground">Settings → Custom Statuses</strong>.
          </p>
          <div className="space-y-2">
            {[
              {
                action: "Enable",
                how: "A superuser opens Settings and toggles the \"Enable per-tree statuses\" switch on. A gear (⚙) icon will then appear on each tree header.",
              },
              {
                action: "Open the editor",
                how: "Hover a tree header in the left panel and click the ⚙ gear icon to open the Statuses dialog for that tree.",
              },
              {
                action: "Add a status",
                how: "Pick a color with the color picker, type a name, and press Enter or click Add.",
              },
              {
                action: "Edit a status",
                how: "Click the color swatch to change the color, or click the name field and type a new label.",
              },
              {
                action: "Reorder statuses",
                how: "Use the ↑ / ↓ arrow buttons to move a status up or down in the list.",
              },
              {
                action: "Delete a status",
                how: "Click the trash icon on the status row. At least one status must remain in the tree.",
              },
              {
                action: "Locked statuses",
                how: '"Not Started" and "Done" are locked (marked with a lock icon). Their label can be renamed but their color cannot be changed and they cannot be removed — every list must have at least these two.',
              },
            ].map((row) => (
              <ActionRow key={row.action} action={row.action} how={row.how} labelWidth="sm:w-40" />
            ))}
          </div>
          <Tip>
            Custom statuses are per-tree and visible to everyone with access to that tree. Changes take effect
            immediately without a page reload.
          </Tip>
        </div>
      ),
    },
    {
      id: "backups",
      icon: <Archive className="w-4 h-4" />,
      label: "Backups",
      content: (
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground leading-relaxed">
            Agilefant² takes an <strong className="text-foreground">automatic snapshot</strong> of your entire
            organisation each night it has changed, while someone has opened or changed it in the past week, and keeps
            the snapshots for 14 days; the newest is always kept. You can also create manual backups at any time and
            restore from any snapshot — either the whole org, selected trees, or individual lists.
          </p>
          <div className="space-y-2">
            {[
              {
                action: "Open Backups",
                how: "Go to Settings → Team and scroll to the Backups & Restore card.",
              },
              {
                action: "Create a manual backup",
                how: 'Click "Backup now". A snapshot is created immediately and appears in the list.',
              },
              {
                action: "Restore from a snapshot",
                how: 'Click the "Restore" button on any backup row to open the Restore dialog.',
              },
              {
                action: "Restore scope",
                how: "Choose Everything in the snapshot to restore the whole org, Selected trees to pick one or more trees, or Selected lists to restore individual list nodes.",
              },
              {
                action: "Restore mode",
                how: "Restores run as a merge: items present in the snapshot are brought back to their saved state, while items that exist today but were absent from the snapshot are left untouched.",
              },
              {
                action: "Delete a backup",
                how: "Click the trash icon on a backup row. Automatic backups can also be deleted manually if storage is a concern.",
              },
            ].map((row) => (
              <ActionRow key={row.action} action={row.action} how={row.how} labelWidth="sm:w-40" />
            ))}
          </div>
          <Tip>
            Restore is non-destructive by default — it merges the snapshot back in rather than wiping your current
            data. Use "Everything in the snapshot" only when you want a full rollback.
          </Tip>
        </div>
      ),
    },
    {
      id: "financials",
      icon: <TrendingUp className="w-4 h-4" />,
      label: "Savings & Income",
      content: (
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground leading-relaxed">
            <strong className="text-foreground">Savings &amp; Income</strong> lets you attach monthly financial
            projections to work items and track how actuals compare to your plan. The feature is off by default and must
            be enabled by a superuser in{" "}
            <strong className="text-foreground">Settings → Savings &amp; Income</strong>.
          </p>
          <div className="space-y-2">
            {[
              {
                action: "Enable the feature",
                how: "A superuser opens Settings and toggles the \"Enable savings & income\" switch on. The setting is per-organisation.",
              },
              {
                action: "Open the dialog",
                how: "Right-click any work item and choose \"Savings & Income\" from the context menu to open the financial entry dialog.",
              },
              {
                action: "Plan rows",
                how: "Enter projected savings and income month-by-month for the selected year. Plan values are always editable for any month.",
              },
              {
                action: "Actual rows",
                how: "Record realised amounts. Actual cells are editable only for months that have already ended — current and future month cells are disabled with a tooltip explaining why.",
              },
              {
                action: "Pre-populated actuals",
                how: "When you open the dialog, past-month Actual cells are pre-filled from the corresponding Plan values if no actual has been entered yet, eliminating the need to manually copy Plan values to Actual fields.",
              },
              {
                action: "Year total",
                how: "Type a total in the Year column and press Enter (or tab away) to distribute it evenly across the year. For Plan rows it spreads across all 12 months; for Actual rows it spreads only across past months. The column is disabled for Actual rows when the selected year has no past months yet.",
              },
              {
                action: "Navigate years",
                how: "Use the ← / → arrows at the top of the dialog to switch between years. Click Today to jump back to the current year.",
              },
              {
                action: "Currency",
                how: "Each entry has its own currency. Changing the currency in the dialog converts all four maps (Savings Plan, Savings Actual, Income Plan, Income Actual) using daily ECB rates. Totals shown elsewhere in the app convert to your chosen display currency automatically.",
              },
              {
                action: "Save / Clear",
                how: "Click Save to persist all four maps. \"Clear all\" removes the entire financial entry for the item.",
              },
            ].map((row) => (
              <ActionRow key={row.action} action={row.action} how={row.how} labelWidth="sm:w-44" />
            ))}
          </div>
          <div className="flex gap-3 p-3 rounded-lg border bg-card text-sm">
            <TrendingUp className="w-4 h-4 text-primary shrink-0 mt-0.5" />
            <div>
              <p className="font-medium">Cumulative Flow Chart</p>
              <p className="text-xs text-muted-foreground mt-0.5">
                Click the chart icon on any tree header to open the Cumulative Flow Chart. It overlays{" "}
                <strong>Plan</strong> (dashed, translucent) and <strong>Actual</strong> (solid) series side-by-side so
                you can spot variances at a glance. A vertical <strong>today</strong> reference line marks the boundary
                between realised and projected months. Use the Group&nbsp;By selector to view financials broken down by
                type (savings vs income), by work item, by item status, or by list.
              </p>
            </div>
          </div>
          <Tip>
            Actual data is sourced from past months only — the chart never shows actuals for the current or future months
            so your projections and reality remain clearly separated.
          </Tip>
        </div>
      ),
    },
    {
      id: "advanced",
      icon: <Settings className="w-4 h-4" />,
      label: "Advanced",
      content: (
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground leading-relaxed">
            Agilefant² includes several power-user features for reliability and productivity.
          </p>
          <div className="space-y-3">
            {[
              {
                icon: <Undo2 className="w-4 h-4 text-primary" />,
                title: "Undo / Redo",
                body: "Every action is recorded. Use Ctrl+Z / Ctrl+Y (or the header buttons) to travel through history.",
              },
              {
                icon: <RefreshCw className="w-4 h-4 text-primary" />,
                title: "Recurring (Respawn) Items",
                body: "Mark a work item as recurring and configure its schedule. When it is marked Done it will automatically re-appear for the next cycle.",
              },
              {
                icon: <CheckCircle2 className="w-4 h-4 text-primary" />,
                title: "Data Integrity",
                body: 'Team Settings → Data Integrity. "Check Data" runs automated integrity checks and copies the report to your clipboard.',
              },
              {
                icon: <Settings className="w-4 h-4 text-primary" />,
                title: "Cleanse Data",
                body: 'Beside it, "Cleanse Data" removes orphaned records that no longer belong to any tree or list.',
              },
              {
                icon: <CheckCircle2 className="w-4 h-4 text-primary" />,
                title: "Run Tests",
                body: 'And "Run Tests" runs structured pass/fail integrity tests, copying the full report to your clipboard.',
              },
              {
                icon: <Eye className="w-4 h-4 text-primary" />,
                title: "Role Simulator (superusers only)",
                body: 'Click the role-switcher pyramid icon in the header to simulate Owner, Admin, or Member. The UI hides superuser-only controls so you see exactly what your team members see. Click again and select "Superuser (real)" to restore your full permissions.',
              },
              {
                icon: <Shield className="w-4 h-4 text-primary" />,
                title: "Manager Screen (superusers only)",
                body: "Open from the org switcher → Manager Screen. Browse every organisation, user, and team across the platform, jump straight into any org, review per-org billing plans, and see an Actions column showing how many tracked changes each organisation has accumulated — a quick health/activity signal.",
              },
            ].map((card) => (
              <div key={card.title} className="flex gap-3 p-3 rounded-lg border bg-card">
                <div className="mt-0.5 shrink-0">{card.icon}</div>
                <div>
                  <p className="text-sm font-medium">{card.title}</p>
                  <p className="text-xs text-muted-foreground mt-0.5">{card.body}</p>
                </div>
              </div>
            ))}
          </div>
          <Tip>
            Use <strong>Export data</strong> to copy the current data snapshot to the clipboard, or{" "}
            <strong>Export history</strong> to copy a CSV of all recorded changes.
          </Tip>
        </div>
      ),
    },
    {
      id: "jira",
      icon: <ArrowLeftRight className="w-4 h-4" />,
      label: "Jira Integration",
      content: (
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground leading-relaxed">
            Keep <strong className="text-foreground">Jira Cloud spaces and Agilefant lists</strong> in step, both
            ways: names, descriptions, statuses, points, web links and the hierarchy, with each item's Jira key and
            type shown after its name. An organisation can sync several spaces, each with a list of its own, from{" "}
            <strong className="text-foreground">Settings → Bells & Whistles → Jira</strong>.
          </p>
          <div className="space-y-2">
            <ActionRow action="Connect a space" how="An owner or admin enters the Jira address and the API token owner's Atlassian email, chooses Choose spaces, picks a tree for a space and chooses its Sync now. The space gets a new list named after it." labelWidth="sm:w-40" />
            <ActionRow action="Send a list to Jira" how="Right-click a list that is not synced yet and choose Sync with Jira… A new Jira space is made for it and its items are sent there." labelWidth="sm:w-40" />
            <ActionRow action="Sync now" how="Sync now on the Jira card, or Sync Jira in the header (on a phone, in its ⋮ menu), goes through every space both ways and reports what changed. Otherwise changes travel on their own within seconds." labelWidth="sm:w-40" />
            <ActionRow action="Stop one item" how="Right-click a synced item and choose Stop syncing with Jira; Resume syncing with Jira brings it back in step." labelWidth="sm:w-40" />
          </div>
          <FullGuideLink href="/user-guide/jira">Read the full Jira integration guide</FullGuideLink>
        </div>
      ),
    },
    {
      id: "github",
      icon: <Github className="w-4 h-4" />,
      label: "GitHub Integration",
      content: (
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground leading-relaxed">
            Connect <strong className="text-foreground">GitHub repositories</strong> so every merged pull request
            automatically creates a "Done" work item at the top of your chosen list. Configure webhooks per
            repository from{" "}
            <strong className="text-foreground">Settings → Bells & Whistles → GitHub repositories</strong>.
          </p>
          <div className="space-y-2">
            {[
              {
                action: "Add a repository",
                how: "Enter the repo in owner/name format (e.g. acme/website) and click Add. A unique webhook secret is generated automatically.",
              },
              {
                action: "Configure the webhook",
                how: "In your GitHub repo settings, add a webhook with the Payload URL and Secret shown in the integration card. Set Content type to application/json and select the Pull requests event.",
              },
              {
                action: "Add target lists",
                how: "For each integration, pick a tree and list node as a target. You can add multiple targets per repo — each merged PR creates a Done item in every target.",
              },
              {
                action: "Enable / disable",
                how: "Toggle the switch next to any integration to pause or resume PR processing without deleting the configuration.",
              },
              {
                action: "Rotate secret",
                how: "Click the refresh icon to generate a new webhook secret. Update the secret in your GitHub repo settings to match.",
              },
              {
                action: "Remove a target or integration",
                how: "Click the trash icon on a target row or on the full integration card to remove it.",
              },
            ].map((row) => (
              <ActionRow key={row.action} action={row.action} how={row.how} labelWidth="sm:w-40" />
            ))}
          </div>
          <Tip>
            The created work item's title includes the PR number and title (e.g. "#42 Fix login bug"), so you
            always know which PR triggered it. The item also gets a hyperlink back to the merged PR.
          </Tip>
        </div>
      ),
    },
    {
      id: "whatsapp",
      icon: <MessageCircle className="w-4 h-4" />,
      label: "WhatsApp Integration",
      content: (
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground leading-relaxed">
            Connect a <strong className="text-foreground">WhatsApp chat</strong> via a bridge such as{" "}
            <em>whapi.cloud</em> so every text message creates an "In Progress" work item in your chosen
            list. Configure integrations from{" "}
            <strong className="text-foreground">Settings → Bells & Whistles → WhatsApp</strong>.
          </p>
          <div className="space-y-2">
            {[
              {
                action: "Add an integration",
                how: "Give it a label, optionally restrict to a specific Chat ID, then pick the target tree and list. Click Add integration.",
              },
              {
                action: "Configure the bridge",
                how: "In your WhatsApp bridge (e.g. whapi.cloud), set the Webhook URL and add the X-Webhook-Token request header shown in the integration card for the messages.post event.",
              },
              {
                action: "Chat ID filtering",
                how: "Leave Chat ID blank to accept messages from any chat. Enter a group ID (e.g. 1203630412345678@g.us) or individual ID (e.g. 15551234567@s.whatsapp.net) to restrict to one conversation.",
              },
              {
                action: "Enable / disable",
                how: "Toggle the switch to pause or resume message processing.",
              },
              {
                action: "Rotate secret",
                how: "Click the refresh icon to generate a new webhook token. Update the token in your bridge settings to match.",
              },
              {
                action: "Delete an integration",
                how: "Click the trash icon on the integration card.",
              },
            ].map((row) => (
              <ActionRow key={row.action} action={row.action} how={row.how} labelWidth="sm:w-40" />
            ))}
          </div>
          <Tip>
            The created work item's title is the first 120 characters of the WhatsApp message. Long messages
            are truncated with an ellipsis. The full message is stored as the item's description/note.
          </Tip>
        </div>
      ),
    },
    {
      id: "burnup",
      icon: <BarChart3 className="w-4 h-4" />,
      label: "Burnup Charts",
      content: (
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground leading-relaxed">
            <strong className="text-foreground">Burnup charts</strong> show cumulative work completed over time
            as a stacked area chart, grouped by status. Track progress across work item branches, lists, or
            entire trees. Enable from{" "}
            <strong className="text-foreground">Settings → Bells & Whistles → Labs → Burnups</strong>.
          </p>
          <div className="space-y-2">
            {[
              {
                action: "Enable burnups",
                how: "A superuser opens Settings, scrolls to the Labs card, and toggles Burnups on. The setting is per-organisation.",
              },
              {
                action: "Open a burnup chart",
                how: "Click the chart icon on any work item row, list node, or tree header. A dialog opens showing the cumulative flow diagram scoped to that item and all its descendants.",
              },
              {
                action: "Metric",
                how: "Switch between Item Count and Story Points (when points are enabled) to see progress measured by count or by estimated effort.",
              },
              {
                action: "What the chart shows",
                how: "The horizontal axis is time (auto-scaled from the earliest status change to today). The vertical axis is cumulative count. Each status is a colored band stacked from bottom to top. Not Started is at the bottom, Done is at the top. A vertical Today line marks the present — area to its right represents extrapolated burnup based on recent velocity (shown as a dashed area with a projected completion date in the legend).",
              },
              {
                action: "Day count",
                how: "Use the slider at the top of the dialog to adjust how many days of history the chart shows. By default it shows the last 7 days.",
              },
            ].map((row) => (
              <ActionRow key={row.action} action={row.action} how={row.how} labelWidth="sm:w-40" />
            ))}
          </div>
          <Tip>
            Open a burnup chart on a tree header to see the big-picture progress across your
            entire project. The extrapolation line helps you predict when all items might be Done
            based on current velocity.
          </Tip>
        </div>
      ),
    },
    {
      id: "gmail",
      icon: <Mail className="w-4 h-4" />,
      label: "Gmail Integration",
      content: (
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground leading-relaxed">
            Connect <strong className="text-foreground">Gmail</strong> so starred emails automatically become
            work items in your chosen list. Star an email in Gmail and it appears as an "In Progress" item
            with the email subject as the title and a hyperlink back to the conversation. Configure from{" "}
            <strong className="text-foreground">Settings → Bells & Whistles → Gmail</strong>.
          </p>
          <div className="space-y-2">
            {[
              {
                action: "Set up the integration",
                how: "Click the Google Sign-in button on the Gmail integration card to authenticate with your Google account. A Supabase Edge Function watches your Gmail inbox for newly starred emails.",
              },
              {
                action: "Pick a target",
                how: "Choose the tree and list node where starred emails should create work items.",
              },
              {
                action: "How it works",
                how: "Star an email in Gmail. Within a few minutes it appears as a new work item in your chosen list with status In Progress, a hyperlink to the Gmail conversation, and the email subject as the title.",
              },
              {
                action: "Disconnect",
                how: "Click the disconnect button on the integration card to stop watching your inbox. Existing work items are not affected.",
              },
            ].map((row) => (
              <ActionRow key={row.action} action={row.action} how={row.how} labelWidth="sm:w-40" />
            ))}
          </div>
          <Tip>
            The integration uses a scheduled Supabase Edge Function that runs every few minutes. It only
            accesses starred email metadata — it never reads email content. Only the subject line, sender,
            and Gmail thread link are stored.
          </Tip>
        </div>
      ),
    },
    {
      id: "job-ads",
      icon: <Briefcase className="w-4 h-4" />,
      label: "Job Ad Import",
      content: (
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground leading-relaxed">
            Turn the <strong className="text-foreground">job alert emails in your Gmail</strong> into list items, one
            per job posting, named after the employer and the role, with the closing date as its deadline where
            one is found, the star rating you give it in the picker, and the posting attached. Set it up from{" "}
            <strong className="text-foreground">Settings → Bells & Whistles → Job ad import</strong>.
          </p>
          <div className="space-y-2">
            <ActionRow action="Import" how="Connect Gmail, search your job alerts, and choose which postings become items in which list, rating each one from one to five stars as you go." labelWidth="sm:w-40" />
            <ActionRow action="Schedule" how="Run the same search on a schedule, so new postings arrive by themselves." labelWidth="sm:w-40" />
            <ActionRow action="Closed ads" how="Check the imported postings for ads that have closed, and clear them away." labelWidth="sm:w-40" />
            <ActionRow
              action="Copy a public list"
              how="On a public list of job ads, Copy this list to my account puts the list in your own account, with a My jobs tree beside it in a new account. The copy shows each ad's deadline and created date, as the public page does, and its sort button orders the ads by deadline, soonest first, or by created date, newest or oldest first. New ads are added at the top within an hour of appearing on the public list, or at once with Refresh now in the note above the copy; ads still in it whose deadline has passed move to a Deadline passed list beside it, once each, and nothing else in your copy is changed by it, so move, mirror, edit or delete the ads freely. When nobody has opened the account for a week, new ads wait and arrive all at once when someone does."
              labelWidth="sm:w-40"
            />
          </div>
          <FullGuideLink href="/user-guide/job-ads">Read the full job ad import guide</FullGuideLink>
        </div>
      ),
    },
    {
      id: "pricing",
      icon: <CreditCard className="w-4 h-4" />,
      label: "Pricing & Plans",
      content: (
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground leading-relaxed">
            Agilefant² offers three plans. The Free plan is fully functional with no time limit.{" "}
            <strong className="text-foreground">Starter</strong> and{" "}
            <strong className="text-foreground">Enterprise</strong> plans unlock additional capacity
            and features. Manage your subscription from{" "}
            <strong className="text-foreground">Settings → Team → Subscription</strong>.
          </p>
          <div className="space-y-3">
            {[
              {
                icon: <CheckCircle2 className="w-4 h-4 text-green-500" />,
                title: "Free",
                body: "Everything you need for personal or small-team use. Unlimited trees, work items, and team members. Data export always included.",
              },
              {
                icon: <CreditCard className="w-4 h-4 text-primary" />,
                title: "Starter",
                body: "Higher limits and priority support. Best for growing teams that need more capacity. Manage billing via Stripe customer portal.",
              },
              {
                icon: <ExternalLink className="w-4 h-4 text-primary" />,
                title: "Enterprise",
                body: "Custom limits, dedicated support, and tailored onboarding. Contact sales@agilefant.org to discuss your needs.",
              },
            ].map((card) => (
              <div key={card.title} className="flex gap-3 p-3 rounded-lg border bg-card">
                <div className="mt-0.5 shrink-0">{card.icon}</div>
                <div>
                  <p className="text-sm font-medium">{card.title}</p>
                  <p className="text-xs text-muted-foreground mt-0.5">{card.body}</p>
                </div>
              </div>
            ))}
          </div>
          <div className="space-y-2">
            {[
              {
                action: "View current plan",
                how: "Go to Settings → Team. Your current plan and billing period (if applicable) are shown at the top of the Subscription card.",
              },
              {
                action: "Upgrade or switch",
                how: "Click Upgrade on the Starter plan to open the Stripe checkout. For Enterprise, click Contact Us to send an email inquiry.",
              },
              {
                action: "Manage billing",
                how: "If you have an active paid subscription, click Manage to open the Stripe customer portal where you can update payment methods, view invoices, or cancel.",
              },
              {
                action: "Start a trial",
                how: "New organisations can select a plan during onboarding. If you skip, your org starts on the Free plan and you can upgrade later from Settings.",
              },
            ].map((row) => (
              <ActionRow key={row.action} action={row.action} how={row.how} labelWidth="sm:w-40" />
            ))}
          </div>
          <Tip>
            All plans include unlimited team members, data export, and access to every feature. Plan
            differences are about capacity limits — you will never be locked out of a feature you rely on.
          </Tip>
        </div>
      ),
    },
  ];
}

/** A guide too long for a section here, on a public page of its own. */
function FullGuideLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex items-center gap-1 text-sm font-medium text-primary underline-offset-2 hover:underline"
    >
      {children}
      <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
    </a>
  );
}

/** The section the address names — /user-guide#jira opens the Jira section — or null. */
function sectionInAddress(): string | null {
  return typeof window === "undefined" ? null : decodeURIComponent(window.location.hash.slice(1)) || null;
}

/**
 * The guide's sections. On its own page (`linked`) the address names the
 * section shown, so a section can be linked to directly: /user-guide#jira.
 */
export function UserGuideContent({ linked = false }: { linked?: boolean } = {}) {
  const sections = buildSections();
  const [activeSection, setActiveSectionState] = useState(() => {
    const named = linked ? sectionInAddress() : null;
    return named && sections.some((s) => s.id === named) ? named : "overview";
  });
  const active = sections.find((s) => s.id === activeSection) ?? sections[0];

  const setActiveSection = (id: string) => {
    setActiveSectionState(id);
    if (linked) window.history.replaceState(null, "", `#${id}`);
  };

  useEffect(() => {
    if (!linked) return;
    const follow = () => {
      const named = sectionInAddress();
      if (named) setActiveSectionState(named);
    };
    window.addEventListener("hashchange", follow);
    return () => window.removeEventListener("hashchange", follow);
  }, [linked]);

  return (
    <div className="flex flex-col sm:flex-row flex-1 min-h-0">
      {/* Sidebar nav */}
      <nav className="hidden sm:flex flex-col w-44 shrink-0 border-r py-3 gap-0.5 px-2">
        {sections.map((section) => (
          <button
            key={section.id}
            onClick={() => setActiveSection(section.id)}
            className={`flex items-center gap-2 px-3 py-2 rounded-md text-sm transition-colors text-left w-full ${
              activeSection === section.id
                ? "bg-primary/10 text-primary font-medium"
                : "text-muted-foreground hover:text-foreground hover:bg-accent"
            }`}
          >
            {section.icon}
            {section.label}
          </button>
        ))}
      </nav>

      {/* Mobile: horizontal pill tabs */}
      <div className="sm:hidden flex overflow-x-auto gap-1 px-3 py-2 border-b shrink-0">
        {sections.map((section) => (
          <button
            key={section.id}
            onClick={() => setActiveSection(section.id)}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs whitespace-nowrap transition-colors shrink-0 ${
              activeSection === section.id
                ? "bg-primary text-primary-foreground font-medium"
                : "bg-muted text-muted-foreground hover:bg-accent hover:text-foreground"
            }`}
          >
            {section.icon}
            {section.label}
          </button>
        ))}
      </div>

      {/* Content area */}
      <div className="flex-1 min-w-0 overflow-y-auto px-4 sm:px-6 py-4 sm:py-5">
        <h2 className="text-sm font-semibold mb-4 flex items-center gap-2">
          {active.icon}
          {active.label}
        </h2>
        {active.content}
      </div>
    </div>
  );
}

export function UserGuideDialog({ open, onOpenChange }: UserGuideDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl max-h-[85vh] flex flex-col p-0 gap-0" onClick={(e) => e.stopPropagation()}>
        <DialogHeader className="px-6 py-4 border-b shrink-0">
          <DialogTitle className="flex items-center gap-2 text-base">
            <BookOpen className="w-4 h-4 text-primary" />
            User Guide
          </DialogTitle>
        </DialogHeader>

        <UserGuideContent />
      </DialogContent>
    </Dialog>
  );
}
