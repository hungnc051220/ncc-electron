import Icon from "@ant-design/icons";
import AppBreadcrumb from "@renderer/components/AppBreadcrumb";
import PageHeader from "@renderer/components/PageHeader";
import { useNewsDetail } from "@renderer/hooks/news/useNews";
import { usePermission } from "@renderer/permissions/usePermission";
import { Alert, Button, Descriptions, Image, Result, Skeleton, Tag, Tooltip } from "antd";
import { ArrowLeft, SquarePen } from "lucide-react";
import { useMemo } from "react";
import { useLocation, useNavigate, useParams } from "react-router";
import {
  classifyNewsError,
  formatNewsDateTime,
  resolveNewsPermissions,
  toPreviewDocument,
  WEBSITE_STATUS_COLOR,
  WEBSITE_STATUS_HINT,
  WEBSITE_STATUS_LABEL
} from "./news.utils";

const COVER_SOURCE_TEXT = {
  IMAGE_URL: "Ảnh tải lên (ImageUrl)",
  LEGACY_PICTURE: "Ảnh từ hệ thống cũ (PictureId)",
  NONE: "Không có ảnh"
} as const;

const yesNo = (value: boolean) => (value ? "Có" : "Không");

export const useNewsIdParam = () => {
  const { id } = useParams();
  const number = Number(id);
  return Number.isInteger(number) && number > 0 ? number : null;
};

/** Breadcrumb của trang chi tiết/sửa: link về danh sách giữ nguyên tab/bộ lọc. */
export const newsBreadcrumb = (returnTo: string, current: string) => [
  "Quản lý danh sách",
  { title: "Danh sách bài viết", to: returnTo },
  current
];

/** Trang danh sách để quay về (giữ tab/bộ lọc nếu đến từ danh sách). */
export const useReturnTo = () => {
  const location = useLocation();
  const returnTo = (location.state as { returnTo?: unknown } | null)?.returnTo;
  return typeof returnTo === "string" && returnTo.startsWith("/news") ? returnTo : "/news";
};

const NewsDetailPage = () => {
  const navigate = useNavigate();
  const id = useNewsIdParam();
  const returnTo = useReturnTo();
  const { can } = usePermission();
  const permissions = useMemo(() => resolveNewsPermissions(can), [can]);
  const detail = useNewsDetail(permissions.canRead ? id : null);
  const news = detail.data;
  const preview = useMemo(() => (news ? toPreviewDocument(news.title, news.full) : ""), [news]);

  const header = (
    <PageHeader
      left={<AppBreadcrumb items={newsBreadcrumb(returnTo, id ? `Bài viết #${id}` : "Bài viết")} />}
      right={
        <>
          <Button icon={<Icon component={ArrowLeft} />} onClick={() => navigate(returnTo)}>
            Quay lại danh sách
          </Button>
          {permissions.canUpdate && news && (
            <Button
              type="primary"
              icon={<Icon component={SquarePen} />}
              onClick={() => navigate(`/news/${news.id}/edit`, { state: { returnTo } })}
            >
              Sửa bài viết
            </Button>
          )}
        </>
      }
    />
  );

  if (!permissions.canRead || id === null || detail.isError) {
    const error = detail.isError
      ? classifyNewsError(detail.error, "Không tải được bài viết")
      : null;
    return (
      <div className="flex h-full flex-col gap-3 overflow-auto px-4 pt-4">
        {header}
        <Result
          status={error?.kind === "notFound" || id === null ? "404" : "warning"}
          title={
            !permissions.canRead
              ? "Bạn chưa được cấp quyền xem bài viết"
              : (error?.message ?? "Không tìm thấy bài viết")
          }
          extra={
            detail.isError && error?.kind !== "notFound" ? (
              <Button onClick={() => void detail.refetch()}>Thử lại</Button>
            ) : null
          }
        />
      </div>
    );
  }

  if (!news) {
    return (
      <div className="flex h-full flex-col gap-3 overflow-auto px-4 pt-4">
        {header}
        <Skeleton active paragraph={{ rows: 10 }} />
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-col gap-3 overflow-auto px-4 pt-4 pb-4">
      {header}
      <h2 className="m-0 text-lg font-semibold">{news.title}</h2>
      {!news.hideEffective && (
        <Alert type="info" showIcon title={WEBSITE_STATUS_HINT[news.websiteStatus]} />
      )}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="flex min-w-0 flex-col gap-2">
          <span className="font-medium">Xem trước nội dung</span>
          <iframe
            title="Xem trước nội dung bài viết"
            sandbox=""
            srcDoc={preview}
            className="h-[60vh] min-h-96 w-full rounded border border-slate-200 bg-white dark:border-slate-700"
          />
        </div>
        <div className="flex flex-col gap-3">
          <Descriptions
            size="small"
            column={1}
            bordered
            items={[
              { key: "id", label: "Mã", children: `#${news.id}` },
              {
                key: "zone",
                label: "Nhóm",
                children: (
                  <span>
                    {news.zoneName ?? `#${news.zoneId}`}
                    {news.zoneDeleted && (
                      <Tag color="red" className="ml-2">
                        Đã xóa
                      </Tag>
                    )}
                  </span>
                )
              },
              {
                key: "status",
                label: "Website",
                children: (
                  <Tooltip title={WEBSITE_STATUS_HINT[news.websiteStatus]}>
                    <Tag color={WEBSITE_STATUS_COLOR[news.websiteStatus]}>
                      {WEBSITE_STATUS_LABEL[news.websiteStatus]}
                    </Tag>
                  </Tooltip>
                )
              },
              { key: "published", label: "Công khai", children: yesNo(news.published) },
              { key: "start", label: "Bắt đầu", children: formatNewsDateTime(news.startDate) },
              { key: "end", label: "Kết thúc", children: formatNewsDateTime(news.endDate) },
              { key: "created", label: "Ngày tạo", children: formatNewsDateTime(news.createdOn) },
              { key: "order", label: "Thứ tự", children: news.orderNo ?? "—" },
              { key: "hot", label: "Tin nổi bật", children: yesNo(news.isHot) },
              { key: "focus", label: "Tiêu điểm", children: yesNo(news.isFocus) },
              { key: "comments", label: "Cho bình luận", children: yesNo(news.allowComments) },
              { key: "views", label: "Lượt xem", children: news.viewCount ?? 0 },
              { key: "metaTitle", label: "Meta title", children: news.metaTitle || "—" },
              { key: "metaKeywords", label: "Meta keywords", children: news.metaKeywords || "—" },
              {
                key: "metaDescription",
                label: "Meta description",
                children: news.metaDescription || "—"
              }
            ]}
          />
          <div className="flex flex-col gap-1">
            <span className="font-medium">Ảnh đại diện</span>
            {news.coverUrl ? (
              <Image
                src={news.coverUrl}
                alt="Ảnh đại diện"
                className="max-h-48 rounded object-contain"
              />
            ) : null}
            <span className="text-xs text-slate-500">{COVER_SOURCE_TEXT[news.coverSource]}</span>
          </div>
          {news.galleryUrls.length > 0 && (
            <div className="flex flex-col gap-1">
              <span className="font-medium">Ảnh bài viết ({news.galleryUrls.length})</span>
              <Image.PreviewGroup>
                <div className="grid grid-cols-3 gap-2">
                  {news.galleryUrls.map((url, index) => (
                    <Image
                      key={url}
                      src={url}
                      alt={`Ảnh ${index + 1}`}
                      className="aspect-square rounded object-cover"
                    />
                  ))}
                </div>
              </Image.PreviewGroup>
            </div>
          )}
          {news.short && (
            <div className="flex flex-col gap-1">
              <span className="font-medium">Mô tả ngắn</span>
              <p className="m-0 text-sm whitespace-pre-wrap">{news.short}</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default NewsDetailPage;
