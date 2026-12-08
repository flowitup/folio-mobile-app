import type { BottomSheetModal } from "@gorhom/bottom-sheet";
import { useLocalSearchParams } from "expo-router";
import { useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  Text,
  View,
} from "react-native";

import { BUTTON_MIN_HEIGHT, Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Input, SearchInput } from "@/components/ui/input";
import {
  Badge,
  Card,
  EmptyState,
  ErrorState,
} from "@/components/ui/primitives";
import { Select } from "@/components/ui/select";
import { Sheet } from "@/components/ui/sheet";
import {
  NOTE_CATEGORIES,
  useCreateNote,
  useDeleteNote,
  useNotes,
  useUpdateNote,
} from "@/features/notes/notes-api";
import type { Note, NoteCategory } from "@/features/notes/notes-api";
import { useProjectCan } from "@/features/projects/use-project-can";
import { formatDate, localDayKey } from "@/lib/format/date";
import { useRefetchOnFocus } from "@/lib/query/use-refetch-on-focus";
import { TEXT_LIMITS } from "@/lib/format/text-limits";
import { searchIncludes } from "@/lib/utils/fold-for-search";
import { refreshKeys, usePullToRefresh } from "@/lib/query/use-pull-to-refresh";

type NoteDraft = { title: string; description: string; category: NoteCategory };

const EMPTY_DRAFT: NoteDraft = {
  title: "",
  description: "",
  category: "general",
};
/** Stands for the "new note" form next to the ids of the notes opened to edit. */
const NEW_NOTE = "new";

/**
 * Touch area of the "＋" button (L0-25). On the phone it is drawn 35 pt tall (`h-10`, 1rem = 14
 * pt) and about 34 pt wide, centred in the 42 pt row of the search field: 4.5 pt above and below
 * make 44 pt, 7 pt on each side at least 48 pt. Left stops at the search field (`gap-2`, 7 pt).
 * The row carries the slop that reaches past its own edges (1 pt above and below, 7 pt right,
 * inside the screen's `p-4`) so it does not cut the button's area. Nothing is drawn differently.
 */
const NOTES_CREATE_HIT_SLOP = {
  top: 4.5,
  bottom: 4.5,
  left: 7,
  right: 7,
} as const;
const NOTES_TOOLBAR_HIT_SLOP = { top: 1, bottom: 1, right: 7 } as const;

/**
 * Wave 9 (Android round 4, uiautomator bounds): the category chips were 22 dp tall and a note's
 * "Đánh dấu xong / Xóa" 18 dp. Each is now a frame of at least the platform's touch minimum
 * (44 pt iOS, 48 dp Android and the web build) with its drawn chip or word inside it, unchanged.
 * Object styles, never a function (css-interop). The chip scroller neither grows nor shrinks
 * (`flexGrow: 0`, `flexShrink: 0` instead of `max-h-11`), so it is as tall as its frames.
 */
const NOTES_CHIP_TOUCH = {
  minHeight: BUTTON_MIN_HEIGHT.sm,
  justifyContent: "center",
} as const;
// Neither grows nor shrinks: under a list longer than the screen a shrinking scroller cut the
// 48 dp frames to about 45 (TL wave 9, MUST-FIX 1, RN 0.86's Yoga).
const NOTES_CHIP_SCROLL = { flexGrow: 0, flexShrink: 0 } as const;
const NOTES_ACTION_TOUCH = {
  minHeight: BUTTON_MIN_HEIGHT.sm,
  minWidth: BUTTON_MIN_HEIGHT.sm,
  justifyContent: "center",
} as const;

function noteDraft(note: Note): NoteDraft {
  return {
    title: note.title,
    description: note.description ?? "",
    category: note.category,
  };
}

function sameDraft(a: NoteDraft, b: NoteDraft): boolean {
  return (
    a.title === b.title &&
    a.description === b.description &&
    a.category === b.category
  );
}

/**
 * Project journal: category chips + search, date-grouped cards, open/done toggle,
 * create/edit/delete. Reading is open to every member; writing needs `project:update`, so the
 * create button, the card actions and the form sheet are hidden without it.
 *
 * Keyed by the project id: the drafts, the open form and the filters belong to one project, so
 * another id starts the screen over instead of carrying a draft (or its save) across projects.
 */
export default function ProjectNotesSection() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <ProjectNotes key={id} id={id} />;
}

function ProjectNotes({ id }: { id: string }) {
  const { t } = useTranslation();
  const canWrite = useProjectCan(id, "project:update");
  const notes = useNotes(id);
  const create = useCreateNote(id);
  const update = useUpdateNote(id);
  const remove = useDeleteNote(id);
  useRefetchOnFocus(notes.refetch);
  const pullToRefresh = usePullToRefresh([refreshKeys.projects]);

  const [category, setCategory] = useState<NoteCategory | "all">("all");
  const [search, setSearch] = useState("");
  const sheet = useRef<BottomSheetModal>(null);
  const [editing, setEditing] = useState<Note | null>(null);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [draftCategory, setDraftCategory] = useState<NoteCategory>("general");
  const [titleError, setTitleError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<Note | null>(null);
  // A swipe or a tap outside closes the sheet without saving, so what was typed outlives it:
  // the "new note" draft for as long as this screen is mounted, a note's unsaved changes
  // until another note is opened to edit. A saved form starts over at its next open (not at
  // once, so the sheet does not empty while it slides away).
  const newDraft = useRef<NoteDraft>(EMPTY_DRAFT);
  const editDraft = useRef<{ id: string; draft: NoteDraft } | null>(null);
  const savedForms = useRef(new Set<string>());

  const sections = useMemo(() => {
    // Accent- and case-insensitive: "eloise" finds "Éloïse", "quyet dinh" finds "Quyết định".
    const filtered = (notes.data ?? []).filter((note) => {
      if (category !== "all" && note.category !== category) return false;
      return searchIncludes(`${note.title} ${note.description ?? ""}`, search);
    });
    // Grouped by the device's calendar day, not the UTC one.
    const map = new Map<string, Note[]>();
    for (const note of filtered) {
      const day = localDayKey(note.created_at);
      map.set(day, [...(map.get(day) ?? []), note]);
    }
    return Array.from(map.entries()).sort(([a], [b]) => b.localeCompare(a));
  }, [notes.data, category, search]);

  function openForm(note: Note | null) {
    // Keep what the form holds (a note only if it was changed), minus what was saved since.
    const typed = { title, description, category: draftCategory };
    if (editing === null) newDraft.current = typed;
    else
      editDraft.current = sameDraft(typed, noteDraft(editing))
        ? null
        : { id: editing.id, draft: typed };
    const saved = savedForms.current;
    savedForms.current = new Set();
    if (saved.has(NEW_NOTE)) newDraft.current = EMPTY_DRAFT;
    if (editDraft.current && saved.has(editDraft.current.id))
      editDraft.current = null;
    const draft =
      note === null
        ? newDraft.current
        : editDraft.current?.id === note.id
          ? editDraft.current.draft
          : noteDraft(note);
    setEditing(note);
    setTitle(draft.title);
    setDescription(draft.description);
    setDraftCategory(draft.category);
    setTitleError(null);
    sheet.current?.present();
  }

  function submit() {
    const trimmed = title.trim();
    if (!trimmed) return setTitleError(t("notes.titleRequired"));
    const body = {
      title: trimmed,
      description: description.trim() || null,
      category: draftCategory,
    };
    const form = editing?.id ?? NEW_NOTE;
    const done = {
      onSuccess: () => {
        savedForms.current.add(form);
        sheet.current?.dismiss();
      },
    };
    if (editing) update.mutate({ noteId: editing.id, ...body }, done);
    else create.mutate(body, done);
  }

  const categoryOptions = NOTE_CATEGORIES.map((value) => ({
    value,
    label: t(`notes.categories.${value}`),
  }));

  return (
    <View className="flex-1 bg-paper">
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        testID="notes-categories"
        className="border-b border-border"
        style={NOTES_CHIP_SCROLL}
        contentContainerClassName="px-2 items-center"
      >
        {(["all", ...NOTE_CATEGORIES] as const).map((value) => (
          <Pressable
            key={value}
            testID={`notes-cat-${value}`}
            onPress={() => setCategory(value)}
            className="mr-2"
            style={NOTES_CHIP_TOUCH}
          >
            <View
              testID={`notes-cat-${value}-pill`}
              className={`rounded-full border px-3 py-1 ${category === value ? "border-primary bg-primary" : "border-border"}`}
            >
              <Text
                className={
                  category === value
                    ? "text-xs text-primary-foreground"
                    : "text-xs text-primary"
                }
              >
                {value === "all"
                  ? t("invoices.all")
                  : t(`notes.categories.${value}`)}
              </Text>
            </View>
          </Pressable>
        ))}
      </ScrollView>
      <ScrollView
        refreshControl={pullToRefresh}
        contentContainerClassName="p-4 pb-12"
      >
        <View
          testID="notes-toolbar"
          className="mb-3 flex-row items-center gap-2"
          hitSlop={canWrite ? NOTES_TOOLBAR_HIT_SLOP : undefined}
        >
          <SearchInput
            testID="notes-search"
            className="flex-1"
            placeholder={t("notes.searchPlaceholder")}
            value={search}
            onChangeText={setSearch}
          />
          {canWrite ? (
            <Button
              testID="notes-create"
              label="＋"
              size="sm"
              hitSlop={NOTES_CREATE_HIT_SLOP}
              onPress={() => openForm(null)}
            />
          ) : null}
        </View>
        {notes.isPending ? <ActivityIndicator className="mt-8" /> : null}
        {notes.isError ? (
          <ErrorState
            message={t("notes.loadError")}
            retryLabel={t("common.retry")}
            onRetry={() => void notes.refetch()}
          />
        ) : null}
        {!notes.isPending && !notes.isError && sections.length === 0 ? (
          <EmptyState message={t("notes.none")} />
        ) : null}
        {sections.map(([day, items]) => (
          <View key={day} className="mb-3">
            <Text className="mb-1 text-xs font-medium uppercase text-muted-foreground">
              {formatDate(day)}
            </Text>
            {items.map((note) => (
              <Pressable
                key={note.id}
                testID={`note-${note.id}`}
                onPress={canWrite ? () => openForm(note) : undefined}
              >
                <Card
                  className={`mb-2 ${note.status === "done" ? "opacity-60" : ""}`}
                >
                  <View className="flex-row items-center justify-between">
                    <Text
                      className={`flex-1 pr-2 text-base font-medium text-primary ${note.status === "done" ? "line-through" : ""}`}
                    >
                      {note.title}
                    </Text>
                    <Badge label={t(`notes.categories.${note.category}`)} />
                  </View>
                  {note.description ? (
                    <Text className="mt-1 text-sm text-primary">
                      {note.description}
                    </Text>
                  ) : null}
                  {canWrite ? (
                    <View className="flex-row gap-4">
                      <Pressable
                        testID={`note-toggle-${note.id}`}
                        style={NOTES_ACTION_TOUCH}
                        onPress={() =>
                          update.mutate({
                            noteId: note.id,
                            status: note.status === "done" ? "open" : "done",
                          })
                        }
                      >
                        <Text className="text-sm text-primary">
                          {note.status === "done"
                            ? t("notes.reopen")
                            : t("notes.markDone")}
                        </Text>
                      </Pressable>
                      <Pressable
                        testID={`note-delete-${note.id}`}
                        style={NOTES_ACTION_TOUCH}
                        onPress={() => setDeleting(note)}
                      >
                        <Text className="text-sm text-danger">
                          {t("common.delete")}
                        </Text>
                      </Pressable>
                    </View>
                  ) : null}
                </Card>
              </Pressable>
            ))}
          </View>
        ))}
      </ScrollView>

      {canWrite ? (
        <>
          <Sheet
            ref={sheet}
            title={editing ? t("notes.edit") : t("notes.create")}
            snapPoints={["75%"]}
          >
            <View className="p-4">
              <Input
                testID="note-title"
                maxLength={TEXT_LIMITS.note.title}
                label={t("notes.title")}
                value={title}
                onChangeText={(value) => {
                  setTitle(value);
                  setTitleError(null);
                }}
                error={titleError}
                autoFocus
              />
              <Input
                testID="note-description"
                maxLength={TEXT_LIMITS.note.description}
                label={t("notes.description")}
                value={description}
                onChangeText={setDescription}
                multiline
              />
              <Select<NoteCategory>
                testID="note-category"
                label={t("notes.category")}
                value={draftCategory}
                options={categoryOptions}
                onChange={setDraftCategory}
              />
              <Button
                testID="note-submit"
                label={t("common.save")}
                loading={create.isPending || update.isPending}
                onPress={submit}
              />
            </View>
          </Sheet>
          <ConfirmDialog
            visible={deleting !== null}
            title={t("notes.deleteConfirm", { title: deleting?.title ?? "" })}
            confirmLabel={t("common.delete")}
            cancelLabel={t("common.cancel")}
            destructive
            loading={remove.isPending}
            onCancel={() => setDeleting(null)}
            onConfirm={() =>
              deleting &&
              remove.mutate(
                { noteId: deleting.id },
                { onSettled: () => setDeleting(null) },
              )
            }
          />
        </>
      ) : null}
    </View>
  );
}
