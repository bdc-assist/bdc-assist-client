"use client";

// bdc-assist local edits (redo after re-pulling): "conversation" wording instead of
// "thread"/"chat" in labels, no Archive item (no archived view to get one back), a
// tooltip with the full title on items whose title is cut off, an Export item in an
// item's menu, which right-clicking the item also opens, select mode (tick boxes instead
// of opening, no New conversation or item menus, a bar to export the ticked ones; Esc leaves),
// date groups (Today ... months) by the latest saved message, read from storage, a
// Regenerate title item in the item menu, and the first question as the label until the
// model titles a new conversation.

import { exportConversations } from "@/components/bdc/conversation-transfer";
import { dateGroupLabel, lastActivity } from "@/lib/conversation-dates";
import { messagesKey } from "@/lib/conversation-storage";
import { conversationStorage, regenerateTitle } from "@/lib/conversations";
import { untitledLabel } from "@/lib/title";
import { useConversationSelection } from "@/lib/conversation-selection";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import {
  AuiIf,
  ThreadListItemMorePrimitive,
  ThreadListItemPrimitive,
  ThreadListPrimitive,
  useAui,
  useAuiState,
} from "@assistant-ui/react";
import {
  DownloadIcon,
  Loader2Icon,
  MoreHorizontalIcon,
  PencilIcon,
  PlusIcon,
  RefreshCwIcon,
  SearchIcon,
  TrashIcon,
} from "lucide-react";
import {
  forwardRef,
  Fragment,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ComponentPropsWithoutRef,
  type FC,
} from "react";

export const ThreadList: FC = () => {
  const [search, setSearch] = useState("");
  const hasThreads = useAuiState((s) => s.threads.threadIds.length > 0);
  const selecting = useConversationSelection((s) => s.selecting);

  return (
    <ThreadListRoot>
      {!selecting && <ThreadListNew />}
      {hasThreads && (
        <ThreadListSearch value={search} onValueChange={setSearch} />
      )}
      <ThreadListItems searchQuery={hasThreads ? search : ""} />
      {selecting && <ThreadListSelectBar />}
    </ThreadListRoot>
  );
};

// bdc-assist local edit: select mode's bar, under the list. Ticks hidden by the search count
// too; Esc leaves select mode.
const ThreadListSelectBar: FC = () => {
  const selected = useConversationSelection((s) => s.selected);
  const cancel = useConversationSelection((s) => s.cancel);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") cancel();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [cancel]);

  const action =
    "hover:bg-background/15 hover:text-background h-6 px-2 text-xs";
  return (
    <div
      role="toolbar"
      aria-label="Selected conversations"
      className="bg-foreground text-background sticky bottom-1 mt-1.5 flex items-center justify-between rounded-md ps-2.5 pe-1 py-1 text-xs"
    >
      <span aria-live="polite">{selected.length} selected</span>
      <span className="flex gap-0.5">
        <Button
          variant="ghost"
          size="sm"
          className={action}
          disabled={!selected.length}
          onClick={() => {
            exportConversations(selected);
            cancel();
          }}
        >
          Export
        </Button>
        <Button variant="ghost" size="sm" className={action} onClick={cancel}>
          Cancel
        </Button>
      </span>
    </div>
  );
};

export const ThreadListSearch = forwardRef<
  HTMLInputElement,
  Omit<ComponentPropsWithoutRef<typeof Input>, "value" | "onChange"> & {
    value: string;
    onValueChange: (value: string) => void;
  }
>(({ className, value, onValueChange, ...props }, ref) => {
  return (
    <div data-slot="aui_thread-list-search" className="relative px-0.5 py-1">
      <SearchIcon
        data-slot="aui_thread-list-search-icon"
        className="text-muted-foreground pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2"
      />
      <Input
        ref={ref}
        type="search"
        value={value}
        onChange={(event) => onValueChange(event.target.value)}
        aria-label="Search conversations"
        placeholder="Search conversations"
        className={cn("h-8 ps-8 text-sm", className)}
        {...props}
      />
    </div>
  );
});

ThreadListSearch.displayName = "ThreadListSearch";

export const ThreadListRoot: FC<
  ComponentPropsWithoutRef<typeof ThreadListPrimitive.Root>
> = ({ className, ...props }) => {
  return (
    <ThreadListPrimitive.Root
      data-slot="aui_thread-list-root"
      className={cn("flex flex-col gap-0.5", className)}
      {...props}
    />
  );
};

export const ThreadListItems: FC<
  ComponentPropsWithoutRef<"div"> & { searchQuery?: string }
> = ({ className, searchQuery = "", ...props }) => {
  return (
    <div
      data-slot="aui_thread-list-items"
      className={cn("flex flex-col gap-0.5", className)}
      {...props}
    >
      <AuiIf condition={(s) => s.threads.isLoading}>
        <ThreadListSkeleton />
      </AuiIf>
      <AuiIf condition={(s) => !s.threads.isLoading}>
        <ThreadListItemGroups searchQuery={searchQuery} />
      </AuiIf>
    </div>
  );
};

const startOfLocalDay = (date: Date) =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();

const subscribeToNextDay = (onDayChange: () => void) => {
  let timeout: number;
  const scheduleNextDay = () => {
    const now = new Date();
    const startOfTomorrow = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate() + 1,
    ).getTime();
    timeout = window.setTimeout(() => {
      onDayChange();
      scheduleNextDay();
    }, startOfTomorrow - now.getTime());
  };
  scheduleNextDay();
  return () => window.clearTimeout(timeout);
};

const getStartOfToday = () => startOfLocalDay(new Date());

// A server render and hydration see no day start, so a prerender never reads
// the clock; a client-only mount groups on its first render.
const getServerStartOfToday = () => undefined;

const useStartOfToday = () =>
  useSyncExternalStore<number | undefined>(
    subscribeToNextDay,
    getStartOfToday,
    getServerStartOfToday,
  );

export type ThreadListGroup = { label: string; indices: number[] };

/**
 * Filters the thread list by title and buckets the matches by last activity
 * (Today, Yesterday, ... months). `groups` is null when no thread carries a date
 * or while the local day start is unknown during server render and hydration,
 * in which case `filteredIndices` keeps the runtime order.
 */
export const useThreadListGroups = (searchQuery = "") => {
  const threadIds = useAuiState((s) => s.threads.threadIds);
  const threadItems = useAuiState((s) => s.threads.threadItems);
  // bdc-assist local edit: dates come from storage, which saves a moment after these change,
  // so a message added or a run ending re-reads (now, and again once the save has landed)
  const isRunning = useAuiState((s) => s.thread.isRunning);
  const messageCount = useAuiState((s) => s.thread.messages.length);
  const [saved, setSaved] = useState(0);
  useEffect(() => {
    if (isRunning) return;
    const timeout = window.setTimeout(() => setSaved((n) => n + 1), 500);
    return () => window.clearTimeout(timeout);
  }, [isRunning, messageCount]);

  const query = searchQuery.trim().toLowerCase();
  const startOfToday = useStartOfToday();

  return useMemo(() => {
    const itemsById = new Map(threadItems.map((item) => [item.id, item]));
    const dates = threadIds.map((id) => {
      const remoteId = itemsById.get(id)?.remoteId;
      return remoteId
        ? lastActivity(
            remoteId,
            conversationStorage.peek(messagesKey(remoteId)),
          )
        : undefined;
    });
    const filteredIndices = threadIds
      .map((id, index) => ({ id, index }))
      .filter(
        ({ id }) =>
          !query ||
          (itemsById.get(id)?.title || "New conversation")
            .toLowerCase()
            .includes(query),
      )
      .map(({ index }) => index);
    if (
      startOfToday === undefined ||
      !filteredIndices.some((index) => dates[index])
    ) {
      return { threadIds, filteredIndices, groups: null };
    }

    const now = new Date(startOfToday);
    const time = (index: number) =>
      dates[index]?.getTime() ?? Number.MAX_SAFE_INTEGER;
    const sorted = [...filteredIndices].sort((a, b) => time(b) - time(a));

    const result: ThreadListGroup[] = [];
    for (const index of sorted) {
      const label = dateGroupLabel(dates[index], now);
      const lastGroup = result[result.length - 1];
      if (lastGroup?.label === label) {
        lastGroup.indices.push(index);
      } else {
        result.push({ label, indices: [index] });
      }
    }
    return { threadIds, filteredIndices, groups: result };
  }, [threadIds, threadItems, query, startOfToday, isRunning, messageCount, saved]);
};

const ThreadListItemGroups: FC<{ searchQuery?: string }> = ({
  searchQuery = "",
}) => {
  const { threadIds, filteredIndices, groups } =
    useThreadListGroups(searchQuery);
  const query = searchQuery.trim();

  if (query && filteredIndices.length === 0) {
    return (
      <div
        data-slot="aui_thread-list-empty"
        className="text-muted-foreground px-2.5 py-4 text-sm"
      >
        No conversations found
      </div>
    );
  }

  if (!groups) {
    return filteredIndices.map((index) => (
      <ThreadListPrimitive.ItemByIndex
        key={threadIds[index]}
        index={index}
        components={{ ThreadListItem }}
      />
    ));
  }

  return groups.map((group) => (
    <Fragment key={group.label}>
      <div
        data-slot="aui_thread-list-group-label"
        className="text-muted-foreground px-2.5 pt-3 pb-1 text-xs font-medium"
      >
        {group.label}
      </div>
      {group.indices.map((index) => (
        <ThreadListPrimitive.ItemByIndex
          key={threadIds[index]}
          index={index}
          components={{ ThreadListItem }}
        />
      ))}
    </Fragment>
  ));
};

export const ThreadListNew = forwardRef<
  HTMLButtonElement,
  ComponentPropsWithoutRef<typeof Button> & { labelClassName?: string }
>(({ className, labelClassName, children, ...props }, ref) => {
  return (
    <ThreadListPrimitive.New asChild>
      <Button
        ref={ref}
        variant="ghost"
        data-slot="aui_thread-list-new"
        className={cn(
          "hover:bg-muted data-active:bg-muted h-8 justify-start gap-2 rounded-md px-2.5 text-sm font-normal",
          className,
        )}
        {...props}
      >
        {children ?? (
          <>
            <PlusIcon
              data-slot="aui_thread-list-new-icon"
              className="size-4 shrink-0"
            />
            <span
              data-slot="aui_thread-list-new-label"
              className={cn("whitespace-nowrap", labelClassName)}
            >
              New conversation
            </span>
          </>
        )}
      </Button>
    </ThreadListPrimitive.New>
  );
});

ThreadListNew.displayName = "ThreadListNew";

const ThreadListSkeleton: FC = () => {
  return (
    <div
      role="status"
      aria-label="Loading conversations"
      className="flex flex-col gap-0.5"
    >
      {Array.from({ length: 5 }, (_, i) => (
        <div
          key={i}
          aria-hidden="true"
          data-slot="aui_thread-list-skeleton-wrapper"
          className="flex h-8 items-center px-2.5"
        >
          <Skeleton
            data-slot="aui_thread-list-skeleton"
            className="h-3.5 w-full"
          />
        </div>
      ))}
    </div>
  );
};

export const ThreadListItem: FC = () => {
  const isRunning = useAuiState((s) => s.threadListItem.isRunning);
  const [isRenaming, setIsRenaming] = useState(false);
  // bdc-assist local edit: the full title in a tooltip, only when it's cut off
  const title = useAuiState((s) => s.threadListItem.title);
  const titleRef = useRef<HTMLSpanElement>(null);
  const [showTitle, setShowTitle] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const restoreFocusRef = useRef(false);
  // bdc-assist local edit: right-click opens the item's menu too
  const [menuOpen, setMenuOpen] = useState(false);
  const selecting = useConversationSelection((s) => s.selecting);
  // bdc-assist local edit: until the model titles it (after the first answer), the first question
  const remoteId = useAuiState((s) => s.threadListItem.remoteId);
  const untitled =
    !title && remoteId
      ? untitledLabel(conversationStorage.peek(messagesKey(remoteId)))
      : undefined;

  useEffect(() => {
    if (isRenaming || !restoreFocusRef.current) return;
    restoreFocusRef.current = false;
    triggerRef.current?.focus();
  }, [isRenaming]);

  if (selecting) return <ThreadListItemTick />;

  return (
    <ThreadListItemPrimitive.Root
      data-slot="aui_thread-list-item"
      className="group hover:bg-muted focus-visible:bg-muted data-active:bg-muted has-focus-visible:bg-muted has-data-[state=open]:bg-muted relative flex h-8 items-center rounded-md transition-colors focus-visible:outline-none"
      onContextMenu={(event) => {
        if (isRenaming) return; // the input keeps the browser's own menu
        event.preventDefault();
        setMenuOpen(true);
      }}
    >
      {isRenaming ? (
        <ThreadListItemRename
          onDone={(restoreFocus) => {
            restoreFocusRef.current = restoreFocus;
            setIsRenaming(false);
          }}
        />
      ) : (
        <Tooltip
          open={showTitle}
          onOpenChange={(open) => {
            const el = titleRef.current;
            setShowTitle(open && !!el && el.scrollWidth > el.clientWidth);
          }}
        >
          <TooltipTrigger asChild>
            <ThreadListItemPrimitive.Trigger
              ref={triggerRef}
              data-slot="aui_thread-list-item-trigger"
              className="focus-visible:ring-ring/50 flex h-full min-w-0 flex-1 items-center rounded-md px-2.5 text-start text-sm outline-none group-hover:pe-9 group-has-focus-visible:pe-9 group-has-data-[state=open]:pe-9 group-data-active:pe-9 focus-visible:ring-1"
            >
              {isRunning && (
                <Loader2Icon
                  aria-hidden
                  data-slot="aui_thread-list-item-running"
                  className="text-muted-foreground me-1.5 size-3.5 shrink-0 animate-spin"
                />
              )}
              <span
                ref={titleRef}
                data-slot="aui_thread-list-item-title"
                className="min-w-0 flex-1 truncate"
              >
                <ThreadListItemPrimitive.Title
                  fallback={untitled ?? "New conversation"}
                />
              </span>
              {isRunning && <span className="sr-only">Running</span>}
            </ThreadListItemPrimitive.Trigger>
          </TooltipTrigger>
          <TooltipContent side="right" className="max-w-xs">
            {title}
          </TooltipContent>
        </Tooltip>
      )}
      <ThreadListItemMore
        onRename={() => setIsRenaming(true)}
        open={menuOpen}
        onOpenChange={setMenuOpen}
      />
    </ThreadListItemPrimitive.Root>
  );
};

const ThreadListItemRename: FC<{
  onDone: (restoreFocus: boolean) => void;
}> = ({ onDone }) => {
  const aui = useAui();
  const title = useAuiState((s) => s.threadListItem.title) ?? "";
  const [value, setValue] = useState(title);
  const inputRef = useRef<HTMLInputElement>(null);
  const settledRef = useRef(false);

  useEffect(() => {
    inputRef.current?.select();
  }, []);

  const commit = (restoreFocus: boolean) => {
    if (settledRef.current) return;
    settledRef.current = true;

    const next = value.trim();
    if (!next || next === title) {
      onDone(restoreFocus);
      return;
    }

    // Deferred so a synchronous throw lands on the rejection path too.
    Promise.resolve()
      .then(() => aui.threadListItem.rename(next))
      .then(
        () => onDone(restoreFocus),
        () => {
          settledRef.current = false;
          if (restoreFocus) inputRef.current?.focus();
        },
      );
  };

  const cancel = () => {
    if (settledRef.current) return;
    settledRef.current = true;
    onDone(true);
  };

  return (
    <Input
      ref={inputRef}
      autoFocus
      data-slot="aui_thread-list-item-rename"
      aria-label="Rename conversation"
      value={value}
      className="h-7 min-w-0 flex-1 ps-2.5 pe-9 text-sm"
      onChange={(event) => setValue(event.target.value)}
      onBlur={() => commit(false)}
      onKeyDown={(event) => {
        if (event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229)
          return;
        if (event.key === "Enter") {
          event.preventDefault();
          commit(true);
        } else if (event.key === "Escape") {
          event.preventDefault();
          cancel();
        }
      }}
    />
  );
};

// bdc-assist local edit: an item in select mode, a tick box; clicking ticks instead of opening.
// A new conversation has nothing saved to export yet.
const ThreadListItemTick: FC = () => {
  const remoteId = useAuiState((s) => s.threadListItem.remoteId);
  const ticked = useConversationSelection(
    (s) => !!remoteId && s.selected.includes(remoteId),
  );
  const toggle = useConversationSelection((s) => s.toggle);
  return (
    <label
      data-slot="aui_thread-list-item"
      className={cn(
        "hover:bg-muted flex h-8 cursor-pointer items-center gap-2 rounded-md px-2.5 text-sm",
        !remoteId && "cursor-default opacity-50",
      )}
    >
      <input
        type="checkbox"
        className="accent-foreground size-3.5 shrink-0"
        checked={ticked}
        disabled={!remoteId}
        onChange={() => remoteId && toggle(remoteId)}
      />
      <span className="min-w-0 flex-1 truncate">
        <ThreadListItemPrimitive.Title fallback="New conversation" />
      </span>
    </label>
  );
};

const ThreadListItemMore: FC<{
  onRename: () => void;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}> = ({ onRename, open, onOpenChange }) => {
  // bdc-assist local edit: Regenerate title and Export; a new conversation has nothing saved
  // to title or export yet
  const remoteId = useAuiState((s) => s.threadListItem.remoteId);
  const aui = useAui();
  return (
    <ThreadListItemMorePrimitive.Root
      sharedFocusGroup
      open={open}
      onOpenChange={onOpenChange}
    >
      <ThreadListItemMorePrimitive.Trigger asChild>
        <Button
          variant="ghost"
          size="icon"
          data-slot="aui_thread-list-item-more"
          className="data-[state=open]:bg-accent absolute end-1.5 top-1/2 size-6 -translate-y-1/2 p-0 opacity-0 group-hover:opacity-100 group-has-focus-visible:opacity-100 group-data-active:opacity-100 data-[state=open]:opacity-100"
        >
          <MoreHorizontalIcon className="size-3.5" />
          <span className="sr-only">More options</span>
        </Button>
      </ThreadListItemMorePrimitive.Trigger>
      <ThreadListItemMorePrimitive.Content
        side="right"
        align="start"
        sideOffset={6}
        data-slot="aui_thread-list-item-more-content"
        className="bg-popover text-popover-foreground data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95 data-[state=open]:animate-in data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95 data-[state=closed]:animate-out data-[side=bottom]:slide-in-from-top-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 z-50 min-w-32 overflow-hidden rounded-xl border p-1.5"
      >
        <ThreadListItemMorePrimitive.Item
          data-slot="aui_thread-list-item-more-item"
          className="hover:bg-accent hover:text-accent-foreground focus:bg-accent focus:text-accent-foreground flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-sm outline-none select-none"
          onSelect={onRename}
        >
          <PencilIcon className="size-4" />
          Rename
        </ThreadListItemMorePrimitive.Item>
        {remoteId && (
          <ThreadListItemMorePrimitive.Item
            data-slot="aui_thread-list-item-more-item"
            className="hover:bg-accent hover:text-accent-foreground focus:bg-accent focus:text-accent-foreground flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-sm outline-none select-none"
            onSelect={() =>
              void regenerateTitle(remoteId, (title) =>
                aui.threadListItem.rename(title),
              )
            }
          >
            <RefreshCwIcon className="size-4" />
            Regenerate title
          </ThreadListItemMorePrimitive.Item>
        )}
        {remoteId && (
          <ThreadListItemMorePrimitive.Item
            data-slot="aui_thread-list-item-more-item"
            className="hover:bg-accent hover:text-accent-foreground focus:bg-accent focus:text-accent-foreground flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-sm outline-none select-none"
            onSelect={() => exportConversations([remoteId])}
          >
            <DownloadIcon className="size-4" />
            Export
          </ThreadListItemMorePrimitive.Item>
        )}
        <ThreadListItemPrimitive.Delete asChild>
          <ThreadListItemMorePrimitive.Item
            data-slot="aui_thread-list-item-more-item"
            className="text-destructive hover:bg-destructive/10 hover:text-destructive focus:bg-destructive/10 focus:text-destructive flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-sm outline-none select-none"
          >
            <TrashIcon className="size-4" />
            Delete
          </ThreadListItemMorePrimitive.Item>
        </ThreadListItemPrimitive.Delete>
      </ThreadListItemMorePrimitive.Content>
    </ThreadListItemMorePrimitive.Root>
  );
};
