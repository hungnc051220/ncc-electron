import Icon, { MoreOutlined } from "@ant-design/icons";
import AppBreadcrumb from "@renderer/components/AppBreadcrumb";
import AutoHeightTable from "@renderer/components/AutoHeightTable";
import PageHeader from "@renderer/components/PageHeader";
import RefreshButton from "@renderer/components/RefreshButton";
import {
  useDeleteFestival,
  usePublishFestival
} from "@renderer/hooks/festivals/useFestivalMutations";
import { useFestivalPage } from "@renderer/hooks/festivals/useFestivals";
import { useAntdApp } from "@renderer/hooks/useAntdApp";
import { useDebounce } from "@renderer/hooks/useDebounce";
import { formatNumber } from "@renderer/lib/utils";
import { usePermission } from "@renderer/permissions/usePermission";
import type {
  FestivalDisplayStatus,
  FestivalEventStatus,
  FestivalListItem,
  FestivalListQuery
} from "@shared/types";
import {
  Alert,
  Button,
  Dropdown,
  Input,
  Select,
  Switch,
  Tag,
  Tooltip,
  type MenuProps,
  type TableProps
} from "antd";
import { ArrowDownUp, Eye, PlusIcon, SquarePen, Trash2, TriangleAlert } from "lucide-react";
import { useCallback, useMemo, useState } from "react";
import FestivalDisplayOrderModal from "./components/FestivalDisplayOrderModal";
import FestivalFormModal from "./components/FestivalFormModal";
import {
  canEditAnything,
  classifyFestivalError,
  DISPLAY_STATUS_COLOR,
  DISPLAY_STATUS_LABEL,
  EVENT_STATUS_COLOR,
  EVENT_STATUS_LABEL,
  formatDayRange,
  resolveFestivalPermissions,
  runWithImpactConfirmation
} from "./festival.utils";
import { useFestivalImpactConfirm } from "./useFestivalImpactConfirm";

type EventFilter = FestivalEventStatus | "ALL";
type DisplayFilter = FestivalDisplayStatus | "ALL";

const EVENT_FILTER_OPTIONS = [
  { value: "ALL", label: "Mọi trạng thái sự kiện" },
  ...(Object.keys(EVENT_STATUS_LABEL) as FestivalEventStatus[]).map((value) => ({
    value,
    label: EVENT_STATUS_LABEL[value]
  }))
];

const DISPLAY_FILTER_OPTIONS = [
  { value: "ALL", label: "Mọi trạng thái hiển thị" },
  ...(Object.keys(DISPLAY_STATUS_LABEL) as FestivalDisplayStatus[]).map((value) => ({
    value,
    label: DISPLAY_STATUS_LABEL[value]
  }))
];

const FestivalsPage = () => {
  const { modal, message } = useAntdApp();
  const { can } = usePermission();
  const permissions = useMemo(() => resolveFestivalPermissions(can), [can]);
  const confirmImpact = useFestivalImpactConfirm();
  const [keyword, setKeyword] = useState("");
  const debouncedKeyword = useDebounce(keyword.trim(), 400);
  const [eventStatus, setEventStatus] = useState<EventFilter>("ALL");
  const [displayStatus, setDisplayStatus] = useState<DisplayFilter>("ALL");
  const [current, setCurrent] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [dialog, setDialog] = useState<{ open: boolean; festivalId: number | null }>({
    open: false,
    festivalId: null
  });
  const [pendingPublishId, setPendingPublishId] = useState<number | null>(null);
  const [isOrderOpen, setIsOrderOpen] = useState(false);

  const query = useMemo<FestivalListQuery>(
    () => ({
      keyword: debouncedKeyword || undefined,
      eventStatus: eventStatus === "ALL" ? undefined : eventStatus,
      displayStatus: displayStatus === "ALL" ? undefined : displayStatus,
      current,
      pageSize
    }),
    [current, debouncedKeyword, displayStatus, eventStatus, pageSize]
  );

  const page = useFestivalPage(query, permissions.canRead);
  const publishFestival = usePublishFestival();
  const deleteFestival = useDeleteFestival();
  const hasFilter = !!debouncedKeyword || eventStatus !== "ALL" || displayStatus !== "ALL";
  const canEdit = canEditAnything(permissions);

  const openCreate = useCallback(() => setDialog({ open: true, festivalId: null }), []);
  const openEdit = useCallback(
    (festival: FestivalListItem) => setDialog({ open: true, festivalId: festival.id }),
    []
  );
  const closeDialog = useCallback(() => setDialog((prev) => ({ ...prev, open: false })), []);

  const showActionError = (error: unknown, fallback: string) => {
    const classified = classifyFestivalError(error, fallback);
    if (classified.kind === "changed" || classified.kind === "notFound") {
      message.warning(`${classified.message} Danh sách đã được tải lại.`);
      return;
    }
    message.error(classified.message);
  };

  const togglePublish = (festival: FestivalListItem) => {
    const publishing = !festival.isPublished;
    modal.confirm({
      title: publishing
        ? `Công khai “${festival.name}” trên website?`
        : `Ẩn “${festival.name}” khỏi website?`,
      content: publishing
        ? `Website sẽ tự hiện Liên hoan phim từ ${formatDayRange(festival.displayFrom, festival.displayTo)} (giờ Việt Nam).`
        : "Liên hoan phim và các phim chỉ thuộc Liên hoan phim này sẽ không còn hiện trên trang /festivals. Suất chiếu, đơn hàng, ghế và thanh toán không bị ảnh hưởng.",
      okText: publishing ? "Công khai" : "Ẩn khỏi website",
      cancelText: "Hủy",
      onOk: async () => {
        setPendingPublishId(festival.id);
        try {
          const outcome = await runWithImpactConfirmation(
            (acknowledgeImpact) =>
              publishFestival.mutateAsync({
                id: festival.id,
                dto: {
                  isPublished: publishing,
                  version: festival.version,
                  ...(acknowledgeImpact ? { acknowledgeImpact: true } : {})
                }
              }),
            confirmImpact
          );
          if (outcome.status === "done") {
            message.success(publishing ? "Đã công khai Liên hoan phim" : "Đã ẩn Liên hoan phim");
          }
        } catch (error) {
          showActionError(
            error,
            publishing ? "Không công khai được Liên hoan phim" : "Không ẩn được Liên hoan phim"
          );
        } finally {
          setPendingPublishId(null);
        }
      }
    });
  };

  const remove = (festival: FestivalListItem) => {
    modal.confirm({
      title: `Xóa Liên hoan phim “${festival.name}”?`,
      content:
        "Liên hoan phim sẽ bị xóa khỏi danh sách quản lý và website. Phim, suất chiếu, đơn hàng, ghế và thanh toán không bị xóa hay thay đổi.",
      okText: "Xóa",
      okButtonProps: { danger: true },
      cancelText: "Hủy",
      onOk: async () => {
        try {
          const outcome = await runWithImpactConfirmation(
            (acknowledgeImpact) =>
              deleteFestival.mutateAsync({
                id: festival.id,
                version: festival.version,
                acknowledgeImpact
              }),
            confirmImpact
          );
          if (outcome.status === "done") message.success("Đã xóa Liên hoan phim");
        } catch (error) {
          showActionError(error, "Không xóa được Liên hoan phim");
        }
      }
    });
  };

  const actionItems = (): MenuProps["items"] => [
    canEdit
      ? { key: "edit", icon: <SquarePen size={16} />, label: "Sửa" }
      : { key: "edit", icon: <Eye size={16} />, label: "Xem chi tiết" },
    ...(permissions.canDelete
      ? [{ key: "delete", icon: <Trash2 size={16} />, label: "Xóa", danger: true }]
      : [])
  ];

  const columns: TableProps<FestivalListItem>["columns"] = [
    {
      title: "STT",
      key: "no",
      align: "center",
      width: 50,
      render: (_, __, index) => (current - 1) * pageSize + index + 1
    },
    {
      title: "Tên Liên hoan phim",
      key: "name",
      width: 240,
      render: (_, record) => (
        <button
          type="button"
          className="cursor-pointer border-0 bg-transparent p-0 text-left font-medium text-inherit hover:text-blue-600 dark:hover:text-blue-400"
          onClick={() => openEdit(record)}
        >
          {record.name}
        </button>
      )
    },
    {
      title: "Ngày diễn ra",
      key: "eventDays",
      width: 170,
      render: (_, record) => (
        <div className="flex flex-col items-start gap-1">
          <span className="whitespace-nowrap">
            {formatDayRange(record.startDate, record.endDate)}
          </span>
          <Tag className="m-0!" color={EVENT_STATUS_COLOR[record.eventStatus]}>
            {EVENT_STATUS_LABEL[record.eventStatus]}
          </Tag>
        </div>
      )
    },
    {
      title: "Hiển thị website",
      key: "displayDays",
      width: 180,
      render: (_, record) => (
        <div className="flex flex-col items-start gap-1">
          <span className="whitespace-nowrap">
            {formatDayRange(record.displayFrom, record.displayTo)}
          </span>
          <Tag className="m-0!" color={DISPLAY_STATUS_COLOR[record.displayStatus]}>
            {DISPLAY_STATUS_LABEL[record.displayStatus]}
          </Tag>
        </div>
      )
    },
    {
      title: "Phim",
      key: "films",
      width: 150,
      render: (_, record) => (
        <div className="text-xs leading-5">
          <div>
            <b className="text-sm">{record.filmCount}</b> phim
            {record.filmCount > 0 && ` · ${record.publishedFilmCount} đang hiện`}
          </div>
          {record.invalidFilmCount > 0 && (
            <Tooltip title="Phim không còn trạng thái Liên hoan phim, đã bị xóa hoặc đang ẩn/tắt bán online: vẫn nằm trong danh sách nhưng không hiện trên website.">
              <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400">
                <TriangleAlert size={12} /> {record.invalidFilmCount} phim cần kiểm tra
              </span>
            </Tooltip>
          )}
        </div>
      )
    },
    {
      title: "Công khai",
      key: "isPublished",
      width: 96,
      align: "center",
      render: (_, record) => (
        <Tooltip title={permissions.canApprove ? undefined : "Cần quyền “Duyệt” để công khai/ẩn"}>
          <Switch
            size="small"
            checked={record.isPublished}
            disabled={!permissions.canApprove}
            loading={pendingPublishId === record.id}
            aria-label={`Công khai ${record.name}`}
            onChange={() => togglePublish(record)}
          />
        </Tooltip>
      )
    },
    {
      title: "",
      key: "operation",
      width: 50,
      align: "center",
      fixed: "right",
      render: (_, record) => (
        <Dropdown
          arrow
          trigger={["click"]}
          menu={{
            items: actionItems(),
            onClick: ({ key }) => (key === "edit" ? openEdit(record) : remove(record))
          }}
        >
          <Button
            type="text"
            size="small"
            aria-label={`Thao tác ${record.name}`}
            icon={<MoreOutlined />}
          />
        </Dropdown>
      )
    }
  ];

  const emptyText = page.isError ? (
    <div className="py-6">
      <Alert
        type="error"
        showIcon
        title={classifyFestivalError(page.error, "Không tải được danh sách Liên hoan phim").message}
        action={
          <Button size="small" onClick={() => void page.refetch()}>
            Thử lại
          </Button>
        }
      />
    </div>
  ) : hasFilter ? (
    <div className="py-6 text-slate-500 dark:text-slate-400">
      Không có Liên hoan phim phù hợp với bộ lọc.
    </div>
  ) : (
    <div className="py-6 text-slate-500 dark:text-slate-400">
      Chưa có Liên hoan phim nào.
      {permissions.canCreate && (
        <div className="mt-2">
          <Button type="primary" onClick={openCreate}>
            Thêm Liên hoan phim đầu tiên
          </Button>
        </div>
      )}
    </div>
  );

  return (
    <div className="flex h-full min-h-0 flex-col gap-3 overflow-hidden px-4 pt-4">
      <PageHeader
        left={<AppBreadcrumb />}
        right={
          permissions.canRead ? (
            <>
              <RefreshButton loading={page.isFetching} onRefresh={() => page.refetch()} />
              <Button onClick={() => setIsOrderOpen(true)} icon={<Icon component={ArrowDownUp} />}>
                Sắp xếp hiển thị
              </Button>
              {permissions.canCreate && (
                <Button type="primary" onClick={openCreate} icon={<Icon component={PlusIcon} />}>
                  Thêm Liên hoan phim
                </Button>
              )}
            </>
          ) : null
        }
      />
      {!permissions.canRead ? (
        <Alert
          type="warning"
          showIcon
          title="Bạn chưa được cấp quyền xem Liên hoan phim"
          description="Liên hệ quản trị viên cấp quyền “Truy cập”, “Xem DS” hoặc “Chi tiết” của mục Quản lý Liên hoan phim."
        />
      ) : (
        <>
          <Alert
            type="info"
            showIcon
            title="Liên hoan phim hiện trên trang /festivals của website khi đã Công khai và trong khoảng ngày hiển thị (giờ Việt Nam). Ngày diễn ra chỉ là thời gian tổ chức sự kiện."
          />
          <div className="flex flex-wrap items-center gap-2">
            <Input.Search
              allowClear
              aria-label="Tìm theo tên Liên hoan phim"
              placeholder="Tìm theo tên Liên hoan phim"
              className="w-64! max-w-full"
              value={keyword}
              onChange={(event) => {
                setKeyword(event.target.value);
                setCurrent(1);
              }}
              onSearch={(value) => {
                setKeyword(value);
                setCurrent(1);
              }}
            />
            <Select<EventFilter>
              aria-label="Lọc theo trạng thái sự kiện"
              value={eventStatus}
              className="w-52"
              options={EVENT_FILTER_OPTIONS}
              onChange={(value) => {
                setEventStatus(value);
                setCurrent(1);
              }}
            />
            <Select<DisplayFilter>
              aria-label="Lọc theo trạng thái hiển thị"
              value={displayStatus}
              className="w-56"
              options={DISPLAY_FILTER_OPTIONS}
              onChange={(value) => {
                setDisplayStatus(value);
                setCurrent(1);
              }}
            />
          </div>
          <AutoHeightTable<FestivalListItem>
            rowKey="id"
            dataSource={page.isError ? [] : (page.data?.data ?? [])}
            columns={columns}
            bordered
            size="small"
            loading={page.isFetching}
            locale={{ emptyText }}
            scroll={{ x: 940 }}
            pagination={{
              current,
              pageSize,
              total: page.data?.total ?? 0,
              size: "middle",
              pageSizeOptions: [20, 50, 100],
              showSizeChanger: true,
              onChange: (nextPage, nextPageSize) => {
                setCurrent(nextPageSize !== pageSize ? 1 : nextPage);
                setPageSize(nextPageSize);
              },
              showTotal: (total) => `Tổng ${formatNumber(total)} Liên hoan phim`
            }}
          />
        </>
      )}
      {dialog.open && (
        <FestivalFormModal
          open={dialog.open}
          festivalId={dialog.festivalId}
          permissions={permissions}
          onClose={closeDialog}
        />
      )}
      {isOrderOpen && (
        <FestivalDisplayOrderModal
          open={isOrderOpen}
          canUpdate={permissions.canUpdate}
          onClose={() => setIsOrderOpen(false)}
        />
      )}
    </div>
  );
};

export default FestivalsPage;
