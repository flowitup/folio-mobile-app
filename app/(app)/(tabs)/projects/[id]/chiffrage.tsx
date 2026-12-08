import type { BottomSheetModal } from "@gorhom/bottom-sheet";
import { useLocalSearchParams } from "expo-router";
import { useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  ActivityIndicator,
  Keyboard,
  Pressable,
  ScrollView,
  Text,
  View,
} from "react-native";

import { AuthedImage } from "@/components/ui/authed-image";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Input } from "@/components/ui/input";
import { Badge, Card, Checkbox, EmptyState } from "@/components/ui/primitives";
import { Select } from "@/components/ui/select";
import { Sheet } from "@/components/ui/sheet";
import { showToast } from "@/components/ui/toast";
import {
  articleImagePath,
  useChiffrage,
  useChiffrageActions,
  useChiffrageUnits,
} from "@/features/chiffrage/chiffrage-api";
import type {
  ChiffrageArticle,
  ChiffragePoste,
  ChiffrageQuote,
  ChiffrageStore,
  ChiffrageStoreBasket,
} from "@/features/chiffrage/chiffrage-types";
import {
  normalizeName,
  POSTE_TEMPLATES,
} from "@/features/chiffrage/poste-templates";
import { ChiffrageDashboard } from "@/features/chiffrage/chiffrage-dashboard";
import { ShoppingList } from "@/features/chiffrage/shopping-list";
import { LibraryProductPickerSheet } from "@/features/chiffrage/library-product-picker-sheet";
import type { PickedProduct } from "@/features/chiffrage/library-product-picker-sheet";
import { stepMove } from "@/features/chiffrage/reorder";
import { useProject } from "@/features/projects/projects-api";
import { useProjectCan } from "@/features/projects/use-project-can";
import { captureImage, pickImages } from "@/lib/files/pick";
import {
  formatNumberInput,
  formatMoney,
  formatNumber,
  parseMoneyInput,
} from "@/lib/format/money";
import { useRefetchOnFocus } from "@/lib/query/use-refetch-on-focus";
import { TEXT_LIMITS } from "@/lib/format/text-limits";
import { refreshKeys, usePullToRefresh } from "@/lib/query/use-pull-to-refresh";

/** Shops with at least one price: a shop that prices nothing is not a "0,00 €" basket. */
const pricedBaskets = (baskets: ChiffrageStoreBasket[]) =>
  baskets.filter((b) => b.priced_article_count > 0);

type SheetKind =
  | "poste"
  | "article"
  | "quote"
  | "store"
  | "room"
  | "unit"
  | "templates"
  | "actual"
  | null;

/** Longest name the API accepts for each kind the name field edits. */
const NAME_LIMIT: Record<
  Exclude<SheetKind, "quote" | "templates" | "actual" | null>,
  number
> = {
  poste: TEXT_LIMITS.chiffrage.posteName,
  article: TEXT_LIMITS.chiffrage.articleName,
  store: TEXT_LIMITS.chiffrage.storeName,
  room: TEXT_LIMITS.chiffrage.roomName,
  unit: TEXT_LIMITS.chiffrage.unitSymbol,
};

/**
 * Material provisioning (chiffrage): postes → articles (by room) → quotes per shop; totals and
 * shop baskets. Every member reads the estimate; every write — creating or editing a poste,
 * article, quote, shop, room or unit, selecting a quote, attaching an article image — needs
 * `project:manage_invoices`, so without it the screen keeps the figures and drops the controls.
 */
export default function ProjectChiffrageSection() {
  const { t } = useTranslation();
  const { id } = useLocalSearchParams<{ id: string }>();
  const canManage = useProjectCan(id, "project:manage_invoices");
  const tree = useChiffrage(id);
  const units = useChiffrageUnits(id);
  const actions = useChiffrageActions(id);
  useRefetchOnFocus(tree.refetch);
  const pullToRefresh = usePullToRefresh([refreshKeys.projects]);

  const sheet = useRef<BottomSheetModal>(null);
  const pickerSheet = useRef<BottomSheetModal>(null);
  const urlSheet = useRef<BottomSheetModal>(null);
  const project = useProject(id);
  const [imageArticle, setImageArticle] = useState<ChiffrageArticle | null>(
    null,
  );
  const [imageUrl, setImageUrl] = useState("");
  const [kind, setKind] = useState<SheetKind>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [parentId, setParentId] = useState<string | null>(null);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [confirm, setConfirm] = useState<{
    title: string;
    run: () => void;
  } | null>(null);
  const [expandedArticle, setExpandedArticle] = useState<string | null>(null);
  const [view, setView] = useState<"budget" | "shopping">("budget");
  const [onlyToBuy, setOnlyToBuy] = useState(false);
  const [pickedTemplates, setPickedTemplates] = useState<Set<string>>(
    new Set(),
  );

  const storeName = useMemo(
    () => new Map((tree.data?.stores ?? []).map((s) => [s.id, s.name])),
    [tree.data],
  );
  const roomName = useMemo(
    () => new Map((tree.data?.rooms ?? []).map((r) => [r.id, r.name])),
    [tree.data],
  );
  const set = (key: string) => (value: string) =>
    setDraft((d) => ({ ...d, [key]: value }));

  function open(
    next: SheetKind,
    editing: string | null = null,
    parent: string | null = null,
    initial: Record<string, string> = {},
  ) {
    setKind(next);
    setEditingId(editing);
    setParentId(parent);
    setDraft(initial);
    sheet.current?.present();
  }
  const close = () => {
    Keyboard.dismiss();
    sheet.current?.dismiss();
  };
  const done = { onSuccess: close };

  function submit() {
    const name = (draft.name ?? "").trim();
    switch (kind) {
      case "poste":
        if (!name) return showToast(t("chiffrage.nameRequired"), "error");
        return editingId
          ? actions.updatePoste.mutate(
              { posteId: editingId, name, note: draft.note?.trim() || null },
              done,
            )
          : actions.createPoste.mutate(
              { name, note: draft.note?.trim() || null },
              done,
            );
      case "article": {
        if (!name) return showToast(t("chiffrage.nameRequired"), "error");
        // A cleared or garbled field is an error, never a silent 1.
        const quantity = parseMoneyInput(draft.quantity ?? "1", {
          ambiguousGrouping: "decimal",
        });
        if (quantity == null || quantity < 0)
          return showToast(t("chiffrage.quantityInvalid"), "error");
        const payload = {
          name,
          quantity,
          unit: draft.unit || null,
          room_id: draft.room_id || null,
          note: draft.note?.trim() || null,
        };
        return editingId
          ? actions.updateArticle.mutate(
              { articleId: editingId, ...payload },
              done,
            )
          : parentId &&
              actions.createArticle.mutate(
                { posteId: parentId, ...payload },
                done,
              );
      }
      case "quote": {
        const price = parseMoneyInput(draft.unit_price_ht ?? "");
        if (price == null)
          return showToast(t("chiffrage.priceRequired"), "error");
        // The API refuses a quote with no origin (store or supplier name).
        if (!draft.store_id && !draft.supplier_name?.trim())
          return showToast(t("chiffrage.supplierRequired"), "error");
        // A cleared or garbled field is an error, never a silent 20 %.
        const tvaRate = parseMoneyInput(draft.tva_rate ?? "20");
        if (tvaRate == null || tvaRate < 0 || tvaRate > 100)
          return showToast(t("chiffrage.tvaInvalid"), "error");
        const payload = {
          unit_price_ht: price,
          tva_rate: tvaRate,
          store_id: draft.store_id || null,
          supplier_name: draft.supplier_name?.trim() || null,
          library_product_id: draft.library_product_id || null,
          product_url: draft.product_url?.trim() || null,
          note: draft.note?.trim() || null,
        };
        return editingId
          ? actions.updateQuote.mutate({ quoteId: editingId, ...payload }, done)
          : parentId &&
              actions.createQuote.mutate(
                { articleId: parentId, ...payload },
                done,
              );
      }
      case "store": {
        if (!name) return showToast(t("chiffrage.nameRequired"), "error");
        const payload = {
          name,
          address: draft.address?.trim() || null,
          website_url: draft.website_url?.trim() || null,
        };
        if (editingId)
          return actions.updateStore.mutate(
            { storeId: editingId, ...payload },
            done,
          );
        return actions.createStore.mutate(payload, done);
      }
      case "room":
        if (!name) return showToast(t("chiffrage.nameRequired"), "error");
        return editingId
          ? actions.updateRoom.mutate({ roomId: editingId, name }, done)
          : actions.createRoom.mutate({ name }, done);
      case "unit":
        if (!name) return showToast(t("chiffrage.nameRequired"), "error");
        return actions.createUnit.mutate({ symbol: name }, done);
      case "actual": {
        if (!editingId) return;
        const opts = { ambiguousGrouping: "decimal" as const };
        const bought = parseMoneyInput(draft.bought ?? "", opts);
        const returnedText = (draft.returned ?? "").trim();
        const returned =
          returnedText === "" ? null : parseMoneyInput(returnedText, opts);
        if (bought == null || bought < 0)
          return showToast(t("chiffrage.quantityInvalid"), "error");
        if (returnedText !== "" && (returned == null || returned < 0))
          return showToast(t("chiffrage.quantityInvalid"), "error");
        if ((returned ?? 0) > bought)
          return showToast(t("chiffrage.returnTooMuch"), "error");
        return actions.updateArticle.mutate(
          {
            articleId: editingId,
            purchased_quantity: bought,
            returned_quantity: returned,
          },
          done,
        );
      }
      case "templates":
        return void createTemplates();
    }
  }

  /** One at a time so the sections keep the order they were ticked in. */
  async function createTemplates() {
    const names = POSTE_TEMPLATES.map((tpl) => tpl.name).filter((n) =>
      pickedTemplates.has(n),
    );
    try {
      for (const name of names) await actions.createPoste.mutateAsync({ name });
      close();
    } catch {
      // The mutation already toasted the error; keep the sheet open.
    }
  }

  /** A new tick starts at the planned quantity, which the buyer then corrects. */
  function togglePurchased(article: ChiffrageArticle, purchased: boolean) {
    actions.updateArticle.mutate({ articleId: article.id, purchased });
  }

  /** The shop / room sheet offers its own delete (the chip long-press is not discoverable). */
  function askDeleteFromSheet() {
    const id = editingId;
    const name = (draft.name ?? "").trim();
    if (!id) return;
    close();
    if (kind === "store")
      setConfirm({
        title: t("chiffrage.deleteStore", { name }),
        run: () => actions.deleteStore.mutate({ storeId: id }),
      });
    else if (kind === "room")
      setConfirm({
        title: t("chiffrage.deleteRoom", { name }),
        run: () => actions.deleteRoom.mutate({ roomId: id }),
      });
  }

  async function pickArticleImage(
    article: ChiffrageArticle,
    source: "camera" | "library",
  ) {
    const result =
      source === "camera" ? await captureImage() : await pickImages(false);
    if (result.status === "denied")
      return showToast(t("invoices.attachments.permissionDenied"), "error");
    if (result.status === "picked")
      actions.uploadArticleImage.mutate({
        articleId: article.id,
        file: result.files[0],
      });
  }

  /** Library pick prefills the quote; the shop is matched by supplier name when the project has it. */
  function applyLibraryPick(picked: PickedProduct) {
    const match = (tree.data?.stores ?? []).find(
      (s) =>
        s.name.trim().toLowerCase() ===
        picked.supplierName.trim().toLowerCase(),
    );
    setDraft((d) => ({
      ...d,
      store_id: match?.id ?? d.store_id ?? "",
      supplier_name: match ? (d.supplier_name ?? "") : picked.supplierName,
      library_product_id: picked.productId,
      product_url: picked.productUrl ?? d.product_url ?? "",
      unit_price_ht: picked.suggestedPrice ?? d.unit_price_ht ?? "",
    }));
    pickerSheet.current?.dismiss();
  }

  if (tree.isPending) return <ActivityIndicator className="mt-8" />;
  const data = tree.data;
  if (!data)
    return <Text className="p-4 text-danger">{t("common.loadError")}</Text>;

  const busy = Object.values(actions).some((m) => m.isPending);
  const storeOptions = data.stores.map((s) => ({ value: s.id, label: s.name }));
  const roomOptions = data.rooms.map((r) => ({ value: r.id, label: r.name }));
  const unitOptions = (units.data ?? []).map((u) => ({
    value: u.symbol,
    label: u.symbol,
  }));

  const renderQuote = (article: ChiffrageArticle, quote: ChiffrageQuote) => (
    <View
      key={quote.id}
      className={`mt-1 flex-row items-center rounded border px-2 py-1 ${quote.is_selected ? "border-primary bg-paper-2" : "border-border"}`}
    >
      {canManage ? (
        <Pressable
          testID={`quote-select-${quote.id}`}
          // Tapping the retained price again un-retains it, so the article
          // goes back to the cheapest price on its own.
          onPress={() =>
            quote.is_selected
              ? actions.unselectQuote.mutate({ quoteId: quote.id })
              : actions.selectQuote.mutate({ quoteId: quote.id })
          }
          accessibilityRole="checkbox"
          accessibilityState={{ checked: quote.is_selected }}
          accessibilityLabel={t(
            quote.is_selected ? "chiffrage.unretain" : "chiffrage.retain",
          )}
          className="mr-2"
        >
          <Text className="text-base">{quote.is_selected ? "◉" : "○"}</Text>
        </Pressable>
      ) : (
        <Text className="mr-2 text-base">{quote.is_selected ? "◉" : "○"}</Text>
      )}
      <Pressable
        className="flex-1"
        onPress={
          canManage
            ? () =>
                open("quote", quote.id, article.id, {
                  unit_price_ht: String(quote.unit_price_ht),
                  tva_rate: String(quote.tva_rate),
                  store_id: quote.store_id ?? "",
                  supplier_name: quote.supplier_name ?? "",
                  library_product_id: quote.library_product_id ?? "",
                  product_url: quote.product_url ?? "",
                  note: quote.note ?? "",
                })
            : undefined
        }
      >
        <Text className="text-sm text-primary">
          {quote.store_id
            ? storeName.get(quote.store_id)
            : (quote.supplier_name ?? t("chiffrage.noShop"))}{" "}
          · {formatMoney(quote.unit_price_ht)} {t("chiffrage.htShort")} ·{" "}
          {formatMoney(quote.unit_price_ttc)} {t("chiffrage.ttcShort")}
        </Text>
        {quote.note ? (
          <Text className="text-xs text-muted-foreground">{quote.note}</Text>
        ) : null}
      </Pressable>
      {canManage ? (
        <Pressable
          testID={`quote-delete-${quote.id}`}
          onPress={() =>
            setConfirm({
              title: t("chiffrage.deleteQuote"),
              run: () => actions.deleteQuote.mutate({ quoteId: quote.id }),
            })
          }
        >
          <Text className="text-xs text-danger">✕</Text>
        </Pressable>
      ) : null}
    </View>
  );

  const renderArticle = (poste: ChiffragePoste, article: ChiffrageArticle) => {
    const image = articleImagePath(id, article);
    const expanded = expandedArticle === article.id;
    return (
      <Card key={article.id} className="mb-2">
        <Pressable
          onPress={() => setExpandedArticle(expanded ? null : article.id)}
          className="flex-row items-center"
        >
          {image ? (
            <AuthedImage
              path={image}
              style={{ width: 40, height: 40, borderRadius: 4, marginRight: 8 }}
              resizeMode="cover"
            />
          ) : null}
          <View className="flex-1">
            <Text className="text-base font-medium text-primary">
              {article.name}
            </Text>
            <Text className="text-xs text-muted-foreground">
              {formatNumber(article.quantity)} {article.unit ?? ""}
              {article.room_id
                ? ` · ${roomName.get(article.room_id) ?? ""}`
                : ""}{" "}
              ·{" "}
              {article.effective_source === "none"
                ? t("chiffrage.unpriced")
                : `${formatMoney(article.total_ttc)} ${t("chiffrage.ttcShort")} (${t(`chiffrage.source.${article.effective_source}`)})`}
            </Text>
          </View>
          <Badge label={String(article.quotes.length)} />
        </Pressable>
        {expanded ? (
          <View className="mt-2">
            {article.quotes.map((quote) => renderQuote(article, quote))}
            {canManage ? (
              <View className="mt-1 flex-row flex-wrap items-center gap-x-1">
                <RowAction
                  testID={`article-add-quote-${article.id}`}
                  label={t("chiffrage.addQuote")}
                  onPress={() =>
                    open("quote", null, article.id, { tva_rate: "20" })
                  }
                />
                <RowAction
                  label={t("common.edit")}
                  onPress={() =>
                    open("article", article.id, poste.id, {
                      name: article.name,
                      quantity: String(article.quantity),
                      unit: article.unit ?? "",
                      room_id: article.room_id ?? "",
                      note: article.note ?? "",
                    })
                  }
                />
                <RowAction
                  label={t("chiffrage.image")}
                  onPress={() => void pickArticleImage(article, "library")}
                />
                <RowAction
                  testID={`article-camera-${article.id}`}
                  label={t("chiffrage.takePhoto")}
                  onPress={() => void pickArticleImage(article, "camera")}
                />
                <RowAction
                  testID={`article-image-url-${article.id}`}
                  label={t("chiffrage.imageFromUrl")}
                  onPress={() => {
                    setImageArticle(article);
                    setImageUrl("");
                    urlSheet.current?.present();
                  }}
                />
                {image ? (
                  <RowAction
                    tone="muted"
                    label={t("chiffrage.removeImage")}
                    onPress={() =>
                      actions.deleteArticleImage.mutate({
                        articleId: article.id,
                      })
                    }
                  />
                ) : null}
                <RowAction
                  tone="danger"
                  label={t("common.delete")}
                  onPress={() =>
                    setConfirm({
                      title: t("chiffrage.deleteArticle", {
                        name: article.name,
                      }),
                      run: () =>
                        actions.deleteArticle.mutate({ articleId: article.id }),
                    })
                  }
                />
              </View>
            ) : null}
          </View>
        ) : null}
      </Card>
    );
  };

  return (
    <View className="flex-1 bg-paper">
      <ScrollView
        refreshControl={pullToRefresh}
        contentContainerClassName="p-4 pb-12"
      >
        <Card className="mb-3">
          <View className="flex-row justify-between">
            <Text className="text-sm text-muted-foreground">
              {t("chiffrage.totalHt")}
            </Text>
            <Text className="text-sm text-primary">
              {formatMoney(data.total_ht)}
            </Text>
          </View>
          <View className="flex-row justify-between">
            <Text className="text-base font-semibold text-primary">
              {t("chiffrage.totalTtc")}
            </Text>
            <Text className="text-base font-semibold text-primary">
              {formatMoney(data.total_ttc)}
            </Text>
          </View>
          {data.unpriced_article_count > 0 ? (
            <Text className="mt-1 text-xs text-warning-ink">
              {t("chiffrage.unpricedCount", {
                count: data.unpriced_article_count,
              })}
            </Text>
          ) : null}
          {pricedBaskets(data.store_baskets).map((basket) => (
            <Text
              key={basket.store_id}
              className="mt-1 text-xs text-muted-foreground"
            >
              {storeName.get(basket.store_id) ?? basket.store_id}:{" "}
              {formatMoney(basket.basket_ttc)} {t("chiffrage.ttcShort")} ·{" "}
              {basket.priced_article_count}/{basket.total_article_count}
              {basket.covers_all ? ` · ${t("chiffrage.coversAll")}` : ""}
            </Text>
          ))}
        </Card>
        <ChiffrageDashboard tree={data} />
        <View className="mb-3 flex-row gap-2">
          <Button
            testID="chiffrage-view-budget"
            label={t("chiffrage.viewBudget")}
            size="sm"
            variant={view === "budget" ? "primary" : "secondary"}
            onPress={() => setView("budget")}
          />
          <Button
            testID="chiffrage-view-shopping"
            label={t("chiffrage.viewShopping")}
            size="sm"
            variant={view === "shopping" ? "primary" : "secondary"}
            onPress={() => setView("shopping")}
          />
        </View>
        {canManage && view === "budget" ? (
          <View className="mb-3 flex-row flex-wrap gap-2">
            <Button
              testID="chiffrage-add-poste"
              label={t("chiffrage.addPoste")}
              size="sm"
              onPress={() => open("poste")}
            />
            <Button
              testID="chiffrage-templates"
              label={t("chiffrage.templates")}
              size="sm"
              variant="secondary"
              onPress={() => {
                setPickedTemplates(new Set());
                open("templates");
              }}
            />
            <Button
              testID="chiffrage-add-store"
              label={t("chiffrage.addStore")}
              size="sm"
              variant="secondary"
              onPress={() => open("store")}
            />
            <Button
              testID="chiffrage-add-room"
              label={t("chiffrage.addRoom")}
              size="sm"
              variant="secondary"
              onPress={() => open("room")}
            />
            <Button
              testID="chiffrage-add-unit"
              label={t("chiffrage.addUnit")}
              size="sm"
              variant="secondary"
              onPress={() => open("unit")}
            />
          </View>
        ) : null}
        {/* Shops and rooms are independent lists: a room declared before any shop exists must
            still be visible, and editable, on its own. */}
        {view === "budget" &&
        (data.stores.length > 0 || data.rooms.length > 0) ? (
          <View className="mb-3 flex-row flex-wrap gap-1">
            {data.stores.map((store: ChiffrageStore) => (
              <Pressable
                key={store.id}
                testID={`chiffrage-store-${store.id}`}
                onPress={
                  canManage
                    ? () =>
                        open("store", store.id, null, {
                          name: store.name,
                          address: store.address ?? "",
                          website_url: store.website_url ?? "",
                        })
                    : undefined
                }
                onLongPress={
                  canManage
                    ? () =>
                        setConfirm({
                          title: t("chiffrage.deleteStore", {
                            name: store.name,
                          }),
                          run: () =>
                            actions.deleteStore.mutate({ storeId: store.id }),
                        })
                    : undefined
                }
              >
                <Badge label={store.name} />
              </Pressable>
            ))}
            {data.rooms.map((room) => (
              <Pressable
                key={room.id}
                testID={`chiffrage-room-${room.id}`}
                onPress={
                  canManage
                    ? () => open("room", room.id, null, { name: room.name })
                    : undefined
                }
                onLongPress={
                  canManage
                    ? () =>
                        setConfirm({
                          title: t("chiffrage.deleteRoom", { name: room.name }),
                          run: () =>
                            actions.deleteRoom.mutate({ roomId: room.id }),
                        })
                    : undefined
                }
              >
                <Badge label={`⌂ ${room.name}`} tone="success" />
              </Pressable>
            ))}
          </View>
        ) : null}
        {data.postes.length === 0 ? (
          <EmptyState
            message={t(canManage ? "chiffrage.none" : "chiffrage.noneReadOnly")}
          />
        ) : null}
        {view === "shopping" && data.postes.length > 0 ? (
          <>
            <Checkbox
              testID="shopping-only-to-buy"
              label={t("chiffrage.onlyToBuy")}
              value={onlyToBuy}
              onChange={setOnlyToBuy}
            />
            <ShoppingList
              tree={data}
              canManage={canManage}
              onlyToBuy={onlyToBuy}
              busy={actions.updateArticle.isPending}
              roomName={roomName}
              onToggle={togglePurchased}
              onEditActual={(article) =>
                open("actual", article.id, null, {
                  bought: formatNumberInput(
                    article.purchased_quantity ?? article.quantity,
                    { maxDecimals: 3, padAmbiguous: false },
                  ),
                  returned:
                    article.returned_quantity == null
                      ? ""
                      : formatNumberInput(article.returned_quantity, {
                          maxDecimals: 3,
                          padAmbiguous: false,
                        }),
                })
              }
            />
          </>
        ) : null}
        {view === "budget"
          ? data.postes.map((poste, index) => (
              <View key={poste.id} className="mb-4">
                <View className="flex-row items-center justify-between border-b border-border py-2">
                  <Pressable
                    className="flex-1"
                    onPress={
                      canManage
                        ? () =>
                            open("poste", poste.id, null, {
                              name: poste.name,
                              note: poste.note ?? "",
                            })
                        : undefined
                    }
                  >
                    <Text className="text-lg font-semibold text-primary">
                      {poste.name}
                    </Text>
                    {poste.note ? (
                      <Text className="text-xs text-muted-foreground">
                        {poste.note}
                      </Text>
                    ) : null}
                  </Pressable>
                  <Text className="text-sm font-medium text-primary">
                    {formatMoney(poste.subtotal_ttc)}
                  </Text>
                </View>
                {canManage ? (
                  <View className="my-1 flex-row flex-wrap items-center gap-x-1">
                    <RowAction
                      testID={`poste-add-article-${poste.id}`}
                      label={t("chiffrage.addArticle")}
                      onPress={() =>
                        open("article", null, poste.id, { quantity: "1" })
                      }
                    />
                    <RowAction
                      label="↑"
                      accessibilityLabel={t("chiffrage.moveUp", {
                        name: poste.name,
                      })}
                      disabled={index === 0}
                      onPress={() => {
                        const move = stepMove(data.postes, index, "up");
                        if (move)
                          actions.reorderPoste.mutate({
                            posteId: poste.id,
                            ...move,
                          });
                      }}
                    />
                    <RowAction
                      label="↓"
                      accessibilityLabel={t("chiffrage.moveDown", {
                        name: poste.name,
                      })}
                      disabled={index === data.postes.length - 1}
                      onPress={() => {
                        const move = stepMove(data.postes, index, "down");
                        if (move)
                          actions.reorderPoste.mutate({
                            posteId: poste.id,
                            ...move,
                          });
                      }}
                    />
                    {/* Delete sits apart from the arrows so a missed ↓ never lands on it. */}
                    <View className="flex-1" />
                    <RowAction
                      tone="danger"
                      label={t("common.delete")}
                      onPress={() =>
                        setConfirm({
                          title: t("chiffrage.deletePoste", {
                            name: poste.name,
                          }),
                          run: () =>
                            actions.deletePoste.mutate({ posteId: poste.id }),
                        })
                      }
                    />
                  </View>
                ) : null}
                {poste.articles.map((article) => renderArticle(poste, article))}
                {pricedBaskets(poste.store_baskets).length > 0 ? (
                  <Text
                    testID={`poste-baskets-${poste.id}`}
                    className="text-xs text-muted-foreground"
                  >
                    {pricedBaskets(poste.store_baskets)
                      .map(
                        (b) =>
                          `${storeName.get(b.store_id) ?? ""} ${formatMoney(b.basket_ttc)}${
                            b.covers_all
                              ? " ✓"
                              : ` (${t("chiffrage.basketPartial", {
                                  priced: b.priced_article_count,
                                  total: b.total_article_count,
                                })})`
                          }`,
                      )
                      .join(" · ")}
                  </Text>
                ) : null}
              </View>
            ))
          : null}
      </ScrollView>

      {canManage ? (
        <>
          <Sheet
            ref={sheet}
            title={kind ? t(`chiffrage.sheet.${kind}`) : ""}
            snapPoints={["80%"]}
          >
            <ScrollView
              contentContainerClassName="p-4"
              keyboardShouldPersistTaps="handled"
            >
              {kind === "templates" ? (
                <>
                  <Text className="mb-3 text-sm text-muted-foreground">
                    {t("chiffrage.templatesHint")}
                  </Text>
                  {POSTE_TEMPLATES.map((tpl) => {
                    const exists = data.postes.some(
                      (p) => normalizeName(p.name) === normalizeName(tpl.name),
                    );
                    return (
                      <Checkbox
                        key={tpl.key}
                        testID={`template-${tpl.key}`}
                        label={`${tpl.name} · ${exists ? t("chiffrage.templateExists") : t(`chiffrage.template.${tpl.key}`)}`}
                        value={exists || pickedTemplates.has(tpl.name)}
                        onChange={(next) => {
                          if (exists) return;
                          setPickedTemplates((prev) => {
                            const copy = new Set(prev);
                            if (next) copy.add(tpl.name);
                            else copy.delete(tpl.name);
                            return copy;
                          });
                        }}
                      />
                    );
                  })}
                </>
              ) : kind === "actual" ? (
                <>
                  <Input
                    testID="article-bought"
                    label={t("chiffrage.boughtQuantity")}
                    value={draft.bought ?? ""}
                    onChangeText={set("bought")}
                    keyboardType="decimal-pad"
                    autoFocus
                  />
                  <Input
                    testID="article-returned"
                    label={t("chiffrage.returnedQuantity")}
                    value={draft.returned ?? ""}
                    onChangeText={set("returned")}
                    keyboardType="decimal-pad"
                  />
                </>
              ) : kind === "quote" ? (
                <>
                  <Button
                    testID="quote-pick-library"
                    label={t("chiffrage.pickFromLibrary")}
                    variant="secondary"
                    size="sm"
                    className="mb-3"
                    onPress={() => pickerSheet.current?.present()}
                  />
                  <Input
                    testID="quote-price"
                    label={t("chiffrage.unitPriceHt")}
                    value={draft.unit_price_ht ?? ""}
                    onChangeText={set("unit_price_ht")}
                    keyboardType="decimal-pad"
                    autoFocus
                  />
                  <Input
                    testID="quote-tva"
                    label={t("invoices.form.vatRate")}
                    value={draft.tva_rate ?? "20"}
                    onChangeText={set("tva_rate")}
                    keyboardType="decimal-pad"
                  />
                  <Select
                    testID="quote-store"
                    clearable
                    label={t("chiffrage.shop")}
                    placeholder={t("chiffrage.noShop")}
                    value={draft.store_id || null}
                    options={storeOptions}
                    onChange={(next) => set("store_id")(next ?? "")}
                  />
                  <Input
                    testID="quote-supplier"
                    maxLength={TEXT_LIMITS.chiffrage.supplierName}
                    label={t("chiffrage.supplierName")}
                    value={draft.supplier_name ?? ""}
                    onChangeText={set("supplier_name")}
                  />
                  <Input
                    testID="quote-url"
                    maxLength={TEXT_LIMITS.chiffrage.url}
                    label={t("chiffrage.productUrl")}
                    value={draft.product_url ?? ""}
                    onChangeText={set("product_url")}
                    autoCapitalize="none"
                    keyboardType="url"
                  />
                  <Input
                    testID="quote-note"
                    maxLength={TEXT_LIMITS.chiffrage.note}
                    label={t("invoices.form.notes")}
                    value={draft.note ?? ""}
                    onChangeText={set("note")}
                    multiline
                  />
                </>
              ) : (
                <>
                  <Input
                    testID="chiffrage-name"
                    label={
                      kind === "unit"
                        ? t("chiffrage.unitSymbol")
                        : t("project.form.name")
                    }
                    value={draft.name ?? ""}
                    onChangeText={set("name")}
                    maxLength={kind ? NAME_LIMIT[kind] : undefined}
                    autoFocus
                  />
                  {kind === "article" ? (
                    <>
                      <Input
                        testID="article-quantity"
                        label={t("invoices.form.quantity")}
                        value={draft.quantity ?? "1"}
                        onChangeText={set("quantity")}
                        keyboardType="decimal-pad"
                      />
                      <Select
                        testID="article-unit"
                        clearable
                        label={t("chiffrage.unit")}
                        placeholder="—"
                        value={draft.unit || null}
                        options={unitOptions}
                        onChange={(next) => set("unit")(next ?? "")}
                      />
                      <Select
                        testID="article-room"
                        clearable
                        label={t("chiffrage.room")}
                        placeholder={t("chiffrage.noRoom")}
                        value={draft.room_id || null}
                        options={roomOptions}
                        onChange={(next) => set("room_id")(next ?? "")}
                      />
                    </>
                  ) : null}
                  {kind === "store" ? (
                    <>
                      <Input
                        testID="store-address"
                        maxLength={TEXT_LIMITS.chiffrage.address}
                        label={t("project.form.address")}
                        value={draft.address ?? ""}
                        onChangeText={set("address")}
                      />
                      <Input
                        testID="store-url"
                        maxLength={TEXT_LIMITS.chiffrage.url}
                        label={t("chiffrage.website")}
                        value={draft.website_url ?? ""}
                        onChangeText={set("website_url")}
                        autoCapitalize="none"
                        keyboardType="url"
                      />
                    </>
                  ) : null}
                  {kind === "poste" || kind === "article" ? (
                    <Input
                      testID="chiffrage-note"
                      maxLength={TEXT_LIMITS.chiffrage.note}
                      label={t("invoices.form.notes")}
                      value={draft.note ?? ""}
                      onChangeText={set("note")}
                      multiline
                    />
                  ) : null}
                </>
              )}
              <Button
                testID="chiffrage-submit"
                label={
                  kind === "templates"
                    ? t("chiffrage.templatesCreate", {
                        count: pickedTemplates.size,
                      })
                    : t("common.save")
                }
                loading={busy}
                disabled={kind === "templates" && pickedTemplates.size === 0}
                onPress={submit}
              />
              {editingId && (kind === "store" || kind === "room") ? (
                <Button
                  testID="chiffrage-sheet-delete"
                  label={t("common.delete")}
                  variant="danger"
                  className="mt-3"
                  onPress={() => askDeleteFromSheet()}
                />
              ) : null}
            </ScrollView>
          </Sheet>
          <LibraryProductPickerSheet
            ref={pickerSheet}
            companyId={project.data?.company_id ?? null}
            onPick={applyLibraryPick}
          />
          <Sheet
            ref={urlSheet}
            title={t("chiffrage.imageFromUrl")}
            snapPoints={["40%"]}
          >
            <View className="p-4">
              <Input
                testID="article-image-url-input"
                maxLength={TEXT_LIMITS.chiffrage.imageUrl}
                label={t("chiffrage.imageUrl")}
                value={imageUrl}
                onChangeText={setImageUrl}
                autoCapitalize="none"
                keyboardType="url"
                placeholder="https://"
              />
              <Button
                testID="article-image-url-submit"
                label={t("common.save")}
                loading={actions.setArticleImageFromUrl.isPending}
                disabled={!imageUrl.trim()}
                onPress={() =>
                  imageArticle &&
                  actions.setArticleImageFromUrl.mutate(
                    { articleId: imageArticle.id, url: imageUrl.trim() },
                    { onSuccess: () => urlSheet.current?.dismiss() },
                  )
                }
              />
            </View>
          </Sheet>
          <ConfirmDialog
            visible={confirm !== null}
            title={confirm?.title ?? ""}
            confirmLabel={t("common.delete")}
            cancelLabel={t("common.cancel")}
            destructive
            onCancel={() => setConfirm(null)}
            onConfirm={() => {
              confirm?.run();
              setConfirm(null);
            }}
          />
        </>
      ) : null}
    </View>
  );
}

/** A row action with a 44 pt tap target (the bare 12–14 px text links were hard to hit). */
function RowAction({
  label,
  onPress,
  tone = "primary",
  disabled = false,
  testID,
  accessibilityLabel,
}: {
  label: string;
  onPress: () => void;
  tone?: "primary" | "muted" | "danger";
  disabled?: boolean;
  testID?: string;
  accessibilityLabel?: string;
}) {
  const color = disabled
    ? "text-muted-foreground"
    : tone === "danger"
      ? "text-danger"
      : tone === "muted"
        ? "text-muted-foreground"
        : "text-primary";
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      hitSlop={4}
      className="min-h-[44px] min-w-[44px] items-center justify-center px-2"
    >
      <Text className={`text-sm ${color}`}>{label}</Text>
    </Pressable>
  );
}
