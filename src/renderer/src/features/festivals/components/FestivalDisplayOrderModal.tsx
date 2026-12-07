import { HolderOutlined } from "@ant-design/icons";
import { DndContext, type DragEndEvent } from "@dnd-kit/core";
import { restrictToVerticalAxis } from "@dnd-kit/modifiers";
import { SortableContext, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { useUpdateFestivalDisplayOrder } from "@renderer/hooks/festivals/useFestivalMutations";
import { useFestivalDisplayOrder } from "@renderer/hooks/festivals/useFestivals";
import { useAntdApp } from "@renderer/hooks/useAntdApp";
import type { FestivalDisplayOrderItem } from "@shared/types";
import { Alert, Button, Empty, Modal, Spin, Tag } from "antd";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import {
  classifyFestivalError,
  DISPLAY_ORDER_STATUS_COLOR,
  DISPLAY_ORDER_STATUS_LABEL,
  formatDayRange,
  getFestivalErrorMessage,
  isSameIdOrder,
  moveById,
  toDisplayOrderDto,
  type FestivalError
} from "../festival.utils";
import { createSortAccessibility, useFestivalSortSensors } from "./festivalSortable";

const MODAL_CLASS_NAMES = {
  wrapper: "py-4",
  container: "flex max-h-[calc(100vh-32px)] flex-col overflow-hidden p-0!",
  header:
    "mb-0! border-b border-slate-200 px-5 py-3 dark:border-app-border dark:bg-app-bg-container",
  body: "flex min-h-0 flex-1 flex-col gap-3 overflow-hidden px-5! py-3! dark:bg-app-bg-container",
  footer:
    "mt-0! border-t border-slate-200 px-5 py-2.5 dark:border-app-border dark:bg-app-bg-container"
};

const SortableFestivalRow = ({
  item,
  position,
  editable
}: {
  item: FestivalDisplayOrderItem;
  position: number;
  editable: boolean;
}) => {
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging
  } = useSortable({ id: item.id, disabled: !editable });
  const style: CSSProperties = {
    transform: CSS.Translate.toString(transform),
    transition,
    ...(isDragging ? { position: "relative", zIndex: 20 } : {})
  };

  return (
    <li
      ref={setNodeRef}
      style={style}
      data-testid="festival-order-row"
      data-festival-id={item.id}
      className={`flex min-w-0 items-center gap-2 rounded-md border px-2 py-1.5 ${
        isDragging
          ? "border-blue-400 bg-blue-50 shadow-md dark:bg-slate-800"
          : "border-slate-200 bg-white dark:border-app-border dark:bg-app-bg-container"
      }`}
    >
      <Button
        type="text"
        size="small"
        aria-label={`Kéo để đổi thứ tự ${item.name}`}
        disabled={!editable}
        icon={<HolderOutlined />}
        className={editable ? "cursor-grab! touch-none" : ""}
        ref={setActivatorNodeRef}
        {...(editable ? { ...attributes, ...listeners } : {})}
      />
      <span className="w-6 shrink-0 text-right text-xs text-slate-500 tabular-nums dark:text-slate-400">
        {position}
      </span>
      <div className="min-w-0 flex-1">
        <div className="truncate font-medium" title={item.name}>
          {item.name}
        </div>
        <div className="text-xs text-slate-500 dark:text-slate-400">
          Diễn ra {formatDayRange(item.startDate, item.endDate)}
        </div>
      </div>
      <Tag className="m-0! shrink-0" color={DISPLAY_ORDER_STATUS_COLOR[item.displayStatus]}>
        {DISPLAY_ORDER_STATUS_LABEL[item.displayStatus]}
      </Tag>
    </li>
  );
};

interface FestivalDisplayOrderModalProps {
  open: boolean;
  /** `update` permission: without it the list is read-only and there is no Save button. */
  canUpdate: boolean;
  onClose: () => void;
}

/**
 * "Sắp xếp hiển thị": website order of the published, not expired festivals. The whole list is sent on save
 * (`PATCH /display-order` with each event's version); a 409 `FESTIVAL_ORDER_CHANGED` keeps the local order until
 * the user reloads.
 */
const FestivalDisplayOrderModal = ({
  open,
  canUpdate,
  onClose
}: FestivalDisplayOrderModalProps) => {
  const { message, modal } = useAntdApp();
  const sensors = useFestivalSortSensors();
  const query = useFestivalDisplayOrder(open);
  const saveOrder = useUpdateFestivalDisplayOrder();
  const [items, setItems] = useState<FestivalDisplayOrderItem[]>([]);
  const [saved, setSaved] = useState<FestivalDisplayOrderItem[]>([]);
  const [saveError, setSaveError] = useState<FestivalError | null>(null);
  const [isReloading, setIsReloading] = useState(false);
  const loadedRef = useRef(false);
  const isSaving = saveOrder.isPending;
  const isDirty = !isSameIdOrder(items, saved);

  const load = (next: FestivalDisplayOrderItem[]) => {
    setItems(next);
    setSaved(next);
    setSaveError(null);
  };

  // Load once per opening: later refetches (e.g. list invalidation) must not overwrite the user's drag.
  useEffect(() => {
    if (!open) {
      loadedRef.current = false;
      return;
    }
    if (loadedRef.current || !query.data || query.isFetching) return;
    loadedRef.current = true;
    setItems(query.data.items);
    setSaved(query.data.items);
    setSaveError(null);
  }, [open, query.data, query.isFetching]);

  const reload = async () => {
    setIsReloading(true);
    try {
      const result = await query.refetch();
      if (result.data) load(result.data.items);
      else if (result.error)
        message.error(getFestivalErrorMessage(result.error, "Không tải lại được thứ tự hiển thị"));
    } finally {
      setIsReloading(false);
    }
  };

  const positionOf = (id: unknown) => items.findIndex((item) => item.id === id);
  const accessibility = createSortAccessibility(
    (id) => items[positionOf(id)]?.name ?? `Liên hoan phim #${id}`,
    (id) => positionOf(id) + 1
  );

  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    setItems((current) => moveById(current, Number(active.id), Number(over.id)));
  };

  const save = async () => {
    if (!canUpdate || !isDirty || isSaving) return;
    setSaveError(null);
    try {
      await saveOrder.mutateAsync(toDisplayOrderDto(items));
      message.success("Đã lưu thứ tự hiển thị Liên hoan phim");
      onClose();
    } catch (error) {
      setSaveError(classifyFestivalError(error, "Không lưu được thứ tự hiển thị"));
    }
  };

  const requestClose = () => {
    if (isSaving) return;
    if (!isDirty || !canUpdate) {
      onClose();
      return;
    }
    modal.confirm({
      title: "Bỏ thứ tự chưa lưu?",
      content: "Thứ tự hiển thị bạn vừa sắp xếp sẽ không được lưu.",
      okText: "Bỏ thay đổi",
      okButtonProps: { danger: true },
      cancelText: "Tiếp tục sắp xếp",
      onOk: onClose
    });
  };

  const isInitialLoading = !loadedRef.current && (query.isPending || query.isFetching);
  const loadError = !loadedRef.current && query.isError;

  return (
    <Modal
      open={open}
      title="Sắp xếp hiển thị Liên hoan phim"
      width="min(640px, calc(100vw - 32px))"
      onCancel={requestClose}
      destroyOnHidden
      centered
      mask={{ closable: false }}
      classNames={MODAL_CLASS_NAMES}
      footer={
        <div className="flex justify-end gap-2">
          <Button onClick={requestClose} disabled={isSaving}>
            {canUpdate ? "Hủy" : "Đóng"}
          </Button>
          {canUpdate && (
            <Button
              type="primary"
              loading={isSaving}
              disabled={!isDirty || isReloading || saveError?.kind === "orderChanged"}
              onClick={() => void save()}
            >
              Lưu thứ tự
            </Button>
          )}
        </div>
      }
    >
      <div className="text-xs text-slate-500 dark:text-slate-400">
        Thứ tự trên website của các Liên hoan phim đang công khai và chưa hết hạn hiển thị.
        {canUpdate
          ? " Kéo biểu tượng ⠿ (hoặc Space + phím mũi tên) để đổi vị trí."
          : " Bạn chỉ có quyền xem thứ tự."}
      </div>
      {saveError?.kind === "orderChanged" && (
        <Alert
          type="warning"
          showIcon
          title="Danh sách Liên hoan phim vừa thay đổi"
          description={`${saveError.message} Tải lại để lấy danh sách mới nhất (thứ tự bạn vừa sắp xếp sẽ bị bỏ).`}
          action={
            <Button size="small" loading={isReloading} onClick={() => void reload()}>
              Tải lại
            </Button>
          }
        />
      )}
      {saveError && saveError.kind !== "orderChanged" && (
        <Alert type="error" showIcon title={saveError.message} />
      )}
      {loadError ? (
        <Alert
          type="error"
          showIcon
          title={getFestivalErrorMessage(query.error, "Không tải được thứ tự hiển thị")}
          action={
            <Button size="small" onClick={() => void query.refetch()}>
              Thử lại
            </Button>
          }
        />
      ) : isInitialLoading ? (
        <div className="flex justify-center py-10">
          <Spin />
        </div>
      ) : items.length === 0 ? (
        <Empty
          image={Empty.PRESENTED_IMAGE_SIMPLE}
          description="Không có Liên hoan phim nào đang công khai và còn hạn hiển thị."
        />
      ) : (
        <Spin
          spinning={isReloading}
          classNames={{
            root: "flex min-h-0 flex-1 flex-col",
            container: "flex min-h-0 flex-1 flex-col"
          }}
        >
          <DndContext
            sensors={sensors}
            modifiers={[restrictToVerticalAxis]}
            accessibility={accessibility}
            onDragEnd={onDragEnd}
          >
            <SortableContext
              items={items.map((item) => item.id)}
              strategy={verticalListSortingStrategy}
            >
              <ol
                aria-label="Thứ tự hiển thị Liên hoan phim"
                data-testid="festival-order-list"
                className="m-0 flex min-h-0 flex-1 list-none flex-col gap-1.5 overflow-y-auto p-0 pr-1"
              >
                {items.map((item, index) => (
                  <SortableFestivalRow
                    key={item.id}
                    item={item}
                    position={index + 1}
                    editable={canUpdate && !isSaving}
                  />
                ))}
              </ol>
            </SortableContext>
          </DndContext>
        </Spin>
      )}
    </Modal>
  );
};

export default FestivalDisplayOrderModal;
