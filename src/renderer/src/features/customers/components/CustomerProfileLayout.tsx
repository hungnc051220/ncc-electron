import { Descriptions, Skeleton, type DescriptionsProps } from "antd";
import type { ReactNode } from "react";

const PERSONAL_LABELS = {
  id: "Mã khách hàng",
  name: "Họ và tên",
  phone: "Số điện thoại",
  email: "Email",
  birthDay: "Ngày sinh",
  sex: "Giới tính",
  idCard: "Số CCCD",
  studentIdCard: "Mã HSSV",
  address: "Địa chỉ",
  status: "Trạng thái"
} as const;

const CARD_LABELS = {
  cardCode: "Mã thẻ",
  issued: "Ngày cấp",
  tier: "Hạng",
  tierChanged: "Xếp hạng từ"
} as const;

type Values<Labels> = Record<keyof Labels, ReactNode>;

interface CustomerProfileLayoutProps {
  /** Không có: đang tải, mỗi ô là một vạch chờ cao bằng dòng chữ thật. */
  personal?: Values<typeof PERSONAL_LABELS>;
  card?: Values<typeof CARD_LABELS>;
  /** Dòng chỉ có ở một số khách, nằm cuối bảng thẻ. */
  extraCardItems?: NonNullable<DescriptionsProps["items"]>;
  loyalty: ReactNode;
}

const Section = ({ title, children }: { title: string; children: ReactNode }) => (
  <section className="flex min-w-0 flex-col gap-2">
    <h3 className="m-0 text-sm font-semibold">{title}</h3>
    {children}
  </section>
);

const PLACEHOLDER_WIDTHS = [72, 136, 88, 176, 80];

const toItems = <Labels extends Record<string, string>>(
  labels: Labels,
  values: Values<Labels> | undefined
): NonNullable<DescriptionsProps["items"]> =>
  Object.entries(labels).map(([key, label], index) => ({
    key,
    label,
    children: values ? (
      values[key]
    ) : (
      <span className="flex h-5.5 items-center">
        <Skeleton.Node
          active
          style={{ width: PLACEHOLDER_WIDTHS[index % PLACEHOLDER_WIDTHS.length], height: 14 }}
        />
      </span>
    )
  }));

const Fields = ({ items }: { items: DescriptionsProps["items"] }) => (
  <Descriptions bordered size="small" column={1} items={items} styles={{ label: { width: 140 } }} />
);

/** Bố cục tab "Hồ sơ và thẻ", dùng chung cho lúc đang tải và lúc có dữ liệu để màn hình không nhảy. */
const CustomerProfileLayout = ({
  personal,
  card,
  extraCardItems = [],
  loyalty
}: CustomerProfileLayoutProps) => (
  <div className="grid h-full min-h-0 content-start gap-4 overflow-y-auto pb-4 lg:grid-cols-2">
    <Section title="Thông tin cá nhân">
      <Fields items={toItems(PERSONAL_LABELS, personal)} />
    </Section>
    <div className="flex min-w-0 flex-col gap-4">
      <Section title="Điểm và chi tiêu">
        <div className="rounded-lg border border-slate-200 p-3 dark:border-app-border">
          {loyalty}
        </div>
      </Section>
      <Section title="Thẻ thành viên">
        <Fields items={[...toItems(CARD_LABELS, card), ...extraCardItems]} />
      </Section>
    </div>
  </div>
);

export default CustomerProfileLayout;
