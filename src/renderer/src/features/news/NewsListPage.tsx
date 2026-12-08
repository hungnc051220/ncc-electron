import Icon, { MoreOutlined } from "@ant-design/icons";
import AppBreadcrumb from "@renderer/components/AppBreadcrumb";
import AutoHeightTable from "@renderer/components/AutoHeightTable";
import PageHeader from "@renderer/components/PageHeader";
import RefreshButton from "@renderer/components/RefreshButton";
import { useNewsCategories, useNewsOptions, useNewsPage } from "@renderer/hooks/news/useNews";
import { usePublishNews } from "@renderer/hooks/news/useNewsMutations";
import { useAntdApp } from "@renderer/hooks/useAntdApp";
import { useDebounce } from "@renderer/hooks/useDebounce";
import { formatNumber } from "@renderer/lib/utils";
import { usePermission } from "@renderer/permissions/usePermission";
import type { NewsListItem, NewsListQuery, NewsTab } from "@shared/types";
import {
  Alert,
  Button,
  Dropdown,
  Image,
  Input,
  Select,
  Switch,
  Tabs,
  Tag,
  Tooltip,
  type MenuProps,
  type TableProps
} from "antd";
import { Eye, PlusIcon, SquarePen } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router";
import {
  classifyNewsError,
  formatNewsDateTime,
  HIDE_NOT_EFFECTIVE_WARNING,
  resolveNewsPermissions,
  WEBSITE_STATUS_COLOR,
  WEBSITE_STATUS_HINT,
  WEBSITE_STATUS_LABEL
} from "./news.utils";

type PublishedFilter = "ALL" | "true" | "false";

const PUBLISHED_OPTIONS: { value: PublishedFilter; label: string }[] = [
  { value: "ALL", label: "Mọi trạng thái" },
  { value: "true", label: "Công khai" },
  { value: "false", label: "Đang ẩn" }
];

const DEFAULT_TAB: NewsTab = "news";
const PAGE_SIZES = [20, 50, 100];

const toInt = (value: string | null, fallback: number) => {
  const number = Number(value);
  return Number.isInteger(number) && number > 0 ? number : fallback;
};

/** Bộ lọc nằm trên URL để quay lại từ trang sửa vẫn giữ tab/trang/từ khóa. */
const useListState = () => {
  const [params, setParams] = useSearchParams();
  const state = {
    tab: (params.get("tab") as NewsTab | null) ?? DEFAULT_TAB,
    zoneId: toInt(params.get("zoneId"), 0) || undefined,
    published: (params.get("published") as PublishedFilter | null) ?? "ALL",
    keyword: params.get("keyword") ?? "",
    current: toInt(params.get("current"), 1),
    pageSize: PAGE_SIZES.includes(toInt(params.get("pageSize"), 20))
      ? toInt(params.get("pageSize"), 20)
      : 20
  };
  const update = (patch: Partial<typeof state>) => {
    const next = { ...state, ...patch };
    const entries: [string, string][] = [
      ["tab", next.tab],
      ["zoneId", next.zoneId ? String(next.zoneId) : ""],
      ["published", next.published === "ALL" ? "" : next.published],
      ["keyword", next.keyword],
      ["current", next.current > 1 ? String(next.current) : ""],
      ["pageSize", next.pageSize !== 20 ? String(next.pageSize) : ""]
    ];
    setParams(
      entries.filter(([, value]) => value !== ""),
      { replace: true }
    );
  };
  return { state, update, search: params.toString() };
};

const NewsListPage = () => {
  const navigate = useNavigate();
  const { modal, message } = useAntdApp();
  const { can } = usePermission();
  const permissions = useMemo(() => resolveNewsPermissions(can), [can]);
  const { state, update, search } = useListState();
  const [keyword, setKeyword] = useState(state.keyword);
  const debouncedKeyword = useDebounce(keyword.trim(), 400);
  const [pendingPublishId, setPendingPublishId] = useState<number | null>(null);

  useEffect(() => {
    if (debouncedKeyword !== state.keyword) update({ keyword: debouncedKeyword, current: 1 });
    // Chỉ đồng bộ khi từ khóa (đã debounce) đổi.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedKeyword]);

  const options = useNewsOptions(permissions.canRead);
  const categories = useNewsCategories(permissions.canRead);
  const { tab, zoneId, keyword: keywordParam, published, current, pageSize } = state;
  const query = useMemo<NewsListQuery>(
    () => ({
      tab,
      zoneId,
      keyword: keywordParam || undefined,
      published: published === "ALL" ? undefined : published === "true",
      current,
      pageSize
    }),
    [current, keywordParam, pageSize, published, tab, zoneId]
  );
  const page = useNewsPage(query, permissions.canRead);
  const publishNews = usePublishNews();

  const zoneOptions = useMemo(
    () =>
      (categories.data?.data ?? [])
        .filter((category) => category.tab === state.tab)
        .map((category) => ({
          value: category.id,
          label: `${category.name}${category.deleted ? " (đã xóa)" : ""} · ${formatNumber(category.articleCount)}`
        })),
    [categories.data, state.tab]
  );

  const returnTo = `/news${search ? `?${search}` : ""}`;
  const openDetail = (record: NewsListItem) =>
    navigate(`/news/${record.id}`, { state: { returnTo } });
  const openEdit = (record: NewsListItem) =>
    navigate(`/news/${record.id}/edit`, { state: { returnTo } });
  const openCreate = () =>
    navigate(`/news/new?zoneId=${state.zoneId ?? ""}&tab=${state.tab}`, { state: { returnTo } });

  const togglePublish = (record: NewsListItem) => {
    const publishing = !record.published;
    modal.confirm({
      title: publishing ? `Công khai “${record.title}”?` : `Ẩn “${record.title}”?`,
      content: publishing
        ? "Bài viết hiện trên website/app khi đã Công khai và trong khoảng ngày hiển thị (giờ Việt Nam)."
        : record.hideEffective
          ? "Bài viết sẽ không còn hiện trong danh sách của website/app. Đường dẫn trực tiếp đến bài viết vẫn mở được."
          : HIDE_NOT_EFFECTIVE_WARNING,
      okText: publishing ? "Công khai" : "Ẩn",
      cancelText: "Hủy",
      onOk: async () => {
        setPendingPublishId(record.id);
        try {
          await publishNews.mutateAsync({ id: record.id, dto: { published: publishing } });
          message.success(publishing ? "Đã công khai bài viết" : "Đã ẩn bài viết");
        } catch (error) {
          const classified = classifyNewsError(
            error,
            publishing ? "Không công khai được bài viết" : "Không ẩn được bài viết"
          );
          if (classified.kind === "notFound")
            message.warning(`${classified.message} Danh sách đã được tải lại.`);
          else message.error(classified.message);
        } finally {
          setPendingPublishId(null);
        }
      }
    });
  };

  const actionItems: MenuProps["items"] = [
    { key: "view", icon: <Eye size={16} />, label: "Xem chi tiết" },
    ...(permissions.canUpdate ? [{ key: "edit", icon: <SquarePen size={16} />, label: "Sửa" }] : [])
  ];

  const columns: TableProps<NewsListItem>["columns"] = [
    {
      title: "STT",
      key: "no",
      align: "center",
      width: 56,
      render: (_, __, index) => (state.current - 1) * state.pageSize + index + 1
    },
    {
      title: "Ảnh",
      key: "cover",
      width: 92,
      align: "center",
      render: (_, record) =>
        record.coverUrl ? (
          <Image
            src={record.coverUrl}
            alt=""
            width={72}
            height={48}
            className="rounded object-cover"
            fallback="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='72' height='48'/%3E"
          />
        ) : (
          <span className="text-xs text-slate-400">Không ảnh</span>
        )
    },
    {
      title: "Tiêu đề",
      key: "title",
      width: 320,
      render: (_, record) => (
        <div className="flex flex-col items-start gap-1">
          <button
            type="button"
            className="cursor-pointer border-0 bg-transparent p-0 text-left font-medium text-inherit hover:text-blue-600 dark:hover:text-blue-400"
            onClick={() => openDetail(record)}
          >
            {record.title || <i className="text-slate-400">(không có tiêu đề)</i>}
          </button>
          <span className="text-xs text-slate-500">
            #{record.id}
            {record.isHot && " · Tin nổi bật"}
            {record.isFocus && " · Tiêu điểm"}
          </span>
        </div>
      )
    },
    {
      title: "Nhóm bài viết",
      key: "zone",
      width: 170,
      render: (_, record) => (
        <div className="flex flex-col items-start gap-1">
          <span>{record.zoneName ?? `Nhóm #${record.zoneId}`}</span>
          {record.zoneDeleted && <Tag color="red">Nhóm đã xóa</Tag>}
        </div>
      )
    },
    {
      title: "Trạng thái",
      key: "status",
      width: 190,
      render: (_, record) => (
        <div className="flex flex-col items-start gap-1">
          <Tooltip title={permissions.canApprove ? undefined : "Cần quyền “Duyệt” để công khai/ẩn"}>
            <span className="inline-flex items-center gap-2">
              <Switch
                size="small"
                checked={record.published}
                disabled={!permissions.canApprove}
                loading={pendingPublishId === record.id}
                aria-label={`Công khai ${record.title}`}
                onChange={() => togglePublish(record)}
              />
              <span className="text-xs">{record.published ? "Công khai" : "Ẩn"}</span>
            </span>
          </Tooltip>
          <Tooltip title={WEBSITE_STATUS_HINT[record.websiteStatus]}>
            <Tag className="m-0!" color={WEBSITE_STATUS_COLOR[record.websiteStatus]}>
              {WEBSITE_STATUS_LABEL[record.websiteStatus]}
            </Tag>
          </Tooltip>
        </div>
      )
    },
    {
      title: "Thời gian",
      key: "time",
      width: 210,
      render: (_, record) => (
        <div className="text-xs leading-5">
          <div>Bắt đầu: {formatNewsDateTime(record.startDate)}</div>
          <div>Kết thúc: {formatNewsDateTime(record.endDate)}</div>
          <div className="text-slate-500">Tạo: {formatNewsDateTime(record.createdOn)}</div>
        </div>
      )
    },
    {
      title: "Thứ tự",
      key: "orderNo",
      width: 110,
      align: "center",
      render: (_, record) => <span className="whitespace-nowrap">{record.orderNo ?? "—"}</span>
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
            items: actionItems,
            onClick: ({ key }) => (key === "edit" ? openEdit(record) : openDetail(record))
          }}
        >
          <Button
            type="text"
            size="small"
            aria-label={`Thao tác ${record.title}`}
            icon={<MoreOutlined />}
          />
        </Dropdown>
      )
    }
  ];

  const hasFilter = !!state.keyword || !!state.zoneId || state.published !== "ALL";
  const emptyText = page.isError ? (
    <div className="py-6">
      <Alert
        type="error"
        showIcon
        title={classifyNewsError(page.error, "Không tải được danh sách bài viết").message}
        action={
          <Button size="small" onClick={() => void page.refetch()}>
            Thử lại
          </Button>
        }
      />
    </div>
  ) : (
    <div className="py-6 text-slate-500 dark:text-slate-400">
      {hasFilter ? "Không có bài viết phù hợp với bộ lọc." : "Chưa có bài viết nào trong mục này."}
    </div>
  );

  if (!permissions.canRead) {
    return (
      <div className="flex h-full min-h-0 flex-col gap-3 overflow-hidden px-4 pt-4">
        <PageHeader left={<AppBreadcrumb />} />
        <Alert
          type="warning"
          showIcon
          title="Bạn chưa được cấp quyền xem bài viết"
          description="Liên hệ quản trị viên cấp quyền “Truy cập”, “Xem DS” hoặc “Chi tiết” của mục Danh sách bài viết."
        />
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-col gap-3 overflow-hidden px-4 pt-4">
      <PageHeader
        left={<AppBreadcrumb />}
        right={
          <>
            <RefreshButton
              loading={page.isFetching}
              onRefresh={() => Promise.all([page.refetch(), categories.refetch()])}
            />
            {permissions.canCreate && (
              <Button type="primary" onClick={openCreate} icon={<Icon component={PlusIcon} />}>
                Thêm bài viết
              </Button>
            )}
          </>
        }
      />
      {options.isError && (
        <Alert
          type="error"
          showIcon
          title={classifyNewsError(options.error, "Không tải được cấu hình bài viết").message}
        />
      )}
      <Tabs
        className="news-tabs"
        activeKey={state.tab}
        size="small"
        items={(options.data?.tabs ?? []).map((tab) => ({ key: tab.key, label: tab.label }))}
        onChange={(key) => update({ tab: key as NewsTab, zoneId: undefined, current: 1 })}
      />
      <div className="flex flex-wrap items-center gap-2">
        <Input.Search
          allowClear
          aria-label="Tìm theo tiêu đề hoặc mã bài viết"
          placeholder="Tìm theo tiêu đề hoặc mã bài viết"
          className="w-72! max-w-full"
          maxLength={200}
          value={keyword}
          onChange={(event) => setKeyword(event.target.value)}
          onSearch={(value) => {
            setKeyword(value);
            update({ keyword: value.trim(), current: 1 });
          }}
        />
        {zoneOptions.length > 1 && (
          <Select<number>
            allowClear
            aria-label="Lọc theo nhóm bài viết"
            placeholder="Mọi nhóm bài viết"
            className="w-64"
            value={state.zoneId}
            options={zoneOptions}
            onChange={(value) => update({ zoneId: value, current: 1 })}
          />
        )}
        <Select<PublishedFilter>
          aria-label="Lọc theo trạng thái công khai"
          className="w-44"
          value={state.published}
          options={PUBLISHED_OPTIONS}
          onChange={(value) => update({ published: value, current: 1 })}
        />
      </div>
      <AutoHeightTable<NewsListItem>
        rowKey="id"
        dataSource={page.isError ? [] : (page.data?.data ?? [])}
        columns={columns}
        bordered
        size="small"
        loading={page.isFetching}
        locale={{ emptyText }}
        scroll={{ x: 1200 }}
        pagination={{
          current: state.current,
          pageSize: state.pageSize,
          total: page.data?.total ?? 0,
          size: "middle",
          pageSizeOptions: PAGE_SIZES,
          showSizeChanger: true,
          onChange: (nextPage, nextPageSize) =>
            update({
              current: nextPageSize !== state.pageSize ? 1 : nextPage,
              pageSize: nextPageSize
            }),
          showTotal: (total) => `Tổng ${formatNumber(total)} bài viết`
        }}
      />
    </div>
  );
};

export default NewsListPage;
