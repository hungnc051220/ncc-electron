import Icon, { MoreOutlined } from "@ant-design/icons";
import AppBreadcrumb from "@renderer/components/AppBreadcrumb";
import AutoHeightTable from "@renderer/components/AutoHeightTable";
import PageHeader from "@renderer/components/PageHeader";
import RefreshButton from "@renderer/components/RefreshButton";
import { newsKeys } from "@renderer/hooks/news/keys";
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
  Tabs,
  Tag,
  Tooltip,
  type MenuProps,
  type TableProps
} from "antd";
import { useQueryClient } from "@tanstack/react-query";
import { EyeOff, Globe, PlusIcon, SquarePen } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router";
import {
  classifyNewsError,
  formatNewsDateTime,
  HIDE_NOT_EFFECTIVE_WARNING,
  resolveNewsPermissions
} from "./news.utils";
import TicketPriceTab, {
  TICKET_PRICE_TAB_KEY,
  TICKET_PRICE_TAB_LABEL
} from "./ticketPrice/TicketPriceTab";

type PublishedFilter = "ALL" | "true" | "false";

/** Tám tab bài viết (từ backend) + tab Giá vé (nội dung trang Giá vé, không phải bài viết). */
type ListTab = NewsTab | typeof TICKET_PRICE_TAB_KEY;

const PUBLISHED_OPTIONS: { value: PublishedFilter; label: string }[] = [
  { value: "ALL", label: "Mọi trạng thái" },
  { value: "true", label: "Công khai" },
  { value: "false", label: "Đang ẩn" }
];

const DEFAULT_TAB: ListTab = "news";
const PAGE_SIZES = [20, 50, 100];
const COVER_WIDTH = 72;
const COVER_HEIGHT = 48;

const toInt = (value: string | null, fallback: number) => {
  const number = Number(value);
  return Number.isInteger(number) && number > 0 ? number : fallback;
};

/** Bộ lọc nằm trên URL để quay lại từ trang sửa vẫn giữ tab/trang/từ khóa. */
const useListState = () => {
  const [params, setParams] = useSearchParams();
  const state = {
    tab: (params.get("tab") as ListTab | null) ?? DEFAULT_TAB,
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
  const queryClient = useQueryClient();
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
  const isTicketPriceTab = tab === TICKET_PRICE_TAB_KEY;
  const query = useMemo<NewsListQuery>(
    () => ({
      tab: tab as NewsTab,
      zoneId,
      keyword: keywordParam || undefined,
      published: published === "ALL" ? undefined : published === "true",
      current,
      pageSize
    }),
    [current, keywordParam, pageSize, published, tab, zoneId]
  );
  // Tab Giá vé không phải bài viết: không gọi danh sách News.
  const page = useNewsPage(query, permissions.canRead && !isTicketPriceTab);
  const publishNews = usePublishNews();

  const zoneOptions = useMemo(
    () =>
      (categories.data?.data ?? [])
        .filter((category) => category.tab === state.tab)
        // Nhóm đã xóa chỉ giữ khi đang được chọn sẵn (vd mở lại link cũ) để ô lọc vẫn hiện tên.
        .filter((category) => !category.deleted || category.id === state.zoneId)
        .map((category) => ({
          value: category.id,
          label: `${category.name.trim()}${category.deleted ? " (đã xóa)" : ""}`
        })),
    [categories.data, state.tab, state.zoneId]
  );

  const returnTo = `/news${search ? `?${search}` : ""}`;
  const openEdit = (record: NewsListItem) =>
    navigate(`/news/${record.id}/edit`, { state: { returnTo } });
  const openCreate = () =>
    navigate(`/news/new?zoneId=${state.zoneId ?? ""}&tab=${state.tab}`, { state: { returnTo } });

  const togglePublish = (record: NewsListItem) => {
    const publishing = !record.published;
    modal.confirm({
      title: publishing ? `Công khai “${record.title}”?` : `Ẩn “${record.title}”?`,
      content: publishing
        ? "Bài viết hiện trên website/app khi đã Công khai và trong khoảng ngày hiển thị."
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

  const actionItems = (record: NewsListItem): NonNullable<MenuProps["items"]> => [
    ...(permissions.canUpdate
      ? [{ key: "edit", icon: <SquarePen size={16} />, label: "Sửa" }]
      : []),
    ...(permissions.canApprove
      ? [
          {
            key: "publish",
            icon: record.published ? <EyeOff size={16} /> : <Globe size={16} />,
            label: record.published ? "Ẩn bài viết" : "Công khai",
            disabled: pendingPublishId === record.id
          }
        ]
      : [])
  ];

  const onAction = (record: NewsListItem, key: string) =>
    key === "publish" ? togglePublish(record) : openEdit(record);

  const columns: TableProps<NewsListItem>["columns"] = [
    {
      title: "STT",
      key: "no",
      align: "center",
      width: 56,
      render: (_, __, index) => (state.current - 1) * state.pageSize + index + 1
    },
    {
      title: "Mã",
      key: "id",
      width: 76,
      render: (_, record) => <span className="whitespace-nowrap">{record.id}</span>
    },
    {
      title: "Ảnh",
      key: "cover",
      // Vừa ảnh 72px + padding 8px hai bên (bảng size small) + 1px viền.
      width: COVER_WIDTH + 17,
      render: (_, record) =>
        record.coverUrl ? (
          <Image
            src={record.coverUrl}
            alt=""
            width={COVER_WIDTH}
            height={COVER_HEIGHT}
            className="block rounded object-cover"
            fallback={`data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='${COVER_WIDTH}' height='${COVER_HEIGHT}'/%3E`}
          />
        ) : (
          <div
            className="flex items-center justify-center rounded bg-slate-100 text-xs text-slate-400 dark:bg-slate-800"
            style={{ width: COVER_WIDTH, height: COVER_HEIGHT }}
          >
            Không ảnh
          </div>
        )
    },
    {
      title: "Tiêu đề",
      key: "title",
      render: (_, record) => {
        const title = record.title || <i className="text-slate-400">(không có tiêu đề)</i>;
        return (
          <div>
            {record.isHot && (
              <Tag color="red" variant="outlined" className="me-1.5!">
                Tin nổi bật
              </Tag>
            )}
            {/* Không còn trang chi tiết: bấm tiêu đề mở trang sửa (cần quyền Sửa). */}
            {permissions.canUpdate ? (
              <button
                type="button"
                className="inline cursor-pointer border-0 bg-transparent p-0 text-left font-medium text-inherit hover:text-blue-600 dark:hover:text-blue-400"
                onClick={() => openEdit(record)}
              >
                {title}
              </button>
            ) : (
              <span className="font-medium">{title}</span>
            )}
          </div>
        );
      }
    },
    {
      title: "Nhóm bài viết",
      key: "zone",
      width: 140,
      ellipsis: { showTitle: false },
      render: (_, record) => {
        const name = record.zoneName ?? `Nhóm #${record.zoneId}`;
        return (
          <Tooltip title={record.zoneDeleted ? `${name} (nhóm đã xóa)` : name}>
            <span className={record.zoneDeleted ? "text-red-500" : undefined}>{name}</span>
          </Tooltip>
        );
      }
    },
    {
      title: "Trạng thái",
      key: "status",
      width: 110,
      render: (_, record) => (
        <Tag className="m-0!" color={record.published ? "success" : "default"}>
          {record.published ? "Công khai" : "Đang ẩn"}
        </Tag>
      )
    },
    {
      title: "Thời gian hiển thị",
      key: "startDate",
      width: 140,
      render: (_, record) => (
        <span className="whitespace-nowrap">{formatNewsDateTime(record.startDate)}</span>
      )
    },
    {
      title: "Ngày tạo",
      key: "createdOn",
      width: 140,
      render: (_, record) => (
        <span className="whitespace-nowrap">{formatNewsDateTime(record.createdOn)}</span>
      )
    },
    {
      title: "",
      key: "operation",
      width: 50,
      align: "center",
      fixed: "right",
      render: (_, record) => {
        const items = actionItems(record);
        // Quyền chỉ xem: không có thao tác nào, không hiện nút.
        if (items.length === 0) return null;
        return (
          <Dropdown
            arrow
            trigger={["click"]}
            menu={{ items, onClick: ({ key }) => onAction(record, key) }}
          >
            <Button
              type="text"
              size="small"
              aria-label={`Thao tác ${record.title}`}
              loading={pendingPublishId === record.id}
              icon={<MoreOutlined />}
            />
          </Dropdown>
        );
      }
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
              onRefresh={() =>
                isTicketPriceTab
                  ? queryClient.invalidateQueries({ queryKey: newsKeys.ticketPrice() })
                  : Promise.all([page.refetch(), categories.refetch()])
              }
            />
            {permissions.canCreate && !isTicketPriceTab && (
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
        items={[
          ...(options.data?.tabs ?? []).map((tab) => ({ key: tab.key, label: tab.label })),
          ...(options.data ? [{ key: TICKET_PRICE_TAB_KEY, label: TICKET_PRICE_TAB_LABEL }] : [])
        ]}
        onChange={(key) => update({ tab: key as ListTab, zoneId: undefined, current: 1 })}
      />
      {isTicketPriceTab ? (
        <TicketPriceTab permissions={permissions} returnTo={returnTo} />
      ) : (
        <>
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
            scroll={{ x: 1180 }}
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
        </>
      )}
    </div>
  );
};

export default NewsListPage;
